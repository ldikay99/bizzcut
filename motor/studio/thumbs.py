"""Looping effect previews for the editor (Effects library, Styles panel).

    python -m studio thumbs [--out DIR] [--sample synthetic|<cut.mp4>] [--keys fx,fx__preset,...|@keys.json] [--all]
                            [--workers N] [--force] [--resample] [--normal-priority] [--json]

Every effect - and every style preset asked for - becomes a short muted loop (216x384, 15 fps, about 2 s, H.264
yuv420p, faststart) drawn by the normal render path (studio.render: the chunk job, the person matte, the grade) on a
small sample clip, so effects that sit behind the person show that too.

Keys: an effect name ("orbit") or "<effect>__<preset id>" ("film-burn__styles-red"). Without --keys every effect is
rendered (--all adds every preset). The editor asks for the ones its live preview can't draw.

Sample (`<out>/sample/`): a few seconds cut from `--sample <video>` (shot A around 30 %, shot B around 66 % of it,
for transitions) and tracked like any video, or a generated scene (a drawn presenter with an exact matte) when no
video is given. The first real video pinned as the sample stays until `--resample`; it never leaves this machine.

Cache: `<out>/<settings hash>/<key>.mp4` + `index.json` (default out: ~/.reel-studio/fx-thumbs). Incremental and
resumable: an entry is rendered again only when its clip, its effect's code, the sample or the loop settings
change; the index is saved after every entry, so a stopped run continues where it was. The process runs below
normal priority and renders in parallel only when the measured hardware profile (studio.hw) has more than one worker.
"""
import argparse, hashlib, inspect, json, math, os, shutil, subprocess, sys, tempfile, time
from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait
from pathlib import Path

import cv2
import numpy as np

from .common import emit, fx, json_cli, log, probe, run, run_cli, signature
from .hw import ENC_ARGS

W, H, FPS = 216, 384, 15              # loop size (9:16, about the card size at 2x) and rate
SW, SH = 432, 768                     # sample size: the matte and the effects' own reads use the sharper source
T_CUT = 2.4                           # sample: shot A [0, T_CUT), shot B after it (transitions cut here)
SAMPLE_DUR = 3.4
LOOP_VERSION = 1                      # bump when the loop layout below changes (re-renders every entry)
DEFAULT_OUT = Path.home() / '.reel-studio' / 'fx-thumbs'
CONTENT = ('text', 'words', 'media', 'time')          # presets never set these (same rule as the editor)
SAMPLE_WORDS = 'Your captions show up right here'.split()

# small looping files: one keyframe, a moderate quality (cards are ~100 px wide), MP4 index at the front
ENC_ARGS.setdefault('thumb', ['-c:v', 'libx264', '-preset', 'medium', '-crf', '25', '-threads', '1', '-g', '600',
                              '-profile:v', 'high', '-movflags', '+faststart'])


# ---------- process priority ----------
def lower_priority():
    """Below-normal CPU priority for this process; worker pools and ffmpeg encoders inherit it."""
    try:
        if os.name == 'nt':
            import ctypes
            k = ctypes.windll.kernel32
            k.SetPriorityClass(k.GetCurrentProcess(), 0x00004000)   # BELOW_NORMAL_PRIORITY_CLASS
        else:
            os.nice(10)
    except Exception:
        pass


# ---------- the sample ----------
def _ease(x): return 0.5 - 0.5 * math.cos(math.pi * max(0.0, min(1.0, x)))


def _grad(h, w, top, bottom):
    t = np.linspace(0, 1, h, dtype=np.float32)[:, None, None]
    return np.broadcast_to(np.float32(top) * (1 - t) + np.float32(bottom) * t, (h, w, 3)).copy()


def _backdrop(w, h, shot):
    """Soft, out-of-focus room behind the presenter (float RGB 0..1)."""
    if shot == 0:   # warm interior: wall, window light, shelf, plant
        img = _grad(h, w, (0.36, 0.33, 0.36), (0.20, 0.17, 0.18))
        cv2.rectangle(img, (int(w * 0.04), int(h * 0.10)), (int(w * 0.34), int(h * 0.46)), (0.93, 0.86, 0.72), -1)
        cv2.rectangle(img, (int(w * 0.62), int(h * 0.30)), (int(w * 1.0), int(h * 0.315)), (0.48, 0.36, 0.28), -1)
        for k, col in enumerate([(0.82, 0.45, 0.30), (0.30, 0.48, 0.60), (0.86, 0.72, 0.40)]):
            x = int(w * (0.68 + k * 0.09)); cv2.rectangle(img, (x, int(h * 0.22)), (x + int(w * 0.06), int(h * 0.30)), col, -1)
        cv2.ellipse(img, (int(w * 0.13), int(h * 0.70)), (int(w * 0.13), int(h * 0.16)), 0, 0, 360, (0.25, 0.42, 0.30), -1)
    else:           # cool studio: teal wall with warm bokeh
        img = _grad(h, w, (0.10, 0.27, 0.33), (0.05, 0.12, 0.17))
        rng = np.random.default_rng(7)
        for _ in range(14):
            x, y, r = rng.uniform(0, w), rng.uniform(0, h * 0.6), rng.uniform(0.03, 0.08) * w
            col = (0.98, 0.74, 0.42) if rng.random() < 0.6 else (0.55, 0.85, 0.95)
            cv2.circle(img, (int(x), int(y)), int(r), tuple(c * 0.75 for c in col), -1)
    img = cv2.GaussianBlur(img, (0, 0), w * 0.018)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)          # light falloff
    v = 1 - 0.35 * (((xx - w * 0.5) / w) ** 2 + ((yy - h * 0.45) / h) ** 2) * 2.2
    return np.clip(img * v[..., None], 0, 1)


def _presenter(w, h, t, shot):
    """(rgb float, matte float, face (cx, cy, fw) in px) of a simple drawn presenter at time t (anti-aliased shapes)."""
    s = 1; W2, H2 = w * s, h * s; AA = cv2.LINE_AA
    sway = math.sin(t * 2.3) * 0.012 + math.sin(t * 0.9) * 0.008
    bob = math.sin(t * 4.1) * 0.004
    scale = 1.0 if shot == 0 else 1.22
    cx = W2 * (0.5 + sway + (0.0 if shot == 0 else 0.06)); cy = H2 * (0.40 + bob + (0.0 if shot == 0 else 0.02))
    hr = W2 * 0.14 * scale                                   # head radius (x)
    body = np.zeros((H2, W2), np.uint8); skin = np.zeros((H2, W2), np.uint8); hair = np.zeros((H2, W2), np.uint8)
    bx = int(W2 * (0.5 + sway * 0.4 + (0.0 if shot == 0 else 0.06)))
    top = int(cy + hr * 1.75)
    cv2.ellipse(body, (bx, top + int(hr * 0.9)), (int(hr * 2.6), int(hr * 1.2)), 0, 180, 360, 255, -1, AA)
    cv2.rectangle(body, (bx - int(hr * 2.6), top + int(hr * 0.9)), (bx + int(hr * 2.6), H2), 255, -1)
    cv2.rectangle(skin, (int(cx - hr * 0.42), int(cy + hr * 0.6)), (int(cx + hr * 0.42), top + int(hr * 0.5)), 255, -1)
    cv2.ellipse(skin, (int(cx), int(cy)), (int(hr), int(hr * 1.25)), 0, 0, 360, 255, -1, AA)
    cv2.ellipse(hair, (int(cx), int(cy - hr * 0.35)), (int(hr * 1.08), int(hr * 1.02)), 0, 180, 360, 255, -1, AA)
    cv2.ellipse(hair, (int(cx), int(cy - hr * 0.35)), (int(hr * 1.08), int(hr * 0.30)), 0, 0, 180, 255, -1, AA)
    m = np.maximum(np.maximum(body, skin), hair)
    shirt = np.float32((0.16, 0.24, 0.42) if shot == 0 else (0.62, 0.30, 0.22))
    yy, xx = np.mgrid[0:H2, 0:W2].astype(np.float32)
    shade = np.clip(1.15 - 0.55 * np.hypot((xx - cx + hr * 0.4) / (hr * 1.6), (yy - cy + hr * 0.5) / (hr * 1.9)), 0.55, 1.1)[..., None]
    kb, ks, kh = (x[..., None].astype(np.float32) / 255 for x in (body, skin, hair))
    rgb = shirt * (0.8 + 0.2 * shade) * kb                       # layered with their anti-aliased edges
    rgb = rgb * (1 - ks) + np.float32((0.86, 0.64, 0.52)) * shade * ks
    rgb = rgb * (1 - kh) + np.float32((0.16, 0.11, 0.09)) * kh
    rgb = np.ascontiguousarray(rgb, np.float32)
    ey = int(cy + hr * 0.05)
    for ex in (cx - hr * 0.38, cx + hr * 0.38):
        cv2.ellipse(rgb, (int(ex), ey), (max(2, int(hr * 0.09)), max(2, int(hr * 0.11))), 0, 0, 360, (0.12, 0.09, 0.08), -1, AA)
        cv2.line(rgb, (int(ex - hr * 0.16), int(ey - hr * 0.24)), (int(ex + hr * 0.16), int(ey - hr * 0.27)), (0.20, 0.13, 0.10), max(1, int(hr * 0.06)), AA)
    talk = 0.25 + 0.75 * abs(math.sin(t * 9.0) * math.sin(t * 3.7))
    cv2.ellipse(rgb, (int(cx), int(cy + hr * 0.62)), (int(hr * 0.26), max(2, int(hr * 0.14 * talk))), 0, 0, 360, (0.42, 0.16, 0.16), -1, AA)
    return rgb, m.astype(np.float32) / 255, (cx / s, cy / s, hr * 2 * 0.9 / s)


def _synthetic(folder):
    """Generated sample: two shots of a drawn presenter (exact matte and face, written as the video's track)."""
    n = int(round(SAMPLE_DUR * FPS)); cut = int(round(T_CUT * FPS)); bgs = [_backdrop(SW, SH, 0), _backdrop(SW, SH, 1)]
    frames, mattes, faces = [], [], []
    for i in range(n):
        shot = 0 if i < cut else 1; t = i / FPS
        rgb, m, face = _presenter(SW, SH, t, shot)
        img = bgs[shot] * (1 - m[..., None]) + rgb * m[..., None]
        frames.append((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)); mattes.append(m); faces.append(face)
    dst = folder / 'sample.mp4'
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{SW}x{SH}', '-r', str(FPS), '-i', '-',
                          '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-g', '1', '-pix_fmt', 'yuv420p', '-an', str(dst)],
                         stdin=subprocess.PIPE)
    for f in frames: p.stdin.write(f.tobytes())
    p.stdin.close()
    if p.wait() != 0: raise RuntimeError('could not encode the sample scene')
    _write_track(dst, mattes, faces)
    _cards(folder)
    return dst


def _backend():
    """The matting backend studio.track will use here (its own resolution rules)."""
    from . import track as T
    b = T.default_backend()
    if b != 'mediapipe':
        from .matting import available
        if not available(b): b = next((x for x in ('rvm', 'ormbg', 'modnet') if available(x)), 'mediapipe')
    return b


def _write_track(video, mattes, faces):
    """The exact matte + face of a generated sample, stored where studio.track reads it (no model needed)."""
    from . import track as T
    from .common import workdir
    info = probe(str(video)); n = len(mattes)
    tw = T.TW; th = int(round(tw * info['h'] / info['w'] / 2)) * 2
    rw = min(T.RW, info['w'], info['h']); rh = int(round(rw * info['h'] / info['w'] / 2)) * 2
    sig = signature(video)
    for backend in {_backend()}:    # the backend studio.track resolves to on this machine reads it
        folder = workdir(video) / f'track_{backend}'; folder.mkdir(parents=True, exist_ok=True)
        for f in folder.glob('c*.npz'): f.unlink()
        stab = backend != 'mediapipe'
        (folder / 'meta.json').write_text(json.dumps({'sig': sig, 'version': T.VERSION, 'n': n, 'shape': [th, tw], 'hi': [rh, rw], 'stab': stab}))
        for a in range(0, n, T.CHUNK):
            b = min(n, a + T.CHUNK)
            hi = np.stack([(np.clip(cv2.resize(m, (rw, rh), interpolation=cv2.INTER_AREA), 0, 1) * 255 + 0.5).astype(np.uint8) for m in mattes[a:b]])
            fc = np.float32([(x * tw / info['w'], y * th / info['h'], fw * tw / info['w']) for x, y, fw in faces[a:b]])
            np.savez_compressed(folder / f'c{a:07d}.npz', hi=hi, face=fc)


def _cut_from(src, folder, at=None):
    """Sample cut from a real video: shot A (T_CUT s around 30 %) then shot B (around 66 %), 9:16 cover, 15 fps."""
    info = probe(str(src)); dur = info['dur']
    if dur < 1.5: raise RuntimeError(f'{src} is too short for a sample')
    ta = float(at) if at is not None else dur * 0.30
    ta = max(0.0, min(ta, dur - T_CUT - 0.1)); tb = max(0.0, min(dur * 0.66, dur - (SAMPLE_DUR - T_CUT) - 0.1))
    vf = f'fps={FPS},scale={SW}:{SH}:force_original_aspect_ratio=increase:flags=lanczos,crop={SW}:{SH},setsar=1'
    tmp = Path(tempfile.mkdtemp(prefix='rs_sample_'))
    try:
        parts = []
        for k, (t0, d) in enumerate([(ta, T_CUT), (tb, SAMPLE_DUR - T_CUT)]):
            out = tmp / f'p{k}.mp4'; parts.append(out)
            run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{t0:.3f}', '-i', str(src), '-t', f'{d:.3f}', '-an', '-vf', vf,
                 '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-g', '1', '-pix_fmt', 'yuv420p', str(out)])
        lst = tmp / 'list.txt'; lst.write_text(''.join(f"file '{p.as_posix()}'\n" for p in parts))
        dst = folder / 'sample.mp4'
        run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(lst), '-c', 'copy', str(dst)])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    _cards(folder)
    return dst


def _cards(folder):
    """Reference cards for card effects (refs, orbit, phone fan...): bright drawn tiles that read at card size
    (stills of the sample video itself would blend into the shot behind them)."""
    out = folder / 'cards'
    shutil.rmtree(out, ignore_errors=True); out.mkdir(parents=True)
    palette = [((0.98, 0.55, 0.30), (0.85, 0.22, 0.38)), ((0.25, 0.62, 0.95), (0.20, 0.25, 0.70)), ((0.40, 0.85, 0.60), (0.10, 0.45, 0.45)),
               ((0.98, 0.82, 0.32), (0.95, 0.45, 0.20)), ((0.72, 0.50, 0.98), (0.35, 0.22, 0.75)), ((0.95, 0.95, 0.95), (0.60, 0.66, 0.74)),
               ((0.30, 0.30, 0.36), (0.08, 0.08, 0.12)), ((0.98, 0.60, 0.70), (0.70, 0.30, 0.55))]
    for j, (a, b) in enumerate(palette):
        w, h = 360, 450; img = _grad(h, w, a, b)
        k = j % 4
        if k == 0: cv2.circle(img, (int(w * 0.5), int(h * 0.45)), int(w * 0.24), (1, 1, 1), -1)
        elif k == 1:
            for q in range(4): cv2.rectangle(img, (int(w * (0.18 + q * 0.17)), int(h * (0.70 - 0.11 * (q + 1)))), (int(w * (0.29 + q * 0.17)), int(h * 0.72)), (1, 1, 1), -1)
        elif k == 2:
            pts = np.int32([[w * 0.5, h * 0.22], [w * 0.80, h * 0.48], [w * 0.80, h * 0.74], [w * 0.20, h * 0.74], [w * 0.20, h * 0.48]])
            cv2.fillPoly(img, [pts], (1, 1, 1))
        else:
            cv2.rectangle(img, (int(w * 0.18), int(h * 0.30)), (int(w * 0.82), int(h * 0.38)), (1, 1, 1), -1)
            cv2.rectangle(img, (int(w * 0.18), int(h * 0.46)), (int(w * 0.66), int(h * 0.53)), (1, 1, 1), -1)
            cv2.rectangle(img, (int(w * 0.18), int(h * 0.61)), (int(w * 0.74), int(h * 0.68)), (1, 1, 1), -1)
        img = (np.clip(img, 0, 1) * 255).astype(np.uint8)
        cv2.imwrite(str(out / f'{j:02d}.jpg'), cv2.cvtColor(img, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 90])
    return out


def ensure_sample(root, want, resample=False, at=None, log=log):
    """The pinned sample folder (sample.mp4, cards/, words.json, sample.json). A real video replaces a generated
    sample; a real sample stays until resample=True."""
    folder = root / 'sample'; meta_f = folder / 'sample.json'
    meta = json.loads(meta_f.read_text()) if meta_f.exists() else None
    real = want not in (None, '', 'synthetic', 'auto') and Path(want).exists()
    if want not in (None, '', 'synthetic', 'auto') and not real: log(f'  sample {want} not found: keeping the current sample')
    keep = meta and (folder / 'sample.mp4').exists() and (folder / 'cards').is_dir() and not resample
    if keep and (meta.get('kind') == 'video' or not real):       # pinned: a real sample, or no real video offered
        return folder, meta
    shutil.rmtree(folder, ignore_errors=True); folder.mkdir(parents=True)
    t0 = time.perf_counter()
    if real:
        emit('stage', stage='sample', msg=f'cutting the sample from {Path(want).name}')
        dst = _cut_from(want, folder, at)
        from .track import track
        track(str(dst), cuts=[T_CUT], log=log)                   # person matte + face, like any video
        meta = {'kind': 'video', 'source': str(Path(want).resolve()), 'source_sig': signature(want)}
    else:
        emit('stage', stage='sample', msg='drawing the sample scene')
        dst = _synthetic(folder)
        meta = {'kind': 'synthetic'}
    words = [{'w': w, 's': round(0.25 + j * 0.28, 3), 'e': round(0.25 + j * 0.28 + 0.25, 3)} for j, w in enumerate(SAMPLE_WORDS)]
    (folder / 'words.json').write_text(json.dumps(words))
    meta.update(sig=signature(dst), made=time.strftime('%Y-%m-%d %H:%M'))
    meta_f.write_text(json.dumps(meta, indent=1))
    log(f'  sample: {meta["kind"]} ({time.perf_counter() - t0:.1f}s)')
    return folder, meta


# ---------- entries ----------
def _defaults(spec):
    """The clip the editor creates for this effect (model/plan.ts defaultParams): defaults, no time params."""
    o = {}
    for p in spec.get('params', []):
        d = p.get('default')
        if d is None or d == '' or p.get('type') == 'time': continue
        o[p['key']] = ('1' if d else '0') if p.get('type') == 'bool' else d
    return o


def _apply_preset(clip, spec, preset):
    """model/presets.ts applyPreset: keys the preset lists (None = back to the default), never content params."""
    types = {p['key']: p.get('type') for p in spec.get('params', [])}
    for k, v in (preset.get('params') or {}).items():
        if k in ('id', 'fx', 'start', 'end', 'track', 'enabled', 'keyframes') or k.startswith('_'): continue
        if types.get(k) in CONTENT and f"{spec['name']}:{k}" != 'messages:title': continue
        if v is None: clip.pop(k, None)
        else: clip[k] = v
    return clip


def is_transition(spec): return spec.get('category') == 'transition' or spec.get('track') == 'transitions'


def entry_clip(spec, preset, sample):
    """(clip, first frame, last frame) of a loop: the effect timed to fit about 2 s of the sample, with its content."""
    clip = {'fx': spec['name'], **_defaults(spec)}
    if preset: _apply_preset(clip, spec, preset)
    keys = {p['key']: p for p in spec.get('params', [])}
    for k, p in keys.items():
        if p.get('type') == 'media' and k in ('images', 'source') and not clip.get(k): clip[k] = str(sample / 'cards')
    if spec['name'] == 'captions': clip['words'] = str(sample / 'words.json')
    dd = float(spec.get('default_duration') or 3.0)
    if is_transition(spec):
        d = max(0.6, min(1.2, dd * 1.5)); start = T_CUT - d / 2
        if 'at' in keys: clip['at'] = T_CUT
        a, b = int(round((start - 0.4) * FPS)), int(round((start + d + 0.4) * FPS))
    elif spec.get('category') == 'grade' and spec.get('track') == 'grade':
        start, d = 0.0, 2.0; a, b = 0, int(round(d * FPS))           # looks: on for the whole loop
    else:
        d = max(1.2, min(1.9, dd)); start = 0.2
        a, b = 0, int(round(min(T_CUT, start + d + 0.3) * FPS))
    clip.update(start=round(start, 4), end=round(start + d, 4))
    return clip, a, b


def code_hash(name):
    """The effect function's source: editing an effect re-renders its loops (and only those)."""
    F = fx(); fn = F.EFFECTS.get(F.ALIASES.get(name, name), (None,))[0]
    try: src = inspect.getsource(fn)
    except (OSError, TypeError): src = name
    return hashlib.sha1(src.encode()).hexdigest()[:12]


def entries(catalog, keys=None, all_presets=False):
    """[(key, spec, preset or None)] in a stable order: effects first, then presets."""
    by = {s['name']: s for s in catalog['effects']}
    out, seen = [], set()
    def add(key):
        if key in seen: return
        name, _, pid = key.partition('__'); spec = by.get(name)
        if not spec: return
        preset = next((p for p in spec.get('presets') or [] if p.get('id') == pid), None) if pid else None
        if pid and not preset: return
        seen.add(key); out.append((key, spec, preset))
    if keys:
        for k in keys: add(k)
    else:
        for s in catalog['effects']: add(s['name'])
        if all_presets:
            for s in catalog['effects']:
                for p in s.get('presets') or []: add(f"{s['name']}__{p['id']}")
    return out


# ---------- rendering ----------
def _render_one(args):
    """One loop through render._job (the normal chunk renderer), then the frames are a finished MP4."""
    key, clip, a, b, sample, trk_path, grade, dst = args
    from . import render as R
    t0 = time.perf_counter()
    plan = R.load_plan({'effects': [dict(clip)]})
    tmp = str(dst) + '.part.mp4'
    _, _, _, _, warns = R._job(('fx', str(sample), a, b, W, H, FPS, plan, trk_path, tmp, 'thumb', None, grade, None))
    if not os.path.exists(tmp) or os.path.getsize(tmp) < 500: raise RuntimeError('no frames were written')
    for k in range(20):                     # the server may be streaming the old file: retry the swap briefly
        try: os.replace(tmp, dst); break
        except PermissionError:
            if k == 19: raise
            time.sleep(0.1)
    return key, time.perf_counter() - t0


def _save_index(path, index):
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(index, indent=0, sort_keys=True))
    for k in range(20):
        try: os.replace(tmp, path); return
        except PermissionError: time.sleep(0.1)
    os.replace(tmp, path)


def generate(out=DEFAULT_OUT, sample='synthetic', keys=None, all_presets=False, workers=None, force=False, resample=False,
             sample_at=None, log=log):
    T0 = time.perf_counter(); root = Path(out); root.mkdir(parents=True, exist_ok=True)
    folder, smeta = ensure_sample(root, sample, resample, sample_at, log)
    from .catalog import build
    catalog = build()
    settings = {'w': W, 'h': H, 'fps': FPS, 'v': LOOP_VERSION, 'sample': smeta['sig']}
    sub = root / ('v%d-' % LOOP_VERSION + hashlib.sha1(json.dumps(settings, sort_keys=True).encode()).hexdigest()[:10])
    sub.mkdir(exist_ok=True)
    for d in root.iterdir():                # older settings / samples: their loops can't be used any more
        if d.is_dir() and d.name.startswith('v') and d != sub: shutil.rmtree(d, ignore_errors=True)
    for f in list(sub.glob('*.part.mp4')) + list(sub.glob('*.tmp')): f.unlink(missing_ok=True)   # a stopped run's leftovers
    idx_f = sub / 'index.json'
    index = json.loads(idx_f.read_text()) if idx_f.exists() else {}
    index.update(version=1, w=W, h=H, fps=FPS, sample=smeta.get('kind'), dir=sub.name)
    index.setdefault('entries', {}); index.setdefault('failed', {})
    todo = []; sample_mp4 = folder / 'sample.mp4'
    want = entries(catalog, keys, all_presets)
    for key, spec, preset in want:
        clip, a, b = entry_clip(spec, preset, folder)
        h = hashlib.sha1(json.dumps([clip, a, b, code_hash(spec['name']), settings], sort_keys=True, default=str).encode()).hexdigest()[:16]
        have = index['entries'].get(key); bad = index['failed'].get(key)
        if not force and have and have.get('hash') == h and (sub / have['file']).exists(): continue
        if not force and bad and bad.get('hash') == h: continue
        todo.append((key, clip, a, b, h))
    log(f'thumbs: {len(want)} loops, {len(want) - len(todo)} up to date, {len(todo)} to render -> {sub}')
    emit('stage', stage='thumbs', msg=f'{len(todo)} of {len(want)} loops to render')
    done = 0; failed = 0; busy = 0.0
    if todo:
        from .track import track
        from .grade import plan_grade
        trk = track(str(sample_mp4), cuts=[T_CUT], log=log)
        trk_path = {'face': trk['face'], 'shot': trk['shot'], 'folder': trk['folder'], 'n': len(trk['shot']), 'shape': trk['conf'].shape}
        grade = plan_grade(str(sample_mp4), trk, 'creator')
        from .hw import profile
        n_w = workers or profile(log=log)['workers']
        n_w = max(1, min(n_w, len(todo)))
        jobs = {key: (key, clip, a, b, str(sample_mp4), trk_path, grade, str(sub / f'{_safe(key)}.mp4')) for key, clip, a, b, h in todo}
        hashes = {key: h for key, _, _, _, h in todo}

        def finished(key, secs=None, err=None):
            nonlocal done, failed, busy
            done += 1
            if err is None:
                f = sub / f'{_safe(key)}.mp4'; busy += secs or 0
                index['entries'][key] = {'file': f.name, 'hash': hashes[key], 'bytes': f.stat().st_size}
                index['failed'].pop(key, None)
            else:
                failed += 1; index['failed'][key] = {'hash': hashes[key], 'error': str(err)[-300:]}
                log(f'  {key}: failed ({str(err).splitlines()[-1][:160] if str(err) else type(err).__name__})')
            _save_index(idx_f, index)
            emit('progress', stage='thumbs', done=done, total=len(todo), key=key, ok=err is None)
            if done % max(1, len(todo) // 10) == 0 or done == len(todo): log(f'  {done}/{len(todo)} loops  {time.perf_counter() - T0:.1f}s')

        if n_w == 1:
            for args in jobs.values():
                try: k, s = _render_one(args); finished(k, s)
                except Exception as ex: finished(args[0], err=ex)
        else:
            with ProcessPoolExecutor(n_w) as ex:
                queue = list(jobs.values()); running = {}
                while queue or running:
                    while queue and len(running) < n_w * 2:
                        args = queue.pop(0); running[ex.submit(_render_one, args)] = args[0]
                    fin, _ = wait(list(running), return_when=FIRST_COMPLETED)
                    for fu in fin:
                        key = running.pop(fu)
                        try: k, s = fu.result(); finished(k, s)
                        except Exception as err: finished(key, err=err)
    total = sum(e.get('bytes', 0) for e in index['entries'].values())
    secs = time.perf_counter() - T0
    log(f'done: {done - failed} rendered, {failed} failed, {len(want) - len(todo)} cached in {secs:.1f}s '
        f'({busy / max(1, done - failed):.2f}s per loop per worker); cache {total / 1e6:.1f} MB in {len(index["entries"])} loops')
    emit('result', ok=True, out=str(sub), index=str(idx_f), rendered=done - failed, failed=failed, cached=len(want) - len(todo),
         seconds=round(secs, 2), bytes=total, loops=len(index['entries']))
    return index


def _safe(key):
    return ''.join(ch if ch.isalnum() or ch in '-_' else '-' for ch in key)


def main():
    json_cli()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', default=str(DEFAULT_OUT), help=f'cache folder (default {DEFAULT_OUT})')
    ap.add_argument('--sample', default='synthetic', help='synthetic (default) or a video to cut the sample from (pinned)')
    ap.add_argument('--sample-at', type=float, help='start of shot A in the sample video (default: 30 %% of it)')
    ap.add_argument('--resample', action='store_true', help='make the sample again (e.g. from another video)')
    ap.add_argument('--keys', help='fx or fx__preset keys separated by commas, or @file.json with a list')
    ap.add_argument('--all', action='store_true', help='every effect and every preset')
    ap.add_argument('--workers', type=int, help='parallel renders (default: the hardware profile)')
    ap.add_argument('--force', action='store_true', help='render every loop again')
    ap.add_argument('--normal-priority', action='store_true', help='do not lower the process priority')
    a = ap.parse_args()
    if not a.normal_priority: lower_priority()
    keys = None
    if a.keys:
        keys = json.loads(Path(a.keys[1:]).read_text(encoding='utf-8')) if a.keys.startswith('@') else [k.strip() for k in a.keys.split(',') if k.strip()]
    generate(a.out, a.sample, keys, a.all, a.workers, a.force, a.resample, a.sample_at)


if __name__ == '__main__':
    run_cli(main)

"""Assets for the editor's live preview (the browser compositor mirrors the renderer, it never re-computes these).

    python -m studio.preview_assets meta  <cut.mp4> <out.json> [--look creator] [--json]
    python -m studio.preview_assets matte <cut.mp4> <out_dir> --chunk 0 [--chunk 90 ...] [--width 288] [--json]
    python -m studio.preview_assets fonts <out_dir> [--kind bold ...] [--json]
    python -m studio.preview_assets clip  <video> <out.mp4> [--short 720] [--json]

meta   output size, fps, frame count, the smoothed face track and shot index of every frame (studio.track, no new
       tracking), which 90-frame matte chunks exist, and the plan grade's per-shot 1-D LUTs + saturation
       (studio.grade.plan_grade) - exactly what the renderer's Scene uses.
matte  the coarse person matte (ConfStore[i]: hi matte area-resized to the tracker's 288 px width) of each requested
       chunk as one grayscale PNG atlas: 10 columns x 9 rows of frames, row-major, frame k of the chunk at
       (k % 10, k // 10), plus the same atlas as raw bytes (<name>.r8.gz: gzip of b'RSM1' + uint32 LE width +
       uint32 LE height + one byte per pixel) that the browser inflates natively and uploads without decoding.
       Untracked chunks are skipped (the result lists what was written).
fonts  static TrueType instances of the variable fonts at the exact axes vendor/fx.py sets (Inter opsz/wght,
       Montserrat / Playfair wght), named <kind>.ttf, plus the static fonts copied as-is (--kind: only those). Browsers cannot set
       variation axes on canvas text, so the editor loads these to match the engine's typography.
clip   a light streaming copy of a video the plan plays (B-roll, live cards, media clips): H.264 at most --short px on
       its short side, a keyframe every half second (a seek decodes a few frames, not seconds of them), about 2 Mbps,
       faststart, AAC sound when it has some, the file's own timestamps. The live preview plays it; renders and
       exports keep reading the original.
"""
import argparse, base64, gzip, json, os, shutil, struct
from pathlib import Path

import cv2
import numpy as np

from .common import emit, json_cli, out_size, probe, run_cli, workdir

COLS = 10            # matte atlas columns (a 90-frame chunk is 10 x 9)


def _track_folder(video):
    """(folder, meta) of the existing track of this video (default backend first), or (None, None)."""
    from .track import BACKENDS, default_backend
    wd = workdir(video); be = default_backend()
    for b in [be] + [x for x in BACKENDS if x != be]:
        m = wd / f'track_{b}' / 'meta.json'
        if m.exists(): return m.parent, json.loads(m.read_text())
    return None, None


def meta(video, out, look='creator'):
    info = probe(video); fps = float(info['fps']); W, H = out_size(info['w'], info['h'], 1080)
    from .track import CHUNK, track
    folder, tm = _track_folder(video)
    backend = folder.name[len('track_'):] if folder else None
    trk = track(video, backend=backend, need=[], log=lambda *a, **k: None)   # need=[]: read what exists, never track
    n = len(trk['shot'])
    face = np.round(np.asarray(trk['face'], np.float64), 5)
    shot = np.asarray(trk['shot'])
    cuts = [int(i) for i in np.where(np.diff(shot) != 0)[0] + 1]
    chunks = sorted(int(p.stem[1:]) for p in Path(trk['folder']).glob('c*.npz'))
    grade = None
    if look not in (None, '', 'none'):
        from .grade import plan_grade
        g = plan_grade(video, trk, look)
        if g is not None:
            luts = np.ascontiguousarray(g['luts'].astype(np.uint8))              # (shots, 3, 256)
            grade = {'look': look, 'sat': float(g['sat']), 'shots': int(luts.shape[0]), 'luts': base64.b64encode(luts.tobytes()).decode()}
    tm = tm or {}
    doc = {'version': 1, 'W': W, 'H': H, 'fps': fps, 'n': n, 'src': [int(info['w']), int(info['h'])],
           'face': face.reshape(-1).tolist(), 'has_face': np.asarray(trk['has_face'], np.uint8).tolist(), 'cuts': cuts,
           'matte': {'backend': trk['backend'], 'chunk': CHUNK, 'chunks': chunks, 'shape': tm.get('shape'), 'hi': tm.get('hi'), 'cols': COLS},
           'grade': grade}
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    tmp = Path(str(out) + '.tmp'); tmp.write_text(json.dumps(doc, separators=(',', ':'))); os.replace(tmp, out)
    emit('result', ok=True, out=str(out), frames=n, chunks=len(chunks), shots=int(shot.max()) + 1 if n else 0)


def matte(video, out_dir, chunks, width=288):
    folder, tm = _track_folder(video)
    if folder is None:
        emit('result', ok=True, written=[], missing=list(chunks)); return
    from .track import CHUNK
    th, tw = tm['shape']; w = int(width) if width else tw; h = int(round(w * th / tw))
    out_dir = Path(out_dir); out_dir.mkdir(parents=True, exist_ok=True); written, missing = [], []
    for a in chunks:
        a = (int(a) // CHUNK) * CHUNK; f = folder / f'c{a:07d}.npz'
        if not f.exists(): missing.append(a); continue
        z = np.load(f)
        src = z['hi'] if 'hi' in z.files else z['conf']
        rows = (len(src) + COLS - 1) // COLS; atlas = np.zeros((rows * h, COLS * w), np.uint8)
        for k, m in enumerate(src):
            if m.shape != (th, tw): m = cv2.resize(m, (tw, th), interpolation=cv2.INTER_AREA)   # = ConfStore[i]
            if (w, h) != (tw, th): m = cv2.resize(m, (w, h), interpolation=cv2.INTER_AREA)
            r, c_ = divmod(k, COLS); atlas[r * h:(r + 1) * h, c_ * w:(c_ + 1) * w] = m
        dst = out_dir / f'c{a:07d}_w{w}.png'; tmp = out_dir / f'.c{a:07d}_w{w}.{os.getpid()}.tmp.png'
        cv2.imwrite(str(tmp), atlas, [cv2.IMWRITE_PNG_COMPRESSION, 3]); os.replace(tmp, dst)
        raw = out_dir / f'c{a:07d}_w{w}.r8.gz'; tmp = out_dir / f'.c{a:07d}_w{w}.{os.getpid()}.tmp.r8.gz'
        tmp.write_bytes(gzip.compress(b'RSM1' + struct.pack('<II', atlas.shape[1], atlas.shape[0]) + atlas.tobytes(), 3, mtime=0)); os.replace(tmp, raw)
        written.append({'chunk': a, 'file': str(dst), 'frames': int(len(src)), 'w': w, 'h': h})
    emit('result', ok=True, written=written, missing=missing)


def fonts(out_dir, kinds=None):
    from .common import fx
    F = fx(); out_dir = Path(out_dir); out_dir.mkdir(parents=True, exist_ok=True); done = {}
    for kind, path in F.FONT.items():
        if kinds and kind not in kinds: continue
        dst = out_dir / f'{kind}.ttf'
        if kind in F.WGHT:
            from fontTools.ttLib import TTFont
            from fontTools.varLib import instancer
            f = TTFont(path); axes = [a.axisTag for a in f['fvar'].axes]
            vals = dict(zip(axes, F.WGHT[kind]))                 # same order as PIL's set_variation_by_axes
            # in place: the font was loaded for this kind only (half the time of instancing a copy)
            inst = instancer.instantiateVariableFont(f, {a: vals.get(a, None) for a in axes if a in vals}, inplace=True)
            # a unique family per kind, so one page can load every instance side by side
            for rec in inst['name'].names:
                if rec.nameID in (1, 4, 16): rec.string = f'RS {kind}'
            tmp = out_dir / f'.{kind}.{os.getpid()}.tmp.ttf'; inst.save(str(tmp)); os.replace(tmp, dst)
        else:
            tmp = out_dir / f'.{kind}.{os.getpid()}.tmp.ttf'; shutil.copyfile(path, tmp); os.replace(tmp, dst)
        done[kind] = dst.name
    emit('result', ok=True, out=str(out_dir), fonts=done)


def clip(video, out, short=720):
    """the light copy of `video` at `out` (atomic: written next to it, then moved in place)"""
    import subprocess, time
    from .media import PROXY_ARGS, proxy_encoder
    from .common import tonemap_chain
    t0 = time.perf_counter(); out = Path(out); out.parent.mkdir(parents=True, exist_ok=True)
    info = probe(video); fps = float(info.get('fps') or 30)
    w, h = int(info['w']), int(info['h'])
    portrait = w <= h
    s = f"'trunc(min({short},i{'w' if portrait else 'h'})/2)*2'"
    size = f'w={s}:h=-2' if portrait else f'w=-2:h={s}'
    tm = (',' + tonemap_chain({'hdr': info.get('hdr')})) if info.get('hdr') else ''
    gop = max(1, int(round(fps / 2)))
    rate = {'libx264': ['-maxrate', '2M', '-bufsize', '4M'], 'h264_nvenc': ['-maxrate', '2M', '-bufsize', '4M']}
    tmp = out.with_name('.' + out.name + f'.{os.getpid()}.tmp.mp4')
    err = ''
    for enc in dict.fromkeys([proxy_encoder(), 'libx264']):
        pix = 'nv12' if enc in ('h264_qsv', 'h264_amf') else 'yuv420p'
        args = list(PROXY_ARGS[enc])
        if enc == 'libx264': args[args.index('-crf') + 1] = '26'
        cmd = ['ffmpeg', '-v', 'error', '-y', '-i', str(video), '-map', '0:v:0', '-map', '0:a:0?', '-vf', f'scale={size}{tm},format={pix}',
               *args, *rate.get(enc, []), '-g', str(gop), '-keyint_min', str(gop), *(['-sc_threshold', '0'] if enc == 'libx264' else []),
               '-fps_mode', 'passthrough', '-c:a', 'aac', '-b:a', '96k', '-ac', '2', '-movflags', '+faststart', str(tmp)]
        r = subprocess.run(cmd, capture_output=True, text=True, errors='replace')
        if r.returncode == 0 and tmp.exists() and tmp.stat().st_size > 0:
            os.replace(tmp, out)
            emit('result', ok=True, out=str(out), encoder=enc, bytes=out.stat().st_size, seconds=round(time.perf_counter() - t0, 2))
            return
        tmp.unlink(missing_ok=True); err = (r.stderr or '').strip()[-300:]
    raise RuntimeError(f'light copy failed: {err}')


def main():
    json_cli()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    a = sub.add_parser('meta'); a.add_argument('video'); a.add_argument('out'); a.add_argument('--look', default='creator')
    b = sub.add_parser('matte'); b.add_argument('video'); b.add_argument('out_dir'); b.add_argument('--chunk', action='append', type=int, default=[])
    b.add_argument('--width', type=int, default=288)
    c = sub.add_parser('fonts'); c.add_argument('out_dir'); c.add_argument('--kind', action='append', default=[])
    d = sub.add_parser('clip'); d.add_argument('video'); d.add_argument('out'); d.add_argument('--short', type=int, default=720)
    for p in (a, b, c, d): p.add_argument('--json', action='store_true')
    o = ap.parse_args()
    if o.cmd == 'meta': meta(o.video, o.out, o.look)
    elif o.cmd == 'matte': matte(o.video, o.out_dir, o.chunk, o.width)
    elif o.cmd == 'clip': clip(o.video, o.out, o.short)
    else: fonts(o.out_dir, o.kind)


if __name__ == '__main__':
    run_cli(main)

"""Fast parallel renderer for effect plans.

    python -m studio.render <video> <plan.json> <out.mp4> [--width 1080] [--workers N] [--encoder auto] [--draft] [--json]
    python -m studio.render <video> <plan.json> <check.png> --still 2.5,10,21.6 [--json]     (instant check frames)

How it is fast:
  * tracking (mask + face) is computed once per video and cached (studio.track)
  * frames with no active effect never enter Python float maths: decode -> encode
  * effect stretches are split into chunks rendered on all cores; chunks are encoded
    separately and joined with a stream copy (no second encode)
  * check frames seek straight to the frame instead of decoding the whole video
  * fixed 60-frame chunks are cached by content: editing one clip re-renders only the chunks it touches
Quality: the person mask is refined at output resolution with a fast guided filter,
so edges (hair, helmet) stay sharp when graphics sit behind the person.
"""
import argparse, copy, hashlib, json, math, os, re, shutil, subprocess, sys, tempfile, threading, time
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

import cv2
import numpy as np

from .common import CPUS, Frames, emit, fx, json_cli, load_json, log as _log, out_size, probe, run, run_cli, signature, workdir
from .pathmap import to_local
from .track import track
from . import effects_pro  # noqa: F401  (registers the reel-studio effects in every worker process)
for _m in ('effects_bg', 'filters', 'chroma', 'effects_objects'):   # optional effect packs (background replacement, image filters, chroma key, objects and depth)
    try: __import__(f'studio.{_m}')
    except ImportError: pass

GRID = 60          # render chunk size in frames (fixed grid -> stable cache keys)
LANE_ORDER = {'camera': 0, 'grade': 1, 'video': 3, 'transitions': 9}   # by row kind; overlay, text, captions, audio = 5
# effects that edit the picture where a tracked object is (studio/effects_objects.py): before everything else, so the
# object masks are in the frame's own space and camera moves / transitions apply on top (web anim.ts FIRST_FX)
OBJECT_FIRST = ('object-hide', 'object-spotlight', 'object-outline', 'object-sticker', 'object-front', 'depth-focus', 'depth-front')
ROW_RE = re.compile(r'^(camera|overlay|text|captions|transitions|grade|audio|video)(?:-[1-9]\d*)?$')

DRAFT_ARGS = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-threads', '2']   # preview: fast but no visible loss (SSIM ~0.99)
FINAL_X264 = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-maxrate', '30M', '-bufsize', '60M', '-threads', '2']   # finals: high quality, deliverable size (grain/noise can't blow up the bitrate)

PASS_CHUNK = 240   # frames per pass-through job
# matte edge: radius at 1/4 size, guided-filter eps, contrast gain. Tuned on hair/helmet edges with text behind the person.
MATTE = dict(zip(("r", "eps", "gain"), map(float, os.environ.get("RS_MATTE", "2 5e-4 2.6").split())))
MATTE["r"] = int(MATTE["r"])


def row_kind(track):
    """The kind of a row id: 'overlay-2' -> 'overlay' (docs/CONTRACT.md "Rows"); anything else is returned as is."""
    m = ROW_RE.match(str(track)); return m.group(1) if m else str(track)


def row_order(tracks, track):
    """Stacking order of a row inside its group (plan.tracks[row].order, default 0): higher draws on top."""
    try: o = float((tracks.get(track) or {}).get('order', 0) or 0)
    except (TypeError, ValueError, AttributeError): return 0.0
    return o if o == o and abs(o) != float('inf') else 0.0


# ---------- plan ----------
def project_dir(plan, video):
    """The <stem>.studio folder of a render: the plan's (versions live inside it) or the video's."""
    for p in ([Path(plan)] if isinstance(plan, (str, Path)) else []) + [Path(video)]:
        for d in [p.resolve().parent, *p.resolve().parent.parents][:4]:
            if d.name.endswith('.studio'): return d
    return workdir(video)


def text_context(plan, video, meta):
    """Fonts for the render's texts: the project (its user fonts) and the language (plan.lang, else the transcript's),
    which picks the Han fallback (vendor/textlayout.py); in the environment, so every worker sees them."""
    d = project_dir(plan, video); lang = meta.get('lang')
    if not lang:
        try: lang = json.loads((d / 'analysis.json').read_text(encoding='utf-8')).get('language')
        except (OSError, ValueError): lang = None
    fx().TL.set_context(d, lang)


def plan_meta(path_or_obj):
    """Top-level plan options: grade (creator|cinematic|natural|none), sfx (true/false), music (path), music_db."""
    p = json.loads(Path(path_or_obj).read_text(encoding='utf-8')) if isinstance(path_or_obj, (str, Path)) else path_or_obj
    p = to_local(p)                                             # paths written on another machine (REEL_PATH_MAP)
    meta = {k: v for k, v in p.items() if k != 'effects'} if isinstance(p, dict) else {}
    meta.setdefault('grade', 'none'); meta.setdefault('sfx', True)
    if 'tracks' in meta: meta['tracks'] = plan_tracks(meta)
    return meta


def plan_tracks(doc):
    """plan.tracks as a map {row id: entry}; a list of rows [{id, ...}] is the same thing."""
    tracks = (doc.get('tracks') or {}) if isinstance(doc, dict) else {}
    if isinstance(tracks, list):
        tracks = {t['id']: t for t in tracks if isinstance(t, dict) and isinstance(t.get('id'), str)}
    return tracks if isinstance(tracks, dict) else {}


def load_plan(path_or_obj):
    doc = json.loads(Path(path_or_obj).read_text(encoding='utf-8')) if isinstance(path_or_obj, (str, Path)) else path_or_obj
    doc = to_local(doc)                                         # paths written on another machine (REEL_PATH_MAP)
    plan = doc.get('effects', doc) if isinstance(doc, dict) else doc
    tracks = plan_tracks(doc)
    F = fx(); from . import effects_pro  # noqa: F401  (registers the reel-studio effects)
    plan = [{k: v for k, v in d.items() if not k.startswith('_')}                 # '_' keys are UI-only (e.g. _label)
            for d in plan if str(d.get('enabled', True)).lower() not in ('false', '0', 'no')]
    from .catalog import _category
    for d in plan:                                              # lane: explicit, else from the catalog category
        d.setdefault('track', _category(F.ALIASES.get(d['fx'], d['fx']))[1])
    on = lambda v: str(v).lower() in ('1', 'true', 'yes')
    solo = {k for k, v in tracks.items() if isinstance(v, dict) and on(v.get('solo'))}
    plan = [d for d in plan if not on((tracks.get(d['track']) or {}).get('mute')) and not on((tracks.get(d['track']) or {}).get('hidden'))
            and (not solo or d['track'] in solo)]                 # muted / hidden lanes, and solo, like an NLE
    for d in plan:
        d.setdefault('track', _category(F.ALIASES.get(d['fx'], d['fx']))[1])
    retime = getattr(F, 'RETIME_FX', ())                          # retiming effects replace the source frame: first in their lane
    # groups (camera, grade, video rows, layers, transitions), retiming effects first, then rows (a higher order draws
    # on top), then plan order (stable sort)
    plan.sort(key=lambda d: (-1 if str(d['fx']).lower().lstrip('/') in OBJECT_FIRST else LANE_ORDER.get(row_kind(d['track']), 5),
                             str(d['fx']).lower().lstrip('/') not in retime, row_order(tracks, d['track'])))
    for d in plan:
        name = d['fx'].lower().lstrip('/'); name = F.ALIASES.get(name, name)
        if name in F.LOOK_NAMES: name, look = F.LOOK_NAMES[name]; d.setdefault('look', look)
        if name not in F.EFFECTS: sys.exit(f"Unknown effect '{d['fx']}'.")
        d['fx'] = name
    return plan


def media_stills(spec, video):
    """The stills of a media list, in order: '@t' frames of this video, 'clip.mp4@t' frames of other clips, image
    files, video files (their frame at 1 s) and folders (every image / video inside, by name). Missing items are skipped."""
    F = fx(); out = []
    for src, t in F.media_items(spec):
        if t is None and os.path.isdir(src):
            names = sorted(n for n in os.listdir(src) if n.lower().endswith(F.IMAGE_EXT + F.VIDEO_EXT))
            out += [im for im in (F.read_still(os.path.join(src, n)) for n in names) if im is not None]
            continue
        im = F.read_still(src, t, str(video))
        if im is not None: out.append(im)
    return out


def resolve_refs(plan, video, fps):
    """images='@3.2|@15|clip.mp4@2|photo.png|folder' -> a folder of extracted stills (cached), so card effects can
    mix frames from this video, other clips, uploaded photos / screenshots and folders as references.
    A single folder is used as it is."""
    wd = workdir(video); F = fx()
    for d in plan:
        spec = d.get('images')
        if not spec or not isinstance(spec, str) or os.path.isdir(spec): continue
        items = F.media_items(spec)
        if not items: continue
        d['_spec'] = spec   # kept for live cards (refs live=1) and B-roll, which play clips from these times
        # files may be replaced under the same name (re-uploaded screenshot): their mtimes are part of the key
        stamp = '|'.join(str(os.path.getmtime(s)) if s and os.path.exists(s) else '' for s, _ in items)
        key = hashlib.sha1(f'{spec}#{stamp}'.encode()).hexdigest()[:10]; folder = wd / 'refs' / key
        if not folder.exists():
            tmp = wd / 'refs' / f'{key}.{os.getpid()}.part'; tmp.mkdir(parents=True, exist_ok=True)
            for j, im in enumerate(media_stills(spec, video)): im.save(tmp / f'{j:03d}.png')
            try: tmp.rename(folder)
            except OSError: shutil.rmtree(tmp, ignore_errors=True)    # another process made it first
        d['images'] = str(folder)
    return plan


# ---------- per-frame context ----------
class MaskBuffers:
    """Full-size float buffers reused every frame. On Windows a fresh 8 MB array costs ~5 ms of page faults;
    writing into a buffer that already exists is 3-5x faster and keeps parallel workers from fighting over the memory manager."""
    def __init__(self, W, H):
        self.A = np.empty((H, W), np.float32); self.B = np.empty((H, W), np.float32); self.g = np.empty((H, W), np.uint8)


def person_mask(gray_full, gray_small, conf_small, buf, out, r=8, eps=2e-3, gain=1.6):
    """Person matte at full resolution from the low-res model confidence.
    He et al. fast guided filter: the linear coefficients are solved at low res, then applied to the
    full-res image, so the matte follows real full-res edges (hair, helmet rim) instead of a blurry upscale.
    The contrast step (m - .5) * gain + .5 is folded into the coefficients."""
    box = lambda x: cv2.boxFilter(x, -1, (2 * r + 1, 2 * r + 1))
    I = gray_small; p = conf_small
    mI, mp_ = box(I), box(p)
    a = (box(cv2.multiply(I, p)) - cv2.multiply(mI, mp_)) / (box(cv2.multiply(I, I)) - cv2.multiply(mI, mI) + eps)
    b = mp_ - cv2.multiply(a, mI)
    H, W = gray_full.shape
    cv2.resize(box(a) * np.float32(gain / 255), (W, H), dst=buf.A, interpolation=cv2.INTER_LINEAR)
    cv2.resize(box(b) * np.float32(gain) + np.float32(0.5 - 0.5 * gain), (W, H), dst=buf.B, interpolation=cv2.INTER_LINEAR)
    cv2.multiply(buf.A, gray_full, dst=out, dtype=cv2.CV_32F); cv2.add(out, buf.B, dst=out)
    cv2.threshold(out, 1.0, 1.0, cv2.THRESH_TRUNC, dst=out); cv2.threshold(out, 0.0, 0.0, cv2.THRESH_TOZERO, dst=out)
    return out


class Scene:
    def __init__(self, src, W, H, trk, conf, grade=None, framing=None):
        self.F = fx(); self.W, self.H = W, H; self.trk = trk; self.conf = conf; self.src = src; self.grade = grade
        self.framing = framing; self.fr = np.empty((H, W, 3), np.uint8) if framing else None
        self.frames = Frames(src, None)                      # native size; we upscale ourselves and keep the native for guidance
        self.gs = (W // 4, H // 4)                           # guided-filter coefficient size (they are smooth; s=4 as in the paper)
        self.up_interp = cv2.INTER_LANCZOS4                  # upscaling small sources: Lanczos keeps them sharper (drafts use cubic)
        self.rgb = np.empty((H, W, 3), np.uint8); self.img = np.empty((H, W, 3), np.float32); self.m = np.empty((H, W), np.float32)
        self.u8 = np.empty((H, W, 3), np.uint8); self.buf = MaskBuffers(W, H); self.warnings = []

    def frame(self, i):
        """(output-size rgb uint8, native rgb uint8). The output-size array is a reused buffer."""
        nat = self.frames.get(i)
        if nat is None: return None, None
        nat = self.grade_at(i, nat)
        if (nat.shape[1], nat.shape[0]) == (self.W, self.H): out = nat
        else:
            up = self.W > nat.shape[1]
            out = cv2.resize(nat, (self.W, self.H), dst=self.rgb, interpolation=self.up_interp if up else cv2.INTER_AREA)
        if self.framing:                                     # reframed: the matte guidance is the reframed picture too
            out = reframe(out, self.framing, dst=self.fr); return out, out
        return out, nat

    def face_at(self, i):
        """face of frame i (fx, fy, fw) in output px, through the plan's framing"""
        fxn, fyn, fwn = self.trk['face'][min(max(0, i), len(self.trk['face']) - 1)]
        fx, fy, fw = float(fxn) * self.W, float(fyn) * self.H, max(float(fwn) * self.W, self.W * 0.05)
        if self.framing:
            M = framing_matrix(self.framing, self.W, self.H); fx, fy, fw = M[0, 0] * fx + M[0, 2], M[1, 1] * fy + M[1, 2], fw * M[0, 0]
        return fx, fy, fw

    def shot_at(self, i):
        return int(self.trk['shot'][min(max(0, i), len(self.trk['shot']) - 1)])

    def grade_at(self, i, rgb):
        """Colour-grade a camera frame of this video with its shot's LUT (studio.grade)."""
        if not self.grade: return rgb
        from .grade import apply
        s = int(self.trk['shot'][min(i, len(self.trk['shot']) - 1)]); return apply(rgb, self.grade['luts'][min(s, len(self.grade['luts']) - 1)], self.grade['sat'])

    def ctx(self, i, fps, rgb=None, nat=None, matte=True):
        F = self.F
        if rgb is None: rgb, nat = self.frame(i)
        if rgb is None: return None
        c = F.Ctx(); c.W, c.H, c.t, c.fps = self.W, self.H, i / fps, fps
        c.img = np.multiply(rgb, np.float32(1 / 255), out=self.img)
        ci = min(i, len(self.conf) - 1)
        gsm = cv2.resize(cv2.cvtColor(nat if nat is not None else rgb, cv2.COLOR_RGB2GRAY), self.gs, interpolation=cv2.INTER_AREA).astype(np.float32) * np.float32(1 / 255)
        conf = cv2.resize(np.asarray(self.conf[ci]), self.gs, interpolation=cv2.INTER_LINEAR).astype(np.float32) * np.float32(1 / 255)
        if self.framing: conf = reframe(conf, self.framing, cv2.INTER_LINEAR)
        cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY, dst=self.buf.g)
        if matte: c.m = person_mask(self.buf.g, gsm, conf, self.buf, self.m, **MATTE)
        else: self.m.fill(0); c.m = self.m                       # only colour filters active: no matte needed
        c.fx, c.fy, c.fw = self.face_at(ci)
        c.face_at, c.shot_at, c.n = self.face_at, self.shot_at, len(self.trk['face'])   # the whole track (steady push framing)
        c.reframe = (lambda im, fr=self.framing: reframe(im, fr)) if self.framing else None   # other frames of this video (transition sides)
        c.shot = int(self.trk['shot'][ci]); c.frame = i; c.src = self.src; c.grade_at = self.grade_at; c.warnings = self.warnings
        return c

    def to_u8(self, img):
        return cv2.convertScaleAbs(img, dst=self.u8, alpha=255.0)


def make_fxs(plan, fps, thumbs_from=None):
    F = fx(); fxs = [F.Fx(dict(d), fps) for d in plan]
    for f in fxs:
        if f.name in F.CARD_FX or f.name in getattr(F, 'PRO_CARD_FX', ()):
            folder = f.o.get('images'); has = folder and os.path.isdir(folder) and os.listdir(folder)
            f.cards = F.load_cards(folder, [] if has or not thumbs_from else thumbs_from())   # thumbs only as a fallback
    return fxs


def _thumbs(src, n=10):
    from PIL import Image
    fr = Frames(src, None); cnt = int(fr.cap.get(cv2.CAP_PROP_FRAME_COUNT)); out = []
    for j in range(n):
        f = fr.get(int(cnt * (j + 0.5) / n))
        if f is not None:
            h, w = f.shape[:2]; out.append(Image.fromarray(cv2.resize(f, (540, int(540 * h / w)), interpolation=cv2.INTER_AREA)))
    fr.close(); return out


def _needs_matte(act):
    """False when every active clip is an image filter that ignores the person matte (about half the frame cost), or a
    media clip (it only clears the matte where it covers the frame)."""
    from . import media_clip as MC
    act = [f for f in act if f.name != 'media' or MC.needs_matte(f.o)]     # pop_out needs the person
    try: from .filters import MATTE_FREE, needs_matte
    except ImportError: return True
    return any(f.name not in MATTE_FREE or needs_matte(f.name, f.o) for f in act)


EASE = {'linear': lambda x: x, 'in': lambda x: x * x, 'out': lambda x: 1 - (1 - x) ** 2,
        'inout': lambda x: x * x * (3 - 2 * x), 'hold': lambda x: 0.0}


def key_value(keys, lt):
    """Value of a keyframed param at clip-local time lt. keys: [[t, value, ease], ...]; ease shapes the segment that
    starts at that key (contract: Clip animation). Non-numeric values switch at keys (hold)."""
    keys = sorted(keys, key=lambda k: float(k[0]))
    if lt <= float(keys[0][0]): return keys[0][1]
    for (t0, v0, *e0), (t1, v1, *_) in zip(keys, keys[1:]):
        if float(t0) <= lt < float(t1):
            try: a, b = float(v0), float(v1)
            except (TypeError, ValueError): return v0
            x = (lt - float(t0)) / max(float(t1) - float(t0), 1e-6)
            return a + (b - a) * EASE.get((e0[0] if e0 else 'linear') or 'linear', EASE['linear'])(x)
    return keys[-1][1]


def clip_opacity(f, lt):
    """opacity x keyframed opacity x fade in/out (contract: Clip animation)."""
    kf = f.o.get('keyframes') if isinstance(f.o.get('keyframes'), dict) else {}
    a = float(key_value(kf['opacity'], lt)) if kf.get('opacity') else float(1 if f.o.get('opacity') in (None, '') else f.o['opacity'])
    fi, fo = float(f.o.get('fade_in', 0) or 0), float(f.o.get('fade_out', 0) or 0)
    if fi > 0: a *= min(1.0, lt / fi)
    if fo > 0: a *= min(1.0, (f.d - lt) / fo)
    return max(0.0, min(1.0, a))


KEEP_STATE = {'clips', 'clip', 'src', 'zone', 'dy', 'bg', 'anchor', 'frames', 'kb', 'burn'}   # per-clip state that does not depend on animated params
LAYER_KEYS = ('layer_x', 'layer_y', 'layer_scale')        # the layer transform: applied while compositing, cached drawings stay valid


def _num(v, d):
    try: return d if v in (None, '') else float(v)
    except (TypeError, ValueError): return d


def layer_xf(f, W, H):
    """(scale, tx, ty) of a clip's layer transform in output px, or None: its graphics are scaled by layer_scale about
    the frame centre, then moved by (layer_x, layer_y) fractions of the frame (vendor/fx.py LAYER_FX, contract
    "Stage transforms"). The live preview applies the same matrix (web/src/preview/compositor.ts)."""
    if f.name not in fx().LAYER_FX: return None
    s = max(0.05, _num(f.o.get('layer_scale'), 1.0)); x, y = _num(f.o.get('layer_x'), 0.0), _num(f.o.get('layer_y'), 0.0)
    if abs(s - 1) < 1e-4 and abs(x) < 1e-5 and abs(y) < 1e-5: return None
    return s, (1 - s) * W / 2 + x * W, (1 - s) * H / 2 + y * H


def flush_lift(c):
    """A layer an effect lifted over the Video rows (chroma-key mode=transparent: the person, so a clip on a Video row
    becomes their background) is composited when the frame leaves the Video group, or at the end."""
    lift = getattr(c, 'lift', None)
    if lift is not None:
        c.lift = None; lift()


def apply_fx(c, fxs, t):
    F = fx(); act = [f for f in fxs if f.start <= t < f.end]
    c.lift = None
    for f in act:
        if c.lift is not None and LANE_ORDER.get(row_kind(f.o.get('track', '')), 5) > LANE_ORDER['video']: flush_lift(c)
        c.lt = t - f.start
        kf = f.o.get('keyframes')
        if isinstance(kf, dict):                                # animate params: set this frame's values before drawing
            changed = False
            for k, keys in kf.items():
                if k != 'opacity' and keys:
                    v = key_value(keys, c.lt)
                    if f.o.get(k) != v: f.o[k] = v; changed = changed or k not in LAYER_KEYS
            if changed:                                         # drop drawings cached with the old values (keep open media)
                for key in [k for k in f.state if k not in KEEP_STATE]: del f.state[key]
        a = clip_opacity(f, c.lt); c.cur_fx = f.o.get('id') or f.name
        if a <= 0.001: continue
        c.xf = layer_xf(f, c.W, c.H)
        try:
            if a >= 0.999:
                F.EFFECTS[f.name][0](c, f); continue
            before = c.img.copy()                               # partial opacity: mix the effect's result over the frame before it
            F.EFFECTS[f.name][0](c, f)
            c.img = cv2.addWeighted(c.img.astype(np.float32), a, before, 1 - a, 0)
        finally:
            c.xf = None
    flush_lift(c)
    return len(act) > 0


# ---------- framing (plan.framing): the base video moved / scaled on the stage ----------
def framing_of(meta):
    """plan.framing {zoom, x, y} -> (zoom, x, y) or None for the identity. The picture is scaled by zoom about the
    frame centre, then moved by (x, y) fractions of the frame; outside the moved picture is black (only when the
    video was shrunk below the frame on purpose). Every frame of the edited video gets it: the camera frames, the
    sides of transitions, the matte and the face track, so effects follow the reframed person."""
    fr = meta.get('framing') if isinstance(meta, dict) else None
    if not isinstance(fr, dict): return None
    z = min(8.0, max(0.1, _num(fr.get('zoom'), 1.0))); x, y = _num(fr.get('x'), 0.0), _num(fr.get('y'), 0.0)
    if abs(z - 1) < 1e-4 and abs(x) < 1e-5 and abs(y) < 1e-5: return None
    return z, x, y


def framing_matrix(fr, W, H):
    """2x3 forward matrix of a framing (zoom, x, y) for a W x H image."""
    z, x, y = fr
    return np.float32([[z, 0, (1 - z) * W / 2 + x * W], [0, z, (1 - z) * H / 2 + y * H]])


def reframe(img, fr, interp=cv2.INTER_CUBIC, dst=None):
    """An image (rgb, matte, confidence) through the framing, same size; black / zero outside the moved picture."""
    h, w = img.shape[:2]
    return cv2.warpAffine(img, framing_matrix(fr, w, h), (w, h), dst=dst, flags=interp, borderMode=cv2.BORDER_CONSTANT, borderValue=0)


def to_u8(img): return cv2.convertScaleAbs(img, alpha=255.0)


# ---------- jobs ----------
def encoder_cmd(W, H, fps, dst, encoder):
    from .hw import ENC_ARGS
    base = ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', f'{fps:.6g}', '-i', '-']
    pix = ['-pix_fmt', 'nv12'] if encoder in ('h264_qsv', 'h264_amf') else ['-pix_fmt', 'yuv420p']
    if isinstance(encoder, dict):                               # an export segment: the preset's reframe + codec (studio.export)
        return base + ['-filter_complex', encoder['vf'], '-map', '[v]', '-an', *encoder['args'], str(dst)]
    args = DRAFT_ARGS if encoder == 'draft' else FINAL_X264 if encoder == 'libx264' else ENC_ARGS[encoder]
    return base + args + pix + ['-color_range', 'tv', '-video_track_timescale', '30000', '-an', str(dst)]


class _BoxRecorder:
    """Records, while a still is drawn, where each clip composited something IN FRONT of the person (fx.comp with
    behind=False): its box in output px, from the layer's own alpha. The checks of what covers the face / chest /
    hands read it (studio/body.py cover). Only effects that draw through fx.comp / fx.place are seen."""

    def __init__(self):
        self.F = fx()
        self.orig = self.F.comp
        self.boxes = {}
        rec = self

        def comp(c, layer, x, y, alpha=1.0, behind=False, guard=False):
            if not behind and alpha > 0.05:
                try:
                    from PIL import Image
                    L = np.asarray(layer.convert('RGBA') if isinstance(layer, Image.Image) and layer.mode != 'RGBA' else layer)
                    if L.ndim == 3 and L.shape[2] == 4:
                        s, tx, ty = getattr(c, 'xf', None) or (1.0, 0.0, 0.0)
                        al = L[..., 3]
                        ys, xs = np.nonzero(al > (12 if al.dtype == np.uint8 else 0.05))
                        if len(xs):
                            x0, y0 = x * s + tx + xs.min() * s, y * s + ty + ys.min() * s
                            x1, y1 = x * s + tx + (xs.max() + 1) * s, y * s + ty + (ys.max() + 1) * s
                            k = str(getattr(c, 'cur_fx', '') or '')
                            b = rec.boxes.get(k)
                            rec.boxes[k] = [min(b[0], x0), min(b[1], y0), max(b[2], x1), max(b[3], y1)] if b else [x0, y0, x1, y1]
                except Exception:
                    pass
            return rec.orig(c, layer, x, y, alpha, behind, guard)
        self.F.comp = comp

    def begin(self):
        self.boxes = {}

    def write(self, path, c, t):
        W, H = c.W, c.H
        boxes = {k: [max(0.0, b[0] / W), max(0.0, b[1] / H), min(1.0, b[2] / W), min(1.0, b[3] / H)] for k, b in self.boxes.items() if k}
        Path(path).write_text(json.dumps({'t': round(t, 3), 'W': W, 'H': H, 'boxes': boxes}), encoding='utf-8')

    def close(self):
        self.F.comp = self.orig


def _job(args):
    (kind, src, a, b, W, H, fps, plan, trk_path, dst, encoder, stills, grade, framing) = args
    cv2.setNumThreads(2); t0 = time.perf_counter()
    trk = trk_path                                               # dict(face, shot, folder, n, shape) - small
    from .track import ConfStore
    conf = ConfStore(trk['folder'], trk['n'], trk['shape'])
    sc = Scene(src, W, H, trk, conf, grade, framing)
    if encoder == 'draft': sc.up_interp = cv2.INTER_CUBIC
    # opt-in ffmpeg-only pass-through: same pixels (~1.5 levels), but not faster after the Python optimisations
    if kind == 'pass' and os.environ.get('RS_PASS', 'python') == 'ffmpeg' and not framing and isinstance(encoder, str):
        return _pass_ffmpeg(src, a, b, W, H, fps, trk, dst, encoder, grade, t0)
    if kind == 'pass':
        enc = subprocess.Popen(encoder_cmd(W, H, fps, dst, encoder), stdin=subprocess.PIPE)
        for i in range(a, b):
            f, _ = sc.frame(i)
            if f is None: break
            enc.stdin.write(memoryview(np.ascontiguousarray(f)))
        enc.stdin.close(); enc.wait(); return kind, a, b, time.perf_counter() - t0, []
    fxs = make_fxs(plan, fps, lambda: _thumbs(src)); t_setup0 = time.perf_counter()
    # warm up effects that began before this chunk (cached assets, freeze frames) on their own first frame; effects
    # that start on the same frame share its decode and matte, each on a fresh copy (as if alone)
    warm = {}
    for f in fxs:
        k0 = int(round(f.start * fps))
        if f.name == 'media': continue                           # media clips keep no drawing state: nothing to warm up
        if k0 < a and f.end * fps > a:
            if k0 not in warm:
                c = sc.ctx(k0, fps); warm[k0] = None if c is None else (c, c.img.copy(), c.m.copy())
            if warm[k0] is None: continue
            base, img, m = warm[k0]; c = copy.copy(base); c.img, c.m, c.lt = img.copy(), m.copy(), 0.0
            fx().EFFECTS[f.name][0](c, f)
    del warm
    if stills is not None:
        rec = _BoxRecorder() if os.environ.get('REEL_STILL_BOXES') == '1' else None
        for i in range(a, b):
            c = sc.ctx(i, fps)
            if rec: rec.begin()
            apply_fx(c, fxs, i / fps)
            if not cv2.imwrite(stills[i], cv2.cvtColor(sc.to_u8(c.img), cv2.COLOR_RGB2BGR)): raise IOError(f'could not write {stills[i]}')
            if rec: rec.write(stills[i] + '.boxes.json', c, i / fps)
        if rec: rec.close()
        return kind, a, b, time.perf_counter() - t0, sc.warnings
    enc = subprocess.Popen(encoder_cmd(W, H, fps, dst, encoder), stdin=subprocess.PIPE)
    t_first = None
    for i in range(a, b):
        rgb, nat = sc.frame(i)
        if t_first is None: t_first = time.perf_counter()
        if rgb is None: break
        t = i / fps
        act = [f for f in fxs if f.start <= t < f.end]
        if act:
            c = sc.ctx(i, fps, rgb, nat, matte=_needs_matte(act)); apply_fx(c, fxs, t); rgb = sc.to_u8(c.img)
        enc.stdin.write(memoryview(np.ascontiguousarray(rgb)))
    enc.stdin.close(); enc.wait()
    if os.environ.get('RS_DEBUG'):
        print(f'job {a}-{b}: init {t_setup0 - t0:.2f}s warm+seek {t_first - t_setup0:.2f}s frames {time.perf_counter() - t_first:.2f}s '
              f'(cpu {time.process_time():.1f}s{_child_cpu()})', flush=True)
    return kind, a, b, time.perf_counter() - t0, sc.warnings


def _child_cpu():
    """', encoder cpu Ns' (the ffmpeg processes this worker started), where the OS reports it."""
    try: import resource
    except ImportError: return ''
    r = resource.getrusage(resource.RUSAGE_CHILDREN); return f', encoder cpu {r.ru_utime + r.ru_stime:.1f}s'


def _pass_ffmpeg(src, a, b, W, H, fps, trk, dst, encoder, grade, t0):
    """Frames with no effect: one ffmpeg process decodes, scales (Keys cubic, like the Python path), grades with the
    shot's 3-D LUT and encodes - multi-threaded C instead of Python, same pixels within ~1 level."""
    from .hw import ENC_ARGS
    vf = [f"select='between(n\\,{a}\\,{b - 1})'", 'setpts=N/FRAME_RATE/TB']
    if grade:                                                    # grade at source size (like the Python path), then scale
        from .grade import to_cube
        s = int(trk['shot'][a]); cube = Path(dst).with_suffix(f'.s{s}.cube')
        to_cube(grade['luts'][min(s, len(grade['luts']) - 1)], grade['sat'], cube)
        vf.append(f"lut3d=file='{cube.as_posix().replace(':', chr(92) + ':')}':interp=tetrahedral")
    vf.append(f'scale={W}:{H}:flags=bicubic:param0=0:param1=0.75')
    pix = 'nv12' if encoder in ('h264_qsv', 'h264_amf') else 'yuv420p'
    seek = max(0.0, a / fps - 3.0)                                 # fast seek near, then exact frame selection
    first = int(round(seek * fps))
    vf[0] = f"select='between(n\\,{a - first}\\,{b - 1 - first})'"
    run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{seek:.6f}', '-i', src, '-an', '-vf', ','.join(vf) + f',format={pix}',
         '-r', f'{fps:.6g}', '-frames:v', str(b - a), *ENC_ARGS[encoder], '-pix_fmt', pix, '-color_range', 'tv',
         '-video_track_timescale', '30000', str(dst)])
    return 'pass', a, b, time.perf_counter() - t0, []


FRAMING_TEXT = {'cut': 'cuts the face off at the bottom', 'low': 'leaves the face too low in the frame', 'hidden': 'puts the face under the panel'}


def summarize_warnings(ws, log=_log):
    """One line per effect whose small elements ended up mostly hidden behind the person (unreadable), and per push /
    split layout that cuts the face off, leaves it below 85 % of the frame height or under its panel
    (studio.pushframe.check)."""
    out = {}
    for w in ws:
        if w.get('kind') == 'framing':
            o = out.setdefault(('framing', w['fx']), {'kind': 'framing', 'fx': w['fx'], 'issue': w['issue'], 'from': w['t'], 'to': w['t'],
                                                       'face_y': w['face_y'], 'max_cut': 0.0, 'frames': 0})
            o['face_y'] = max(o['face_y'], w['face_y']); o['max_cut'] = max(o['max_cut'], w.get('cut', 0.0))
            if w['issue'] == 'cut': o['issue'] = 'cut'
        else:
            o = out.setdefault(('legibility', w['fx']), {'kind': 'legibility', 'fx': w['fx'], 'from': w['t'], 'to': w['t'], 'max_hidden': 0.0, 'frames': 0})
            o['max_hidden'] = max(o['max_hidden'], w['hidden'])
        o['from'] = min(o['from'], w['t']); o['to'] = max(o['to'], w['t']); o['frames'] += 1
    for o in out.values():
        if o['kind'] == 'framing':
            log(f"  WARNING framing: '{o['fx']}' {FRAMING_TEXT.get(o['issue'], o['issue'])} at {o['from']:.2f}-{o['to']:.2f}s "
                f"(face centre at {o['face_y']:.0%} of the height): move it with frame_y / frame_zoom")
        else:
            log(f"  WARNING legibility: '{o['fx']}' is up to {o['max_hidden']:.0%} hidden behind the person at {o['from']:.2f}-{o['to']:.2f}s")
        emit('warning', **o)
    return list(out.values())


def plan_jobs(n, fps, plan, workers, shot=None):
    """Fixed 60-frame grid: a chunk is 'fx' if any frame has an active effect, else 'pass'. Stable boundaries make
    chunk results cacheable across plan edits."""
    active = np.zeros(n, bool)
    for d in plan:
        active[max(0, int(math.floor(float(d['start']) * fps))):min(n, int(math.ceil(float(d['end']) * fps)))] = True
    jobs = [('fx' if active[g:min(n, g + GRID)].any() else 'pass', g, min(n, g + GRID)) for g in range(0, n, GRID)]
    return jobs, int(active.sum())


VIDEO_CODE = ('render.py', 'effects_pro.py', 'effects_bg.py', 'filters.py', 'chroma.py', 'effects_objects.py', 'objects.py', 'motion.py', 'grade.py', 'track.py', 'common.py', 'matting.py', 'media_clip.py', '../vendor/fx.py', '../vendor/textlayout.py')
AUDIO_CODE = ('sfx.py', 'music.py', 'master.py', 'audio.py', 'voice.py', 'voice_dsp.py', 'audio_fx.py', 'media_clip.py',
              'sound/engine.py', 'sound/bank.py', 'sound/presets.py', 'sound/dsp.py', 'sound/packs.py', 'sound/bank/ORIGIN.json', 'sound/bank/VETOED.json')
_CODE_VER = {}
def code_version(files=VIDEO_CODE):
    """Changes whenever the code that produces a cached result changes (video chunks / audio mix)."""
    if files not in _CODE_VER:
        root = Path(__file__).resolve().parent; h = hashlib.sha1()
        for name in files:
            f = (root / name).resolve()
            if f.exists(): st = f.stat(); h.update(f'{name}:{st.st_size}:{int(st.st_mtime)}'.encode())
        _CODE_VER[files] = h.hexdigest()[:12]
    return _CODE_VER[files]


def font_sig(fxs):
    """The files the chunk's font params draw with (a substitute while offline, a replaced user font: new key).
    Resolving here also downloads a catalogue font once, before the workers start."""
    out = []
    for d in fxs:
        v = d.get('font')
        if not isinstance(v, str) or not v or v in fx().TL.KINDS: continue
        r = fx().TL.resolve(v)
        if r:
            try: st = os.stat(r[0]); out.append([v, r[0], st.st_size, int(st.st_mtime), r[5]])
            except OSError: out.append([v, r[0], r[5]])
    return out


def chunk_key(kind, a, b, fps, plan, W, H, encoder, grade, trk, vid_sig, framing=None):
    """Content key of one rendered chunk: everything that can change its pixels."""
    t0, t1 = a / fps, b / fps
    fxs = [d for d in plan if float(d['start']) < t1 and float(d['end']) > t0] if kind == 'fx' else []
    shots = sorted({int(x) for x in trk['shot'][a:b]})
    g = None if not grade else [grade['look'], grade['sat']] + [grade['luts'][min(s_, len(grade['luts']) - 1)].tobytes().hex()[:64] for s_ in shots]
    face = np.round(trk['face'][a:b], 4).tobytes().hex() if kind == 'fx' else ''
    blob = json.dumps([code_version(), vid_sig, kind, a, b, W, H, encoder, g, fxs, hashlib.sha1(face.encode()).hexdigest()] + ([list(framing)] if framing else [])
                      + ([fs] if (fs := font_sig(fxs)) else []),
                      sort_keys=True, default=str)
    return hashlib.sha1(blob.encode()).hexdigest()[:20]


RENDER_KEEP, AUDIO_KEEP = 3, 4     # renders / mixes a cache folder keeps (keep_recent)


def keep_recent(folder, names, history, pattern='*.mp4'):
    """Cache housekeeping: keep the files the last `history` runs used (their names in <folder>/recent.json) and
    delete the rest, so a render or export of another version, preset or loudness does not throw away the chunks the
    previous one will need again."""
    folder = Path(folder); idx = folder / 'recent.json'; names = sorted(set(names))
    try: runs = [sorted(r) for r in json.loads(idx.read_text(encoding='utf-8')) if isinstance(r, list)]
    except (OSError, ValueError): runs = []
    runs = ([r for r in runs if r != names] + [names])[-max(1, int(history)):]
    keep = {n for r in runs for n in r}
    try:                                                         # housekeeping never fails a render (Windows: a file in use)
        for f in folder.glob(pattern):
            if f.name not in keep: f.unlink(missing_ok=True)
        part = idx.with_name(f'recent.{os.getpid()}.{threading.get_ident()}.part')
        part.write_text(json.dumps(runs), encoding='utf-8'); os.replace(part, idx)
    except OSError:
        pass
    return keep


def bed_db(lane):
    """Volume of an audio bed (plan.tracks.voice / music / sfx) in dB; -inf when muted."""
    if str(lane.get('mute')).lower() in ('1', 'true', 'yes'): return float('-inf')
    try: return float(lane.get('gain_db', 0) or 0)
    except (TypeError, ValueError): return 0.0


def sound_parts(plan, meta):
    """What the mix is made of, from a loaded plan: (sound-effect events, music settings, lane(k) -> bed entry).
    Shared by the export's mix_audio and the editor's live soundtrack (studio.soundtrack), so both hear the same."""
    from . import sfx as SFX
    tracks = meta.get('tracks') or {}; on = lambda v: str(v).lower() in ('1', 'true', 'yes')
    lane = lambda k: tracks.get(k) if isinstance(tracks.get(k), dict) else {}
    sfx_on = not on(lane('sfx').get('mute'))
    ev = SFX.events(plan) if meta.get('sfx') and sfx_on else []
    acfg = meta.get('audio') if isinstance(meta.get('audio'), dict) else {}
    if sfx_on and hasattr(SFX, 'placed'): ev += SFX.placed(acfg.get('sounds'))      # free placements (plan.audio.sounds)
    mcfg = meta.get('music'); mcfg = {'file': mcfg} if isinstance(mcfg, str) else dict(mcfg or {})
    if on(lane('music').get('mute')): mcfg = {}
    if mcfg.get('file') and on(mcfg.get('riser')) and sfx_on:                       # reverse cymbal into each hit + sub drop on it
        from .music import music_marks
        for h in music_marks(plan, mcfg)[0]:
            ev += [SFX._on(h, 'reverse_cymbal', {}, -9), (h, 'sub_drop', {}, -7)]
    return sorted(ev, key=lambda x: x[0]), mcfg, lane


def sfx_options(meta, video, lane):
    """studio.sfx.render_track options of a plan: sample pack folder, SFX lane volume, `sfx_bank` (the effects' sounds
    from the bank) and the active private sound pack (`sound_pack`, a pack of THIS project: studio/sound/packs.py)."""
    kw = {'sample_dir': meta.get('sfx_dir')}
    if lane('sfx').get('gain_db'): kw['bus_db'] = float(lane('sfx')['gain_db'])   # SFX lane volume
    if str(meta.get('sfx_bank', '')).lower() in ('1', 'true', 'yes'): kw['bank'] = True
    if meta.get('sound_pack'):
        from .sound import packs as P
        kw['pack'] = P.load(P.project_of(video), meta['sound_pack'])
    return kw


def pack_signature(meta, video):
    if not meta.get('sound_pack'): return None
    from .sound import packs as P
    p = P.load(P.project_of(video), meta['sound_pack'])
    return p.signature() if p else 'missing'


def mix_audio(video, plan, meta, duration, tmp, log=_log):
    """Voice + sound design (+ music arranged to the edit, ducked under the voice) -> one master
    (expander, glue, level, limiter). Cached by content in <video>.studio/audio_cache. Returns the .m4a path or None."""
    acodec = run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', video]).stdout.strip()
    if not acodec: return None
    vsig = signature(video)
    from . import sfx as SFX
    from .master import PRESETS, master
    ev, mcfg, lane = sound_parts(plan, meta); on = lambda v: str(v).lower() in ('1', 'true', 'yes')
    msig = signature(mcfg['file']) if mcfg.get('file') and os.path.exists(str(mcfg['file'])) else ''
    from . import media_clip as MC
    heard = MC.audible(plan)                                          # media clips with sound (studio/media_clip.py)
    mkey = [{k: v for k, v in d.items() if k != '_tl'} | {'_tl': hashlib.sha1(json.dumps(d.get('_tl'), default=str).encode()).hexdigest()[:12]} for d in heard]
    akey = hashlib.sha1(json.dumps([code_version(AUDIO_CODE), vsig, ev, mcfg, msig, mkey, {k: meta.get(k) for k in ('loudness', 'ceiling', 'audio', 'sfx_dir', 'music_db', 'tracks', 'sfx_bank', 'sound_pack')},
                                    pack_signature(meta, video)],
                                   sort_keys=True, default=str).encode()).hexdigest()[:20]
    acache = workdir(video) / 'audio_cache'; acache.mkdir(exist_ok=True); amix = acache / f'{akey}.m4a'
    if amix.exists():
        keep_recent(acache, [amix.name], AUDIO_KEEP, '*.m4a')
        log('  audio: unchanged, reusing the mix'); return amix
    music = None; music_db = float(meta.get('music_db', -22))
    if mcfg.get('file') and os.path.exists(str(mcfg['file'])):   # arrange the track to the edit, level it to the voice
        from .music import arrange, music_marks
        from .master import integrated, music_gain_db
        hits, drops = music_marks(plan, mcfg)
        music = Path(tmp) / 'music.wav'
        arrange(mcfg['file'], music, duration, hits, drops, ending=mcfg.get('ending', 'fade'), log=log, build=on(mcfg.get('build')),
                builds=mcfg.get('builds') or (), stops=mcfg.get('stops') or (), stop_len=float(mcfg.get('stop_len', 0.6)))
        voice_lufs, _ = integrated(video); music_lufs, _ = integrated(music)
        music_db = music_gain_db(voice_lufs, music_lufs, float(mcfg.get('under_voice', 9)))   # 9 LU under the voice: felt, not masking; no voice: the music leads
        music_db += float(lane('music').get('gain_db', 0) or 0)              # Music lane volume
    kw = sfx_options(meta, video, lane)
    sfx_wav = SFX.render_track(ev, duration, Path(tmp) / 'sfx.wav', **kw) if ev else None
    if heard:                                                         # media clip sound joins the effects bus, levelled to the voice
        from .master import integrated
        vl = integrated(video)[0]
        bed = MC.audio_bed(heard, duration, Path(tmp) / 'media.wav', tl=MC.timeline_of(video), voice_lufs=vl if vl > -60 else None,
                           tracks=meta.get('tracks'), log=log)
        sfx_wav = MC.mix_with(sfx_wav, bed, Path(tmp) / 'sfx_media.wav')
    loud = meta.get('loudness', 'loud'); target = PRESETS.get(loud) if isinstance(loud, str) else float(loud)
    log(f'  audio: {len(ev)} sound effects' + (f' + music {Path(mcfg["file"]).name} at {music_db:.1f} dB, ducked under the voice' if music else ''))
    import inspect
    mkw = {'audio': meta['audio']} if meta.get('audio') and 'audio' in inspect.signature(master).parameters else {}
    if music: mkw['music_opts'] = {k: v for k, v in mcfg.items() if k.startswith('duck_')}
    if bed_db(lane('voice')): mkw['voice_db'] = bed_db(lane('voice'))      # Voice bed volume / mute
    master(video, Path(tmp) / 'mix.m4a', sfx_wav, music, target, float(meta.get('ceiling', -1.0)), music_db,
           float(mcfg.get('duck', 4)), float(mcfg.get('carve', 4)), log=log, **mkw)
    shutil.move(str(Path(tmp) / 'mix.m4a'), amix)
    keep_recent(acache, [amix.name], AUDIO_KEEP, '*.m4a')            # the latest few mixes (versions, export loudness)
    return amix


class Run:
    """One render of a cut and plan at one size, in steps an export can drive on its own: prepare (plan, track,
    grade, chunk keys), chunks (renders what is not cached) or segments (an export's groups of chunks, straight into
    its encoder), sound (the mix, in a thread next to the frames: it needs none of them) and join (stream copy of the
    chunks + the mix). `stages` holds the wall seconds of every step."""
    def __init__(self, video, plan, width=1080, workers=None, encoder='auto', stills=None, draft=False, log=_log):
        T0 = time.perf_counter(); self.log = log; self.stages = {}; self.video = video = str(video)
        info = probe(video); fps = self.fps = info['fps']
        if fps > 31: sys.exit('Source above 30 fps: run it through `studio.cut` first (it outputs CFR 30).')
        W, H = self.W, self.H = out_size(info['w'], info['h'], width)
        self.meta = plan_meta(plan); text_context(plan, video, self.meta)
        plan = self.plan = resolve_refs(load_plan(plan), video, fps)
        from .objects import stamp
        stamp(plan, video)                                       # object / depth clips: cached chunks follow their track
        from . import media_clip as MC
        MC.attach(plan, video)                                   # synced media clips get the cut's timeline, files their stamp
        need = set()                                             # only frames inside effect windows need tracking
        if stills:
            need = {int(round(float(t) * fps)) + k for t in stills for k in (-1, 0, 1)}
        else:
            for d in plan:
                if not MC.needs_track(d): continue               # a media clip only needs the face to make room (split + push)
                need.update(range(max(0, int(float(d['start']) * fps) - 3), int(math.ceil(float(d['end']) * fps)) + 3))
        t = self._lap('setup', T0)
        trk = self.trk = track(video, need=sorted(need), log=log)
        self.trk_path = {'face': trk['face'], 'shot': trk['shot'], 'folder': trk['folder'], 'n': len(trk['shot']), 'shape': trk['conf'].shape}
        t = self._lap('track', t)
        from .hw import profile, render_workers
        prof = profile(log=log); n = self.n = len(trk['shot'])
        self.workers = workers or render_workers(prof)           # measured per machine (studio.hw)
        encoder = prof['encoder'] if encoder == 'auto' else {'x264': 'libx264', 'qsv': 'h264_qsv', 'nvenc': 'h264_nvenc', 'amf': 'h264_amf'}.get(encoder, encoder)
        if draft: encoder = 'draft'                              # editor preview: fast encode (size comes from --width)
        self.encoder = encoder
        for d in plan: d['end'] = min(float(d['end']), n / fps)
        from .grade import plan_grade
        self.grade = plan_grade(video, trk, self.meta['grade']); self.framing = framing_of(self.meta)
        t = self._lap('grade', t)
        if stills: return
        self.jobs, self.fx_frames = plan_jobs(n, fps, plan, self.workers, trk['shot'])
        self.tmp = Path(tempfile.mkdtemp(prefix='rs_render_', dir=workdir(video)))
        import atexit; atexit.register(shutil.rmtree, self.tmp, True)   # no scratch left behind, even if the render fails
        self.cache = workdir(video) / 'render_cache' / f'{W}x{H}_{encoder}'; self.cache.mkdir(parents=True, exist_ok=True)
        vsig = signature(video)
        self.keys = [chunk_key(k, a, b, fps, plan, W, H, encoder, self.grade, trk, vsig, self.framing) for k, a, b in self.jobs]
        self.files = [self.cache / f'{key}.mp4' for key in self.keys]
        self.warnings = []; self.cached = self.rendered = 0
        self._lap('keys', t)

    def _lap(self, name, t):
        now = time.perf_counter(); self.stages[name] = round(self.stages.get(name, 0.0) + now - t, 2); return now

    def sound(self):
        """Start the mix (sound effects, music, master; cached by content) in a thread; .result() is the .m4a or None."""
        from concurrent.futures import ThreadPoolExecutor
        def mix():
            t = time.perf_counter()
            try: return mix_audio(self.video, self.plan, self.meta, self.n / self.fps, self.tmp, self.log)
            finally: self.stages['sound'] = round(time.perf_counter() - t, 2)
        ex = ThreadPoolExecutor(1, thread_name_prefix='rs_mix'); fut = ex.submit(mix); ex.shutdown(wait=False)
        return fut

    def chunks(self):
        """Render the chunks that are not in the cache."""
        t1 = time.perf_counter()
        todo = [j for j, f in enumerate(self.files) if not f.exists()]
        self.cached += len(self.jobs) - len(todo); self.rendered += len(todo)
        self.log(f'render: {self.n} frames ({self.fx_frames} with effects), {len(self.jobs)} chunks: {len(self.jobs) - len(todo)} cached, '
                 f'{len(todo)} to render on {self.workers} workers, {self.W}x{self.H}, {self.encoder}')
        emit('stage', stage='render', msg=f'{len(todo)} of {len(self.jobs)} chunks to render')
        self._pool([(j, self.jobs[j], self.files[j]) for j in todo], self.encoder, 'chunks')
        keep_recent(self.cache, [f.name for f in self.files], RENDER_KEEP)   # the chunks of the last few renders of this size
        self._lap('chunks', t1)

    def segments(self, groups, files, encoder):
        """Render groups of consecutive grid chunks straight into `encoder` (an export's reframe + codec, see
        encoder_cmd): one job per group, no intermediate file and no second encode."""
        t1 = time.perf_counter(); items = []
        for g, (grp, f) in enumerate(zip(groups, files)):
            kind = 'fx' if any(self.jobs[j][0] == 'fx' for j in grp) else 'pass'
            items.append((g, (kind, self.jobs[grp[0]][1], self.jobs[grp[-1]][2]), f))
        self.rendered += sum(len(g) for g in groups)
        self.log(f'render: {self.n} frames ({self.fx_frames} with effects), {len(groups)} segments to render and encode on '
                 f'{self.workers} workers, {self.W}x{self.H}')
        emit('stage', stage='render', msg=f'{len(groups)} segments to render and encode')
        self._pool(items, encoder, 'segments')
        self._lap('segments', t1)

    def _pool(self, items, encoder, what):
        """Run [(index, (kind, a, b), file)] on the worker processes; each result lands in its file (atomically)."""
        log = self.log; t1 = time.perf_counter(); fps = self.fps
        args = [(kind, self.video, a, b, self.W, self.H, fps, self.plan, self.trk_path, str(self.tmp / f'{what}{j:05d}{f.suffix}'),
                 encoder, None, self.grade, self.framing) for j, (kind, a, b), f in items]
        dst = {j: f for j, _, f in items}
        done = 0; busy = {'fx': 0.0, 'pass': 0.0}; nfr = {'fx': 0, 'pass': 0}
        if not args: return
        with ProcessPoolExecutor(min(self.workers, len(args))) as ex:
            futs = {ex.submit(_job, a_): j for (j, _, _), a_ in sorted(zip(items, args), key=lambda x: -(x[1][3] - x[1][2]) * (5 if x[1][0] == 'fx' else 1))}
            for fu in as_completed(futs):
                k_, a_, b_, dt_, w_ = fu.result(); done += 1; busy[k_] += dt_; nfr[k_] += b_ - a_; self.warnings += w_
                j = futs[fu]; os.replace(self.tmp / f'{what}{j:05d}{dst[j].suffix}', dst[j])   # into the cache
                emit('progress', stage='render', done=done, total=len(args))
                if done % max(1, len(args) // 8) == 0 or done == len(args): log(f'  {done}/{len(args)} {what}  {time.perf_counter() - t1:.1f}s')
        wall = time.perf_counter() - t1
        log(f'  workers busy {sum(busy.values()):.0f}s over {wall:.0f}s wall (x{sum(busy.values()) / max(wall, 1e-3):.1f}); '
            f"fx {busy['fx'] / max(1, nfr['fx']) * 1000:.0f} ms/frame, pass {busy['pass'] / max(1, nfr['pass']) * 1000:.0f} ms/frame (per worker)")

    def join(self, amix, dst):
        """Chunks (stream copy) + the mix (copied) -> dst, written as a .part first so players never see half a file."""
        t = time.perf_counter()
        lst = self.tmp / 'list.txt'; lst.write_text(''.join(f"file '{f.as_posix()}'\n" for f in self.files))
        amap = ['-i', str(amix), '-map', '0:v', '-map', '1:a', '-c:a', 'copy'] if amix else ['-map', '0:v']
        part = str(Path(dst).with_name(Path(dst).stem + '.part' + Path(dst).suffix))
        run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, *amap,
             '-c:v', 'copy', '-shortest', '-movflags', '+faststart', part])
        os.replace(part, dst)
        self._lap('join', t)

    def close(self):
        shutil.rmtree(self.tmp, ignore_errors=True)


def render(video, plan, dst, width=1080, workers=None, encoder='auto', stills=None, draft=False, log=_log,
           audio_only=False, emit_result=True):
    T0 = time.perf_counter(); video = str(video)
    if audio_only:                                              # just the mastered mix (exports to wav/mp3)
        info = probe(video); meta = plan_meta(plan); plan_l = load_plan(plan); tmp = Path(tempfile.mkdtemp(prefix='rs_audio_'))
        from . import media_clip as MC
        MC.attach(plan_l, video)
        try:
            amix = mix_audio(video, plan_l, meta, info['dur'], tmp, log)
            shutil.copy(amix, dst)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
        if emit_result: emit('result', ok=True, out=str(dst), seconds=round(time.perf_counter() - T0, 2))
        return dst
    r = Run(video, plan, width, workers, encoder, stills, draft, log)
    Path(dst).parent.mkdir(parents=True, exist_ok=True)
    if stills:
        n, fps = r.n, r.fps
        idx = sorted({min(n - 1, int(round(float(s) * fps))) for s in stills})
        paths = {i: (dst if len(idx) == 1 else str(Path(dst).with_name(f'{Path(dst).stem}_{i / fps:.2f}.png'))) for i in idx}
        args = [('fx', video, i, i + 1, r.W, r.H, fps, r.plan, r.trk_path, None, r.encoder, paths, r.grade, r.framing) for i in idx]
        with ProcessPoolExecutor(min(r.workers, len(args))) as ex: res = list(ex.map(_job, args))
        warns = summarize_warnings([w for x in res for w in x[4]], log)
        for i in idx: log('saved', paths[i])
        log(f'stills: {len(idx)} in {time.perf_counter() - T0:.1f}s')
        emit('result', ok=True, stills=[paths[i] for i in idx], seconds=round(time.perf_counter() - T0, 2), warnings=warns); return [paths[i] for i in idx]
    try:
        snd = r.sound()                                         # the mix needs no frame: it runs next to the chunks
        r.chunks()
        if not snd.done(): emit('stage', stage='audio', msg='sound design, music, master')
        t = time.perf_counter(); amix = snd.result(); r._lap('sound_wait', t)
        r.join(amix, dst)
    finally:
        r.close()
    secs = time.perf_counter() - T0
    log(f'done: {dst}  ({secs:.1f}s total, {secs / (r.n / r.fps):.2f}s per second of video)  stages: '
        + ', '.join(f'{k} {v:.1f}s' for k, v in r.stages.items()))
    warns = summarize_warnings(r.warnings, log)
    if emit_result: emit('result', ok=True, out=str(dst), seconds=round(secs, 2), cached_chunks=r.cached, rendered_chunks=r.rendered,
                         warnings=warns, stages=r.stages)
    return dst


def main():
    json_cli()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('video'); ap.add_argument('plan'); ap.add_argument('out')
    ap.add_argument('--width', type=int); ap.add_argument('--workers', type=int)
    ap.add_argument('--encoder', default='auto', help='auto (measured best) | x264 | nvenc | qsv | amf | h264_videotoolbox')
    ap.add_argument('--still'); ap.add_argument('--draft', action='store_true', help='fast 540p preview for the editor')
    ap.add_argument('--audio-only', action='store_true', help='only the mastered mix (out: .m4a)')
    a = ap.parse_args()
    width = a.width or (540 if a.draft else 1080)
    if a.audio_only: return render(a.video, a.plan, a.out, audio_only=True)
    render(a.video, a.plan, a.out, width, a.workers, a.encoder, a.still.split(',') if a.still else None, a.draft)


if __name__ == '__main__':
    run_cli(main)

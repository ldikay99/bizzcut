"""Eyes for the AI: where the person's body and hands are, what they do, and where a graphic fits.

    python -m studio.body track <video> [--from S] [--to S] [--force]       body landmarks for a range (cached)
    python -m studio.body at    <video> --t S                               body, regions, gestures at one moment
    python -m studio.body space <video> --from S --to S --w PX --h PX [--platform tiktok|reels|shorts]
                                                                            where a w x h graphic fits for the range
    python -m studio.body zones <video> --from S --to S                     the free areas of a range, largest first
    python -m studio.body see   <video> --t S --out frame.jpg [--w PX --h PX]  a still with skeleton, protected
                                                                            regions and free space drawn on it
    python -m studio.body shots <video>                                     a summary per shot (body, hands, room)
    python -m studio.body frames <video> --from S --to S                     every sample for the editor's AI view
    python -m studio.body cover <video> --plan P [--from S --to S]          which graphics cover the head, face, chest or hands

Models (models.json, group "body"): the pose landmarker (33 body points and a person mask) and the hand landmarker
(21 points per hand), both Apache-2.0. CPU, no GPU needed. Samples every 0.2 s by default and only the range asked
for; everything is cached in <video>.studio/body.json and recomputed when the video changes.

Coordinates in the answers are pixels of a reference frame 1080 wide (1080 x 1920 for 9:16, 1080 x 608 for 16:9)
plus fractions of the frame (0 = left / top, 1 = right / bottom). Protected regions (never covered by a graphic): the
head, the face, the chest and the hands. Free space = the frame minus the person (mask) and the protected regions
with a margin, minus the platform's interface zones when one is given.
"""
import argparse, json, math, sys, time
from pathlib import Path

import cv2
import numpy as np

from .common import CPUS, MODELS, emit, json_cli, run_cli, signature, workdir

VERSION = 2            # 2: the landmarkers start fresh at every cut (no tracking carried across shots)
STEP = 0.2            # seconds between samples
COLS = 36             # occupancy grid columns (30 px cells at 1080 wide)
REF_W = 1080
DECODE_LONG = 960     # long side the frames are decoded at
MARGIN = 0.025        # margin kept around protected regions (fraction of the width)
HOLD = 0.4            # a gesture counts when it holds this long (s)

POSE_MODEL = 'pose_landmarker_full.task'
HAND_MODEL = 'hand_landmarker.task'

# MediaPipe pose landmark indices
NOSE, L_EYE, R_EYE, L_EAR, R_EAR, M_L, M_R = 0, 2, 5, 7, 8, 9, 10
L_SH, R_SH, L_EL, R_EL, L_WR, R_WR = 11, 12, 13, 14, 15, 16
L_HIP, R_HIP = 23, 24
HEAD_PTS = list(range(0, 11))
SKELETON = [(11, 12), (11, 13), (13, 15), (12, 14), (14, 16), (11, 23), (12, 24), (23, 24), (23, 25), (25, 27),
            (24, 26), (26, 28), (15, 17), (15, 19), (15, 21), (16, 18), (16, 20), (16, 22), (0, 2), (0, 5), (2, 7),
            (5, 8), (9, 10)]
HAND_BONES = [(0, 1), (1, 2), (2, 3), (3, 4), (0, 5), (5, 6), (6, 7), (7, 8), (5, 9), (9, 10), (10, 11), (11, 12),
              (9, 13), (13, 14), (14, 15), (15, 16), (13, 17), (0, 17), (17, 18), (18, 19), (19, 20)]
FINGERS = {'index': (5, 6, 8), 'middle': (9, 10, 12), 'ring': (13, 14, 16), 'pinky': (17, 18, 20)}
VIS = 0.5


class BodyError(Exception):
    """A request the engine cannot answer, with a message that says how to fix it."""


# ----------------------------------------------------------------------------------------------------------- models

class Eyes:
    """The two landmarkers in VIDEO mode (they follow the person from one sample to the next, so they find more and
    skip the detector while tracking; a cut is just a new detection). Timestamps must grow: one instance per pass."""

    def __init__(self, hands=True):
        from mediapipe.tasks.python import vision
        from mediapipe.tasks.python.core.base_options import BaseOptions
        import mediapipe as mp
        self.mp = mp
        for f in (POSE_MODEL,) + ((HAND_MODEL,) if hands else ()):
            if not (MODELS / f).exists():
                raise BodyError(f'model {f} missing: run python tools/fetch_models.py')
        self.pose = vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=str(MODELS / POSE_MODEL)), running_mode=vision.RunningMode.VIDEO,
            num_poses=2, min_pose_detection_confidence=0.5, min_pose_presence_confidence=0.5,
            output_segmentation_masks=True))
        self.hands = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=str(MODELS / HAND_MODEL)), running_mode=vision.RunningMode.VIDEO,
            num_hands=2, min_hand_detection_confidence=0.5, min_hand_presence_confidence=0.5)) if hands else None

    def close(self):
        """Free the landmarkers now (left to the interpreter's exit they print an error on some platforms)."""
        for m in (self.pose, self.hands):
            if m is not None:
                try:
                    m.close()
                except Exception:
                    pass
        self.pose = self.hands = None

    def look(self, rgb, rows, ms):
        """One frame (RGB uint8) -> {'p': [[[x,y,v]*33] per person], 'h': [{'s': 'L'|'R', 'p': [[x,y]*21]}],
        'm': mask grid as hex}."""
        img = self.mp.Image(image_format=self.mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))
        r = self.pose.detect_for_video(img, int(ms))
        people = [[[round(l.x, 4), round(l.y, 4), round(getattr(l, 'visibility', 1.0) or 0.0, 2)] for l in pose]
                  for pose in (r.pose_landmarks or [])]
        mask = np.zeros((rows, COLS), bool)
        for m in (r.segmentation_masks or []):
            a = m.numpy_view()
            a = a[..., 0] if a.ndim == 3 else a
            mask |= cv2.resize(a.astype(np.float32), (COLS, rows), interpolation=cv2.INTER_AREA) > 0.35
        hands = []
        if self.hands is not None:
            h = self.hands.detect_for_video(img, int(ms))
            for lm, side in zip(h.hand_landmarks or [], h.handedness or []):
                # handedness is from the camera's point of view on a mirrored image; flip it to the person's side
                s = side[0].category_name[:1].upper() if side else '?'
                hands.append({'s': {'L': 'R', 'R': 'L'}.get(s, s), 'p': [[round(l.x, 4), round(l.y, 4)] for l in lm]})
        return {'p': people, 'h': hands, 'm': pack_mask(mask)}


def pack_mask(mask):
    return np.packbits(mask.astype(np.uint8).ravel()).tobytes().hex()


def unpack_mask(hexs, rows):
    if not hexs:
        return np.zeros((rows, COLS), bool)
    bits = np.unpackbits(np.frombuffer(bytes.fromhex(hexs), np.uint8))[:rows * COLS]
    return bits.reshape(rows, COLS).astype(bool)


# ------------------------------------------------------------------------------------------------------------ cache

def video_info(video):
    cap = cv2.VideoCapture(str(video))
    W, H = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    cap.release()
    if not W or not H:
        raise BodyError(f'cannot read {video}')
    return W, H, fps, n


_CACHE_FILE = {'path': None}


def _cache_path(video):
    """Where the samples of a video are kept: next to the cut (its .studio folder), or the --cache file the server gives
    for another video of the project (never a folder next to the user's file)."""
    return Path(_CACHE_FILE['path']) if _CACHE_FILE['path'] else workdir(video) / 'body.json'


def _cuts_uncached(video):
    """Hard cuts of a video from a tiny decode, kept nowhere (track.shot_cuts writes next to the file)."""
    from .track import CUT_DIFF
    import subprocess
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-threads', '0', '-i', str(video), '-vf', 'scale=64:114:flags=area,format=gray',
                          '-f', 'rawvideo', '-'], stdout=subprocess.PIPE)
    raw = p.stdout.read()
    p.wait()
    fr = np.frombuffer(raw, np.uint8).reshape(-1, 114 * 64).astype(np.float32)
    if len(fr) < 2:
        return []
    return (np.where(np.abs(np.diff(fr, axis=0)).mean(1) >= CUT_DIFF)[0] + 1).tolist()


def load(video):
    """The cache for this video (empty when the video changed)."""
    f = _cache_path(video)
    sig = signature(video)
    if f.exists():
        try:
            d = json.loads(f.read_text(encoding='utf-8'))
            if d.get('sig') == sig and d.get('version') == VERSION:
                return d
        except (OSError, ValueError):
            pass
    W, H, fps, n = video_info(video)
    return {'version': VERSION, 'sig': sig, 'W': W, 'H': H, 'fps': fps, 'n': n, 'step': STEP,
            'rows': max(8, round(COLS * H / W)), 'frames': {}}


def save(video, d):
    f = _cache_path(video)
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix('.tmp')
    tmp.write_text(json.dumps({k: v for k, v in d.items() if not k.startswith('_')}, separators=(',', ':')), encoding='utf-8')
    tmp.replace(f)


def samples(d, t0, t1):
    dur = d['n'] / d['fps']
    t0 = max(0.0, t0)
    t1 = min(dur, t1)
    a, b = math.floor(t0 / d['step'] + 1e-6), math.floor(t1 / d['step'] + 1e-6)
    return [i for i in range(a, b + 1) if i * d['step'] < dur - 1e-6] or [max(0, min(a, int(dur / d['step'])))]


# ------------------------------------------------------------------------- what the answers see of one sample
# view(d, i): the sample as the answers use it - smoothed inside its shot (never across a cut) and, when a plan was
# given, moved through the picture's camera (plan framing + every camera move of the edit), so positions are where
# the person is in the FINISHED frame, not in the raw footage.
_VIEW = {'smooth': True, 'cam': {}, 'layers': {}, 'cache': {}}


def view(d, i):
    key = int(i)
    ck = (id(d), key)
    got = _VIEW['cache'].get(ck)
    if got is not None:
        return got
    fr = d['frames'].get(str(key))
    if fr is None:
        return None
    if _VIEW['smooth']:
        fr = _smoothed(d, key, fr)
    A = _VIEW['cam'].get(key)
    if A is not None:
        fr = _moved(fr, A, d['rows'])
    lay = _VIEW['layers'].get(key)
    if lay is not None:
        fr = _layered(fr, lay, d['rows'])
    _VIEW['cache'][ck] = fr
    return fr


def _shot_index(d, i):
    return _shot_of(d.get('cuts') or [], round(i * d['step'] * d['fps']))


def _smoothed(d, i, fr):
    """The main person's points as the median of this sample and its neighbours (two each side) of the same shot; a
    pose whose shoulders jump in size against its neighbours (a deformed detection) is replaced by theirs."""
    if not fr.get('p'):
        return fr
    sh = _shot_index(d, i)
    near = []
    for j in range(i - 2, i + 3):
        f = d['frames'].get(str(j))
        if f and f.get('p') and _shot_index(d, j) == sh:
            near.append((j, np.asarray(f['p'][0], float)))
    if len(near) < 2:
        return fr
    P = np.stack([q for _, q in near])                      # samples x 33 x 3
    vis = P[:, :, 2] >= VIS
    me = np.asarray(fr['p'][0], float)

    def width(q):
        return abs(q[L_SH, 0] - q[R_SH, 0]) if q[L_SH, 2] >= VIS and q[R_SH, 2] >= VIS else None
    ws = [w for w in (width(q) for _, q in near) if w]
    mw = float(np.median(ws)) if ws else None
    others = [q for j, q in near if j != i]
    w0 = width(me)
    if mw and w0 and len(others) >= 2 and abs(w0 - mw) > 0.35 * mw:
        P = np.stack(others)                                # this detection is off: trust its neighbours
        vis = P[:, :, 2] >= VIS
    out = me.copy()
    for k in range(P.shape[1]):
        ok = vis[:, k]
        if ok.sum() >= max(1, len(P) // 2):
            out[k, 0] = float(np.median(P[ok, k, 0]))
            out[k, 1] = float(np.median(P[ok, k, 1]))
            out[k, 2] = max(float(me[k, 2]), VIS)
        elif me[k, 2] >= VIS and ok.sum() == 0:
            out[k, 2] = 0.0                                 # seen only here, in a jumpy frame: not trusted
    return {**fr, 'p': [[[round(x, 4), round(y, 4), round(v, 2)] for x, y, v in out]] + fr['p'][1:]}


def _moved(fr, A, rows):
    """A sample through a picture move A = (s, ox, oy) in fractions: X = s * x + ox, Y = s * y + oy."""
    s_, ox, oy = A
    if abs(s_ - 1) < 1e-4 and abs(ox) < 1e-5 and abs(oy) < 1e-5:
        return fr
    def pt(x, y):
        return round(s_ * x + ox, 4), round(s_ * y + oy, 4)
    people = []
    for person in fr.get('p', []):
        q = []
        for x, y, v in person:
            X, Y = pt(x, y)
            q.append([X, Y, v if -0.02 <= X <= 1.02 and -0.02 <= Y <= 1.02 else 0.0])
        people.append(q)
    hands = [{**h, 'p': [list(pt(x, y)) for x, y in h['p']]} for h in fr.get('h', [])]
    m = unpack_mask(fr.get('m'), rows).astype(np.uint8)
    M = np.float32([[s_, 0, ox * COLS], [0, s_, oy * rows]])
    m = cv2.warpAffine(m, M, (COLS, rows), flags=cv2.INTER_NEAREST, borderValue=0) > 0
    return {**fr, 'p': people, 'h': hands, 'm': pack_mask(m)}


def _face_track(video, d):
    """Face of every frame of the cut (normalised fx, fy, fw) from the editor's preview meta, or None."""
    folder = workdir(video) / 'preview'
    metas = sorted(folder.glob('meta_*.json'), key=lambda f: f.stat().st_mtime, reverse=True) if folder.exists() else []
    for f in metas:
        try:
            m = json.loads(f.read_text(encoding='utf-8'))
            face = m.get('face')
            if isinstance(face, list) and m.get('n') and abs(int(m['n']) - d['n']) <= 2:
                return np.asarray(face, float).reshape(-1, 3)
        except (OSError, ValueError):
            continue
    return None


def _face_from_pose(d, i):
    fr = d['frames'].get(str(i)) or {}
    if not fr.get('p'):
        return 0.5, 0.33, 0.2
    P = np.asarray(fr['p'][0], float)
    head = P[HEAD_PTS][P[HEAD_PTS, 2] >= VIS]
    if len(head) < 2:
        return 0.5, 0.33, 0.2
    x0, x1 = head[:, 0].min(), head[:, 0].max()
    return float(head[:, 0].mean()), float(head[:, 1].mean()), max(0.05, float(x1 - x0) * 1.4)


_CAM_PRIMS = ('camera(', 'face_cam(', 'zoom_at(', 'cam_move(', 'cam_apply(', 'faceCam(', 'c.fx, c.fy, c.fw =', 'c.fw *=')


def _camera_effects():
    """Names of the engine effects that move the whole picture (they call a camera primitive, directly or through a
    helper of their module). Their moves also move the face the effects see, which is what camera_path reads."""
    import inspect, re
    from . import render
    F = render.fx()
    from . import effects_pro  # noqa: F401
    names = set()
    for name, entry in F.EFFECTS.items():
        fn = entry[0] if isinstance(entry, (tuple, list)) else entry
        try:
            src = inspect.getsource(fn)
        except (OSError, TypeError):
            continue
        if any(p in src for p in _CAM_PRIMS):
            names.add(name)
            continue
        mod = inspect.getmodule(fn)
        for call in set(re.findall(r'\b([a-z_][a-z0-9_]*)\(', src)):
            h = getattr(mod, call, None)
            if callable(h) and getattr(h, '__module__', None) == getattr(mod, '__name__', None):
                try:
                    if any(p in inspect.getsource(h) for p in _CAM_PRIMS):
                        names.add(name)
                        break
                except (OSError, TypeError):
                    pass
    return names


def camera_path(video, d, plan_path, idx):
    """For each sample index, the picture move (s, ox, oy) in fractions that the edit's framing and camera moves apply
    at that time. The engine's own camera effects run on a tiny blank frame: only the face they move is read."""
    from . import render
    F = render.fx()
    doc = json.loads(Path(plan_path).read_text(encoding='utf-8'))
    meta = doc if isinstance(doc, dict) else {}
    fr = render.framing_of(meta)
    plan = render.load_plan(doc)
    movers = _camera_effects()
    plan = [c for c in plan if c['fx'] in movers]
    fxs = render.make_fxs(plan, d['fps']) if plan else []
    W = 180
    H = max(16, round(W * d['H'] / d['W']))
    track = _face_track(video, d)
    fps = d['fps']
    Fm = render.framing_matrix(fr, 1.0, 1.0) if fr else None   # fractions
    out = {}
    for i in sorted(idx):
        t = i * d['step']
        fi = min(d['n'] - 1, round(t * fps))
        if track is not None and fi < len(track):
            fx_, fy_, fw_ = (float(v) for v in track[fi])
        else:
            fx_, fy_, fw_ = _face_from_pose(d, i)
        if Fm is not None:                                  # the effects see the framed picture
            fx_, fy_, fw_ = Fm[0, 0] * fx_ + Fm[0, 2], Fm[1, 1] * fy_ + Fm[1, 2], fw_ * Fm[0, 0]
        s_, ox, oy = 1.0, 0.0, 0.0
        act = [f for f in fxs if f.start <= t < f.end]
        if act:
            c = F.Ctx()
            c.W, c.H, c.t, c.fps = W, H, t, fps
            c.img = np.zeros((H, W, 3), np.float32)
            c.m = np.zeros((H, W), np.float32)
            c.fx, c.fy, c.fw = fx_ * W, fy_ * H, max(fw_ * W, W * 0.05)
            x0, y0, w0 = c.fx, c.fy, c.fw
            c.face_at = lambda j, W=W, H=H: ((float(track[min(j, len(track) - 1)][0]) * W, float(track[min(j, len(track) - 1)][1]) * H,
                                              float(track[min(j, len(track) - 1)][2]) * W) if track is not None else (x0, y0, w0))
            c.shot_at = lambda j: _shot_of(d.get('cuts') or [], j)
            c.n, c.frame, c.src, c.shot = d['n'], fi, str(video), _shot_of(d.get('cuts') or [], fi)
            c.reframe, c.grade_at, c.warnings, c.xf = None, (lambda j, rgb: rgb), [], None
            try:
                render.apply_fx(c, act, t)
                k = c.fw / w0 if w0 > 0 else 1.0
                s_, ox, oy = k, (c.fx - k * x0) / W, (c.fy - k * y0) / H
            except Exception:
                s_, ox, oy = 1.0, 0.0, 0.0
        if Fm is not None:                                  # framing first, then the camera: compose in fractions
            a, tx, ty = float(Fm[0, 0]), float(Fm[0, 2]), float(Fm[1, 2])
            s_, ox, oy = s_ * a, s_ * tx + ox, s_ * ty + oy
        out[i] = (float(s_), float(ox), float(oy))
    return out


_VIDEO_EXT = ('.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi')


def _video_size(src, sizes={}):
    if src not in sizes:
        cap = cv2.VideoCapture(str(src))
        sizes[src] = (int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)))
        cap.release()
    return sizes[src]


def clip_layers(video, d, plan_path, idx, log=print):
    """For each sample, what the edit's media clips do to the person on the FINISHED frame: whether an opaque clip
    covers the whole frame (the footage's person is not seen), and the people inside the video clips shown (their own
    body, tracked in their file at the clip's file time, moved through the clip's box and window, cut to its shape).
    Returns {i: {'covered': bool, 'people': [...], 'hands': [...], 'mask': bool grid}}."""
    from . import media_clip as MC
    from .pathmap import to_local
    doc = json.loads(Path(plan_path).read_text(encoding='utf-8'))
    effects = to_local(doc.get('effects', []) if isinstance(doc, dict) else doc)
    clips = [c for c in effects if str(c.get('fx', '')).lower() == 'media' and str(c.get('enabled', True)).lower() not in ('false', '0', 'no')]
    if not clips:
        return {}
    W, H, rows = d['W'], d['H'], d['rows']
    out = {}
    sources = {}
    for i in idx:
        t = i * d['step']
        lay = {'covered': False, 'people': [], 'hands': [], 'mask': np.zeros((rows, COLS), bool), 'shown': []}
        for c in clips:
            if not (float(c.get('start', 0)) <= t < float(c.get('end', 0))):
                continue
            src = str(c.get('src') or '')
            o = {**c, **(c.get('params') or {})}
            if not src or not Path(src).exists():
                continue
            is_video = src.lower().endswith(_VIDEO_EXT)
            iw, ih = _video_size(src) if is_video else (0, 0)
            if not iw:
                try:
                    from PIL import Image
                    with Image.open(src) as im:
                        iw, ih = im.size
                except Exception:
                    continue
            g = MC.geometry(o, W, H, iw, ih)
            if MC.angle_of(o):
                continue
            # a later opaque clip over the whole frame hides everything under it, people of earlier clips too
            ft = MC.file_time(o, t - float(c.get('start', 0)), t, MC.timeline_of(video)) if is_video else 0.0
            if MC.matte_clip(g['R'], W, H, MC.shape_opaque(g, o, True)) == 'all':
                lay = {'covered': True, 'people': [], 'hands': [], 'mask': np.zeros((rows, COLS), bool), 'shown': []}
            # what see_body pastes to show the finished frame: the clip's picture through its window into its rect
            lay['shown'].append({'src': src, 'video': is_video, 'ft': ft, 'rect': list(g['rect']), 'win': list(g['win']), 'R': list(g['R'])})
            if not is_video:
                continue
            key = src
            if key not in sources:
                cache = workdir(video) / 'body_src' / (__import__('hashlib').sha1(src.encode('utf-8')).hexdigest()[:16] + '.json')
                sources[key] = cache
            prev = _CACHE_FILE['path']
            _CACHE_FILE['path'] = str(sources[key])
            try:
                d2 = ensure(src, ft, ft, log)
                j = samples(d2, ft, ft)[0]
                fr = d2['frames'].get(str(j))
                fr = _smoothed(d2, j, fr) if fr else None
            finally:
                _CACHE_FILE['path'] = prev
            if not fr:
                continue
            rx0, ry0, rx1, ry1 = g['rect']
            u0, v0, u1, v1 = g['win']
            kx, ky = (rx1 - rx0) / max(1e-6, u1 - u0), (ry1 - ry0) / max(1e-6, v1 - v0)
            R = g['R']

            def to_frame(x, y):
                return (rx0 + (x * iw - u0) * kx) / W, (ry0 + (y * ih - v0) * ky) / H

            def inside(X, Y):
                return R[0] / W - 0.01 <= X <= R[2] / W + 0.01 and R[1] / H - 0.01 <= Y <= R[3] / H + 0.01
            for person in fr.get('p', []):
                q = []
                for x, y, v in person:
                    X, Y = to_frame(x, y)
                    q.append([round(X, 4), round(Y, 4), v if inside(X, Y) else 0.0])
                lay['people'].append(q)
            for hnd in fr.get('h', []):
                lay['hands'].append({**hnd, 'p': [[round(a, 4), round(b, 4)] for a, b in (to_frame(x, y) for x, y in hnd['p'])]})
            # the clip's person mask on the frame grid, cut to the clip's shape
            m = unpack_mask(fr.get('m'), d2['rows']).astype(np.uint8)
            A = np.float32([[kx * iw / COLS * COLS / W, 0, (rx0 - u0 * kx) / W * COLS],
                            [0, ky * ih / d2['rows'] * rows / H, (ry0 - v0 * ky) / H * rows]])
            mm = cv2.warpAffine(m, A, (COLS, rows), flags=cv2.INTER_NEAREST, borderValue=0) > 0
            gx0, gy0 = max(0, int(R[0] / W * COLS)), max(0, int(R[1] / H * rows))
            gx1, gy1 = min(COLS, int(np.ceil(R[2] / W * COLS))), min(rows, int(np.ceil(R[3] / H * rows)))
            cut = np.zeros_like(mm)
            cut[gy0:gy1, gx0:gx1] = mm[gy0:gy1, gx0:gx1]
            lay['mask'] |= cut
        if lay['covered'] or lay['people'] or lay['hands']:
            out[i] = lay
    return out


def _layered(fr, lay, rows):
    """A sample of the footage with the media clips' effect: covered (no footage person) and the clips' people added."""
    base_p = [] if lay['covered'] else fr.get('p', [])
    base_h = [] if lay['covered'] else fr.get('h', [])
    base_m = np.zeros((rows, COLS), bool) if lay['covered'] else unpack_mask(fr.get('m'), rows)
    return {**fr, 'p': base_p + lay['people'], 'h': base_h + lay['hands'], 'm': pack_mask(base_m | lay['mask'])}


def _shot_of(cuts, fi):
    """Shot number of frame fi (cuts = sorted frame indices where a new shot starts)."""
    import bisect
    return bisect.bisect_right(cuts, fi)


def _pass(args):
    """Landmarks for a sorted list of sample indices of one video (one process). The landmarkers follow the person from
    one sample to the next inside a shot and start fresh at every cut, so nothing of the last shot is carried over."""
    video, want, d = args
    cuts = d.get('cuts') or []
    eyes, shot = None, None
    cap = cv2.VideoCapture(str(video))
    fps, step = d['fps'], d['step']
    scale = min(1.0, DECODE_LONG / max(d['W'], d['H']))
    out, pos = {}, None
    for i in want:
        fi = min(d['n'] - 1, round(i * step * fps))
        if pos is None or fi < pos or fi - pos > 90:
            cap.set(cv2.CAP_PROP_POS_FRAMES, fi)
            pos = fi
        while pos < fi:
            cap.grab()
            pos += 1
        ok, bgr = cap.read()
        pos += 1
        if not ok:
            out[str(i)] = {'p': [], 'h': [], 'm': ''}
            continue
        if scale < 1:
            bgr = cv2.resize(bgr, (round(d['W'] * scale), round(d['H'] * scale)), interpolation=cv2.INTER_AREA)
        sh = _shot_of(cuts, fi)
        if eyes is None or sh != shot:
            if eyes is not None:
                eyes.close()
            eyes, shot = Eyes(), sh
        out[str(i)] = eyes.look(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB), d['rows'], i * step * 1000)
    cap.release()
    if eyes is not None:
        eyes.close()
    return out


def ensure(video, t0=0.0, t1=1e9, log=print, workers=None):
    """Make sure every sample of [t0, t1] is in the cache (only the missing ones are computed; long ranges are split
    over a few processes). Returns the cache."""
    d = load(video)
    d['_video'] = str(video)                                     # tracked objects of this video are protected too
    want = [i for i in samples(d, t0, t1) if str(i) not in d['frames']]
    if not want:
        return d
    tic = time.perf_counter()
    if 'cuts' not in d:
        try:
            if _CACHE_FILE['path']:
                d['cuts'] = _cuts_uncached(video)
            else:
                from .track import shot_cuts
                d['cuts'] = list(shot_cuts(video, log=lambda *a, **k: None)[0])
        except Exception:
            d['cuts'] = []
    meta = {k: d[k] for k in ('W', 'H', 'fps', 'n', 'step', 'rows', 'cuts')}
    n = workers or max(1, min(4, (CPUS // 2), len(want) // 60))
    if n == 1:
        d['frames'].update(_pass((video, want, meta)))
    else:
        from concurrent.futures import ProcessPoolExecutor
        parts = [want[k * len(want) // n:(k + 1) * len(want) // n] for k in range(n)]
        with ProcessPoolExecutor(n) as ex:
            for got in ex.map(_pass, [(video, p, meta) for p in parts if p]):
                d['frames'].update(got)
    save(video, d)
    sec = time.perf_counter() - tic
    log(f'  body: {len(want)} samples in {sec:.1f} s ({sec * 1000 / len(want):.0f} ms each, {n} process{"es" if n > 1 else ""})')
    d['_ms'] = round(sec * 1000 / len(want))
    return d


# ---------------------------------------------------------------------------------------------- reading one sample

def _box(pts, pad_x=0.0, pad_y=0.0):
    pts = np.asarray(pts, float)
    if not len(pts):
        return None
    x0, y0 = pts[:, 0].min() - pad_x, pts[:, 1].min() - pad_y
    x1, y1 = pts[:, 0].max() + pad_x, pts[:, 1].max() + pad_y
    return [max(0.0, x0), max(0.0, y0), min(1.0, x1), min(1.0, y1)]


def regions(fr, aspect):
    """Protected regions of one sample as boxes [x0, y0, x1, y1] (fractions): head, face, chest, hands, person."""
    out = []
    for person in fr.get('p', []):
        P = np.asarray(person, float)
        vis = P[:, 2] >= VIS
        head = P[HEAD_PTS][vis[HEAD_PTS]][:, :2]
        if len(head) >= 3:
            # ear to ear is about 60 % of the head's width; the skull goes well above the eyes
            hx0, hy0, hx1, hy1 = _box(head)
            w = max(hx1 - hx0, 0.04)
            cx = (hx0 + hx1) / 2
            eyes_y = P[[L_EYE, R_EYE], 1].mean()
            mouth_y = P[[M_L, M_R], 1].mean()
            unit = max(mouth_y - eyes_y, w / aspect * 0.18)
            face = [cx - w * 0.75, eyes_y - unit * 1.2, cx + w * 0.75, mouth_y + unit * 1.3]
            # the top of the head (hair, a helmet) from the person's mask above the eyes; without a mask a fixed
            # proportion of the eyes-to-mouth distance
            top = _mask_top(fr.get('m'), cx - w * 0.6, cx + w * 0.6, eyes_y)
            top = top - 0.012 if top is not None else eyes_y - unit * 2.6
            top = min(top, eyes_y - unit * 1.6)
            headb = [cx - w * 0.95, top, cx + w * 0.95, mouth_y + unit * 1.6]
            out.append({'kind': 'face', 'box': _clip(face)})
            out.append({'kind': 'head', 'box': _clip(headb)})
        if vis[L_SH] and vis[R_SH]:
            sx0, sx1 = sorted([P[L_SH, 0], P[R_SH, 0]])
            sy = min(P[L_SH, 1], P[R_SH, 1])
            hips = P[[L_HIP, R_HIP]][vis[[L_HIP, R_HIP]]]
            bottom = hips[:, 1].mean() if len(hips) else sy + (sx1 - sx0) * aspect * 1.1
            mid = sy + (bottom - sy) * 0.6
            out.append({'kind': 'chest', 'box': _clip([sx0, sy, sx1, mid])})
        pts = P[vis][:, :2]
        if len(pts) >= 4:
            out.append({'kind': 'person', 'box': _clip(_box(pts, 0.03, 0.03))})
    for h in fr.get('h', []):
        b = _box(h['p'], 0.02, 0.02 / aspect)
        if b:
            out.append({'kind': 'hand', 'side': h.get('s'), 'box': _clip(b)})
    return out


def _mask_top(hexs, x0, x1, below):
    """Top of the person's mask (fraction) in the columns x0..x1, searched above `below`; None without a mask there."""
    if not hexs:
        return None
    rows = (len(hexs) * 4) // COLS
    m = unpack_mask(hexs, rows)
    c0, c1 = max(0, math.floor(x0 * COLS)), min(COLS, math.ceil(x1 * COLS))
    r1 = min(rows, math.ceil(below * rows))
    if c1 <= c0 or r1 <= 0:
        return None
    hit = np.argwhere(m[:r1, c0:c1].any(axis=1))
    return float(hit[0][0]) / rows if len(hit) else None


def _clip(b):
    return [round(min(1.0, max(0.0, v)), 4) for v in b]


def _extended(p, f):
    mcp, pip, tip = (np.asarray(p[k]) for k in FINGERS[f])
    wrist = np.asarray(p[0])
    return np.linalg.norm(tip - wrist) > np.linalg.norm(pip - wrist) * 1.25 and np.linalg.norm(tip - mcp) > np.linalg.norm(pip - mcp) * 1.6


def gestures(fr, aspect):
    """What the hands do in one sample: point (with direction), open palm, fist, raised hand."""
    out = []
    people = [np.asarray(p, float) for p in fr.get('p', [])]
    for h in fr.get('h', []):
        p = h['p']
        ext = {f: _extended(p, f) for f in FINGERS}
        kind = None
        if ext['index'] and not ext['middle'] and not ext['ring']:
            kind = 'point'
        elif all(ext.values()):
            kind = 'open_palm'
        elif not any(ext.values()):
            kind = 'fist'
        g = {'hand': h.get('s'), 'at': [round(float(np.mean([q[0] for q in p])), 3), round(float(np.mean([q[1] for q in p])), 3)]}
        if kind == 'point':
            v = np.asarray(p[8]) - np.asarray(p[5])
            v[1] /= aspect
            ang = math.degrees(math.atan2(-v[1], v[0]))
            g.update(kind='point', direction=_dir_name(ang), angle=round(ang), tip=[round(p[8][0], 3), round(p[8][1], 3)])
        elif kind:
            g['kind'] = kind
        if people:
            P = people[0]
            sh = [P[k, 1] for k in (L_SH, R_SH) if P[k, 2] >= VIS]
            hips = [P[k, 1] for k in (L_HIP, R_HIP) if P[k, 2] >= VIS]
            # a hand above the shoulders reads as a raised hand whatever its shape
            if sh and p[0][1] < min(sh) - 0.02:
                g['raised'] = True
            # an open hand low in front of the body is a hand at work (typing, holding), not a gesture
            if g.get('kind') in ('open_palm', 'fist') and sh:
                low = max(sh) + ((np.mean(hips) - max(sh)) * 0.55 if hips else 0.12)
                if g['at'][1] > low:
                    g.pop('kind')
        if 'kind' in g or g.get('raised'):
            out.append(g)
    return out


def _dir_name(ang):
    names = ['right', 'up-right', 'up', 'up-left', 'left', 'down-left', 'down', 'down-right']
    return names[int(((ang + 22.5) % 360) // 45)]


# -------------------------------------------------------------------------------------------------- free space

def occupancy(d, idx, protect=True):
    """Grid of cells a graphic must not cover over the samples idx: the person's mask and the protected regions
    (grown by MARGIN), OR-ed over time."""
    rows = d['rows']
    aspect = d['H'] / d['W']
    occ = np.zeros((rows, COLS), bool)
    if protect and d.get('_video'):                              # tracked objects (studio.objects): a held laptop is not free
        from .objects import occupancy as objects_occupancy
        occ |= objects_occupancy(d['_video'], [i * d['step'] for i in idx], COLS, rows)
    for i in idx:
        fr = view(d, i)
        if not fr:
            continue
        occ |= unpack_mask(fr.get('m'), rows)
        if protect:
            for r in regions(fr, aspect):
                if r['kind'] == 'person':
                    continue
                x0, y0, x1, y1 = r['box']
                mx, my = MARGIN, MARGIN / aspect
                c0, c1 = max(0, math.floor((x0 - mx) * COLS)), min(COLS, math.ceil((x1 + mx) * COLS))
                r0, r1 = max(0, math.floor((y0 - my) * rows)), min(rows, math.ceil((y1 + my) * rows))
                occ[r0:r1, c0:c1] = True
    return occ


def platform_zones(name, W, H):
    """Interface zones of a platform (scenes/safe-zones.json) as fraction boxes for a frame of W x H."""
    if not name:
        return []
    f = Path(__file__).resolve().parent.parent / 'scenes' / 'safe-zones.json'
    try:
        spec = json.loads(f.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return []
    a = W / H
    if not (spec['aspect']['min'] <= a <= spec['aspect']['max']):
        return []
    plats = spec.get('platforms', {})
    keys = [k for k in plats if k == name or plats[k].get('label', '').lower() == name.lower()]
    rw, rh = spec['reference']
    return [[z['x0'] / rw, z['y0'] / rh, z['x1'] / rw, z['y1'] / rh] for k in keys for z in plats[k].get('zones', [])]


def _block(occ, boxes):
    rows = occ.shape[0]
    for x0, y0, x1, y1 in boxes:
        occ[max(0, math.floor(y0 * rows)):min(rows, math.ceil(y1 * rows)), max(0, math.floor(x0 * COLS)):min(COLS, math.ceil(x1 * COLS))] = True
    return occ


def _px(d, b):
    """Fraction box -> reference pixels (1080 wide)."""
    s = REF_W
    h = round(REF_W * d['H'] / d['W'])
    return {'x': round(b[0] * s), 'y': round(b[1] * h), 'w': round((b[2] - b[0]) * s), 'h': round((b[3] - b[1]) * h)}


def _where(d, box, people):
    """A box described against the person: above the head, left / right of the person, below."""
    cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    head = next((r['box'] for r in people if r['kind'] == 'head'), None)
    pers = next((r['box'] for r in people if r['kind'] == 'person'), None)
    if head and box[3] <= head[1] + 0.01:
        return 'above the head'
    ref = pers or head
    if ref:
        if box[2] <= ref[0] + 0.02:
            return 'left of the person'
        if box[0] >= ref[2] - 0.02:
            return 'right of the person'
        if box[1] >= ref[3] - 0.02:
            return 'below the person'
    return 'top band' if cy < 0.3 else 'bottom band' if cy > 0.7 else 'beside the person'


def find_space(d, t0, t1, w, h, platform=None, top=3):
    """Where a w x h graphic (reference pixels) fits for the whole of [t0, t1]; best first. Prefers the top band and
    room away from the person."""
    idx = samples(d, t0, t1)
    rows = d['rows']
    href = REF_W * d['H'] / d['W']
    cw, ch = max(1, math.ceil(w / REF_W * COLS)), max(1, math.ceil(h / href * rows))
    if cw > COLS or ch > rows:
        return {'fits': False, 'why': f'{w} x {h} is bigger than the frame (1080 x {round(href)})', 'candidates': []}
    occ = occupancy(d, idx)
    person = occ.copy()
    occ = _block(occ, platform_zones(platform, d['W'], d['H']))
    # keep a small frame margin (titles never touch the edge)
    edge = np.zeros_like(occ)
    edge[:, :1] = edge[:, -1:] = True
    edge[:1, :] = edge[-1:, :] = True
    occ |= edge
    ii = np.pad(occ.astype(np.int32), ((1, 0), (1, 0))).cumsum(0).cumsum(1)
    sums = ii[ch:, cw:] - ii[:-ch, cw:] - ii[ch:, :-cw] + ii[:-ch, :-cw]
    free = np.argwhere(sums == 0)
    if not len(free):
        return {'fits': False, 'why': 'no place of that size stays clear of the person for the whole range: make it smaller, '
                'shorten the range, or put it behind the person (backdrop-word, kinetic) or in a split layout', 'candidates': [],
                'largest_free': zones(d, t0, t1, platform, top=2)['zones']}
    dist = cv2.distanceTransform((~person).astype(np.uint8), cv2.DIST_L2, 3) / COLS
    scored = []
    for r, c in free:
        cy = (r + ch / 2) / rows
        clear = float(dist[r:r + ch, c:c + cw].min())
        centred = 1 - abs((c + cw / 2) / COLS - 0.5) * 2
        scored.append((0.45 * (1 - cy) + 0.4 * min(clear, 0.15) / 0.15 + 0.15 * centred, r, c))
    scored.sort(reverse=True)
    picks = []
    for s, r, c in scored:
        if any(abs(r - pr) < ch and abs(c - pc) < cw for _, pr, pc in picks):
            continue
        picks.append((s, r, c))
        if len(picks) >= top:
            break
    mid = view(d, idx[len(idx) // 2]) or {}
    people = regions(mid, d['H'] / d['W'])
    out = []
    for s, r, c in picks:
        # centre the graphic inside the cells it takes
        x = (c + cw / 2) / COLS - w / REF_W / 2
        y = (r + ch / 2) / rows - h / href / 2
        b = [x, y, x + w / REF_W, y + h / href]
        out.append({**_px(d, b), 'center': [round((b[0] + b[2]) / 2, 3), round((b[1] + b[3]) / 2, 3)],
                    'where': _where(d, b, people), 'score': round(s, 2)})
    return {'fits': True, 'candidates': out}


def zones(d, t0, t1, platform=None, top=4, min_frac=0.02):
    """The largest free rectangles of a range (reference pixels), largest first."""
    idx = samples(d, t0, t1)
    occ = _block(occupancy(d, idx), platform_zones(platform, d['W'], d['H']))
    mid = view(d, idx[len(idx) // 2]) or {}
    people = regions(mid, d['H'] / d['W'])
    rows = d['rows']
    out = []
    work = occ.copy()
    for _ in range(top):
        best = _max_rect(work)
        if not best:
            break
        area, r0, c0, r1, c1 = best
        if area / (rows * COLS) < min_frac:
            break
        work[r0:r1, c0:c1] = True
        b = [c0 / COLS, r0 / rows, c1 / COLS, r1 / rows]
        out.append({**_px(d, b), 'where': _where(d, b, people), 'share': round(area / (rows * COLS), 3)})
    return {'zones': out}


def _max_rect(occ):
    """Largest all-free rectangle of a boolean grid (histogram method). (area, r0, c0, r1, c1) or None."""
    rows, cols = occ.shape
    hgt = np.zeros(cols, int)
    best = None
    for r in range(rows):
        hgt = np.where(occ[r], 0, hgt + 1)
        stack = []
        for c in range(cols + 1):
            hc = hgt[c] if c < cols else 0
            start = c
            while stack and stack[-1][1] >= hc:
                s, sh = stack.pop()
                area = sh * (c - s)
                if sh and (best is None or area > best[0]):
                    best = (area, r - sh + 1, s, r + 1, c)
                start = s
            stack.append((start, hc))
    return best


# ---------------------------------------------------------------------------------------------------- summaries

def at(d, t):
    i = samples(d, t, t)[0]
    fr = view(d, i) or {}
    aspect = d['H'] / d['W']
    regs = regions(fr, aspect)
    return {'t': round(i * d['step'], 2), 'people': len(fr.get('p', [])), 'hands': len(fr.get('h', [])),
            'regions': [{'kind': r['kind'], **({'side': r['side']} if r.get('side') else {}), **_px(d, r['box'])} for r in regs],
            'gestures': gestures(fr, aspect),
            'body': _body_points(d, fr)}


def _body_points(d, fr):
    """The main person's key points in reference pixels (visible ones only)."""
    if not fr.get('p'):
        return None
    P = fr['p'][0]
    href = REF_W * d['H'] / d['W']
    names = {'nose': NOSE, 'left_shoulder': L_SH, 'right_shoulder': R_SH, 'left_elbow': L_EL, 'right_elbow': R_EL,
             'left_wrist': L_WR, 'right_wrist': R_WR, 'left_hip': L_HIP, 'right_hip': R_HIP}
    return {k: [round(P[v][0] * REF_W), round(P[v][1] * href)] for k, v in names.items() if P[v][2] >= VIS}


def summary(d, t0, t1):
    """One range in a few fields: how many people, where the body is, the hands' gestures with times, how much the
    person moves, and the free zones."""
    idx = samples(d, t0, t1)
    aspect = d['H'] / d['W']
    centres, seen_hands = [], 0
    runs = {}   # gesture key -> [first t, last t, fields]; a gesture counts when it holds for HOLD seconds
    done = []
    for i in idx:
        fr = view(d, i) or {}
        seen_hands += bool(fr.get('h'))
        for r in regions(fr, aspect):
            if r['kind'] == 'person':
                b = r['box']
                centres.append(((b[0] + b[2]) / 2, (b[1] + b[3]) / 2))
                break
        t = round(i * d['step'], 2)
        for g in gestures(fr, aspect):
            key = (g.get('kind'), g.get('hand'), g.get('direction'), bool(g.get('raised')))
            r = runs.get(key)
            if r and r[1] >= t - d['step'] * 1.5:
                r[1] = t
            else:
                if r:
                    done.append(r)
                runs[key] = [t, t, {k: v for k, v in g.items() if k in ('kind', 'hand', 'direction', 'raised')}]
    done += runs.values()
    gs = sorted(({'t': a, 'until': b, **f} for a, b, f in done if b - a >= HOLD - 1e-6), key=lambda g: g['t'])
    move = 0.0
    if len(centres) > 1:
        c = np.asarray(centres)
        move = float(np.percentile(c[:, 0], 90) - np.percentile(c[:, 0], 10) + np.percentile(c[:, 1], 90) - np.percentile(c[:, 1], 10))
    return {'hands_visible': round(seen_hands / max(1, len(idx)), 2),
            'moves': 'a lot' if move > 0.2 else 'some' if move > 0.08 else 'little',
            'gestures': gs[:12],
            'free': zones(d, t0, t1, top=3)['zones']}


def frames(d, t0, t1):
    """Every sample of a range in the form the editor's player draws (fractions of the frame): the main person's
    points (null where not visible), the hands, the protected regions and the free zones of that moment."""
    aspect = d['H'] / d['W']
    out = []
    for i in samples(d, t0, t1):
        fr = view(d, i)
        if fr is None:
            continue
        t = round(i * d['step'], 3)
        pts = None
        if fr.get('p'):
            pts = [[round(x, 3), round(y, 3)] if v >= VIS else None for x, y, v in fr['p'][0]]
        regs = [{'k': r['kind'], 'b': [round(v, 3) for v in r['box']]} for r in regions(fr, aspect) if r['kind'] != 'person']
        zs = []
        occ = occupancy(d, [i])
        rows = d['rows']
        for _ in range(3):
            best = _max_rect(occ)
            if not best or best[0] / (rows * COLS) < 0.02:
                break
            _, r0, c0, r1, c1 = best
            occ[r0:r1, c0:c1] = True
            zs.append([round(c0 / COLS, 3), round(r0 / rows, 3), round(c1 / COLS, 3), round(r1 / rows, 3)])
        out.append({'t': t, 'p': pts, 'h': [[[round(x, 3), round(y, 3)] for x, y in h['p']] for h in fr.get('h', [])],
                    'r': regs, 'z': zs})
    return out


# ----------------------------------------------------------------------------------------- what covers the person

COVER_MIN = 0.12          # share of a protected region a graphic must cover to count
COVER_ROWS = ('overlay', 'text', 'video')   # rows whose clips draw graphics over the picture (captions are checked for the face only)


def _row_kind(track):
    m = __import__('re').match(r'^(camera|overlay|text|captions|transitions|grade|audio|video)', str(track or 'overlay'))
    return m.group(1) if m else 'overlay'


def cover(video, d, plan_path, t0=0.0, t1=1e9, log=print, max_times=24):
    """Which graphics of the edit cover the head, face, chest or hands, and when. The engine draws stills of the
    finished frame at a few moments of every graphic (start, middle, end), recording where each clip drew in front of
    the person; the body at those moments (in the finished frame, camera moves included) gives the protected
    regions."""
    import os, tempfile
    from . import render
    doc = json.loads(Path(plan_path).read_text(encoding='utf-8'))
    effects = doc.get('effects', []) if isinstance(doc, dict) else doc
    dur = d['n'] / d['fps']
    clips = [c for c in effects if str(c.get('enabled', True)).lower() not in ('false', '0', 'no')
             and _row_kind(c.get('track')) in COVER_ROWS + ('captions',)
             and float(c.get('end', 0)) > t0 and float(c.get('start', 0)) < min(t1, dur)]
    times = set()
    for c in clips:
        a, b = max(t0, float(c['start'])), min(t1, dur, float(c['end']))
        if b - a < 0.05:
            continue
        for t in (a + min(0.3, (b - a) / 3), (a + b) / 2, b - min(0.3, (b - a) / 3)):
            times.add(round(t, 2))
    times = sorted(times)
    if len(times) > max_times:
        step = len(times) / max_times
        times = [times[int(k * step)] for k in range(max_times)]
    if not times:
        return {'checked': 0, 'covers': [], 'ok': True}
    span = [samples(d, t, t)[0] for t in times]
    _VIEW['cam'] = camera_path(video, d, plan_path, span)
    _VIEW['layers'] = clip_layers(video, d, plan_path, span, log)
    _VIEW['cache'].clear()
    for t in times:
        ensure(video, t, t, log)
    tmp = Path(tempfile.mkdtemp(prefix='rs_cover_'))
    os.environ['REEL_STILL_BOXES'] = '1'
    try:
        paths = render.render(str(video), plan_path, str(tmp / 'c.png'), width=540, stills=times, log=log, draft=True)
    finally:
        os.environ.pop('REEL_STILL_BOXES', None)
    if isinstance(paths, str):
        paths = [paths]
    byid = {str(c.get('id')): c for c in clips}
    aspect = d['H'] / d['W']
    found = {}
    for p in paths:
        f = Path(str(p) + '.boxes.json')
        if not f.exists():
            continue
        rec = json.loads(f.read_text(encoding='utf-8'))
        t = rec['t']
        regs = [r for r in regions(view(d, samples(d, t, t)[0]) or {}, aspect) if r['kind'] in ('face', 'head', 'chest', 'hand')]
        for cid, b in rec['boxes'].items():
            c = byid.get(cid)
            if not c:
                continue
            caps = _row_kind(c.get('track')) == 'captions'
            for r in regs:
                if caps and r['kind'] not in ('face',):
                    continue
                x0, y0, x1, y1 = r['box']
                ix = max(0.0, min(x1, b[2]) - max(x0, b[0]))
                iy = max(0.0, min(y1, b[3]) - max(y0, b[1]))
                area = max(1e-6, (x1 - x0) * (y1 - y0))
                share = ix * iy / area
                if share >= COVER_MIN:
                    key = (cid, r['kind'])
                    g = found.setdefault(key, {'clipId': cid, 'fx': c.get('fx'), 'covers': r['kind'], 'times': [], 'share': 0.0,
                                               'box': {**_px(d, b)}})
                    g['times'].append(round(t, 2))
                    g['share'] = round(max(g['share'], share), 2)
    for f in tmp.glob('*'):
        f.unlink(missing_ok=True)
    tmp.rmdir()
    order = {'face': 0, 'head': 1, 'hand': 2, 'chest': 3}
    covers = sorted(found.values(), key=lambda g: (order.get(g['covers'], 9), -g['share']))
    for g in covers:
        g['fix'] = ('move it to a free zone (find_space with its size and times) or put it behind the person; '
                    f"it covers {round(g['share'] * 100)} % of the {g['covers']} at {', '.join(f'{x:.2f}' for x in g['times'])} s")
    return {'checked': len(times), 'times': times, 'covers': covers, 'ok': not covers,
            'note': 'only what draws in front of the person counts (graphics behind the person never cover it); effects that '
                    'paint the whole frame without a layer are not seen here: look at stills too'}


# -------------------------------------------------------------------------------------------------------- drawing

def draw(video, d, t, out, find=None, platform=None):
    """A still at t with the skeleton, hands, protected regions (red), free zones (green) and, with find=(w, h),
    the best place for that graphic (white)."""
    i = samples(d, t, t)[0]
    cap = cv2.VideoCapture(str(video))
    cap.set(cv2.CAP_PROP_POS_FRAMES, min(d['n'] - 1, round(i * d['step'] * d['fps'])))
    ok, img = cap.read()
    cap.release()
    if not ok:
        raise BodyError(f'cannot read a frame at {t} s')
    s = 720 / max(img.shape[:2])
    img = cv2.resize(img, (round(img.shape[1] * s), round(img.shape[0] * s)), interpolation=cv2.INTER_AREA)
    H, W = img.shape[:2]
    A = _VIEW['cam'].get(i)
    if A is not None and (abs(A[0] - 1) > 1e-4 or abs(A[1]) > 1e-5 or abs(A[2]) > 1e-5):
        # the finished frame: the footage through the edit's framing and camera moves at this time
        img = cv2.warpAffine(img, np.float32([[A[0], 0, A[1] * W], [0, A[0], A[2] * H]]), (W, H), borderMode=cv2.BORDER_REFLECT)
    lay = _VIEW['layers'].get(i)
    if lay:
        # the media clips of the edit on top (a clip over the whole frame hides the footage; a picture in a box shows
        # its own video at its file time), so the still is the frame the viewer sees
        k = W / d['W']
        for sh in lay.get('shown', []):
            try:
                if sh['video']:
                    cap2 = cv2.VideoCapture(sh['src'])
                    cap2.set(cv2.CAP_PROP_POS_MSEC, sh['ft'] * 1000)
                    ok2, pic = cap2.read()
                    cap2.release()
                    if not ok2:
                        continue
                else:
                    pic = cv2.imread(sh['src'])
                    if pic is None:
                        continue
                u0, v0, u1, v1 = sh['win']
                crop = pic[max(0, int(v0)):int(np.ceil(v1)), max(0, int(u0)):int(np.ceil(u1))]
                x0, y0, x1, y1 = (int(round(v * k)) for v in sh['rect'])
                if x1 <= x0 or y1 <= y0 or crop.size == 0:
                    continue
                piece = cv2.resize(crop, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA)
                R = [int(round(v * k)) for v in sh['R']]
                cx0, cy0, cx1, cy1 = max(x0, R[0], 0), max(y0, R[1], 0), min(x1, R[2], W), min(y1, R[3], H)
                if cx1 > cx0 and cy1 > cy0:
                    img[cy0:cy1, cx0:cx1] = piece[cy0 - y0:cy1 - y0, cx0 - x0:cx1 - x0]
            except Exception:
                continue
    fr = view(d, i) or {}
    over = img.copy()
    for z in zones(d, i * d['step'], i * d['step'], platform)['zones']:
        x, y = z['x'] / REF_W * W, z['y'] / (REF_W * d['H'] / d['W']) * H
        cv2.rectangle(over, (round(x), round(y)), (round(x + z['w'] / REF_W * W), round(y + z['h'] / (REF_W * d['H'] / d['W']) * H)), (90, 200, 90), -1)
    for r in regions(fr, d['H'] / d['W']):
        if r['kind'] == 'person':
            continue
        x0, y0, x1, y1 = r['box']
        cv2.rectangle(over, (round(x0 * W), round(y0 * H)), (round(x1 * W), round(y1 * H)), (60, 60, 230), -1)
    img = cv2.addWeighted(over, 0.35, img, 0.65, 0)
    for person in fr.get('p', []):
        for a, b in SKELETON:
            if person[a][2] >= VIS and person[b][2] >= VIS:
                cv2.line(img, (round(person[a][0] * W), round(person[a][1] * H)), (round(person[b][0] * W), round(person[b][1] * H)), (60, 220, 255), 2, cv2.LINE_AA)
        for x, y, v in person:
            if v >= VIS:
                cv2.circle(img, (round(x * W), round(y * H)), 3, (255, 255, 255), -1, cv2.LINE_AA)
    for h in fr.get('h', []):
        for a, b in HAND_BONES:
            cv2.line(img, (round(h['p'][a][0] * W), round(h['p'][a][1] * H)), (round(h['p'][b][0] * W), round(h['p'][b][1] * H)), (255, 220, 80), 2, cv2.LINE_AA)
    if find:
        res = find_space(d, i * d['step'], i * d['step'], find[0], find[1], platform, top=1)
        for c in res['candidates']:
            k = W / REF_W
            cv2.rectangle(img, (round(c['x'] * k), round(c['y'] * k)), (round((c['x'] + c['w']) * k), round((c['y'] + c['h']) * k)), (255, 255, 255), 2, cv2.LINE_AA)
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out), img, [cv2.IMWRITE_JPEG_QUALITY, 82])
    return {'file': str(out), 't': round(i * d['step'], 2),
            'legend': 'yellow = skeleton, cyan = hands, red = protected (head, face, chest, hands), green = free space' + (', white = best place for the graphic' if find else '')}


# ------------------------------------------------------------------------------------------------------------- CLI

def main(argv=None):
    as_json = json_cli(argv)
    ap = argparse.ArgumentParser(prog='python -m studio.body', description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('cmd', choices=['track', 'at', 'space', 'zones', 'see', 'shots', 'frames', 'cover'])
    ap.add_argument('video')
    ap.add_argument('--from', dest='t0', type=float, default=0.0)
    ap.add_argument('--to', dest='t1', type=float, default=1e9)
    ap.add_argument('--t', type=float)
    ap.add_argument('--w', type=int)
    ap.add_argument('--h', type=int)
    ap.add_argument('--platform')
    ap.add_argument('--cuts', help='comma-separated shot boundaries in seconds (shots)')
    ap.add_argument('--out')
    ap.add_argument('--plan', help="the edit's render plan: positions follow its framing and camera moves (the finished frame)")
    ap.add_argument('--cache', help='keep the samples in this file (another video of the project: nothing is written next to it)')
    ap.add_argument('--force', action='store_true')
    a = ap.parse_args(argv[1:] if argv else None)
    log = (lambda *x, **k: print(*x, file=sys.stderr)) if as_json else print
    video = Path(a.video)
    if not video.exists():
        raise BodyError(f'no such video: {video}')
    if a.cache:
        _CACHE_FILE['path'] = a.cache
    if a.force:
        _cache_path(video).unlink(missing_ok=True)
    if a.cmd in ('at', 'see'):
        if a.t is None:
            raise BodyError('give --t (seconds)')
        d = ensure(video, a.t, a.t, log)
    elif a.cmd == 'cover':
        if not a.plan:
            raise BodyError('give --plan (the render plan of the version to check)')
        d = load(video)
    else:
        d = ensure(video, a.t0, a.t1, log)
    if a.plan and a.cmd not in ('track', 'frames', 'cover'):
        span = samples(d, a.t, a.t) if a.cmd in ('at', 'see') else samples(d, a.t0, a.t1)
        _VIEW['cam'] = camera_path(video, d, a.plan, span)
        _VIEW['layers'] = clip_layers(video, d, a.plan, span, log)
        _VIEW['cache'].clear()
    if a.cmd == 'track':
        res = {'samples': len(d['frames']), 'step': d['step'], 'ms_per_sample': d.get('_ms')}
    elif a.cmd == 'cover':
        res = cover(video, d, a.plan, a.t0, a.t1, log)
    elif a.cmd == 'at':
        res = at(d, a.t)
    elif a.cmd == 'space':
        if not a.w or not a.h:
            raise BodyError('give --w and --h (pixels of a 1080-wide frame)')
        res = find_space(d, a.t0, a.t1, a.w, a.h, a.platform)
    elif a.cmd == 'zones':
        res = zones(d, a.t0, a.t1, a.platform)
    elif a.cmd == 'frames':
        res = {'step': d['step'], 'skeleton': SKELETON, 'hand_bones': HAND_BONES, 'samples': frames(d, a.t0, a.t1),
               'cuts': [round(f / d['fps'], 3) for f in d.get('cuts') or []]}
    elif a.cmd == 'see':
        res = draw(video, d, a.t, a.out or str(workdir(video) / f'body_{a.t:.2f}.jpg'), (a.w, a.h) if a.w and a.h else None, a.platform)
    else:
        dur = d['n'] / d['fps']
        edges = [0.0] + sorted(float(x) for x in (a.cuts or '').split(',') if x.strip()) + [dur]
        res = {'shots': [{'start': round(s, 2), 'end': round(e, 2), **summary(d, s, e)} for s, e in zip(edges, edges[1:]) if e - s > 0.05]}
    res['frame'] = {'w': REF_W, 'h': round(REF_W * d['H'] / d['W'])}
    if as_json:
        emit('result', **res)
    else:
        print(json.dumps(res, indent=1, ensure_ascii=False))


if __name__ == '__main__':
    run_cli(lambda: main(sys.argv))

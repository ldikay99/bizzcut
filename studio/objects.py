"""Objects for the AI: cut out and follow any object through a shot from a click or a box.

    python -m studio.objects track <video> --t S (--point X,Y | --box X0,Y0,X1,Y1) [--id ID] [--label L]
                                   [--from S] [--to S] [--cuts S,S,...] [--rate N] [--sheet out.jpg]
                                                                    segment the object at t and follow it forward and
                                                                    backward to the cuts; masks cached per key frame
    python -m studio.objects list   <video> [--t S]                 the tracked objects (with --t: the ones on screen)
    python -m studio.objects see    <video> --t S --out f.jpg [--id ID]  a still with the objects outlined
    python -m studio.objects frames <video> --from S --to S         outlines per key frame (the editor's AI view)
    python -m studio.objects atlas  <video> --id ID --out f.bin     the object's masks for the live preview
    python -m studio.objects remove <video> --id ID                 forget an object

Model (models.json, group "objects", fetched on first use): a 512 px export of the tiny video segmentation model
(Apache-2.0) as four ONNX graphs: image encoder, prompt + mask decoder, memory encoder, memory attention (7 frame
slots + 16 object pointers). ONNX Runtime on the fastest provider that gives the CPU's answers (studio.onnxrun);
nothing loads until an object is tracked.

How a track is stored (<video>.studio/objects/): key frames every `stride` frames (about 5 a second by default),
per key a soft mask at the store size (long side 512, edges snapped to the picture with a guided filter), the box and
the model's confidence. A frame between two keys mixes both masks moved along the box path (mask_at); the editor's
live preview runs the same maths on the GPU with the same masks, so live = export.

Positions in the answers are pixels of a reference frame 1080 wide (like studio.body) plus fractions of the frame.
"""
import argparse, gzip, json, math, re, struct, sys, time
from pathlib import Path

import cv2
import numpy as np

from .common import CPUS, MODELS, emit, json_cli, run_cli, signature, workdir

VERSION = 1
REF_W = 1080
IMG = 512                 # model input size
FEAT = 32                 # feature grid (IMG / 16)
SLOTS = 7                 # memory frames: the prompt frame + 6 most recent
PTRS = 16                 # object pointers
STORE_LONG = 512          # stored mask long side
RATE = 5.0                # key frames per second (default)
SPAN = 15.0               # how far one call follows by default in each direction (s)
MAX_RANGE = 60.0          # longest stretch one call tracks (s)
GONE_STOP = 1.0           # a direction stops after the object has been gone this long (s)
FOLDER = 'sam21_tiny_512'
FILES = ('enc.onnx', 'dec.onnx', 'menc.onnx', 'mattn.onnx', 'consts.npz')
MEAN = np.array([0.485, 0.456, 0.406], np.float32)
STD = np.array([0.229, 0.224, 0.225], np.float32)
PALETTE = ['#22d3ee', '#f472b6', '#a3e635', '#fbbf24', '#a78bfa', '#fb923c', '#34d399', '#f87171']
ID_RE = re.compile(r'^[a-z0-9][a-z0-9_-]{0,31}$')
MAX_OBJECTS = 24


class ObjectError(Exception):
    """A request the engine cannot answer, with a message that says how to fix it."""


# ----------------------------------------------------------------------------------------------------------- model

def model_dir():
    return MODELS / FOLDER


def installed():
    return all((model_dir() / f).exists() for f in FILES)


def ensure_model(log=print):
    """Fetch the model group on first use (tools/fetch_models.py, sha256-verified)."""
    if installed():
        return model_dir()
    import importlib.util
    root = MODELS.parent.parent
    spec = importlib.util.spec_from_file_location('fetch_models', root / 'tools' / 'fetch_models.py')
    fm = importlib.util.module_from_spec(spec); spec.loader.exec_module(fm)
    cat = json.loads((root / 'models.json').read_text(encoding='utf-8'))['models']
    log('  objects: fetching the segmentation model (first use, 168 MB)')
    for name, s in cat.items():
        if s.get('group') == 'objects' and not fm.installed(s):
            fm.install(name, s)
    if not installed():
        raise ObjectError('the object model is not installed: run python tools/fetch_models.py --group objects')
    return model_dir()


def _sine_pe(pos, dim=256, temperature=10000.0):
    """1-D sine position encoding of normalised time offsets (as the model was trained)."""
    pe = dim // 2
    t = np.arange(pe, dtype=np.float32)
    t = temperature ** (2 * (t // 2) / pe)
    x = np.asarray(pos, np.float32)[:, None] / t
    return np.concatenate([np.sin(x), np.cos(x)], -1).astype(np.float32)


def _probe_fill(feed):
    """Realistic probe inputs for the provider check: a valid key mask, point labels, the binarize flag."""
    out = {}
    if 'key_bias' in feed:
        kb = np.zeros_like(feed['key_bias']); kb[0, 3 * 1024:SLOTS * 1024] = -1e4; out['key_bias'] = kb
    if 'point_labels' in feed:
        out['point_labels'] = np.ones_like(feed['point_labels'])
        out['point_coords'] = np.abs(feed['point_coords']) * 200
    if 'binarize' in feed:
        out['binarize'] = np.zeros_like(feed['binarize'])
    if 'image' in feed:
        out['image'] = feed['image'] * 2
    return out


class Segmenter:
    """The four graphs on one provider. encode(rgb) -> features; prompt() / follow() -> one frame's result."""

    def __init__(self, provider=None, threads=0, log=None):
        from .onnxrun import sessions
        d = ensure_model(log or (lambda *a: None))
        try:
            self.s, self.provider = sessions(d, ('enc', 'dec', 'menc', 'mattn'), [provider] if provider else None, threads, _probe_fill, log)
        except RuntimeError as ex:
            raise ObjectError(f'the object model could not start: {ex}')
        z = np.load(d / 'consts.npz')
        self.vision_pos = z['vision_pos'].reshape(1, 256, -1).transpose(0, 2, 1).copy()      # (1, 1024, 256)
        self.mem_pos = z['maskmem_pos'].reshape(1, 64, -1).transpose(0, 2, 1).copy()          # (1, 1024, 64)
        self.tpos = z['maskmem_tpos']                                                         # (7, 64)
        self.no_mem = z['no_mem_embed'].reshape(1, 256, 1, 1)
        self.no_obj_ptr = z['no_obj_ptr']

    def encode(self, rgb512):
        x = (rgb512.astype(np.float32) / 255 - MEAN) / STD
        f, s0, s1 = self.s['enc'].run(None, {'image': np.ascontiguousarray(x.transpose(2, 0, 1)[None])})
        return {'feat': f, 's0': s0, 's1': s1}

    def _decode(self, pix, enc, pts, labels):
        masks, iou, ptrs, score = self.s['dec'].run(None, {
            'pix_feat': pix.astype(np.float32), 'feat_s0': enc['s0'], 'feat_s1': enc['s1'],
            'point_coords': np.asarray(pts, np.float32)[None], 'point_labels': np.asarray(labels, np.float32)[None]})
        # one point or none: the best of the three multi-mask outputs; a box (two corners): the single output
        k = 1 + int(np.argmax(iou[0, 1:])) if len(labels) <= 1 else 0
        logit = float(np.asarray(score).ravel()[0])
        present = logit > 0
        m = masks[0, k].astype(np.float32) if present else np.full((masks.shape[2], masks.shape[3]), -1024.0, np.float32)
        return m, (ptrs[k] if present else self.no_obj_ptr).astype(np.float32), logit, float(iou[0, k])

    def _memory(self, enc, mask, logit, binarize):
        mm = self.s['menc'].run(None, {'vision_feat': enc['feat'], 'mask_lowres': mask[None, None].astype(np.float32),
                                       'binarize': np.array([1.0 if binarize else 0.0], np.float32),
                                       'obj_score': np.array([[logit]], np.float32)})[0]
        return mm.reshape(1, 64, -1).transpose(0, 2, 1).copy()                                # (1, 1024, 64)

    def prompt(self, enc, pts, labels):
        """The prompted frame: points / box corners in model pixels (512 space)."""
        m, ptr, logit, iou = self._decode(enc['feat'] + self.no_mem, enc, pts, labels)
        return {'mask': m, 'ptr': ptr, 'logit': logit, 'iou': iou, 'mem': self._memory(enc, m, logit, True)}

    def follow(self, enc, cond, recent, ptr_hist, n_keys):
        """A later frame from the memory: cond = the prompted frame, recent = up to 6 frames (nearest first),
        ptr_hist = [(key distance, pointer)] nearest first, n_keys = keys in this pass."""
        mem = np.zeros((1, SLOTS * 1024, 64), np.float32)
        pos = np.zeros_like(mem)
        bias = np.full((1, SLOTS * 1024 + PTRS * 4), -1e4, np.float32)
        blocks = [(cond['mem'], SLOTS - 1)] + [(r['mem'], j) for j, r in enumerate(recent[:SLOTS - 1])]
        for s, (mm, row) in enumerate(blocks):
            mem[0, s * 1024:(s + 1) * 1024] = mm[0]
            pos[0, s * 1024:(s + 1) * 1024] = self.mem_pos[0] + self.tpos[row]
            bias[0, s * 1024:(s + 1) * 1024] = 0
        ptrs = np.zeros((PTRS, 256), np.float32)
        tp = np.zeros((PTRS, 256), np.float32)
        hist = ptr_hist[:PTRS]
        if hist:
            tmax = max(1, min(n_keys, PTRS) - 1)
            ptrs[:len(hist)] = np.stack([p for _, p in hist])
            tp[:len(hist)] = _sine_pe([d / tmax for d, _ in hist])
            bias[0, SLOTS * 1024:SLOTS * 1024 + len(hist) * 4] = 0
        pix = self.s['mattn'].run(None, {'curr': enc['feat'].reshape(1, 256, -1).transpose(0, 2, 1).copy(),
                                         'curr_pos': self.vision_pos, 'mem': mem, 'mem_pos': pos,
                                         'ptrs': ptrs, 'ptr_tpos': tp, 'key_bias': bias})[0]
        m, ptr, logit, iou = self._decode(pix, enc, [[0.0, 0.0]], [-1])
        return {'mask': m, 'ptr': ptr, 'logit': logit, 'iou': iou, 'mem': self._memory(enc, m, logit, False)}


# ------------------------------------------------------------------------------------------------------- the store

def store_size(W, H):
    k = STORE_LONG / max(W, H)
    return max(8, round(W * k)), max(8, round(H * k))


def folder(video):
    d = workdir(video) / 'objects'
    d.mkdir(exist_ok=True)
    return d


def video_info(video):
    cap = cv2.VideoCapture(str(video))
    W, H = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    cap.release()
    if not W or not H or n <= 0:
        raise ObjectError(f'cannot read {Path(video).name}')
    return W, H, fps, n


def load_index(video):
    """The object index of this video: {version, sig, W, H, fps, n, store, objects}. Objects tracked on an older cut
    are kept with stale=True (their prompt can be tracked again)."""
    f = folder(video) / 'index.json'
    sig = signature(video)
    d = None
    if f.exists():
        try:
            d = json.loads(f.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            d = None
    if not d or d.get('version') != VERSION:
        W, H, fps, n = video_info(video)
        d = {'version': VERSION, 'sig': sig, 'W': W, 'H': H, 'fps': fps, 'n': n, 'store': list(store_size(W, H)), 'objects': {}}
    if d.get('sig') != sig:
        W, H, fps, n = video_info(video)
        for o in d['objects'].values():
            o['stale'] = True
        d.update(sig=sig, W=W, H=H, fps=fps, n=n, store=list(store_size(W, H)))
    return d


_INDEX = {}


def index_cached(video):
    """The index for readers that run many times (effects per frame, find_space per sample): read again only when
    the file changes, the video's signature computed once per process. None when nothing was tracked."""
    f = workdir(video) / 'objects' / 'index.json'
    try:
        mt = f.stat().st_mtime_ns
    except OSError:
        return None
    key = str(Path(video).resolve())
    hit = _INDEX.get(key)
    if hit and hit[0] == mt:
        return hit[1]
    try:
        d = json.loads(f.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None
    sig = hit[2] if hit else signature(video)
    if d.get('sig') != sig:
        for o in d.get('objects', {}).values():
            o['stale'] = True
    _INDEX[key] = (mt, d, sig)
    return d


def save_index(video, d):
    f = folder(video) / 'index.json'
    tmp = f.with_name(f'index.{id(d)}.tmp')
    tmp.write_text(json.dumps(d, separators=(',', ':')), encoding='utf-8')
    tmp.replace(f)


_TRACKS = {}


def load_track(video, oid):
    """(keys int32[K], masks uint8[K, sh, sw], boxes float32[K, 4] (fractions, -1 = absent), logits float32[K]) or
    None. Cached per process by file and mtime."""
    f = folder(video) / f'{oid}.npz'
    try:
        st = f.stat()
    except OSError:
        return None
    key = str(f)
    hit = _TRACKS.get(key)
    if hit and hit[0] == st.st_mtime_ns:
        return hit[1]
    z = np.load(f)
    tr = (z['keys'].astype(np.int32), z['masks'], z['boxes'].astype(np.float32), z['logits'].astype(np.float32))
    if len(_TRACKS) > 16:
        _TRACKS.pop(next(iter(_TRACKS)))
    _TRACKS[key] = (st.st_mtime_ns, tr)
    return tr


def live(d, oid):
    """The index entry of a usable object (not stale), else None."""
    o = d['objects'].get(oid)
    return o if o and not o.get('stale') else None


# --------------------------------------------------------------------------------------------- mask between keys

def blend_at(keys, boxes, i):
    """Which stored keys make frame i and how: (ka, kb, w, d) = key indices, the weight of kb, and the box-centre
    offset kb - ka (fractions). None outside the track. The live preview does exactly this (web objects.ts)."""
    if not len(keys) or i < keys[0] or i > keys[-1]:
        return None
    j = int(np.searchsorted(keys, i, 'right')) - 1
    if keys[j] == i or j >= len(keys) - 1:
        return j, j, 0.0, (0.0, 0.0)
    a, b = int(keys[j]), int(keys[j + 1])
    w = (i - a) / (b - a)
    ba, bb = boxes[j], boxes[j + 1]
    if ba[0] < 0 or bb[0] < 0:
        d = (0.0, 0.0)
    else:
        d = (float(bb[0] + bb[2] - ba[0] - ba[2]) / 2, float(bb[1] + bb[3] - ba[1] - ba[3]) / 2)
    return j, j + 1, w, d


def _sample(mask_u8, W, H, ox, oy):
    """mask (sh, sw) uint8 sampled bilinearly at every output pixel centre moved by (ox, oy) fractions, edges
    clamped: what a GPU texture lookup at uv - (ox, oy) returns."""
    sh, sw = mask_u8.shape
    M = np.float32([[sw / W, 0, 0.5 * sw / W - 0.5 - ox * sw], [0, sh / H, 0.5 * sh / H - 0.5 - oy * sh]])
    return cv2.warpAffine(mask_u8, M, (W, H), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)


def mask_at(video, oid, i, W, H, d=None):
    """The object's soft mask (float32 0-1, H x W) at frame i of the video, or None where it is not tracked."""
    d = d or load_index(video)
    if not live(d, oid):
        return None
    tr = load_track(video, oid)
    if tr is None:
        return None
    keys, masks, boxes, _ = tr
    b = blend_at(keys, boxes, i)
    if b is None:
        return None
    ka, kb, w, (dx, dy) = b
    A = _sample(masks[ka], W, H, w * dx, w * dy).astype(np.float32)
    if kb == ka or w <= 0:
        return A * np.float32(1 / 255)
    B = _sample(masks[kb], W, H, -(1 - w) * dx, -(1 - w) * dy).astype(np.float32)
    return cv2.addWeighted(A, (1 - w) / 255, B, w / 255, 0)


def box_at(d, tr, i):
    """Interpolated box (fractions) at frame i, or None."""
    keys, _, boxes, _ = tr
    b = blend_at(keys, boxes, i)
    if b is None:
        return None
    ka, kb, w, _ = b
    A, B = boxes[ka], boxes[kb]
    if A[0] < 0 and B[0] < 0:
        return None
    if A[0] < 0:
        return B.tolist()
    if B[0] < 0:
        return A.tolist()
    return (A * (1 - w) + B * w).tolist()


# ------------------------------------------------------------------------------------------------------- tracking

def _refine(logits, gray, sw, sh):
    """Model logits (128 x 128 over the squeezed frame) -> soft mask at the store size, its edge snapped to the
    picture with a guided filter."""
    lg = cv2.resize(logits, (sw, sh), interpolation=cv2.INTER_LINEAR)
    soft = 1 / (1 + np.exp(-np.clip(lg, -30, 30)))
    if soft.max() < 0.5:
        return np.zeros((sh, sw), np.uint8)
    I = gray.astype(np.float32) / 255
    r, eps = 2, 2e-3
    box = lambda x: cv2.boxFilter(x, -1, (2 * r + 1, 2 * r + 1))
    mI, mp = box(I), box(soft)
    a = (box(I * soft) - mI * mp) / (box(I * I) - mI * mI + eps)
    b = mp - a * mI
    q = box(a) * I + box(b)
    # only the band along the model's edge is re-solved; faint values far from the object are cut to 0 (an outline
    # or a glow drawn from the mask would otherwise tint whatever sits near it)
    near = cv2.dilate((soft > 0.25).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
    q = np.where(near, q, 0)
    q = np.where((soft > 0.98) & near, np.maximum(q, soft), q)
    q = np.clip((q - 0.08) / 0.84, 0, 1)
    return (q * 255 + 0.5).astype(np.uint8)


def _box(mask_u8):
    sh, sw = mask_u8.shape
    ys, xs = np.nonzero(mask_u8 > 127)
    if len(xs) < 3:
        return [-1.0, -1.0, -1.0, -1.0]
    return [xs.min() / sw, ys.min() / sh, (xs.max() + 1) / sw, (ys.max() + 1) / sh]


def _read(video, frames, sw, sh):
    """{frame: (rgb 512 x 512, gray at store size)} for the wanted frames (one sequential decode)."""
    want = sorted(set(frames))
    out = {}
    cap = cv2.VideoCapture(str(video))
    pos = want[0]
    cap.set(cv2.CAP_PROP_POS_FRAMES, pos)
    for f in want:
        while pos < f:
            cap.grab(); pos += 1
        ok, bgr = cap.read(); pos += 1
        if not ok:
            break
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        out[f] = (cv2.resize(rgb, (IMG, IMG), interpolation=cv2.INTER_AREA),
                  cv2.resize(cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY), (sw, sh), interpolation=cv2.INTER_AREA))
    cap.release()
    return out


def _pass(args):
    """One direction of a track: keys in processing order (the prompted frame first)."""
    video, keys, pts, labels, sw, sh, provider, threads, stop = args
    seg = Segmenter(provider, threads)
    tic = time.perf_counter()
    frames = _read(video, keys, sw, sh)
    out = []
    cond, recent, gone = None, [], 0
    for k, f in enumerate(keys):
        if f not in frames:
            break
        rgb, gray = frames[f]
        enc = seg.encode(rgb)
        if cond is None:
            st = seg.prompt(enc, pts, labels)
            cond = st
        else:
            hist = [(1 + j, r['ptr']) for j, r in enumerate(recent[:PTRS - 1])] + [(k, cond['ptr'])]
            st = seg.follow(enc, cond, recent, hist, len(keys))
            recent.insert(0, st)
            del recent[SLOTS - 1:]
        m = _refine(st['mask'], gray, sw, sh) if st['logit'] > 0 else np.zeros((sh, sw), np.uint8)
        bx = _box(m)
        out.append((f, m, bx, st['logit']))
        gone = gone + 1 if bx[0] < 0 else 0
        if k and gone >= stop:                                   # gone for a while: it left the shot, stop here
            break
    while len(out) > 1 and out[-1][2][0] < 0:                    # the track ends where the object was last seen
        out.pop()
    return out, seg.provider, time.perf_counter() - tic


def shot_bounds(video, f, n, fps, cuts=()):
    """The shot around frame f: [a, b) between the hard cuts of the video and the given cut times (s)."""
    from .track import shot_cuts
    try:
        hard, _ = shot_cuts(video, lambda *a, **k: None)
    except Exception:
        hard = []
    edges = sorted({int(c) for c in hard} | {int(round(float(c) * fps)) for c in cuts if c is not None})
    a = max([c for c in edges if c <= f] + [0])
    b = min([c for c in edges if c > f] + [n])
    return a, b


def new_id(d, label):
    base = re.sub(r'[^a-z0-9]+', '-', (label or 'object').lower()).strip('-')[:24] or 'object'
    if not base[0].isalnum():
        base = 'object'
    if base not in d['objects']:
        return base
    k = 2
    while f'{base}-{k}' in d['objects']:
        k += 1
    return f'{base}-{k}'


def track(video, t, point=None, box=None, oid=None, label=None, t0=None, t1=None, cuts=(), rate=None, sheet=None,
          log=print, provider=None):
    """Segment the object under `point` (or inside `box`), reference pixels of a 1080-wide frame, at time t, and
    follow it forward and backward to the cuts (or to t0 / t1). Returns the summary the tools answer with."""
    d = load_index(video)
    W, H, fps, n = d['W'], d['H'], d['fps'], d['n']
    href = REF_W * H / W
    sw, sh = d['store']
    if (point is None) == (box is None):
        raise ObjectError('give either point [x, y] or box [x0, y0, x1, y1] (pixels of a 1080-wide frame)')
    if oid is not None and not ID_RE.match(oid):
        raise ObjectError('object id: lower-case letters, digits, - and _ (up to 32)')
    if oid is None and len(d['objects']) >= MAX_OBJECTS:
        raise ObjectError(f'this video already has {MAX_OBJECTS} objects: remove one first (remove_object)')
    f = min(n - 1, max(0, int(round(float(t) * fps))))
    if point is not None:
        x, y = float(point[0]), float(point[1])
        if not (0 <= x <= REF_W and 0 <= y <= href):
            raise ObjectError(f'point {x:.0f}, {y:.0f} is outside the frame (1080 x {href:.0f})')
        pts, labels = [[x / REF_W * IMG, y / href * IMG]], [1]
        prompt = {'point': [round(x), round(y)]}
    else:
        x0, y0, x1, y1 = (float(v) for v in box)
        x0, x1 = sorted((max(0, x0), min(REF_W, x1)))
        y0, y1 = sorted((max(0, y0), min(href, y1)))
        if x1 - x0 < 4 or y1 - y0 < 4:
            raise ObjectError('the box is too small: give its two corners [x0, y0, x1, y1] around the whole object')
        pts, labels = [[x0 / REF_W * IMG, y0 / href * IMG], [x1 / REF_W * IMG, y1 / href * IMG]], [2, 3]
        prompt = {'box': [round(x0), round(y0), round(x1), round(y1)]}
    a, b = shot_bounds(video, f, n, fps, cuts)
    lo = max(a, int(round(t0 * fps)) if t0 is not None else f - int(SPAN * fps))
    hi = min(b, int(round(t1 * fps)) + 1 if t1 is not None else f + int(SPAN * fps) + 1)
    lo, hi = min(lo, f), max(hi, f + 1)
    if (hi - lo) / fps > MAX_RANGE + 0.1:
        raise ObjectError(f'{(hi - lo) / fps:.0f} s is too long for one call: give from / to within {MAX_RANGE:.0f} s')
    rate = float(rate or RATE)
    stride = max(1, int(round(fps / max(0.5, min(rate, fps)))))
    fwd = list(range(f, hi, stride))
    if fwd[-1] != hi - 1:
        fwd.append(hi - 1)
    back = [f] + list(range(f - stride, lo - 1, -stride))
    if back[-1] != lo:
        back.append(lo)
    if lo == f:
        back = [f]
    tic = time.perf_counter()
    jobs = [fwd] + ([back] if len(back) > 1 else [])
    import os
    split = len(jobs) == 2 and min(len(fwd), len(back)) >= 4 and CPUS >= 8 and os.environ.get('RS_OBJECT_PROCS', '1') == '2'
    threads = max(1, CPUS // 2) if split else 0
    stop = max(3, int(round(GONE_STOP * fps / stride)))
    args = [(str(video), keys, pts, labels, sw, sh, provider, threads, stop) for keys in jobs]
    if split:
        from concurrent.futures import ProcessPoolExecutor
        with ProcessPoolExecutor(2) as ex:
            res = list(ex.map(_pass, args))
    else:
        res = [_pass(x) for x in args]
    rows = {}
    for out, prov, _ in res:
        for fr, m, bx, lg in out:
            rows.setdefault(fr, (m, bx, lg))
    used = res[0][1]
    keys = np.array(sorted(rows), np.int32)
    masks = np.stack([rows[k][0] for k in keys])
    boxes = np.array([rows[k][1] for k in keys], np.float32)
    logits = np.array([rows[k][2] for k in keys], np.float32)
    sec = time.perf_counter() - tic
    if logits[np.searchsorted(keys, f)] <= 0 or boxes[np.searchsorted(keys, f)][0] < 0:
        raise ObjectError('nothing was found there at that moment: click on the object itself (its middle), or give a box '
                          'around it; see_frame shows the frame with its pixel grid')
    d = load_index(video)                                           # another call may have written meanwhile
    oid = oid or new_id(d, label)
    old = d['objects'].get(oid, {})
    colour = old.get('colour') or PALETTE[len(d['objects']) % len(PALETTE)]
    np.savez_compressed(folder(video) / f'{oid}.npz', keys=keys, masks=masks, boxes=boxes, logits=logits)
    present = boxes[:, 0] >= 0
    entry = {'label': label or old.get('label') or oid, 't': round(f / fps, 3), **prompt, 'from': round(int(keys[0]) / fps, 3),
             'to': round(int(keys[-1]) / fps, 3), 'stride': stride, 'keys': int(len(keys)), 'colour': colour,
             'protect': old.get('protect', True), 'seen': round(float(present.mean()), 3),
             'ms_per_key': round(sec * 1000 / len(keys) * (2 if split else 1)), 'provider': used.replace('ExecutionProvider', ''),
             'created': int(time.time())}
    d['objects'][oid] = entry
    save_index(video, d)
    log(f'  objects: {oid} {len(keys)} keys in {sec:.1f} s ({entry["ms_per_key"]} ms a key, {entry["provider"]}'
        + (', 2 processes' if split else '') + ')')
    res = summary(d, oid, (keys, masks, boxes, logits))
    if sheet:
        res['sheet'] = contact_sheet(video, d, oid, sheet)
    res['seconds'] = round(sec, 1)
    return res


def summary(d, oid, tr):
    """What a tool answers about one object: its range, how much of it the object is visible, and the box path."""
    o = d['objects'][oid]
    keys, _, boxes, logits = tr
    fps, href = d['fps'], REF_W * d['H'] / d['W']
    path, step = [], max(1, len(keys) // 24)
    for j in range(0, len(keys), step):
        b = boxes[j]
        path.append({'t': round(int(keys[j]) / fps, 2), **({'x': round(b[0] * REF_W), 'y': round(b[1] * href), 'w': round((b[2] - b[0]) * REF_W),
                                                              'h': round((b[3] - b[1]) * href)} if b[0] >= 0 else {'gone': True})})
    gone = [round(int(k) / fps, 2) for k, b in zip(keys, boxes) if b[0] < 0]
    out = {'object': oid, 'label': o['label'], 'from': o['from'], 'to': o['to'], 'frames': int(keys[-1] - keys[0] + 1),
           'keys': int(len(keys)), 'visible': o['seen'], 'colour': o['colour'], 'box_path': path}
    if gone:
        out['hidden_at'] = gone[:12]
    return out


# ------------------------------------------------------------------------------------------------------- reading

def listing(d, t=None):
    """Every object (or, with t, the ones on screen at t with their box)."""
    out = []
    href = REF_W * d['H'] / d['W']
    for oid, o in d['objects'].items():
        item = {'object': oid, 'label': o['label'], 'from': o['from'], 'to': o['to'], 'visible': o.get('seen'),
                'colour': o['colour'], 'protect': o.get('protect', True)}
        if o.get('stale'):
            item['stale'] = 'the edit changed since it was tracked: track it again (track_object with object=' + oid + ')'
        if t is not None:
            if o.get('stale'):
                continue
            tr = load_track(d['_video'], oid) if d.get('_video') else None
            b = box_at(d, tr, int(round(t * d['fps']))) if tr else None
            if not b:
                continue
            item.update(x=round(b[0] * REF_W), y=round(b[1] * href), w=round((b[2] - b[0]) * REF_W), h=round((b[3] - b[1]) * href),
                        center=[round((b[0] + b[2]) / 2, 3), round((b[1] + b[3]) / 2, 3)])
        out.append(item)
    return out


def outlines(mask_u8, keep=3):
    """Outlines of a stored mask as polygons in fractions (largest first)."""
    sh, sw = mask_u8.shape
    cs, _ = cv2.findContours((mask_u8 > 127).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cs = sorted(cs, key=cv2.contourArea, reverse=True)[:keep]
    out = []
    for c in cs:
        if cv2.contourArea(c) < 4:
            continue
        p = cv2.approxPolyDP(c, 1.2, True)[:, 0, :]
        out.append([[round(float(x) / sw, 4), round(float(y) / sh, 4)] for x, y in p])
    return out


def frames(video, d, t0, t1):
    """Per object the key frames of a range with outline and box (fractions): what the editor's AI view draws."""
    fps = d['fps']
    a, b = int(math.floor(t0 * fps)), int(math.ceil(t1 * fps))
    out = []
    for oid, o in d['objects'].items():
        if o.get('stale'):
            continue
        tr = load_track(video, oid)
        if tr is None:
            continue
        keys, masks, boxes, _ = tr
        sel = [j for j, k in enumerate(keys) if a - o['stride'] <= k <= b + o['stride']]
        if not sel:
            continue
        out.append({'object': oid, 'label': o['label'], 'colour': o['colour'],
                    'keys': [{'t': round(int(keys[j]) / fps, 3), 'b': [round(float(v), 4) for v in boxes[j]], 'poly': outlines(masks[j])} for j in sel]})
    return out


def atlas(video, d, oid):
    """The object's masks for the live preview: gzip of b'RSO1', uint32 K, sw, sh, int32 keys[K], float32 boxes[K*4],
    uint8 masks[K*sh*sw]."""
    tr = load_track(video, oid) if live(d, oid) else None
    if tr is None:
        raise ObjectError(f'no object {oid} (list_objects shows the tracked ones)')
    keys, masks, boxes, _ = tr
    sh, sw = masks.shape[1:]
    head = b'RSO1' + struct.pack('<III', len(keys), sw, sh)
    return gzip.compress(head + keys.astype('<i4').tobytes() + boxes.astype('<f4').tobytes() + np.ascontiguousarray(masks).tobytes(), 6)


def _hex(c):
    c = c.lstrip('#')
    return tuple(int(c[k:k + 2], 16) for k in (0, 2, 4))


def _draw_objects(img, video, d, i, only=None, fill=0.35):
    H, W = img.shape[:2]
    for oid, o in d['objects'].items():
        if (only and oid != only) or o.get('stale'):
            continue
        m = mask_at(video, oid, i, W, H, d)
        if m is None:
            continue
        r, g, b = _hex(o['colour'])
        col = np.array([b, g, r], np.float32)
        a = (m * fill)[..., None]
        img[:] = (img * (1 - a) + col * a).astype(np.uint8)
        cs, _ = cv2.findContours((m > 0.5).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        cv2.drawContours(img, cs, -1, (int(b), int(g), int(r)), 2, cv2.LINE_AA)
        if cs:
            x, y, w, h = cv2.boundingRect(max(cs, key=cv2.contourArea))
            cv2.putText(img, o['label'][:24], (x, max(14, y - 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 3, cv2.LINE_AA)
            cv2.putText(img, o['label'][:24], (x, max(14, y - 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (int(b), int(g), int(r)), 1, cv2.LINE_AA)
    return img


def _frame(video, i, long=720):
    cap = cv2.VideoCapture(str(video))
    cap.set(cv2.CAP_PROP_POS_FRAMES, i)
    ok, img = cap.read()
    cap.release()
    if not ok:
        raise ObjectError(f'cannot read frame {i}')
    s = long / max(img.shape[:2])
    return cv2.resize(img, (round(img.shape[1] * s), round(img.shape[0] * s)), interpolation=cv2.INTER_AREA)


def see(video, d, t, out, only=None):
    i = min(d['n'] - 1, max(0, int(round(t * d['fps']))))
    img = _draw_objects(_frame(video, i), video, d, i, only)
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out), img, [cv2.IMWRITE_JPEG_QUALITY, 82])
    return {'t': round(i / d['fps'], 2), 'legend': 'each tracked object tinted and outlined in its colour, with its label'}


def contact_sheet(video, d, oid, out, tiles=6):
    """Six moments of the track side by side, the object tinted and outlined, with times."""
    o = d['objects'][oid]
    fps = d['fps']
    a, b = int(round(o['from'] * fps)), int(round(o['to'] * fps))
    idx = sorted({int(round(a + (b - a) * k / max(1, tiles - 1))) for k in range(tiles)})
    row = []
    for i in idx:
        img = _draw_objects(_frame(video, i, 360), video, d, i, oid, 0.45)
        cv2.putText(img, f'{i / fps:.2f}s', (8, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 0), 3, cv2.LINE_AA)
        cv2.putText(img, f'{i / fps:.2f}s', (8, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1, cv2.LINE_AA)
        row.append(img)
    h = min(r.shape[0] for r in row)
    sheet = np.concatenate([cv2.resize(r, (round(r.shape[1] * h / r.shape[0]), h)) for r in row], 1)
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out), sheet, [cv2.IMWRITE_JPEG_QUALITY, 80])
    return str(out)


# ------------------------------------------------------------------------------------------------------- for others

def occupancy(video, times, cols, rows):
    """Cells covered by a protected object at any of `times` (s) as a bool grid (find_space: a held laptop is not free
    space). Empty when nothing is tracked."""
    occ = np.zeros((rows, cols), bool)
    d = index_cached(video)
    if not d:
        return occ
    for oid, o in d['objects'].items():
        if o.get('stale') or not o.get('protect', True):
            continue
        tr = load_track(video, oid)
        if tr is None:
            continue
        keys, masks, _, _ = tr
        for t in times:
            i = int(round(t * d['fps']))
            if i < keys[0] or i > keys[-1]:
                continue
            j = int(np.argmin(np.abs(keys - i)))
            occ |= cv2.resize(masks[j], (cols, rows), interpolation=cv2.INTER_AREA) > 40
    return occ


def stamp(plan, video):
    """Mark every clip that reads an object or depth map with the store's version, so cached render chunks made
    with an older track are not reused."""
    wd = workdir(video)
    for c in plan:
        oid = c.get('object')
        if isinstance(oid, str) and oid:
            p = wd / 'objects' / f'{oid}.npz'
            c['_obj'] = p.stat().st_mtime_ns if p.exists() else 0
    return plan


def set_protect(video, oid, on):
    d = load_index(video)
    if oid not in d['objects']:
        raise ObjectError(f'no object {oid}')
    d['objects'][oid]['protect'] = bool(on)
    save_index(video, d)


def remove(video, oid):
    d = load_index(video)
    if oid not in d['objects']:
        raise ObjectError(f'no object {oid} (list_objects shows the tracked ones)')
    del d['objects'][oid]
    (folder(video) / f'{oid}.npz').unlink(missing_ok=True)
    save_index(video, d)


# ------------------------------------------------------------------------------------------------------------- CLI

def _nums(s, n):
    try:
        v = [float(x) for x in str(s).replace(' ', '').split(',')]
    except ValueError:
        v = []
    if len(v) != n:
        raise ObjectError(f'expected {n} numbers separated by commas, got {s!r}')
    return v


def main(argv=None):
    as_json = json_cli(argv)
    ap = argparse.ArgumentParser(prog='python -m studio.objects', description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('cmd', choices=['track', 'list', 'see', 'frames', 'atlas', 'remove', 'protect'])
    ap.add_argument('video')
    ap.add_argument('--t', type=float)
    ap.add_argument('--point')
    ap.add_argument('--box')
    ap.add_argument('--id')
    ap.add_argument('--label')
    ap.add_argument('--from', dest='t0', type=float)
    ap.add_argument('--to', dest='t1', type=float)
    ap.add_argument('--cuts', default='')
    ap.add_argument('--rate', type=float)
    ap.add_argument('--sheet')
    ap.add_argument('--out')
    ap.add_argument('--on', default='1')
    ap.add_argument('--provider')
    a = ap.parse_args(argv[1:] if argv else None)
    log = (lambda *x, **k: print(*x, file=sys.stderr)) if as_json else print
    video = Path(a.video)
    if not video.exists():
        raise ObjectError(f'no such video: {video.name}')
    if a.cmd == 'track':
        if a.t is None:
            raise ObjectError('give --t (seconds)')
        res = track(video, a.t, _nums(a.point, 2) if a.point else None, _nums(a.box, 4) if a.box else None, a.id, a.label,
                    a.t0, a.t1, [float(x) for x in a.cuts.split(',') if x.strip()], a.rate, a.sheet, log, a.provider)
    else:
        d = load_index(video)
        d['_video'] = str(video)
        if a.cmd == 'list':
            res = {'objects': listing(d, a.t)}
        elif a.cmd == 'see':
            if a.t is None:
                raise ObjectError('give --t (seconds)')
            res = see(video, d, a.t, a.out or str(workdir(video) / f'objects_{a.t:.2f}.jpg'), a.id)
        elif a.cmd == 'frames':
            res = {'objects': frames(video, d, a.t0 or 0.0, a.t1 if a.t1 is not None else d['n'] / d['fps'])}
        elif a.cmd == 'atlas':
            if not a.id or not a.out:
                raise ObjectError('give --id and --out')
            data = atlas(video, d, a.id)
            Path(a.out).write_bytes(data)
            res = {'bytes': len(data)}
        elif a.cmd == 'protect':
            set_protect(video, a.id, a.on not in ('0', 'false', 'no'))
            res = {'object': a.id, 'protect': a.on not in ('0', 'false', 'no')}
        else:
            remove(video, a.id)
            res = {'removed': a.id}
    res['frame'] = {'w': REF_W, 'h': round(REF_W * load_index(video)['H'] / load_index(video)['W'])}
    if as_json:
        emit('result', **res)
    else:
        print(json.dumps(res, indent=1, ensure_ascii=False))


if __name__ == '__main__':
    run_cli(lambda: main(sys.argv))

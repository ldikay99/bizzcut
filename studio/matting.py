"""Person matting toolkit: models, temporal consistency, edge-band refinement, foreground colour estimation.

    python -m studio.matting fetch [name ...]        install models (via tools/fetch_models.py, models.json)
    python -m studio.matting list                    models, licences, which ones are present

Pieces (all numpy / OpenCV, no other dependency):
  Net            one ONNX matting/segmentation model on one ONNX Runtime provider (CUDA / DirectML / CoreML /
                 OpenVINO / CPU), frame in -> alpha out at the frame's size. Recurrent models keep their state
                 until reset() (call it at hard cuts).
  Stabilizer     offline temporal consistency: every matte is compared with its neighbours (t-2 .. t+2) after
                 aligning them with optical flow; a robust per-pixel median removes flicker and parts that pop in
                 or out for a frame or two, while photometric checks keep real motion (fast hands) untouched.
  refine()       output-resolution matte: trimap from the coarse matte -> only the uncertain band is solved
                 again at full resolution with a colour guided filter (hair strands, helmet rim), the rest stays
                 a clean 0/1. Cost scales with the length of the outline, not with the frame.
  foreground()   colour decontamination: the person's true colour in semi-transparent pixels (hair, motion
                 blur), so compositing on a new background shows no halo of the old one.
                 blur-fusion (Forte & Pitie 2021) by default; multilevel (Germer et al. 2020) for stills.
  composite()    alpha-blend with decontaminated foreground, light wrap and spill suppression.

Model choice and numbers: see tools/matte_eval.py (temporal stability in the head zone, helmet coverage, edge width,
speed per provider).
"""
import argparse, math, os, sys, time, urllib.request
from pathlib import Path

import cv2
import numpy as np

from .common import MODELS

# How to feed each model. Downloads (url, sha256, bytes, licence) live in the repo-root models.json and are installed
# by tools/fetch_models.py (setup_env.py runs it); `key` = the models.json entry. `size`: fixed (w, h) input, else the
# frame's aspect ratio with `short` side. norm: 'unit' = RGB in [0, 1], 'half' = [-1, 1], 'imnet' = ImageNet mean/std.
REGISTRY = {
    'rvm': dict(key='rvm', file='rvm_mobilenetv3.onnx', recurrent=True, short=540, norm='unit', out='alpha',
                desc='Robust Video Matting, MobileNetV3, recurrent'),
    'birefnet-lite': dict(key='birefnet_lite', file='birefnet_lite_fp16.onnx', size=(1024, 1024), norm='imnet', out='logit',
                          desc='BiRefNet-lite (Swin-T) general dichotomous segmentation, 1024 px'),
    'modnet': dict(key='modnet', file='modnet.onnx', short=512, mult=32, norm='half', out='alpha', desc='MODNet portrait matting'),
    # ormbg is fully convolutional, but the published graph has its upsampling sizes frozen at 1024x1024.
    # prepare() rewrites them to follow the tensors (needs the `onnx` package once) so CPU engines can run it at the
    # frame's own aspect ratio; GPU engines use the original fixed graph (DirectML compiles it much faster).
    'ormbg': dict(key='ormbg', file='ormbg_dyn_fp16.onnx', raw='ormbg_fp16.onnx', patch='dynamic_resize',
                  short=576, mult=32, size_fixed=(1024, 1024), norm='unit', out='alpha',
                  desc='ormbg (ISNet trained on synthetic people)'),
}
IMNET = (np.array([0.485, 0.456, 0.406], np.float32), np.array([0.229, 0.224, 0.225], np.float32))


def model_path(name):
    """Path of the model file to load (the patched one if it exists, else the downloaded original)."""
    s = REGISTRY[name]; p = MODELS / s['file']
    return p if p.exists() or 'raw' not in s else MODELS / s['raw']


def dynamic_resize(src, dst):
    """Rewrite every Resize so its output size follows the tensor it is concatenated with (or the input image),
    instead of the constants baked in at export time. Makes a fixed-size fully convolutional graph run at any size."""
    import onnx
    from onnx import helper, numpy_helper
    m = onnx.load(str(src)); g = m.graph
    cons = {}
    for n in g.node:
        for i in n.input: cons.setdefault(i, []).append(n)
    for k in (0, 2, 4): g.initializer.append(numpy_helper.from_array(np.array([k], np.int64), f'dyn_c{k}'))
    inp = g.input[0].name; add = {}
    for n in g.node:
        if n.op_type != 'Resize': continue
        nxt = cons[n.output[0]][0]; via = n.output[0]
        if nxt.op_type == 'Cast': via = nxt.output[0]; nxt = cons[via][0]
        tgt = [i for i in nxt.input if i != via][0] if nxt.op_type == 'Concat' else inp
        p = n.name + '_dyn'
        add[id(n)] = [helper.make_node('Shape', [n.input[0]], [p + '_a'], name=p + '_a'),
                      helper.make_node('Slice', [p + '_a', 'dyn_c0', 'dyn_c2', 'dyn_c0'], [p + '_s0'], name=p + '_s0'),
                      helper.make_node('Shape', [tgt], [p + '_b'], name=p + '_b'),
                      helper.make_node('Slice', [p + '_b', 'dyn_c2', 'dyn_c4', 'dyn_c0'], [p + '_s1'], name=p + '_s1'),
                      helper.make_node('Concat', [p + '_s0', p + '_s1'], [p], name=p, axis=0)]
        n.input[3] = p
    nodes = []
    for n in list(g.node): nodes += add.get(id(n), []); nodes.append(n)
    del g.node[:]; g.node.extend(nodes)
    for t in list(g.input) + list(g.output):
        d = t.type.tensor_type.shape.dim; d[2].dim_param = 'h'; d[3].dim_param = 'w'
    del g.value_info[:]
    onnx.save(m, str(dst))


def catalog():
    """models.json entries (url, sha256, bytes, licence, required...)."""
    import json
    f = MODELS.parent.parent / 'models.json'
    return json.loads(f.read_text(encoding='utf-8')).get('models', {}) if f.exists() else {}


def licence(name):
    return catalog().get(REGISTRY[name]['key'], {}).get('licence', '?')


def prepare(name):
    """One-time post-processing after tools/fetch_models.py downloaded a model (models.json "post"). Idempotent.
    name: models.json key or registry name. ormbg -> ormbg_dyn_fp16.onnx (any input size); others: nothing."""
    reg = next((k for k, v in REGISTRY.items() if name in (k, v['key'])), None)
    spec = REGISTRY.get(reg) if reg else None
    if not spec or spec.get('patch') != 'dynamic_resize': return None
    raw, dst = MODELS / spec['raw'], MODELS / spec['file']
    if dst.exists() and dst.stat().st_mtime >= raw.stat().st_mtime: return dst
    try:
        tmp = dst.with_suffix('.onnx.tmp'); dynamic_resize(raw, tmp); tmp.replace(dst); return dst
    except ImportError:                                    # no `onnx` package: the fixed 1024 px graph still works
        return None


def fetch(name, log=print):
    """Install a model through tools/fetch_models (resumable, sha256-verified, runs prepare()). Never called at
    render time: track() only uses what is installed."""
    import importlib.util
    key = REGISTRY[name]['key']; spec = catalog().get(key)
    if spec is None: raise KeyError(f'{key} is not in models.json')
    tf = MODELS.parent.parent / 'tools' / 'fetch_models.py'
    m = importlib.util.spec_from_file_location('fetch_models', tf); fm = importlib.util.module_from_spec(m); m.loader.exec_module(fm)
    if not fm.installed(spec): fm.install(key, spec)
    else: prepare(key)
    return model_path(name)


def available(name):
    try:
        import onnxruntime  # noqa: F401
    except ImportError:
        return False
    return model_path(name).exists()


def providers():
    """ONNX Runtime providers in the order studio.hw measured them (fastest first), CPU last."""
    try:
        import onnxruntime as ort
    except ImportError:
        return []
    from .hw import ONNX_ORDER
    have = ort.get_available_providers()
    return [p for p in ONNX_ORDER if p in have]


# ---------- models ----------
class Net:
    """One model on one provider. net(rgb_uint8) -> float32 alpha (h, w) in [0, 1] at the frame's size.
    The session is created on the first frame: models with free input dimensions get them pinned to that frame's
    input size, so GPU providers (DirectML especially) compile one static graph instead of a dynamic one."""
    def __init__(self, name, provider='CPUExecutionProvider', threads=0, path=None, short=None, fixed=None):
        """fixed (models with a fixed-size original): True = the original fixed-size graph (GPU providers compile it
        fast; use it on every engine of a run so all chunks match), False = the any-size graph at `short`
        (faster on CPU), None = fixed unless the provider is the CPU."""
        self.name, self.spec, self.provider, self.threads = name, dict(REGISTRY[name]), provider, threads
        self.path = Path(path or model_path(name)); self.sess = None; self._size = None
        if short: self.spec['short'] = short
        if 'raw' in self.spec and path is None:
            if fixed is None: fixed = provider != 'CPUExecutionProvider'
            if fixed or not self.path.exists() or self.path.name == self.spec['raw']:
                self.path = MODELS / self.spec['raw']; self.spec['size'] = self.spec['size_fixed']
        self.reset()

    def _session(self, iw, ih):
        import onnxruntime as ort
        so = ort.SessionOptions(); so.log_severity_level = 3
        if self.threads: so.intra_op_num_threads = self.threads
        if not self.spec.get('recurrent') and not self.spec.get('size'):
            so.add_free_dimension_override_by_name('h', ih); so.add_free_dimension_override_by_name('w', iw)
        self.sess = ort.InferenceSession(str(self.path), so, providers=[self.provider]); self._size = (iw, ih)
        self.input = self.sess.get_inputs()[0].name

    def reset(self):
        """Forget the past (recurrent models). Call at hard cuts."""
        self.rec = [np.zeros((1, 1, 1, 1), np.float32)] * 4

    def in_size(self, w, h):
        s = self.spec
        if s.get('size'): return tuple(s['size'])
        k = s['short'] / min(w, h); m = s.get('mult', 2)
        return max(m, int(round(w * k / m)) * m), max(m, int(round(h * k / m)) * m)

    def __call__(self, rgb):
        h, w = rgb.shape[:2]; s = self.spec; iw, ih = self.in_size(w, h)
        if self.sess is None or (self._size != (iw, ih) and not s.get('recurrent') and not s.get('size')): self._session(iw, ih)
        x = rgb if (iw, ih) == (w, h) else cv2.resize(rgb, (iw, ih), interpolation=cv2.INTER_AREA)
        x = x.astype(np.float32) * np.float32(1 / 255)
        if s['norm'] == 'half': x = x * 2 - 1
        elif s['norm'] == 'imnet': x = (x - IMNET[0]) / IMNET[1]
        x = np.ascontiguousarray(x.transpose(2, 0, 1)[None])
        if s.get('recurrent'):
            _, a, *self.rec = self.sess.run(None, {'src': x, 'r1i': self.rec[0], 'r2i': self.rec[1], 'r3i': self.rec[2],
                                                   'r4i': self.rec[3], 'downsample_ratio': np.array([0.5], np.float32)})
        else:
            a = self.sess.run(None, {self.input: x})[0]
        a = a[0, 0].astype(np.float32)
        if s['out'] == 'logit': a = 1 / (1 + np.exp(-np.clip(a, -30, 30)))
        if a.shape != (h, w): a = cv2.resize(a, (w, h), interpolation=cv2.INTER_LINEAR)
        return np.clip(a, 0, 1)


# ---------- temporal consistency ----------
_dis = None


def flow(g0, g1):
    """Dense optical flow g0 -> g1 (uint8 gray). DIS 'fast' preset: a few ms at 540 px."""
    global _dis
    if _dis is None: _dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_FAST)
    return _dis.calc(g0, g1, None)


_grid = {}


def warp(img, fl):
    """Sample img at p + flow(p): brings frame t+k into frame t's geometry given flow t -> t+k."""
    h, w = fl.shape[:2]
    if (h, w) not in _grid:
        _grid[(h, w)] = np.dstack(np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32)))
    return cv2.remap(img, _grid[(h, w)] + fl, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


def _med3(x, y, z):
    return cv2.max(cv2.min(x, y), cv2.min(cv2.max(x, y), z))


def median5(a, b, c, d, e):
    """Per-pixel median of five arrays with a min/max sorting network (much faster than np.median)."""
    return _med3(e, cv2.max(cv2.min(a, b), cv2.min(c, d)), cv2.min(cv2.max(a, b), cv2.max(c, d)))


class Stabilizer:
    """Offline temporal consistency for a run of mattes inside one shot.

    For frame t the neighbours t-R..t+R are warped into t with optical flow (chained frame-to-frame flows).
    A neighbour only votes where it is photometrically consistent (its warped image matches frame t), so
    occlusions and fast motion fall back to frame t's own matte. The vote is a per-pixel median: one or two
    frames where the helmet edge, a strand of hair or a hand drops out (or a background patch pops in) are
    outvoted, while the matte still follows real motion because neighbours are motion-compensated."""
    def __init__(self, radius=2, photo_tol=18.0):
        self.R, self.tol = radius, photo_tol

    def run(self, alphas, grays):
        """alphas: list of float32 (h, w); grays: list of uint8 (h, w) frames at the same size. Same length.
        Returns the stabilised list."""
        n = len(alphas); R = self.R
        if n < 2: return [a.copy() for a in alphas]
        fwd = [flow(grays[i], grays[i + 1]) for i in range(n - 1)]   # i -> i+1
        bwd = [flow(grays[i + 1], grays[i]) for i in range(n - 1)]   # i+1 -> i
        out = []
        for t in range(n):
            votes = [alphas[t]]
            for direction in (1, -1):
                fl = None
                for k in range(1, R + 1):
                    j = t + direction * k
                    if not 0 <= j < n: break
                    step = fwd[j - 1] if direction > 0 else bwd[j]          # (j-1 -> j) or (j+1 -> j)
                    fl = step.copy() if fl is None else fl + warp(step, fl)  # chain: t -> j
                    a = warp(alphas[j], fl); g = warp(grays[j], fl)
                    good = cv2.absdiff(g, grays[t]) < self.tol
                    good = cv2.erode(good.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
                    votes.append(np.where(good, a, alphas[t]))
            while len(votes) < 2 * R + 1: votes.append(alphas[t])       # shot edges: missing neighbours vote for t
            out.append(median5(*votes) if len(votes) == 5 else np.median(np.stack(votes), axis=0).astype(np.float32))
        return out


# ---------- output-resolution refinement ----------
def _box(x, r):
    return cv2.boxFilter(x, -1, (2 * r + 1, 2 * r + 1), borderType=cv2.BORDER_REFLECT)


def guided_color(I, p, r, eps):
    """He et al. guided filter with a colour guide I (h, w, 3 float32 0-1) on p (h, w float32)."""
    mI = _box(I, r); mp = _box(p, r)
    Ip = _box(I * p[..., None], r) - mI * mp[..., None]
    cov = {}
    for a, b in ((0, 0), (0, 1), (0, 2), (1, 1), (1, 2), (2, 2)):
        cov[a, b] = _box(I[..., a] * I[..., b], r) - mI[..., a] * mI[..., b]
    s00, s01, s02, s11, s12, s22 = (cov[0, 0] + eps, cov[0, 1], cov[0, 2], cov[1, 1] + eps, cov[1, 2], cov[2, 2] + eps)
    # inverse of the symmetric 3x3 [[s00 s01 s02] [s01 s11 s12] [s02 s12 s22]]
    i00 = s11 * s22 - s12 * s12; i01 = s02 * s12 - s01 * s22; i02 = s01 * s12 - s02 * s11
    i11 = s00 * s22 - s02 * s02; i12 = s01 * s02 - s00 * s12; i22 = s00 * s11 - s01 * s01
    det = s00 * i00 + s01 * i01 + s02 * i02
    c0, c1, c2 = Ip[..., 0], Ip[..., 1], Ip[..., 2]
    a0 = (i00 * c0 + i01 * c1 + i02 * c2) / det
    a1 = (i01 * c0 + i11 * c1 + i12 * c2) / det
    a2 = (i02 * c0 + i12 * c1 + i22 * c2) / det
    b = mp - a0 * mI[..., 0] - a1 * mI[..., 1] - a2 * mI[..., 2]
    return np.stack([a0, a1, a2], -1), b


def refine(rgb, coarse, band=None, r=None, eps=4e-4, gain=2.0, s=None):
    """Output-resolution matte from a coarse one.

    rgb: (H, W, 3) uint8 or float32 0-1 at output size. coarse: float32/uint8 matte at any size.
    Trimap: pixels clearly inside / outside the coarse matte keep 0/1; only the uncertain band (soft coarse values
    + a margin around the 0.5 contour sized to the coarse matte's pixel footprint) is solved again with a colour
    guided filter (He et al.; its linear coefficients solved on the coarse matte's own grid - 1/s of the output,
    s = output / matte size by default - and applied to the full-size colour image), so the edge snaps to real
    full-resolution edges: hair strands, the helmet rim, fingers. The per-pixel work runs only on the band's pixels.
    gain > 1 tightens the transition ((q - .5) * gain + .5)."""
    H, W = rgb.shape[:2]
    a = coarse.astype(np.float32) * (np.float32(1 / 255) if coarse.dtype == np.uint8 else np.float32(1))
    ch, cw = a.shape; scale = W / cw
    up = cv2.resize(a, (W, H), interpolation=cv2.INTER_LINEAR) if a.shape != (H, W) else a.copy()
    # trimap at the coarse matte's own resolution (cheap), then nearest-upsampled: band = coarse pixels around the
    # 0.5 contour + every soft coarse pixel
    bc = band or 2
    hard = (a > 0.5).astype(np.uint8); k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * bc + 1, 2 * bc + 1))
    unk_c = (cv2.dilate(hard, k) - cv2.erode(hard, k)) | cv2.dilate(((a > 0.03) & (a < 0.97)).astype(np.uint8), np.ones((3, 3), np.uint8))
    if not unk_c.any(): return up
    unk = cv2.resize(unk_c, (W, H), interpolation=cv2.INTER_NEAREST).astype(bool) if (ch, cw) != (H, W) else unk_c.astype(bool)
    # colour fast guided filter: linear coefficients solved at 1/s size on the whole frame (they are smooth), then
    # sampled and applied only at the band's pixels at full size - cost follows the outline, not the frame
    s = s or max(1, int(round(scale)))
    hs = (max(1, W // s), max(1, H // s)); rs = max(1, int(round((r or scale * 2) / s)))
    Is = cv2.resize(rgb, hs, interpolation=cv2.INTER_AREA)
    ps = cv2.resize(a, hs, interpolation=cv2.INTER_AREA) if (ch, cw) != (hs[1], hs[0]) else a
    ys, xs = np.nonzero(unk)
    # solve only inside the outline's bounding box (+ the filter's reach) on the 1/s grid
    m = 3 * rs + 2
    gy0, gy1 = max(0, ys.min() // s - m), min(hs[1], ys.max() // s + m + 1); gx0, gx1 = max(0, xs.min() // s - m), min(hs[0], xs.max() // s + m + 1)
    Ic = Is[gy0:gy1, gx0:gx1]; Ic = Ic.astype(np.float32) * np.float32(1 / 255) if Ic.dtype == np.uint8 else Ic
    A, bb = guided_color(np.ascontiguousarray(Ic), np.ascontiguousarray(ps[gy0:gy1, gx0:gx1]), rs, np.float32(eps))
    coef = cv2.merge([_box(A, rs), _box(bb, rs)])
    c4 = sample(coef, ys - gy0 * s, xs - gx0 * s, s)
    I = rgb[ys, xs].astype(np.float32)
    if rgb.dtype == np.uint8: I *= np.float32(1 / 255)
    q = (c4[:, :3] * I).sum(1) + c4[:, 3]
    if gain != 1.0: q = (q - 0.5) * np.float32(gain) + np.float32(0.5)
    up[ys, xs] = np.clip(q, 0, 1)
    return up


def sample(img, ys, xs, q):
    """Bilinear samples of a 1/q-size image at full-size pixel centres (ys, xs) -> (n, channels)."""
    n = len(ys); cols = 4096; rows = max(1, (n + cols - 1) // cols)           # remap wants < 32k columns
    mx = np.zeros(rows * cols, np.float32); my = np.zeros(rows * cols, np.float32)
    mx[:n] = (xs + 0.5) / q - 0.5; my[:n] = (ys + 0.5) / q - 0.5
    out = cv2.remap(img, mx.reshape(rows, cols), my.reshape(rows, cols), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return out.reshape(rows * cols, -1)[:n]


# ---------- foreground colour estimation ----------
def _bf(image, F, B, alpha, r):
    a3 = alpha[..., None]
    ba = cv2.blur(alpha, (r, r))[..., None]
    bF = cv2.blur(F * a3, (r, r)) / (ba + 1e-5)
    bB = cv2.blur(B * (1 - a3), (r, r)) / ((1 - ba) + 1e-5)
    F = bF + a3 * (image - a3 * bF - (1 - a3) * bB)
    return np.clip(F, 0, 1), bB


def foreground_blur_fusion(image, alpha, r1=90, r2=6):
    """Forte & Pitie, 'Approximate Fast Foreground Colour Estimation' (ICIP 2021): two box-blur passes.
    image float32 (h, w, 3) 0-1, alpha float32 (h, w). Returns (F, B)."""
    F, bB = _bf(image, image, image, alpha, r1)
    F, bB = _bf(image, F, bB, alpha, r2)
    return F, bB


def foreground_multilevel(image, alpha, regularization=1e-5, gradient_weight=1.0, n_small=10, n_big=2, small_size=32):
    """Germer et al., 'Fast Multi-Level Foreground Estimation' (ICPR 2020), vectorised (Jacobi sweeps per level).
    Solves for F and B at increasing resolutions; each pixel balances the compositing equation against
    smoothness weighted by the alpha gradient. Returns (F, B)."""
    h0, w0 = alpha.shape
    n_levels = int(math.ceil(math.log2(max(w0, h0))))
    F = image.mean((0, 1), keepdims=True).astype(np.float32) * np.ones((1, 1, 3), np.float32); B = F.copy()
    for lvl in range(n_levels + 1):
        w = max(1, round(w0 ** (lvl / n_levels))); h = max(1, round(h0 ** (lvl / n_levels)))
        I = cv2.resize(image, (w, h), interpolation=cv2.INTER_NEAREST).reshape(h, w, 3)
        a = cv2.resize(alpha, (w, h), interpolation=cv2.INTER_NEAREST).reshape(h, w)
        F = cv2.resize(F, (w, h), interpolation=cv2.INTER_NEAREST).reshape(h, w, 3)
        B = cv2.resize(B, (w, h), interpolation=cv2.INTER_NEAREST).reshape(h, w, 3)
        its = n_small if (w <= small_size and h <= small_size) else n_big
        a0, a1 = a, 1 - a
        ap = np.pad(a, 1, mode='edge')
        nb = [(slice(0, h), slice(1, w + 1)), (slice(2, h + 2), slice(1, w + 1)), (slice(1, h + 1), slice(0, w)), (slice(1, h + 1), slice(2, w + 2))]
        ws = [regularization + gradient_weight * np.abs(a - ap[s]) for s in nb]
        Wsum = sum(ws)
        m00 = a0 * a0 + Wsum; m01 = a0 * a1; m11 = a1 * a1 + Wsum
        det = m00 * m11 - m01 * m01
        for _ in range(its):
            Fp = np.pad(F, ((1, 1), (1, 1), (0, 0)), mode='edge'); Bp = np.pad(B, ((1, 1), (1, 1), (0, 0)), mode='edge')
            fs = sum(wj[..., None] * Fp[s] for wj, s in zip(ws, nb)); bs = sum(wj[..., None] * Bp[s] for wj, s in zip(ws, nb))
            r0 = a0[..., None] * I + fs; r1 = a1[..., None] * I + bs
            F = np.clip((m11[..., None] * r0 - m01[..., None] * r1) / det[..., None], 0, 1).astype(np.float32)
            B = np.clip((m00[..., None] * r1 - m01[..., None] * r0) / det[..., None], 0, 1).astype(np.float32)
    return F, B


def tiles(mask, T=96):
    """Horizontal runs of T x T tiles that contain any True pixel of mask: [(y0, y1, x0, x1)]."""
    H, W = mask.shape; th, tw = (H + T - 1) // T, (W + T - 1) // T
    m = np.zeros((th * T, tw * T), np.uint8); m[:H, :W] = mask
    occ = m.reshape(th, T, tw, T).max(axis=(1, 3)) > 0
    out = []
    for ty in range(th):
        tx = 0
        while tx < tw:
            if not occ[ty, tx]: tx += 1; continue
            t0 = tx
            while tx < tw and occ[ty, tx]: tx += 1
            out.append((ty * T, min(H, (ty + 1) * T), t0 * T, min(W, tx * T)))
    return out


def foreground(image, alpha, method='blur', lo=0.004, hi=0.996, r1=90, r2=12, q=4, spill=0.0, inplace=False):
    """Decontaminated person colour (the F of I = aF + (1-a)B), solved only where alpha is soft: opaque pixels keep
    the frame colour, transparent ones are irrelevant. image (H, W, 3) float32 0-1, alpha (H, W) float32 -> F.

    'blur' (default, ~15 ms at 1080x1920): Forte & Pitie blur fusion with both passes' smooth fields (local
           foreground / background colour) computed at 1/q size; the per-pixel compositing solve
           F = f + a (I - a f - (1 - a) b) then runs only on the soft pixels at full size.
    'blur-full': the same two passes at full size (reference).
    'multilevel': Germer et al. on the outline's bounding box (slow, for stills).
    spill (0-1, 'blur' only): also remove what is left of the old background's colour cast in the edge - the
    chroma of F along the chroma of the local old background is taken out, more where alpha is lower."""
    soft = (alpha > lo) & (alpha < hi)
    if not soft.any(): return image
    H, W = alpha.shape
    if method in ('multilevel', 'blur-full'):
        ys, xs = np.nonzero(soft[::4, ::4]); m = 48 if method == 'multilevel' else r1 + 8
        y0, y1 = max(0, ys.min() * 4 - m), min(H, ys.max() * 4 + 4 + m); x0, x1 = max(0, xs.min() * 4 - m), min(W, xs.max() * 4 + 4 + m)
        I, a = np.ascontiguousarray(image[y0:y1, x0:x1]), np.ascontiguousarray(alpha[y0:y1, x0:x1])
        F = foreground_multilevel(I, a)[0] if method == 'multilevel' else foreground_blur_fusion(I, a, r1, max(3, r2 // 2))[0]
        out = image.copy(); s = soft[y0:y1, x0:x1]; out[y0:y1, x0:x1][s] = F[s]
        return out
    sw, sh = max(1, W // q), max(1, H // q)
    Is = cv2.resize(image, (sw, sh), interpolation=cv2.INTER_AREA); As = cv2.resize(alpha, (sw, sh), interpolation=cv2.INTER_AREA)
    F1, b1 = _bf(Is, Is, Is, As, max(3, r1 // q))
    a3 = As[..., None]; k = (max(3, r2 // q),) * 2
    ba = cv2.blur(As, k)[..., None]
    f2 = cv2.blur(F1 * a3, k) / (ba + 1e-5)
    b2 = cv2.blur(b1 * (1 - a3), k) / ((1 - ba) + 1e-5)
    ys, xs = np.nonzero(soft)
    f = sample(f2, ys, xs, q); b = sample(b2, ys, xs, q)
    a = alpha[ys, xs][:, None]; I = image[ys, xs]
    Fp = np.clip(f + a * (I - a * f - (1 - a) * b), 0, 1)
    if spill > 0:
        kn = b - b.mean(1, keepdims=True); nrm = np.sqrt((kn * kn).sum(1, keepdims=True)) + 1e-4
        d = Fp - Fp.mean(1, keepdims=True); proj = np.clip((d * kn).sum(1, keepdims=True) / nrm, 0, None)
        w = np.clip(2 * (1 - a), 0, 1) * np.float32(spill) * np.clip(nrm / 0.05, 0, 1)   # grey backgrounds: nothing to remove
        Fp = np.clip(Fp - w * proj * kn / nrm, 0, 1)
    out = image if inplace else image.copy(); out[ys, xs] = Fp
    return out


# ---------- compositing ----------
def light_wrap(bg, alpha, amount=0.3, radius=None):
    """Bleed of the new background's light over the person's edge, so they sit in it instead of on top of it.
    Returns low-resolution (glow, weight) fields for composite(), which samples them only along the outline."""
    if amount <= 0: return None
    H, W = alpha.shape; q = 4; qs = (max(1, W // q), max(1, H // q)); s = max(1.0, (radius or 0.012 * min(H, W)) / q)
    a = cv2.resize(alpha, qs, interpolation=cv2.INTER_AREA); b = cv2.resize(np.ascontiguousarray(bg), qs, interpolation=cv2.INTER_AREA)
    inv = cv2.GaussianBlur(1 - a, (0, 0), s)
    glow = cv2.GaussianBlur(b * (1 - a)[..., None], (0, 0), s) / np.maximum(inv, 1e-3)[..., None]
    return glow, np.clip(inv * 2 * amount, 0, 1), q


def composite(F, alpha, bg, wrap=None):
    """F * a + bg * (1 - a), plus optional light wrap from light_wrap(): screen-like, only ever brightens the edge,
    evaluated only on the pixels it reaches (inside the person, near the outline)."""
    bg = np.ascontiguousarray(np.broadcast_to(bg, F.shape), np.float32)
    a = np.ascontiguousarray(alpha, np.float32)
    out = cv2.blendLinear(np.ascontiguousarray(F, np.float32), bg, a, 1 - a)
    if wrap is not None:
        glow, wgt, q = wrap; H, W = a.shape
        reach = cv2.resize((wgt > 0.004).astype(np.uint8), (W, H), interpolation=cv2.INTER_NEAREST)
        reach &= (a > 0.004).view(np.uint8)
        ys, xs = np.nonzero(reach)
        if len(ys):
            g = sample(glow, ys, xs, q); k = sample(wgt, ys, xs, q)[:, :1] * a[ys, xs][:, None]
            o = out[ys, xs]; out[ys, xs] = o * (1 - k) + np.maximum(o, g) * k
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('cmd', choices=['fetch', 'list']); ap.add_argument('names', nargs='*')
    a = ap.parse_args(); cat = catalog()
    if a.cmd == 'list':
        for k, v in REGISTRY.items():
            c = cat.get(v['key'], {})
            print(f"{k:14s} {c.get('licence', '?'):11s} {'present' if available(k) else 'missing':8s} {v['desc']}")
            print(f"{'':14s} {c.get('url', '')}")
    else:
        for k in a.names or ['ormbg']: print(fetch(k))


if __name__ == '__main__':
    main()

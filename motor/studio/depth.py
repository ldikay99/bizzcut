"""Depth for the AI: how near every part of the picture is, sampled on demand and cached.

    python -m studio.depth map   <video> [--from S] [--to S]           depth samples for a range (cached)
    python -m studio.depth at    <video> --t S --out f.jpg             a still (near = bright) and the layers: near /
                                                                       middle / far shares, the person's and each
                                                                       tracked object's depth
    python -m studio.depth atlas <video> --from S --to S --out f.bin   the samples of a stretch for the live preview
    python -m studio.depth still <image> --out f.bin [--cache DIR]      the depth of one still image (2.5D photo moves)

Model (models.json, group "depth", fetched on first use): the small relative-depth model (Apache-2.0) as one ONNX
graph, run at 364 px on the short side on the fastest provider that gives the CPU's answers (studio.onnxrun).

Samples every 0.5 s of the range asked for. Each map is stored as 0-255 between its own 1st and 99th percentile of
disparity; reading applies one linear correction per sample (a, b) so the range follows the median of its shot
neighbours: the maps do not breathe from one sample to the next. Between two samples of the same shot the maps are
mixed linearly, the person's own depth (median inside the person matte at the sample) is kept per sample so effects
can draw the person with the frame's matte, which follows them exactly. The live preview runs the same maths.

Depth values: 0 = farthest, 1 = nearest.
"""
import argparse, gzip, json, math, struct, sys, time
from pathlib import Path

import cv2
import numpy as np

from .common import MODELS, emit, json_cli, run_cli, signature, workdir

VERSION = 1
STEP = 0.5
SHORT = 364               # model input short side (multiple of 14)
STORE_LONG = 384          # stored map long side
FOLDER = 'depth_v2_small'
MEAN = np.array([0.485, 0.456, 0.406], np.float32)
STD = np.array([0.229, 0.224, 0.225], np.float32)
REF_W = 1080
SMOOTH = 2                # samples on each side whose ranges are pooled (same shot only)


class DepthError(Exception):
    """A request the engine cannot answer, with a message that says how to fix it."""


def installed():
    return (MODELS / FOLDER / 'model.onnx').exists()


def ensure_model(log=print):
    if installed():
        return MODELS / FOLDER
    import importlib.util
    root = MODELS.parent.parent
    spec = importlib.util.spec_from_file_location('fetch_models', root / 'tools' / 'fetch_models.py')
    fm = importlib.util.module_from_spec(spec); spec.loader.exec_module(fm)
    cat = json.loads((root / 'models.json').read_text(encoding='utf-8'))['models']
    log('  depth: fetching the depth model (first use, 99 MB)')
    for name, s in cat.items():
        if s.get('group') == 'depth' and not fm.installed(s):
            fm.install(name, s)
    if not installed():
        raise DepthError('the depth model is not installed: run python tools/fetch_models.py --group depth')
    return MODELS / FOLDER


class Depth:
    """rgb uint8 -> disparity float32 (larger = nearer) at the model's output size."""

    def __init__(self, provider=None, log=None):
        from .onnxrun import sessions
        d = ensure_model(log or (lambda *a: None))
        # the provider check feeds a 224 x 224 picture (multiples of the 14 px patch)
        fill = lambda feed: {k: np.random.RandomState(0).rand(1, 3, 224, 224).astype(np.float32) * 4 - 2 for k in feed}
        try:
            s, self.provider = sessions(d, ('model',), [provider] if provider else None, 0, fill, log)
        except RuntimeError as ex:
            raise DepthError(f'the depth model could not start: {ex}')
        self.s = s['model']
        self.inp = self.s.get_inputs()[0].name

    def __call__(self, rgb):
        h, w = rgb.shape[:2]
        k = SHORT / min(w, h)
        iw, ih = max(14, int(round(w * k / 14)) * 14), max(14, int(round(h * k / 14)) * 14)
        x = cv2.resize(rgb, (iw, ih), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC).astype(np.float32) / 255
        x = ((x - MEAN) / STD).transpose(2, 0, 1)[None]
        out = self.s.run(None, {self.inp: np.ascontiguousarray(x, np.float32)})[0]
        return np.asarray(out, np.float32).reshape(out.shape[-2], out.shape[-1])


def store_size(W, H):
    k = STORE_LONG / max(W, H)
    return max(8, round(W * k)), max(8, round(H * k))


def quantize(disp, sw, sh):
    """disparity -> (uint8 map at the store size between its 1st and 99th percentile, (p1, p99))."""
    d = cv2.resize(disp, (sw, sh), interpolation=cv2.INTER_AREA)
    p1, p99 = np.percentile(d, [1, 99])
    p99 = max(p99, p1 + 1e-4)
    return np.clip((d - p1) / (p99 - p1) * 255 + 0.5, 0, 255).astype(np.uint8), (float(p1), float(p99))


# ------------------------------------------------------------------------------------------------------------ cache

def folder(video):
    d = workdir(video) / 'depth'
    d.mkdir(exist_ok=True)
    return d


def load(video):
    f = folder(video) / 'index.json'
    sig = signature(video)
    if f.exists():
        try:
            d = json.loads(f.read_text(encoding='utf-8'))
            if d.get('sig') == sig and d.get('version') == VERSION:
                return d
        except (OSError, ValueError):
            pass
    cap = cv2.VideoCapture(str(video))
    W, H = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    cap.release()
    if not W or not H or n <= 0:
        raise DepthError(f'cannot read {Path(video).name}')
    for old in folder(video).glob('s*.png'):
        old.unlink(missing_ok=True)
    return {'version': VERSION, 'sig': sig, 'W': W, 'H': H, 'fps': fps, 'n': n, 'step': STEP, 'store': list(store_size(W, H)), 'samples': {}}


def save(video, d):
    f = folder(video) / 'index.json'
    tmp = f.with_name(f'index.{id(d)}.tmp')
    tmp.write_text(json.dumps({k: v for k, v in d.items() if not k.startswith('_')}, separators=(',', ':')), encoding='utf-8')
    tmp.replace(f)


def sample_ids(d, t0, t1):
    dur = d['n'] / d['fps']
    t0, t1 = max(0.0, t0), min(dur, t1)
    a, b = math.floor(t0 / d['step'] + 1e-6), math.ceil(t1 / d['step'] - 1e-6)
    return [i for i in range(a, b + 1) if i * d['step'] < dur] or [max(0, min(a, int(dur / d['step'])))]


def _shots(video, n):
    from .track import shot_cuts
    try:
        cuts, _ = shot_cuts(video, lambda *a, **k: None)
    except Exception:
        cuts = []
    shot = np.zeros(n, np.int32)
    for c in cuts:
        if 0 < c < n:
            shot[c:] += 1
    return shot


def _person(video, frames, sw, sh):
    """Person matte (store size, 0-1) of the given frames from the cached person track, None where there is none."""
    try:
        from .track import track
        r = track(video, need=set(frames), log=lambda *a, **k: None)
        conf = r['conf']
        return {f: cv2.resize(np.asarray(conf[min(f, len(conf) - 1)], np.float32) / 255, (sw, sh), interpolation=cv2.INTER_AREA) for f in frames}
    except Exception:
        return {}


def ensure(video, t0=0.0, t1=1e9, log=print, provider=None):
    """Every sample of [t0, t1] in the cache (only the missing ones are computed)."""
    d = load(video)
    want = [i for i in sample_ids(d, t0, t1) if str(i) not in d['samples']]
    if not want:
        return d
    tic = time.perf_counter()
    net = Depth(provider, log)
    sw, sh = d['store']
    fps = d['fps']
    shot = _shots(video, d['n'])
    frames = {i: min(d['n'] - 1, int(round(i * d['step'] * fps))) for i in want}
    people = _person(video, list(frames.values()), sw, sh)
    cap = cv2.VideoCapture(str(video))
    pos = None
    for i in want:
        f = frames[i]
        if pos is None or f < pos or f - pos > 60:
            cap.set(cv2.CAP_PROP_POS_FRAMES, f); pos = f
        while pos < f:
            cap.grab(); pos += 1
        ok, bgr = cap.read(); pos += 1
        if not ok:
            continue
        q, (p1, p99) = quantize(net(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)), sw, sh)
        cv2.imwrite(str(folder(video) / f's{i:06d}.png'), q)
        m = people.get(f)
        pn = float(np.median(q[m > 0.5]) / 255) if m is not None and (m > 0.5).sum() > 20 else None
        d['samples'][str(i)] = {'f': f, 'p': [round(p1, 5), round(p99, 5)], 's': int(shot[f]), **({'person': round(pn, 4)} if pn is not None else {})}
    cap.release()
    save(video, d)
    sec = time.perf_counter() - tic
    d['_ms'] = round(sec * 1000 / len(want))
    log(f'  depth: {len(want)} samples in {sec:.1f} s ({d["_ms"]} ms each, {net.provider.replace("ExecutionProvider", "")})')
    return d


def corrections(d):
    """Per sample (a, b): nearness = a * stored / 255 + b, so every sample shares the range of its shot neighbours
    (the median of their 1st and 99th percentiles)."""
    ids = sorted(int(k) for k in d['samples'])
    out = {}
    for j, i in enumerate(ids):
        s = d['samples'][str(i)]
        near = [d['samples'][str(k)] for k in ids[max(0, j - SMOOTH):j + SMOOTH + 1] if d['samples'][str(k)]['s'] == s['s'] and abs(k - i) <= SMOOTH]
        P1 = float(np.median([x['p'][0] for x in near]))
        P99 = float(np.median([x['p'][1] for x in near]))
        span = max(P99 - P1, 1e-4)
        p1, p99 = s['p']
        out[i] = ((p99 - p1) / span, (p1 - P1) / span)
    return out


def _map(video, i):
    return cv2.imread(str(folder(video) / f's{i:06d}.png'), cv2.IMREAD_GRAYSCALE)


def blend_at(d, frame, shot_of=None):
    """Samples that make frame `frame`: (i0, i1, w) with w the weight of i1 (same shot only), or None."""
    ids = sorted(int(k) for k in d['samples'])
    if not ids:
        return None
    t = frame / d['fps']
    x = t / d['step']
    lo = [i for i in ids if i <= x + 1e-6]
    hi = [i for i in ids if i >= x - 1e-6]
    a = lo[-1] if lo else None
    b = hi[0] if hi else None
    sa = d['samples'][str(a)] if a is not None else None
    sb = d['samples'][str(b)] if b is not None else None
    s = shot_of(frame) if shot_of else None
    ok = lambda smp: smp is not None and (s is None or smp['s'] == s)
    if ok(sa) and ok(sb) and a != b and b - a <= 2:
        return a, b, (x - a) / (b - a)
    pick = [k for k, smp in ((a, sa), (b, sb)) if ok(smp)]
    if pick:
        k = min(pick, key=lambda k: abs(k - x))
        return k, k, 0.0
    return None


def nearness_at(video, d, frame, W, H, shot_of=None, corr=None):
    """(nearness float32 H x W, the person's nearness or None) at a frame, or (None, None) when not sampled."""
    b = blend_at(d, frame, shot_of)
    if b is None:
        return None, None
    i0, i1, w = b
    corr = corr or corrections(d)
    def one(i):
        m = _map(video, i)
        if m is None:
            return None
        a, bb = corr[i]
        return cv2.resize(m, (W, H), interpolation=cv2.INTER_LINEAR).astype(np.float32) * np.float32(a / 255) + np.float32(bb)
    A = one(i0)
    if A is None:
        return None, None
    pa = d['samples'][str(i0)].get('person')
    pa = None if pa is None else pa * corr[i0][0] + corr[i0][1]
    if i1 == i0 or w <= 0:
        return np.clip(A, 0, 1), pa
    B = one(i1)
    pb = d['samples'][str(i1)].get('person')
    pb = None if pb is None else pb * corr[i1][0] + corr[i1][1]
    p = pa if pb is None else pb if pa is None else pa * (1 - w) + pb * w
    return np.clip(A * np.float32(1 - w) + B * np.float32(w), 0, 1), p


# ------------------------------------------------------------------------------------------------------- answers

def at(video, d, t, out):
    """A still of the depth at t (near = bright, with the frame dimmed beside it) and the layers in words."""
    frame = min(d['n'] - 1, int(round(t * d['fps'])))
    shot = _shots(video, d['n'])
    n, person = nearness_at(video, d, frame, *d['store'], shot_of=lambda f: int(shot[f]))
    if n is None:
        raise DepthError('no depth there yet')
    bands = {'near': round(float((n > 0.66).mean()), 3), 'middle': round(float(((n > 0.33) & (n <= 0.66)).mean()), 3), 'far': round(float((n <= 0.33).mean()), 3)}
    res = {'t': round(frame / d['fps'], 2), 'bands': bands, 'person': None if person is None else round(float(person), 3)}
    try:
        from . import objects as OB
        od = OB.index_cached(video)
        objs = []
        for oid, o in (od or {}).get('objects', {}).items():
            m = OB.mask_at(video, oid, frame, n.shape[1], n.shape[0], od)
            if m is not None and (m > 0.5).sum() > 10:
                objs.append({'object': oid, 'label': o['label'], 'depth': round(float(np.median(n[m > 0.5])), 3)})
        if objs:
            res['objects'] = objs
    except Exception:
        pass
    cap = cv2.VideoCapture(str(video))
    cap.set(cv2.CAP_PROP_POS_FRAMES, frame)
    ok, img = cap.read()
    cap.release()
    vis = cv2.applyColorMap((n * 255).astype(np.uint8), cv2.COLORMAP_INFERNO)
    if ok:
        img = cv2.resize(img, (vis.shape[1], vis.shape[0]), interpolation=cv2.INTER_AREA)
        vis = np.concatenate([img, vis], 1)
    s = 720 / max(vis.shape[:2])
    vis = cv2.resize(vis, (round(vis.shape[1] * s), round(vis.shape[0] * s)), interpolation=cv2.INTER_AREA)
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out), vis, [cv2.IMWRITE_JPEG_QUALITY, 82])
    res['legend'] = 'left: the frame; right: depth, bright = near, dark = far (0 = farthest, 1 = nearest)'
    return res


def atlas(video, d, t0, t1):
    """The samples of a stretch for the live preview: gzip of b'RSD1', uint32 K, sw, sh, float32 step, then per sample int32
    index, int32 shot, float32 a, b, person (-1 = none), then uint8 maps[K * sh * sw]."""
    corr = corrections(d)
    ids = [i for i in sample_ids(d, t0, t1) if str(i) in d['samples']]
    sw, sh = d['store']
    head = b'RSD1' + struct.pack('<IIIf', len(ids), sw, sh, float(d['step']))
    meta, maps = b'', []
    for i in ids:
        s = d['samples'][str(i)]
        a, b = corr[i]
        meta += struct.pack('<iifff', i, s['s'], a, b, s.get('person', -1.0))
        m = _map(video, i)
        maps.append(m if m is not None else np.zeros((sh, sw), np.uint8))
    return gzip.compress(head + meta + b''.join(np.ascontiguousarray(m).tobytes() for m in maps), 6)


def still(image, cache=None, log=print, provider=None):
    """(uint8 map at long side 512, nearness 0-255) of one image, cached by its content in `cache`."""
    p = Path(image)
    img = cv2.imread(str(p), cv2.IMREAD_COLOR)
    if img is None:
        raise DepthError(f'not an image: {p.name}')
    key = None
    if cache:
        import hashlib
        key = Path(cache) / f'{hashlib.sha1(p.read_bytes()).hexdigest()[:16]}.png'
        if key.exists():
            m = cv2.imread(str(key), cv2.IMREAD_GRAYSCALE)
            if m is not None:
                return m
    h, w = img.shape[:2]
    k = 512 / max(w, h)
    sw, sh = max(8, round(w * k)), max(8, round(h * k))
    m, _ = quantize(Depth(provider, log)(cv2.cvtColor(img, cv2.COLOR_BGR2RGB)), sw, sh)
    if key:
        Path(cache).mkdir(parents=True, exist_ok=True)
        cv2.imwrite(str(key), m)
    return m


def still_bytes(m):
    sh, sw = m.shape
    return gzip.compress(b'RSD1' + struct.pack('<IIIf', 1, sw, sh, 0.0) + struct.pack('<iifff', 0, 0, 1.0, 0.0, -1.0) + np.ascontiguousarray(m).tobytes(), 6)


# ------------------------------------------------------------------------------------------------------------- CLI

def main(argv=None):
    as_json = json_cli(argv)
    ap = argparse.ArgumentParser(prog='python -m studio.depth', description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('cmd', choices=['map', 'at', 'atlas', 'still'])
    ap.add_argument('video')
    ap.add_argument('--from', dest='t0', type=float, default=0.0)
    ap.add_argument('--to', dest='t1', type=float, default=1e9)
    ap.add_argument('--t', type=float)
    ap.add_argument('--out')
    ap.add_argument('--cache')
    ap.add_argument('--provider')
    a = ap.parse_args(argv[1:] if argv else None)
    log = (lambda *x, **k: print(*x, file=sys.stderr)) if as_json else print
    src = Path(a.video)
    if not src.exists():
        raise DepthError(f'no such file: {src.name}')
    if a.cmd == 'still':
        if not a.out:
            raise DepthError('give --out')
        m = still(src, a.cache, log, a.provider)
        Path(a.out).write_bytes(still_bytes(m))
        res = {'w': int(m.shape[1]), 'h': int(m.shape[0])}
    elif a.cmd == 'at':
        if a.t is None:
            raise DepthError('give --t (seconds)')
        d = ensure(src, a.t - STEP, a.t + STEP, log, a.provider)
        res = at(src, d, a.t, a.out or str(workdir(src) / f'depth_{a.t:.2f}.jpg'))
    else:
        d = ensure(src, a.t0, a.t1, log, a.provider)
        if a.cmd == 'atlas':
            if not a.out:
                raise DepthError('give --out')
            data = atlas(src, d, a.t0, a.t1)
            Path(a.out).write_bytes(data)
            res = {'bytes': len(data)}
        else:
            res = {'samples': len(d['samples']), 'step': d['step'], 'ms_per_sample': d.get('_ms')}
    if as_json:
        emit('result', **res)
    else:
        print(json.dumps(res, indent=1, ensure_ascii=False))


if __name__ == '__main__':
    run_cli(lambda: main(sys.argv))

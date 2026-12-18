"""Person matte + face track for every frame, computed once and cached.

    python -m studio.track <video> [--force] [--backend ormbg|rvm|modnet|birefnet-lite|mediapipe] [--no-stabilize]

Matting backends (studio.matting has the models, licences and download URLs; tools/matte_eval.py the numbers)
  rvm          default when installed. Robust Video Matting mobilenetv3, recurrent, fast, cleanest on talking-head
               footage. GPL-3.0: internal use only - distribution builds don't install it and fall back to ormbg.
  ormbg        default without rvm. ISNet trained on people (Apache-2.0), per frame (1024 px on GPU engines, 576 px
               short side on CPU-only machines). Keeps helmets/hands, but can take in objects on a desk and leave
               soft patches; ~10-20x slower than rvm.
  modnet       MODNet portrait matting (Apache-2.0). Fast, but drops parts and picks up background objects.
  birefnet-lite BiRefNet-lite (MIT). Excellent single frames; seconds per frame without a discrete GPU.
  mediapipe    selfie segmenter, last-resort fallback (no onnxruntime).
Every backend runs on the best accelerator studio.hw found (CUDA / DirectML / CoreML / OpenVINO) *and* on CPU
processes at the same time, all pulling chunks from one queue, so any machine uses everything it has.

Temporal consistency (studio.matting.Stabilizer): every backend's mattes get a flow-aligned temporal median over
t-2..t+2 inside each shot, so edges do not flicker and parts do not pop in and out; real motion is kept.

Stores in <video>.studio/:
  cuts.json               hard cuts from a tiny fast decode of the whole video (no model)
  track_<backend>/c*.npz  90-frame chunks, compressed (~2 MB per 3 s at 540x960):
                            hi    the stabilised matte at 540 px short side (background replacement / refinement at
                                  output size: studio.matting.refine solves only the outline band at full resolution)
                            face  raw face boxes
                          Two levels on load: ConfStore[i] = coarse 288 px matte (derived, every effect),
                          ConfStore.hi(i) = the 540 px one.
                          Only chunks that are needed are computed (the renderer asks for its effect windows), so
                          long videos only pay for the parts with effects and plan edits only track what's new.
                          Face smoothing, the matte's memory and the stabiliser are reset at every hard cut.
"""
import argparse, json, math, os, subprocess, time
from pathlib import Path
from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait

import cv2
import numpy as np

from .common import MODELS, Frames, probe, signature, workdir

VERSION = 3
TW = 288            # coarse matte / face-detection width
RW = 540            # decode short side: model input source and the stored high-resolution matte
CUT_DIFF = 28.0     # mean abs diff (0-255) between 64px thumbs that counts as a hard cut
CHUNK = 90          # frames per job
WARM = 12           # frames run before a chunk so a recurrent matte has settled
STAB = 2            # stabiliser radius (frames each side): this many extra frames are matted after each chunk
RVM_PATH = MODELS / 'rvm_mobilenetv3.onnx'
BACKENDS = ('ormbg', 'rvm', 'modnet', 'birefnet-lite', 'mediapipe')
HEAVY = ('ormbg', 'birefnet-lite')      # 1024 px models: GPU only when there is one (measured 0.39 s vs 5.4 s per frame)

_engine = {}


def _init_engine(backend, provider, threads, fixed=None):
    cv2.setNumThreads(1); _engine.update(backend=backend, provider=provider)
    if backend != 'mediapipe':
        from .matting import Net
        _engine['net'] = Net(backend, provider, threads, fixed=fixed)


def _new_mediapipe():
    import mediapipe as mp
    from mediapipe.tasks.python import vision
    from mediapipe.tasks.python.core.base_options import BaseOptions
    seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(
        base_options=BaseOptions(model_asset_path=str(MODELS / 'selfie_segmenter.tflite')),
        running_mode=vision.RunningMode.VIDEO, output_confidence_masks=True, output_category_mask=False))
    return mp, seg


def _track_chunk(args):
    path, a, b, n, fps, tw, th, rw, rh, stab = args
    backend = _engine['backend']; t0 = time.perf_counter()
    fd = cv2.FaceDetectorYN.create(str(MODELS / 'yunet.onnx'), '', (tw, th), 0.6, 0.3, 20)
    fr = Frames(path, (rw, rh)); prev_t = None
    net = _engine.get('net'); recurrent = bool(net and net.spec.get('recurrent'))
    if backend == 'mediapipe': mp, seg = _new_mediapipe()
    pre = max(WARM if recurrent else 0, STAB if stab else 0); post = STAB if stab else 0
    lo, hi = max(0, a - pre), min(n, b + post)
    alphas, grays, cutf, rgbs = [], [], [], {}
    t_model = 0.0
    for i in range(lo, hi):
        big = fr.get(i)
        if big is None: break
        small = cv2.resize(big, (tw, th), interpolation=cv2.INTER_AREA)
        thumb = cv2.resize(cv2.cvtColor(small, cv2.COLOR_RGB2GRAY), (64, 114), interpolation=cv2.INTER_AREA).astype(np.float32)
        d = float(np.abs(thumb - prev_t).mean()) if prev_t is not None else 0.0; prev_t = thumb
        cut = d >= CUT_DIFF and i > lo
        tm = time.perf_counter()
        if backend == 'mediapipe':
            m = seg.segment_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(big)), int(i * 1000 / fps)).confidence_masks[-1].numpy_view()
            m = m.reshape(m.shape[0], m.shape[1]).astype(np.float32)
            if m.shape != (rh, rw): m = cv2.resize(m, (rw, rh), interpolation=cv2.INTER_LINEAR)
        else:
            if recurrent and cut: net.reset()                     # new shot: forget the previous one
            m = net(big)
        t_model += time.perf_counter() - tm
        alphas.append(m); grays.append(cv2.cvtColor(big, cv2.COLOR_RGB2GRAY)); cutf.append(cut)
        if a <= i < b: rgbs[i] = small
    fr.close()
    if stab and len(alphas) > 1:                                 # stabilise each run of frames inside one shot
        from .matting import Stabilizer
        st = Stabilizer(STAB); bounds = [0] + [k for k, c in enumerate(cutf) if c] + [len(alphas)]
        out = []
        for s0, s1 in zip(bounds[:-1], bounds[1:]):
            out += st.run(alphas[s0:s1], grays[s0:s1]) if s1 - s0 > 1 else alphas[s0:s1]
        alphas = out
    k0 = a - lo; cnt = min(b - a, len(alphas) - k0)
    conf = np.zeros((b - a, th, tw), np.uint8); hi_m = np.zeros((b - a, rh, rw), np.uint8)
    faces = np.full((b - a, 3), np.nan, np.float32)
    for k in range(cnt):
        m = alphas[k0 + k]; i = a + k
        hi_m[k] = (np.clip(m, 0, 1) * 255 + 0.5).astype(np.uint8)
        hi_m[k][hi_m[k] < 3] = 0; hi_m[k][hi_m[k] > 252] = 255      # exact 0/1 away from the edge: compresses better
        mc = cv2.resize(m, (tw, th), interpolation=cv2.INTER_AREA); conf[k] = (np.clip(mc, 0, 1) * 255 + 0.5).astype(np.uint8)
        if i % 2 == 0 or (k0 + k < len(cutf) and cutf[k0 + k]):   # faces every 2nd frame; gaps are interpolated
            f = fd.detect(cv2.cvtColor(rgbs[i], cv2.COLOR_RGB2BGR))[1]
            if f is not None and len(f):
                r = max(f, key=lambda r: r[2] * r[3] * r[-1]); faces[k] = (r[0] + r[2] / 2, r[1] + r[3] / 2, r[2])
            else:   # face turned away / far: estimate the head from the top of the matte
                rows = np.where((mc > 0.5).sum(1) > tw * 0.01)[0]
                if len(rows) and (mc > 0.5).mean() > 0.02:
                    top = rows[0]; xs = np.where((mc[top:top + max(4, int(th * 0.06))] > 0.5).any(0))[0]
                    if len(xs): fw = max(6.0, (xs.max() - xs.min()) * 0.8); faces[k] = (xs.mean(), top + fw * 0.7, fw)
    return a, conf, hi_m, faces, time.perf_counter() - t0, t_model / max(1, len(alphas))


def _smooth(arr, fps, tau=0.18):
    """Zero-lag exponential smoothing of a (n, 3) array with NaN gaps filled by interpolation."""
    arr = arr.astype(np.float64).copy(); good = ~np.isnan(arr[:, 0])
    if not good.any(): return None
    idx = np.arange(len(arr))
    for k in range(3): arr[:, k] = np.interp(idx, idx[good], arr[good, k])
    a = 1 - math.exp(-1 / (fps * tau))
    for i in range(1, len(arr)): arr[i] = arr[i - 1] + a * (arr[i] - arr[i - 1])
    for i in range(len(arr) - 2, -1, -1): arr[i] = arr[i + 1] + a * (arr[i] - arr[i + 1])
    return arr


def engines(backend, log=print):
    """[(backend, provider, threads, processes, fixed)] from the measured machine profile: the fastest accelerator
    gets one process, CPU processes fill the rest. All of them pull chunks from the same queue. fixed: every engine
    runs the same graph (the fixed-size original when an accelerator takes part), so all chunks match."""
    from .hw import profile
    prof = profile(log=log); workers = prof['workers']
    cap = int(os.environ.get('RS_TRACK_PROCS', 0) or 0)          # optional cap (shared / busy machines)
    if cap: workers = max(1, min(workers, cap))
    if backend == 'mediapipe':
        return [('mediapipe', None, 1, workers, None)]
    accel = [o['provider'] for o in prof.get('onnx', []) if o['provider'] != 'CPUExecutionProvider']
    if not accel and not prof.get('onnx'):                      # profile measured without a matting model: trust the install
        from .matting import providers
        accel = [p for p in providers() if p != 'CPUExecutionProvider']
    fixed = bool(accel)
    out = [(backend, accel[0], 1, 1, fixed)] if accel else []
    cpu_procs = max(1, workers - len(out)); threads = max(1, (os.cpu_count() or 4) // max(1, workers))
    if cap: threads = min(threads, 2)
    if backend in HEAVY and accel:
        return out          # a CPU engine needs >10x the GPU's time per frame: it would hold its chunk while the GPU idles
    return out + [(backend, 'CPUExecutionProvider', threads, cpu_procs, fixed)]


def default_backend():
    """RS_MATTE_MODEL env var if set, else the best installed model: rvm (best measured on talking-head footage, but
    GPL-3.0 - distribution builds simply don't install it), then ormbg (Apache-2.0), then modnet."""
    want = os.environ.get('RS_MATTE_MODEL')
    if want: return want
    try:
        from . import matting
        for b in ('rvm', 'ormbg', 'modnet'):
            if matting.available(b): return b
    except ImportError:
        pass
    return 'mediapipe'


class ConfStore:
    """Person matte per frame, stored as compressed 90-frame chunks; loads chunks on demand (LRU of 3).
    store[i] -> coarse matte (288 px wide, uint8); store.hi(i) -> high-resolution matte (falls back to the coarse
    one for chunks written before the two-level store). Frames that were never tracked read as zeros (no person)."""
    def __init__(self, folder, n, shape):
        self.folder, self.n, self.shape = Path(folder), n, tuple(shape); self._cache = {}

    def __len__(self): return self.n

    def _chunk(self, i):
        a = (int(i) // CHUNK) * CHUNK
        if a not in self._cache:
            f = self.folder / f'c{a:07d}.npz'
            if f.exists():
                z = np.load(f); hi = z['hi'] if 'hi' in z.files else None
                if 'conf' in z.files: conf = z['conf']
                else: conf = np.stack([cv2.resize(m, (self.shape[1], self.shape[0]), interpolation=cv2.INTER_AREA) for m in hi])
                self._cache[a] = (conf, hi)
            else:
                self._cache[a] = None
            if len(self._cache) > 3: self._cache.pop(next(iter(self._cache)))
        return a, self._cache[a]

    def __getitem__(self, i):
        a, c = self._chunk(i)
        return c[0][int(i) - a] if c is not None and int(i) - a < len(c[0]) else np.zeros(self.shape, np.uint8)

    def hi(self, i):
        a, c = self._chunk(i)
        if c is None or int(i) - a >= len(c[0]): return np.zeros(self.shape, np.uint8)
        return c[1][int(i) - a] if c[1] is not None else c[0][int(i) - a]


def hi_store(video, backend=None):
    """ConfStore of an existing track of this video (no tracking is started), or None."""
    wd = workdir(video); backend = backend or default_backend()
    for b in [backend] + [x for x in BACKENDS if x != backend]:
        meta = wd / f'track_{b}' / 'meta.json'
        if meta.exists():
            m = json.loads(meta.read_text()); return ConfStore(meta.parent, m['n'], m['shape'])
    return None


def shot_cuts(video, log=print):
    """Hard cuts for the whole video from a tiny, fast decode (no model). Cached. Returns (cut frames, n frames)."""
    wd = workdir(video); f = wd / 'cuts.json'; sig = signature(video)
    if f.exists():
        d = json.loads(f.read_text())
        if d.get('sig') == sig: return d['cuts'], d['n']
    t0 = time.perf_counter()
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-threads', '0', '-i', str(video), '-vf', 'scale=64:114:flags=area,format=gray',
                          '-f', 'rawvideo', '-'], stdout=subprocess.PIPE)
    raw = p.stdout.read(); p.wait()
    fr = np.frombuffer(raw, np.uint8).reshape(-1, 114 * 64).astype(np.float32)
    d = np.abs(np.diff(fr, axis=0)).mean(1); cuts = (np.where(d >= CUT_DIFF)[0] + 1).tolist()
    f.write_text(json.dumps({'sig': sig, 'n': len(fr), 'cuts': cuts}))
    log(f'  cuts: {len(cuts)} hard cuts in {len(fr)} frames ({time.perf_counter() - t0:.1f}s)')
    return cuts, len(fr)


def track(video, force=False, backend=None, cuts=None, need=None, log=print, stabilize=True):
    """Person matte + face track. `need` = frame indices that must be tracked (default: all).
    Only missing 90-frame chunks are computed (cached per chunk), so a long video with a few effect windows only
    tracks those windows, and editing the plan only tracks what's new.
    Returns dict(conf=ConfStore, face, has_face, shot, tracked, fps, backend, folder)."""
    backend = backend or default_backend(); wd = workdir(video); sig = signature(video)
    if backend != 'mediapipe':                                     # never download here: tools/fetch_models.py installs
        from .matting import available
        if not available(backend):
            alt = next((b for b in ('rvm', 'ormbg', 'modnet') if available(b)), 'mediapipe')
            log(f'  matting model {backend} is not installed (python tools/fetch_models.py --all); using {alt}')
            backend = alt
    info = probe(video); fps = info['fps']
    tw = TW if info['w'] <= info['h'] else int(round(TW * info['w'] / info['h'] / 2)) * 2
    th = int(round(tw * info['h'] / info['w'] / 2)) * 2
    short = min(RW, info['w'], info['h'])
    rw = short if info['w'] <= info['h'] else int(round(short * info['w'] / info['h'] / 2)) * 2
    rh = int(round(rw * info['h'] / info['w'] / 2)) * 2
    stab = bool(stabilize) and backend != 'mediapipe'
    cut_list, n = shot_cuts(video, log)
    folder = wd / f'track_{backend}'; folder.mkdir(exist_ok=True); meta_f = folder / 'meta.json'
    meta = json.loads(meta_f.read_text()) if meta_f.exists() else {}
    if force or meta.get('sig') != sig or meta.get('version') != VERSION or meta.get('stab') != stab:
        for f in folder.glob('c*.npz'): f.unlink()
        meta_f.write_text(json.dumps({'sig': sig, 'version': VERSION, 'n': n, 'shape': [th, tw], 'hi': [rh, rw], 'stab': stab}))
    starts = sorted({(int(i) // CHUNK) * CHUNK for i in (need if need is not None else range(n)) if 0 <= int(i) < n})
    queue = [(str(video), a, min(n, a + CHUNK), n, fps, tw, th, rw, rh, stab) for a in starts if not (folder / f'c{a:07d}.npz').exists()]
    if queue:
        t0 = time.perf_counter(); done_by = {}; running = {}; ms_by = {}; total = sum(q[2] - q[1] for q in queue)
        from .common import emit as _emit
        pools = [(ProcessPoolExecutor(min(procs, len(queue)), initializer=_init_engine, initargs=(be, prov, thr, fx_)), min(procs, len(queue)), prov or 'cpu')
                 for be, prov, thr, procs, fx_ in engines(backend, log)]
        try:
            while queue or running:
                for ex, cap, prov in pools:              # keep every engine busy
                    while queue and sum(1 for p in running.values() if p == prov) < cap:
                        running[ex.submit(_track_chunk, queue.pop(0))] = prov
                fin, _ = wait(list(running), return_when=FIRST_COMPLETED)
                for fu in fin:
                    prov = running.pop(fu); a, c, h, f, _, ms = fu.result()
                    np.savez_compressed(folder / f'c{a:07d}.npz', hi=h, face=f)   # coarse matte is derived on load
                    done_by[prov] = done_by.get(prov, 0) + len(c); ms_by.setdefault(prov, []).append(ms)
                    _emit('progress', stage='track', done=sum(done_by.values()), total=total)
        finally:
            for ex, _, _ in pools: ex.shutdown(cancel_futures=True)
        split = '  '.join(f"{p.replace('ExecutionProvider', '')}:{k} ({np.median(ms_by[p]) * 1000:.0f} ms/frame)" for p, k in done_by.items())
        log(f'track [{backend}{"+stab" if stab else ""}]: {sum(done_by.values())} new frames of {n} in {time.perf_counter() - t0:.1f}s  (frames per engine: {split})')
    face = np.full((n, 3), np.nan, np.float32); tracked = np.zeros(n, bool)
    for f in folder.glob('c*.npz'):
        a = int(f.stem[1:]); z = np.load(f); k = min(len(z['face']), n - a); face[a:a + k] = z['face'][:k]; tracked[a:a + k] = True
    cut_frames = sorted(set(cut_list) | {int(round(t * fps)) for t in (cuts or [])})
    shot = np.zeros(n, np.int32); bounds = [0] + [c for c in cut_frames if 0 < c < n] + [n]
    sm = np.full((n, 3), np.nan, np.float32)
    for s, (a, b) in enumerate(zip(bounds[:-1], bounds[1:])):
        shot[a:b] = s; r = _smooth(face[a:b], fps)
        sm[a:b] = r if r is not None else (tw / 2, th * 0.33, tw * 0.15)   # no person in shot (screen, b-roll)
    norm = np.stack([sm[:, 0] / tw, sm[:, 1] / th, sm[:, 2] / tw], 1).astype(np.float32)
    return {'conf': ConfStore(folder, n, (th, tw)), 'face': norm, 'has_face': ~np.isnan(face[:, 0]), 'shot': shot,
            'tracked': tracked, 'fps': np.float32(fps), 'backend': backend, 'folder': str(folder)}


def main():
    from .common import emit, json_cli, log
    json_cli()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('video'); ap.add_argument('--force', action='store_true'); ap.add_argument('--backend', choices=list(BACKENDS))
    ap.add_argument('--no-stabilize', action='store_true')
    a = ap.parse_args()
    emit('stage', stage='track', msg='person matte + face')
    r = track(a.video, a.force, a.backend, stabilize=not a.no_stabilize, log=log)
    log('shots:', int(r['shot'].max()) + 1, ' tracked frames:', int(r['tracked'].sum()), '/', len(r['shot']))
    emit('result', ok=True, backend=r['backend'], folder=r['folder'], frames=len(r['shot']), tracked=int(r['tracked'].sum()),
         shots=int(r['shot'].max()) + 1)


if __name__ == '__main__':
    from .common import run_cli
    run_cli(main)

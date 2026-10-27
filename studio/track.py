"""Person matte + face track for every frame, computed once and cached.

    python -m studio.track <video> [--force] [--backend rvm|mediapipe]

Matting backend
  rvm        Robust Video Matting (mobilenetv3, ONNX). Recurrent: it remembers previous frames, so the matte is
             stable over time and keeps whole silhouettes (helmets, hats, held objects). Default when onnxruntime
             and vendor/models/rvm_mobilenetv3.onnx are present. Runs on the best accelerator studio.hw found
             (CUDA / DirectML / CoreML / OpenVINO) *and* on CPU processes at the same time, all pulling chunks
             from one queue, so any machine uses everything it has.
  mediapipe  selfie segmenter, per frame. Fallback only: it drops white helmets and flickers on accessories.

Stores in <video>.studio/:
  cuts.json               hard cuts from a tiny fast decode of the whole video (no model)
  track_<backend>/c*.npz  90-frame chunks: person matte at tracking size (compressed) + raw face boxes.
                          Only chunks that are needed are computed (the renderer asks for its effect windows), so
                          long videos only pay for the parts with effects and plan edits only track what's new.
                          The renderer refines the matte at output size with a guided filter -> crisp edges.
                          Face smoothing and the matte's memory are reset at every hard cut.
"""
import argparse, json, math, os, subprocess, time
from pathlib import Path
from concurrent.futures import FIRST_COMPLETED, ProcessPoolExecutor, wait

import cv2
import numpy as np

from .common import MODELS, Frames, probe, signature, workdir

VERSION = 2
TW = 288            # stored matte / face-detection width
RW = 540            # RVM input short side (the network's base runs at RW * RATIO, its refiner at RW)
RATIO = 0.5
CUT_DIFF = 28.0     # mean abs diff (0-255) between 64px thumbs that counts as a hard cut
CHUNK = 90          # frames per job
WARM = 12           # frames run before a chunk so the recurrent matte has settled
RVM_PATH = MODELS / 'rvm_mobilenetv3.onnx'

_engine = {}


def _init_engine(backend, provider, threads):
    cv2.setNumThreads(1); _engine.update(backend=backend, provider=provider)
    if backend == 'rvm':
        import onnxruntime as ort
        so = ort.SessionOptions(); so.log_severity_level = 3; so.intra_op_num_threads = threads
        _engine['sess'] = ort.InferenceSession(str(RVM_PATH), so, providers=[provider])


def _new_mediapipe():
    import mediapipe as mp
    from mediapipe.tasks.python import vision
    from mediapipe.tasks.python.core.base_options import BaseOptions
    seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(
        base_options=BaseOptions(model_asset_path=str(MODELS / 'selfie_segmenter.tflite')),
        running_mode=vision.RunningMode.VIDEO, output_confidence_masks=True, output_category_mask=False))
    return mp, seg


def _track_chunk(args):
    path, a, b, fps, tw, th, rw, rh = args
    backend = _engine['backend']; t0 = time.perf_counter()
    fd = cv2.FaceDetectorYN.create(str(MODELS / 'yunet.onnx'), '', (tw, th), 0.6, 0.3, 20)
    fr = Frames(path, (rw, rh)); prev_t = prev_m = None
    if backend == 'rvm':
        sess = _engine['sess']; zero = np.zeros((1, 1, 1, 1), np.float32); rec = [zero] * 4; ratio = np.array([RATIO], np.float32)
    else:
        mp, seg = _new_mediapipe()
    conf = np.zeros((b - a, th, tw), np.uint8); faces = np.full((b - a, 3), np.nan, np.float32); diffs = np.zeros(b - a, np.float32)
    for i in range(max(0, a - WARM), b):
        big = fr.get(i)
        if big is None: break
        rgb = cv2.resize(big, (tw, th), interpolation=cv2.INTER_AREA)
        thumb = cv2.resize(cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY), (64, 114), interpolation=cv2.INTER_AREA).astype(np.float32)
        d = float(np.abs(thumb - prev_t).mean()) if prev_t is not None else 0.0; prev_t = thumb
        cut = d >= CUT_DIFF
        if backend == 'rvm':
            if cut: rec = [zero] * 4                               # new shot: forget the previous one
            x = (big.astype(np.float32) * np.float32(1 / 255)).transpose(2, 0, 1)[None]
            _, pha, *rec = sess.run(None, {'src': x, 'r1i': rec[0], 'r2i': rec[1], 'r3i': rec[2], 'r4i': rec[3], 'downsample_ratio': ratio})
            m = cv2.resize(pha[0, 0], (tw, th), interpolation=cv2.INTER_AREA)
        else:
            m = seg.segment_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb)), int(i * 1000 / fps)).confidence_masks[-1].numpy_view()
            m = m.reshape(m.shape[0], m.shape[1]).astype(np.float32)
            if m.shape != (th, tw): m = cv2.resize(m, (tw, th), interpolation=cv2.INTER_LINEAR)
            if prev_m is not None and not cut: m = 0.65 * m + 0.35 * prev_m
            prev_m = m
        if i < a: continue
        k = i - a; conf[k] = (np.clip(m, 0, 1) * 255 + 0.5).astype(np.uint8); diffs[k] = d
        if i % 2 == 0 or cut:                                       # faces every 2nd frame; gaps are interpolated
            f = fd.detect(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))[1]
            if f is not None and len(f):
                r = max(f, key=lambda r: r[2] * r[3] * r[-1]); faces[k] = (r[0] + r[2] / 2, r[1] + r[3] / 2, r[2])
            else:   # face turned away / far: estimate the head from the top of the matte
                rows = np.where((m > 0.5).sum(1) > tw * 0.01)[0]
                if len(rows) and (m > 0.5).mean() > 0.02:
                    top = rows[0]; xs = np.where((m[top:top + max(4, int(th * 0.06))] > 0.5).any(0))[0]
                    if len(xs): fw = max(6.0, (xs.max() - xs.min()) * 0.8); faces[k] = (xs.mean(), top + fw * 0.7, fw)
    fr.close()
    return a, conf, faces, diffs, time.perf_counter() - t0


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
    """[(backend, provider, threads, processes)] from the measured machine profile: the fastest accelerator
    gets one process, CPU processes fill the rest. All of them pull chunks from the same queue."""
    from .hw import profile
    prof = profile(log=log); workers = prof['workers']
    if backend != 'rvm':
        return [('mediapipe', None, 1, workers)]
    accel = [o for o in prof.get('onnx', []) if o['provider'] != 'CPUExecutionProvider']
    out = [('rvm', accel[0]['provider'], 1, 1)] if accel else []
    cpu_procs = max(1, workers - len(out)); threads = max(1, (os.cpu_count() or 4) // max(1, workers))
    return out + [('rvm', 'CPUExecutionProvider', threads, cpu_procs)]


def default_backend():
    try:
        import onnxruntime  # noqa: F401
        return 'rvm' if RVM_PATH.exists() else 'mediapipe'
    except ImportError:
        return 'mediapipe'


class ConfStore:
    """Person matte per frame, stored as compressed 90-frame chunks; loads chunks on demand (LRU of 3).
    Frames that were never tracked read as zeros (no person)."""
    def __init__(self, folder, n, shape):
        self.folder, self.n, self.shape = Path(folder), n, tuple(shape); self._cache = {}

    def __len__(self): return self.n

    def __getitem__(self, i):
        a = (int(i) // CHUNK) * CHUNK
        if a not in self._cache:
            f = self.folder / f'c{a:07d}.npz'
            self._cache[a] = np.load(f)['conf'] if f.exists() else None
            if len(self._cache) > 3: self._cache.pop(next(iter(self._cache)))
        c = self._cache[a]
        return c[int(i) - a] if c is not None and int(i) - a < len(c) else np.zeros(self.shape, np.uint8)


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


def track(video, force=False, backend=None, cuts=None, need=None, log=print):
    """Person matte + face track. `need` = frame indices that must be tracked (default: all).
    Only missing 90-frame chunks are computed (cached per chunk), so a long video with a few effect windows only
    tracks those windows, and editing the plan only tracks what's new.
    Returns dict(conf=ConfStore, face, has_face, shot, tracked, fps, backend, folder)."""
    backend = backend or default_backend(); wd = workdir(video); sig = signature(video)
    info = probe(video); fps = info['fps']
    tw = TW if info['w'] <= info['h'] else int(round(TW * info['w'] / info['h'] / 2)) * 2
    th = int(round(tw * info['h'] / info['w'] / 2)) * 2
    rw = RW if info['w'] <= info['h'] else int(round(RW * info['w'] / info['h'] / 2)) * 2
    rh = int(round(rw * info['h'] / info['w'] / 2)) * 2
    cut_list, n = shot_cuts(video, log)
    folder = wd / f'track_{backend}'; folder.mkdir(exist_ok=True); meta_f = folder / 'meta.json'
    meta = json.loads(meta_f.read_text()) if meta_f.exists() else {}
    if force or meta.get('sig') != sig or meta.get('version') != VERSION:
        for f in folder.glob('c*.npz'): f.unlink()
        meta_f.write_text(json.dumps({'sig': sig, 'version': VERSION, 'n': n, 'shape': [th, tw]}))
    starts = sorted({(int(i) // CHUNK) * CHUNK for i in (need if need is not None else range(n)) if 0 <= int(i) < n})
    queue = [(str(video), a, min(n, a + CHUNK), fps, tw, th, rw, rh) for a in starts if not (folder / f'c{a:07d}.npz').exists()]
    if queue:
        t0 = time.perf_counter(); done_by = {}; running = {}
        pools = [(ProcessPoolExecutor(min(procs, len(queue)), initializer=_init_engine, initargs=(be, prov, thr)), min(procs, len(queue)), prov or 'cpu')
                 for be, prov, thr, procs in engines(backend, log)]
        try:
            while queue or running:
                for ex, cap, prov in pools:              # keep every engine busy
                    while queue and sum(1 for p in running.values() if p == prov) < cap:
                        running[ex.submit(_track_chunk, queue.pop(0))] = prov
                fin, _ = wait(list(running), return_when=FIRST_COMPLETED)
                for fu in fin:
                    prov = running.pop(fu); a, c, f, d, _ = fu.result()
                    np.savez_compressed(folder / f'c{a:07d}.npz', conf=c, face=f)
                    done_by[prov] = done_by.get(prov, 0) + len(c)
        finally:
            for ex, _, _ in pools: ex.shutdown(cancel_futures=True)
        split = '  '.join(f"{p.replace('ExecutionProvider', '')}:{k}" for p, k in done_by.items())
        log(f'track [{backend}]: {sum(done_by.values())} new frames of {n} in {time.perf_counter() - t0:.1f}s  (frames per engine: {split})')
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


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('video'); ap.add_argument('--force', action='store_true'); ap.add_argument('--backend', choices=['rvm', 'mediapipe'])
    a = ap.parse_args()
    r = track(a.video, a.force, a.backend)
    print('shots:', int(r['shot'].max()) + 1, ' tracked frames:', int(r['tracked'].sum()), '/', len(r['shot']))

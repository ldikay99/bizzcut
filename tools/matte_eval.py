"""Matting model evaluation on a real clip (no ground truth needed).

    python tools/matte_eval.py <video> <out_dir> [--models rvm,birefnet-lite,modnet] [--windows 1-3,7-9,28-30]
                               [--provider dml|cpu|cuda|coreml] [--stabilize] [--sheet 2.0,8.0,29.0]

For every model, every window (seconds, inside one shot) is matted frame by frame (recurrent models get a warm-up; 2 threads),
cached as <out_dir>/<model>_<a>-<b>.npz, then measured:
  flicker   head zone (helmet + hair + face, around YuNet faces), mean |a_t - warp(a_t-1)| x1000, where warp aligns
            the previous matte with optical flow - real motion cancels out, what is left is the matte changing its mind
  pops      head-zone pixels per frame (x1e-3 of zone) that flip by more than 0.5 after alignment (parts popping in/out)
  helmet    mean alpha over the core of the white hard hat (bright, unsaturated pixels in an ellipse above the face)
  edge_px   width of the soft transition (pixels with 0.05 < a < 0.95 / contour length) at matte resolution
  ms        inference time per frame on the provider (decode excluded)
--stabilize adds '<model>+stab' rows (studio.matting.Stabilizer applied to the same mattes).
--sheet writes <out_dir>/sheet_<t>.png: frame | each model's matte over red, for looking at hair/hands/papers.
"""
import argparse, json, sys, time
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import matting as M                       # noqa: E402
from studio.common import Frames, probe              # noqa: E402
from studio.common import MODELS                     # noqa: E402
from studio.track import shot_cuts                   # noqa: E402

PROV = {'dml': 'DmlExecutionProvider', 'cpu': 'CPUExecutionProvider', 'cuda': 'CUDAExecutionProvider', 'coreml': 'CoreMLExecutionProvider'}


def head_zone(face, w, h):
    fx, fy, fw = face[0] * w, face[1] * h, face[2] * w
    x0, x1 = int(max(0, fx - 1.4 * fw)), int(min(w, fx + 1.4 * fw)); y0, y1 = int(max(0, fy - 1.7 * fw)), int(min(h, fy + 0.9 * fw))
    return slice(y0, y1), slice(x0, x1)


def helmet_mask(rgb, face):
    """Core of the white hard hat: bright, unsaturated pixels inside a conservative ellipse where the hat sits
    above the detected face (eroded, so the hat's own edge and the background never count)."""
    h, w = rgb.shape[:2]; fx, fy, fw = face[0] * w, face[1] * h, face[2] * w
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    white = ((hsv[..., 2] > 150) & (hsv[..., 1] < 70)).astype(np.uint8)
    ell = np.zeros_like(white)
    cv2.ellipse(ell, (int(fx), int(fy - 0.95 * fw)), (max(1, int(0.55 * fw)), max(1, int(0.28 * fw))), 0, 0, 360, 1, -1)
    m = cv2.erode(white & ell, np.ones((3, 3), np.uint8)).astype(bool)
    return m if m.sum() > fw * fw * 0.05 else None


def window_faces(rgbs, wins):
    """Face box (cx, cy, w normalised) per frame of each window: YuNet on every 3rd frame, interpolated, smoothed."""
    out = {}
    for s, e in wins:
        h, w = rgbs[s].shape[:2]; fd = cv2.FaceDetectorYN.create(str(MODELS / 'yunet.onnx'), '', (w, h), 0.6, 0.3, 20)
        ks, vals = [], []
        for i in range(s, e, 3):
            f = fd.detect(cv2.cvtColor(rgbs[i], cv2.COLOR_RGB2BGR))[1]
            if f is not None and len(f):
                r = max(f, key=lambda r: r[2] * r[3] * r[-1]); ks.append(i); vals.append((r[0] + r[2] / 2) / w), vals.append((r[1] + r[3] / 2) / h), vals.append(r[2] / w)
        v = np.array(vals, np.float32).reshape(-1, 3)
        for i in range(s, e):
            out[i] = np.array([np.interp(i, ks, v[:, k]) for k in range(3)], np.float32) if ks else np.array([0.5, 0.3, 0.15], np.float32)
    return out


def edge_px(a):
    soft = ((a > 0.05) & (a < 0.95)).sum()
    cnts, _ = cv2.findContours((a > 0.5).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    per = sum(len(c) for c in cnts)
    return soft / max(per, 1)


def run_model(name, video, frames_idx, provider, cuts, warm=12):
    net = M.Net(name, provider, threads=2, fixed=True); fr = Frames(video, None); out = {}; dt = []
    lo = min(frames_idx); hi = max(frames_idx)
    start = max(0, lo - warm) if net.spec.get('recurrent') else lo
    start = max([start] + [c for c in cuts if c <= lo])
    for i in range(start, hi + 1):
        if net.spec.get('recurrent') and i in cuts: net.reset()
        if i not in frames_idx and not net.spec.get('recurrent'): continue
        rgb = fr.get(i); t = time.perf_counter(); a = net(rgb); dt.append(time.perf_counter() - t)
        if i in frames_idx: out[i] = a
    fr.close()
    return out, (sorted(dt)[len(dt) // 2] * 1000 if dt else 0)


def metrics(alphas, grays, rgbs, faces):
    idx = sorted(alphas); fl, pops, hel, edg, raw = [], [], [], [], []
    for k, i in enumerate(idx):
        a = alphas[i]; h, w = a.shape; ys, xs = head_zone(faces[i], w, h)
        hm = helmet_mask(rgbs[i], faces[i])
        if hm is not None: hel.append(float(a[hm].mean()))
        edg.append(edge_px(a))
        if k and idx[k - 1] == i - 1:
            f = M.flow(grays[i], grays[i - 1]); prev = M.warp(alphas[i - 1], f)
            d = np.abs(a - prev)[ys, xs]; fl.append(float(d.mean()) * 1000); pops.append(float((d > 0.5).mean()) * 1000)
            raw.append(float(np.abs(a - alphas[i - 1])[ys, xs].mean()) * 1000)
    return dict(flicker=np.mean(fl), flicker_p95=np.percentile(fl, 95), raw_diff=np.mean(raw), pops=np.mean(pops),
                helmet=np.mean(hel) if hel else float('nan'), helmet_min=np.min(hel) if hel else float('nan'), edge_px=np.mean(edg))


def main():
    cv2.setNumThreads(2)                                   # shared machine: stay light
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('video'); ap.add_argument('out'); ap.add_argument('--models', default='rvm,birefnet-lite,modnet')
    ap.add_argument('--windows', default='1-2.5,7-8.5,21-22.5,28-29.5,32-33.5'); ap.add_argument('--provider', default='dml')
    ap.add_argument('--stabilize', action='store_true'); ap.add_argument('--sheet')
    a = ap.parse_args(); out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    info = probe(a.video); fps = info['fps']; cuts, n = shot_cuts(a.video, log=lambda *x: None)
    wins = [tuple(int(round(float(x) * fps)) for x in w.split('-')) for w in a.windows.split(',')]
    fr = Frames(a.video, None); rgbs, grays = {}, {}
    for s, e in wins:
        for i in range(s, e):
            rgbs[i] = fr.get(i); grays[i] = cv2.cvtColor(rgbs[i], cv2.COLOR_RGB2GRAY)
    fr.close()
    faces = window_faces(rgbs, wins)
    rows = {}; prov = PROV[a.provider]
    for name in a.models.split(','):
        al = {}; ms = []
        for s, e in wins:
            f = out / f'{name}_{s}-{e}.npz'
            if f.exists():
                z = np.load(f); al.update({int(k): z[k].astype(np.float32) / 255 for k in z.files}); continue
            got, t = run_model(name, a.video, set(range(s, e)), prov, set(cuts)); ms.append(t); al.update(got)
            np.savez_compressed(f, **{str(k): (v * 255 + 0.5).astype(np.uint8) for k, v in got.items()})
        variants = {name: al}
        if a.stabilize:
            st = M.Stabilizer(); sa = {}
            for s, e in wins:
                ks = list(range(s, e)); res = st.run([al[k] for k in ks], [grays[k] for k in ks]); sa.update(zip(ks, res))
            variants[name + '+stab'] = sa
        for vn, va in variants.items():
            per = [metrics({k: va[k] for k in range(s, e)}, grays, rgbs, faces) for s, e in wins]
            r = {k: float(np.nanmean([p[k] for p in per])) for k in per[0]}
            r['per_window'] = {f'{s / fps:.1f}-{e / fps:.1f}': {k: round(float(v), 3) for k, v in p.items()} for (s, e), p in zip(wins, per)}
            r['ms'] = float(np.mean(ms)) if ms else None
            rows[vn] = r
            print(f"{vn:22s} flicker {r['flicker']:6.2f} (p95 {r['flicker_p95']:6.2f})  pops {r['pops']:6.2f}  helmet {r['helmet']:.3f} (min {r['helmet_min']:.3f})"
                  f"  edge {r['edge_px']:.2f}px" + (f"  {r['ms']:.0f} ms/frame {a.provider}" if r['ms'] else ''), flush=True)
    prev = json.loads((out / 'results.json').read_text()) if (out / 'results.json').exists() else {}
    prev.update(rows); (out / 'results.json').write_text(json.dumps(prev, indent=1))
    if a.sheet:
        names = list(rows)
        for t in map(float, a.sheet.split(',')):
            i = int(round(t * fps))
            if i not in rgbs: continue
            img = rgbs[i].astype(np.float32); cols = [rgbs[i]]
            for vn in names:
                m = None
                for s, e in wins:
                    if s <= i < e:
                        f = out / f"{vn.split('+')[0]}_{s}-{e}.npz"
                        if '+stab' in vn: break
                        m = np.load(f)[str(i)].astype(np.float32) / 255
                if m is None: continue
                ov = img * m[..., None] + np.array([230, 20, 20], np.float32) * (1 - m[..., None])
                c = ov.astype(np.uint8).copy(); cv2.putText(c, vn, (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 0), 2); cols.append(c)
            cv2.imwrite(str(out / f'sheet_{t:.1f}.png'), cv2.cvtColor(np.hstack(cols), cv2.COLOR_RGB2BGR))


if __name__ == '__main__':
    main()

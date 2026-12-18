"""Foreground-colour (decontamination) test with a known answer.

    python tools/fg_eval.py <video> [t1,t2,...]

For each frame: F = the frame, alpha = the person matte refined at 1080x1920 (real hair/helmet edges).
I1 = a*F + (1-a)*B1 with B1 a busy, strongly coloured background (another part of the video, hue-rotated),
then F is estimated from I1 and alpha alone and composited on B2 (flat colour and a different image).
Error = RMS difference (0-255) to the true a*F + (1-a)*B2, measured only where 0.02 < a < 0.98 - the pixels where
a halo of the old background would show. 'none' = composite I1 as-is (what you get without decontamination).
"""
import sys, time
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import matting as M                       # noqa: E402
from studio.track import track                         # noqa: E402

def main():
    video = sys.argv[1]; times = [float(t) for t in (sys.argv[2] if len(sys.argv) > 2 else '2,8,22,29').split(',')]
    cap = cv2.VideoCapture(video); fps = cap.get(cv2.CAP_PROP_FPS); n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    W, H = 1080, 1920
    trk = track(video, need=sorted({int(round(t * fps)) + k for t in times for k in range(-2, 3)}), log=lambda *a: None)


    def frame(i):
        cap.set(cv2.CAP_PROP_POS_FRAMES, i); ok, f = cap.read()
        return cv2.resize(cv2.cvtColor(f, cv2.COLOR_BGR2RGB), (W, H), interpolation=cv2.INTER_CUBIC)


    res = {}
    for t in times:
        i = int(round(t * fps)); rgb = frame(i); F = rgb.astype(np.float32) / 255
        a = M.refine(rgb, np.asarray(trk['conf'][i]))
        b1 = cv2.cvtColor(frame((i + n // 2) % n), cv2.COLOR_RGB2HSV); b1[..., 0] = (b1[..., 0].astype(int) + 70) % 180; b1[..., 1] = 255
        B1 = cv2.cvtColor(b1, cv2.COLOR_HSV2RGB).astype(np.float32) / 255
        I1 = F * a[..., None] + B1 * (1 - a[..., None])
        band = (a > 0.02) & (a < 0.98)
        B2s = {'flat': np.full_like(F, (0.12, 0.45, 0.95)), 'image': np.ascontiguousarray(frame((i + n // 3) % n)[::-1]).astype(np.float32) / 255}
        for meth in ('none', 'blur', 'blur-full', 'multilevel'):
            t0 = time.perf_counter(); Fh = I1 if meth == 'none' else M.foreground(I1, a, meth); dt = time.perf_counter() - t0
            for bn, B2 in B2s.items():
                truth = F * a[..., None] + B2 * (1 - a[..., None]); got = Fh * a[..., None] + B2 * (1 - a[..., None])
                e = float(np.sqrt(((truth - got)[band] ** 2).mean()) * 255)
                res.setdefault((meth, bn), []).append(e)
            res.setdefault((meth, 'ms'), []).append(dt * 1000)
    for meth in ('none', 'blur', 'blur-full', 'multilevel'):
        print(f"{meth:11s} edge RMS error on flat {np.mean(res[meth, 'flat']):5.2f}  on image {np.mean(res[meth, 'image']):5.2f}   {np.mean(res[meth, 'ms']):6.0f} ms/frame")


if __name__ == '__main__':
    main()

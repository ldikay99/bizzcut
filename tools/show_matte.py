"""Matte QA: shows the person matte the renderer uses (red = background, where graphics go "behind").

    python tools/show_matte.py <video> <out.png> 1.0,5.5,27.2 [--crop x,y,w,h]   (crop in output pixels)

Each column: frame | matte overlay. Use it whenever graphics behind the person look wrong (helmet, hair, hands).
"""
import argparse, sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio.common import out_size, probe, workdir   # noqa: E402
from studio.render import Scene                       # noqa: E402
from studio.track import track                        # noqa: E402

ap = argparse.ArgumentParser(); ap.add_argument('video'); ap.add_argument('out'); ap.add_argument('times'); ap.add_argument('--crop')
a = ap.parse_args()
info = probe(a.video); W, H = out_size(info['w'], info['h']); fps = info['fps']
trk = track(a.video); sc = Scene(a.video, W, H, trk, trk['conf'])
cols = []
for t in map(float, a.times.split(',')):
    c = sc.ctx(int(round(t * fps)), fps)
    img = (c.img * 255).astype(np.uint8); m = c.m.copy()
    over = img.astype(np.float32); over[..., 0] = over[..., 0] * m + 255 * (1 - m) * 0.85 + over[..., 0] * (1 - m) * 0.15
    over[..., 1:] *= (0.25 + 0.75 * m[..., None])
    pair = [img, over.astype(np.uint8)]
    if a.crop:
        x, y, w, h = map(int, a.crop.split(',')); pair = [p[y:y + h, x:x + w] for p in pair]
    col = np.vstack(pair); cv2.putText(col, f'{t:.2f}s', (12, 40), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (255, 255, 0), 3)
    cols.append(col)
cv2.imwrite(a.out, cv2.cvtColor(np.hstack(cols), cv2.COLOR_RGB2BGR)); print('saved', a.out)

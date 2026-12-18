"""Matte QA: shows the person matte (red = background, where graphics go "behind" / where a new background goes).

    python tools/show_matte.py <video> <out.png> 1.0,5.5,27.2 [--crop x,y,w,h] [--refined] [--backend ormbg|rvm|...]

Each column: frame | matte overlay (crop in output pixels). Default overlay = the matte the renderer gives every
effect (c.m: coarse matte + guided filter). --refined adds a third row: the stored high-resolution, temporally
stabilised matte re-solved at output size along the outline (studio.matting.refine, what bg-replace uses).
Use it whenever graphics behind the person or a replaced background look wrong (helmet, hair, hands, papers).
"""
import argparse, os, sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
ap = argparse.ArgumentParser(); ap.add_argument('video'); ap.add_argument('out'); ap.add_argument('times'); ap.add_argument('--crop')
ap.add_argument('--refined', action='store_true'); ap.add_argument('--backend')
a = ap.parse_args()
if a.backend: os.environ['RS_MATTE_MODEL'] = a.backend
from studio.common import out_size, probe            # noqa: E402
from studio.render import Scene                       # noqa: E402
from studio.track import track                        # noqa: E402
from studio import matting as M                       # noqa: E402

info = probe(a.video); W, H = out_size(info['w'], info['h']); fps = info['fps']
idx = [int(round(float(t) * fps)) for t in a.times.split(',')]
trk = track(a.video, need=sorted({i + k for i in idx for k in (-2, -1, 0, 1, 2)})); sc = Scene(a.video, W, H, trk, trk['conf'])


def overlay(img, m):
    over = img.astype(np.float32); over[..., 0] = over[..., 0] * m + 255 * (1 - m) * 0.85 + over[..., 0] * (1 - m) * 0.15
    over[..., 1:] *= (0.25 + 0.75 * m[..., None])
    return over.astype(np.uint8)


cols = []
for t, i in zip(a.times.split(','), idx):
    c = sc.ctx(i, fps)
    img = (c.img * 255).astype(np.uint8); pair = [img, overlay(img, c.m)]
    if a.refined: pair.append(overlay(img, M.refine(img, np.asarray(trk['conf'].hi(min(i, len(trk['conf']) - 1))))))
    if a.crop:
        x, y, w, h = map(int, a.crop.split(',')); pair = [p[y:y + h, x:x + w] for p in pair]
    col = np.vstack(pair); cv2.putText(col, f'{float(t):.2f}s', (12, 40), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (255, 255, 0), 3)
    cols.append(col)
cv2.imwrite(a.out, cv2.cvtColor(np.hstack(cols), cv2.COLOR_RGB2BGR)); print('saved', a.out)

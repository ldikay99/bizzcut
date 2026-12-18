"""comp() must match the original maths; prints max abs error and speed."""
import sys, time, numpy as np
sys.path.insert(0, '.')
from studio.common import fx
from PIL import Image
F = fx(); rng = np.random.default_rng(0)
def old(c, L, x, y, alpha, behind):
    h, w = L.shape[:2]; x0, y0, x1, y1 = max(0, x), max(0, y), min(c.W, x + w), min(c.H, y + h)
    L = L[y0 - y:y1 - y, x0 - x:x1 - x]; a = L[..., 3:4] * alpha; m = c.m[y0:y1, x0:x1, None]
    if behind: a = a * (1 - m)
    dst = c.img[y0:y1, x0:x1]; dst[:] = dst * (1 - a) + L[..., :3] * a
for behind in (False, True):
    c1 = F.Ctx(); c1.W, c1.H = 1080, 1920; c1.img = rng.random((1920, 1080, 3), dtype=np.float32); c1.m = rng.random((1920, 1080), dtype=np.float32)
    c2 = F.Ctx(); c2.W, c2.H = 1080, 1920; c2.img = c1.img.copy(); c2.m = c1.m
    im = Image.fromarray((rng.random((700, 1000, 4)) * 255).astype(np.uint8), 'RGBA')
    t = time.perf_counter(); [old(c1, F.to_np(im), -40, 300, 0.8, behind) for _ in range(10)]; to = (time.perf_counter() - t) / 10
    t = time.perf_counter(); [F.comp(c2, im, -40, 300, 0.8, behind) for _ in range(10)]; tn = (time.perf_counter() - t) / 10
    print(f'behind={behind}: max err {np.abs(c1.img - c2.img).max():.2e}   old {to*1000:.1f} ms  new {tn*1000:.1f} ms')

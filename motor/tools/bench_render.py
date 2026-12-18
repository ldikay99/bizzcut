import sys, time, numpy as np, cv2
sys.path.insert(0, sys.argv[3])
from studio import render as R
from studio.common import workdir
src, plan = sys.argv[1], R.load_plan(sys.argv[2]); fps = 30.0
z = np.load(workdir(src) / 'track.npz'); trk = {k: z[k] for k in ('face', 'shot')}
conf = np.load(workdir(src) / 'track_conf.npy', mmap_mode='r')
sc = R.Scene(src, 1080, 1920, trk, conf); fxs = R.make_fxs(plan, fps)
for d in plan:
    a = int(d['start'] * fps) + 3; T = dict(dec=0, mask=0, fx=0, u8=0)
    for i in range(a, a + 10):
        t = time.perf_counter(); rgb, nat = sc.frame(i); T["dec"] += time.perf_counter() - t
        t = time.perf_counter(); c = sc.ctx(i, fps, rgb, nat); T['mask'] += time.perf_counter() - t
        t = time.perf_counter(); R.apply_fx(c, fxs, i / fps); T['fx'] += time.perf_counter() - t
        t = time.perf_counter(); R.to_u8(c.img); T['u8'] += time.perf_counter() - t
    print(f"{d['fx']:14s}", '  '.join(f'{k} {v/10*1000:5.0f}ms' for k, v in T.items()))

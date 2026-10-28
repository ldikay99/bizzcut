"""Background-replacement QA: before/after composites on a flat colour and on a busy image, through the real renderer.

    python tools/bg_qa.py <video> <out_dir> [--times 1.5,8,22,29,33] [--busy image.png] [--before-model rvm]

Writes <out_dir>/qa_<t>.png per timestamp, two rows:
  full frame:  original | before, flat | after, flat | before, busy | after, busy
  head zoom:   the same columns cropped around the head (helmet rim, hair) at 2x
'before' = the matte the renderer used so far (--before-model, 288 px, guided filter) composited as-is (no edge
refinement, no colour decontamination, no light wrap). 'after' = bg-replace with its defaults on the current matte.
Without --busy a colourful high-frequency image is generated (worst case for halos).
"""
import argparse, os, subprocess, sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from studio.common import probe                      # noqa: E402


def busy_image(path, W=1080, H=1920, seed=3):
    rng = np.random.default_rng(seed); img = np.zeros((H, W, 3), np.float32)
    yy = np.linspace(0, 1, H)[:, None, None]; img += (1 - yy) * np.array([0.05, 0.10, 0.30]) + yy * np.array([0.35, 0.05, 0.20])
    for _ in range(140):                                          # bokeh discs
        x, y, r = rng.uniform(0, W), rng.uniform(0, H), rng.uniform(20, 120); col = rng.uniform(0.2, 1.0, 3)
        m = np.zeros((H, W), np.float32); cv2.circle(m, (int(x), int(y)), int(r), 1.0, -1, cv2.LINE_AA)
        img += m[..., None] * col * rng.uniform(0.15, 0.5)
    for _ in range(60):                                           # thin bright lines (high frequency near the hair)
        p0 = tuple(int(v) for v in rng.uniform(0, [W, H])); p1 = tuple(int(v) for v in rng.uniform(0, [W, H]))
        cv2.line(img, p0, p1, tuple(float(v) for v in rng.uniform(0.4, 1.0, 3)), 2, cv2.LINE_AA)
    cv2.imwrite(str(path), cv2.cvtColor((np.clip(img, 0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2BGR))
    return path


def stills(video, plan, out_png, times, env=None):
    import json, tempfile
    pf = Path(tempfile.mkdtemp(prefix='rs_qa_')) / 'plan.json'; pf.write_text(json.dumps(plan))
    e = dict(os.environ, **(env or {}))
    subprocess.run([sys.executable, '-m', 'studio.render', str(video), str(pf), str(out_png), '--still', ','.join(map(str, times)), '--workers', '2'],
                   cwd=ROOT, env=e, check=True, stdout=subprocess.DEVNULL)
    pf.unlink(); pf.parent.rmdir()
    if len(times) == 1: return {times[0]: str(out_png)}
    fps = probe(video)['fps']
    return {t: str(Path(out_png).with_name(f'{Path(out_png).stem}_{int(round(t * fps)) / fps:.2f}.png')) for t in times}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('video'); ap.add_argument('out'); ap.add_argument('--times', default='1.5,8,22,29,33')
    ap.add_argument('--busy'); ap.add_argument('--before-model', default='rvm'); ap.add_argument('--color', default='#2E7DF6')
    a = ap.parse_args(); out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    times = [float(t) for t in a.times.split(',')]; dur = probe(a.video)['dur']
    busy = a.busy or str(busy_image(out / 'busy_bg.png'))
    base = {'fx': 'bg-replace', 'start': 0, 'end': dur, 'track': 'camera'}
    naive = {'refine': 0, 'clean': 0, 'wrap': 0, 'spill': 0}
    runs = {
        'orig': ([], {}),
        'before_flat': ([dict(base, mode='color', color=a.color, **naive)], {'RS_MATTE_MODEL': a.before_model}),
        'after_flat': ([dict(base, mode='color', color=a.color)], {}),
        'before_busy': ([dict(base, mode='image', source=busy, **naive)], {'RS_MATTE_MODEL': a.before_model}),
        'after_busy': ([dict(base, mode='image', source=busy)], {}),
    }
    got = {}
    for k, (plan, env) in runs.items():
        plan = plan or [dict(base, fx='flash', amount=0)]           # a no-op effect: original frame through the same path
        got[k] = stills(a.video, plan, out / f'{k}.png', times, env); print('rendered', k, flush=True)
    for t in times:
        ims = [cv2.imread(got[k][t]) for k in runs]
        H, W = ims[0].shape[:2]; row = np.hstack(ims)
        # head crop: around the top of the person in the 'after' matte (bright region of difference to original)
        d = np.abs(ims[2].astype(int) - ims[0].astype(int)).sum(2) < 30          # unchanged pixels = person
        ys, xs = np.nonzero(d[: int(H * 0.8)])
        if len(ys):
            top = int(np.percentile(ys, 1)); cx = int(np.median(xs[ys < top + H * 0.1])) if (ys < top + H * 0.1).any() else W // 2
        else:
            top, cx = H // 4, W // 2
        cw, chh = W // 2, int(W * 0.45); x0 = int(np.clip(cx - cw // 2, 0, W - cw)); y0 = int(np.clip(top - chh * 0.15, 0, H - chh))
        crops = [cv2.resize(im[y0:y0 + chh, x0:x0 + cw], (W, int(chh * W / cw)), interpolation=cv2.INTER_CUBIC) for im in ims]
        grid = np.vstack([row, np.hstack(crops)])
        for j, k in enumerate(runs):
            cv2.putText(grid, k, (j * W + 20, 60), cv2.FONT_HERSHEY_SIMPLEX, 1.6, (0, 255, 255), 4)
        cv2.imwrite(str(out / f'qa_{t:.1f}.png'), cv2.resize(grid, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA))
        print('saved', out / f'qa_{t:.1f}.png')
    for k in runs:
        for p in got[k].values():
            if os.path.exists(p): os.unlink(p)


if __name__ == '__main__':
    main()

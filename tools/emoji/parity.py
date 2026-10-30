#!/usr/bin/env python
"""Compare the live preview's emoji drawings (web/src/preview/parity/emoji.mjs writes them) with the engine's.

  .venv/bin/python tools/emoji/parity.py <dir of name.style.size.png> [--color #hex] [--worst 8]

Per drawing: MAD (0-255, premultiplied RGBA, over the pixels either side covers) and the share of those pixels off by
more than 40 in any channel. Prints the summary per style and size and the worst items.
"""
import argparse, glob, json, os, sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
from studio import emoji as E  # noqa: E402


def premul(a):
    a = a.astype(np.float32); al = a[..., 3:4] / 255
    return np.concatenate([a[..., :3] * al, a[..., 3:4]], -1)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('--color'); ap.add_argument('--worst', type=int, default=8)
    o = ap.parse_args()
    over = {'p': E.hex_rgb(o.color)} if o.color else None
    rows = []
    for f in sorted(glob.glob(os.path.join(o.dir, '*.png'))):
        name, style, size = os.path.basename(f)[:-4].rsplit('.', 2)
        live = np.asarray(Image.open(f).convert('RGBA'))
        eng = np.asarray(E.image(name, style, int(size), over))
        L, R = premul(live), premul(eng)
        cover = (live[..., 3] > 0) | (eng[..., 3] > 0)
        d = np.abs(L - R)[cover]
        rows.append({'name': name, 'style': style, 'size': int(size), 'mad': float(d.mean()), 'off40': float((d.max(-1) > 40).mean() * 100)})
    if not rows: print('no drawings'); return 1
    print('| style | size | items | MAD mean | MAD max | % px > 40 (mean) |')
    print('|---|---|---|---|---|---|')
    for st in ('flat', 'volume'):
        for sz in sorted({r['size'] for r in rows}):
            rs = [r for r in rows if r['style'] == st and r['size'] == sz]
            if rs: print(f"| {st} | {sz} | {len(rs)} | {np.mean([r['mad'] for r in rs]):.2f} | {max(r['mad'] for r in rs):.2f} | {np.mean([r['off40'] for r in rs]):.2f} |")
    print('\nworst:', ', '.join(f"{r['name']}.{r['style']}.{r['size']} {r['mad']:.2f} ({r['off40']:.1f} %)" for r in sorted(rows, key=lambda r: -r['mad'])[:o.worst]))
    with open(os.path.join(os.path.dirname(o.dir.rstrip('/')), 'parity.json'), 'w') as fh: json.dump(rows, fh)
    return 0


if __name__ == '__main__':
    sys.exit(main())

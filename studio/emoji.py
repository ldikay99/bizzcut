"""Our own emoji and sticker library (docs/EMOJI.md): the catalogue, a small vector rasteriser for its drawings, and
the `emoji` effect.

  library/emoji/catalog.json   [{name, category, keywords, colors: {p, s, a}}]
  library/emoji/draw.json      {name: {flat: [nodes], volume: [nodes]}}   (made by tools/emoji/build.py)

A drawing is a list of nodes on a 128 x 128 grid (tools/emoji/kit.py documents the format): even-odd fills and
round-capped strokes of M / L / C / Z paths, solid colours or linear / radial gradients, opacity and clips. The live
preview draws the same nodes with Canvas 2D (web/src/preview/emoji.ts): coverage here is 4 x 4 supersampled, colour
tokens resolve with the same arithmetic, so live = export.

CLI (internal):  python -m studio.emoji png <name> [--style flat|volume] [--size 128] [--color #hex] --out f.png
                 python -m studio.emoji sheet <out.png> [--style both] [--size 96] [--names a,b] [--category c]
"""
import json, math, os, re, sys

import cv2
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'library', 'emoji')
STYLES = ('flat', 'volume')
INK, WHITE = (0x2B, 0x23, 0x20), (255, 255, 255)
SS = 4                              # supersampling per axis
_CAT, _DRAW = None, None


def catalog():
    """Every item: {name, category, keywords, colors}."""
    global _CAT
    if _CAT is None:
        with open(os.path.join(ROOT, 'catalog.json'), encoding='utf-8') as f: _CAT = {it['name']: it for it in json.load(f)['items']}
    return _CAT


def drawing(name, style='volume'):
    global _DRAW
    if _DRAW is None:
        with open(os.path.join(ROOT, 'draw.json'), encoding='utf-8') as f: _DRAW = json.load(f)
    d = _DRAW.get(name)
    if d is None: return None
    return d.get(style if style in STYLES else 'volume')


# ---------- colours ----------
_TOK = re.compile(r'^(#[0-9a-fA-F]{6}|[psakw])([+-]\d+)?$')


def hex_rgb(h):
    h = h.lstrip('#'); return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def resolve(tok, cols):
    """A colour token -> (r, g, b). cols: {'p': (r, g, b), 's': ..., 'a': ...}. Same arithmetic as preview/emoji.ts."""
    m = _TOK.match(tok)
    if not m: return INK
    b = m.group(1)
    base = INK if b == 'k' else WHITE if b == 'w' else hex_rgb(b) if b[0] == '#' else cols.get(b, INK)
    k = int(m.group(2) or 0)
    if k > 0: v = [c + (255 - c) * k / 100 for c in base]
    elif k < 0: v = [c * (1 + k / 100) for c in base]
    else: v = base
    return tuple(int(math.floor(c + 0.5)) for c in v)


def item_colors(name, over=None):
    """The item's p / s / a as (r, g, b), with overrides {'p': (r, g, b)...} (a brand kit, the effect's colour params)."""
    it = catalog().get(name); base = (it or {}).get('colors', {})
    out = {k: hex_rgb(v) for k, v in base.items()}
    for k, v in (over or {}).items():
        if v is not None: out[k] = tuple(int(c) for c in v[:3])
    return out


# ---------- paths ----------
_NUM = re.compile(r'[MLCZ]|-?(?:\d+\.?\d*|\.\d+)')


def parse(d):
    """Path -> list of (segments, closed): segments of ('L', x, y) / ('C', x1, y1, x2, y2, x, y) after a start point."""
    toks = _NUM.findall(d); i = 0; subs = []; cur = None
    while i < len(toks):
        t = toks[i]; i += 1
        if t == 'M':
            cur = [(float(toks[i]), float(toks[i + 1])), [], False]; subs.append(cur); i += 2
        elif t == 'L': cur[1].append(('L', float(toks[i]), float(toks[i + 1]))); i += 2
        elif t == 'C': cur[1].append(('C',) + tuple(float(v) for v in toks[i:i + 6])); i += 6
        elif t == 'Z': cur[2] = True
    return subs


def flatten(d, k):
    """Polylines (grid units * k) of a path; curves split so chords stay under ~1.5 output pixels."""
    out = []
    for start, segs, closed in parse(d):
        pts = [start]; x, y = start
        for s in segs:
            if s[0] == 'L': x, y = s[1], s[2]; pts.append((x, y)); continue
            x1, y1, x2, y2, x3, y3 = s[1:]
            ln = (math.dist((x, y), (x1, y1)) + math.dist((x1, y1), (x2, y2)) + math.dist((x2, y2), (x3, y3))) * k / SS
            n = max(2, min(96, int(ln / 1.5) + 2))
            t = np.linspace(0, 1, n + 1)[1:]; u = 1 - t
            px = u ** 3 * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x3
            py = u ** 3 * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y3
            pts.extend(zip(px.tolist(), py.tolist())); x, y = x3, y3
        out.append((np.asarray(pts, np.float64) * k, closed))
    return out


_SHIFT = 4


def _fix(arr):
    """Supersampled float coords -> OpenCV fixed point. With the corner-anchored erosion of _down (OpenCV spans include
    both ends) edges land where Canvas 2D puts them (measured: centroids and edge coverage within 0.01 px)."""
    return np.round(arr * (1 << _SHIFT)).astype(np.int32)


def fill_mask(d, size):
    """Even-odd coverage 0-1 (float32, size x size) of a path."""
    k = size / 128 * SS; ss = np.zeros((size * SS, size * SS), np.uint8)
    polys = [_fix(p) for p, _ in flatten(d, k) if len(p) > 2]
    if polys: cv2.fillPoly(ss, polys, 255, cv2.LINE_8, _SHIFT)
    return _down(ss, size)


_K2 = np.ones((2, 2), np.uint8)


def _down(ss, size):
    """Supersampled mask -> coverage. OpenCV fills spans inclusive of both ends (one sample too many per span and per
    column); a 2 x 2 erosion anchored at the corner takes that sample back, so areas come out exact (Canvas 2D's)."""
    ss = cv2.erode(ss, _K2, anchor=(0, 0))
    return cv2.resize(ss, (size, size), interpolation=cv2.INTER_AREA).astype(np.float32) / 255


def stroke_mask(d, size, w):
    k = size / 128 * SS; ss = np.zeros((size * SS, size * SS), np.uint8)
    th = max(1, int(round(w * k)))
    for p, closed in flatten(d, k):
        if len(p) == 1 or (len(p) == 2 and np.allclose(p[0], p[1])):
            c = _fix(p[:1])[0]; cv2.circle(ss, (int(c[0]), int(c[1])), int(round(th / 2 * (1 << _SHIFT))), 255, -1, cv2.LINE_8, _SHIFT); continue
        cv2.polylines(ss, [_fix(p)], closed, 255, th, cv2.LINE_8, _SHIFT)
    return _down(ss, size)


def _grid(size):
    g = (np.arange(size, dtype=np.float32) + 0.5) * (128 / size)
    return g[None, :], g[:, None]


def paint(v, size, cols):
    """(rgb float32 0-1 broadcastable to size x size x 3, alpha float32 0-1 or a number)."""
    if isinstance(v, str):
        return np.float32(resolve(v, cols)) / 255, 1.0
    gx, gy = _grid(size); x = v['x']
    if v['t'] == 'l':
        dx, dy = x[2] - x[0], x[3] - x[1]; L2 = dx * dx + dy * dy or 1e-9
        t = ((gx - x[0]) * dx + (gy - x[1]) * dy) / L2
    else:
        t = np.sqrt(((gx - x[0]) / x[2]) ** 2 + ((gy - x[1]) / x[3]) ** 2)
    t = np.clip(t, 0, 1).astype(np.float32)
    offs = [s[0] for s in v['s']]; cs = [np.float32(resolve(s[1], cols)) / 255 for s in v['s']]; al = [s[2] for s in v['s']]
    rgb = np.stack([np.interp(t, offs, [c[j] for c in cs]).astype(np.float32) for j in range(3)], -1)
    return rgb, np.interp(t, offs, al).astype(np.float32)


def raster(nodes, size, cols):
    """A drawing at size x size px -> straight-alpha RGBA uint8 array."""
    acc = np.zeros((size, size, 3), np.float32); A = np.zeros((size, size), np.float32); masks = {}
    def fm(i):
        if i not in masks: masks[i] = fill_mask(nodes[i]['d'], size)
        return masks[i]
    for i, n in enumerate(nodes):
        if 'f' in n: cov = fm(i)
        elif 's' in n: cov = stroke_mask(n['d'], size, n['w'])
        else: continue
        if 'c' in n: cov = cov * fm(n['c'])
        rgb, al = paint(n['f'] if 'f' in n else n['s'], size, cols)
        a = cov * al * float(n.get('o', 1.0))
        if not np.any(a > 0): continue
        a3 = a[..., None]
        acc = acc * (1 - a3) + rgb * a3
        A = A * (1 - a) + a
    out = np.zeros((size, size, 4), np.uint8)
    nz = A > 1e-6
    out[..., :3][nz] = np.clip(acc[nz] / A[nz][:, None] * 255 + 0.5, 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(A * 255 + 0.5, 0, 255).astype(np.uint8)
    return out


_CACHE = {}


def image(name, style='volume', size=128, colors=None):
    """An item as a PIL RGBA image (cached), or None when the name is not in the catalogue."""
    size = max(4, int(size)); cols = item_colors(name, colors)
    key = (name, style, size, tuple(sorted(cols.items())))
    if key in _CACHE: return _CACHE[key]
    nodes = drawing(name, style)
    if nodes is None: return None
    im = Image.fromarray(raster(nodes, size, cols), 'RGBA')
    if len(_CACHE) > 96: _CACHE.clear()
    _CACHE[key] = im
    return im


# ---------- CLI ----------
def _sheet(out, names, styles, size, cols=10, label=True):
    from PIL import ImageDraw, ImageFont
    cell = size + 26 if label else size + 8; per = cols
    blocks = [(st, names) for st in styles]                     # one block per style: a title row, then the items
    H = sum(28 + math.ceil(len(nm) / per) * cell for _, nm in blocks) + 8
    sheet = Image.new('RGB', (per * (size + 8) + 8, H), (236, 238, 242))
    dr = ImageDraw.Draw(sheet)
    try: fnt = ImageFont.truetype(os.path.join(os.path.dirname(os.path.dirname(ROOT)), 'vendor', 'fonts', 'Inter.ttf'), 11)
    except Exception: fnt = ImageFont.load_default()
    y = 4
    for st, nm in blocks:
        dr.text((8, y + 6), f'{st} ({len(nm)})', fill=(40, 40, 50), font=fnt); y += 28
        for i, n in enumerate(nm):
            cx, cy = 8 + (i % per) * (size + 8), y + (i // per) * cell
            if (i // per + i % per) % 2: dr.rectangle([cx - 2, cy - 2, cx + size + 2, cy + size + 2], fill=(226, 229, 235))
            im = image(n, st, size)
            if im is not None: sheet.paste(im, (cx, cy), im)
            if label: dr.text((cx, cy + size + 2), n[:18], fill=(60, 60, 70), font=fnt)
        y += math.ceil(len(nm) / per) * cell
    sheet.save(out)
    return out


def main(argv=None):
    import argparse
    ap = argparse.ArgumentParser(prog='python -m studio.emoji')
    sub = ap.add_subparsers(dest='cmd', required=True)
    a = sub.add_parser('png'); a.add_argument('name'); a.add_argument('--style', default='volume'); a.add_argument('--size', type=int, default=128)
    a.add_argument('--color'); a.add_argument('--color2'); a.add_argument('--color3'); a.add_argument('--out', required=True)
    b = sub.add_parser('sheet'); b.add_argument('out'); b.add_argument('--style', default='both'); b.add_argument('--size', type=int, default=96)
    b.add_argument('--names'); b.add_argument('--category'); b.add_argument('--cols', type=int, default=10)
    c = sub.add_parser('previews', help='small PNG previews of several items (one file each) for the server cache')
    c.add_argument('dir'); c.add_argument('--names', required=True); c.add_argument('--style', default='volume'); c.add_argument('--size', type=int, default=128)
    o, _ = ap.parse_known_args(argv)
    if o.cmd == 'png':
        over = {k: hex_rgb(v) for k, v in (('p', o.color), ('s', o.color2), ('a', o.color3)) if v}
        im = image(o.name, o.style, o.size, over)
        if im is None: print(f'no emoji "{o.name}"', file=sys.stderr); return 2
        im.save(o.out); print(o.out); return 0
    if o.cmd == 'previews':
        os.makedirs(o.dir, exist_ok=True); done = []
        for n in o.names.split(','):
            im = image(n, o.style, o.size)
            if im is None: continue
            f = os.path.join(o.dir, f'{n}.{o.style}.{o.size}.png'); im.save(f, optimize=True); done.append(f)
        print(json.dumps({'files': done})); return 0
    names = o.names.split(',') if o.names else [n for n, it in catalog().items() if not o.category or it['category'] == o.category]
    styles = STYLES if o.style == 'both' else (o.style,)
    print(_sheet(o.out, names, styles, o.size, o.cols)); return 0


if __name__ == '__main__':
    sys.exit(main())

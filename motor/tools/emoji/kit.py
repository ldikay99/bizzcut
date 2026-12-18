"""Emoji kit: geometry, materials and the two styles of our own emoji and sticker library (docs/EMOJI.md).

Every item is drawn on a 128 x 128 grid out of *parts*; the same parts become two drawings:

  flat     solid colours, one flat shade tone per body (a crescent or a band), a small shine on round bodies
  volume   soft 3D: gradient bodies lit from the top left, a darker rim, a specular highlight, a visible thickness
           under panels (2.5D), glints on eyes

A drawing is a list of nodes (the IR the engine, the live preview, the scene kit and the SVG writer all read):

  {"d": "M..Z"}                              path in grid units: M / L / C / Z only, absolute
  "f": paint                                 fill (even-odd); or
  "s": paint, "w": width                     stroke (round caps and joins)
  "o": 0.5                                   opacity (optional)
  "c": i                                     clip to node i's path (even-odd); a node with neither f nor s is a clip only
  paint = "p" | "p+20" | "s-35" | "k" | "w" | "#RRGGBB" | "#RRGGBB-10"
          or {"t": "l", "x": [x1, y1, x2, y2], "s": [[offset, colour, alpha], ...]}   linear gradient
          or {"t": "r", "x": [cx, cy, rx, ry], "s": [...]}                          radial (axis-aligned ellipse)

Colour tokens: p / s / a = the item's primary, secondary and accent (recolourable: a brand kit or the effect's
colour params), k = ink, w = white, or a fixed #RRGGBB. "+n" mixes n % toward white, "-n" n % toward black. Gradient
stops that change alpha keep the same colour (the browser and the engine then agree on the interpolation).
"""
import math

G = 128                       # grid units per side
KAPPA = 0.5522847498          # cubic Bezier circle constant
INK = '#2B2320'               # k: warm near-black for features and lines
WHITE = '#FFFFFF'             # w

# Palette tokens (defaults an item picks its p / s / a from; docs/EMOJI.md has the table)
PAL = {
    'yellow': '#FFC83D', 'gold': '#F7B731', 'orange': '#FF8A3D', 'red': '#F2464B', 'pink': '#FF6FA0', 'rose': '#FF9DB5',
    'purple': '#8B6CF2', 'violet': '#B07CFF', 'blue': '#3B8CFF', 'sky': '#6CC6FF', 'teal': '#1FC2B0', 'mint': '#5EDBA8',
    'green': '#35C36B', 'lime': '#A5D93A', 'brown': '#B4784A', 'tan': '#E3B07A', 'cream': '#FFF1D6', 'grey': '#AEB7C6',
    'slate': '#5B6577', 'navy': '#2E3A59', 'skin': '#F6C18F', 'white': '#F4F6FA', 'silver': '#C9D1DD', 'black': '#3A3540',
}


def fmt(v):
    s = f'{v:.1f}'
    if s.endswith('.0'): s = s[:-2]
    return '0' if s in ('-0', '-0.0') else s


# ---------- paths ----------
class Path:
    """Subpaths of absolute M / L / C / Z segments (tuples). `+` joins two paths (even-odd: overlaps cut holes)."""

    def __init__(self, segs=None):
        self.segs = list(segs or [])

    def __add__(self, o):
        return Path(self.segs + o.segs)

    def map(self, f):
        out = []
        for s in self.segs:
            if s[0] == 'Z': out.append(s); continue
            pts = [f(s[i], s[i + 1]) for i in range(1, len(s), 2)]
            out.append((s[0],) + tuple(v for p in pts for v in p))
        return Path(out)

    def move(self, dx, dy):
        return self.map(lambda x, y: (x + dx, y + dy))

    def scale(self, sx, sy=None, cx=64, cy=64):
        sy = sx if sy is None else sy
        return self.map(lambda x, y: (cx + (x - cx) * sx, cy + (y - cy) * sy))

    def rot(self, deg, cx=64, cy=64):
        a = math.radians(deg); c, s = math.cos(a), math.sin(a)
        return self.map(lambda x, y: (cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c))

    def flip(self, cx=64):
        """Mirror left-right around x = cx."""
        return self.map(lambda x, y: (2 * cx - x, y))

    def flipv(self, cy=64):
        return self.map(lambda x, y: (x, 2 * cy - y))

    def points(self, n=12):
        """Points along the path (curves sampled), for bounds."""
        pts, cur = [], (0, 0)
        for s in self.segs:
            if s[0] in ('M', 'L'): cur = (s[1], s[2]); pts.append(cur)
            elif s[0] == 'C':
                x0, y0 = cur
                for k in range(1, n + 1):
                    t = k / n; u = 1 - t
                    pts.append((u ** 3 * x0 + 3 * u * u * t * s[1] + 3 * u * t * t * s[3] + t ** 3 * s[5],
                                u ** 3 * y0 + 3 * u * u * t * s[2] + 3 * u * t * t * s[4] + t ** 3 * s[6]))
                cur = (s[5], s[6])
        return pts

    def bbox(self):
        pts = self.points()
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        return min(xs), min(ys), max(xs), max(ys)

    def d(self):
        out = []
        for s in self.segs:
            out.append(s[0] + (' '.join(fmt(v) for v in s[1:]) if len(s) > 1 else ''))
        return ''.join(out)


def P(*paths):
    """Several paths as one (even-odd)."""
    out = Path()
    for p in paths: out = out + p
    return out


def ellipse(cx, cy, rx, ry=None):
    ry = rx if ry is None else ry; kx, ky = rx * KAPPA, ry * KAPPA
    return Path([('M', cx + rx, cy), ('C', cx + rx, cy + ky, cx + kx, cy + ry, cx, cy + ry),
                 ('C', cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy), ('C', cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry),
                 ('C', cx + kx, cy - ry, cx + rx, cy - ky, cx + rx, cy), ('Z',)])


def circle(cx, cy, r):
    return ellipse(cx, cy, r, r)


def rect(x, y, w, h):
    return Path([('M', x, y), ('L', x + w, y), ('L', x + w, y + h), ('L', x, y + h), ('Z',)])


def rrect(x, y, w, h, r):
    """Rounded rectangle; r is one radius or (top-left, top-right, bottom-right, bottom-left)."""
    tl, tr, br, bl = (r, r, r, r) if isinstance(r, (int, float)) else r
    m = min(w, h) / 2; tl, tr, br, bl = (min(v, m) for v in (tl, tr, br, bl)); k = 1 - KAPPA
    return Path([('M', x + tl, y), ('L', x + w - tr, y), ('C', x + w - tr * k, y, x + w, y + tr * k, x + w, y + tr),
                 ('L', x + w, y + h - br), ('C', x + w, y + h - br * k, x + w - br * k, y + h, x + w - br, y + h),
                 ('L', x + bl, y + h), ('C', x + bl * k, y + h, x, y + h - bl * k, x, y + h - bl),
                 ('L', x, y + tl), ('C', x, y + tl * k, x + tl * k, y, x + tl, y), ('Z',)])


def poly(pts, closed=True):
    segs = [('M',) + tuple(pts[0])] + [('L',) + tuple(p) for p in pts[1:]]
    return Path(segs + ([('Z',)] if closed else []))


def rpoly(pts, r):
    """Closed polygon with rounded corners (r: one radius or one per corner)."""
    pts = [q for i, q in enumerate(pts) if math.dist(q, pts[i - 1]) > 1e-6] or pts[:1]
    n = len(pts); rs = [r] * n if isinstance(r, (int, float)) else list(r); segs = []
    for i in range(n):
        p0, p1, p2 = pts[i - 1], pts[i], pts[(i + 1) % n]
        d0, d1 = math.dist(p0, p1), math.dist(p1, p2); rr = min(rs[i], d0 / 2, d1 / 2)
        a = (p1[0] + (p0[0] - p1[0]) * rr / d0, p1[1] + (p0[1] - p1[1]) * rr / d0)
        b = (p1[0] + (p2[0] - p1[0]) * rr / d1, p1[1] + (p2[1] - p1[1]) * rr / d1)
        segs.append(('L' if segs else 'M',) + a)
        c1 = (a[0] + (p1[0] - a[0]) * KAPPA, a[1] + (p1[1] - a[1]) * KAPPA)
        c2 = (b[0] + (p1[0] - b[0]) * KAPPA, b[1] + (p1[1] - b[1]) * KAPPA)
        segs.append(('C',) + c1 + c2 + b)
    return Path(segs + [('Z',)])


def _cr(p0, p1, p2, p3, t=1.0):
    """Catmull-Rom segment p1 -> p2 as a cubic (tension t)."""
    return (p1[0] + (p2[0] - p0[0]) * t / 6, p1[1] + (p2[1] - p0[1]) * t / 6,
            p2[0] - (p3[0] - p1[0]) * t / 6, p2[1] - (p3[1] - p1[1]) * t / 6, p2[0], p2[1])


def blob(pts, t=1.0):
    """A smooth closed shape through the points."""
    n = len(pts); segs = [('M',) + tuple(pts[0])]
    for i in range(n):
        segs.append(('C',) + _cr(pts[i - 1], pts[i], pts[(i + 1) % n], pts[(i + 2) % n], t))
    return Path(segs + [('Z',)])


def curve(pts, t=1.0):
    """A smooth open line through the points (for strokes)."""
    n = len(pts); segs = [('M',) + tuple(pts[0])]
    for i in range(n - 1):
        p0 = pts[i - 1] if i > 0 else pts[0]; p3 = pts[i + 2] if i + 2 < n else pts[-1]
        segs.append(('C',) + _cr(p0, pts[i], pts[i + 1], p3, t))
    return Path(segs)


def line(*pts):
    """An open polyline (for strokes)."""
    return poly(pts, closed=False)


def quad(x0, y0, cx, cy, x1, y1):
    """An open quadratic curve as a cubic (for strokes)."""
    return Path([('M', x0, y0), ('C', x0 + (cx - x0) * 2 / 3, y0 + (cy - y0) * 2 / 3, x1 + (cx - x1) * 2 / 3, y1 + (cy - y1) * 2 / 3, x1, y1)])


def arc(cx, cy, rx, a0, a1, ry=None, move=True):
    """Elliptical arc from angle a0 to a1 (degrees, 0 = right, 90 = down), as cubics; open."""
    ry = rx if ry is None else ry; n = max(1, int(math.ceil(abs(a1 - a0) / 90 - 1e-9))); da = (a1 - a0) / n
    segs = []; a = math.radians(a0)
    if move: segs.append(('M', cx + rx * math.cos(a), cy + ry * math.sin(a)))
    for i in range(n):
        t0, t1 = math.radians(a0 + da * i), math.radians(a0 + da * (i + 1)); k = 4 / 3 * math.tan((t1 - t0) / 4)
        segs.append(('C', cx + rx * (math.cos(t0) - k * math.sin(t0)), cy + ry * (math.sin(t0) + k * math.cos(t0)),
                     cx + rx * (math.cos(t1) + k * math.sin(t1)), cy + ry * (math.sin(t1) - k * math.cos(t1)),
                     cx + rx * math.cos(t1), cy + ry * math.sin(t1)))
    return Path(segs)


def sector(cx, cy, r, a0, a1, r0=0):
    """A pie slice (r0 > 0: a ring segment)."""
    p = arc(cx, cy, r, a0, a1)
    if r0 > 0:
        inner = arc(cx, cy, r0, a1, a0, move=False); a = math.radians(a1)
        return Path(p.segs + [('L', cx + r0 * math.cos(a), cy + r0 * math.sin(a))] + inner.segs + [('Z',)])
    return Path(p.segs + [('L', cx, cy), ('Z',)])


def ring(cx, cy, r, w):
    return circle(cx, cy, r) + circle(cx, cy, r - w)


def capsule(x0, y0, x1, y1, r):
    """A stadium from (x0, y0) to (x1, y1), radius r (fingers, pills, bars)."""
    a = math.atan2(y1 - y0, x1 - x0); deg = math.degrees(a); nx, ny = -math.sin(a) * r, math.cos(a) * r
    p = Path([('M', x0 + nx, y0 + ny), ('L', x1 + nx, y1 + ny)])
    p.segs += arc(x1, y1, r, deg + 90, deg - 90, move=False).segs
    p.segs += [('L', x0 - nx, y0 - ny)] + arc(x0, y0, r, deg - 90, deg - 270, move=False).segs + [('Z',)]
    return p


def star(cx, cy, r1, r2, n=5, rot=-90, rr=0):
    pts = []
    for i in range(2 * n):
        a = math.radians(rot + 180 * i / n); r = r1 if i % 2 == 0 else r2
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return rpoly(pts, rr) if rr else poly(pts)


def heart(cx, cy, w, h=None):
    """A heart centred on (cx, cy), w wide, h tall."""
    h = h or w * 0.9; sx, sy = w / 100, h / 90
    m = lambda x, y: (cx + x * sx, cy + y * sy)
    return Path([('M',) + m(0, -25), ('C',) + m(10, -46) + m(50, -48) + m(50, -14), ('C',) + m(50, 14) + m(18, 30) + m(0, 45),
                 ('C',) + m(-18, 30) + m(-50, 14) + m(-50, -14), ('C',) + m(-50, -48) + m(-10, -46) + m(0, -25), ('Z',)])


def drop(cx, cy, r, h=None):
    """A drop (tear, water) with its point up: round bottom of radius r, tip h above the centre."""
    h = h or r * 1.9
    return Path([('M', cx, cy - h), ('C', cx + r * 0.35, cy - h * 0.55, cx + r, cy - r * 0.55, cx + r, cy),
                 ('C', cx + r, cy + r * KAPPA, cx + r * KAPPA, cy + r, cx, cy + r), ('C', cx - r * KAPPA, cy + r, cx - r, cy + r * KAPPA, cx - r, cy),
                 ('C', cx - r, cy - r * 0.55, cx - r * 0.35, cy - h * 0.55, cx, cy - h), ('Z',)])


def arrow_shape(x0, y0, x1, y1, w, head_w, head_l, rr=2.5):
    """A filled straight arrow from (x0, y0) to its tip (x1, y1)."""
    a = math.atan2(y1 - y0, x1 - x0); L = math.dist((x0, y0), (x1, y1))
    pts = [(0, -w / 2), (L - head_l, -w / 2), (L - head_l, -head_w / 2), (L, 0), (L - head_l, head_w / 2), (L - head_l, w / 2), (0, w / 2)]
    c, s = math.cos(a), math.sin(a)
    return rpoly([(x0 + px * c - py * s, y0 + px * s + py * c) for px, py in pts], rr)


def band(pts, w, r=None):
    """A thick polyline as a closed polygon (mitred joins, rounded corners r, default w / 3): checks, zigzags."""
    n = len(pts); left, right = [], []
    def nrm(a, b):
        dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy) or 1; return -dy / L, dx / L
    for i in range(n):
        if i == 0: nx, ny = nrm(pts[0], pts[1]); k = 1
        elif i == n - 1: nx, ny = nrm(pts[-2], pts[-1]); k = 1
        else:
            a, b = nrm(pts[i - 1], pts[i]), nrm(pts[i], pts[i + 1]); nx, ny = a[0] + b[0], a[1] + b[1]
            L = math.hypot(nx, ny) or 1; nx, ny = nx / L, ny / L; k = 1 / max(0.35, nx * a[0] + ny * a[1])
        left.append((pts[i][0] + nx * w / 2 * k, pts[i][1] + ny * w / 2 * k)); right.append((pts[i][0] - nx * w / 2 * k, pts[i][1] - ny * w / 2 * k))
    return rpoly(left + right[::-1], w / 3 if r is None else r)


def puff(cx, cy, rx, ry, n=7, k=0.78, rot=0):
    """A puffy cloud outline (bumps all round)."""
    pts = []
    for i in range(2 * n):
        a = math.radians(rot + 180 * i / n); rr = 1 if i % 2 == 0 else k
        pts.append((cx + rx * rr * math.cos(a), cy + ry * rr * math.sin(a)))
    return blob(pts, 1.25)


def cloud(cx, cy, w, h):
    """A flat-bottomed cloud: three bumps on top."""
    x0, x1, y1 = cx - w / 2, cx + w / 2, cy + h / 2
    return Path([('M', x0 + h * 0.3, y1), ('C', x0 - h * 0.05, y1, x0 - h * 0.08, cy - h * 0.12, x0 + w * 0.2, cy - h * 0.1),
                 ('C', x0 + w * 0.2, cy - h * 0.62, x0 + w * 0.52, cy - h * 0.72, x0 + w * 0.58, cy - h * 0.3),
                 ('C', x0 + w * 0.68, cy - h * 0.62, x1 - w * 0.02, cy - h * 0.4, x1 - w * 0.12, cy),
                 ('C', x1 + h * 0.1, cy + h * 0.05, x1 + h * 0.05, y1, x1 - h * 0.3, y1), ('Z',)])


def flame(cx, top, w, h):
    """A flame with its tip at (cx, top)."""
    b = top + h
    return Path([('M', cx + w * 0.04, top), ('C', cx + w * 0.16, top + h * 0.26, cx + w * 0.5, top + h * 0.36, cx + w * 0.5, top + h * 0.68),
                 ('C', cx + w * 0.5, top + h * 0.9, cx + w * 0.28, b, cx, b), ('C', cx - w * 0.28, b, cx - w * 0.5, top + h * 0.9, cx - w * 0.5, top + h * 0.66),
                 ('C', cx - w * 0.5, top + h * 0.47, cx - w * 0.38, top + h * 0.38, cx - w * 0.28, top + h * 0.28),
                 ('C', cx - w * 0.24, top + h * 0.42, cx - w * 0.14, top + h * 0.46, cx - w * 0.1, top + h * 0.42),
                 ('C', cx - w * 0.16, top + h * 0.24, cx - w * 0.06, top + h * 0.1, cx + w * 0.04, top), ('Z',)])


# ---------- parts ----------
class Part:
    def __init__(self, kind, path, mat=None, **kw):
        self.kind, self.path, self.mat, self.kw = kind, path, mat, kw


def body(path, mat='p', form='sphere', **kw):
    """A main volume. form: sphere (round: faces, hearts, coins, fruit), plate (a panel: phones, cards, boards), cyl
    (a vertical cylinder seen from the front: cups, jars, pills), flat (no shading in either style). Options:
    shine=False (no highlight), depth=units (volume: the panel's visible thickness, plate default 4), light=(x, y)
    (where the light falls, fractions of the bbox), clip=Path."""
    return Part('body', path, mat, form=form, **kw)


def fill(path, mat, **kw):
    """A flat region drawn the same in both styles (features, details, labels). Options: o (opacity), clip=Path,
    glint=True (volume: a small white glint at its upper left, for eyes), soft=True (volume: a gentle gradient)."""
    return Part('fill', path, mat, **kw)


def stroke(path, mat='k', w=6, **kw):
    """A line with round caps and joins (mouths, brows, check marks, outlines). Options: o, clip=Path."""
    return Part('stroke', path, mat, w=w, **kw)


def glyph(path, mat='p', w=14, **kw):
    """A bold line symbol (check, question mark, arrow stroke): flat = one stroke; volume = a darker copy below
    (thickness), the stroke, and a thin light streak along it."""
    return [Part('stroke', path.move(0, w * 0.22), shade(mat, -32), w=w, only='volume', **kw), Part('stroke', path, mat, w=w, **kw),
            Part('stroke', path.move(-w * 0.12, -w * 0.16), shade(mat, 40), w=max(1.5, w * 0.22), o=0.7, only='volume', **kw)]


def sparkle(cx, cy, r, mat='w', **kw):
    """A four-point twinkle."""
    return body(star(cx, cy, r, r * 0.3, 4, rr=r * 0.08), mat, shine=False, **kw)


def only(style, *parts):
    """Parts drawn in one style only ('flat' or 'volume')."""
    for p in parts: p.kw['only'] = style
    return list(parts)


# ---------- items ----------
ITEMS = []


class Item:
    def __init__(self, name, cat, keys, colors, parts):
        self.name, self.cat, self.keys, self.colors, self.parts = name, cat, keys, colors, parts


def item(name, cat, keys, parts, p='yellow', s='orange', a='red'):
    """Register an item. keys: English keywords (the name's words are added). p / s / a: palette names or #RRGGBB."""
    flat = []
    for x in parts:
        flat.extend(x if isinstance(x, (list, tuple)) else [x])
    col = {k: PAL.get(v, v) for k, v in (('p', p), ('s', s), ('a', a))}
    words = [w for w in name.split('-') if w]
    keys = list(dict.fromkeys(words + [k.strip().lower() for k in keys.split(',') if k.strip()]))
    it = Item(name, cat, keys, col, flat); ITEMS.append(it)
    return it


# ---------- the two styles ----------
def shade(mat, k):
    """A token moved k % toward white (k > 0) or black (k < 0); tokens that already carry a shade add up."""
    if not isinstance(mat, str): return mat
    base, cur = mat, 0
    for sign in '+-':
        i = mat.rfind(sign)
        if i > 0: base, cur = mat[:i], int(mat[i:]); break
    v = max(-90, min(90, cur + k))
    return base if v == 0 else f'{base}{"+" if v > 0 else "-"}{abs(v)}'


def lg(x1, y1, x2, y2, *stops):
    return {'t': 'l', 'x': [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)], 's': [[round(o, 3), c, round(a, 3)] for o, c, a in stops]}


def rg(cx, cy, rx, ry, *stops):
    return {'t': 'r', 'x': [round(cx, 1), round(cy, 1), round(max(rx, 0.5), 1), round(max(ry, 0.5), 1)], 's': [[round(o, 3), c, round(a, 3)] for o, c, a in stops]}


class Out:
    """Nodes of one drawing being built; clip paths are emitted once and referenced by index."""

    def __init__(self):
        self.nodes, self.clips = [], {}

    def clip(self, path):
        if path is None: return None
        d = path.d()
        if d not in self.clips:
            # reuse a drawn node with the same path, else a clip-only node
            for i, n in enumerate(self.nodes):
                if n['d'] == d and 's' not in n: self.clips[d] = i; break
            else:
                self.nodes.append({'d': d}); self.clips[d] = len(self.nodes) - 1
        return self.clips[d]

    def add(self, path, f=None, s=None, w=None, o=None, c=None):
        n = {'d': path.d()}
        if f is not None: n['f'] = f
        if s is not None: n['s'] = s; n['w'] = round(w, 2)
        if o is not None and o < 0.999: n['o'] = round(o, 3)
        if c is not None: n['c'] = c
        self.nodes.append(n); return len(self.nodes) - 1


def _clip_for(out, part, own=None):
    """The clip index of a part (its own clip=..., else `own`)."""
    cp = part.kw.get('clip')
    return out.clip(cp) if cp is not None else own


def render(it, style):
    out = Out()
    for part in it.parts:
        if part.kw.get('only') not in (None, style): continue
        if part.kind == 'stroke':
            out.add(part.path, s=part.mat, w=part.kw.get('w', 6), o=part.kw.get('o'), c=_clip_for(out, part))
        elif part.kind == 'fill':
            _fill(out, part, style)
        else:
            (_body_flat if style == 'flat' else _body_volume)(out, part)
    return out.nodes


def _fill(out, part, style):
    p, m, kw = part.path, part.mat, part.kw; c = _clip_for(out, part)
    if style == 'volume' and kw.get('soft') and isinstance(m, str):
        x0, y0, x1, y1 = p.bbox()
        out.add(p, f=lg(x0, y0, x0, y1, (0, shade(m, 14), 1), (1, shade(m, -12), 1)), o=kw.get('o'), c=c)
    else:
        out.add(p, f=m, o=kw.get('o'), c=c)
    if style == 'volume' and kw.get('glint'):
        x0, y0, x1, y1 = p.bbox(); w, h = x1 - x0, y1 - y0; r = max(0.9, min(w, h) * 0.2)
        out.add(ellipse(x0 + w * 0.34, y0 + h * 0.3, r, r * 1.15), f='w', o=0.9, c=c)


def _body_flat(out, part):
    p, m, kw = part.path, part.mat, part.kw; form = kw.get('form', 'sphere')
    x0, y0, x1, y1 = p.bbox(); w, h = x1 - x0, y1 - y0; s = max(w, h)
    own_clip = kw.get('clip')
    if own_clip is not None:
        ci = out.clip(own_clip); out.add(p, f=m, c=ci)
    else:
        i = out.add(p, f=m)
    if form == 'flat' or kw.get('shade') is False: return
    if own_clip is not None: return                      # clipped bodies (bits of a bigger shape) stay plain
    ci = out.clip(p)
    if form == 'sphere':
        dx, dy = kw.get('shift', (-0.075, -0.085))
        big = rect(x0 - 4, y0 - 4, w + 8, h + 8)
        out.add(big + p.move(dx * s, dy * s), f=shade(m, -13), c=ci)
        if kw.get('shine', True) and s > 18:
            lx, ly = kw.get('light', (0.28, 0.22))
            out.add(ellipse(x0 + w * lx, y0 + h * ly, w * 0.11, h * 0.075).rot(-35, x0 + w * lx, y0 + h * ly), f='w', o=0.55, c=ci)
    elif form == 'plate':
        band = max(2.5, h * 0.11)
        out.add(rect(x0 - 2, y1 - band, w + 4, band + 2), f=shade(m, -13), c=ci)
    elif form == 'cyl':
        out.add(rect(x0 + w * 0.7, y0 - 2, w * 0.35, h + 4), f=shade(m, -12), c=ci)
        if kw.get('shine', True) and s > 18:
            out.add(rrect(x0 + w * 0.14, y0 + h * 0.14, max(2.2, w * 0.07), h * 0.42, 2), f='w', o=0.45, c=ci)


def _body_volume(out, part):
    p, m, kw = part.path, part.mat, part.kw; form = kw.get('form', 'sphere')
    x0, y0, x1, y1 = p.bbox(); w, h = x1 - x0, y1 - y0; s = max(w, h); cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    own_clip = kw.get('clip'); oc = out.clip(own_clip) if own_clip is not None else None
    if form == 'flat' or kw.get('shade') is False:
        out.add(p, f=lg(x0, y0, x0, y1, (0, shade(m, 10), 1), (1, shade(m, -10), 1)) if isinstance(m, str) else m, c=oc); return
    if form == 'plate' and oc is None:
        dep = kw.get('depth', max(2.5, min(5.0, s * 0.045)))
        if dep: out.add(p.move(0, dep), f=lg(x0, y0, x0, y1 + dep, (0, shade(m, -30), 1), (1, shade(m, -48), 1)))
    if form == 'sphere':
        lx, ly = kw.get('light', (0.34, 0.26))
        out.add(p, f=rg(x0 + w * lx, y0 + h * ly, w * 0.95, h * 0.95, (0, shade(m, 32), 1), (0.42, m, 1), (1, shade(m, -30), 1)), c=oc)
        ci = oc if oc is not None else out.clip(p)
        out.add(p, f=rg(cx, cy, w * 0.56, h * 0.56, (0.72, shade(m, -50), 0), (1, shade(m, -50), 0.38)), c=ci)
        if kw.get('shine', True) and s > 14:
            hx, hy = x0 + w * (lx - 0.03), y0 + h * (ly - 0.06)
            out.add(ellipse(hx, hy, w * 0.2, h * 0.13).rot(-28, hx, hy), f=rg(hx, hy, w * 0.2, h * 0.13, (0, 'w', 0.85), (1, 'w', 0)), c=ci)
            out.add(ellipse(cx + w * 0.05, y1 - h * 0.1, w * 0.28, h * 0.07), f=rg(cx + w * 0.05, y1 - h * 0.1, w * 0.28, h * 0.07, (0, shade(m, 28), 0.5), (1, shade(m, 28), 0)), c=ci)
    elif form == 'plate':
        out.add(p, f=lg(x0, y0, x0 + w * 0.3, y1, (0, shade(m, 22), 1), (0.55, m, 1), (1, shade(m, -16), 1)), c=oc)
        ci = oc if oc is not None else out.clip(p)
        if kw.get('shine', True):
            out.add(p, f=rg(x0 + w * 0.22, y0 + h * 0.12, w * 0.6, h * 0.45, (0, 'w', 0.38), (1, 'w', 0)), c=ci)
    elif form == 'cyl':
        out.add(p, f=lg(x0, y0, x1, y0, (0, shade(m, -18), 1), (0.28, shade(m, 22), 1), (0.6, m, 1), (1, shade(m, -34), 1)), c=oc)
        ci = oc if oc is not None else out.clip(p)
        if kw.get('shine', True):
            out.add(rrect(x0 + w * 0.17, y0 + h * 0.08, max(2.5, w * 0.09), h * 0.6, 3),
                    f=lg(0, y0 + h * 0.08, 0, y0 + h * 0.68, (0, 'w', 0.75), (1, 'w', 0)), c=ci)


# ---------- SVG ----------
def _hex(tok, colors):
    if tok in ('k', 'w'): base = INK if tok == 'k' else WHITE; k = 0
    else:
        base, k = tok, 0
        for sign in '+-':
            i = tok.rfind(sign)
            if i > 0: base, k = tok[:i], int(tok[i:]); break
        base = {'k': INK, 'w': WHITE}.get(base, colors.get(base, base))
    r, g, b = int(base[1:3], 16), int(base[3:5], 16), int(base[5:7], 16)
    if k > 0: r, g, b = (v + (255 - v) * k / 100 for v in (r, g, b))
    elif k < 0: r, g, b = (v * (1 + k / 100) for v in (r, g, b))
    return '#%02X%02X%02X' % tuple(int(v + 0.5) for v in (r, g, b))


def svg(nodes, colors, uid='e'):
    """An SVG document of a drawing with its colours resolved (128 x 128 view box)."""
    defs, body = [], []
    def paint(v, key):
        if isinstance(v, str): return _hex(v, colors)
        gid = f'{uid}{key}'; st = ''.join(f'<stop offset="{o:g}" stop-color="{_hex(c, colors)}"' + (f' stop-opacity="{a:g}"' if a < 1 else '') + '/>' for o, c, a in v['s'])
        x = v['x']
        if v['t'] == 'l':
            defs.append(f'<linearGradient id="{gid}" gradientUnits="userSpaceOnUse" x1="{x[0]:g}" y1="{x[1]:g}" x2="{x[2]:g}" y2="{x[3]:g}">{st}</linearGradient>')
        else:
            tf = f' gradientTransform="translate({x[0]:g} {x[1]:g}) scale(1 {x[3] / x[2]:.4g})"' if abs(x[3] - x[2]) > 1e-6 else ''
            c = (0, 0) if tf else (x[0], x[1])
            defs.append(f'<radialGradient id="{gid}" gradientUnits="userSpaceOnUse" cx="{c[0]:g}" cy="{c[1]:g}" r="{x[2]:g}"{tf}>{st}</radialGradient>')
        return f'url(#{gid})'
    clips = {}
    for i, n in enumerate(nodes):
        if 'c' in n and n['c'] not in clips:
            cid = f'{uid}c{n["c"]}'; clips[n['c']] = cid
            defs.append(f'<clipPath id="{cid}"><path d="{nodes[n["c"]]["d"]}" clip-rule="evenodd"/></clipPath>')
    for i, n in enumerate(nodes):
        if 'f' not in n and 's' not in n: continue
        a = f'<path d="{n["d"]}"'
        if 'f' in n: a += f' fill="{paint(n["f"], i)}" fill-rule="evenodd"'
        else: a += f' fill="none" stroke="{paint(n["s"], i)}" stroke-width="{n["w"]:g}" stroke-linecap="round" stroke-linejoin="round"'
        if 'o' in n: a += f' opacity="{n["o"]:g}"'
        if 'c' in n: a += f' clip-path="url(#{clips[n["c"]]})"'
        body.append(a + '/>')
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">'
            + (f'<defs>{"".join(defs)}</defs>' if defs else '') + ''.join(body) + '</svg>')

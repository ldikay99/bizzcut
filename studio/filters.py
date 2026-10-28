"""Image filters for the grade lane: colour correction, looks and finishing.

Every colour filter is a per-pixel colour function, compiled once per clip into a table and applied with one OpenCV
call per frame:
  * separable filters (exposure, contrast, curves, white balance) -> a 256-entry LUT per channel (cv2.LUT, fused with
    the float conversion),
  * pure matrix filters (saturation, channel-mix black & white) -> a 3x3 matrix (cv2.transform, in place),
  * everything else (vibrance, split toning, skin protection, film looks, .cube files) -> a 3-D table laid out as
    one slice per exact blue value (256 slices of N x N red/green) and applied with a single bilinear cv2.remap:
    bilinear in red/green plus the exact blue slice = trilinear interpolation of the 3-D LUT.
Spatial filters (vignette, sharpen, grain, blur) work on cached masks / textures and reused buffers, so nothing
full-size is allocated per frame.

Common params on every filter:
  mix       0-1 strength (like the opacity of an adjustment layer)
  mix_end   optional: strength at the end of the clip (a two-key ramp from `mix` at the start)
  fade_in / fade_out   seconds to ease the filter in / out
Colour filters also take protect_skin (0-1): skin tones keep their original colour (a soft YCbCr skin cluster).

Filters never need the person matte except blur mode=background; MATTE_FREE lists the filters a renderer can run
without computing it.
"""
import math, os

import cv2
import numpy as np

from .common import fx

F = fx()
effect, clamp = F.effect, F.clamp
N_GRID = 33                                   # red/green grid of generated 3-D tables (blue is exact: 256 slices)
LUMA = np.float32([0.2126, 0.7152, 0.0722])
F.ALIASES.update({'temperature': 'white-balance', 'tint': 'white-balance', 'wb': 'white-balance', 'vibrance': 'saturation',
                  'bw': 'black-white', 'b&w': 'black-white', 'black-and-white': 'black-white', 'monochrome': 'black-white',
                  'film': 'film-look', 'cube': 'lut', 'split-toning': 'split-tone', 'unsharp': 'sharpen',
                  'basic': 'adjust', 'color': 'adjust', 'colour': 'adjust'})
FILTERS = ('adjust', 'exposure', 'contrast', 'saturation', 'white-balance', 'curves', 'lut', 'black-white', 'split-tone',
           'film-look', 'vignette', 'sharpen', 'grain', 'blur')
MATTE_FREE = set(FILTERS)                     # blur mode=background is the one exception (see needs_matte)


def needs_matte(name, o):
    return name == 'blur' and str(o.get('mode', 'gaussian')) == 'background'


# ---------- params ----------
def num(e, k, d):
    v = e.o.get(k, d)
    try: return float(v) if v not in (None, '') else float(d)
    except (TypeError, ValueError): return float(d)


def flag(e, k, d=False):
    v = e.o.get(k, d)
    return v if isinstance(v, bool) else str(v).strip().lower() not in ('0', '', 'false', 'no', 'off', 'none')


def strength(c, e):
    """mix (ramping to mix_end if given) x fade in x fade out, at this frame."""
    m = num(e, 'mix', 1.0)
    if e.o.get('mix_end') not in (None, ''): m += (num(e, 'mix_end', m) - m) * clamp(c.lt / e.d)
    fi, fo = num(e, 'fade_in', 0), num(e, 'fade_out', 0)
    if fi > 0: m *= F.ease_inout(c.lt / fi)
    if fo > 0: m *= F.ease_inout((e.d - c.lt) / fo)
    return clamp(m)


def colour(v, default):
    """Colour param -> RGB float32 0-1 (any format F.parse_colour accepts; its alpha is read with F.alpha)."""
    return np.float32(F.rgb(v, default) if v not in (None, '') else default) / 255


# ---------- buffers ----------
_B = {}
def buf(name, shape, dtype=np.float32):
    """A reused scratch array (fresh full-frame arrays cost several ms of page faults on Windows)."""
    k = (name, tuple(shape), np.dtype(dtype).str)
    if k not in _B: _B[k] = np.empty(shape, dtype)
    return _B[k]


def frame(c):
    """c.img as a C-contiguous float32 HxWx3 array we may write into."""
    img = c.img
    if img.dtype != np.float32 or not img.flags.c_contiguous or not img.flags.writeable:
        img = np.ascontiguousarray(img, np.float32); c.img = img
    return img


def to_u8(c):
    img = frame(c); u8 = buf('u8', img.shape, np.uint8)
    cv2.convertScaleAbs(img, dst=u8, alpha=255.0); return img, u8


_TO_F = np.repeat((np.arange(256, dtype=np.float32) / 255).reshape(1, 256, 1), 3, 2)


# ---------- colour maths (vectorised over (..., 3) float32 arrays in 0-1, display-referred) ----------
def luma(x): return x @ LUMA


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def chroma(col):
    """A colour's offset from its own grey: adding it tints without changing brightness."""
    col = np.float32(col); return col - float(col @ LUMA)


def tone(x, stops=0.0, contrast=0.0, pivot=0.5, highlights=0.0, shadows=0.0, whites=0.0, blacks=0.0, fade=0.0, soft_clip=True):
    """Separable tone curve applied per channel."""
    x = np.clip(x, 0, 1)
    if stops:
        lin = x ** 2.2 * (2.0 ** stops)
        if soft_clip and stops > 0:                                   # highlight shoulder instead of a hard clip
            k = 0.8; over = lin > k; lin = np.where(over, k + (1 - k) * (1 - np.exp(-(lin - k) / (1 - k))), lin)
        x = np.clip(lin, 0, 1) ** (1 / 2.2)
    if shadows: x = x + shadows * 1.6 * x * (1 - x) ** 3
    if highlights: x = x + highlights * 1.6 * x ** 3 * (1 - x)
    if blacks: x = x + blacks * 0.25 * (1 - x) ** 4
    if whites: x = x + whites * 0.25 * x ** 4
    x = np.clip(x, 0, 1)
    if contrast:                                                      # S-curve through the pivot, ends fixed
        g = math.exp(contrast * 1.1); p = clamp(pivot, 0.05, 0.95)
        lo = p * (np.clip(x, 0, p) / p) ** g; hi = 1 - (1 - p) * ((1 - np.clip(x, p, 1)) / (1 - p)) ** g
        x = np.where(x < p, lo, hi)
    if fade: x = fade + x * (1 - fade * 1.15)                         # lifted blacks, slightly lowered whites
    return x


def wb_gains(temperature=0.0, tint=0.0):
    """Linear-light channel gains for a temperature (-100 cool .. 100 warm) and tint (-100 green .. 100 magenta)
    shift, normalised so mid grey keeps its brightness."""
    t, m = temperature / 100, tint / 100
    g = np.float32([1 + 0.20 * t + 0.06 * m, 1 + 0.02 * t - 0.16 * m, 1 - 0.26 * t + 0.06 * m])
    g = np.maximum(g, 0.05); return g / float(g @ LUMA)


def white_balance(x, temperature=0.0, tint=0.0):
    if not temperature and not tint: return x
    return np.clip(np.clip(x, 0, 1) ** 2.2 * wb_gains(temperature, tint), 0, 1) ** (1 / 2.2)


def saturate(x, sat=1.0, vibrance=0.0):
    l = luma(x)[..., None]; d = x - l
    if vibrance:                                                      # boosts the muted colours most, leaves vivid ones
        s = (x.max(-1) - x.min(-1))[..., None]
        w = 1 + vibrance * (1 - s) ** 2 if vibrance > 0 else 1 + vibrance * (1 - s * 0.5)
        d = d * w
    return np.clip(l + d * sat, 0, 1)


def split_tone(x, shadows=(31, 111, 120), highlights=(240, 163, 94), balance=0.0, amount=0.35):
    l = np.clip(luma(x) + balance * 0.25, 0, 1)[..., None]
    ws, wh = (1 - l) ** 2, l ** 2
    cs, ch = chroma(np.float32(shadows) / 255), chroma(np.float32(highlights) / 255)
    if not F.opaque(shadows): cs = cs * np.float32(F.alpha_of(shadows) / 255)          # a colour's alpha = how much it tints
    if not F.opaque(highlights): ch = ch * np.float32(F.alpha_of(highlights) / 255)
    return np.clip(x + amount * 0.6 * (ws * cs + wh * ch), 0, 1)


def chrome(x, amount=0.3):
    """Colour-chrome look: saturated colours get deeper (darker), greys untouched."""
    s = (x.max(-1) - x.min(-1))[..., None]
    return np.clip(x * (1 - amount * 0.35 * s ** 1.5), 0, 1)


def bw(x, mix=(0.30, 0.59, 0.11), contrast=0.0, tone_col=None, tone_amount=0.0):
    l = np.clip(x @ np.float32(mix), 0, 1)
    if contrast: l = tone(l, contrast=contrast)
    out = np.repeat(l[..., None], 3, -1)
    if tone_col is not None and tone_amount:
        out = out + tone_amount * 1.2 * (4 * l * (1 - l))[..., None] * chroma(tone_col)
    return np.clip(out, 0, 1)


def skin(x):
    """0-1 likelihood that a colour is skin (YCbCr cluster, any skin tone), faded out in deep shadows/highlights."""
    r, g, b = x[..., 0], x[..., 1], x[..., 2]
    cb = -0.1687 * r - 0.3313 * g + 0.5 * b; cr = 0.5 * r - 0.4187 * g - 0.0813 * b
    l = luma(x)
    w = np.exp(-((cb + 0.085) / 0.075) ** 2 - ((cr - 0.095) / 0.065) ** 2)
    return w * smoothstep(0.06, 0.2, l) * (1 - smoothstep(0.9, 1.0, l))


def protect(fn, amount):
    if amount <= 0: return fn
    def f(x):
        y = fn(x); w = (skin(x) * amount)[..., None]
        return y + (x - y) * w
    return f


# ---------- tables ----------
_GRID = {}
def grid(n):
    """Identity table (256*n, n, 3) and the two map LUTs for an n-point red/green grid."""
    if n not in _GRID:
        g = np.linspace(0, 1, n, dtype=np.float32); bb = np.arange(256, dtype=np.float32) / 255
        B, G, R = np.meshgrid(bb, g, g, indexing='ij')
        ident = np.ascontiguousarray(np.stack([R, G, B], -1).reshape(256 * n, n, 3))
        lx = (np.arange(256, dtype=np.float32) * (n - 1) / 255).reshape(1, 256)
        lb = (np.arange(256, dtype=np.float32) * n).reshape(1, 256)
        _GRID[n] = (ident, lx, lb)
    return _GRID[n]


class Table:
    """A compiled colour function. kind: '1d' (lut (1,256,3)), 'mat' (3x3) or '3d' (tab (256*n, n, 3))."""
    def __init__(self, kind, data, n=0):
        self.kind, self.data, self.n = kind, data, n; self._k = None; self._cur = None

    @staticmethod
    def build(fn, separable=False, matrix=None):
        if matrix is not None: return Table('mat', np.float32(matrix))
        if separable:
            x = np.repeat((np.arange(256, dtype=np.float32) / 255)[:, None], 3, 1)
            return Table('1d', np.clip(fn(x), 0, 1).astype(np.float32).reshape(1, 256, 3))
        ident = grid(N_GRID)[0]
        return Table('3d', np.ascontiguousarray(np.clip(fn(ident), 0, 1).astype(np.float32)), N_GRID)

    def at(self, k):
        """Data blended toward identity by strength k (cached per small step)."""
        q = round(k * 64) / 64
        if q >= 1: return self.data
        if q != self._k:
            if self.kind == 'mat': ident = np.eye(3, dtype=np.float32)
            elif self.kind == '1d': ident = _TO_F
            else: ident = grid(self.n)[0]
            self._cur = np.ascontiguousarray(ident + (self.data - ident) * np.float32(q)); self._k = q
        return self._cur

    def apply(self, c, k=1.0):
        if k <= 0.004: return
        d = self.at(k)
        if self.kind == 'mat':
            img = frame(c); cv2.transform(img, d, dst=img); return
        img, u8 = to_u8(c)
        if self.kind == '1d':
            cv2.LUT(u8, d, dst=img); return
        _, lx, lb = grid(self.n); H, W = img.shape[:2]
        mx, my, tmp = buf('mx', (H, W)), buf('my', (H, W)), buf('mt', (H, W))
        pl = [buf(f'p{j}', (H, W), np.uint8) for j in range(3)]; cv2.split(u8, pl)
        cv2.LUT(pl[0], lx, dst=mx); cv2.LUT(pl[1], lx, dst=my); cv2.LUT(pl[2], lb, dst=tmp); cv2.add(my, tmp, dst=my)
        cv2.remap(d, mx, my, cv2.INTER_LINEAR, dst=img, borderMode=cv2.BORDER_REPLICATE)


def compiled(e, build):
    """The clip's table, built on its first frame."""
    if 'table' not in e.state: e.state['table'] = build()
    return e.state['table']


# ---------- .cube files ----------
_CUBES = {}
def read_cube(path):
    """(kind, data, domain) from an Adobe/Resolve .cube file: 3-D (N,N,N,3) indexed [b][g][r], or 1-D (N,3)."""
    path = os.path.abspath(str(path))
    if path in _CUBES: return _CUBES[path]
    size3 = size1 = None; lo, hi = np.zeros(3, np.float32), np.ones(3, np.float32); vals = []
    with open(path, encoding='utf-8', errors='replace') as f:
        for ln in f:
            s = ln.strip()
            if not s or s.startswith('#'): continue
            k = s.split()[0].upper()
            if k == 'LUT_3D_SIZE': size3 = int(s.split()[1])
            elif k == 'LUT_1D_SIZE': size1 = int(s.split()[1])
            elif k == 'DOMAIN_MIN': lo = np.float32(s.split()[1:4])
            elif k == 'DOMAIN_MAX': hi = np.float32(s.split()[1:4])
            elif k in ('TITLE', 'LUT_3D_INPUT_RANGE', 'LUT_1D_INPUT_RANGE'): continue
            else:
                try: vals.append([float(v) for v in s.split()[:3]])
                except ValueError: continue
    a = np.float32(vals)
    if size3:
        if len(a) < size3 ** 3: raise ValueError(f'{path}: expected {size3 ** 3} entries, found {len(a)}')
        out = ('3d', a[:size3 ** 3].reshape(size3, size3, size3, 3), (lo, hi))
    elif size1:
        out = ('1d', a[:size1], (lo, hi))
    else:
        raise ValueError(f'{path}: no LUT_3D_SIZE or LUT_1D_SIZE')
    _CUBES[path] = out; return out


def cube_table(path):
    kind, a, (lo, hi) = read_cube(path)
    x = np.arange(256, dtype=np.float32) / 255
    if kind == '1d':
        n = len(a); pos = np.clip((x[:, None] - lo) / np.maximum(hi - lo, 1e-6), 0, 1) * (n - 1)
        lut = np.stack([np.interp(pos[:, ch], np.arange(n), a[:, ch]) for ch in range(3)], 1)
        return Table('1d', np.clip(lut, 0, 1).astype(np.float32).reshape(1, 256, 3))
    n = a.shape[0]
    if np.any(lo != 0) or np.any(hi != 1) or 256 * n >= 32767:  # unusual domain / huge cube: resample on our own grid
        def fn(v):
            p = np.clip((v - lo) / np.maximum(hi - lo, 1e-6), 0, 1) * (n - 1); i0 = np.minimum(np.floor(p).astype(int), n - 2); f = p - i0
            out = 0
            for dr in (0, 1):
                for dg in (0, 1):
                    for db in (0, 1):
                        w = (f[..., 0] if dr else 1 - f[..., 0]) * (f[..., 1] if dg else 1 - f[..., 1]) * (f[..., 2] if db else 1 - f[..., 2])
                        out = out + w[..., None] * a[i0[..., 2] + db, i0[..., 1] + dg, i0[..., 0] + dr]
            return out
        return Table.build(fn)
    bb = x * (n - 1); b0 = np.minimum(np.floor(bb).astype(int), n - 2); fb = (bb - b0)[:, None, None, None]
    tab = a[b0] * (1 - fb) + a[b0 + 1] * fb                    # (256, n[g], n[r], 3): exact blue, grid red/green
    return Table('3d', np.ascontiguousarray(np.clip(tab, 0, 1).reshape(256 * n, n, 3).astype(np.float32)), n)


def write_cube(table, path, size=33):
    """Export a compiled 3-D/1-D table as a .cube (e.g. for ffmpeg's lut3d on frames that skip Python)."""
    g = np.linspace(0, 1, size, dtype=np.float32)
    B, G, R = np.meshgrid(g, g, g, indexing='ij'); rgb = np.stack([R, G, B], -1).reshape(-1, 3)
    if table.kind == 'mat': out = rgb @ table.data.T
    elif table.kind == '1d':
        out = np.stack([np.interp(rgb[:, ch], np.arange(256) / 255, table.data[0, :, ch]) for ch in range(3)], 1)
    else:
        n = table.n; u8 = np.clip(np.round(rgb * 255), 0, 255).astype(np.float32)
        mx = (u8[:, 0] * (n - 1) / 255).astype(np.float32).reshape(size * size, size)
        my = (u8[:, 1] * (n - 1) / 255 + u8[:, 2] * n).astype(np.float32).reshape(size * size, size)
        out = cv2.remap(table.data, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).reshape(-1, 3)
    with open(path, 'w') as f:
        f.write(f'LUT_3D_SIZE {size}\n'); f.write('\n'.join(f'{a:.5f} {b:.5f} {c_:.5f}' for a, b, c_ in np.clip(out, 0, 1))); f.write('\n')
    return path


# ---------- curves ----------
def parse_points(s):
    """'0,0 0.25,0.2 0.75,0.8 1,1' (0-1 or 0-255) -> sorted (xs, ys) in 0-1, or None for empty/identity."""
    if s in (None, ''): return None
    pts = []
    for tok in str(s).replace(';', ' ').split():
        try: a, b = tok.split(','); pts.append((float(a), float(b)))
        except ValueError: continue
    if len(pts) < 2: return None
    if max(max(p) for p in pts) > 1.5: pts = [(a / 255, b / 255) for a, b in pts]
    pts = sorted({round(a, 4): (a, b) for a, b in pts}.values())
    xs, ys = np.float32([p[0] for p in pts]), np.float32([p[1] for p in pts])
    return np.clip(xs, 0, 1), np.clip(ys, 0, 1)


def pchip(xs, ys, x):
    """Monotone cubic (Fritsch-Carlson) through the points: smooth like a curves panel, never overshoots."""
    n = len(xs); h = np.diff(xs); h = np.where(h <= 0, 1e-6, h); dl = np.diff(ys) / h
    m = np.zeros(n, np.float32)
    if n == 2: m[:] = dl[0]
    else:
        m[0], m[-1] = dl[0], dl[-1]
        for k in range(1, n - 1):
            if dl[k - 1] * dl[k] <= 0: m[k] = 0
            else:
                w1, w2 = 2 * h[k] + h[k - 1], h[k] + 2 * h[k - 1]; m[k] = (w1 + w2) / (w1 / dl[k - 1] + w2 / dl[k])
    x = np.clip(x, xs[0], xs[-1]); k = np.clip(np.searchsorted(xs, x) - 1, 0, n - 2)
    t = (x - xs[k]) / h[k]; t2, t3 = t * t, t * t * t
    return ((2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * h[k] * m[k] + (-2 * t3 + 3 * t2) * ys[k + 1] + (t3 - t2) * h[k] * m[k + 1])


def curve_fn(e):
    cs = {k: parse_points(e.o.get(k, d)) for k, d in (('master', '0,0 0.25,0.21 0.75,0.8 1,1'), ('red', ''), ('green', ''), ('blue', ''))}
    def f(x):
        x = np.clip(x, 0, 1).copy()
        if cs['master'] is not None: x = pchip(*cs['master'], x)
        for ch, k in enumerate(('red', 'green', 'blue')):
            if cs[k] is not None: x[..., ch] = pchip(*cs[k], x[..., ch])
        return np.clip(x, 0, 1)
    return f


# ---------- colour filters ----------
def run_colour(c, e, build):
    compiled(e, build).apply(c, strength(c, e))


def adjust_fn(e, prefix=''):
    """The Basic panel: exposure, contrast, highlights, shadows, whites, blacks, temperature, tint, saturation, vibrance."""
    g = lambda k, d=0.0: num(e, prefix + k, d)
    p = dict(stops=g('exposure'), contrast=g('contrast'), highlights=g('highlights'), shadows=g('shadows'), whites=g('whites'), blacks=g('blacks'))
    t, m, s, v = g('temperature'), g('tint'), g('saturation', 1.0), g('vibrance')
    def f(x):
        x = white_balance(x, t, m); x = tone(x, **p)
        return saturate(x, s, v) if (s != 1 or v) else x
    return f


@effect('adjust', 'basic colour correction in one pass: exposure, contrast, highlights, shadows, whites, blacks, temperature, tint, saturation, vibrance')
def fx_adjust(c, e):
    run_colour(c, e, lambda: Table.build(protect(adjust_fn(e), num(e, 'protect_skin', 0))))


@effect('exposure', 'brighten or darken in stops, with a soft highlight roll-off')
def fx_exposure(c, e):
    st, soft = num(e, 'stops', 0.5), flag(e, 'soft_clip', True)
    run_colour(c, e, lambda: Table.build(lambda x: tone(x, stops=st, soft_clip=soft), separable=True))


@effect('contrast', 'an S-curve around a pivot: more punch (or flatter, negative)')
def fx_contrast(c, e):
    a, p = num(e, 'amount', 0.25), num(e, 'pivot', 0.5)
    run_colour(c, e, lambda: Table.build(lambda x: tone(x, contrast=a, pivot=p), separable=True))


@effect('saturation', 'saturation and vibrance (vibrance lifts muted colours and spares skin)')
def fx_saturation(c, e):
    s, v, ps = num(e, 'saturation', 1.2), num(e, 'vibrance', 0.0), num(e, 'protect_skin', 0.0)
    def build():
        if not v and ps <= 0:                                   # plain saturation is a matrix: in place, no tables
            L = np.tile(LUMA, (3, 1)); return Table.build(None, matrix=L + (np.eye(3, dtype=np.float32) - L) * s)
        return Table.build(protect(lambda x: saturate(x, s, v), ps))
    run_colour(c, e, build)


@effect('white-balance', 'temperature (cool / warm) and tint (green / magenta)')
def fx_white_balance(c, e):
    t, m, ps = num(e, 'temperature', 20), num(e, 'tint', 0), num(e, 'protect_skin', 0.0)
    run_colour(c, e, lambda: Table.build(protect(lambda x: white_balance(x, t, m), ps), separable=ps <= 0))


@effect('curves', 'tone curves: master and per-channel points, smooth monotone interpolation')
def fx_curves(c, e):
    run_colour(c, e, lambda: Table.build(curve_fn(e), separable=True))


@effect('lut', 'apply a .cube colour LUT (3-D trilinear or 1-D)')
def fx_lut(c, e):
    path = e.o.get('file', '')
    if not path or not os.path.exists(str(path)): return
    tab = compiled(e, lambda: cube_table(path))
    tab.apply(c, strength(c, e) * num(e, 'intensity', 1.0))


@effect('black-white', 'black and white with a channel mixer, contrast and optional toning (sepia, selenium...)')
def fx_black_white(c, e):
    mix = (num(e, 'red', 0.30), num(e, 'green', 0.59), num(e, 'blue', 0.11)); con = num(e, 'contrast', 0.15)
    tc = e.o.get('tone', ''); ta = num(e, 'tone_amount', 0.35)
    def build():
        if not con and not tc: return Table.build(None, matrix=np.tile(np.float32(mix), (3, 1)))
        return Table.build(lambda x: bw(x, mix, con, colour(tc, (0, 0, 0)) if tc else None, ta * F.alpha(tc, 1.0) if tc else ta))   # alpha = toning strength
    run_colour(c, e, build)


@effect('split-tone', 'tint the shadows and the highlights with two colours (teal / orange by default)')
def fx_split_tone(c, e):
    sc, hc = F.rgb(e.o.get('shadows'), (31, 111, 120)), F.rgb(e.o.get('highlights'), (240, 163, 94))
    bal, amt, ps = num(e, 'balance', 0.0), num(e, 'amount', 0.4), num(e, 'protect_skin', 0.4)
    run_colour(c, e, lambda: Table.build(protect(lambda x: split_tone(x, sc, hc, bal, amt), ps)))


# film looks: colour function + grain + vignette, all tuned on talking-head footage
LOOKS = {
    'teal-orange': dict(desc='blockbuster: teal shadows, warm highlights, punchy', grain=0.12, vignette=0.25,
                        fn=lambda x: saturate(split_tone(tone(x, contrast=0.24, highlights=-0.15), (0, 112, 128), (255, 150, 70), 0.0, 0.9), 1.06, 0.12)),
    'warm-film': dict(desc='warm, soft, lifted blacks, like a print stock', grain=0.32, vignette=0.2,
                      fn=lambda x: saturate(split_tone(tone(white_balance(x, 22, 4), contrast=0.12, fade=0.045, highlights=-0.25), (70, 110, 80), (255, 190, 130), 0.1, 0.3), 0.9, 0.08)),
    'faded': dict(desc='matte: lifted blacks, gentle colour, cool shadows', grain=0.2, vignette=0.12,
                  fn=lambda x: saturate(split_tone(tone(x, contrast=-0.08, fade=0.09), (60, 90, 130), (235, 205, 170), 0.0, 0.3), 0.78)),
    'cool-chrome': dict(desc='crisp and cool, deep saturated colours', grain=0.1, vignette=0.18,
                        fn=lambda x: chrome(saturate(tone(white_balance(x, -14, -3), contrast=0.26, blacks=-0.2), 0.9, 0.1), 0.5)),
    'noir': dict(desc='high-contrast black and white with a heavy vignette', grain=0.4, vignette=0.45,
                 fn=lambda x: bw(x, (0.36, 0.56, 0.08), 0.45)),
}


@effect('film-look', 'a finished film look in one clip: colour, grain and vignette (teal-orange, warm-film, faded, cool-chrome, noir)')
def fx_film_look(c, e):
    look = LOOKS.get(str(e.o.get('look', 'teal-orange')), LOOKS['teal-orange']); k = strength(c, e)
    ps = num(e, 'protect_skin', 0.5 if e.o.get('look', 'teal-orange') != 'noir' else 0)
    compiled(e, lambda: Table.build(protect(look['fn'], ps))).apply(c, k)
    v = num(e, 'vignette', look['vignette']) * k
    if v > 0.005: vignette(c, e, v, 0.8, 0.0, 0.55, (0, 0, 0))
    g = num(e, 'grain', look['grain']) * k
    if g > 0.005: grain(c, e, g, 1.3, 0.15)


# ---------- spatial filters ----------
_VIG = {}
def vig_weight(W, H, size, roundness, feather, cx=0.5, cy=0.5):
    """1 at the centre, 0 at the corners: an ellipse that blends from the frame's aspect (roundness 0) to a circle (1)."""
    k = (W, H, round(size, 3), round(roundness, 3), round(feather, 3), round(cx, 3), round(cy, 3))
    if k not in _VIG:
        if len(_VIG) > 24: _VIG.clear()
        q = 4; w, h = max(8, W // q), max(8, H // q)
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32); xx = (xx + 0.5) / w - cx; yy = (yy + 0.5) / h - cy
        sy = 1.0 + (H / W - 1.0) * clamp(roundness)                         # roundness 1: circular in pixels
        d = np.sqrt((xx * 2) ** 2 + (yy * 2 * sy) ** 2) / max(size, 0.05)
        wgt = 1 - smoothstep(1 - feather, 1 + feather * 0.6, d)
        _VIG[k] = cv2.resize(wgt.astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR)
    return _VIG[k]


def vignette(c, e, amount, size=0.75, roundness=0.0, feather=0.5, col=(0, 0, 0), center=(0.5, 0.5)):
    """Darken (or, with a light colour, lighten) toward the edges: out = mix(colour, img, 1 - amount*(1-weight))."""
    if amount <= 0: return
    img = frame(c); H, W = img.shape[:2]
    wv = vig_weight(W, H, size, roundness, feather, *center)
    a = buf('va', (H, W)); cv2.addWeighted(wv, amount, wv, 0, 1 - amount, dst=a)    # a = 1 - amount + amount*w
    if not any(col):
        np.multiply(img, cv2.merge([a, a, a], dst=buf('v3', (H, W, 3))), out=img); return
    colimg = buf('vc', (H, W, 3))
    if e.state.get('vcol') != tuple(col): colimg[:] = np.float32(col) / 255; e.state['vcol'] = tuple(col)
    b = buf('vb', (H, W)); cv2.subtract(1.0, a, dst=b)
    cv2.blendLinear(img, colimg, a, b, dst=img)


@effect('vignette', 'darken (or lighten) the edges of the frame; can follow the face')
def fx_vignette(c, e):
    k = strength(c, e); amt = num(e, 'amount', 0.35)
    col = F.rgb(e.o.get('color'), (0, 0, 0)) if e.o.get('color') else (0, 0, 0)
    if amt < 0: amt, col = -amt, (255, 255, 255)
    if not F.opaque(col): amt *= F.alpha_of(col) / 255                          # see-through colour = a lighter vignette
    center = (0.5, 0.5)
    if str(e.o.get('center', 'frame')) == 'face' and getattr(c, 'fx', None) is not None:
        center = (round(c.fx / c.W * 40) / 40, round((c.fy + c.fw * 0.6) / c.H * 40) / 40)   # quantised: masks stay cached
    vignette(c, e, amt * k, num(e, 'size', 0.75), num(e, 'roundness', 0.0), num(e, 'feather', 0.5), col, center)


def grain(c, e, amount, size=1.2, chroma_amt=0.0, seed=0, animated=True):
    """Film grain: a cached noise texture at grain size, a random window per frame (seeded by the frame number, so
    renders are repeatable), stronger in the mid-tones like real film."""
    img = frame(c); H, W = img.shape[:2]; u = W / 1080
    key = ('grain', W, H, round(size, 2), int(seed))
    if key not in _B:
        P = 64; rng = np.random.default_rng(1234 + int(seed)); s = max(0.5, size * u)
        sw, sh = int((W + 2 * P) / s) + 2, int((H + 2 * P) / s) + 2
        n = rng.standard_normal((sh, sw)).astype(np.float32)
        n = cv2.resize(n, (W + 2 * P, H + 2 * P), interpolation=cv2.INTER_CUBIC)
        n *= np.float32(1 / max(1e-3, float(n.std())))
        _B[key] = n
    tex = _B[key]; P = (tex.shape[0] - H) // 2
    fi = int(getattr(c, 'frame', round(c.t * getattr(c, 'fps', 30)))) if animated else 0
    r = np.random.default_rng(fi * 7919 + int(seed)); offs = r.integers(0, 2 * P, size=(3, 2))
    l = buf('gl', (H, W)); cv2.cvtColor(img, cv2.COLOR_RGB2GRAY, dst=l)
    resp = buf('gr', (H, W)); cv2.subtract(1.0, l, dst=resp); cv2.multiply(resp, l, dst=resp)
    cv2.addWeighted(resp, 2.4 * 0.08 * amount, resp, 0, 0.35 * 0.08 * amount, dst=resp)   # midtone-weighted amplitude
    chans = []
    for j in range(3):
        oy, ox = offs[0] if (j == 0 or chroma_amt <= 0) else offs[j]
        n = tex[oy:oy + H, ox:ox + W]
        if chroma_amt > 0 and j:                                     # colour grain: blend mono with per-channel noise
            n = cv2.addWeighted(tex[offs[0][0]:offs[0][0] + H, offs[0][1]:offs[0][1] + W], 1 - chroma_amt, n, chroma_amt, 0, dst=buf(f'gc{j}', (H, W)))
        ch = buf(f'g{j}', (H, W)); cv2.multiply(n, resp, dst=ch); chans.append(ch)
        if chroma_amt <= 0: chans = [ch, ch, ch]; break
    g3 = buf('g3', (H, W, 3)); cv2.merge(chans, dst=g3); cv2.add(img, g3, dst=img)


@effect('grain', 'film grain: mono or colour, sized and seeded, stronger in the mid-tones')
def fx_grain(c, e):
    k = strength(c, e)
    grain(c, e, num(e, 'amount', 0.35) * k, num(e, 'size', 1.2), num(e, 'chroma', 0.0), int(num(e, 'seed', 0)), flag(e, 'animated', True))


@effect('sharpen', 'unsharp mask on the brightness only (no colour fringes)')
def fx_sharpen(c, e):
    amt = num(e, 'amount', 0.6) * strength(c, e)
    if amt <= 0.005: return
    img = frame(c); H, W = img.shape[:2]; r = max(0.4, num(e, 'radius', 1.2) * W / 1080)
    l, bl = buf('sl', (H, W)), buf('sb', (H, W))
    cv2.cvtColor(img, cv2.COLOR_RGB2GRAY, dst=l); cv2.GaussianBlur(l, (0, 0), r, dst=bl)
    cv2.subtract(l, bl, dst=bl)                                       # detail
    th = num(e, 'threshold', 0.0)
    if th > 0:                                                        # leave flat areas (skin, sky) alone
        mag = cv2.absdiff(bl, 0.0); cv2.multiply(bl, np.clip(mag / th, 0, 1), dst=bl)
    cv2.multiply(bl, amt, dst=bl)
    d3 = buf('s3', (H, W, 3)); cv2.merge([bl, bl, bl], dst=d3); cv2.add(img, d3, dst=img)


def blurred(img, sigma):
    """Gaussian blur of a full frame; large radii run on a downscaled copy (same look, a fraction of the cost)."""
    H, W = img.shape[:2]; out = buf('bo', (H, W, 3))
    if sigma < 3:
        cv2.GaussianBlur(img, (0, 0), sigma, dst=out); return out
    f = min(16, sigma / 1.6); w, h = max(4, int(W / f)), max(4, int(H / f))
    small = cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA)
    small = cv2.GaussianBlur(small, (0, 0), sigma * w / W)
    cv2.resize(small, (W, H), dst=out, interpolation=cv2.INTER_LINEAR); return out


_TILT = {}
def tilt_weight(W, H, focus, band, feather, angle=0.0):
    """1 where the picture stays sharp (a band across the frame), easing to 0."""
    k = (W, H, round(focus, 3), round(band, 3), round(feather, 3), round(angle, 1))
    if k not in _TILT:
        if len(_TILT) > 16: _TILT.clear()
        q = 4; w, h = W // q, H // q; yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        a = math.radians(angle); d = ((yy + 0.5) / h - focus) * math.cos(a) - ((xx + 0.5) / w - 0.5) * math.sin(a) * W / H
        wt = 1 - smoothstep(band / 2, band / 2 + max(0.02, feather), np.abs(d))
        _TILT[k] = cv2.resize(wt.astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR)
    return _TILT[k]


@effect('blur', 'blur the frame: gaussian, tilt-shift (a sharp band), or background (portrait mode, you stay sharp)')
def fx_blur(c, e):
    k = strength(c, e); mode = str(e.o.get('mode', 'gaussian'))
    if k <= 0.004: return
    img = frame(c); H, W = img.shape[:2]
    bl = blurred(img, max(0.5, num(e, 'radius', 12) * W / 1080))
    if mode == 'tilt':
        wt = tilt_weight(W, H, num(e, 'focus', 0.45), num(e, 'band', 0.22), num(e, 'feather', 0.18), num(e, 'angle', 0))
    elif mode == 'background' and getattr(c, 'm', None) is not None:
        wt = c.m
    else:
        cv2.addWeighted(img, 1 - k, bl, k, 0, dst=img); return
    a = buf('ba', (H, W)); cv2.addWeighted(wt, k, wt, 0, 1 - k, dst=a)      # sharp weight: 1 - k*(1 - wt)
    b = buf('bb', (H, W)); cv2.subtract(1.0, a, dst=b)
    cv2.blendLinear(img, bl, a, b, dst=img)

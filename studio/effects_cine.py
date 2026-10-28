"""Cinematic transitions and camera moves. Registered into the effect library on import (studio.effects_pro imports it).

Nothing here ever shows a frame edge, a divider or a hard line: every move goes through `cam_matrix`, a virtual
camera that zooms just enough to keep the frame covered, and every mask is soft.

Transitions (put the clip across a cut; `at` = the cut time in the edited video, default the middle)
  blur-dissolve  the shot melts out of focus (lens bokeh) into the next one, which pulls back into focus   amount
  dip            dip to black / white / any colour: shadows (or highlights) go first, so it reads like exposure
                 color, hold (s of solid colour on the cut)
  luma-fade      the next shot appears through the brightest parts of the frame first (or darkest: invert)   soft, invert
  rgb-split      chromatic split: the colour channels tear apart and smear into the cut (use sparingly)   amount, jitter
  film-burn      a film burn blooms from an edge, white-hot on the cut, and burns away over the next shot
                 style=warm|red|gold|cool|magenta, origin=auto|left|right|top|bottom|center, amount, seed
  warp-zoom      lens bulge: the centre swells like a fisheye as it zooms through the cut   amount, warp, target
  shake-cut      impact: a small push before the cut, the next shot lands with a decaying camera jolt   amount, rotation
Camera / time
  speed-ramp     the footage slows, then rushes into the cut (real frame blending) and eases out the other side;
                 renders first in the camera lane   amount, zoom
  punch-in       a fast zoom on the face or a point that overshoots and settles (spring), with motion blur
  handheld       subtle handheld drift: slow, organic float with a touch of rotation
  pan            slow pan / tilt across the shot (stills, B-roll, wide shots)   dir, zoom, amount
  ken-burns      slow push (or pull) with a gentle drift toward the face or a point: for stills and B-roll
"""
import math, random

import cv2
import numpy as np

from .common import fx
from .filters import buf, frame, num, flag
from .motion import _at, ab, txt, col
from .effects_pro import _zoomed, _zphase, ease_in

F = fx()
effect, clamp, ease_out, ease_inout = F.effect, F.clamp, F.ease_out, F.ease_inout
F.RETIME_FX = ('speed-ramp',)            # effects that replace the source frame: rendered first in their lane


# ---------- easing ----------
def spring(x, overshoot=0.15):
    """Damped spring step response: 0 at x=0, first peak (1 + overshoot) at x=1, settles to 1 by x~2.5."""
    if x <= 0: return 0.0
    if overshoot < 0.005:                                              # critically damped: no overshoot
        w = 5.8; return 1 - (1 + w * x) * math.exp(-w * x)
    lo = math.log(min(overshoot, 0.9)); z = -lo / math.sqrt(math.pi ** 2 + lo * lo)
    w = math.pi / math.sqrt(1 - z * z)                                  # damped frequency = pi: peak at x = 1
    return 1 - math.exp(-z * w * x) * (math.cos(math.pi * x) + z * w / math.pi * math.sin(math.pi * x))


def ease_slow(x):
    """Slow camera moves: mostly linear (the move never stalls) with soft starts and stops."""
    x = clamp(x); return 0.4 * x + 0.6 * x * x * (3 - 2 * x)


def smoothstep(x):
    x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)


def smooth_noise(t, seed, f):
    """Smooth organic signal in -1..1: incommensurate sines with seeded phases (no repeats you can see)."""
    r = random.Random(seed)
    parts = ((1.0, 0.42), (1.73, 0.27), (2.91, 0.18), (4.37, 0.13))
    return sum(math.sin(t * f * 2 * math.pi * m + r.uniform(0, 6.283)) * w for m, w in parts)


# ---------- virtual camera ----------
def cam_matrix(W, H, s=1.0, cx=None, cy=None, rot=0.0, dx=0.0, dy=0.0, cover=None):
    """2x3 forward map of a camera that never shows the frame edge: rotate about the frame centre (scaled just enough
    to keep the frame covered), shift by (dx, dy), then frame a window 1/s the size centred on (cx, cy) (clamped
    inside). cover = (rot, dx, dy) bounds used for the cover scale (default: this frame's values) so the scale does
    not pump with every wobble."""
    s = max(1.0, float(s)); cx = W / 2 if cx is None else cx; cy = H / 2 if cy is None else cy
    hw, hh = W / 2 * (1 - 1 / s), H / 2 * (1 - 1 / s)
    cx = clamp(cx, W / 2 - hw, W / 2 + hw); cy = clamp(cy, H / 2 - hh, H / 2 + hh)
    rr, mx, my = cover if cover is not None else (rot, dx, dy)
    th = math.radians(min(45.0, max(abs(rr), abs(rot))))
    sc = (math.cos(th) + max(W / H, H / W) * math.sin(th)) * (1 + 2 * max(abs(mx), abs(dx)) / W + 2 * max(abs(my), abs(dy)) / H)
    R = np.vstack([cv2.getRotationMatrix2D((W / 2, H / 2), rot, sc), [0, 0, 1]])
    T = np.array([[1, 0, dx], [0, 1, dy], [0, 0, 1]], np.float64)
    Z = np.array([[s, 0, W / 2 - s * cx], [0, s, H / 2 - s * cy], [0, 0, 1]], np.float64)
    return (Z @ T @ R)[:2]


def anchor_window(W, H, s, px, py):
    """Window centre that keeps the point (px, py) where it is on screen while zooming by s."""
    s = max(1.0, s); return px + (W / 2 - px) / s, py + (H / 2 - py) / s


_PTS = None


def cam_apply(c, mats, interp=cv2.INTER_LINEAR):
    """Warp the frame by mats[0]; extra matrices are earlier shutter positions averaged in (motion blur).
    The matte and the face follow the current matrix, like a real camera move."""
    W, H = c.W, c.H; img = frame(c); out = buf('cam_o', (H, W, 3))
    if len(mats) == 1:
        cv2.warpAffine(img, mats[0], (W, H), dst=out, flags=interp, borderMode=cv2.BORDER_REFLECT_101)
    else:
        tmp = buf('cam_t', (H, W, 3)); out.fill(0)
        for M in mats:
            cv2.warpAffine(img, M, (W, H), dst=tmp, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101); out += tmp
        out *= np.float32(1 / len(mats))
    np.copyto(img, out)
    M = mats[0]
    if getattr(c, 'm', None) is not None: c.m = cv2.warpAffine(c.m, M, (W, H), flags=cv2.INTER_LINEAR)
    c.fx, c.fy = M[0, 0] * c.fx + M[0, 1] * c.fy + M[0, 2], M[1, 0] * c.fx + M[1, 1] * c.fy + M[1, 2]
    c.fw *= math.hypot(M[0, 0], M[0, 1])


def cam_move(c, pf, blur=1.0, interp=cv2.INTER_LINEAR, max_samples=7):
    """Apply a camera path pf(lt) -> dict(s, cx, cy, rot, dx, dy, cover). Motion blur = a 180-degree shutter: the frame
    is averaged over the camera positions of the last half frame, with as many samples as the move needs."""
    W, H = c.W, c.H; M0 = cam_matrix(W, H, **pf(c.lt)); mats = [M0]
    if blur > 0:
        dt = 0.5 / getattr(c, 'fps', 30) * blur; M1 = cam_matrix(W, H, **pf(c.lt - dt))
        pts = np.float64([[0, W, 0, W, W / 2], [0, 0, H, H, H / 2], [1, 1, 1, 1, 1]])
        disp = float(np.abs(M0 @ pts - M1 @ pts).max()) * 1080 / W     # pixels of travel at 1080 wide
        n = int(clamp(disp / 3.0, 0, max_samples - 1)) + 1
        if n > 1: mats = [M0] + [cam_matrix(W, H, **pf(c.lt - dt * k / (n - 1))) for k in range(1, n)]
    if len(mats) == 1 and np.allclose(M0, [[1, 0, 0], [0, 1, 0]], atol=1e-4): return
    cam_apply(c, mats, interp)


def target_point(c, e, default='face'):
    """(x, y) the move is aimed at: the face (when one is tracked), the centre, or the x/y point."""
    tg = txt(e, 'target', default)
    if tg == 'point': return num(e, 'x', 0.5) * c.W, num(e, 'y', 0.5) * c.H
    if tg == 'face' and c.fw > c.W * 0.06: return c.fx, c.fy
    return c.W / 2, c.H / 2


def anchor(c, e, default='face'):
    """The target fixed at the clip's first frame (the render warms every chunk up on that frame, so all chunks agree):
    the camera does not chase tracking jitter."""
    if 'anchor' not in e.state: e.state['anchor'] = target_point(c, e, default)
    return e.state['anchor']


# ---------- low-res helpers ----------
def _q(W): return max(1, int(round(W / 270)))              # work size for soft maths: ~270 px wide


def _disc(r):
    """Anti-aliased disc kernel (lens bokeh), normalised."""
    n = int(math.ceil(r)) + 1; yy, xx = np.mgrid[-n:n + 1, -n:n + 1].astype(np.float32)
    k = np.clip(r + 0.5 - np.sqrt(xx * xx + yy * yy), 0, 1); return k / k.sum()


def defocus(img, r):
    """Lens defocus of radius r (pixels at this size): a bokeh disc in squared light at ~1/4 size, so highlights bloom
    into soft discs like a real lens; crossfades from the sharp frame while the radius is small."""
    if r < 0.5: return img
    H, W = img.shape[:2]; q = _q(W); w, h = max(8, W // q), max(8, H // q)
    sm = cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA); sm = cv2.multiply(sm, sm)
    sm = cv2.filter2D(sm, -1, _disc(max(0.6, r / q)), borderType=cv2.BORDER_REFLECT_101)
    cv2.sqrt(np.maximum(sm, 0, out=sm), dst=sm)
    up = buf('dfc_up', (H, W, 3)); cv2.resize(sm, (W, H), dst=up, interpolation=cv2.INTER_LINEAR)
    wgt = clamp((r - 0.5) / (1.5 * q))
    if wgt >= 0.999: return up
    out = buf('dfc_o', (H, W, 3)); cv2.addWeighted(img, 1 - wgt, up, wgt, 0, dst=out); return out


# ---------- transitions ----------
@effect('blur-dissolve', 'defocus dissolve: the shot melts out of focus into the next one, which pulls back into focus')
def fx_blur_dissolve(c, e):
    p, A, B = ab(c, e); H, W = A.shape[:2]
    q = ease_inout((p - 0.12) / 0.76)                                  # the swap happens while it is out of focus
    r = num(e, 'amount', 1.0) * 0.032 * W * math.sin(math.pi * p) ** 1.3
    mix = buf('bd_m', A.shape); cv2.addWeighted(A, 1 - q, B, q, 0, dst=mix)
    np.copyto(frame(c), defocus(mix, r))


@effect('dip', 'dip to black, white or a colour: the darks (or the highlights) go first, like closing the exposure')
def fx_dip(c, e):
    at = _at(e); hh = max(0.0, num(e, 'hold', 0.0)) / 2
    a0, a1 = max(1e-3, at - hh), max(1e-3, e.d - at - hh)
    if c.lt < at - hh: k = ease_inout(c.lt / a0)
    elif c.lt <= at + hh: k = 1.0
    else: k = 1 - ease_inout((c.lt - at - hh) / a1)
    dc = col(e, 'color', (0, 0, 0)); k *= F.alpha_of(dc) / 255                      # alpha = how deep the dip goes
    if k <= 0.002: return
    img = frame(c); cc = np.float32(dc) / 255; H, W = img.shape[:2]
    lum = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
    if float(cc.mean()) > 0.5:                                         # to white: over-exposes, highlights clip first
        w = cv2.addWeighted(lum, 0.45 * k, lum, 0, 0.95 * k)
        img *= np.float32(1 + 0.8 * k); np.minimum(img, 1, out=img)
    else:                                                              # to black: shadows sink first
        w = cv2.addWeighted(lum, -0.45 * k, lum, 0, 1.4 * k)
    cv2.min(w, 1.0, dst=w); cv2.max(w, 0.0, dst=w)
    fill = buf('dip_c', (H, W, 3)); fill[:] = cc
    np.copyto(img, cv2.blendLinear(fill, img, w, cv2.subtract(1.0, w)))


@effect('luma-fade', 'luma fade: the next shot appears through the brightest parts of the frame first (or the darkest)')
def fx_luma_fade(c, e):
    p, A, B = ab(c, e); H, W = A.shape[:2]; q = _q(W); soft = max(0.04, num(e, 'soft', 0.35))
    g = cv2.cvtColor(cv2.resize(A, (W // q, H // q), interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2GRAY)
    g = cv2.equalizeHist(np.clip(g * 255, 0, 255).astype(np.uint8)).astype(np.float32) / 255   # even spread over time
    g = cv2.GaussianBlur(g, (0, 0), max(1.0, W / q * 0.02))
    if flag(e, 'invert', False): g = 1 - g
    thr = 1 + soft - (1 + 2 * soft) * ease_inout(p)
    m = cv2.resize(smoothstep((g - thr) / soft + 0.5).astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR)
    np.copyto(frame(c), cv2.blendLinear(np.ascontiguousarray(B), np.ascontiguousarray(A), m, cv2.subtract(1.0, m)))


@effect('rgb-split', 'chromatic split: the colour channels tear apart and smear through the cut (use sparingly)')
def fx_rgb_split(c, e):
    p, side = _zphase(c, e)
    if p < 0.01: return
    W, H = c.W, c.H; u = W / 1080; amt = num(e, 'amount', 1.0)
    fi = int(getattr(c, 'frame', round(c.t * 30))); rng = np.random.default_rng(fi * 7919 + 3)
    jit = (0.7 + 0.6 * rng.random()) if flag(e, 'jitter', True) else 1.0
    sh = 34 * u * amt * p * jit; vy = (rng.random() - 0.5) * 6 * u * amt * p if flag(e, 'jitter', True) else 0.0
    px, py = target_point(c, e, 'center'); s = 1 + 0.05 * amt * p
    cx, cy = anchor_window(W, H, s, px, py)
    img = frame(c); chans = cv2.split(img); out = []
    for j, ch in enumerate(chans):
        d = (sh, vy) if j == 0 else (-sh, -vy) if j == 2 else (0.0, 0.0)
        M = cam_matrix(W, H, s * (1 + 0.012 * amt * p * (1 - j)), cx, cy, 0, d[0], d[1], cover=(0, sh, abs(vy)))
        o = cv2.warpAffine(ch, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
        k = int(sh * 0.7) | 1
        if j != 1 and k > 2: o = cv2.blur(o, (k, 1))                   # the torn channels smear sideways
        out.append(o)
    cv2.merge(out, dst=img)
    if side > 0 and p > 0.6: img *= np.float32(1 + 0.12 * (p - 0.6) / 0.4)   # a touch of flash as the new shot lands


BURNS = {'warm': [(0.0, (0.35, 0.02, 0.0)), (0.3, (0.95, 0.22, 0.02)), (0.6, (1.0, 0.62, 0.18)), (0.85, (1.0, 0.9, 0.62)), (1.0, (1.0, 0.98, 0.92))],
         'red': [(0.0, (0.3, 0.0, 0.02)), (0.35, (0.9, 0.08, 0.05)), (0.7, (1.0, 0.45, 0.25)), (1.0, (1.0, 0.92, 0.85))],
         'gold': [(0.0, (0.3, 0.12, 0.0)), (0.35, (0.95, 0.55, 0.1)), (0.7, (1.0, 0.85, 0.45)), (1.0, (1.0, 0.98, 0.9))],
         'cool': [(0.0, (0.0, 0.05, 0.3)), (0.35, (0.1, 0.4, 0.95)), (0.7, (0.5, 0.85, 1.0)), (1.0, (0.92, 0.98, 1.0))],
         'magenta': [(0.0, (0.25, 0.0, 0.2)), (0.35, (0.9, 0.1, 0.55)), (0.7, (1.0, 0.55, 0.65)), (1.0, (1.0, 0.94, 0.95))]}
ORIGINS = {'left': (-0.1, 0.35), 'right': (1.1, 0.4), 'top': (0.55, -0.08), 'bottom': (0.45, 1.08), 'center': (0.5, 0.45),
           'top-left': (-0.05, 0.05), 'top-right': (1.05, 0.08), 'bottom-left': (-0.05, 0.92), 'bottom-right': (1.05, 0.95)}


def _fbm(h, w, seed, scales=(0.5, 0.25, 0.12)):
    """Smooth value noise in 0..1 (sum of blurred random fields)."""
    rng = np.random.default_rng(seed); acc = np.zeros((h, w), np.float32); tot = 0.0
    for j, sc in enumerate(scales):
        n = rng.random((h, w), dtype=np.float32); sig = max(1.0, sc * min(h, w) * 0.5)
        n = cv2.GaussianBlur(n, (0, 0), sig); n = (n - n.min()) / max(1e-6, float(n.max() - n.min()))
        acc += n * (0.5 ** j); tot += 0.5 ** j
    return acc / tot


@effect('film-burn', 'film burn: a white-hot burn blooms from the edge of the frame over the cut and burns away')
def fx_film_burn(c, e):
    at = _at(e); W, H = c.W, c.H; amt = num(e, 'amount', 1.0)
    sig = max(0.06, (at if c.lt < at else e.d - at) * 0.62)
    g = math.exp(-((c.lt - at) / sig) ** 2) * clamp(c.lt / 0.04) * clamp((e.d - c.lt) / 0.04)
    if g * amt < 0.01: return
    q = 8; w, h = max(16, W // q), max(16, H // q); seed = int(num(e, 'seed', 7))
    if 'burn' not in e.state:
        org = txt(e, 'origin', 'auto')
        if org not in ORIGINS: org = random.Random(seed).choice(['left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'])
        ox, oy = ORIGINS[org]; yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        D = np.sqrt(((xx / w - ox) * W / H) ** 2 + (yy / h - oy) ** 2); D /= float(D.max())
        e.state['burn'] = (D, _fbm(h + 24, w + 24, seed), _fbm(h, w, seed + 1, (0.08, 0.04)))
    D, N, N2 = e.state['burn']
    prog = c.lt / max(e.d, 1e-3); M = np.float32([[1, 0, -12 - 10 * math.sin(prog * 2.1)], [0, 1, -12 + 9 * prog]])
    n = cv2.warpAffine(N, M, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)   # the burn creeps
    front = g * 1.42 - 0.12
    shape = front - D - 0.42 * (n - 0.5) - 0.12 * (N2 - 0.5)
    inten = smoothstep(shape / 0.32) * (0.85 + 0.15 * N2)
    heat = np.clip(shape / 0.75, 0, 1) ** 0.8 * inten
    stops = BURNS.get(txt(e, 'style', 'warm'), BURNS['warm']); xs = [s for s, _ in stops]
    L = np.stack([np.interp(heat, xs, [cc[k] for _, cc in stops]) for k in range(3)], -1).astype(np.float32)
    L *= (inten * min(1.0, amt) * (1 + 0.05 * math.sin(c.t * 47)))[..., None]
    Lf = buf('fb_L', (H, W, 3)); cv2.resize(L, (W, H), dst=Lf, interpolation=cv2.INTER_CUBIC); np.clip(Lf, 0, 1, out=Lf)
    img = frame(c); lum = cv2.cvtColor(L, cv2.COLOR_RGB2GRAY)          # the film over-exposes under the burn ...
    gain = cv2.resize(lum * 0.9 + 1, (W, H), interpolation=cv2.INTER_LINEAR)
    img *= gain[..., None]; np.minimum(img, 1, out=img)
    t = buf('fb_t', (H, W, 3)); cv2.multiply(img, Lf, dst=t)
    cv2.add(img, Lf, dst=img); cv2.subtract(img, t, dst=img)          # ... and the burn light is screened on top


def _bulge_maps(c, e, s, k, cx, cy):
    """remap() maps for a barrel bulge of strength k plus a zoom s about (cx, cy): built at 1/4 size and upscaled
    (they are smooth). Points only ever move toward the centre, so the frame edge never shows."""
    W, H = c.W, c.H; q = 4; w, h = W // q + 1, H // q + 1
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32) * q
    dx, dy = xx - cx, yy - cy; R = max(math.hypot(cx, cy), math.hypot(W - cx, cy), math.hypot(cx, H - cy), math.hypot(W - cx, H - cy))
    r2 = (dx * dx + dy * dy) / (R * R); f = (1 - k * (1 - r2)) / s
    mx = cv2.resize(cx + dx * f, (W, H), interpolation=cv2.INTER_LINEAR); my = cv2.resize(cy + dy * f, (W, H), interpolation=cv2.INTER_LINEAR)
    return mx, my


@effect('warp-zoom', 'lens-warp zoom: the centre bulges like a fisheye as the shot zooms through the cut')
def fx_warp_zoom(c, e):
    p, side = _zphase(c, e)
    if p < 0.01: return
    a = num(e, 'amount', 0.5); k = clamp(num(e, 'warp', 0.45) * p, 0, 0.8); s = 1 + a * p
    cx, cy = target_point(c, e, 'center'); W, H = c.W, c.H; img = frame(c)
    samples = [(s, k)] + ([(s * (1 - 0.05 * p), k * 0.9), (s * (1 - 0.1 * p), k * 0.8)] if p > 0.25 else [])
    out = buf('wz_o', (H, W, 3)); tmp = buf('wz_t', (H, W, 3)); out.fill(0)
    for j, (sj, kj) in enumerate(samples):
        mx, my = _bulge_maps(c, e, sj, kj, cx, cy)
        cv2.remap(img, mx, my, cv2.INTER_LINEAR, dst=tmp, borderMode=cv2.BORDER_REFLECT_101); out += tmp
        if j == 0 and getattr(c, 'm', None) is not None: c.m = cv2.remap(c.m, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    out *= np.float32(1 / len(samples)); np.copyto(img, out)
    c.fx, c.fy, c.fw = cx + (c.fx - cx) * s / (1 - k), cy + (c.fy - cy) * s / (1 - k), c.fw * s / (1 - k)


@effect('shake-cut', 'impact cut: a small push before the cut, then the next shot lands with a decaying camera jolt')
def fx_shake_cut(c, e):
    at = _at(e); W, H = c.W, c.H; u = W / 1080; amt = num(e, 'amount', 1.0); rot = num(e, 'rotation', 1.6)
    seed = int(num(e, 'seed', 3)); r = random.Random(seed); ph = [r.uniform(0, 6.283) for _ in range(3)]
    px, py = anchor(c, e, 'face') if c.lt < at else target_point(c, e, 'face')

    def pf(lt):
        t = lt - at
        if t < 0:                                                      # anticipation: a quick push into the cut
            s = 1 + 0.045 * amt * ease_in(lt / max(at, 1e-3)); cx, cy = anchor_window(W, H, s, px, py)
            return dict(s=s, cx=cx, cy=cy)
        dec = math.exp(-t * num(e, 'decay', 9.0)); A = 30 * u * amt * dec; Rr = rot * amt * dec
        s = 1 + 0.07 * amt * math.exp(-t * 14)                         # lands zoomed in and settles
        cx, cy = anchor_window(W, H, s, px, py)
        return dict(s=s, cx=cx, cy=cy, dx=A * math.sin(2 * math.pi * 7.5 * t + ph[0]) * (1 - math.exp(-t * 60)),
                    dy=A * 0.8 * math.sin(2 * math.pi * 9.3 * t + ph[1]) * (1 - math.exp(-t * 60)),
                    rot=Rr * math.sin(2 * math.pi * 6.1 * t + ph[2]), cover=(Rr, A, A * 0.8))
    cam_move(c, pf, blur=num(e, 'blur', 1.0))


# ---------- speed ramp ----------
class _Source:
    """Frames of the edited video at output size, graded like the camera frames; a small cache keeps the few frames a
    ramp blends together. Falls back to the current frame where the video can't be read (tests, single images)."""
    def __init__(self, c):
        self.rd = None; self.cache = {}; self.n = None
        if getattr(c, 'src', None):
            from .common import Frames
            self.rd = Frames(c.src, None); self.n = int(self.rd.cap.get(cv2.CAP_PROP_FRAME_COUNT)) or None

    def put(self, i, rgb_u8):
        if len(self.cache) >= 8: self.cache.pop(min(self.cache))
        self.cache[i] = rgb_u8

    def get(self, c, i):
        if self.rd is None: return None
        i = max(0, min(i, (self.n or i + 1) - 1))
        if i not in self.cache:
            rd = self.rd
            while 0 < i - rd.pos <= 12 and rd.cap.grab(): rd.pos += 1   # short skips: decode forward, a seek costs far more
            rgb = rd.get(i)
            if rgb is None: return None
            if getattr(c, 'grade_at', None): rgb = c.grade_at(i, rgb)
            if (rgb.shape[1], rgb.shape[0]) != (c.W, c.H):
                rgb = cv2.resize(rgb, (c.W, c.H), interpolation=cv2.INTER_CUBIC if c.W > rgb.shape[1] else cv2.INTER_AREA)
            if getattr(c, 'reframe', None): rgb = c.reframe(rgb)          # plan.framing, like the current frame
            if len(self.cache) >= 8: self.cache.pop(min(self.cache))
            self.cache[i] = np.ascontiguousarray(rgb)                  # uint8: blended straight into the float accumulator
        return self.cache[i]


def _ramp(u, a):
    """Speed-ramp time curve on 0..1: g(0)=0, g(1)=1, speed 1 at the start, slows to (1 - a/3), rushes to (1 + a) at 1."""
    return u + a * u * u * (u - 1), 1 + a * (3 * u * u - 2 * u)


@effect('speed-ramp', 'speed ramp: the footage slows, then rushes into the cut with motion blur and eases out after it')
def fx_speed_ramp(c, e):
    fps = getattr(c, 'fps', 30); a = min(2.85, 2.7 * num(e, 'amount', 0.8))
    ci = int(round((e.start + _at(e)) * fps)); at = (ci - 0.5) / fps - e.start   # cut frame; the sides split half a frame before it
    i0, i1 = e.start * fps, e.end * fps
    if c.lt < at:                                                     # A: frames i0 .. ci-1
        g, v = _ramp(clamp(c.lt / max(at, 1e-3)), a); lo, hi = int(math.ceil(i0 - 1e-6)), ci - 1
        f = i0 + (hi - i0) * g; sp = (hi - i0) / max(1, at * fps) * v
    else:                                                             # B: frames ci .. end
        g, v = _ramp(clamp(1 - (c.lt - at) / max(e.d - at, 1e-3)), a); lo, hi = ci, int(math.ceil(i1)) - 1
        f = ci + (i1 - 1 - ci) * (1 - g); sp = (i1 - 1 - ci) / max(1, (e.d - at) * fps) * v
    cur = int(getattr(c, 'frame', round(c.t * fps)))
    span = 0.5 * sp                                                   # 180-degree shutter in source frames
    if 'frames' not in e.state: e.state['frames'] = _Source(c)
    src = e.state['frames']
    if src.rd is not None and not (abs(f - cur) < 0.05 and span < 0.6):
        n = int(clamp(math.ceil(span), 1, 4)) + (1 if span >= 0.6 else 0)
        ts = [f - span * j / max(1, n - 1) for j in range(n - 1, -1, -1)] if n > 1 else [f]   # oldest first: the reader only moves forward
        acc = buf('sr_acc', (c.H, c.W, 3)); acc.fill(0); wsum = 0.0
        for t in ts:                                                  # frame blending: fractional positions mix neighbours
            t = clamp(t, lo, hi); a0 = int(math.floor(t)); fr = t - a0
            for idx, wt in ((a0, 1 - fr), (a0 + 1, fr)):
                if wt < 0.02 or idx > hi: continue
                if idx == cur and idx not in src.cache and src.rd is not None:   # keep it: the next frames blend it too
                    src.put(idx, cv2.convertScaleAbs(frame(c), alpha=255.0))
                im = src.get(c, idx)
                if im is None: continue
                cv2.addWeighted(im, wt if im.dtype == np.float32 else wt / 255, acc, 1.0, 0, dst=acc, dtype=cv2.CV_32F); wsum += wt
        if wsum > 0: acc *= np.float32(1 / wsum); np.copyto(frame(c), acc)
    z = num(e, 'zoom', 0.06); W, H = c.W, c.H
    if z > 0:                                                         # the camera leans into the rush
        px, py = anchor(c, e, 'center')

        def pf(lt):
            if lt < at: _, vv = _ramp(clamp(lt / max(at, 1e-3)), a); k = ease_in(lt / max(at, 1e-3))
            else: _, vv = _ramp(clamp(1 - (lt - at) / max(e.d - at, 1e-3)), a); k = 1 - ease_out((lt - at) / max(e.d - at, 1e-3))
            s = 1 + z * k * clamp(vv / (1 + a)); cx, cy = anchor_window(W, H, s, px, py); return dict(s=s, cx=cx, cy=cy)
        cam_move(c, pf, blur=1.5, max_samples=4)


# ---------- camera moves ----------
@effect('punch-in', 'punch-in: a fast zoom on the face or a point that overshoots and settles, with motion blur')
def fx_punch_in(c, e):
    W, H = c.W, c.H; z = num(e, 'zoom', 1.3); t_in = max(0.04, num(e, 'in', 0.22)); o = num(e, 'overshoot', 0.18)
    t_out = num(e, 'out', 0.0); px, py = anchor(c, e, 'face')

    def pf(lt):
        k = spring(lt / t_in, o)
        if t_out > 0 and lt > e.d - t_out: k *= ease_inout((e.d - lt) / t_out)
        s = 1 + (z - 1) * k; cx, cy = anchor_window(W, H, s, px, py); return dict(s=s, cx=cx, cy=cy)
    cam_move(c, pf, blur=num(e, 'blur', 1.0))


@effect('handheld', 'subtle handheld drift: the frame floats slowly like a camera held by hand')
def fx_handheld(c, e):
    u = c.W / 1080; A = num(e, 'amount', 12) * u; f = num(e, 'speed', 0.35); R = num(e, 'rotation', 0.5); seed = int(num(e, 'seed', 2))
    env = lambda lt: ease_inout(lt / 0.5) * ease_inout((e.d - lt) / 0.5)

    def pf(lt):
        k = env(lt)
        return dict(dx=A * k * smooth_noise(lt, seed, f), dy=A * 0.8 * k * smooth_noise(lt, seed + 11, f * 0.9),
                    rot=R * k * smooth_noise(lt, seed + 23, f * 0.7), cover=(R * k, A * k, A * 0.8 * k))
    cam_move(c, pf, blur=0, interp=cv2.INTER_CUBIC)


def _slow_ease(e):
    return {'linear': clamp, 'smooth': ease_slow, 'inout': ease_inout}.get(txt(e, 'ease', 'smooth'), ease_slow)


@effect('pan', 'slow pan or tilt across the shot: the camera drifts sideways (or up / down) over the clip')
def fx_pan(c, e):
    W, H = c.W, c.H; z = max(1.02, num(e, 'zoom', 1.15)); amt = clamp(num(e, 'amount', 1.0)); d = txt(e, 'dir', 'left'); ez = _slow_ease(e)
    hx, hy = W / 2 * (1 - 1 / z) * amt, H / 2 * (1 - 1 / z) * amt
    a, b = {'left': ((hx, 0), (-hx, 0)), 'right': ((-hx, 0), (hx, 0)), 'up': ((0, hy), (0, -hy)), 'down': ((0, -hy), (0, hy))}.get(d, ((hx, 0), (-hx, 0)))

    def pf(lt):
        k = ez(lt / e.d); return dict(s=z, cx=W / 2 + a[0] + (b[0] - a[0]) * k, cy=H / 2 + a[1] + (b[1] - a[1]) * k)
    cam_move(c, pf, interp=cv2.INTER_CUBIC)


@effect('ken-burns', 'Ken Burns: a slow push (or pull) with a gentle drift toward the face or a point, for stills and B-roll')
def fx_ken_burns(c, e):
    W, H = c.W, c.H; z0, z1 = max(1.0, num(e, 'from', 1.0)), max(1.0, num(e, 'zoom', 1.2)); d = txt(e, 'dir', 'in'); ez = _slow_ease(e)
    tx, ty = anchor(c, e, 'face')
    if 'kb' not in e.state:                                            # drift starts from the side opposite the target
        r = random.Random(int(num(e, 'seed', 5))); ox, oy = W / 2 - (tx - W / 2) * 0.6, H / 2 - (ty - H / 2) * 0.6
        if abs(tx - W / 2) < W * 0.05 and abs(ty - H / 2) < H * 0.05: ox, oy = W / 2 + r.choice((-1, 1)) * W * 0.15, H / 2 + r.uniform(-0.1, 0.1) * H
        e.state['kb'] = (ox, oy)
    ox, oy = e.state['kb']
    (sa, xa, ya), (sb, xb, yb) = ((z0, ox, oy), (z1, tx, ty)) if d != 'out' else ((z1, tx, ty), (z0, ox, oy))

    def pf(lt):
        k = ez(lt / e.d); return dict(s=sa + (sb - sa) * k, cx=xa + (xb - xa) * k, cy=ya + (yb - ya) * k)
    cam_move(c, pf, interp=cv2.INTER_CUBIC)

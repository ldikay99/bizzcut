"""Chroma key (green / blue screen), registered into the effects library on import.

  chroma-key   cuts what was shot on a green or blue screen out of the footage and puts a new background behind it:
               a colour, an image, a video, a blur of the original, or nothing (transparent: the person is lifted over
               the Video rows, so a clip there becomes the background).

Every step below has the same maths in the live preview (web/src/preview/fx/chroma.ts), so the editor shows what the
export renders. Sizes in "px" are pixels at 1080 wide.
  1. grid     the frame is averaged in s x s blocks (s = round(short side / 540): 2 at 1080) - the key is solved there,
              about the resolution of the colour in compressed video, and refined back to full resolution in step 6;
  2. screen   the screen colour S and its channel (green / blue): the median of the strongest screen-coloured samples
              of the frame at the clip start (screen = auto | green | blue), or the colour given (screen = color);
  3. plate    the clean plate P(x), what the empty screen looks like at each pixel: auto = the frame's own clear screen
              pixels spread over what stands in front of them (two normalised blurs at 1/(4 s) size: local first, wide
              where nothing is near); frame = a frame of the empty screen (plate_at), filled the same way where
              something stands in it; none = S everywhere;
  4. key      colour difference d(c) = c[screen channel] - limit(other two) (balance weighs the other two), the raw
              matte 1 - d(I) / d(P), softened (softness), then clip black / clip white;
  5. person   the tracked person matte as hole filler (its solid core is kept: a green shirt, a reflection) and garbage
              matte (faint bits far from the person go; person = on: only what is near the person stays);
  6. edges    guided-filter refinement of the uncertain band only (coefficients solved on the grid, applied to the
              full-resolution colours: hair strands snap to real edges), choke / expand, edge softness;
  7. colour   the screen colour mixed into soft edges is taken out with the known plate (unmix), the spill left on the
              subject is limited (despill: limit or average, balance, strength; not where the person matte kept a
              screen-coloured thing) and what was removed comes back in the new background's tone (spill_tone), so
              edges sit in the new scene;
  8. output   composite over the new background with light wrap (studio.matting.composite); view = matte | spill |
              plate shows a step instead, for checking.
c.m becomes the key matte, so effects after it still go behind the person.
"""
import math

import cv2
import numpy as np

from . import matting as M
from .common import fx

F = fx()
effect = F.effect

NAME = 'chroma-key'
LUMA = (0.299, 0.587, 0.114)
PICK = 64                       # samples across the frame for the screen pick (64 x 114 on a vertical frame)
DEFAULT_SCREEN = {1: (0.16, 0.69, 0.27), 2: (0.12, 0.29, 0.80)}


# ---------- shared numerics (the live shaders do exactly these) ----------
def grid_factor(W, H):
    """block size of the key grid: 2 at 1080, 1 under 810, 4 at 2160"""
    return max(1, int(round(min(W, H) / 540)))


def area(img, s):
    """mean of s x s blocks from the top-left corner (a remainder of rows / columns is dropped)"""
    if s <= 1: return img
    h, w = img.shape[:2]; gw, gh = max(1, w // s), max(1, h // s)
    return cv2.resize(np.ascontiguousarray(img[:gh * s, :gw * s]), (gw, gh), interpolation=cv2.INTER_AREA)


def up(img, w, h):
    """bilinear resize with pixel centres aligned and the border replicated"""
    return img if img.shape[1] == w and img.shape[0] == h else cv2.resize(img, (w, h), interpolation=cv2.INTER_LINEAR)


def _axis(p, n):
    """source index and weight of a bilinear sample (cv2.resize rules: clamped at both ends)"""
    i = np.floor(p).astype(np.int64); f = (p - i).astype(np.float32)
    lo = i < 0; f[lo] = 0; i[lo] = 0
    hi = i >= n - 1; f[hi] = 0; i[hi] = n - 1
    return i, np.minimum(i + 1, n - 1), f


def bilinear(img, ys, xs, q):
    """exact bilinear samples of an image q times smaller than the frame at full-size pixel centres (ys, xs) ->
    (n, channels); the same values as up(img, ...)[ys, xs]"""
    h, w = img.shape[:2]
    y0, y1, fy = _axis((ys + 0.5) / np.float32(q) - 0.5, h); x0, x1, fx_ = _axis((xs + 0.5) / np.float32(q) - 0.5, w)
    im = img.reshape(h * w, -1); y0 *= w; y1 *= w
    fy = fy[:, None]; fx_ = fx_[:, None]
    top = np.take(im, y0 + x0, axis=0) * (1 - fx_) + np.take(im, y0 + x1, axis=0) * fx_
    bot = np.take(im, y1 + x0, axis=0) * (1 - fx_) + np.take(im, y1 + x1, axis=0) * fx_
    return top * (1 - fy) + bot * fy


def gauss(img, sigma):
    """separable gaussian, radius min(64, ceil(4 sigma)) taps, border replicated"""
    if sigma < 0.3: return img
    r = min(64, int(math.ceil(4 * sigma))); x = np.arange(-r, r + 1, dtype=np.float64)
    k = np.exp(-x * x / (2 * sigma * sigma)); k = (k / k.sum()).astype(np.float32)
    return cv2.sepFilter2D(img, -1, k, k, borderType=cv2.BORDER_REPLICATE)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def others(k):
    """the two channels compared with the screen channel k (green: red, blue; blue: red, green)"""
    return (0, 2) if k == 1 else (0, 1)


def weights(bal):
    """balance 0..1 -> weights of the two other channels: 0 = the first only, 0.5 = both, 1 = the second only"""
    return min(1.0, 2 * (1 - bal)), min(1.0, 2 * bal)


def limit(img, k, bal):
    """the larger of the two other channels, weighted by balance"""
    o1, o2 = others(k); wa, wb = weights(bal)
    return np.maximum(img[..., o1] * np.float32(wa), img[..., o2] * np.float32(wb))


def average(img, k, bal):
    o1, o2 = others(k)
    return img[..., o1] * np.float32(1 - bal) + img[..., o2] * np.float32(bal)


def diff(img, k, bal):
    """colour difference: how much more of the screen channel there is than of the other two"""
    return img[..., k] - limit(img, k, bal)


def disk(r):
    """the choke footprint: a disc of radius r px (x^2 + y^2 <= r^2 + r)"""
    y, x = np.mgrid[-r:r + 1, -r:r + 1]
    return ((x * x + y * y) <= r * r + r).astype(np.uint8)


def morph(a, r, grow):
    """erode (grow = False) or dilate by a fractional radius: the two whole radii around it, mixed"""
    if r <= 1e-3: return a
    r0 = int(math.floor(r)); f = r - r0
    op = cv2.dilate if grow else cv2.erode
    m0 = op(a, disk(r0)) if r0 > 0 else a
    if f < 1e-3: return m0
    m1 = op(a, disk(r0 + 1))
    return m0 + (m1 - m0) * np.float32(f)


ELLIPSE5 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))


# ---------- screen colour ----------
def pick_points(W, H):
    """sample positions of the screen pick (pixel indices): PICK across, the frame's aspect down"""
    sw = PICK; sh = max(1, int(round(PICK * H / W)))
    xs = np.minimum(W - 1, np.floor((np.arange(sw) + 0.5) * W / sw)).astype(int)
    ys = np.minimum(H - 1, np.floor((np.arange(sh) + 0.5) * H / sh)).astype(int)
    return xs, ys


def pick_screen(img, want='auto'):
    """(S as an RGB tuple 0-1, screen channel 1 green | 2 blue) of a frame (H, W, 3) float 0-1 or uint8.
    Samples whose screen channel exceeds the other two by more than 0.08 are screen candidates (auto: the channel with
    more of them); S is the per-channel median of the stronger half of the candidates, so spill on the subject and
    shadows on the screen do not pull it."""
    H, W = img.shape[:2]; xs, ys = pick_points(W, H)
    px = img[ys][:, xs].reshape(-1, 3).astype(np.float64)
    px = (px if img.dtype == np.uint8 else np.round(px * 255)) / 255.0    # 8-bit levels, as the live preview reads them
    return pick_from(px, want)


def pick_from(px, want='auto'):
    """pick_screen on the samples (n, 3) float 0-1"""
    r, g, b = px[:, 0], px[:, 1], px[:, 2]
    dg, db = g - np.maximum(r, b), b - np.maximum(r, g)
    k = 1 if want == 'green' else 2 if want == 'blue' else (1 if (dg > 0.08).sum() >= (db > 0.08).sum() else 2)
    d = dg if k == 1 else db
    cand = d > 0.08
    if cand.sum() < 8: return DEFAULT_SCREEN[k], k
    dc = d[cand]; strong = dc >= np.median(dc)
    S = np.median(px[cand][strong], axis=0)
    return tuple(float(v) for v in S), k


# ---------- clean plate ----------
def screen_weight(img, S, k, bal):
    """1 where a pixel is clearly the screen (its colour difference is 70 % or more of the screen colour's), 0 where it
    is 40 % or less"""
    dS = max(1e-3, S[k] - max(S[others(k)[0]] * weights(bal)[0], S[others(k)[1]] * weights(bal)[1]))
    return np.clip((diff(img, k, bal) / np.float32(dS) - 0.4) / 0.3, 0, 1).astype(np.float32)


def plate_q(Ig, S, k, bal, s, W, H):
    """the clean plate at 1/(4 s) of the frame: the grid's clear screen pixels spread over what stands in front of them
    (normalised blurs: local where screen is near, wide where it is not, S where there is none)"""
    w = screen_weight(Ig, S, k, bal)
    D = area(np.dstack([Ig * w[..., None], w]).astype(np.float32), 4)
    q = 4 * s; sh = min(W, H)
    B1 = gauss(D, 0.06 * sh / q)
    B2 = up(gauss(area(D, 2), 0.09 * sh / q), D.shape[1], D.shape[0])      # the wide fill at half that size
    Sv = np.array(S, np.float32)
    P2 = B2[..., :3] / np.maximum(B2[..., 3:], 1e-4); P1 = B1[..., :3] / np.maximum(B1[..., 3:], 1e-4)
    t2 = smoothstep(0.002, 0.02, B2[..., 3:]); t1 = smoothstep(0.05, 0.25, B1[..., 3:])
    P = Sv * (1 - t2) + P2 * t2
    return np.ascontiguousarray(P * (1 - t1) + P1 * t1, np.float32)


# ---------- edge refinement ----------
def band(a):
    """uncertain band of a grid matte: around its 0.5 contour (5 px ellipse) and every soft pixel (+1 px)"""
    hard = (a > 0.5).astype(np.uint8)
    soft = ((a > 0.02) & (a < 0.98)).astype(np.uint8)
    return ((cv2.dilate(hard, ELLIPSE5) - cv2.erode(hard, ELLIPSE5)) | cv2.dilate(soft, np.ones((3, 3), np.uint8))).astype(bool)


def refine(I, Ig, a, amount=1.0, r=2, eps=4e-4, T=32):
    """full-resolution matte from the grid matte `a`: bilinear everywhere, and on the uncertain band the colour guided
    filter (studio.matting.guided_color; coefficients on the grid, box-smoothed, sampled at each full-resolution pixel
    and applied to its colour). amount mixes the refined band over the plain upsampled one.
    The filter runs per run of T x T grid tiles that hold band pixels, each with the filter's reach around it, so the
    result is the whole-grid result at the cost of the outline only."""
    H, W = I.shape[:2]; gh, gw = a.shape; s = max(1, W // gw)
    out = up(a, W, H)
    if out is a: out = a.copy()
    if amount <= 0: return out
    unk = band(a)
    if not unk.any(): return out
    m = 3 * r + 2; amt = np.float32(amount)
    for y0, y1, x0, x1 in M.tiles(unk, T):
        cy0, cy1, cx0, cx1 = max(0, y0 - m), min(gh, y1 + m), max(0, x0 - m), min(gw, x1 + m)
        A, b = M.guided_color(np.ascontiguousarray(Ig[cy0:cy1, cx0:cx1]), np.ascontiguousarray(a[cy0:cy1, cx0:cx1]), r, np.float32(eps))
        coef = cv2.merge([M._box(A, r), M._box(b, r)])
        # the tile run at full size: coefficients upsampled over the crop (the crop's edges are beyond the bilinear's
        # reach from the tile, so this equals sampling the whole-grid coefficients), applied where the band is
        coef = cv2.resize(coef, ((cx1 - cx0) * s, (cy1 - cy0) * s), interpolation=cv2.INTER_LINEAR)
        oy, ox = (y0 - cy0) * s, (x0 - cx0) * s; hh, ww = (y1 - y0) * s, (x1 - x0) * s
        c4 = coef[oy:oy + hh, ox:ox + ww]; Iv = I[y0 * s:y1 * s, x0 * s:x1 * s]
        q = c4[..., 0] * Iv[..., 0] + c4[..., 1] * Iv[..., 1] + c4[..., 2] * Iv[..., 2] + c4[..., 3]
        np.clip(q, 0, 1, out=q)
        sel = cv2.resize(unk[y0:y1, x0:x1].astype(np.uint8), (ww, hh), interpolation=cv2.INTER_NEAREST).astype(bool)
        o = out[y0 * s:y1 * s, x0 * s:x1 * s]
        o[sel] += (q[sel] - o[sel]) * amt
    return out


# ---------- params ----------
def num(e, k, d):
    try:
        v = e.o.get(k, d)
        return float(d) if v in (None, '') else float(v)
    except (TypeError, ValueError):
        return float(d)


def opt(e, k, d, options):
    v = str(e.o.get(k, d) or d).strip().lower()
    return v if v in options else d


def rgb01(v, d):
    return tuple(c / 255 for c in F.rgb(v, d)[:3])


# ---------- frames of this video (screen pick at the clip start, the plate frame) ----------
def video_frame(c, i):
    """frame i of this edit as the effects see it (graded, at the output size, through the plan's framing), float 0-1;
    the current frame when it is that one"""
    if getattr(c, 'frame', None) == i and c.img is not None: return c.img
    src = getattr(c, 'src', None)
    if not src: return c.img
    from .common import Frames
    fr = Frames(src, None); f = fr.get(max(0, i)); fr.close()
    if f is None: return c.img
    if getattr(c, 'grade_at', None): f = c.grade_at(i, f)
    if (f.shape[1], f.shape[0]) != (c.W, c.H):
        f = cv2.resize(f, (c.W, c.H), interpolation=cv2.INTER_LANCZOS4 if c.W > f.shape[1] else cv2.INTER_AREA)
    if getattr(c, 'reframe', None): f = c.reframe(f)
    return f.astype(np.float32) * np.float32(1 / 255)


def screen_of(c, e):
    """(S, k) of the clip: the colour given, or picked once from the frame at the clip start"""
    mode = opt(e, 'screen', 'auto', ('auto', 'green', 'blue', 'color'))
    if mode == 'color':
        S = rgb01(e.o.get('screen_color'), (0, 177, 64)); k = 2 if S[2] - max(S[0], S[1]) > S[1] - max(S[0], S[2]) else 1
        return S, k
    key = ('screen', mode, c.W, c.H)
    if key not in e.state:
        i0 = int(math.floor(e.start * c.fps + 0.5))
        e.state[key] = pick_screen(video_frame(c, i0), mode)
    return e.state[key]


def plate_frame(c, e, S, k, bal, s):
    """(Pq, Ig, w, full frame) of a plate frame at plate_at (cached), or None"""
    t = e.o.get('plate_at')
    try: t = float(t)
    except (TypeError, ValueError): return None
    key = ('plate', round(t, 4), S, k, bal, c.W, c.H)
    if key not in e.state:
        for old in [x for x in e.state if isinstance(x, tuple) and x and x[0] == 'plate']: del e.state[old]
        f = np.ascontiguousarray(video_frame(c, int(math.floor(t * c.fps + 0.5))), np.float32)
        Ig = area(f, s)
        e.state[key] = (plate_q(Ig, S, k, bal, s, c.W, c.H), Ig, screen_weight(Ig, S, k, bal), f)
    return e.state[key]


# ---------- backgrounds ----------
def background(c, e, alpha, mode):
    """the new background (H, W, 3) float 0-1, or None (transparent)"""
    W, H = c.W, c.H
    if mode == 'transparent': return None
    if mode in ('image', 'video'):
        from . import effects_bg as BG
        src = BG._source(c, e)
        if src is not None: return np.ascontiguousarray(np.broadcast_to(src, (H, W, 3)), np.float32)
        mode = 'color'
    if mode == 'blur':
        q = 4; sig = max(0.5, num(e, 'blur', 1.0)) * 0.02 * H / q
        wgt = 1 - alpha
        num_ = gauss(area(np.ascontiguousarray(c.img * wgt[..., None]), q), sig)
        den = gauss(area(np.ascontiguousarray(wgt), q), sig)
        bg = up(num_ / np.maximum(den, 1e-4)[..., None], W, H)
        k = num(e, 'bright', 0)
        return np.clip(bg * (1 + k), 0, 1) if k else bg
    col = F.rgba(e.o.get('color'), (22, 22, 26, 255))
    bg = np.empty((H, W, 3), np.float32); bg[:] = np.float32(col[:3]) / 255
    a = col[3] / 255
    return bg if a >= 1 else bg * np.float32(a) + c.img * np.float32(1 - a)


def wrap_fields(bg, alpha, amount):
    """light wrap fields for matting.composite (glow, weight, q): the new background blurred outside the person and
    divided by its weight, at 1/4 size"""
    H, W = alpha.shape; q = 4; sg = max(1.0, 0.012 * min(H, W) / q)
    a4 = area(alpha, q); inv = gauss(1 - a4, sg)
    glow = gauss(np.ascontiguousarray(area(bg, q) * (1 - a4)[..., None]), sg) / np.maximum(inv, 1e-3)[..., None]
    return np.ascontiguousarray(glow, np.float32), np.clip(inv * 2 * amount, 0, 1).astype(np.float32), q


# ---------- the key ----------
def key(c, e):
    """Everything up to the composite: dict(alpha, F (decontaminated colour), removed (spill taken out), Pf (plate at
    full size), view inputs). Pure maths on c.img / c.m; the effect function composites."""
    I = np.ascontiguousarray(c.img, np.float32); H, W = I.shape[:2]
    s = grid_factor(W, H); px = W / 1080
    S, k = screen_of(c, e)
    bal = min(1.0, max(0.0, num(e, 'balance', 0.5)))
    Ig = area(I, s); gh, gw = Ig.shape[:2]
    # 3. clean plate on the grid; plate_at(ys, xs) gives it at full-size pixels (bilinear from the 1/(4 s) plate)
    mode = opt(e, 'plate', 'auto', ('auto', 'frame', 'none'))
    pf = plate_frame(c, e, S, k, bal, s) if mode == 'frame' else None
    Sv = np.array(S, np.float32)
    if mode == 'none':
        Pg = np.empty_like(Ig); Pg[:] = Sv
        plate_at = lambda ys, xs: np.broadcast_to(Sv, (len(ys), 3))
    elif pf is not None:
        Pq, Igp, wp, fp = pf
        Pg = up(Pq, gw, gh) * (1 - wp[..., None]) + Igp * wp[..., None]

        def plate_at(ys, xs, Pq=Pq, wp=wp, fp=fp):
            w = bilinear(wp, ys, xs, s)
            return bilinear(Pq, ys, xs, 4 * s) * (1 - w) + fp[ys, xs] * w
    else:
        Pq = plate_q(Ig, S, k, bal, s, W, H); Pg = up(Pq, gw, gh)
        plate_at = lambda ys, xs, Pq=Pq: bilinear(Pq, ys, xs, 4 * s)
    # 4. colour-difference key on the grid
    dS = np.maximum(diff(Pg, k, bal), 0.02)
    raw = 1 - diff(Ig, k, bal) / dS
    soft = num(e, 'softness', 0.5)
    if soft > 0: raw = gauss(np.ascontiguousarray(raw, np.float32), soft * px / s)
    cb, cw = num(e, 'clip_black', 0.1), num(e, 'clip_white', 0.9)
    a = np.clip((raw - cb) / max(cw - cb, 1e-3), 0, 1).astype(np.float32)
    # 5. the person matte: hole filler and garbage matte
    pm = opt(e, 'person', 'auto', ('off', 'auto', 'on'))
    m = getattr(c, 'm', None); fill = None
    if pm != 'off' and m is not None:
        m4 = area(np.ascontiguousarray(m, np.float32), 4)
        if float(m4.mean()) > 0.002:
            core = smoothstep(0.85, 0.97, up(gauss(m4, 10 * px / 4), gw, gh))
            near = smoothstep(0.02, 0.12, up(gauss(m4, 40 * px / 4), gw, gh))
            a0 = a
            if pm == 'on': a = np.maximum(a * near, core)
            else: a = np.maximum(a * (1 - (1 - near) * (1 - smoothstep(0.25, 0.6, a))), core)
            a = a.astype(np.float32)
            fill = np.clip(a - a0, 0, 1).astype(np.float32)          # what the person matte added: screen-coloured things on the person
    # 6. edges
    alpha = refine(I, Ig, a, min(1.0, max(0.0, num(e, 'refine', 1.0))))
    chk = num(e, 'choke', 0)
    if abs(chk) > 1e-3: alpha = morph(alpha, abs(chk) * px, chk < 0)
    es = num(e, 'soft', 0)
    if es > 0: alpha = gauss(alpha, es * px)
    alpha = np.clip(alpha, 0, 1).astype(np.float32)
    # 7. colour: unmix the plate from soft edges (only those pixels), then despill on the channel planes
    un = min(1.0, max(0.0, num(e, 'unmix', 1.0)))
    Fg = I.copy()
    if un > 0:
        pts = cv2.findNonZero(cv2.inRange(alpha, 0.00400001, 0.99599999))
        if pts is not None:
            pts = pts.reshape(-1, 2); xs, ys = pts[:, 0], pts[:, 1]
            av = alpha[ys, xs][:, None]; Iv = I[ys, xs]
            fu = np.clip((Iv - (1 - av) * plate_at(ys, xs)) / np.maximum(av, np.float32(0.02)), 0, 1)
            Fg[ys, xs] = Iv + (fu - Iv) * np.float32(un)
    ds = min(1.0, max(0.0, num(e, 'despill', 1.0)))
    meth = opt(e, 'despill_method', 'limit', ('limit', 'average'))
    db = min(1.0, max(0.0, num(e, 'despill_balance', 0.5)))
    ch = list(cv2.split(Fg)); o1, o2 = others(k)
    if meth == 'limit':
        wa, wb = weights(db); lim = cv2.max(ch[o1] * np.float32(wa), ch[o2] * np.float32(wb))
    else:
        lim = ch[o1] * np.float32(1 - db) + ch[o2] * np.float32(db)
    removed = np.maximum(ch[k] - lim, 0) * np.float32(ds)
    if fill is not None and fill.any(): removed *= 1 - up(fill, W, H)     # a green shirt kept by the person matte stays green
    ch[k] = ch[k] - removed

    def plate_full():
        if mode == 'none':
            out = np.empty_like(I); out[:] = Sv; return out
        if pf is not None:
            wf = up(pf[2], W, H)[..., None]; return up(pf[0], W, H) * (1 - wf) + pf[3] * wf
        return up(Pq, W, H)
    return dict(alpha=alpha, planes=ch, removed=removed, plate=plate_full, S=S, k=k)


def tone_add(ch, removed, k, T, W, H):
    """what despill took out comes back as luminance in the tone T: the same brightness, the new scene's colour
    (T / its luma, luma at least 0.1). T: an RGB triple, or an (h, w, 3) field at 1/4 size (bilinear)."""
    T = np.asarray(T, np.float32)
    lu = T[..., 0] * np.float32(LUMA[0]) + T[..., 1] * np.float32(LUMA[1]) + T[..., 2] * np.float32(LUMA[2])
    add = removed * np.float32(LUMA[k])
    if T.ndim == 1:
        Tn = T / max(float(lu), 0.1)
        return [np.minimum(ch[i] + add * np.float32(Tn[i]), 1) for i in range(3)]
    Tn = up(np.ascontiguousarray(T / np.maximum(lu, np.float32(0.1))[..., None]), W, H)
    return [np.minimum(ch[i] + add * Tn[..., i], 1) for i in range(3)]


@effect(NAME, 'chroma key: cut a person shot on a green or blue screen out and put a new background behind them')
def fx_chroma_key(c, e):
    W, H = c.W, c.H
    r = key(c, e)
    alpha, ch, removed, k = r['alpha'], r['planes'], r['removed'], r['k']
    view = opt(e, 'view', 'final', ('final', 'matte', 'spill', 'plate'))
    if view != 'final':
        if view == 'plate': out = r['plate']()
        else:
            v = alpha if view == 'matte' else np.clip(removed * alpha * 4, 0, 1)
            out = cv2.merge([v, v, v])
        c.img = np.ascontiguousarray(out, np.float32); c.m = alpha
        return
    mode = opt(e, 'mode', 'color', ('color', 'image', 'video', 'blur', 'transparent'))
    bg = background(c, e, alpha, mode)
    wrap = min(1.0, max(0.0, num(e, 'wrap', 0.3)))
    tone = opt(e, 'spill_tone', 'background', ('background', 'grey', 'color', 'none'))
    fields = wrap_fields(bg, alpha, wrap) if bg is not None and (wrap > 0 or tone == 'background') else None
    if tone != 'none':
        if tone == 'color': T = np.array(rgb01(e.o.get('spill_color'), (255, 255, 255)), np.float32)
        elif tone == 'background' and fields is not None: T = fields[0]
        else: T = np.ones(3, np.float32)
        ch = tone_add(ch, removed, k, T, W, H)
    Fg = cv2.merge(ch)
    if bg is None:                                                   # transparent: lifted over the Video rows
        fg = Fg * alpha[..., None]
        c.img = np.zeros((H, W, 3), np.float32)

        def lift(c=c, fg=fg, alpha=alpha):
            c.img = fg + c.img * (1 - alpha)[..., None]
            c.m = np.maximum(c.m, alpha)
        c.lift = lift
    else:
        c.img = M.composite(Fg, alpha, bg, fields if wrap > 0 else None)
    c.m = alpha


P = lambda key, type, default, label, help=None, **kw: dict({'key': key, 'type': type, 'default': default, 'label': label, **({'help': help} if help else {})}, **kw)


fx_chroma_key.spec = {
    'name': NAME, 'label': 'Chroma key', 'category': 'background', 'track': 'camera',
    'desc': 'Cuts a person shot on a green or blue screen out of the footage (auto screen colour, clean plate, despill, '
            'refined hair edges) and puts a colour, an image, a video, a blur or the rows below behind them.',
    'default_duration': 5.0,
    'params': [
        P('screen', 'enum', 'auto', 'Screen', 'auto = the dominant green or blue of the frame at the clip start; green / blue = '
          'that screen, colour picked the same way; color = the Screen colour below', options=['auto', 'green', 'blue', 'color']),
        P('screen_color', 'color', '#00B140', 'Screen colour', 'with screen = color: the colour of the screen (pick it from a '
          'clear, evenly lit part)', alpha=True),
        P('plate', 'enum', 'auto', 'Clean plate', 'what the empty screen looks like at each pixel, for uneven light and wrinkles: '
          'auto = built from the frame\'s own screen pixels; frame = the frame at Plate time (an empty screen); none = the '
          'screen colour everywhere', options=['auto', 'frame', 'none']),
        P('plate_at', 'time', None, 'Plate time', 'plate = frame: edit time of a frame of the empty screen (nobody in it)'),
        P('balance', 'float', 0.5, 'Key balance', 'which other channel the screen channel is compared with: 0.5 = the larger of '
          'the two, lower = red counts more, higher = the third channel (blue on a green screen) counts more', min=0, max=1, step=0.05),
        P('clip_black', 'float', 0.1, 'Clip black', 'raw key values below this become fully transparent (cleans noise and '
          'creases in the screen)', min=0, max=0.9, step=0.01),
        P('clip_white', 'float', 0.9, 'Clip white', 'raw key values above this become fully opaque (fills see-through spots in '
          'the subject)', min=0.1, max=1, step=0.01),
        P('softness', 'float', 0.5, 'Softness', 'blurs the raw key before the clips (px at 1080): hides blocky, noisy edges of '
          'compressed video; the edge refine then snaps the matte back to real edges', min=0, max=6, step=0.1),
        P('person', 'enum', 'auto', 'Person matte', 'the tracked person shape: auto = fills holes inside the person (a green '
          'shirt, reflections) and drops faint bits far from them; on = only what is near the person stays (green props '
          'held in the hand are kept); off = the key alone', options=['off', 'auto', 'on']),
        P('refine', 'float', 1.0, 'Edge refine', 'snaps the soft edge (hair, motion blur) to the full-resolution picture; '
          '0 = off', min=0, max=1, step=0.05),
        P('choke', 'float', 0, 'Choke', '+ shrinks the matte, - grows it (px at 1080): + removes a green rim, - brings back '
          'a lost edge', min=-6, max=6, step=0.1),
        P('soft', 'float', 0, 'Edge softness', 'feathers the final edge (px at 1080)', min=0, max=6, step=0.1),
        P('despill', 'float', 1.0, 'Despill', 'how much of the screen colour reflected on the subject is removed', min=0, max=1, step=0.05),
        P('despill_method', 'enum', 'limit', 'Despill method', 'limit = the screen channel may not exceed the larger of the '
          'other two (keeps skin and yellows natural); average = may not exceed their average (stronger, for heavy spill)',
          options=['limit', 'average']),
        P('despill_balance', 'float', 0.5, 'Despill balance', 'weighs the two other channels in the despill limit: lower = '
          'red counts more, higher = the third channel counts more', min=0, max=1, step=0.05),
        P('unmix', 'float', 1.0, 'Edge unmix', 'removes the screen colour mixed into soft edges (hair, motion blur) using the '
          'clean plate; lower it if soft edges turn dark', min=0, max=1, step=0.05),
        P('spill_tone', 'enum', 'background', 'Spill tone', 'the light despill removes comes back in this tone: background = '
          'the new background\'s colour nearby (edges sit in the new scene), grey = neutral, color = Spill colour, none = '
          'not given back (darker edges)', options=['background', 'grey', 'color', 'none']),
        P('spill_color', 'color', '#FFFFFF', 'Spill colour', 'spill tone = color: the tone', alpha=True),
        P('mode', 'enum', 'color', 'Background', 'what replaces the screen: color, image / video (Source), blur (the original, '
          'blurred behind the person), transparent (the person goes over the Video rows: a clip there becomes the '
          'background; black where nothing is)', options=['color', 'image', 'video', 'blur', 'transparent']),
        P('color', 'color', '#16161A', 'Background colour', 'mode = color (with alpha: the original shows through)', alpha=True),
        P('source', 'media', '', 'Source', 'mode = image / video: an image or video file of the project; "@12.5" = a frame of '
          'this video (video plays from 12.5 s); clip.mp4@3'),
        P('fit', 'enum', 'cover', 'Fit', 'image / video: cover fills the frame, contain shows all of it', options=['cover', 'contain']),
        P('blur', 'float', 1.0, 'Blur', 'mode = blur: how much the original is blurred', min=0.5, max=4, step=0.1),
        P('dof', 'float', 0, 'Depth blur', 'mode = image / video: blur the new background (depth of field)', min=0, max=4, step=0.1),
        P('bright', 'float', 0, 'Background brightness', min=-0.8, max=0.8, step=0.05),
        P('wrap', 'float', 0.3, 'Light wrap', 'the new background\'s light bleeding over the edge', min=0, max=1, step=0.05),
        P('view', 'enum', 'final', 'View', 'for checking: matte = white is kept, black is removed, grey is see-through; spill = '
          'white where despill removed colour; plate = the clean plate the key compares with', options=['final', 'matte', 'spill', 'plate']),
    ],
}


# ---------- analysis for a connected model: python -m studio.chroma analyze <cut> ----------
AN_W = 540                       # frames are analysed at this width (the key's grid at 1080)


def _hex(c): return '#%02X%02X%02X' % tuple(int(round(v * 255)) for v in c[:3])


def analyze(video, t0=0.0, t1=None, params=None, n=6, sheet=None):
    """What a model needs to key a stretch well without seeing it: the screen (colour, green / blue, found or not), how
    even its light is, the emptiest frame (a clean plate candidate), and per sampled frame what the key does with the
    given params (person matte off: what the key alone does) - the share of the frame that is screen, removed, solid
    and see-through, noise left in the screen, see-through holes in the subject, the spill taken out - plus the params
    worth changing. sheet: a contact sheet (frame | matte per sample, up to 4) written as a JPEG."""
    from .common import Frames
    cap = cv2.VideoCapture(str(video)); fps = cap.get(cv2.CAP_PROP_FPS) or 30
    nf = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)); cap.release()
    dur = nf / fps if nf > 0 else 0.0
    t1 = dur if t1 is None else min(t1, dur)
    if dur <= 0 or t1 <= t0: raise ValueError(f'nothing to analyse between {t0} and {t1} s (the video is {dur:.2f} s)')
    times = [round(t0 + (t1 - t0 - 1 / fps) * (i + 0.5) / n, 3) for i in range(n)]
    fr = Frames(str(video), None); imgs = []
    for t in times:
        f = fr.get(int(math.floor(t * fps + 0.5)))
        if f is None: continue
        h = max(2, int(round(f.shape[0] * AN_W / f.shape[1] / 2)) * 2)
        imgs.append((t, cv2.resize(f, (AN_W, h), interpolation=cv2.INTER_AREA)))
    fr.close()
    if not imgs: raise ValueError('could not read frames of the video')
    params = dict(params or {})
    want = str(params.get('screen') or 'auto').lower()
    if want == 'color':
        S = rgb01(params.get('screen_color'), (0, 177, 64)); k = 2 if S[2] - max(S[0], S[1]) > S[1] - max(S[0], S[2]) else 1; found = True
    else:
        picks = [pick_screen(f, want) for _, f in imgs]
        ks = [p[1] for p in picks]; k = max(set(ks), key=ks.count)
        cols = [p[0] for p in picks if p[1] == k and p[0] != DEFAULT_SCREEN[k]]
        found = bool(cols); S = tuple(float(v) for v in np.median(np.array(cols), 0)) if cols else DEFAULT_SCREEN[k]
    bal = float(params.get('balance', 0.5) or 0.5)
    rows = []; best = None; sheet_rows = []
    for t, f in imgs:
        I = f.astype(np.float32) * np.float32(1 / 255); H, W = I.shape[:2]
        w = screen_weight(I, S, k, bal); share = float((w > 0.5).mean())
        if best is None or share > best[1]: best = (t, share, I)
        c = F.Ctx(); c.W, c.H, c.fps, c.t, c.lt, c.frame = W, H, fps, t, 0.0, int(math.floor(t * fps + 0.5))
        c.img = I.copy(); c.m = None; c.src = None; c.grade_at = None; c.reframe = None
        e = F.Fx({'fx': NAME, 'start': t, 'end': t + 1, **params, 'screen': 'color', 'screen_color': _hex(S), 'view': 'final'}, fps)
        r = key(c, e); a = r['alpha']
        solid = a > 0.98; clear = a < 0.02; softm = ~solid & ~clear
        near = cv2.dilate(solid.astype(np.uint8), np.ones((31, 31), np.uint8)).astype(bool)
        inside = cv2.morphologyEx(solid.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8)).astype(bool)
        holes = inside & ~solid
        subject = max(1, int(inside.sum()))
        rows.append({'t': t, 'screen': round(share, 3), 'removed': round(float(clear.mean()), 3), 'solid': round(float(solid.mean()), 3),
                     'see_through': round(float(softm.mean()), 4), 'noise': round(float((softm & ~near).mean()), 4),
                     'holes': round(float(holes.sum()) / subject, 4),
                     'spill': round(float(r['removed'][solid].mean()) if solid.any() else 0.0, 3)})
        if sheet and len(sheet_rows) < 4:
            m = (np.repeat(a[..., None], 3, 2) * 255).astype(np.uint8)
            sheet_rows.append(np.hstack([cv2.resize(f, (270, int(270 * H / W))), cv2.resize(m, (270, int(270 * H / W)))]))
    # how even the screen's light is: the clean plate of the emptiest frame, luma spread over its screen pixels
    t_best, share_best, Ib = best
    s = 1; Pq = plate_q(Ib, S, k, bal, s, Ib.shape[1], Ib.shape[0])
    lum = up(Pq, Ib.shape[1], Ib.shape[0]) @ np.array(LUMA, np.float32)
    wb = screen_weight(Ib, S, k, bal) > 0.5
    uneven = float((np.percentile(lum[wb], 95) - np.percentile(lum[wb], 5)) / max(np.median(lum[wb]), 1e-3)) if wb.sum() > 100 else 0.0
    sug, notes = {}, []
    if not found:
        notes.append('no green or blue screen found in these frames: chroma-key needs one (use bg-replace for footage without a screen)')
    if share_best >= 0.97:
        sug.update(plate='frame', plate_at=t_best); notes.append(f'{t_best} s is an empty screen: plate = frame with plate_at = {t_best} also fixes fine creases')
    elif uneven > 0.15:
        notes.append(f'uneven light on the screen ({uneven * 100:.0f} % brightness spread): keep plate = auto')
    noise = max(r['noise'] for r in rows); holes = max(r['holes'] for r in rows); spill = max(r['spill'] for r in rows)
    cb = float(params.get('clip_black', 0.1) or 0.1); cw = float(params.get('clip_white', 0.9) or 0.9)
    if noise > 0.002:
        sug['clip_black'] = round(min(0.3, cb + 0.05), 2); notes.append(f'noise left in the screen ({noise * 100:.2f} % of the frame): raise clip_black')
    if holes > 0.01:
        sug['clip_white'] = round(max(0.7, cw - 0.05), 2)
        notes.append(f'see-through spots inside the subject ({holes * 100:.1f} %): lower clip_white, keep person = auto (it fills screen-coloured things on the person)')
    if spill > 0.08:
        sug['despill_method'] = 'average'; notes.append(f'heavy spill on the subject ({spill:.2f}): despill_method = average')
    res = {'screen': {'color': _hex(S), 'kind': 'green' if k == 1 else 'blue', 'found': found},
           'plate': {'emptiest_t': t_best, 'screen_share': round(share_best, 3), 'uneven': round(uneven, 3)},
           'frames': rows, 'suggest': sug, 'notes': notes or ['the key looks clean with these params; check view = matte stills on hair and fast moves']}
    if sheet and sheet_rows:
        hh = max(r.shape[0] for r in sheet_rows)
        img = np.vstack([np.pad(r, ((0, hh - r.shape[0]), (0, 0), (0, 0))) for r in sheet_rows]) if len(sheet_rows) > 1 else sheet_rows[0]
        cv2.imwrite(str(sheet), cv2.cvtColor(img, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 85])
        res['sheet'] = {'times': [r['t'] for r in rows[:len(sheet_rows)]], 'layout': 'one row per time: the frame | the matte (white kept, black removed)'}
    return res


def main(argv=None):
    import argparse, json, sys
    from .common import emit, json_cli
    as_json = json_cli(argv)
    ap = argparse.ArgumentParser(prog='python -m studio.chroma', description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('cmd', choices=['analyze']); ap.add_argument('video')
    ap.add_argument('--from', dest='t0', type=float, default=0.0); ap.add_argument('--to', dest='t1', type=float)
    ap.add_argument('--params', default='{}', help='the chroma-key clip params as JSON')
    ap.add_argument('--n', type=int, default=6); ap.add_argument('--sheet')
    a = ap.parse_args(argv[1:] if argv else None)
    res = analyze(a.video, a.t0, a.t1, json.loads(a.params or '{}'), max(1, min(12, a.n)), a.sheet)
    if as_json: emit('result', **res)
    else: print(json.dumps(res, indent=1))


if __name__ == '__main__':
    import sys
    from .common import run_cli
    run_cli(lambda: main(sys.argv))

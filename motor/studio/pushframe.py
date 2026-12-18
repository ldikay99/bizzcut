"""Push framing: effects that make room by moving the footage into a part of the frame (refs mode=push, split-headline,
broll-split, split-screen) frame the PERSON inside that area instead of sliding the whole picture down.

The area is a rect of the output frame (px). The footage is scaled by s and moved by (tx, ty) (p -> s * p + t):
  * scale: cover the area (no empty edges); when the head (top of the hair .. chin) would not fit in the area, the
    footage shrinks until it does (never below MIN_AUTO x cover) and the free edges get a blurred fill;
  * horizontally the face is centred in the area;
  * vertically the eyes sit at EYE_AT of the area height (rule of thirds), moved down if the top of the head would
    be under the panel, and up if the chin would leave the area - the chin wins (a cut forehead reads as a close-up,
    a cut chin as a mistake);
  * user params on top: frame_x / frame_y move the footage (fractions of the frame), frame_zoom scales it;
  * then the footage is kept covering the area (or, smaller than it, inside it).
Pop-out (pop_out = 1, pop_height = how far): the top of the head rises over the panel edge. The framing puts the top
of the head pop_height (fraction of the frame height) over the area's top edge (the eyes stay inside the area, the chin
wins), and pop_draw puts the person, cut out by the matte, over the panel around the head once the panel is drawn.
Only layouts whose area is a full-width band under a panel: split-screen top-bottom with you second, split-headline,
refs mode=push, media layout top (pop_rise says).
The face comes from the clip's whole stretch of the current shot (median centre, the highest head top and the lowest
chin of the 10 / 90 % of frames), so the framing is steady: no jitter, a talking head that moves a little stays in.

Face geometry from the tracked face box (studio.track: fx, fy = box centre, fw = box width), measured on vertical
talking-head footage: hair top ~ fy - 0.95 fw, eyes ~ fy - 0.12 fw, chin ~ fy + 0.7 fw.

Same maths in web/src/model/pushFrame.ts (live preview, stage, inspector) and server/src/services/pushframe.ts
(check_edit); tests: tests/test_pushframe.py, web/test/pushFrame.test.ts.
"""
import math

TOP, EYES, CHIN = 1.0, 0.12, 0.72      # x face-box width from its centre: head top (hair), eye line, chin
EYE_AT = 0.36                           # eye line at this fraction of the area height
MARGIN = 0.03                           # head room / chin room, fraction of the area height
CHIN_ROOM = 0.025                       # ... and at least this much room under the chin, fraction of the frame height
EDGE = 0.02                             # warning: the chin within this much of the bottom (fraction of the frame height)
FIT = 0.86                              # the head must fit in this much of the area height, else the footage shrinks
MIN_AUTO = 0.6                          # the automatic shrink stops at this x cover
LOW = 0.85                              # warning: the face centre below this fraction of the frame height
MAX_FRAMES = 600                        # stats over at most this many frames (evenly picked)


def clamp(x, a, b): return a if x < a else b if x > b else x


def percentile(vals, q):
    """numpy.percentile (linear) of a list."""
    v = sorted(vals); n = len(v)
    if n == 0: return 0.0
    p = (n - 1) * q / 100.0; i = int(math.floor(p)); j = min(n - 1, i + 1)
    return v[i] + (v[j] - v[i]) * (p - i)


def stats(faces):
    """(x, eyes, top, chin) of a list of faces (fx, fy, fw) px: the steady head the framing aims at."""
    if not faces: return None
    xs = [f[0] for f in faces]; eyes = [f[1] - EYES * f[2] for f in faces]
    tops = [f[1] - TOP * f[2] for f in faces]; chins = [f[1] + CHIN * f[2] for f in faces]
    return percentile(xs, 50), percentile(eyes, 50), percentile(tops, 10), percentile(chins, 90)


def face_stats(face):
    """stats of one face"""
    return stats([face])


def clip_frames(start, end, fps):
    """frame indices a clip [start, end) draws (render.apply_fx: start <= i / fps < end)"""
    i0 = int(math.ceil(start * fps - 1e-6)); i1 = int(math.ceil(end * fps - 1e-6))
    return i0, max(i0 + 1, i1)


def window_faces(face_at, shot_at, n, i, start, end, fps):
    """faces of the clip's frames in the same shot as frame i (at most MAX_FRAMES, evenly picked)"""
    i0, i1 = clip_frames(start, end, fps); i0 = max(0, min(n - 1, i0)); i1 = max(i0 + 1, min(n, i1))
    s = shot_at(min(n - 1, max(0, i)))
    step = max(1, int(math.ceil((i1 - i0) / MAX_FRAMES)))
    return [face_at(j) for j in range(i0, i1, step) if shot_at(j) == s]


def rebase(st, face0, face):
    """stats measured in frame-start px moved like the face moved since (camera moves of effects drawn earlier)"""
    if st is None: return None
    a = face[2] / max(1e-6, face0[2]); bx = face[0] - a * face0[0]; by = face[1] - a * face0[1]
    x, eyes, top, chin = st
    return a * x + bx, a * eyes + by, a * top + by, a * chin + by


def _keep(t, size, a0, a1):
    """the footage covers [a0, a1] (or, smaller than it, stays inside it)"""
    if size >= a1 - a0: return clamp(t, a1 - size, a0)
    return clamp(t, a0, a1 - size)


def fit(W, H, area, st, frame_x=0.0, frame_y=0.0, frame_zoom=1.0, pop=0.0):
    """(s, tx, ty): the footage (W x H) scaled by s and moved by (tx, ty) into area (x0, y0, x1, y1) px, framed on the
    head st = (x, eyes, top, chin) px (None: centred). frame_x / frame_y in fractions of the frame, frame_zoom x.
    pop (px, pop_rise): the top of the head rises that much over the area's top edge, the eyes stay inside."""
    ax0, ay0, ax1, ay1 = area; aw, ah = max(1.0, ax1 - ax0), max(1.0, ay1 - ay0)
    cov = max(aw / W, ah / H)
    s = cov
    pop = max(0.0, float(pop)) if st is not None else 0.0
    if st is not None:
        x, eyes, top, chin = st
        head = max(1.0, chin - top)
        if head * cov > (ah + pop) * FIT: s = max(cov * MIN_AUTO, (ah + pop) * FIT / head)
        elif pop > 0 and top < H:                               # lifting the head must not uncover the bottom: zoom in a little
            s = max(s, min(s * POP_ZOOM, (ah + pop) / (H - top)))
    s *= clamp(float(frame_zoom), 0.25, 4.0)
    if st is None:
        tx = (ax0 + ax1) / 2 - s * W / 2; ty = (ay0 + ay1) / 2 - s * H / 2
    else:
        tx = (ax0 + ax1) / 2 - s * x
        if pop > 0:
            ty = ay0 - pop - s * top                            # the top of the head over the edge by pop
            ty = max(ty, ay0 + MARGIN * ah - s * eyes)          # ... the eyes inside the area
        else:
            ty = ay0 + EYE_AT * ah - s * eyes
            ty = max(ty, ay0 + MARGIN * ah - s * top)
        ty = min(ty, ay1 - max(MARGIN * ah, CHIN_ROOM * H) - s * chin)
    tx += float(frame_x) * W; ty += float(frame_y) * H
    return s, _keep(tx, s * W, ax0, ax1), _keep(ty, s * H, ay0, ay1)


def needs_fill(W, H, area, s):
    """the footage leaves part of the area empty (shrunk below cover): it gets the blurred fill"""
    ax0, ay0, ax1, ay1 = area
    return s * W < (ax1 - ax0) - 0.5 or s * H < (ay1 - ay0) - 0.5


def at(xf, k):
    """the transform k of the way from the identity (the push animating in / out)"""
    s, tx, ty = xf
    return 1 + (s - 1) * k, tx * k, ty * k


def _num(o, k, d):
    v = o.get(k)
    try: return d if v in (None, '') else float(v)
    except (TypeError, ValueError): return d


def params(o):
    """(frame_x, frame_y, frame_zoom) of a clip's params"""
    return _num(o, 'frame_x', 0.0), _num(o, 'frame_y', 0.0), _num(o, 'frame_zoom', 1.0)


# ---------- pop-out: the top of the head over the panel ----------
POP_HEIGHT = 0.07       # default pop_height: the top of the head this much (fraction of the frame height) over the edge
POP_LO, POP_HI = 0.3, 0.7   # the matte's edge tightened to this range: no halo of the room over the panel
POP_W0, POP_W1 = 1.15, 1.6  # only around the head: x face widths from its centre, solid, then fading out by POP_W1
POP_BAND = 8            # px at 1080 wide under the edge the head also covers (the divider / accent line)
POP_ZOOM = 1.3          # fit: at most this much zoom-in so the lifted footage still covers the bottom of the area


def pop_rise(o, area, W, H):
    """px the top of the head rises over the panel edge: pop_height x H with pop_out on, 0 when off or when the area
    is not a full-width band under a panel (split-screen side by side or you first, media layouts other than top)"""
    v = o.get('pop_out')
    if v in (None, '') or str(v).strip().lower() not in ('1', 'true', 'yes', 'on'): return 0.0
    ax0, ay0, ax1, ay1 = area
    if ay0 < 1 or ax0 > 0.5 or ax1 < W - 0.5: return 0.0
    return clamp(_num(o, 'pop_height', POP_HEIGHT), 0.02, 0.25) * H


def pop_layer(c, fg, m, face, y1, k):
    """Put the person of `fg` (rows 0..y1 of the moved footage, H x W x 3 float) over c.img there, cut out by the moved
    matte `m` (same rows) with its edge tightened, only around the head (face = (x, y, w) px after the move), at k."""
    import numpy as np
    if y1 <= 0 or k <= 0.002: return
    a = np.clip((m - POP_LO) / (POP_HI - POP_LO), 0, 1); a = a * a * (3 - 2 * a)
    fx_, fw = face[0], max(1.0, face[2])
    d = np.abs(np.arange(c.W, dtype=np.float32) + 0.5 - fx_)
    wx = np.clip((d - POP_W0 * fw) / ((POP_W1 - POP_W0) * fw), 0, 1); wx = 1 - wx * wx * (3 - 2 * wx)
    a = (a * wx[None, :] * np.float32(k)).astype(np.float32)[..., None]
    dst = c.img[:y1]; dst *= 1 - a; dst += fg[:y1] * a


def pop_take(c, e, edge, k):
    """after the footage moved (push): keep what pop_draw needs for the rows over the panel edge `edge` (px)"""
    y1 = int(min(c.H, max(0, math.ceil(edge + POP_BAND * c.W / 1080))))
    e.state['_pop'] = (c.img[:y1].copy(), c.m[:y1].copy(), (c.fx, c.fy, c.fw), y1, k)


def pop_draw(c, e):
    """after the panel is drawn: the head over it (what pop_take kept), nothing without pop-out"""
    p = e.state.pop('_pop', None)
    if p is None: return
    fg, m, face, y1, k = p
    pop_layer(c, fg, m, face, y1, k)


def check(W, H, area, xf, face, pop=0.0):
    """What is wrong with the face once the footage sits in the area (None = fine): 'cut' (the chin leaves the area
    or the frame, or touches its bottom edge), 'low' (the face centre below LOW of the frame height), 'hidden' (the eyes
    under the panel; never with pop-out, where the head is drawn over the panel)."""
    s, tx, ty = xf; ax0, ay0, ax1, ay1 = area
    fx, fy, fw = face
    cy = s * fy + ty; chin = s * (fy + CHIN * fw) + ty; eyes = s * (fy - EYES * fw) + ty
    bottom = min(ay1, H)
    if chin > bottom - EDGE * H:
        return {'issue': 'cut', 'face_y': round(cy / H, 3), 'cut': round(max(0.0, min(1.0, (chin - bottom) / max(1.0, s * (TOP + CHIN) * fw))), 3)}
    if cy > LOW * H:
        return {'issue': 'low', 'face_y': round(cy / H, 3), 'cut': 0.0}
    if eyes < ay0 and not pop:
        return {'issue': 'hidden', 'face_y': round(cy / H, 3), 'cut': round(min(1.0, (ay0 - s * (fy - TOP * fw) - ty) / max(1.0, s * (TOP + CHIN) * fw)), 3)}
    return None


# ---------- the engine side: a frame context (vendor/fx.py Ctx) and a clip ----------
def ctx_stats(c, e):
    """steady head stats of clip e for frame c, in c's current px (cached per shot in e.state)"""
    face_at = getattr(c, 'face_at', None)
    face = (c.fx, c.fy, c.fw)
    if face_at is None: return face_stats(face)
    shot_at = c.shot_at; n = c.n
    i = getattr(c, 'frame', 0); key = ('pf', shot_at(min(n - 1, max(0, i))))
    if key not in e.state:
        e.state[key] = stats(window_faces(face_at, shot_at, n, i, e.start, e.end, c.fps))
    return rebase(e.state[key], face_at(min(n - 1, max(0, i))), face)


def warn(c, e, area, xf, pop=0.0):
    """record a framing problem of the settled layout on the frame (render warnings, check_edit)"""
    ws = getattr(c, 'warnings', None)
    if ws is None: return
    p = check(c.W, c.H, area, xf, (c.fx, c.fy, c.fw), pop)
    if p: ws.append({'fx': getattr(c, 'cur_fx', None) or e.name, 'kind': 'framing', 't': round(c.t, 2), **p})


def place_footage(c, xf, fill=False):
    """Move the picture, the person matte and the face by xf = (s, tx, ty). Outside the moved picture the edge rows
    are repeated (they end up under the panel), or with `fill` (the footage shrunk below the area) a blurred, darkened
    copy of the frame shows around it."""
    import cv2
    import numpy as np
    s, tx, ty = xf
    if abs(s - 1) < 1e-5 and abs(tx) < 0.5 and abs(ty) < 0.5: return
    W, H = c.W, c.H; M = np.float32([[s, 0, tx], [0, s, ty]])
    if fill:
        bg = _fill_bg(c.img, W, H)
        fg = cv2.warpAffine(c.img, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0))
        a = cv2.warpAffine(np.ones((H, W), np.float32), M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
        c.img = fg + bg * (1 - a)[..., None]                    # fg is premultiplied by a (black border)
    else:
        c.img = cv2.warpAffine(c.img, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    c.m = cv2.warpAffine(c.m, M, (W, H), flags=cv2.INTER_LINEAR)
    c.fx, c.fy, c.fw = s * c.fx + tx, s * c.fy + ty, s * c.fw


def _fill_bg(src, W, H):
    """the blurred, darkened frame shown around footage shrunk below its area"""
    import cv2
    import numpy as np
    small = cv2.resize(src, (W // 8, H // 8), interpolation=cv2.INTER_AREA)
    return cv2.resize(cv2.GaussianBlur(small, (0, 0), 6), (W, H)) * np.float32(0.5)


def footage_in(c, src, xf, rect, fill=False):
    """Draw the footage `src` (the frame as it was, H x W x 3 float) moved by xf into rect (x0, y0, x1, y1 int px) of
    c.img, in place (a split-screen pane); the person matte follows (nothing outside the rect), and the face."""
    import cv2
    import numpy as np
    s, tx, ty = xf; W, H = c.W, c.H; x0, y0, x1, y1 = rect
    if x1 <= x0 or y1 <= y0: return
    M = np.float32([[s, 0, tx - x0], [0, s, ty - y0]]); size = (x1 - x0, y1 - y0)
    dst = c.img[y0:y1, x0:x1]
    if fill:
        fg = cv2.warpAffine(src, M, size, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0))
        a = cv2.warpAffine(np.ones((H, W), np.float32), M, size, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
        dst[:] = fg + _fill_bg(src, W, H)[y0:y1, x0:x1] * (1 - a)[..., None]
    else:
        dst[:] = cv2.warpAffine(src, M, size, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    m = getattr(c, 'm', None)
    if m is not None:
        mm = np.zeros((H, W), np.float32); mm[y0:y1, x0:x1] = cv2.warpAffine(m, M, size, flags=cv2.INTER_LINEAR); c.m = mm
    c.fx, c.fy, c.fw = s * c.fx + tx, s * c.fy + ty, s * c.fw


def push(c, e, area, k):
    """Frame the footage of clip e into `area` (px) at animation k (0 = full frame, 1 = in the area): the steady
    smart framing plus the clip's frame_x / frame_y / frame_zoom. Records a warning when the settled layout cuts or
    buries the face. With pop-out the moved footage is kept for pop_draw (call it once the panel is drawn). Returns
    the settled transform."""
    pop = pop_rise(e.o, area, c.W, c.H)
    xf = fit(c.W, c.H, area, ctx_stats(c, e), *params(e.o), pop=pop)
    if k >= 0.999: warn(c, e, area, xf, pop)
    if k > 0: place_footage(c, at(xf, k), needs_fill(c.W, c.H, area, xf[0]))
    e.state.pop('_pop', None)
    if pop and k > 0: pop_take(c, e, area[1] * k, k)
    return xf

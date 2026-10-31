"""Effects that use a tracked object's mask (studio.objects) or the depth of the picture (studio.depth), registered
into the effects library on import.

  object-hide       blur, pixelate or cover the object (a logo, a screen, a plate)
  object-spotlight  everything but the object goes darker (and softer)
  object-outline    a glowing outline (and a light tint) that follows the object
  object-sticker    a cut-out copy of the object, bigger, with a white border and a shadow, placed on the frame
  object-front      the object stays in front of graphics that go behind the person (text behind=1, kinetic,
                    backdrop-word...): text BEHIND the object
  depth-focus       focus pull: the picture blurs with its distance from a focal plane that can be animated
  depth-front       everything nearer than a plane stays in front of graphics that go behind the person: a title
                    placed at a depth (in front of the wall, behind the desk and the person)
  photo-depth       a still photo as a slow 2.5D camera move: near things move more than far ones

The object and depth effects work on the picture itself, so they run first in the frame (render.OBJECT_FIRST, web
anim.ts): camera moves and transitions apply on top, and graphics drawn later go behind the object when they go
behind the person. Every blur here is the same quarter-size blur the live preview runs (web/src/preview/fx/objects.ts),
so live = export.
"""
import math
import os

import cv2
import numpy as np

from . import objects as OB
from .common import fx, workdir

F = fx()
effect, clamp = F.effect, F.clamp

OBJECT_FX = ('object-hide', 'object-spotlight', 'object-outline', 'object-sticker', 'object-front')
DEPTH_FX = ('depth-focus', 'depth-front', 'photo-depth')

_index = OB.index_cached


def _num(e, k, dflt):
    try:
        v = e.o.get(k, dflt)
        return float(dflt if v in (None, '') else v)
    except (TypeError, ValueError):
        return float(dflt)


def obj_mask(c, e):
    """The clip's object mask at this frame, output size (through the plan's framing), or None."""
    oid = str(e.o.get('object') or '').strip()
    if not oid:
        if 'warned' not in e.state and hasattr(c, 'warnings'):
            c.warnings.append({'fx': getattr(c, 'cur_fx', '?'), 't': round(c.t, 2), 'object': 'no object id: track_object first'})
            e.state['warned'] = 1
        return None
    d = _index(c.src)
    if not d:
        return None
    m = OB.mask_at(c.src, oid, c.frame, c.W, c.H, d)
    if m is None:
        return None
    if getattr(c, 'reframe', None):
        m = c.reframe(m)
    return m


def quarter_blur(x, sigma):
    """Gaussian blur at a quarter of the size (sigma in output px), back to full size: the live preview's
    Frame.blurred (bilinear down, separable gaussian, bilinear up)."""
    H, W = x.shape[:2]
    q = (max(4, round(W / 4)), max(4, round(H / 4)))
    s = max(0.3, sigma * q[0] / W)
    small = cv2.resize(x, q, interpolation=cv2.INTER_LINEAR)
    small = cv2.GaussianBlur(small, (0, 0), s, borderType=cv2.BORDER_REPLICATE)
    return cv2.resize(small, (W, H), interpolation=cv2.INTER_LINEAR)


def grown(m, px):
    """The mask grown by about px output pixels with a soft edge (blur, then the half-level moves outward)."""
    if px <= 0.5:
        return m
    b = quarter_blur(m, px * 0.5)
    return np.clip(b * 2.0, 0, 1)


def ramp(c, e, t_in, t_out):
    a = clamp(c.lt / t_in) if t_in > 0 else 1.0
    b = clamp((e.d - c.lt) / t_out) if t_out > 0 else 1.0
    return a * b


def _px(c, v):
    """px at 1080 wide -> output px"""
    return v * c.W / 1080


@effect('object-hide', 'blur, pixelate or cover a tracked object (a logo, a screen, a plate)')
def fx_object_hide(c, e):
    m = obj_mask(c, e)
    if m is None:
        return
    k = ramp(c, e, _num(e, 'fade', 0.0), _num(e, 'fade', 0.0))
    m = grown(m, _px(c, _num(e, 'grow', 8))) * np.float32(k)
    mode = str(e.o.get('mode', 'blur')).lower()
    if mode == 'pixelate':
        s = max(2.0, _px(c, _num(e, 'cell', 28)))
        ys = np.minimum(c.H - 1, ((np.arange(c.H) // s + 0.5) * s).astype(np.int32))
        xs = np.minimum(c.W - 1, ((np.arange(c.W) // s + 0.5) * s).astype(np.int32))
        other = c.img[ys][:, xs]
    elif mode == 'fill':
        col = np.array(F.rgb(e.o.get('color'), (17, 17, 17)), np.float32) / 255
        a = F.alpha(e.o.get('color'), 1.0)
        m = m * np.float32(a)
        other = np.broadcast_to(col, c.img.shape)
    else:
        other = quarter_blur(c.img, _px(c, _num(e, 'amount', 24)))
    c.img = (c.img * (1 - m[..., None]) + other * m[..., None]).astype(np.float32)


@effect('object-spotlight', 'everything but the tracked object goes darker')
def fx_object_spotlight(c, e):
    m = obj_mask(c, e)
    if m is None:
        return
    k = ramp(c, e, 0.3, 0.25)
    m = quarter_blur(m, _px(c, _num(e, 'feather', 18)))
    dim = clamp(_num(e, 'dim', 0.6)) * k
    blur = _num(e, 'blur', 0)
    rest = c.img
    if blur > 0:
        rest = quarter_blur(c.img, _px(c, blur * 12))
        rest = c.img * np.float32(1 - k) + rest * np.float32(k)
    m3 = m[..., None]
    base = c.img * m3 + rest * (1 - m3) if blur > 0 else c.img
    c.img = np.ascontiguousarray(base * (m3 + (1 - m3) * np.float32(1 - dim)), np.float32)


@effect('object-outline', 'a glowing outline that follows a tracked object')
def fx_object_outline(c, e):
    m = obj_mask(c, e)
    if m is None:
        return
    k = ramp(c, e, 0.25, 0.2)
    col = np.array(F.rgb(e.o.get('color'), (255, 214, 10)), np.float32) / 255
    a = F.alpha(e.o.get('color'), 1.0) * k
    w = _px(c, _num(e, 'width', 8))
    ring = np.clip(quarter_blur(m, w) * 3.0, 0, 1) * (1 - m)
    glow = _num(e, 'glow', 0.6)
    if glow > 0:
        ring = np.maximum(ring, np.clip(quarter_blur(m, w * 4) * 2.0, 0, 1) * (1 - m) * np.float32(glow * 0.6))
    tint = clamp(_num(e, 'tint', 0.12))
    al = (ring + m * np.float32(tint)) * np.float32(a)
    c.img = np.ascontiguousarray(c.img * (1 - al[..., None]) + col * al[..., None], np.float32)


@effect('object-sticker', 'a cut-out copy of a tracked object, bigger, with a border and a shadow')
def fx_object_sticker(c, e):
    m = obj_mask(c, e)
    if m is None:
        return
    # the centre of the object's box on this frame (the track's box path, as the live preview reads it); with the
    # plan's framing the box of the moved mask
    if getattr(c, 'reframe', None):
        ys, xs = np.nonzero(m > 0.5)
        if len(xs) < 4:
            return
        cx0, cy0 = (xs.min() + xs.max() + 1) / 2, (ys.min() + ys.max() + 1) / 2
    else:
        tr = OB.load_track(c.src, str(e.o.get('object')).strip())
        box = OB.box_at(None, tr, c.frame) if tr else None
        if not box:
            return
        cx0, cy0 = (box[0] + box[2]) / 2 * c.W, (box[1] + box[3]) / 2 * c.H
    pop = F.ease_back(c.lt / 0.35) if c.lt < 0.35 else 1.0
    out = clamp((e.d - c.lt) / 0.2)
    s = max(0.1, _num(e, 'scale', 1.5)) * pop
    tx = _num(e, 'x', 0.5) * c.W
    ty = _num(e, 'y', 0.3) * c.H
    rot = math.radians(_num(e, 'rotate', -4))
    border = _px(c, _num(e, 'border', 10))
    bcol = np.array(F.rgb(e.o.get('border_color'), (255, 255, 255)), np.float32) / 255
    shadow = clamp(_num(e, 'shadow', 0.45))
    # output px -> source px: q = c0 + R(-rot) (p - t) / s
    cs, sn = math.cos(rot), math.sin(rot)
    M = np.float32([[cs / s, sn / s, 0], [-sn / s, cs / s, 0]])
    M[:, 2] = np.float32([cx0, cy0]) - M[:, :2] @ np.float32([tx, ty])
    warp = lambda x, bm=cv2.BORDER_CONSTANT: cv2.warpAffine(x, M, (c.W, c.H), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=bm, borderValue=0)
    picture = warp(c.img, cv2.BORDER_REPLICATE)
    alpha = warp(m)
    ring = np.clip(quarter_blur(m, border / s) * 3.0, 0, 1) if border > 0 else m
    ring = warp(ring)
    sticker_a = np.maximum(alpha, ring) * np.float32(out)
    if shadow > 0:
        sh = quarter_blur(sticker_a, _px(c, 14))
        sh = cv2.warpAffine(sh, np.float32([[1, 0, _px(c, 10)], [0, 1, _px(c, 16)]]), (c.W, c.H), flags=cv2.INTER_LINEAR)
        c.img = c.img * (1 - (sh * np.float32(shadow))[..., None])
    col = picture * alpha[..., None] + bcol * (1 - alpha[..., None])
    c.img = np.ascontiguousarray(c.img * (1 - sticker_a[..., None]) + col * sticker_a[..., None], np.float32)


@effect('object-front', 'keeps a tracked object in front of graphics that go behind the person')
def fx_object_front(c, e):
    m = obj_mask(c, e)
    if m is None:
        return
    c.m = np.ascontiguousarray(np.maximum(c.m, m), np.float32)


OBJ_PARAM = {'key': 'object', 'type': 'text', 'default': '', 'label': 'Object',
             'help': 'id of a tracked object (track_object returns it; list_objects shows them)'}
FADE = {'key': 'fade', 'type': 'float', 'default': 0, 'min': 0, 'max': 2, 'label': 'Fade in/out (s)'}

fx_object_hide.spec = {
    'name': 'object-hide', 'label': 'Hide object', 'category': 'objects', 'track': 'overlay', 'default_duration': 3.0,
    'desc': 'Blurs, pixelates or covers a tracked object for as long as it is on screen (a logo, a screen, a number plate).',
    'params': [OBJ_PARAM,
               {'key': 'mode', 'type': 'enum', 'options': ['blur', 'pixelate', 'fill'], 'default': 'blur', 'label': 'Mode'},
               {'key': 'amount', 'type': 'float', 'default': 24, 'min': 4, 'max': 80, 'label': 'Blur', 'help': 'blur size, px at 1080 wide'},
               {'key': 'cell', 'type': 'float', 'default': 28, 'min': 6, 'max': 120, 'label': 'Pixel size', 'help': 'pixelate cell, px at 1080 wide'},
               {'key': 'color', 'type': 'color', 'default': '#111111', 'alpha': True, 'label': 'Colour', 'help': 'fill mode'},
               {'key': 'grow', 'type': 'float', 'default': 8, 'min': 0, 'max': 60, 'label': 'Grow', 'help': 'cover a little more than the object, px at 1080 wide'},
               FADE],
}
fx_object_spotlight.spec = {
    'name': 'object-spotlight', 'label': 'Object spotlight', 'category': 'objects', 'track': 'overlay', 'default_duration': 2.5,
    'desc': 'Everything but the tracked object goes darker (and optionally softer), so the eye goes to it.',
    'params': [OBJ_PARAM,
               {'key': 'dim', 'type': 'float', 'default': 0.6, 'min': 0, 'max': 1, 'label': 'Dim'},
               {'key': 'blur', 'type': 'float', 'default': 0, 'min': 0, 'max': 4, 'label': 'Blur the rest'},
               {'key': 'feather', 'type': 'float', 'default': 18, 'min': 0, 'max': 80, 'label': 'Feather', 'help': 'px at 1080 wide'}],
}
fx_object_outline.spec = {
    'name': 'object-outline', 'label': 'Object outline', 'category': 'objects', 'track': 'overlay', 'default_duration': 2.5,
    'desc': 'A glowing outline (and a light tint) that follows the tracked object: "look at this".',
    'params': [OBJ_PARAM,
               {'key': 'color', 'type': 'color', 'default': '#FFD60A', 'alpha': True, 'label': 'Colour'},
               {'key': 'width', 'type': 'float', 'default': 8, 'min': 2, 'max': 40, 'label': 'Width', 'help': 'px at 1080 wide'},
               {'key': 'glow', 'type': 'float', 'default': 0.6, 'min': 0, 'max': 1, 'label': 'Glow'},
               {'key': 'tint', 'type': 'float', 'default': 0.12, 'min': 0, 'max': 0.6, 'label': 'Tint'}],
}
fx_object_sticker.spec = {
    'name': 'object-sticker', 'label': 'Object sticker', 'category': 'objects', 'track': 'overlay', 'default_duration': 2.5,
    'desc': 'A live cut-out copy of the tracked object, bigger, with a white border and a shadow, popped onto the frame.',
    'params': [OBJ_PARAM,
               {'key': 'x', 'type': 'float', 'default': 0.5, 'min': 0, 'max': 1, 'label': 'X', 'help': 'centre, fraction of the frame width'},
               {'key': 'y', 'type': 'float', 'default': 0.3, 'min': 0, 'max': 1, 'label': 'Y', 'help': 'centre, fraction of the frame height'},
               {'key': 'scale', 'type': 'float', 'default': 1.5, 'min': 0.3, 'max': 4, 'label': 'Scale'},
               {'key': 'rotate', 'type': 'float', 'default': -4, 'min': -30, 'max': 30, 'label': 'Rotate (deg)'},
               {'key': 'border', 'type': 'float', 'default': 10, 'min': 0, 'max': 40, 'label': 'Border', 'help': 'px at 1080 wide'},
               {'key': 'border_color', 'type': 'color', 'default': '#FFFFFF', 'alpha': True, 'label': 'Border colour'},
               {'key': 'shadow', 'type': 'float', 'default': 0.45, 'min': 0, 'max': 1, 'label': 'Shadow'}],
}
fx_object_front.spec = {
    'name': 'object-front', 'label': 'Object in front', 'category': 'objects', 'track': 'overlay', 'default_duration': 3.0,
    'desc': 'Keeps the tracked object in front of graphics that go behind the person (text with behind=1, kinetic, '
            'backdrop-word): put it over the same stretch to tuck a title BEHIND the object.',
    'params': [OBJ_PARAM],
}


# ------------------------------------------------------------------------------------------------------------ depth

_DEPTH = {}


def _depth_index(video):
    """The depth cache of the video being rendered (re-read when it changes; None when nothing was sampled)."""
    from . import depth as DP
    f = workdir(video) / 'depth' / 'index.json'
    try:
        mt = f.stat().st_mtime_ns
    except OSError:
        return None, None
    hit = _DEPTH.get(str(video))
    if hit and hit[0] == mt:
        return hit[1], hit[2]
    import json
    d = json.loads(f.read_text(encoding='utf-8'))
    corr = DP.corrections(d) if d.get('samples') else {}
    _DEPTH[str(video)] = (mt, d, corr)
    return d, corr


def nearness(c, e):
    """(nearness 0-1 at output size, the person's nearness or None) of this frame, or (None, None)."""
    from . import depth as DP
    d, corr = _depth_index(c.src)
    if not d or not d.get('samples'):
        if 'warned' not in e.state and hasattr(c, 'warnings'):
            c.warnings.append({'fx': getattr(c, 'cur_fx', '?'), 't': round(c.t, 2), 'depth': 'no depth sampled here: call depth_at once on this stretch'})
            e.state['warned'] = 1
        return None, None
    n, p = DP.nearness_at(c.src, d, c.frame, c.W, c.H, getattr(c, 'shot_at', None), corr)
    if n is not None and getattr(c, 'reframe', None):
        n = c.reframe(n)
    return n, p


@effect('depth-focus', 'focus pull: the picture blurs with its distance from a focal plane')
def fx_depth_focus(c, e):
    n, p = nearness(c, e)
    if n is None:
        return
    focus = _num(e, 'focus', -1)
    if focus < 0:
        focus = p if p is not None else 0.8
    if p is not None and str(e.o.get('person', True)).lower() not in ('0', 'false', 'no'):
        n = n * (1 - c.m) + c.m * np.float32(p)              # the person: one depth, edges from the frame's matte
    rng = max(0.02, _num(e, 'range', 0.15))
    coc = np.clip((np.abs(n - np.float32(focus)) - rng / 2) / rng, 0, 1) * np.float32(ramp(c, e, 0.3, 0.3))
    blurred = quarter_blur(c.img, _px(c, _num(e, 'amount', 18)))
    c.img = np.ascontiguousarray(c.img * (1 - coc[..., None]) + blurred * coc[..., None], np.float32)


@effect('depth-front', 'everything nearer than a plane stays in front of graphics that go behind the person')
def fx_depth_front(c, e):
    n, _ = nearness(c, e)
    if n is None:
        return
    plane, soft = _num(e, 'plane', 0.6), max(0.005, _num(e, 'soft', 0.04))
    x = np.clip((n - (plane - soft)) / (2 * soft), 0, 1)
    c.m = np.ascontiguousarray(np.maximum(c.m, x * x * (3 - 2 * x)), np.float32)


MOVES = {'in': (0, 0, 1), 'out': (0, 0, -1), 'left': (-1, 0, 0.3), 'right': (1, 0, 0.3), 'up': (0, -1, 0.3), 'down': (0, 1, 0.3)}


def photo_layers(c, e):
    """(picture, nearness) of the clip's photo covering the output frame, cached on the clip."""
    st = e.state
    if 'photo' not in st:
        src = str(e.o.get('src') or '')
        img = cv2.imread(src, cv2.IMREAD_COLOR) if src and os.path.isfile(src) else None
        if img is None:
            st['photo'] = None
            return None
        from . import depth as DP
        from .effects_bg import _cover
        rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
        m = DP.still(src, workdir(c.src) / 'depth' / 'stills', lambda *a, **k: None)
        m = cv2.resize(m, (rgb.shape[1], rgb.shape[0]), interpolation=cv2.INTER_LINEAR)
        st['photo'] = (_cover(rgb, c.W, c.H).astype(np.float32) / 255, _cover(np.dstack([m] * 3), c.W, c.H)[..., 0].astype(np.float32) / 255)
    return st['photo']


@effect('photo-depth', 'a still photo as a slow 2.5D camera move: near things move more than far ones')
def fx_photo_depth(c, e):
    lay = photo_layers(c, e)
    if lay is None:
        return
    img, n = lay
    p = F.ease_inout(c.lt / e.d)
    dx, dy, dz = MOVES.get(str(e.o.get('move', 'in')).lower(), MOVES['in'])
    amt = clamp(_num(e, 'amount', 0.5), 0, 1.5)
    zoom = max(1.0, _num(e, 'zoom', 1.12))
    focus = _num(e, 'focus', 0.3)
    z = 1 + (zoom - 1) * (p if dz >= 0 else 1 - p) * (abs(dz) if dz else 0) + (zoom - 1) * 0.5 * (1 - abs(dz))
    ox, oy = dx * amt * 0.06 * (p * 2 - 1), dy * amt * 0.06 * (p * 2 - 1)
    xx, yy = F.grid(c)
    W, H = c.W, c.H
    k = 1 + (z - 1) * (0.4 + 0.6 * n) * (1 + amt * 0.5)
    sx = (W / 2 + (xx - W / 2) / k - ox * W * (n - focus)).astype(np.float32)
    sy = (H / 2 + (yy - H / 2) / k - oy * W * (n - focus)).astype(np.float32)
    out = cv2.remap(img, sx, sy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    a = ramp(c, e, _num(e, 'fade', 0.0), _num(e, 'fade', 0.0))
    c.img = np.ascontiguousarray(out if a >= 1 else c.img * (1 - a) + out * a, np.float32)
    c.m = c.m * np.float32(1 - a)                             # no person in the photo


fx_depth_focus.spec = {
    'name': 'depth-focus', 'label': 'Depth focus', 'category': 'objects', 'track': 'overlay', 'default_duration': 3.0,
    'desc': 'Focus pull: what is far from the focal plane goes soft. Keyframe focus to pull from the person to the '
            'background (or the other way). The depth of the stretch is sampled on first use (depth_at shows it).',
    'params': [{'key': 'focus', 'type': 'float', 'default': -1, 'min': -1, 'max': 1, 'step': 0.01, 'label': 'Focus',
                'help': 'depth kept sharp: 0 = farthest, 1 = nearest; -1 = the person'},
               {'key': 'range', 'type': 'float', 'default': 0.15, 'min': 0.02, 'max': 0.8, 'label': 'Depth of field', 'help': 'how deep the sharp band is'},
               {'key': 'amount', 'type': 'float', 'default': 18, 'min': 2, 'max': 60, 'label': 'Blur', 'help': 'px at 1080 wide'},
               {'key': 'person', 'type': 'bool', 'default': True, 'label': 'Person as one plane', 'help': 'the person keeps one depth with the edges of the person matte'}],
}
fx_depth_front.spec = {
    'name': 'depth-front', 'label': 'Depth in front', 'category': 'objects', 'track': 'overlay', 'default_duration': 3.0,
    'desc': 'Everything nearer than the plane stays in front of graphics that go behind the person (text with behind=1, '
            'kinetic, backdrop-word): a title placed at a depth, in front of the wall and behind the desk and the person.',
    'params': [{'key': 'plane', 'type': 'float', 'default': 0.6, 'min': 0, 'max': 1, 'step': 0.01, 'label': 'Plane', 'help': '0 = farthest, 1 = nearest (depth_at gives the depths)'},
               {'key': 'soft', 'type': 'float', 'default': 0.04, 'min': 0.005, 'max': 0.3, 'label': 'Softness'}],
}
fx_photo_depth.spec = {
    'name': 'photo-depth', 'label': 'Photo 2.5D move', 'category': 'objects', 'track': 'overlay', 'default_duration': 4.0,
    'desc': 'A still photo fills the frame and moves like a camera in 3D: near things move more than far ones. '
            'For photos, screenshots with depth, product shots.',
    'params': [{'key': 'src', 'type': 'media', 'default': '', 'label': 'Photo', 'help': 'an image file of the project'},
               {'key': 'move', 'type': 'enum', 'options': list(MOVES), 'default': 'in', 'label': 'Move'},
               {'key': 'amount', 'type': 'float', 'default': 0.5, 'min': 0, 'max': 1.5, 'label': 'Depth amount'},
               {'key': 'zoom', 'type': 'float', 'default': 1.12, 'min': 1, 'max': 1.5, 'label': 'Zoom'},
               {'key': 'focus', 'type': 'float', 'default': 0.3, 'min': 0, 'max': 1, 'label': 'Pivot depth', 'help': 'the depth that stays still while the camera moves'},
               {'key': 'fade', 'type': 'float', 'default': 0, 'min': 0, 'max': 2, 'label': 'Fade in/out (s)'}],
}

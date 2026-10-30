"""The `emoji` effect: an item of our own emoji and sticker library (studio/emoji.py, docs/EMOJI.md) in the flat or the
volume style, at any size, recoloured (color / color2 / color3 = the item's primary / secondary / accent, e.g. from
the brand kit), with an entrance: pop | bounce | wiggle | float | spin-in | burst | none. Same curves in the live
preview (web/src/preview/fx/emoji.ts)."""
import math, random

import cv2
import numpy as np
from PIL import Image

from . import emoji as E
from .common import fx
from .filters import flag, num
from .motion import anchor_point, ease_bounce, txt

F = fx()
effect, clamp, ease_out, ease_back = F.effect, F.clamp, F.ease_out, F.ease_back
ANIMS = ('pop', 'bounce', 'wiggle', 'float', 'spin-in', 'burst', 'none')
_IMG = {}


def colours(e):
    """The recolour params as {'p': (r, g, b), ...} (unset or unreadable ones are left out)."""
    out = {}
    for k, key in (('p', 'color'), ('s', 'color2'), ('a', 'color3')):
        if e.o.get(key) not in (None, ''):
            v = F.rgb(e.o.get(key), None)
            if v is not None: out[k] = tuple(int(c) for c in v[:3])
    return out


def emoji_img(name, style, size, cols, rim=False, shadow=True):
    """The finished sticker (cached): the drawing, an optional white die-cut rim, a soft drop shadow."""
    size = max(8, int(size)); key = (name, style, size, tuple(sorted(cols.items())), rim, shadow)
    if key in _IMG: return _IMG[key]
    im = E.image(name, style, size, cols)
    if im is None: im = E.image('question', style, size, {})
    if im is None: return None
    if rim:
        rk = max(2, int(size * 0.035)); a = np.asarray(im.split()[3])
        dil = cv2.GaussianBlur(cv2.dilate(a, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * rk + 1, 2 * rk + 1))), (0, 0), 1.0)
        pad = Image.new('RGBA', im.size, (255, 255, 255, 0)); pad.putalpha(Image.fromarray(dil)); pad.alpha_composite(im); im = pad
    if shadow: im = F.shadowed(im, max(2, int(size * 0.035)), max(1, int(size * 0.025)), 110)
    if len(_IMG) > 64: _IMG.clear()
    _IMG[key] = im
    return im


def motion(anim, lt, d, size, H, rot0):
    """(scale, rotation, dy, alpha) of the entrance + idle at local time lt; the exit is applied by the caller."""
    sc, rot, dy, al = 1.0, rot0, 0.0, clamp(lt / 0.06)
    if anim == 'pop': k = lt / 0.32; sc = 0.2 + 0.8 * ease_back(k); rot = rot0 + (1 - ease_out(k)) * 20
    elif anim == 'bounce': dy = -(1 - ease_bounce(lt / 0.6)) * H * 0.12
    elif anim == 'wiggle': sc = 0.3 + 0.7 * ease_back(lt / 0.25); rot = rot0 + 8 * math.sin(lt * 30) * math.exp(-max(0, lt - 0.25) * 1.5)
    elif anim == 'spin-in': k = lt / 0.5; sc = 0.1 + 0.9 * ease_back(k); rot = rot0 - 360 * (1 - ease_out(k)); al = clamp(lt / 0.12)
    elif anim == 'float': al = clamp(lt / 0.3); dy = (1 - ease_out(lt / 0.5)) * size * 0.25
    elif anim == 'none': al = 1.0
    if anim in ('pop', 'bounce', 'float', 'spin-in'): dy += math.sin(lt * 2.6) * size * 0.03; rot += 2.5 * math.sin(lt * 1.9)
    return sc, rot, dy, al


@effect('emoji', 'an emoji or sticker from our own library (faces, hands, hearts, symbols, money, time, business, clinic, food...) pops in, flat or 3D-style')
def fx_emoji(c, e):
    W = c.W; name = txt(e, 'name', 'smile'); style = txt(e, 'style', 'volume'); style = style if style in E.STYLES else 'volume'
    size = num(e, 'size', 0.18) * W; anim = txt(e, 'anim', 'pop'); cols = colours(e)
    rim = flag(e, 'outline', False); shadow = flag(e, 'shadow', True); behind = flag(e, 'behind', False); lt = c.lt
    x, y = anchor_point(c, e); rot0 = num(e, 'angle', 0); k_out = clamp((e.d - lt) / 0.22)
    if anim == 'burst':                                                            # a stream of small ones floats up
        n = int(num(e, 'count', 9)); rnd = random.Random(int(num(e, 'seed', 3)))
        parts = e.state.setdefault('burst', [(rnd.uniform(-0.6, 0.6), rnd.uniform(0, max(0.1, e.d - 1.0)), rnd.uniform(0.5, 1.0), rnd.uniform(-25, 25), rnd.uniform(0.8, 1.6)) for _ in range(n)])
        for dx, t0, s, r0, sp in parts:
            q = (lt - t0) / sp
            if q <= 0 or q >= 1: continue
            im = emoji_img(name, style, size * s * 0.5, cols, rim, shadow)
            if im is None: return
            F.place(c, im, x + dx * size + math.sin(q * 6 + r0) * size * 0.12, y - q * c.H * 0.32, 0.6 + 0.4 * ease_back(q / 0.2), r0 * (1 - q),
                    clamp(q / 0.08) * clamp((1 - q) / 0.3) * k_out, behind, not behind)
        return
    im = emoji_img(name, style, size, cols, rim, shadow)
    if im is None: return
    sc, rot, dy, al = motion(anim, lt, e.d, size, c.H, rot0)
    sc *= 0.6 + 0.4 * ease_out(k_out)
    F.place(c, im, x, y + dy, sc, rot, al * k_out, behind, not behind)

"""Motion graphics: animated titles, lower thirds, stickers, callouts, counters, progress bars, camera moves and
transitions. Registered into the effect library on import (studio.effects_pro imports this module).

Text
  text           animated title: anim=pop|spring|typewriter|highlight|slide|reveal|bounce|glitch|fade, out=fade|slide|pop|none,
                 per-line boxes (bg=box|pill), above the head / top / middle / bottom, optionally tucked behind you
  lower-third    name + role: style=clean|bar|glass|bold
  counter        a number counts up: style=big|pill|roll (odometer), K/M/% suffixes, prefix, label
Overlays
  sticker        hand-drawn doodles and small illustrations drawn in code (check, arrow, circle, underline, scribble, star,
                 sparkle, speech bubble, hard hat, calendar, clock, coin, cash, warning sign, tools, bulb...): jittered,
                 variable-width marker lines with round caps; anim=draw (lines draw on, colour fills in)|pop|bounce|float|wiggle|burst
  callout        circle / arrow / underline / box / brackets that follow your face or point at a spot, with a label (style=marker: hand-drawn)
  highlight-box  for screen recordings: spotlight (dim the rest) | outline | marker (highlighter), optional zoom
  progress-bar   thin bar (or chapter segments) across the top or bottom
  split-screen   a reference (photo, still or live clip) and you, top/bottom or side by side
Camera
  zoom-point     push in on a point or your face, hold, ease back
  shake          handheld / impact camera shake
  glitch         RGB split, slice displacement and scanlines (also works as a cut transition with `at`)
Transitions (put the clip across a cut; `at` = the cut time, default the middle). The other side of the cut is read
from the video itself (first frame after / last frame before the cut), so A and B really move together:
  push-transition  A is pushed out by B          dir=left|right|up|down
  slide            B slides in over A            dir
  spin             spin through the cut with rotational blur
  dissolve         cross-dissolve
  light-leak       warm light washes over the cut   style=warm|golden|pink|cool|rainbow
  flare            an anamorphic lens flare sweeps across the cut
"""
import math, random

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from .common import fx
from . import pushframe as PF
from .filters import buf, flag, frame, num

F = fx()
effect, clamp, ease_out, ease_back, ease_inout = F.effect, F.clamp, F.ease_out, F.ease_back, F.ease_inout
INK, WHITE = (18, 18, 20), (255, 255, 255)
FONTS = {'montb': 'montb', 'anton': 'anton', 'inter': 'uib', 'uib': 'uib', 'archivo': 'bold', 'bold': 'bold', 'serif': 'serif',
         'didone': 'didoneb', 'didoneb': 'didoneb', 'hand': 'hand', 'mono': 'mono', 'mont': 'mont'}
F.PRO_CARD_FX = tuple(dict.fromkeys(getattr(F, 'PRO_CARD_FX', ()) + ('split-screen',)))


def font_ref(v):
    """A font param: the effect's aliases ('inter', 'archivo', 'didone') to bundled kinds; catalogue families and user
    fonts ('Roboto:700', 'user:<name>') pass through to fx.font."""
    return FONTS.get(v, v) or 'montb'


def txt(e, k, d=''):
    v = e.o.get(k, d); return d if v is None else str(v)


def col(e, k, d):
    """Colour param -> an (r, g, b) F.Colour whose `.a` is its alpha (any format F.parse_colour accepts); else `d`."""
    v = F.rgb(e.o.get(k), None)
    return v if v is not None else tuple(d)


def ease_bounce(x):
    x = clamp(x); n, d = 7.5625, 2.75
    if x < 1 / d: return n * x * x
    if x < 2 / d: x -= 1.5 / d; return n * x * x + 0.75
    if x < 2.5 / d: x -= 2.25 / d; return n * x * x + 0.9375
    x -= 2.625 / d; return n * x * x + 0.984375


def env(c, e, t_in=0.2, t_out=0.2):
    return clamp(c.lt / t_in if t_in else 1) * clamp((e.d - c.lt) / t_out if t_out else 1)


def comp_np(c, arr, x, y, alpha=1.0, behind=False, guard=False):
    """Composite an RGBA uint8 numpy layer (no PIL round trip)."""
    if arr.shape[0] > 0 and arr.shape[1] > 0: F.comp(c, arr, x, y, alpha, behind, guard)


# ---------- text layout ----------
def glow_radius(size, glow):
    """Blur radius (px) of the glow around a word of this size; 0 = no glow (same formula in web/src/preview/raster.ts)."""
    return max(1, int(size * 0.22 * glow)) if glow > 0 else 0


def word_img(s, size, kind, fill, stroke=0, stroke_fill=INK, shadow=0, glow=0, glow_fill=(255, 214, 10)):
    """A word as RGBA plus the offset of its text origin (left, ascender) inside the image. glow (0-1): a soft halo of
    glow_fill around the letters, drawn under them (over the shadow)."""
    f = F.font(kind, size); bb = f.getbbox(s or ' ', stroke_width=stroke)
    gr = glow_radius(size, glow)
    pad = int(size * 0.12 + shadow * 2.5 + stroke + gr * 2.5) + 4
    w, h = max(1, bb[2] - bb[0]) + 2 * pad, max(1, bb[3] - bb[1]) + 2 * pad; ox, oy = pad - bb[0], pad - bb[1]
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    if shadow:
        sh = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        sa = F.ink((0, 0, 0, max(F.alpha_of(fill), F.alpha_of(stroke_fill) if stroke else 0)), 150)   # see-through text: lighter shadow
        ImageDraw.Draw(sh).text((ox, oy + shadow * 0.45), s, font=f, fill=sa, stroke_width=stroke, stroke_fill=sa)
        im = Image.alpha_composite(im, sh.filter(ImageFilter.GaussianBlur(shadow)))
    if gr:
        gl = Image.new('RGBA', (w, h), (0, 0, 0, 0)); gw = max(stroke, int(size * 0.04))
        ga = F.ink(tuple(glow_fill[:3]) + (int(255 * min(1.0, 0.45 + glow * 0.55)),), 255)
        ImageDraw.Draw(gl).text((ox, oy), s, font=f, fill=ga, stroke_width=gw, stroke_fill=ga)
        im = Image.alpha_composite(im, gl.filter(ImageFilter.GaussianBlur(gr)))
    F.draw_text(im, (ox, oy), s, f, fill, stroke, stroke_fill)
    return im, ox, oy


class Block:
    """Lines of words laid out once: each word knows its box inside the block (x, y = text origin)."""
    def __init__(self, lines, size, kind, max_w, align='center', lh=1.16, fit='shrink'):
        """fit: shrink = the size drops until the longest line fits max_w; wrap = lines break between words (clusters
        for scripts without spaces, textlayout.wrap) at the asked size, which drops only for a word wider than max_w."""
        self.kind = kind
        if fit == 'wrap':
            src = lines
            def lay(size): f = F.font(kind, size); return [l for line in src for l in F.TL.wrap(line, f.getlength, max_w)]
            lines = lay(size)
            while size > 12 and max(F.font(kind, size).getlength(l) for l in lines) > max_w: size = int(size * 0.94); lines = lay(size)
        while size > 12 and max(F.font(kind, size).getlength(l) for l in lines) > max_w: size = int(size * 0.94)
        self.size = size; f = F.font(kind, size); sp = f.getlength(' ')
        asc, desc = f.getmetrics(); self.lh = int(size * lh); self.asc = asc
        bb = f.getbbox('Hg'); self.top, self.bot = bb[1], bb[3]               # cap top / descender bottom below the line origin
        widths = [f.getlength(l) for l in lines]; self.w = int(max(widths) + 1); self.h = int(self.lh * (len(lines) - 1) + asc + desc * 0.6)
        self.words, self.lines = [], []
        for li, line in enumerate(lines):
            x = {'left': 0, 'right': self.w - widths[li]}.get(align, (self.w - widths[li]) / 2); y = li * self.lh
            self.lines.append((x, y, widths[li], line))
            if F.TL.has_rtl(line):                                     # right-to-left: words run from the right
                ws = [wd for wd in line.split(' ') if wd]
                xs, _ = F.TL.word_layout(ws, [f.getlength(wd) for wd in ws], sp)
                for wd, wx in zip(ws, xs): self.words.append(dict(s=wd, x=x + wx, y=y, w=f.getlength(wd), line=li))
                continue
            for wd in line.split(' '):
                if wd: self.words.append(dict(s=wd, x=x, y=y, w=f.getlength(wd), line=li))
                x += f.getlength(wd) + sp
        for j, w in enumerate(self.words): w['i'] = j

    def box(self, w, pad=0.12):
        """Word box (x0, y0, x1, y1) in block coordinates around the glyphs."""
        p = self.size * pad; return (w['x'] - p, w['y'] + self.top - p * 0.75, w['x'] + w['w'] + p, w['y'] + self.bot + p * 0.25)


def keep_inside(v, size, full, m):
    """Centre v of a block of this size moved so the block stays inside 0..full with margin m (centred if it cannot)."""
    lo, hi = size / 2 + m, full - size / 2 - m
    return full / 2 if lo > hi else min(max(v, lo), hi)


def text_anchor(c, e, bw, bh, default='auto'):
    """Centre of a text block: auto (above the head, else the lower part), top, middle, bottom, above-head, custom x/y
    (the centre; a long block is kept inside the frame)."""
    W, H = c.W, c.H; pos = txt(e, 'pos', default); m = H * 0.06
    if pos == 'custom' or ('x' in e.o and 'y' in e.o and pos == 'auto' and e.o.get('x') not in (None, '')):
        return keep_inside(num(e, 'x', 0.5) * W, bw, W, W * 0.02), keep_inside(num(e, 'y', 0.5) * H, bh, H, H * 0.02)
    head_top = c.fy - c.fw * 1.3
    if pos == 'top': return W / 2, m * 1.6 + bh / 2
    if pos == 'middle': return W / 2, H / 2
    if pos == 'bottom': return W / 2, H * 0.80
    if pos == 'above-head' or (pos == 'auto' and head_top - m > bh * 0.8):
        return W / 2, max(m + bh / 2, head_top - H * 0.02 - bh / 2)
    return W / 2, min(H * 0.80, max(c.fy + c.fw * 1.9, H * 0.66))


# ---------- text ----------
def glitch_rgba(arr, rng, amt):
    """RGB split + displaced slices on an RGBA uint8 layer."""
    h, w = arr.shape[:2]; out = arr.copy(); s = int(amt * max(4, w * 0.02))
    if s:
        out[:, s:, 0] = arr[:, :-s, 0]; out[:, :w - s, 2] = arr[:, s:, 2]
        a = np.maximum(out[..., 3], np.maximum(np.pad(arr[:, :-s, 3], ((0, 0), (s, 0))), np.pad(arr[:, s:, 3], ((0, 0), (0, s)))))
        out[..., 3] = a
    for _ in range(int(1 + amt * 5)):
        y0 = int(rng.uniform(0, h)); hh = int(rng.uniform(2, max(3, h * 0.18))); off = int(rng.uniform(-1, 1) * amt * w * 0.08)
        out[y0:y0 + hh] = np.roll(out[y0:y0 + hh], off, 1)
    return out


@effect('text', 'animated title: pop, typewriter, word highlight, slide-up, bar reveal, bounce, glitch or fade, with optional boxes')
def fx_text(c, e):
    W, H = c.W, c.H; u = W / 1080
    lines = [l.strip() for l in txt(e, 'text', 'Your title here').split('|') if l.strip()] or [' ']
    if flag(e, 'upper', False): lines = [l.upper() for l in lines]
    kind = font_ref(txt(e, 'font', 'montb')); anim = txt(e, 'anim', 'pop'); out = txt(e, 'out', 'fade')
    fill, acc = col(e, 'color', WHITE), col(e, 'accent', (255, 214, 10)); bg = txt(e, 'bg', 'none')
    if 'blk' not in e.state:
        b = Block(lines, int(num(e, 'size', 0.095) * W), kind, W * 0.86, txt(e, 'align', 'center'), fit=txt(e, 'fit', 'shrink'))
        sh = 0 if bg in ('box', 'pill') else max(2, int(b.size * 0.13)); st = max(0, int(num(e, 'stroke', 0) * b.size))
        hl_col = col(e, 'hl_text', INK); gl = clamp(num(e, 'glow', 0)); glc = col(e, 'glow_color', (255, 214, 10))
        for w in b.words:
            w['im'] = word_img(w['s'], b.size, kind, fill, st, INK, sh, gl, glc)
            w['acc'] = word_img(w['s'], b.size, kind, hl_col if anim == 'highlight' else acc, st, INK, 0 if anim == 'highlight' else sh, 0 if anim == 'highlight' else gl, glc)
        e.state['blk'] = b
    b = e.state['blk']; S = b.size
    cx, cy = text_anchor(c, e, b.w, b.h)
    bx, by = cx - b.w / 2, cy - b.h / 2
    behind = flag(e, 'behind', False); guard = not behind
    lt, d = c.lt, e.d; n = len(b.words)
    t_out = num(e, 'out_time', 0.24) if out != 'none' else 0.0
    q_out = clamp((d - lt) / t_out) if t_out else 1.0                      # 1 -> 0 over the exit
    times = [float(t) - e.start for t in txt(e, 'times', '').split('|') if t.strip()]
    span = num(e, 'speed', 0) or max(0.3, min(d * 0.65, 0.32 * n))           # seconds over which words arrive
    starts = times + [span * j / max(1, n) for j in range(len(times), n)] if anim in ('highlight', 'pop', 'bounce', 'spring') else [0] * n
    # per-line background boxes (TikTok-style), drawn under the words
    if bg in ('box', 'pill'):
        bgc = col(e, 'bg_color', (255, 255, 255) if fill != WHITE else (16, 16, 18)); bga = num(e, 'bg_opacity', 0.92)
        f = F.font(b.kind, S); typed = int(lt * _cps(e, b)) if anim == 'typewriter' else 0
        for li, (lx, ly, lw, line) in enumerate(b.lines):
            ph = (b.bot - b.top) + S * 0.42; r = ph / 2 if bg == 'pill' else S * 0.18; sx = 1.0
            if anim == 'typewriter':                                     # the box grows with the typed text
                n = min(len(line), max(0, typed - sum(len(l[3]) for l in b.lines[:li])))
                if n <= 0: continue
                pw = f.getlength(line[:n]) + S * 0.55; k = 1.0; rtl_tw = F.TL.para_dir(line) == 'R'
            else:
                pw = lw + S * 0.55
                t0 = 0.09 * li if anim == 'slide' else starts[min(len(starts) - 1, sum(1 for w in b.words if w['line'] < li))] if anim in ('pop', 'bounce', 'spring') else 0.04 * li
                k = ease_out((lt - t0) / 0.25)
                if anim in ('slide', 'pop', 'bounce', 'spring'): sx = 0.6 + 0.4 * k
            k *= q_out if out in ('fade', 'slide', 'pop') else 1
            if k <= 0: continue
            if anim == 'reveal': pw = max(ph, pw * ease_inout((lt - 0.05) / 0.5))
            key = ('bg', li, int(pw), int(ph))
            if key not in e.state:
                if len(e.state) > 300: [e.state.pop(k_) for k_ in [k_ for k_ in e.state if isinstance(k_, tuple) and k_[0] == 'bg']]
                e.state[key] = F.rrect(pw, ph, r, F.ink(bgc, int(255 * bga)))        # box colour alpha x box opacity
            im = e.state[key]
            if anim == 'typewriter' and rtl_tw: x = bx + lx + lw + S * 0.275 - pw / 2
            else: x = bx + lx - S * 0.275 + pw / 2 if anim in ('typewriter', 'reveal') else bx + lx + lw / 2
            if sx < 1: im = im.resize((max(1, int(im.width * sx)), im.height), Image.BILINEAR)
            F.place(c, im, x, by + ly + (b.top + b.bot) / 2 + S * 0.02, 1, 0, k, behind, guard)
    if anim in ('reveal', 'glitch', 'fade', 'slide') or anim == 'typewriter':
        return _text_block(c, e, b, anim, out, bx, by, q_out, behind, guard, acc)
    # word-level animations: pop, bounce, highlight
    active = max([j for j in range(n) if starts[j] <= lt] or [0])
    if anim == 'highlight':
        boxes = [b.box(w) for w in b.words]; j = active; prev = max(0, j - 1)
        q = ease_out((lt - starts[j]) / 0.12) if j else 1.0
        x0, y0, x1, y1 = [p + (cc - p) * q for p, cc in zip(boxes[prev], boxes[j])]
        key = ('hb', int(x1 - x0), int(y1 - y0))
        if key not in e.state: e.state[key] = F.rrect(x1 - x0, y1 - y0, S * 0.16, F.ink(acc))
        if lt >= starts[0] - 0.05:
            F.place(c, e.state[key], bx + (x0 + x1) / 2, by + (y0 + y1) / 2, 1, 0, ease_out((lt - starts[0] + 0.05) / 0.1) * q_out, behind, guard)
    for w in b.words:
        j = w['i']; t0 = starts[j]; im, ox, oy = w['acc'] if (anim == 'highlight' and j == active and lt >= t0) else w['im']
        sc, dy, rot, al = 1.0, 0.0, 0.0, 1.0
        if anim == 'pop':
            if lt < t0: continue
            k = (lt - t0) / 0.28; sc = 0.35 + 0.65 * ease_back(k); al = clamp(k * 3); rot = (1 - ease_out(k)) * (-6 if j % 2 else 6)
        elif anim == 'spring':                                          # rises and settles on a real spring (overshoot)
            if lt < t0: continue
            from .effects_cine import spring
            k = spring((lt - t0) / 0.2, 0.22); sc = 0.55 + 0.45 * k; dy = (1 - k) * S * 0.55; al = clamp((lt - t0) / 0.07)
        elif anim == 'bounce':
            if lt < t0: continue
            k = clamp((lt - t0) / 0.5); dy = -(1 - ease_bounce(k)) * S * 2.2; al = clamp(k * 5)
        elif anim == 'highlight':
            al = clamp(lt / 0.18)
        if out == 'pop': sc *= 0.2 + 0.8 * ease_out(q_out)
        elif out == 'slide': dy += (1 - ease_inout(q_out)) * S * 0.8
        al *= q_out if out in ('fade', 'slide', 'pop') else 1
        if al <= 0: continue
        x = bx + w['x'] - ox + im.width / 2; y = by + w['y'] - oy + im.height / 2 + dy
        F.place(c, im, x, y, sc, rot, al, behind, guard)


def _cps(e, b):
    """Typewriter speed: characters per second (default: the text is typed in the first 60% of the clip)."""
    return num(e, 'cps', 0) or max(12.0, sum(len(l[3]) for l in b.lines) / max(0.4, e.d * 0.6))


def _line_img(e, b, li, which='im'):
    key = ('line', li, which)
    if key not in e.state:
        lx, ly, lw, _ = b.lines[li]; ws = [w for w in b.words if w['line'] == li]
        pads = [w[which][0].width for w in ws]
        canvas = Image.new('RGBA', (int(lw + max(pads) + b.size), int(b.lh + b.size)), (0, 0, 0, 0)); o = int(b.size * 0.5)
        for w in ws:
            im, ox, oy = w[which]; canvas.alpha_composite(im, (int(w['x'] - lx - ox + o), int(o - oy)))
        e.state[key] = (np.asarray(canvas), lx - o, ly - o)
    return e.state[key]


def _block_img(e, b, which='im'):
    key = ('block', which)
    if key not in e.state:
        o = int(b.size * 0.5); canvas = Image.new('RGBA', (b.w + 2 * o + b.size, b.h + 2 * o), (0, 0, 0, 0))
        for li in range(len(b.lines)):
            arr, x, y = _line_img(e, b, li, which); canvas.alpha_composite(Image.fromarray(arr), (int(x + o), int(y + o)))
        e.state[key] = (np.asarray(canvas), -o, -o)
    return e.state[key]


def _text_block(c, e, b, anim, out, bx, by, q_out, behind, guard, acc):
    lt, S = c.lt, b.size; al = q_out if out in ('fade', 'slide', 'pop') else 1.0
    if anim == 'typewriter':
        n = int(lt * _cps(e, b)); shown = 0; f = F.font(b.kind, S); caret = None
        for li, (lx, ly, lw, line) in enumerate(b.lines):
            k = min(len(line), max(0, n - shown)); shown += len(line)
            if k <= 0: break
            key = ('tw', li, k)
            if key not in e.state:
                e.state[key] = word_img(line[:k], S, b.kind, col(e, 'color', WHITE), 0, INK, max(2, int(S * 0.09)) if txt(e, 'bg', 'none') == 'none' else 0)
            im, ox, oy = e.state[key]
            rtl = F.TL.para_dir(line) == 'R'                            # right-to-left text is typed from the right
            tx = bx + lx + (lw - f.getlength(line[:k]) if rtl else 0)
            F.place(c, im, tx - ox + im.width / 2, by + ly - oy + im.height / 2, 1, 0, al, behind, guard)
            caret = (tx - S * 0.06 - max(3, int(S * 0.07)) if rtl else tx + f.getlength(line[:k]) + S * 0.06, by + ly)
        if caret and (int(lt * 2.4) % 2 == 0 or n < sum(len(l[3]) for l in b.lines)):
            cw = max(3, int(S * 0.07)); im = F.rrect(cw, b.asc * 1.05, cw / 2, F.ink(acc))
            F.place(c, im, caret[0] + cw / 2, caret[1] + b.asc * 0.55, 1, 0, al, behind, guard)
        return
    if anim == 'slide':                                                 # each line rises out of its own mask
        for li in range(len(b.lines)):
            arr, x, y = _line_img(e, b, li); h = arr.shape[0]
            k = ease_out((lt - 0.09 * li) / 0.42)
            if out == 'slide': k = min(k, ease_inout(q_out))
            dy = int((1 - k) * h * 0.85)
            if h - dy <= 0: continue
            comp_np(c, arr[:h - dy], bx + x, by + y + dy, al if out != 'slide' else 1.0, behind, guard)
        return
    arr, x, y = _block_img(e, b)
    if anim == 'fade':
        k = ease_out(lt / 0.35); comp_np(c, arr, bx + x, by + y + (1 - k) * S * 0.25, k * al, behind, guard); return
    if anim == 'reveal':                                                # an accent bar wipes across and leaves the text behind it
        h, w = arr.shape[:2]; p = ease_inout((lt - 0.05) / 0.5); p = min(p, ease_inout(q_out)) if out != 'none' else p
        bar_w = max(4, int(S * 0.13)); xr = int(w * p)
        if xr > 0: comp_np(c, arr[:, :xr], bx + x, by + y, 1.0, behind, guard)
        grow = clamp(lt / 0.12) * (1 if p < 0.999 else clamp(1 - (lt - 0.55) / 0.15))
        if grow > 0:
            bh = int(b.h * 1.15 * grow) + 1; bar = np.zeros((bh, bar_w, 4), np.uint8); bar[..., :3] = acc; bar[..., 3] = F.alpha_of(acc)
            comp_np(c, bar, bx + x + xr - bar_w / 2, by + b.h / 2 - bh / 2, 1.0, behind, guard)
        return
    if anim == 'glitch':
        rng = np.random.default_rng(int(round(c.t * 30)) + 17); burst = lt < 0.45 or (rng.random() < 0.06)
        amt = (1 - clamp(lt / 0.45)) * 0.9 + (0.35 if burst and lt >= 0.45 else 0)
        if q_out < 1: amt = max(amt, 1 - q_out)
        a2 = glitch_rgba(arr, rng, amt) if amt > 0.02 else arr
        flick = 1.0 if amt < 0.3 or rng.random() > 0.25 else 0.35
        comp_np(c, a2, bx + x + rng.uniform(-1, 1) * amt * S * 0.15, by + y, flick * (al if out != 'glitch' else 1), behind, guard)


# ---------- frosted panel ----------
def frosted(c, e, x0, y0, w, h, r, tint=(20, 20, 24), amt=0.18, dark=0.35):
    """Frosted glass made from the frame behind it, blurred at 1/4 size (a fraction of F.glass's cost).
    Returns (RGBA PIL panel, RGBA PIL shadow, shadow pad); mask and shadow are cached per size."""
    W, H = c.W, c.H; w, h = int(w), int(h); pad = max(8, h // 3)
    xf = getattr(c, 'xf', None)                       # moved / scaled by the clip's layer transform: made from what is under it there
    s = xf[0] if xf else 1.0
    if xf: x0, y0 = x0 * s + xf[1], y0 * s + xf[2]
    x0, y0 = int(x0), int(y0); sw, sh, sp = max(1, int(round(w * s))), max(1, int(round(h * s))), max(1, int(round(pad * s)))
    xa, ya, xb, yb = max(0, x0 - sp), max(0, y0 - sp), min(W, x0 + sw + sp), min(H, y0 + sh + sp)
    reg = np.zeros((sh + 2 * sp, sw + 2 * sp, 3), np.float32)
    if xb > xa and yb > ya: reg[ya - (y0 - sp):yb - (y0 - sp), xa - (x0 - sp):xb - (x0 - sp)] = c.img[ya:yb, xa:xb]
    if (sw, sh, sp) != (w, h, pad): reg = cv2.resize(reg, (w + 2 * pad, h + 2 * pad), interpolation=cv2.INTER_AREA if s > 1 else cv2.INTER_LINEAR)
    q = 4; sm = cv2.resize(reg, (max(2, reg.shape[1] // q), max(2, reg.shape[0] // q)), interpolation=cv2.INTER_AREA)
    sm = cv2.GaussianBlur(sm, (0, 0), max(1.5, h / q / 10))
    up = cv2.resize(sm, (reg.shape[1], reg.shape[0]), interpolation=cv2.INTER_LINEAR)[pad:pad + h, pad:pad + w]
    up = np.clip(up * (1 - dark) * (1 - amt) + np.float32(tint) / 255 * amt, 0, 1)
    key = ('frost', w, h, int(r))
    if key not in e.state:
        m = Image.new('L', (w, h), 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, w - 1, h - 1], int(r), fill=242)
        rim = Image.new('RGBA', (w, h), (0, 0, 0, 0)); ImageDraw.Draw(rim).rounded_rectangle([1, 1, w - 2, h - 2], int(r), outline=(255, 255, 255, 110), width=max(2, c.W // 540))
        sp = max(6, h // 5); sh = Image.new('RGBA', (w + 2 * sp, h + 2 * sp), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle([sp, sp + sp // 3, sp + w, sp + h + sp // 3], int(r), fill=(0, 0, 0, 105))
        e.state[key] = (np.asarray(m), rim, sh.filter(ImageFilter.GaussianBlur(sp / 2.5)), sp)
    m, rim, sh, sp = e.state[key]
    im = Image.fromarray(np.dstack([(up * 255 + 0.5).astype(np.uint8), m]), 'RGBA'); im.alpha_composite(rim)
    return im, sh, sp


# ---------- lower third ----------
def _lt_fit(s, kind, size, avail, style, is_name, u):
    """Size of a lower third's name / role shrunk until it fits the frame with its bar, box or pill (avail = W - margins)."""
    while size > 12:
        f = F.font(kind, size); bb = f.getbbox('Hg'); h = bb[3] - bb[1]
        extra = (max(4, int(9 * u)) + 24 * u if style == 'clean' else h * (1.1 if is_name else 1.6) if style == 'bar'
                 else 84 * u if style == 'glass' else 0 if is_name else h * 1.6)
        if f.getlength(s) + extra <= avail: break
        size *= 0.94
    return size


@effect('lower-third', 'name and role title slides in at the bottom: clean, bar, glass or bold style')
def fx_lower_third(c, e):
    W, H = c.W, c.H; u = W / 1080; style = txt(e, 'style', 'clean'); lt = c.lt
    name, role = txt(e, 'name', 'Your Name'), txt(e, 'title', 'Creator · Studio')
    if style == 'bold': name = name.upper()
    acc = col(e, 'accent', (255, 214, 10)); right = txt(e, 'side', 'left') == 'right'
    k_out = ease_inout(clamp((e.d - lt) / 0.35)); mx = W * 0.065; yc = H * num(e, 'y', 0.80)
    on_acc = INK if sum(acc) > 450 else WHITE
    nk, ns = ('anton', 0.085 * W) if style == 'bold' else ('uib', 0.062 * W)
    rk, rs = ('uim' if style == 'glass' else 'uib'), 0.038 * W                    # role: bold weight reads over busy shots
    ns, rs = _lt_fit(name, nk, ns, W - 2 * mx, style, True, u), _lt_fit(role, rk, rs, W - 2 * mx, style, False, u)
    if 'lt' not in e.state:
        sh = int(5 * u) if style == 'clean' else 0
        e.state['lt'] = (word_img(name, ns, nk, on_acc if style == 'bar' else WHITE, 0, INK, sh),
                         word_img(role, rs, rk, INK if style == 'bar' else on_acc if style == 'bold' else (245, 245, 247), 0, INK, int(6 * u) if style == 'clean' else 0))
    (ni, nox, noy), (ri, rox, roy) = e.state['lt']
    arrs = e.state.get('lt_np') or e.state.setdefault('lt_np', (np.asarray(ni), np.asarray(ri)))
    fn, fr = F.font(nk, ns), F.font(rk, rs); bn, br = fn.getbbox('Hg'), fr.getbbox('Hg')
    tw_n, tw_r = fn.getlength(name), fr.getlength(role)
    nh, rh = bn[3] - bn[1], br[3] - br[1]                                  # glyph heights (cap top to descender)

    def put(im, ox, oy, x, y, al=1.0, clip=None):
        """Draw text whose glyph box starts at (x, y); clip = mask edge it slides out from."""
        arr = arrs[0] if im is ni else arrs[1] if im is ri else np.asarray(im); xx, yy = x - ox, y - oy
        if clip is not None:
            if not right:
                cut = int(clip - xx)
                if cut >= arr.shape[1]: return
                if cut > 0: arr = arr[:, cut:]; xx += cut
            else:
                keep = int(clip - xx)
                if keep <= 0: return
                arr = arr[:, :keep]
        comp_np(c, arr, xx, yy, al, False, True)

    if style == 'clean':                                                   # accent bar grows, text slides out from behind it
        gap = rh * 0.55; bar_h = nh + gap + rh + 0.3 * nh; bw = max(4, int(9 * u)); x0 = mx if not right else W - mx - bw
        top = yc - bar_h / 2; gk = ease_out(lt / 0.28) * k_out
        if gk > 0:
            bar = np.zeros((max(1, int(bar_h * gk)), bw, 4), np.uint8); bar[..., :3] = acc; bar[..., 3] = F.alpha_of(acc)
            comp_np(c, bar, x0, top + bar_h * (1 - gk) / 2, 1, False, True)
        tx = x0 + bw + 24 * u if not right else x0 - 24 * u
        for im, ox, oy, tw, y, t0, bb in ((ni, nox, noy, tw_n, top + 0.12 * nh, 0.16, bn), (ri, rox, roy, tw_r, top + 0.12 * nh + nh + gap, 0.28, br)):
            k = min(ease_out((lt - t0) / 0.42), k_out)
            if k <= 0: continue
            x = tx - (1 - k) * (tw + 40 * u) if not right else tx - tw + (1 - k) * (tw + 40 * u)
            put(im, ox, oy, x, y - bb[1], 1.0, tx)
        return
    if style == 'bar':                                                     # two stacked boxes wipe in, text fades up
        ph_n, ph_r = nh * 1.75, rh * 2.1; pw_n, pw_r = tw_n + nh * 1.1, tw_r + rh * 1.6
        y_n = yc - (ph_n + ph_r) / 2; y_r = y_n + ph_n
        for pw, ph, y, fill, im, ox, oy, tw, bb, t0 in ((pw_n, ph_n, y_n, acc, ni, nox, noy, tw_n, bn, 0.0), (pw_r, ph_r, y_r, WHITE, ri, rox, roy, tw_r, br, 0.14)):
            k = min(ease_out((lt - t0) / 0.38), k_out)
            if k <= 0: continue
            key = ('barbox', int(pw), int(ph), fill)
            if key not in e.state: e.state[key] = np.asarray(F.rrect(pw, ph, 6 * u, F.ink(fill)))
            box = e.state[key]; wk = max(1, int(box.shape[1] * k)); x0 = mx if not right else W - mx - pw
            comp_np(c, box[:, :wk] if not right else box[:, box.shape[1] - wk:], x0 if not right else x0 + pw - wk, y, 1, False, True)
            if k > 0.55: put(im, ox, oy, x0 + (pw - tw) / 2, y + (ph - (bb[3] - bb[1])) / 2 - bb[1], clamp((k - 0.55) / 0.3))
        return
    if style == 'glass':                                                   # frosted panel made from the shot behind it
        pad = 34 * u; gap = rh * 0.6; pw = max(tw_n, tw_r) + 2 * pad + 16 * u; ph = nh + gap + rh + 2 * pad
        x0 = mx if not right else W - mx - pw; k = min(ease_out(lt / 0.4), k_out)
        if k <= 0: return
        g, gs, sp = frosted(c, e, x0, yc - ph / 2, pw, ph, 28 * u)
        with F.over(g, acc) as d: d.rounded_rectangle([pad * 0.55, pad, pad * 0.55 + 6 * u, ph - pad], 3 * u, fill=F.ink(acc))
        g.alpha_composite(ni, (int(pad + 16 * u - nox), int(pad - bn[1] - noy))); g.alpha_composite(ri, (int(pad + 16 * u - rox), int(pad + nh + gap - br[1] - roy)))
        sc_ = 0.94 + 0.06 * k; yy_ = yc + (1 - k) * 40 * u
        F.place(c, gs, x0 + pw / 2, yy_, sc_, 0, k, guard=True); F.place(c, g, x0 + pw / 2, yy_, sc_, 0, k, guard=True)
        return
    # bold: a huge name rises out of a mask, the role pops in an accent pill
    k = min(ease_out(lt / 0.45), k_out); arr = np.asarray(ni); h = arr.shape[0]; dy = int((1 - k) * h * 0.8)
    x = (mx if not right else W - mx - tw_n) - nox; y = yc - nh - bn[1] - noy
    if h - dy > 0: comp_np(c, arr[:h - dy], x, y + dy, 1, False, True)
    k2 = ease_back((lt - 0.25) / 0.35) * k_out
    if k2 > 0:
        pw, ph = tw_r + rh * 1.6, rh * 2.0; key = ('pill', int(pw), int(ph))
        if key not in e.state:
            pl = F.rrect(pw, ph, ph / 2, F.ink(acc)); pl.alpha_composite(ri, (int(rh * 0.8 - rox), int((ph - rh) / 2 - br[1] - roy))); e.state[key] = pl
        F.place(c, e.state[key], (mx if not right else W - mx - pw) + pw / 2, yc + ph * 0.85, 0.6 + 0.4 * k2, 0, clamp(k2 * 2), guard=True)


# ---------- progress bar ----------
@effect('progress-bar', 'a thin progress bar (or chapter segments) fills along the top or bottom of the frame')
def fx_progress_bar(c, e):
    W, H = c.W, c.H; u = W / 1080
    t0 = num(e, 'from', e.start) if e.o.get('from') not in (None, '') else e.start
    t1 = num(e, 'to', e.end) if e.o.get('to') not in (None, '') else e.end
    p = clamp((e.start + c.lt - t0) / max(1e-3, t1 - t0))
    h = max(2, int(num(e, 'height', 10) * u)); m = int(num(e, 'margin', 0) * u); al = env(c, e, 0.2, 0.2)
    y = m if txt(e, 'pos', 'bottom') == 'top' else H - m - h
    acc, trk = col(e, 'color', (255, 214, 10)), col(e, 'track_color', (255, 255, 255)); ta = num(e, 'track_opacity', 0.28)
    style = txt(e, 'style', 'bar'); segs = max(1, int(num(e, 'segments', 4))) if style == 'segments' else 1
    gap = int(8 * u) if segs > 1 else 0; x0, x1 = m, W - m; sw = (x1 - x0 - gap * (segs - 1)) / segs
    r = h / 2 if flag(e, 'rounded', True) else 0
    if 'trk' not in e.state:
        e.state['trk'] = [np.asarray(F.rrect(sw, h, r, F.ink(trk, int(255 * ta)))) for _ in range(1)]   # track colour alpha x track opacity
    tr = e.state['trk'][0]
    for s in range(segs):
        sx = x0 + s * (sw + gap); comp_np(c, tr, sx, y, al)
        fp = clamp(p * segs - s); fw = int(sw * fp)
        if fw >= 1:
            key = ('fill', fw)
            if key not in e.state:
                if len(e.state) > 400: [e.state.pop(k_) for k_ in [k for k in e.state if isinstance(k, tuple) and k[0] == 'fill']]
                e.state[key] = np.asarray(F.rrect(max(fw, int(min(fw, h))), h, min(r, fw / 2), F.ink(acc)))
            comp_np(c, e.state[key], sx, y, al)
    if flag(e, 'knob', False) and p > 0:
        kr = int(h * 1.1); key = ('knob', kr)
        if key not in e.state:
            im = Image.new('RGBA', (2 * kr + 2, 2 * kr + 2), (0, 0, 0, 0)); ImageDraw.Draw(im).ellipse([1, 1, 2 * kr, 2 * kr], fill=(255, 255, 255, 255))
            e.state[key] = F.shadowed(im, max(2, kr // 2), 1, 110)
        segi = min(segs - 1, int(p * segs)); kx = x0 + segi * (sw + gap) + sw * clamp(p * segs - segi)
        F.place(c, e.state[key], kx, y + h / 2, 1, 0, al)


# ---------- hand-drawn graphics: marker strokes, doodles and small illustrations, all drawn in code ----------
INKC = (28, 26, 30)
PALETTE = {'yellow': (255, 204, 38), 'red': (236, 66, 58), 'green': (56, 186, 92), 'blue': (64, 148, 255), 'orange': (255, 138, 36),
           'cream': (251, 246, 234), 'grey': (178, 184, 194), 'wood': (196, 136, 74), 'gold': (247, 190, 52), 'cash': (110, 196, 120)}


def resample(pts, step):
    """Points evenly spaced along a polyline."""
    P = np.float32(pts)
    if len(P) < 2: return P
    seg = np.hypot(*np.diff(P, axis=0).T); L = np.concatenate([[0], np.cumsum(seg)])
    if L[-1] <= 0: return P[:1]
    t = np.linspace(0, L[-1], max(2, int(L[-1] / max(step, 0.5)) + 1))
    return np.stack([np.interp(t, L, P[:, 0]), np.interp(t, L, P[:, 1])], 1)


def wobble(pts, amt, seed=0, freq=3.0):
    """A low-frequency sideways wobble along the path, so straight lines look drawn by hand."""
    P = resample(pts, max(1.0, amt * 0.5)) if len(pts) > 1 else np.float32(pts)
    if len(P) < 3 or amt <= 0: return P
    r = random.Random(seed); ph = [r.uniform(0, 6.283) for _ in range(3)]
    d = np.gradient(P, axis=0); nrm = np.stack([-d[:, 1], d[:, 0]], 1); nrm /= np.maximum(np.hypot(*nrm.T), 1e-6)[:, None]
    t = np.linspace(0, 1, len(P))
    off = amt * (0.6 * np.sin(t * freq * 6.283 + ph[0]) + 0.3 * np.sin(t * freq * 2.7 * 6.283 + ph[1]) + 0.1 * np.sin(t * 17 + ph[2]))
    return P + nrm * off[:, None]


def marker(d, pts, width, color, frac=1.0, seed=0, taper=True):
    """A marker stroke: round caps, pressure that swells and lifts, slight width noise. Drawn up to `frac` of its length."""
    P = resample(pts, max(1.0, width * 0.22)); n = len(P)
    if n == 0 or frac <= 0: return
    m = max(1, int(round(n * clamp(frac)))); r = random.Random(seed); ph = r.uniform(0, 6.283)
    for i in range(m):
        t = i / max(1, n - 1)
        w = width * (0.86 + 0.14 * math.sin(t * 9 + ph))
        if taper: w *= min(1.0, 0.55 + t / 0.12 * 0.45) * min(1.0, 0.45 + (1 - t) / 0.18 * 0.55)
        rr = max(0.6, w / 2); x, y = P[i]
        d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=color)


def ring(cx, cy, rx, ry, turns=1.0, a0=-2.3, n=90):
    return [(cx + rx * math.cos(a0 + 6.283 * turns * k / n), cy + ry * math.sin(a0 + 6.283 * turns * k / n)) for k in range(n + 1)]


def rrect_pts(x0, y0, x1, y1, r, n=8):
    pts = []
    for cx, cy, a in ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)):
        pts += [(cx + r * math.cos(math.radians(a + 90 * k / n)), cy + r * math.sin(math.radians(a + 90 * k / n))) for k in range(n + 1)]
    return pts + [pts[0]]


class Doodle:
    """An illustration as ordered ops in a unit box: fills (under), strokes (on top, drawn on in order), text."""
    def __init__(self): self.ops = []
    def fill(self, pts, color): self.ops.append(('fill', pts, color)); return self
    def stroke(self, pts, w, color=INKC, outline=0.0): self.ops.append(('stroke', pts, w, color, outline)); return self
    def text(self, s, x, y, size, color=INKC, kind='hand'): self.ops.append(('text', s, x, y, size, color, kind)); return self

    def render(self, size, frac=1.0, seed=0, jitter=1.0):
        """RGBA image `size` px wide (drawn at 2x, then downsampled for smooth edges)."""
        S = int(size * 2); pad = int(S * 0.08); C = S + 2 * pad; k = S
        X = lambda pts: [(pad + x * k, pad + y * k) for x, y in pts]
        fills = Image.new('RGBA', (C, C), (0, 0, 0, 0)); lines = Image.new('RGBA', (C, C), (0, 0, 0, 0))
        df, dl = ImageDraw.Draw(fills), ImageDraw.Draw(lines)
        strokes = [o for o in self.ops if o[0] == 'stroke']
        lens = [float(np.hypot(*np.diff(np.float32(o[1]), axis=0).T).sum()) + 0.05 for o in strokes]; tot = sum(lens)
        fa = clamp((frac - 0.6) / 0.25) if frac < 1 else 1.0                # colour fills in once the outline is mostly drawn
        mis = (S * 0.012, S * 0.018)                                       # fills a little off the outline, like a print
        done = 0.0; si = 0
        for j, o in enumerate(self.ops):
            if o[0] == 'fill' and fa > 0:
                pts = wobble(X(o[1]), S * 0.006 * jitter, seed + j)
                with F.over(fills, o[2]) as dd: dd.polygon([(x + mis[0], y + mis[1]) for x, y in pts], fill=F.ink(o[2]))
            elif o[0] == 'stroke':
                L = lens[si]; f = clamp((frac * tot - done) / L) if frac < 1 else 1.0; done += L; si += 1
                if f <= 0: continue
                amp = S * 0.008 * jitter * min(1.0, L / 0.35)                # short strokes wobble less (no zigzag dots)
                pts = wobble(X(o[1]), amp, seed + 31 * j); w = o[2] * S
                if o[4]: marker(dl, pts, w + o[4] * S, INKC + (255,), f, seed + j)
                marker(dl, pts, w, F.ink(o[3]), f, seed + j + 1)          # see-through colour replaces the ink under it: the outline stays a rim
            elif o[0] == 'text' and fa > 0:
                f = F.font(o[6], o[4] * S); df.text((pad + o[2] * k, pad + o[3] * k), o[1], font=f, fill=F.ink(o[5]), anchor='mm')
        if 0 < fa < 1:                                                    # colour fills in like a marker: an opaque wipe from the bottom up
            a = np.asarray(fills).copy(); top = C * (1 - fa) * 1.1 - C * 0.05
            a[..., 3] = (a[..., 3] * np.clip((np.arange(C, dtype=np.float32)[:, None] - top) / (C * 0.06), 0, 1)).astype(np.uint8)
            fills = Image.fromarray(a, 'RGBA')
        fills.alpha_composite(lines)
        return fills.resize((C // 2, C // 2), Image.LANCZOS)


def _heart_pts(cx, cy, s, n=60):
    return [(cx + s * 0.5 * (16 * math.sin(t) ** 3) / 16, cy - s * 0.48 * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) / 16)
            for t in np.linspace(0, 6.283, n)]


def _star_pts(cx, cy, ro, ri, n=5, rot=-90):
    p = [(cx + (ro if i % 2 == 0 else ri) * math.cos(math.radians(rot + i * 180 / n)), cy + (ro if i % 2 == 0 else ri) * math.sin(math.radians(rot + i * 180 / n))) for i in range(2 * n)]
    return p + [p[0]]


def _sparkle_pts(cx, cy, r, t=0.16):
    return [(cx, cy - r), (cx + r * t, cy - r * t), (cx + r, cy), (cx + r * t, cy + r * t), (cx, cy + r), (cx - r * t, cy + r * t), (cx - r, cy), (cx - r * t, cy - r * t), (cx, cy - r)]


def doodle(name, color=None, text=''):
    """The hand-drawn set. `color` tints the line doodles (arrow, circle, check...); illustrations keep their palette."""
    P = PALETTE; acc = color if color else None; D = Doodle()          # an F.Colour keeps its alpha
    if name == 'check': D.stroke([(0.14, 0.55), (0.38, 0.8), (0.88, 0.18)], 0.11, acc or P['green'])
    elif name == 'cross': D.stroke([(0.18, 0.18), (0.82, 0.82)], 0.11, acc or P['red']).stroke([(0.82, 0.2), (0.2, 0.8)], 0.11, acc or P['red'])
    elif name == 'arrow':
        pts = [(0.1 + 0.8 * t, 0.78 - 0.62 * t + 0.25 * math.sin(t * 3.1)) for t in np.linspace(0, 1, 30)]
        D.stroke(pts, 0.065, acc or P['yellow']).stroke([(0.62, 0.12), (0.9, 0.16), (0.84, 0.44)], 0.065, acc or P['yellow'])
    elif name == 'circle': D.stroke(ring(0.5, 0.5, 0.42, 0.34, 1.12), 0.06, acc or P['yellow'])
    elif name == 'underline':
        D.stroke([(0.05 + 0.9 * t, 0.52 + 0.03 * math.sin(t * 7)) for t in np.linspace(0, 1, 30)], 0.07, acc or P['yellow'])
        D.stroke([(0.12 + 0.8 * t, 0.66 + 0.025 * math.sin(t * 5 + 1)) for t in np.linspace(0, 1, 30)], 0.05, acc or P['yellow'])
    elif name == 'scribble':
        D.stroke([(0.08 + 0.84 * t + 0.07 * math.sin(t * 24), 0.5 + 0.26 * math.cos(t * 24) * (0.7 + 0.3 * math.sin(t * 3))) for t in np.linspace(0, 1, 120)], 0.05, acc or P['yellow'])
    elif name == 'pow':
        for k in range(10):
            a = k * 6.283 / 10 + 0.2; r0, r1 = 0.22 + 0.04 * (k % 2), 0.46 - 0.06 * (k % 2)
            D.stroke([(0.5 + r0 * math.cos(a), 0.5 + r0 * math.sin(a)), (0.5 + r1 * math.cos(a), 0.5 + r1 * math.sin(a))], 0.05, acc or P['yellow'])
    elif name == 'star':
        D.fill(_star_pts(0.5, 0.53, 0.44, 0.19), acc or P['yellow']).stroke(_star_pts(0.5, 0.53, 0.44, 0.19), 0.045)
    elif name == 'sparkle':
        D.fill(_sparkle_pts(0.4, 0.56, 0.36), acc or P['yellow']).stroke(_sparkle_pts(0.4, 0.56, 0.36), 0.04)
        D.fill(_sparkle_pts(0.78, 0.22, 0.15), acc or P['yellow']).stroke(_sparkle_pts(0.78, 0.22, 0.15), 0.035)
        D.stroke([(0.78, 0.66), (0.86, 0.74)], 0.04).stroke([(0.86, 0.6), (0.94, 0.56)], 0.04)
    elif name == 'heart':
        D.fill(_heart_pts(0.5, 0.48, 0.86), acc or P['red']).stroke(_heart_pts(0.5, 0.48, 0.86), 0.045)
    elif name == 'bubble':
        body = rrect_pts(0.06, 0.12, 0.94, 0.7, 0.16); tail = [(0.3, 0.68), (0.2, 0.9), (0.46, 0.69)]
        D.fill(body, P['cream']).fill(tail, P['cream']).stroke(body[:-1] + [body[0]], 0.04).stroke(tail, 0.04)
        if text: D.text(text, 0.5, 0.41, min(0.2, 1.3 / max(3, len(text))), INKC)
    elif name == 'hardhat':
        dome = [(0.5 + 0.34 * math.cos(a), 0.62 - 0.4 * math.sin(a)) for a in np.linspace(0, math.pi, 30)]
        brim = rrect_pts(0.06, 0.6, 0.94, 0.72, 0.05)
        D.fill(dome + [(0.16, 0.62)], P['yellow']).fill(brim, (236, 172, 20)).stroke(dome, 0.045).stroke(brim, 0.045)
        D.stroke([(0.5, 0.24), (0.5, 0.6)], 0.035).stroke([(0.3, 0.42), (0.36, 0.3)], 0.03, (255, 250, 220))
    elif name == 'calendar':
        body = rrect_pts(0.1, 0.16, 0.9, 0.9, 0.08); top = rrect_pts(0.1, 0.16, 0.9, 0.36, 0.08)
        D.fill(body, P['cream']).fill(top, P['red']).stroke(body, 0.04).stroke([(0.1, 0.36), (0.9, 0.36)], 0.035)
        D.stroke([(0.32, 0.08), (0.32, 0.24)], 0.05).stroke([(0.68, 0.08), (0.68, 0.24)], 0.05)
        D.text(text or '15', 0.5, 0.62, 0.3, INKC)
    elif name == 'clock':
        rim = ring(0.5, 0.5, 0.4, 0.4, 1.0, -1.6, 60)
        D.fill(rim, P['cream']).stroke(rim, 0.045)
        for a in (0, 1.571, 3.142, 4.712): D.stroke([(0.5 + 0.3 * math.cos(a), 0.5 + 0.3 * math.sin(a)), (0.5 + 0.35 * math.cos(a), 0.5 + 0.35 * math.sin(a))], 0.03)
        D.stroke([(0.5, 0.5), (0.5, 0.25)], 0.045).stroke([(0.5, 0.5), (0.68, 0.58)], 0.045, acc or P['red'])
    elif name == 'coin':
        rim = ring(0.5, 0.5, 0.4, 0.4, 1.0, -1.6, 60)
        D.fill(rim, P['gold']).stroke(rim, 0.045).stroke(ring(0.5, 0.5, 0.3, 0.3, 1.0, -1.6, 50), 0.025, (200, 140, 30)).text('$', 0.5, 0.52, 0.42, INKC)
    elif name == 'cash':
        bill = rrect_pts(0.04, 0.24, 0.96, 0.76, 0.05)
        D.fill(bill, P['cash']).stroke(bill, 0.04).stroke(ring(0.5, 0.5, 0.15, 0.17, 1.0, -1.6, 40), 0.03, (40, 120, 60)).text('$', 0.5, 0.51, 0.24, (30, 90, 45))
        D.stroke([(0.12, 0.34), (0.2, 0.34)], 0.03, (40, 120, 60)).stroke([(0.8, 0.66), (0.88, 0.66)], 0.03, (40, 120, 60))
    elif name == 'warning':
        tri = [(0.5, 0.1), (0.94, 0.86), (0.06, 0.86), (0.5, 0.1)]
        D.fill(tri, P['yellow']).stroke(tri, 0.05).stroke([(0.5, 0.36), (0.5, 0.62)], 0.08).stroke([(0.5, 0.74), (0.5, 0.75)], 0.09)
    elif name == 'tools':
        D.stroke([(0.2, 0.84), (0.62, 0.36)], 0.09, P['wood'], 0.05)                                         # hammer handle
        head = [(0.5, 0.18), (0.78, 0.46), (0.88, 0.36), (0.6, 0.08)]
        D.fill(head + [head[0]], P['grey']).stroke(head + [head[0]], 0.04)
        D.stroke([(0.8, 0.84), (0.42, 0.44)], 0.08, P['grey'], 0.05)                                         # wrench
        D.stroke([(0.24 + 0.13 * math.cos(a), 0.3 + 0.13 * math.sin(a)) for a in np.linspace(0.9, 5.4, 30)], 0.07, P['grey'], 0.05)
    elif name == 'bulb':
        glass = [(0.5 + 0.27 * math.cos(a), 0.42 + 0.27 * math.sin(a)) for a in np.linspace(2.4, 2.4 + 5.0, 40)]
        D.fill(glass + [(0.4, 0.74), (0.6, 0.74)], P['yellow']).stroke(glass, 0.045)
        D.stroke([(0.4, 0.66), (0.4, 0.76)], 0.04).stroke([(0.6, 0.66), (0.6, 0.76)], 0.04)
        for y in (0.79, 0.86): D.stroke([(0.41, y), (0.59, y)], 0.04, P['grey'], 0.03)
        for a in (-2.6, -2.0, -1.57, -1.14, -0.54): D.stroke([(0.5 + 0.34 * math.cos(a), 0.42 + 0.34 * math.sin(a)), (0.5 + 0.44 * math.cos(a), 0.42 + 0.44 * math.sin(a))], 0.04, acc or P['orange'])
    elif name == 'question':
        D.stroke([(0.32, 0.3), (0.38, 0.16), (0.56, 0.12), (0.68, 0.22), (0.66, 0.38), (0.52, 0.48), (0.5, 0.62)], 0.1, acc or P['red'], 0.04).stroke([(0.5, 0.8), (0.5, 0.81)], 0.12, acc or P['red'], 0.04)
    else:
        return doodle('star', color, text)
    return D


DOODLES = ('check', 'cross', 'arrow', 'circle', 'underline', 'scribble', 'pow', 'star', 'sparkle', 'heart', 'bubble', 'hardhat',
           'calendar', 'clock', 'coin', 'cash', 'warning', 'tools', 'bulb', 'question')
LINE_DOODLES = {'check', 'cross', 'arrow', 'circle', 'underline', 'scribble', 'pow'}
_DOODLE_CACHE = {}


def doodle_img(name, size, frac=1.0, color=None, text='', rim=None, seed=0):
    """A finished doodle (cached) or a frame of its draw-on; illustrations get a white die-cut rim, line doodles a soft shadow."""
    rim = name not in LINE_DOODLES if rim is None else rim; key = (name, int(size), F.ink(color) if color else (), text, rim, seed)
    if frac >= 1 and key in _DOODLE_CACHE: return _DOODLE_CACHE[key]
    im = doodle(name, color, text).render(size, frac, seed)
    if rim:
        a = np.asarray(im.split()[3]); rk = max(2, int(size * 0.035))
        dil = cv2.GaussianBlur(cv2.dilate(a, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * rk + 1, 2 * rk + 1))), (0, 0), 1.0)
        if color and not F.opaque(color):                          # see-through colour: the white rim only goes around the outside
            full = np.asarray(doodle(name, tuple(color[:3]), text).render(size, frac, seed).split()[3])
            dil = cv2.GaussianBlur(cv2.dilate(full, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * rk + 1, 2 * rk + 1))), (0, 0), 1.0)
            dil = np.clip(dil.astype(np.int16) - full, 0, 255).astype(np.uint8)
        base = Image.new('RGBA', im.size, (255, 255, 255, 0)); base.putalpha(Image.fromarray(dil)); base.alpha_composite(im); im = base
    im = F.shadowed(im, max(2, int(size * 0.035)), max(1, int(size * 0.025)), 120 if rim else 150)
    if frac >= 1:
        if len(_DOODLE_CACHE) > 64: _DOODLE_CACHE.clear()
        _DOODLE_CACHE[key] = im
    return im


def anchor_point(c, e, default='face-right'):
    """Where a sticker / overlay goes: next to the face, above the head, a corner, the centre or custom x/y."""
    W, H = c.W, c.H; a = txt(e, 'anchor', default); m = W * 0.16
    if a == 'custom' or (e.o.get('x') not in (None, '') and e.o.get('y') not in (None, '') and a == default):
        return num(e, 'x', 0.5) * W, num(e, 'y', 0.5) * H
    return {'face-right': (min(W - m, c.fx + c.fw * 1.55), c.fy - c.fw * 0.55), 'face-left': (max(m, c.fx - c.fw * 1.55), c.fy - c.fw * 0.55),
            'above-head': (c.fx, max(m, c.fy - c.fw * 2.0)), 'top-left': (m, H * 0.12), 'top-right': (W - m, H * 0.12),
            'bottom-left': (m, H * 0.82), 'bottom-right': (W - m, H * 0.82), 'center': (W / 2, H / 2)}.get(a, (W / 2, H / 2))


@effect('sticker', 'a hand-drawn doodle or illustration (check, arrow, star, hard hat, calendar, warning...) draws itself on next to you')
def fx_sticker(c, e):
    W = c.W; name = txt(e, 'icon', 'star'); size = num(e, 'size', 0.2) * W; anim = txt(e, 'anim', 'draw')
    acc = col(e, 'color', ()) if e.o.get('color') not in (None, '') else None; label = txt(e, 'text', '')
    rim = flag(e, 'outline', name not in LINE_DOODLES); behind = flag(e, 'behind', False); lt = c.lt
    x, y = anchor_point(c, e); rot0 = num(e, 'angle', -6); k_out = clamp((e.d - lt) / 0.22)
    boil = flag(e, 'boil', False); seed = int(c.t * 8) % 3 if boil else 0           # boil: the line redraws itself 8x a second
    if anim == 'burst':                                                             # a stream of small ones floats up
        n = int(num(e, 'count', 9)); rnd = random.Random(int(num(e, 'seed', 3)))
        parts = e.state.setdefault('burst', [(rnd.uniform(-0.6, 0.6), rnd.uniform(0, max(0.1, e.d - 1.0)), rnd.uniform(0.5, 1.0), rnd.uniform(-25, 25), rnd.uniform(0.8, 1.6)) for _ in range(n)])
        for dx, t0, s, r0, sp in parts:
            q = (lt - t0) / sp
            if q <= 0 or q >= 1: continue
            im = doodle_img(name, int(size * s * 0.5), 1.0, acc, label, rim)
            F.place(c, im, x + dx * size + math.sin(q * 6 + r0) * size * 0.12, y - q * c.H * 0.32, 0.6 + 0.4 * ease_back(q / 0.2), r0 * (1 - q),
                    clamp(q / 0.08) * clamp((1 - q) / 0.3) * k_out, behind, not behind)
        return
    t_draw = num(e, 'draw_time', 0.55); frac = clamp(lt / t_draw) if anim == 'draw' else 1.0
    im = doodle_img(name, int(size), ease_inout(frac) if frac < 1 else 1.0, acc, label, rim, seed)
    sc, rot, dy, al = 1.0, rot0, 0.0, (1.0 if anim == 'draw' else clamp(lt / 0.06)) * k_out
    if anim == 'pop': k = lt / 0.32; sc = 0.2 + 0.8 * ease_back(k); rot = rot0 + (1 - ease_out(k)) * 20
    elif anim == 'bounce': dy = -(1 - ease_bounce(lt / 0.6)) * c.H * 0.12
    elif anim == 'wiggle': sc = 0.3 + 0.7 * ease_back(lt / 0.25); rot = rot0 + 8 * math.sin(lt * 30) * math.exp(-max(0, lt - 0.25) * 1.5)
    if anim in ('draw', 'pop', 'bounce', 'float'): dy += math.sin(lt * 2.6) * size * 0.03; rot += 2.5 * math.sin(lt * 1.9)
    sc *= 0.6 + 0.4 * ease_out(k_out)
    F.place(c, im, x, y + dy, sc, rot, al, behind, not behind)


# ---------- callouts ----------
def _ellipse_pts(cx, cy, rx, ry, a0, frac, n=90, wobble=0.0, seed=0):
    rng = np.random.default_rng(seed); ph = rng.uniform(0, 6.3, 3); pts = []
    for t in np.linspace(a0, a0 + 2 * math.pi * frac, max(2, int(n * frac) + 2)):
        w = 1 + wobble * (math.sin(3 * t + ph[0]) * 0.6 + math.sin(5 * t + ph[1]) * 0.4)
        pts.append((cx + rx * w * math.cos(t), cy + ry * w * math.sin(t)))
    return pts


@effect('callout', 'a circle, arrow, box or corner brackets draw themselves around your face (or a point), with a label')
def fx_callout(c, e):
    W, H = c.W, c.H; u = W / 1080; shape = txt(e, 'shape', 'circle'); style = txt(e, 'style', 'clean')
    acc = col(e, 'color', (255, 214, 10)); lw = max(3, int(num(e, 'width', 9) * u)); sz = num(e, 'size', 1.0); lt = c.lt
    if txt(e, 'target', 'face') == 'point': tx, ty, rx, ry = num(e, 'x', 0.5) * W, num(e, 'y', 0.5) * H, W * 0.09 * sz, W * 0.09 * sz
    else: tx, ty, rx, ry = c.fx, c.fy - c.fw * 0.05, c.fw * 0.98 * sz, c.fw * 1.32 * sz
    k_draw = ease_inout(lt / 0.5); k_out = clamp((e.d - lt) / 0.22); label = txt(e, 'text', 'this')
    side = txt(e, 'label_side', 'auto'); side = ('right' if tx < W / 2 else 'left') if side == 'auto' else side
    lx = tx + (rx + W * 0.2) * (1 if side == 'right' else -1 if side == 'left' else 0)
    ly = ty - ry * (1.25 if side in ('left', 'right') else 1.8)
    if label and txt(e, 'label_side', 'auto') == 'auto':                 # read first: the label never sits behind the person
        if 'spot' not in e.state:                                         # decided once (estimated label size), so it doesn't jump
            uu = W / 1080; ew, eh = len(label) * 30 * uu + 70 * uu, 92 * uu; off = rx + W * 0.2
            e.state['spot'] = F.best_spot(c, ew, eh, [(lx, ly), (tx - off, ty - ry * 1.25), (tx + off, ty - ry * 1.25),
                                                      (tx, ty - ry * 1.8 - eh), (tx, ty + ry * 1.6 + eh)])
        lx, ly = e.state['spot']; side = 'right' if lx > tx + rx * 0.5 else 'left' if lx < tx - rx * 0.5 else side
    lx, ly = min(W * 0.84, max(W * 0.16, lx)), max(H * 0.06, ly)
    x0, y0 = int(min(tx - rx, lx - W * 0.16) - 40 * u), int(min(ty - ry, ly - 60 * u) - 40 * u)
    x1, y1 = int(max(tx + rx, lx + W * 0.16) + 40 * u), int(max(ty + ry, ly + 60 * u) + 40 * u)
    cw, ch = x1 - x0, y1 - y0
    if cw < 8 or ch < 8: return
    lay = Image.new('RGBA', (cw, ch), (0, 0, 0, 0)); d = ImageDraw.Draw(lay); o = lambda p: (p[0] - x0, p[1] - y0)
    strokes = []
    if shape == 'circle':
        if style == 'marker':
            strokes.append(ring(tx, ty, rx, ry, 1.12 * k_draw, -2.2, max(2, int(90 * k_draw))))
        else: strokes.append(_ellipse_pts(tx, ty, rx, ry, -math.pi / 2, k_draw))
    elif shape == 'box':
        pts = [(tx - rx, ty - ry), (tx + rx, ty - ry), (tx + rx, ty + ry), (tx - rx, ty + ry), (tx - rx, ty - ry)]
        seg = []; tot = 4 * k_draw
        for j in range(4):
            if tot <= j: break
            a, b = pts[j], pts[j + 1]; f = min(1, tot - j); seg.append(a); seg.append((a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f))
        strokes.append(seg)
    elif shape == 'underline':                                         # a marker underline below the target
        strokes.append([(tx - rx + 2 * rx * q_, ty + ry * 0.55 + rx * 0.05 * math.sin(q_ * 6)) for q_ in np.linspace(0, k_draw, 30)])
    elif shape == 'brackets':
        L = min(rx, ry) * 0.55 * (0.4 + 0.6 * ease_out(lt / 0.3)); s = 1 + 0.35 * (1 - ease_out(lt / 0.25))
        for sx, sy in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
            px, py = tx + sx * rx * s, ty + sy * ry * s; strokes.append([(px, py - sy * L), (px, py), (px - sx * L, py)])
    arrow = shape == 'arrow' or flag(e, 'arrow', shape == 'circle')
    k_arrow = ease_out((lt - (0.3 if shape != 'arrow' else 0.05)) / 0.35)
    if arrow and k_arrow > 0:
        ang = math.atan2(ly - ty, lx - tx); ex, ey = tx + math.cos(ang) * rx * 1.08, ty + math.sin(ang) * ry * 1.08
        sx_, sy_ = lx - math.cos(ang) * W * 0.05, ly - math.sin(ang) * W * 0.05 + 30 * u
        pts = F.arrow_pts(sx_, sy_, ex, ey, 0.22 if side == 'right' else -0.22, 40); n = max(2, int(len(pts) * k_arrow))
        strokes.append(pts[:n])
        if k_arrow >= 0.98:
            (xa, ya), (xb, yb) = pts[-5], pts[-1]; a = math.atan2(yb - ya, xb - xa); hs = 30 * u * (1.2 if style == 'clean' else 1)
            head = [(xb + 4 * u * math.cos(a), yb + 4 * u * math.sin(a)), (xb - hs * math.cos(a - 0.45), yb - hs * math.sin(a - 0.45)), (xb - hs * math.cos(a + 0.45), yb - hs * math.sin(a + 0.45))]
            strokes.append(('head', head))
    if style == 'clean':                                                # dark under-stroke (no per-frame blur) so the line reads anywhere
        for s in strokes:
            if s and s[0] == 'head': d.polygon([(o(p)[0] + 2 * u, o(p)[1] + 3 * u) for p in s[1]], fill=F.ink((0, 0, 0, F.alpha_of(acc)), 90))
            elif len(s) > 1: d.line([(o(p)[0] + 2 * u, o(p)[1] + 3 * u) for p in s], fill=F.ink((0, 0, 0, F.alpha_of(acc)), 90), width=lw + int(5 * u), joint='curve')
    for j, s in enumerate(strokes):
        if style == 'marker':                                           # variable-width, wobbly marker line with round caps
            if s and s[0] == 'head':
                tip, b1, b2 = s[1]
                for bb in (b1, b2): marker(d, [o(bb), o(tip)], lw * 1.2, F.ink(acc), seed=11 + j)
            elif len(s) > 1: marker(d, wobble([o(p) for p in s], lw * 0.5, seed=3 + j), lw * 1.3, F.ink(acc), seed=7 + j)
            continue
        if s and s[0] == 'head': d.polygon([o(p) for p in s[1]], fill=F.ink(acc))
        elif len(s) > 1:
            d.line([o(p) for p in s], fill=F.ink(acc), width=lw, joint='curve')
            for p in (s[0], s[-1]): r_ = lw / 2; d.ellipse([o(p)[0] - r_, o(p)[1] - r_, o(p)[0] + r_, o(p)[1] + r_], fill=F.ink(acc))
    F.comp(c, lay, x0, y0, k_out)
    kl = ease_back((lt - 0.35) / 0.3)
    if label and kl > 0:
        key = ('lab', style)
        if key not in e.state:
            if style == 'marker': e.state[key] = F.text_img(label, 84 * u, 'hand', acc, shadow=6)
            else:
                t = word_img(label, 52 * u, 'uib', INK if sum(acc) > 450 else WHITE); ph = 88 * u
                p = F.rrect(t[0].width + 28 * u, ph, ph / 2, F.ink(acc)); p.alpha_composite(t[0], (int(14 * u), int((ph - t[0].height) / 2 + 2 * u)))
                e.state[key] = F.shadowed(p, int(10 * u), int(4 * u), 100)
        F.place(c, e.state[key], lx, ly, 0.6 + 0.4 * kl, -4 if style == 'marker' else 0, clamp(kl * 2) * k_out, guard=True)


# ---------- highlight box (screen recordings) ----------
def _rrect_mask(W, H, box, r, feather):
    q = 4; w, h = W // q, H // q; x0, y0, x1, y1 = [v / q for v in box]; r = r / q
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32) + 0.5
    cx, cy, hw, hh = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    qx, qy = np.abs(xx - cx) - (hw - r), np.abs(yy - cy) - (hh - r)
    sdf = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
    m = np.clip(0.5 - sdf / max(0.5, feather / q), 0, 1).astype(np.float32)
    return cv2.resize(m, (W, H), interpolation=cv2.INTER_LINEAR)


@effect('highlight-box', 'for screen recordings: dim everything except a box, or outline / highlighter-mark it, with an optional zoom')
def fx_highlight_box(c, e):
    W, H = c.W, c.H; u = W / 1080; lt = c.lt; style = txt(e, 'style', 'spotlight'); acc = col(e, 'color', (255, 214, 10))
    bx, by, bw, bh = num(e, 'x', 0.08), num(e, 'y', 0.38), num(e, 'w', 0.84), num(e, 'h', 0.14)
    k = ease_out(lt / 0.35) * clamp((e.d - lt) / 0.3)
    z = num(e, 'zoom', 1.0)
    if z > 1.01:                                                       # push toward the box first
        zk = 1 + (z - 1) * ease_inout(lt / 0.6) * ease_inout((e.d - lt) / 0.45)
        F.camera(c, zk, (bx + bw / 2) * W, (by + bh / 2) * H)
        cw_, ch_ = W / min(zk, 2.0), H / min(zk, 2.0); zz = min(zk, 2.0)
        ox = F.clamp((bx + bw / 2) * W - cw_ / 2, 0, W - cw_); oy = F.clamp((by + bh / 2) * H - ch_ / 2, 0, H - ch_)
        x0, y0 = (bx * W - ox) * zz, (by * H - oy) * zz; x1, y1 = x0 + bw * W * zz, y0 + bh * H * zz
    else:
        x0, y0, x1, y1 = bx * W, by * H, (bx + bw) * W, (by + bh) * H
    pad = num(e, 'pad', 12) * u; x0, y0, x1, y1 = x0 - pad, y0 - pad, x1 + pad, y1 + pad; r = num(e, 'radius', 22) * u
    img = frame(c)
    if style == 'spotlight' and k > 0:
        key = ('mask', int(x0), int(y0), int(x1), int(y1))
        if key not in e.state:
            e.state = {kk: vv for kk, vv in e.state.items() if not (isinstance(kk, tuple) and kk[0] == 'mask')}
            e.state[key] = _rrect_mask(W, H, (x0, y0, x1, y1), r, 6 * u)
        mk = e.state[key]; dim = num(e, 'dim', 0.62) * k
        a = buf('hb_a', (H, W)); cv2.addWeighted(mk, dim, mk, 0, 1 - dim, dst=a)
        np.multiply(img, cv2.merge([a, a, a], dst=buf('hb_3', (H, W, 3))), out=img)
    if style == 'marker':
        p = ease_inout((lt - 0.05) / 0.45) * (1 if lt < e.d - 0.3 else clamp((e.d - lt) / 0.3)); xe = int(x0 + (x1 - x0) * p)
        ya, yb, xa = int(max(0, y0)), int(min(H, y1)), int(max(0, x0)); xe = min(W, xe)
        if xe > xa and yb > ya:
            reg = img[ya:yb, xa:xe]; m_ = 1 - (1 - np.float32(acc) / 255) * (0.85 if F.opaque(acc) else 0.85 * F.alpha_of(acc) / 255); reg *= m_   # alpha = ink strength
    if style in ('outline', 'spotlight') and k > 0:
        p = ease_inout((lt - (0.1 if style == 'spotlight' else 0)) / 0.5)
        if p > 0:
            key = ('ol', int(x1 - x0), int(y1 - y0), round(p, 2) if p < 1 else 1)
            if key not in e.state:
                e.state = {kk: vv for kk, vv in e.state.items() if not (isinstance(kk, tuple) and kk[0] == 'ol' and kk[3] != 1)}
                m = int(20 * u); w_, h_ = int(x1 - x0) + 2 * m, int(y1 - y0) + 2 * m; lay = Image.new('RGBA', (w_, h_), (0, 0, 0, 0))
                lw = max(3, int(num(e, 'width', 6) * u)); dd = ImageDraw.Draw(lay)
                per = [(m + r, m), (w_ - m - r, m), (w_ - m, m + r), (w_ - m, h_ - m - r), (w_ - m - r, h_ - m), (m + r, h_ - m), (m, h_ - m - r), (m, m + r), (m + r, m)]
                if p >= 1: dd.rounded_rectangle([m, m, w_ - m, h_ - m], r, outline=F.ink(acc), width=lw)
                else:
                    L = [math.dist(a_, b_) for a_, b_ in zip(per, per[1:])]; tot = sum(L) * p; pts = [per[0]]
                    for (a_, b_), l_ in zip(zip(per, per[1:]), L):
                        if tot <= 0: break
                        f = min(1, tot / max(l_, 1e-3)); pts.append((a_[0] + (b_[0] - a_[0]) * f, a_[1] + (b_[1] - a_[1]) * f)); tot -= l_
                    dd.line(pts, fill=F.ink(acc), width=lw, joint='curve')
                glow = lay.filter(ImageFilter.GaussianBlur(8 * u)); glow.alpha_composite(lay); e.state[key] = (glow, m)
            ol, m = e.state[key]; F.comp(c, ol, x0 - m, y0 - m, k)
    lab = txt(e, 'text', '')
    if lab:
        kl = ease_back((lt - 0.35) / 0.3)
        if kl > 0:
            if 'lab' not in e.state:
                t = word_img(lab, 46 * u, 'uib', INK if sum(acc) > 450 else WHITE); ph = 78 * u
                pl = F.rrect(t[0].width + 20 * u, ph, ph / 2, F.ink(acc)); pl.alpha_composite(t[0], (int(10 * u), int((ph - t[0].height) / 2 + 2 * u)))
                e.state['lab'] = F.shadowed(pl, int(8 * u), int(3 * u), 100)
            lb = e.state['lab']; ly = y0 - lb.height * 0.45 if y0 > lb.height else y1 + lb.height * 0.45
            F.place(c, lb, min(W - lb.width / 2, max(lb.width / 2, x0 + lb.width / 2)), ly, 0.6 + 0.4 * kl, 0, clamp(kl * 2) * k)


# ---------- counter ----------
def parse_num(s):
    """'$250K' -> ('$', 250.0, 'K', 0); '4.8x' -> ('', 4.8, 'x', 1); '-12%' -> ('', -12.0, '%', 0)."""
    import re
    m = re.match(r'\s*([^\d\-.]*)(-?[\d,]*\.?\d+)?(.*)', str(s)); pre, n, suf = (m.group(1), m.group(2), m.group(3)) if m else ('', None, '')
    n = (n or '0').replace(',', ''); return pre.strip(), float(n), suf.strip(), (len(n.split('.')[1]) if '.' in n else 0)


def num_img(e, s, size, kind, fill, shadow=0, tag='n'):
    """A number string built from cached per-character images: no text rendering or shadow blur per frame."""
    f = F.font(kind, size); cache = e.state.setdefault(('chars', tag), {})
    for ch in set(s):
        if ch not in cache: cache[ch] = word_img(ch, size, kind, fill, 0, INK, shadow)
    ox_ = max(cache[ch][1] for ch in s); oy_ = max(cache[ch][2] for ch in s); x, xs = 0.0, []
    for ch in s: xs.append(x); x += f.getlength(ch)
    hh = max(cache[ch][0].height - cache[ch][2] for ch in s) + oy_
    im = Image.new('RGBA', (int(x + 2 * ox_ + 2), int(hh)), (0, 0, 0, 0))
    for ch, xx in zip(s, xs):
        g, gx, gy = cache[ch]; im.alpha_composite(g, (int(ox_ + xx - gx), int(oy_ - gy)))
    return im, ox_, oy_


def _fmt(v, suf, dp, sep, prefix):
    s = f'{v:,.{dp}f}' if sep and not suf and abs(v) >= 1000 else f'{v:.{dp}f}'
    return f'{prefix}{s}{suf}'


@effect('counter', 'a number counts up (or down) with a punch at the end: big, pill or rolling odometer digits')
def fx_counter(c, e):
    W, H = c.W, c.H; u = W / 1080; lt = c.lt; style = txt(e, 'style', 'big')
    _, a, _, _ = parse_num(txt(e, 'from', '0')); pre, b, suf, dp = parse_num(txt(e, 'to', '10K'))
    prefix = txt(e, 'prefix', '') or pre; sep = flag(e, 'separator', True); label = txt(e, 'caption', '')
    dur = num(e, 'count_for', 0) or max(0.4, min(e.d * 0.7, 1.6)); delay = num(e, 'delay', 0.15)
    ez = {'linear': clamp, 'inout': ease_inout}.get(txt(e, 'ease', 'out'), ease_out)
    p = ez((lt - delay) / dur); v = a + (b - a) * p
    fill, acc = col(e, 'color', WHITE), col(e, 'accent', (255, 214, 10))
    k_in = ease_back(lt / 0.3); k_out = clamp((e.d - lt) / 0.22); al = clamp(lt / 0.08) * k_out
    punch = 1 + 0.08 * math.sin(math.pi * clamp((lt - delay - dur) / 0.22)) if lt > delay + dur else 1
    behind = flag(e, 'behind', style == 'big'); size = num(e, 'size', 0.24 if style == 'big' else 0.13) * W
    kind = font_ref(txt(e, 'font', 'anton'))
    final = _fmt(b, suf, dp, sep, prefix); f = F.font(kind, size)
    while size > 20 and f.getlength(final) > W * 0.86: size *= 0.93; f = F.font(kind, size)
    bwid, bht = f.getlength(final), size * (1.3 if label else 1.0)
    cx, cy = text_anchor(c, e, bwid, bht, 'auto')
    if style == 'roll':
        _roll(c, e, final, a, b, p, kind, size, fill, acc, cx, cy, al, behind, label)
        return
    s = _fmt(v, suf, dp, sep, prefix)
    if style == 'pill':                                                 # pill sized for the final value (cached), number drawn per frame
        on = INK if sum(acc) > 450 else WHITE; fN, fL = F.font(kind, size), F.font('uib', size * 0.42)
        bN = fN.getbbox('0'); wN, wL = fN.getlength(final), (fL.getlength(label) if label else 0)
        pad = size * 0.38; gap = size * 0.28 if label else 0; ph = (bN[3] - bN[1]) + 2 * pad * 0.8; pw = wN + gap + wL + 2 * pad
        base = ph / 2 + (bN[3] - bN[1]) / 2                             # shared baseline
        if 'pill' not in e.state:
            pl = F.rrect(pw, ph, ph * 0.32, F.ink(acc))
            if label:
                lab_ = word_img(label, size * 0.42, 'uib', on); pl.alpha_composite(lab_[0], (int(pad + wN + gap - lab_[1]), int(base - fL.getbbox('H')[3] - lab_[2])))
            sp = int(14 * u); e.state['pill'] = (F.shadowed(pl, sp, int(6 * u), 110), sp * 2 + int(6 * u))
        bg_, off = e.state['pill']; im = bg_.copy(); n_, nx, ny = num_img(e, s, size, kind, on)
        im.alpha_composite(n_, (int(off + pad - nx), int(off + base - bN[3] - ny)))
    else:
        im = num_img(e, s, size, kind, fill, max(3, int(size * 0.05)))[0]
    F.place(c, im, cx, cy - (size * 0.18 if label and style == 'big' else 0), (0.7 + 0.3 * k_in) * punch, 0, al, behind, not behind)
    if label and style == 'big':
        if 'lab' not in e.state: e.state['lab'] = word_img(label.upper(), size * 0.2, 'uib', acc, 0, INK, max(2, int(size * 0.03)))[0]
        F.place(c, e.state['lab'], cx, cy + size * 0.55, 1, 0, al * clamp((lt - 0.15) / 0.2), behind, not behind)


def _roll(c, e, final, a, b, p, kind, size, fill, acc, cx, cy, al, behind, label):
    """Odometer: each digit column spins and settles, left to right, on the final value. Digits and the other
    characters share one baseline inside equal-height cells."""
    u = c.W / 1080; f = F.font(kind, size); top = -f.getbbox('0', anchor='ls')[1]
    pt, pb = int(size * 0.1), int(size * 0.24); cellh = int(top + pt + pb); base = pt + top
    key = ('strip', int(size))
    if key not in e.state:
        cw = int(max(f.getlength(str(d_)) for d_ in range(10)) + 2)
        strip = Image.new('RGBA', (cw, cellh * 11), (0, 0, 0, 0)); sd = ImageDraw.Draw(strip)
        for j in range(11): sd.text((cw / 2, j * cellh + base), str(j % 10), font=f, fill=F.ink(fill), anchor='ms')
        e.state[key] = (np.asarray(strip), cw)
    strip, cw = e.state[key]
    widths = [cw if ch.isdigit() else int(f.getlength(ch) + 2) for ch in final]; tw = sum(widths)
    if flag(e, 'panel', True):
        pk = ('panel', int(tw), cellh)
        if pk not in e.state: e.state[pk] = F.shadowed(F.rrect(tw + size * 0.55, cellh * 1.12, size * 0.2, (16, 16, 18, 235)), int(16 * u), int(8 * u), 110)
        F.place(c, e.state[pk], cx, cy, 1, 0, al, behind, not behind)
    x = cx - tw / 2; y = cy - cellh / 2; digits = [i for i, ch in enumerate(final) if ch.isdigit()]
    for i, ch in enumerate(final):
        if ch.isdigit():
            j = digits.index(i); q = ease_out(clamp(p * 1.3 - 0.3 * j / max(1, len(digits) - 1)))
            pos = (int(ch) + 10 * (1 + len(digits) - j)) * q; yoff = int((pos % 10) * cellh)
            comp_np(c, strip[yoff:yoff + cellh], x, y, al, behind, not behind)
        else:
            k2 = ('ch', ch, int(size))
            if k2 not in e.state:
                im = Image.new('RGBA', (widths[i], cellh), (0, 0, 0, 0)); ImageDraw.Draw(im).text((widths[i] / 2, base), ch, font=f, fill=F.ink(fill), anchor='ms')
                e.state[k2] = np.asarray(im)
            comp_np(c, e.state[k2], x, y, al, behind, not behind)
        x += widths[i]
    if label:
        if 'lab' not in e.state: e.state['lab'] = word_img(label.upper(), size * 0.24, 'uib', acc, 0, INK, 3)[0]
        F.place(c, e.state['lab'], cx, cy + cellh * 0.8, 1, 0, al, behind, not behind)


# ---------- camera ----------
def zoom_at(c, z, cx, cy, interp=cv2.INTER_CUBIC):
    """Zoom the frame (and matte, face) toward (cx, cy) without the 2x cap of F.camera (for screen recordings)."""
    if z <= 1.002: return
    cw, ch = c.W / z, c.H / z; x0 = clamp(cx - cw / 2, 0, c.W - cw); y0 = clamp(cy - ch / 2, 0, c.H - ch)
    M = np.float32([[z, 0, -x0 * z], [0, z, -y0 * z]])
    c.img = cv2.warpAffine(c.img, M, (c.W, c.H), flags=interp, borderMode=cv2.BORDER_REFLECT)
    if getattr(c, 'm', None) is not None: c.m = cv2.warpAffine(c.m, M, (c.W, c.H), flags=cv2.INTER_LINEAR)
    c.fx, c.fy, c.fw = (c.fx - x0) * z, (c.fy - y0) * z, c.fw * z


@effect('zoom-point', 'push in on a point (or your face), hold, and ease back out')
def fx_zoom_point(c, e):
    z = num(e, 'zoom', 1.6); t_in, t_out = num(e, 'in', 0.45), num(e, 'out', 0.45)
    ez = {'snap': ease_out, 'linear': clamp}.get(txt(e, 'ease', 'smooth'), ease_inout)
    k = ez(c.lt / max(t_in, 1e-3)) * (ez((e.d - c.lt) / t_out) if t_out > 0 else 1)
    if txt(e, 'target', 'point') == 'face': cx, cy = c.fx, c.fy + c.fw * 0.25
    else: cx, cy = num(e, 'x', 0.5) * c.W, num(e, 'y', 0.5) * c.H
    zoom_at(c, 1 + (z - 1) * k, cx, cy)


def _noise1(t, seed, f):
    """Smooth pseudo-random signal in -1..1 (sum of incommensurate sines with seeded phases)."""
    r = random.Random(seed); return sum(math.sin(t * f * m + r.uniform(0, 6.283)) * w for m, w in ((1.0, 0.5), (2.13, 0.3), (3.71, 0.2)))


@effect('shake', 'camera shake: handheld wobble or an impact jolt that decays')
def fx_shake(c, e):
    u = c.W / 1080; amp = num(e, 'amount', 18) * u; fq = num(e, 'freq', 9.0); rot = num(e, 'rotation', 1.2); seed = int(num(e, 'seed', 1))
    decay = txt(e, 'decay', 'out'); t = c.lt
    k = env(c, e, 0.05, 0.12) * (math.exp(-t * num(e, 'decay_rate', 3.0)) if decay == 'out' else 1.0)
    if k < 0.01: return
    dx, dy, da = (_noise1(t, seed, fq) * amp * k, _noise1(t, seed + 7, fq * 1.1) * amp * k, _noise1(t, seed + 13, fq * 0.8) * rot * k)
    z = 1 + (amp * 2.2 + abs(rot) * c.W * 0.009) / c.W                    # just enough zoom that the edges never show
    M = cv2.getRotationMatrix2D((c.W / 2, c.H / 2), da, z); M[0, 2] += dx; M[1, 2] += dy
    c.img = cv2.warpAffine(c.img, M, (c.W, c.H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    if getattr(c, 'm', None) is not None: c.m = cv2.warpAffine(c.m, M, (c.W, c.H), flags=cv2.INTER_LINEAR)
    p = M @ np.float32([c.fx, c.fy, 1]); c.fx, c.fy, c.fw = float(p[0]), float(p[1]), c.fw * z


@effect('glitch', 'digital glitch: RGB split, displaced slices and scanlines (with `at`, it spikes on a cut)')
def fx_glitch(c, e):
    img = frame(c); H, W = img.shape[:2]; u = W / 1080
    fi = int(getattr(c, 'frame', round(c.t * 30))); rng = np.random.default_rng(fi * 31 + int(num(e, 'seed', 0)))
    amt = num(e, 'amount', 0.7) * env(c, e, 0.04, 0.06)
    if e.o.get('at') not in (None, ''):
        amt *= math.exp(-((c.lt - (num(e, 'at', 0) - e.start)) / max(0.04, e.d * 0.22)) ** 2)
    else:
        rate = num(e, 'rate', 3.0); burst = rng.random() < min(0.9, rate / 30 * 4) or (fi % max(1, int(30 / max(rate, 0.1)))) < 2
        amt *= 1.0 if burst else 0.18
    if amt < 0.02: return
    s = int(num(e, 'rgb', 14) * u * amt)
    if s:
        out = buf('gl_o', (H, W, 3)); np.copyto(out, img)
        out[:, s:, 0] = img[:, :-s, 0]; out[:, :-s, 2] = img[:, s:, 2]; np.copyto(img, out)
    for _ in range(int(num(e, 'blocks', 6) * amt) + 1):
        y0 = int(rng.uniform(0, H)); hh = int(rng.uniform(6, 70) * u); off = int(rng.uniform(-1, 1) * amt * W * 0.09)
        if off: img[y0:y0 + hh] = np.roll(img[y0:y0 + hh], off, 1)
        if rng.random() < 0.25 * amt: img[y0:y0 + hh] = 1 - img[y0:y0 + hh] * 0.85 if rng.random() < 0.3 else img[y0:y0 + hh] * np.float32(rng.uniform(0.6, 1.3, 3))
    if flag(e, 'scanlines', True):
        st = max(2, int(3 * u)); img[::st] *= np.float32(1 - 0.22 * amt)


# ---------- transitions ----------
def _at(e):
    return num(e, 'at', 0) - e.start if e.o.get('at') not in (None, '') else e.d / 2


def side_frame(c, e, idx):
    """Frame `idx` of the edited video at output size, graded like the camera frames (cached per clip).
    Falls back to the current frame where the video can't be read (tests, previews of a single image)."""
    key = ('side', idx)
    if key not in e.state:
        img = None
        if getattr(c, 'src', None):
            from .common import Frames
            fr = Frames(c.src, None); rgb = fr.get(max(0, idx)); fr.close()
            if rgb is not None:
                if getattr(c, 'grade_at', None): rgb = c.grade_at(idx, rgb)
                if (rgb.shape[1], rgb.shape[0]) != (c.W, c.H):
                    rgb = cv2.resize(rgb, (c.W, c.H), interpolation=cv2.INTER_CUBIC if c.W > rgb.shape[1] else cv2.INTER_AREA)
                if getattr(c, 'reframe', None): rgb = c.reframe(rgb)      # plan.framing, like the current frame
                img = rgb.astype(np.float32) * np.float32(1 / 255)
        e.state[key] = img if img is not None else np.ascontiguousarray(c.img, np.float32).copy()
    return e.state[key]


def ab(c, e):
    """(p 0..1 through the transition, A frame, B frame): A = before the cut, B = after. The live side is the current frame."""
    at = _at(e); fps = getattr(c, 'fps', 30); cut = int(round((e.start + at) * fps))
    if c.lt < at: p = 0.5 * c.lt / max(at, 1e-3); A = frame(c); B = side_frame(c, e, cut)
    else: p = 0.5 + 0.5 * (c.lt - at) / max(e.d - at, 1e-3); A = side_frame(c, e, cut - 1); B = frame(c)
    return clamp(p), A, B


def _mblur(img, k, horiz):
    k = int(k)
    if k >= 3: cv2.blur(img, (k, 1) if horiz else (1, k), dst=img)


def paste_shift(out, img, off, horiz):
    """Copy img into out shifted by off pixels (right/down positive); uncovered parts of out are left alone."""
    L = out.shape[1] if horiz else out.shape[0]; off = int(off)
    if abs(off) >= L: return
    if horiz:
        if off >= 0: out[:, off:] = img[:, :L - off]
        else: out[:, :L + off] = img[:, -off:]
    else:
        if off >= 0: out[off:] = img[:L - off]
        else: out[:L + off] = img[-off:]


def _dir(e):
    dr = txt(e, 'dir', 'left'); return dr in ('left', 'right'), (-1 if dr in ('left', 'up') else 1)


def _speed(c, e, p, L):
    """Pixels per frame at progress p for an ease_inout move of L pixels over the clip (drives the motion blur)."""
    return 1.5 * (1 - abs(2 * p - 1)) ** 0.8 * L / max(1, e.d * getattr(c, 'fps', 30)) * num(e, 'blur', 1.0)


@effect('push-transition', 'push: the next shot pushes the current one out of frame, with motion blur')
def fx_push_transition(c, e):
    p, A, B = ab(c, e); H, W = A.shape[:2]; horiz, sg = _dir(e); L = W if horiz else H
    s = int(round(ease_inout(p) * L)); out = buf('tr_o', (H, W, 3))
    paste_shift(out, A, sg * s, horiz); paste_shift(out, B, sg * (s - L), horiz)
    _mblur(out, _speed(c, e, p, L), horiz); np.copyto(frame(c), out)


@effect('slide', 'slide: the next shot slides in over the current one, with a soft edge shadow')
def fx_slide(c, e):
    p, A, B = ab(c, e); H, W = A.shape[:2]; horiz, sg = _dir(e); L = W if horiz else H
    s = int(round(ease_inout(p) * L)); out = buf('tr_o', (H, W, 3)); np.copyto(out, A)
    paste_shift(out, A, sg * int(s * 0.25), horiz)                         # A drifts a little: parallax
    sw = int(48 * W / 1080); edge = L - s                                  # B's leading edge (distance from A's side)
    if 0 < edge and s > 0:                                                 # soft shadow on A ahead of B
        n = min(sw, edge); g = np.linspace(1.0, 0.5, n, dtype=np.float32)
        if sg < 0: sl = slice(edge - n, edge)
        else: sl = slice(L - edge, L - edge + n); g = g[::-1]
        if horiz: out[:, sl] *= g[None, :, None]
        else: out[sl] *= g[:, None, None]
    paste_shift(out, B, sg * (s - L), horiz)
    _mblur(out, _speed(c, e, p, L) * 0.8, horiz); np.copyto(frame(c), out)


@effect('spin', 'spin: the shot whirls into the next one through the cut, with rotational blur')
def fx_spin(c, e):
    p, A, B = ab(c, e); H, W = A.shape[:2]; deg = num(e, 'angle', 180) / 2 * (-1 if txt(e, 'dir', 'cw') == 'ccw' else 1)
    if p < 0.5: src, a = A, deg * (2 * p) ** 2                         # A accelerates away, B decelerates in
    else: src, a = B, -deg * (2 * (1 - p)) ** 2
    zoom = 1 + 0.3 * (1 - abs(2 * p - 1)) ** 1.5
    spread = abs(deg) * 4 * (1 - abs(2 * p - 1)) / max(1, e.d * getattr(c, 'fps', 30)) * num(e, 'blur', 1.0)   # degrees per frame
    n = int(clamp(spread / 1.2, 1, 16))
    if n <= 1:
        M = cv2.getRotationMatrix2D((W / 2, H / 2), a, zoom)
        cv2.warpAffine(src, M, (W, H), dst=buf('sp_o', (H, W, 3)), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        np.copyto(frame(c), buf('sp_o', (H, W, 3))); return
    q = 3; w, h = W // q, H // q                                        # blurred frames are soft: average many rotations at 1/3 size
    small = cv2.resize(src, (w, h), interpolation=cv2.INTER_AREA); acc = np.zeros((h, w, 3), np.float32); tmp = np.empty_like(acc)
    for j in range(n):
        M = cv2.getRotationMatrix2D((w / 2, h / 2), a + (j / (n - 1) - 0.5) * spread, zoom)
        cv2.warpAffine(small, M, (w, h), dst=tmp, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT); acc += tmp
    acc *= np.float32(1 / n); cv2.resize(acc, (W, H), dst=frame(c), interpolation=cv2.INTER_LINEAR)


@effect('dissolve', 'cross-dissolve between the two shots of a cut')
def fx_dissolve(c, e):
    p, A, B = ab(c, e); q = ease_inout(p); out = buf('ds_o', A.shape)
    cv2.addWeighted(A, 1 - q, B, q, 0, dst=out); np.copyto(frame(c), out)


LEAKS = {'warm': [(255, 120, 40), (255, 190, 90), (255, 70, 60)], 'golden': [(255, 190, 80), (255, 230, 150), (255, 150, 50)],
         'pink': [(255, 90, 160), (255, 150, 120), (200, 80, 255)], 'cool': [(80, 160, 255), (150, 220, 255), (120, 90, 255)],
         'rainbow': [(255, 70, 70), (255, 200, 60), (70, 200, 255)]}


@effect('light-leak', 'a film light leak washes over the cut (warm, golden, pink, cool or rainbow)')
def fx_light_leak(c, e):
    at = _at(e); W, H = c.W, c.H; amt = num(e, 'amount', 0.75)
    k = math.exp(-((c.lt - at) / max(0.08, min(at, e.d - at) * 0.62)) ** 2) * amt * env(c, e, 0.05, 0.05)
    if k < 0.01: return
    pal = LEAKS.get(txt(e, 'style', 'warm'), LEAKS['warm']); q = 8; w, h = W // q, H // q
    rnd = random.Random(int(num(e, 'seed', 4))); prog = c.lt / max(e.d, 1e-3)
    if 'blobs' not in e.state:
        e.state['blobs'] = [(rnd.uniform(-0.3, 0.3), rnd.uniform(0.1, 0.9), rnd.uniform(0.35, 0.7), pal[j % len(pal)], rnd.uniform(0.6, 1.3)) for j in range(5)]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32); xx /= w; yy /= h; L = np.zeros((h, w, 3), np.float32)
    for x0, y0, r, cc, sp in e.state['blobs']:
        bx = x0 - 0.4 + prog * 1.6 * sp; d = ((xx - bx) / r) ** 2 + ((yy - y0) / (r * 1.3)) ** 2
        L += np.exp(-d * 2.2)[..., None] * (np.float32(cc) / 255)
    L = np.clip(L * k, 0, 0.92); Lf = buf('lk', (H, W, 3)); cv2.resize(L, (W, H), dst=Lf, interpolation=cv2.INTER_CUBIC)
    img = frame(c); t = buf('lk_t', (H, W, 3)); cv2.multiply(img, Lf, dst=t); cv2.add(img, Lf, dst=img); cv2.subtract(img, t, dst=img)   # screen


@effect('flare', 'an anamorphic lens flare streaks across the frame on the cut')
def fx_flare(c, e):
    at = _at(e); W, H = c.W, c.H; amt = num(e, 'amount', 1.0)
    ccol = col(e, 'color', (120, 190, 255))
    k = math.exp(-((c.lt - at) / max(0.08, min(at, e.d - at) * 0.6)) ** 2) * amt * (F.alpha_of(ccol) / 255)   # alpha = flare strength
    if k < 0.01: return
    cc = np.float32(ccol) / 255; q = 6; w, h = W // q, H // q
    prog = clamp(c.lt / max(e.d, 1e-3)); fx_ = (-0.15 + 1.3 * prog) * w; fy_ = num(e, 'y', 0.38) * h
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32); dx, dy = xx - fx_, yy - fy_
    core = np.exp(-(dx * dx + dy * dy) / (2 * (w * 0.05) ** 2)) * 1.2
    streak = np.exp(-(dy * dy) / (2 * (h * 0.009) ** 2)) * np.exp(-np.abs(dx) / (w * 0.9)) * 1.4 + np.exp(-(dy * dy) / (2 * (h * 0.03) ** 2)) * np.exp(-np.abs(dx) / (w * 0.4)) * 0.35
    halo = np.exp(-(dx * dx + dy * dy) / (2 * (w * 0.3) ** 2)) * 0.35
    L = core[..., None] * np.float32([1, 0.97, 0.92]) + (streak * 0.9 + halo)[..., None] * cc
    gx, gy = w / 2 + (w / 2 - fx_), h / 2 + (h / 2 - fy_)                 # ghosts on the line through the centre
    for t_, r_, a_ in ((0.5, 0.05, 0.25), (0.8, 0.09, 0.15), (1.15, 0.03, 0.3)):
        px, py = fx_ + (gx - fx_) * t_, fy_ + (gy - fy_) * t_
        L += (np.exp(-((xx - px) ** 2 + (yy - py) ** 2) / (2 * (w * r_) ** 2)) * a_)[..., None] * (cc * 0.6 + 0.4 * np.float32([1, 0.8, 0.6]))
    L = np.clip(L * k, 0, 1.5).astype(np.float32); Lf = buf('fl', (H, W, 3)); cv2.resize(L, (W, H), dst=Lf, interpolation=cv2.INTER_LINEAR)
    np.clip(Lf, 0, 1, out=Lf); img = frame(c); t = buf('fl_t', (H, W, 3)); cv2.multiply(img, Lf, dst=t); cv2.add(img, Lf, dst=img); cv2.subtract(img, t, dst=img)


# ---------- split screen ----------
def _cover(rgb, w, h, fy=0.4):
    ih, iw = rgb.shape[:2]; s = max(w / iw, h / ih); nw, nh = int(iw * s + 0.5), int(ih * s + 0.5)
    r = cv2.resize(rgb, (max(w, nw), max(h, nh)), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_LINEAR)
    x0 = (r.shape[1] - w) // 2; y0 = int((r.shape[0] - h) * fy); return r[y0:y0 + h, x0:x0 + w]


def ref_params(o):
    """(ref_x, ref_y, ref_zoom) of a split-screen clip: the reference moved (fractions of the frame) and scaled in its pane"""
    def n(k, d):
        v = o.get(k)
        try: return d if v in (None, '') else float(v)
        except (TypeError, ValueError): return d
    return n('ref_x', 0.0), n('ref_y', 0.0), clamp(n('ref_zoom', 1.0), 0.25, 4.0)


def ref_place(iw, ih, mw, mh, W, H, rx=0.0, ry=0.0, rz=1.0):
    """(s, x0, y0): the reference (iw x ih) scaled by s with its top-left at (x0, y0) px of its pane (mw x mh): cover,
    centred, at 35 % of the spare height; ref_x / ref_y move it (fractions of the frame), ref_zoom scales it; it keeps
    covering the pane (or, smaller than it, stays inside). web/src/model/splitRef.ts mirrors it."""
    s = max(mw / iw, mh / ih) * rz
    pw, ph = iw * s, ih * s
    x0 = (mw - pw) / 2 + rx * W; y0 = (mh - ph) * 0.35 + ry * H
    return s, PF._keep(x0, pw, 0, mw), PF._keep(y0, ph, 0, mh)


def ref_pane(media, mw, mh, W, H, o, bg):
    """the reference in its pane (mw x mh, RGB float 0-1): _cover by default; moved / zoomed with ref_x / ref_y /
    ref_zoom, the pane outside a picture smaller than it filled with the background colour"""
    rx, ry, rz = ref_params(o)
    if abs(rx) < 1e-6 and abs(ry) < 1e-6 and abs(rz - 1) < 1e-6:
        return _cover(media, mw, mh, 0.35).astype(np.float32) * np.float32(1 / 255)
    ih, iw = media.shape[:2]; s, x0, y0 = ref_place(iw, ih, mw, mh, W, H, rx, ry, rz)
    img = media; sx = sy = s
    if s < 0.75:                                                           # shrink with an area filter first (GPU: mipmaps)
        nw, nh = max(1, int(round(iw * s))), max(1, int(round(ih * s)))
        img = cv2.resize(media, (nw, nh), interpolation=cv2.INTER_AREA); sx, sy = s * iw / nw, s * ih / nh
    M = np.float32([[sx, 0, x0 + 0.5 * sx - 0.5], [0, sy, y0 + 0.5 * sy - 0.5]])   # pixel centres onto pixel centres
    pic = cv2.warpAffine(img, M, (mw, mh), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).astype(np.float32) * np.float32(1 / 255)
    ph, pw = ih * s, iw * s
    if pw >= mw - 0.5 and ph >= mh - 0.5: return pic
    xs = np.arange(mw, dtype=np.float32) + 0.5; ys = np.arange(mh, dtype=np.float32) + 0.5   # coverage of each pixel
    ax = np.clip(np.minimum(xs + 0.5, x0 + pw) - np.maximum(xs - 0.5, x0), 0, 1)
    ay = np.clip(np.minimum(ys + 0.5, y0 + ph) - np.maximum(ys - 0.5, y0), 0, 1)
    a = (ay[:, None] * ax[None, :])[..., None]
    return pic * a + (np.float32(bg[:3]) / 255) * (1 - a)


def split_vis(W, H, area, k):
    """the visible rect of your pane at animation k (int px): from the full frame to the pane"""
    ax0, ay0, ax1, ay1 = area
    x0, y0 = int(ax0 * k), int(ay0 * k)
    return x0, y0, min(W, x0 + int(round(W + (ax1 - ax0 - W) * k))), min(H, y0 + int(round(H + (ay1 - ay0 - H) * k)))


@effect('split-screen', 'split screen: a reference (photo, frame or live clip) and you, top/bottom or side by side')
def fx_split_screen(c, e):
    W, H = c.W, c.H; u = W / 1080; layout = txt(e, 'layout', 'top-bottom'); ratio = clamp(num(e, 'ratio', 0.5), 0.2, 0.8)
    me_first = txt(e, 'me', 'second') == 'first'; lt = c.lt
    k = ease_out(lt / 0.4) * ease_inout(clamp((e.d - lt) / 0.3)); vert = layout == 'top-bottom'
    if k <= 0.002: return
    # media pane content
    media = None; cards = getattr(e, 'cards', None) or []
    pick = int(num(e, 'pick', 0))
    items = F.media_items(e.o.get('_spec', '')) if flag(e, 'live', False) else []
    if items and items[pick % len(items)][1] is not None:                 # live: a timed item plays (a photo stays still)
        if 'clip' not in e.state:
            from .common import Frames
            src, t = items[pick % len(items)]; own = not src; src = src or c.src
            cap = cv2.VideoCapture(src); fps = cap.get(cv2.CAP_PROP_FPS) or 30; cap.release()
            e.state['clip'] = (Frames(src, None), t, fps, own)
        rd, ts, fps, own = e.state['clip']; fi = int(round((ts + lt * float(e.o.get('speed', 1.0))) * fps)); fr = rd.get(fi)
        if fr is not None and own and getattr(c, 'grade_at', None): fr = c.grade_at(fi, fr)
        media = fr
    elif cards:
        if 'still' not in e.state: e.state['still'] = np.asarray(cards[pick % len(cards)].convert('RGB'))
        media = e.state['still']
    mw, mh = (W, int(H * ratio)) if vert else (int(W * ratio), H)
    sw_, sh_ = (W, H - mh) if vert else (W - mw, H)
    if vert: m_rect = (0, sh_ if me_first else 0); s_rect = (0, 0 if me_first else mh)
    else: m_rect = (sw_ if me_first else 0, 0); s_rect = (0 if me_first else mw, 0)
    img = frame(c); src = buf('ss_src', img.shape); np.copyto(src, img)
    # you: the footage framed on the person inside your pane (studio.pushframe: steady, never cuts the chin; frame_x /
    # frame_y / frame_zoom on top), animated from the full frame; the pane itself grows from the full frame to its rect
    area = (s_rect[0], s_rect[1], s_rect[0] + sw_, s_rect[1] + sh_)
    fx_, fy_, fz = PF.params(e.o)
    if e.o.get('frame_zoom') in (None, '') and e.o.get('zoom') not in (None, ''): fz = num(e, 'zoom', 1.15) / 1.15   # older plans
    pop = PF.pop_rise(e.o, area, W, H)                                   # pop_out: the top of the head over the reference
    xf = PF.fit(W, H, area, PF.ctx_stats(c, e), fx_, fy_, fz, pop=pop)
    if k >= 0.999: PF.warn(c, e, area, xf, pop)
    vis = split_vis(W, H, area, k)
    bgcol = col(e, 'bg', (12, 12, 14)); bgc = np.float32(bgcol) / 255; ba = F.alpha_of(bgcol) / 255
    if k < 0.999 or media is None:                                                   # panes cover the whole frame once they are in
        if ba >= 1: img[:] = bgc
        else: img *= np.float32(1 - ba); img += bgc * np.float32(ba)              # see-through background: the shot shows through
    m0 = c.m
    PF.footage_in(c, src, PF.at(xf, k), vis, PF.needs_fill(W, H, area, xf[0]))
    # media pane slides in from its edge (ref_x / ref_y / ref_zoom: the reference moved / zoomed inside it)
    if media is not None:
        key = ('mp', mw, mh, id(media) if not flag(e, 'live', False) else 0, ref_params(e.o))
        if flag(e, 'live', False) or key not in e.state:
            mp = ref_pane(media, mw, mh, W, H, e.o, bgcol)
            if not flag(e, 'live', False):
                for old in [q for q in e.state if isinstance(q, tuple) and q and q[0] == 'mp']: del e.state[old]
                e.state[key] = mp
        else: mp = e.state[key]
        off = int((1 - k) * (mh if vert else mw)); mx0, my0 = m_rect
        if vert:
            if me_first: y = my0 + off; img[y:H] = mp[:H - y]
            else: img[0:mh - off] = mp[off:]
        else:
            if me_first: x = mx0 + off; img[:, x:W] = mp[:, :W - x]
            else: img[:, 0:mw - off] = mp[:, off:]
    dv = int(num(e, 'divider', 6) * u)
    if dv > 0:
        dc_ = col(e, 'divider_color', (255, 255, 255)); dcol = np.float32(dc_) / 255; da = F.alpha_of(dc_) / 255
        edge = (mh if not me_first else sh_) if vert else (mw if not me_first else sw_)
        band = img[max(0, edge - dv // 2):edge + dv // 2] if vert else img[:, max(0, edge - dv // 2):edge + dv // 2]
        if da >= 1: band[:] = dcol
        else: band *= np.float32(1 - da); band += dcol * np.float32(da)
    if pop and m0 is not None:                                           # the person cut out over the reference, around the head
        y1 = int(min(H, math.ceil(vis[1] + PF.POP_BAND * u)))
        if y1 > 0:
            s_, tx_, ty_ = PF.at(xf, k); M = np.float32([[s_, 0, tx_], [0, s_, ty_]])
            fg = cv2.warpAffine(src, M, (W, y1), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            mm = cv2.warpAffine(m0, M, (W, y1), flags=cv2.INTER_LINEAR)
            PF.pop_layer(c, fg, mm, (c.fx, c.fy, c.fw), y1, k)
    labels =[s.strip() for s in txt(e, 'labels', '').split('|')] if e.o.get('labels') else []
    for j, lab in enumerate(labels[:2]):
        if not lab: continue
        if ('lab', j) not in e.state:
            t = word_img(lab.upper(), 40 * u, 'uib', INK); ph = 72 * u
            p_ = F.rrect(t[0].width + 14 * u, ph, ph / 2, (255, 255, 255, 240)); p_.alpha_composite(t[0], (int(7 * u), int((ph - t[0].height) / 2 + 2 * u)))
            e.state[('lab', j)] = p_
        im = e.state[('lab', j)]; rx_, ry_ = (m_rect if j == 0 else s_rect); rw_, rh_ = ((mw, mh) if j == 0 else (sw_, sh_))
        F.place(c, im, rx_ + 30 * u + im.width / 2, ry_ + 40 * u + im.height / 2, 0.7 + 0.3 * ease_back((lt - 0.3 - 0.1 * j) / 0.3), 0, clamp((lt - 0.3) / 0.1) * k)

"""reel-studio effects, registered into the vendored effect library on import.

Transitions (put the window across a cut, `at` = the cut time in the edited video; default = middle):
  whip       fast whip-pan with motion blur              dir=left|right|up|down, strength
  zoom-blur  punch-in zoom with radial blur through the cut   amount
  flash      soft white flash on the cut                  amount
Kinetic text:
  kinetic    big lines slam in behind the head on their spoken times   text (|), times (|), font, color, accent, overlap
Captions:
  captions   2-3 word animated captions, active word highlighted   words (JSON path, edited time), y, size, accent, max
References:
  refs       picture cards of examples (frames of this video `@12.5`, other clips `clip.mp4@3`, or a folder)
             pop into the empty space around the person, or the video slides down and they fill a panel on top.
             images, labels (with |), title, mode=auto|space|push, zone=auto|top|left|right, accent (hex), stagger,
             live=1 -> each card PLAYS its clip from its @time (support video) instead of a still;
             push: height (panel), frame_x / frame_y / frame_zoom (the footage in the space left, studio.pushframe)
"""
import math

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from . import pushframe as PF
from .common import fx

F = fx()
effect, clamp, ease_out, ease_back, ease_inout = F.effect, F.clamp, F.ease_out, F.ease_back, F.ease_inout
F.PRO_CARD_FX = ('refs',)
F.push_into = PF.push           # split-headline / broll-split frame the person in the space they leave
F.pop_over = PF.pop_draw        # split-headline pop_out: the top of the head over the card


def best_spot(c, w, h, cands, margin=0.03):
    """Pick the candidate centre (x, y) where a w x h element is least covered by the person (matte), keeps clear of
    the face and stays inside the frame. Used for labels/stickers so small text never ends up behind someone."""
    W, H = c.W, c.H; best, score = cands[0], 1e9    # keeps clear of the person, the face, the edges, captions and app UI
    for x, y in cands:
        x0, y0, x1, y1 = int(x - w / 2), int(y - h / 2), int(x + w / 2), int(y + h / 2)
        out = max(0, -x0) + max(0, -y0) + max(0, x1 - W) + max(0, y1 - H)
        cx0, cy0, cx1, cy1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
        cover = float(c.m[cy0:cy1, cx0:cx1].mean()) if cx1 > cx0 and cy1 > cy0 else 1.0
        dx, dy = (x - c.fx) / (c.fw * 1.2 + w / 2), (y - c.fy) / (c.fw * 1.6 + h / 2)
        face = 1.0 if dx * dx + dy * dy < 1 else 0.0
        edge = 1.0 if min(x0, y0, W - x1, H - y1) < margin * W else 0.0
        band = max(0, min(y1, H * 0.86) - max(y0, H * 0.68)) / max(h, 1)       # caption band: keep it for subtitles
        ui = max(0, min(y1, H * 0.06) - max(y0, 0)) / max(h, 1)                 # top strip: app UI
        s = cover * 3 + face * 2 + out / max(w, h) * 4 + edge * 0.3 + band * 2.5 + ui * 1.5
        if s < score: best, score = (x, y), s
    return best


F.best_spot = best_spot


def _at(e):
    return float(e.o['at']) - e.start if 'at' in e.o else e.d / 2


def _phase(c, e):
    """(p, side): p rises 0->1 into the cut and falls 1->0 after it; side -1 before, +1 after."""
    at = _at(e)
    if c.lt < at: return (c.lt / max(at, 1e-3)) ** 2, -1
    return (1 - (c.lt - at) / max(e.d - at, 1e-3)) ** 2, 1


@effect('whip', 'whip-pan transition with motion blur across a cut')
def fx_whip(c, e):
    p, side = _phase(c, e); s = float(e.o.get('strength', 1.0))
    d = e.o.get('dir', 'left'); horiz = d in ('left', 'right'); sign = -1 if d in ('left', 'up') else 1
    L = c.W if horiz else c.H; off = int(round(-side * sign * p * L * 0.55 * s)) if side > 0 else int(round(sign * p * L * 0.55 * s))
    ax = 1 if horiz else 0
    if off:
        c.img = np.roll(c.img, off, axis=ax); c.m = np.roll(c.m, off, axis=ax)
        if horiz: c.fx = (c.fx + off) % c.W
        else: c.fy = (c.fy + off) % c.H
    k = int(p * L * 0.22 * s) | 1
    if k > 2: c.img = cv2.blur(c.img, (k, 1) if horiz else (1, k))


@effect('zoom-blur', 'punch-in zoom with radial blur through a cut')
def fx_zoom_blur(c, e):
    p, side = _phase(c, e); amt = float(e.o.get('amount', 0.45))
    if p < 0.01: return
    cx, cy = (c.fx, c.fy) if c.fw > c.W * 0.06 else (c.W / 2, c.H / 2)
    acc = np.zeros_like(c.img); n = 5
    for j in range(n):
        z = 1 + amt * p * (1 + 0.09 * j)
        M = np.float32([[z, 0, cx - z * cx], [0, z, cy - z * cy]])
        acc += cv2.warpAffine(c.img, M, (c.W, c.H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    z = 1 + amt * p * 1.18
    M = np.float32([[z, 0, cx - z * cx], [0, z, cy - z * cy]])
    c.img = acc / n; c.m = cv2.warpAffine(c.m, M, (c.W, c.H), flags=cv2.INTER_LINEAR)
    c.fx, c.fy, c.fw = cx + (c.fx - cx) * z, cy + (c.fy - cy) * z, c.fw * z


@effect('flash', 'soft white flash on a cut')
def fx_flash(c, e):
    at = _at(e); half = max(0.04, min(at, e.d - at))
    a = clamp(1 - abs(c.lt - at) / half) ** 1.6 * float(e.o.get('amount', 0.85))
    if a <= 0: return
    g = float(e.o.get('glow', 0.6) or 0)
    img = np.ascontiguousarray(c.img, np.float32); H, W = img.shape[:2]
    if g > 0:                                    # bloom: blurred highlights (1/8 size) spill light into the frame first
        sm = cv2.resize(img, (max(8, W // 8), max(8, H // 8)), interpolation=cv2.INTER_AREA)
        sm = np.clip((sm - 0.55) / 0.45, 0, 1) ** 2; sm = cv2.GaussianBlur(sm, (0, 0), max(2.0, W / 8 * 0.035)) * np.float32(a * g * 1.6)
        img = cv2.add(img, cv2.resize(sm, (W, H), interpolation=cv2.INTER_LINEAR))
    np.minimum(img, 1, out=img); img *= np.float32(1 - a); img += np.float32(a); c.img = img      # img + (1 - img) * a


# ---------- references ----------
def _fit(rgb, w, h):
    """Centre-crop an RGB numpy frame to w:h (a little above centre, where faces are) and resize."""
    ih, iw = rgb.shape[:2]; ar = w / h
    if iw / ih > ar: nw = int(ih * ar); x0 = (iw - nw) // 2; rgb = rgb[:, x0:x0 + nw]
    else: nh = int(iw / ar); y0 = max(0, int((ih - nh) * 0.35)); rgb = rgb[y0:y0 + nh]
    return Image.fromarray(cv2.resize(np.ascontiguousarray(rgb), (int(w), int(h)), interpolation=cv2.INTER_AREA)).convert('RGBA')


def _card(img, w, h, label, accent, u, info=False):
    """Rounded photo card with a white rim, soft shadow and an optional label pill under it.
    info=True also returns where the photo sits and its mask, so a live card can swap just the photo each frame."""
    im = _fit(np.asarray(img.convert('RGB')), w, h)
    rim = max(3, int(9 * u)); r = int(min(w, h) * 0.08)
    card = Image.new('RGBA', (int(w) + 2 * rim, int(h) + 2 * rim), (0, 0, 0, 0))
    ImageDraw.Draw(card).rounded_rectangle([0, 0, card.width - 1, card.height - 1], r + rim, fill=(255, 255, 255, 255))
    mask = Image.new('L', im.size, 0); ImageDraw.Draw(mask).rounded_rectangle([0, 0, im.width - 1, im.height - 1], r, fill=255)
    card.paste(im, (rim, rim), mask); px, py = rim, rim
    if label:
        f = F.font('uib', 34 * u); tw = f.getlength(label); ph = int(58 * u); pw = int(tw + 40 * u)
        out = Image.new('RGBA', (max(card.width, pw), card.height + ph // 2 + int(8 * u)), (0, 0, 0, 0))
        out.alpha_composite(card, ((out.width - card.width) // 2, 0)); px += (out.width - card.width) // 2
        pill = F.rrect(pw, ph, ph // 2, F.ink(accent)); ImageDraw.Draw(pill).text((pw / 2, ph / 2), label, font=f, fill=(255, 255, 255, 255), anchor='mm')
        out.alpha_composite(pill, ((out.width - pw) // 2, card.height - ph // 2))
        card = out
    blur, dy = max(6, int(22 * u)), int(10 * u); pad = blur * 2 + abs(dy)
    sh = F.shadowed(card, blur, dy, 110)
    return (sh, (px + pad, py + pad), mask) if info else sh


def _zone(c, n, mode, zone):
    """Pick where the cards go: the emptiest region around the person, or a pushed panel."""
    W, H = c.W, c.H; fx_, fy_, fw = c.fx, c.fy, c.fw
    head_top = fy_ - fw * 1.25
    cands = {
        'top': (W * 0.05, H * 0.05, W * 0.95, min(head_top - H * 0.015, H * 0.5)),
        'left': (W * 0.03, H * 0.1, fx_ - fw * 1.3, H * 0.72),
        'right': (fx_ + fw * 1.3, H * 0.1, W * 0.97, H * 0.72),
    }
    best, score = None, 0
    for k, (x0, y0, x1, y1) in cands.items():
        if zone not in ('auto', k) or x1 - x0 < W * 0.22 or y1 - y0 < H * 0.12: continue
        occ = float(c.m[int(y0):int(y1), int(x0):int(x1)].mean())
        s = (x1 - x0) * (y1 - y0) * (1 - occ) ** 3
        if occ < 0.12 and s > score: best, score = (k, (x0, y0, x1, y1)), s
    if mode == 'space' or (mode == 'auto' and best and score > W * H * 0.09):
        return best or ('top', cands['top'])
    return ('push', None)


def _layout(kind, box, n, aspect=0.8):
    """Card centres and size for n cards in a box: a row for top/push, a column for the sides."""
    x0, y0, x1, y1 = box; bw, bh = x1 - x0, y1 - y0
    if kind in ('top', 'push'):
        gap = bw * 0.04; w = min((bw - gap * (n - 1)) / n, bh * 0.78 * aspect); h = w / aspect
        tot = n * w + (n - 1) * gap; xs = [x0 + (bw - tot) / 2 + w / 2 + j * (w + gap) for j in range(n)]
        return [(x, y0 + bh * 0.47) for x in xs], w, h
    gap = bh * 0.04; h = min((bh - gap * (n - 1)) / n * 0.86, bw * 0.92 / aspect); w = h * aspect
    tot = n * h + (n - 1) * gap / 0.86; ys = [y0 + (bh - tot) / 2 + h / 2 + j * (h + gap / 0.86) for j in range(n)]
    return [((x0 + x1) / 2, y) for y in ys], w, h


@effect('refs', 'example cards pop into the empty space, or the video slides down under a panel of them')
def fx_refs(c, e):
    W, H = c.W, c.H; u = W / 1080
    cards = e.cards or []
    if not cards: return
    labels = [s.strip() for s in e.o.get('labels', '').split('|')] if e.o.get('labels') else []
    n = len(cards); accent = F.rgb(e.o.get('accent'), (217, 119, 87))
    if 'zone' not in e.state: e.state['zone'] = _zone(c, n, e.o.get('mode', 'auto'), e.o.get('zone', 'auto'))
    kind, box = e.state['zone']
    k_in = ease_out(c.lt / 0.38); k_out = clamp((e.d - c.lt) / 0.25); k = k_in * k_out
    title = e.o.get('title', '')
    if kind == 'push':
        ph = H * float(e.o.get('height', 0.40))
        bg_src = c.img.copy() if 'bg' not in e.state else None
        PF.push(c, e, (0, ph, W, H), k)   # the footage framed on the person under the panel (frame_x / frame_y / frame_zoom)
        top = ph * k - ph
        if 'bg' not in e.state:
            if e.o.get('panel', 'blur') == 'solid':   # brand panel: deep charcoal with a soft accent glow at the bottom edge
                yy = np.linspace(0, 1, H, dtype=np.float32)[:, None, None]
                base = np.float32([18, 18, 22]) / 255; glow = np.float32(accent) / 255 * np.float32(F.alpha_of(accent) / 255)
                e.state['bg'] = np.broadcast_to(base * (1 - 0.25 * yy) + glow * 0.10 * yy ** 3, (H, W, 3)).copy()
            else:                                     # the shot itself, blurred and darkened: reads as part of the scene
                small = cv2.resize(bg_src, (W // 8, H // 8), interpolation=cv2.INTER_AREA)
                e.state['bg'] = np.clip(cv2.resize(cv2.GaussianBlur(small, (0, 0), 6), (W, H)) * 0.42, 0, 1)
        bg = e.state['bg'][:int(ph)]
        y0, y1 = int(max(0, top)), int(max(0, top + ph))
        if y1 > y0:
            c.img[y0:y1] = bg[int(ph) - (y1 - y0):]
            edge = max(2, int(4 * u)); ea = F.alpha_of(accent) / 255; band = c.img[max(0, y1 - edge):y1]
            if ea >= 1: band[:] = np.float32(accent) / 255
            else: band *= np.float32(1 - ea); band += np.float32(accent) / 255 * np.float32(ea)       # see-through accent line
        box = (W * 0.05, top + ph * (0.24 if title else 0.08), W * 0.95, top + ph * 0.97)
        if title:
            f = F.font('uib', 62 * u); ti = Image.new('RGBA', (W, int(100 * u)), (0, 0, 0, 0))
            ImageDraw.Draw(ti).text((W / 2, 50 * u), title, font=f, fill=(255, 255, 255, 255), anchor='mm')
            F.comp(c, ti, 0, top + ph * 0.05, alpha=clamp((c.lt - 0.15) / 0.2) * k_out)
    elif title:
        x0, y0, x1, y1 = box; f = F.font('uib', 52 * u)
        ti = F.text_img(title, 52 * u, 'uib', shadow=8); F.place(c, ti, (x0 + x1) / 2, y0 + ti.height / 2, alpha=k, behind=True)
        box = (x0, y0 + ti.height * 1.2, x1, y1)
    pos, w, h = _layout('push' if kind == 'push' else kind, box, n, float(e.o.get('aspect', 0.62 if kind in ('push', 'top') else 0.8)))   # vertical shots -> phone-shaped cards
    st = float(e.o.get('stagger', 0.16))
    key = ('cards', int(w))
    live = str(e.o.get('live', '0')).strip().lower() not in ('0', '', 'false', 'no', 'off') and bool(e.o.get('_spec'))   # UI sends real booleans
    if key not in e.state:
        e.state[key] = [_card(cards[j], w, h, labels[j] if j < len(labels) else '', accent, u, info=live) for j in range(n)]
    if live and 'clips' not in e.state:   # '@t' / 'clip.mp4@t' items play from t, one sequential reader per card
        from .common import Frames
        clips = []
        for src, t in F.media_items(e.o.get('_spec', '')):
            if t is None: clips.append(None); continue                    # a photo / file in the list: stays a still card
            src = src or c.src; cap = cv2.VideoCapture(src); fps = cap.get(cv2.CAP_PROP_FPS) or 30; cap.release()
            clips.append((Frames(src, None), t, fps, not src or src == c.src))
        e.state['clips'] = clips
    for j, (x, y) in enumerate(pos):
        t0 = 0.18 + st * j
        if c.lt < t0: continue
        card = e.state[key][j]
        if live and (j >= len(e.state['clips']) or e.state['clips'][j] is None): card = card[0]   # more images than clips / a photo: still card
        elif live:
            rd, ts, fps, own = e.state['clips'][j]; tpl, (px, py), mk = card
            fi = int(round((ts + c.lt) * fps)); fr = rd.get(fi)
            if fr is not None and getattr(c, 'grade_at', None) and own:
                fr = c.grade_at(fi, fr)                                    # same colour as the rest of the reel
            card = tpl.copy()
            if fr is not None: card.paste(_fit(fr, mk.width, mk.height), (px, py), mk)
        pk = F.pop(c, t0, 0.34); bob = 5 * u * math.sin(2 * math.pi * (c.lt * 0.5 + j * 0.23))
        rot = (-4, 3, -2, 4, -3)[j % 5] * (1.6 - 0.6 * pk)
        F.place(c, card, x, y + bob + (1 - pk) * 40 * u, 0.55 + 0.45 * pk, rot, clamp((c.lt - t0) / 0.1) * k_out,
                behind=(kind != 'push'))
    PF.pop_draw(c, e)                                                     # push + pop_out: the top of the head over the panel


# ---------- captions ----------
_WORDS = {}
def _chunks(path, max_words=3, gap=0.35):
    """Group timed words into short caption chunks: break on punctuation (any script), pauses or max_words (words
    written without spaces, CJK or Thai, count a third per character cluster): textlayout.chunk_words."""
    if (path, max_words) not in _WORDS:
        import json
        with open(path, encoding='utf-8') as fh: ws = json.load(fh)
        _WORDS[(path, max_words)] = F.TL.chunk_words(ws, max_words, gap)
    return _WORDS[(path, max_words)]


@effect('captions', 'short animated captions, the spoken word highlighted')
def fx_captions(c, e):
    """words = JSON [{w,s,e}] in edited-video time. y (0-1, centre of the line), size (x W), accent (hex), max (words per chunk)."""
    if not e.o.get('words'): return
    t = e.start + c.lt; chunks = _chunks(e.o['words'], int(e.o.get('max', 3)))
    k = next((k for k, (a, b, _) in enumerate(chunks) if a <= t < b), None)
    if k is None: return
    a, b, words = chunks[k]; act = max([j for j, w in enumerate(words) if w['s'] - 0.02 <= t] or [0])
    key = ('cap', k, act)
    if key not in e.state:
        W = c.W; S = float(e.o.get('size', 0.074)) * W; accent = F.rgb(e.o.get('accent'), (255, 214, 10))
        txt = [w['w'] for w in words]; kind = str(e.o.get('font') or 'uib'); f = F.font(kind, S)
        # words in order of reading: right-to-left chunks run from the right, CJK / Thai words touch; fit wrap: more
        # lines at the asked size instead of a smaller one (textlayout.word_lines)
        wrap = str(e.o.get('fit') or 'shrink') == 'wrap'
        def lines(f): return F.TL.word_lines(txt, [f.getlength(x) for x in txt], f.getlength(' '), W * 0.86, wrap)
        while max(w for _, _, w in lines(f)) > W * 0.86 and S > 20:
            S *= 0.92; f = F.font(kind, S)
        ls = lines(f); tw = int(max(w for _, _, w in ls)); lh = int(S * 1.2); th = int(S * 1.35) + lh * (len(ls) - 1); pad = int(S * 0.35)
        lay = Image.new('RGBA', (tw + 2 * pad, th + 2 * pad), (0, 0, 0, 0)); d = ImageDraw.Draw(lay)
        sh = Image.new('RGBA', lay.size, (0, 0, 0, 0)); ds = ImageDraw.Draw(sh)
        for li, (idx, xs, lw) in enumerate(ls):
            for j, x0 in zip(idx, xs):
                x = pad + (tw - lw) / 2 + x0 if len(ls) > 1 else pad + x0; y = pad + li * lh; wd = txt[j]
                ds.text((x, y + S * 0.06), wd, font=f, fill=(0, 0, 0, 170))
                F.draw_text(lay, (x, y), wd, f, accent if j == act else (255, 255, 255), max(2, int(S * 0.045)), (20, 20, 22, 255))
        out = sh.filter(ImageFilter.GaussianBlur(S * 0.09)); out.alpha_composite(lay); e.state[key] = out
    im = e.state[key]; pk = ease_back(clamp((t - a) / 0.14))
    F.place(c, im, c.W / 2, c.H * float(e.o.get('y', 0.76)), 0.88 + 0.12 * pk, 0,
            clamp((t - a) / 0.03 + 0.34) * clamp((e.end - t) / 0.08))   # chunks follow each other: no blank frame between them


# ---------- kinetic text behind the person ----------
@effect('kinetic', 'big words slam in behind the person, one line per spoken beat, tucked behind the head')
def fx_kinetic(c, e):
    """text 'EVERY DAY|COSTS MONEY', times '9.4|10.6' (edited-video seconds each line lands; default evenly),
    font (anton|bold), color, accent (hex, last line), overlap (how far the block tucks behind the head, x face width)."""
    lines = [s for s in e.o.get('text', 'BIG|IDEA').split('|') if s]
    times = [float(t) - e.start for t in str(e.o.get('times', '')).split('|') if t] or [e.d * 0.6 * j / max(1, len(lines)) for j in range(len(lines))]
    W, H = c.W, c.H; u = W / 1080; kind = e.o.get('font', 'anton')
    base = F.rgb(e.o.get('color'), (255, 250, 240)); acc = F.rgb(e.o.get('accent'), (255, 214, 10))
    if 'imgs' not in e.state:
        imgs = [F.fit_text(ln.upper(), W * 0.92, kind, int(W * 0.34), fill=(acc if j == len(lines) - 1 and len(lines) > 1 else base), shadow=int(14 * u))
                for j, ln in enumerate(lines)]
        e.state['imgs'] = imgs
    imgs = e.state['imgs']; gap = -int(18 * u)
    total = sum(im.height for im in imgs) + gap * (len(imgs) - 1)
    head_top = c.fy - c.fw * 1.3
    bottom = head_top + c.fw * float(e.o.get('overlap', 0.45))                 # tuck the block's base behind the head
    top = max(H * 0.04, bottom - total); k_out = clamp((e.d - c.lt) / 0.22)
    y = top
    for j, im in enumerate(imgs):
        t0 = times[j] if j < len(times) else times[-1]
        if c.lt >= t0:
            q = (c.lt - t0) / 0.2; sc = 1 + 0.35 * (1 - ease_back(q)); a = clamp((c.lt - t0) / 0.07) * k_out
            F.place(c, im, W / 2, y + im.height / 2 - (1 - ease_out(q)) * 30 * u, sc, 0, a, behind=True)
        y += im.height + gap


# image filters (grade lane) and motion graphics register themselves into the same library
from . import filters, media_clip, motion, emoji_fx  # noqa: E402,F401


# ---------- B-roll cutaway ----------
@effect('cutaway', 'full-frame B-roll cutaway: a clip or image covers the shot while the voice keeps going')
def fx_cutaway(c, e):
    """images: one '@t' / 'clip.mp4@t' (plays from t) or an image folder/file. speed (clip playback rate), zoom (slow push
    across the clip, e.g. 1.08), fade (s, in and out), fit=cover|contain (contain = letterboxed on a blurred fill),
    move=push|pull|pan-left|pan-right|pan-up|pan-down|none (cover only; pans use the zoom's spare room)."""
    spec = e.o.get('_spec') or e.o.get('images') or ''
    if not spec: return
    speed = float(e.o.get('speed', 1.0)); fade = float(e.o.get('fade', 0.15))
    a = clamp(c.lt / max(fade, 1e-3)) * clamp((e.d - c.lt) / max(fade, 1e-3))
    if a <= 0: return
    if 'src' not in e.state:
        item = spec.split('|')[0]; src, _, t = item.rpartition('@')
        if '@' in item:
            from .common import Frames
            src = src or c.src; cap = cv2.VideoCapture(src); fps = cap.get(cv2.CAP_PROP_FPS) or 30; cap.release()
            e.state['src'] = ('clip', Frames(src, None), float(t or 0), fps)
        else:
            import glob, os
            path = item if os.path.isfile(item) else (sorted(glob.glob(os.path.join(item, '*.*'))) or [None])[0]
            img = cv2.cvtColor(cv2.imread(path), cv2.COLOR_BGR2RGB) if path else None
            e.state['src'] = ('still', img)
    s = e.state['src']
    if s[0] == 'clip':
        _, rd, ts, fps = s; fr = rd.get(int(round((ts + c.lt * speed) * fps)))
        if fr is None: return
        if getattr(c, 'grade_at', None) and spec.startswith('@'): fr = c.grade_at(int(round((ts + c.lt * speed) * fps)), fr)
    else:
        fr = s[1]
        if fr is None: return
    W, H = c.W, c.H; z = 1 + (float(e.o.get('zoom', 1.06)) - 1) * clamp(c.lt / max(e.d, 1e-3))
    h, w = fr.shape[:2]
    if e.o.get('fit', 'cover') == 'contain':
        sc = min(W / w, H / h) * z; fg = cv2.resize(fr, (int(w * sc), int(h * sc)), interpolation=cv2.INTER_AREA)
        bg = cv2.GaussianBlur(cv2.resize(fr, (W // 8, H // 8), interpolation=cv2.INTER_AREA), (0, 0), 4)
        out = (cv2.resize(bg, (W, H)).astype(np.float32) / 255) * 0.55
        y0, x0 = max(0, (H - fg.shape[0]) // 2), max(0, (W - fg.shape[1]) // 2); fg = fg[:H, :W]
        out[y0:y0 + fg.shape[0], x0:x0 + fg.shape[1]] = fg.astype(np.float32) / 255
    else:   # one float warp: sub-pixel smooth slow moves (integer crops step 1 px at a time and jitter)
        zm = max(1.0, float(e.o.get('zoom', 1.06))); mv = str(e.o.get('move', 'push') or 'push'); k = clamp(c.lt / max(e.d, 1e-3))
        k = 0.4 * k + 0.6 * k * k * (3 - 2 * k) if mv.startswith('pan') else k
        pre = max(W / w, H / h) * zm
        if pre < 0.9:                            # big photo / clip: shrink once with area filtering (no aliasing in the warp)
            key = ('pre', w, h)
            if s[0] == 'still' and key in e.state: fr = e.state[key]
            else:
                fr = cv2.resize(fr, (max(W, int(np.ceil(w * pre))), max(H, int(np.ceil(h * pre)))), interpolation=cv2.INTER_AREA)
                if s[0] == 'still': e.state[key] = fr
            h, w = fr.shape[:2]
        cov = max(W / w, H / h)
        zt = {'pull': zm - (zm - 1) * k, 'none': 1.0}.get(mv, zm if mv.startswith('pan') else 1 + (zm - 1) * k)
        sc = cov * zt; room_x, room_y = max(0.0, (w * sc - W) / 2 * 0.98), max(0.0, (h * sc - H) / 2 * 0.98)
        ox, oy = {'pan-left': (-room_x * (1 - 2 * k), 0), 'pan-right': (room_x * (1 - 2 * k), 0),      # the view travels that way
                  'pan-up': (0, -room_y * (1 - 2 * k)), 'pan-down': (0, room_y * (1 - 2 * k))}.get(mv, (0, 0))
        M = np.float32([[sc, 0, W / 2 - sc * w / 2 + ox], [0, sc, H / 2 - sc * h / 2 + oy]])
        out = cv2.warpAffine(fr, M, (W, H), flags=cv2.INTER_CUBIC if sc > 1 else cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101).astype(np.float32) / 255
    c.img = c.img * (1 - a) + out * a
    c.m = c.m * (1 - a)                                          # no person on screen during the cutaway


# ---------- zoom transitions (zoom in / out / through, crash zoom, spin zoom) ----------
def _zoomed(c, s, rot=0.0, blur=0.0, center=None):
    """The frame scaled by s and rotated by rot degrees around the face (or the centre), with radial motion blur
    (blur = extra scale spread across the samples). Updates the matte and face position like a camera move."""
    W, H = c.W, c.H
    cx, cy = center or ((c.fx, c.fy) if c.fw > W * 0.06 else (W / 2, H / 2))
    n = 1 if blur < 0.01 else int(min(9, 3 + blur * 30))
    acc = np.zeros_like(c.img)
    for k in range(n):
        sk = s * (1 + blur * k / max(1, n - 1)); rk = rot * (1 - 0.15 * k / max(1, n - 1))
        M = cv2.getRotationMatrix2D((cx, cy), rk, sk)
        acc += cv2.warpAffine(c.img, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    M = cv2.getRotationMatrix2D((cx, cy), rot, s)
    if s < 1:   # shrinking: the mirrored surround (continuous at the edge, so no seam line) fades into a soft blur
        acc /= n; n = 1
        msk = cv2.warpAffine(np.ones((H, W), np.float32), M, (W, H), flags=cv2.INTER_LINEAR)
        k = int(W * 0.06) | 1; msk = cv2.GaussianBlur(msk, (k, k), 0)[..., None]
        sm = cv2.resize(acc, (W // 8, H // 8), interpolation=cv2.INTER_AREA)
        sm = cv2.resize(cv2.GaussianBlur(sm, (0, 0), 4), (W, H), interpolation=cv2.INTER_LINEAR)
        acc = acc * msk + sm * (1 - msk)
    c.img = acc / n; c.m = cv2.warpAffine(c.m, M, (W, H), flags=cv2.INTER_LINEAR)
    c.fx, c.fy = M[0, 0] * c.fx + M[0, 1] * c.fy + M[0, 2], M[1, 0] * c.fx + M[1, 1] * c.fy + M[1, 2]; c.fw *= s


def _zphase(c, e):
    """(progress 0..1 into the cut on each side, side): eased in before the cut, eased out after it."""
    at = _at(e)
    if c.lt < at: return ease_in(c.lt / max(at, 1e-3)), -1
    return 1 - ease_out((c.lt - at) / max(e.d - at, 1e-3)), 1


def ease_in(x): x = clamp(x); return x * x * x


def _zcenter(c, e):
    """Where a zoom transition is aimed: target=face (default; the centre when no face is tracked), center, or point (x, y 0-1)."""
    tg = str(e.o.get('target', 'face') or 'face')
    if tg == 'point': return float(e.o.get('x', 0.5) or 0) * c.W, float(e.o.get('y', 0.5) or 0) * c.H
    return (c.W / 2, c.H / 2) if tg == 'center' else None


@effect('zoom-in', 'zoom transition: the shot rushes in, the next one lands from close up and settles')
def fx_zoom_in(c, e):
    p, side = _zphase(c, e); a = float(e.o.get('amount', 0.7))
    if p > 0.005: _zoomed(c, 1 + a * p, 0, blur=0.12 * p * float(e.o.get('blur', 1.0)), center=_zcenter(c, e))


@effect('zoom-out', 'zoom transition: the shot pulls away into the frame, the next one grows back to full size')
def fx_zoom_out(c, e):
    p, side = _zphase(c, e); a = float(e.o.get('amount', 0.45))
    if p > 0.005: _zoomed(c, 1 / (1 + a * p), 0, blur=-0.06 * p * float(e.o.get('blur', 1.0)), center=_zcenter(c, e))


@effect('zoom-through', 'zoom in / zoom out transition: punches into the shot, the next one arrives pulling back out')
def fx_zoom_through(c, e):
    p, side = _zphase(c, e); a = float(e.o.get('amount', 0.8))
    if p <= 0.005: return
    if side < 0: _zoomed(c, 1 + a * p, 0, blur=0.14 * p, center=_zcenter(c, e))              # in ...
    else: _zoomed(c, 1 / (1 + 0.45 * a * p), 0, blur=-0.07 * p, center=_zcenter(c, e))      # ... and out on the other side


@effect('crash-zoom', 'crash zoom: a violent punch into the face on the last frames before the cut, the next shot snaps in')
def fx_crash_zoom(c, e):
    p, side = _zphase(c, e); a = float(e.o.get('amount', 1.0))
    if p <= 0.005: return
    if side < 0: _zoomed(c, 1 + a * p, 0, blur=0.18 * p, center=_zcenter(c, e))
    else:
        ov = math.sin(p * math.pi) * 0.06 * a                                     # small overshoot as it lands
        _zoomed(c, 1 + 0.12 * a * p + ov, 0, blur=0.05 * p, center=_zcenter(c, e))


@effect('spin-zoom', 'spin zoom transition: rotates and zooms through the cut with motion blur')
def fx_spin_zoom(c, e):
    p, side = _zphase(c, e); a = float(e.o.get('amount', 0.6)); ang = float(e.o.get('angle', 35))
    if p > 0.005: _zoomed(c, 1 + a * p, -side * ang * p if side < 0 else ang * p, blur=0.12 * p, center=_zcenter(c, e))


# cinematic transitions and camera moves (they reuse the zoom helpers above, so they import last)
from . import effects_cine  # noqa: E402,F401

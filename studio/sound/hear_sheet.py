"""The listening sheet: one PNG of a mix that a model reads like a frame - the parts of the mix as waveforms (voice,
music, effects when the edit's parts are known), a spectrogram, the momentary loudness against the target, the words,
the cuts coloured by how the sound answers them (green within a frame, amber within 100 ms, red none) and the placed
sounds (green on time, red off or unheard). Pillow + numpy only.
"""
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from . import hear as H

W, PAD = 1600, 56
BG, GRID, TXT = (250, 250, 248), (226, 226, 222), (60, 60, 64)
COL = {'mix': (90, 98, 112), 'voice': (52, 110, 200), 'music': (220, 140, 40), 'fx': (200, 60, 120)}
OK, NEAR, BAD = (40, 160, 90), (230, 160, 30), (210, 50, 50)


def _font(size):
    for f in ('arial.ttf', 'DejaVuSans.ttf', 'LiberationSans-Regular.ttf'):
        try: return ImageFont.truetype(f, size)
        except OSError: continue
    return ImageFont.load_default()


def _wave(d, y, x0, x1, top, h, color):
    m = H.mono(y); n = len(m); cols = x1 - x0
    if n < cols or cols <= 0: return
    k = n // cols; seg = m[:k * cols].reshape(cols, k)
    lo, hi = seg.min(1), seg.max(1); s = h / 2 / max(1e-6, float(np.abs(m).max()))
    mid = top + h / 2
    for i in range(cols):
        d.line([(x0 + i, mid - hi[i] * s), (x0 + i, mid - lo[i] * s)], fill=color)


def _spec_img(m, cols, h):
    L = H.log_mel(m, n_fft=2048, hop=max(240, len(m) // max(1, cols)), n_mels=h // 2 or 1, fmin=40, fmax=16000)
    L = np.clip((L - (L.max() - 70)) / 70, 0, 1)
    rgb = np.stack([np.clip(1.5 * L, 0, 1) * 255, np.clip(1.6 * L - 0.4, 0, 1) * 255, (0.35 + 0.65 * (1 - L)) * 120 * (L > 0.02)], -1)
    img = Image.fromarray(rgb[::-1].astype(np.uint8)).resize((cols, h), Image.BILINEAR)
    return img


def sheet(x, out_png, tl=None, ctx=None, stems=None, t0=0.0, title=''):
    """Write the sheet of mix x (with its timeline result tl, the edit's context and parts) to out_png."""
    x = H.as_stereo(x); dur = len(x) / H.SR; x0, x1 = PAD, W - 16; cols = x1 - x0
    parts = [('voice', stems['voice']), ('music', stems['music']), ('fx', stems['fx'])] if stems else [('mix', x)]
    parts = [(k, y) for k, y in parts if np.abs(y).max() > 1e-5] or [('mix', x)]
    wave_h, spec_h, loud_h, word_h = 70, 150, 90, 14
    Hh = 40 + len(parts) * (wave_h + 6) + spec_h + loud_h + word_h + 70
    img = Image.new('RGB', (W, Hh), BG); d = ImageDraw.Draw(img); f, fs = _font(14), _font(11)
    px = lambda t: x0 + (t / max(dur, 1e-6)) * cols
    d.text((x0, 10), title or f'{dur:.1f} s', fill=TXT, font=f)
    y = 36
    for k, yy in parts:
        d.rectangle([x0, y, x1, y + wave_h], outline=GRID); _wave(d, yy, x0, x1, y, wave_h, COL[k])
        d.text((6, y + wave_h / 2 - 7), k, fill=COL[k], font=fs); y += wave_h + 6
    img.paste(_spec_img(H.mono(x), cols, spec_h), (x0, y)); d.text((6, y + 4), '16k', fill=TXT, font=fs); d.text((6, y + spec_h - 14), '40', fill=TXT, font=fs)
    ys = y; y += spec_h + 6
    # loudness (momentary) against the target
    lo = (tl or {}).get('loudness') or {}; mo = lo.get('momentary')
    d.rectangle([x0, y, x1, y + loud_h], outline=GRID)
    ly = lambda v: y + loud_h - (max(-40.0, min(0.0, v)) + 40) / 40 * loud_h
    tgt = (ctx or {}).get('target_lufs')
    if tgt is not None: d.line([(x0, ly(tgt)), (x1, ly(tgt))], fill=(150, 150, 150)); d.text((x1 - 90, ly(tgt) - 13), f'target {tgt}', fill=TXT, font=fs)
    if mo:
        pts = [(px(mo['t0'] + i * mo['dt']), ly(v)) for i, v in enumerate(mo['lufs'])]
        if len(pts) > 1: d.line(pts, fill=(52, 110, 200), width=2)
    d.text((6, y + 4), 'LUFS', fill=TXT, font=fs); ly0 = y; y += loud_h + 4
    for w in (ctx or {}).get('words') or []:
        a, b = float(w['s']) - t0, float(w['e']) - t0
        if b < 0 or a > dur: continue
        d.rectangle([px(max(0, a)), y, px(min(dur, b)), y + word_h], fill=(200, 210, 228))
    d.text((6, y), 'words', fill=TXT, font=fs); yw = y + word_h
    top, bot = 34, yw
    for it in ((tl or {}).get('sync') or {}).get('items', []):
        t = it['t'] - t0
        if not 0 <= t <= dur: continue
        c = OK if it['status'] == 'OK' else NEAR if it['status'] in ('near', 'swell', 'peak') else BAD
        d.line([(px(t), top), (px(t), bot)], fill=c, width=2)
        d.text((px(t) + 3, bot + 2), (it.get('transition') or 'cut')[:12], fill=c, font=fs)
    for s in (tl or {}).get('sounds') or []:
        t = s['t'] - t0
        if not 0 <= t <= dur: continue
        c = OK if s['status'] in ('on time', 'swell peak') else (150, 150, 150) if s['status'] == 'shared' else BAD
        d.polygon([(px(t), ys - 2), (px(t) - 5, ys - 10), (px(t) + 5, ys - 10)], fill=c)
    for g in lo.get('silences') or []:
        a, b = g['start'] - t0, g['end'] - t0
        d.rectangle([px(max(0, a)), ly0, px(min(dur, b)), ly0 + loud_h], outline=BAD)
    yt = bot + 18
    step = 1 if dur <= 15 else 2 if dur <= 40 else 5 if dur <= 120 else 15 if dur <= 600 else 60
    t = 0.0
    while t <= dur + 1e-6:
        d.line([(px(t), yt), (px(t), yt + 5)], fill=TXT); d.text((px(t) - 10, yt + 6), H.fmt_t(t + t0)[:-3], fill=TXT, font=fs); t += step
    d.text((x0, Hh - 18), 'cuts: green = a sound within one frame, amber = within 100 ms / a swell, red = none; triangles = placed sounds (green on time, red off or unheard, grey two at once); red boxes = silent gaps',
           fill=TXT, font=fs)
    img.save(out_png, optimize=True)
    return out_png

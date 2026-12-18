"""Audio effects for the mix (numpy + ffmpeg filters, no extra dependencies).

  join_pieces   crossfaded cut joins: equal-power fades centred on each edit point, J/L split edits (studio.cut)
  room_tone     fills holes (cut dips, digital silence) with the recording's own room tone (studio.master)
  voice_fx      voice looks over time ranges: warm, bright, presence, deess, room, telephone, radio, megaphone,
                voiceover (studio.master, plan.audio.voice_fx)
  duck_gain     speech-keyed music ducking: look-ahead attack, hold through short gaps, smooth release

Every effect is level-matched or level-neutral, so the voice stays as loud and even as the master expects.
"""
import numpy as np

SR = 48000


def _ramp(n, up=True, power=True):
    """Fade of n samples: equal-power (sin) for uncorrelated material, equal-gain (sin^2) for correlated."""
    x = np.linspace(0, np.pi / 2, max(1, n), dtype=np.float32)
    f = np.sin(x) if power else np.sin(x) ** 2
    return f if up else f[::-1]


def _speech_db(x, sr=SR):
    """Typical loud-speech level (90th percentile of 50 ms RMS, dB) - what the ear compares between two versions."""
    w = sr // 20; n = len(x) // w
    if n < 2: return 20 * np.log10(np.sqrt((x.astype(np.float64) ** 2).mean() + 1e-12))
    r = np.sqrt((x[:n * w].reshape(n, w).astype(np.float64) ** 2).mean(1) + 1e-12)
    return float(20 * np.log10(np.percentile(r, 90)))


# ---------- cut joins ----------
def edit_points(segs, duration):
    """Audio edit point of every join (output seconds): the picture cut moved by the outgoing piece's `l_cut`
    (its sound runs on under the next picture) and the incoming piece's `j_cut` (its sound starts early)."""
    pts = []
    for k in range(1, len(segs)):
        a, b = segs[k - 1], segs[k]
        e = float(b['out_start']) + float(a.get('l_cut', 0) or 0) - float(b.get('j_cut', 0) or 0)
        pts.append(min(max(e, float(a['out_start']) + 0.02), float(b['out_end']) - 0.02))
    return pts


def join_pieces(src, segs, duration, xfade_ms=20.0, edge_ms=5.0, sr=SR):
    """Assemble the kept pieces of `src` (float [N] or [N, C] at sr) into the edit, `duration` seconds long.
    segs: timeline segments (src_start, out_start, out_end, audio_offset, gain_db, mute_audio, j_cut, l_cut).
    Each join is an equal-power crossfade of `xfade_ms` centred on its edit point, using a few ms of handle from
    either side of the cut (no dip to silence, no click); the very start and end, and both sides of a gap (empty edit
    time between pieces: silence), get a short fade."""
    n = int(round(duration * sr)); ch = None if src.ndim == 1 else src.shape[1]
    out = np.zeros(n if ch is None else (n, ch), np.float32)
    if not segs: return out
    pts = edit_points(segs, duration); K = len(segs)
    # touching neighbours crossfade; across a gap each side just fades (the gap is silence)
    joined = [k > 0 and float(segs[k]['out_start']) - float(segs[k - 1]['out_end']) < 1e-3 for k in range(K)] + [False]
    for k, s in enumerate(segs):
        left, right = joined[k], joined[k + 1]
        a = pts[k - 1] if left else (0.0 if k == 0 and float(s['out_start']) < 1e-3 else float(s['out_start']))
        b = pts[k] if right else (duration if k == K - 1 else float(s['out_end']))
        seglen = int((b - a) * sr)
        if seglen <= 0: continue
        h = int(min(xfade_ms / 2000 * sr, seglen / 4))                         # handle each side of an edit point
        ia = int(round(a * sr)) - (h if left else 0); ib = int(round(b * sr)) + (h if right else 0)
        ia, ib = max(0, ia), min(n, ib)
        if ib <= ia: continue
        shift = int(round((float(s['src_start']) - float(s.get('audio_offset', 0) or 0) - float(s['out_start'])) * sr))
        j0, j1 = ia + shift, ib + shift                                         # source samples under [ia, ib)
        piece = np.zeros((ib - ia,) + (() if ch is None else (ch,)), np.float32)
        c0, c1 = max(0, j0), min(len(src), j1)
        if c1 > c0: piece[c0 - j0:c1 - j0] = src[c0:c1]
        if s.get('mute_audio'): piece[:] = 0
        elif s.get('gain_db'): piece *= np.float32(10 ** (float(s['gain_db']) / 20))
        w = np.ones(ib - ia, np.float32)
        if left: m = min(2 * h, len(w)); w[:m] *= _ramp(m, True)
        else: m = min(int(edge_ms / 1000 * sr), len(w)); w[:m] *= _ramp(m, True, False)
        if right: m = min(2 * h, len(w)); w[len(w) - m:] *= _ramp(m, False)
        else: m = min(int(edge_ms / 1000 * sr), len(w)); w[len(w) - m:] *= _ramp(m, False, False)
        out[ia:ib] += piece * (w if ch is None else w[:, None])
    return out


# ---------- room tone ----------
def room_tone(x, level_db=0.0, sr=SR, info=None):
    """Fill holes with room tone. The recording's own background (spectrum of its quietest non-silent frames) is
    synthesized as seamless noise at the pause floor and added only where the signal drops under that floor, so cut
    dips and digitally silent stretches stop sounding dead while speech is untouched. level_db: relative to the
    measured floor. x: [N] or [N, C]."""
    mono = x.mean(1) if x.ndim == 2 else x
    hop = sr // 100; T = len(mono) // hop
    if T < 100: return x
    p = (mono[:T * hop].reshape(T, hop).astype(np.float64) ** 2).mean(1); db = 10 * np.log10(p + 1e-14)
    live = db > -90
    if live.sum() < 50: return x
    floor = float(np.percentile(db[live], 10)) + float(level_db)
    if floor < -85: return x
    lo, hi = np.percentile(db[live], [3, 20]); sel = np.where(live & (db >= lo) & (db <= hi))[0]
    nfft = 2048; win = np.hanning(nfft); spec = np.zeros(nfft // 2 + 1); cnt = 0
    for i in sel[::max(1, len(sel) // 400)]:
        seg = mono[i * hop:i * hop + nfft]
        if len(seg) == nfft: spec += np.abs(np.fft.rfft(seg * win)) ** 2; cnt += 1
    if not cnt: return x
    shape = np.convolve(np.sqrt(spec / cnt), np.ones(9) / 9, 'same')
    L = 1 << 18; fL = np.fft.rfftfreq(L, 1 / sr)                               # ~5.5 s, periodic: tiles seamlessly
    mag = np.interp(fL, np.fft.rfftfreq(nfft, 1 / sr), shape)
    rng = np.random.default_rng(7)
    bed = np.fft.irfft(mag * np.exp(2j * np.pi * rng.random(len(mag))), L)
    bed *= np.sqrt(10 ** (floor / 10) / ((bed ** 2).mean() + 1e-20))
    bed = np.tile(bed, len(mono) // L + 1)[:len(mono)].astype(np.float32)
    ps = np.convolve(p, np.ones(3) / 3, 'same')
    fill = np.sqrt(np.clip(1 - ps / 10 ** (floor / 10), 0, 1)); fill = np.convolve(fill, np.ones(5) / 5, 'same')
    g = np.interp(np.arange(len(mono)) / hop - 0.5, np.arange(T), fill).astype(np.float32)
    if info is not None: info.update(room_floor_db=round(floor, 1), room_filled_pct=round(float((fill > 0.3).mean() * 100), 1))
    add = bed * g
    return (x + add[:, None]) if x.ndim == 2 else (x + add)


# ---------- voice looks over time ranges ----------
# preset -> (ffmpeg chain, drive dB (0 = clean), ffmpeg chain after the drive)
LOOKS = {
    'warm':      ('equalizer=f=180:t=q:w=0.8:g=3,equalizer=f=3500:t=q:w=1.2:g=-1,highshelf=f=8000:t=q:w=0.7:g=-3', 0, ''),
    'bright':    ('highpass=f=100:p=2,equalizer=f=4500:t=q:w=1:g=2.5,highshelf=f=9500:t=q:w=0.7:g=4', 0, ''),
    'presence':  ('equalizer=f=250:t=q:w=1:g=-2,equalizer=f=3000:t=q:w=1.1:g=4,equalizer=f=5500:t=q:w=1.5:g=1.5', 0, ''),
    'telephone': ('highpass=f=300:p=2,highpass=f=300:p=2,lowpass=f=3400:p=2,lowpass=f=3400:p=2,equalizer=f=1600:t=q:w=1:g=5', 8,
                  'highpass=f=300:p=2,lowpass=f=3600:p=2'),
    'radio':     ('highpass=f=160:p=2,highpass=f=160:p=2,lowpass=f=5500:p=2,lowpass=f=5500:p=2,equalizer=f=1100:t=q:w=0.9:g=3,'
                  'equalizer=f=3500:t=q:w=1.2:g=2', 5, 'lowpass=f=6000:p=2'),
    'megaphone': ('highpass=f=500:p=2,highpass=f=500:p=2,lowpass=f=4200:p=2,lowpass=f=4200:p=2,equalizer=f=1900:t=q:w=1.6:g=9', 16,
                  'highpass=f=450:p=2,lowpass=f=4500:p=2,aecho=0.8:0.7:7|13:0.3|0.18'),
    'voiceover': ('lowshelf=f=110:t=q:w=0.7:g=3,equalizer=f=300:t=q:w=1.1:g=-2.5,equalizer=f=3200:t=q:w=1:g=2,'
                  'highshelf=f=11000:t=q:w=0.7:g=1.5', 0, ''),
}
ALIASES = {'phone': 'telephone', 'reverb': 'room', 'de-ess': 'deess', 'deesser': 'deess', 'vo': 'voiceover', 'close': 'voiceover'}
PRESETS = sorted(set(LOOKS) | {'deess', 'room'})


def _look(seg, preset, amount, sr=SR):
    """One look on a mono segment, level-matched to the dry speech level."""
    from . import voice as V, voice_dsp as D
    if preset == 'deess':
        y = D.dynamic_voice_eq(seg, None, 0.0, 0.0, float(np.clip(amount, 0, 1)), sr)
    else:
        chain, drive, post = LOOKS[preset]; y = V.ffilter(seg, chain, sr)
        if drive > 0:                                                             # saturation: the speaker / cone / line
            ref = 10 ** (_speech_db(y, sr) / 20) + 1e-9; g = 10 ** (drive * float(np.clip(amount, 0, 2)) / 20)
            y = (np.tanh(y / ref * 0.3 * g) / (0.3 * g) * ref).astype(np.float32)
            if post: y = V.ffilter(y, post, sr)
        if preset == 'voiceover':                                                 # close, dense, even
            sp = D.speech_flags(y, sr)
            y = D.compressor(y, sp, ratio=1.5 + 3 * float(np.clip(amount, 0, 1)), below_db=10.0, attack_ms=5.0, release_ms=90.0, sr=sr)
            y = D.leveler(y, sp, up_db=4.0, down_db=3.0, sr=sr)
    g = float(np.clip(_speech_db(seg, sr) - _speech_db(y, sr), -24, 24))
    return (y * 10 ** (g / 20)).astype(np.float32)


def _room(send, size=1.0, sr=SR):
    """Small stereo room on a send (pre-delay 12 ms, low end rolled off so it never muddies the voice)."""
    from .sfx import _ir
    ir = _ir(round(0.45 * size, 3), round(0.35 * size, 3), 6500, 0)
    pre = int(0.012 * sr); n = len(send) + pre + len(ir) - 1; nf = 1 << (n - 1).bit_length()
    f = np.fft.rfftfreq(nf, 1 / sr); hp = np.clip((f - 120) / 180, 0, 1)
    S = np.fft.rfft(np.concatenate([np.zeros(pre, np.float32), send]), nf)
    return np.stack([np.fft.irfft(S * np.fft.rfft(ir[:, c], nf) * hp, nf)[:n] for c in range(2)], 1).astype(np.float32)


def parse_voice_fx(items):
    """plan.audio.voice_fx -> clean list (a single preset name or dict is accepted too)."""
    if not items: return []
    if isinstance(items, (str, dict)): items = [items]
    out = []
    for it in items:
        it = {'preset': it} if isinstance(it, str) else dict(it) if isinstance(it, dict) else None
        if not it: continue
        p = str(it.get('preset', '')).strip().lower(); p = ALIASES.get(p, p)
        if p in PRESETS: it['preset'] = p; out.append(it)
    return out


def voice_fx(x, items, sr=SR, log=print, info=None):
    """Apply voice looks over time ranges. x: voice [N] or [N, 2]. items: [{"preset", "start"?, "end"?, "mix"? (0-1),
    "fade"? (s, 0.06), "amount"?, "size"? (room)}] - no start/end = the whole voice. Insert looks blend in and out
    with equal-gain fades and are level-matched; "room" is a send (its tail rings on past the range).
    Returns stereo [N, 2] (the room is stereo)."""
    items = parse_voice_fx(items)
    mono = (x.mean(1) if x.ndim == 2 else x).astype(np.float32).copy(); n = len(mono)
    if not items: return x
    wet = np.zeros((n, 2), np.float32); done = []
    for it in items:
        try:
            p = it['preset']; a = float(it.get('start', 0) or 0); b = float(it.get('end', n / sr) or n / sr)
            fade = max(0.005, float(it.get('fade', 0.06))); mix = float(np.clip(float(it.get('mix', 1)), 0, 1))
            amount = float(it.get('amount', {'room': 0.18, 'deess': 0.7}.get(p, 1.0)))
        except (TypeError, ValueError):
            continue
        i0 = max(0, int((a - fade) * sr)); i1 = min(n, int((b + fade) * sr))
        if i1 - i0 < sr // 20 or mix <= 0: continue
        t = (np.arange(i0, i1) / sr).astype(np.float32)
        w = np.clip(np.minimum((t - (a - fade)) / fade, ((b + fade) - t) / fade), 0, 1)
        if a <= 0: w = np.where(t < b, 1.0, w)
        if b >= n / sr: w = np.where(t > a, 1.0, w)
        w = (np.sin(w * np.pi / 2) ** 2).astype(np.float32) * mix
        seg = mono[i0:i1]
        if p == 'room':
            r = _room(seg * w, float(it.get('size', 1.0)), sr) * amount; m = min(len(r), n - i0); wet[i0:i0 + m] += r[:m]
        else:
            mono[i0:i1] = seg + (_look(seg, p, amount, sr) - seg) * w
        done.append(f'{p} {a:.2f}-{min(b, n / sr):.2f}s')
    if done: log('  voice fx: ' + ', '.join(done))
    if info is not None: info['voice_fx'] = done
    return mono[:, None] + wet


# ---------- music ducking ----------
def duck_gain(voice, n, depth_db=6.0, attack_ms=120.0, release_ms=500.0, hold_ms=300.0, sr=SR, info=None):
    """Music gain [n] (linear) that dips `depth_db` while someone speaks. Keyed on speech activity rather than raw
    level, so syllables do not pump it; gaps shorter than `hold_ms` stay ducked; the dip starts `attack_ms` BEFORE
    the first word (offline look-ahead: the music is already down when the voice comes in) and recovers over
    `release_ms` after the phrase."""
    from . import voice_dsp as D
    v = voice.mean(1) if voice.ndim == 2 else voice
    hop = sr // 100; T = n // hop + 2
    sp = np.zeros(T, bool); f = D.speech_flags(v, sr).astype(bool)[:T]; sp[:len(f)] = f
    h = int(hold_ms / 10)
    if h > 0 and sp.any():                                                     # close short gaps between words
        idx = np.where(sp)[0]; gaps = np.diff(idx)
        for i, g in zip(idx[:-1], gaps):
            if 1 < g <= h + 1: sp[i:i + g] = True
    tgt = np.where(sp, -float(depth_db), 0.0)
    ar = np.exp(-3.0 / max(1.0, release_ms / 10)); aa = np.exp(-3.0 / max(1.0, attack_ms / 10))
    F = tgt.copy(); B = tgt.copy()
    for i in range(1, T):                                                      # release: back up after a phrase
        if F[i] > F[i - 1]: F[i] = F[i - 1] * ar + F[i] * (1 - ar)
    for i in range(T - 2, -1, -1):                                             # look-ahead attack: down before it
        if B[i] > B[i + 1]: B[i] = B[i + 1] * aa + B[i] * (1 - aa)
    g = np.convolve(np.minimum(F, B), np.ones(5) / 5, 'same')                   # round the corners (50 ms)
    if info is not None: info.update(duck_db=float(depth_db), speech_pct=round(float(sp.mean() * 100), 1))
    return (10 ** (np.interp(np.arange(n) / hop, np.arange(T), g) / 20)).astype(np.float32)

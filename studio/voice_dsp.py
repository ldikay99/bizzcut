"""Signal processing for the voice and master chains (numpy only): STFT, late-reverb suppression, dynamic
voice EQ (de-plosive, mud, de-ess), leveling, loudness (BS.1770), oversampled true peak and a look-ahead
true-peak limiter. Everything works offline on whole files, so look-ahead costs no latency."""
import numpy as np

SR = 48000


# ---------- STFT (sqrt-Hann, 75 % overlap: perfect reconstruction) ----------
def stft(x, n=1024, hop=256):
    w = np.sqrt(np.hanning(n + 1)[:n]).astype(np.float32)
    xp = np.concatenate([np.zeros(n, np.float32), x.astype(np.float32), np.zeros(n + hop, np.float32)])
    fr = np.lib.stride_tricks.sliding_window_view(xp, n)[::hop]
    return np.fft.rfft(fr * w, axis=1).astype(np.complex64)


def istft(X, length, n=1024, hop=256):
    w = np.sqrt(np.hanning(n + 1)[:n]).astype(np.float32)
    fr = np.fft.irfft(X, n=n, axis=1).astype(np.float32) * w
    out = np.zeros(len(fr) * hop + n, np.float32); r = n // hop
    for j in range(r):            # overlap-add in r strided passes (vectorised)
        blk = fr[j::r].reshape(-1); st = j * hop
        out[st:st + len(blk)] += blk
    out /= (w ** 2).sum() / hop
    return out[n:n + length]


def _smooth(a, k, axis=0):
    """Centred moving average of length k along `axis` (edges held)."""
    if k <= 1: return a
    pad = [(0, 0)] * a.ndim; pad[axis] = (k // 2, k - 1 - k // 2)
    c = np.cumsum(np.pad(a, pad, mode='edge'), axis=axis, dtype=np.float64)
    zero = np.zeros_like(np.take(c, [0], axis=axis))
    c = np.concatenate([zero, c], axis=axis); m = c.shape[axis]
    return ((np.take(c, np.arange(k, m), axis=axis) - np.take(c, np.arange(0, m - k), axis=axis)) / k).astype(np.float32)


def _band(f, lo, hi):
    return (f >= lo) & (f < hi)


def _ramp(f, lo, hi, width):
    """Smooth band weight 0..1: rises over `width` Hz below `lo`, falls over `width` above `hi`."""
    return np.clip(np.minimum((f - lo + width) / width, (hi + width - f) / width), 0, 1).astype(np.float32)


def speech_flags(x, sr=SR):
    """Energy-based speech activity at 100 fps (used when the neural denoiser is off)."""
    hop = sr // 100; T = len(x) // hop
    e = 10 * np.log10((x[:T * hop].reshape(T, hop).astype(np.float64) ** 2).mean(1) + 1e-12)
    nf = np.percentile(e, 15)
    on = _smooth((e > nf + 12).astype(np.float32)[:, None], 15, 0)[:, 0] > 0.2
    return on


# ---------- room ----------
def estimate_t60(x, sr=SR, hop=256):
    """Blind reverberation time from the free decays after speech offsets (300-4000 Hz band), seconds."""
    X = stft(x, 1024, hop); f = np.fft.rfftfreq(1024, 1 / sr)
    e = 10 * np.log10((np.abs(X[:, (f > 300) & (f < 4000)]) ** 2).sum(1) + 1e-12)
    fps = sr / hop; L = int(0.12 * fps); slopes = []; floor = np.percentile(e, 10); i = 1
    while i < len(e) - L:
        seg = e[i:i + L]
        if e[i] > e[i - 1] and e[i] >= e[i + 1] and e[i] - floor > 25 and np.all(np.diff(seg) < 0.5) and seg[0] - seg[-1] > 10:
            s = np.polyfit(np.arange(L) / fps, seg, 1)[0]
            if s < 0: slopes.append(-s)
            i += L
        else:
            i += 1
    if len(slopes) < 3: return 0.5
    return float(np.clip(60 / np.percentile(slopes, 70), 0.2, 1.5))   # the steepest decays bound the true room decay


def dereverb(x, strength=0.5, t60=None, sr=SR):
    """Late-reverberation suppression (statistical room model): the late tail predicted from the signal 50 ms
    earlier and the room decay is subtracted spectrally. strength 0..1 (max ~14 dB of tail removed)."""
    if strength <= 0: return x
    n, hop = 1024, 256; t60 = t60 or estimate_t60(x, sr)
    X = stft(x, n, hop); Ps = _smooth(np.abs(X) ** 2, 3, 0)
    nd = max(1, int(round(0.05 * sr / hop)))                                    # late reverb starts ~50 ms after the direct sound
    decay = np.exp(-2 * (3 * np.log(10) / t60) * nd * hop / sr)
    L = np.zeros_like(Ps); L[nd:] = decay * Ps[:-nd]
    for _ in range(2):                                                          # the tail keeps feeding itself
        L2 = L.copy(); L2[nd:] += decay * L[:-nd]; L = np.minimum(L2, Ps)
    beta = 0.6 + 0.9 * strength; floor = 10 ** (-(4 + 10 * strength) / 20)
    G = np.sqrt(np.maximum(1 - beta * L / (Ps + 1e-12), floor ** 2))
    G = _smooth(_smooth(G, 3, 0), 5, 1)                                          # smooth gains: no musical noise
    return istft(X * G, len(x), n, hop)


# ---------- dynamic spectral voice EQ: de-plosive, mud, de-ess ----------
def dynamic_voice_eq(x, speech=None, deplosive=0.5, mud=0.5, deess=0.5, sr=SR, info=None):
    """One STFT pass (2048/512) with three level-dependent band gains, each acting only where the problem is:
    plosive bursts (sudden <150 Hz jumps), excess boom (180-450 Hz vs 1-4 kHz, relative to this voice's own
    balance) and harsh sibilance (5-11 kHz well above this voice's usual s). `speech`: flags at 100 fps."""
    if max(deplosive, mud, deess) <= 0: return x
    n, hop = 2048, 512; X = stft(x, n, hop); P = np.abs(X) ** 2 + 1e-14; f = np.fft.rfftfreq(n, 1 / sr)
    db = lambda lo, hi: 10 * np.log10(P[:, _band(f, lo, hi)].sum(1) + 1e-14)
    e_lf, e_mud, e_mid, e_pres, e_sib = db(20, 150), db(180, 450), db(300, 3000), db(1000, 4000), db(5000, 11000)
    T = len(X); t = (np.arange(T) * hop) / sr
    sp = (np.interp(t, np.arange(len(speech)) / 100.0, speech.astype(np.float32)) > 0.5) if speech is not None else (e_mid > np.percentile(e_mid, 30) + 6)
    if sp.sum() < 10: return x
    G = np.zeros((T, len(f)), np.float32); rep = {}                               # gain in dB
    if deplosive > 0:   # low-frequency burst far above the voice's own low end, and sudden
        base = np.median((e_lf - e_mid)[sp])
        jump = e_lf - np.r_[np.full(4, e_lf[0]), e_lf[:-4]]
        ex = np.clip((e_lf - e_mid) - (base + 6), 0, None) * (jump > 6)
        g = -np.minimum(ex * (0.6 + 0.4 * deplosive), 6 + 10 * deplosive)
        g = np.minimum(g, np.r_[g[1:], 0]); g = np.minimum(g, np.r_[0, g[:-1]])     # cover the whole burst
        G += g[:, None] * (1 - _ramp(f, 200, 1e9, 120))[None]                       # below ~200 Hz
        rep['plosive_frames'] = int((g < -1).sum())
    if mud > 0:         # boom: low-mids louder than this voice usually is, relative to its presence band
        r = e_mud - e_pres; base = np.median(r[sp])
        ex = np.clip(r - (base + 2), 0, None) * sp
        g = -np.minimum(ex * 0.5 * (0.5 + mud), 1 + 5 * mud)
        G += _smooth(g[:, None].astype(np.float32), 3, 0) * _ramp(f, 180, 450, 100)[None]
        rep['mud_frames'] = int((g < -1).sum())
    if deess > 0:       # sibilance well above this voice's usual s level
        mid = np.median(e_mid[sp]); r = e_sib - mid
        thr = np.percentile(r[sp], 80) + 2 - 4 * deess
        g = -np.minimum(np.clip(r - thr, 0, None) * (0.4 + 0.5 * deess), 3 + 9 * deess)
        g = np.minimum(g, np.r_[g[1:], 0])                                           # tiny look-ahead
        G += g[:, None] * _ramp(f, 5000, 20000, 1200)[None]
        rep['sibilant_frames'] = int((g < -1).sum())
    if info is not None: info.update(rep)
    G = _smooth(G, 3, 0)
    return istft(X * (10 ** (G / 20)), len(x), n, hop)


# ---------- leveling (upward for quiet words, gentle downward for loud ones) ----------
def leveler(x, speech, up_db=5.0, down_db=3.0, sr=SR, info=None):
    """Rides the voice like an engineer on a fader: every phrase moves toward the median speech level, up to
    `up_db` louder or `down_db` softer. Pauses never get more gain than the speech around them (and never more
    than 0 dB), so room noise is not pulled up. `speech`: per-frame flags at 100 fps."""
    hop = sr // 100; T = min(len(speech), len(x) // hop)
    if T < 50 or speech[:T].sum() < 20: return x
    e = (x[:T * hop].reshape(T, hop).astype(np.float64) ** 2).mean(1) + 1e-12
    m = speech[:T].astype(np.float32)
    num = _smooth((e * m)[:, None].astype(np.float32), 30, 0)[:, 0]; den = _smooth(m[:, None], 30, 0)[:, 0]   # 300 ms
    lvl = 10 * np.log10(num / np.maximum(den, 1e-6) + 1e-12)
    target = np.median(lvl[m > 0])
    g = np.clip(target - lvl, -down_db, up_db).astype(np.float64)
    g[den < 0.15] = np.nan                                                           # mostly pause: decided below
    idx = np.arange(T); ok = ~np.isnan(g)
    g = np.interp(idx, idx[ok], g[ok]) if ok.any() else np.zeros(T)
    g = np.where(m > 0, g, np.minimum(g, 0.0))                                       # never lift pauses
    g = _smooth(_smooth(g[:, None].astype(np.float32), 9, 0), 9, 0)[:, 0]            # ~90 ms ramps, no pumping
    gs = np.interp(np.arange(len(x)) / hop - 0.5, idx, g).astype(np.float32)
    if info is not None: info.update(leveler_db=[round(float(g.min()), 1), round(float(g.max()), 1)])
    return x * 10 ** (gs / 20)


def compressor(x, speech, ratio=3.0, below_db=6.0, knee_db=8.0, attack_ms=6.0, release_ms=120.0, sr=SR, info=None):
    """Smooth RMS compressor whose threshold sits `below_db` under the median speech level. Between phrases
    (speech flags off) the gain reduction is HELD instead of released, so compressing the voice does not pull
    the room noise up between words (the classic side effect of a plain compressor)."""
    hop = sr // 200; T = len(x) // hop + 1
    xp = np.zeros(T * hop, np.float32); xp[:len(x)] = x
    lv = 10 * np.log10((xp.reshape(T, hop).astype(np.float64) ** 2).mean(1) + 1e-12)
    lv = 10 * np.log10(_smooth((10 ** (lv / 10))[:, None].astype(np.float32), 2, 0)[:, 0] + 1e-12)   # 10 ms RMS
    sp = np.zeros(T, bool); n = min(T, 2 * len(speech)); sp[:n] = np.repeat(speech, 2)[:n]
    if sp.sum() < 20: return x
    thr = np.median(lv[sp]) - below_db
    over = lv - thr                                                                  # soft knee static curve
    gr = np.where(over <= -knee_db / 2, 0.0, np.where(over >= knee_db / 2, over * (1 - 1 / ratio),
                  (1 - 1 / ratio) * (over + knee_db / 2) ** 2 / (2 * knee_db)))
    a_at = np.exp(-1000 / (attack_ms * 200)); a_re = np.exp(-1000 / (release_ms * 200))
    out = np.empty(T); g = 0.0
    for i in range(T):                                                               # 200 fps: cheap even for long videos
        if sp[i]:
            c = gr[i]; g = a_at * g + (1 - a_at) * c if c > g else a_re * g + (1 - a_re) * c
        out[i] = g                                                                   # pause: hold
    gs = np.interp(np.arange(len(x)) / hop - 0.5, np.arange(T), -out).astype(np.float32)
    if info is not None: info.update(comp_gr_db=[round(float(np.median(out[sp])), 1), round(float(out.max()), 1)])
    return x * 10 ** (gs / 20)


def pause_duck(x, speech, depth_db=8.0, sr=SR):
    """Lower everything between phrases by `depth_db` (an expander with a reliable key: the speech flags).
    Ramps are ~120 ms and only start after the flags' own hang-over, so word endings are not clipped."""
    hop = sr // 100; T = min(len(speech), len(x) // hop + 1)
    sp = np.zeros(len(x) // hop + 1, np.float32); sp[:T] = speech[:T]
    sp = np.maximum(sp, np.r_[sp[5:], np.zeros(5, np.float32)])                      # open 50 ms before a word
    g = _smooth(_smooth(((1 - sp) * -depth_db)[:, None], 7, 0), 7, 0)[:, 0]
    gs = np.interp(np.arange(len(x)) / hop - 0.5, np.arange(len(g)), g).astype(np.float32)
    return x * 10 ** (gs / 20)


# ---------- loudness (ITU-R BS.1770-4 / EBU R128 integrated) ----------
def _k_weight_mag2(nfft, sr=SR):
    w = 2 * np.pi * np.fft.rfftfreq(nfft, 1 / sr) / sr; z = np.exp(-1j * w)
    h = lambda b, a: (b[0] + b[1] * z + b[2] * z ** 2) / (a[0] + a[1] * z + a[2] * z ** 2)
    hs = h([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585])
    hp = h([1.0, -2.0, 1.0], [1, -1.99004745483398, 0.99007225036621])
    return (np.abs(hs * hp) ** 2).astype(np.float32)


def loudness(x, sr=SR):
    """Integrated loudness (LUFS) of mono [N] or multichannel [N, C] audio. K-weighting is applied as a
    magnitude response on 100 ms blocks (block energy does not depend on phase); gating as in BS.1770-4.
    A mono file is counted as one channel (as ffmpeg's ebur128 does for mono input)."""
    x = x[:, None] if x.ndim == 1 else x
    blk = sr // 10; nb = len(x) // blk
    if nb < 4: return -70.0
    k2 = _k_weight_mag2(blk, sr); e = np.zeros(nb)
    for c in range(x.shape[1]):
        S = np.fft.rfft(x[:nb * blk, c].reshape(nb, blk).astype(np.float64), axis=1)
        p = np.abs(S) ** 2 * k2; p[:, 1:-1] *= 2
        e += p.sum(1) / blk ** 2
    z = np.convolve(e, np.ones(4) / 4, 'valid')                                      # 400 ms blocks, 75 % overlap
    z = z[-0.691 + 10 * np.log10(z + 1e-15) > -70]
    if not len(z): return -70.0
    rel = -0.691 + 10 * np.log10(z.mean()) - 10
    z = z[-0.691 + 10 * np.log10(z) > rel]
    return float(-0.691 + 10 * np.log10(z.mean()))


# ---------- true peak (4x oversampling) ----------
OS, HALF = 4, 24


def _phase_filters():
    hs = [None]
    for p in range(1, OS):
        tt = np.arange(-HALF + 1, HALF + 1) - p / OS                                 # sample offsets around x[n + p/4]
        h = np.sinc(tt) * (0.5 + 0.5 * np.cos(np.pi * tt / (HALF + 0.5)))
        hs.append((h / h.sum()).astype(np.float32))
    return hs


PHASES = _phase_filters()
PHASE_MAT = np.stack(PHASES[1:], 1)                                                  # [2*HALF, OS-1]


def tp_envelope(x):
    """Per-sample true peak of mono [N]: max(|x[n]|, |x(n + p/4)| for p = 1..3), 48-tap interpolator, computed
    as one small matrix product per block (fast, bounded memory)."""
    x = np.asarray(x, np.float32); out = np.abs(x); B = 1 << 16
    xp = np.concatenate([np.zeros(HALF - 1, np.float32), x, np.zeros(HALF, np.float32)])
    win = np.lib.stride_tricks.sliding_window_view(xp, 2 * HALF)                     # row n = x[n-HALF+1 .. n+HALF]
    for s in range(0, len(x), B):
        y = np.ascontiguousarray(win[s:s + B]) @ PHASE_MAT
        np.maximum(out[s:s + B], np.abs(y).max(1), out=out[s:s + B])
    return out


def tp_env(x):
    """Linked (max over channels) per-sample true-peak envelope of [N] or [N, C]."""
    xs = x[:, None] if x.ndim == 1 else x
    return np.max([tp_envelope(xs[:, c]) for c in range(xs.shape[1])], 0)


def true_peak_db(x):
    x = x[:, None] if x.ndim == 1 else x
    return float(20 * np.log10(max(float(tp_envelope(x[:, c]).max()) for c in range(x.shape[1])) + 1e-12))


# ---------- look-ahead true-peak limiter ----------
def _sliding_max(a, w):
    """Max over a centred window of 2w+1 samples (van Herk / Gil-Werman, vectorised)."""
    k = 2 * w + 1; n = len(a); nb = -(-(n + 2 * w) // k)
    p = np.full(nb * k, -np.inf, a.dtype); p[w:w + n] = a
    blocks = p.reshape(nb, k)
    pre = np.maximum.accumulate(blocks, 1).reshape(-1); suf = np.maximum.accumulate(blocks[:, ::-1], 1)[:, ::-1].reshape(-1)
    i = np.arange(n)
    return np.maximum(suf[i], pre[i + k - 1])


def limiter_gain(env, ceiling_db=-1.0, lookahead_ms=4.0, release_db_s=40.0, sr=SR):
    """Gain curve [N] (linear) that keeps a true-peak envelope under the ceiling: the reduction is reached
    smoothly over the look-ahead before each peak (no overshoot, no clipping) and released at a constant dB rate."""
    r = np.maximum(0.0, 20 * np.log10(env.astype(np.float64) + 1e-12) - ceiling_db)    # dB of reduction needed
    if r.max() <= 0: return np.ones(len(env), np.float32), r
    L = max(1, int(lookahead_ms * sr / 2000))
    a = _sliding_max(r, L)                                                           # hold over the attack window
    rate = release_db_s / sr; B = 1 << 22; prev = None
    for s in range(0, len(a), B):                                                    # constant-rate release: cummax trick
        seg = a[s:s + B]; ii = np.arange(len(seg), dtype=np.float64)
        if prev is not None: seg = np.maximum(seg, prev - rate * (ii + 1))
        a[s:s + len(seg)] = np.maximum.accumulate(seg + rate * ii) - rate * ii; prev = a[s + len(seg) - 1]
    k = 2 * L + 1; c = np.concatenate([[0.0], np.cumsum(np.pad(a, (L, L), mode='edge'))])
    gr = (c[k:] - c[:-k]) / k                                                        # smooth attack, >= every peak's need
    return (10 ** (-gr / 20)).astype(np.float32), gr


def limiter(x, ceiling_db=-1.0, lookahead_ms=4.0, release_db_s=40.0, sr=SR, info=None, env=None):
    """Brick-wall on TRUE peak (4x-oversampled detector), see limiter_gain. x: [N] or [N, C], channels linked.
    env: precomputed tp_env(x), optional."""
    env = tp_env(x) if env is None else env
    g, gr = limiter_gain(env, ceiling_db, lookahead_ms, release_db_s, sr)
    if info is not None: info.update(max_gr_db=round(float(gr.max()), 2), gr_pct=round(float((gr > 0.5).mean() * 100), 1),
                                     tp_est=round(float(20 * np.log10((env * g).max() + 1e-12)), 2))
    if info is not None and info.get('keep_gain'): info['gain'] = g
    return x * g[:, None] if x.ndim > 1 else x * g


def two_stage_limit(x, env, ceiling_db, sr=SR, info=None):
    """Peak control in two stages so no single fast stage works hard: a slow leveling limiter (10 ms look-ahead,
    15 dB/s release) takes the bulk of any overs above ceiling+2 dB, then the fast true-peak limiter (4 ms,
    40 dB/s) catches the last 2 dB. Returns the limited signal."""
    gA, grA = limiter_gain(env, ceiling_db + 2.0, 10.0, 15.0, sr)
    gB, grB = limiter_gain(env * gA, ceiling_db, 4.0, 40.0, sr)
    g = gA * gB
    if info is not None:
        info.update(slow_max_db=round(float(grA.max()), 2), fast_max_db=round(float(grB.max()), 2),
                    max_gr_db=round(float((grA + grB).max()), 2), gr_pct=round(float(((grA + grB) > 0.5).mean() * 100), 1),
                    tp_est=round(float(20 * np.log10((env * g).max() + 1e-12)), 2))
    if info is not None and info.get('keep_gain'): info['gain'] = g
    return x * g[:, None] if x.ndim > 1 else x * g

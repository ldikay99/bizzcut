"""The physical toolkit of the bank (numpy only): what makes a synthesised sound read as a real one.

- MODAL BODIES: an object rings at many modes, not one - inharmonic ratios of its shape (bar, plate, shell, block,
  glass, tine), frequency-dependent damping (high modes die first, so the sound darkens as it decays), pairs of
  near-degenerate modes that beat a little, and a strike position that weights them. Driven by a CONTACT FORCE whose
  length is the hardness of what hits (a hard plastic tip excites the top modes, a felt mallet or a finger does not)
  plus the short noise of the contact itself.
- AIR: noise shaped frame by frame in the short-time spectrum (fast, any spectral envelope over time): a moving object
  passing the listener has an approach and a recede (1 / distance), a Doppler shift of its resonances, more highs
  when it is close (air absorbs them with distance), the comb of the floor reflection sweeping through (the
  "flanging" of every real pass-by) and turbulence flutter.
- SPACE: synthesised impulse responses - a small room with sparse early reflections and a diffuse tail whose highs
  decay faster, a plate, a body cavity - convolved, never a delay line (no echo ever reads as an echo).
- FINISH: soft saturation, a glue compressor, band limits, natural fades with no truncation, no DC.

Every function takes a numpy Generator `r` for its randomness: each take of a sound differs a little (mode
frequencies, decays, contact, timing), the way two real strikes do, and the bank rebuilds byte for byte.
"""
import numpy as np

SR = 48000


def n_of(sec): return max(1, int(round(sec * SR)))


def t_of(n): return np.arange(n) / SR


def peak1(x):
    m = float(np.abs(x).max()) if len(x) else 0.0
    return x / m if m > 0 else x


def db(x): return 10 ** (x / 20)


def place(n, *layers):
    """Sum (signal, gain, offset_s) layers into n samples."""
    out = np.zeros(n)
    for x, g, off in layers:
        i = int(round(off * SR)); x = np.asarray(x, np.float64)
        if i < 0: x = x[-i:]; i = 0
        m = min(len(x), n - i)
        if m > 0: out[i:i + m] += x[:m] * g
    return out


def conv(a, b):
    """Linear convolution (FFT), full length."""
    m = len(a) + len(b) - 1; nf = 1 << int(np.ceil(np.log2(max(m, 2))))
    return np.fft.irfft(np.fft.rfft(a, nf) * np.fft.rfft(b, nf), nf)[:m]


def filt(x, hp=None, lp=None, hp_order=2, lp_order=2):
    from . import dsp
    return dsp.filt(np.asarray(x, np.float32), hp=hp, hp_order=hp_order, lp=lp, lp_order=lp_order).astype(np.float64)


def smooth_noise(n, r, hz):
    """Unit-variance noise low-passed at `hz` (a slow random wobble for flutter, drift, roughness)."""
    k = max(8, n_of(1.0 / max(hz, 0.5) / 2)); w = np.hanning(2 * k + 1); w /= w.sum()
    x = np.convolve(r.standard_normal(n + 2 * k), w, 'same')[k:k + n]
    return x / (x.std() + 1e-12)


# ================================================================== modal bodies
SHAPES = {   # mode ratios of real objects (lowest = 1)
    'bar':      [1.0, 2.756, 5.404, 8.933, 13.34, 18.64],              # free bar (glockenspiel, a ruler on a desk)
    'marimba':  [1.0, 3.93, 9.33, 16.1, 24.0],                         # tuned bar, undercut (marimba / vibraphone)
    'xylo':     [1.0, 3.0, 6.0, 9.9, 14.6],                            # tuned to the twelfth (xylophone)
    'plate':    [1.0, 1.59, 2.14, 2.30, 2.65, 2.92, 3.16, 3.50, 3.65, 4.06, 4.15, 4.60],   # thin plate / panel
    'shell':    [1.0, 1.31, 1.77, 2.43, 3.10, 4.20, 5.60, 7.10],       # plastic case / housing
    'block':    [1.0, 1.48, 2.15, 2.63, 3.40, 4.60, 5.90],             # wood block / solid wood
    'glass':    [1.0, 2.32, 4.25, 6.63, 9.38],                         # wine glass / glass rim
    'tine':     [1.0, 5.40, 6.27, 13.1, 14.5],                         # kalimba / music-box tine
    'bell':     [0.5, 1.0, 1.183, 1.506, 2.0, 2.514, 2.662, 3.011, 4.166],   # small bell (hum, prime, tierce...)
    'membrane': [1.0, 1.594, 2.136, 2.296, 2.653, 2.918],              # skin / rubber
}


def modes(n, r, f1, shape='block', amps=None, decay=0.05, slope=1.0, beat=0.4, jitter=0.01, dense=0, dense_hi=6.0,
          dense_db=-14.0, pos=None, bend=0.0, bend_ms=3.0, partial_tilt=0.0):
    """Impulse response of a struck body: the shape's modes at f1 x ratio (each split in two that beat by `beat` Hz),
    decay tau_k = decay * ratio ** -slope (high modes die first), strike position `pos` (0..1) weighting the modes,
    `dense` weaker random modes up to dense_hi x f1 (the grain of real material), `bend`: a hard strike raises the
    pitch for a few ms (stiffening), settling with bend_ms."""
    t = t_of(n); ratios = SHAPES[shape] if isinstance(shape, str) else list(shape)
    amps = amps or [1.0 / (1 + 0.6 * k) for k in range(len(ratios))]
    pos = r.uniform(0.1, 0.45) if pos is None else pos
    fr, am, ta = [], [], []
    for k, (q, a) in enumerate(zip(ratios, amps)):
        f = f1 * q * (1 + jitter * r.standard_normal())
        if f >= 0.45 * SR: continue
        w = abs(np.sin(np.pi * (k + 1) * pos)) ** 0.5 if k else 1.0
        fr.append(f); am.append(a * w * q ** partial_tilt); ta.append(decay * q ** -slope * np.exp(0.12 * r.standard_normal()))
    if dense:
        fd = np.exp(r.uniform(np.log(1.2 * f1), np.log(max(1.3 * f1, min(dense_hi * f1, 0.42 * SR))), dense))
        fr += list(fd); am += list(db(dense_db) * r.uniform(0.2, 1.0, dense) * (fd / f1) ** (partial_tilt - 0.3))
        ta += list(decay * (fd / f1) ** -slope * r.uniform(0.5, 1.2, dense))
    b = 1 + bend * np.exp(-t / max(bend_ms / 1000, 1e-4)) if bend else None
    y = np.zeros(n)
    for f, a, tau in zip(fr, am, ta):
        tau = max(tau, 2e-4); m = min(n, n_of(9.3 * tau) + 1)          # each mode only while it rings (to -80 dB)
        tt = t[:m]; e = np.exp(-tt / tau)
        ph = 2 * np.pi * f * tt if b is None else 2 * np.pi * np.cumsum(f * b[:m]) / SR
        if beat > 0:                                  # the pair starts in phase (struck together) and drifts apart
            d = beat * r.uniform(0.3, 1.0); p0 = r.uniform(0, 6.28)
            y[:m] += a * e * (0.6 * np.sin(ph + p0) + 0.4 * np.sin(ph + 2 * np.pi * d * tt + p0))
        else:
            y[:m] += a * e * np.sin(ph + r.uniform(0, 6.28))
    return y


def contact(r, ms, grit=0.3):
    """The force of a strike: a half-sine pulse `ms` long (hardness: 0.1 ms = hard plastic / glass, 1 ms = a fingertip,
    3 ms = felt) with a little roughness."""
    m = max(3, n_of(ms / 1000)); p = np.sin(np.linspace(0, np.pi, m))
    return p * (1 + grit * r.standard_normal(m) * p)


def strike(ir, r, ms, grit=0.3):
    """A body's response to a contact of `ms`."""
    return conv(ir, contact(r, ms, grit))[:len(ir)]


def tick_noise(n, r, lo=2000.0, hi=16000.0, ms=0.6, rise_ms=0.05):
    """The contact itself: a fraction of a millisecond of band-limited noise (what makes a hit sound physical)."""
    k = min(n, n_of(max(0.003, 8 * ms / 1000))); t = t_of(k)
    w = filt(r.standard_normal(k), hp=lo, lp=hi)
    w *= (1 - np.exp(-t / max(rise_ms / 1000, 1e-5))) * np.exp(-t / max(ms / 1000, 1e-5))
    y = np.zeros(n); y[:k] = peak1(w); return y


def thump(n, r, f0, f1, tau, glide=0.012, rise=0.0015):
    """A low body thump: a sine gliding f0 -> f1 (the table, the cardboard, the cavity)."""
    t = t_of(n); f = f1 + (f0 - f1) * np.exp(-t / glide)
    return np.sin(2 * np.pi * np.cumsum(f) / SR + r.uniform(-0.3, 0.3)) * (1 - np.exp(-t / rise)) * np.exp(-t / tau)


# ================================================================== short-time spectral shaping (air, textures)
NFFT, HOP = 1024, 256
FREQS = np.fft.rfftfreq(NFFT, 1 / SR)


def shaped_noise(n, r, mag):
    """Noise whose short-time spectrum follows mag(t[frames, 1], f[1, bins]) -> magnitudes: any spectral envelope over
    time, the grain of real noise (Rayleigh magnitudes, random phases). Overlap-add of Hann frames (75 %)."""
    frames = n // HOP + NFFT // HOP + 1
    tc = ((np.arange(frames) * HOP - NFFT // 2) / SR)[:, None]
    M = np.asarray(mag(tc, FREQS[None, :]), np.float64)
    X = M * (r.standard_normal(M.shape) + 1j * r.standard_normal(M.shape))
    fr = np.fft.irfft(X, NFFT, axis=1) * np.hanning(NFFT + 1)[:-1]
    out = np.zeros(frames * HOP + NFFT)
    for i in range(frames): out[i * HOP:i * HOP + NFFT] += fr[i]
    return out[NFFT // 2:NFFT // 2 + n] / 1.5


def bump(f, fc, q):
    """A resonance on a log-frequency axis (magnitude 1 at fc, width ~ fc / q)."""
    return 1.0 / np.sqrt(1 + (q * (f / np.maximum(fc, 1.0) - np.maximum(fc, 1.0) / np.maximum(f, 1.0))) ** 2)


def tilt(f, slope_db_oct, ref=1000.0):
    return (np.maximum(f, 20.0) / ref) ** (slope_db_oct / 6.02)


def pass_by(n, r, tc, w_in, w_out, f_res, q=1.2, doppler=0.12, bright=1.0, body=0.0, body_f=220.0, comb=0.35,
            comb_ms=(0.25, 1.4), flutter=0.25, flutter_hz=28.0, whistle=0.0, whistle_q=14.0, hiss=0.35, slope=-3.0,
            approach=1.6, recede=1.2, floor_db=-60.0):
    """Air moved past the listener: tc = closest point (s); w_in / w_out = how wide the approach / the recede is (s);
    f_res = the main resonance of the moving thing (Hz); doppler = +-fraction of pitch shift (approaching higher);
    bright = how much the highs open up at the closest point; body = a low band riding it (weight); comb = depth of
    the floor reflection's sweeping comb; flutter = turbulence; whistle = a narrow tonal resonance (a rod, a blade)."""
    def mag(t, f):
        u = np.where(t < tc, (t - tc) / w_in, (t - tc) / w_out)
        a = 1.0 / (1.0 + u * u) ** np.where(t < tc, approach, recede)
        dop = 1 + doppler * (-u / np.sqrt(1 + u * u))
        fr = f_res * dop * (1 + 0.35 * bright * a)
        spec = tilt(f, slope) * (bump(f, fr, q) + hiss * a ** 0.6 * bump(f, 2.6 * fr, 0.7))
        hi = 1.0 / np.sqrt(1 + (f / (2500 + 9000 * bright * a)) ** 4)           # air absorption: far = dull
        spec = spec * hi
        if body > 0: spec = spec + body * a ** 0.5 * bump(f, body_f * dop, 1.4)
        if whistle > 0: spec = spec + whistle * a * bump(f, 1.9 * fr, whistle_q)
        if comb > 0:
            tau = (comb_ms[0] + (comb_ms[1] - comb_ms[0]) * (1 - 1 / np.sqrt(1 + u * u))) / 1000
            spec = spec * np.abs(1 + comb * np.exp(-2j * np.pi * f * tau))
        return np.maximum(a, db(floor_db)) * spec * (a > db(floor_db))
    y = shaped_noise(n, r, mag)
    if flutter > 0: y *= np.clip(1 + flutter * smooth_noise(n, r, flutter_hz), 0.05, None)
    a, b = n_of(tc) // 2, (n - n_of(tc)) // 2                                    # the far ends fade to nothing
    if a > 1: y[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    if b > 1: y[n - b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return y


# ================================================================== space
def room_ir(r, t60=0.3, early=7, early_ms=(1.2, 16.0), early_db=-7.0, damp=5500.0, predelay_ms=0.8, build_ms=6.0):
    """A small room: sparse early reflections (all inside 20 ms: heard as space, never as echo) and a diffuse tail
    whose highs decay faster than its lows (t60 at 500 Hz; ~half that at `damp`)."""
    n = n_of(t60 * 1.3 + predelay_ms / 1000); t = t_of(n)
    def mag(tt, f):
        t60f = t60 / (1 + (f / damp) ** 1.5)
        return np.exp(-6.9 * np.maximum(tt, 0) / np.maximum(t60f, 0.02)) * (1 - np.exp(-np.maximum(tt, 0) / (build_ms / 1000))) * tilt(f, -1.5)
    diffuse = shaped_noise(n, r, mag); diffuse[:n_of(predelay_ms / 1000)] = 0
    ir = diffuse / (np.sqrt((diffuse ** 2).sum()) + 1e-12)
    taps = np.zeros(n)
    for _ in range(early):
        d = r.uniform(*early_ms) / 1000; k = n_of(d)
        if k < n: taps[k] += db(early_db) * (d / (early_ms[0] / 1000)) ** -0.7 * r.choice([-1, 1]) * r.uniform(0.5, 1.0)
    taps = filt(taps, lp=damp * 1.4)
    return ir * 0.6 + taps


def plate_ir(r, t60=0.9, damp=7000.0):
    """A plate: dense from the first millisecond, bright, smooth (a shimmer under notes)."""
    n = n_of(t60 * 1.2)
    def mag(tt, f):
        t60f = t60 / (1 + (f / damp) ** 2)
        return np.exp(-6.9 * np.maximum(tt, 0) / np.maximum(t60f, 0.03)) * tilt(f, -0.5) * (1 - np.exp(-np.maximum(tt, 0) / 0.002))
    ir = shaped_noise(n, r, mag); return ir / (np.sqrt((ir ** 2).sum()) + 1e-12)


def body_ir(r, lo=120.0, hi=900.0, k=14, decay=0.012):
    """A body cavity / table under the object: a few low damped modes (adds weight and 'what it sits on')."""
    n = n_of(decay * 8); t = t_of(n); y = np.zeros(n)
    for f in np.exp(r.uniform(np.log(lo), np.log(hi), k)):
        y += r.uniform(0.3, 1.0) * np.exp(-t / (decay * (lo / f) ** 0.4)) * np.sin(2 * np.pi * f * t + r.uniform(0, 6.28))
    y[0] += 1.0                                                                   # the direct sound through
    return y / (np.abs(np.fft.rfft(y, 4096)).max() + 1e-12)


def edge_fade(y, ms=10.0):
    """A dry layer always ends at zero (a design cut inside its decay would leave a step under the reverb)."""
    y = np.array(y, np.float64); k = min(len(y) // 4, n_of(ms / 1000))
    if k > 1: y[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
    return y


def space(y, ir, wet):
    """y + its convolved space; wet = the wet / dry ENERGY ratio as an amplitude (0.1 = the room holds 1 % of the
    dry energy): a click's room then sits far under the click, as in a real room, while a long sound's room follows it."""
    y = edge_fade(y)
    if wet <= 0: return y
    w = conv(y, ir); out = np.zeros(len(w)); out[:len(y)] = y
    return out + w * (wet * float(np.sqrt((y ** 2).sum())) / (float(np.sqrt((w ** 2).sum())) + 1e-12))


# ================================================================== finish
def sat(x, drive=1.5):
    """Soft saturation (tanh), peak-preserving: glue and weight on phone speakers."""
    x = peak1(x); return np.tanh(drive * x) / np.tanh(drive)


def glue(x, thr_db=-14.0, ratio=2.5, attack_ms=2.0, release_ms=60.0):
    from . import dsp
    return dsp.compress(peak1(x).astype(np.float32), thr_db, ratio, attack_ms, release_ms).astype(np.float64)


def trim_tail(y, floor_db=-62.0, keep=0.008):
    h = n_of(0.004); k = len(y) // h
    if k < 4: return y
    e = 20 * np.log10(np.sqrt((y[:k * h].reshape(k, h) ** 2).mean(1)) + 1e-12)
    live = np.nonzero(e >= e.max() + floor_db)[0]
    return y[:min(len(y), (int(live[-1]) + 1) * h + n_of(keep))]


def finish(y, hp=60.0, lp=16000.0, floor_db=-62.0, fade_ms=12.0, start_ms=0.25, release=None, release_tau=0.05):
    """Band limits, DC out, the tail kept until it is really gone (floor_db) then a cosine fade, a click-free start.
    release (s from the start): from there the sound is damped like a hand on a bar (an extra exponential decay of
    release_tau), so it dies naturally inside the length the bank keeps instead of being cut while still ringing."""
    y = np.asarray(y, np.float64)
    if release is not None:
        t = t_of(len(y)); y = y * np.exp(-np.maximum(t - release, 0) / release_tau)
    y = filt(y, hp=hp, lp=lp if lp and lp < 20000 else None, hp_order=2, lp_order=2)
    y = trim_tail(y, floor_db)
    k = min(len(y) // 3, n_of(fade_ms / 1000)); y[len(y) - k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
    a = min(len(y), max(2, n_of(start_ms / 1000))); y[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    return (peak1(y) * 0.89).astype(np.float32)

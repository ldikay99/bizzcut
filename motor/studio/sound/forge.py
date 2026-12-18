"""Synthesis toolkit for the bank's tonal and physical designs (numpy only): soft-onset envelopes with real decays,
gliding tones with rounded partials, noise that follows a pitch, contact bursts, struck modes driven by a contact pulse,
a time-varying state-variable filter, a bit / rate crusher and the finish every design ends with (band limits, a
short room, the tail trimmed where it is gone, clean start and end). Every sample is computed; no recorded audio.

Each design in studio/sound/designs.py is built from these and returns mono float at 48 kHz.
"""
import numpy as np

SR = 48000


def n_of(sec): return max(1, int(round(sec * SR)))


def t_of(n): return np.arange(n) / SR


def peak1(x):
    m = float(np.abs(x).max()) if len(x) else 0.0
    return x / m if m > 0 else x


# ------------------------------------------------------------------ envelopes and pitch tracks
def env(t, onset, tau, hold=0.0, curve=1.0, dcurve=1.0):
    """A soft rise over `onset` s (raised cosine; curve > 1 starts slower), `hold` s at the top, then a real decay
    exp(-(t'/tau) ** dcurve): 1 = exponential (20 dB in 2.3 tau), > 1 = a body damped as it rings."""
    u = np.clip(t / max(onset, 1e-4), 0, 1) ** curve
    rise = 0.5 - 0.5 * np.cos(np.pi * u)
    x = np.maximum(t - onset - hold, 0) / max(tau, 1e-4)
    return rise * np.exp(-(x if dcurve == 1.0 else x ** dcurve))


def glide(t, f0, bend_st=0.0, ptau=0.02):
    """A pitch track starting bend_st semitones off f0 (> 0: above, it falls into f0) settling with time constant ptau."""
    return f0 * 2 ** (bend_st / 12 * np.exp(-t / max(ptau, 1e-4)))


def rise_track(t, f0, rise_st, rtau):
    """A pitch RISING from f0 by rise_st semitones, most of it within ~3 rtau (a bubble's cavity closing)."""
    return f0 * 2 ** (rise_st / 12 * (1 - np.exp(-t / max(rtau, 1e-4))))


def _alias(f, q):
    return np.clip((0.45 * SR - q * f) / 2400.0, 0, 1)


def tone(f, r, parts=(), e=None):
    """A sine on the pitch track f plus partials [(ratio, amp, decay)] each following e ** decay (decay > 1 dies
    faster than the body: a rounded tone, never square)."""
    n = len(f); e = np.ones(n) if e is None else e
    ph = 2 * np.pi * np.cumsum(f) / SR + r.uniform(0, 2 * np.pi)
    y = np.sin(ph) * e
    for q, a, d in parts:
        if a > 0: y = y + a * _alias(f, q) * e ** d * np.sin(q * ph + r.uniform(0, 2 * np.pi))
    return y


# ------------------------------------------------------------------ filters
def svf(x, cutoff, q=0.7, mode='band'):
    """Time-varying state-variable filter (topology-preserving transform): cutoff / q per sample or fixed;
    mode low | band | high | bandn (band normalised to a peak gain of 1)."""
    x = np.asarray(x, np.float64); n = len(x)
    fc = np.broadcast_to(np.clip(np.asarray(cutoff, float), 20, SR * 0.45), (n,))
    qq = np.broadcast_to(np.asarray(q, float), (n,))
    g = np.tan(np.pi * fc / SR); k = 1.0 / np.maximum(qq, 0.05)
    a1 = 1.0 / (1.0 + g * (g + k)); a2 = g * a1; a3 = g * a2
    y = np.empty(n); ic1 = ic2 = 0.0
    m = {'low': 0, 'band': 1, 'high': 2, 'bandn': 3}[mode]
    xs, a1s, a2s, a3s, ks = x.tolist(), a1.tolist(), a2.tolist(), a3.tolist(), k.tolist()
    for i in range(n):
        v3 = xs[i] - ic2; v1 = a1s[i] * ic1 + a2s[i] * v3; v2 = ic2 + a2s[i] * ic1 + a3s[i] * v3
        ic1 = 2.0 * v1 - ic1; ic2 = 2.0 * v2 - ic2
        y[i] = v2 if m == 0 else v1 if m == 1 else ks[i] * v1 if m == 3 else xs[i] - ks[i] * v1 - v2
    return y


def bandpass(x, lo, hi, order=2):
    """Causal band limits (analogue prototypes in the frequency domain: rings after a transient, never before)."""
    from . import dsp
    return dsp.filt(np.asarray(x, np.float32), hp=max(lo, 10.0), hp_order=order, lp=min(hi, 0.45 * SR), lp_order=order).astype(np.float64)


# ------------------------------------------------------------------ sources
def follow_noise(n, r, fc, q, e):
    """Turbulence through a band-pass following fc (a breath, a cavity's hiss), at the RMS of a unit sine over the
    envelope's live part, times e."""
    fc = np.minimum(np.broadcast_to(np.asarray(fc, float), (n,)), 16000.0)
    b = svf(r.standard_normal(n), fc, q, 'band')
    live = e > 0.1 * (e.max() + 1e-12)
    b = b / (np.sqrt(np.mean(b[live] ** 2)) + 1e-12) * np.sqrt(0.5)
    return b * e


def burst(n, r, lo, hi, tau, rise=0.0003):
    """A short contact noise: white noise band-passed lo-hi, a `rise` s rise and an exponential decay; peak 1."""
    k = min(n, n_of(max(6 * tau + rise, 0.002))); tk = t_of(k)
    w = bandpass(r.standard_normal(k), lo, hi)
    w *= (1 - np.exp(-tk / max(rise, 1e-5))) * np.exp(-tk / max(tau, 1e-5))
    y = np.zeros(n); y[:k] = peak1(w); return y


def thump(n, f, tau, rise=0.002):
    """A soft low thump: a damped sine at f with a `rise` s onset; peak ~1."""
    t = t_of(n)
    return peak1(np.sin(2 * np.pi * f * t) * (1 - np.exp(-t / max(rise, 1e-4))) * np.exp(-t / max(tau, 1e-4)))


def modes(n, r, freqs, amps, taus, jitter=0.0, bend=0.0, bend_tau=0.004):
    """Struck modes: damped sines; `bend` = how far the pitch starts above (a hard strike stiffens a body for a few ms)."""
    t = t_of(n); y = np.zeros(n); b = 1 + bend * np.exp(-t / max(bend_tau, 1e-4))
    for f, a, tau in zip(freqs, amps, taus):
        if a <= 0 or f >= 0.45 * SR: continue
        f = f * (1 + jitter * r.standard_normal())
        y += a * np.exp(-t / max(tau, 1e-5)) * np.sin(2 * np.pi * np.cumsum(f * b) / SR + r.uniform(0, 2 * np.pi))
    return y


def contact(sec, r, bright=0.5):
    """The force of a strike: a raised-cosine pulse plus a little grit (a longer contact excites high modes less)."""
    n = max(2, n_of(sec)); pulse = 0.5 - 0.5 * np.cos(np.linspace(0, 2 * np.pi, n))
    return pulse + r.standard_normal(n) * pulse * bright


def strike(y, r, contact_s, bright=0.5):
    """A resonator's response (y, its impulse response) driven by a contact pulse."""
    e = contact(contact_s, r, bright); m = len(y) + len(e)
    nf = 1 << int(np.ceil(np.log2(m)))
    return np.fft.irfft(np.fft.rfft(y, nf) * np.fft.rfft(e, nf), nf)[:len(y)]


def crush(x, bits=8, rate=8000.0):
    """Bit depth and sample-rate reduction (sample and hold): the grain of a digital glitch."""
    x = np.asarray(x, np.float64); q = 2.0 ** (max(1, int(bits)) - 1)
    hold = max(1, int(round(SR / max(rate, 100.0))))
    idx = (np.arange(len(x)) // hold) * hold
    return np.round(x[idx] * q) / q


def square(f, r):
    """A band-limited-ish square on a pitch track (odd harmonics under 0.45 SR)."""
    ph = 2 * np.pi * np.cumsum(f) / SR + r.uniform(0, 2 * np.pi); y = np.zeros(len(f))
    for k in range(1, 30, 2):
        g = _alias(f, k)
        if not np.any(g): break
        y += g * np.sin(k * ph) / k
    return y


# ------------------------------------------------------------------ space and the finish
def room(y, r, wet, t60=0.15, damp=7000):
    """A short diffuse room (decaying, darkening noise; no discrete echo); wet = wet / dry peak ratio."""
    if wet <= 0.005: return np.asarray(y, np.float64)
    n = n_of(t60 * 1.2); t = t_of(n)
    ir = r.standard_normal(n) * np.exp(-t * 6.9 / t60)
    ir = bandpass(ir, 60, damp, order=1); ir[:24] *= np.linspace(0, 1, 24); ir /= np.sqrt((ir ** 2).sum()) + 1e-9
    m = len(y) + n; nf = 1 << int(np.ceil(np.log2(m)))
    w = np.fft.irfft(np.fft.rfft(y, nf) * np.fft.rfft(ir, nf), nf)[:m]
    out = np.zeros(m); out[:len(y)] = y
    return out + w * (wet * float(np.abs(y).max()) / (float(np.abs(w).max()) + 1e-9))


def trim_tail(y, floor_db=-60.0, keep=0.01):
    """Cut where the 5 ms envelope stays floor_db under the peak for good, plus `keep` s."""
    h = n_of(0.005); k = len(y) // h
    if k < 4: return y
    e = 20 * np.log10(np.sqrt((y[:k * h].reshape(k, h) ** 2).mean(1)) + 1e-12)
    live = np.nonzero(e >= e.max() + floor_db)[0]
    return y[:min(len(y), (int(live[-1]) + 1) * h + n_of(keep))]


def finish(y, r, hp=80.0, lp=12000.0, room_wet=0.0, rt60=0.15, end_db=-60.0, fade=0.006):
    """Band limits (4th-order high-pass, 2nd-order low-pass), a small room, the tail trimmed where it stays end_db
    under the peak, a 0.3 ms start and a convex end fade. The dry end is faded first (a low body cut inside one of its
    cycles would leave a step in the quiet tail)."""
    y = np.array(y, np.float64)
    kd = min(len(y), n_of(0.02), int(0.15 * len(y)))
    if kd: y[len(y) - kd:] *= np.cos(np.linspace(0, np.pi / 2, kd)) ** 2
    from . import dsp
    y = dsp.filt(y.astype(np.float32), hp=hp, hp_order=4, lp=lp if lp < 17500 else None, lp_order=2).astype(np.float64)
    y = room(y, r, room_wet, rt60)
    y = trim_tail(y, end_db, 0.01)
    k = min(len(y), n_of(fade)); y[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
    a = min(len(y), n_of(0.0003)); y[:a] *= 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, a))
    return y.astype(np.float32)

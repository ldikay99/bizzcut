"""Synthesised sound designs of the bank: every sound made from scratch, built the way sound designers layer them by
hand so they never sound like a test tone:

- a TRANSIENT (a sub-millisecond noise strike or a mallet), a BODY (modal resonators for plastic, wood, glass and
  keycaps; gliding sines for pops and bubbles; FM for bells), and a short TAIL (a diffuse synthetic room, 60-200 ms);
- shaped, coloured noise (pink / brown) through causal resonant filters, never raw white noise;
- micro-variation per instance from a deterministic seed: mode frequencies, decays, glide depth, excitation colour,
  note timing, so the five variations of a type are five takes of the same gesture, not five pitches of one sample;
- proper envelopes (raised-cosine attacks, exponential decays) and gentle tanh saturation for weight on phones.

Each design is `f(rng, v) -> mono float32 at 48 kHz` (v = variation index, rng seeded from the type and v). The bank
recipe (studio/sound/bank.py) then filters, dries and levels it. Reuses the building blocks of studio/sfx.py.
"""
import numpy as np

from .. import sfx as X

SR = 48000


# ---------- building blocks ----------
def _t(n): return np.arange(n, dtype=np.float32) / SR


def _n(sec): return max(16, int(sec * SR))


def _nz(x):
    m = float(np.abs(x).max()); return (x / m).astype(np.float32) if m > 0 else x.astype(np.float32)


def _noise(n, rng, slope=0.0):
    return X._colored(n, rng, slope)


def _res(x, fc, q, kind='bp', gains=None, tail=0.0):
    """Causal resonant filter bank (rings after the strike, no pre-echo)."""
    return X._causal(np.asarray(x, np.float32), fc, q, kind, gains, tail)[:len(x) + int(tail * SR)]


def _env(n, attack_ms, tau, curve=1.0):
    """Raised-cosine attack, exponential decay (tau seconds)."""
    t = _t(n); a = max(1e-4, attack_ms / 1000)
    up = np.clip(t / a, 0, 1); up = 0.5 - 0.5 * np.cos(np.pi * up)
    return (up * np.exp(-np.maximum(0, t - a) / tau) ** curve).astype(np.float32)


def _sat(x, drive):
    x = _nz(x); return (np.tanh(drive * x) / np.tanh(drive)).astype(np.float32)


def _glide(n, f0, f1, tau, phase=0.0):
    """Sine whose frequency glides exponentially from f0 to f1 (time constant tau)."""
    t = _t(n); f = f1 + (f0 - f1) * np.exp(-t / tau)
    return np.sin(2 * np.pi * np.cumsum(f) / SR + phase).astype(np.float32), f


def _strike(rng, sec, freqs, taus, amps, exc_ms=0.5, color=0.2, jitter=0.03):
    """A noise strike through damped modes; every mode jittered a little (no two strikes alike)."""
    j = 1 + rng.normal(0, jitter, len(freqs)); tj = 1 + rng.normal(0, 0.12, len(taus))
    return X._strike(rng, _n(sec), list(np.asarray(freqs) * j), list(np.asarray(taus) * np.clip(tj, 0.6, 1.5)), amps, exc_ms, color)


def _tick(rng, sec=0.003, fc=6000):
    """The sub-millisecond 'contact' that makes a hit read as physical."""
    n = _n(sec); e = _noise(n, rng, 0.0) * np.exp(-_t(n) / 0.0004)
    return _res(e, fc, 0.8, 'hp')


def _room(y, rng, t60=0.14, wet=0.12, damp=7000):
    """Short diffuse synthetic room: decaying pink noise, darker over time, starting within 1 ms (no discrete echo
    that would read as delay). wet = wet / dry peak ratio."""
    n = _n(t60 * 1.2); t = _t(n)
    ir = _noise(n, rng, 0.7) * np.exp(-t * 6.9 / t60)
    ir = _res(ir, damp, 0.6, 'lp'); ir[:24] *= np.linspace(0, 1, 24)
    ir /= np.sqrt((ir ** 2).sum()) + 1e-9
    m = len(y) + n; nf = 1 << (m - 1).bit_length()
    w = np.fft.irfft(np.fft.rfft(y, nf) * np.fft.rfft(ir, nf), nf)[:m].astype(np.float32)
    out = np.zeros(m, np.float32); out[:len(y)] = y
    return out + w * (wet * float(np.abs(y).max()) / (float(np.abs(w).max()) + 1e-9))


def _mix(n, *layers):
    """Sum (signal, gain, offset_s) layers into n samples."""
    out = np.zeros(n, np.float32)
    for x, g, off in layers:
        i = int(off * SR); m = min(len(x), n - i)
        if m > 0: out[i:i + m] += np.asarray(x[:m], np.float32) * g
    return out


def _bell(n, f, rng, ratio=3.5, index=2.2, tau=0.12, idx_tau=0.015, bright=0.25):
    """FM mallet bell: an inharmonic modulator whose index decays (a bright strike, a pure tail) + its octave."""
    t = _t(n); ph = rng.uniform(0, 6.28)
    I = index * np.exp(-t / idx_tau) + 0.15
    y = np.sin(2 * np.pi * f * t + I * np.sin(2 * np.pi * f * ratio * t + ph)) * np.exp(-t / tau)
    y += bright * np.sin(2 * np.pi * 2.0 * f * (1 + rng.normal(0, 0.0008)) * t) * np.exp(-t / (tau * 0.45))
    att = 1 - np.exp(-t / 0.0012)
    return (y * att).astype(np.float32)


def _notes(rng, f, semis, gap, sec, tau, gain_step=0.85, **kw):
    """A short motif of bell notes, each with a few ms of human timing and a slightly lower level."""
    n = _n(sec); out = np.zeros(n, np.float32)
    for k, s in enumerate(semis):
        off = k * gap + (rng.normal(0, 0.004) if k else 0.0); i = max(0, int(off * SR))
        out[i:] += _bell(n - i, f * 2 ** (s / 12), rng, tau=tau, **kw) * gain_step ** k
    return out


# ---------- interaction ----------
def click(rng, v):
    """Mouse / trackpad / pen click: a crisp plastic press (inharmonic modes) over a tiny body, no release."""
    base = (2400, 3100, 1900, 2700, 3500)[v % 5]
    press = _strike(rng, 0.06, np.array([1, 1.62, 2.33, 3.4, 4.6]) * base, [.006, .0045, .003, .002, .0012], [.8, 1, .6, .4, .2], 0.4, 0.1)
    body = _strike(rng, 0.06, [900 * (0.9 + 0.05 * v), 420], [.008, .006], [.5, .25], 0.6, 0.6)
    y = _mix(_n(0.08), (press, 1.0, 0.0), (body, 0.35, 0.0006), (_tick(rng), 0.25, 0.0))
    return _room(_sat(y, 1.3), rng, 0.08, 0.05, 9000)


def tap(rng, v):
    """Finger tap on glass: a soft, dull knock (low-mid modes excited by a padded strike) with a faint glassy edge."""
    lo = (340, 410, 360, 380, 450)[v % 5]
    body = _strike(rng, 0.08, [lo, lo * 1.7, lo * 2.6, lo * 4.1], [.014, .009, .006, .004], [1, .55, .3, .15], 1.6, 1.2)
    glass = _strike(rng, 0.03, [2600 + 300 * v, 4100], [.004, .0025], [.3, .15], 0.3, 0.2)
    y = _mix(_n(0.1), (body, 1.0, 0.0), (glass, 0.22, 0.0004))
    return _room(_sat(y, 1.2), rng, 0.1, 0.06, 7000)


def tick(rng, v):
    """Glass / metal check: inharmonic partials with staggered decays and a bright contact."""
    f = (2200, 2600, 3000, 1900, 3400)[v % 5] * (1 + rng.normal(0, 0.01)); n = _n(0.09); t = _t(n)
    y = np.zeros(n, np.float32)
    for r, a, d in zip((1, 2.32, 4.25, 6.63), (1, .5, .28, .14), (.03, .02, .012, .008)):
        if f * r < SR * 0.42: y += a * np.sin(2 * np.pi * f * r * (1 + rng.normal(0, 0.004)) * t + rng.uniform(0, 6.28)) * np.exp(-t / (d * rng.uniform(0.85, 1.15)))
    y *= 1 - np.exp(-t / 0.0004)
    y = _mix(n, (y, 1.0, 0.0), (_tick(rng, fc=7000), 0.35, 0.0))
    return _room(y, rng, 0.08, 0.05, 10000)


def _toggle(rng, v, up):
    clk = _strike(rng, 0.03, [2800 + 150 * v, 4300, 6100], [.003, .002, .0012], [1, .6, .3], 0.3, 0.1)
    f0, f1 = (620, 930) if up else (900, 600)
    k = 1 + 0.04 * (v - 2); tone, _ = _glide(_n(0.12), f0 * k, f1 * k, 0.018, rng.uniform(0, 6))
    tone *= _env(len(tone), 2, 0.04 if up else 0.035)
    tone += 0.12 * np.sin(2 * np.pi * 2 * f1 * k * _t(len(tone))) * _env(len(tone), 2, 0.02)
    y = _mix(_n(0.13), (clk, 0.8, 0.0), (tone, 0.7, 0.005))
    return _room(_sat(y, 1.2), rng, 0.1, 0.06, 8000)


def toggle_on(rng, v): return _toggle(rng, v, True)
def toggle_off(rng, v): return _toggle(rng, v, False)


# ---------- something appears ----------
def pop(rng, v):
    """Organic pop (cork / bubble): a sine gliding down with its own envelope, a lip of noise, a little saturation."""
    f0 = (1000, 1150, 880, 1300, 950)[v % 5] * (1 + rng.normal(0, 0.015)); n = _n(0.14)
    body, f = _glide(n, f0, f0 * rng.uniform(0.34, 0.42), rng.uniform(0.016, 0.026))
    body = body * _env(n, 0.8, rng.uniform(0.036, 0.05)) + 0.15 * np.sin(2 * np.pi * np.cumsum(2 * f) / SR) * _env(n, 0.8, 0.02)
    lip = _res(_noise(_n(0.01), rng, 0.4) * np.exp(-_t(_n(0.01)) / 0.0015), 2500, 1.2)
    y = _mix(n, (body, 1.0, 0.0), (lip, 0.35, 0.0))
    return _room(_sat(y, 1.5), rng, 0.12, 0.08, 8000)


def reveal(rng, v):
    """Soft reveal: a glassy sparkle (high FM partials with staggered onsets) over a short low bloom. No hit."""
    n = _n(0.42); out = np.zeros(n, np.float32)
    base = (2400, 2700, 2200, 3000, 2550)[v % 5]
    for k, r in enumerate((1.0, 1.26, 1.5, 1.89, 2.24)):
        off = k * rng.uniform(0.012, 0.022); i = int(off * SR)
        out[i:] += _bell(n - i, base * r * (1 + rng.normal(0, 0.004)), rng, ratio=2.01, index=1.0, tau=rng.uniform(0.09, 0.14), idx_tau=0.01, bright=0.1) * (0.7 ** k)
    bloom = np.sin(2 * np.pi * (520 + 30 * v) * _t(n)) * _env(n, 18, 0.12)
    y = _mix(n, (out, 1.0, 0.0), (bloom, 0.35, 0.0))
    return _room(y, rng, 0.18, 0.1, 9000)


def shutter(rng, v):
    """Camera shutter: two mechanical strikes 35-55 ms apart over a short whirr (one gesture, no gap)."""
    gap = rng.uniform(0.035, 0.055); n = _n(0.16)
    a = _strike(rng, 0.05, [2100 + 100 * v, 3400, 5200, 7600], [.006, .004, .0025, .0015], [1, .7, .45, .25], 0.4, 0.3)
    b = _strike(rng, 0.05, [1800 + 100 * v, 2900, 4700], [.007, .004, .002], [1, .6, .3], 0.5, 0.4)
    whirr = _res(_noise(_n(gap + 0.01), rng, 0.6), 3000, 1.0) * _env(_n(gap + 0.01), 3, 0.05)
    y = _mix(n, (a, 1.0, 0.0), (whirr, 0.18, 0.002), (b, 0.7, gap))
    return _room(y, rng, 0.1, 0.06, 9000)


# ---------- messages and calls ----------
def bubble(rng, v):
    """Message in: a water-drop blip gliding UP, round and soft."""
    f0 = (480, 540, 430, 600, 510)[v % 5]; f1 = f0 * rng.uniform(2.6, 3.0); n = _n(0.16)
    y, _ = _glide(n, f0, f1, rng.uniform(0.024, 0.032))   # f1 + (f0 - f1) e^(-t/tau): starts at f0, rises to f1
    y = y * _env(n, 1.5, rng.uniform(0.045, 0.06))
    y += 0.1 * np.sin(2 * np.pi * 2.01 * f1 * _t(n)) * _env(n, 4, 0.03)
    return _room(_sat(y, 1.25), rng, 0.12, 0.08, 8000)


def send(rng, v):
    """Message out: an airy rising 'fwip' with a small tonal blip falling under it."""
    n = _n(0.14)
    air = X._sweep_filter(_noise(n, rng, 0.8), X._curve([(0, 1200 + 100 * v), (0.4, 4800), (1, 5500)]), 1.6, 'bp')
    air *= _env(n, 3, 0.04)
    tone, _ = _glide(n, 1400 * (1 + 0.04 * v), 820, 0.02, rng.uniform(0, 6)); tone *= _env(n, 1.5, 0.035)
    y = _mix(n, (_nz(air), 1.0, 0.0), (tone, 0.45, 0.008))
    return _room(_sat(y, 1.2), rng, 0.1, 0.06, 9000)


MOTIFS = ((0, 7), (0, 4), (7, 12), (0, 5), (4, 9))


def notify(rng, v):
    """Notification: two soft FM mallet notes, overlapping (one gesture)."""
    f = (880, 1046.5, 988, 932.3, 1174.7)[v % 5]
    return _room(_notes(rng, f, MOTIFS[v % 5], rng.uniform(0.085, 0.1), 0.42, 0.11), rng, 0.2, 0.1, 8000)


def ring(rng, v):
    """One ring of a phone: a quick marimba-like trill (never the old dual-tone buzzer)."""
    f = (1046.5, 987.8, 1174.7, 932.3, 1108.7)[v % 5]
    pat = ((0, 7, 0, 7), (0, 4, 0, 4), (0, 5, 0, 5, 0), (7, 0, 7, 0), (0, 7, 12, 7))[v % 5]
    y = _notes(rng, f, pat, rng.uniform(0.058, 0.066), 0.46, 0.06, gain_step=0.93, ratio=4.0, index=1.6, idx_tau=0.008)
    return _room(y, rng, 0.16, 0.08, 8000)


def answer(rng, v):
    """Call answered: two quick rising blips."""
    f = (740, 784, 698.5, 830.6, 659.3)[v % 5]
    return _room(_notes(rng, f, ((0, 7), (0, 5), (0, 12), (0, 4), (0, 7))[v % 5], rng.uniform(0.07, 0.085), 0.3, 0.06,
                        gain_step=1.0, ratio=2.0, index=0.8, bright=0.12), rng, 0.12, 0.08, 8000)


def success(rng, v):
    """Payoff: a rising major chime, three quick notes."""
    f = (784, 880, 698.5, 830.6, 740)[v % 5]
    pat = ((0, 4, 7), (0, 7, 12), (0, 4, 12), (0, 5, 9), (0, 4, 7))[v % 5]
    return _room(_notes(rng, f, pat, rng.uniform(0.06, 0.072), 0.45, 0.12, gain_step=0.9), rng, 0.2, 0.1, 8000)


def error(rng, v):
    """Something went wrong, gently: two short muted notes falling (a soft 'bonk-bonk', never an alarm)."""
    f = (440, 415.3, 493.9, 466.2, 523.3)[v % 5]; n = _n(0.26); out = np.zeros(n, np.float32)
    for k, s in enumerate((0, -3 if v % 2 else -2)):
        i = int((k * rng.uniform(0.085, 0.1)) * SR); t = _t(n - i); fk = f * 2 ** (s / 12)
        y = np.sin(2 * np.pi * fk * t) + 0.22 * np.sin(2 * np.pi * 3 * fk * t) + 0.08 * np.sin(2 * np.pi * 5 * fk * t)
        out[i:] += (y * _env(n - i, 3, 0.05) * (0.85 ** k)).astype(np.float32)
    out = X._causal(out, 2400, 0.7, 'lp', tail=0.0)[:n]
    return _room(_sat(out, 1.3), rng, 0.12, 0.07, 6000)


# ---------- objects ----------
def card(rng, v):
    """A card settles: a soft low-mid thud, a cardboard knock and a short paper slap."""
    n = _n(0.2)
    thud, _ = _glide(n, (230, 200, 260, 215, 245)[v % 5], 140, 0.025); thud *= _env(n, 1.5, 0.042)
    knock = _strike(rng, 0.08, [460, 790, 1320, 2100], [.012, .008, .005, .003], [1, .7, .45, .2], 1.0, 1.0, 0.05)
    slap = _res(_noise(_n(0.05), rng, 0.3), 2500, 0.7) * _env(_n(0.05), 0.5, 0.012)
    y = _mix(n, (thud, 0.8, 0.0), (knock, 0.7, 0.0), (_nz(slap), 0.35, 0.001))
    return _room(_sat(y, 1.4), rng, 0.12, 0.07, 6000)


def pick(rng, v):
    """Pick up: a light plastic tick and a tiny upward air."""
    n = _n(0.1)
    tk = _strike(rng, 0.03, [3200 + 150 * v, 4900, 7000], [.003, .002, .0012], [1, .6, .3], 0.3, 0.1)
    air = X._sweep_filter(_noise(n, rng, 0.6), X._curve([(0, 2000), (1, 4200)]), 1.4, 'bp') * _env(n, 2, 0.03)
    y = _mix(n, (tk, 1.0, 0.0), (_nz(air), 0.3, 0.002))
    return _room(y, rng, 0.08, 0.05, 9000)


def drop(rng, v):
    """Drop into a slot: a snap (two transients 3-5 ms apart) over a short body - a lock, not a knock."""
    n = _n(0.13)
    a = _strike(rng, 0.04, [2500 + 120 * v, 3900, 5800], [.004, .0025, .0015], [1, .6, .3], 0.3, 0.2)
    b = _strike(rng, 0.04, [2900 + 120 * v, 4500], [.003, .002], [1, .5], 0.3, 0.2)
    body = _strike(rng, 0.1, [610, 1100, 1700], [.016, .01, .006], [1, .5, .25], 0.8, 0.8)
    y = _mix(n, (a, 1.0, 0.0), (b, 0.7, rng.uniform(0.003, 0.005)), (body, 0.55, 0.0))
    return _room(_sat(y, 1.2), rng, 0.1, 0.06, 8000)


def stamp(rng, v):
    """A stamp lands: a saturated thud, a rubber slap and the crackle of the paper under it."""
    n = _n(0.24)
    thud, _ = _glide(n, (230, 210, 250, 220, 240)[v % 5], 120, 0.03); thud *= _env(n, 1.0, 0.055)
    slap = _res(_noise(n, rng, 0.8), 900 + 60 * v, 0.9) * _env(n, 0.5, 0.03)
    crack = _res(_noise(_n(0.03), rng, 0.0), 3500, 0.6, 'hp') * _env(_n(0.03), 0.3, 0.008)
    y = _mix(n, (thud, 0.45, 0.0), (_nz(slap), 1.0, 0.0), (_nz(crack), 0.3, 0.001))
    return _room(_sat(y, 1.8), rng, 0.14, 0.07, 5000)


def paper(rng, v):
    """A page turns: a flicked sheet (band-passed noise) with crinkle grains and a soft low flap."""
    n = _n(0.2); t = _t(n)
    sheet = X._sweep_filter(_noise(n, rng, 0.3), X._curve([(0, 2400 + 200 * v), (0.5, 4200), (1, 3000)]), 0.9, 'bp')
    sheet *= _env(n, 8, 0.06)
    grains = np.zeros(n, np.float32); k = rng.poisson(14)
    for _ in range(k):
        i = int(rng.uniform(0.004, 0.12) * SR); m = _n(0.004)
        if i + m < n: grains[i:i + m] += _noise(m, rng, 0.0) * np.exp(-_t(m) / 0.0006) * rng.uniform(0.3, 1.0)
    grains = _res(grains, 5000, 1.2) * np.exp(-t / 0.08)
    flap = _res(_noise(n, rng, 1.2), 320, 1.0) * _env(n, 5, 0.03)
    y = _mix(n, (_nz(sheet), 1.0, 0.0), (_nz(grains), 0.35, 0.0), (_nz(flap), 0.25, 0.0))
    return _room(y, rng, 0.1, 0.06, 9000)


# ---------- results ----------
def scan(rng, v):
    """A scan passes: a narrow band of noise sweeping up with a faint tonal shimmer riding it."""
    n = _n(0.3); t = _t(n)
    curve = X._curve([(0, 1800 + 150 * v), (1, 7000 + 300 * v)])
    band = X._sweep_filter(_noise(n, rng, 0.5), curve, 4.0, 'bp')
    e = np.sin(np.pi * np.clip(t / (n / SR), 0, 1)) ** 1.5
    fc = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(curve)), curve)
    shimmer = np.sin(2 * np.pi * np.cumsum(fc * 0.5) / SR) * 0.5 + 0.5 * np.sin(2 * np.pi * np.cumsum(fc * 0.75) / SR)
    y = _mix(n, (_nz(band) * e, 1.0, 0.0), (shimmer.astype(np.float32) * e, 0.12, 0.0))
    return _room(y, rng, 0.12, 0.06, 10000)


# ---------- movement (flicks of air: immediate attack and fall) ----------
def _flick(rng, v, sec, curve, q, slope):
    n = _n(sec)
    a = X._sweep_filter(_noise(n, rng, slope), curve, q, 'bp')
    b = X._sweep_filter(_noise(n, rng, slope), curve, q * 1.3, 'bp')
    wide = X._sweep_filter(_noise(n, rng, slope), curve, 0.35, 'bp')                # broadband body: no whistle
    y = (_nz(a) + 0.5 * _nz(b) + 0.8 * _nz(wide)) * _env(n, rng.uniform(6, 10), sec * 0.3)
    return _sat(y, 1.1)


def whoosh(rng, v):
    """Air flick passing by: a low-Q band sweeping down (Doppler-like), no whistle."""
    k = 1 + 0.06 * (v - 2)
    return _flick(rng, v, 0.26, X._curve([(0, 2800 * k), (0.4, 1800 * k), (1, 1100 * k)]), 0.6, 1.0)


def swish(rng, v):
    """Short airy panel move, brighter than a whoosh."""
    k = 1 + 0.06 * (v - 2)
    return _flick(rng, v, 0.17, X._curve([(0, 5200 * k), (1, 2600 * k)]), 0.9, 0.6)


def whip(rng, v):
    """Very short flick (an app switch, a big zoom): almost subliminal."""
    k = 1 + 0.05 * (v - 2)
    return _flick(rng, v, 0.12, X._curve([(0, 6000 * k), (1, 3000 * k)]), 1.0, 0.5)


def _swoosh(rng, v, up):
    """Tonal swoosh: air + a soft gliding partial; up = rises into its peak (the arrival), down = falls from it."""
    n = _n(0.38); t = _t(n); u = t / t[-1]
    k = 1 + 0.05 * (v - 2)
    pts = [(0, 600 * k), (0.7, 2600 * k), (1, 3000 * k)] if up else [(0, 2800 * k), (0.3, 2000 * k), (1, 500 * k)]
    curve = X._curve(pts)
    air = X._sweep_filter(_noise(n, rng, 0.9), curve, 1.2, 'bp')
    fc = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(curve)), curve) * 0.25
    tone = np.sin(2 * np.pi * np.cumsum(fc) / SR).astype(np.float32)
    p = 0.72 if up else 0.18
    e = np.where(u < p, (u / p) ** 2.2, np.exp(-(u - p) / (0.09 if up else 0.28)))
    e = (0.5 - 0.5 * np.cos(np.pi * np.clip(e, 0, 1))).astype(np.float32)
    return _sat((_nz(air) + 0.18 * tone) * e, 1.1)


def swoosh_up(rng, v): return _swoosh(rng, v, True)
def swoosh_down(rng, v): return _swoosh(rng, v, False)


# ---------- cinematic (the engine's existing designs, rendered as bank variations) ----------
def _mono(st): return np.asarray(st, np.float32).mean(1)


def impact(rng, v):
    return _mono(X.impact(dur=(1.1, 1.25, 1.0, 1.2, 1.15)[v % 5], peak=0.9, seed=31 + v))


def sub_drop(rng, v):
    return _mono(X.sub_drop(dur=(1.2, 1.35, 1.1, 1.3, 1.25)[v % 5], f0=(78, 72, 84, 75, 80)[v % 5], peak=0.9, seed=41 + v))


def riser(rng, v):
    return _mono(X.riser(dur=(0.8, 1.0, 0.7, 0.9, 1.1)[v % 5], peak=0.9, seed=51 + v))


DESIGNS = {
    'click': click, 'tap': tap, 'tick': tick, 'toggle_on': toggle_on, 'toggle_off': toggle_off,
    'pop': pop, 'reveal': reveal, 'shutter': shutter,
    'bubble': bubble, 'send': send, 'notify': notify, 'ring': ring, 'answer': answer,
    'card': card, 'pick': pick, 'drop': drop, 'stamp': stamp, 'paper': paper,
    'success': success, 'error': error, 'scan': scan,
    'whip': whip, 'whoosh': whoosh, 'swish': swish, 'swoosh_up': swoosh_up, 'swoosh_down': swoosh_down,
    'impact': impact, 'sub_drop': sub_drop, 'riser': riser,
}

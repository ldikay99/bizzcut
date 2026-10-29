"""Sound design: synthesized motion/UI sounds placed automatically on the plan's animations, plus the final mix.

    python -m studio.sfx --demo out.wav               every sound once, to audition them
    python -m studio.sfx --demo out.wav --samples DIR  same, using a sample pack where it has a file for the sound
    python -m studio.sfx --preview DIR                 one WAV per sound (3 seeded variations each) to audition

Everything is generated (no sample files, no licensing) with the tools pro sound designers layer by hand:
pink/brown noise instead of white, resonant filters that sweep smoothly (STFT-domain for long sounds, a TPT
state-variable filter for short ones), air + body + sub layers, inharmonic/FM partials for bells and glass,
gentle tanh saturation, stereo decorrelation, and a synthetic stereo room/hall (decaying decorrelated noise IR,
FFT convolution). Every sound fades in softly (except deliberate transients) and ends at silence.

Sounds: whoosh (pass-by with Doppler brightness + pan), swish (short airy panel move), sweep (downward swoosh),
riser (noise swell + detuned rising saw stack + reverse-reverb pre-swell), pop (organic resonant UI pop),
bubble (message pop), tick (glass/metal check click), ding (FM bell notification), thump (punchy layered hit),
impact (cinematic boom with hall tail).
Transitions: zoom_in, zoom_out, zoom_through (Doppler pass + sub boom), crash_zoom (rush into kick/crack/boom),
spin_zoom (rotating auto-pan + jet flanger), swoosh_up / swoosh_down (tonal), reverse_cymbal (ends on the cut),
sub_drop (808 boom with phone-audible harmonics), glitch (stutter / pitch / crush slices), tape_stop.
Foley / UI (modal synthesis: noise strikes through damped resonant modes): typing (mechanical keyboard), click
(mouse), notify (mallet chime), shutter (camera), paper (slide + crinkle + flap).
Every sound has `peak` and `seed`; repeats get seeded variations (pitch, length, level) so they never sound identical.

`events(plan)` maps each effect to sounds at the frame its animation happens. `render_track(..., sample_dir=)`
uses real samples named `<sound>*.wav` from a folder when present (pick seeded per event, aligned on the onset or,
for swells, on the peak), synthesis otherwise. `mix_filter` builds the ffmpeg graph: voice + SFX (+ ducked music).

Sound bank (studio/sound): 'bank' event tuples - a media clip's `scene_sounds` (the events of the scene it shows),
`plan.audio.sounds` entries with `event`, and with `bank=True` (plan "sfx_bank") every sound above that the bank has
(BANK_FOR) - are mixed by studio/sound/engine.py (presets, thinning, peak-anchored placement, fixed-gain master) into
the same bus, with an optional private sound pack winning over the bank.
"""
import argparse, functools, math, os, wave, zlib
from pathlib import Path

import numpy as np

SR = 48000


# ---------- building blocks ----------
def _rng(seed): return np.random.default_rng(1234 + int(seed) * 7919)


def _colored(n, rng, slope):
    """Noise with power ~ 1/f^slope (1 = pink, 2 = brown), zero mean, unit RMS."""
    m = 1 << max(8, (n + 63).bit_length())                   # power-of-two FFT: arbitrary sizes are slow
    spec = np.fft.rfft(rng.standard_normal(m))
    f = np.maximum(np.fft.rfftfreq(m, 1 / SR), 20.0)
    x = np.fft.irfft(spec / f ** (slope / 2), m)[:n].astype(np.float32)
    x -= x.mean(); return x / (np.sqrt((x * x).mean()) + 1e-9)


def _resp(f, fc, q, kind):
    """Magnitude of a 2-pole resonant filter (bp/lp/hp) at frequencies f for cutoff(s) fc."""
    r = f / fc; den = np.sqrt((1 - r * r) ** 2 + (r / q) ** 2) + 1e-9
    return {'bp': (r / q) / den, 'lp': 1 / den, 'hp': r * r / den}[kind]


def _sweep_filter(x, fc_curve, q=1.4, kind='bp', frame=1024, hop=256):
    """Time-varying resonant filter in the STFT domain. fc_curve: array (any length) of cutoffs over the sound."""
    n = len(x); pad = frame
    xp = np.concatenate([np.zeros(pad, np.float32), x, np.zeros(pad + frame, np.float32)])
    win = np.hanning(frame).astype(np.float32)
    frames = np.lib.stride_tricks.sliding_window_view(xp, frame)[::hop]
    spec = np.fft.rfft(frames * win, axis=1)
    centers = (np.arange(len(frames)) * hop + frame / 2 - pad) / max(n, 1)
    fc = np.interp(np.clip(centers, 0, 1), np.linspace(0, 1, len(fc_curve)), fc_curve)
    f = np.fft.rfftfreq(frame, 1 / SR).astype(np.float32)
    y = np.fft.irfft(spec * _resp(f[None, :], fc[:, None].astype(np.float32), np.float32(q), kind), frame, axis=1).astype(np.float32) * win
    out = np.zeros(len(xp), np.float32)
    for k in range(4):                                     # overlap-add, 4 interleaved strided adds (hop = frame/4)
        blk = y[k::4]
        if not len(blk): continue
        start = k * hop; stride = 4 * hop
        idx = start + np.arange(len(blk))[:, None] * stride + np.arange(frame)[None, :]
        np.add.at(out, idx.ravel(), blk.ravel()) if stride < frame else out.__setitem__(idx, out[idx] + blk)
    return out[pad:pad + n] / 1.5                         # hann^2 at 75% overlap sums to 1.5


def _svf(x, fc, q, mode='bp'):
    """Per-sample TPT state-variable filter (for short sounds: exact fast glides). fc scalar or array."""
    fc = np.broadcast_to(np.asarray(fc, np.float64), x.shape)
    g = np.tan(np.pi * np.clip(fc, 10, SR * 0.45) / SR); k = 1.0 / q
    a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2
    ic1 = ic2 = 0.0; out = [0.0] * len(x); sel = {'lp': 2, 'bp': 1, 'hp': 0}[mode]
    for i, (xi, b1, b2, b3) in enumerate(zip(x.tolist(), a1.tolist(), a2.tolist(), a3.tolist())):   # plain floats: ~4x faster than numpy scalars
        v3 = xi - ic2; v1 = b1 * ic1 + b2 * v3; v2 = ic2 + b2 * ic1 + b3 * v3
        ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2
        out[i] = v1 if sel == 1 else (v2 if sel == 2 else xi - k * v1 - v2)
    return np.asarray(out, np.float32)


@functools.lru_cache(maxsize=16)
def _ir(length, decay, damp, seed):
    """Stereo reverb impulse response: decorrelated pink-ish noise, exponential decay, darker over time."""
    n = int(length * SR); rng = _rng(seed); t = np.arange(n) / SR
    pre = int(0.006 * SR)
    ir = np.zeros((n, 2), np.float32)
    for ch in range(2):
        nz = _colored(n, rng, 0.6)
        lo = _sweep_filter(nz, np.array([damp, damp * 0.35]), 0.7, 'lp')   # tail gets darker
        ir[:, ch] = lo * np.exp(-t * 6.9 / decay)
    ir[:pre] = 0; ir[pre:pre + 48] *= np.linspace(0, 1, 48)[:, None]
    return ir / (np.sqrt((ir ** 2).sum(0)) + 1e-9)


def _verb(x, wet=0.2, length=0.5, decay=0.45, damp=7000, seed=0):
    """Convolution room/hall. x (n,2) -> (n + tail, 2), dry + wet."""
    ir = _ir(round(length, 3), round(decay, 3), int(damp), int(seed) % 2)
    f = max(1, int(len(x) * 0.25)); x = x.copy(); x[-f:] *= (np.cos(np.linspace(0, np.pi / 2, f)) ** 2)[:, None]   # dry decays to 0: no click where it stops
    n = len(x) + len(ir) - 1; nf = 1 << (n - 1).bit_length()
    y = np.fft.irfft(np.fft.rfft(x, nf, axis=0) * np.fft.rfft(ir, nf, axis=0), nf, axis=0)[:n].astype(np.float32)
    out = np.zeros((n, 2), np.float32); out[:len(x)] = x * (1 - wet * 0.5)
    return out + y * wet


def _pan(x, pan0=0.0, pan1=None, width=0.0, rng=None, x2=None):
    """Mono -> stereo with an equal-power pan glide; `x2` (decorrelated twin) mixed in by `width`."""
    pan1 = pan0 if pan1 is None else pan1
    p = np.linspace(pan0, pan1, len(x)); l = np.cos((p + 1) * math.pi / 4); r = np.sin((p + 1) * math.pi / 4)
    if x2 is not None and width > 0:
        a = x * (1 - width * 0.5); return np.stack([(a + x2 * width * 0.5) * l, (a - x2 * width * 0.5) * r], 1).astype(np.float32) * math.sqrt(2)
    return np.stack([x * l, x * r], 1).astype(np.float32) * math.sqrt(2)


def _haas(st, ms=0.35):
    d = int(ms * SR / 1000)
    if d < 1: return st
    out = st.copy(); out[d:, 1] = st[:-d, 1]; out[:d, 1] = 0; return out


def _finish(x, peak, attack_ms=1.5, tail_ms=18):
    """Remove DC, soft onset, fade the tail to true silence, normalise peak."""
    x = x - x.mean(0, keepdims=True)
    a = max(1, int(attack_ms * SR / 1000)); x[:a] *= (np.sin(np.linspace(0, np.pi / 2, a)) ** 2)[:, None]
    f = min(len(x), int(tail_ms * SR / 1000)); x[-f:] *= (np.cos(np.linspace(0, np.pi / 2, f)) ** 2)[:, None]
    m = np.abs(x).max()
    return (x * (peak / m) if m > 0 else x).astype(np.float32)


def _trim_tail(x, floor_db=-70):
    """Cut a reverb tail once it is inaudible (keeps the track fast and the fade short)."""
    e = np.abs(x).max(1); thr = e.max() * 10 ** (floor_db / 20); idx = np.where(e > thr)[0]
    return x[:idx[-1] + int(0.02 * SR)] if len(idx) else x


def _env_asr(n, rise, p_in=2.2, p_out=1.6):
    t = np.linspace(0, 1, n, dtype=np.float32)
    up = np.clip(t / max(rise, 1e-3), 0, 1) ** p_in; down = np.clip((1 - t) / max(1 - rise, 1e-3), 0, 1) ** p_out
    e = np.where(t < rise, up, down)
    return 0.5 - 0.5 * np.cos(np.pi * e)                    # raised-cosine shaping: no corners


def _saw_stack(freq, voices=3, detune=0.012, rng=None):
    """Band-limited detuned saw stack (sum of harmonics below Nyquist) following a frequency curve."""
    out = np.zeros(len(freq), np.float32); fmax = float(freq.max())
    for v in range(voices):
        d = 1 + detune * (v - (voices - 1) / 2); ph0 = rng.uniform(0, 2 * np.pi)
        ph = 2 * np.pi * np.cumsum(freq * d) / SR + ph0
        for k in range(1, int(SR * 0.42 / (fmax * d)) + 1):
            out += np.sin(k * ph).astype(np.float32) / k * (1 - k * fmax * d / (SR * 0.42)) ** 0.5
    return out / voices


# ---------- sounds ----------
def whoosh(dur=0.42, rise=0.6, f0=300, f1=3500, pan=(-0.6, 0.6), peak=0.6, seed=0):
    """Pass-by whoosh: brightness climbs to the pass then drops (Doppler); air + body + faint whistle; panned; small room."""
    rng = _rng(seed); n = int(dur * SR); env = _env_asr(n, rise)
    curve = np.concatenate([np.geomspace(f0, f1, 40), np.geomspace(f1, max(f0, f1 * 0.45), max(2, int(40 * (1 - rise) / rise)))])
    airL = _sweep_filter(_colored(n, rng, 1.0), curve, 1.3); airR = _sweep_filter(_colored(n, rng, 1.0), curve, 1.3)
    body = _sweep_filter(_colored(n, rng, 2.0), curve * 0.12 + 60, 0.8, 'lp')
    whistle = _sweep_filter(_colored(n, rng, 1.0), curve * 1.6, 7.0)
    mono = (airL + airR) * 0.5
    st = _pan(mono * 0.7 + body * 0.55 + whistle * 0.12, pan[0], pan[1], 0.6, rng, (airL - airR) * 0.5) * env[:, None]
    st = np.tanh(st * 1.2)
    return _finish(_trim_tail(_verb(st, 0.18, 0.45, 0.35, 8000, seed)), peak, 2)


def swish(dur=0.26, f0=1200, f1=6500, pan=(0.0, 0.0), peak=0.42, seed=0):
    """Short, airy, bright move - panels and titles sliding in."""
    rng = _rng(seed); n = int(dur * SR); env = _env_asr(n, 0.4, 1.6, 2.2)
    curve = np.geomspace(f0, f1, 32)
    a = _sweep_filter(_colored(n, rng, 0.8), curve, 1.1); b = _sweep_filter(_colored(n, rng, 0.8), curve, 1.1)
    st = _pan((a + b) * 0.5, pan[0], pan[1], 0.7, rng, (a - b) * 0.5) * env[:, None]
    return _finish(_trim_tail(_verb(st, 0.15, 0.35, 0.28, 9000, seed)), peak, 2)


def sweep(dur=0.34, f0=5000, f1=350, pan=(0.0, 0.0), peak=0.45, seed=0):
    """Downward swoosh (something dropping / sliding down)."""
    return swish(dur, f0, f1, pan, peak, seed)


def riser(dur=0.8, peak=0.45, seed=0):
    """Build-up into a cut: filtered noise swell + detuned saw stack gliding up two octaves + reverse-reverb pre-swell."""
    rng = _rng(seed); n = int(dur * SR); t = np.linspace(0, 1, n, dtype=np.float32)
    swell = t ** 2.4
    nz = _sweep_filter(_colored(n, rng, 1.0), np.geomspace(300, 9000, 48), 1.6) * swell
    freq = (110 * 4 ** (t ** 1.4)).astype(np.float32)
    tone = _sweep_filter(_saw_stack(freq, 3, 0.01, rng), np.geomspace(500, 7000, 48), 0.9, 'lp') * t ** 2.0
    shimmer = _sweep_filter(_colored(n, rng, 0.5), np.geomspace(3000, 12000, 24), 2.5) * t ** 4
    mono = nz * 0.8 + tone * 0.45 + shimmer * 0.35
    st = _haas(_pan(mono, -0.25, 0.25, 0.5, rng, _sweep_filter(_colored(n, rng, 1.0), np.geomspace(300, 9000, 48), 1.6) * swell), 0.6)
    burst = np.zeros((int(0.05 * SR), 2), np.float32); burst[:] = _colored(len(burst), rng, 1.0)[:, None] * np.linspace(1, 0, len(burst))[:, None]
    rev = _verb(burst, 1.0, 1.2, 1.0, 6000, seed)[::-1][-n:] if n > 10 else 0      # reverse tail ending at the cut
    rev = np.pad(rev, ((n - len(rev), 0), (0, 0))) if len(rev) < n else rev
    st = np.tanh((st + rev * 0.5 * (np.abs(st).max() / (np.abs(rev).max() + 1e-9))) * 1.3)
    st = _finish(st, peak, 30, 8)
    return st


def pop(f0=950, f1=320, dur=0.14, peak=0.42, seed=0):
    """Organic UI pop: a noise-excited resonance gliding down (like a cork/bubble), tiny click, small room."""
    rng = _rng(seed); n = int(dur * SR); t = np.arange(n) / SR
    exc = _colored(n, rng, 0.5) * np.exp(-t / 0.004)
    fc = f1 + (f0 - f1) * np.exp(-t / 0.022)
    res = _svf(exc, fc, 14) * np.exp(-t / 0.05)
    body = np.sin(2 * np.pi * np.cumsum(fc) / SR).astype(np.float32) * np.exp(-t / 0.035) * 0.25
    click = _svf(_colored(n, rng, 0.0) * np.exp(-t / 0.0007), 4500, 0.7, 'hp') * 0.25
    mono = np.tanh((res / (np.abs(res).max() + 1e-9) + body + click) * 1.4)
    return _finish(_trim_tail(_verb(_pan(mono, 0.0), 0.12, 0.25, 0.18, 9000, seed)), peak, 0.4)


def bubble(f0=520, f1=1500, dur=0.16, peak=0.36, seed=0):
    """Message pop: resonance gliding UP (water-drop 'blip'), soft and round."""
    rng = _rng(seed); n = int(dur * SR); t = np.arange(n) / SR
    exc = _colored(n, rng, 0.8) * np.exp(-t / 0.006)
    fc = f1 - (f1 - f0) * np.exp(-t / 0.03)
    res = _svf(exc, fc, 18) * np.exp(-t / 0.055)
    tone = np.sin(2 * np.pi * np.cumsum(fc) / SR).astype(np.float32) * np.exp(-t / 0.04) * 0.3
    mono = np.tanh((res / (np.abs(res).max() + 1e-9) + tone) * 1.2)
    return _finish(_trim_tail(_verb(_pan(mono, 0.0), 0.14, 0.3, 0.22, 8500, seed)), peak, 1.0)


def tick(f=2400, dur=0.09, peak=0.32, seed=0):
    """Glass/metal check click: inharmonic partials with fast, staggered decays + bright transient, small room."""
    rng = _rng(seed); n = int(dur * SR); t = np.arange(n) / SR
    ratios, amps, decs = (1, 2.32, 4.25, 6.63, 9.38), (1, 0.55, 0.32, 0.18, 0.09), (0.045, 0.028, 0.018, 0.011, 0.007)
    st = np.zeros((n, 2), np.float32)
    for r, a, d in zip(ratios, amps, decs):
        if f * r > SR * 0.45: continue
        ph = rng.uniform(0, 6.28)                               # same phase both sides: mono-safe on phone speakers
        for ch, det in ((0, -0.0008), (1, 0.0008)):
            st[:, ch] += a * np.sin(2 * np.pi * f * r * (1 + det) * t + ph) * np.exp(-t / d)
    tr = _svf(_colored(n, rng, 0.0) * np.exp(-t / 0.0006), 6000, 0.8, 'hp') * 0.6
    st += tr[:, None]
    return _finish(_trim_tail(_verb(st, 0.16, 0.28, 0.2, 10000, seed)), peak, 0.3)


def ding(f=1320, dur=0.9, peak=0.2, seed=0):
    """Notification bell: FM with an inharmonic modulator whose index decays (bright strike, pure tail), detuned, room."""
    rng = _rng(seed); n = int(dur * SR); t = np.arange(n) / SR
    st = np.zeros((n, 2), np.float32); ph = rng.uniform(0, 6.28)
    for ch, det in ((0, -0.0003), (1, 0.0003)):        # tiny detune: width without a mono wobble
        fc = f * (1 + det); idx = 3.2 * np.exp(-t / 0.08) + 0.35
        mod = np.sin(2 * np.pi * fc * 1.4 * t + ph)
        st[:, ch] = np.sin(2 * np.pi * fc * t + idx * mod) * np.exp(-t / 0.32)
        st[:, ch] += 0.35 * np.sin(2 * np.pi * fc * 2.01 * t) * np.exp(-t / 0.16)
        st[:, ch] += 0.12 * np.sin(2 * np.pi * fc * 0.5 * t) * np.exp(-t / 0.45)
    return _finish(_trim_tail(_verb(st, 0.24, 0.8, 0.6, 7500, seed)), peak, 3)


def thump(f0=95, f1=42, dur=0.6, peak=0.75, seed=0):
    """Punchy hit: saturated sub with pitch drop + brown-noise punch + short click + tight room."""
    rng = _rng(seed); n = int(dur * SR); t = np.arange(n) / SR
    fr = f1 + (f0 - f1) * np.exp(-t / 0.05)
    sub = np.tanh(2.2 * np.sin(2 * np.pi * np.cumsum(fr) / SR)) * np.exp(-t / (dur * 0.38))
    punch = _sweep_filter(_colored(n, rng, 2.0), np.array([900, 250, 120]), 0.9, 'lp') * np.exp(-t / 0.035)
    click = _svf(_colored(n, rng, 0.0) * np.exp(-t / 0.0008), 3000, 0.7, 'hp')
    mono = sub + punch / (np.abs(punch).max() + 1e-9) * 0.45 + click / (np.abs(click).max() + 1e-9) * 0.2
    st = _pan(mono.astype(np.float32), 0.0)
    return _finish(_trim_tail(_verb(st, 0.1, 0.35, 0.3, 4000, seed)), peak, 0.5)


def impact(dur=1.4, peak=0.85, seed=0):
    """Cinematic boom: deep thump + noise boom sweeping down + long dark hall."""
    rng = _rng(seed); n = int(dur * SR); t = np.arange(n) / SR
    hit = thump(80, 34, dur, 1.0, seed)[:n]
    if len(hit) < n: hit = np.pad(hit, ((0, n - len(hit)), (0, 0)))
    boomL = _sweep_filter(_colored(n, rng, 1.6), np.geomspace(2200, 140, 40), 0.9, 'lp'); boomR = _sweep_filter(_colored(n, rng, 1.6), np.geomspace(2200, 140, 40), 0.9, 'lp')
    env = np.exp(-t / 0.35) * (1 - np.exp(-t / 0.004))
    boom = np.stack([boomL, boomR], 1) * env[:, None] * 0.5
    st = np.tanh((hit + boom) * 1.1)
    return _finish(_trim_tail(_verb(st, 0.32, 1.8, 1.5, 3500, seed), -66), peak, 0.5, 40)


# ---------- more building blocks: modal synthesis, causal resonators, stereo helpers ----------
def _nz(x):
    """Normalise a layer to peak 1 (layers are balanced by their mix weights, not by accident)."""
    m = np.abs(x).max(); return x / m if m > 0 else x


def _curve(points, n=64):
    """Cutoff curve over the sound from (normalised time, Hz) breakpoints, interpolated in log-frequency."""
    xs, ys = zip(*points)
    return np.exp(np.interp(np.linspace(0, 1, n), xs, np.log(ys)))


def _causal(x, fc, q, kind='bp', gains=None, tail=0.25):
    """Causal resonant 2-pole filter (bank) applied in the frequency domain with the analog prototype's complex
    response: it rings AFTER a transient like a real resonator (no pre-echo) and is fast at any length.
    fc / q / gains: scalars or equal-length sequences (the bank is summed). Returns len(x) + tail samples."""
    fc = np.atleast_1d(np.asarray(fc, np.float64)); q = np.broadcast_to(np.asarray(q, np.float64), fc.shape)
    gains = np.ones_like(fc) if gains is None else np.broadcast_to(np.asarray(gains, np.float64), fc.shape)
    n = len(x) + int(tail * SR); nf = 1 << max(10, (n + 2048 - 1).bit_length())
    f = np.fft.rfftfreq(nf, 1 / SR); X = np.fft.rfft(x, nf); H = np.zeros(len(f), np.complex128)
    for c, qq, g in zip(fc, q, gains):
        s = 1j * f / c; den = s * s + s / qq + 1
        H += g * ((s / qq) / den if kind == 'bp' else 1 / den if kind == 'lp' else s * s / den)
    return np.fft.irfft(X * H, nf)[:n].astype(np.float32)


def _modes(n, freqs, taus, amps):
    """Impulse response of damped resonant modes (modal synthesis: keycaps, plastic, metal, glass)."""
    t = (np.arange(n, dtype=np.float32) / SR)[:, None]
    f = np.asarray(freqs, np.float32)[None]; ok = (f < SR * 0.45).astype(np.float32)
    return (np.asarray(amps, np.float32)[None] * ok * np.sin(2 * np.pi * f * t) * np.exp(-t / np.asarray(taus, np.float32)[None])).sum(1).astype(np.float32)


def _strike(rng, n, freqs, taus, amps, exc_ms=0.6, color=0.2):
    """A short noise excitation through a set of modes: one physical 'hit' of a small object."""
    m = int(0.004 * SR); exc = _colored(m, rng, color) * np.exp(-np.arange(m) / (exc_ms * SR / 1000))
    return np.convolve(exc, _modes(n, freqs, taus, amps))[:n].astype(np.float32)


def _add(dst, src, i, gain=1.0, pan=0.0):
    """Mix mono (equal-power panned) or stereo `src` into stereo `dst` from sample i."""
    if src.ndim == 1: src = _pan(src.astype(np.float32), pan)
    i = int(i); m = min(len(src), len(dst) - i)
    if m > 0 and i >= 0: dst[i:i + m] += src[:m] * gain


def _panc(x, p, x2=None, width=0.0):
    """Mono -> stereo with a pan CURVE p[n] (equal power); `x2` (decorrelated twin) adds width."""
    l = np.cos((p + 1) * math.pi / 4); r = np.sin((p + 1) * math.pi / 4)
    if x2 is not None and width > 0:
        a = x * (1 - width * 0.5); s = x2 * width * 0.5
        return (np.stack([(a + s) * l, (a - s) * r], 1) * math.sqrt(2)).astype(np.float32)
    return (np.stack([x * l, x * r], 1) * math.sqrt(2)).astype(np.float32)


def _air(n, rng, curve, q=1.2, slope=1.0, kind='bp'):
    """Two decorrelated swept-filtered noises -> (mid, side): the airy layer of every whoosh, wide on headphones,
    still whole on a mono phone speaker."""
    a = _sweep_filter(_colored(n, rng, slope), curve, q, kind); b = _sweep_filter(_colored(n, rng, slope), curve, q, kind)
    return (a + b) * 0.5, (a - b) * 0.5


def _saw(freq, t, nh=30):
    """Band-limited sawtooth (a few dozen harmonics) at a fixed frequency."""
    ph = 2 * np.pi * freq * t; out = np.zeros(len(t), np.float32)
    for k in range(1, nh + 1):
        if k * freq > SR * 0.42: break
        out += (np.sin(k * ph) / k).astype(np.float32)
    return out


# ---------- transition sounds (zoom family) ----------
def zoom_in(dur=0.6, peak_at=0.78, f0=280, f1=5200, peak=0.6, seed=0):
    """Rush INTO the cut: air accelerating up the spectrum with flutter and a rising suction tone, landing on a soft
    low thump + click exactly at the cut (peak_at of the sound); short room."""
    rng = _rng(seed); n = int(dur * SR); t = np.arange(n) / SR; p = peak_at * dur
    u = np.clip(t / p, 0, 1); a = np.maximum(t - p, 0); on = (t >= p).astype(np.float32)
    env = np.where(t < p, u ** 2.6, np.exp(-a / 0.05))
    r = f1 / f0
    mid, side = _air(n, rng, _curve([(0, f0), (peak_at * 0.5, f0 * r ** 0.25), (peak_at * 0.85, f0 * r ** 0.7), (peak_at, f1), (1, f1 * 0.55)]), 1.25)
    k = 1 / (np.abs(mid * env).max() + 1e-9)
    flut = 1 - 0.25 * u * (0.5 + 0.5 * np.sin(2 * np.pi * np.cumsum(8 + 22 * u ** 2) / SR))   # air tearing past, faster and faster
    tone = np.tanh(1.6 * np.sin(2 * np.pi * np.cumsum(85 * 4.5 ** (u ** 1.7)) / SR)) * u ** 3 * np.where(t < p, 1, np.exp(-a / 0.02))
    thump = np.sin(2 * np.pi * np.cumsum((46 + 64 * np.exp(-a / 0.03)) * on) / SR) * np.exp(-a / 0.1) * on
    click = _causal(_colored(n, rng, 0.0) * np.exp(-a / 0.0007) * on, 4500, 0.8, 'hp', tail=0)[:n]
    body = _nz(tone) * 0.2 + _nz(thump) * 0.55 + _nz(click) * 0.22
    st = _pan((mid * env * flut * k * 0.85 + body).astype(np.float32), 0.0, None, 0.65, rng, (side * env * flut * k).astype(np.float32))
    return _finish(_trim_tail(_verb(np.tanh(st * 1.15), 0.16, 0.5, 0.4, 8000, seed)), peak, 3)


def zoom_out(dur=0.75, f0=4800, f1=260, peak=0.55, seed=0):
    """Pull AWAY from the cut: a soft puff on the cut, then air sliding down the spectrum and a falling tone that
    recede into a growing room (the dry sound fades faster than its reverb: distance)."""
    rng = _rng(seed); n = int(dur * SR); t = np.arange(n) / SR; u = t / dur
    att = np.clip(t / 0.02, 0, 1) ** 2
    env = att * (1 - u) ** 1.4 * np.exp(-u * 1.2)
    r = f1 / f0
    mid, side = _air(n, rng, _curve([(0, f0), (0.15, f0 * r ** 0.35), (0.5, f0 * r ** 0.8), (1, f1)]), 1.1)
    k = 1 / (np.abs(mid * env).max() + 1e-9)
    tone = np.sin(2 * np.pi * np.cumsum(620 * (110 / 620) ** (u ** 0.7)) / SR) * env ** 1.3
    puff = _sweep_filter(_colored(n, rng, 2.0), np.array([1400, 300]), 0.8, 'lp') * np.exp(-t / 0.03) * att
    mono = mid * env * k * 0.8 + _nz(tone) * 0.16 + _nz(puff) * 0.35
    st = _pan(mono.astype(np.float32), 0.0, None, 0.8, rng, (side * env * k * 0.8).astype(np.float32))
    return _finish(_trim_tail(_verb(np.tanh(st * 1.05), 0.3, 0.9, 0.75, 6500, seed)), peak, 2, 30)


def zoom_through(dur=0.85, pass_at=0.62, peak=0.62, seed=0):
    """Fly THROUGH the frame: an approaching rush whose pitch and brightness drop as it passes (Doppler), swung
    across the stereo field, with a sub boom and an air rip on the pass (the cut)."""
    rng = _rng(seed); n = int(dur * SR); t = np.arange(n) / SR; p = pass_at * dur; d = t - p
    a = np.maximum(d, 0); on = (d >= 0).astype(np.float32)
    env = np.where(d < 0, np.clip(t / p, 0, 1) ** 2.2, np.exp(-a / 0.11))
    dop = 2 ** (-0.75 * np.tanh(d / 0.045))                         # ~1.7x pitch before the pass, ~0.6x after
    mid, side = _air(n, rng, _curve([(0, 350), (pass_at * 0.6, 1400), (pass_at, 4800), (min(1.0, pass_at + 0.08), 2000), (1, 900)]), 1.15)
    k = 1 / (np.abs(mid * env).max() + 1e-9)
    ph = 2 * np.pi * np.cumsum(240 * dop) / SR
    tone = (np.sin(ph) + 0.3 * np.sin(2 * ph) + 0.12 * np.sin(3 * ph)) * env
    boom = np.tanh(2.0 * np.sin(2 * np.pi * np.cumsum((36 + 26 * np.exp(-a / 0.06)) * on) / SR)) * np.exp(-a / 0.2) * (1 - np.exp(-a / 0.004)) * on
    rip = _causal(_colored(n, rng, 0.3) * np.exp(-a / 0.012) * on, 3500, 0.7, 'hp', tail=0)[:n]
    moving = (mid * env * k * 0.8 + _nz(tone) * 0.14 + _nz(rip) * 0.22).astype(np.float32)
    st = _panc(moving, 0.75 * np.tanh(d / 0.07), (side * env * k).astype(np.float32), 0.6) + _pan((_nz(boom) * 0.6).astype(np.float32), 0.0)
    return _finish(_trim_tail(_verb(np.tanh(st * 1.1), 0.2, 0.7, 0.55, 7000, seed)), peak, 3)


def crash_zoom(dur=1.2, rush=0.16, peak=0.85, seed=0):
    """Crash zoom: a fast rising rush slamming into a punchy hit on the cut - saturated pitched kick, snare-like
    crack, dark noise boom and a short hall."""
    rng = _rng(seed); n = int(dur * SR); t = np.arange(n) / SR; d = t - rush; a = np.maximum(d, 0); on = (d >= 0).astype(np.float32)
    pre = np.where(d < 0, np.clip(t / rush, 0, 1) ** 2.2, np.exp(-a / 0.015)); r = rush / dur
    mid, side = _air(n, rng, _curve([(0, 700), (r, 7500), (1, 3000)]), 1.3); k = 1 / (np.abs(mid * pre).max() + 1e-9)
    kick = np.tanh(2.6 * np.sin(2 * np.pi * np.cumsum((44 + 140 * np.exp(-a / 0.022)) * on) / SR)) * np.exp(-a / 0.24) * on
    crack = _causal(_colored(n, rng, 0.4) * np.exp(-a / 0.05) * on, [1900, 3400], [1.2, 1.6], 'bp', gains=[1, 0.7], tail=0)[:n]
    snare = np.sin(2 * np.pi * 190 * a) * np.exp(-a / 0.045) * on
    bc = _curve([(0, 2000), (r, 2000), (1, 110)])
    boom = np.stack([_sweep_filter(_colored(n, rng, 1.7), bc, 0.8, 'lp'), _sweep_filter(_colored(n, rng, 1.7), bc, 0.8, 'lp')], 1)
    benv = np.exp(-a / 0.38) * (1 - np.exp(-a / 0.003)) * on
    boom = boom * benv[:, None]; boom *= 0.35 / (np.abs(boom).max() + 1e-9)
    hit = (_nz(kick) * 0.75 + _nz(crack) * 0.4 + _nz(snare) * 0.18).astype(np.float32)
    st = _pan((mid * pre * k * 0.55).astype(np.float32), 0.0, None, 0.7, rng, (side * pre * k * 0.55).astype(np.float32)) + _pan(hit, 0.0) + boom
    return _finish(_trim_tail(_verb(np.tanh(st * 1.15), 0.28, 1.4, 1.0, 4500, seed), -66), peak, 2, 40)


def spin_zoom(dur=0.7, peak_at=0.75, peak=0.55, seed=0):
    """Spin zoom: a rising whoosh circling the listener faster and faster (auto-pan + jet flanger), landing on the
    cut with a small thump."""
    rng = _rng(seed); n = int(dur * SR); t = np.arange(n) / SR; p = peak_at * dur
    u = np.clip(t / p, 0, 1); a = np.maximum(t - p, 0); on = (t >= p).astype(np.float32)
    env = np.where(t < p, u ** 2.2, np.exp(-a / 0.06))
    mid, side = _air(n, rng, _curve([(0, 300), (peak_at, 4200), (1, 2000)]), 1.2); k = 1 / (np.abs(mid * env).max() + 1e-9)
    air = mid * env * k
    dl = (0.0006 + 0.0028 * (0.5 + 0.5 * np.sin(2 * np.pi * 1.3 * t))) * SR             # 0.6-3.4 ms sweeping delay
    jet = air + 0.7 * np.interp(np.arange(n) - dl, np.arange(n), air, left=0.0)
    rot = np.cumsum(2.5 + 10 * u ** 1.5) / SR
    pan = 0.85 * np.sin(2 * np.pi * rot) * np.where(t < p, 1, np.exp(-a / 0.08))
    tone = np.sin(2 * np.pi * np.cumsum(180 * 4 ** (u ** 1.6) * (1 + 0.03 * np.sin(2 * np.pi * rot))) / SR) * u ** 2.5 * np.where(t < p, 1, np.exp(-a / 0.03))
    thump = np.sin(2 * np.pi * np.cumsum((50 + 60 * np.exp(-a / 0.03)) * on) / SR) * np.exp(-a / 0.09) * on
    st = _panc((_nz(jet) * 0.8 + _nz(tone) * 0.15).astype(np.float32), pan, (side * env * k).astype(np.float32), 0.5) + _pan((_nz(thump) * 0.45).astype(np.float32), 0.0)
    return _finish(_trim_tail(_verb(np.tanh(st * 1.1), 0.18, 0.6, 0.45, 7500, seed)), peak, 3)


def _swoosh(dur, f0, f1, peak_at, peak, seed):
    """Tonal UI swoosh: a gliding two-voice tone (chorused left/right) inside an airy noise band that follows it."""
    rng = _rng(seed); n = int(dur * SR); t = np.arange(n) / SR; u = t / dur
    env = np.sin(np.pi * u ** (math.log(0.5) / math.log(peak_at))) ** 2              # bell that peaks at peak_at
    ft = f0 * (f1 / f0) ** (u ** 0.85)
    tone = np.zeros((n, 2), np.float32)
    for ch, cents in ((0, -7), (1, 7)):
        ph = 2 * np.pi * np.cumsum(ft * 2 ** (cents / 1200)) / SR
        tone[:, ch] = (np.sin(ph) + 0.18 * np.sin(2 * ph) + 0.05 * np.sin(3 * ph)) * env
    mid, side = _air(n, rng, np.clip(ft[::max(1, n // 64)] * 3, 200, 16000), 1.4)
    air = _pan((mid * env).astype(np.float32), 0.0, None, 0.7, rng, (side * env).astype(np.float32))
    st = _nz(tone) * 0.35 + _nz(air) * 0.65
    return _finish(_trim_tail(_verb(np.tanh(st * 1.1), 0.2, 0.5, 0.4, 8500, seed)), peak, 2)


def swoosh_up(dur=0.38, f0=260, f1=1500, peak=0.45, seed=0):
    """Rising tonal swoosh (something flies up / appears)."""
    return _swoosh(dur, f0, f1, 0.62, peak, seed)


def swoosh_down(dur=0.38, f0=1500, f1=220, peak=0.45, seed=0):
    """Falling tonal swoosh (something drops / leaves)."""
    return _swoosh(dur, f0, f1, 0.3, peak, seed)


def sub_drop(dur=1.5, f0=78, f1=29, peak=0.8, seed=0):
    """Sub drop (808-style boom): a sine falling from f0 to f1 with a long decay, 2nd/3rd-harmonic layer and soft
    saturation so it still reads on phone speakers, a tight knock on the attack. Mono: the sub stays centred."""
    t = np.arange(int(dur * SR)) / SR
    ph = 2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t / 0.3)) / SR
    amp = (1 - np.exp(-t / 0.003)) * np.exp(-t / (dur * 0.42))
    harm = (0.28 * np.sin(2 * ph) + 0.1 * np.sin(3 * ph)) * np.exp(-t / 0.5)
    knock = np.sin(2 * np.pi * np.cumsum(120 + 200 * np.exp(-t / 0.008)) / SR) * np.exp(-t / 0.02) * 0.35
    mono = np.tanh(1.6 * ((np.sin(ph) + harm) * amp + knock)) / np.tanh(1.6)
    return _finish(_pan(mono.astype(np.float32), 0.0), peak, 1, 80)


def reverse_cymbal(dur=1.6, peak=0.5, seed=0):
    """Reverse cymbal riser: a synthesized crash (noise bands with their own decays + dozens of inharmonic metallic
    partials, stereo) played backwards - it swells and ends on the crash's attack exactly at the cut (dur)."""
    rng = _rng(seed); n = int((dur + 0.25) * SR); t = np.arange(n) / SR
    nf = 1 << (n - 1).bit_length(); f = np.fft.rfftfreq(nf, 1 / SR); common = _colored(n, rng, 0.3)
    st = np.zeros((n, 2), np.float32)
    for ch in range(2):
        S = np.fft.rfft(0.6 * common + 0.8 * _colored(n, rng, 0.3), nf)
        for lo, hi, tau, g in ((350, 1500, 0.4, 0.25), (1500, 4000, 0.75, 0.55), (4000, 8500, 1.0, 0.85), (8500, 16000, 0.8, 0.6)):
            mask = np.clip(np.minimum((f - lo * 0.8) / (lo * 0.2), (hi * 1.2 - f) / (hi * 0.2)), 0, 1)
            b = np.fft.irfft(S * mask, nf)[:n]; st[:, ch] += (g * b / (np.sqrt((b * b).mean()) + 1e-9) * np.exp(-t / tau)).astype(np.float32)
        fp = np.exp(rng.uniform(np.log(2500), np.log(12000), 60)); amps = rng.uniform(0.2, 1, 60); taus = rng.uniform(0.4, 1.3, 60); phs = rng.uniform(0, 6.28, 60)
        ring = np.zeros(n, np.float32)
        for j in range(0, 60, 10):
            ring += (amps[None, j:j + 10] * np.sin(2 * np.pi * fp[None, j:j + 10] * t[:, None] + phs[None, j:j + 10]) * np.exp(-t[:, None] / taus[None, j:j + 10])).sum(1).astype(np.float32)
        st[:, ch] += 0.5 * ring / (np.abs(ring).max() + 1e-9) * np.abs(st[:, ch]).max()
    st *= (1 - np.exp(-t / 0.001))[:, None]
    st[:int(0.015 * SR)] *= (1 + 1.5 * np.exp(-t[:int(0.015 * SR)] / 0.004))[:, None]        # the stick's attack
    rev = st[::-1][-int(dur * SR):].copy()
    rev *= (np.linspace(0, 1, len(rev)) ** 1.2)[:, None]
    return _finish(rev, peak, 40, 3)


# ---------- foley / UI sounds ----------
def _key(rng, pitch=1.0, space=False, up=False):
    """One mechanical key stroke: plastic keycap modes over a short 'thock' body (key-up: higher, lighter)."""
    n = int(0.07 * SR); j = 1 + rng.normal(0, 0.03, 5)
    if up: fr, ta, am = np.array([2300, 3700, 5200, 7400, 9800]) * pitch * j, [.006, .004, .003, .002, .0015], [.5, .7, .5, .35, .2]
    else: fr, ta, am = np.array([1500, 2700, 4100, 5900, 8300]) * pitch * j, [.012, .008, .005, .0035, .0025], [1, .7, .45, .3, .18]
    fr = list(fr) + [260 * pitch * (0.8 if space else 1), 610 * pitch]
    ta = list(ta) + [0.035 if space else 0.02, 0.008]; am = list(am) + [(0.15 if up else 0.9) * (1.4 if space else 1), 0.35]
    y = _strike(rng, n, fr, ta, am)
    if space:                                                       # stabiliser rattle: a second, weaker strike
        d = int(0.009 * SR); y[d:] += 0.35 * _strike(rng, n - d, fr, ta, am)
    return y


def typing(dur=1.0, rate=11.0, peak=0.45, seed=0):
    """Mechanical keyboard typing: an irregular human rhythm, every key slightly different in pitch and force,
    key-down and key-up strokes, the odd space bar, spread a little across the stereo field, desk-sized room."""
    rng = _rng(seed); out = np.zeros((int((dur + 0.15) * SR), 2), np.float32); t = 0.003
    while t < dur - 0.05:
        space = rng.random() < 0.09; g = 10 ** (rng.normal(0, 1.8) / 20) * (1.15 if space else 1)
        pitch = 2 ** rng.normal(0, 0.07) * (0.85 if space else 1); pan = float(np.clip(rng.normal(0, 0.2), -0.5, 0.5))
        _add(out, _key(rng, pitch, space), t * SR, g, pan)
        _add(out, _key(rng, pitch, up=True), (t + rng.uniform(0.05, 0.095)) * SR, g * 0.4, pan)
        t += rng.gamma(5.0, 1 / (rate * 5.0)) + (rng.uniform(0.1, 0.22) if rng.random() < 0.07 else 0)
    return _finish(_trim_tail(_verb(out, 0.1, 0.25, 0.18, 9000, seed)), peak, 0.2)


def click(peak=0.5, seed=0):
    """Mouse click: a crisp press and a softer release ~80 ms later - small plastic modes over a tiny body."""
    rng = _rng(seed); n = int(0.2 * SR); y = np.zeros(n, np.float32)
    for t0, g, sh in ((0.002, 1.0, 1.0), (0.002 + rng.uniform(0.07, 0.095), 0.55, 1.07)):
        j = 1 + rng.normal(0, 0.02, 5); m = int(0.05 * SR)
        s = _strike(rng, m, list(np.array([2400, 3900, 5600, 8200, 11000]) * sh * j) + [950 * sh, 190],
                    [.006, .0045, .003, .002, .0012, .009, .006], [.8, 1, .6, .4, .2, .45, .3], 0.4, 0.1)
        i = int(t0 * SR); y[i:i + m] += s[:n - i] * g
    return _finish(_trim_tail(_verb(_pan(y, 0.0), 0.08, 0.2, 0.15, 10000, seed)), peak, 0.2)


NOTIFY_MOTIFS = ((0, 7), (0, 4, 7), (7, 12), (0, 5))


def notify(f=1046.5, motif=-1, gap=0.11, peak=0.32, seed=0):
    """Modern notification chime: two or three soft mallet notes (fundamental + octave + a bright 4x partial that
    dies fast), alternating slightly left/right, in a small glossy hall. motif: NOTIFY_MOTIFS index (-1 = by seed)."""
    rng = _rng(seed); notes = NOTIFY_MOTIFS[int(seed if motif < 0 else motif) % len(NOTIFY_MOTIFS)]
    n = int((gap * (len(notes) - 1) + 0.9) * SR); st = np.zeros((n, 2), np.float32)
    for k, semi in enumerate(notes):
        fk = f * 2 ** (semi / 12); i = int(k * gap * SR); t = np.arange(n - i) / SR; att = 1 - np.exp(-t / 0.0015)
        side = 0.12 * (-1) ** k
        for ch, det, w in ((0, -0.0004, 1 + side), (1, 0.0004, 1 - side)):
            ff = fk * (1 + det)
            st[i:, ch] += (w * att * (np.sin(2 * np.pi * ff * t) * np.exp(-t / 0.42) + 0.22 * np.sin(2 * np.pi * 2 * ff * t) * np.exp(-t / 0.18)
                                      + 0.12 * np.sin(2 * np.pi * 3.99 * ff * t) * np.exp(-t / 0.04))).astype(np.float32)
        m = int(0.003 * SR); mallet = _causal(_colored(m, rng, 0.0) * np.exp(-np.arange(m) / 30), 5000, 0.7, 'hp', tail=0.002)
        _add(st, mallet * 0.05, i)
    return _finish(_trim_tail(_verb(st, 0.26, 1.0, 0.8, 8000, seed)), peak, 1.5)


def shutter(peak=0.6, seed=0):
    """Camera shutter: mirror-up click and curtain/mirror-down clack ~60 ms apart - metallic modes over a short
    mechanical body, a whisper of movement between, tight room."""
    rng = _rng(seed); n = int(0.32 * SR); y = np.zeros(n, np.float32); gap = rng.uniform(0.055, 0.075); m = int(0.08 * SR)
    for t0, g, sh, body in ((0.002, 0.8, 1.0, 0.6), (0.002 + gap, 1.0, 0.93, 1.0)):
        j = 1 + rng.normal(0, 0.015, 5)
        s = _strike(rng, m, list(np.array([3100, 4700, 6900, 9400, 12100]) * sh * j) + [210 * sh, 520 * sh],
                    [.02, .014, .01, .007, .005, .025, .012], [.6, .8, .5, .35, .2, .7 * body, .4 * body], 0.8, 0.0)
        i = int(t0 * SR); y[i:i + m] += s * g
    k = int(gap * SR); mv = _causal(_colored(k, rng, 0.5), 3800, 1.0, 'bp', tail=0)[:k] * np.sin(np.linspace(0, np.pi, k))
    y[int(0.004 * SR):int(0.004 * SR) + k] += _nz(mv) * 0.08 * np.abs(y).max()
    return _finish(_trim_tail(_verb(_pan(y, 0.0), 0.1, 0.3, 0.2, 9000, seed)), peak, 0.2)


def paper(dur=0.5, peak=0.45, seed=0):
    """Paper / page: a soft sliding swish with crinkle (sparse random crackles through paper resonances) and a low
    flap where the page lands, slightly wide."""
    rng = _rng(seed); n = int(dur * SR); t = np.arange(n) / SR; env = _env_asr(n, 0.35, 1.5, 1.8)
    mid, side = _air(n, rng, _curve([(0, 1500), (0.4, 4500), (1, 2500)]), 0.9); k = 1 / (np.abs(mid * env).max() + 1e-9)
    crk = np.zeros((n, 2), np.float32)
    for ch in range(2):
        hits = rng.random(n) < 140 * env / SR; imp = np.zeros(n, np.float32)
        imp[hits] = rng.exponential(1.0, int(hits.sum())) * rng.choice([-1.0, 1.0], int(hits.sum()))
        crk[:, ch] = _causal(imp, [2600, 4300, 6800], [2.5, 3.0, 3.5], 'bp', gains=[1, .8, .6], tail=0)[:n]
    crk = _nz(crk) * np.sqrt(env)[:, None]
    land = 0.82 * dur; a = np.maximum(t - land, 0); on = (t >= land).astype(np.float32)
    flap = _sweep_filter(_colored(n, rng, 2.0), np.array([700, 300]), 0.8, 'lp') * np.exp(-a / 0.03) * on
    st = _pan((mid * env * k * 0.5).astype(np.float32), 0.0, None, 0.7, rng, (side * env * k * 0.5).astype(np.float32)) + crk * 0.55 + _pan((_nz(flap) * 0.3).astype(np.float32), 0.0)
    return _finish(_trim_tail(_verb(st, 0.12, 0.3, 0.22, 9000, seed)), peak, 2)


def glitch(dur=0.45, peak=0.5, seed=0):
    """Digital glitch / stutter: a short FM-tone + noise source chopped into slices that retrigger, jump in pitch,
    drop out or get sample-rate-crushed; every slice cleanly windowed and thrown somewhere in the stereo field."""
    rng = _rng(seed); m = int(0.16 * SR); tt = np.arange(m) / SR; fc = float(rng.choice([330, 440, 587, 784]))
    src = 0.6 * np.sin(2 * np.pi * fc * tt + 2.5 * np.exp(-tt / 0.05) * np.sin(2 * np.pi * fc * 1.41 * tt))
    src = (_nz(src + 0.8 * _nz(_sweep_filter(_colored(m, rng, 0.6), np.array([2500, 900]), 1.5)))).astype(np.float32)
    n = int(dur * SR); out = np.zeros((n + SR // 10, 2), np.float32); t = 0.0
    while t < dur - 0.015:
        L = int(float(rng.choice([0.015, 0.025, 0.035, 0.05])) * SR); mode = int(rng.choice(4, p=[.42, .25, .13, .2]))
        o = int(rng.integers(0, m - L)); s = src[o:o + L].copy(); reps = 1
        if mode == 0: reps = int(rng.integers(2, 5))                                         # stutter
        elif mode == 1:                                                                      # pitch jump
            r = 2 ** (float(rng.choice([-12, -7, 5, 7, 12])) / 12); s = np.interp(np.arange(0, L - 1, r), np.arange(L), s).astype(np.float32)
        elif mode == 2: t += L * 0.6 / SR; continue                                          # dropout
        else: c = int(rng.integers(2, 5)); s = np.repeat(s[::c], c)[:L]                      # sample-rate crush
        e = max(1, min(int(0.0015 * SR), len(s) // 4)); w = np.ones(len(s), np.float32)
        w[:e] = np.sin(np.linspace(0, np.pi / 2, e)) ** 2; w[-e:] = w[:e][::-1]; s = s * w
        pan, g = float(rng.uniform(-0.6, 0.6)), float(rng.uniform(0.6, 1.0))
        for _ in range(reps):
            _add(out, s, t * SR, g, pan); t += len(s) / SR
        t += float(rng.choice([0, 0, 0.008]))
    return _finish(out, peak, 0.5, 5)


def tape_stop(dur=0.8, f=110, peak=0.55, seed=0):
    """Tape stop: a short music-like loop (minor chord over a sub, 8th-note pulse) slowing to a halt - pitch and
    brightness fall together, like a deck losing power."""
    rng = _rng(seed); m = int((dur + 0.2) * SR); tt = np.arange(m) / SR
    chord = sum(_saw(f * 2 ** (s / 12) * (1 + d), tt + rng.uniform(0, 0.01)) for s, d in ((0, -0.003), (7, 0.002), (12, 0.004), (15, -0.002)))
    chord = _sweep_filter(chord.astype(np.float32), np.array([2600, 2600]), 0.7, 'lp')
    pulse = 0.6 + 0.4 * (0.5 + 0.5 * np.cos(2 * np.pi * 4 * tt)) ** 2
    src = _nz(chord) * pulse * 0.7 + np.sin(2 * np.pi * f / 2 * tt) * 0.45
    n = int(dur * SR); v = (1 - np.arange(n) / n) ** 1.6
    y = np.interp(np.cumsum(v) - v[0], np.arange(m), src).astype(np.float32)
    y = _sweep_filter(y, 9000 * v[::max(1, n // 48)] ** 1.5 + 150, 0.7, 'lp') * v ** 0.35
    return _finish(_haas(_pan(y.astype(np.float32), 0.0), 0.5), peak, 10, 20)


SOUNDS = {'whoosh': whoosh, 'swish': swish, 'sweep': sweep, 'riser': riser, 'pop': pop, 'bubble': bubble,
          'tick': tick, 'ding': ding, 'thump': thump, 'impact': impact,
          'zoom_in': zoom_in, 'zoom_out': zoom_out, 'zoom_through': zoom_through, 'crash_zoom': crash_zoom, 'spin_zoom': spin_zoom,
          'swoosh_up': swoosh_up, 'swoosh_down': swoosh_down, 'sub_drop': sub_drop, 'reverse_cymbal': reverse_cymbal,
          'typing': typing, 'click': click, 'notify': notify, 'shutter': shutter, 'paper': paper, 'glitch': glitch, 'tape_stop': tape_stop}


@functools.lru_cache(maxsize=None)
def _defaults(name):
    import inspect
    return {k: p.default for k, p in inspect.signature(SOUNDS[name]).parameters.items() if p.default is not inspect.Parameter.empty}


# where each sound's key moment is (the cut, the hit, the pass), seconds from its start; hits not listed = their onset
MOMENT = {'whoosh': lambda d: d['dur'] * d['rise'], 'swish': lambda d: d['dur'] * 0.4, 'sweep': lambda d: d['dur'] * 0.4,
          'riser': lambda d: d['dur'], 'zoom_in': lambda d: d['dur'] * d['peak_at'], 'zoom_out': lambda d: 0.012,
          'zoom_through': lambda d: d['dur'] * d['pass_at'], 'crash_zoom': lambda d: d['rush'], 'spin_zoom': lambda d: d['dur'] * d['peak_at'],
          'swoosh_up': lambda d: d['dur'] * 0.62, 'swoosh_down': lambda d: d['dur'] * 0.3, 'reverse_cymbal': lambda d: d['dur']}
SWELLS = {k: (lambda kw, k=k: moment(k, kw)) for k in MOMENT}      # sample packs align these on their loudest point


def moment(name, kw=None):
    """Seconds from the start of sound `name` (with params kw) to its key moment (0 for plain hits)."""
    return float(MOMENT[name]({**_defaults(name), **(kw or {})})) if name in MOMENT else 0.0


def _on(t, name, kw=None, g=0.0):
    """An event whose key moment (peak of a swell, the pass, the hit) lands exactly at time t."""
    kw = kw or {}; return (t - moment(name, kw), name, kw, g)


def _vary(name, kw, seed):
    """A seeded variation so repeats never sound identical: pitch within +-0.6 semitone, length within +-6 %.
    Seed 0 is the canonical sound."""
    if not seed or name not in SOUNDS: return dict(kw)
    d = _defaults(name); r = np.random.default_rng(zlib.crc32(name.encode()) + 97 * int(seed)); out = dict(kw)
    p = 2 ** (r.uniform(-0.6, 0.6) / 12)
    for k in ('f', 'f0', 'f1'):
        if k in d: out[k] = round(float(out.get(k, d[k])) * p, 2)
    if 'dur' in d: out['dur'] = round(float(out.get('dur', d['dur'])) * (1 + r.uniform(-0.06, 0.06)), 4)
    return out


@functools.lru_cache(maxsize=256)
def _synth(name, items):
    return SOUNDS[name](**dict(items))


# ---------- placement ----------
def events(plan):
    """[(time_s, sound_name, kwargs, gain_db)] for a plan's effects - where each animation actually happens.
    Swell sounds (whoosh/swish/sweep/riser/zoom_*) are placed so their key moment lands on the cut or slide-in
    (use `_on(t, sound, kw, gain)` for that). Per clip: "sfx": "off" = silent, "sfx": "<sound name>" = that sound
    instead of the automatic one (at `at`, else the clip start), "sfx_gain": dB on this clip's sounds.

    PER-EFFECT MAPPINGS: one `elif n == '<effect>'` branch per effect in the chain below (any lane, incl. new
    transitions and camera moves); keep each branch to a line or two."""
    ev = []; pend = [0, 0.0]                                               # [first event of the last clip, its sfx_gain]
    def at(e): return float(e.get('at', (float(e['start']) + float(e['end'])) / 2))
    def settle():                                                           # apply the previous clip's sfx_gain
        if pend[1]: ev[pend[0]:] = [(a, b, c, g + pend[1]) for a, b, c, g in ev[pend[0]:]]
        pend[0], pend[1] = len(ev), 0.0
    for e in plan:
        settle()
        n, s, d = e['fx'], float(e['start']), float(e['end']) - float(e['start'])
        if e.get('sfx') in ('0', 'off', False): continue
        try: pend[1] = float(e.get('sfx_gain', 0) or 0)
        except (TypeError, ValueError): pend[1] = 0.0
        own = str(e.get('sfx', '')).strip().replace('-', '_')
        if own in SOUNDS:                                                   # the clip picks its own sound
            ev.append(_on(float(e['at']) if 'at' in e else s, own, {}, -6)); continue
        # ---- per-effect mappings ----
        if n == 'whip':
            pan = (-0.7, 0.7) if e.get('dir', 'left') in ('left', 'up') else (0.7, -0.7)
            ev.append((at(e) - 0.42 * 0.6, 'whoosh', {'pan': pan}, -3))
        elif n == 'zoom-in':                                                  # rush in, landing on the cut
            ev.append(_on(at(e), 'zoom_in', {}, -4))
        elif n == 'zoom-through':                                             # fly through: Doppler pass on the cut
            ev.append(_on(at(e), 'zoom_through', {}, -4))
        elif n == 'spin-zoom':                                                # circling rush into the cut
            ev.append(_on(at(e), 'spin_zoom', {}, -4))
        elif n == 'zoom-out':                                                 # pull away from the cut
            ev.append(_on(at(e), 'zoom_out', {}, -5))
        elif n == 'crash-zoom':                                               # rush slamming into a hit on the cut
            ev.append(_on(at(e), 'crash_zoom', {}, -4))
        elif n == 'zoom-blur':
            ev += [(at(e) - 0.3 * 0.4, 'swish', {'dur': 0.3, 'f0': 400, 'f1': 3500}, -5), (at(e), 'thump', {'dur': 0.35, 'f0': 120, 'f1': 60}, -12)]
        elif n == 'flash':
            ev += [(at(e) - 0.8, 'riser', {}, -6), (at(e), 'impact', {}, -5)]
        elif n == 'refs':
            ev.append((s, 'swish', {}, -6))
            k = len(str(e.get('labels', e.get('images', ''))).split('|')); st = float(e.get('stagger', 0.16))
            ev += [(s + 0.18 + st * j, 'pop', {'f0': 900 + 90 * j, 'seed': j}, -5) for j in range(k)]
        elif n == 'orbit':
            ev.append((s, 'whoosh', {'dur': 0.6, 'f0': 250, 'f1': 1800, 'pan': (-0.8, 0.8)}, -6))
        elif n == 'messages':
            k = len(str(e.get('text', '')).split('|')); gap = min(0.4, d * 0.75 / max(1, k))
            ev += [(s + 0.13 + j * gap, 'ding' if j == 0 else 'bubble', {'seed': j}, -9 if j == 0 else -6) for j in range(k)]
        elif n == 'split-headline':
            ev += [(s, 'sweep', {}, -6), (s + 0.42, 'tick', {}, -6)]
        elif n == 'spotlight':
            ev.append((s + 0.04, 'impact', {}, -4))
        elif n == 'todo':
            ev.append((s, 'pop', {}, -6))
            ev += [(float(t), 'tick', {'f': 2000, 'seed': j}, -3) for j, t in enumerate(str(e.get('ticks', '')).split('|')) if t]
        elif n == 'tap':
            ev += [(s, 'pop', {'f0': 800, 'f1': 400}, -8), (float(e.get('at', s + d * 0.45)), 'tick', {'f': 1600}, -2)]
        elif n == 'headline-box':
            ev.append((s, 'swish', {'dur': 0.28, 'f0': 900, 'f1': 5000}, -7))
        elif n == 'lean-in' and float(e.get('speed', 0.18)) < 1:
            ev.append((s, 'thump', {'dur': 0.3, 'f0': 140, 'f1': 70}, -14))
        elif n == 'reject-stamp':
            ev.append((s + 0.16, 'thump', {'dur': 0.45, 'f0': 160, 'f1': 55}, -4))
        elif n == 'kinetic':
            ev += [(float(t), 'thump', {'dur': 0.32, 'f0': 150, 'f1': 70, 'seed': j}, -9) for j, t in enumerate(str(e.get('times', s)).split('|')) if t]
        elif n in ('phone-fan', 'noise', 'carousel-spin', 'lineup', 'place-in-grid'):
            ev.append((s, 'whoosh', {'dur': 0.4, 'pan': (0, 0)}, -7))
        elif n == 'warp-zoom':                                                # lens-warp rush into the cut
            ev.append(_on(at(e), 'zoom_in', {}, -5))
        elif n == 'shake-cut':                                                # impact: the hit lands on the cut
            ev += [(at(e), 'impact', {}, -5), (at(e), 'sub_drop', {}, -10)]
        elif n == 'speed-ramp':                                               # the rush into the cut
            ev.append(_on(at(e), 'swoosh_up', {}, -6))
        elif n == 'film-burn':                                                # the burn swells into the cut
            ev.append(_on(at(e), 'reverse_cymbal', {}, -11))
        elif n == 'rgb-split':
            ev.append((at(e) - 0.05, 'glitch', {}, -9))
        elif n == 'blur-dissolve':                                            # a soft air pass, barely there
            ev.append(_on(at(e), 'whoosh', {'dur': 0.6, 'f0': 200, 'f1': 1400, 'pan': (0, 0)}, -15))
        elif n == 'punch-in':
            ev.append((s, 'thump', {'dur': 0.3, 'f0': 140, 'f1': 70}, -13))
        elif n == 'media' and e.get('scene_sounds'):                       # a scene's own events, mixed from the bank
            ev += scene_events(e)
    settle()
    return sorted(ev, key=lambda x: x[0])


BANK = 'bank'                     # event tuples (t, 'bank', {'event': ...}, gain_db): mixed by studio/sound/engine.py
BANK_KEYS = ('event', 'pan', 'dur', 'serie')


def _bank_kw(it):
    kw = {'event': str(it.get('event', '')).strip()}
    for k in ('pan', 'dur'):
        if it.get(k) is not None:
            try: kw[k] = float(it[k])
            except (TypeError, ValueError): pass
    if str(it.get('serie', '')).lower() in ('1', 'true', 'yes', '1.0'): kw['serie'] = 1
    return kw


def scene_events(e):
    """A media clip's `scene_sounds` (events of the scene it shows, times in the FILE: seconds of the rendered take)
    -> bank event tuples at edit time: start + (file time - in) / speed; events in trimmed parts are skipped."""
    items = e.get('scene_sounds')
    if isinstance(items, str):
        import json
        try: items = json.loads(items)
        except ValueError: return []
    if not isinstance(items, list): return []
    try:
        s, end = float(e['start']), float(e['end'])
        i0 = float(e.get('in', 0) or 0); sp = max(0.05, float(e.get('speed', 1) or 1))
    except (KeyError, TypeError, ValueError):
        return []
    out = []
    for it in items[:2000]:
        if not isinstance(it, dict) or not it.get('event'): continue
        try:
            t = s + (float(it.get('t', 0)) - i0) / sp; g = float(it.get('gain_db', 0) or 0)
        except (TypeError, ValueError):
            continue
        if not (s - 1e-6 <= t < end): continue
        kw = _bank_kw(it)
        if 'dur' in kw: kw['dur'] = round(kw['dur'] / sp, 4)
        out.append((round(t, 6), BANK, kw, g))
    return out


def _param(v, default):
    """Plan values are strings or numbers: coerce to the type of the synth's default (lists -> tuples, hashable)."""
    if isinstance(default, (int, float)) and not isinstance(default, bool): return float(v)
    if isinstance(v, list): return tuple(float(a) for a in v)
    return v


def placed(items):
    """Free sound placements (plan.audio.sounds): [{"t": 3.2, "sound": "shutter", "gain_db": -6,
    "align": "moment"|"start", ...synth params}] -> events. align "moment" (default) lands the sound's key moment
    (swell peak, pass, hit) on t; "start" starts it at t. Unknown sounds are skipped.
    {"t": 3.2, "event": "message_in", "gain_db"?, "pan"?, "dur"?} places a bank event (its peak on t)."""
    ev = []
    for it in items or []:
        if not isinstance(it, dict): continue
        if it.get('event') and not it.get('sound'):                         # a bank event: its peak lands on t
            try: ev.append((float(it.get('t', it.get('at', 0))), BANK, _bank_kw(it), float(it.get('gain_db', 0) or 0)))
            except (TypeError, ValueError): pass
            continue
        name = str(it.get('sound', '')).strip().replace('-', '_')
        if name not in SOUNDS: continue
        d = _defaults(name)
        try:
            kw = {k: _param(v, d[k]) for k, v in it.items() if k in d}
            if 'seed' in it: kw['seed'] = int(float(it['seed']))
            if 'vary' in it: kw['vary'] = str(it['vary'])
            t = float(it.get('t', it.get('at', 0)))
            if str(it.get('align', 'moment')) != 'start': t -= moment(name, {k: v for k, v in kw.items() if k in d})
            ev.append((t, name, kw, float(it.get('gain_db', -6))))
        except (TypeError, ValueError):
            continue
    return ev


# ---------- sample packs ----------
def _read_wav(path):
    with wave.open(str(path), 'rb') as w:
        ch, sw, sr, n = w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes(); raw = w.readframes(n)
    if sw == 3:
        b = np.frombuffer(raw, np.uint8).reshape(-1, 3); x = (b[:, 0].astype(np.int32) | (b[:, 1].astype(np.int32) << 8) | (b[:, 2].astype(np.int32) << 16))
        x = np.where(x >= 1 << 23, x - (1 << 24), x).astype(np.float32) / (1 << 23)
    else:
        x = np.frombuffer(raw, {1: np.uint8, 2: np.int16, 4: np.int32}[sw]).astype(np.float32)
        x = (x - 128) / 128 if sw == 1 else x / (32768 if sw == 2 else 2 ** 31)
    x = x.reshape(-1, ch)
    x = np.repeat(x, 2, 1) if ch == 1 else x[:, :2]
    if sr != SR:
        tt = np.arange(int(len(x) * SR / sr)) * sr / SR
        x = np.stack([np.interp(tt, np.arange(len(x)), x[:, c]) for c in range(2)], 1)
    return x.astype(np.float32)


@functools.lru_cache(maxsize=8)
def _pack(sample_dir):
    files = {}
    for p in sorted(Path(sample_dir).glob('*.wav')):
        name = p.stem.lower().rstrip('0123456789_- ').replace('-', '_').replace(' ', '_')
        best = max((s for s in SOUNDS if name.startswith(s)), key=len, default=None)   # longest match: 'swoosh_up' not 'swish'
        if best: files.setdefault(best, []).append(p)
    return files


def _sample(name, kw, seed, sample_dir):
    """(audio, offset_s): a pack sample for `name` normalised like the synth, and how far to shift its start so its
    onset (hits) or peak (swells) lands where the synth's would."""
    files = _pack(str(sample_dir)).get(name)
    if not files: return None
    x = _read_wav(files[np.random.default_rng(seed).integers(len(files))])
    x = _finish(x, kw.get('peak', _defaults(name).get('peak', 0.5)), 1, 15)
    env = np.convolve(np.abs(x).max(1), np.ones(480) / 480, 'same')
    if name in SWELLS: off = SWELLS[name](kw) - np.argmax(env) / SR
    else: off = -np.argmax(env > env.max() * 0.3) / SR
    return x, off


# synthesised sound -> bank event, for `bank=True` (plan "sfx_bank": true): the effects' sounds come from the bank
BANK_FOR = {'click': 'click', 'pop': 'pop', 'bubble': 'message_in', 'tick': 'tick', 'ding': 'notify', 'notify': 'notify',
            'whoosh': 'whoosh', 'swish': 'swish', 'sweep': 'swoosh_down', 'swoosh_up': 'swoosh_up', 'swoosh_down': 'swoosh_down',
            'typing': 'typing', 'paper': 'paper', 'shutter': 'shutter', 'impact': 'impact', 'sub_drop': 'sub_drop', 'riser': 'riser',
            'thump': 'card_land'}


def bank_events(ev, bank=False):
    """Split event tuples into (synth events, bank cues for studio/sound/engine.mix). With bank=True the synthesised
    sounds that have a bank counterpart (BANK_FOR) become bank cues at their key moment, level kept relative to the
    effect's default (-6 dB)."""
    synth, cues = [], []
    for t, name, kw, g in ev:
        if name == BANK:
            cues.append({**{k: kw[k] for k in BANK_KEYS if k in kw}, 't': t, 'gain_db': g}); continue
        if bank and name in BANK_FOR and str((kw or {}).get('vary', '1')).lower() not in ('0', 'false', 'no', 'off'):
            k = {kk: v for kk, v in (kw or {}).items() if kk in _defaults(name)}
            c = {'t': t + moment(name, k), 'event': BANK_FOR[name], 'gain_db': max(-12.0, min(6.0, float(g) + 6.0))}
            if name == 'typing': c['dur'] = float(k.get('dur', _defaults('typing')['dur']))
            cues.append(c); continue
        synth.append((t, name, kw, g))
    return synth, cues


def render_track(ev, duration, path, bus_db=0.0, sample_dir=None, bank=False, pack=None):
    """Write the SFX bus as a 48 kHz stereo 24-bit WAV. sample_dir: optional folder of `<sound>*.wav` samples to use
    instead. Repeats of a sound cycle through 4 seeded variations (event kw "seed" fixes one, "vary": "0" keeps the
    exact sound); a variation's key moment stays where the event put it. A look-ahead peak limiter keeps the bus
    under -1 dBFS where sounds pile up, instead of turning the whole bus down.
    Bank events ('bank' tuples: scene sounds, plan.audio.sounds {"event"}, and with bank=True every effect sound the
    bank has) go through studio/sound/engine.mix - presets, thinning, peak-anchored placement, fixed-gain master -
    with `pack` (a studio.sound.packs.Pack) winning over the bank for the events it covers."""
    out = np.zeros((int(duration * SR) + 2 * SR, 2), np.float32); seen = {}
    ev, cues = bank_events(ev, bank)
    if cues:
        from .sound import engine as SE
        st, _ = SE.mix(cues, duration, pack=pack)
        m = min(len(st), len(out)); out[:m] += st[:m] * np.float32(10 ** (bus_db / 20))
    for j, (t, name, kw, g) in enumerate(ev):
        if name not in SOUNDS: continue
        kw = dict(kw); k = seen.get(name, 0); seen[name] = k + 1
        seed = int(kw.pop('seed', k % 4)); vary = str(kw.pop('vary', '1')).lower() not in ('0', 'false', 'no', 'off')
        off = 0.0; x = None
        if sample_dir and os.path.isdir(str(sample_dir)):
            r = _sample(name, kw, seed + j, sample_dir)
            if r is not None: x, off = r
        if x is None:
            kv = _vary(name, kw, seed) if vary else kw
            off = moment(name, kw) - moment(name, kv)
            if vary and seed: g += float(np.random.default_rng(zlib.crc32(name.encode()) + 13 * seed).uniform(-0.7, 0.7))
            x = _synth(name, tuple(sorted({**kv, 'seed': seed}.items())))
        x = x * np.float32(10 ** ((g + bus_db) / 20)); i = int(max(0.0, t + off) * SR)
        if i >= len(out): continue
        x = x[:len(out) - i]; out[i:i + len(x)] += x
    out = out[:int(duration * SR)]
    env = np.abs(out).max(1) if len(out) else np.zeros(0)
    if len(env) and env.max() > 0.89:
        from .voice_dsp import limiter_gain
        gain, _ = limiter_gain(env, -1.0, 3.0, 30.0); out *= gain[:, None]
    write_wav24(path, out)
    return path


def write_wav24(path, x):
    """Stereo float [N, 2] -> 24-bit PCM WAV (quiet reverb tails keep their detail)."""
    q = (np.clip(x, -1, 1) * 8388607).astype('<i4').reshape(-1)
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(2); w.setsampwidth(3); w.setframerate(SR)
        w.writeframes(q.view(np.uint8).reshape(-1, 4)[:, :3].tobytes())
    return path


def mix_filter(has_sfx, music=None, music_db=-22.0):
    """ffmpeg -filter_complex for inputs [1]=voice video, [2]=sfx wav, [3]=music. Output label [aout]."""
    parts = ['[1:a]aformat=sample_rates=48000:channel_layouts=stereo,asplit=2[voice][key]' if music else '[1:a]aformat=sample_rates=48000:channel_layouts=stereo[voice]']
    mix = ['[voice]']
    if has_sfx: parts.append('[2:a]aformat=sample_rates=48000:channel_layouts=stereo[fx]'); mix.append('[fx]')
    if music:
        mi = 3 if has_sfx else 2
        parts.append(f'[{mi}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume={music_db}dB[mus]')
        parts.append('[mus][key]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=350[duck]'); mix.append('[duck]')
    parts.append(''.join(mix) + f'amix=inputs={len(mix)}:normalize=0:duration=first,alimiter=limit=0.89:attack=3:release=50:level=false[aout]')
    return ';'.join(parts)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--demo'); ap.add_argument('--samples'); ap.add_argument('--preview'); a = ap.parse_args()
    if a.preview:
        d = Path(a.preview); d.mkdir(parents=True, exist_ok=True)
        for name in SOUNDS:
            ev, t = [], 0.15
            for seed in (0, 1, 2):
                ev.append((t, name, {'seed': seed}, -3)); t += len(_synth(name, (('seed', 0),))) / SR + 0.45
            render_track(ev, t + 0.2, d / f'{name}.wav')
        print('wrote', len(SOUNDS), 'previews to', d)
    if a.demo:
        ev, t = [], 0.2
        for name in SOUNDS:
            ev.append((t, name, {}, -3)); t += len(_synth(name, (('seed', 0),))) / SR + 0.35
        render_track(ev, t + 0.3, a.demo, 0, a.samples); print('wrote', a.demo, '-', ', '.join(SOUNDS))

"""Sound design: synthesized motion/UI sounds placed automatically on the plan's animations, plus the final mix.

    python -m studio.sfx --demo out.wav               every sound once, to audition them
    python -m studio.sfx --demo out.wav --samples DIR  same, using a sample pack where it has a file for the sound

Everything is generated (no sample files, no licensing) with the tools pro sound designers layer by hand:
pink/brown noise instead of white, resonant filters that sweep smoothly (STFT-domain for long sounds, a TPT
state-variable filter for short ones), air + body + sub layers, inharmonic/FM partials for bells and glass,
gentle tanh saturation, stereo decorrelation, and a synthetic stereo room/hall (decaying decorrelated noise IR,
FFT convolution). Every sound fades in softly (except deliberate transients) and ends at silence.

Sounds: whoosh (pass-by with Doppler brightness + pan), swish (short airy panel move), sweep (downward swoosh),
riser (noise swell + detuned rising saw stack + reverse-reverb pre-swell), pop (organic resonant UI pop),
bubble (message pop), tick (glass/metal check click), ding (FM bell notification), thump (punchy layered hit),
impact (cinematic boom with hall tail).

`events(plan)` maps each effect to sounds at the frame its animation happens. `render_track(..., sample_dir=)`
uses real samples named `<sound>*.wav` from a folder when present (pick seeded per event, aligned on the onset or,
for swells, on the peak), synthesis otherwise. `mix_filter` builds the ffmpeg graph: voice + SFX (+ ducked music).
"""
import argparse, functools, math, os, wave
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


SOUNDS = {'whoosh': whoosh, 'swish': swish, 'sweep': sweep, 'riser': riser, 'pop': pop, 'bubble': bubble,
          'tick': tick, 'ding': ding, 'thump': thump, 'impact': impact}
SWELLS = {'whoosh': lambda kw: kw.get('dur', 0.42) * kw.get('rise', 0.6), 'swish': lambda kw: kw.get('dur', 0.26) * 0.4,
          'sweep': lambda kw: kw.get('dur', 0.34) * 0.4, 'riser': lambda kw: kw.get('dur', 0.8)}   # where the synth peaks


@functools.lru_cache(maxsize=256)
def _synth(name, items):
    return SOUNDS[name](**dict(items))


# ---------- placement ----------
def events(plan):
    """[(time_s, sound_name, kwargs, gain_db)] for a plan's effects - where each animation actually happens.
    Swell sounds (whoosh/swish/sweep/riser) are placed so their peak lands on the moment (cut, slide-in)."""
    ev = []
    def at(e): return float(e.get('at', (float(e['start']) + float(e['end'])) / 2))
    for e in plan:
        n, s, d = e['fx'], float(e['start']), float(e['end']) - float(e['start'])
        if e.get('sfx') in ('0', 'off', False): continue
        if n == 'whip':
            pan = (-0.7, 0.7) if e.get('dir', 'left') in ('left', 'up') else (0.7, -0.7)
            ev.append((at(e) - 0.42 * 0.6, 'whoosh', {'pan': pan}, -3))
        elif n in ('zoom-in', 'zoom-through', 'spin-zoom'):                 # rush in: a whoosh that peaks on the cut
            ev.append((at(e) - 0.3, 'whoosh', {'dur': 0.42, 'f0': 250, 'f1': 3200, 'pan': (-0.3, 0.3) if n == 'spin-zoom' else (0, 0)}, -4))
        elif n == 'zoom-out':                                                 # pull away: a falling sweep
            ev.append((at(e) - 0.25, 'sweep', {}, -6))
        elif n == 'crash-zoom':                                               # punch: whoosh into an impact on the cut
            ev += [(at(e) - 0.2, 'whoosh', {'dur': 0.25, 'f0': 400, 'f1': 4000, 'pan': (0, 0)}, -5), (at(e), 'impact', {}, -6)]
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
    return sorted(ev, key=lambda x: x[0])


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
        name = p.stem.lower().rstrip('0123456789_- ')
        for s in SOUNDS:
            if name.startswith(s): files.setdefault(s, []).append(p)
    return files


def _sample(name, kw, seed, sample_dir):
    """(audio, offset_s): a pack sample for `name` normalised like the synth, and how far to shift its start so its
    onset (hits) or peak (swells) lands where the synth's would."""
    files = _pack(str(sample_dir)).get(name)
    if not files: return None
    x = _read_wav(files[np.random.default_rng(seed).integers(len(files))])
    syn_peak = {'pop': 0.42, 'bubble': 0.36, 'tick': 0.32, 'ding': 0.2, 'thump': 0.75, 'impact': 0.85, 'whoosh': 0.6, 'swish': 0.42, 'sweep': 0.45, 'riser': 0.45}[name]
    x = _finish(x, kw.get('peak', syn_peak), 1, 15)
    env = np.convolve(np.abs(x).max(1), np.ones(480) / 480, 'same')
    if name in SWELLS: off = SWELLS[name](kw) - np.argmax(env) / SR
    else: off = -np.argmax(env > env.max() * 0.3) / SR
    return x, off


def render_track(ev, duration, path, bus_db=0.0, sample_dir=None):
    """Write the SFX bus as a 48 kHz stereo WAV. sample_dir: optional folder of `<sound>*.wav` samples to use instead."""
    out = np.zeros((int(duration * SR) + 2 * SR, 2), np.float32)
    for j, (t, name, kw, g) in enumerate(ev):
        kw = dict(kw); seed = kw.pop('seed', j % 4); off = 0.0; x = None
        if sample_dir and os.path.isdir(str(sample_dir)):
            r = _sample(name, kw, seed + j, sample_dir)
            if r is not None: x, off = r
        if x is None: x = _synth(name, tuple(sorted({**kw, 'seed': seed}.items())))
        x = x * np.float32(10 ** ((g + bus_db) / 20)); i = int(max(0.0, t + off) * SR)
        if i >= len(out): continue
        x = x[:len(out) - i]; out[i:i + len(x)] += x
    out = out[:int(duration * SR)]
    pk = np.abs(out).max()
    if pk > 0.95: out *= 0.95 / pk
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(out, -1, 1) * 32767).astype(np.int16).tobytes())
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
    ap.add_argument('--demo'); ap.add_argument('--samples'); a = ap.parse_args()
    if a.demo:
        ev, t = [], 0.2
        for name in SOUNDS:
            ev.append((t, name, {}, -3)); t += len(_synth(name, (('seed', 0),))) / SR + 0.35
        render_track(ev, t + 0.3, a.demo, 0, a.samples); print('wrote', a.demo, '-', ', '.join(SOUNDS))

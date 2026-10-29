"""Signal helpers of the sound engine, numpy only (no librosa / pedalboard / scipy in the product):
causal filters applied in the frequency domain, alias-free pitch shifting, drying, levelling, a gentle compressor,
true peak and loudness (shared with the voice chain: studio/voice_dsp.py)."""
import numpy as np

from .. import voice_dsp as D

SR = 48000


def _nfft(n):
    return 1 << max(10, int(n - 1).bit_length())


def filt(x, hp=None, hp_order=3, lp=None, lp_order=2, tail_s=0.01):
    """Causal high-pass (hp_order cascaded 6 dB/oct stages: 3 = 18 dB/oct, no 'table knock') and low-pass
    (lp_order stages: 2 = 12 dB/oct, nothing above 15 kHz to sting on phone speakers or in AAC), applied with the analog
    prototypes' complex response: the filter rings after a transient, never before it (no pre-echo).
    x: [N] or [N, C]. Returns the same length."""
    x = np.asarray(x, np.float32); mono = x.ndim == 1; xs = x[:, None] if mono else x
    n = len(xs); nf = _nfft(n + int(tail_s * SR) + 64)
    f = np.fft.rfftfreq(nf, 1 / SR); s = 1j * f
    H = np.ones(len(f), np.complex128)
    if hp: H *= (s / (s + hp)) ** hp_order
    if lp: H *= (lp / (s + lp)) ** lp_order
    y = np.fft.irfft(np.fft.rfft(xs, nf, axis=0) * H[:, None], nf, axis=0)[:n].astype(np.float32)
    return y[:, 0] if mono else y


def pitch(y, semitones):
    """Pitch (and length) shift of a one-shot by band-limited Fourier resampling: no aliasing ('scraping') and no
    images (linear interpolation leaves them at -30 / -40 dB). y must start and end at silence. Returns (y2, factor)."""
    if abs(semitones) < 0.01: return y, 1.0
    f = 2 ** (semitones / 12); n = len(y); pad = max(256, n // 8)
    z = np.concatenate([np.zeros(pad, np.float32), np.asarray(y, np.float32), np.zeros(pad, np.float32)])
    N = len(z); M = max(2, int(round(N / f)))
    Z = np.fft.rfft(z); k = M // 2 + 1
    Y = Z[:k] if k <= len(Z) else np.concatenate([Z, np.zeros(k - len(Z), Z.dtype)])
    out = np.fft.irfft(Y, M) * (M / N)
    p2 = int(round(pad / f))
    return out[p2:p2 + int(round(n / f))].astype(np.float32), f


def env_db(y, win):
    """RMS envelope in dB re its maximum (moving window of `win` samples)."""
    env = np.sqrt(np.convolve(np.asarray(y, np.float64) ** 2, np.ones(win) / win, 'same')) + 1e-9
    return 20 * np.log10(env / env.max())


def dry(v, max_ms, echo_cut=True):
    """Keep only the hit: cut before the first echo (a re-rise >= 6 dB above -30 dB, >= 25 ms after the peak), before
    the tail falls under -50 dB or at max_ms; exponential fade out, 1 ms fade in. ('flick', ms): start at the peak and
    fall (movement: never a swell). ('long', ms): only cut at max_ms with a fade (cinematic sounds keep their tail).
    echo_cut=False: only the tail rule (a designed sound has no delay to cut; its second note is not an echo)."""
    v = np.asarray(v, np.float32)
    db = env_db(v, 96); ip = int(np.argmax(db))
    if isinstance(max_ms, tuple) and max_ms[0] == 'flick':
        a = max(0, ip - int(0.008 * SR)); y = v[a:a + int(max_ms[1] * SR / 1000)].copy()
        fi = int(0.008 * SR); y[:fi] *= np.sin(np.linspace(0, np.pi / 2, fi)) ** 2
        y[fi:] *= np.exp(np.linspace(0, -6.5, len(y) - fi))
        return y
    if isinstance(max_ms, tuple) and max_ms[0] == 'long':
        y = v[:int(max_ms[1] * SR / 1000)].copy()
    else:
        cut = min(len(v), ip + int(max_ms * SR / 1000)); low = 0.0
        for i in range(ip + int(0.025 * SR), cut):
            low = min(low, db[i])
            if (echo_cut and db[i] - low >= 6 and db[i] > -30) or db[i] < -50:
                cut = i; break
        y = v[:cut].copy()
    fo = max(int(0.008 * SR), min(int(0.03 * SR), len(y) // 3)); y[-fo:] *= np.exp(np.linspace(0, -7, fo))
    fi = min(int(0.001 * SR), len(y) // 8); y[:fi] *= np.sin(np.linspace(0, np.pi / 2, fi)) ** 2
    return y


def level(y, rms_db=-24.0, peak_max_db=-3.0):
    """Level a one-shot by the RMS of its active part (samples above 5 % of the peak); never above peak_max_db."""
    y = np.asarray(y, np.float32); a = np.abs(y)
    act = y[a > a.max() * 0.05]
    rms = float(np.sqrt(np.mean(act.astype(np.float64) ** 2))) if len(act) else 1e-9
    y = y * np.float32(10 ** (rms_db / 20) / (rms + 1e-12))
    pk = float(np.abs(y).max()); lim = 10 ** (peak_max_db / 20)
    return (y * np.float32(lim / pk) if pk > lim else y).astype(np.float32)


def compress(st, threshold_db=-20.0, ratio=2.0, attack_ms=4.0, release_ms=120.0):
    """Gentle feed-forward compressor, channels linked, on a 1 ms peak envelope (block-wise attack / release)."""
    st = np.asarray(st, np.float32); xs = st[:, None] if st.ndim == 1 else st
    B = SR // 1000; nb = -(-len(xs) // B)
    pad = np.zeros((nb * B, xs.shape[1]), np.float32); pad[:len(xs)] = xs
    pk = np.abs(pad).max(1).reshape(nb, B).max(1)
    lvl = 20 * np.log10(pk + 1e-9)
    over = np.maximum(0.0, lvl - threshold_db) * (1 - 1 / ratio)                    # dB of reduction wanted
    aa, ar = np.exp(-1 / max(attack_ms, 0.1)), np.exp(-1 / max(release_ms, 0.1))
    gr = np.empty(nb); g = 0.0
    for i, w in enumerate(over.tolist()):
        c = aa if w > g else ar; g = c * g + (1 - c) * w; gr[i] = g
    gain = 10 ** (-np.repeat(gr, B)[:len(xs)] / 20)
    out = xs * gain[:, None].astype(np.float32)
    return out[:, 0] if st.ndim == 1 else out


def true_peak_db(x):
    return D.true_peak_db(np.asarray(x, np.float32))


def loudness(x):
    return D.loudness(np.asarray(x, np.float32))


def short_term_max(x, win_s=3.0, hop_s=0.5):
    """Loudest short-term (3 s) loudness of x, LUFS (-70 when silent)."""
    x = np.asarray(x, np.float32); w, h = int(win_s * SR), int(hop_s * SR)
    if len(x) <= w: return loudness(x)
    return max(loudness(x[i:i + w]) for i in range(0, len(x) - w + 1, h))


def limit(st, ceiling_db):
    """True-peak limiter (4x-oversampled detector, look-ahead): studio/voice_dsp.py."""
    return D.limiter(np.asarray(st, np.float32), ceiling_db)


def fades(st, ms=10):
    k = min(len(st) // 2, int(ms * SR / 1000))
    if k < 1: return st
    r = np.linspace(0, 1, k, dtype=np.float32); r = r[:, None] if st.ndim > 1 else r
    st[:k] *= r; st[-k:] *= r[::-1]
    return st

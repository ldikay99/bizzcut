"""Listening without ears: what a sound or a stretch of audio is, measured and put into words (numpy + ffmpeg only).

The engine of the listening tools (`python -m studio listen ...`, MCP `listen_*`). Everything here is a measurement or
a rule over measurements - no model, nothing heavy at import, nothing loaded until a call needs it:

  load(path, start, end)       48 kHz float32 (n, 2) of any file ffmpeg reads (the audio of a video too)
  measure(x)                   meters: LUFS, true peak, LRA, envelope (attack / decay), spectrum (centroid, brightness,
                               band shares, tonal share), pitch and glide, stereo width, clipping, DC, noise floor
  shape(x)                     the one-shot profile: length, attack, t20 / t40, centroid, <150 Hz / >4 kHz shares,
                               tonal share, pitch glide, L / R correlation (the definitions the bank is checked with)
  describe(x)                  the measurements in words + what it sounds most like among the product's own bank
                               (nearest neighbours on the profile; the reference profiles are hear_refs.json)
  match(x, query)              how well a plain description fits ("a soft wooden knock", "a bright short whoosh")
  find(x, query | like)        the best moments inside a long recording, as clean trims
  compare(a, b)                A / B in words: louder, brighter, longer, more tonal, closer to the query

Honest limits (said in every answer that depends on them): the kind of sound comes from nearest neighbours among our
own bank's types, so a sound unlike any of them gets its closest type with a low confidence; descriptions of long
audio (speech / music / noise / silence) are heuristics; taste is never measured.
"""
import json, math, os, re, subprocess
from pathlib import Path

import numpy as np

SR = 48000
HERE = Path(__file__).resolve().parent
REFS = HERE / 'hear_refs.json'
NOTE = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
BANDS = {'sub': (20, 60), 'low': (60, 250), 'lowmid': (250, 1000), 'mid': (1000, 4000), 'presence': (4000, 8000),
         'air': (8000, 16000), 'top': (16000, 24000)}
AUDIO_EXT = {'.wav', '.flac', '.ogg', '.oga', '.opus', '.mp3', '.m4a', '.aac', '.aif', '.aiff', '.wma'}
VIDEO_EXT = {'.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi'}
MAX_SECONDS = 1800.0                     # one call never decodes more than 30 minutes


class HearError(ValueError):
    """A request the listening tools cannot answer, with a message that says how to fix it."""


# ================================================================== audio in
def probe(path):
    """{duration, channels, codec, lossy, has_video} of a media file (ffprobe)."""
    try:
        out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,codec_name,channels:format=duration',
                              '-of', 'json', str(path)], capture_output=True, text=True, timeout=60).stdout
        j = json.loads(out or '{}')
    except Exception:
        return {}
    st = j.get('streams') or []
    a = next((s for s in st if s.get('codec_type') == 'audio'), None)
    v = any(s.get('codec_type') == 'video' and s.get('codec_name') not in ('mjpeg', 'png') for s in st)
    return {'duration': float((j.get('format') or {}).get('duration') or 0), 'has_audio': a is not None,
            'channels': int((a or {}).get('channels') or 0), 'codec': (a or {}).get('codec_name'),
            'lossy': (a or {}).get('codec_name') in ('aac', 'mp3', 'opus', 'vorbis', 'ac3', 'eac3', 'mp2'), 'has_video': v}


def load(path, start=None, end=None):
    """Stereo float32 (n, 2) at 48 kHz of [start, end) seconds of any audio or video file. A mono source is
    duplicated at unity gain (levels stay true). Raises HearError with a plain message."""
    p = Path(path)
    if not p.is_file(): raise HearError(f'{p.name}: no such file in the project')
    if start is not None and start < 0: raise HearError(f'start must be >= 0 s (got {start:g})')
    if end is not None and end <= (start or 0): raise HearError(f'end ({end:g} s) must be after start ({start or 0:g} s)')
    pr = probe(p)
    if pr and not pr.get('has_audio'):
        raise HearError(f'{p.name} has no sound track' + (' (a silent video: export it with sound, or listen to the edit)' if pr.get('has_video') else ''))
    dur = pr.get('duration') or 0
    if start and dur and start >= dur: raise HearError(f'start {start:g} s is past the end of {p.name} ({dur:.2f} s long)')
    span = (min(end, dur) if end and dur else end or dur or MAX_SECONDS) - (start or 0)
    if span > MAX_SECONDS: raise HearError(f'{span:.0f} s is too long for one call: listen to at most {MAX_SECONDS:.0f} s (start / end)')
    up = pr.get('channels') == 1
    cmd = ['ffmpeg', '-v', 'error', '-nostdin']
    if start: cmd += ['-ss', f'{start:.4f}']
    cmd += ['-i', str(p)]
    if end: cmd += ['-t', f'{(end - (start or 0)):.4f}']
    cmd += ['-vn', '-f', 'f32le', '-acodec', 'pcm_f32le', '-ac', '1' if up else '2', '-ar', str(SR), '-']
    r = subprocess.run(cmd, capture_output=True)
    if r.returncode != 0 or not r.stdout:
        msg = (r.stderr.decode(errors='replace').strip().splitlines() or ['ffmpeg could not decode it'])[-1][:160]
        raise HearError(f'{p.name}: the sound could not be read ({msg})')
    x = np.frombuffer(r.stdout, np.float32).copy()
    return np.repeat(x[:, None], 2, axis=1) if up else x.reshape(-1, 2)


def as_stereo(x):
    x = np.asarray(x, np.float32)
    return np.stack([x, x], 1) if x.ndim == 1 else x


def mono(x):
    x = np.asarray(x, np.float32)
    return x.mean(1) if x.ndim == 2 else x


def db(v, floor=1e-12):
    return float(20 * np.log10(max(float(v), floor)))


def note_name(hz):
    if not hz or hz <= 0: return None
    k = int(round(12 * math.log2(hz / 440.0))) + 57
    return f'{NOTE[k % 12]}{k // 12}'


def fmt_t(t):
    t = max(0.0, float(t)); return f'{int(t // 60)}:{t % 60:05.2f}'


# ================================================================== numpy helpers (no scipy in the product)
def sliding(a, size, fn, mode='edge'):
    """fn over a centred window of `size` (odd) samples of a 1-D array, edges padded."""
    a = np.asarray(a); h = size // 2
    if len(a) == 0: return a
    p = np.pad(a, (h, h), mode=mode)
    w = np.lib.stride_tricks.sliding_window_view(p, size)
    return fn(w, axis=1)


def maxfilt(a, size):
    return sliding(a, size | 1, np.max)


def meanfilt(a, size):
    a = np.asarray(a, np.float64); size |= 1; h = size // 2
    c = np.concatenate([[0.0], np.cumsum(np.pad(a, (h, h), mode='edge'))])
    return (c[size:] - c[:-size]) / size


def medfilt_coarse(a, size, step=None):
    """A running median of a long series, evaluated every `step` samples and interpolated (memory stays small)."""
    a = np.asarray(a, np.float64); n = len(a)
    if n == 0: return a
    step = step or max(1, size // 20); h = size // 2
    idx = np.arange(0, n, step)
    p = np.pad(a, (h, h), mode='edge')
    vals = np.array([np.median(p[i:i + size]) for i in idx]) if len(idx) < 4000 else \
        np.median(np.lib.stride_tricks.sliding_window_view(p, size)[idx], axis=1)
    return np.interp(np.arange(n), idx, vals)


def band(x, lo=None, hi=None, order=2):
    """Band limits in the frequency domain with the analogue prototype's magnitude (zero phase: for envelopes)."""
    x = np.asarray(x, np.float64); n = len(x)
    if n < 8: return x
    nf = 1 << int(np.ceil(np.log2(n + 1024)))
    f = np.fft.rfftfreq(nf, 1 / SR); H = np.ones(len(f))
    if hi: H /= np.sqrt(1 + (f / hi) ** (2 * order))
    if lo: H *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1e-6)) ** (2 * order))
    return np.fft.irfft(np.fft.rfft(x, nf) * H, nf)[:n]


def env_rms(m, win_ms, hop_ms=1.0):
    """RMS envelope, one value per hop (ms), each over a centred window of win_ms (cumulative sums: any length)."""
    m = np.asarray(m, np.float64); n = len(m)
    h = max(1, int(SR * hop_ms / 1000)); w2 = max(1, int(win_ms * SR / 2000))
    c = np.concatenate([[0.0], np.cumsum(m * m)])
    mid = np.arange(0, n, h) + h // 2
    a, b = np.clip(mid - w2, 0, n), np.clip(mid + w2, 0, n)
    return np.sqrt((c[b] - c[a]) / np.maximum(b - a, 1) + 1e-20)


# ================================================================== loudness (BS.1770 / R128)
def _kw2(nfft):
    from ..voice_dsp import _k_weight_mag2
    return _k_weight_mag2(nfft, SR).astype(np.float64)


def k_energy(x, blk):
    """K-weighted mean-square energy per block of `blk` samples (channels summed, as BS.1770 sums them)."""
    x = as_stereo(x); nb = len(x) // blk
    if nb == 0: return np.zeros(0)
    k2 = _kw2(blk); e = np.zeros(nb)
    for c in range(x.shape[1]):
        for a in range(0, nb, 4096):
            b = min(nb, a + 4096)
            S = np.fft.rfft(x[a * blk:b * blk, c].reshape(b - a, blk).astype(np.float64), axis=1)
            p = np.abs(S) ** 2 * k2; p[:, 1:-1] *= 2
            e[a:b] += p.sum(1) / blk ** 2
    return e


def loudness_curve(x, win=0.4, hop=0.1, energy=None):
    """(t_mid, LUFS) of sliding blocks over 10 ms block energies: win 0.4 = momentary, 3.0 = short-term."""
    e = k_energy(x, SR // 100) if energy is None else energy
    w, h = max(1, int(round(win * 100))), max(1, int(round(hop * 100)))
    if len(e) < w:
        return np.array([len(e) / 200.0]), np.array([-0.691 + 10 * np.log10(e.mean() + 1e-15) if len(e) else -70.0])
    c = np.concatenate([[0.0], np.cumsum(e)]); st = np.arange(0, len(e) - w + 1, h)
    ms = (c[st + w] - c[st]) / w
    return (st + w / 2) / 100.0, np.maximum(-0.691 + 10 * np.log10(ms + 1e-15), -70.0)


def integrated(x, energy=None):
    t, L = loudness_curve(x, 0.4, 0.1, energy)
    z = 10 ** ((L[L > -70] + 0.691) / 10)
    if not len(z): return None
    rel = -0.691 + 10 * np.log10(z.mean()) - 10
    z = z[-0.691 + 10 * np.log10(z) > rel]
    return float(-0.691 + 10 * np.log10(z.mean())) if len(z) else None


def lra(x, energy=None):
    t, S = loudness_curve(x, 3.0, 0.1, energy)
    S = S[S > -70]
    if len(S) < 5: return None
    rel = -0.691 + 10 * np.log10(np.mean(10 ** ((S + 0.691) / 10))) - 20
    S = S[S > rel]
    return float(np.percentile(S, 95) - np.percentile(S, 10)) if len(S) > 4 else None


def true_peak(x):
    from ..voice_dsp import true_peak_db
    x = as_stereo(x)
    return true_peak_db(x) if len(x) and np.abs(x).max() > 0 else None


# ================================================================== the one-shot profile
def shape(x):
    """Model-free profile of a sound on silence (the bank's definitions): dur_s (from the -30 dB onset to the last
    point within 45 dB of the peak), attack_ms (first point within 20 dB of the peak to the peak, 5 ms RMS smoothed
    10 ms), t20_ms / t40_ms (peak to 20 / 40 dB down), centroid_hz, lo150 / hi4k (energy under 150 Hz / over 4 kHz),
    tonal (mean share within a quarter octave of the strongest bin, 0 noise .. 1 a pure tone), glide_st (pitch of the
    strongest partial, last frames vs first frames) and corr (L / R correlation)."""
    y = as_stereo(x).astype(np.float64); m = y.mean(1); n = len(m)
    out = {'dur_s': round(n / SR, 3), 'attack_ms': None, 't20_ms': None, 't40_ms': None, 'centroid_hz': None,
           'lo150': None, 'hi4k': None, 'tonal': None, 'glide_st': None, 'corr': None}
    if n < 64 or np.abs(m).max() <= 0: return out
    c = np.concatenate([[0.0], np.cumsum(m * m)]); w, hop = int(0.005 * SR), int(0.001 * SR)
    cen = np.arange(0, n, hop); a, b = np.clip(cen - w // 2, 0, n), np.clip(cen + w // 2, 0, n)
    sm = np.convolve((c[b] - c[a]) / np.maximum(b - a, 1), np.ones(10) / 10, mode='same')
    ip = int(np.argmax(sm)); pk = sm[ip]
    above = np.nonzero(sm[:ip + 1] >= pk * 1e-2)[0]; on = np.nonzero(sm >= pk * 1e-3)[0]
    after = sm[ip:]; w20, w40 = np.nonzero(after < pk * 1e-2)[0], np.nonzero(after < pk * 1e-4)[0]
    a45 = np.nonzero(sm >= pk * 10 ** -4.5)[0]
    out.update(dur_s=round((a45[-1] if len(a45) else n / hop) * 0.001 - (on[0] * 0.001 if len(on) else 0.0), 3),
               attack_ms=float(ip - above[0]) if len(above) else None,
               t20_ms=float(w20[0]) if len(w20) else None, t40_ms=float(w40[0]) if len(w40) else None)
    nf, hp_ = 2048, 240
    seg = np.pad(m, (0, max(0, nf - n))); k = 1 + (len(seg) - nf) // hp_
    k = min(k, 4000); idx = np.arange(nf)[None, :] + hp_ * np.arange(k)[:, None]
    P = (np.abs(np.fft.rfft(seg[idx] * np.hanning(nf), axis=1)) ** 2).T
    F = np.fft.rfftfreq(nf, 1 / SR); fe = P.sum(0); act = fe >= fe.max() * 1e-2
    spec = P[:, act].mean(1); tot = spec.sum() + 1e-20
    out['centroid_hz'] = round(float((spec * F).sum() / tot))
    out['lo150'] = round(float(spec[F < 150].sum() / tot), 3); out['hi4k'] = round(float(spec[F >= 4000].sum() / tot), 3)
    bnd = (F >= 80) & (F <= 12000); rid, ton = [], []
    for j in np.nonzero(act)[0]:
        col = P[bnd, j]
        if col.max() <= 0: continue
        fr = F[bnd][int(np.argmax(col))]; rid.append(fr)
        ton.append(col[(F[bnd] >= fr / 2 ** 0.25) & (F[bnd] <= fr * 2 ** 0.25)].sum() / (col.sum() + 1e-20))
    out['tonal'] = round(float(np.mean(ton)), 2) if len(ton) >= 2 else None
    if len(rid) >= 2:
        k3 = max(1, min(3, len(rid) // 3))
        out['glide_st'] = round(float(12 * np.log2(np.median(rid[-k3:]) / np.median(rid[:k3]))), 1)
    L, R = y[:, 0], y[:, 1]
    out['corr'] = round(float((L * R).sum() / (np.sqrt((L * L).sum() * (R * R).sum()) + 1e-20)), 2)
    return out


def pitch(m, fmin=60.0, fmax=2000.0):
    """(Hz, clarity 0..1) of the strongest steady pitch: normalised autocorrelation on the loudest 0.5 s (a YIN-like
    difference over a few frames). (None, 0) for noise."""
    m = np.asarray(m, np.float64)
    if len(m) < 2048: return None, 0.0
    e = env_rms(m, 40, 10); i = int(np.argmax(e)) * 480
    a = max(0, i - 4800); seg = m[a:a + 24000]
    if len(seg) < 2048 or np.abs(seg).max() < 1e-5: return None, 0.0
    best = (None, 0.0); lo, hi = int(SR / fmax), int(SR / fmin); W = 2048
    clar = []
    for s in range(0, max(1, len(seg) - W - hi), 2400):
        fr = seg[s:s + W + hi]
        if len(fr) < W + hi: break
        x0 = fr[:W]; nf = 1 << int(np.ceil(np.log2(2 * (W + hi))))
        ac = np.fft.irfft(np.abs(np.fft.rfft(fr, nf)) ** 2)[:hi + 1]
        en = np.cumsum(fr ** 2); e0 = en[W - 1]
        lags = np.arange(lo, hi + 1); el = en[lags + W - 1] - en[lags - 1]
        r = ac[lags] / (np.sqrt(e0 * el) + 1e-12)
        top = float(r.max())
        # the first local maximum within 4 % of the best (the period, not a multiple of it: no octave-down errors)
        cand = np.nonzero((r >= top - 0.04) & (r >= np.roll(r, 1)) & (r >= np.roll(r, -1)))[0]
        k = int(cand[0]) if len(cand) else int(np.argmax(r)); clar.append((float(r[k]), SR / lags[k]))
    if not clar: return None, 0.0
    c, f = max(clar)
    vals = [ff for cc, ff in clar if cc > 0.8]
    if vals: f = float(np.median(vals))
    return (round(float(f), 1), round(float(c), 2)) if c >= 0.6 else (None, round(float(c), 2))


def spectrum(m):
    """(freqs, mean power) of a mono signal: Welch with 4096-sample Hann frames (at most 400 frames read)."""
    m = np.asarray(m, np.float64); nf = 4096
    if len(m) < nf: m = np.pad(m, (0, nf - len(m)))
    hop = max(nf // 2, (len(m) - nf) // 400 or 1)
    idx = np.arange(0, len(m) - nf + 1, hop)
    P = np.zeros(nf // 2 + 1); win = np.hanning(nf)
    for a in range(0, len(idx), 64):
        fr = np.stack([m[i:i + nf] for i in idx[a:a + 64]]) * win
        P += (np.abs(np.fft.rfft(fr, axis=1)) ** 2).sum(0)
    return np.fft.rfftfreq(nf, 1 / SR), P / max(1, len(idx)) + 1e-30


def brightness(m):
    """Median magnitude-weighted spectral centroid over frames within 30 dB of the loudest (perceived brightness)."""
    m = np.asarray(m, np.float64); nf = 1024
    if len(m) < nf: return None
    hop = max(256, (len(m) - nf) // 1500)
    idx = np.arange(0, len(m) - nf + 1, hop)
    fr = np.stack([m[i:i + nf] for i in idx]) * np.hanning(nf)
    A = np.abs(np.fft.rfft(fr, axis=1)); f = np.fft.rfftfreq(nf, 1 / SR)
    e = A.sum(1); act = e >= e.max() * 10 ** (-30 / 20)
    if not act.any(): return None
    c = (A[act] * f).sum(1) / (A[act].sum(1) + 1e-20)
    return int(np.median(c))


def envelope_times(m):
    """attack_ms (10 % -> 90 % rise of the first event, 5 ms RMS) and decay_ms (peak to 30 dB down, staying there
    20 ms, 10 ms RMS; None when it never gets there: sustained, cut off, or buried in its own floor)."""
    e5, e10 = env_rms(m, 5), env_rms(m, 10)
    if not len(e5) or e5.max() <= 0: return {'attack_ms': None, 'decay_ms': None, 'peak_at': None}
    i0 = int(np.argmax(e5 >= e5.max() * 0.1)); loc = e5[i0:i0 + 300]
    ip = int(np.argmax(e10)); after = e10[ip:]
    ahead = sliding(np.pad(after, (0, 20), mode='edge'), 21, np.max)[10:10 + len(after)] if len(after) else after
    below = np.nonzero(ahead < e10[ip] * 10 ** (-30 / 20))[0]
    return {'attack_ms': float(int(np.argmax(loc >= 0.9 * loc.max()))) if len(loc) else None,
            'decay_ms': float(below[0]) if len(below) else None, 'peak_at': round(ip / 1000, 3)}


def measure(x, light=False):
    """Objective measurements of a stereo / mono 48 kHz array (see the module doc)."""
    x = as_stereo(x); m = x.mean(1); n = len(m)
    r = {'duration': round(n / SR, 3)}
    if n < int(0.005 * SR): r['error'] = 'too short to measure (under 5 ms)'; return r
    pk = float(np.abs(x).max())
    r['peak_dbfs'] = round(db(pk), 1)
    if pk <= 1e-6:
        r.update(silent=True, true_peak_dbtp=None, lufs=None); return r
    tp = true_peak(x); r['true_peak_dbtp'] = round(tp, 1) if tp is not None else None
    r['rms_dbfs'] = round(db(math.sqrt(float(np.mean(x.astype(np.float64) ** 2)))), 1)
    if n >= int(0.4 * SR):
        e = k_energy(x, SR // 100)
        v = integrated(x, e); r['lufs'] = round(v, 1) if v is not None else None
        if n >= 3 * SR: r['short_term_max_lufs'] = round(float(loudness_curve(x, 3.0, 0.5, e)[1].max()), 1)
        if n >= 6 * SR:
            v = lra(x, e); r['lra_lu'] = round(v, 1) if v is not None else None
    r['clipped_samples'] = int(np.sum(np.abs(x) >= 0.999)); r['dc'] = round(float(np.mean(m)), 5)
    w = int(0.02 * SR); k = n // w
    if k >= 3:
        r20 = np.sqrt(np.mean(m[:k * w].astype(np.float64).reshape(k, w) ** 2, 1) + 1e-20)
        r['noise_floor_dbfs'] = round(db(np.percentile(r20, 10)), 1)
    r['digital_silence_frac'] = round(float(np.mean(np.abs(m) < 1e-6)), 4)
    mid, side = (x[:, 0] + x[:, 1]) / 2, (x[:, 0] - x[:, 1]) / 2
    sm = float(np.sqrt(np.mean(side.astype(np.float64) ** 2)))
    r['side_to_mid_db'] = round(db(sm) - db(np.sqrt(np.mean(mid.astype(np.float64) ** 2)) + 1e-12), 1) if sm > 1e-7 else None
    if np.std(x[:, 0]) > 1e-9 and np.std(x[:, 1]) > 1e-9:
        r['correlation'] = round(float(np.corrcoef(x[:, 0], x[:, 1])[0, 1]), 3)
    r.update(envelope_times(m))
    f, P = spectrum(m); tot = float(P.sum())
    r['centroid_hz'] = int(float((f * P).sum() / tot))
    cs = np.cumsum(P) / tot; r['rolloff95_hz'] = int(f[min(len(f) - 1, int(np.searchsorted(cs, 0.95)))])
    r['bands_db'] = {k_: round(10 * math.log10(float(P[(f >= a) & (f < b)].sum()) / tot + 1e-12), 1) for k_, (a, b) in BANDS.items()}
    edges = 20 * 2 ** (np.arange(0, 31) / 3); lv = []
    for a, b in zip(edges[:-1], edges[1:]):
        s = P[(f >= a) & (f < b)]; lv.append(10 * math.log10(float(s.mean())) if len(s) else -300)
    lv = np.array(lv); ok = np.where(lv >= lv.max() - 60)[0]
    r['bandwidth_hz'] = int(edges[ok[-1] + 1]) if len(ok) else None
    r['flatness'] = round(float(np.exp(np.mean(np.log(P))) / np.mean(P)), 4)
    r['brightness_hz'] = brightness(m)
    r['tonal_peak_ratio_db'] = round(10 * math.log10(float(P.max() / np.median(P))), 1)
    if not light:
        hz, clar = pitch(m)
        r['pitch_hz'] = hz; r['pitch_clarity'] = clar
        if hz:                                              # the note heard: the strongest partial (a bell's strike
            band_ = (f >= 80) & (f <= 8000)                  # tone; for a chord, the periodicity is its root)
            pk_hz = float(f[band_][int(np.argmax(P[band_]))])
            r['strongest_partial_hz'] = round(pk_hz, 1); r['note'] = note_name(pk_hz)
    return r


# ================================================================== the kind of sound: nearest bank types
FEATS = ('dur_s', 'attack_ms', 't20_ms', 'centroid_hz', 'lo150', 'hi4k', 'tonal', 'glide_st')
FAMILY = {   # bank type -> plain words for what it is
    'click': 'a crisp mouse / switch click', 'tap': 'a fingertip tap on glass', 'tick': 'a small mechanical tick', 'toggle_on': 'a switch flipping on',
    'toggle_off': 'a switch flipping off', 'pop': 'an organic pop (cork / bubble)', 'reveal': 'a soft glassy sparkle reveal',
    'shutter': 'a camera shutter', 'bubble': 'a rising chat-bubble blip', 'send': 'an airy send "fwip"',
    'notify': 'a two-note mallet notification', 'ring': 'a phone ring trill', 'answer': 'two quick rising call blips',
    'card': 'a card slapped down on a table', 'pick': 'the rustle of picking something up', 'drop': 'an item landing in its slot with a snap',
    'stamp': 'a stamp landing (rubber thud)', 'paper': 'paper (a page turning, a sheet sliding)', 'success': 'a rising success chime',
    'error': 'two low, muted falling notes', 'scan': 'an electronic scanning beam', 'whip': 'a very short air flick', 'whoosh': 'an air whoosh',
    'swish': 'a short airy swish', 'swoosh_up': 'a rising tonal swoosh', 'swoosh_down': 'a falling tonal swoosh',
    'impact': 'a cinematic impact (boom with a hall tail)', 'sub_drop': 'a low sub drop', 'riser': 'a riser building tension',
    'key': 'a single keyboard key', 'typing': 'keyboard typing', 'pop_soft': 'a soft rounded UI pop', 'knock': 'a wood or plastic knock',
    'cut_hit': 'a short sub hit with a kick', 'mallet': 'a mallet note (glockenspiel, celesta, marimba)', 'chime': 'a quick chime run',
    'drip': 'a water drop', 'swell': 'a reverse cymbal swell', 'glitch': 'a digital glitch burst', 'whoosh_thump': 'a big low whoosh that lands with a thump',
}


def _vec(s):
    """The profile as a feature vector (logs where perception is logarithmic); None entries become neutral."""
    g = lambda k, d: d if s.get(k) is None else float(s[k])
    return np.array([np.log(max(g('dur_s', 0.2), 0.005)), np.log1p(g('attack_ms', 5.0)), np.log1p(g('t20_ms', 80.0)),
                     np.log(max(g('centroid_hz', 1500), 50)), g('lo150', 0.1), g('hi4k', 0.1), g('tonal', 0.4),
                     np.clip(g('glide_st', 0.0), -24, 24) / 12.0])


_REFS = {}


def refs():
    """Reference profiles of the product's bank ({rows: [{name, type, profile}], scale}), cached; built from the
    bank when hear_refs.json is missing (python -m studio listen refs --write keeps it current)."""
    if 'r' in _REFS: return _REFS['r']
    if REFS.exists():
        try: _REFS['r'] = json.loads(REFS.read_text(encoding='utf-8')); return _REFS['r']
        except (OSError, ValueError): pass
    _REFS['r'] = build_refs(); return _REFS['r']


def build_refs(folder=None, real=True):
    """Profiles of every usable bank sound (vetoed ones left out) and, with real=True, of the measured REAL sounds of
    every type (studio/sound/real_refs.json: CC0 recordings and finished effects, numbers only), so a user's own
    recording of a whoosh reads as a whoosh even when it is nothing like ours."""
    from . import bank as B
    folder = Path(folder or B.BANK); vet = B.vetoed(folder); rows = []
    for p in sorted(folder.glob('*.wav')):
        if p.stem in vet: continue
        kind = p.stem.rsplit('_', 1)[0]
        rows.append({'name': p.stem, 'type': kind, 'profile': shape(B.read_wav(p))})
    if real:
        from .audit import REAL
        for i, r in enumerate(json.loads(REAL.read_text(encoding='utf-8'))['rows']):
            F = r['features']
            rows.append({'name': f'real_{i}', 'type': r['kind'], 'profile': {
                'dur_s': F['dur'], 'attack_ms': F['attack'], 't20_ms': F['t20'], 'centroid_hz': F['centroid'], 'lo150': F['lo150'],
                'hi4k': F['hi4k'], 'tonal': F['tonal'], 'glide_st': F['glide']}})
    V = np.array([_vec(r['profile']) for r in rows]) if rows else np.zeros((1, len(FEATS)))
    sc = np.maximum(V.std(0), 1e-3)
    return {'version': 2, 'features': list(FEATS), 'scale': [round(float(v), 5) for v in sc], 'rows': rows}


def _matrix():
    """(rows, scaled feature matrix, scale) of the reference profiles, cached."""
    if 'M' not in _REFS:
        R = refs(); sc = np.array(R['scale'])
        _REFS['M'] = (R['rows'], np.array([_vec(r['profile']) for r in R['rows']]) / sc if R['rows'] else np.zeros((0, len(FEATS))), sc)
    return _REFS['M']


def nearest_types(prof, k=7, exclude=None):
    """[(type, confidence 0..1, distance)] of the bank types closest to a profile (distance-weighted kNN)."""
    rows, V, sc = _matrix()
    if exclude is not None:
        keep = [i for i, r in enumerate(rows) if r['name'] != exclude]; rows = [rows[i] for i in keep]; V = V[keep]
    if not rows: return []
    v = _vec(prof) / sc
    d = np.sqrt(((V - v) ** 2).sum(1)); order = np.argsort(d)[:k]
    votes = {}
    for i in order: votes[rows[i]['type']] = votes.get(rows[i]['type'], 0.0) + 1.0 / (0.25 + d[i])
    tot = sum(votes.values()) or 1.0
    best = {t: float(d[[j for j in order if rows[j]['type'] == t]].min()) for t in votes}
    return sorted(((t, round(w / tot, 2), round(best[t], 2)) for t, w in votes.items()), key=lambda z: -z[1])


# ================================================================== words
def _adj(m, s):
    """Plain attributes of a sound from its measurements."""
    out = []
    att, dec = m.get('attack_ms'), s.get('t20_ms')
    if att is not None:
        out.append('instant attack' if att <= 6 else 'quick attack' if att <= 25 else 'soft attack' if att <= 120 else 'slow swell')
    dur = s.get('dur_s') or m.get('duration') or 0
    out.append('very short' if dur < 0.12 else 'short' if dur < 0.4 else 'medium length' if dur < 1.2 else 'long')
    br = m.get('brightness_hz') or s.get('centroid_hz') or 0
    out.append('dark' if br < 600 else 'warm' if br < 1500 else 'bright' if br < 4500 else 'very bright, airy')
    ton = s.get('tonal')
    if ton is not None: out.append('pitched (a clear note)' if ton >= 0.7 else 'part tone, part noise' if ton >= 0.4 else 'noisy (no clear pitch)')
    g = s.get('glide_st')
    if g is not None and abs(g) >= 3: out.append(f"pitch {'rising' if g > 0 else 'falling'} {abs(g):.0f} semitones")
    if (s.get('lo150') or 0) > 0.4: out.append('heavy low end')
    if dec is not None and dec > 400: out.append('long ring-out')
    return out


def _content(x):
    """Heuristic content of a long stretch, per 1 s window: silence / speech / music / noise (shares + stretches).
    Speech = syllable-rate level modulation (2.5-8 Hz) with pauses and most energy in 150-4000 Hz; music = a steady
    level with tonal peaks; noise = flat, steady spectrum."""
    m = mono(x).astype(np.float64); n = len(m)
    if n < SR: return None
    e10 = 20 * np.log10(env_rms(m, 10, 10) + 1e-9)            # 10 ms frames
    wins = []
    for s in range(0, len(e10) - 99, 100):
        seg = e10[s:s + 100]; a = s * 480; chunk = m[a:a + SR]
        lvl = 20 * np.log10(np.sqrt(np.mean(chunk ** 2)) + 1e-9)
        if lvl < -55: wins.append('silence'); continue
        d = seg - seg.mean(); S = np.abs(np.fft.rfft(d * np.hanning(100))) ** 2; fq = np.fft.rfftfreq(100, 0.01)
        syl = float(S[(fq >= 2.5) & (fq <= 8)].sum() / (S[fq > 0.5].sum() + 1e-12))
        dips = float(np.mean(seg < seg.max() - 15))
        f, P = spectrum(chunk)
        speechband = float(P[(f > 90) & (f < 4000)].sum() / (P[f > 30].sum() + 1e-12))
        flat = float(np.exp(np.mean(np.log(P[f > 60]))) / np.mean(P[f > 60]))
        # measured on a talking cut: syllable share 0.57-0.70, dips 0.16-0.53, speech band 0.95-1.0; on music 0.07-0.48,
        # 0-0.49, 0.01-0.9 (most music sits below the voice or keeps a steady level)
        if syl > 0.45 and dips > 0.12 and speechband > 0.6: wins.append('speech')
        elif flat > 0.3 and np.std(seg) < 4: wins.append('noise')
        elif syl <= 0.45 or np.std(seg) < 8: wins.append('music' if flat < 0.2 else 'mixed')
        else: wins.append('mixed')
    if not wins: return None
    shares = {k: round(wins.count(k) / len(wins), 2) for k in ('speech', 'music', 'noise', 'mixed', 'silence') if wins.count(k)}
    runs, cur = [], None
    for i, w in enumerate(wins):
        if cur and cur[0] == w: cur[2] = i + 1
        else:
            cur = [w, i, i + 1]; runs.append(cur)
    return {'shares': shares, 'stretches': [{'start': float(a), 'end': float(b), 'kind': k} for k, a, b in runs if b - a >= 2][:20],
            'note': 'heuristic per 1 s window (no model): speech by syllable-rate level changes, music by steady tonal level'}


def describe(x, label='the sound'):
    """Measurements + words + the closest bank types (short sounds) or a content outline (long audio)."""
    x = as_stereo(x); m = measure(x)
    if m.get('error'): return {**m, 'summary': f"{label}: {m['error']}"}
    if m.get('silent'): return {**m, 'summary': f'{label}: digital silence (peak {m["peak_dbfs"]} dBFS): nothing to describe'}
    s = shape(x); words = _adj(m, s)
    res = {'measure': m, 'shape': s, 'attributes': words}
    one_shot = (s.get('dur_s') or m['duration']) <= 2.5 and m['duration'] <= 6
    if one_shot:
        near = nearest_types(s)
        res['sounds_like'] = [{'type': t, 'what': FAMILY.get(t, t), 'confidence': c, 'distance': d} for t, c, d in near[:3]]
        top = res['sounds_like'][0] if res['sounds_like'] else None
        reading = ('clear' if top and top['confidence'] >= 0.6 and top['distance'] < 1.6 else
                   'likely' if top and top['confidence'] >= 0.4 and top['distance'] < 2.5 else 'unsure')
        res['reading'] = reading
        head = (f"most like {top['what']} ({reading}: {int(top['confidence'] * 100)} % of the nearest bank sounds, distance {top['distance']})"
                if top else 'no reference profiles')
        alt = ', '.join(f"{z['what']} ({int(z['confidence'] * 100)} %)" for z in res['sounds_like'][1:])
        res['summary'] = (f"{label}: {m['duration']:.2f} s, " + ', '.join(words) + f"; {head}" + (f'; also: {alt}' if alt else '') +
                          f". Peak {m['peak_dbfs']} dBFS, true peak {m.get('true_peak_dbtp')} dBTP" +
                          (f", note {m['note']} (strongest partial {m['strongest_partial_hz']:.0f} Hz)" if m.get('note') else '') + '.')
    else:
        res['content'] = _content(x)
        sh = (res['content'] or {}).get('shares') or {}
        what = ', '.join(f'{k} {int(v * 100)} %' for k, v in sorted(sh.items(), key=lambda kv: -kv[1]))
        res['summary'] = (f"{label}: {m['duration']:.1f} s of audio ({what or 'unclassified'}; heuristic), "
                          f"{m.get('lufs')} LUFS integrated, true peak {m.get('true_peak_dbtp')} dBTP"
                          + (f", loudness range {m['lra_lu']} LU" if m.get('lra_lu') is not None else '') +
                          f"; overall {', '.join(w for w in words if not w.startswith(('instant', 'quick', 'soft attack', 'slow')))}.")
    res['limits'] = ('the kind of sound is the nearest of the product bank types by measured profile (no model; the references are '
                     'the bank and measured real sounds of each type): a sound '
                     'unlike any of them still gets its closest type, with a low confidence; taste is not measured')
    return res


# ================================================================== match a description (model-free)
WORDS = {   # words of a description -> bank types (English; the client AI translates other languages)
    'click': ['click', 'tap', 'pick'], 'mouse': ['click'], 'button': ['click', 'tap', 'pop_soft'], 'tap': ['tap', 'knock'],
    'finger': ['tap'], 'touch': ['tap'], 'tick': ['tick', 'click'], 'checkbox': ['tick'], 'clock': ['tick'],
    'toggle': ['toggle_on', 'toggle_off'], 'switch': ['toggle_on', 'toggle_off'], 'pop': ['pop', 'pop_soft', 'bubble'],
    'bubble': ['bubble', 'pop', 'drip'], 'blip': ['bubble', 'pop_soft'], 'boop': ['pop_soft'], 'chip': ['pop_soft'],
    'reveal': ['reveal', 'swell'], 'sparkle': ['reveal', 'chime'], 'shimmer': ['reveal', 'chime'], 'magic': ['reveal', 'chime'],
    'shutter': ['shutter'], 'camera': ['shutter'], 'photo': ['shutter'], 'message': ['bubble', 'send'], 'chat': ['bubble', 'send'],
    'send': ['send'], 'sent': ['send'], 'notification': ['notify', 'mallet'], 'notify': ['notify'], 'ding': ['notify', 'mallet'],
    'chime': ['notify', 'chime', 'success'], 'bell': ['notify', 'mallet'], 'ring': ['ring'], 'phone': ['ring', 'answer'],
    'call': ['ring', 'answer'], 'card': ['card'], 'tile': ['card', 'drop'], 'thud': ['card', 'stamp', 'cut_hit'], 'land': ['card', 'drop'],
    'pick': ['pick'], 'drop': ['drop', 'drip', 'sub_drop'], 'snap': ['drop', 'knock'], 'slot': ['drop'], 'stamp': ['stamp'],
    'seal': ['stamp'], 'paper': ['paper'], 'page': ['paper'], 'sheet': ['paper'], 'success': ['success'], 'win': ['success'],
    'done': ['success'], 'error': ['error'], 'wrong': ['error'], 'fail': ['error'], 'scan': ['scan'], 'sweep': ['scan', 'swoosh_up'],
    'whip': ['whip'], 'whoosh': ['whoosh', 'swish', 'whoosh_thump'], 'swoosh': ['swoosh_up', 'swoosh_down', 'whoosh'],
    'swish': ['swish', 'whip'], 'swipe': ['swish'], 'air': ['whoosh', 'swish'], 'transition': ['whoosh', 'whip', 'swell'],
    'impact': ['impact', 'cut_hit'], 'boom': ['impact', 'sub_drop'], 'hit': ['impact', 'cut_hit'], 'punch': ['cut_hit'],
    'kick': ['cut_hit'], 'sub': ['sub_drop', 'cut_hit'], 'bass': ['sub_drop', 'cut_hit'], 'rumble': ['impact'],
    'riser': ['riser'], 'rise': ['riser', 'swoosh_up'], 'tension': ['riser'], 'build': ['riser'], 'key': ['key'],
    'keyboard': ['key', 'typing'], 'keystroke': ['key'], 'typing': ['typing'], 'type': ['typing'], 'knock': ['knock'],
    'wood': ['knock'], 'wooden': ['knock'], 'block': ['knock'], 'plastic': ['knock', 'click'], 'mallet': ['mallet'],
    'glockenspiel': ['mallet'], 'celesta': ['mallet'], 'marimba': ['mallet'], 'xylophone': ['mallet'], 'pluck': ['mallet'],
    'note': ['mallet', 'notify'], 'run': ['chime'], 'arpeggio': ['chime'], 'water': ['drip'], 'drip': ['drip'], 'droplet': ['drip'],
    'cymbal': ['swell'], 'swell': ['swell'], 'reverse': ['swell'], 'glitch': ['glitch'], 'digital': ['glitch'], 'static': ['glitch'],
    'stutter': ['glitch'],
}
ATTR = {   # attribute words -> (measure, test) on the profile / measurements
    'short': lambda s, m: (s.get('dur_s') or 9) < 0.35, 'quick': lambda s, m: (s.get('dur_s') or 9) < 0.35,
    'long': lambda s, m: (s.get('dur_s') or 0) > 0.8, 'soft': lambda s, m: (s.get('attack_ms') or 0) >= 8 or (m.get('peak_dbfs') or 0) < -12,
    'gentle': lambda s, m: (s.get('attack_ms') or 0) >= 8, 'punchy': lambda s, m: (s.get('attack_ms') or 99) <= 15 and (s.get('lo150') or 0) > 0.15,
    'hard': lambda s, m: (s.get('attack_ms') or 99) <= 6, 'crisp': lambda s, m: (s.get('attack_ms') or 99) <= 6 and (s.get('centroid_hz') or 0) > 1500,
    'snappy': lambda s, m: (s.get('attack_ms') or 99) <= 6 and (s.get('t20_ms') or 999) < 80,
    'bright': lambda s, m: (m.get('brightness_hz') or s.get('centroid_hz') or 0) > 2500, 'airy': lambda s, m: (s.get('hi4k') or 0) > 0.3,
    'dark': lambda s, m: (m.get('brightness_hz') or s.get('centroid_hz') or 9e9) < 900, 'warm': lambda s, m: 300 < (s.get('centroid_hz') or 0) < 1500,
    'deep': lambda s, m: (s.get('lo150') or 0) > 0.3, 'low': lambda s, m: (s.get('lo150') or 0) > 0.25 or (s.get('centroid_hz') or 9e9) < 400,
    'high': lambda s, m: (s.get('centroid_hz') or 0) > 2500, 'tonal': lambda s, m: (s.get('tonal') or 0) >= 0.6,
    'pitched': lambda s, m: (s.get('tonal') or 0) >= 0.6, 'noisy': lambda s, m: (s.get('tonal') or 1) < 0.4,
    'rising': lambda s, m: (s.get('glide_st') or 0) >= 3, 'falling': lambda s, m: (s.get('glide_st') or 0) <= -3,
    'ringing': lambda s, m: (s.get('t20_ms') or 0) > 250, 'dry': lambda s, m: (s.get('t40_ms') or 999) < 200,
    'subtle': lambda s, m: (m.get('peak_dbfs') or 0) < -12 or (s.get('dur_s') or 9) < 0.2, 'loud': lambda s, m: (m.get('peak_dbfs') or -99) > -6,
    'quiet': lambda s, m: (m.get('peak_dbfs') or 0) < -20, 'rounded': lambda s, m: (s.get('attack_ms') or 0) >= 10 and (s.get('hi4k') or 1) < 0.1,
    'round': lambda s, m: (s.get('attack_ms') or 0) >= 10 and (s.get('hi4k') or 1) < 0.1,
}
STOP = {'a', 'an', 'the', 'of', 'on', 'in', 'into', 'with', 'and', 'or', 'sound', 'sounds', 'effect', 'like', 'very', 'small',
        'little', 'big', 'single', 'one', 'some', 'that', 'for', 'to', 'it', 'is', 'ui', 'user', 'interface'}


def parse_query(q):
    """(types wanted with weights, attribute words, words not understood)."""
    toks = [t for t in re.findall(r"[a-z]+", str(q or '').lower()) if t not in STOP]
    types, attrs, unknown = {}, [], []
    for t in toks:
        base = t[:-1] if t.endswith('s') and t[:-1] in WORDS else t[:-2] if t.endswith('es') and t[:-2] in WORDS else t
        base = base[:-3] if base.endswith('ing') and base[:-3] in WORDS else base
        if base in WORDS:
            for i, ty in enumerate(WORDS[base]): types[ty] = max(types.get(ty, 0), 1.0 - 0.25 * i)
        elif t in ATTR: attrs.append(t)
        else: unknown.append(t)
    return types, attrs, unknown


def match_profile(prof, meas, query):
    """Score 0..1 of a description against one sound's profile and measurements, with the parts of the reading."""
    types, attrs, unknown = parse_query(query)
    near = dict((t, c) for t, c, _ in nearest_types(prof, k=9))
    kind = max((w * near.get(t, 0.0) for t, w in types.items()), default=None)
    att = [(a, bool(ATTR[a](prof, meas))) for a in attrs]
    parts = []
    if kind is not None: parts.append(min(1.0, kind * 1.6))
    if att: parts.append(sum(ok for _, ok in att) / len(att))
    score = float(np.mean(parts)) if parts else 0.0
    if kind is not None and att: score = 0.65 * min(1.0, kind * 1.6) + 0.35 * sum(ok for _, ok in att) / len(att)
    return round(score, 3), {'types': types, 'attributes': att, 'not_understood': unknown,
                             'kind_score': None if kind is None else round(kind, 3), 'nearest': near}


def verdict(score, understood):
    if not understood: return 'unknown'
    return 'strong' if score >= 0.7 else 'plausible' if score >= 0.5 else 'weak' if score >= 0.3 else 'no match'


def match(x, query, alts=None, label='the sound'):
    """How well a description fits (model-free): the kinds it names against the nearest bank types, its attribute
    words against the measurements. alts = other descriptions to rank against."""
    x = as_stereo(x); s = shape(x); m = measure(x, light=True)
    sc, why = match_profile(s, m, query)
    understood = bool(why['types'] or why['attributes'])
    v = verdict(sc, understood)
    out = {'query': query, 'score': sc, 'verdict': v, 'reading': why, 'shape': s}
    if alts:
        ranked = sorted([(query, sc)] + [(a, match_profile(s, m, a)[0]) for a in alts], key=lambda z: -z[1])
        out['ranking'] = [{'query': q, 'score': v_} for q, v_ in ranked]
        out['rank'] = [q for q, _ in ranked].index(query) + 1
    miss = [a for a, ok in why['attributes'] if not ok]
    out['summary'] = (f'{label} vs "{query}": {v} (score {sc:.2f})' +
                      (f"; kind {why['kind_score']:.2f} from its nearest bank types" if why['kind_score'] is not None else '') +
                      (f"; not true here: {', '.join(miss)}" if miss else '') +
                      (f"; words not understood: {', '.join(why['not_understood'][:6])}" if why['not_understood'] else '') +
                      (f"; ranked {out['rank']} of {len(out['ranking'])}" if alts else '') +
                      ('. Use plain sound words (click, pop, whoosh, knock, chime, hit, riser, water, glitch...) and attributes (short, soft, bright, dark, deep, tonal, rising...).' if not understood else '.'))
    return out


# ================================================================== find the best moments
def onset_curve(m, hop=240):
    """Spectral-flux onset strength on a log-mel spectrogram (5 ms frames): mean positive increase in dB."""
    L = log_mel(m, hop=hop)
    L = np.maximum(L, L.max() - 80)
    mx = np.maximum(np.maximum(L[:-2], L[1:-1]), L[2:]); mx = np.vstack([np.maximum(L[0], L[1]), mx, np.maximum(L[-2], L[-1])])
    d = L[:, 2:] - mx[:, :-2]
    return np.concatenate([np.zeros(2), np.maximum(d, 0).mean(axis=0)])


def mel_fb(n_fft, n_mels, fmin, fmax):
    mel = lambda f: 2595 * np.log10(1 + f / 700.0)
    edges = 700 * (10 ** (np.linspace(mel(fmin), mel(fmax), n_mels + 2) / 2595) - 1)
    f = np.fft.rfftfreq(n_fft, 1 / SR); lo, c, hi = edges[:-2, None], edges[1:-1, None], edges[2:, None]
    return np.maximum(0, np.minimum((f - lo) / (c - lo), (hi - f) / (hi - c)))


def log_mel(m, n_fft=1024, hop=240, n_mels=64, fmin=30, fmax=16000):
    """log-mel power (dB), frame i centred at i * hop / SR."""
    y = np.pad(np.asarray(m, np.float32), (n_fft // 2, n_fft // 2), mode='reflect' if len(m) > n_fft else 'constant')
    n = max(1, 1 + (len(y) - n_fft) // hop)
    fr = np.lib.stride_tricks.as_strided(y, (n, n_fft), (y.strides[0] * hop, y.strides[0]))
    out = np.empty((n_mels, n), np.float32)
    fb, win = mel_fb(n_fft, n_mels, fmin, fmax).astype(np.float32), np.hanning(n_fft).astype(np.float32)
    for a in range(0, n, 4096):
        P = np.abs(np.fft.rfft(fr[a:a + 4096] * win, axis=1)) ** 2
        out[:, a:a + 4096] = 10 * np.log10(fb @ P.T + 1e-12)
    return out


def robust_z(v, size):
    med = medfilt_coarse(v, size); mad = medfilt_coarse(np.abs(v - med), size) * 1.4826
    pos = v[v > 0]; floor = 0.02 * float(np.percentile(pos, 99)) if len(pos) else 1e-6
    return (v - med) / (mad + floor + 1e-9)


def onsets(m, zthr=3.0, min_gap=0.03):
    """Onset times (s) of a mono 48 kHz array, refined to the attack on a 1 ms envelope."""
    m = np.asarray(m, np.float32)
    if len(m) < int(0.1 * SR): return []
    odf = onset_curve(m); z = robust_z(odf, 401)
    loc = (odf == maxfilt(odf, 11)) & (z >= zthr) & (odf > 0)
    e = env_rms(m, 2); out = []
    for i in np.where(loc)[0]:
        ic = int(i * 5); a, b = max(0, ic - 15), min(len(e), ic + 50)
        if b - a < 3: continue
        ip = a + int(np.argmax(e[a:b])); pre = e[max(0, ic - 160):max(0, ic - 40)]
        bed = max(float(np.median(pre)) if len(pre) >= 20 else float(np.percentile(e[:ic + 250], 10)), 1e-5)
        if e[ip] / bed < 1.41: continue
        thr = bed + 0.1 * (e[ip] - bed); j = ip
        while j > max(0, ic - 40) and e[j - 1] >= thr: j -= 1
        t = j / 1000
        if out and t - out[-1] < min_gap: continue
        out.append(round(t, 3))
    return out


def segments(x, max_n=400):
    """Sound events of a recording: [start, end] from each onset (5 ms early) to where its 10 ms envelope falls 30 dB
    under its own peak (or the next onset), with head / tail levels (dB re the trim's peak: -30 or lower is clean)."""
    m = mono(x); on = onsets(m)
    if not on and np.abs(m).max() > 0: on = [0.0]
    e = env_rms(m, 10); out = []
    for k, t in enumerate(on[:max_n]):
        nxt = on[k + 1] if k + 1 < len(on) else len(m) / SR
        a = int(max(0.0, t - 0.005) * 1000); b = int(min(nxt, t + 4.0) * 1000)
        seg = e[a:b]
        if len(seg) < 3: continue
        ip = int(np.argmax(seg)); fall = np.nonzero(seg[ip:] < seg[ip] * 10 ** (-30 / 20))[0]
        end = a + ip + (int(fall[0]) + 15 if len(fall) else len(seg) - ip)
        end = min(end, b)
        y = m[int(a * 48):int(end * 48)]
        if len(y) < 48: continue
        pk = float(np.abs(y).max()) + 1e-12
        head = db(np.sqrt(np.mean(y[:96].astype(np.float64) ** 2)) / pk); tail = db(np.sqrt(np.mean(y[-480:].astype(np.float64) ** 2)) / pk)
        out.append({'start': round(a / 1000, 3), 'end': round(end / 1000, 3), 'head_db': round(head, 1), 'tail_db': round(tail, 1),
                    'peak_dbfs': round(db(pk), 1), 'clean': head <= -20 and tail <= -24})
    return out


def find(x, query=None, like=None, top=5, label='the recording'):
    """The best moments inside a long recording for a description (query) or like an example sound (like: an array).
    Each candidate is a trim (start / end s) scored on its own profile; 'clean' = it starts and ends quietly."""
    if query is None and like is None: raise HearError('give query (a description) or like (an example sound) to look for')
    x = as_stereo(x); segs = segments(x)
    if not segs: return {'found': [], 'summary': f'{label}: no separate sound events found (a continuous bed?)'}
    ref = shape(as_stereo(like)) if like is not None else None
    sc = np.array(refs()['scale']) if ref else None
    res = []
    for sg in segs:
        y = x[int(sg['start'] * SR):int(sg['end'] * SR)]
        s = shape(y)
        if ref is not None:
            d = float(np.sqrt((((_vec(s) - _vec(ref)) / sc) ** 2).sum())); score = round(1.0 / (1.0 + d), 3)
            why = f'distance {d:.2f} to the example'
        else:
            quick = {'peak_dbfs': db(np.abs(y).max()), 'brightness_hz': brightness(mono(y)), 'duration': len(y) / SR}
            score, r = match_profile(s, quick, query); why = f"kind {r['kind_score']}, attributes {[a for a, ok in r['attributes'] if ok]}"
        res.append({**sg, 'score': score, 'why': why, 'length_s': round(sg['end'] - sg['start'], 3)})
    res.sort(key=lambda r: (-(r['score'] + (0.05 if r['clean'] else 0))))
    best = res[:max(1, int(top))]
    what = f'"{query}"' if query else 'the example'
    return {'found': best, 'events': len(segs),
            'summary': f"{label}: {len(segs)} sound events; best for {what}: " +
                       '; '.join(f"{fmt_t(r['start'])}-{fmt_t(r['end'])} (score {r['score']:.2f}{', clean' if r['clean'] else ', ' + ('head cut' if r['head_db'] > -20 else 'tail cut')})" for r in best) + '.'}


# ================================================================== A / B
def _delta_words(a, b, sa, sb):
    out = []
    def num(k, src='m'):
        return (a if src == 'm' else sa).get(k), (b if src == 'm' else sb).get(k)
    la, lb = num('lufs')
    if la is not None and lb is not None and abs(lb - la) >= 1: out.append(f"B is {abs(lb - la):.1f} LU {'louder' if lb > la else 'quieter'}")
    elif a.get('peak_dbfs') is not None and b.get('peak_dbfs') is not None and abs(b['peak_dbfs'] - a['peak_dbfs']) >= 1.5:
        d = b['peak_dbfs'] - a['peak_dbfs']; out.append(f"B peaks {abs(d):.1f} dB {'higher' if d > 0 else 'lower'}")
    ba, bb = num('brightness_hz')
    if ba and bb and abs(math.log2(bb / ba)) >= 0.25: out.append(f"B is {'brighter' if bb > ba else 'darker'} ({ba} -> {bb} Hz)")
    da, dd = num('dur_s', 's')
    if da and dd and abs(dd - da) >= max(0.03, 0.15 * da): out.append(f"B is {'longer' if dd > da else 'shorter'} ({da:.2f} -> {dd:.2f} s)")
    ta, tb = num('attack_ms', 's')
    if ta is not None and tb is not None and abs(tb - ta) >= max(4, 0.4 * max(ta, 1)): out.append(f"B's attack is {'softer' if tb > ta else 'harder'} ({ta:.0f} -> {tb:.0f} ms)")
    ra, rb = num('t20_ms', 's')
    if ra is not None and rb is not None and abs(rb - ra) >= max(15, 0.3 * ra): out.append(f"B rings {'longer' if rb > ra else 'shorter'} (-20 dB at {ra:.0f} -> {rb:.0f} ms)")
    oa, ob = num('tonal', 's')
    if oa is not None and ob is not None and abs(ob - oa) >= 0.15: out.append(f"B is {'more tonal' if ob > oa else 'noisier'} ({oa:.2f} -> {ob:.2f})")
    wa, wb = num('lo150', 's')
    if wa is not None and wb is not None and abs(wb - wa) >= 0.1: out.append(f"B has {'more' if wb > wa else 'less'} low end ({wa:.2f} -> {wb:.2f} under 150 Hz)")
    pa, pb = num('true_peak_dbtp')
    if pb is not None and pb > -1.0 and (pa is None or pa <= -1.0): out.append(f'B goes over -1 dBTP ({pb} dBTP)')
    return out


def compare(a, b, query=None, la='A', lb='B'):
    """A / B two sounds (or two trims): measured differences in words, and which one fits the query better."""
    a, b = as_stereo(a), as_stereo(b)
    ma, mb = measure(a, light=True), measure(b, light=True); sa, sb = shape(a), shape(b)
    diffs = _delta_words(ma, mb, sa, sb)
    out = {'a': {'measure': ma, 'shape': sa}, 'b': {'measure': mb, 'shape': sb}, 'differences': diffs}
    if query:
        qa, qb = match_profile(sa, ma, query)[0], match_profile(sb, mb, query)[0]
        out['query'] = {'text': query, 'a': qa, 'b': qb, 'closer': 'a' if qa > qb + 0.02 else 'b' if qb > qa + 0.02 else 'tie'}
    sim = float(np.sqrt((((_vec(sa) - _vec(sb)) / np.array(refs()['scale'])) ** 2).sum()))
    out['distance'] = round(sim, 2)
    out['summary'] = (f'{la} vs {lb}: ' + ('; '.join(diffs) if diffs else 'no clear measured difference') +
                      f' (profile distance {sim:.2f}: under 1 = near twins, over 3 = different sounds)' +
                      (f"; closer to \"{query}\": {out['query']['closer'].upper() if out['query']['closer'] != 'tie' else 'neither (tie)'} ({out['query']['a']:.2f} vs {out['query']['b']:.2f})" if query else '') + '.')
    return out

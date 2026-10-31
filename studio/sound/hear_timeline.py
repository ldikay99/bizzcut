"""The listening timeline of a whole edit: what sounds when, how loud, on which beat, and whether the sound lands on
the picture - measured on the mix itself, read against what the edit knows (its cuts, its transitions, the sound
events the engine placed, the words being said). numpy only, no model.

  timeline(x, cuts=, sounds=, words=, fps=)  -> events, loudness (momentary / short-term, integrated, LRA, true peak),
                                               silences and stop-downs, beat grid, sync of every cut and of every
                                               placed sound, hits on top of words, a plain-text transcript

How far to trust it:
  events    onsets from spectral flux on a log-mel spectrogram (5 ms frames), refined to the attack on a 1 ms envelope
            in the band where the event stands out most; swells (whooshes, risers) are timed at their peak. Times and
            levels are measurements; 'prominence_db' = the K-weighted rise over the bed just before.
  sync      each cut -> the sound that answers it: OK within one frame, near within 100 ms, swell = a build-up peaking
            within 300 ms, peak = only a level peak within 150 ms, none. 'chance' = what random edit points would score
            with this event density: sync only means something well above chance.
  sounds    each sound the engine placed (sfx events of the plan) -> the onset heard nearest its key moment: the
            offset says whether it landed where it was meant to, and whether it was audible over the mix at all.
  words     a hit (prominence >= 6 dB) that starts inside a word competes with the voice: listed as masking.
"""
import numpy as np

from . import hear as H

SR = H.SR
SYNC_S = 0.25
ACCENT_DB = 6.0
SWELL_RISE_DB = 8.0
PEAK_S, PEAK_RISE_DB = 0.15, 3.0
BED_FLOOR = 10 ** (-80 / 20)
ON_BEAT_S = 0.05
SWELL_TOL_MS = 60.0          # a swell's peak is measured on a smoothed level: its timing is good to about this
SHARED_S = 0.4               # two placed sounds this close: which one is heard is ambiguous, neither is judged


# ------------------------------------------------------------------ events
def _band_envs(x):
    """1 ms max-abs envelopes of the full signal, its lows (< 200 Hz) and its highs (> 2 kHz)."""
    m = H.mono(x).astype(np.float64); n = len(m) // 48
    env = lambda y: np.abs(y[:n * 48]).reshape(n, 48).max(axis=1) + 1e-7
    return {'full': np.abs(np.asarray(x)[:n * 48]).reshape(n, 48, -1).max(axis=(1, 2)) + 1e-7,
            'low': env(H.band(m, hi=200, order=4)), 'high': env(H.band(m, lo=2000, order=4))}


def _attack(envs, tc):
    """refine a detector frame time to the attack in the band where the event stands out most above its bed"""
    ic = int(round(tc * 1000)); res = {}
    for name, e in envs.items():
        a, b = max(0, ic - 15), min(len(e), ic + 50)
        if b - a < 5: continue
        ip = a + int(np.argmax(e[a:b]))
        pre = e[max(0, ic - 160):max(0, ic - 40)]
        bed = max(float(np.median(pre if len(pre) >= 20 else e[:ic + 250])), BED_FLOOR)
        thr = bed + 0.1 * (e[ip] - bed); j, lo = ip, max(0, ic - 40)
        while j > lo and e[j - 1] >= thr: j -= 1
        res[name] = (e[ip] / bed, name, j, ip, bed)
    if not res: return None
    best = max(res.values())
    timing = res['full'] if 'full' in res and res['full'][0] >= 4.0 else best
    return best[0], best[1], timing


def _length_ms(e, i0, ip, bed):
    floor = max(e[ip] * 0.1, bed * 1.41); seg = e[ip:ip + 2000] < floor
    run = np.convolve(seg, np.ones(30, int), 'valid') == 30 if len(seg) >= 30 else np.zeros(0, bool)
    k = int(np.argmax(run)) if run.any() else len(seg)
    return int(min(ip + k - i0, 2000))


def _centroid(m, t, length_s):
    """spectral centroid of what the event adds over the bed just before it (Hz)"""
    a, n = int(t * SR), int(min(max(length_s, 0.03), 0.12) * SR)
    seg = m[a:a + n]; pre = m[max(0, a - int(0.15 * SR)):max(0, a - int(0.01 * SR))]
    if len(seg) < 256: return None
    nf = 4096; f = np.fft.rfftfreq(nf, 1 / SR)
    P = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), nf)) ** 2 / len(seg)
    if len(pre) >= 256:
        Q = np.abs(np.fft.rfft(pre * np.hanning(len(pre)), nf)) ** 2 / len(pre); X = np.maximum(P - Q, 0)
        if X.sum() > 0.2 * P.sum(): P = X
    k = (f >= 20) & (f <= 20000)
    return int((f[k] * P[k]).sum() / (P[k].sum() + 1e-30))


def _kw_db_1ms(x):
    """K-weighted 10 ms power (dB) at 1 ms steps (index i = window starting at i ms)."""
    e = H.k_energy(x, 48)                                         # 1 ms blocks
    c = np.concatenate([[0.0], np.cumsum(e)]); n = len(e)
    st = np.arange(0, max(1, n - 10)); return 10 * np.log10((c[np.minimum(st + 10, n)] - c[st]) / 10 + 1e-12)


def level_envs(x):
    """10 ms RMS (dB, floored at -80) of the full signal and of its highs (> 2 kHz), smoothed over 90 ms."""
    m = H.mono(x).astype(np.float64); n = len(m) // 480
    if n < 3: return {}
    out = {}
    for name, y in (('full', m), ('high', H.band(m, lo=2000, order=4))):
        r = np.maximum(20 * np.log10(np.sqrt(np.mean(y[:n * 480].reshape(n, 480) ** 2, axis=1)) + 1e-9), -80.0)
        out[name] = H.meanfilt(r, 9)
    return out


def _swells(levels, hits):
    """build-ups (whooshes, risers, swells) timed at their peak: the level rising >= 8 dB over 0.25-2 s, mostly
    monotonically, then falling; a peak that is only a hit's attack is skipped"""
    if len(levels.get('full', ())) < 60: return []
    ht = np.array([h['t'] for h in hits]) if hits else np.zeros(0); out = []
    for name, s in levels.items():
        for i in np.where((s == H.maxfilt(s, 31)) & (s > -70))[0]:
            a = max(0, i - 200)
            if i - a < 25: continue
            j = a + int(np.argmin(s[a:i - 15])); rise, dur, after = s[i] - s[j], (i - j) / 100, s[i:i + 100]
            if rise < SWELL_RISE_DB or dur < 0.25 or len(after) < 10 or s[i] - after.min() < 4: continue
            if np.mean(np.diff(s[j:i + 1]) > 0) < 0.6: continue
            t = i / 100
            if len(ht) and np.any(np.abs(ht - (t - 0.03)) < 0.05): continue
            if any(abs(o['t'] - t) < 0.15 for o in out): continue
            out.append({'t': t, 'shape': 'swell', 'band': name, 'contrast_db': round(float(rise), 1), 'prominence_db': round(float(rise), 1),
                        'bed_db': round(float(s[j]), 1), 'rise_ms': int(dur * 1000), 'length_ms': 300})
    return out


def detect_events(x, zthr=3.0, min_contrast_db=3.0, min_gap=0.03, levels=None):
    """Transient onsets + swells of a 48 kHz array -> event dicts (t, shape, band, prominence_db, bed_db, peak_dbfs,
    centroid_hz, length_ms)."""
    m = H.mono(x).astype(np.float32)
    if len(m) < int(0.1 * SR): return []
    odf = H.onset_curve(m); z = H.robust_z(odf, 401)
    loc = (odf == H.maxfilt(odf, 11)) & (z >= zthr) & (odf > 0)
    envs = _band_envs(x); out = []
    for i in np.where(loc)[0]:
        att = _attack(envs, i * 240 / SR)
        if att is None or 20 * np.log10(att[0]) < min_contrast_db: continue
        ratio, bnd, (_, tb, j, ip, bed) = att
        out.append({'t': j / 1000, 'shape': 'hit', 'band': bnd, 'contrast_db': min(20 * np.log10(ratio), 60.0),
                    'z': min(float(z[i]), 99.0), 'length_ms': _length_ms(envs[tb], j, ip, bed)})
    out.sort(key=lambda e: e['t']); merged = []
    for e in out:
        if merged and e['t'] - merged[-1]['t'] < min_gap:
            if e['contrast_db'] > merged[-1]['contrast_db']: merged[-1] = e
            continue
        merged.append(e)
    full = envs['full']
    if len(full) > 5 and full[:50].max() >= 1e-3 and not any(e['t'] < 0.05 for e in merged):
        ip = int(np.argmax(full[:50])); j = int(np.argmax(full[:ip + 1] >= 0.1 * full[ip]))
        merged.insert(0, {'t': j / 1000, 'shape': 'hit', 'band': 'full', 'contrast_db': 60.0, 'z': 0.0,
                          'length_ms': _length_ms(full, j, ip, BED_FLOOR), 'starts_file': True})
    kw = _kw_db_1ms(x)
    for e in merged:
        j = int(round(e['t'] * 1000)); pre = kw[max(0, j - 300):max(0, j - 20)]
        bed = -80.0 if e.get('starts_file') else max(float(np.median(pre)) if len(pre) >= 20 else float(np.percentile(kw[:j + 2000], 10)), -80.0)
        e['prominence_db'] = round(max(0.0, float(kw[j:j + 80].max()) - bed) if j < len(kw) else 0.0, 1); e['bed_db'] = round(bed, 1)
    merged += _swells(levels if levels is not None else level_envs(x), merged)
    merged.sort(key=lambda e: e['t']); xs = H.as_stereo(x)
    for e in merged:
        a = int(e['t'] * SR); b = a + int(max(0.05, min(e['length_ms'] / 1000, 0.3)) * SR)
        e['peak_dbfs'] = round(H.db(np.abs(xs[a:max(b, a + 1)]).max()), 1)
        e['centroid_hz'] = _centroid(m, e['t'], e['length_ms'] / 1000)
        e['t'] = round(float(e['t']), 3); e['contrast_db'] = round(float(e['contrast_db']), 1); e['z'] = round(float(e.get('z', 0)), 1)
    return merged


def level_peak(levels, t, radius=PEAK_S, min_rise=PEAK_RISE_DB):
    """a level peak near t that a transient detector misses (a soft whoosh peaking on a cut)"""
    best = None
    for name, s in levels.items():
        c = int(round(t * 100)); a, b = max(0, c - int(radius * 100)), min(len(s), c + int(radius * 100) + 1)
        if b - a < 3: continue
        i = a + int(np.argmax(s[a:b]))
        if s[i] < s[max(0, i - 30):i + 31].max() or i < 5: continue
        rise = float(s[i] - s[max(0, i - 60):i].min()); after = s[i:i + 31]
        if rise < min_rise or len(after) < 5 or s[i] - after.min() < 2: continue
        if best is None or rise > best['rise_db']: best = {'t': round(i / 100, 3), 'band': name, 'rise_db': round(rise, 1)}
    return best


# ------------------------------------------------------------------ loudness, silences
def loudness(x, energy=None):
    e = H.k_energy(x, SR // 100) if energy is None else energy
    dur = len(x) / SR; r = {'integrated_lufs': None, 'true_peak_dbtp': None, 'lra_lu': None}
    pk = float(np.abs(x).max()) if len(x) else 0.0
    if pk > 0:
        tp = H.true_peak(x); r['true_peak_dbtp'] = round(tp, 1) if tp is not None else None
    if dur >= 0.4:
        tm, M = H.loudness_curve(x, 0.4, 0.1, e); v = H.integrated(x, e)
        r['integrated_lufs'] = round(v, 1) if v is not None else None
        if M.max() > -70: r['max_momentary'] = {'t': round(float(tm[np.argmax(M)]), 2), 'lufs': round(float(M.max()), 1)}
        r['momentary'] = {'t0': round(float(tm[0]), 2), 'dt': 0.1, 'lufs': [round(float(v), 1) for v in M]}
    if dur >= 3.0:
        ts, S = H.loudness_curve(x, 3.0, 0.5, e); k = int(np.argmax(S))
        r['max_short_term'] = {'start': round(float(ts[k]) - 1.5, 2), 'end': round(float(ts[k]) + 1.5, 2), 'lufs': round(float(S[k]), 1)}
        r['short_term'] = {'t0': round(float(ts[0]), 2), 'dt': 0.5, 'lufs': [round(float(v), 1) for v in S]}
    if dur >= 6:
        v = H.lra(x, e); r['lra_lu'] = round(v, 1) if v is not None else None
    a = np.abs(H.as_stereo(x)).max(axis=1); clip = a >= 0.999
    d = np.diff(np.concatenate([[0], clip.astype(np.int8), [0]])); st, en = np.where(d == 1)[0], np.where(d == -1)[0]
    runs = [(int(s), int(e_)) for s, e_ in zip(st, en) if e_ - s >= 3]
    r['clipping'] = {'samples': int(clip.sum()), 'runs': len(runs), 'times': [round(s / SR, 3) for s, _ in runs[:20]]}
    r['silences'] = silences(x, r['integrated_lufs'], e)
    return r


def silences(x, integ, energy=None):
    """gaps >= 0.25 s where the fast (0.1 s) loudness drops 20 LU under the integrated level (or under -60 LUFS);
    'where' = lead-in / tail when the gap touches the start / end"""
    if len(x) < SR // 2: return []
    t, F = H.loudness_curve(x, 0.1, 0.05, energy)
    thr = -60.0 if integ is None else max(-60.0, integ - 20.0)
    low = F < thr; out, dur = [], len(x) / SR
    d = np.diff(np.concatenate([[0], low.astype(np.int8), [0]])); st, en = np.where(d == 1)[0], np.where(d == -1)[0]
    for s, e in zip(st, en):
        if e - s < 5: continue
        a, b = (0.0 if s == 0 else max(0.0, t[s] - 0.05)), (dur if e == len(F) else min(dur, t[e - 1] + 0.05))
        seg = x[int(a * SR):int(b * SR)]; pk = float(np.abs(seg).max()) if len(seg) else 0.0
        g = {'start': round(a, 2), 'end': round(b, 2), 'dur': round(b - a, 2),
             'kind': 'digital silence' if pk < 1e-5 else 'near silence' if float(F[s:e].max()) < -60 else 'drop',
             'level_lufs': round(float(F[s:e].mean()), 1)}
        head, tail = a <= 0.05, b >= dur - 0.05
        if head or tail: g['where'] = 'whole file' if head and tail else 'lead-in' if head else 'tail'
        out.append(g)
    return out


# ------------------------------------------------------------------ beat grid
def _pulse_envs(m):
    L = H.log_mel(m, n_fft=2048, hop=480, n_mels=64, fmin=30, fmax=8000)
    L = np.maximum(L, L.max() - 80); d = np.maximum(np.diff(L, axis=1, prepend=L[:, :1]), 0)
    out = []
    for env in (d.mean(axis=0), d[:6].mean(axis=0)):
        env = np.maximum(env - H.meanfilt(env, 101), 0); out.append(env / (env.std() + 1e-9))
    return out


def _period(env, min_bpm, max_bpm):
    e0 = env - env.mean(); f = np.fft.rfft(e0, 2 * len(e0))
    ac = np.fft.irfft(np.abs(f) ** 2)[:len(e0)]; ac /= ac[0] + 1e-12
    lags = np.arange(int(6000 / max_bpm), min(int(6000 / min_bpm), len(ac) // 2))
    if not len(lags): return None
    prior = np.exp(-0.5 * (np.log2(6000 / lags / 120.0) / 0.9) ** 2)
    sc = (ac[lags] + 0.5 * ac[np.minimum(2 * lags, len(ac) - 1)]) * prior
    k = int(np.argmax(sc)); P = float(lags[k])
    if 0 < k < len(lags) - 1:
        y0, y1, y2 = sc[k - 1], sc[k], sc[k + 1]; P += 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2 + 1e-12)
    return P, float(ac[int(round(P))]), float(sc[k]), ac


def music_grid(m, min_bpm=60, max_bpm=200):
    """tempo (autocorrelation with a soft 120 BPM prior), beats (dynamic programming), how clear the pulse is.
    A voice alone has no steady pulse: confidence 'none' is the normal answer for a talking video without music."""
    none = {'tempo': None, 'beats': [], 'confidence': 'none'}
    if len(m) < 5 * SR: return dict(none, note='too short for a beat grid')
    cands = [(p, env) for env in _pulse_envs(m) for p in [_period(env, min_bpm, max_bpm)] if p]
    if not cands: return dict(none, note='no pulse')
    (P, clarity, _, ac), env = max(cands, key=lambda c: c[0][2])
    win = np.arange(max(1, int(P / 2)), int(2 * P) + 1); pen = 100.0 * np.log(win / P) ** 2
    score, back = env.copy(), np.full(len(env), -1)
    for t in range(int(P / 2), len(env)):
        prev = t - win; ok = prev >= 0
        if not ok.any(): continue
        c = score[prev[ok]] - pen[ok]; j = int(np.argmax(c))
        if c[j] > 0: score[t] += c[j]; back[t] = prev[ok][j]
    t = len(env) - int(P) + int(np.argmax(score[-int(P):])); beats = []
    while t >= 0: beats.append(t); t = back[t]
    beats = np.array(beats[::-1])
    if len(beats) < 4: return dict(none, note='no steady pulse')
    ibi = np.diff(beats); reg = float(np.std(ibi) / np.mean(ibi))
    conf = 'clear' if clarity >= 0.30 and reg < 0.1 else ('weak' if clarity >= 0.15 else 'none')
    return {'tempo': round(6000.0 / P, 1), 'beats': [round(float(b) * 0.01, 2) for b in beats], 'pulse_clarity': round(clarity, 3),
            'beat_regularity': round(reg, 3), 'confidence': conf, 'note': 'beats at 10 ms resolution; tempo may be half / double the felt one'}


# ------------------------------------------------------------------ sync
def _nearest(t, evs, ts, radius):
    if not len(ts): return None
    k = int(np.searchsorted(ts, t)); best = None
    for j in (k - 1, k, k + 1):
        if 0 <= j < len(ts) and abs(ts[j] - t) <= radius and (best is None or abs(ts[j] - t) < abs(ts[best] - t)): best = j
    return None if best is None else evs[best]


def _strong(events):
    if not events: return []
    p = np.array([e['prominence_db'] for e in events]); thr = min(6.0, float(np.percentile(p, 40)))
    return [e for e in events if e['prominence_db'] >= thr]


def _chance(ts, lo, hi, tol):
    if not len(ts): return 0.0
    grid = np.arange(lo, hi, 0.005); k = np.clip(np.searchsorted(ts, grid), 1, max(1, len(ts) - 1))
    d = np.minimum(np.abs(grid - ts[k - 1]), np.abs(grid - ts[np.minimum(k, len(ts) - 1)]))
    return round(float(np.mean(d <= tol)), 3)


def sync(cuts, events, levels=None, frame_s=1 / 30, beats=None):
    """each cut -> the sound that answers it (offset ms: + = the sound after the picture) and the stats"""
    strong = _strong(events); swells = [e for e in events if e['shape'] == 'swell']
    ts = np.array([e['t'] for e in events]); st = np.array([e['t'] for e in strong]); sw = np.array([e['t'] for e in swells])
    items = []; bt = np.asarray(beats) if beats else None
    for c in cuts:
        t = float(c['t']); e, status = None, 'none'
        for evs, arr, rad, name in ((events, ts, frame_s + 1e-6, 'OK'), (strong, st, 0.1, 'near'), (events, ts, 0.1, 'near'), (swells, sw, 0.3, 'swell')):
            e = _nearest(t, evs, arr, rad)
            if e is not None: status = name; break
        if e is None and levels:
            pk = level_peak(levels, t)
            if pk: e, status = {'t': pk['t'], 'prominence_db': pk['rise_db'], 'shape': 'peak'}, 'peak'
        it = {**{k: v for k, v in c.items() if k in ('t', 'kind', 'transition', 'id')}, 'status': status,
              'offset_ms': None if e is None else round((e['t'] - t) * 1000, 1)}
        if e is not None: it['event_prominence_db'] = e.get('prominence_db')
        if bt is not None and len(bt): it['beat_offset_ms'] = round((t - float(bt[int(np.argmin(np.abs(bt - t)))])) * 1000, 1)
        items.append(it)
    n = len(items); stats = {'n': n}
    if n:
        lo, hi = min(i['t'] for i in items) - 1, max(i['t'] for i in items) + 1
        stats.update(within_frame=round(float(np.mean([i['status'] == 'OK' for i in items])), 3),
                     within_100ms=round(float(np.mean([i['status'] in ('OK', 'near') for i in items])), 3),
                     chance_within_frame=_chance(ts, lo, hi, frame_s), chance_within_100ms=_chance(ts, lo, hi, 0.1),
                     no_sound=[i['t'] for i in items if i['status'] == 'none'])
        if bt is not None and len(bt) > 1:
            stats['on_beat'] = round(float(np.mean([abs(i['beat_offset_ms']) <= ON_BEAT_S * 1000 for i in items])), 3)
    return {'items': items, 'stats': stats}


def placed(sounds, events, levels=None, frame_s=1 / 30):
    """each sound the engine placed -> the heard event nearest its key moment (within 120 ms): on time / late / early /
    not heard (masked by the mix, or too quiet). A sound may carry `expect` (s): where this same sound alone is heard
    against its key moment (hear_edit.self_offset); the offset is then measured against that, so it says how far the
    PLACEMENT is off, not how the sound is shaped."""
    ts = np.array([e['t'] for e in events]); out = []
    sw = [e for e in events if e['shape'] == 'swell']; swt = np.array([e['t'] for e in sw])
    keep = ('t', 'sound', 'event', 'clip', 'source', 'swell', 'expect')
    keys = np.array(sorted(float(s['t']) for s in sounds))
    for s in sounds:
        t = float(s['t']); te = t + float(s.get('expect') or 0.0); st = 'not heard'; e = None
        if np.sum(np.abs(keys - t) < SHARED_S) > 1:          # another placed sound within 0.4 s: which one is heard is
            out.append({**{k: v for k, v in s.items() if k in keep}, 'status': 'shared', 'offset_ms': None, 'prominence_db': None})
            continue                                        # ambiguous on a mix, so it is not judged

        if s.get('swell'):                                  # a whoosh / riser is meant to PEAK on its moment
            pk = level_peak(levels, te, radius=0.15, min_rise=2.0) if levels else None
            if pk: e = {'t': pk['t'], 'prominence_db': pk['rise_db']}
            if e is None: e = _nearest(te, sw, swt, 0.15)
            if e is None: e = _nearest(te, events, ts, 0.12)
            tol = max(frame_s * 1000, SWELL_TOL_MS)         # a swell's peak is read on a 90 ms smoothed level
        else:
            e = _nearest(te, events, ts, 0.12)
            if e is None and levels:
                pk = level_peak(levels, te, radius=0.12, min_rise=2.0)
                if pk: e, st = {'t': pk['t'], 'prominence_db': pk['rise_db'], 'peak': True}, 'swell peak'
            tol = frame_s * 1000 + 1
        if e is not None and not e.get('peak'):
            off = (e['t'] - te) * 1000
            st = 'on time' if abs(off) <= tol else 'late' if off > 0 else 'early'
        out.append({**{k: v for k, v in s.items() if k in keep}, 'status': st,
                    'offset_ms': None if e is None else round((e['t'] - te) * 1000, 1),
                    'prominence_db': None if e is None else e.get('prominence_db')})
    return out


def over_words(events, words, sounds=None, stems=None, min_db=ACCENT_DB):
    """effects that land inside a word and compete with the voice. With stems: the effects bus level (K-weighted, the
    loudest 50 ms around the sound) against the voice level (the 300 ms around it): within 3 dB of the voice or over it
    competes. Without stems: only the heard hits within 40 ms of a placed sound (a syllable is never blamed)."""
    if not words or not sounds: return []
    ws = sorted((float(w['s']), float(w['e']), str(w.get('w', ''))) for w in words if 's' in w and 'e' in w)
    starts = np.array([a for a, _, _ in ws]); out = []
    ts = np.array([e['t'] for e in events]) if events else np.zeros(0)
    if stems is not None:
        fe, ve = H.k_energy(stems['fx'], 48), H.k_energy(stems['voice'], 48)       # 1 ms blocks
    for s in sounds:
        t = float(s['t']); k = int(np.searchsorted(starts, t, side='right')) - 1
        if k < 0 or not (ws[k][0] - 0.02 <= t < ws[k][1]): continue
        item = {'t': round(t, 3), 'word': ws[k][2], 'sound': s.get('sound') or s.get('event')}
        if stems is not None:
            i = int(t * 1000); a, b = max(0, i - 20), min(len(fe), i + 60)
            if b - a < 10: continue
            f50 = float(np.convolve(fe[a:b], np.ones(50) / 50, 'valid').max()) if b - a >= 50 else float(fe[a:b].mean())
            v = float(ve[max(0, i - 150):i + 150].mean()) if len(ve) else 0.0
            fx_db, v_db = -0.691 + 10 * np.log10(f50 + 1e-15), -0.691 + 10 * np.log10(v + 1e-15)
            item.update(fx_lufs=round(fx_db, 1), voice_lufs=round(v_db, 1), over_voice_db=round(fx_db - v_db, 1))
            if fx_db - v_db >= -3.0 and v_db > -50: out.append(item)
        else:
            e = _nearest(t, events, ts, 0.04)
            if e is not None and e['shape'] == 'hit' and e['prominence_db'] >= min_db:
                item['prominence_db'] = e['prominence_db']; out.append(item)
    return out


def voice_level(x, words, energy=None):
    """K-weighted level while words are said vs in the pauses between them (>= 0.25 s): how far the bed (music, room,
    effects) sits under the voice. None without words or pauses."""
    if not words: return None
    e = H.k_energy(x, SR // 100) if energy is None else energy; n = len(e)
    talk = np.zeros(n, bool)
    for w in words:
        a, b = int(float(w['s']) * 100), int(float(w['e']) * 100); talk[max(0, a):min(n, b)] = True
    gap = ~talk; ws = sorted((float(w['s']), float(w['e'])) for w in words)
    first, last = (int(ws[0][0] * 100), int(ws[-1][1] * 100)) if ws else (0, n)
    gap[:first] = False; gap[last:] = False
    d = np.diff(np.concatenate([[0], gap.astype(np.int8), [0]])); st, en = np.where(d == 1)[0], np.where(d == -1)[0]
    keep = np.zeros(n, bool)
    for s, e_ in zip(st, en):
        if e_ - s >= 25: keep[s + 5:e_ - 5] = True
    lv = lambda mask: float(-0.691 + 10 * np.log10(e[mask].mean() + 1e-15)) if mask.sum() >= 20 else None
    v, b = lv(talk), lv(keep)
    return {'voice_lufs': None if v is None else round(v, 1), 'pauses_lufs': None if b is None else round(b, 1),
            'bed_under_voice_lu': None if v is None or b is None else round(v - b, 1), 'pause_seconds': round(keep.sum() / 100, 1)}


# ------------------------------------------------------------------ the whole timeline
def timeline(x, cuts=None, sounds=None, words=None, fps=30.0, t0=0.0, detail=True, stems=None):
    """Listen through a mix (see the module doc). cuts [{t, kind?, transition?}], sounds [{t, sound | event}] and words
    [{w, s, e}] are in the same seconds as x (t0 = where x starts in the edit, for the text). stems = {voice, music,
    fx} arrays of the same mix (the edit's own parts): placed sounds are then checked on the effects bus alone, the
    beat grid on the music bed alone, and masking as the effects' level against the voice's."""
    x = H.as_stereo(x); m = H.mono(x); frame = 1.0 / (fps or 30.0)
    e10 = H.k_energy(x, SR // 100); lv = level_envs(x)
    events = detect_events(x, levels=lv)
    loud = loudness(x, e10)
    mus = stems.get('music') if stems else None
    has_music = mus is not None and np.abs(mus).max() > 1e-4
    if detail and (has_music or stems is None): grid = music_grid(H.mono(mus) if has_music else m)
    else: grid = {'tempo': None, 'beats': [], 'confidence': 'none', 'note': 'no music in the edit' if stems is not None else 'skipped'}
    beats = grid['beats'] if grid.get('confidence') in ('clear', 'weak') else None
    r = {'duration': round(len(x) / SR, 3), 'events': events, 'loudness': loud, 'music': grid}
    if cuts: r['sync'] = sync(cuts, events, lv, frame, beats)
    fx = stems.get('fx') if stems else None
    has_fx = fx is not None and np.abs(fx).max() > 1e-5
    if sounds:
        if has_fx:
            fl = level_envs(fx); r['sounds'] = placed(sounds, detect_events(fx, levels=fl), fl, frame)
        else:
            r['sounds'] = placed(sounds, events, lv, frame)
    if words:
        r['over_words'] = over_words(events, words, sounds, stems if has_fx else None)
        r['voice'] = voice_level(x, words, e10) or {}
        if stems is not None and stems.get('voice') is not None: r['voice'].update(stem_levels(stems, words))
    acc = sorted((e for e in events if e['prominence_db'] >= ACCENT_DB and e['bed_db'] > -60), key=lambda e: -e['prominence_db'])
    r['accents'] = [e['t'] for e in acc[:8]]
    r['summary'] = summary(r)
    r['text'] = transcript(r, t0)
    return r


def stem_levels(stems, words):
    """While words are said: the voice, the music and the effects (K-weighted, LUFS scale) and how far the music sits
    under the voice - exact, from the edit's own parts."""
    n = min(len(stems[k]) for k in ('voice', 'music', 'fx') if isinstance(stems.get(k), np.ndarray))
    talk = np.zeros(n // 480, bool)
    for w in words:
        a, b = int(float(w['s']) * 100), int(float(w['e']) * 100); talk[max(0, a):min(len(talk), b)] = True
    out = {}
    for k in ('voice', 'music', 'fx'):
        y = stems.get(k)
        if y is None or np.abs(y).max() < 1e-5 or talk.sum() < 20: out[f'{k}_while_talking_lufs'] = None; continue
        e = H.k_energy(y[:n], 480); m_ = min(len(e), len(talk))
        out[f'{k}_while_talking_lufs'] = round(float(-0.691 + 10 * np.log10(e[:m_][talk[:m_]].mean() + 1e-15)), 1)
    v, mu = out.get('voice_while_talking_lufs'), out.get('music_while_talking_lufs')
    out['music_under_voice_lu'] = round(v - mu, 1) if v is not None and mu is not None else None
    return out


def summary(r):
    lo = r['loudness']; p = [f"{r['duration']:.1f} s, {len(r['events'])} sound events"]
    if lo.get('integrated_lufs') is not None:
        p.append(f"{lo['integrated_lufs']} LUFS integrated, true peak {lo.get('true_peak_dbtp')} dBTP" +
                 (f", loudness range {lo['lra_lu']} LU" if lo.get('lra_lu') is not None else ''))
    g = r['music']
    if g.get('tempo') and g.get('confidence') != 'none': p.append(f"beat grid {g['tempo']} BPM ({g['confidence']} pulse)")
    sy = r.get('sync')
    if sy and sy['stats'].get('n'):
        s = sy['stats']
        p.append(f"cuts: {int(round(s['within_frame'] * s['n']))} of {s['n']} with a sound within one frame, {int(round(s['within_100ms'] * s['n']))} within 100 ms "
                 f"(chance {int(s['chance_within_100ms'] * 100)} %)" + (f"; no sound at {', '.join(H.fmt_t(t) for t in s['no_sound'][:6])}" if s['no_sound'] else ''))
    if r.get('sounds'):
        bad = [s for s in r['sounds'] if s['status'] in ('late', 'early', 'not heard')]
        p.append(f"placed sounds: {len(r['sounds']) - len(bad)} of {len(r['sounds'])} heard on time" + (f"; {len(bad)} late, early or not heard" if bad else ''))
    if r.get('over_words'): p.append(f"{len(r['over_words'])} hit(s) on top of words")
    v = r.get('voice') or {}
    if v.get('music_under_voice_lu') is not None: p.append(f"the music sits {v['music_under_voice_lu']} LU under the voice while it talks")
    elif v.get('bed_under_voice_lu') is not None: p.append(f"the pauses sit {v['bed_under_voice_lu']} LU under the words")
    gaps = [g for g in lo.get('silences', []) if not g.get('where')]
    if gaps: p.append(f"{len(gaps)} silent gap(s) inside: " + ', '.join(f"{H.fmt_t(g['start'])} {g['dur']:.1f} s" for g in gaps[:4]))
    if lo.get('clipping', {}).get('samples'): p.append(f"{lo['clipping']['samples']} clipped samples")
    return '; '.join(p) + '.'


def transcript(r, t0=0.0):
    """one chronological line per notable moment: accents, cuts and how they are answered, placed sounds, gaps"""
    L = [r['summary'], '']; rows = []
    for e in r['events']:
        if e['prominence_db'] >= ACCENT_DB or e['shape'] == 'swell':
            rows.append((e['t'], f"{'swell' if e['shape'] == 'swell' else 'hit  '} {e['prominence_db']:5.1f} dB over the bed, peak {e['peak_dbfs']} dBFS, "
                                 f"{e.get('centroid_hz') or '-'} Hz, {e['band']}"))
    for it in (r.get('sync') or {}).get('items', []):
        rows.append((it['t'], f"CUT{(' (' + it['transition'] + ')') if it.get('transition') else ''}: {it['status']}" + (f", sound {it['offset_ms']:+.0f} ms" if it['offset_ms'] is not None else '')))
    for s in r.get('sounds') or []:
        rows.append((s['t'], f"placed {s.get('sound') or s.get('event')}: {s['status']}" + (f" ({s['offset_ms']:+.0f} ms)" if s['offset_ms'] is not None else '')))
    for w in r.get('over_words') or []:
        lvl = f"{w['over_voice_db']:+.1f} dB vs the voice" if w.get('over_voice_db') is not None else f"{w.get('prominence_db')} dB over the bed"
        rows.append((w['t'], f"{w.get('sound') or 'sound'} on the word \"{w['word']}\" ({lvl})"))
    for g in r['loudness'].get('silences', []):
        rows.append((g['start'], f"{g['kind']} {g['dur']:.2f} s" + (f" ({g['where']})" if g.get('where') else '')))
    for t, line in sorted(rows, key=lambda z: z[0])[:300]:
        L.append(f'{H.fmt_t(t + t0)}  {line}')
    return '\n'.join(L)

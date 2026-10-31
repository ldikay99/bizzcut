"""Does each bank sound sound like what its name says, and how close is it to a real one? (measured, no model)

The yardstick is a set of REAL sounds of every kind: CC0 recordings and CC0 finished effects, measured once
(studio/sound/real_refs.json keeps only their numbers and each file's provenance: source page, licence, sha256; the
audio itself is not part of the product). For every bank file:

  features(y)          the profile of hear.shape (length, attack, t20, centroid, lows, highs, tonal share, glide) plus
                       what separates a finished sound from a synthetic one: spectral flatness, air (8-14 kHz share),
                       envelope micro-variation, energy in the strongest partials, darkening during the decay and the
                       share of the energy in the tail
  read(y)              the kinds of the nearest real sounds (distance-weighted kNN): "the classifier reads it as ..."
  distance(y, kind)    standardised distance to the 3 nearest real sounds of its own kind (0 = indistinguishable)
  audit(folder)        both for every file, per type and overall: match rate (first / first three / family) and the
                       mean distance; `python -m studio sound audit [--before <folder>]` prints the table

A kind's family groups names whose real sounds overlap by nature (a click and a key, a whoosh and a swish): a reading
inside the family is right in kind, a reading outside it means the name lies.
"""
import json
from pathlib import Path

import numpy as np

SR = 48000
HERE = Path(__file__).resolve().parent
REAL = HERE / 'real_refs.json'
FEATS = ('dur', 'attack', 't20', 'centroid', 'lo150', 'hi4k', 'tonal', 'glide', 'flatness', 'air', 'rough', 'peaks',
         'darken', 'tail')
FAMILIES = {
    'press': ('click', 'key', 'pick', 'toggle_on', 'toggle_off', 'tick', 'tap', 'drop', 'shutter'),
    'body': ('knock', 'card', 'stamp', 'tap', 'drop', 'cut_hit'),
    'pop': ('pop', 'pop_soft', 'bubble', 'drip'),
    'air': ('whoosh', 'swish', 'whip', 'send', 'swoosh_up', 'swoosh_down', 'whoosh_thump', 'paper'),
    'tone': ('notify', 'ring', 'answer', 'success', 'error', 'mallet', 'chime', 'reveal', 'tick'),
    'cinema': ('impact', 'sub_drop', 'cut_hit', 'whoosh_thump', 'riser', 'swell'),
    'build': ('riser', 'swell', 'swoosh_up', 'scan'),
    'digital': ('glitch', 'scan', 'error'),
    'texture': ('paper', 'typing', 'key'),
}


def family_ok(name_kind, read_kind):
    if name_kind == read_kind: return True
    return any(name_kind in m and read_kind in m for m in FAMILIES.values())


def _env(m, win, hop):
    c = np.concatenate([[0.0], np.cumsum(m * m)]); n = len(m)
    mid = np.arange(0, n, hop); a, b = np.clip(mid - win // 2, 0, n), np.clip(mid + win // 2, 0, n)
    return np.sqrt((c[b] - c[a]) / np.maximum(b - a, 1) + 1e-20)


def trim(y, floor_db=-60.0):
    """The sound without leading / trailing silence (a recording's room tone before the hit is not the sound)."""
    y = np.asarray(y, np.float64)
    if y.ndim > 1: y = y.mean(1)
    if not len(y) or np.abs(y).max() <= 0: return y
    e = 20 * np.log10(_env(y, 96, 48) / (_env(y, 96, 48).max()) + 1e-12)
    live = np.nonzero(e > floor_db)[0]
    if not len(live): return y
    a = max(0, live[0] * 48 - 480); b = min(len(y), (live[-1] + 1) * 48 + 480)
    return y[a:b]


def features(y):
    """The 14 numbers of a one-shot (mono or stereo float, 48 kHz)."""
    from . import hear as H
    m = trim(y)
    if len(m) < 256 or np.abs(m).max() <= 0: return None
    s = H.shape(m.astype(np.float32))
    e2 = 20 * np.log10(_env(m, 96, 96) + 1e-12)                          # 2 ms envelope
    k = 9; sm = np.convolve(e2, np.ones(k) / k, 'same')                   # 18 ms smoothed
    top = e2.max(); ip = int(np.argmax(e2)); live = (e2 > top - 40) & (np.arange(len(e2)) > ip + k)
    rough = float(np.std((e2 - sm)[live])) if live.sum() > 8 else 0.0
    # spectrum of the active part
    nf = 2048; hop = 512; act = []
    for i in range(0, max(1, len(m) - nf), hop):
        fr = m[i:i + nf]
        if len(fr) < nf: fr = np.pad(fr, (0, nf - len(fr)))
        act.append(np.abs(np.fft.rfft(fr * np.hanning(nf))) ** 2)
    if not act:
        act = [np.abs(np.fft.rfft(np.pad(m, (0, max(0, nf - len(m))))[:nf] * np.hanning(nf))) ** 2]
    P = np.array(act); en = P.sum(1); keep = en >= en.max() * 1e-3
    f = np.fft.rfftfreq(nf, 1 / SR); Pm = P[keep].mean(0) + 1e-20
    band = (f >= 100) & (f <= 12000)
    flat = float(np.exp(np.mean(np.log(Pm[band]))) / np.mean(Pm[band]))
    air = float(10 * np.log10(Pm[(f >= 8000) & (f <= 14000)].sum() / Pm.sum() + 1e-9))
    srt = np.sort(Pm[band])[::-1]
    # partial peaks: local maxima, the 8 strongest, share of the in-band energy within +-1 bin of them
    pk = np.nonzero((Pm[1:-1] > Pm[:-2]) & (Pm[1:-1] >= Pm[2:]) & band[1:-1])[0] + 1
    pk = pk[np.argsort(Pm[pk])[::-1][:8]]
    peaks = float(sum(Pm[max(0, i - 1):i + 2].sum() for i in pk) / (Pm[band].sum() + 1e-20)) if len(pk) else 0.0
    # darkening: centroid of the first loud frames vs the later live frames (octaves; negative = darker as it decays)
    cen = (P * f).sum(1) / (P.sum(1) + 1e-20); lv = np.nonzero(keep)[0]
    darken = float(np.log2((np.median(cen[lv[len(lv) // 2:]]) + 1) / (np.median(cen[lv[:max(1, len(lv) // 4)]]) + 1))) if len(lv) >= 4 else 0.0
    # tail: energy share after the -20 dB point
    lin = 10 ** (e2 / 10); t20 = np.nonzero((e2 < top - 20) & (np.arange(len(e2)) > ip))[0]
    tail = float(lin[t20[0]:].sum() / lin.sum()) if len(t20) else 0.0
    g = lambda k_, d: d if s.get(k_) is None else float(s[k_])
    return {'dur': g('dur_s', 0.2), 'attack': g('attack_ms', 5.0), 't20': g('t20_ms', 80.0), 'centroid': g('centroid_hz', 1500.0),
            'lo150': g('lo150', 0.1), 'hi4k': g('hi4k', 0.1), 'tonal': g('tonal', 0.4), 'glide': g('glide_st', 0.0),
            'flatness': round(flat, 4), 'air': round(air, 2), 'rough': round(rough, 3), 'peaks': round(peaks, 4),
            'darken': round(darken, 3), 'tail': round(tail, 4)}


def vec(F):
    """Feature dict -> vector in the space the distances are measured in (logs where perception is logarithmic)."""
    return np.array([np.log(max(F['dur'], 0.005)), np.log1p(F['attack']), np.log1p(F['t20']), np.log(max(F['centroid'], 50)),
                     F['lo150'], F['hi4k'], F['tonal'], np.clip(F['glide'], -24, 24) / 12, np.log(max(F['flatness'], 1e-4)),
                     np.clip(F['air'], -60, 0) / 10, min(F['rough'], 6.0), F['peaks'], np.clip(F['darken'], -3, 3), F['tail']])


_R = {}


def refs():
    if 'r' not in _R:
        R = json.loads(REAL.read_text(encoding='utf-8'))
        V = np.array([vec(r['features']) for r in R['rows']])
        sc = np.maximum(V.std(0), 1e-3)
        _R['r'] = (R['rows'], V / sc, sc)
    return _R['r']


def read(F, k=7):
    """[(kind, confidence)] of the nearest real sounds."""
    rows, V, sc = refs(); v = vec(F) / sc
    d = np.sqrt(((V - v) ** 2).sum(1)); order = np.argsort(d)[:k]; votes = {}
    for i in order: votes[rows[i]['kind']] = votes.get(rows[i]['kind'], 0.0) + 1.0 / (0.25 + d[i])
    tot = sum(votes.values()) or 1.0
    return sorted(((t, round(w / tot, 2)) for t, w in votes.items()), key=lambda z: -z[1])


def distance(F, kind, k=3):
    """Mean standardised distance to the k nearest real sounds of `kind` (None when there are none)."""
    rows, V, sc = refs(); idx = [i for i, r in enumerate(rows) if r['kind'] == kind]
    if not idx: return None
    d = np.sort(np.sqrt(((V[idx] - vec(F) / sc) ** 2).sum(1)))[:k]
    return round(float(d.mean()), 3)


def ceiling():
    """How well the yardstick separates the kinds at all: every real sound read against the others (leave one out).
    A bank sound cannot be expected to read better than real sounds of its own kind do."""
    rows, V, sc = refs(); out = []
    for i, r in enumerate(rows):
        d = np.sqrt(((V - V[i]) ** 2).sum(1)); d[i] = np.inf; order = np.argsort(d)[:7]; votes = {}
        for j in order: votes[rows[j]['kind']] = votes.get(rows[j]['kind'], 0.0) + 1.0 / (0.25 + d[j])
        top = [t for t, _ in sorted(votes.items(), key=lambda z: -z[1])][:3]
        same = [j for j, q in enumerate(rows) if q['kind'] == r['kind'] and j != i]
        dist = float(np.sort(d[same])[:3].mean()) if same else None
        out.append({'name': r['kind'], 'kind': r['kind'], 'read': top[0], 'top3': top, 'first': top[0] == r['kind'],
                    'in3': r['kind'] in top, 'family': family_ok(r['kind'], top[0]), 'distance': dist})
    return summary(out)


def audit(folder=None, log=None):
    from . import bank as B
    folder = Path(folder or B.BANK); rows = []
    for p in sorted(folder.glob('*.wav'), key=lambda p: (p.stem.rsplit('_', 1)[0], int(p.stem.rsplit('_', 1)[1]))):
        kind = p.stem.rsplit('_', 1)[0]
        F = features(B.read_wav(p))
        if F is None: continue
        rd = read(F); top = [t for t, _ in rd[:3]]
        rows.append({'name': p.stem, 'kind': kind, 'read': rd[0][0], 'top3': top, 'first': rd[0][0] == kind,
                     'in3': kind in top, 'family': family_ok(kind, rd[0][0]), 'distance': distance(F, kind), 'features': F})
    return summary(rows)


def summary(rows):
    kinds = {}
    for r in rows: kinds.setdefault(r['kind'], []).append(r)
    per = {}
    for k, rs in kinds.items():
        ds = [r['distance'] for r in rs if r['distance'] is not None]
        per[k] = {'n': len(rs), 'first': sum(r['first'] for r in rs), 'in3': sum(r['in3'] for r in rs),
                  'family': sum(r['family'] for r in rs), 'distance': round(float(np.mean(ds)), 3) if ds else None,
                  'reads': sorted({r['read'] for r in rs})}
    ds = [r['distance'] for r in rows if r['distance'] is not None]; n = max(1, len(rows))
    return {'rows': rows, 'per_kind': per, 'first_pct': round(100 * sum(r['first'] for r in rows) / n, 1),
            'in3_pct': round(100 * sum(r['in3'] for r in rows) / n, 1), 'family_pct': round(100 * sum(r['family'] for r in rows) / n, 1),
            'distance': round(float(np.mean(ds)), 3) if ds else None, 'files': len(rows)}

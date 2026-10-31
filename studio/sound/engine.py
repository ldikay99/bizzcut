"""The sound engine: semantic events -> a mixed, mastered sfx track (the owner's kit engine, generalised).

1. RESOLVE: each event (`{"t", "event", "gain_db"?, "pan"?, "dur"?, "serie"?}`) becomes the bank sounds of its preset
   (studio/sound/presets.py EVENTS), or nothing (a deliberate silence). A private sound pack, when given, wins over
   the bank for the events (or bank types) its sounds are assigned to.
2. THIN: minimum spacing per type, fatigue on repeats, masking by priority, at most 3 one-shots per 300 ms, typing
   runs merged. Designed series (`serie`, gestures like a double click) are kept whole.
3. PLACE: every one-shot lands with its PEAK on its event's sample (sync within a fraction of a millisecond), on its
   bus, with per-instance micro-variation (pitch by band-limited resampling, level, pan) from a fixed seed, never the
   same variation twice in a row.
4. MASTER: high-pass 35 Hz, gentle 2:1 compression, FIXED gain (the same click sounds the same in every video), true
   peak ceiling -1.5 dBTP (the limiter only acts when needed), 10 ms fades.
"""
import random

import numpy as np

from . import bank as B, dsp
from .presets import BUSES, CEILING_DBTP, MASTER_GAIN_DB, PRESETS, PROFILE, THINNING, canonical

SR = 48000


def _num(v, d=0.0):
    try: return float(v)
    except (TypeError, ValueError): return d


# ================================================================== resolve
def resolve(cues, pack=None):
    """Events -> (sounds, silent by design, unknown). A sound: {t, type, event, db, pan, dur?, serie?, pack?}."""
    out, silent, unknown = [], [], []
    for c in cues or []:
        if not isinstance(c, dict): continue
        ev = canonical(c.get('event', c.get('type')))
        if ev is None: unknown.append(c); continue
        base = {'t': _num(c.get('t')), 'db': _num(c.get('gain_db', c.get('db', 0))), 'pan': float(np.clip(_num(c.get('pan')), -1, 1)), 'event': ev}
        if c.get('dur') is not None: base['dur'] = max(0.05, _num(c.get('dur'), 0.5))
        if c.get('serie'): base['serie'] = True
        if ev.startswith('pack:'):                                       # a pack sound by its free name
            files = pack.by_name(ev[5:]) if pack else []
            if files: out.append({**base, 'type': pack.kind_of(ev[5:]), 'pack': files})
            else: unknown.append(c)
            continue
        if ev.startswith('ui:'):                                         # a sound of the CC0 interface set
            from . import uiset
            files = uiset.files(ev, c.get('family'))
            if files: out.append({**base, 'type': uiset.kind_of(ev), 'pack': files})
            else: unknown.append(c)
            continue
        p = PRESETS.get(ev, (ev, {}))                                    # a bank type used as an event passes through
        if p is None: silent.append(c); continue
        gesture = isinstance(p, list)
        for kind, extra in (p if gesture else [p]):
            s = {**base, 'type': kind, 'db': base['db'] + extra.get('db', 0), 't': base['t'] + extra.get('dt', 0)}
            if gesture or extra.get('serie'): s['serie'] = True
            if pack:
                files = pack.for_event(ev) or pack.for_event(kind)
                if files: s['pack'] = files
            out.append(s)
    return sorted(out, key=lambda s: s['t']), silent, unknown


# ================================================================== thin
def thin(sounds):
    """Thinning like an editor: spacing per type, fatigue, masking by priority, maximum density, merged typing runs.
    Returns (sounds kept, report [(reason, sound)])."""
    R, report = THINNING, []
    pf = lambda s: PROFILE[s['type']]
    beds, rest = [s for s in sounds if s['type'] == 'typing'], [s for s in sounds if s['type'] != 'typing']
    joined = []
    for s in sorted(beds, key=lambda s: s['t']):                         # 1) typing: join runs that touch
        if joined and s['t'] <= joined[-1]['t'] + joined[-1].get('dur', 0.5) + R['typing_join']:
            u = joined[-1]; u['dur'] = max(u.get('dur', 0.5), s['t'] + s.get('dur', 0.5) - u['t']); report.append(('joined', s))
        else:
            joined.append(dict(s))
    keep, last = [], {}
    for s in rest:                                                       # 2) minimum spacing per type
        if not s.get('serie') and s['type'] in last and s['t'] - last[s['type']] < pf(s)['sep'] - 1e-6:
            report.append(('spacing', s)); continue
        last[s['type']] = s['t']; keep.append(dict(s))
    run = {}
    for s in keep:                                                       # 3) fatigue on repeats
        t0, n = run.get(s['type'], (-9, 0))
        n = n + 1 if s['t'] - t0 < R['fatigue_window'] else 0
        run[s['type']] = (s['t'], n)
        if n and not s.get('serie'):
            d = min(R['fatigue_max'], n * R['fatigue_db']); s['db'] -= d; report.append((f'fatigue -{d:.0f} dB', s))
    drop = set()
    for i, s in enumerate(keep):                                         # 4) masking by priority (a series covers no one)
        near = [o for o in keep if o is not s and not o.get('serie') and pf(o)['prio'] < pf(s)['prio'] and abs(o['t'] - s['t']) < R['move_clash']]
        if pf(s)['bus'] == 'movement' and near:
            drop.add(i); report.append(('clash with ' + near[0]['type'], s)); continue
        if not s.get('serie') and any(abs(o['t'] - s['t']) < R['mask_window'] for o in near):
            s['db'] -= R['mask_db']; report.append((f"masked by {near[0]['type']} -{R['mask_db']:.0f} dB", s))
    keep = [s for i, s in enumerate(keep) if i not in drop]
    out = set()                                                          # 5) density: a series of one type is ONE gesture
    for s in keep:
        win = [j for j, o in enumerate(keep) if j not in out and s['t'] <= o['t'] < s['t'] + R['density_window']]
        count = lambda w: len({('serie', keep[j]['type']) if keep[j].get('serie') else j for j in w})
        while count(win) > R['density_max']:
            cand = [j for j in win if not keep[j].get('serie')]
            if not cand: break
            j = max(cand, key=lambda j: (pf(keep[j])['prio'], keep[j]['t']))
            out.add(j); win.remove(j); report.append(('density', keep[j]))
    keep = [s for i, s in enumerate(keep) if i not in out]
    return sorted(joined + keep, key=lambda s: s['t']), report


# ================================================================== place
def _typing_run(s, rnd, bed):
    """A continuous stretch of real typing with 40 / 90 ms fades, picked among the most even parts of the bed."""
    d = int(s.get('dur', 0.5) * SR); w = int(0.125 * SR)
    if d >= len(bed) - w:                                                 # longer than the bed: loop it with crossfades
        reps = d // (len(bed) - w) + 2; y = np.zeros(reps * len(bed), np.float32); i = 0
        xf = np.sin(np.linspace(0, np.pi / 2, w)) ** 2
        for _ in range(reps):
            seg = bed.copy(); seg[:w] *= xf; seg[-w:] *= xf[::-1]; y[i:i + len(seg)] += seg; i += len(seg) - w
        y = y[:d].copy()
    else:
        vr = np.array([np.sqrt(np.mean(bed[i:i + w] ** 2)) for i in range(0, len(bed) - w, w)])
        nv = max(1, -(-d // w)); vdb = 20 * np.log10(vr + 1e-9)
        cand = sorted(range(max(1, len(vdb) - nv)), key=lambda i: -vdb[i:i + nv].min())[:3]
        off = rnd.choice(cand) * w; y = bed[off:off + d].copy()
    fi, fo = min(int(0.04 * SR), len(y) // 3), min(int(0.09 * SR), len(y) // 3)
    if fi: y[:fi] *= np.sin(np.linspace(0, np.pi / 2, fi)) ** 2
    if fo: y[-fo:] *= np.cos(np.linspace(0, np.pi / 2, fo)) ** 2
    return y


def place(sounds, duration, seed=11, folder=B.BANK):
    """Every sound at its exact sample (anchored on its peak) on its bus. Returns ({bus: [N, 2]}, placed list with
    the chosen variation, gain, pan, pitch and the sample its peak landed on)."""
    rnd = random.Random(seed); n = int(round(duration * SR)) + SR
    buses = {b: np.zeros((n, 2), np.float32) for b in BUSES}; last = {}; placed = []
    for s in sounds:
        kind = s['type']; pf = PROFILE[kind]
        if kind == 'typing':
            src = s['pack'][0] if s.get('pack') else None
            bed = B.sample(src.stem, src.parent)[0] if src else B.sample((B.options('typing', folder) or ['typing_1'])[0], folder)[0]
            y, pk, name = _typing_run(s, rnd, bed), 0, (src.name if src else 'typing_run')
        else:
            if s.get('pack'): ops = list(s['pack']); load = lambda p: B.sample(p.stem, p.parent)
            else: ops = B.options(kind, folder); load = lambda nm: B.sample(nm, folder)
            if not ops: continue
            pick = rnd.choice([o for o in ops if o != last.get(kind)] or ops); last[kind] = pick
            y, pk = load(pick); name = str(getattr(pick, 'name', pick))
        st = rnd.uniform(-1, 1) * pf['var_pitch']
        if abs(st) > 0.01 and kind != 'typing':
            y, f = dsp.pitch(y, st); pk = int(round(pk / f))
        g = 10 ** ((pf['db'] + s.get('db', 0) + BUSES[pf['bus']] + rnd.uniform(-1, 1) * pf['var_db']) / 20)
        pan = float(np.clip(s.get('pan', 0) + rnd.uniform(-1, 1) * pf['var_pan'], -0.8, 0.8))
        gl, gr = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        start = int(round(s['t'] * SR)) - pk
        a, b = max(0, start), min(n, start + len(y))
        if b <= a: continue
        seg = y[a - start:b - start] * np.float32(g)
        bus = buses[pf['bus']]; bus[a:b, 0] += seg * gl; bus[a:b, 1] += seg * gr
        placed.append({**{k: v for k, v in s.items() if k != 'pack'}, 'file': name, 'gain_db': round(20 * np.log10(g), 2), 'pan': round(pan, 3),
                       'pitch': round(st, 3), 'peak_at': (start + pk) / SR})
    return buses, placed


# ================================================================== master
def master(st, gain_db=MASTER_GAIN_DB, ceiling=CEILING_DBTP):
    """HP 35 Hz + gentle compression + FIXED gain + true-peak ceiling (limiter only if needed) + 10 ms fades."""
    st = dsp.filt(st, hp=35, hp_order=1)
    st = dsp.compress(st, -20.0, 2.0, 4, 120)                             # on the pre-gain bus, like the kit
    st = st * np.float32(10 ** (gain_db / 20)); limited = False
    if len(st) and dsp.true_peak_db(st) > ceiling:
        st = dsp.limit(st, ceiling - 0.5); limited = True
        tp = dsp.true_peak_db(st)
        if tp > ceiling: st = st * np.float32(10 ** ((ceiling - tp) / 20))
    return dsp.fades(st, 10), limited


def mix(cues, duration, pack=None, seed=11, folder=B.BANK, stems=False):
    """Events -> (stereo [N, 2] mastered sfx track, report). report: counts, the placed sounds, thinning changes,
    silences, unknown events, loudness / true peak, and the bus stems (pre-master, with the fixed gain) if asked."""
    sounds, silent, unknown = resolve(cues, pack)
    sounds, changes = thin(sounds)
    buses, placed = place(sounds, duration, seed, folder)
    n = int(round(duration * SR))
    pre = sum(buses.values())[:n].copy() if buses else np.zeros((n, 2), np.float32)
    st, limited = master(pre)
    rep = {'events': len(cues or []), 'sounds': len(placed), 'silent': len(silent), 'unknown': sorted({str(c.get('event')) for c in unknown}),
           'thinning': [(r, s['type'], round(s['t'], 3)) for r, s in changes], 'placed': placed, 'limited': limited,
           'lufs': round(dsp.loudness(st), 1) if len(st) else -70.0, 'true_peak_db': round(dsp.true_peak_db(st), 2) if len(st) else -120.0}
    if stems:
        g = np.float32(10 ** (MASTER_GAIN_DB / 20))
        rep['stems'] = {b: x[:n] * g for b, x in buses.items() if np.abs(x).max() > 0}
    return st, rep

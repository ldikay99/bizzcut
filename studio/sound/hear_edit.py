"""What the edit knows about its own sound, for the listening tools: the cuts and their transitions, the sounds the
engine places (with the moment each one is meant to land on), the words being said, the targets of the mix - and the
edit's mix as exact parts (voice, music, effects) built by the same chain as the export (studio.soundtrack).

Nothing here changes the project: the parts are built in a scratch folder that is removed afterwards; the voice stage
reuses (and refreshes) the same content-keyed cache as the editor's live soundtrack (<cut>.studio/soundtrack_cache).
"""
import json, os, shutil, tempfile
from pathlib import Path

import numpy as np

from . import hear as H

SR = H.SR


def _read_json(p):
    try: return json.loads(Path(p).read_text(encoding='utf-8'))
    except (OSError, ValueError, TypeError): return None


def cut_timeline(cut):
    """The cut's timeline (cut.timeline.json next to the cut): fps, duration, cut points."""
    t = _read_json(Path(cut).with_name(Path(cut).stem + '.timeline.json')) or {}
    return {'fps': float(t.get('fps') or 30.0), 'duration': float(t.get('duration') or 0.0),
            'cuts': [float(c) for c in t.get('cuts') or []], 'segments': t.get('segments') or []}


def words_of(path):
    w = _read_json(path) if path else None
    if isinstance(w, dict): w = w.get('words') or []
    return [x for x in (w or []) if isinstance(x, dict) and 's' in x and 'e' in x]


_SELF = {}


def self_offset(name, kw):
    """Where the listening timeline hears this engine sound when it is alone, relative to its key moment (s): the
    first onset of a hit, the level peak of a swell. Sync is then judged against the sound's own shape (an impact's
    first grain, a whoosh's smoothed peak), not against an ideal one. Cached per sound; None when it cannot render."""
    from .. import sfx as SFX
    from . import hear_timeline as T
    key = (name, json.dumps(kw, sort_keys=True, default=str))
    if key in _SELF: return _SELF[key]
    v = None
    try:
        items = tuple(sorted({**{k: (tuple(x) if isinstance(x, list) else x) for k, x in kw.items()}, 'seed': 0}.items()))
        y = H.mono(SFX._synth(name, items)); pad = int(0.5 * SR)
        x = np.zeros(pad + len(y) + pad, np.float32); x[pad:pad + len(y)] = y; x = np.stack([x, x], 1)
        mom = SFX.moment(name, kw) if name in SFX.MOMENT else 0.0
        if name in SFX.MOMENT:
            pk = T.level_peak(T.level_envs(x), 0.5 + mom, radius=0.3, min_rise=2.0)
            v = None if pk is None else round(pk['t'] - (0.5 + mom), 3)
        else:
            ev = T.detect_events(x)
            v = round(ev[0]['t'] - 0.5, 3) if ev else None
    except Exception:
        v = None
    _SELF[key] = v
    return v


def planned_sounds(plan_path, cut):
    """Every sound the engine will mix for this plan: [{t (the moment it is meant to land: a swell's peak, a hit's
    onset), start (file start), sound, event?, gain_db}]. Uses the export's own sound_parts (studio.render)."""
    from .. import sfx as SFX
    from ..render import load_plan, plan_meta, sound_parts
    from .. import media_clip as MC
    meta = plan_meta(plan_path); pl = load_plan(plan_path)
    try: MC.attach(pl, cut)
    except Exception: pass
    ev, mcfg, lane = sound_parts(pl, meta); out = []
    for t, name, kw, g in ev:
        kw = dict(kw or {})
        if name == 'bank':
            out.append({'t': round(float(t), 3), 'start': round(float(t), 3), 'sound': str(kw.get('event') or 'bank'), 'event': kw.get('event'), 'gain_db': round(float(g), 1)})
        else:
            key = float(t) + (SFX.moment(name, kw) if name in SFX.MOMENT else 0.0)
            ex = self_offset(name, kw)
            out.append({'t': round(key, 3), 'start': round(float(t), 3), 'sound': name, 'gain_db': round(float(g), 1),
                        **({'swell': True} if name in SFX.MOMENT else {}), **({'expect': ex} if ex else {})})
    return sorted(out, key=lambda s: s['t']), meta, mcfg


def transitions(plan_path, cuts, tol=0.12):
    """{cut time: transition effect} for clips of the transitions row that sit on a cut (their `at`)."""
    p = _read_json(plan_path) or {}; out = {}
    for c in p.get('effects') or []:
        if not isinstance(c, dict) or c.get('enabled') is False: continue
        tr = str(c.get('track', '')).split('-')[0]
        if tr != 'transitions' and 'at' not in c: continue
        try: at = float(c.get('at', c.get('start')))
        except (TypeError, ValueError): continue
        near = [k for k in cuts if abs(k - at) <= tol]
        if near: out[min(near, key=lambda k: abs(k - at))] = str(c.get('fx'))
    return out


def context(cut, plan_path, words_path=None):
    """Everything the critique and the timeline read about an edit."""
    tl = cut_timeline(cut)
    sounds, meta, mcfg = planned_sounds(plan_path, cut)
    tr = transitions(plan_path, tl['cuts'])
    loud = meta.get('loudness', 'loud')
    from ..master import PRESETS
    target = PRESETS.get(loud, -10.0) if isinstance(loud, str) else float(loud)
    return {'fps': tl['fps'], 'duration': tl['duration'], 'cuts': [{'t': c, **({'transition': tr[c]} if c in tr else {})} for c in tl['cuts']],
            'sounds': sounds, 'words': words_of(words_path), 'target_lufs': target, 'ceiling': float(meta.get('ceiling', -1.0) or -1.0),
            'music': {k: v for k, v in (mcfg or {}).items() if k in ('file', 'under_voice', 'duck', 'ending', 'carve')},
            'has_music': bool((mcfg or {}).get('file')), 'crossfade_ms': float(((meta.get('audio') or {}) if isinstance(meta.get('audio'), dict) else {}).get('crossfade_ms', 20) or 20)}


def stems(cut, plan_path, log=lambda *a: None):
    """The edit's mix and its parts, exactly as the export mixes them (before the final encode):
    {mix, voice, music, fx} float32 (n, 2) and the master's numbers. The stem chunks go to a scratch folder."""
    from .. import soundtrack as ST
    tmp = Path(tempfile.mkdtemp(prefix='rs_listen_')); dbg = {}
    try:
        man = ST.build(str(cut), str(plan_path), tmp / 'stem', log=log, debug=dbg)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    mix = np.asarray(dbg['master'], np.float32); st = np.asarray(dbg['stem'], np.float32); n = min(len(mix), len(st))
    music, fx = st[:n, 0:2], st[:n, 2:4]
    return {'mix': mix[:n], 'music': music, 'fx': fx, 'voice': mix[:n] - music - fx,
            'master': {'lufs': man.get('lufs'), 'true_peak': man.get('true_peak'), 'target': man.get('target'), 'ceiling': man.get('ceiling')}}


def second_diff(v):
    """v[n+1] - 2 v[n] + v[n-1]: the discontinuity detector (a step or a tick is an impulse here, speech is not)."""
    v = np.asarray(v, np.float64)
    return np.concatenate([[0.0], v[2:] - 2 * v[1:-1] + v[:-2], [0.0]]) if len(v) > 2 else v


def click_score(v, i, win_ms=3.0):
    """(dB of the peak of the second difference within win_ms of sample i over its 99th percentile in the 100 ms on
    each side, that peak in dBFS). A step or a tick at a join stands 8+ dB over the speech around it; a consonant does
    not (it is as bright 20 ms away). Measured on a 30 s talking cut: planted steps of 0.1 (-20 dBFS) found 26 / 30,
    of 0.03 8 / 30; 1 false alarm in 300 random points."""
    w = int(win_ms * SR / 1000); a, b = max(0, i - w), min(len(v), i + w)
    lo = int(0.1 * SR); g = int(0.005 * SR)
    side = np.concatenate([v[max(0, i - lo):max(0, i - g)], v[min(len(v), i + g):min(len(v), i + lo)]])
    if b - a < 8 or len(side) < 200: return None, None
    pk = float(np.abs(v[a:b]).max()); q = float(np.percentile(np.abs(side), 99)) + 1e-9
    return 20 * np.log10(max(pk, 1e-12) / q), 20 * np.log10(pk + 1e-12)


def clicks_at_cuts(voice, cuts, win_ms=3.0):
    """Clicks where the cut joins two pieces of the voice (see click_score). Only joins with the voice present."""
    v = H.mono(voice).astype(np.float64)
    if len(v) < SR // 2 or not cuts: return []
    hp = second_diff(v); out = []
    for c in cuts:
        t = float(c['t'] if isinstance(c, dict) else c); i = int(t * SR)
        over, lvl = click_score(hp, i, win_ms)
        if over is not None and over >= 8.0 and lvl > -60:
            out.append({'t': round(t, 3), 'over_db': round(over, 1)})
    return out

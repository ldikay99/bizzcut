"""The moments of an edit that may want a sound, read from the edit itself (no frame analysis: the plan says exactly
what happens and when), each with the frame it lands on and what already sounds there.

Sources, all in edit time:
  * transitions (catalog category "transition", or a clip with `at`): the cut they sit on;
  * graphics and text: the clip's first frame (in) and last frame (out); list params `times` / `ticks` (kinetic words,
    to-do ticks) are moments of their own;
  * media clips: a B-roll / photo / scene take coming in and going out; a clip that shows a built scene and has
    `scene_sounds` carries its own semantic events (taps, messages, clicks): they are listed as covered;
  * jump cuts of the base video (cut.timeline.json `cuts`) with no transition on them;
  * sounds already in the plan: `plan.audio.sounds` (placed by hand or by an earlier run).
`covered` says what already sounds within 0.12 s: `auto` (the effect's own sound, studio/sfx.py events), `scene`
(the take's scene events), `placed` (plan.audio.sounds), or null (a hole). `sfx: "off"` on a clip = silent on purpose.
"""
import math

CAMERA_QUIET = {'camera', 'grade', 'captions'}      # categories that never want a sound of their own
NEAR = 0.12                                         # s: a sound this close covers a moment


def _num(v, d=None):
    try: return float(v)
    except (TypeError, ValueError): return d


def frame_of(t, fps):
    return int(math.floor(float(t) * fps + 1e-6 + 0.5))


def speech_spans(words, pad=0.05):
    """[(s, e)] where someone talks (edit time), joined over gaps under 0.25 s."""
    spans = []
    for w in words or []:
        s, e = _num(w.get('s')), _num(w.get('e'))
        if s is None or e is None or e <= s: continue
        if spans and s - spans[-1][1] < 0.25: spans[-1][1] = max(spans[-1][1], e)
        else: spans.append([s, e])
    return [(max(0.0, s - pad), e + pad) for s, e in spans]


def in_speech(t, spans):
    return any(s <= t <= e for s, e in spans)


def _category(fx_name):
    try:
        from ..catalog import _category as cat
        return cat(fx_name)
    except Exception:
        return ('motion', 'overlay')


def _auto_times(clip):
    """Where the engine's automatic sound of this clip lands (key moments), [] when it has none."""
    try:
        from .. import sfx as SFX
        out = []
        for t, name, kw, _g in SFX.events([clip]):
            k = {kk: v for kk, v in (kw or {}).items() if kk in SFX._defaults(name)} if name in SFX.SOUNDS else {}
            out.append(t + (SFX.moment(name, k) if name in SFX.SOUNDS else 0.0))
        return out
    except Exception:
        return []


def _multi(v):
    out = []
    for p in str(v or '').split('|'):
        x = _num(p.strip())
        if x is not None: out.append(x)
    return out


def load(plan_doc):
    """The plan's clips as the renderer sees them for sound: enabled, rows not muted / hidden (solo honoured), each
    with its row (explicit, else the catalog's), '_' keys dropped. Light on purpose (no effect code is loaded)."""
    eff = plan_doc.get('effects', []) if isinstance(plan_doc, dict) else plan_doc
    tracks = plan_doc.get('tracks') if isinstance(plan_doc, dict) else None
    if isinstance(tracks, list): tracks = {t.get('id'): t for t in tracks if isinstance(t, dict)}
    tracks = tracks if isinstance(tracks, dict) else {}
    on = lambda v: str(v).lower() in ('1', 'true', 'yes')
    out = []
    for d in eff or []:
        if not isinstance(d, dict) or str(d.get('enabled', True)).lower() in ('false', '0', 'no'): continue
        c = {k: v for k, v in d.items() if not str(k).startswith('_')}
        c['fx'] = str(c.get('fx', '')).lower().lstrip('/')
        c.setdefault('track', _category(c['fx'])[1])
        out.append(c)
    solo = {k for k, v in tracks.items() if isinstance(v, dict) and on(v.get('solo'))}
    return [c for c in out if not on((tracks.get(c['track']) or {}).get('mute')) and not on((tracks.get(c['track']) or {}).get('hidden'))
            and (not solo or c['track'] in solo)]


def moments(plan_doc, fps=30.0, duration=None, cuts=None, words=None):
    """[{t, frame, kind, clip?, fx?, category?, strength, covered, move?, note?}] sorted by time, and a summary."""
    fps = float(fps or 30.0)
    clips = load(plan_doc)
    meta = plan_doc if isinstance(plan_doc, dict) else {}
    sfx_on = str(meta.get('sfx', True)).lower() not in ('false', '0', 'no')
    dur = _num(duration) or max([_num(c.get('end'), 0) for c in clips] + [0.0])
    out, auto, scene = [], [], []

    def add(t, kind, clip=None, strength='minor', **kw):
        if t is None or t < 0 or (dur and t > dur + 1e-6): return
        m = {'t': round(t, 4), 'frame': frame_of(t, fps), 'kind': kind, 'strength': strength}
        if clip is not None:
            m['clip'] = clip.get('id'); m['fx'] = clip.get('fx')
            if str(clip.get('sfx', '')).lower() in ('off', '0', 'false'): m['silent'] = 'the clip has sfx: off'
        m.update(kw); out.append(m)

    trans_at = []
    for c in clips:
        name = str(c.get('fx', '')); cat, track = _category(name)
        s, e = _num(c.get('start'), 0.0), _num(c.get('end'), 0.0)
        if sfx_on and str(c.get('sfx', '')).lower() not in ('off', '0', 'false'):
            auto += _auto_times(c)
        if name == 'media':
            if c.get('scene_sounds'):
                try:
                    from .. import sfx as SFX
                    scene += [t for t, *_ in SFX.scene_events(c)]
                except Exception:
                    pass
            full = str(c.get('layout', 'full') or 'full') == 'full'
            add(s, 'media_in', c, 'major' if full else 'minor', move=0.0, layout=c.get('layout') or 'full',
                **({'scene_events': True} if c.get('scene_sounds') else {}))
            add(e, 'media_out', c, 'minor', move=0.0)
            continue
        if cat in CAMERA_QUIET or track in ('camera', 'grade', 'captions'): continue
        if cat == 'transition' or track == 'transitions':
            at = _num(c.get('at'), (s + e) / 2)
            trans_at.append(at)
            add(at, 'transition', c, 'major', move=round(e - s, 3)); continue
        kind = 'text_in' if cat == 'text' else 'graphic_in'
        add(s, kind, c, 'major' if cat in ('cards', 'social') else 'minor', move=round(min(0.5, max(0.0, e - s) * 0.25), 3), category=cat)
        add(e, kind.replace('_in', '_out'), c, 'minor', category=cat)
        at = _num(c.get('at'))
        if at is not None and s < at < e: add(at, 'beat', c, 'minor', category=cat, param='at')
        for k in ('times', 'ticks'):
            for t in _multi(c.get(k)):
                if str(c.get('relative', '')).lower() in ('1', 'true') or name == 'apple-toggles': t += s
                if s - 1e-6 <= t <= e + 1e-6: add(t, 'beat', c, 'minor', category=cat, param=k)
    for t in cuts or []:
        t = _num(t)
        if t is None or any(abs(t - a) < 0.2 for a in trans_at): continue
        add(t, 'jump_cut', None, 'minor')
    placed = []
    audio = meta.get('audio') if isinstance(meta.get('audio'), dict) else {}
    for it in audio.get('sounds') or []:
        if isinstance(it, dict) and _num(it.get('t', it.get('at'))) is not None and it.get('by') != 'sfx':
            placed.append(_num(it.get('t', it.get('at'))))
    spans = speech_spans(words)
    for m in out:
        t = m['t']
        if any(abs(t - a) <= NEAR for a in scene) or m.get('scene_events'): m['covered'] = 'scene'
        elif any(abs(t - a) <= NEAR for a in auto): m['covered'] = 'auto'
        elif any(abs(t - a) <= NEAR for a in placed): m['covered'] = 'placed'
        else: m['covered'] = None
        if spans: m['speech'] = in_speech(t, spans)
    out.sort(key=lambda m: (m['t'], m['kind']))
    by = {}
    for m in out: by[m['kind']] = by.get(m['kind'], 0) + 1
    holes = [m for m in out if not m['covered'] and not m.get('silent')]
    talk = sum(e - s for s, e in spans)
    return out, {'moments': len(out), 'by_kind': by, 'covered': len(out) - len(holes), 'holes': len(holes),
                 'auto_sounds': len(auto), 'scene_sounds': len(scene), 'placed_by_hand': len(placed),
                 'speech_pct': round(100 * talk / dur, 1) if dur else 0.0, 'duration': round(dur, 3), 'fps': fps}

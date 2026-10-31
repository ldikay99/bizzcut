"""Frame-exact sound design for an edit: every moment of the edit that wants a sound gets one event, from the right
source, on the right frame, at a level that leaves the voice and the music alone. Writes nothing: it returns the
cues for `plan.audio.sounds` (the server saves them through its validated path) and a report of every decision.

1. MOMENTS (studio/sound/sfx_moments.py): transitions, graphics in / out, text, beats (ticks, taps), media clips in /
   out, jump cuts, each with its frame and what already sounds there (the effect's own sound, the scene's events, a
   sound placed by hand). Covered moments are left as they are: nothing doubles.
2. WHAT: the event by what happens (RULES); exits, jump cuts and dips stay silent on purpose; `density` decides how much
   of the minor stuff sounds (minimal | balanced | rich).
3. WHERE FROM: the user's library pack first (a sound assigned to the event, else one its index says plays it, taken in
   turn so repeats vary), then the product's bank, then the CC0 interface set (`ui:<family>/<cue>`, one family per edit).
4. WHEN: the moment's frame (edit time snapped to the project's frame grid) plus the event's lead: taps and clicks lead
   by 12 ms (the ear expects contact a hair before the eye), moves peak after the motion starts (up to 0.12 s), cuts
   peak 20 ms after the cut; the engine lands the sound's hit on that sample.
5. HOW MUCH: at most `max_per_10s` sounds in any 10 s (all sources counted), never closer than 0.25 s to another sound,
   major moments first, a sound in the first 2 s when the edit has a moment there (the hook); under speech UI sounds
   drop `duck_db` and moves `duck_db` + 2 dB (the voice leads; the music already ducks under the voice by itself).
"""
import math

from . import sfx_moments as M
from . import uiset

POLICY = {
    'minimal':  {'max_per_10s': 4, 'kinds': {'transition', 'media_in', 'graphic_in', 'beat'}, 'major_only': True},
    'balanced': {'max_per_10s': 7, 'kinds': {'transition', 'media_in', 'graphic_in', 'text_in', 'beat'}, 'major_only': False},
    'rich':     {'max_per_10s': 10, 'kinds': {'transition', 'media_in', 'media_out', 'graphic_in', 'text_in', 'graphic_out', 'beat'}, 'major_only': False},
}
MIN_GAP = 0.25             # s between two sounds
HOOK = 2.0                 # s: the hook wants a sound
MOVES = {'whoosh', 'swish', 'whip', 'transition_zoom', 'transition_whoosh', 'transition_blur', 'swoosh_up', 'swoosh_down'}
LEAD_TAP = -0.012
TAPS = {'tap', 'click', 'key', 'tick', 'toggle_on', 'toggle_off', 'check', 'double_click'}
# library sounds that can stand in for an event, in order
LIB_EQUIV = {
    'transition_zoom': ['transition_zoom', 'whoosh', 'whip', 'swish'], 'transition_whoosh': ['transition_whoosh', 'whoosh', 'swish', 'whip'],
    'transition_blur': ['transition_blur', 'swish', 'whoosh'], 'transition_flash': ['transition_flash', 'reveal'],
    'swish': ['swish', 'whoosh'], 'whoosh': ['whoosh', 'swish'], 'pop': ['pop', 'message_in'], 'card_land': ['card_land', 'drop'],
    'tap': ['tap', 'click'], 'click': ['click', 'tap'], 'tick': ['tick', 'click'], 'toggle_on': ['toggle_on', 'click'],
}


def _fx_word(fx):
    return str(fx or '').lower()


def rule(m, policy):
    """(event | None, gain_db, why) for a moment that has no sound yet."""
    k, fx, cat = m['kind'], _fx_word(m.get('fx')), m.get('category')
    if k == 'jump_cut': return None, 0, 'a jump cut in a talking video stays silent'
    if k in ('graphic_out', 'text_out', 'media_out'):
        if k not in policy['kinds']: return None, 0, 'exits stay quieter than entrances (density rich voices them)'
        return 'swish', -8, 'exit'
    if k not in policy['kinds']: return None, 0, f'{k} is not voiced at this density'
    if policy['major_only'] and m['strength'] != 'major' and k != 'beat': return None, 0, 'minor moment (density minimal)'
    if k == 'transition':
        if any(w in fx for w in ('dip', 'fade', 'cut')): return None, 0, 'a dip or fade stays silent'
        if 'zoom' in fx or 'push' in fx: return 'transition_zoom', 0, 'zoom transition'
        if any(w in fx for w in ('flash', 'leak', 'burn', 'light')): return 'transition_flash', 0, 'flash / light transition'
        if any(w in fx for w in ('blur', 'dissolve')): return 'transition_blur', 0, 'soft dissolve'
        if any(w in fx for w in ('glitch', 'rgb')): return 'whip', -3, 'glitch transition'
        return 'transition_whoosh', 0, 'transition'
    if k == 'media_in':
        return ('swish', -4, 'a cutaway comes in') if m.get('layout', 'full') == 'full' else ('pop', -2, 'a picture-in-picture appears')
    if k == 'beat':
        if m.get('param') == 'at' or 'tap' in fx: return 'tap', 0, 'a tap'
        if 'toggle' in fx: return 'toggle_on', 0, 'a switch'
        return 'tick', -2, 'a tick'
    if k == 'text_in': return 'pop', -3, 'text appears'
    if cat == 'cards': return 'swish', -2, 'cards slide in'
    return 'pop', 0, 'a graphic appears'


def lead_s(event, m, fps):
    """Seconds from the moment's frame to where the sound's hit lands."""
    if event in TAPS or str(event).startswith('ui:'): return LEAD_TAP if event in TAPS else 0.0
    if event in MOVES:
        if m['kind'] == 'transition': return 0.02
        return min(0.12, max(1.0 / fps, 0.4 * float(m.get('move') or 0.2)))
    return 0.0


class Sources:
    """Where each event's sound comes from: library pack -> bank -> CC0 interface set."""

    def __init__(self, project=None, pack=None, family=None, ui_source='bank'):
        from .presets import PRESETS, canonical
        self.canonical, self.presets = canonical, PRESETS
        self.project, self.pack = project, pack
        self.family = family if family in uiset.FAMILIES else uiset.DEFAULT_FAMILY
        self.ui_source = ui_source; self.turn = {}; self.lib = {}
        self.used = {'library': 0, 'bank': 0, 'ui-set': 0}

    def _library(self, event):
        if not (self.project and self.pack): return None
        from . import sfx_library as L
        for e in LIB_EQUIV.get(event, [event]):
            if e not in self.lib:
                try: self.lib[e] = (L.candidates(self.project, self.pack, e), any(a == e for _, _, a in L.entries(self.project, self.pack)))
                except Exception: self.lib[e] = ([], False)
            names, hand = self.lib[e]
            if not names: continue
            if hand and e == event: return event, 'assigned to the event'
            i = self.turn.get(e, 0); self.turn[e] = i + 1
            name = names[i % min(len(names), 4)]
            return f'pack:{name}', f'library sound "{name}" ({e})'
        return None

    def pick(self, event):
        """(engine event, source, why)."""
        lib = self._library(event)
        if lib: self.used['library'] += 1; return lib[0], 'library', lib[1]
        ui = uiset.FOR_EVENT.get(event)
        if ui and self.ui_source == 'set':
            self.used['ui-set'] += 1; return uiset.event_name(ui, self.family), 'ui-set', f'interface set ({self.family})'
        if self.canonical(event) and self.presets.get(self.canonical(event)) is not None:
            self.used['bank'] += 1; return self.canonical(event), 'bank', 'product bank'
        if ui:
            self.used['ui-set'] += 1; return uiset.event_name(ui, self.family), 'ui-set', f'interface set ({self.family})'
        if event.startswith('ui:'):
            self.used['ui-set'] += 1; return event, 'ui-set', 'interface set'
        return None, None, 'no source has this sound'


def place(plan_doc, fps=30.0, duration=None, cuts=None, words=None, density='balanced', project=None, pack=None,
          family=None, ui_source='bank', duck_db=4.0, max_per_10s=None, skip=()):
    """(cues for plan.audio.sounds, report). Cues carry `by: "sfx"` so a later run replaces only its own."""
    policy = dict(POLICY.get(density) or POLICY['balanced'])
    if max_per_10s: policy['max_per_10s'] = int(max_per_10s)
    fps = float(fps or 30.0)
    ms, summary = M.moments(plan_doc, fps, duration, cuts, words)
    spans = M.speech_spans(words)
    src = Sources(project, pack, family, ui_source)
    taken = []                                  # times of every sound of the edit (existing + new)
    for m in ms:
        if m['covered'] in ('auto', 'scene', 'placed'): taken.append(m['t'])
    decisions, wanted = [], []
    for m in ms:
        d = {'t': m['t'], 'frame': m['frame'], 'kind': m['kind'], **({'clip': m['clip']} if m.get('clip') else {})}
        if m.get('silent'): decisions.append({**d, 'result': 'silent', 'why': m['silent']}); continue
        if m['covered']: decisions.append({**d, 'result': 'covered', 'why': f"already sounds ({m['covered']})"}); continue
        if m.get('clip') and m['clip'] in skip: decisions.append({**d, 'result': 'silent', 'why': 'skipped by request'}); continue
        ev, g, why = rule(m, policy)
        hook = m['t'] < HOOK and not any(t < HOOK for t in taken)
        if ev is None and hook and m['kind'] in ('graphic_in', 'text_in', 'media_in', 'beat'):
            ev, g, why = rule(m, POLICY['rich']); why += ' (the hook wants a sound)'
        if ev is None: decisions.append({**d, 'result': 'silent', 'why': why}); continue
        wanted.append((m, ev, g, why, d, hook))
    # the big moments and the hook first, then in time order; density and spacing over everything that sounds
    order = sorted(range(len(wanted)), key=lambda i: (not wanted[i][5], wanted[i][0]['strength'] != 'major', wanted[i][0]['t']))
    keep = {}
    win = policy['max_per_10s']
    for i in order:
        m, ev, g, why, d, hook = wanted[i]
        t = m['frame'] / fps + lead_s(ev, m, fps)              # where the sound will hit
        if any(abs(t - u) < MIN_GAP for u in taken):
            decisions.append({**d, 'result': 'skipped', 'why': f'another sound within {MIN_GAP} s'}); continue
        if busiest(taken + [t], t) > win and not hook:
            decisions.append({**d, 'result': 'skipped', 'why': f'density: {win} sounds in 10 s already'}); continue
        taken.append(t); keep[i] = True
    cues = []
    for i in sorted(keep, key=lambda i: wanted[i][0]['t']):
        m, ev, g, why, d, hook = wanted[i]
        engine_ev, source, swhy = src.pick(ev)
        if not engine_ev: decisions.append({**d, 'result': 'silent', 'why': swhy}); continue
        frame_t = m['frame'] / fps
        lead = lead_s(ev, m, fps)
        gain = float(g)
        talk = bool(spans) and M.in_speech(frame_t + lead, spans)
        if talk: gain -= duck_db + (2.0 if ev in MOVES else 0.0)
        cue = {'t': round(frame_t + lead, 4), 'event': engine_ev, 'gain_db': round(gain, 2), 'by': 'sfx', 'moment': m['kind'],
               'frame': m['frame'], 'lead_ms': round(lead * 1000, 1), 'src': source}
        if m.get('clip'): cue['clip'] = m['clip']
        cues.append(cue)
        decisions.append({**d, 'result': 'placed', 'event': engine_ev, 'src': source, 'why': f'{why}; {swhy}' + ('; under speech: quieter' if talk else '')})
    decisions.sort(key=lambda x: (x['t'], x['kind']))
    times = sorted(taken)
    dur = summary['duration'] or (times[-1] if times else 0)
    rate = max((sum(1 for u in times if a <= u < a + 10) for a in [x - 5 for x in times] + [0.0]), default=0)
    gaps = [b - a for a, b in zip([0.0] + times, times + [dur])]
    rep = {'moments': summary, 'density': density, 'placed': len(cues), 'sources': src.used,
           'ui_family': src.family, 'library': pack or None,
           'under_speech': sum(1 for c in cues if any(s <= c['t'] <= e for s, e in spans)),
           'max_sounds_in_10s': rate, 'longest_gap_s': round(max(gaps), 2) if gaps else None,
           'first_sound_s': round(times[0], 3) if times else None, 'decisions': decisions}
    return cues, rep


def busiest(times, t, span=10.0):
    """The most sounds any `span`-second window that contains t holds."""
    starts = [u for u in times if t - span < u <= t] + [t - span + 1e-6]
    return max(sum(1 for u in times if a <= u < a + span) for a in starts)


def merge(existing, cues):
    """plan.audio.sounds with the previous run's cues (`by: "sfx"`) replaced by `cues`; everything else kept."""
    keep = [s for s in (existing or []) if not (isinstance(s, dict) and s.get('by') == 'sfx')]
    return sorted(keep + list(cues), key=lambda s: float(s.get('t', s.get('at', 0)) or 0) if isinstance(s, dict) else 0)


def frames_off(t, fps):
    """How far (frames) a time is from its frame boundary."""
    return abs(t * fps - math.floor(t * fps + 0.5))

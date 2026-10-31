"""Placement rules of sound against the picture and the music (the "kit"): where each kind of sound sits relative to
a cut, how close a run of the same sound may go, how far over the music bed an effect should ride, and the music's
stop-down before a big hit. Numbers are medians measured on professionally mixed short films cut to music; they are
rules of thumb, not laws, and the critique uses them as soft checks.

    offset_ms(type)          where the sound's sync point (onset, or peak for swells) sits after (+) / before (-) the cut
    min_gap_ms(type)         the smallest spacing of a run of that sound
    bed_db(type)             its loudest 50 ms over the music bed (median 50 ms level of the second before)
    space_run(times, gap)    a run pushed apart to its gap, in time order
    bed_level(music, t)      the bed's level before t (None where the music is silent)
    gain_over_bed(...)       the dB to put on a sound so it rides bed_db over the bed
    place(cues)              cues marked "at": "cut" re-timed by their offset and spaced (a helper for cue builders)
"""
import numpy as np

SR = 48000
# sync point vs the picture event (ms, + = after): taps lead the cut, whoosh peaks land after it
OFFSET_MS = {
    'tap': -60, 'knock': -40, 'click': -11, 'pick': -11, 'toggle_on': -11, 'toggle_off': -11, 'tick': 0, 'key': 8,
    'pop': 4, 'pop_soft': 4, 'bubble': 4, 'drip': 4, 'card': 30, 'drop': 30, 'stamp': 0, 'shutter': 9,
    'notify': -20, 'mallet': -20, 'chime': -20, 'success': -20, 'ring': -20, 'answer': -20,
    'whoosh': 37, 'swish': 37, 'whip': 37, 'swoosh_up': 20, 'swoosh_down': 37, 'whoosh_thump': 3, 'swell': 42,
    'riser': -23, 'impact': 0, 'cut_hit': 0, 'sub_drop': 0, 'glitch': 0, 'reveal': 0, 'scan': 0, 'error': 0, 'send': 0, 'paper': 0,
    # the engine's synthesised effect sounds (studio/sfx.py)
    'zoom_in': 37, 'zoom_through': 37, 'spin_zoom': 37, 'crash_zoom': 0, 'zoom_out': 0, 'reverse_cymbal': 42, 'thump': 0,
}
ALIGN = {t: 'peak' for t in ('whoosh', 'swish', 'whip', 'swoosh_up', 'swoosh_down', 'whoosh_thump', 'swell', 'riser',
                             'zoom_in', 'zoom_through', 'spin_zoom', 'reverse_cymbal')}
MIN_GAP_MS = {'tick': 66, 'key': 87, 'click': 85, 'pick': 85, 'pop': 114, 'pop_soft': 114, 'bubble': 114, 'drip': 114,
              'tap': 115, 'knock': 100, 'card': 159, 'drop': 159, 'mallet': 110, 'chime': 110, 'notify': 110, 'shutter': 66}
BED_DB = {'tick': 3, 'tap': 3, 'knock': 8, 'cut_hit': 7.5, 'impact': 7.5, 'card': 8, 'drop': 8, 'pop': 8.5, 'pop_soft': 8.5,
          'bubble': 8.5, 'drip': 8.5, 'whoosh': 9, 'swish': 9, 'whip': 9, 'whoosh_thump': 8.5, 'riser': 8, 'swell': 9.5,
          'sub_drop': 7, 'key': 6.5, 'click': 6.5, 'notify': 8.5, 'mallet': 7.5, 'chime': 7.5, 'shutter': 4, 'success': 8.5}
STOP_DOWN = {'before': ('impact', 'cut_hit', 'sub_drop', 'whoosh_thump', 'swell'), 'depth_db': (6, 12), 'length_s': (0.3, 0.5)}
TOL_MS = 25.0                      # how far off the rule a sound may land before the critique says so
BED_FLOOR_LUFS = -60.0


def kind_of(sound):
    """A sound name of the plan (bank event, bank type or engine sound) -> the rule key."""
    s = str(sound or '').lower().replace('-', '_')
    try:
        from .presets import PRESETS, canonical
        ev = canonical(s)
        p = PRESETS.get(ev) if ev else None
        if isinstance(p, tuple): return p[0]
        if isinstance(p, list) and p: return p[-1][0]
    except Exception:
        pass
    return s


def offset_ms(sound): return OFFSET_MS.get(kind_of(sound))


def min_gap_ms(sound): return MIN_GAP_MS.get(kind_of(sound))


def bed_db(sound): return BED_DB.get(kind_of(sound))


def space_run(times, gap_ms):
    """A run of cue times pushed apart to at least gap_ms, in time order (the first stays)."""
    out = []
    for t in sorted(float(v) for v in times):
        if out and t - out[-1] < gap_ms / 1000: t = out[-1] + gap_ms / 1000
        out.append(round(t, 4))
    return out


def _l50(y, a, b):
    """The loudest 50 ms (K-weighted, LUFS scale) of y[a:b] (sample indices)."""
    from . import hear as H
    seg = y[max(0, a):max(a + 1, b)]
    if len(seg) < 480: return None
    e = H.k_energy(seg, 480)                                          # 10 ms blocks
    if len(e) < 5: return float(-0.691 + 10 * np.log10(e.mean() + 1e-15))
    return float(-0.691 + 10 * np.log10(np.convolve(e, np.ones(5) / 5, 'valid').max() + 1e-15))


def bed_level(music, t):
    """The music bed's median 50 ms K-weighted level over the second before t; None where it is (nearly) silent."""
    from . import hear as H
    a, b = int(max(0.0, t - 1.0) * SR), int(t * SR)
    seg = H.as_stereo(music)[a:b]
    if len(seg) < 4800: return None
    e = H.k_energy(seg, 480)
    if len(e) < 5: return None
    l50 = -0.691 + 10 * np.log10(np.convolve(e, np.ones(5) / 5, 'valid') + 1e-15)
    v = float(np.median(l50))
    return None if v < BED_FLOOR_LUFS else v


def over_bed(bed_db_):
    """The effect alone over the bed for a mix (effect + bed) bed_db over it."""
    return 10 * np.log10(max(10 ** (bed_db_ / 10) - 1, 1e-6))


def gain_over_bed(sound_l50, bed, want_db):
    """dB to add to a sound whose loudest 50 ms is sound_l50 so the mix rides want_db over the bed."""
    return round(bed + over_bed(want_db) - sound_l50, 1)


def place(cues, cuts=None):
    """Helper for callers that build cue lists (not wired into the mix by itself): cues with "at": "cut" (their t is
    the cut time) move by their sound's offset (a swell's peak, a hit's onset) and those runs of one sound keep their
    gap. Other cues are left alone."""
    out, runs = [], {}
    for c in cues or []:
        if not isinstance(c, dict): continue
        c = dict(c)
        on_cut = str(c.get('at', '')).lower() == 'cut'
        if on_cut:
            off = offset_ms(c.get('event', c.get('type')))
            if off: c['t'] = round(float(c.get('t', 0)) + off / 1000, 4)
        out.append(c)
        g = min_gap_ms(c.get('event', c.get('type')))
        if on_cut and g and not c.get('serie'): runs.setdefault(kind_of(c.get('event', c.get('type'))), []).append(c)
    for k, cs in runs.items():
        cs.sort(key=lambda c: float(c.get('t', 0))); ts = space_run([c.get('t', 0) for c in cs], MIN_GAP_MS[k])
        for c, t in zip(cs, ts): c['t'] = t
    return sorted(out, key=lambda c: float(c.get('t', 0)))


def rule_text(sound):
    k = kind_of(sound); off = OFFSET_MS.get(k)
    if off is None: return None
    where = 'on the cut' if off == 0 else f"{abs(off)} ms {'after' if off > 0 else 'before'} the cut"
    return f"{k}: its {ALIGN.get(k, 'onset')} {where}"

"""The sound vocabulary: semantic events -> bank sound types, the mix profile of every type, the buses and the
thinning rules. Adapted from the owner's kit engine (event presets with deliberate silences, per-type levels and
priorities, thinning: spacing, fatigue, masking, at most 3 one-shots per 300 ms, merged typing runs).

The event names are the ones scenes, recipes (knowledge/recipes/README.md, "Sound events") and the engine share.
"""

# ------------------------------------------------------------------ mix profile per bank sound type
# db: level relative to the bank's -24 dBFS active RMS (before the fixed master gain) · var_*: per-instance
# micro-variation (pitch in semitones, dB, pan) · prio: 1 leads, 6 accompanies · bus: family · sep: minimum spacing
# between two of the same type (s); the later one is dropped (thinning).
PROFILE = {
    # interaction
    'click':      dict(db=-10, var_db=0.8, var_pitch=0.15, var_pan=0.12, prio=1, bus='ui', sep=0.06),
    'tap':        dict(db=-11, var_db=0.8, var_pitch=0.2, var_pan=0.12, prio=1, bus='ui', sep=0.06),
    'key':        dict(db=-17, var_db=0.8, var_pitch=0.0, var_pan=0.05, prio=2, bus='ui', sep=0.05),
    'tick':       dict(db=-15, var_db=0.6, var_pitch=0.2, var_pan=0.1, prio=4, bus='ui', sep=0.06),
    'toggle_on':  dict(db=-13, var_db=0.5, var_pitch=0.1, var_pan=0.05, prio=2, bus='ui', sep=0.15),
    'toggle_off': dict(db=-14, var_db=0.5, var_pitch=0.1, var_pan=0.05, prio=2, bus='ui', sep=0.15),
    # something appears
    'pop':        dict(db=-12, var_db=0.8, var_pitch=0.15, var_pan=0.15, prio=2, bus='appear', sep=0.06),
    'reveal':     dict(db=-18, var_db=0.5, var_pitch=0.1, var_pan=0.05, prio=4, bus='appear', sep=0.4),
    'shutter':    dict(db=-14, var_db=0.5, var_pitch=0.1, var_pan=0.05, prio=3, bus='appear', sep=0.25),
    # messages and calls
    'bubble':     dict(db=-12, var_db=0.6, var_pitch=0.1, var_pan=0.1, prio=2, bus='message', sep=0.12),
    'send':       dict(db=-12, var_db=0.5, var_pitch=0.1, var_pan=0.05, prio=2, bus='message', sep=0.2),
    'notify':     dict(db=-15, var_db=0.5, var_pitch=0.0, var_pan=0.05, prio=2, bus='message', sep=0.4),
    'ring':       dict(db=-16, var_db=0.4, var_pitch=0.0, var_pan=0.0, prio=2, bus='message', sep=0.45),
    'answer':     dict(db=-14, var_db=0.5, var_pitch=0.0, var_pan=0.0, prio=2, bus='message', sep=0.4),
    # objects
    'card':       dict(db=-13, var_db=0.8, var_pitch=0.15, var_pan=0.1, prio=3, bus='object', sep=0.1),
    'pick':       dict(db=-20, var_db=0.5, var_pitch=0.1, var_pan=0.1, prio=4, bus='object', sep=0.2),
    'drop':       dict(db=-15, var_db=0.5, var_pitch=0.1, var_pan=0.1, prio=3, bus='object', sep=0.15),
    'stamp':      dict(db=-11, var_db=0.6, var_pitch=0.1, var_pan=0.05, prio=2, bus='object', sep=0.3),
    'paper':      dict(db=-16, var_db=0.6, var_pitch=0.2, var_pan=0.15, prio=4, bus='object', sep=0.25),
    # results
    'success':    dict(db=-15, var_db=0.5, var_pitch=0.0, var_pan=0.0, prio=3, bus='result', sep=0.4),
    'error':      dict(db=-17, var_db=0.5, var_pitch=0.0, var_pan=0.0, prio=3, bus='result', sep=0.4),
    'scan':       dict(db=-19, var_db=0.5, var_pitch=0.1, var_pan=0.1, prio=4, bus='result', sep=0.4),
    # movement: FLICKS of air (immediate attack and fall; a growing swell sounds like dragging)
    'whip':       dict(db=-24, var_db=0.6, var_pitch=0.0, var_pan=0.2, prio=5, bus='movement', sep=0.3),
    'whoosh':     dict(db=-21, var_db=0.6, var_pitch=0.0, var_pan=0.1, prio=5, bus='movement', sep=0.5),
    'swish':      dict(db=-22, var_db=0.6, var_pitch=0.0, var_pan=0.15, prio=5, bus='movement', sep=0.3),
    'swoosh_up':  dict(db=-21, var_db=0.5, var_pitch=0.0, var_pan=0.1, prio=5, bus='movement', sep=0.4),
    'swoosh_down': dict(db=-21, var_db=0.5, var_pitch=0.0, var_pan=0.1, prio=5, bus='movement', sep=0.4),
    # cinematic (one per video: the recipes' rule)
    'impact':     dict(db=-12, var_db=0.4, var_pitch=0.0, var_pan=0.0, prio=1, bus='cinema', sep=1.5),
    'sub_drop':   dict(db=-14, var_db=0.4, var_pitch=0.0, var_pan=0.0, prio=2, bus='cinema', sep=1.5),
    'riser':      dict(db=-20, var_db=0.4, var_pitch=0.0, var_pan=0.0, prio=5, bus='cinema', sep=1.0),
    # keyboard bed (a continuous run of real typing, never key by key)
    'typing':     dict(db=-29, var_db=0.0, var_pitch=0.0, var_pan=0.05, prio=6, bus='keys', sep=0.0),
}
# Gain of every bus (dB). All 0: PROFILE sets the hierarchy. Raises or lowers a whole family.
BUSES = {'ui': 0.0, 'appear': 0.0, 'message': 0.0, 'object': 0.0, 'result': 0.0, 'movement': 0.0, 'cinema': 0.0, 'keys': 0.0}

# ------------------------------------------------------------------ semantic events -> sounds
# What scenes and effects emit. None = SILENT by design (the click that causes it already sounds, or it would be
# noise). A list expands the event into a gesture of several sounds ({"dt": offset s}); a gesture is not thinned
# inside. A bank type used as an event passes straight through. (use, preset)
EVENTS = {
    # shared vocabulary (knowledge/recipes/README.md)
    'message_in':   ('a chat bubble arrives', ('bubble', {})),
    'message_out':  ('a message or prompt is sent', ('send', {})),
    'typing':       ('text being typed: one event per run, with its duration (dur)', ('typing', {})),
    'click':        ('a cursor click', ('click', {})),
    'tap':          ('a finger tap on a phone or a button', ('tap', {})),
    'card_land':    ('a card, tile or photo settles', ('card', {})),
    'pop':          ('a small element pops in (badge, chip, icon, answer)', ('pop', {})),
    'whoosh':       ('a fast move or scene change', ('whoosh', {})),
    'swoosh_up':    ('a rising tonal move into something', ('swoosh_up', {})),
    'swoosh_down':  ('a falling tonal move away', ('swoosh_down', {})),
    'tick':         ('a checkbox, a counter step, a clock digit', ('tick', {})),
    'success':      ('the payoff: booked, done, won', ('success', {})),
    'notify':       ('a notification banner', ('notify', {})),
    'call_ring':    ('a phone rings (one event per ring)', ('ring', {})),
    'call_answer':  ('a call is answered', ('answer', {})),
    'impact':       ('a big number or title lands (one per video)', ('impact', {})),
    'sub_drop':     ('a low drop under a reveal (one per video)', ('sub_drop', {})),
    'riser':        ('tension before a reveal: the event is the END of the rise (1.8-3 s long, then a short bloom)', ('riser', {})),
    'shutter':      ('a photo is taken or appears', ('shutter', {})),
    'paper':        ('a page turns, a sheet slides', ('paper', {})),
    # more interaction
    'double_click': ('a double click', [('click', {}), ('click', {'dt': 0.2, 'db': -2})]),
    'right_click':  ('a secondary click', ('click', {'db': -1})),
    'key':          ('a single key (one key, not a run)', ('key', {})),
    'enter':        ('the Enter key', ('key', {'db': 3})),
    'shortcut':     ('a two-key shortcut (copy, paste)', [('key', {'dt': -0.09, 'db': -3}), ('key', {})]),
    'toggle_on':    ('a switch turns on', ('toggle_on', {})),
    'toggle_off':   ('a switch turns off', ('toggle_off', {})),
    'counter_tick': ('a counter climbing: a designed series, never thinned', ('tick', {'db': -4, 'serie': True})),
    'check':        ('an item ticked in a list', ('tick', {'db': 1})),
    'pick_up':      ('an item is picked up to drag', ('pick', {})),
    'drop':         ('an item lands in its slot (the drag itself is silent)', ('drop', {})),
    'stamp':        ('a stamp or seal lands', ('stamp', {})),
    'scan':         ('a scan line passes, text is analysed', ('scan', {})),
    'reveal':       ('a soft reveal or a light-up (no hit)', ('reveal', {})),
    'error':        ('something goes wrong (soft, never an alarm)', ('error', {})),
    'swish':        ('a short airy move (a panel slides)', ('swish', {})),
    'whip':         ('a very short move (an app switch, a big zoom)', ('whip', {})),
    'camera_push':  ('a camera push or a slow zoom: barely there', ('whoosh', {'db': -9})),
    'transition_zoom':  ('a zoom transition', ('whip', {'db': -3})),
    'transition_whoosh': ('a fast cut transition', ('whoosh', {})),
    'transition_flash': ('a flash transition', ('reveal', {'db': 2})),
    'transition_blur':  ('a blur dissolve', ('swish', {'db': -8})),
    'transition_cut':   ('a plain cut', None),
    'highlight':    ('a phrase highlighted (a marker pass)', ('swish', {'db': -6})),
    'strike':       ('a line struck out', ('swish', {'db': -3})),
    # silent by design
    'hover':        ('the cursor passes over something', None),
    'drag':         ('the drag between pick_up and drop', None),
    'scroll':       ('a list scrolls', None),
    'spinner':      ('thinking / loading: silence, what arrives next sounds', None),
    'menu':         ('a menu opens: the click carries it', None),
    'select':       ('a row or icon is selected: the click carries it', None),
    'close':        ('something closes: the click carries it', None),
}
ALIASES = {'notification': 'notify', 'page_turn': 'paper', 'message': 'message_in', 'send': 'message_out',
           'ring': 'call_ring', 'answer': 'call_answer', 'card': 'card_land', 'keypress': 'key', 'toggle': 'toggle_on',
           # names used in the idea library (knowledge/ideas)
           'soft_whoosh': 'whoosh', 'rising_tone': 'swoosh_up', 'sub_boom': 'sub_drop', 'bass_drop': 'sub_drop', 'bass_hit': 'impact',
           'beat_drop': 'impact', 'type_click': 'key', 'paper_rustle': 'paper', 'paper_flip': 'paper', 'page_flip': 'paper',
           'pin_drop': 'drop', 'tile_snap': 'drop', 'tick_fast': 'counter_tick', 'scroll_tick': 'tick', 'swatch_tick': 'tick',
           'construct_tick': 'tick', 'pen_scribble': 'highlight', 'water_drop': 'pop', 'bit_blip': 'pop'}
PRESETS = {k: v[1] for k, v in EVENTS.items()}
from .designs import extend_presets  # noqa: E402  the types of studio/sound/designs.py: profiles, events, aliases
extend_presets(PROFILE, EVENTS, ALIASES, PRESETS)

# ------------------------------------------------------------------ thinning (never a machine gun)
THINNING = dict(
    fatigue_window=0.7,   # the same type repeated inside this window...
    fatigue_db=1.0,       # ...loses 1 dB per repeat
    fatigue_max=4.0,      # ...down to -4 dB
    mask_window=0.09,     # an event of higher priority closer than 90 ms covers a lower one...
    mask_db=6.0,          # ...which loses 6 dB
    move_clash=0.15,      # a movement flick closer than 150 ms to a more important event is dropped
    density_window=0.3,   # in 300 ms...
    density_max=3,        # ...at most 3 one-shots (the lowest priority goes)
    typing_join=0.12,     # two typing runs closer than this become one
)

# Fixed gain (a calibrated desk): the same click sounds the same in every video. With the bank at -24 dBFS active
# RMS, a scene lands around -24 LUFS, under a voice (~-16 LUFS) - the kit's calibration, approved by ear.
MASTER_GAIN_DB = 20.0
CEILING_DBTP = -1.5


def canonical(event):
    """The event's own name (aliases resolved, '-' -> '_', lower case); None when unknown. `pack:<sound>` keeps the
    sound's name as written; `ui:<cue>` / `ui:<family>/<cue>` name a sound of the CC0 interface set (studio/sound/uiset.py)."""
    raw = str(event or '').strip()
    if raw.lower().startswith('pack:') and len(raw) > 5: return 'pack:' + raw[5:].strip().lower()
    if raw.lower().startswith('ui:'):
        from .uiset import parse
        p = parse(raw)
        return (f'ui:{p[0]}/{p[1]}' if p[0] else f'ui:{p[1]}') if p else None
    e = raw.lower().replace('-', '_').replace(' ', '_')
    e = ALIASES.get(e, e)
    return e if (e in EVENTS or e in PROFILE or e.startswith('pack:')) else None


def vocabulary():
    """JSON-ready vocabulary (studio/sound/events.json): events with their use and sound, aliases, bank types."""
    ev = {}
    for k, (use, p) in EVENTS.items():
        if p is None: snd = None
        elif isinstance(p, list): snd = ' + '.join(t for t, _ in p)
        else: snd = p[0]
        ev[k] = {'use': use, 'sound': snd}
    return {'events': ev, 'aliases': dict(ALIASES), 'types': sorted(PROFILE)}

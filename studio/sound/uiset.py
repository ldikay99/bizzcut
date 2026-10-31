"""The CC0 interface sound set: 72 interface cues in 12 families (one family = one sonic personality), public
domain (CC0 1.0; internal record with the sha256 of every file: studio/sound/cc0ui/LICENCES.json). It is the THIRD
source of sounds: the user's private pack wins, then the product's bank, then this set, which covers interface
moments the bank has no type for (undo, copy, lock, purchase, level up, badge, ...).

Events: `ui:<cue>` (the family of the edit, default DEFAULT_FAMILY) or `ui:<family>/<cue>`; `-` and `_` are the same.
The files are kept exactly as released (mp3); on first use each is decoded, trimmed and levelled like a pack sound
(studio/sound/packs.prepare: -24 dBFS active RMS) into a cache of 48 kHz mono WAVs, so the engine mixes them like
bank sounds. Use one family per edit: buttons of one interface sound like one family.
"""
import hashlib, json, os, re, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE / 'cc0ui'
DEFAULT_FAMILY = 'studio'

# our words for each family (what it sounds like, where it fits)
FAMILIES = {
    'minimal': 'dry, precise, almost invisible: productivity apps, system interfaces',
    'soft': 'rounded and warm: friendly mobile apps, wellness',
    'glass': 'bright, crystalline, premium: finance, media, luxury',
    'arcade': 'chunky and cheerful: games, streaks, gamified learning',
    'mechanical': 'switches, relays, firm detents: developer tools, hardware',
    'organic': 'wood, water, small stones: education, kids, calm games',
    'dreamy': 'airy blooms and slow sparkle: creative tools, ambient apps',
    'scifi': 'clean holographic pings: AI tools, futuristic interfaces',
    'rubber': 'tactile elastic taps with a quick rebound: playful mobile, casual games',
    'cinematic': 'deep impacts with polished tails: premium media, dramatic moments',
    'studio': 'tactile precision with warm restraint: film, audio and creative tools',
    'zen': 'paper folds, soft brush, warm wood, quiet chimes: calm and focus apps',
}

# cue -> (category, mix profile type of the engine: level, priority and bus come from studio/sound/presets PROFILE)
CUES = {
    'press': ('input', 'click'), 'release': ('input', 'click'), 'double-click': ('input', 'click'), 'focus': ('input', 'tick'),
    'long-press': ('input', 'click'), 'hover': ('input', 'tick'),
    'select': ('selection', 'tick'), 'deselect': ('selection', 'tick'), 'toggle-on': ('selection', 'toggle_on'),
    'toggle-off': ('selection', 'toggle_off'), 'check': ('selection', 'tick'), 'uncheck': ('selection', 'tick'),
    'delete': ('editing', 'pop'), 'cancel': ('editing', 'pop'), 'undo': ('editing', 'pop'), 'redo': ('editing', 'pop'),
    'copy': ('editing', 'tick'), 'paste': ('editing', 'pop'),
    'open': ('navigation', 'pop'), 'close': ('navigation', 'pop'), 'back': ('navigation', 'pop'), 'forward': ('navigation', 'pop'),
    'expand': ('navigation', 'pop'), 'collapse': ('navigation', 'pop'),
    'drag-start': ('movement', 'pick'), 'drop': ('movement', 'drop'), 'snap': ('movement', 'drop'), 'swipe': ('movement', 'swish'),
    'reorder': ('movement', 'drop'), 'invalid-drop': ('movement', 'error'),
    'send': ('communication', 'send'), 'receive': ('communication', 'bubble'), 'notification': ('communication', 'notify'),
    'mention': ('communication', 'notify'), 'typing': ('communication', 'key'), 'reaction': ('communication', 'pop'),
    'success': ('feedback', 'success'), 'error': ('feedback', 'error'), 'warning': ('feedback', 'error'), 'info': ('feedback', 'notify'),
    'blocked': ('feedback', 'error'), 'retry': ('feedback', 'pop'),
    'start': ('progress', 'pop'), 'stop': ('progress', 'pop'), 'progress-step': ('progress', 'tick'), 'complete': ('progress', 'success'),
    'queued': ('progress', 'tick'), 'checkpoint': ('progress', 'success'),
    'play': ('media', 'click'), 'pause': ('media', 'click'), 'seek': ('media', 'tick'), 'volume-change': ('media', 'tick'),
    'skip-next': ('media', 'click'), 'skip-previous': ('media', 'click'),
    'connect': ('system', 'pop'), 'disconnect': ('system', 'pop'), 'lock': ('system', 'click'), 'unlock': ('system', 'click'),
    'wake': ('system', 'reveal'), 'sleep': ('system', 'reveal'),
    'reward': ('reward', 'success'), 'level-up': ('reward', 'success'), 'achievement': ('reward', 'success'), 'streak': ('reward', 'success'),
    'badge': ('reward', 'success'), 'bonus': ('reward', 'success'),
    'add-to-cart': ('commerce', 'pop'), 'remove-from-cart': ('commerce', 'pop'), 'checkout': ('commerce', 'success'),
    'purchase': ('commerce', 'success'), 'coupon': ('commerce', 'success'), 'refund': ('commerce', 'pop'),
}

# events of the product's vocabulary the set can stand in for (used only when neither the user's pack nor the bank
# covers them; the bank covers all of these today, the set is the fallback and the source of the interface-only cues)
FOR_EVENT = {'click': 'press', 'tap': 'press', 'double_click': 'double-click', 'toggle_on': 'toggle-on', 'toggle_off': 'toggle-off',
             'check': 'check', 'tick': 'progress-step', 'message_in': 'receive', 'message_out': 'send', 'notify': 'notification',
             'success': 'success', 'error': 'error', 'drop': 'drop', 'pick_up': 'drag-start', 'pop': 'select', 'swish': 'swipe',
             'key': 'typing', 'select': 'select', 'menu': 'expand', 'close': 'close'}

_NAME = re.compile(r'^[a-z0-9][a-z0-9_-]{0,39}$')


def _cue(name):
    n = str(name or '').strip().lower().replace('_', '-')
    return n if n in CUES else None


def parse(event):
    """'ui:<cue>' or 'ui:<family>/<cue>' (any case, '_' or '-') -> (family | None, cue), or None when it is not one."""
    e = str(event or '').strip().lower()
    if not e.startswith('ui:'): return None
    body = e[3:]
    fam, _, cue = body.rpartition('/')
    fam = fam.replace('_', '-') or None
    if fam is not None and fam not in FAMILIES: return None
    c = _cue(cue)
    return (fam, c) if c else None


def event_name(cue, family=None):
    """The engine event for a cue (and family)."""
    c = _cue(cue)
    if not c: raise ValueError(f'unknown interface cue {cue!r}')
    if family and family not in FAMILIES: raise ValueError(f'unknown family {family!r}: {", ".join(FAMILIES)}')
    return f'ui:{family}/{c}' if family else f'ui:{c}'


def source(family, cue):
    """The released file of a cue (Path), or None."""
    p = ROOT / family / f'{cue}.mp3'
    return p if p.exists() else None


def kind_of(event):
    """The mix profile type of a `ui:` event (its level, priority and bus), 'pop' when unknown."""
    p = parse(event)
    return CUES[p[1]][1] if p else 'pop'


def cache_dir():
    """Where the levelled WAVs live: <REEL_STATE_DIR>/cache/sound-ui when the server gives a state folder, else the
    temp folder. Rebuilt on demand: deleting it only costs a decode."""
    base = os.environ.get('REEL_STATE_DIR')
    d = Path(base) / 'cache' / 'sound-ui' if base else Path(tempfile.gettempdir()) / 'reel-sound-ui'
    d.mkdir(parents=True, exist_ok=True)
    return d


def files(event, family=None):
    """[Path] of the levelled WAV a `ui:` event plays (one file: a family has one take per cue), [] when unknown. The
    event's own family wins over `family` (the edit's), which wins over DEFAULT_FAMILY."""
    p = parse(event)
    if not p: return []
    fam = p[0] or (family if family in FAMILIES else None) or DEFAULT_FAMILY
    src = source(fam, p[1])
    if not src: return []
    out = cache_dir() / f'{fam}__{p[1]}.wav'
    if not out.exists():
        from . import bank as B
        from .packs import prepare
        y = prepare(src)
        tmp = out.with_suffix('.part.wav')
        B.write_wav16(tmp, y, 7); tmp.replace(out)
    return [out]


def listing(family=None, category=None):
    """What the set holds, names only: families with what they sound like, cues by category with their mix type."""
    fams = [{'name': k, 'sound': v} for k, v in FAMILIES.items() if not family or k == family]
    cats = {}
    for c, (cat, kind) in CUES.items():
        if category and cat != category: continue
        cats.setdefault(cat, []).append({'cue': c, 'type': kind})
    return {'default_family': DEFAULT_FAMILY, 'families': fams, 'categories': cats, 'cues': sum(len(v) for v in cats.values()),
            'event': 'ui:<cue> (the edit\'s family) or ui:<family>/<cue>'}


def verify():
    """Every file of the set is the released file (sha256 against the internal licence record), none missing or extra."""
    rec = json.loads((ROOT / 'LICENCES.json').read_text(encoding='utf-8'))
    want = rec['files']; bad, missing = [], []
    have = {f'{p.parent.name}/{p.name}' for p in ROOT.glob('*/*.mp3')}
    for name, sha in want.items():
        p = ROOT / name
        if not p.exists(): missing.append(name); continue
        if hashlib.sha256(p.read_bytes()).hexdigest() != sha: bad.append(name)
    extra = sorted(have - set(want))
    return {'licence': rec.get('licence'), 'files': len(want), 'changed': bad, 'missing': missing, 'extra': extra,
            'ok': not bad and not missing and not extra and rec.get('licence') == 'CC0-1.0'}

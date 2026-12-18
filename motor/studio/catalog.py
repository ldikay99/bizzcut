"""Effect catalog for editors and AI clients:  python -m studio catalog [--json]

Each registered effect becomes an EffectSpec (docs/CONTRACT.md): name, label, category, track, desc,
default_duration, params[{key, type, default, ...}]. Sources, later ones win:
  1. inferred from the effect's code (every `e.o.get('key', default)` / `e.o['key']`) - nothing is ever missing
  2. curated SPECS in studio/catalog_specs.py (ranges, enums, labels, help)
  3. a `spec` attribute on the effect function
then studio/catalog_guide.py adds what each effect is for, when to use it, its position model and every param's unit.
Templates come from studio/templates (if present).
"""
import ast, inspect, json, re, sys

from .catalog_guide import GUIDE_RULES, enrich
from .common import emit, fx, json_cli, run_cli

TRANSITIONS = {'whip', 'zoom-blur', 'flash'}
CAMERA = {'lean-in', 'slow-push', 'locked-on', 'rabbit-hole', 'over-the-shoulder-zoom'}
TEXT = {'kinetic', 'headline-box', 'split-headline', 'backdrop-word', 'led-sign', 'red-collage', 'pastel-word', 'cover-star',
        'reject-stamp', 'match-cut', 'headline-wall', 'comment-box', 'spotlight'}
CARDS = {'refs', 'orbit', 'noise', 'lineup', 'phone-fan', 'carousel-spin', 'profile-wall', 'place-in-grid', 'broll-split', 'check-pills'}
SOCIAL = {'messages', 'tap', 'comment-box', 'reel-frame', 'glass-widgets', 'todo', 'checklist', 'apple-toggles', 'tier-list'}
GRADE = {'moody', 'swipe', 'timeline', 'dot-reveal'}
COLOR_KEYS = {'color', 'accent', 'bg', 'fill', 'tint'}
TEXT_KEYS = {'text', 'lines', 'title', 'label', 'name', 'handle', 'pill', 'sub', 'item', 'others', 'issue', 'right', 'tag', 'hl',
             'song', 'event', 'day', 'date', 'views', 'tc'}
TIME_KEYS = {'at'}
MULTI_TIME = {'ticks', 'times'}
ENUM_HINTS = {'dir': ['left', 'right', 'up', 'down'], 'mode': ['auto', 'space', 'push'], 'zone': ['auto', 'top', 'left', 'right'],
              'font': ['anton', 'bold', 'serif', 'ui', 'uib', 'mont', 'didone', 'hand', 'mono'], 'grade': ['moody', 'bw', 'warm', 'cool', 'pop'],
              'look': ['', 'sparkle', 'editorial', 'bento', 'simple'], 'pos': ['above', 'below'], 'live': ['0', '1'], 'ending': ['fade', 'cut']}


def _default(node_src):
    try: return ast.literal_eval(node_src)
    except Exception: return None


def infer_params(fn):
    """Params an effect reads from e.o, in order of first use, with defaults and a guessed type."""
    try: src = inspect.getsource(fn)
    except (OSError, TypeError): return []
    out, seen = [], set()
    for m in re.finditer(r"e\.o\.get\(\s*'([\w-]+)'\s*(?:,\s*((?:[^()]|\([^()]*\))+?))?\)|e\.o\[\s*'([\w-]+)'\s*\]|'([\w-]+)'\s+in\s+e\.o", src):
        key = m.group(1) or m.group(3) or m.group(4)
        if not key or key in seen or key.startswith('_'): continue
        seen.add(key); d = _default(m.group(2)) if m.group(2) else None
        out.append(_typed(key, d))
    return out


def _typed(key, d):
    p = {'key': key, 'label': key.replace('_', ' ').capitalize(), 'default': d}
    if key in COLOR_KEYS: p.update(type='color', alpha=True)
    elif key == 'images': p.update(type='media', help='"@t" frames of this video, clip.mp4@t, image / video files or a folder (items separated by |)')
    elif key == 'words': p.update(type='words', help='JSON file of words in edit time')
    elif key in TIME_KEYS: p['type'] = 'time'
    elif key in MULTI_TIME: p.update(type='text', help='edit-time seconds separated by |')
    elif key in ENUM_HINTS: p.update(type='enum', options=ENUM_HINTS[key])
    elif isinstance(d, bool): p['type'] = 'bool'
    elif isinstance(d, int): p['type'] = 'int'
    elif isinstance(d, float): p['type'] = 'float'
    elif isinstance(d, str) and re.fullmatch(r'-?\d+(\.\d+)?', d or 'x'): p['type'] = 'float'; p['default'] = float(d)
    else:
        p['type'] = 'text'
        if key in TEXT_KEYS or (isinstance(d, str) and '|' in d): p['multiline'] = True; p['help'] = 'lines separated by |'
    return p


def _category(name):
    try:
        from .catalog_specs import SPECS
        s = SPECS.get(name)
        if s and s.get('category') and s.get('track'): return s['category'], s['track']
    except ImportError:
        pass
    if name in TRANSITIONS: return 'transition', 'transitions'
    if name in CAMERA: return 'camera', 'camera'
    if name == 'captions': return 'captions', 'captions'
    if name in TEXT: return 'text', 'text'
    if name in CARDS: return 'cards', 'overlay'
    if name in SOCIAL: return 'social', 'overlay'
    if name in GRADE: return 'grade', 'grade'
    return 'motion', 'overlay'


def build():
    F = fx()
    from . import effects_pro  # noqa: F401  (registers our effects)
    for mod in ('effects_bg', 'filters', 'chroma', 'effects_objects'):
        try: __import__(f'studio.{mod}')
        except ImportError: pass
    try: from .catalog_specs import SPECS
    except ImportError: SPECS = {}
    effects = []
    for name, (fn, desc) in F.EFFECTS.items():
        cat, track = _category(name)
        spec = {'name': name, 'label': name.replace('-', ' ').title(), 'category': cat, 'track': track, 'desc': desc,
                'default_duration': 0.3 if cat == 'transition' else 3.0, 'params': infer_params(fn)}
        for extra in (SPECS.get(name), getattr(fn, 'spec', None)):
            if not extra: continue
            byk = {p['key']: p for p in spec['params']}
            for p in extra.get('params', []):                       # curated params refine the inferred ones
                byk[p['key']] = {**byk.get(p['key'], {}), **p}
            spec.update({k: v for k, v in extra.items() if k != 'params'}); spec['params'] = list(byk.values())
        for p in spec['params']:                                   # time lists move with their clip in the editor
            if p['key'] in MULTI_TIME and p.get('type') != 'time': p.update(type='time', multiple=True, step=0.01)
        spec['params'] = [p for p in spec['params'] if not p['key'].startswith('_')]
        effects.append(enrich(spec))
    templates = []
    try:
        from .templates import list_templates
        templates = list_templates()
    except Exception:
        pass
    return {'effects': sorted(effects, key=lambda s: (s['category'], s['name'])), 'templates': templates, 'guide': GUIDE_RULES}


def main():
    as_json = json_cli()
    cat = build()
    if as_json:
        emit('result', ok=True, **cat)
    else:
        for s in cat['effects']:
            print(f"{s['category']:10s} {s['name']:24s} {', '.join(p['key'] for p in s['params'])}")
        print(f"\n{len(cat['effects'])} effects, {len(cat['templates'])} templates")


if __name__ == '__main__':
    run_cli(main)

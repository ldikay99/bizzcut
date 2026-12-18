"""Templates: named, reusable groups of clips with times relative to the insertion point (docs/CONTRACT.md).

    {"name", "label", "desc", "duration", "clips": [{"fx", "track", "start", "end", "params": {...}}]}

list_templates()           every template (sorted by name), as stored
load_template(name)        one template
instantiate(name, at, params=None)
                           plan clips ready to append to plan.json: every clip and every time-typed param
                           (`at`, the `|`-lists in `times` / `ticks`) shifted by `at`; `params` overrides
                           per fx name, e.g. {"text": {"text": "My hook"}}.
"""
import json
from pathlib import Path

DIR = Path(__file__).resolve().parent
TIME_LISTS = ('times', 'ticks')
RELATIVE_LISTS = ('apple-toggles',)           # its ticks are seconds into the clip, not edit time


def list_templates():
    return [load_template(p.stem) for p in sorted(DIR.glob('*.json'))]


def load_template(name):
    p = DIR / f'{name}.json'
    if not p.exists(): raise KeyError(f"no template '{name}' (have: {', '.join(q.stem for q in sorted(DIR.glob('*.json')))})")
    t = json.loads(p.read_text(encoding='utf-8')); t.setdefault('name', name)
    return t


def _time_keys(fx_name):
    try:
        from ..catalog_specs import SPECS
        return {q['key'] for q in SPECS.get(fx_name, {}).get('params', []) if q.get('type') == 'time'}
    except Exception:
        return {'at'}


def instantiate(name, at=0.0, params=None):
    t = load_template(name); at = float(at); out = []
    for c in t['clips']:
        prm = dict(c.get('params', {})); prm.update((params or {}).get(c['fx'], {}))
        for k in _time_keys(c['fx']):
            if prm.get(k) not in (None, ''): prm[k] = round(float(prm[k]) + at, 3)
        for k in TIME_LISTS:
            if prm.get(k) and c['fx'] not in RELATIVE_LISTS: prm[k] = '|'.join(f'{float(x) + at:.3f}' for x in str(prm[k]).split('|') if x.strip())
        out.append({'fx': c['fx'], 'track': c.get('track'), 'start': round(at + float(c['start']), 3), 'end': round(at + float(c['end']), 3), **prm})
    return out

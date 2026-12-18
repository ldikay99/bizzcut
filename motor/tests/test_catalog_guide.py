"""The catalog explains itself: every effect says what it is for, when to use it, where it sits and how it is placed,
and every param has a sentence, a unit and a role (studio/catalog_guide.py).

    .venv/Scripts/python -m unittest tests.test_catalog_guide -v
"""
import codecs, json, sys, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio.catalog import build  # noqa: E402
from studio.catalog_guide import EFFECTS, GUIDE_RULES, PARAMS  # noqa: E402

STATUS = {'recommended', 'ok', 'sparingly', 'rejected'}
DEPTH = {'behind', 'front', 'mixed', 'full-frame', 'camera', 'cut'}
ROLES = {'content', 'style', 'position', 'timing', 'media'}
MODELS = {'cut', 'camera', 'full-frame', 'layer', 'params', 'auto'}
CAT = build()
BY = {e['name']: e for e in CAT['effects']}


class GuideTest(unittest.TestCase):
    def test_every_effect_is_explained(self):
        for name, s in BY.items():
            with self.subTest(effect=name):
                self.assertIn(name, EFFECTS, 'no curated guidance')
                for k in ('purpose', 'use_when'): self.assertGreater(len(s[k]), 12, k)
                self.assertIn(s['status'], STATUS); self.assertIn(s['depth'], DEPTH)
                self.assertIn(s['position']['model'], MODELS); self.assertTrue(s['position']['how'])
                d = s['duration']; self.assertTrue(0 < d['min'] <= d['typical'] <= d['max'], d)
                self.assertTrue(s['intents'])
                for alt in s.get('instead', []): self.assertIn(alt, BY, f'instead names an unknown effect {alt}')

    def test_no_stale_guidance(self):
        self.assertEqual(sorted(set(EFFECTS) - set(BY)), [], 'guidance for effects that do not exist')
        keys = {(n, p['key']) for n, s in BY.items() for p in s['params']}
        stale = [k for k in PARAMS if k[0] != '*' and k not in keys]
        self.assertEqual(stale, [], 'param guidance for params that do not exist')

    def test_every_param_is_explained(self):
        for name, s in BY.items():
            for p in s['params']:
                with self.subTest(effect=name, param=p['key']):
                    self.assertGreater(len(p.get('help', '')), 3)
                    self.assertIn(p['role'], ROLES)
                    if p['type'] not in ('text',): self.assertTrue(p.get('unit'), 'no unit')
                    if p['type'] == 'enum': self.assertTrue(p.get('options'))
                    for o in p.get('option_help', {}): self.assertIn(o, p.get('options', []), 'option_help for an unknown option')

    def test_examples_are_valid_clips(self):
        for name, s in BY.items():
            with self.subTest(effect=name):
                ex = s['example']; keys = {p['key'] for p in s['params']}
                self.assertEqual(ex['fx'], name); self.assertLess(ex['start'], ex['end'])
                self.assertEqual(sorted(set(ex['params']) - keys), [], 'example uses params the effect does not have')
                if 'at' in ex['params']: self.assertTrue(ex['start'] <= ex['params']['at'] <= ex['end'])

    def test_user_rules(self):
        rejected = sorted(n for n, s in BY.items() if s['status'] == 'rejected')
        self.assertEqual(rejected, ['push-transition', 'slide', 'the-bill', 'whip'])
        for n in ('zoom-in', 'zoom-out', 'zoom-through', 'crash-zoom', 'captions', 'refs'): self.assertEqual(BY[n]['status'], 'recommended')
        rules = ' '.join(GUIDE_RULES['editorial']).lower()
        for w in ('never cover the face', 'behind the person', 'whip', 'the-bill', 'one graphic layer at a time', 'hook'): self.assertIn(w, rules)
        for k in ('time', 'values', 'colors', 'media', 'position', 'lanes', 'generic'): self.assertTrue(GUIDE_RULES[k])
        self.assertIn('#RRGGBBAA', GUIDE_RULES['colors'])
        self.assertIn('@', GUIDE_RULES['media'])

    def test_relative_times_are_not_moved_with_the_clip(self):
        ticks = next(p for p in BY['apple-toggles']['params'] if p['key'] == 'ticks')
        self.assertTrue(ticks['relative']); self.assertNotEqual(ticks['type'], 'time')
        todo = next(p for p in BY['todo']['params'] if p['key'] == 'ticks')
        self.assertEqual(todo['type'], 'time')

    def test_position_params(self):
        def roles(n): return {p['key'] for p in BY[n]['params'] if p['role'] == 'position'}
        self.assertTrue({'pos', 'x', 'y'} <= roles('text'))
        self.assertTrue({'anchor', 'x', 'y'} <= roles('sticker'))
        self.assertTrue({'layer_x', 'layer_y', 'layer_scale'} <= roles('kinetic'))
        self.assertEqual(BY['kinetic']['position']['model'], 'layer')
        self.assertEqual(BY['zoom-in']['position']['model'], 'cut')
        self.assertEqual([m['key'] for m in BY['orbit']['media']], ['images'])

    def test_no_branding_or_vendor_names(self):
        blob = json.dumps({'e': CAT['effects'], 'g': GUIDE_RULES}).lower()
        for w in [' ai ', 'prompt', 'artifact'] + [codecs.decode(w, 'rot13') for w in ('pynhqr', 'tcg', 'bcranv', 'nagueby', 'trzvav')]:
            self.assertNotIn(w, blob)


if __name__ == '__main__':
    unittest.main()

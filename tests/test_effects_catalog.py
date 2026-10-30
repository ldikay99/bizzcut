"""Effects library checks: every registered effect has a valid curated spec, renders frames with its default params,
filters are accurate, templates load.

    .venv/Scripts/python -m unittest tests.test_effects_catalog -v      (or: python -m pytest tests)
"""
import codecs, json, math, os, sys, tempfile, unittest
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import effects_pro  # noqa: E402,F401  (registers every effect)
from studio import filters as FL  # noqa: E402
from studio.catalog_specs import SPECS  # noqa: E402
from studio.common import fx  # noqa: E402
from studio.templates import instantiate, list_templates  # noqa: E402

F = fx()
CATEGORIES = {'motion', 'text', 'cards', 'camera', 'grade', 'transition', 'social', 'data', 'captions', 'background', 'media'}
LANES = {'camera', 'overlay', 'text', 'captions', 'transitions', 'grade', 'audio', 'video'}
TYPES = {'int', 'float', 'text', 'color', 'enum', 'font', 'bool', 'time', 'media', 'words', 'comments', 'emoji'}
RESERVED = {'id', 'fx', 'start', 'end', 'enabled', 'track'}      # plan keys that must never be effect params
W, H = 432, 768                                                   # small 9:16 frame: fast, same code paths


def frame_ctx(seed=0):
    """A synthetic talking-head frame: gradient room, an elliptical 'person' matte, a face box."""
    rng = np.random.default_rng(seed); yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    img = np.stack([xx / W, yy / H, 0.5 + 0.3 * np.sin(xx / 37)], -1).astype(np.float32) * 0.8 + rng.random((H, W, 3), dtype=np.float32) * 0.1
    m = (((xx - W / 2) / (W * 0.28)) ** 2 + ((yy - H * 0.62) / (H * 0.42)) ** 2 < 1).astype(np.float32)
    c = F.Ctx(); c.W, c.H, c.fps = W, H, 30.0; c.img = img; c.m = m
    c.fx, c.fy, c.fw = W / 2, H * 0.36, W * 0.2; c.src = None; c.grade_at = None; c.shot = 0
    return c


def default_clip(name, d):
    spec = SPECS[name]; clip = {'fx': name, 'start': 0.0, 'end': d}
    for p in spec['params']:
        if p['default'] not in (None, '') and p['type'] not in ('media', 'words', 'comments'): clip[p['key']] = p['default']
    return clip


def curated():
    """Effects described in catalog_specs. Optional packs (effects_bg, filters) carry their own .spec and are tested
    with their module; they register only when something imports them, so the result must not depend on test order."""
    return [n for n, (fn, _) in F.EFFECTS.items() if not getattr(fn, 'spec', None)]


class CatalogTest(unittest.TestCase):
    def test_every_effect_has_a_valid_spec(self):
        self.assertEqual(sorted(set(curated()) - set(SPECS)), [], 'effects without a spec')
        self.assertEqual(sorted(set(SPECS) - set(F.EFFECTS)), [], 'specs for unknown effects')
        for name, s in SPECS.items():
            with self.subTest(effect=name):
                self.assertEqual(s['name'], name)
                for k in ('label', 'desc'): self.assertTrue(s[k])
                self.assertIn(s['category'], CATEGORIES); self.assertIn(s['track'], LANES)
                self.assertGreater(s['default_duration'], 0)
                keys = [p['key'] for p in s['params']]
                self.assertEqual(len(keys), len(set(keys)), 'duplicate param keys')
                self.assertFalse(set(keys) & RESERVED, 'param collides with a plan key')
                for p in s['params']:
                    self.assertIn(p['type'], TYPES, p['key'])
                    if p['type'] in ('enum', 'font'): self.assertIn(p['default'], p['options'], p['key'])
                    if p['type'] in ('int', 'float') and p['default'] is not None and 'min' in p:
                        self.assertTrue(p['min'] <= p['default'] <= p['max'], f"{p['key']} default outside its range")
                    if p['type'] == 'color' and p['default']: F.rgb(p['default'], (0, 0, 0))

    def test_no_branding_in_defaults(self):
        blob = json.dumps(SPECS).lower()
        for word in [codecs.decode(w, 'rot13') if i in (3, 4, 5) else w for i, w in enumerate((' ai ', 'prompt', 'artifact', 'pynhqr', 'tcg', 'bcranv', '/effects'))]:   # product names stored encoded
            self.assertNotIn(word, blob)

    def test_no_emoji_anywhere(self):
        """Graphics are drawn in code; no emoji in defaults, templates or effect sources."""
        import glob, re
        pat = re.compile('[🀀-🫿☀-➿⬀-⯿️↔-↙↩↪]')
        root = Path(__file__).resolve().parent.parent
        files = [root / 'vendor' / 'fx.py'] + [Path(f) for f in glob.glob(str(root / 'studio' / '*.py')) + glob.glob(str(root / 'studio' / 'templates' / '*.json'))]
        for f in files:
            with self.subTest(file=f.name): self.assertIsNone(pat.search(f.read_text(encoding='utf-8')))
        self.assertIsNone(pat.search(json.dumps(SPECS, ensure_ascii=False)))
        self.assertFalse(hasattr(F, 'emoji'), 'no emoji renderer in the library')

    def test_defaults_render(self):
        """Every effect, with only its spec defaults, renders frames at the start, middle and end of a clip."""
        words = Path(tempfile.mkdtemp()) / 'words.json'
        words.write_text(json.dumps([{'w': w, 's': 0.3 * j, 'e': 0.3 * j + 0.25} for j, w in enumerate('one two three four five six'.split())]))
        cards = [Image.fromarray((np.random.default_rng(j).random((320, 180, 3)) * 255).astype(np.uint8)) for j in range(4)]
        for name in sorted(curated()):
            with self.subTest(effect=name):
                d = SPECS[name]['default_duration']; clip = default_clip(name, d)
                if name == 'captions': clip['words'] = str(words)
                e = F.Fx(clip, 30)
                if name in F.CARD_FX or name in getattr(F, 'PRO_CARD_FX', ()): e.cards = list(cards)
                for lt in (0.0, d * 0.5, d * 0.97):
                    c = frame_ctx(); c.lt = lt; c.t = lt; c.frame = int(lt * 30)
                    F.EFFECTS[name][0](c, e)
                    self.assertEqual(c.img.shape, (H, W, 3)); self.assertTrue(np.isfinite(c.img).all())
                    self.assertEqual(c.m.shape, (H, W))


def _lum(hexc):
    r, g, b = (int(hexc.lstrip('#')[i:i + 2], 16) / 255 for i in (0, 2, 4))
    lin = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)


def contrast(a, b):
    la, lb = sorted((_lum(a), _lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


class PresetTest(unittest.TestCase):
    """Style presets (catalog `presets`): valid params for their effect, readable palettes, served by the catalog."""
    REQUIRED = {'text': 40, 'captions': 10, 'kinetic': 20, 'lower-third': 12, 'sticker': 40, 'callout': 12, 'highlight-box': 8,
                'messages': 3, 'comment-box': 2}
    CONTENT_OK = {('messages', 'title')}                         # text params a preset may set (labels, not the user's words)

    def test_required_effects_have_presets(self):
        for name, n in self.REQUIRED.items():
            with self.subTest(effect=name):
                self.assertGreaterEqual(len(SPECS[name].get('presets', [])), n)
                groups = {p['group'] for p in SPECS[name]['presets']}
                self.assertTrue(groups, 'presets are grouped in sections')

    def test_presets_are_valid_params(self):
        from studio.catalog_specs import GROUPS
        for name, s in SPECS.items():
            spec = {p['key']: p for p in s['params']}
            ids = [p['id'] for p in s.get('presets', [])]
            self.assertEqual(len(ids), len(set(ids)), f'{name}: duplicate preset ids')
            for pr in s.get('presets', []):
                with self.subTest(effect=name, preset=pr['id']):
                    self.assertTrue(pr['label'] and pr['id']); self.assertIn(pr['group'], GROUPS)
                    self.assertTrue(pr['params'], 'a preset changes something')
                    for k, v in pr['params'].items():
                        self.assertIn(k, spec, f'unknown param {k}')
                        p = spec[k]
                        self.assertNotIn(k, RESERVED)
                        if p['type'] in ('text', 'words', 'media', 'time', 'comments'): self.assertIn((name, k), self.CONTENT_OK, f'{k}: presets never touch content')
                        if v is None: continue
                        if p['type'] == 'enum': self.assertIn(v, p['options'])
                        if p['type'] == 'font': self.assertIsNotNone(F.TL.parse_ref(v), v)
                        if p['type'] in ('int', 'float'):
                            self.assertIsInstance(v, (int, float))
                            if 'min' in p: self.assertTrue(p['min'] <= v <= p['max'], f'{k}={v} outside its range')
                        if p['type'] == 'color': F.rgb(v, (0, 0, 0)); self.assertRegex(v, r'^#[0-9A-F]{6}([0-9A-F]{2})?$')
                        if p['type'] == 'bool': self.assertIn(v, ('0', '1'))

    def test_palettes_are_readable(self):
        from studio.catalog_specs import PALETTES
        for name, fg, acc, on_acc, box in PALETTES:
            with self.subTest(palette=name):
                if len(box) == 9: self.assertGreaterEqual(int(box[7:], 16), 0x99, 'a translucent box still carries the text')
                self.assertGreaterEqual(contrast(fg, box[:7]), 7.0, 'text on its box')
                self.assertGreaterEqual(contrast(on_acc, acc), 4.5, 'highlighted word on the accent')
        for pr in SPECS['text']['presets']:
            o = pr['params']
            if 'color' in o and o.get('bg', 'none') == 'none' and _lum(o['color']) < 0.2:
                self.fail(f"{pr['id']}: dark text without a box")

    def test_looks_render(self):
        """Every text look renders frames (catches option combinations the effect does not handle)."""
        for name in ('text', 'lower-third', 'sticker', 'callout', 'kinetic'):
            for pr in SPECS[name]['presets']:
                with self.subTest(effect=name, preset=pr['id']):
                    clip = {**default_clip(name, 2.0), **{k: v for k, v in pr['params'].items() if v is not None}}
                    e = F.Fx(clip, 30)
                    for lt in (0.0, 0.6, 1.95):
                        c = frame_ctx(); c.lt = lt; c.t = lt; c.frame = int(lt * 30)
                        F.EFFECTS[name][0](c, e)
                        self.assertTrue(np.isfinite(c.img).all())

    def test_catalog_serves_presets(self):
        from studio.catalog import build
        cat = {e['name']: e for e in build()['effects']}
        for name in self.REQUIRED:
            self.assertEqual(cat[name].get('presets'), SPECS[name]['presets'])


class FilterTest(unittest.TestCase):
    def setUp(self):
        self.c = frame_ctx(); self.c.lt = 1.0; self.c.t = 1.0; self.c.frame = 30
        self.ref = np.round(np.clip(self.c.img, 0, 1) * 255) / 255

    def run_fx(self, clip):
        e = F.Fx({'start': 0, 'end': 2, **clip}, 30); F.EFFECTS[clip['fx']][0](self.c, e); return self.c.img

    def test_neutral_adjust_is_identity(self):
        self.assertLess(np.abs(self.run_fx({'fx': 'adjust'}) - self.ref).max(), 1.5 / 255)

    def test_3d_table_matches_direct_evaluation(self):
        fn = FL.LOOKS['warm-film']['fn']; FL.Table.build(fn).apply(self.c)
        self.assertLess(np.abs(self.c.img - np.clip(fn(self.ref), 0, 1)).max(), 1.0 / 255)

    def test_cube_round_trip(self):
        fn = FL.LOOKS['teal-orange']['fn']; path = Path(tempfile.mkdtemp()) / 'look.cube'
        FL.write_cube(FL.Table.build(fn), path, 33)
        self.run_fx({'fx': 'lut', 'file': str(path)})
        self.assertLess(np.abs(self.c.img - np.clip(fn(self.ref), 0, 1)).mean(), 1.0 / 255)

    def test_fade_and_mix(self):
        e = F.Fx({'fx': 'black-white', 'start': 0, 'end': 2, 'fade_in': 1.0, 'mix': 0.5}, 30)
        self.c.lt = 0.0; self.assertEqual(FL.strength(self.c, e), 0.0)
        self.c.lt = 1.5; self.assertAlmostEqual(FL.strength(self.c, e), 0.5)
        e2 = F.Fx({'fx': 'black-white', 'start': 0, 'end': 2, 'mix': 0, 'mix_end': 1}, 30)
        self.c.lt = 1.0; self.assertAlmostEqual(FL.strength(self.c, e2), 0.5)

    def test_grain_is_repeatable(self):
        a = self.run_fx({'fx': 'grain'}).copy(); self.c = frame_ctx(); self.c.lt = 1.0; self.c.t = 1.0; self.c.frame = 30
        self.assertTrue(np.array_equal(a, self.run_fx({'fx': 'grain'})))

    def test_curves_parse(self):
        xs, ys = FL.parse_points('0,0 64,50 192,200 255,255'); self.assertAlmostEqual(float(xs[1]), 64 / 255, 4)
        x = np.linspace(0, 1, 50, dtype=np.float32); y = FL.pchip(xs, ys, x)
        self.assertTrue(np.all(np.diff(y) >= -1e-6), 'curve must stay monotone')


class TemplateTest(unittest.TestCase):
    def test_templates(self):
        ts = list_templates(); self.assertGreaterEqual(len(ts), 6)
        for t in ts:
            with self.subTest(template=t['name']):
                for k in ('name', 'label', 'desc', 'clips'): self.assertTrue(t[k])
                for c in t['clips']:
                    self.assertIn(c['fx'], F.EFFECTS); self.assertLess(c['start'], c['end'])
                    known = {p['key'] for p in SPECS[c['fx']]['params']}
                    self.assertFalse(set(c.get('params', {})) - known, 'unknown params')
                clips = instantiate(t['name'], 10.0)
                self.assertEqual(len(clips), len(t['clips']))
                self.assertTrue(all(math.isclose(a['start'], b['start'] + 10.0) for a, b in zip(clips, t['clips'])))
                for c, src in zip(clips, t['clips']):
                    if 'at' in src.get('params', {}): self.assertAlmostEqual(c['at'], src['params']['at'] + 10.0)


if __name__ == '__main__':
    unittest.main()


class TestNames(unittest.TestCase):
    def test_no_alias_shadows_an_effect(self):
        """An alias with the same name as a registered effect would silently render a different effect."""
        F = fx(); shadowed = sorted(set(F.ALIASES) & set(F.EFFECTS))
        self.assertEqual(shadowed, [], f'aliases hide real effects: {shadowed}')

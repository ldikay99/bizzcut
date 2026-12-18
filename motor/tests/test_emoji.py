"""Our own emoji and sticker library (docs/EMOJI.md): catalogue integrity, the rasteriser, recolouring and the `emoji`
effect.

    .venv/bin/python -m pytest -q tests/test_emoji.py
"""
import json, math, re, sys, unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / 'tools' / 'emoji'))
from studio import effects_pro  # noqa: E402,F401  (registers every effect)
from studio import emoji as E  # noqa: E402
from studio import emoji_fx as EF  # noqa: E402
from studio.common import fx  # noqa: E402
from tests.test_effects_catalog import frame_ctx  # noqa: E402

F = fx()
TOKEN = re.compile(r'^(#[0-9A-Fa-f]{6}|[psakw])([+-]\d{1,2})?$')
CATS = {'faces', 'hands', 'hearts', 'symbols', 'arrows', 'money', 'time', 'communication', 'tech', 'media', 'clinic', 'food', 'nature'}


class CatalogueTest(unittest.TestCase):
    def test_every_item_is_complete(self):
        cat = json.loads((ROOT / 'library' / 'emoji' / 'catalog.json').read_text(encoding='utf-8'))
        draw = json.loads((ROOT / 'library' / 'emoji' / 'draw.json').read_text(encoding='utf-8'))
        names = [it['name'] for it in cat['items']]
        self.assertGreaterEqual(len(names), 150)
        self.assertEqual(len(names), len(set(names)), 'duplicate names')
        self.assertEqual(set(draw), set(names))
        self.assertEqual({it['category'] for it in cat['items']}, CATS)
        for it in cat['items']:
            with self.subTest(item=it['name']):
                self.assertRegex(it['name'], r'^[a-z0-9]+(-[a-z0-9]+)*$')
                self.assertGreaterEqual(len(it['keywords']), 3)
                for k in ('p', 's', 'a'): self.assertRegex(it['colors'][k], r'^#[0-9A-Fa-f]{6}$')
                for st in ('flat', 'volume'):
                    nodes = draw[it['name']][st]; self.assertTrue(nodes)
                    for i, n in enumerate(nodes):
                        if 'c' in n: self.assertLess(n['c'], i)
                        for v in (n.get('f'), n.get('s')):
                            toks = [v] if isinstance(v, str) else [s[1] for s in v['s']] if isinstance(v, dict) else []
                            for t in toks: self.assertRegex(t, TOKEN)

    def test_svg_sources_exist(self):
        for st in ('flat', 'volume'):
            files = list((ROOT / 'library' / 'emoji' / 'svg' / st).glob('*.svg'))
            self.assertEqual(len(files), len(E.catalog()))
            self.assertTrue(files[0].read_text().startswith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"'))


class RasterTest(unittest.TestCase):
    def test_colour_tokens(self):
        cols = {'p': (200, 100, 50)}
        self.assertEqual(E.resolve('p', cols), (200, 100, 50))
        self.assertEqual(E.resolve('p+20', cols), (211, 131, 91))       # 200 + 55 * 0.2 = 211; 100 + 31 = 131; 50 + 41 = 91
        self.assertEqual(E.resolve('p-50', cols), (100, 50, 25))
        self.assertEqual(E.resolve('k', cols), E.INK)
        self.assertEqual(E.resolve('#FF0000-10', cols), (230, 0, 0))

    def test_circle_coverage(self):
        """A circle of radius 32 (grid) at 128 px covers pi r^2 within a fraction of a percent."""
        from kit import circle
        m = E.fill_mask(circle(64, 64, 32).d(), 128)
        self.assertAlmostEqual(float(m.sum()) / (math.pi * 32 * 32), 1.0, delta=0.006)
        self.assertAlmostEqual(float(m[64, 64]), 1.0); self.assertEqual(float(m[2, 2]), 0.0)

    def test_even_odd_hole(self):
        from kit import circle
        m = E.fill_mask((circle(64, 64, 40) + circle(64, 64, 20)).d(), 128)
        self.assertEqual(float(m[64, 64]), 0.0); self.assertEqual(float(m[64, 34]), 1.0)

    def test_every_item_renders_in_both_styles(self):
        for name in E.catalog():
            for st in E.STYLES:
                im = E.image(name, st, 40)
                a = np.asarray(im)[..., 3]
                with self.subTest(item=name, style=st):
                    self.assertGreater(int((a > 128).sum()), 40, 'almost empty')

    def test_recolour(self):
        base = np.asarray(E.image('heart', 'flat', 64)).astype(int)
        blue = np.asarray(E.image('heart', 'flat', 64, {'p': (40, 90, 255)})).astype(int)
        self.assertEqual(tuple(blue[32, 30, :3]), (40, 90, 255))
        self.assertNotEqual(tuple(base[32, 30, :3]), (40, 90, 255))
        self.assertTrue(np.array_equal(base[..., 3], blue[..., 3]), 'recolouring keeps the shape')


class EffectTest(unittest.TestCase):
    def render(self, params, lt, d=2.0):
        clip = {'fx': 'emoji', 'start': 0.0, 'end': d, **params}
        e = F.Fx(clip, 30); c = frame_ctx(); before = c.img.copy(); c.lt = c.t = lt; c.frame = int(lt * 30)
        F.EFFECTS['emoji'][0](c, e)
        return float(np.abs(c.img - before).mean())

    def test_animations_draw(self):
        for anim in EF.ANIMS:
            for lt in (0.05, 0.5, 1.5):
                with self.subTest(anim=anim, lt=lt):
                    diff = self.render({'name': 'rocket', 'anim': anim, 'style': 'flat', 'anchor': 'bottom-left'}, lt)
                    if lt > 0.3 or anim in ('bounce', 'wiggle', 'none'): self.assertGreater(diff, 0.001)

    def test_unknown_name_still_draws(self):
        self.assertGreater(self.render({'name': 'no-such-item', 'anchor': 'bottom-left'}, 0.8), 0.001)

    def test_curves(self):
        """pop overshoots then settles; spin-in turns a full circle; every entrance ends at scale 1."""
        sc = [EF.motion('pop', t, 2, 100, 1920, 0)[0] for t in (0.0, 0.25, 0.32, 1.0)]
        self.assertAlmostEqual(sc[0], 0.2); self.assertGreater(sc[1], 1.0); self.assertAlmostEqual(sc[3], 1.0)
        self.assertAlmostEqual(EF.motion('spin-in', 0.0, 2, 100, 1920, 0)[1], -360)
        for a in EF.ANIMS:
            if a != 'burst': self.assertAlmostEqual(EF.motion(a, 1.2, 2, 100, 1920, 0)[0], 1.0, msg=a)


if __name__ == '__main__':
    unittest.main()

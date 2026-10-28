"""Colours with alpha (RGBA): the parser, see-through rendering, and alpha 255 = the old opaque output.

    .venv/Scripts/python -m unittest tests.test_rgba -v
"""
import json, sys, tempfile, unittest
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import effects_pro  # noqa: E402,F401  (registers every effect)
from studio.catalog_specs import SPECS  # noqa: E402
from studio.common import fx  # noqa: E402

F = fx()
W, H = 432, 768
GREY = 0.5


def flat_ctx(v=GREY, person=False):
    """A flat grey frame (so a composite can be predicted exactly); no person unless asked."""
    c = F.Ctx(); c.W, c.H, c.fps = W, H, 30.0
    c.img = np.full((H, W, 3), v, np.float32); c.m = np.zeros((H, W), np.float32)
    if person:
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        c.m = (((xx - W / 2) / (W * 0.28)) ** 2 + ((yy - H * 0.62) / (H * 0.42)) ** 2 < 1).astype(np.float32)
    c.fx, c.fy, c.fw = W / 2, H * 0.36, W * 0.2; c.src = None; c.grade_at = None; c.shot = 0
    return c


def render(clip, lt, ctx=None, cards=None):
    e = F.Fx(dict(clip), 30)
    if cards: e.cards = list(cards)
    c = ctx or flat_ctx(); c.lt = lt; c.t = clip['start'] + lt; c.frame = int(c.t * 30)
    F.EFFECTS[clip['fx']][0](c, e)
    return c.img


class ParserTest(unittest.TestCase):
    def test_formats(self):
        cases = {
            '#FFD60A': (255, 214, 10, 255), 'ffd60a': (255, 214, 10, 255), '#ffd60a80': (255, 214, 10, 128), '#FFD60AFF': (255, 214, 10, 255),
            '#FD0': (255, 221, 0, 255), '#FD08': (255, 221, 0, 136), '#000000': (0, 0, 0, 255), '  #FFFFFF00 ': (255, 255, 255, 0),
            'rgb(255, 214, 10)': (255, 214, 10, 255), 'RGB(255,214,10)': (255, 214, 10, 255), 'rgb(255 214 10)': (255, 214, 10, 255),
            'rgba(255, 214, 10, 0.5)': (255, 214, 10, 128), 'rgba(255,214,10,1)': (255, 214, 10, 255), 'rgba(255,214,10,0)': (255, 214, 10, 0),
            'rgba(255, 214, 10, 128)': (255, 214, 10, 128), 'rgba(255, 214, 10, 50%)': (255, 214, 10, 128), 'rgb(255 214 10 / 0.25)': (255, 214, 10, 64),
            'rgb(100%, 0%, 50%)': (255, 0, 128, 255), 'rgb(300, -5, 10)': (255, 0, 10, 255), 'rgba(1,2,3,7)': (1, 2, 3, 7),
            'white': (255, 255, 255, 255), 'Black': (0, 0, 0, 255), 'transparent': (0, 0, 0, 0),
        }
        for v, want in cases.items():
            with self.subTest(v=v): self.assertEqual(F.parse_colour(v), want)

    def test_lists(self):
        self.assertEqual(F.parse_colour([1, 2, 3]), (1, 2, 3, 255))
        self.assertEqual(F.parse_colour((1, 2, 3, 0.5)), (1, 2, 3, 128))
        self.assertEqual(F.parse_colour([1, 2, 3, 200]), (1, 2, 3, 200))
        self.assertEqual(F.parse_colour([1, 2, 3, 1]), (1, 2, 3, 255))           # <= 1 is a fraction
        self.assertEqual(F.parse_colour(F.Colour(9, 8, 7, 99)), (9, 8, 7, 99))

    def test_invalid_falls_back(self):
        for v in (None, '', '   ', 'nope', '#12', '#12345', '#1234567', '#GGHHII', 'rgb(1,2)', 'rgb(1,2,3,4,5)', 'rgba(a,b,c)', 'rgb(1,2,3',
                  [1, 2], [1, 2, 3, 4, 5], ['x', 1, 2], {}, True, object()):
            with self.subTest(v=v):
                self.assertIsNone(F.parse_colour(v))
                self.assertEqual(F.rgba(v, (9, 9, 9)), (9, 9, 9, 255))
                self.assertEqual(F.rgb(v, (9, 9, 9)), (9, 9, 9))
                self.assertEqual(F.alpha(v), 1.0)
        self.assertIsNone(F.rgba('nope', None))
        self.assertEqual(F.rgba('nope', (1, 2, 3, 4)), (1, 2, 3, 4))

    def test_rgb_stays_a_3_tuple(self):
        c = F.rgb('#FFD60A80', (0, 0, 0))
        self.assertEqual(len(c), 3); self.assertEqual(c, (255, 214, 10)); self.assertEqual(tuple(c), (255, 214, 10))
        self.assertEqual(c.a, 128); self.assertEqual(c + (255,), (255, 214, 10, 255))
        self.assertEqual(np.float32(c).shape, (3,)); self.assertEqual(sum(c), 479)
        self.assertEqual(F.rgb('#FFD60A', (0, 0, 0)).a, 255)
        self.assertEqual(F.rgba('#FFD60A80'), (255, 214, 10, 128))
        self.assertAlmostEqual(F.alpha('#FFD60A80'), 128 / 255); self.assertEqual(F.alpha('#FFD60A'), 1.0)

    def test_ink(self):
        self.assertEqual(F.ink((1, 2, 3)), (1, 2, 3, 255)); self.assertEqual(F.ink((1, 2, 3), 90), (1, 2, 3, 90))
        self.assertEqual(F.ink(F.rgb('#01020380', None)), (1, 2, 3, 128))
        self.assertEqual(F.ink(F.rgb('#01020380', None), 255 // 2), (1, 2, 3, 64))
        for a in range(256): self.assertEqual(F.ink(F.rgb('#010203', None), a), (1, 2, 3, a))   # opaque: exactly col + (a,)

    def test_catalog_marks_colour_params(self):
        n = 0
        for s in SPECS.values():
            for p in s['params']:
                if p['type'] == 'color':
                    n += 1; self.assertTrue(p.get('alpha'), f"{s['name']}.{p['key']}")
                    if p['default']: self.assertIsNotNone(F.parse_colour(p['default']), p['default'])
        self.assertGreater(n, 30)


class SeeThroughTest(unittest.TestCase):
    """Effects drawn with #RRGGBB80: the covered pixels really are a half mix of the colour and the frame."""
    HALF = 128 / 255

    def covered(self, clip, key, hexc, lt, tol=1.6 / 255, exact=True, ctx=None):
        op = render(dict(clip, **{key: hexc}), lt, ctx() if ctx else None)
        se = render(dict(clip, **{key: hexc + '80'}), lt, ctx() if ctx else None)
        colv = np.float32(F.rgb(hexc, None)) / 255
        mask = np.all(np.abs(op - colv) < 0.5 / 255, -1)                  # fully covered by the colour when opaque
        self.assertGreater(mask.sum(), 20, f"{clip['fx']}: no fully covered pixels found")
        got = se[mask]; bg = (ctx().img if ctx else flat_ctx().img)[mask]
        if exact:
            want = bg * (1 - self.HALF) + colv * self.HALF
            self.assertLess(float(np.abs(got - want).max()), tol, f"{clip['fx']}: not a half composite")
        else:                                                              # over a shadow or glow: between the frame and the colour
            d_col = np.abs(got - colv).mean(); d_bg = np.abs(got - bg).mean(); full = np.abs(colv - bg).mean()
            self.assertGreater(d_col, 0.2 * full, f"{clip['fx']}: still opaque"); self.assertGreater(d_bg, 0.2 * full, f"{clip['fx']}: vanished")
        return op, se, mask

    def test_progress_bar_fill(self):
        self.covered({'fx': 'progress-bar', 'start': 0, 'end': 4, 'track_opacity': 0, 'height': 30}, 'color', '#22C55E', 2.0)

    def test_text_line_box(self):
        clip = {'fx': 'text', 'start': 0, 'end': 3, 'text': 'Hello there', 'anim': 'fade', 'bg': 'box', 'bg_opacity': 1, 'pos': 'middle'}
        self.covered(clip, 'bg_color', '#1E3A8A', 1.5)

    def test_text_fill(self):
        clip = {'fx': 'text', 'start': 0, 'end': 3, 'text': 'HELLO', 'anim': 'fade', 'bg': 'box', 'bg_color': '#00000000', 'pos': 'middle', 'size': 0.2}
        self.covered(clip, 'color', '#FF2D55', 1.5)

    def test_text_highlight_box(self):
        clip = {'fx': 'text', 'start': 0, 'end': 3, 'text': 'one two three', 'anim': 'highlight', 'pos': 'middle'}
        self.covered(clip, 'accent', '#FFD60A', 2.5)

    def test_lower_third_bar(self):
        self.covered({'fx': 'lower-third', 'start': 0, 'end': 4, 'style': 'bar'}, 'accent', '#3A86FF', 2.0)

    def test_callout_stroke(self):
        self.covered({'fx': 'callout', 'start': 0, 'end': 2.5, 'shape': 'box', 'text': ''}, 'color', '#FF006E', 1.5)

    def test_split_headline_bar_on_its_card(self):
        """A see-through colour drawn on an opaque card blends with the card (it does not punch a hole in it)."""
        clip = {'fx': 'split-headline', 'start': 0, 'end': 3, 'push': 0}
        op = render(dict(clip, color='#22C55E'), 1.5); se = render(dict(clip, color='#22C55E80'), 1.5)
        cv = np.float32([34, 197, 94]) / 255; card = np.float32([244, 242, 236]) / 255
        mask = np.all(np.abs(op - cv) < 0.5 / 255, -1); mask[int(H * 0.36) - 2:] = False   # the card only (the pill below sits on the video)
        self.assertGreater(mask.sum(), 20)
        self.assertLess(float(np.abs(se[mask] - (card * (1 - self.HALF) + cv * self.HALF)).max()), 2 / 255)

    def test_sticker_and_captions(self):
        self.covered({'fx': 'sticker', 'start': 0, 'end': 2, 'icon': 'check', 'anim': 'pop', 'anchor': 'center'}, 'color', '#FF006E', 1.0, exact=False)
        words = Path(tempfile.mkdtemp()) / 'words.json'
        words.write_text(json.dumps([{'w': w, 's': 0.3 * j, 'e': 0.3 * j + 0.25} for j, w in enumerate('one two three'.split())]))
        self.covered({'fx': 'captions', 'start': 0, 'end': 3, 'words': str(words), 'size': 0.14}, 'accent', '#FF2D55', 0.4, exact=False)

    def test_dip_and_vignette_strength(self):
        clip = {'fx': 'dip', 'start': 0, 'end': 0.6, 'at': 0.3}
        full, half = render(dict(clip, color='#000000'), 0.3), render(dict(clip, color='#00000080'), 0.3)
        self.assertLess(float(full.mean()), 0.02)                              # all the way to black on the cut
        self.assertTrue(0.15 < float(half.mean()) < 0.4, float(half.mean()))   # about half way
        v = {'fx': 'vignette', 'start': 0, 'end': 3, 'amount': 0.8}
        d_full = GREY - render(dict(v, color='#000000'), 1)[5, 5].mean(); d_half = GREY - render(dict(v, color='#00000080'), 1)[5, 5].mean()
        self.assertAlmostEqual(d_half / d_full, self.HALF, delta=0.03)

    def test_transparent_draws_nothing(self):
        for clip in ({'fx': 'progress-bar', 'start': 0, 'end': 4, 'track_opacity': 0, 'color': 'transparent'},
                     {'fx': 'callout', 'start': 0, 'end': 2.5, 'shape': 'circle', 'text': '', 'color': '#FFD60A00'}):
            with self.subTest(fx=clip['fx']): self.assertLess(float(np.abs(render(clip, 1.2) - GREY).max()), 1e-4)


class OpaqueIdentityTest(unittest.TestCase):
    """Alpha 255 in any format renders byte-identical to the plain #RRGGBB, and the opaque drawing path is the
    exact PIL call the engine always made."""
    FORMS = (lambda h: h + 'FF', lambda h: h.lower(), lambda h: 'rgba({}, {}, {}, 1)'.format(*F.rgb(h, None)),
             lambda h: 'rgb({} {} {} / 100%)'.format(*F.rgb(h, None)), lambda h: list(F.rgb(h, None)) + [255])

    def test_forms_match(self):
        words = Path(tempfile.mkdtemp()) / 'words.json'
        words.write_text(json.dumps([{'w': w, 's': 0.3 * j, 'e': 0.3 * j + 0.25} for j, w in enumerate('one two three four'.split())]))
        cards = [Image.fromarray((np.random.default_rng(j).random((320, 180, 3)) * 255).astype(np.uint8)) for j in range(3)]
        clips = [({'fx': 'text', 'start': 0, 'end': 3, 'text': 'Your title|here', 'bg': 'pill', 'stroke': 0.06, 'anim': a}, ('color', 'accent', 'bg_color'))
                 for a in ('pop', 'highlight', 'reveal', 'typewriter')]
        clips += [({'fx': 'lower-third', 'start': 0, 'end': 4, 'style': s}, ('accent',)) for s in ('clean', 'bar', 'glass', 'bold')]
        clips += [({'fx': 'counter', 'start': 0, 'end': 3, 'style': s, 'caption': 'views'}, ('color', 'accent')) for s in ('big', 'pill', 'roll')]
        clips += [({'fx': 'sticker', 'start': 0, 'end': 2, 'icon': i}, ('color',)) for i in ('star', 'arrow', 'bubble')]
        clips += [({'fx': 'callout', 'start': 0, 'end': 2.5, 'style': s}, ('color',)) for s in ('clean', 'marker')]
        clips += [({'fx': 'captions', 'start': 0, 'end': 3, 'words': str(words)}, ('accent',)),
                  ({'fx': 'progress-bar', 'start': 0, 'end': 4, 'knob': '1'}, ('color', 'track_color')),
                  ({'fx': 'highlight-box', 'start': 0, 'end': 3, 'style': 'outline', 'text': 'here'}, ('color',)),
                  ({'fx': 'split-headline', 'start': 0, 'end': 3}, ('color',)), ({'fx': 'timeline', 'start': 0, 'end': 3}, ('color',)),
                  ({'fx': 'liquid-glass-graph', 'start': 0, 'end': 3, 'look': 'bento'}, ('color',)), ({'fx': 'kinetic', 'start': 0, 'end': 2.5}, ('color', 'accent')),
                  ({'fx': 'refs', 'start': 0, 'end': 2.5, 'mode': 'push', 'panel': 'solid', 'labels': 'a|b|c'}, ('accent',)),
                  ({'fx': 'split-screen', 'start': 0, 'end': 3}, ('bg', 'divider_color')), ({'fx': 'dip', 'start': 0, 'end': 0.6}, ('color',)),
                  ({'fx': 'split-tone', 'start': 0, 'end': 3}, ('shadows', 'highlights')), ({'fx': 'vignette', 'start': 0, 'end': 3}, ('color',)),
                  ({'fx': 'dot-reveal', 'start': 0, 'end': 2}, ('color', 'bg')), ({'fx': 'apple-toggles', 'start': 0, 'end': 3}, ('color',))]
        hexes = ['#3A86FF', '#FF006E', '#FFBE0B']
        for clip, keys in clips:
            base = dict(clip, **{k: hexes[j] for j, k in enumerate(keys)})
            for lt in (0.15, clip['end'] * 0.45, clip['end'] * 0.9):
                ref = render(base, lt, flat_ctx(0.4, person=True), cards)
                for form in self.FORMS:
                    v = dict(clip, **{k: form(hexes[j]) for j, k in enumerate(keys)})
                    with self.subTest(fx=clip['fx'], lt=lt, form=str(v[keys[0]])):
                        self.assertTrue(np.array_equal(render(v, lt, flat_ctx(0.4, person=True), cards), ref))

    def test_text_drawing_is_the_plain_pil_call(self):
        f = F.font('uib', 60)
        for fill, stroke, sf in (((255, 214, 10), 0, (0, 0, 0)), (F.rgb('#FFD60AFF', None), 5, F.rgb('#121214', None))):
            a = Image.new('RGBA', (400, 120), (0, 0, 0, 0)); b = a.copy()
            F.draw_text(a, (10, 10), 'Hg pop', f, fill, stroke, sf)
            ImageDraw.Draw(b).text((10, 10), 'Hg pop', font=f, fill=tuple(fill) + (255,), stroke_width=stroke, stroke_fill=tuple(sf) + (255,))
            self.assertTrue(np.array_equal(np.asarray(a), np.asarray(b)))
        t1 = F.text_img('Studio', 80, 'bold', (255, 0, 0), stroke=4, shadow=6); t2 = F.text_img('Studio', 80, 'bold', F.rgb('#FF0000FF', None), stroke=4, shadow=6)
        self.assertTrue(np.array_equal(np.asarray(t1), np.asarray(t2)))

    def test_see_through_text_keeps_outline_out_of_the_letters(self):
        f = F.font('bold', 120)
        im = Image.new('RGBA', (500, 200), (0, 0, 0, 0)); F.draw_text(im, (20, 20), 'H', f, F.rgb('#FF000080', None), 8, (0, 0, 255))
        a = np.asarray(im).astype(int); core = Image.new('L', im.size, 0); ImageDraw.Draw(core).text((20, 20), 'H', font=f, fill=255)
        inside = np.asarray(core) == 255
        self.assertTrue(np.all(np.abs(a[inside][:, 3] - 128) <= 1)); self.assertTrue(np.all(a[inside][:, 2] == 0))   # red at half, no blue inside
        ring = (a[..., 3] == 255) & ~inside
        self.assertGreater(ring.sum(), 100); self.assertTrue(np.all(a[ring][:, 2] == 255))                            # outline stays opaque blue


if __name__ == '__main__':
    unittest.main()

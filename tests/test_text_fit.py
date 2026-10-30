"""Long text stays inside the frame: custom-placed titles and counters, lower thirds with long names.

    .venv/Scripts/python -m unittest tests.test_text_fit -v
"""
import sys, unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import effects_pro  # noqa: E402,F401  (registers every effect)
from studio.common import fx  # noqa: E402
from studio.motion import keep_inside  # noqa: E402

F = fx()
W, H = 432, 768
GREY = 0.5


def flat_ctx():
    c = F.Ctx(); c.W, c.H, c.fps = W, H, 30.0
    c.img = np.full((H, W, 3), GREY, np.float32); c.m = np.zeros((H, W), np.float32)
    c.fx, c.fy, c.fw = W / 2, H * 0.36, W * 0.2; c.src = None; c.grade_at = None; c.shot = 0
    return c


def drawn_columns(clip, lt):
    """Columns of the frame the effect changed at local time lt (first, last)."""
    e = F.Fx(dict(clip), 30); c = flat_ctx(); c.lt = lt; c.t = clip['start'] + lt; c.frame = int(c.t * 30)
    F.EFFECTS[clip['fx']][0](c, e)
    cols = np.nonzero(np.abs(c.img - GREY).max(axis=(0, 2)) > 0.02)[0]
    return (int(cols[0]), int(cols[-1])) if len(cols) else None


class KeepInsideTest(unittest.TestCase):
    def test_rule(self):
        self.assertEqual(keep_inside(50, 20, 100, 2), 50)          # fits: unchanged
        self.assertEqual(keep_inside(95, 20, 100, 2), 88)          # pulled in from the right edge
        self.assertEqual(keep_inside(1, 20, 100, 2), 12)           # and from the left
        self.assertEqual(keep_inside(10, 120, 100, 2), 50)         # wider than the frame: centred


class TextInsideTest(unittest.TestCase):
    def test_custom_title_near_the_edge(self):
        clip = {'fx': 'text', 'start': 0, 'end': 3, 'text': 'A VERY LONG TITLE HERE', 'pos': 'custom', 'x': 0.92, 'y': 0.3,
                'anim': 'fade', 'out': 'none'}
        x0, x1 = drawn_columns(clip, 1.5)
        self.assertGreaterEqual(x0, 0); self.assertLess(x1, W - 1)
        self.assertGreater(x0, 2)                                   # the block was moved in, not cut by the edge

    def test_short_custom_title_keeps_its_place(self):
        clip = {'fx': 'text', 'start': 0, 'end': 3, 'text': 'HI', 'pos': 'custom', 'x': 0.3, 'y': 0.3, 'anim': 'fade', 'out': 'none'}
        x0, x1 = drawn_columns(clip, 1.5)
        self.assertAlmostEqual((x0 + x1) / 2, 0.3 * W, delta=W * 0.03)


class LowerThirdFitTest(unittest.TestCase):
    def test_long_name_and_role_fit(self):
        for style in ('clean', 'bar', 'glass', 'bold'):
            for side in ('left', 'right'):
                clip = {'fx': 'lower-third', 'start': 0, 'end': 4, 'style': style, 'side': side,
                        'name': 'Maria Fernanda Gonzalez Restrepo', 'title': 'Directora de Operaciones Comerciales para Latinoamerica'}
                with self.subTest(style=style, side=side):
                    x0, x1 = drawn_columns(clip, 2.0)
                    self.assertGreater(x0, 0); self.assertLess(x1, W - 1)

    def test_short_name_unchanged(self):
        from studio.motion import _lt_fit
        u = W / 1080
        for style in ('clean', 'bar', 'glass', 'bold'):
            self.assertEqual(_lt_fit('Ana', 'uib', 0.062 * W, W - 2 * W * 0.065, style, True, u), 0.062 * W)


if __name__ == '__main__':
    unittest.main()

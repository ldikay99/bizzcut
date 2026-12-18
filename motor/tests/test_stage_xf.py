"""Stage transforms: the layer transform of effects moved / scaled on the player (layer_x, layer_y, layer_scale) and
the plan's framing of the base video (plan.framing {zoom, x, y}).

    .venv/Scripts/python -m unittest tests.test_stage_xf -v
"""
import re, sys, unittest
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import effects_pro  # noqa: E402,F401  (registers every effect)
from studio.catalog_specs import SPECS  # noqa: E402
from studio.common import fx  # noqa: E402

F = fx()
W, H = 432, 768


class _Render:
    """studio.render, imported on first use: importing it registers the optional effect packs (bg-replace), which the
    catalog test (loaded in the same process) checks against the curated specs"""
    def __getattr__(self, k):
        import importlib
        return getattr(importlib.import_module('studio.render'), k)


R = _Render()


def flat_ctx(v=0.5):
    c = F.Ctx(); c.W, c.H, c.fps = W, H, 30.0
    c.img = np.full((H, W, 3), v, np.float32); c.m = np.zeros((H, W), np.float32)
    c.fx, c.fy, c.fw = W / 2, H * 0.36, W * 0.2; c.src = None; c.grade_at = None; c.shot = 0; c.t = 0.0; c.lt = 0.0; c.frame = 0
    return c


def red(w, h):
    a = np.zeros((h, w, 4), np.uint8); a[..., 0] = 255; a[..., 3] = 255
    return a


def box(img, ch=0):
    """bounding box (x0, y0, x1, y1) of the pixels where channel ch is near 1 and the others near 0"""
    on = (img[..., ch] > 0.9) & (img[..., (ch + 1) % 3] < 0.1)
    ys, xs = np.nonzero(on)
    return (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1) if len(xs) else None


class LayerTransformTest(unittest.TestCase):
    def test_comp_without_transform(self):
        c = flat_ctx(); F.comp(c, red(20, 10), 30, 40)
        self.assertEqual(box(c.img), (30, 40, 50, 50))

    def test_comp_moves_and_scales(self):
        c = flat_ctx(); c.xf = (2.0, 10.0, 20.0)            # p' = 2 p + (10, 20)
        F.comp(c, red(20, 10), 30, 40)
        self.assertEqual(box(c.img), (70, 100, 110, 120))

    def test_layer_xf_from_params(self):
        f = F.Fx({'fx': 'kinetic', 'start': 0, 'end': 2, 'layer_x': 0.1, 'layer_y': -0.05, 'layer_scale': 1.5}, 30)
        s, tx, ty = R.layer_xf(f, W, H)
        self.assertAlmostEqual(s, 1.5)
        # the frame centre goes to the centre plus the move
        self.assertAlmostEqual(s * W / 2 + tx, W / 2 + 0.1 * W, places=4)
        self.assertAlmostEqual(s * H / 2 + ty, H / 2 - 0.05 * H, places=4)
        self.assertIsNone(R.layer_xf(F.Fx({'fx': 'kinetic', 'start': 0, 'end': 2}, 30), W, H))
        # only effects that composite everything as layers take it
        self.assertIsNone(R.layer_xf(F.Fx({'fx': 'cover-star', 'start': 0, 'end': 2, 'layer_x': 0.2}, 30), W, H))

    def test_layer_effects_have_the_params(self):
        for name in F.LAYER_FX:
            with self.subTest(effect=name):
                keys = [p['key'] for p in SPECS[name]['params']]
                for k in ('layer_x', 'layer_y', 'layer_scale'): self.assertIn(k, keys)

    def test_moved_effect_draws_elsewhere(self):
        """kinetic text moved right by 20% of the frame: the drawing moves with it, the frame is not shifted."""
        clip = {'fx': 'kinetic', 'start': 0, 'end': 2, 'text': 'BIG|IDEA', 'color': '#FF0000', 'accent': '#FF0000'}
        def draw(extra):
            c = flat_ctx(); fxs = R.make_fxs([dict(clip, **extra)], 30); R.apply_fx(c, fxs, 1.0)
            self.assertIsNone(getattr(c, 'xf', None), 'the transform is cleared after the clip')
            return box(c.img)
        a, b = draw({}), draw({'layer_x': 0.2})
        self.assertIsNotNone(a)
        dx = 0.2 * W
        self.assertAlmostEqual(b[0] - a[0], dx, delta=2); self.assertAlmostEqual(b[1], a[1], delta=1)

    def test_glass_panel_follows(self):
        """checklist builds a glass card from the frame behind it: moved, the card moves (and samples where it lands)."""
        clip = {'fx': 'checklist', 'start': 0, 'end': 4}
        def draw(extra):
            c = flat_ctx(0.0); c.img[:, :, 2] = np.linspace(0, 1, W, dtype=np.float32)[None, :]; before = c.img.copy()
            fxs = R.make_fxs([dict(clip, **extra)], 30); R.apply_fx(c, fxs, 3.0)
            diff = np.abs(c.img - before).sum(axis=2) > 0.05
            ys, xs = np.nonzero(diff[:, :]); return ys.min(), ys.max()
        (a0, a1), (b0, b1) = draw({}), draw({'layer_y': -0.1})
        self.assertAlmostEqual(b1 - a1, -0.1 * H, delta=4)

    def test_messages_glass_follows(self):
        """messages writes its glass straight into the frame: it moves with the bubbles."""
        clip = {'fx': 'messages', 'start': 0, 'end': 3, 'text': 'one|two'}
        def draw(extra):
            c = flat_ctx(0.0); fxs = R.make_fxs([dict(clip, **extra)], 30); R.apply_fx(c, fxs, 2.0)
            lit = c.img.mean(axis=2) > 0.3
            ys, xs = np.nonzero(lit); return ys.min(), ys.max()
        (a0, a1), (b0, b1) = draw({}), draw({'layer_y': -0.1})
        self.assertAlmostEqual(b0 - a0, -0.1 * H, delta=3); self.assertAlmostEqual(b1 - a1, -0.1 * H, delta=3)


ROOT = Path(__file__).resolve().parent.parent


def ts_names(src, start):
    """the quoted names of a TS `new Set([...])` that starts at `start`"""
    i = src.index(start); j = src.index('])', i)
    return re.findall(r"'([a-z0-9-]+)'", src[i:j])


def ts_map_keys(src):
    """the keys of stageMap.ts MAP (effects with a stage mapping of their own)"""
    i = src.index('const MAP: Record<string, Mapping> = {'); j = src.index('\n};', i)
    return set(m[1] or m[2] for m in re.finditer(r"^  (?:'([a-z0-9-]+)'|([a-z0-9]+)): \{", src[i:j], re.M))


def lit(img, th=0.12):
    """bounding box of the pixels drawn over a black frame"""
    ys, xs = np.nonzero(img.max(axis=2) > th)
    return (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1) if len(xs) else None


def cards():
    from PIL import Image
    return [Image.new('RGB', (90, 160), (200, 60 * i, 90)) for i in range(4)]


class StageCoverageTest(unittest.TestCase):
    """Every effect that draws a graphic can be moved on the player: the web stage (web/src/model/stageMap.ts) maps it
    to its own position params or to the layer transform, whose list must be the engine's."""

    def test_layer_lists_match(self):
        src = (ROOT / 'web/src/model/stageXf.ts').read_text(encoding='utf-8')
        self.assertEqual(ts_names(src, 'export const LAYER_FX = new Set(['), list(F.LAYER_FX))

    def test_every_graphic_is_movable(self):
        src = (ROOT / 'web/src/model/stageMap.ts').read_text(encoding='utf-8')
        own, full, layer = ts_map_keys(src), set(ts_names(src, 'const FULL = new Set([')), set(F.LAYER_FX)
        self.assertIn('callout', own); self.assertIn('emoji', own); self.assertIn('media', own)
        fixed_lanes = {'transitions', 'grade', 'camera'}
        loose = [n for n, sp in SPECS.items() if sp['track'] not in fixed_lanes and n not in own | full | layer]
        self.assertEqual(loose, [], 'effects with no way to move them on the player (add a mapping, LAYER_FX or FULL)')
        self.assertEqual(sorted(full & layer), [], 'a full-frame effect cannot also take the layer transform')
        for n in full: self.assertIn(n, set(SPECS) | {'bg-replace'})

    def test_every_layer_effect_moves_and_scales(self):
        """over a black frame (full-frame looks and the dimmed room stay black) the graphics of every LAYER_FX effect
        move by (layer_x, layer_y) and scale about the frame centre"""
        def render(name, extra):
            c = flat_ctx(0.0); fxs = R.make_fxs([dict({'fx': name, 'start': 0, 'end': 3}, **extra)], 30)
            for f in fxs: f.cards = cards()
            R.apply_fx(c, fxs, 1.5); return c.img.mean(axis=2)
        def similar(a, b, s, sx, sy):
            """how alike the drawing `a` and the drawing `b` brought back through p = (q - (sx, sy)) / s are, where both
            show the frame (what was off the frame before may come into view: not compared); 1 = the same"""
            M = np.float32([[1 / s, 0, -sx / s], [0, 1 / s, -sy / s]])
            back = cv2.warpAffine(b.astype(np.float32), M, (W, H), flags=cv2.INTER_AREA if s > 1 else cv2.INTER_LINEAR)
            x0, y0 = max(0, -sx / s), max(0, -sy / s); x1, y1 = min(W, (W - sx) / s), min(H, (H - sy) / s)
            sl = np.s_[int(np.ceil(y0)) + 2:int(y1) - 2, int(np.ceil(x0)) + 2:int(x1) - 2]
            p, q = (cv2.GaussianBlur(m, (0, 0), 2)[sl] for m in (a.astype(np.float32), back))
            return float(np.minimum(p, q).sum() / max(1e-6, np.maximum(p, q).sum()))
        dx, dy = round(-0.1 * W), round(-0.05 * H)
        drawn = 0
        for name in F.LAYER_FX:
            with self.subTest(effect=name):
                a = render(name, {})
                if a.max() < 0.12: continue                   # draws nothing over black at this time (spotlight, refs)
                drawn += 1
                b = render(name, {'layer_x': -0.1, 'layer_y': -0.05})
                best = max(similar(a, b, 1, dx + i, dy + j) for i in (-1, 0, 1) for j in (-1, 0, 1))
                self.assertGreater(best, 0.85, 'the moved drawing is the same drawing, shifted')
                self.assertGreater(best, similar(a, b, 1, 0, 0) + 0.2)
                s = render(name, {'layer_scale': 1.5})
                self.assertGreater(similar(a, s, 1.5, -W / 4, -H / 4), 0.75, 'scaled about the frame centre')
        self.assertGreater(drawn, 20)

    def test_glass_lower_third_follows(self):
        """the glass lower third is made from the frame where it lands"""
        def draw(extra):
            c = flat_ctx(0.0); c.img[:, :, 1] = np.linspace(0, 1, H, dtype=np.float32)[:, None]; before = c.img.copy()
            fxs = R.make_fxs([dict({'fx': 'lower-third', 'start': 0, 'end': 3, 'style': 'glass'}, **extra)], 30); R.apply_fx(c, fxs, 1.5)
            diff = np.abs(c.img - before).sum(axis=2) > 0.05; ys, xs = np.nonzero(diff)
            return ys.min(), ys.max(), c.img[(ys.min() + ys.max()) // 2, (xs.min() + xs.max()) // 2, 1]
        (a0, a1, ga), (b0, b1, gb) = draw({}), draw({'layer_y': -0.3})
        self.assertAlmostEqual(b1 - a1, -0.3 * H, delta=4)
        self.assertLess(gb, ga - 0.15, 'higher up the panel shows the darker frame behind it')

    def test_scaled_glass_is_made_at_its_shown_size(self):
        """a scaled glass panel samples the frame under the area it covers (then place() scales it up)"""
        c = flat_ctx(0.0); c.img[:, :, 0] = np.linspace(0, 1, W, dtype=np.float32)[None, :]
        c.xf = (2.0, -W / 2, -H / 2)                         # scale 2 about the centre
        g = np.asarray(F.glass(c, 40, 40, 8, W / 2, H / 2, liquid=False), np.float32)
        self.assertEqual(g.shape[:2], (40, 40))
        # the panel covers 80 px of the frame: its red ramp spans ~80 px worth of the gradient
        span = (g[20, 34, 0] - g[20, 6, 0]) / 255
        self.assertAlmostEqual(span, 2 * 28 / W, delta=0.05)


class FramingTest(unittest.TestCase):
    def test_identity_is_none(self):
        self.assertIsNone(R.framing_of({}))
        self.assertIsNone(R.framing_of({'framing': {'zoom': 1, 'x': 0, 'y': 0}}))
        self.assertEqual(R.framing_of({'framing': {'zoom': 1.5, 'x': 0.1}}), (1.5, 0.1, 0.0))

    def test_zoom_in_has_no_black_edges(self):
        img = np.full((H, W, 3), 200, np.uint8); img[:, : W // 2] = 50
        out = R.reframe(img, (1.25, 0.1, 0.0))                 # inside the allowed travel: (zoom - 1) / 2
        self.assertGreater(out.min(), 40)
        # the centre column moved right by 10% of the width
        self.assertEqual(int(out[H // 2, W // 2 + int(0.1 * W) - 3, 0]), 50)
        self.assertEqual(int(out[H // 2, W // 2 + int(0.1 * W) + 3, 0]), 200)

    def test_shrunk_video_is_black_outside(self):
        out = R.reframe(np.full((H, W, 3), 200, np.uint8), (0.5, 0.0, 0.0))
        self.assertEqual(int(out[5, 5].max()), 0)
        self.assertEqual(int(out[H // 2, W // 2, 0]), 200)

    def test_face_and_matte_follow(self):
        fr = (1.5, -0.1, 0.05); M = R.framing_matrix(fr, W, H)
        x, y = M[0, 0] * W / 2 + M[0, 2], M[1, 1] * H / 2 + M[1, 2]
        self.assertAlmostEqual(x, W / 2 - 0.1 * W, places=3); self.assertAlmostEqual(y, H / 2 + 0.05 * H, places=3)
        m = np.zeros((H // 4, W // 4), np.float32); m[H // 8, W // 8] = 1
        mm = R.reframe(m, fr)
        yy, xx = np.unravel_index(np.argmax(mm), mm.shape)
        self.assertAlmostEqual(xx, W // 8 - 0.1 * W / 4, delta=1.5); self.assertAlmostEqual(yy, H // 8 + 0.05 * H / 4, delta=1.5)

    def test_cache_key_changes(self):
        trk = {'shot': np.zeros(100, int), 'face': np.zeros((100, 3), np.float32)}
        k = lambda fr: R.chunk_key('pass', 0, 60, 30, [], W, H, 'draft', None, trk, 'sig', fr)
        self.assertNotEqual(k(None), k((1.2, 0.0, 0.0)))
        self.assertEqual(k(None), k(None))


if __name__ == '__main__':
    unittest.main()

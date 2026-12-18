"""Chroma key (studio/chroma.py): screen pick, clean plate, key quality against synthetic plates with a known matte,
the person matte as hole filler, despill, the shared numerics the live preview mirrors, the transparent mode lifted
over the Video rows.

    .venv/Scripts/python -m pytest -q tests/test_chroma.py
"""
import math, os, sys, tempfile, unittest
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / 'tools'))
from studio import chroma as CK  # noqa: E402
from studio import matting as M  # noqa: E402
from studio.common import fx  # noqa: E402
import chroma_plates as CP  # noqa: E402

F = fx()
_PLATES = {}


def plate(W, H, t=0.3, screen='green'):
    k = (W, H, t, screen)
    if k not in _PLATES: _PLATES[k] = CP.plate(W, H, t, screen)
    return _PLATES[k]


def run(img, seg, **params):
    c = CP.ctx(img, seg); e = F.Fx(dict({'fx': CK.NAME, 'start': 0.0, 'end': 5.0}, **params), 30.0)
    F.EFFECTS[CK.NAME][0](c, e)
    return c, e


def sad(a, gt): return float(np.abs(a - gt).sum() / 1000)


class SpecTest(unittest.TestCase):
    def test_spec_is_complete(self):
        s = CK.fx_chroma_key.spec
        self.assertEqual(s['name'], 'chroma-key'); self.assertEqual(s['track'], 'camera'); self.assertEqual(s['category'], 'background')
        keys = [p['key'] for p in s['params']]
        self.assertEqual(len(keys), len(set(keys)))
        self.assertFalse(set(keys) & {'id', 'fx', 'start', 'end', 'enabled', 'track'})
        for p in s['params']:
            with self.subTest(param=p['key']):
                self.assertTrue(p.get('help') or p['key'] in ('bright',) or p['label'])
                if p['type'] == 'enum': self.assertIn(p['default'], p['options'])
                if p['type'] in ('int', 'float') and p['default'] is not None: self.assertTrue(p['min'] <= p['default'] <= p['max'])
                if p['type'] == 'color': F.rgb(p['default'], (0, 0, 0)); self.assertTrue(p.get('alpha'))
        for k in ('screen', 'plate', 'plate_at', 'clip_black', 'clip_white', 'softness', 'person', 'refine', 'choke', 'soft',
                  'despill', 'despill_method', 'despill_balance', 'spill_tone', 'mode', 'source', 'wrap', 'view'):
            self.assertIn(k, keys)

    def test_catalog_lists_it(self):
        from studio import catalog
        cat = {e['name']: e for e in catalog.build()['effects']}
        self.assertIn('chroma-key', cat)
        e = cat['chroma-key']
        self.assertTrue(e.get('purpose') and e.get('use_when'))
        self.assertEqual({p['key'] for p in e['params']}, {p['key'] for p in CK.fx_chroma_key.spec['params']})


class NumericsTest(unittest.TestCase):
    """the pieces the live shaders reproduce"""
    def test_area_and_bilinear(self):
        rng = np.random.default_rng(1); img = rng.random((40, 24, 3)).astype(np.float32)
        a = CK.area(img, 2); self.assertEqual(a.shape, (20, 12, 3))
        np.testing.assert_allclose(a[3, 4], img[6:8, 8:10].reshape(-1, 3).mean(0), atol=1e-6)
        upi = CK.up(a, 24, 40); ys, xs = np.mgrid[0:40, 0:24]
        np.testing.assert_allclose(CK.bilinear(a, ys.ravel(), xs.ravel(), 2), upi.reshape(-1, 3), atol=2e-6)

    def test_gauss_kernel(self):
        img = np.zeros((41, 41), np.float32); img[20, 20] = 1
        g = CK.gauss(img, 2.0)
        self.assertAlmostEqual(float(g.sum()), 1.0, places=5)
        x = np.arange(-8, 9); k = np.exp(-x * x / 8.0); k /= k.sum()
        np.testing.assert_allclose(g[20, 12:29], k * k[8], atol=1e-6)

    def test_disk_and_morph(self):
        self.assertEqual(int(CK.disk(1).sum()), 9)
        self.assertEqual(int(CK.disk(2).sum()), 21)
        a = np.zeros((21, 21), np.float32); a[5:16, 5:16] = 1
        self.assertAlmostEqual(float(CK.morph(a, 1.0, False).sum()), 81.0)
        half = CK.morph(a, 0.5, False)
        self.assertAlmostEqual(float(half.sum()), (121 + 81) / 2)

    def test_refine_tiles_equal_the_whole_grid(self):
        """refine solves per run of tiles; the result must be the whole-grid guided filter"""
        I, gt, Ft, seg = plate(216, 384)
        Ig = CK.area(I, 2); a = np.clip(CK.area(gt, 2) + 0.05 * np.sin(np.arange(192)[:, None] / 3), 0, 1).astype(np.float32)
        out = CK.refine(I, Ig, a, 1.0)
        A, b = M.guided_color(Ig, a, 2, np.float32(4e-4)); coef = cv2.merge([M._box(A, 2), M._box(b, 2)])
        cu = CK.up(coef, 216, 384); q = np.clip((cu[..., :3] * I).sum(-1) + cu[..., 3], 0, 1)
        band = cv2.resize(CK.band(a).astype(np.uint8), (216, 384), interpolation=cv2.INTER_NEAREST).astype(bool)
        ref = CK.up(a, 216, 384).copy(); ref[band] = q[band]
        np.testing.assert_allclose(out, ref, atol=2e-5)


class ScreenTest(unittest.TestCase):
    def test_pick_green_and_blue(self):
        for screen, k in (('green', 1), ('blue', 2)):
            I, gt, Ft, seg = plate(216, 384, screen=screen)
            S, kk = CK.pick_screen(I)
            self.assertEqual(kk, k)
            self.assertGreater(S[k] - max(S[i] for i in range(3) if i != k), 0.25)

    def test_pick_ignores_a_frame_without_a_screen(self):
        img = np.full((64, 64, 3), 0.5, np.float32)
        self.assertEqual(CK.pick_screen(img), (CK.DEFAULT_SCREEN[1], 1))

    def test_screen_color_given(self):
        I, gt, Ft, seg = plate(216, 384)
        c, e = run(I, seg, screen='color', screen_color='#2A9A44')
        self.assertLess(sad(c.m, gt), 4.0)


class QualityTest(unittest.TestCase):
    """alpha error against the true matte of a synthetic plate (hair, motion blur, uneven light, green objects)"""
    def test_default_key_is_close_to_the_truth(self):
        I, gt, Ft, seg = plate(540, 960)
        c, e = run(I, seg)
        err = sad(c.m, gt)
        self.assertLess(err, 4.0)                                   # about 0.7 % of the frame's pixels
        self.assertLess(float(np.abs(c.m - gt)[gt <= 0.01].mean()), 0.01)   # the screen goes
        self.assertGreater(float(c.m[gt >= 0.99].mean()), 0.985)            # the subject stays

    def test_the_clean_plate_and_the_person_matte_help(self):
        I, gt, Ft, seg = plate(540, 960)
        base = sad(run(I, seg)[0].m, gt)
        self.assertGreater(sad(run(I, seg, plate='none')[0].m, gt), base * 2)
        self.assertGreater(sad(run(I, seg, person='off')[0].m, gt), base * 1.5)

    def test_hole_filler_keeps_green_on_the_person(self):
        I, gt, Ft, seg = plate(540, 960)
        logo = (Ft[..., 1] - np.maximum(Ft[..., 0], Ft[..., 2]) > 0.2) & (gt > 0.99)   # the green logo and the held object
        self.assertGreater(int(logo.sum()), 500)
        c, _ = run(I, seg)
        self.assertGreater(float(c.m[logo].mean()), 0.9)
        inner = logo & (cv2.erode(logo.astype(np.uint8), np.ones((15, 15), np.uint8)) > 0)
        g = c.img[..., 1] - np.maximum(c.img[..., 0], c.img[..., 2])
        self.assertGreater(float(g[inner].mean()), 0.2)                      # and keeps its colour (no despill there)
        self.assertLess(float(run(I, seg, person='off')[0].m[logo].mean()), 0.3)

    def test_blue_screen(self):
        I, gt, Ft, seg = plate(540, 960, screen='blue')
        self.assertLess(sad(run(I, seg)[0].m, gt), 5.0)

    def test_full_hd_grid_path(self):
        """1080 wide: the key is solved on a 2 x 2 grid and refined back"""
        I, gt, Ft, seg = plate(1080, 1920)
        c, e = run(I, seg)
        self.assertLess(sad(c.m, gt), 14.0)
        self.assertLess(sad(c.m, gt), sad(run(I, seg, refine=0)[0].m, gt))

    def test_despill_removes_the_cast(self):
        I, gt, Ft, seg = plate(540, 960)
        c, e = run(I, seg, mode='color', color='#808080', wrap=0, spill_tone='none')
        solid = (gt > 0.995) & (Ft[..., 1] - np.maximum(Ft[..., 0], Ft[..., 2]) < 0.1)   # skin, shirt, hair: not the green objects
        g_excess = c.img[..., 1] - np.maximum(c.img[..., 0], c.img[..., 2])
        self.assertLess(float(g_excess[solid].max()), 0.02)
        c0, _ = run(I, seg, mode='color', color='#808080', wrap=0, despill=0)
        g0 = c0.img[..., 1] - np.maximum(c0.img[..., 0], c0.img[..., 2])
        self.assertGreater(float(g0[solid].max()), 0.03)

    def test_spill_tone_keeps_brightness(self):
        I, gt, Ft, seg = plate(540, 960)
        lum = lambda x: x @ np.array(CK.LUMA, np.float32)
        a, _ = run(I, seg, mode='color', color='#808080', wrap=0, spill_tone='grey')
        b, _ = run(I, seg, mode='color', color='#808080', wrap=0, spill_tone='none')
        solid = gt > 0.995
        self.assertGreater(float(lum(a.img)[solid].mean()), float(lum(b.img)[solid].mean()))
        self.assertLess(abs(float(lum(a.img)[solid].mean() - lum(I)[solid].mean())), 0.01)


class OutputTest(unittest.TestCase):
    def test_views(self):
        I, gt, Ft, seg = plate(216, 384)
        c, _ = run(I, seg, view='matte')
        np.testing.assert_allclose(c.img[..., 0], c.m); np.testing.assert_allclose(c.img[..., 1], c.m)
        c, _ = run(I, seg, view='plate')
        self.assertEqual(CK.pick_screen(c.img)[1], 1)
        c, _ = run(I, seg, view='spill')
        self.assertLessEqual(float(c.img.max()), 1.0)

    def test_backgrounds(self):
        I, gt, Ft, seg = plate(216, 384)
        c, _ = run(I, seg, mode='color', color='#FF0000', wrap=0)
        screen = gt < 0.001
        np.testing.assert_allclose(c.img[screen].mean(0), (1, 0, 0), atol=0.01)
        c, _ = run(I, seg, mode='blur')
        self.assertEqual(c.img.shape, I.shape)
        with tempfile.TemporaryDirectory() as td:
            p = os.path.join(td, 'bg.png'); cv2.imwrite(p, np.full((100, 60, 3), (255, 0, 0), np.uint8))   # BGR: blue
            c, _ = run(I, seg, mode='image', source=p, wrap=0)
            np.testing.assert_allclose(c.img[screen].mean(0), (0, 0, 1), atol=0.02)

    def test_transparent_lifts_the_person_over_the_video_rows(self):
        """mode=transparent: the person is composited after the Video rows, so a full-frame clip there is behind them"""
        from studio import render as R
        I, gt, Ft, seg = plate(216, 384)
        with tempfile.TemporaryDirectory() as td:
            p = os.path.join(td, 'red.png'); cv2.imwrite(p, np.full((384, 216, 3), (0, 0, 255), np.uint8))
            plan = [{'fx': 'chroma-key', 'track': 'camera', 'start': 0, 'end': 5, 'mode': 'transparent'},
                    {'fx': 'media', 'track': 'video-2', 'start': 0, 'end': 5, 'src': p, 'layout': 'full'}]
            fxs = R.make_fxs(plan, 30)
            c = CP.ctx(I, seg); c.t = 0.0
            R.apply_fx(c, fxs, 0.5)
            screen, solid = gt < 0.001, gt > 0.999
            np.testing.assert_allclose(c.img[screen].mean(0), (1, 0, 0), atol=0.02)      # the clip shows through the screen
            self.assertLess(float(np.abs(c.img[solid][:, 0] - 1).mean()), 0.5)          # the person is on top of it
            self.assertGreater(float(c.m[solid].mean()), 0.98)
            # alone: black where the screen was
            c = CP.ctx(I, seg); R.apply_fx(c, R.make_fxs(plan[:1], 30), 0.5)
            self.assertLess(float(c.img[screen].mean()), 0.01)


class AnalyzeTest(unittest.TestCase):
    def test_reads_the_screen_and_finds_an_empty_frame(self):
        """analyze (analyze_key): the screen's colour and kind, the emptiest frame, the key's numbers and a sheet"""
        I, gt, Ft, seg = plate(216, 384)
        screen = gt < 0.001
        # an empty screen: each row of the frame filled with the mean colour of its own screen pixels
        rows = np.array([I[y][screen[y]].mean(0) if screen[y].any() else I[y].mean(0) for y in range(I.shape[0])], np.float32)
        empty = np.broadcast_to(rows[:, None, :], I.shape).copy()
        with tempfile.TemporaryDirectory() as td:
            p = os.path.join(td, 'g.avi'); sheet = os.path.join(td, 's.jpg')
            vw = cv2.VideoWriter(p, cv2.VideoWriter_fourcc(*'MJPG'), 30, (216, 384))
            for i in range(30): vw.write(cv2.cvtColor(((empty if i < 10 else I) * 255).astype(np.uint8), cv2.COLOR_RGB2BGR))
            vw.release()
            r = CK.analyze(p, 0, None, {'clip_black': 0.1}, n=6, sheet=sheet)
            self.assertEqual(r['screen']['kind'], 'green'); self.assertTrue(r['screen']['found'])
            self.assertLess(r['plate']['emptiest_t'], 0.34)
            self.assertGreater(r['plate']['screen_share'], 0.97)
            self.assertEqual(r['suggest'].get('plate'), 'frame')
            last = r['frames'][-1]
            self.assertGreater(last['solid'], 0.3); self.assertGreater(last['removed'], 0.4)
            self.assertTrue(os.path.getsize(sheet) > 1000)
            self.assertEqual(len(r['frames']), 6)


if __name__ == '__main__':
    unittest.main()

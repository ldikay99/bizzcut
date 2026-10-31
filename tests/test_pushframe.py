"""Push framing (studio.pushframe): effects that move the footage into part of the frame keep the person well framed.

    .venv/Scripts/python -m unittest tests.test_pushframe -v
"""
import math, sys, unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import effects_pro  # noqa: E402,F401  (registers every effect)
from studio import pushframe as PF  # noqa: E402
from studio.common import fx  # noqa: E402

F = fx()
W, H = 1080, 1920
# shot sizes on a vertical frame: (face centre y, face-box width) as fractions of H / W
SHOTS = {'wide': (0.40, 0.10), 'medium': (0.36, 0.20), 'close-up': (0.48, 0.37), 'tight close-up': (0.50, 0.55), 'extreme close-up': (0.52, 0.80)}
AREAS = {'refs push': (0, 0.40 * H, W, H), 'split-headline': (0, 0.36 * H, W, H), 'broll-split': (0, 0.5 * H, W, H),
         'split-screen bottom': (0, 0.5 * H, W, H), 'split-screen top': (0, 0, W, 0.5 * H), 'side by side': (W / 2, 0, W, H)}


def face(shot, x=0.5):
    fy, fw = SHOTS[shot]; return (x * W, fy * H, fw * W)


def head(xf, f):
    """(top, eyes, chin) of the face after the move, px"""
    s, tx, ty = xf; fx_, fy, fw = f
    return s * (fy - PF.TOP * fw) + ty, s * (fy - PF.EYES * fw) + ty, s * (fy + PF.CHIN * fw) + ty


class Maths(unittest.TestCase):
    def test_percentile_matches_numpy(self):
        rng = np.random.default_rng(1)
        for n in (1, 2, 7, 60):
            v = list(rng.normal(size=n))
            for q in (10, 50, 90):
                self.assertAlmostEqual(PF.percentile(v, q), float(np.percentile(v, q)), places=9)

    def test_face_framed_inside_every_area_and_shot_size(self):
        for sname in SHOTS:
            for aname, area in AREAS.items():
                with self.subTest(shot=sname, area=aname):
                    f = face(sname, 0.5 if aname != 'side by side' else 0.42)
                    xf = PF.fit(W, H, area, PF.face_stats(f))
                    s, tx, ty = xf; ax0, ay0, ax1, ay1 = area
                    top, eyes, chin = head(xf, f)
                    self.assertLessEqual(chin, ay1 + 0.5, 'the chin stays inside the area')
                    self.assertGreaterEqual(eyes, ay0, 'the eyes are not under the panel')
                    self.assertLess(s * f[1] + ty, PF.LOW * H, 'the face is not pushed to the bottom')
                    self.assertIsNone(PF.check(W, H, area, xf, f))
                    if PF.needs_fill(W, H, area, s):            # only when the head is too big for the area
                        self.assertGreater((PF.CHIN + PF.TOP) * f[2] * max((ax1 - ax0) / W, (ay1 - ay0) / H), PF.FIT * (ay1 - ay0))
                        self.assertGreaterEqual(s, PF.MIN_AUTO * max((ax1 - ax0) / W, (ay1 - ay0) / H) - 1e-9)
                        self.assertGreaterEqual(tx, ax0 - 0.5); self.assertLessEqual(tx + s * W, ax1 + 0.5)
                    else:                                       # covers the area: no empty edges
                        self.assertLessEqual(tx, ax0 + 0.5); self.assertGreaterEqual(tx + s * W, ax1 - 0.5)
                        self.assertLessEqual(ty, ay0 + 0.5); self.assertGreaterEqual(ty + s * H, ay1 - 0.5)
                    if sname in ('medium', 'close-up') and aname != 'side by side':
                        self.assertGreaterEqual(top, ay0 - 0.5, 'the whole head is visible when it fits')
                        cx = s * f[0] + tx
                        self.assertAlmostEqual(cx, (ax0 + ax1) / 2, delta=1, msg='the face centred')

    def test_eye_line_on_the_upper_third_when_free(self):
        area = AREAS['refs push']; f = face('close-up'); xf = PF.fit(W, H, area, PF.face_stats(f))
        _, eyes, _ = head(xf, f)
        self.assertAlmostEqual(eyes, area[1] + PF.EYE_AT * (area[3] - area[1]), delta=1)

    def test_extreme_close_up_shrinks_with_a_fill_instead_of_cutting(self):
        area = AREAS['broll-split']; f = face('extreme close-up'); xf = PF.fit(W, H, area, PF.face_stats(f))
        self.assertTrue(PF.needs_fill(W, H, area, xf[0])); self.assertLess(xf[0], 1)
        top, _, chin = head(xf, f)
        self.assertGreaterEqual(top, area[1] - 1); self.assertLessEqual(chin, H)

    def test_the_users_close_up_old_push_cut_the_chin_new_does_not(self):
        # IMG_9749 (refs mode=push height=0.3 over 0-3.85 s): the face track of frame 0 had the head high, the old refs
        # push sized its slide on that one frame and the rest of the clip landed with the chin on the bottom edge
        f0, f = (0.5 * W, 0.245 * H, 0.384 * W), (0.5 * W, 0.473 * H, 0.366 * W); ph = 0.3 * H; area = (0, ph, W, H)
        need = ph + H * 0.02 - (f0[1] - f0[2] * 1.35)
        old = (1.0, 0.0, min(max(need, 0), H * 0.82 - f0[1]))
        self.assertEqual(PF.check(W, H, area, old, f)['issue'], 'cut')
        st = PF.stats([f0] + [f] * 114)                                   # the clip's steady head: one odd frame does not count
        self.assertIsNone(PF.check(W, H, area, PF.fit(W, H, area, st), f))
        split = (1.0, 0.0, H * 0.36 * 0.72)                                # the old split-headline push
        self.assertEqual(PF.check(W, H, (0, H * 0.36, W, H), split, face('tight close-up'))['issue'], 'cut')

    def test_user_params_move_and_scale_the_footage(self):
        area = AREAS['refs push']; st = PF.face_stats(face('medium'))
        s0, tx0, ty0 = PF.fit(W, H, area, st)
        s1, tx1, ty1 = PF.fit(W, H, area, st, frame_y=0.05)
        self.assertAlmostEqual(ty1 - ty0, 0.05 * H, delta=1)
        s2, tx2, ty2 = PF.fit(W, H, area, st, frame_zoom=1.3)
        self.assertAlmostEqual(s2, s0 * 1.3)
        # never an empty edge from a drag: moved too far, it stops where the footage still covers the area
        s3, tx3, ty3 = PF.fit(W, H, area, st, frame_y=-0.9, frame_x=0.9)
        self.assertAlmostEqual(ty3, area[3] - s3 * H); self.assertAlmostEqual(tx3, 0.0)
        # zoomed out below the area: the footage stays inside it
        s4, tx4, ty4 = PF.fit(W, H, area, st, frame_zoom=0.6)
        self.assertTrue(PF.needs_fill(W, H, area, s4)); self.assertGreaterEqual(tx4, 0); self.assertLessEqual(tx4 + s4 * W, W + 1e-6)

    def test_steady_over_a_jittering_face(self):
        rng = np.random.default_rng(3); base = face('close-up')
        faces = [(base[0] + rng.normal(0, 12), base[1] + rng.normal(0, 12), base[2] * (1 + rng.normal(0, 0.03))) for _ in range(90)]
        st = PF.stats(faces); area = AREAS['split-headline']
        xf = PF.fit(W, H, area, st)
        self.assertLessEqual(max(head(xf, f)[2] for f in faces), H + 1, 'the chin of 90 % of the frames and more stays inside')
        # one stats for the whole clip: every frame gets the same transform
        self.assertEqual(PF.fit(W, H, area, PF.stats(faces)), xf)

    def test_window_faces_stay_in_the_shot_and_clip(self):
        track = [(i, 0, 1) for i in range(100)]; shot = [0] * 50 + [1] * 50
        fs = PF.window_faces(lambda j: track[j], lambda j: shot[j], 100, 45, 40 / 30, 60 / 30, 30.0)
        self.assertEqual([f[0] for f in fs], list(range(40, 50)))
        self.assertEqual(PF.clip_frames(1.0, 2.0, 30.0), (30, 60))

    def test_rebase_follows_an_earlier_camera_move(self):
        st = PF.face_stats((500, 800, 300)); r = PF.rebase(st, (500, 800, 300), (600, 900, 600))   # zoom 2 + move
        self.assertAlmostEqual(r[0], 600); self.assertAlmostEqual(r[1], 900 - PF.EYES * 600)


# ---------- the effects ----------
SW, SH = 432, 768


def ctx(fy=0.48, fw=0.37, track=None):
    c = F.Ctx(); c.W, c.H, c.fps = SW, SH, 30.0
    yy, xx = np.mgrid[0:SH, 0:SW].astype(np.float32)
    c.img = np.stack([xx / SW, yy / SH, np.full_like(xx, 0.4)], -1).astype(np.float32)
    c.fx, c.fy, c.fw = SW / 2, SH * fy, SW * fw
    c.m = (((xx - c.fx) / (c.fw * 0.9)) ** 2 + ((yy - c.fy - c.fw) / (c.fw * 2.2)) ** 2 < 1).astype(np.float32)
    c.src = None; c.grade_at = None; c.shot = 0; c.t = 0.0; c.lt = 0.0; c.frame = 0; c.warnings = []
    if track is not None: c.face_at, c.shot_at, c.n = (lambda j: track[min(j, len(track) - 1)]), (lambda j: 0), len(track)
    return c


def run(name, c, lt, **o):
    e = F.Fx({'fx': name, 'start': 0.0, 'end': 3.0, **o}, 30.0)
    if name in ('broll-split', 'refs', 'split-screen'):
        from PIL import Image
        e.cards = [Image.new('RGB', (64, 96), (255, 0, 0))] * 3
    c.lt = lt; c.t = lt; c.cur_fx = name; F.EFFECTS[name][0](c, e); return c


class Effects(unittest.TestCase):
    CASES = {'split-headline': ({}, 0.36), 'broll-split': ({}, 0.5), 'refs': ({'mode': 'push'}, 0.4), 'split-screen': ({}, 0.5)}

    def test_close_up_framed_under_the_panel(self):
        for name, (o, panel) in self.CASES.items():
            with self.subTest(effect=name):
                c = run(name, ctx(), 1.5, **o)
                chin = c.fy + PF.CHIN * c.fw; eyes = c.fy - PF.EYES * c.fw
                self.assertLess(chin, SH, 'chin inside the frame')
                self.assertGreater(eyes, SH * panel, 'eyes below the panel')
                self.assertLess(c.fy, PF.LOW * SH)
                self.assertEqual([w for w in c.warnings if w.get('kind') == 'framing'], [])

    def test_frame_y_moves_the_person_and_a_bad_value_warns(self):
        a = run('split-headline', ctx(), 1.5); b = run('split-headline', ctx(), 1.5, frame_y=0.04)
        self.assertAlmostEqual(b.fy - a.fy, 0.04 * SH, delta=1)
        bad = run('split-headline', ctx(), 1.5, frame_zoom=1.8, frame_y=0.3)
        w = [x for x in bad.warnings if x.get('kind') == 'framing']
        self.assertTrue(w); self.assertIn(w[0]['issue'], ('cut', 'low'))
        from studio.render import summarize_warnings
        out = summarize_warnings(bad.warnings, log=lambda *a: None)
        self.assertEqual(out[0]['kind'], 'framing'); self.assertEqual(out[0]['fx'], 'split-headline')

    def test_steady_across_frames_with_a_face_track(self):
        rng = np.random.default_rng(0)
        track = [(SW / 2 + rng.normal(0, 4), SH * 0.48 + rng.normal(0, 4), SW * 0.37) for _ in range(90)]
        ys = []
        for j in (40, 50, 60):
            c = ctx(track=track); c.fx, c.fy, c.fw = track[j]; c.frame = j
            e = F.Fx({'fx': 'split-headline', 'start': 0.0, 'end': 3.0}, 30.0); c.lt = 1.5; F.EFFECTS['split-headline'][0](c, e)
            ys.append(c.fy - track[j][1])                       # how far the footage moved down
        self.assertLess(max(ys) - min(ys), 1e-6, 'one move for the whole clip: no jitter')

    def test_starts_from_the_full_frame(self):
        c = ctx(); before = c.img.copy(); run('split-headline', c, 0.0)
        self.assertTrue(np.allclose(c.img[SH // 2:], before[SH // 2:]))

    def test_pop_out_lifts_the_head_over_the_panel(self):
        cases = {'split-headline': ({}, 0.36), 'refs': ({'mode': 'push'}, 0.4), 'split-screen': ({}, 0.5)}
        for name, (o, panel) in cases.items():
            with self.subTest(effect=name):
                base = ctx(fw=0.3); base.img[base.m > 0] = (0.0, 1.0, 0.0)            # the person is green
                c = run(name, base, 1.5, pop_out='1', **o)
                edge = int(SH * panel)
                top = c.fy - PF.TOP * c.fw; eyes = c.fy - PF.EYES * c.fw
                self.assertAlmostEqual(top, edge - PF.POP_HEIGHT * SH, delta=2, msg='the top of the head rises pop_height')
                self.assertGreater(eyes, edge, 'the eyes stay under the edge')
                over = (c.img[:edge - 6, :, 1] > 0.9) & (c.img[:edge - 6, :, 0] < 0.1)
                self.assertGreater(int(over.sum()), 100, 'the head is drawn over the panel')
                cols = np.nonzero(over.any(0))[0]
                self.assertLess(cols.max() - cols.min(), 2 * PF.POP_W1 * c.fw, 'only around the head')
                self.assertEqual([w for w in c.warnings if w.get('kind') == 'framing'], [])
                plain = run(name, ctx(fw=0.3), 1.5, **o)
                self.assertGreater(plain.fy - PF.TOP * plain.fw, edge, 'without pop_out the head stays under the panel')

    def test_pop_out_only_under_a_panel(self):
        self.assertEqual(PF.pop_rise({'pop_out': '1'}, (0, 0, W, H / 2), W, H), 0.0)        # you first: nothing above you
        self.assertEqual(PF.pop_rise({'pop_out': '1'}, (W / 2, 0, W, H), W, H), 0.0)        # side by side
        self.assertEqual(PF.pop_rise({'pop_out': '0'}, (0, H / 2, W, H), W, H), 0.0)
        self.assertAlmostEqual(PF.pop_rise({'pop_out': 1, 'pop_height': 0.1}, (0, H / 2, W, H), W, H), 0.1 * H)
        c = run('split-screen', ctx(fw=0.3), 1.5, pop_out='1', layout='left-right')
        d = run('split-screen', ctx(fw=0.3), 1.5, layout='left-right')
        self.assertTrue(np.allclose(c.img, d.img))

    def test_split_screen_reference_moves_and_zooms_in_its_pane(self):
        from studio import motion as M
        s, x0, y0 = M.ref_place(64, 96, W, H / 2, W, H)                           # cover: fills the pane
        self.assertAlmostEqual(s, W / 64); self.assertEqual(x0, 0); self.assertLessEqual(y0, 0)
        s2, x2, y2 = M.ref_place(64, 96, W, H / 2, W, H, ry=0.3)                  # down: clamped to keep covering
        self.assertEqual(y2, 0)
        s3, x3, y3 = M.ref_place(64, 96, W, H / 2, W, H, rz=0.5)                  # zoomed out: inside the pane, centred
        self.assertAlmostEqual(s3, s * 0.5); self.assertGreaterEqual(x3, 0); self.assertLessEqual(x3 + 64 * s3, W + 1e-6)
        self.assertGreaterEqual(y3, 0)
        a = run('split-screen', ctx(), 1.5); b = run('split-screen', ctx(), 1.5, ref_zoom=0.5, bg='#0000FF')
        self.assertTrue(np.allclose(a.img[SH // 2 + 10:], b.img[SH // 2 + 10:]), 'your pane is untouched')
        ref = b.img[: SH // 2 - 4]
        blue = (ref[..., 2] > 0.95) & (ref[..., 0] < 0.05); red = (ref[..., 0] > 0.95) & (ref[..., 2] < 0.05)
        self.assertGreater(int(blue.sum()), 1000, 'the background colour around the smaller picture')
        k = M.ref_place(64, 96, SW, SH // 2, SW, SH, rz=0.5)[0]
        self.assertAlmostEqual(int(red.sum()), 64 * k * 96 * k, delta=0.06 * 64 * k * 96 * k)

    def test_extreme_close_up_gets_a_blurred_fill_not_black(self):
        c = run('broll-split', ctx(fy=0.52, fw=0.8), 1.5)
        side = c.img[int(SH * 0.75), :3]
        self.assertGreater(float(side.mean()), 0.05, 'no black edge')
        self.assertLess(c.fy + PF.CHIN * c.fw, SH)


if __name__ == '__main__':
    unittest.main()

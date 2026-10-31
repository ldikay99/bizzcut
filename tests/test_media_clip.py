"""Media clips (studio/media_clip.py) and project media (studio/media.py): layouts and box geometry, drawing (crop,
corners, border, shadow), the frame shown at a file time, the person matte, making room for a split, the sound bed,
and lining up two recordings by their sound.

    .venv/Scripts/python -m unittest tests.test_media_clip -v
"""
import json, math, subprocess, sys, tempfile, unittest, wave
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import effects_pro  # noqa: E402,F401  (registers every effect)
from studio import media, media_clip as MC, pushframe as PF  # noqa: E402
from studio.common import fx  # noqa: E402

F = fx()
W, H = 432, 768


def ctx(v=0.5):
    c = F.Ctx(); c.W, c.H, c.fps = W, H, 30.0
    c.img = np.full((H, W, 3), v, np.float32); c.m = np.ones((H, W), np.float32)
    c.fx, c.fy, c.fw = W / 2, H * 0.3, W * 0.2; c.src = None; c.grade_at = None; c.shot = 0; c.t = 0.0; c.lt = 0.0
    return c


def clip(**o):
    d = {'fx': 'media', 'start': 0.0, 'end': 2.0, **o}
    return F.Fx(d, 30.0)


def write_wav(path, x, sr=48000):
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(pcm.tobytes())


class Geometry(unittest.TestCase):
    def test_layouts(self):
        self.assertEqual(MC.layout_box('full', W, H, 1280, 720), (0.5, 0.5, 1.0, 1.0))
        self.assertEqual(MC.layout_box('top', W, H, 1280, 720), (0.5, 0.25, 1.0, 0.5))
        self.assertEqual(MC.layout_box('right', W, H, 1280, 720), (0.75, 0.5, 0.5, 1.0))
        cx, cy, w, h = MC.layout_box('pip-br', W, H, 720, 1280)                  # a portrait face cam on a portrait frame
        self.assertAlmostEqual(w, 0.36); self.assertAlmostEqual(h * H / (w * W), 1280 / 720, places=6)   # keeps its shape
        self.assertAlmostEqual((cy + h / 2) * H, 0.80 * H)                       # above the app UI at the bottom
        self.assertAlmostEqual((cx + w / 2) * W, W - 0.045 * W)
        cx, cy, w, h = MC.layout_box('pip-tl', 1920, 1080, 720, 1280)            # a tall picture on a wide frame: height capped
        self.assertAlmostEqual(h, 0.42); self.assertAlmostEqual((cx - w / 2) * 1920, 0.045 * 1080)

    def test_crop_is_normalised(self):
        self.assertEqual(MC.crop_of({'crop_l': 0.6, 'crop_r': 0.6}), (0.475, 0.0, 0.475, 0.0))
        self.assertEqual(MC.crop_of({'crop_t': -1, 'crop_b': 'x'}), (0.0, 0.0, 0.0, 0.0))

    def test_cover_and_contain(self):
        g = MC.geometry({'x': 0.5, 'y': 0.5, 'w': 0.5, 'h': 0.25}, W, H, 1280, 720)
        self.assertEqual(g['box'], [108, 288, 324, 480]); self.assertEqual(g['rect'], g['box'])
        u0, v0, u1, v1 = g['win']                                                # 216 x 192 box: crops the wide picture's sides
        self.assertAlmostEqual((u1 - u0) / (v1 - v0), 216 / 192); self.assertAlmostEqual(v1 - v0, 720)
        self.assertAlmostEqual(u0, (1280 - (u1 - u0)) / 2)
        g = MC.geometry({'x': 0.5, 'y': 0.5, 'w': 0.5, 'h': 0.25, 'fit': 'contain'}, W, H, 1280, 720)
        x0, y0, x1, y1 = g['rect']; self.assertEqual((x0, x1), (108, 324)); self.assertEqual(y1 - y0, round(216 * 720 / 1280))
        self.assertEqual(g['win'], [0.0, 0.0, 1280.0, 720.0]); self.assertEqual(g['R'], g['rect'])
        g = MC.geometry({'w': 0.5, 'h': 0.25, 'fit': 'contain', 'bg': '#000000'}, W, H, 1280, 720)
        self.assertEqual(g['R'], g['box'])                                       # a background: the box gets the corners
        g = MC.geometry({'layout': 'full', 'crop_l': 0.25, 'crop_r': 0.25}, W, H, 1280, 720)
        u0, _, u1, _ = g['win']; self.assertGreaterEqual(u0, 320 - 1e-6); self.assertLessEqual(u1, 960 + 1e-6)

    def test_file_time(self):
        self.assertAlmostEqual(MC.file_time({'in': 3, 'speed': 2}, 1.5, 9.0), 6.0)
        tl = {'segments': [{'src_start': 1.0, 'src_end': 4.0, 'out_start': 0.0, 'out_end': 3.0},
                           {'src_start': 10.0, 'src_end': 12.0, 'out_start': 3.0, 'out_end': 5.0}]}
        o = {'sync': '1', 'offset': 2.5}
        self.assertAlmostEqual(MC.file_time(o, 0, 0.5, tl), 1.5 + 2.5)
        self.assertAlmostEqual(MC.file_time(o, 0, 3.5, tl), 10.5 + 2.5)          # after a jump cut: still in sync
        self.assertAlmostEqual(MC.file_time({**o, '_tl': tl}, 0, 4.0), 13.5)

    def test_pieces_follow_the_cut(self):
        tl = {'segments': [{'src_start': 1.0, 'src_end': 4.0, 'out_start': 0.0, 'out_end': 3.0},
                           {'src_start': 10.0, 'src_end': 12.0, 'out_start': 3.0, 'out_end': 5.0}]}
        d = {'fx': 'media', 'start': 2.0, 'end': 4.0, 'sync': '1', 'offset': -0.5}
        self.assertEqual(MC.pieces(d, tl, 5.0), [(2.0, 3.0, 2.5), (3.0, 4.0, 9.5)])
        self.assertEqual(MC.pieces({'fx': 'media', 'start': 1.0, 'end': 9.0, 'in': 4}, tl, 5.0), [(1.0, 5.0, 4.0)])


class Drawing(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); d = Path(self.tmp.name)
        from PIL import Image
        Image.new('RGB', (200, 100), (255, 0, 0)).save(d / 'red.png')
        self.red = str(d / 'red.png')

    def tearDown(self): self.tmp.cleanup()

    def test_box_border_corners_shadow(self):
        c = ctx(); e = clip(src=self.red, x=0.5, y=0.5, w=0.5, h=0.25, border=10, border_color='#0000FF', radius=0.2, shadow=1)
        F.EFFECTS['media'][0](c, e)
        x0, y0, x1, y1 = 108, 288, 324, 480
        self.assertTrue(np.allclose(c.img[384, 216], [1, 0, 0], atol=1e-3))     # the picture
        bw = 10 * W / 1080
        self.assertTrue(np.allclose(c.img[384, x0 + 1], [0, 0, 1], atol=0.02))  # the border inside the box
        self.assertTrue(np.allclose(c.img[384, int(x0 + bw + 2)], [1, 0, 0], atol=0.02))
        self.assertTrue(np.allclose(c.img[y0, x0], c.img[2, 2] * 0 + c.img[y0, x0]))
        corner = c.img[y0 + 1, x0 + 1]
        self.assertLess(abs(corner[2] - 1), 0.9)                                 # rounded: the very corner is outside
        self.assertLess(c.img[y1 + 6, 216].mean(), 0.5 - 0.05)                   # the shadow darkens under the box
        self.assertAlmostEqual(float(c.img[20, 20].mean()), 0.5, places=5)        # far away: untouched
        self.assertTrue((c.m == 1).all())                                        # a picture in picture keeps the matte

    def test_full_frame_clears_the_matte(self):
        c = ctx(); F.EFFECTS['media'][0](c, clip(src=self.red, layout='full'))
        self.assertTrue(np.allclose(c.img, [1, 0, 0], atol=1e-3)); self.assertEqual(float(c.m.max()), 0.0)

    def test_split_makes_room_and_clips_the_matte(self):
        c = ctx(); c.img[:] = 0; c.img[int(c.fy)] = 1                            # a white line at the face height
        F.EFFECTS['media'][0](c, clip(src=self.red, layout='top'))
        self.assertTrue(np.allclose(c.img[: H // 2], [1, 0, 0], atol=1e-3))
        line = int(np.argmax(c.img[H // 2:, 10, 1])) + H // 2                     # the face moved into the bottom half
        self.assertAlmostEqual(line, c.fy, delta=1.5)                             # the picture moved with the face
        self.assertEqual(float(c.m[: H // 2].max()), 0.0); self.assertEqual(float(c.m[H // 2 + 10:].min()), 1.0)
        eyes = c.fy - PF.EYES * c.fw                                              # framed: eye line at EYE_AT of the half
        self.assertAlmostEqual(eyes, H / 2 + PF.EYE_AT * H / 2, delta=1.0)
        self.assertLess(c.fy + PF.CHIN * c.fw, H)                                # the chin inside
        self.assertEqual(MC.push_area({'layout': 'top', 'push': '0'}, W, H), None)
        self.assertEqual(MC.push_area({'layout': 'left'}, W, H), (W / 2, 0, W, H))

    def test_angle_turns_the_shape_about_its_centre(self):
        flat = ctx(); F.EFFECTS['media'][0](flat, clip(src=self.red, x=0.5, y=0.5, w=0.5, h=0.1))
        c = ctx(); F.EFFECTS['media'][0](c, clip(src=self.red, x=0.5, y=0.5, w=0.5, h=0.1, angle=90))
        red = lambda im: (im[..., 0] > 0.9) & (im[..., 1] < 0.1)                  # noqa: E731
        ys, xs = np.nonzero(red(c.img)); fy_, fx_ = np.nonzero(red(flat.img))
        self.assertAlmostEqual(xs.mean(), fx_.mean(), delta=1); self.assertAlmostEqual(ys.mean(), fy_.mean(), delta=1)   # same centre
        self.assertAlmostEqual(np.ptp(xs) + 1, np.ptp(fy_) + 1, delta=2)               # a quarter turn swaps width and height (px)
        self.assertAlmostEqual(np.ptp(ys) + 1, np.ptp(fx_) + 1, delta=2)
        self.assertAlmostEqual(red(c.img).sum(), red(flat.img).sum(), delta=0.03 * red(flat.img).sum())
        d = ctx(); F.EFFECTS['media'][0](d, clip(src=self.red, x=0.5, y=0.5, w=0.5, h=0.1, angle=30, border=8, radius=0.2))
        edge = d.img[..., 0][(d.img[..., 0] > 0.55) & (d.img[..., 0] < 0.95) & (d.img[..., 2] < 0.6)]
        self.assertGreater(edge.size, 20, 'smooth edges: partly covered pixels along the turned sides')
        self.assertEqual(MC.angle_of({'angle': 370}), 10.0); self.assertEqual(MC.angle_of({'angle': '-190'}), 170.0)
        e = ctx(); F.EFFECTS['media'][0](e, clip(src=self.red, layout='full', angle=5))
        self.assertGreater(float(e.m.max()), 0.0, 'a turned clip never clears the person matte')

    def test_pop_out_puts_the_head_over_the_top_clip(self):
        def run(**o):
            c = ctx(); c.img[:] = 0.5; yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
            c.m = (((xx - c.fx) / (c.fw * 0.6)) ** 2 + ((yy - c.fy) / (c.fw * 0.8)) ** 2 < 1).astype(np.float32)   # a head
            c.img[c.m > 0] = (0.0, 1.0, 0.0)                                          # the person is green
            F.EFFECTS['media'][0](c, clip(src=self.red, layout='top', **o)); return c
        off, on = run(), run(pop_out='1')
        self.assertTrue(np.allclose(off.img[: H // 2], [1, 0, 0], atol=1e-3))
        green = on.img[: H // 2, :, 1] > 0.9
        self.assertGreater(int(green.sum()), 50, 'the top of the head shows over the clip')
        rows = np.nonzero(green.any(1))[0]
        self.assertGreater(rows.min(), H / 2 - 0.07 * H - 6)                      # it rises about pop_height
        self.assertEqual(rows.max(), H // 2 - 1)                                  # joined to the person under the edge
        self.assertTrue(np.allclose(on.img[: H // 2, :8], [1, 0, 0], atol=1e-3))   # the rest of the clip stays
        self.assertTrue(MC.needs_matte({'layout': 'top', 'pop_out': 1})); self.assertFalse(MC.needs_matte({'layout': 'bottom', 'pop_out': 1}))

    def test_missing_file_draws_nothing(self):
        c = ctx(); F.EFFECTS['media'][0](c, clip(src='C:/nope/none.mp4', layout='full'))
        self.assertAlmostEqual(float(c.img.mean()), 0.5)


class Frames(unittest.TestCase):
    """the frame of a file at time t is the last one whose timestamp is <= t (what a browser shows)"""
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory(); cls.f = Path(cls.tmp.name) / 'grey.mp4'
        # 25 fps, frame n is a flat grey: luma 16 + 6 * n (n < 30), limited range
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=64x48:r=25:d=1.2',
                        '-vf', "geq=lum='16+6*N':cb=128:cr=128,format=yuv420p", '-c:v', 'libx264', '-qp', '0', '-g', '10', str(cls.f)], check=True)

    @classmethod
    def tearDownClass(cls): cls.tmp.cleanup()

    def test_frame_at_time(self):
        r = MC.VideoReader(self.f); self.addCleanup(r.close)
        level = lambda t: int(round(float(r.get(t)[..., 1].mean()) * 219 / 255 / 6))
        for t in (0.0, 0.039, 0.04, 0.0401, 0.5, 0.519, 0.52, 1.0):
            self.assertEqual(level(t), int(math.floor(t * 25 + MC.EPS_T * 25 + 1e-9)), t)
        self.assertEqual(level(0.2), 5)                                          # backwards: seeks
        self.assertEqual(level(5.0), 29)                                         # past the end: the last frame


class Sound(unittest.TestCase):
    def test_bed_levels_and_mutes(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d); sr = 48000; t = np.arange(sr * 2) / sr
            write_wav(d / 'tone.wav', 0.5 * np.sin(2 * np.pi * 440 * t))
            base = {'fx': 'media', 'src': str(d / 'tone.wav'), 'start': 1.0, 'end': 2.0, 'match': '0'}
            out = MC.audio_bed([dict(base)], 3.0, d / 'bed.wav')
            from studio import voice as V
            x = V.load_audio(out, mono=False)
            self.assertEqual(len(x), 3 * sr)
            self.assertLess(np.abs(x[:sr - 10]).max(), 1e-6)                    # silent before the clip
            self.assertAlmostEqual(float(np.abs(x[int(1.3 * sr):int(1.7 * sr)]).max()), 0.5, delta=0.01)
            out = MC.audio_bed([dict(base, volume=-6)], 3.0, d / 'bed2.wav')
            self.assertAlmostEqual(float(np.abs(V.load_audio(out, mono=False)[int(1.5 * sr):int(1.6 * sr)]).max()), 0.5 * 10 ** (-6 / 20), delta=0.01)
            self.assertIsNone(MC.audio_bed([dict(base, mute='1')], 3.0, d / 'bed3.wav'))
            from studio import voice_dsp as D
            out = MC.audio_bed([dict(base, match='1')], 3.0, d / 'bed4.wav', voice_lufs=-20.0)
            y = V.load_audio(out, mono=False)[int(1.05 * sr):int(1.95 * sr)]
            self.assertAlmostEqual(D.loudness(y), -20.0, delta=0.6)              # levelled to the voice


class Sync(unittest.TestCase):
    def test_offset_between_two_microphones(self):
        rng = np.random.default_rng(1); sr = 4000; n = sr * 40
        env = np.repeat(rng.random(n // 400) > 0.45, 400).astype(float)          # syllables and pauses
        s = rng.normal(0, 1, n + sr * 4) * np.concatenate([env, np.zeros(sr * 4)])
        true = 1.2345
        a = s[:n]
        lag = true * sr; i = int(lag); fr = lag - i
        b = np.concatenate([np.zeros(i + 1), s])[: n + i + 1]
        b = (1 - fr) * b[1:] + fr * b[:-1]                                       # b(t + offset) = a(t), fractional delay
        b = np.convolve(b, np.ones(5) / 5, 'same') + rng.normal(0, 0.3, len(b))   # another mic: duller, noisier
        off, conf = media.find_offset(a, b[:n], sr)
        self.assertLess(abs(off - true), 0.002, off); self.assertGreater(conf, 0.5)
        off, _ = media.find_offset(b[:n], a, sr)
        self.assertLess(abs(off + true), 0.002, off)

    def test_files(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d); sr = 48000; rng = np.random.default_rng(5)
            env = np.repeat(rng.random(30 * 20) > 0.5, sr // 20).astype(np.float32)
            x = (rng.normal(0, 0.2, len(env)) * env).astype(np.float32)
            write_wav(d / 'a.wav', x); write_wav(d / 'b.wav', np.concatenate([np.zeros(int(0.75 * sr), np.float32), x]))
            r = media.sync(d / 'a.wav', d / 'b.wav')
            self.assertAlmostEqual(r['offset'], 0.75, delta=0.002)


class Prepare(unittest.TestCase):
    def test_prepare_playable_video(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=3', '-f', 'lavfi', '-i', 'sine=d=3',
                            '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', str(d / 'clip.mp4')], check=True)
            m = media.prepare(d / 'clip.mp4', d / 'out')
            self.assertEqual((m['kind'], m['w'], m['h'], m['web'], m['state']), ('video', 320, 180, True, 'ready'))
            self.assertNotIn('proxy', m)                                         # plays as it is: no copy
            self.assertTrue((d / 'out' / 'strip.jpg').exists()); self.assertEqual(m['strip']['n'], 4)
            pk = json.loads((d / 'out' / 'peaks.json').read_text())
            self.assertEqual(pk['rate'], 100); self.assertGreater(len(pk['peaks']), 290)
            self.assertEqual(json.loads((d / 'out' / 'meta.json').read_text())['state'], 'ready')

    def test_catalog(self):
        from studio.catalog_specs import SPECS
        s = SPECS['media']
        self.assertEqual(s['track'], 'video')                                     # the row kind: video-2, video-3 ...
        self.assertEqual({p['key'] for p in s['params']} >= {'src', 'in', 'speed', 'layout', 'x', 'y', 'w', 'h', 'crop_l', 'radius', 'border', 'shadow',
                                                              'volume', 'mute', 'sync', 'offset'}, True)
        from studio.render import load_plan
        plan = load_plan({'effects': [{'fx': 'text', 'track': 'text', 'start': 0, 'end': 1}, {'fx': 'media', 'track': 'video-3', 'start': 0, 'end': 1},
                                      {'fx': 'zoom-in', 'start': 0, 'end': 1}, {'fx': 'media', 'track': 'video-2', 'start': 0, 'end': 1}],
                          'tracks': {'video-2': {'kind': 'video', 'order': 0}, 'video-3': {'kind': 'video', 'order': 1}}})
        self.assertEqual([d['track'] for d in plan], ['video-2', 'video-3', 'text', 'transitions'])   # under the graphics, V3 over V2


if __name__ == '__main__':
    unittest.main()

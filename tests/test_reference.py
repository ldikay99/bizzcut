"""Reference analysis (studio/reference.py) on fixtures made with ffmpeg: a video with 3 hard cuts, a crossfade into a
moving shot, a fade into a flat colour, a tone then silence; an image with a big flat area, a busy area and a line of
text. Cut times within one frame, pacing, palettes, audio heuristics (tone vs silence), structure, caching, frames.

    .venv/bin/python -m unittest tests.test_reference -v
"""
import json, shutil, subprocess, sys, tempfile, time, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import reference as R  # noqa: E402

FF = shutil.which('ffmpeg') and shutil.which('ffprobe')
FPS = 30
INTER = Path(__file__).resolve().parent.parent / 'vendor' / 'fonts' / 'Inter.ttf'


def ff(*args):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-y', *map(str, args)], capture_output=True, text=True)
    if r.returncode: raise RuntimeError(r.stderr[-800:])


def synth(out, last):
    """cuts at 2, 4, 6 s; a 1 s crossfade 7.5-8.5 s into `last`; a 440 Hz tone 0-5 s, silence after; 10.5 s"""
    src = lambda s: ['-f', 'lavfi', '-i', s]
    ff(*src(f'testsrc2=s=320x180:r={FPS}:d=2'), *src(f'smptehdbars=s=320x180:r={FPS}:d=2'), *src(f'rgbtestsrc=s=320x180:r={FPS}:d=2'),
       *src(f'testsrc=s=320x180:r={FPS}:d=3'), *src(last), *src('aevalsrc=if(lt(t\\,5)\\,0.5*sin(2*PI*440*t)\\,0):s=48000:d=10.5'),
       '-filter_complex', f'[0:v][1:v][2:v][3:v]concat=n=4:v=1:a=0,settb=AVTB,fps={FPS}[a];[4:v]trim=duration=3,settb=AVTB,fps={FPS}[b];'
                          '[a][b]xfade=transition=fade:duration=1:offset=7.5,format=yuv420p[v]',
       '-map', '[v]', '-map', '5:a', '-c:v', 'libx264', '-crf', '18', '-c:a', 'aac', '-shortest', out)


@unittest.skipUnless(FF, 'needs ffmpeg and ffprobe on PATH')
class ReferenceVideoTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix='rs_ref_'))
        synth(cls.tmp / 'mix.mp4', f'mandelbrot=s=320x180:r={FPS}')          # a structured shot: a real dissolve
        synth(cls.tmp / 'flat.mp4', f'color=c=0x2040A0:s=320x180:r={FPS}')   # a flat plate: a fade into a colour
        t = time.perf_counter()
        cls.A, cls.cached = R.analyze(cls.tmp / 'mix.mp4', cls.tmp / 'mix.ref')
        cls.first = time.perf_counter() - t
        cls.F, _ = R.analyze(cls.tmp / 'flat.mp4', cls.tmp / 'flat.ref')

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_cuts_within_one_frame(self):
        tr = self.A['transitions']
        cuts = [t['t'] for t in tr if t['type'] == 'cut']
        self.assertEqual(len(cuts), 3, tr)
        for got, want in zip(cuts, (2.0, 4.0, 6.0)):
            self.assertLessEqual(abs(got - want), 1 / FPS + 1e-6)
        self.assertEqual(len(self.A['shots']), 5)
        self.assertEqual([s['s'] for s in self.A['shots']][:4], [0.0] + cuts)

    def test_crossfade_is_a_dissolve_and_a_flat_plate_a_fade(self):
        d = [t for t in self.A['transitions'] if t['type'] == 'dissolve']
        self.assertEqual(len(d), 1, self.A['transitions'])
        self.assertLessEqual(abs(d[0]['t'] - 8.0), 3 / FPS)
        self.assertAlmostEqual(d[0]['start'], 7.5, delta=0.25)
        self.assertGreaterEqual(d[0]['dur'], 0.5)
        f = [t for t in self.F['transitions'] if t['type'] not in ('cut',)]
        self.assertEqual([t['type'] for t in f], ['fade'])
        self.assertEqual(f[0]['via'], 'flat colour')
        self.assertLessEqual(abs(f[0]['t'] - 8.0), 3 / FPS)

    def test_pacing(self):
        p = self.A['pacing']
        self.assertEqual(p['cuts'], 4)
        self.assertAlmostEqual(p['cuts_per_min'], 4 / 10.5 * 60, places=1)
        self.assertAlmostEqual(p['shot_median'], 2.0, delta=0.05)
        self.assertEqual(p['transition_types'], {'cut': 3, 'dissolve': 1})

    def test_palette_and_images(self):
        out = self.tmp / 'mix.ref'
        self.assertTrue((out / 'contact.jpg').exists())
        for s in self.A['shots']:
            self.assertTrue((out / s['keyframe']).exists())
            self.assertTrue(s['s'] <= s['keyframe_t'] < s['e'])
            self.assertTrue(all(c['hex'].startswith('#') and len(c['hex']) == 7 for c in s['palette']))
        self.assertAlmostEqual(sum(c['share'] for c in self.A['palette']['overall']), 1.0, delta=0.02)
        # the plate after the fade is the blue of the fixture
        last = self.F['shots'][-1]['palette'][0]['hex']
        r, g, b = (int(last[i:i + 2], 16) for i in (1, 3, 5))
        self.assertTrue(b > 140 and r < 60 and 40 < g < 90, last)
        self.assertFalse((out / 'samples').exists())        # sampled frames are removed after the analysis

    def test_audio_tone_then_silence(self):
        a = self.A['audio']
        self.assertFalse(a['voice']['present'])
        tl = a['timeline']
        self.assertEqual([x['label'] for x in tl], ['tonal', 'silence'])
        self.assertAlmostEqual(tl[0]['e'], 5.0, delta=0.15)
        self.assertTrue(a['music']['present'])               # sustained tonal energy: the honest answer for a tone
        self.assertFalse(a['beat']['periodic'])
        self.assertLess(a['loudness_lufs'], -5)
        self.assertGreater(a['loudness_lufs'], -20)

    def test_structure(self):
        st = self.A['structure']
        self.assertTrue(st['heuristic'])
        roles = [p['role'] for p in st['parts']]
        self.assertEqual(roles[0], 'hook'); self.assertEqual(roles[-1], 'close')
        self.assertEqual(st['parts'][0]['start'], 0.0); self.assertEqual(st['parts'][-1]['end'], self.A['video']['duration'])
        for a, b in zip(st['parts'], st['parts'][1:]): self.assertEqual(a['end'], b['start'])

    def test_cached_and_deterministic(self):
        self.assertFalse(self.cached)
        t = time.perf_counter()
        B, cached = R.analyze(self.tmp / 'mix.mp4', self.tmp / 'mix.ref')
        self.assertTrue(cached)
        self.assertLess(time.perf_counter() - t, max(0.5, self.first / 4))
        self.assertEqual(B['transitions'], self.A['transitions'])
        C, cached = R.analyze(self.tmp / 'mix.mp4', self.tmp / 'mix.again', force=True)
        self.assertFalse(cached)
        self.assertEqual(C['transitions'], self.A['transitions'])
        self.assertEqual([s['palette'] for s in C['shots']], [s['palette'] for s in self.A['shots']])

    def test_frames(self):
        res = R.frames(self.tmp / 'mix.mp4', self.tmp / 'mix.ref', [1.0, 3.0, 99], 240)
        self.assertEqual([f['t'] for f in res][:2], [1.0, 3.0])
        self.assertLess(res[2]['t'], 10.5)
        for f in res: self.assertTrue((self.tmp / 'mix.ref' / f['file']).exists())


@unittest.skipUnless(FF, 'needs ffmpeg and ffprobe on PATH')
class ReferenceImageTest(unittest.TestCase):
    def test_flat_busy_and_text(self):
        tmp = Path(tempfile.mkdtemp(prefix='rs_refimg_'))
        try:
            img = tmp / 'shot.png'
            # ffmpeg filter syntax: forward slashes and an escaped drive colon (a Windows path breaks the filter)
            font = INTER.as_posix().replace(':', r'\:')
            text = f",drawtext=fontfile='{font}':text='Book your table today':fontsize=56:fontcolor=white:x=80:y=300" if INTER.exists() else ''
            ff('-f', 'lavfi', '-i', 'color=c=0x1E3A5F:s=1280x720:d=1', '-f', 'lavfi', '-i', 'cellauto=s=512x720:rule=110:r=1,format=rgb24',
               '-filter_complex', f'[0:v][1:v]overlay=x=768:y=0{text}', '-frames:v', '1', img)
            A, _ = R.analyze(img, tmp / 'ref')
            self.assertEqual(A['kind'], 'image')
            self.assertEqual((A['image']['width'], A['image']['height'], A['image']['aspect']), (1280, 720, '16:9'))
            flat, busy = A['layout']['flat'][0], A['layout']['busy'][0]
            self.assertLess(flat['box'][0], 0.05); self.assertAlmostEqual(flat['box'][2], 0.6, delta=0.06)
            self.assertAlmostEqual(busy['box'][0], 0.6, delta=0.06); self.assertGreater(busy['box'][2], 0.33)
            self.assertEqual(A['palette']['overall'][0]['hex'][:3], '#1D')
            if text:
                boxes = A['text']['boxes']
                self.assertTrue(any(abs(b[1] + b[3] / 2 - (300 + 28) / 720) < 0.04 and b[0] < 0.1 for b in boxes), boxes)
            self.assertTrue((tmp / 'ref' / 'preview.jpg').exists())
            self.assertEqual(A['people'], {'count': 0})
            self.assertNotIn('structure', A)
            self.assertEqual(json.loads((tmp / 'ref' / 'reference.json').read_text())['sha256'], R.sha256_of(img))
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    unittest.main()

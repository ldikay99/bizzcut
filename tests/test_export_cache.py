"""Export speed without stale output (studio/export.py, render.py, grade.py, hw.py): segments are reused only while
their chunks, the export settings and the cut are the same; a cached export is byte-identical to a fresh one; an edit
re-renders only the segments it touches; the grade is cached by video, look, shots and person; cache folders keep the
last few runs; the render worker floor; frame reads that skip forward or repeat a frame give the same pixels as a seek.

    .venv/Scripts/python -m unittest tests.test_export_cache -v
"""
import json, shutil, subprocess, sys, tempfile, unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import export as E, hw, render as R  # noqa: E402
from studio.common import Frames, workdir  # noqa: E402
from studio.track import ConfStore  # noqa: E402

OPTS = dict(width=180, height=320, codec='h264', quality=30, fps=30, reframe='fit')


def make_cut(path, src='testsrc2', seconds=6):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', f'{src}=s=180x320:r=30:d={seconds}',
                    '-c:v', 'libx264', '-g', '45', '-pix_fmt', 'yuv420p', str(path)], check=True)


def fake_track(video, need=None, log=None, **_):
    """The tracker's result without a matting model: no person (an empty matte folder reads as zeros), face centred."""
    n = int(round(R.probe(video)['dur'] * 30)); folder = workdir(video) / 'track_test'; folder.mkdir(exist_ok=True)
    return {'conf': ConfStore(folder, n, (160, 90)), 'face': np.tile(np.float32([0.5, 0.33, 0.15]), (n, 1)),
            'has_face': np.zeros(n, bool), 'shot': np.zeros(n, np.int32), 'tracked': np.ones(n, bool), 'folder': str(folder)}


class ExportCache(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = Path(tempfile.mkdtemp(prefix='rs_export_test_'))
        cls.cut = cls.dir / 'cut.mp4'; make_cut(cls.cut)
        cls.patches = [(R, 'track', R.track), (hw, 'profile', hw.profile), (E, 'log', E.log)]
        R.track = fake_track
        hw.profile = lambda *a, **k: {'workers': 1, 'encoder': 'libx264'}
        E.log = lambda *a, **k: None

    @classmethod
    def tearDownClass(cls):
        for mod, name, val in cls.patches: setattr(mod, name, val)
        shutil.rmtree(cls.dir, ignore_errors=True)

    def plan(self, second='TWO', **meta):
        p = {'version': 2, 'sfx': False, **meta, 'effects': [
            {'id': 'a', 'fx': 'text', 'track': 'text', 'start': 0.2, 'end': 1.5, 'text': 'ONE'},
            {'id': 'b', 'fx': 'text', 'track': 'text', 'start': 4.5, 'end': 5.5, 'text': second}]}
        f = self.dir / f'plan_{second}_{len(meta)}.json'; f.write_text(json.dumps(p)); return f

    def export(self, plan, name, **opts):
        res = {}; real = E.emit
        E.emit = lambda ev, **kw: res.update(kw) if ev == 'result' else None
        try: E.export(str(self.cut), str(plan), str(self.dir / name), None, **{**OPTS, **opts})
        finally: E.emit = real
        return res, (self.dir / name).read_bytes()

    def clear(self):
        for sub in ('export_cache', 'render_cache'): shutil.rmtree(workdir(self.cut) / sub, ignore_errors=True)

    def frames(self, name):
        p = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(self.dir / name), '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], capture_output=True, check=True)
        return np.frombuffer(p.stdout, np.uint8).reshape(-1, 320, 180)

    def test_reuse_and_invalidation(self):
        self.clear()
        first, a = self.export(self.plan(), 'a.mp4')
        self.assertEqual((first['segments'], first['cached_segments'], first['rendered_chunks']), (2, 0, 3))
        self.assertEqual(len(self.frames('a.mp4')), 180)
        again, b = self.export(self.plan(), 'b.mp4')
        self.assertEqual((again['cached_segments'], again['rendered_chunks']), (2, 0))
        self.assertEqual(a, b, 'a repeat export is the same file')
        # a text edit in the second segment: the first one is reused, and the result is what a fresh export makes
        edit, c = self.export(self.plan('THREE'), 'c.mp4')
        self.assertEqual((edit['cached_segments'], edit['rendered_chunks']), (1, 1))
        fa, fc = self.frames('a.mp4'), self.frames('c.mp4')
        self.assertTrue(np.array_equal(fa[:120], fc[:120]))
        self.assertGreater(np.abs(fa[135:165].astype(int) - fc[135:165]).max(), 50, 'the edited text is drawn')
        self.clear()
        fresh, d = self.export(self.plan('THREE'), 'd.mp4')
        self.assertEqual(fresh['cached_segments'], 0)
        self.assertEqual(c, d, 'a partly cached export equals a fresh one')
        # export settings, plan settings and the cut itself are part of the key
        self.assertEqual(self.export(self.plan('THREE'), 'e.mp4', quality=28)[0]['cached_segments'], 0)
        self.assertEqual(self.export(self.plan('THREE', grade='creator'), 'f.mp4')[0]['cached_segments'], 0)
        self.assertEqual(self.export(self.plan('THREE'), 'g.mp4')[0]['cached_segments'], 2)
        make_cut(self.cut, 'testsrc')
        try:
            moved, g = self.export(self.plan('THREE'), 'h.mp4')
            self.assertEqual(moved['cached_segments'], 0, 'a new cut never reuses segments of the old one')
        finally:
            make_cut(self.cut)


class GradeCache(unittest.TestCase):
    def test_luts_cached_by_video_look_shots_and_person(self):
        from studio.grade import plan_grade
        with tempfile.TemporaryDirectory() as d:
            v = Path(d) / 'clip.mp4'; make_cut(v, 'testsrc2', 4)
            trk = fake_track(str(v)); n = len(trk['shot'])
            a = plan_grade(str(v), trk); folder = workdir(v) / 'grade'
            self.assertEqual(len(list(folder.glob('*.npy'))), 1)
            self.assertTrue(np.array_equal(a['luts'], plan_grade(str(v), trk)['luts']))
            self.assertEqual(len(list(folder.glob('*.npy'))), 1, 'the same grade is read back, not made again')
            plan_grade(str(v), trk, 'cinematic')
            two = dict(trk, shot=np.r_[np.zeros(n // 2, np.int32), np.ones(n - n // 2, np.int32)]); plan_grade(str(v), two)
            face = dict(trk, has_face=np.ones(n, bool)); plan_grade(str(v), face)
            self.assertEqual(len(list(folder.glob('*.npy'))), 4, 'another look, other shots or a person found: a new grade')
            make_cut(v, 'testsrc', 4)
            b = plan_grade(str(v), trk)
            self.assertEqual(len(list(folder.glob('*.npy'))), 5, 'a new cut is graded again')
            self.assertFalse(np.array_equal(a['luts'], b['luts']))


class CacheFolders(unittest.TestCase):
    def test_keep_recent(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            touch = lambda *names: [(d / n).write_bytes(b'x') for n in names]
            touch('a.mp4', 'b.mp4'); R.keep_recent(d, ['a.mp4', 'b.mp4'], 2)
            touch('c.mp4'); R.keep_recent(d, ['a.mp4', 'c.mp4'], 2)              # a second version shares a chunk
            self.assertEqual(sorted(p.name for p in d.glob('*.mp4')), ['a.mp4', 'b.mp4', 'c.mp4'])
            touch('d.mp4'); R.keep_recent(d, ['d.mp4'], 2)                         # the first run falls out
            self.assertEqual(sorted(p.name for p in d.glob('*.mp4')), ['a.mp4', 'c.mp4', 'd.mp4'])
            R.keep_recent(d, ['a.mp4', 'c.mp4'], 2)                                # used again: moves to the front
            touch('e.mp4'); R.keep_recent(d, ['e.mp4'], 2)
            self.assertEqual(sorted(p.name for p in d.glob('*.mp4')), ['a.mp4', 'c.mp4', 'e.mp4'])
            (d / 'recent.json').write_text('not json'); R.keep_recent(d, ['e.mp4'], 2)
            self.assertEqual([p.name for p in d.glob('*.mp4')], ['e.mp4'])


class Workers(unittest.TestCase):
    def test_render_workers_floor(self):
        import os
        real_cpu, real_ram = os.cpu_count, hw._ram_gb
        try:
            os.cpu_count = lambda: 8; hw._ram_gb = lambda: 16.0
            self.assertEqual(hw.render_workers({'workers': 1}), 2, 'a measurement on a busy moment is not the floor')
            self.assertEqual(hw.render_workers({'workers': 5}), 5, 'a measured count above the floor stays')
            hw._ram_gb = lambda: 3.0
            self.assertEqual(hw.render_workers({'workers': 1}), 1, 'little memory: no extra process')
            os.cpu_count = lambda: 2; hw._ram_gb = lambda: None
            self.assertEqual(hw.render_workers({}), 1)
        finally:
            os.cpu_count, hw._ram_gb = real_cpu, real_ram


class FrameReads(unittest.TestCase):
    def test_skips_and_repeats_match_seeks(self):
        with tempfile.TemporaryDirectory() as d:
            v = Path(d) / 'clip.mp4'; make_cut(v, 'testsrc2', 4)
            order = [0, 1, 1, 3, 5, 6, 6, 6, 40, 41, 80, 79, 79, 100, 101, 119]
            fr = Frames(v, None); got = [fr.get(i) for i in order]; fr.close()
            for i, g in zip(order, got):
                ref = Frames(v, None); ref.cap.set(R.cv2.CAP_PROP_POS_FRAMES, i); ok, f = ref.cap.read(); ref.close()
                self.assertTrue(ok)
                self.assertTrue(np.array_equal(g, R.cv2.cvtColor(f, R.cv2.COLOR_BGR2RGB)), f'frame {i}')
            got[1][:] = 0
            self.assertFalse(np.array_equal(got[1], got[2]), 'a repeated frame is a copy')


if __name__ == '__main__':
    unittest.main()

"""The cut's video graph for long videos: a first cut keeps the whole video split at ~150 cut lines (an 11 min talk), and
ffmpeg could not parse a flat sum of that many select terms ("Cannot allocate memory") - so the cut never finished.

    .venv/Scripts/python -m unittest tests.test_cut -v
"""
import shutil, subprocess, sys, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import cut as C  # noqa: E402


class VideoGraphTest(unittest.TestCase):
    def test_pieces_that_touch_are_one_range(self):
        segs = [{'start': i * 4.0, 'end': i * 4.0 + 4.0} for i in range(150)]
        g = C.video_graph(C.build_timeline(segs, 30), 30)
        self.assertEqual(g.count('between('), 1)
        self.assertIn('between(n,0,17999)', g)

    @unittest.skipUnless(shutil.which('ffmpeg'), 'needs ffmpeg on PATH')
    def test_hundreds_of_separate_pieces_still_parse(self):
        segs = [{'start': i * 0.5, 'end': i * 0.5 + 0.3} for i in range(300)]
        g = C.video_graph(C.build_timeline(segs, 30), 30)
        r = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=32x32:d=150:r=30', '-filter_complex', g,
                            '-map', '[vout]', '-f', 'null', '-'], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr[-300:])


if __name__ == '__main__':
    unittest.main()

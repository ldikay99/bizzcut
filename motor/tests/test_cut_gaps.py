"""Gaps in the cut (edl.json `gap_before`: a lift or a plain trim in the editor leaves empty edit time): black frames and
silence there, and every piece lands on exactly the frames the editor lays it out on (studio/cut.build_timeline ==
web/src/model/edl.layoutEdl, half-up frame rounding).

    .venv/Scripts/python -m unittest tests.test_cut_gaps -v
"""
import shutil, subprocess, sys, tempfile, unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import audio_fx as AF  # noqa: E402
from studio import cut as C  # noqa: E402

SR = 48000


class TimelineGaps(unittest.TestCase):
    def test_gap_before_moves_the_piece_on_whole_frames(self):
        segs = C.edl_segments({'segments': [{'start': 0, 'end': 2}, {'start': 5, 'end': 8, 'gap_before': 1.5}, {'start': 9, 'end': 10}]}, 20)
        tl = C.build_timeline(segs, 30)
        self.assertEqual([(s['out_start'], s['out_end']) for s in tl['segments']], [(0, 2), (3.5, 6.5), (6.5, 7.5)])
        self.assertEqual(tl['duration'], 7.5)
        self.assertEqual(C.gaps_of(tl), [(2.0, 45)])

    def test_a_dropped_piece_keeps_its_gap(self):
        segs = C.edl_segments({'segments': [{'start': 0, 'end': 2}, {'start': 50, 'end': 60, 'gap_before': 1}, {'start': 3, 'end': 4}]}, 20)
        self.assertEqual(segs[1]['gap_before'], 1)

    def test_frames_round_half_up_like_the_editor(self):
        # 0.15 s * 30 and 287.65 s * 30 are .5 frames: Math.round in the editor goes up, so must the cut
        for t in (0.05, 0.15, 1.35, 287.65, 295.85, 72.05):
            self.assertEqual(C.frame_of(t, 30), int(np.floor(t * 30 + 0.5)))
        tl = C.build_timeline([{'start': 0.15, 'end': 1.0}], 30)
        self.assertEqual(tl['segments'][0]['frames'][0], int(np.floor(0.15 * 30 + 0.5)))

    def test_graph_without_gaps_is_unchanged(self):
        tl = C.build_timeline([{'start': 0, 'end': 2}, {'start': 5, 'end': 8}], 30)
        self.assertNotIn('drawbox', C.video_graph(tl, 30))


class AudioGaps(unittest.TestCase):
    def test_gap_is_silence_and_pieces_keep_their_sound(self):
        t = np.arange(12 * SR) / SR
        src = (0.5 * np.sin(2 * np.pi * 220 * t)).astype(np.float32)
        tl = C.build_timeline([{'start': 0, 'end': 2}, {'start': 5, 'end': 8, 'gap_before': 1.0}], 30)
        y = AF.join_pieces(src, tl['segments'], tl['duration'], 20)
        self.assertEqual(len(y), int(6 * SR))
        self.assertLess(np.abs(y[int(2.01 * SR):int(2.99 * SR)]).max(), 1e-6, 'sound in the gap')
        # after the gap: the source from 5 s, sample-exact
        a = int(3.2 * SR)
        self.assertLess(np.abs(y[a:a + 4800] - src[int(5.2 * SR):int(5.2 * SR) + 4800]).max(), 1e-5)
        self.assertLess(np.abs(y[int(1.0 * SR):int(1.0 * SR) + 4800] - src[SR:SR + 4800]).max(), 1e-5)


@unittest.skipUnless(shutil.which('ffmpeg'), 'needs ffmpeg on PATH')
class VideoGaps(unittest.TestCase):
    def frames(self, path):
        # the Y plane as stored (no range conversion)
        r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-'], capture_output=True, check=True)
        return np.frombuffer(r.stdout, np.uint8).reshape(-1, 384)[:, :256]

    def test_black_gap_and_exact_frames(self):
        d = Path(tempfile.mkdtemp())
        try:
            # every source frame has its own grey level (frame k -> 2k), so a frame shows which source frame it is
            src = d / 'src.mp4'
            subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=16x16:r=30:d=4', '-vf', "geq=lum='2*N':cb=128:cr=128",
                            '-c:v', 'libx264', '-qp', '0', '-pix_fmt', 'yuv420p', str(src)], check=True)
            for segs, label in (([{'start': 0.5, 'end': 1.0}, {'start': 2.0, 'end': 2.5, 'gap_before': 0.4}], 'source order'),
                                ([{'start': 2.0, 'end': 2.5}, {'start': 0.5, 'end': 1.0, 'gap_before': 0.2}, {'start': 1.0, 'end': 1.2}], 'reordered')):
                with self.subTest(label):
                    tl = C.build_timeline(segs, 30)
                    out = d / 'cut.mp4'
                    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(src), '-filter_complex', C.video_graph(tl, 30), '-map', '[vout]',
                                    '-c:v', 'libx264', '-qp', '0', '-r', '30', str(out)], check=True)
                    fr = self.frames(out)
                    self.assertEqual(len(fr), round(tl['duration'] * 30))
                    want = []
                    for s in tl['segments']:
                        want += [None] * round(s['gap_before'] * 30) + list(range(*s['frames']))
                    for i, w in enumerate(want):
                        m = float(fr[i].mean())
                        if w is None: self.assertLess(m, 20, f'frame {i} not black')  # black is Y 16
                        else: self.assertLess(abs(m - 2 * w), 3, f'frame {i} shows {m / 2:.0f}, want source frame {w}')
        finally:
            shutil.rmtree(d, ignore_errors=True)


if __name__ == '__main__':
    unittest.main()

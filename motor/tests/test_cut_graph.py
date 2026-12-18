import unittest

from studio.cut import build_timeline, edl_segments, video_graph


class CutGraph(unittest.TestCase):
    def test_back_to_back_pieces_are_one_range(self):
        # a long talk kept whole and split at its suggested cut lines: hundreds of touching pieces
        tl = {'segments': [{'frames': [i * 10, (i + 1) * 10]} for i in range(800)] + [{'frames': [9000, 9100]}]}
        g = video_graph(tl, 30)
        self.assertEqual(g.count('between('), 2)
        self.assertIn('between(n,0,7999)', g)

    def test_moved_pieces_keep_touching_neighbours_together(self):
        tl = {'segments': [{'frames': [i * 10, (i + 1) * 10]} for i in range(300)] + [{'frames': [0, 10]}]}
        g = video_graph(tl, 30)
        self.assertIn('split=2', g)
        self.assertIn('trim=start_frame=0:end_frame=3000', g)


    def test_pieces_keep_the_edit_order(self):
        # a piece moved to the front in the editor stays first in the cut (it used to be re-sorted by source time)
        edl = {'segments': [{'start': 20, 'end': 24}, {'start': 2, 'end': 5}, {'start': 9, 'end': 9}, {'start': 30, 'end': 99}]}
        segs = edl_segments(edl, 40.0)
        self.assertEqual([(s['start'], s['end']) for s in segs], [(20, 24), (2, 5), (30, 40.0)])
        tl = build_timeline(segs, 30)
        self.assertEqual([round(s['src_start']) for s in tl['segments']], [20, 2, 30])
        self.assertIn('split=3', video_graph(tl, 30))


if __name__ == '__main__':
    unittest.main()

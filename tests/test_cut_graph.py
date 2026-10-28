import unittest

from studio.cut import video_graph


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


if __name__ == '__main__':
    unittest.main()

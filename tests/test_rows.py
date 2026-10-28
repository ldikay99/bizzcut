"""Rows (docs/CONTRACT.md "Rows"): several rows per kind in plan.tracks, render order = group, then row order (a higher
row draws on top), then plan order; older plans without rows render exactly as before.

    .venv/Scripts/python -m unittest tests.test_rows -v
"""
import sys, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import effects_pro  # noqa: E402,F401  (registers every effect)


class _Render:
    """studio.render, imported on first use (it registers the optional effect packs, see test_stage_xf)"""
    def __getattr__(self, k):
        import importlib
        return getattr(importlib.import_module('studio.render'), k)


R = _Render()


def clip(i, track, fx='sticker', s=0.0, e=2.0, **kw):
    return {'id': i, 'track': track, 'fx': fx, 'start': s, 'end': e, **kw}


def ids(plan):
    return [d['id'] for d in R.load_plan(plan)]


class TestRows(unittest.TestCase):
    def test_row_kind(self):
        self.assertEqual(R.row_kind('overlay-2'), 'overlay')
        self.assertEqual(R.row_kind('video-3'), 'video')
        self.assertEqual(R.row_kind('text'), 'text')
        self.assertEqual(R.row_kind('voice'), 'voice')
        self.assertEqual(R.row_kind('overlay-0'), 'overlay-0')        # not a row id

    def test_old_plan_keeps_plan_order(self):
        # no rows declared: overlay / text / captions mix in plan order, camera first, transitions last (as before)
        plan = {'effects': [clip('t', 'text', 'text'), clip('o', 'overlay'), clip('f', 'transitions', 'flash', 0.9, 1.1),
                            clip('c', 'captions', 'captions'), clip('p', 'camera', 'slow-push'), clip('o2', 'overlay')]}
        self.assertEqual(ids(plan), ['p', 't', 'o', 'c', 'o2', 'f'])

    def test_higher_row_draws_on_top(self):
        plan = {'tracks': {'overlay-2': {'kind': 'overlay', 'name': 'Overlay 2', 'order': 1}},
                'effects': [clip('top', 'overlay-2'), clip('under', 'overlay'), clip('txt', 'text', 'text')]}
        # overlay and text share order 0 (plan order between them), Overlay 2 is above both
        self.assertEqual(ids(plan), ['under', 'txt', 'top'])
        # moved below: a negative order draws first
        plan['tracks']['overlay-2']['order'] = -1
        self.assertEqual(ids(plan), ['top', 'under', 'txt'])

    def test_reordered_group_is_strict(self):
        tracks = {'captions': {'order': 2}, 'overlay': {'order': 1}, 'text': {'order': 0}}
        plan = {'tracks': tracks, 'effects': [clip('o', 'overlay'), clip('c', 'captions', 'captions'), clip('t', 'text', 'text')]}
        self.assertEqual(ids(plan), ['t', 'o', 'c'])

    def test_groups_stay_in_their_place(self):
        # a video row (V2) draws over the camera / grade work and under every graphic, whatever its order
        plan = {'tracks': {'video-2': {'kind': 'video', 'order': 9}, 'grade-2': {'kind': 'grade', 'order': 3}},
                'effects': [clip('o', 'overlay'), clip('g2', 'grade-2', 'adjust'), clip('g', 'grade', 'adjust'),
                            clip('cam', 'camera-2', 'slow-push'), clip('f', 'transitions', 'flash', 0.9, 1.1)]}
        self.assertEqual(ids(plan), ['cam', 'g', 'g2', 'o', 'f'])

    def test_overlapping_clips_on_rows_all_render(self):
        plan = {'tracks': {'camera-2': {'kind': 'camera', 'order': 1}, 'captions-2': {'kind': 'captions', 'order': 1}},
                'effects': [clip('a', 'camera', 'slow-push'), clip('b', 'camera-2', 'lean-in'),
                            clip('c1', 'captions', 'captions'), clip('c2', 'captions-2', 'captions', y='0.2')]}
        self.assertEqual(sorted(ids(plan)), ['a', 'b', 'c1', 'c2'])

    def test_row_switches(self):
        tracks = {'overlay-2': {'kind': 'overlay', 'order': 1, 'hidden': True}, 'text-2': {'kind': 'text', 'mute': True}}
        plan = {'tracks': tracks, 'effects': [clip('a', 'overlay-2'), clip('b', 'text-2', 'text'), clip('c', 'overlay')]}
        self.assertEqual(ids(plan), ['c'])
        tracks['overlay-2'] = {'kind': 'overlay', 'solo': True}
        self.assertEqual(ids(plan), ['a'])

    def test_list_form(self):
        # rows written as a list are the same as the map
        plan = {'tracks': [{'id': 'overlay-2', 'kind': 'overlay', 'order': 1}, {'id': 'text', 'hidden': True}],
                'effects': [clip('top', 'overlay-2'), clip('under', 'overlay'), clip('t', 'text', 'text')]}
        self.assertEqual(ids(plan), ['under', 'top'])
        self.assertEqual(R.plan_meta(plan)['tracks']['text'], {'id': 'text', 'hidden': True})


if __name__ == '__main__':
    unittest.main()

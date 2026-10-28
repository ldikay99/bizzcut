"""Effect preview loops (studio.thumbs): entry layout, preset rules, and a small real run (generated sample, two loops,
incremental second run).

    .venv/Scripts/python -m unittest tests.test_thumbs -v
"""
import json, shutil, sys, tempfile, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import thumbs as T  # noqa: E402
from studio.common import probe  # noqa: E402

CAT, BY = {}, {}


class Entries(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # built here, not at import: building registers the optional effect packs for the whole test process
        if not CAT:
            from studio.catalog import build
            CAT.update(build()); BY.update({s['name']: s for s in CAT['effects']})

    def test_default_set_is_every_effect(self):
        keys = [k for k, _, _ in T.entries(CAT)]
        self.assertEqual(sorted(keys), sorted(BY))
        with_presets = T.entries(CAT, all_presets=True)
        self.assertEqual(len(with_presets), len(BY) + sum(len(s.get('presets') or []) for s in CAT['effects']))

    def test_keys_keep_order_and_drop_unknown(self):
        p = BY['film-burn']['presets'][0]['id']
        got = [k for k, _, _ in T.entries(CAT, [f'film-burn__{p}', 'orbit', 'nope', 'orbit__nope', 'orbit'])]
        self.assertEqual(got, [f'film-burn__{p}', 'orbit'])

    def test_transition_loop_is_centred_on_the_sample_cut(self):
        clip, a, b = T.entry_clip(BY['whip'], None, Path('s'))
        self.assertAlmostEqual(float(clip['at']), T.T_CUT)
        self.assertAlmostEqual((clip['start'] + clip['end']) / 2, T.T_CUT, places=3)
        self.assertLess(a / T.FPS, clip['start']); self.assertGreater(b / T.FPS, clip['end'])
        self.assertLessEqual(b / T.FPS, T.SAMPLE_DUR)

    def test_overlays_fit_shot_a_and_get_their_content(self):
        for name in ('orbit', 'captions', 'progress-bar', 'glitch'):
            clip, a, b = T.entry_clip(BY[name], None, Path('s'))
            self.assertEqual(a, 0); self.assertLessEqual(b / T.FPS, T.T_CUT + 1e-6, name)
            self.assertTrue(1.2 <= clip['end'] - clip['start'] <= 2.0, name)
        self.assertTrue(T.entry_clip(BY['orbit'], None, Path('s'))[0]['images'].endswith('cards'))
        self.assertTrue(T.entry_clip(BY['captions'], None, Path('s'))[0]['words'].endswith('words.json'))

    def test_presets_never_set_content(self):
        spec = {'name': 'x', 'params': [{'key': 'text', 'type': 'text', 'default': 'Hi'}, {'key': 'color', 'type': 'color', 'default': '#fff'},
                                        {'key': 'anim', 'type': 'enum', 'default': 'pop'}]}
        clip = T._apply_preset({'fx': 'x', 'text': 'Hi', 'color': '#fff', 'anim': 'pop'}, spec,
                               {'params': {'text': 'Changed', 'color': '#f00', 'anim': None, 'start': 9}})
        self.assertEqual(clip, {'fx': 'x', 'text': 'Hi', 'color': '#f00'})


class Run(unittest.TestCase):
    def test_generated_sample_two_loops_then_incremental(self):
        out = Path(tempfile.mkdtemp(prefix='rs_thumbs_test_'))
        try:
            quiet = lambda *a, **k: None
            idx = T.generate(out, 'synthetic', ['vignette', 'whip'], workers=1, log=quiet)
            self.assertEqual(sorted(idx['entries']), ['vignette', 'whip'])
            sub = out / idx['dir']
            for e in idx['entries'].values():
                info = probe(str(sub / e['file']))
                self.assertEqual((info['w'], info['h']), (T.W, T.H)); self.assertFalse(info['has_audio'])
                self.assertAlmostEqual(info['fps'], T.FPS, places=2)
            saved = json.loads((sub / 'index.json').read_text())
            self.assertEqual(saved['entries'], idx['entries'])
            mtime = (sub / 'whip.mp4').stat().st_mtime_ns
            T.generate(out, 'synthetic', ['vignette', 'whip'], workers=1, log=quiet)      # nothing changed: nothing rendered
            self.assertEqual((sub / 'whip.mp4').stat().st_mtime_ns, mtime)
            self.assertEqual(json.loads((out / 'sample' / 'sample.json').read_text())['kind'], 'synthetic')
        finally:
            shutil.rmtree(out, ignore_errors=True)


if __name__ == '__main__':
    unittest.main()

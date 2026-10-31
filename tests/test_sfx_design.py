"""Frame-exact sound design of an edit (studio/sound/sfx_*.py), the user's library packs and the CC0 interface set:
moments read from the plan, what is covered is never doubled, frame-grid timing with the right lead, density and
the hook, quieter under speech, source order (library -> bank -> interface set), the measured sync (within one
frame), library import / index / search and its isolation, and the interface set's licence record.

    .venv/bin/python -m pytest -q tests/test_sfx_design.py
"""
import json, sys, tempfile, unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from studio.sound import bank as B, engine as E, packs as P, sfx_library as L, sfx_moments as M, sfx_place as SP, uiset  # noqa: E402
from studio.sound.presets import canonical  # noqa: E402
from studio.sound.sfx_verify import verify  # noqa: E402

SR = 48000
FPS = 30.0

PLAN = {'version': 2, 'sfx': True, 'effects': [
    {'id': 'c1', 'fx': 'text', 'start': 0.5, 'end': 2.5, 'text': 'Hello'},
    {'id': 'c2', 'fx': 'zoom-in', 'start': 3.6, 'end': 4.4, 'at': 4.0},
    {'id': 'c3', 'fx': 'light-leak', 'start': 7.7, 'end': 8.3, 'at': 8.0},
    {'id': 'c4', 'fx': 'counter', 'start': 9.01, 'end': 11.0},
    {'id': 'c5', 'fx': 'lower-third', 'start': 13.0, 'end': 16.0, 'text': 'Name', 'sfx': 'off'},
    {'id': 'c6', 'fx': 'tap', 'start': 18.0, 'end': 19.5, 'at': 18.6},
    {'id': 'c7', 'fx': 'refs', 'start': 21.0, 'end': 24.0, 'labels': 'a|b'},
    {'id': 'c8', 'fx': 'captions', 'start': 0, 'end': 30},
    {'id': 'c9', 'fx': 'media', 'start': 26.0, 'end': 28.0, 'src': 'assets/b.mp4'}]}
CUTS = [4.0, 6.2, 8.0, 12.1, 17.0, 25.5]


def words(gaps=((5.0, 6.0), (12.5, 13.5), (25.8, 26.6))):
    out, t = [], 0.3
    while t < 29.5:
        if not any(a <= t < b for a, b in gaps): out.append({'w': 'x', 's': round(t, 3), 'e': round(t + 0.3, 3)})
        t += 0.38
    return out


def sound(path, kind):
    t = np.arange(int({'click': 0.05, 'whoosh': 0.6, 'hit': 1.0, 'riser': 1.6, 'tone': 0.4}[kind] * SR)) / SR
    r = np.random.default_rng(len(str(path)))
    if kind == 'click': y = r.standard_normal(len(t)) * np.exp(-t / 0.004)
    elif kind == 'whoosh': y = r.standard_normal(len(t)) * np.sin(np.pi * t / t[-1]) ** 2
    elif kind == 'hit': y = np.sin(2 * np.pi * 55 * t) * np.exp(-t / 0.25) + 0.3 * r.standard_normal(len(t)) * np.exp(-t / 0.02)
    elif kind == 'riser': y = r.standard_normal(len(t)) * (t / t[-1]) ** 3
    else: y = np.sin(2 * np.pi * 880 * t) * np.exp(-t / 0.1)
    B.write_wav16(path, (0.5 * y / np.abs(y).max()).astype(np.float32))
    return path


class MomentsTest(unittest.TestCase):
    def test_moments_from_the_plan(self):
        ms, s = M.moments(PLAN, FPS, 30.0, CUTS, words())
        kinds = {(m['kind'], m.get('clip')) for m in ms}
        self.assertIn(('transition', 'c2'), kinds); self.assertIn(('transition', 'c3'), kinds)
        self.assertIn(('beat', 'c6'), kinds); self.assertIn(('media_in', 'c9'), kinds)
        self.assertFalse(any(m.get('clip') == 'c8' for m in ms), 'captions never want a sound')
        jc = [m['t'] for m in ms if m['kind'] == 'jump_cut']
        self.assertNotIn(4.0, jc); self.assertNotIn(8.0, jc, 'a cut with a transition is the transition')
        by = {(m['kind'], m.get('clip')): m for m in ms}
        self.assertEqual(by[('transition', 'c2')]['covered'], 'auto', 'zoom-in has its own sound')
        self.assertIsNone(by[('transition', 'c3')]['covered'])
        self.assertEqual(by[('graphic_in', 'c4')]['frame'], 270)
        self.assertEqual(by[('text_in', 'c5')].get('silent'), 'the clip has sfx: off')
        self.assertGreater(s['speech_pct'], 50)


class PlaceTest(unittest.TestCase):
    def test_placement_rules(self):
        cues, rep = SP.place(PLAN, FPS, 30.0, CUTS, words())
        by = {c['clip']: c for c in cues}
        self.assertNotIn('c2', by, 'covered moments are not doubled')
        self.assertNotIn('c5', by, 'sfx: off is respected')
        self.assertEqual(by['c3']['event'], 'transition_flash')
        # frame grid: the counter starts at 9.01 s, its sound lands on frame 270
        self.assertEqual(by['c4']['frame'], 270); self.assertAlmostEqual(by['c4']['t'], 9.0, places=3)
        self.assertTrue(all(c['by'] == 'sfx' for c in cues))
        self.assertFalse(any(abs(c['t'] - j) < 0.05 for c in cues for j in (6.2, 12.1, 17.0)), 'jump cuts stay silent')
        self.assertLessEqual(rep['first_sound_s'], 2.0, 'the hook has a sound')
        # under speech the sound is quieter than the rule's level
        self.assertLess(by['c1']['gain_db'], -3)
        self.assertEqual(rep['sources']['bank'], len(cues))

    def test_lead_and_density(self):
        m = {'kind': 'beat', 'move': 0}
        self.assertAlmostEqual(SP.lead_s('tap', m, FPS), -0.012)
        self.assertAlmostEqual(SP.lead_s('transition_whoosh', {'kind': 'transition'}, FPS), 0.02)
        self.assertGreater(SP.lead_s('swish', {'kind': 'graphic_in', 'move': 0.5}, FPS), 0.03)
        busy = {'effects': [{'id': f'p{i}', 'fx': 'sticker', 'start': 0.3 + i * 0.6, 'end': 0.6 + i * 0.6} for i in range(16)]}
        cues, rep = SP.place(busy, FPS, 12.0, [], [], density='minimal')
        self.assertLessEqual(max(sum(1 for c in cues if a <= c['t'] < a + 10) for a in np.arange(0, 3, 0.1)), 4 + 1)
        cues2, _ = SP.place(busy, FPS, 12.0, [], [], density='rich')
        self.assertGreater(len(cues2), len(cues))
        ts = sorted(c['t'] for c in cues2)
        self.assertTrue(all(b - a >= SP.MIN_GAP - 1e-6 for a, b in zip(ts, ts[1:])))

    def test_merge_replaces_only_its_own(self):
        old = [{'t': 1, 'sound': 'shutter'}, {'t': 2, 'event': 'pop', 'by': 'sfx'}]
        new = SP.merge(old, [{'t': 3, 'event': 'tick', 'by': 'sfx'}])
        self.assertEqual([s['t'] for s in new], [1, 3])

    def test_interface_set_source(self):
        cues, rep = SP.place(PLAN, FPS, 30.0, CUTS, words(), ui_source='set', family='glass')
        ui = [c for c in cues if c['src'] == 'ui-set']
        self.assertTrue(ui and all(c['event'].startswith('ui:glass/') for c in ui))

    def test_measured_sync_within_one_frame(self):
        cues, _ = SP.place(PLAN, FPS, 30.0, CUTS, words(), density='rich')
        plan = json.loads(json.dumps(PLAN)); plan['audio'] = {'sounds': cues}
        r = verify(plan, 30.0, FPS, words=words())
        self.assertGreater(r['sync']['judged'], 3)
        self.assertEqual(r['sync']['within_one_frame_pct'], 100.0, r['sync'])
        self.assertLessEqual(r['peaks']['true_peak_dbtp'], -1.0)
        self.assertLessEqual(r['sync']['max_engine_ms'], 1.0)


class InterfaceSetTest(unittest.TestCase):
    def test_licence_record_and_files(self):
        v = uiset.verify()
        self.assertTrue(v['ok'], v); self.assertEqual(v['files'], 12 * 72); self.assertEqual(v['licence'], 'CC0-1.0')

    def test_events_resolve_and_mix(self):
        self.assertEqual(canonical('UI:Glass/Toggle_On'), 'ui:glass/toggle-on')
        self.assertIsNone(canonical('ui:nope/press')); self.assertIsNone(canonical('ui:glass/nope'))
        st, rep = E.mix([{'t': 0.5, 'event': 'ui:glass/success'}, {'t': 1.2, 'event': 'ui:press'}], 2.0)
        self.assertEqual(rep['sounds'], 2); self.assertEqual(rep['unknown'], [])
        self.assertGreater(float(np.abs(st).max()), 0.01)
        self.assertEqual(rep['placed'][0]['type'], 'success')
        self.assertEqual(len(uiset.listing()['families']), 12)


class LibraryTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); d = Path(self.tmp.name)
        self.a, self.b = d / 'a.studio', d / 'b.studio'; self.a.mkdir(); self.b.mkdir()
        src = d / 'src'; src.mkdir()
        self.files = [sound(src / 'Mouse Click 01.wav', 'click'), sound(src / 'Big Impact.wav', 'hit'), sound(src / 'whoosh_fast.wav', 'whoosh'),
                      sound(src / 'Tension Riser.wav', 'riser'), sound(src / 'thing_42.wav', 'tone')]
        (src / 'broken.wav').write_bytes(b'not audio')
        self.r = L.import_files(self.a, 'mine', [str(f) for f in self.files] + [str(src / 'broken.wav')], log=lambda *x: None)

    def tearDown(self): self.tmp.cleanup()

    def test_import_index_and_search(self):
        r = self.r
        self.assertEqual(len(r['added']), 5); self.assertEqual(len(r['failed']), 1)
        roles = {x['name']: x['role'] for x in r['added']}
        self.assertEqual(roles['mouse_click_01'], 'click'); self.assertEqual(roles['big_impact'], 'hit')
        self.assertEqual(roles['whoosh_fast'], 'whoosh'); self.assertEqual(roles['tension_riser'], 'riser')
        idx = L.read_index(P.pack_root(self.a) / 'mine')['sounds']
        self.assertIn('anchor_ms', idx['big_impact']); self.assertIn('source_lufs', idx['big_impact'])
        self.assertLess(idx['mouse_click_01']['duration'], 0.1)
        hits = L.search(self.a, 'mine', 'deep impact')['results']
        self.assertEqual(hits[0]['name'], 'big_impact'); self.assertTrue(hits[0]['why'])
        self.assertEqual(L.search(self.a, 'mine', '', role='riser')['results'][0]['name'], 'tension_riser')
        self.assertEqual(L.search(self.a, 'mine', 'nothing-like-this')['results'], [])
        # re-import of the same files replaces, never duplicates
        again = L.import_files(self.a, 'mine', [str(self.files[0])], log=lambda *x: None)
        self.assertEqual(again['summary']['sounds'], 5)

    def test_placement_prefers_the_library_and_the_engine_plays_it(self):
        cues, rep = SP.place(PLAN, FPS, 30.0, CUTS, words(), density='rich', project=self.a, pack='mine')
        lib = [c for c in cues if c['src'] == 'library']
        self.assertTrue(lib, rep['decisions'])
        self.assertTrue(all(c['event'].startswith('pack:') for c in lib))
        pack = P.load(self.a, 'mine')
        st, mix = E.mix(lib, 30.0, pack=pack)
        self.assertEqual(mix['unknown'], []); self.assertEqual(mix['sounds'], len(lib))
        self.assertEqual({p['type'] for p in mix['placed'] if 'whoosh' in p['file']}, {'whoosh'})

    def test_isolation_between_projects(self):
        with self.assertRaises(P.PackError): L.search(self.b, 'mine', 'click')
        self.assertIsNone(P.load(self.b, 'mine'))
        cues, rep = SP.place(PLAN, FPS, 30.0, CUTS, words(), project=self.b, pack='mine')
        self.assertEqual(rep['sources']['library'], 0)
        st, mix = E.mix([{'t': 1, 'event': 'pack:mouse_click_01'}], 2.0, pack=P.load(self.b, 'mine'))
        self.assertEqual(mix['sounds'], 0)


if __name__ == '__main__':
    unittest.main()

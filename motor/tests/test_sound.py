"""Sound bank and engine (studio/sound): the bank regenerates byte for byte, every preset points at real files, the
thinning rules, the quality checks, event mixing (sync within one frame, the true-peak ceiling), scene sounds on a
media clip, the effects using the bank, private sound packs (override order, isolation, removal) and vetoes.

    .venv/bin/python -m pytest -q tests/test_sound.py
"""
import json, re, shutil, subprocess, sys, tempfile, unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from studio import sfx as SFX  # noqa: E402
from studio.sound import bank as B, dsp, engine as E, packs as P, quality as Q  # noqa: E402
from studio.sound.presets import ALIASES, EVENTS, PRESETS, PROFILE, THINNING, vocabulary  # noqa: E402

SR = 48000
FRAME = 1 / 30


def tone_file(path, f=660.0, dur=0.3):
    t = np.arange(int(dur * SR)) / SR
    y = (0.5 * np.sin(2 * np.pi * f * t) * np.exp(-t / 0.06)).astype(np.float32)
    B.write_wav16(path, y)
    return path


class BankTest(unittest.TestCase):
    def test_regeneration_is_deterministic(self):
        kinds = ['click', 'pop', 'notify', 'whoosh', 'key', 'typing']
        with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
            B.build(a, kinds, log=lambda *x: None); B.build(b, kinds, log=lambda *x: None)
            self.assertEqual(B.digest(a), B.digest(b))
            # and the committed bank is what the code makes (within 2 LSB, should a numpy build round differently)
            for name in B.digest(a):
                x, y = B.read_wav(Path(a) / name), B.read_wav(B.BANK / name)
                self.assertEqual(len(x), len(y), name)
                self.assertLessEqual(float(np.abs(x - y).max()) * 32768, 2.0, name)

    def test_presets_reference_existing_files(self):
        origin = json.loads((B.BANK / 'ORIGIN.json').read_text())
        self.assertEqual(set(B.RECIPE), set(PROFILE))
        for kind in PROFILE:
            self.assertTrue(B.options(kind), f'no bank file for {kind}')
            self.assertEqual(len([k for k in origin if k.rsplit('_', 1)[0] == kind]), B.variations(kind))
        for ev, p in PRESETS.items():
            if p is None: continue
            for kind, _ in (p if isinstance(p, list) else [p]):
                self.assertIn(kind, PROFILE, ev)
        for a, ev in ALIASES.items(): self.assertIn(ev, EVENTS, a)
        # every file on disk is in ORIGIN and the other way round; no file from a commercial library: synth or cc0 only
        self.assertEqual({p.stem for p in B.BANK.glob('*.wav')}, set(origin))
        for k, o in origin.items(): self.assertTrue(o.startswith('synth:') or o.startswith('cc0:'), k)
        lic = json.loads((B.CC0 / 'LICENCES.json').read_text())
        for f in B.CC0.glob('*.flac'): self.assertEqual(lic[f.name]['licence'], 'cc0', f.name)

    def test_vocabulary_matches_events_json_and_recipes(self):
        self.assertEqual(json.loads((ROOT / 'studio' / 'sound' / 'events.json').read_text()), json.loads(json.dumps(vocabulary())))
        readme = ROOT / 'knowledge' / 'recipes' / 'README.md'
        if readme.exists():
            sec = readme.read_text(encoding='utf-8').split('### Sound events', 1)[1].split('\n\n', 2)[1]
            names = set(re.findall(r'`([a-z_]+)`', ''.join(l.split('|')[1] for l in sec.splitlines() if l.startswith('| `'))))
            self.assertTrue(names)
            self.assertEqual(sorted(n for n in names if n not in EVENTS), [])

    def test_quality_of_every_bank_sound(self):
        r = Q.check_bank()
        self.assertEqual([(x['name'], x['problems']) for x in r['rows'] if x['problems']], [])
        self.assertEqual(r['failed'], 0)
        for x in r['rows']:
            self.assertLessEqual(x['true_peak_db'], -3.0 + 0.6, x['name'])         # levelled: peak <= -3 dBFS (+ inter-sample)
        self.assertLess(Q.resample_test(), -60)

    def test_quality_checks_catch_problems(self):
        t = np.arange(int(0.3 * SR)) / SR
        hit = (np.sin(2 * np.pi * 2000 * t) * np.exp(-t / 0.008)).astype(np.float32) * 0.3
        echo = hit.copy(); d = int(0.08 * SR); echo[d:] += hit[:-d] * 0.6
        self.assertTrue(any('echoes' in p or 'sounds' in p for p in Q.check_sound('x_1', echo, 'tick')['problems']))   # (a click is its press + release)
        two = hit.copy(); d = int(0.15 * SR); two[d:] += hit[:-d]
        self.assertTrue(any('sounds' in p for p in Q.check_sound('x_1', two, 'tick')['problems']))
        low = (np.sin(2 * np.pi * 90 * t) * np.exp(-t / 0.05)).astype(np.float32) * 0.3
        self.assertTrue(any('lows' in p for p in Q.check_sound('x_1', low, 'click')['problems']))
        cut = hit.copy(); cut[-1] = 0.2
        self.assertTrue(any('fade' in p for p in Q.check_sound('x_1', cut, 'click')['problems']))
        hot = np.zeros((SR * 4, 2), np.float32); hot[SR:SR + 100] = 0.99
        self.assertTrue(Q.check_mix(hot)['problems'])

    def test_veto_and_unveto(self):
        with tempfile.TemporaryDirectory() as d:
            for f in list(B.BANK.glob('pop_*.wav')) + [B.BANK / 'ORIGIN.json']: shutil.copy(f, d)
            n = len(B.options('pop', d))
            self.assertEqual(B.veto(['pop_3'], folder=d, log=lambda *x: None), ['pop_3'])
            self.assertNotIn('pop_3', B.options('pop', d)); self.assertEqual(len(B.options('pop', d)), n - 1)
            self.assertIn('pop_3', B.vetoed(d))
            # a vetoed variation never plays
            st, rep = E.mix([{'t': 0.2 + 0.3 * i, 'event': 'pop'} for i in range(12)], 4.0, folder=d)
            self.assertNotIn('pop_3', {s['file'] for s in rep['placed']})
            # the last variation of a type cannot be vetoed
            B.veto([f'pop_{k}' for k in range(1, n + 1)], folder=d, log=lambda *x: None)
            self.assertEqual(len(B.options('pop', d)), 1)
            B.veto(['pop_3'], undo=True, folder=d, log=lambda *x: None)
            self.assertIn('pop_3', B.options('pop', d))


class ThinningTest(unittest.TestCase):
    def snd(self, t, kind, **kw):
        return {'t': t, 'type': kind, 'event': kind, 'db': 0.0, 'pan': 0.0, **kw}

    def test_spacing_drops_the_later_one(self):
        out, rep = E.thin([self.snd(1.0, 'pop'), self.snd(1.03, 'pop'), self.snd(1.2, 'pop')])
        self.assertEqual([s['t'] for s in out], [1.0, 1.2]); self.assertIn('spacing', [r for r, _ in rep])

    def test_fatigue_one_db_per_repeat_up_to_four(self):
        out, _ = E.thin([self.snd(0.1 * i, 'tick') for i in range(8)])
        self.assertEqual([round(s['db'], 1) for s in out], [0, -1, -2, -3, -4, -4, -4, -4])

    def test_series_are_kept_whole(self):
        out, _ = E.thin([self.snd(0.03 * i, 'tick', serie=True) for i in range(8)])
        self.assertEqual(len(out), 8); self.assertTrue(all(s['db'] == 0 for s in out))

    def test_masking_and_movement_clash(self):
        out, rep = E.thin([self.snd(1.0, 'click'), self.snd(1.05, 'tick'), self.snd(1.1, 'whoosh')])
        kinds = {s['type']: s for s in out}
        self.assertNotIn('whoosh', kinds)                                    # a flick next to a more important event goes
        self.assertEqual(kinds['tick']['db'], -THINNING['mask_db'])          # a lower priority one close by loses 6 dB

    def test_density_at_most_three_per_300ms(self):
        evs = [self.snd(1.0, 'click'), self.snd(1.05, 'pop'), self.snd(1.1, 'card'), self.snd(1.15, 'paper'), self.snd(1.2, 'scan')]
        out, _ = E.thin(evs)
        for s in out: self.assertLessEqual(sum(s['t'] <= o['t'] < s['t'] + 0.3 for o in out), 3)
        self.assertIn('click', {s['type'] for s in out})                     # the lowest priority goes first

    def test_typing_runs_join(self):
        out, _ = E.thin([self.snd(1.0, 'typing', dur=0.5), self.snd(1.55, 'typing', dur=0.5), self.snd(3.0, 'typing', dur=0.5)])
        self.assertEqual([(s['t'], round(s['dur'], 2)) for s in out], [(1.0, 1.05), (3.0, 0.5)])

    def test_resolve_silences_gestures_aliases(self):
        out, silent, unknown = E.resolve([{'t': 1, 'event': 'hover'}, {'t': 2, 'event': 'double_click'}, {'t': 3, 'event': 'notification'},
                                          {'t': 4, 'event': 'nope'}, {'t': 5, 'event': 'page-turn'}])
        self.assertEqual(len(silent), 1); self.assertEqual(len(unknown), 1)
        self.assertEqual([(s['t'], s['type']) for s in out], [(2, 'click'), (2.2, 'click'), (3, 'notify'), (5, 'paper')])
        self.assertTrue(out[0]['serie'] and out[1]['serie'])


class MixTest(unittest.TestCase):
    def test_every_event_lands_within_a_frame(self):
        cues, t = [], 0.6
        for ev, (_, p) in EVENTS.items():
            if p is None or isinstance(p, list) or ev == 'typing': continue
            cues.append({'t': round(t, 3), 'event': ev}); t += 2.2 if p[0] in B.LONG else 0.9
        st, rep = E.mix(cues, t + 1.5)
        q = Q.check_mix(st, rep['placed'])
        self.assertEqual(rep['thinning'], [])
        self.assertEqual(q['sync_in_frame_pct'], 100.0)
        self.assertLess(q['sync_median_ms'], 2.0)                            # hits land on their sample; a riser's
        self.assertLess(q['sync_max_ms'], FRAME * 1000)                      # swell measures ~20 ms off on an 80 ms window
        for s in rep['placed']:                                               # the anchor sample is the event sample
            self.assertLess(abs(s['peak_at'] - s['t']), 1.5 / SR + 1e-9, s['type'])

    def test_ceiling_respected_when_sounds_pile_up(self):
        cues = [{'t': 0.5 + 0.02 * i, 'event': e, 'gain_db': 6, 'serie': True} for i, e in enumerate(['impact', 'stamp', 'click', 'tap', 'pop', 'sub_drop'] * 3)]
        st, rep = E.mix(cues, 3.0)
        self.assertLessEqual(dsp.true_peak_db(st), -1.5 + 0.1)
        self.assertTrue(rep['limited'])

    def test_fixed_gain_and_under_the_voice(self):
        cues = [{'t': 0.4 + 0.35 * i, 'event': e} for i, e in enumerate(['message_in', 'pop', 'tick', 'message_out', 'card_land', 'success', 'notify', 'tap'] * 2)]
        a, _ = E.mix(cues, 7.0); b, _ = E.mix(cues[:8], 7.0)
        self.assertLessEqual(Q.check_mix(a)['short_term_max'], Q.SHORT_TERM_MAX)
        n = int(2.9 * SR)                                                     # the same first events at the same level
        self.assertLess(float(np.abs(a[:n] - b[:n]).max()), 1e-4)

    def test_deterministic(self):
        cues = [{'t': 0.3 * i, 'event': 'pop'} for i in range(1, 10)]
        a, _ = E.mix(cues, 4.0); b, _ = E.mix(cues, 4.0)
        self.assertTrue(np.array_equal(a, b))


class EngineIntegrationTest(unittest.TestCase):
    def test_scene_sounds_follow_the_clip(self):
        e = {'fx': 'media', 'start': 10.0, 'end': 13.0, 'in': 1.0, 'speed': 2.0,
             'scene_sounds': json.dumps([{'t': 0.5, 'event': 'pop'}, {'t': 2.0, 'event': 'tick', 'gain_db': -3}, {'t': 3.0, 'event': 'typing', 'dur': 1.0},
                                         {'t': 8.0, 'event': 'success'}])}
        ev = SFX.scene_events(e)
        self.assertEqual([(t, k['event'], g) for t, _, k, g in ev], [(10.5, 'tick', -3.0), (11.0, 'typing', 0.0)])
        self.assertEqual(ev[1][2]['dur'], 0.5)
        # through events(): sfx off silences, sfx_gain applies, the list form works too
        plan = [dict(e, scene_sounds=[{'t': 1.5, 'event': 'pop'}], sfx_gain=-4)]
        self.assertEqual(SFX.events(plan), [(10.25, 'bank', {'event': 'pop'}, -4.0)])
        self.assertEqual(SFX.events([dict(plan[0], sfx='off')]), [])

    def test_render_track_mixes_bank_events_on_time(self):
        with tempfile.TemporaryDirectory() as d:
            ev = SFX.placed([{'t': 1.0, 'event': 'click'}, {'t': 2.5, 'event': 'message_in', 'gain_db': -2}])
            SFX.render_track(ev, 4.0, Path(d) / 'fx.wav')
            x = B.read_audio(Path(d) / 'fx.wav')
            for t in (1.0, 2.5):
                a = int((t - 0.04) * SR); i = a + B.anchor(x[a:a + int(0.08 * SR)])
                self.assertLess(abs(i / SR - t), 0.002)
            self.assertLess(float(np.abs(x[:int(0.9 * SR)]).max()), 1e-3)

    def test_effects_can_use_the_bank(self):
        ev = SFX.events([{'fx': 'todo', 'start': 1, 'end': 3, 'ticks': '1.5|2.0'}, {'fx': 'blur-dissolve', 'start': 4, 'end': 4.6}])
        synth, cues = SFX.bank_events(ev, bank=True)
        self.assertEqual(synth, [])                                           # pop, tick, whoosh all have a bank sound
        self.assertEqual([c['event'] for c in cues], ['pop', 'tick', 'tick', 'whoosh'])
        self.assertAlmostEqual(cues[-1]['t'], 4.3, 3)                          # the whoosh's key moment (the cut), not its start
        synth, cues = SFX.bank_events(ev, bank=False)
        self.assertEqual((len(synth), cues), (4, []))
        with tempfile.TemporaryDirectory() as d:
            SFX.render_track(ev, 6.0, Path(d) / 'a.wav', bank=True); SFX.render_track(ev, 6.0, Path(d) / 'b.wav')
            self.assertFalse(np.array_equal(B.read_audio(Path(d) / 'a.wav'), B.read_audio(Path(d) / 'b.wav')))


class PackTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix='rs_pack_test_'))
        self.a, self.b = self.tmp / 'a.studio', self.tmp / 'b.studio'; self.a.mkdir(); self.b.mkdir()
        self.src = tone_file(self.tmp / 'my tone.wav')

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_add_list_assign_remove(self):
        r = P.add(self.a, 'mine', self.src, event='message_in')
        self.assertEqual(r['sound']['name'], 'my_tone'); self.assertEqual(r['sound']['event'], 'message_in')
        self.assertTrue((self.a / 'sounds' / 'mine' / 'my_tone.wav').exists()); self.assertTrue(self.src.exists())
        self.assertEqual(P.listing(self.a)['packs'][0]['sounds'][0]['event'], 'message_in')
        P.assign(self.a, 'mine', 'my_tone', 'pop')
        self.assertEqual(P.listing(self.a)['packs'][0]['sounds'][0]['event'], 'pop')
        for bad in (lambda: P.assign(self.a, 'mine', 'my_tone', 'nope'), lambda: P.add(self.a, '../x', self.src),
                    lambda: P.add(self.a, 'mine', self.src, name='a/b'), lambda: P.assign(self.a, 'mine', 'other', 'pop')):
            self.assertRaises(P.PackError, bad)
        P.remove(self.a, 'mine', 'my_tone'); self.assertEqual(P.listing(self.a)['packs'][0]['sounds'], [])
        P.remove(self.a, 'mine'); self.assertEqual(P.listing(self.a)['packs'], [])
        self.assertIsNone(P.load(self.a, 'mine'))

    def test_isolation_between_projects(self):
        P.add(self.a, 'mine', self.src, event='pop')
        self.assertEqual(P.listing(self.b)['packs'], [])
        self.assertIsNone(P.load(self.b, 'mine'))
        self.assertIsNone(P.load(self.a, '../a.studio/sounds/mine'))
        self.assertRaises(P.PackError, P.remove, self.b, 'mine')
        # a render of project B never reads A's pack
        from studio.render import sfx_options
        kw = sfx_options({'sound_pack': 'mine'}, self.b / 'cut.mp4', lambda k: {})
        self.assertIsNone(kw['pack'])
        kw = sfx_options({'sound_pack': 'mine'}, self.a / 'cut.mp4', lambda k: {})
        self.assertIsNotNone(kw['pack'])

    def test_override_order(self):
        P.add(self.a, 'mine', self.src, name='bubbly', event='message_in')   # covers the event
        P.add(self.a, 'mine', self.src, name='popper', event='pop')          # covers the bank type 'pop' (and the event)
        P.add(self.a, 'mine', self.src, name='free')                         # a free sound: event pack:free
        pack = P.load(self.a, 'mine')
        cues = [{'t': 0.5, 'event': 'message_in'}, {'t': 1.0, 'event': 'pop'}, {'t': 1.5, 'event': 'tick'}, {'t': 2.0, 'event': 'pack:free'}]
        st, rep = E.mix(cues, 3.0, pack=pack)
        files = [s['file'] for s in rep['placed']]
        self.assertEqual([files[0], files[1], files[3]], ['bubbly.wav', 'popper.wav', 'free.wav'])
        self.assertTrue(files[2].startswith('tick_'))                        # not covered: the bank plays
        st2, rep2 = E.mix(cues, 3.0)                                          # without the pack: the bank
        self.assertTrue(rep2['placed'][0]['file'].startswith('bubble_'))
        self.assertEqual(len(rep2['placed']), 3)                              # pack:free is unknown without the pack
        for s in rep['placed']: self.assertLess(abs(s['peak_at'] - s['t']), FRAME)

    def test_cli(self):
        r = subprocess.run([sys.executable, '-m', 'studio', 'sound', 'pack', 'add', '--project', str(self.a), '--pack', 'p1', '--src', str(self.src), '--event', 'tap', '--json'],
                           cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        res = [json.loads(l) for l in r.stdout.splitlines() if l.startswith('{')][-1]
        self.assertEqual((res['event'], res['pack'], res['sound']['event']), ('result', 'p1', 'tap'))
        r = subprocess.run([sys.executable, '-m', 'studio', 'sound', 'pack', 'assign', '--project', str(self.a), '--pack', 'p1', '--sound', 'my_tone', '--event', 'nope', '--json'],
                           cwd=ROOT, capture_output=True, text=True)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('unknown event', r.stdout)


if __name__ == '__main__':
    unittest.main()

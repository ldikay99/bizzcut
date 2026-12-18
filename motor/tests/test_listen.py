"""Listening without ears (studio/listen.py, studio/sound/hear*.py, studio/sound/kit.py): measurements put into words,
the nearest bank types, description matching, finding moments, A / B, the listening timeline (sync of sounds to cuts,
placed sounds, gaps, loudness), the sound check (rows, fixes, verdict), clicks at joins, the kit's placement rules and
the JSON door the server uses. Synthetic signals with known answers; no model anywhere.

    .venv/bin/python -m pytest -q tests/test_listen.py
"""
import json, subprocess, sys, tempfile, unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from studio.sound import bank as B, hear as H, hear_critique as C, hear_edit as E, hear_timeline as T, kit as K  # noqa: E402

SR = 48000
rng = np.random.default_rng(7)


def silence(sec, level=0.0):
    return (rng.standard_normal(int(sec * SR)) * level).astype(np.float32)


def put(dst, y, t, g=1.0):
    i = int(t * SR); m = min(len(y), len(dst) - i); dst[i:i + m] += y[:m] * g
    return dst


def tone(f, sec, amp=0.3, tau=None):
    t = np.arange(int(sec * SR)) / SR; y = amp * np.sin(2 * np.pi * f * t)
    if tau: y *= np.exp(-t / tau)
    k = int(0.002 * SR); y[:k] *= np.linspace(0, 1, k); y[-k:] *= np.linspace(1, 0, k)
    return y.astype(np.float32)


def voice_like(sec, seed=3):
    """Speech-like: 160 Hz harmonics in syllables of 120-250 ms with short pauses."""
    r = np.random.default_rng(seed); out = np.zeros(int(sec * SR), np.float32); t = 0.05; words = []
    while t < sec - 0.4:
        d = r.uniform(0.12, 0.25); n = int(d * SR); tt = np.arange(n) / SR
        f0 = 160 * (1 + 0.05 * np.sin(2 * np.pi * 3 * tt))
        ph = 2 * np.pi * np.cumsum(f0) / SR
        y = sum(np.sin(k * ph) / k for k in range(1, 12)) * np.sin(np.pi * tt / d) ** 2 * 0.12
        put(out, y.astype(np.float32), t); words.append({'w': 'la', 's': round(t, 3), 'e': round(t + d, 3)}); t += d + r.uniform(0.03, 0.12)
    return out, words


class MeasureTest(unittest.TestCase):
    def test_loudness_of_a_known_tone(self):
        # a 1 kHz sine at -20 dBFS peak on both channels reads about -20.4 LUFS (K-weighting +0.7 dB at 1 kHz, -3 dB RMS, +3 dB two channels)
        x = tone(1000, 5.0, amp=0.1)
        m = H.measure(x)
        self.assertAlmostEqual(m['lufs'], -20.4, delta=0.4)
        self.assertAlmostEqual(m['true_peak_dbtp'], -20.0, delta=0.2)
        self.assertEqual(m['note'], 'B5')                                   # 1000 Hz is nearest B5 (987.8 Hz)

    def test_pitch_names_the_strongest_partial(self):
        m = H.measure(tone(440, 1.0, amp=0.3, tau=0.3))
        self.assertEqual(m['note'], 'A4')
        self.assertIsNone(H.measure(silence(1.0, 0.1)).get('note'))          # noise has no note

    def test_shape_of_a_click_and_a_swell(self):
        s = H.shape(B.read_wav(B.BANK / 'click_1.wav'))
        self.assertLess(s['dur_s'], 0.12); self.assertLessEqual(s['attack_ms'], 6)
        sw = np.concatenate([np.linspace(0, 1, int(0.6 * SR)) ** 2, np.linspace(1, 0, int(0.1 * SR))]).astype(np.float32) * silence(0.7, 0.3)
        self.assertGreater(H.shape(sw)['attack_ms'], 300)


class DescribeTest(unittest.TestCase):
    def test_bank_sounds_are_recognised(self):
        # leave-one-out over the bank: the nearest types name the sound's own type for most of them (the references are
        # the bank and measured real sounds of each type). Measured with the rebuilt bank (its five takes of a type are
        # five objects, not five pitches): 69.7 % first, 90.3 % in the first three; real sounds read in their family 56 %
        # (the real sounds among themselves: 53.6 %)
        from studio.sound import audit as A
        R = H.refs(); ok = top3 = tot = fam = nreal = 0
        for r in R['rows']:
            if r['type'] == 'typing': continue
            near = H.nearest_types(r['profile'], exclude=r['name'])
            if r['name'].startswith('real_'):
                nreal += 1; fam += A.family_ok(r['type'], near[0][0]); continue
            tot += 1; ok += near[0][0] == r['type']
            top3 += r['type'] in [n[0] for n in near[:3]]
        self.assertGreater(ok / tot, 0.62, f'{ok}/{tot}')
        self.assertGreater(top3 / tot, 0.85, f'{top3}/{tot}')
        self.assertGreater(fam / nreal, 0.48, f'{fam}/{nreal}')

    def test_words_and_kind(self):
        d = H.describe(B.read_wav(B.BANK / 'whoosh_2.wav'), 'w')
        self.assertEqual(d['sounds_like'][0]['type'], 'whoosh')
        self.assertIn('noisy (no clear pitch)', d['attributes'])
        d = H.describe(tone(880, 0.4, tau=0.08), 'beep')
        self.assertIn('pitched (a clear note)', d['attributes'])
        self.assertIn('limits', d)

    def test_long_audio_gets_a_content_outline(self):
        v, _ = voice_like(8.0)
        d = H.describe(v, 'talk')
        self.assertIn('content', d); self.assertIn('speech', d['content']['shares'])

    def test_silence_says_so(self):
        self.assertIn('silence', H.describe(np.zeros(SR, np.float32))['summary'])


class MatchFindCompareTest(unittest.TestCase):
    def test_match_verdicts(self):
        pop = B.read_wav(B.BANK / 'pop_3.wav')
        self.assertIn(H.match(pop, 'a short pop')['verdict'], ('strong', 'plausible'))
        self.assertIn(H.match(pop, 'a long riser building tension')['verdict'], ('weak', 'no match'))
        r = H.match(pop, 'a short pop', alts=['a big cinematic impact', 'a whoosh'])
        self.assertEqual(r['rank'], 1)
        u = H.match(pop, 'zxq florp')
        self.assertEqual(u['verdict'], 'unknown'); self.assertIn('zxq', u['reading']['not_understood'])

    def test_find_locates_planted_sounds(self):
        rec = silence(6.0, 0.0005); pop = B.read_wav(B.BANK / 'pop_2.wav'); wh = B.read_wav(B.BANK / 'whoosh_1.wav')
        for t in (1.0, 3.5): put(rec, pop, t, 2.0)
        put(rec, wh, 2.2, 2.0)
        f = H.find(rec, 'a short pop', top=2)
        starts = sorted(round(x['start'], 1) for x in f['found'])
        self.assertTrue(all(any(abs(s - t) <= 0.05 for s in starts) for t in (1.0, 3.5)), starts)
        self.assertTrue(all(x['clean'] for x in f['found']))
        like = H.find(rec, like=wh, top=1)
        self.assertAlmostEqual(like['found'][0]['start'], 2.2, delta=0.1)     # a whoosh's approach starts faint
        with self.assertRaises(H.HearError): H.find(rec)

    def test_compare_in_words(self):
        a = B.read_wav(B.BANK / 'click_1.wav'); b = a * np.float32(10 ** (6 / 20))
        r = H.compare(a, b)
        self.assertTrue(any('higher' in d or 'louder' in d for d in r['differences']), r['differences'])
        r = H.compare(B.read_wav(B.BANK / 'click_1.wav'), B.read_wav(B.BANK / 'tap_1.wav'), 'a soft finger tap')
        self.assertTrue(any('darker' in d for d in r['differences']))
        self.assertEqual(r['query']['closer'], 'b')


class TimelineTest(unittest.TestCase):
    def mix(self):
        v, words = voice_like(10.0)
        fx = np.zeros_like(v); click = B.read_wav(B.BANK / 'click_2.wav'); click = click / np.abs(click).max() * 0.5
        sounds = []
        for t in (2.0, 5.0):                                    # hits exactly on the cuts
            put(fx, click, t - B.anchor(click) / SR); sounds.append({'t': t, 'sound': 'click'})
        put(fx, click, 7.5 + 0.08 - B.anchor(click) / SR); sounds.append({'t': 7.5, 'sound': 'click'})   # 80 ms late
        x = v + fx; x[int(8.4 * SR):int(9.3 * SR)] = 0                                              # a hole
        return np.stack([x, x], 1), [{'t': 2.0}, {'t': 5.0}, {'t': 8.0}], sounds, words, {'voice': np.stack([v, v], 1), 'music': np.zeros((len(v), 2), np.float32), 'fx': np.stack([fx, fx], 1)}

    def test_sync_of_cuts_and_placed_sounds(self):
        x, cuts, sounds, words, stems = self.mix()
        r = T.timeline(x, cuts=cuts, sounds=sounds, words=words, stems=stems)
        st = {round(i['t'], 1): i['status'] for i in r['sync']['items']}
        self.assertEqual(st[2.0], 'OK'); self.assertEqual(st[5.0], 'OK')
        on = {round(s['t'], 1): s for s in r['sounds']}
        self.assertEqual(on[2.0]['status'], 'on time'); self.assertLessEqual(abs(on[2.0]['offset_ms']), 1000 / 30)
        self.assertEqual(on[7.5]['status'], 'late'); self.assertAlmostEqual(on[7.5]['offset_ms'], 80, delta=12)
        gaps = [g for g in r['loudness']['silences'] if not g.get('where')]
        self.assertTrue(any(abs(g['start'] - 8.4) < 0.15 for g in gaps), gaps)
        self.assertIn('CUT', r['text'])

    def test_beat_grid_of_a_click_track(self):
        x = silence(12.0, 0.001)
        for k in range(24): put(x, tone(1500, 0.03, 0.5, 0.01), 0.25 + k * 0.5)
        g = T.music_grid(x)
        self.assertEqual(g['confidence'], 'clear'); self.assertAlmostEqual(g['tempo'], 120, delta=2)

    def test_effects_on_words_with_parts(self):
        v, words = voice_like(4.0)
        w = words[3]; t = (w['s'] + w['e']) / 2
        fx = np.zeros_like(v); put(fx, tone(1800, 0.15, 0.6, 0.05), t)
        stems = {'voice': np.stack([v, v], 1), 'music': np.zeros((len(v), 2), np.float32), 'fx': np.stack([fx, fx], 1)}
        r = T.timeline(stems['voice'] + stems['fx'], sounds=[{'t': t, 'sound': 'ding'}], words=words, stems=stems)
        self.assertEqual(len(r['over_words']), 1); self.assertGreater(r['over_words'][0]['over_voice_db'], -3)
        quiet = {**stems, 'fx': stems['fx'] * np.float32(0.02)}
        r = T.timeline(stems['voice'] + quiet['fx'], sounds=[{'t': t, 'sound': 'ding'}], words=words, stems=quiet)
        self.assertEqual(r['over_words'], [])


class CritiqueTest(unittest.TestCase):
    def ctx(self, words, cuts=()):
        return {'fps': 30.0, 'cuts': [{'t': c} for c in cuts], 'sounds': [], 'words': words, 'target_lufs': -10.0, 'ceiling': -1.0, 'music': {}}

    def test_a_good_mix_is_ready_and_a_bad_one_names_its_fixes(self):
        v, words = voice_like(12.0)
        from studio import voice_dsp as D
        good = v * np.float32(10 ** ((-10.0 - D.loudness(v)) / 20)); good = np.stack([good, good], 1)
        good = good / max(1.0, float(np.abs(good).max()) / 0.85)
        r = C.critique(good, self.ctx(words))
        rows = {x['metric']: x for x in r['rows']}
        self.assertEqual(rows['true_peak']['status'], 'ok'); self.assertEqual(rows['clipping']['status'], 'ok')
        bad = good.copy() * np.float32(0.2); bad[:int(1.5 * SR)] = 0; bad[int(6 * SR):int(7.2 * SR)] = 0
        bad[int(3 * SR):int(3 * SR) + 50] = 1.0                                        # clipped burst
        r = C.critique(bad, self.ctx(words))
        rows = {x['metric']: x for x in r['rows']}
        for k in ('loudness', 'clipping', 'start', 'gaps'): self.assertEqual(rows[k]['status'], 'fix', k)
        self.assertEqual(r['verdict'], 'needs work')
        self.assertEqual(r['actions'][0]['weight'], 'critical')
        self.assertTrue(any(a.get('tool') == 'delete_range' for a in r['actions']))

    def test_music_under_the_voice_from_the_parts(self):
        v, words = voice_like(8.0); n = len(v)
        music = tone(220, 8.0, 0.25)[:n]
        stems = {'voice': np.stack([v, v], 1), 'music': np.stack([music, music], 1), 'fx': np.zeros((n, 2), np.float32),
                 'master': {'lufs': -10.0}}                         # hear_edit.stems also carries the master's numbers
        r = C.critique(stems['voice'] + stems['music'], self.ctx(words), stems)
        row = {x['metric']: x for x in r['rows']}['music_level']
        self.assertEqual(row['status'], 'fix'); self.assertEqual(row['fix'][0]['tool'], 'set_music')
        self.assertIn('music_level', C.text(r))

    def test_too_short_is_not_scored(self):
        self.assertEqual(C.critique(silence(0.5, 0.1))['verdict'], 'n.a.')


class JoinClicksTest(unittest.TestCase):
    def test_a_step_at_a_join_is_found_and_a_clean_join_is_not(self):
        v, _ = voice_like(6.0)
        clean = E.clicks_at_cuts(np.stack([v, v], 1), [{'t': 2.0}, {'t': 4.0}])
        stepped = v.copy(); stepped[int(3.0 * SR):] += 0.1
        found = E.clicks_at_cuts(np.stack([stepped, stepped], 1), [{'t': 2.0}, {'t': 3.0}, {'t': 4.0}])
        self.assertEqual([c['t'] for c in found], [3.0])
        self.assertEqual(clean, [])


class KitTest(unittest.TestCase):
    def test_rules(self):
        self.assertEqual(K.offset_ms('tap'), -60); self.assertEqual(K.offset_ms('whoosh'), 37)
        self.assertEqual(K.offset_ms('message_in'), 4)                   # an event resolves to its bank type (bubble)
        self.assertEqual(K.space_run([1.0, 1.02, 1.05, 1.5], 114), [1.0, 1.114, 1.228, 1.5])
        cues = K.place([{'t': 2.0, 'event': 'tap', 'at': 'cut'}, {'t': 2.0, 'event': 'whoosh', 'at': 'cut'}, {'t': 3.0, 'event': 'pop'}])
        self.assertEqual([c['t'] for c in cues], [1.94, 2.037, 3.0])
        self.assertAlmostEqual(K.over_bed(3.0), 0.0, delta=0.05)
        self.assertIsNone(K.bed_level(np.zeros((SR * 2, 2), np.float32), 1.5))
        m = np.stack([tone(200, 3.0, 0.1)] * 2, 1)
        self.assertAlmostEqual(K.bed_level(m, 2.0), H.integrated(m), delta=1.0)


class CliTest(unittest.TestCase):
    def test_json_door(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / 'pop.wav'; B.write_wav16(f, B.read_wav(B.BANK / 'pop_1.wav'))
            p = subprocess.run([sys.executable, '-m', 'studio', 'listen', 'describe', str(f), '--json'], cwd=ROOT, capture_output=True, text=True, timeout=120)
            res = [json.loads(l) for l in p.stdout.splitlines() if l.startswith('{')]
            r = next(x for x in res if x['event'] == 'result')
            self.assertTrue(r['ok']); self.assertEqual(r['sounds_like'][0]['type'], 'pop')
            self.assertNotIn(str(Path(d)), json.dumps(r))
            p = subprocess.run([sys.executable, '-m', 'studio', 'listen', 'match', str(f), '--json'], cwd=ROOT, capture_output=True, text=True, timeout=120)
            err = [json.loads(l) for l in p.stdout.splitlines() if l.startswith('{') and '"error"' in l]
            self.assertTrue(err and 'query' in err[0]['msg']); self.assertEqual(p.returncode, 2)

    def test_refs_file_covers_every_bank_type(self):
        R = json.loads(H.REFS.read_text(encoding='utf-8'))
        self.assertEqual({r['type'] for r in R['rows']}, set(B.RECIPE))


if __name__ == '__main__':
    unittest.main()

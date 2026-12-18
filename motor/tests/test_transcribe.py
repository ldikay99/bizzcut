"""Transcription plumbing without a model: long audio is split at its quiet moments, pieces come back in time order with
their own offsets whichever worker finishes first, a backend that breaks is dropped (its piece goes to the others, the
CPU takes over when none is left), the first piece decides the language, the cut proposal has a stand-in for words that
are not decoded yet, and transcripts cached by older versions stay valid.

    .venv/Scripts/python -m unittest tests.test_transcribe -v
"""
import sys, tempfile, threading, time, unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import analyze as A, hw, transcribe as T  # noqa: E402

SR = T.SR


def talk(seconds, quiet_at=()):
    """noise 'speech' with near-silent gaps of 0.6 s at the given times"""
    rng = np.random.default_rng(1); x = (rng.standard_normal(int(seconds * SR)) * 0.2).astype(np.float32)
    for t in quiet_at: x[int(t * SR):int((t + 0.6) * SR)] *= 0.001
    return x


class Fake:
    """a backend that 'hears' one word per second of its piece; optional delay and failure"""
    def __init__(self, name, delay=0.0, fail_after=None, lang='es'):
        self.name, self.delay, self.fail_after, self.lang, self.calls = name, delay, fail_after, lang, []

    def load(self): return self

    def run(self, audio, lang):
        self.calls.append(lang)
        if self.fail_after is not None and len(self.calls) > self.fail_after: raise RuntimeError('device lost')
        time.sleep(self.delay); n = int(len(audio) / SR)
        words = [(f'w{i}', i + 0.1, i + 0.6) for i in range(n)]
        return [T._seg(0, n, ' '.join(w for w, _, _ in words), words)], lang or self.lang, 0.9


class PiecesTest(unittest.TestCase):
    def test_short_audio_is_one_piece(self):
        self.assertEqual(T.pieces(talk(80)), [(0, 80 * SR)])

    def test_long_audio_splits_at_quiet_moments_and_covers_everything(self):
        x = talk(260, quiet_at=(57.0, 123.0, 181.0))
        ps = T.pieces(x)
        self.assertEqual(ps[0][0], 0); self.assertEqual(ps[-1][1], len(x))
        for (a, b), (c, d) in zip(ps, ps[1:]): self.assertEqual(b, c)
        cuts = [b / SR for _, b in ps[:-1]]
        self.assertEqual(len(cuts), 3)
        for c, q in zip(cuts, (57.0, 123.0, 181.0)): self.assertTrue(q <= c <= q + 0.6, (c, q))


class TranscribeTest(unittest.TestCase):
    def setUp(self):
        self._make, self._detect = T.make, T.detect_language; self.backends = {}
        T.make = lambda name, model, threads=0, process=False: self.backends[name]
        T.detect_language = lambda audio, model, workers: ('es', 0.97)

    def tearDown(self):
        T.make, T.detect_language = self._make, self._detect

    def test_pieces_arrive_in_order_with_offsets_from_parallel_workers(self):
        self.backends = {'slow': Fake('slow', delay=0.05), 'fast': Fake('fast')}
        x = talk(300, quiet_at=(60.0, 120.0, 180.0, 240.0)); got = []
        tr, words = T.transcribe(x, None, 'small', [{'backend': 'slow'}, {'backend': 'fast'}], log=lambda *a: None,
                                 on_piece=lambda segs, done, total: got.append(done))
        self.assertEqual(got, sorted(got)); self.assertAlmostEqual(got[-1], 300, places=1)
        self.assertEqual(tr['language'], 'es')
        starts = [w['s'] for w in words]
        self.assertEqual(starts, sorted(starts)); self.assertGreater(starts[-1], 290)
        self.assertTrue(self.backends['slow'].calls and self.backends['fast'].calls)    # both did work
        self.assertTrue(all(c == 'es' for c in self.backends['slow'].calls + self.backends['fast'].calls))   # decided once

    def test_without_an_up_front_language_each_backend_decides(self):
        def nope(audio, model, workers): raise ValueError('no speech')
        T.detect_language = nope
        self.backends = {'cpu': Fake('cpu', lang='en')}
        tr, words = T.transcribe(talk(30), None, 'small', [{'backend': 'cpu'}], log=lambda *a: None)
        self.assertEqual(tr['language'], 'en'); self.assertEqual(self.backends['cpu'].calls, [None])

    def test_a_failing_backend_is_dropped_and_the_cpu_finishes(self):
        self.backends = {'ov-gpu': Fake('ov-gpu', fail_after=1), 'cpu': Fake('cpu')}
        logs = []
        tr, words = T.transcribe(talk(200, quiet_at=(60.0, 120.0)), 'en', 'small', [{'backend': 'ov-gpu'}], log=logs.append)
        self.assertTrue(any('ov-gpu failed' in l for l in logs))
        self.assertEqual(tr['backends'], ['ov-gpu', 'cpu'])
        self.assertGreater(max(w['s'] for w in words), 190)                              # nothing was lost

    def test_a_backend_that_cannot_load_is_skipped(self):
        class Broken(Fake):
            def load(self): raise OSError('no driver')
        self.backends = {'cuda': Broken('cuda'), 'cpu': Fake('cpu')}
        tr, words = T.transcribe(talk(30), None, 'small', [{'backend': 'cuda'}, {'backend': 'cpu'}], log=lambda *a: None)
        self.assertEqual(tr['backends'], ['cpu']); self.assertEqual(len(words), 30)


class RemoteTest(unittest.TestCase):
    def test_a_backend_in_its_own_process_reports_why_it_cannot_load(self):
        with self.assertRaises(RuntimeError) as cm:
            T.make('no-such-backend', 'small', process=True).load()
        self.assertIn('unknown transcription backend', str(cm.exception))


class ProxyTest(unittest.TestCase):
    def test_sound_between_silences(self):
        sil = [{'s': 0.0, 'e': 1.0}, {'s': 3.0, 'e': 4.5}, {'s': 9.0, 'e': 10.0}]
        self.assertEqual([(w['s'], w['e']) for w in A.speech_proxy(sil, 0.0, 10.0)], [(1.0, 3.0), (4.5, 9.0)])
        self.assertEqual([(w['s'], w['e']) for w in A.speech_proxy(sil, 5.0, 12.0)], [(5.0, 9.0), (10.0, 12.0)])

    def test_pauses_become_cut_proposals_before_any_word(self):
        sil = [{'s': 4.0, 'e': 6.0}]
        shots = [{'s': 0.0, 'e': 10.0}]
        keep, dead, _ = A.suggest(shots, A.speech_proxy(sil, 0.0, 10.0), [0.0] * 40, 10.0, 30, 0.9)
        self.assertEqual(len(dead), 1); self.assertTrue(4.0 <= dead[0]['s'] < dead[0]['e'] <= 6.0)
        self.assertAlmostEqual(keep[0]['s'], 0.0); self.assertAlmostEqual(keep[-1]['e'], 10.0)

    def test_a_stretch_the_transcript_skipped_is_not_a_pause_when_there_is_sound(self):
        # words up to 3 s and after 8 s, nothing between, but the sound never goes quiet there: keep it all
        words = [{'w': 'a', 's': 0.2, 'e': 2.8}, {'w': 'b', 's': 8.2, 'e': 9.8}]
        shots = [{'s': 0.0, 'e': 10.0}]
        keep, dead, flags = A.suggest(shots, words, [0.0] * 40, 10.0, 30, 0.9, silences=[{'s': 9.85, 'e': 10.0}])
        self.assertEqual(dead, [])
        self.assertTrue(any(f['reason'] == 'sound' for f in flags))
        # the same gap really silent: proposed as a pause
        keep, dead, _ = A.suggest(shots, words, [0.0] * 40, 10.0, 30, 0.9, silences=[{'s': 3.0, 'e': 8.1}])
        self.assertEqual(len(dead), 1)


class SmallTest(unittest.TestCase):
    def test_wer(self):
        self.assertEqual(hw._wer('a b c d'.split(), 'a b c d'.split()), 0)
        self.assertAlmostEqual(hw._wer('a b c d'.split(), 'a x c'.split()), 0.5)

    def test_older_transcript_cache_keys_stay_valid(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d); (d / 'cache.json').write_text('{"transcript": "abc:small:None:5:None", "audio": "abc"}')
            c = A.Cache(d, False)
            self.assertTrue(c.ok('transcript', 'abc:small:None')); self.assertTrue(c.ok('audio', 'abc'))
            self.assertFalse(c.ok('transcript', 'abc:small:en')); self.assertFalse(c.ok('audio', 'ab'))


if __name__ == '__main__':
    unittest.main()

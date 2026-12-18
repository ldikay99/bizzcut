"""Live soundtrack (studio.soundtrack): the stem + the voice part ARE the export's master (same chain, same gains),
chunks are sample-exact, the caches are reused when only the sound effects change, the Voice bed mutes in the export
and in the stem alike, and the sample bank keys match the editor's.

    .venv/Scripts/python -m unittest tests.test_soundtrack -v
"""
import shutil, subprocess, sys, tempfile, unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import master as M, soundtrack as S, voice as V, voice_dsp as D  # noqa: E402
from tests.test_audio import fake_voice  # noqa: E402

SR = 48000


def fake_music(path, seconds=40.0, bpm=110.0):
    """Kick on every beat, hats in between, a bass note per bar: enough for the beat grid and the arrangement."""
    n = int(seconds * SR); t = np.arange(n) / SR; x = np.zeros(n, np.float32); beat = 60 / bpm
    rng = np.random.default_rng(3)
    for k in range(int(seconds / beat)):
        i = int(k * beat * SR); m = min(n - i, int(0.25 * SR)); tt = np.arange(m) / SR
        x[i:i + m] += (np.sin(2 * np.pi * (50 + 80 * np.exp(-tt * 30)) * tt) * np.exp(-tt * 14) * (0.8 if k % 4 == 0 else 0.5)).astype(np.float32)
        j = int((k + 0.5) * beat * SR); h = min(n - j, int(0.05 * SR))
        if h > 0: x[j:j + h] += (rng.standard_normal(h) * np.exp(-np.arange(h) / SR * 80) * 0.08).astype(np.float32)
    x += (0.12 * np.sin(2 * np.pi * 55 * t) * (0.6 + 0.4 * np.sin(2 * np.pi * t / (4 * beat)))).astype(np.float32)
    V.encode(np.stack([x, x * 0.9], 1) * 0.5, path, 'pcm')


class SoundtrackTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = Path(tempfile.mkdtemp(prefix='rs_st_test_'))
        v = fake_voice(24.0)
        cls.cut = cls.dir / 'cut.m4a'
        V.encode(np.stack([v, v], 1), cls.cut, 'aac')
        cls.music = cls.dir / 'song.wav'; fake_music(cls.music)
        cls.plan = {'version': 2, 'sfx': True, 'loudness': 'loud', 'music': {'file': str(cls.music), 'under_voice': 9},
                    'effects': [{'id': 'a', 'fx': 'zoom-in', 'start': 3.8, 'end': 4.2, 'at': 4.0, 'track': 'transitions'},
                                {'id': 'b', 'fx': 'flash', 'start': 9.8, 'end': 10.2, 'at': 10.0, 'track': 'transitions'},
                                {'id': 'c', 'fx': 'whip', 'start': 15.8, 'end': 16.2, 'at': 16.0, 'track': 'transitions'}]}

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.dir, ignore_errors=True)

    def export_master(self, plan):
        """The export's float master (before the AAC encode) for `plan`, through studio.render.mix_audio."""
        from studio import render as R
        keep = self.dir / 'export_master.wav'; real = M.master
        def spy(*a, **k):
            k['keep_wav'] = keep; return real(*a, **k)
        M.master = spy
        try:
            meta = R.plan_meta(plan); pl = R.load_plan(plan)
            shutil.rmtree(Path(R.workdir(self.cut)) / 'audio_cache', ignore_errors=True)
            tmp = Path(tempfile.mkdtemp(dir=self.dir)); R.mix_audio(str(self.cut), pl, meta, R.probe(str(self.cut))['dur'], tmp, log=lambda *a, **k: None)
        finally:
            M.master = real
        return S._load_f32(keep)

    def test_stem_plus_voice_is_the_export_master(self):
        dbg = {}; out = self.dir / 'stem_a'
        man = S.build(str(self.cut), self.plan, out, chunk=4.0, log=lambda *a, **k: None, debug=dbg)
        ref = self.export_master(self.plan)
        n = min(len(ref), len(dbg['master']))
        self.assertGreater(n, 23 * SR)
        self.assertLess(float(np.abs(ref[:n] - dbg['master'][:n]).max()), 1e-4, 'the stem pipeline must rebuild the export master')
        self.assertEqual(man['glue_err'], 0.0)
        self.assertTrue(man['has_music'] and man['has_sfx'])
        # chunks: sample-exact, 4 channels, together the whole stem
        pcm = np.concatenate([S._ffmpeg_pcm(out / c['file'], 4) for c in man['chunks']])
        self.assertEqual(len(pcm), sum(c['frames'] for c in man['chunks']))
        self.assertEqual(len(pcm), len(dbg['stem']))
        self.assertLess(float(np.abs(pcm - np.clip(dbg['stem'], -1, 1)).max()), 1.0 / 32768 * 1.01)
        # the live mix (cut sound through the voice curve + stem) sounds like the export
        live, _ = S.live_mix(str(self.cut), out, man)
        m = min(len(live), len(ref))
        self.assertLess(abs(D.loudness(live[:m]) - D.loudness(ref[:m])), 0.3)
        res = 10 * np.log10(((ref[:m] - live[:m]) ** 2).mean() / (ref[:m] ** 2).mean())
        self.assertLess(res, -20, f'residual {res:.1f} dB')

    def test_only_the_effects_change(self):
        S.build(str(self.cut), self.plan, self.dir / 'stem_b', chunk=4.0, log=lambda *a, **k: None)
        cache = S._cache_dir(str(self.cut)); before = sorted(p.name for p in cache.iterdir())
        moved = {**self.plan, 'effects': [dict(e, start=e['start'] + 1, end=e['end'] + 1, at=e['at'] + 1) if e['id'] == 'c' else e for e in self.plan['effects']]}
        man = S.build(str(self.cut), moved, self.dir / 'stem_c', chunk=4.0, log=lambda *a, **k: None)
        self.assertEqual(before, sorted(p.name for p in cache.iterdir()), 'voice and music caches reused')
        self.assertLess(man['timings']['voice'], 0.5)
        whoosh = [e for e in man['events'] if e[1] == 'whoosh']
        self.assertAlmostEqual(whoosh[0][0], 17.0 - 0.42 * 0.6, 3)

    def test_voice_bed_mute(self):
        plan = {**self.plan, 'tracks': {'voice': {'mute': True}}}
        dbg = {}; man = S.build(str(self.cut), plan, self.dir / 'stem_d', chunk=4.0, log=lambda *a, **k: None, debug=dbg)
        self.assertTrue(man['voice_muted']); self.assertEqual(man['voice_curve'], [])
        ref = self.export_master(plan); n = min(len(ref), len(dbg['master']))
        self.assertLess(float(np.abs(ref[:n] - dbg['master'][:n]).max()), 1e-4)
        stem = dbg['stem'][:n, 0:2] + dbg['stem'][:n, 2:4]
        self.assertLess(float(np.abs(ref[:n] - stem).max()), 1e-4, 'voice muted: the export is the stem alone')

    def test_media_clip_sound_is_in_the_bed(self):
        """An audio media clip on an Audio row (multi-video): in the stem's bed, at its place, as in the export;
        a muted Audio row takes it out of both."""
        tone = self.dir / 'tone.wav'; t = np.arange(int(2 * SR)) / SR
        V.encode(np.stack([0.3 * np.sin(2 * np.pi * 330 * t)] * 2, 1).astype(np.float32), tone, 'pcm')
        clip = {'id': 'm', 'fx': 'media', 'src': str(tone), 'start': 6.0, 'end': 8.0, 'track': 'audio-2', 'volume': -3}
        plan = {**self.plan, 'music': None, 'effects': self.plan['effects'][:1] + [clip]}
        dbg = {}; man = S.build(str(self.cut), plan, self.dir / 'stem_m', chunk=4.0, log=lambda *a, **k: None, debug=dbg)
        self.assertTrue(man['has_media'])
        ref = self.export_master(plan); n = min(len(ref), len(dbg['master']))
        self.assertLess(float(np.abs(ref[:n] - dbg['master'][:n]).max()), 1e-4)
        bed = dbg['stem'][:, 0:2]
        rms = lambda a, b: float(np.sqrt((bed[int(a * SR):int(b * SR)] ** 2).mean()))
        self.assertGreater(rms(6.2, 7.8), 100 * rms(2.0, 5.5), 'the clip sounds at 6-8 s and nowhere else')
        muted = {**plan, 'tracks': {'audio-2': {'mute': True}}}
        man2 = S.build(str(self.cut), muted, self.dir / 'stem_n', chunk=4.0, log=lambda *a, **k: None)
        self.assertFalse(man2['has_media'])

    def test_music_and_sfx_beds(self):
        plan = {**self.plan, 'tracks': {'music': {'mute': True}, 'sfx': {'gain_db': -6}}}
        man = S.build(str(self.cut), plan, self.dir / 'stem_e', chunk=4.0, log=lambda *a, **k: None)
        self.assertFalse(man['has_music']); self.assertTrue(man['has_sfx']); self.assertEqual(man['sfx_bus_db'], -6.0)
        plan = {**self.plan, 'effects': [dict(e, sfx='off') for e in self.plan['effects']]}
        man = S.build(str(self.cut), plan, self.dir / 'stem_f', chunk=4.0, log=lambda *a, **k: None)
        self.assertFalse(man['has_sfx']); self.assertEqual(man['events'], [])

    def test_sound_keys_and_bank(self):
        self.assertEqual(S.sound_key('pop', {'f0': 900.0, 'f1': 320, 'seed': 2}), 'pop|f0=900|f1=320')
        self.assertEqual(S.sound_key('whoosh', {'pan': (-0.7, 0.7), 'dur': 0.4}), 'whoosh|dur=0.4|pan=-0.7,0.7')
        self.assertEqual(S.num_key(-0.00001), '0')
        r = S.bank(self.dir / 'bank', [('pop', {'f0': 990})])
        self.assertIn('pop|f0=990', r['index']); self.assertIn('impact', r['index'])
        self.assertEqual(S.bank(self.dir / 'bank', [('pop', {'f0': 990})])['made'], 0)
        x = S._read_wav(self.dir / 'bank' / r['index']['impact']['file'])
        self.assertEqual(len(x), r['index']['impact']['frames'])



class MusicWithoutVoiceTest(unittest.TestCase):
    """A video with no voice (a music-only promo): silence measures -70 LUFS, so levelling the music 9 LU under it sank
    the music by about 60 dB (inaudible in the export and in the editor). The music now leads at MUSIC_ALONE_LUFS."""

    def test_under_the_voice(self):
        self.assertAlmostEqual(M.music_gain_db(-16.0, -12.0, 9.0), -13.0)

    def test_no_voice_the_music_leads(self):
        for silent in (-70.0, -55.0, None):
            self.assertAlmostEqual(M.music_gain_db(silent, -12.0, 9.0), M.MUSIC_ALONE_LUFS + 12.0)
        self.assertGreater(M.music_gain_db(-70.0, -12.0), -10.0)


if __name__ == '__main__':
    unittest.main()

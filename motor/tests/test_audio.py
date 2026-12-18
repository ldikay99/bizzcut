"""Audio checks: every sound is clean and never clips, the SFX bus stays under its ceiling, cut joins are click-free,
voice looks keep the level, music ducking follows the speech, the beat grid is right, and the master lands on its
loudness target with the true peak under the ceiling (measured both in numpy and with ffmpeg ebur128).

    .venv/Scripts/python -m unittest tests.test_audio -v
"""
import shutil, sys, tempfile, unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import audio_fx as AF, sfx as S, voice as V, voice_dsp as D  # noqa: E402

SR = 48000


def fake_voice(seconds=12.0, seed=0):
    """Speech-like test signal: harmonic 'syllables' (pitch glides, formant-ish bands) in phrases with pauses,
    over a faint room noise. Mono float32 at 48 kHz, around -20 dBFS."""
    rng = np.random.default_rng(seed); n = int(seconds * SR); t = np.arange(n) / SR
    f0 = 150 + 25 * np.sin(2 * np.pi * 0.7 * t)
    ph = 2 * np.pi * np.cumsum(f0) / SR
    tone = sum(np.sin(k * ph) / k * (1.4 if 2 <= k <= 6 else 1.0) for k in range(1, 30))
    syl = 0.5 + 0.5 * np.sin(2 * np.pi * 4.0 * t) ** 2
    phrase = ((t % 3.0) < 2.2).astype(float)
    ramp = np.convolve(phrase, np.ones(960) / 960, 'same')
    x = tone * syl * ramp * 0.06 + rng.standard_normal(n) * 0.0008
    return x.astype(np.float32)


class SoundsTest(unittest.TestCase):
    def test_every_sound_is_clean(self):
        for name in S.SOUNDS:
            with self.subTest(sound=name):
                x = S._synth(name, (('seed', 0),))
                self.assertEqual(x.ndim, 2); self.assertEqual(x.shape[1], 2)
                self.assertTrue(np.isfinite(x).all())
                self.assertLessEqual(np.abs(x).max(), S._defaults(name)['peak'] + 1e-4, 'louder than its peak')
                self.assertLess(np.abs(x[-1]).max(), 1e-3, 'must end at silence')
                self.assertLess(np.abs(x[:4]).max(), 0.05, 'must not start with a jump')

    def test_seeded_variations_differ(self):
        for name in ('zoom_in', 'typing', 'notify', 'pop'):
            with self.subTest(sound=name):
                a = S._synth(name, tuple(sorted({**S._vary(name, {}, 1), 'seed': 1}.items())))
                b = S._synth(name, tuple(sorted({**S._vary(name, {}, 2), 'seed': 2}.items())))
                m = min(len(a), len(b)); self.assertGreater(np.abs(a[:m] - b[:m]).mean(), 1e-4)

    def test_key_moment_alignment(self):
        ev = S.events([{'fx': 'zoom-in', 'start': 4.8, 'end': 5.2, 'at': 5.0}])
        t, name, kw, _ = ev[0]
        self.assertEqual(name, 'zoom_in'); self.assertAlmostEqual(t + S.moment(name, kw), 5.0, 6)

    def test_overrides_and_placements(self):
        ev = S.events([{'fx': 'whip', 'start': 1, 'end': 2, 'at': 1.5, 'sfx': 'shutter'},
                       {'fx': 'flash', 'start': 3, 'end': 4, 'at': 3.5, 'sfx_gain': -4}, {'fx': 'flash', 'start': 5, 'end': 6, 'sfx': 'off'}])
        self.assertEqual([e[1] for e in ev], ['shutter', 'riser', 'impact'])
        self.assertEqual([e[3] for e in ev[1:]], [-10.0, -9.0])
        pl = S.placed([{'t': 2, 'sound': 'swoosh-up', 'dur': '0.5'}, {'t': 1, 'sound': 'unknown'}])
        self.assertEqual(len(pl), 1); self.assertAlmostEqual(pl[0][0] + S.moment('swoosh_up', {'dur': 0.5}), 2.0, 6)

    def test_bus_never_clips(self):
        ev = [(0.5 + 0.01 * k, 'impact', {}, 6) for k in range(6)] + [(1.0, 'crash_zoom', {}, 6), (1.0, 'sub_drop', {}, 6)]
        d = Path(tempfile.mkdtemp())
        try:
            S.render_track(ev, 4.0, d / 'bus.wav')
            x = S._read_wav(d / 'bus.wav')
            self.assertLessEqual(np.abs(x).max(), 10 ** (-1 / 20) + 2e-3); self.assertGreater(np.abs(x).max(), 0.5)
        finally: shutil.rmtree(d, ignore_errors=True)


class JoinTest(unittest.TestCase):
    def segs(self, j=0.0, l=0.0):
        return [{'src_start': 0.0, 'out_start': 0.0, 'out_end': 1.0, 'l_cut': l},
                {'src_start': 2.2137, 'out_start': 1.0, 'out_end': 2.0, 'j_cut': j}]

    def test_crossfade_is_click_free_and_keeps_level(self):
        t = np.arange(4 * SR) / SR; src = (0.5 * np.sin(2 * np.pi * 220 * t)).astype(np.float32)   # the join is out of phase
        y = AF.join_pieces(src, self.segs(), 2.0, 20)
        i = SR; seg = y[i - 480:i + 480]
        self.assertLess(np.abs(np.diff(seg)).max(), 0.06, 'click at the join')
        self.assertGreater(np.sqrt((seg ** 2).mean()), 0.2, 'level dip at the join')

    def test_j_and_l_cuts_move_the_audio_edit(self):
        self.assertAlmostEqual(AF.edit_points(self.segs(j=0.3), 2.0)[0], 0.7)
        self.assertAlmostEqual(AF.edit_points(self.segs(l=0.25), 2.0)[0], 1.25)


class VoiceFxTest(unittest.TestCase):
    def test_looks_keep_the_level_and_never_clip(self):
        x = fake_voice(6.0) * 10 ** (12 / 20)            # loud stem: peaks near -3 dBFS
        base = AF._speech_db(x)
        for p in AF.PRESETS:
            with self.subTest(preset=p):
                y = AF.voice_fx(x, [{'preset': p, 'start': 1.0, 'end': 4.0}], log=lambda *a: None)
                self.assertEqual(y.shape, (len(x), 2)); self.assertTrue(np.isfinite(y).all())
                self.assertLess(np.abs(y).max(), 1.0, 'over 0 dBFS')
                self.assertLess(abs(AF._speech_db(y[int(1.5 * SR):int(3.5 * SR), 0]) - AF._speech_db(x[int(1.5 * SR):int(3.5 * SR)])), 2.0)
                self.assertLess(np.abs(y[:SR // 2, 0] - x[:SR // 2]).max(), 1e-5, 'outside the range must be untouched')
        self.assertTrue(np.isfinite(base))

    def test_room_tone_fills_holes_only(self):
        x = fake_voice(10.0); x[3 * SR:int(3.05 * SR)] = 0                  # a dead hole
        y = AF.room_tone(x)
        hole = y[int(3.01 * SR):int(3.04 * SR)]
        self.assertGreater(np.abs(hole).max(), 0, 'hole not filled')
        loud = slice(int(1.0 * SR), int(1.5 * SR))
        self.assertLess(np.abs(y[loud] - x[loud]).max(), 0.01, 'speech changed')


class MusicTest(unittest.TestCase):
    def test_duck_follows_speech(self):
        v = fake_voice(12.0); g = AF.duck_gain(v, len(v), 6.0)
        gdb = 20 * np.log10(g)
        self.assertLess(np.median(gdb[int(0.8 * SR):int(1.8 * SR)]), -5.0, 'not ducked while talking')
        self.assertGreater(gdb[int(2.85 * SR)], -1.5, 'still ducked in the pause')
        self.assertLess(np.abs(np.diff(gdb)).max(), 0.05, 'gain jumps (pumping / clicks)')

    def test_beat_grid(self):
        from studio import music as M
        d = Path(tempfile.mkdtemp())
        try:
            t = np.arange(int(20 * SR)) / SR; x = np.zeros_like(t)
            for b in np.arange(0.25, 20, 0.5):                               # 120 BPM kick
                k = (t >= b) & (t < b + 0.12); x[k] += np.sin(2 * np.pi * 60 * (t[k] - b)) * np.exp(-(t[k] - b) / 0.04)
            S.write_wav24(d / 'click.wav', np.stack([x, x], 1) * 0.5)
            a = M.analyse(d / 'click.wav')
            self.assertAlmostEqual(a['tempo'], 120, delta=2.5)
            bm = M.beat_map(d / 'click.wav', 10.0, info=a)
            self.assertAlmostEqual(float(np.median(np.diff(bm['beats']))), 0.5, delta=0.02)
            self.assertEqual(M.snap(1.0 + 0.03, [1.0, 1.5]), 1.0); self.assertEqual(M.snap(1.25, [1.0, 1.5], 0.1), 1.25)
        finally: shutil.rmtree(d, ignore_errors=True)


class MasterLoudnessTest(unittest.TestCase):
    """Owner's hard rules: master at its target (default -10 LUFS), true peak <= -1 dBTP, never over 0 dB."""
    def test_master_ceiling(self):
        from studio.master import integrated, master
        d = Path(tempfile.mkdtemp())
        try:
            v = fake_voice(14.0); V.encode(v, d / 'voice.m4a', 'aac')
            ev = [(1.0, 'crash_zoom', {}, -2), (4.0, 'impact', {}, 0), (7.0, 'zoom_through', {}, -2), (9.0, 'sub_drop', {}, 0)]
            S.render_track(ev, 14.0, d / 'sfx.wav')
            t = np.arange(14 * SR) / SR; mus = 0.3 * np.sin(2 * np.pi * 55 * t) * (0.6 + 0.4 * (np.sin(2 * np.pi * 2 * t) > 0))
            S.write_wav24(d / 'music.wav', np.stack([mus, mus], 1))
            audio = {'voice_fx': [{'preset': 'telephone', 'start': 3, 'end': 5}], 'room_tone': 'auto'}
            for target in (-10.0, -14.0):
                with self.subTest(target=target):
                    out = d / f'mix{int(-target)}.m4a'
                    lufs, peak = master(str(d / 'voice.m4a'), out, d / 'sfx.wav', d / 'music.wav', target, -1.0, -18.0,
                                        log=lambda *a: None, audio=audio)
                    i, tp = integrated(out)
                    self.assertAlmostEqual(i, target, delta=0.5); self.assertAlmostEqual(lufs, target, delta=0.5)
                    self.assertLessEqual(tp, -1.0); self.assertLessEqual(peak, -1.0)
                    x = V.load_audio(out, mono=False); self.assertLess(np.abs(x).max(), 1.0, 'clipped')
        finally: shutil.rmtree(d, ignore_errors=True)


if __name__ == '__main__':
    unittest.main()

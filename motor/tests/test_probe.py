"""Media probing edge cases: every container / codec the editor accepts is described right before anything decodes it -
rotation, variable frame rate, odd and anamorphic sizes, no audio, several audio tracks, audio-only files (with cover
art, with only a bitrate-estimated length), HDR, damaged and empty files (clear messages, no tracebacks) - and the
source clean-up filters (deinterlace, square pixels, HDR to SDR, even size) and the voice-over background.

    .venv/Scripts/python -m unittest tests.test_probe -v
"""
import shutil, subprocess, sys, tempfile, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import common as C  # noqa: E402

FF = shutil.which('ffmpeg') and shutil.which('ffprobe')


def ff(*args):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-y', *map(str, args)], capture_output=True, text=True)
    if r.returncode: raise RuntimeError(r.stderr[-500:])


@unittest.skipUnless(FF, 'needs ffmpeg and ffprobe on PATH')
class ProbeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix='rs_probe_'))
        t = cls.tmp
        tone = ['-f', 'lavfi', '-i', 'sine=f=440:d=2']
        portrait = ['-f', 'lavfi', '-i', 'testsrc2=s=64x112:r=30:d=2']
        ff(*portrait, *tone, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', t / 'plain.mp4')
        ff('-f', 'lavfi', '-i', 'testsrc2=s=112x64:r=30:d=2', *tone, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', t / '_land.mp4')
        ff('-display_rotation', '90', '-i', t / '_land.mp4', '-c', 'copy', t / 'rotated.mov')
        ff(*portrait, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', t / 'silent.mp4')
        ff(*portrait, *tone, '-f', 'lavfi', '-i', 'sine=f=220:d=2', '-map', '0:v', '-map', '1:a', '-map', '2:a', '-c:v', 'libx264',
           '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', t / 'two_tracks.mkv')
        ff('-f', 'lavfi', '-i', 'testsrc2=s=64x112:r=30:d=2', '-vf', "select='lt(t\\,1)+not(mod(n\\,3))'", '-fps_mode', 'vfr',
           '-c:v', 'libx264', '-pix_fmt', 'yuv420p', t / 'vfr.mp4')
        ff('-f', 'lavfi', '-i', 'testsrc2=s=64x112:r=30:d=1', '-vf', 'scale=65:113', '-c:v', 'ffv1', t / 'odd.mkv')
        ff('-f', 'lavfi', '-i', 'testsrc2=s=72x48:r=30000/1001:d=1', '-vf', 'setsar=32/27', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', t / 'anamorphic.mp4')
        ff('-f', 'lavfi', '-i', 'testsrc2=s=64x112:r=10:d=1', t / 'anim.gif')
        ff('-f', 'lavfi', '-i', 'testsrc2=s=64x112:r=30:d=1', '-vf', 'format=yuv420p10le', '-c:v', 'libx265', '-x265-params',
           'log-level=error:colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc', '-pix_fmt', 'yuv420p10le', '-color_primaries', 'bt2020', '-color_trc', 'arib-std-b67', '-colorspace', 'bt2020nc', '-tag:v', 'hvc1', t / 'hlg.mov')
        ff(*tone, '-c:a', 'aac', '-f', 'adts', t / 'voice.aac')
        ff('-f', 'lavfi', '-i', 'color=c=red:s=32x32', '-frames:v', '1', t / '_cover.jpg')
        ff(*tone, '-i', t / '_cover.jpg', '-map', '0:a', '-map', '1:v', '-c:a', 'libmp3lame', '-c:v', 'mjpeg', '-disposition:v', 'attached_pic', t / 'cover.mp3')
        (t / 'empty.mp4').write_bytes(b'')
        (t / 'broken.mov').write_bytes(b'\x00\x00\x00\x18ftypqt  ' + bytes(range(256)) * 8)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def p(self, name):
        return C.probe(self.tmp / name)

    def test_plain_mp4_is_browser_playable(self):
        i = self.p('plain.mp4')
        self.assertEqual((i['w'], i['h']), (64, 112)); self.assertAlmostEqual(i['fps'], 30, 2)
        self.assertTrue(i['has_audio']); self.assertTrue(i['web']); self.assertFalse(i['audio_only'])
        self.assertAlmostEqual(i['dur'], 2.0, delta=0.1); self.assertEqual(i['frames'], round(i['dur'] * 30))

    def test_rotation_swaps_the_display_size_once(self):
        i = self.p('rotated.mov')
        self.assertEqual(i['rotation'], 90)
        self.assertEqual((i['w'], i['h']), (64, 112), 'stored 112x64, shown upright')
        # ffmpeg itself rotates while decoding: the filters must not rotate a second time
        self.assertNotIn('transpose', C.source_filters(i)); self.assertNotIn('rotate', C.source_filters(i))

    def test_no_audio(self):
        i = self.p('silent.mp4')
        self.assertFalse(i['has_audio']); self.assertEqual(i['audio_streams'], 0)

    def test_several_audio_tracks(self):
        i = self.p('two_tracks.mkv')
        self.assertEqual(i['audio_streams'], 2); self.assertFalse(i['web'], 'MKV is not played by browsers')

    def test_variable_frame_rate_uses_the_real_cadence(self):
        i = self.p('vfr.mp4')
        self.assertTrue(i['vfr']); self.assertLess(i['fps'], 25); self.assertGreater(i['fps'], 5)

    def test_odd_size_gets_even_frames(self):
        i = self.p('odd.mkv')
        self.assertEqual((i['w'], i['h']), (65, 113))
        self.assertIn('crop=trunc(iw/2)*2:trunc(ih/2)*2', C.source_filters(i))

    def test_anamorphic_is_shown_with_square_pixels(self):
        i = self.p('anamorphic.mp4')
        self.assertAlmostEqual(i['sar'], 32 / 27, 3); self.assertEqual(i['w'], round(72 * 32 / 27)); self.assertFalse(i['web'])
        self.assertIn('setsar=1', C.source_filters(i))

    def test_gif_is_a_video_without_audio(self):
        i = self.p('anim.gif')
        self.assertFalse(i['audio_only']); self.assertFalse(i['has_audio']); self.assertAlmostEqual(i['fps'], 10, 1)

    def test_hdr_is_detected_and_tonemapped(self):
        i = self.p('hlg.mov')
        self.assertEqual(i['hdr'], 'hlg'); self.assertEqual(i['bit_depth'], 10); self.assertFalse(i['web'])
        self.assertIn('arib-std-b67', C.source_filters(i))
        self.assertNotIn('arib', C.source_filters(i, tonemap=False))

    def test_tonemap_without_zimg_never_fails(self):
        keep = C._filters
        try:
            C._filters = set()
            self.assertTrue(C.tonemap_chain({'hdr': 'pq'}).startswith('colorspace='))
        finally:
            C._filters = keep
        self.assertEqual(C.tonemap_chain({'hdr': None}), '')

    def test_audio_only_with_estimated_length(self):
        i = self.p('voice.aac')
        self.assertTrue(i['audio_only']); self.assertEqual((i['w'], i['h']), C.AUDIO_ONLY_SIZE)
        self.assertAlmostEqual(i['dur'], 2.0, delta=0.1)

    def test_cover_art_is_not_a_video(self):
        i = self.p('cover.mp3')
        self.assertTrue(i['audio_only']); self.assertTrue(i['has_audio'])

    def test_damaged_and_empty_files_have_clear_messages(self):
        with self.assertRaises(C.MediaError) as e: self.p('empty.mp4')
        self.assertIn('empty', str(e.exception))
        with self.assertRaises(C.MediaError) as e: self.p('broken.mov')
        self.assertIn('could not be read', str(e.exception))
        with self.assertRaises(C.MediaError) as e: self.p('missing.mp4')
        self.assertIn('does not exist', str(e.exception))

    def test_voiceover_background(self):
        from PIL import Image
        from studio.cut import voiceover_background
        out = voiceover_background(self.tmp / 'bg.png', 108, 192)
        im = Image.open(out); self.assertEqual(im.size, (108, 192)); self.assertEqual(im.mode, 'RGB')


if __name__ == '__main__':
    unittest.main()

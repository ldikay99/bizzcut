"""Media lists (`images` params mixing frames, clips, photos and folders) and people's comments (`comments` param of
comment-box / messages): parsing, still extraction, and rendering text and screenshot comments.

    .venv/Scripts/python -m unittest tests.test_media_comments -v
"""
import json, sys, tempfile, unittest
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import effects_pro  # noqa: E402,F401  (registers every effect)
from studio.common import fx  # noqa: E402
from tests.test_effects_catalog import H, W, frame_ctx  # noqa: E402

F = fx()
MAGENTA = (230, 20, 200)


def media_stills(spec, video):
    from studio.render import media_stills as ms   # lazily: studio.render also loads optional effect packs
    return ms(spec, video)


def resolve_refs(plan, video, fps):
    from studio.render import resolve_refs as rr
    return rr(plan, video, fps)


def solid(path, rgb, size=(120, 200)):
    Image.new('RGB', size, rgb).save(path); return str(path)


def tiny_video(path, n=30, fps=10):
    """A 64x64 video whose frame i is grey level 8 * i (so the frame read at a time is recognisable)."""
    wr = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*'mp4v'), fps, (64, 64))
    for i in range(n): wr.write(np.full((64, 64, 3), 8 * i, np.uint8))
    wr.release(); return str(path)


def render(name, clip, lt, ctx=None):
    e = F.Fx(dict(clip), 30); c = ctx or frame_ctx(); before = c.img.copy()
    for t in sorted({0.0, lt}):            # effects cache layouts on their first frame
        c.img = before.copy(); c.lt = t; c.t = t; c.frame = int(t * 30)
        F.EFFECTS[name][0](c, e)
    return before, c.img


def near(img, rgb, tol=0.08):
    """fraction of pixels close to an RGB colour"""
    return float((np.abs(img - np.float32(rgb) / 255).max(-1) < tol).mean())


class MediaListTest(unittest.TestCase):
    def test_items(self):
        self.assertEqual(F.media_items('@7.6|clip.mp4@3|C:/refs/folder| photo@2x.png |@-1|'),
                         [('', 7.6), ('clip.mp4', 3.0), ('C:/refs/folder', None), ('photo@2x.png', None), ('', -1.0)])
        self.assertEqual(F.media_items(''), []); self.assertEqual(F.media_items(None), [])

    def test_mixed_stills_and_cache(self):
        d = Path(tempfile.mkdtemp()); vid = tiny_video(d / 'cut.mp4')
        folder = d / 'pics'; folder.mkdir()
        solid(folder / 'b.png', (0, 0, 255)); solid(folder / 'a.jpg', (0, 255, 0))
        photo = solid(d / 'shot.png', MAGENTA, (300, 100))
        spec = f'@2|{photo}|{folder}|{d / "missing.png"}|{vid}@1'
        st = media_stills(spec, vid)
        self.assertEqual(len(st), 5, 'frame, photo, 2 folder images, clip frame (missing file skipped)')
        self.assertAlmostEqual(np.asarray(st[0]).mean(), 8 * 20, delta=6)      # frame 20 at 10 fps
        self.assertEqual(st[1].size, (300, 100)); self.assertEqual(st[1].getpixel((5, 5)), MAGENTA)
        self.assertGreater(np.asarray(st[2])[..., 1].mean(), 200)               # a.jpg (green) before b.png
        self.assertGreater(np.asarray(st[3])[..., 2].mean(), 200)
        self.assertAlmostEqual(np.asarray(st[4]).mean(), 8 * 10, delta=6)
        plan = resolve_refs([{'fx': 'orbit', 'images': spec}, {'fx': 'refs', 'images': str(folder)}], vid, 10)
        out = Path(plan[0]['images'])
        self.assertTrue(out.is_dir()); self.assertEqual(len(list(out.glob('*.png'))), 5)
        self.assertEqual(plan[0]['_spec'], spec)
        self.assertEqual(plan[1]['images'], str(folder), 'a single folder is used as it is')
        self.assertEqual(len(F.load_cards(str(out), [])), 5)
        again = resolve_refs([{'fx': 'orbit', 'images': spec}], vid, 10)
        self.assertEqual(again[0]['images'], str(out), 'cached by content')

    def test_live_refs_with_a_photo_in_the_list(self):
        d = Path(tempfile.mkdtemp()); vid = tiny_video(d / 'cut.mp4'); photo = solid(d / 'p.png', MAGENTA)
        spec = f'@1|{photo}'
        clip = {'fx': 'refs', 'start': 0, 'end': 2, 'images': spec, '_spec': spec, 'live': '1'}
        e = F.Fx(clip, 30); e.cards = media_stills(spec, vid)
        c = frame_ctx(); c.src = vid
        for t in (0.0, 0.6):
            c.lt = c.t = t; c.frame = int(t * 30); F.EFFECTS['refs'][0](c, e)
        self.assertIsNone(e.state['clips'][1], 'the photo stays a still card')


class CommentsParseTest(unittest.TestCase):
    def test_json(self):
        v = json.dumps([{'name': 'Ana Ruiz', 'handle': '@ana', 'text': 'how did you edit this?', 'avatar': 'C:/a.png'},
                        {'image': 'C:/shot.png'}, {'name': 'empty'}, 'just text', {'Author': 'Luis', 'Comment': 'wow'}])
        it = F.parse_comments(v)
        self.assertEqual(len(it), 4, 'the item with neither text nor image is dropped')
        self.assertEqual(it[0], {'name': 'Ana Ruiz', 'handle': '@ana', 'avatar': 'C:/a.png', 'text': 'how did you edit this?', 'image': ''})
        self.assertEqual(it[1]['image'], 'C:/shot.png'); self.assertEqual(it[2]['text'], 'just text')
        self.assertEqual((it[3]['name'], it[3]['text']), ('Luis', 'wow'), 'aliases, any case')

    def test_lines(self):
        it = F.parse_comments('Ana::love it|plain one\nLuis::where?::@3.5')
        self.assertEqual([(x['name'], x['text'], x['avatar']) for x in it], [('Ana', 'love it', ''), ('', 'plain one', ''), ('Luis', 'where?', '@3.5')])
        self.assertEqual(F.parse_comments(''), []); self.assertEqual(F.parse_comments(None), [])
        self.assertEqual(F.parse_comments('[not json'), [{'name': '', 'handle': '', 'avatar': '', 'text': '[not json', 'image': ''}])

    def test_initials_and_wrap(self):
        self.assertEqual(F.initials('Ana Ruiz Diaz'), 'AR'); self.assertEqual(F.initials('@juan'), 'J'); self.assertEqual(F.initials(''), '?')
        f = F.font('uim', 22)
        lines = F.wrap_text(f, 'one two three four five six seven eight nine ten eleven twelve', 120, 2)
        self.assertEqual(len(lines), 2); self.assertTrue(lines[-1].endswith('...'))
        self.assertTrue(all(f.getlength(x) <= 120 for x in lines))
        self.assertEqual(F.wrap_text(f, '', 100), [''])


class CommentsRenderTest(unittest.TestCase):
    def setUp(self):
        self.d = Path(tempfile.mkdtemp())
        self.shot = solid(self.d / 'comment.png', MAGENTA, (360, 140))
        self.face = solid(self.d / 'face.png', (20, 200, 230), (90, 90))

    def test_comment_box_list(self):
        comments = json.dumps([{'name': 'Ana', 'handle': '@ana', 'text': 'how did you make this??', 'avatar': self.face},
                               {'name': 'Luis', 'text': 'send me the effects please, I need them for my next reel'},
                               {'image': self.shot}])
        clip = {'fx': 'comment-box', 'start': 0, 'end': 3.5, 'comments': comments}
        before, after = render('comment-box', clip, 3.0)
        self.assertGreater(np.abs(after - before).mean(), 0.01)
        self.assertGreater(near(after, MAGENTA), 0.003, 'the screenshot shows inside the sheet')
        self.assertGreater(near(render('comment-box', clip, 1.0)[1], (20, 200, 230)), 0.0002, 'the avatar photo shows (before the list scrolls)')
        before0, early = render('comment-box', clip, 0.05)
        self.assertLess(near(early, MAGENTA), 0.0005, 'comments pop in one after another')

    def test_messages_people(self):
        comments = json.dumps([{'name': 'Marta', 'text': 'wait, which app is this'}, {'image': self.shot}])
        clip = {'fx': 'messages', 'start': 0, 'end': 3, 'comments': comments}
        before, after = render('messages', clip, 2.0)
        self.assertGreater(near(after, MAGENTA), 0.003, 'the screenshot is the notification')
        plain = render('messages', {'fx': 'messages', 'start': 0, 'end': 3, 'text': 'hi'}, 2.0)[1]
        self.assertFalse(np.allclose(plain, after))

    def test_missing_pictures_never_break(self):
        comments = json.dumps([{'name': 'Ana', 'text': 'hi', 'avatar': 'C:/nope/missing.png'}, {'image': 'C:/nope/shot.png', 'text': 'fallback'},
                               {'image': '@4'}])
        for name in ('comment-box', 'messages'):
            with self.subTest(effect=name):
                _, img = render(name, {'fx': name, 'start': 0, 'end': 3, 'comments': comments}, 2.5)
                self.assertTrue(np.isfinite(img).all()); self.assertEqual(img.shape, (H, W, 3))


if __name__ == '__main__':
    unittest.main()

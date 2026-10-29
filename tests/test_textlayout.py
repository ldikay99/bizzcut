"""Text in any script (vendor/textlayout.py): the algorithm the live preview mirrors (shared vectors in
web/test/fixtures/textruns.json, read by web/src/preview/textruns.test.ts), fallback per script, shaping and right-to-left.

REEL_WRITE_VECTORS=1 rewrites the vectors file after a deliberate change of the algorithm."""
import json, os, sys, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'vendor'))
import textlayout as TL  # noqa: E402

VECTORS = ROOT / 'web' / 'test' / 'fixtures' / 'textruns.json'
SAMPLES = ['HELLO Привет мир', 'مرحبا بالعالم 2024', 'שלום עולם!', 'नमस्ते दुनिया', 'สวัสดีชาวโลก', 'こんにちは世界', '你好世界',
           '안녕하세요 세계', 'Γειά σου κόσμε 😀👍🏽', 'Mixed: hello مرحبا world', 'é ñ', '🇪🇸🇯🇵 👨‍👩‍👧', 'ok (שלום) ok', '']
WORDS = [['Hello', 'world'], ['مرحبا', 'بالعالم', '2024'], ['שלום', 'world', 'עולם'], ['こんにちは', '世界', 'です'], ['สวัสดี', 'ครับ'],
         ['Привет', 'мир!'], ['नमस्ते', 'दुनिया'], ['A', '😀', 'B']]
TIMED = [[{'w': w, 's': i * 0.4, 'e': i * 0.4 + 0.3} for i, w in enumerate(ws)] for ws in
         [['one', 'two', 'three', 'four', 'five'], ['раз', 'два.', 'три', 'четыре'], ['こんにちは', '世界', 'です', 'ね', '今日は', 'いい', '天気'],
          ['مرحبا', 'بالعالم،', 'كيف', 'حالك؟'], ['नमस्ते', 'दुनिया।', 'आप', 'कैसे', 'हैं'], ['สวัสดีครับ', 'วันนี้', 'อากาศ', 'ดี']]]


def vectors():
    out = {'clusters': {s: TL.clusters(s) for s in SAMPLES},
           'direction': {s: [TL.direction(s[a]) for a, _ in TL.clusters(s)] for s in SAMPLES},
           'paraDir': {s: TL.para_dir(s) for s in SAMPLES}, 'noSpace': {s: TL.no_space(s) for s in SAMPLES},
           'hanFamily': [[s, lang, TL.han_family(s) if lang is None else None] for s in ['世界', 'こんにちは世界', '안녕 世界'] for lang in [None]],
           'visualOrder': [[d, p, TL.visual_order(TL.resolve_dirs(list(d), p), p)] for d, p in
                           [('LLL', 'L'), ('RRR', 'R'), ('RNR', 'R'), ('RLLR', 'R'), ('LRRL', 'L'), ('NRN', 'L'), ('RNLNR', 'R')]],
           'wordLayout': [[ws, [10 * (i + 1) for i in range(len(ws))], 5, list(TL.word_layout(ws, [10 * (i + 1) for i in range(len(ws))], 5))] for ws in WORDS],
           'chunks': [[t, [[round(a, 4), round(b, 4), [w['w'] for w in ch]] for a, b, ch in TL.chunk_words(t, 3)]] for t in TIMED],
           'fallbackRefs': [[w, it, b, cp, han, TL.fallback_refs(w, it, b, cp, han)] for w, it, b, cp, han in
                            [(860, False, 'sans', 0x0628, None), (900, False, 'cond', 0x0416, None), (400, True, 'serif', 0x03A9, None),
                             (700, False, 'mono', 0x0915, None), (640, False, 'sans', 0x4E16, 'Noto Sans JP'), (500, False, 'sans', 0x1F600, None),
                             (900, False, 'sans', 0x2605, None), (300, False, 'sans', 0x0E01, None)]]}
    out['breakUnits'] = {s: TL.break_units(s) for s in WRAP}
    out['wordLines'] = [[ws, [10 * (i + 1) for i in range(len(ws))], 5, m, [list(x) for x in TL.word_lines(ws, [10 * (i + 1) for i in range(len(ws))], 5, m, True)]] for ws in WORDS for m in (25, 40)]
    out['wrap'] = [[s, w, TL.wrap(s, lambda t: 10 * len(t), w)] for s in WRAP for w in (60, 120, 250)]
    return json.loads(json.dumps(out, ensure_ascii=False))


WRAP = ['Your title here and it is long', 'Привет мир, как дела сегодня', 'こんにちは、世界。今日はいい天気ですね', '你好世界（中文）测试',
        'مرحبا بالعالم كيف حالك اليوم', 'नमस्ते दुनिया आप कैसे हैं', 'สวัสดีชาวโลก วันนี้อากาศดี', 'Supercalifragilisticexpialidocious word', 'a  b']


class Vectors(unittest.TestCase):
    def test_shared_vectors(self):
        v = vectors()
        if os.environ.get('REEL_WRITE_VECTORS') == '1':
            VECTORS.parent.mkdir(exist_ok=True); VECTORS.write_text(json.dumps(v, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
        self.assertEqual(json.loads(VECTORS.read_text(encoding='utf-8')), v,
                         'the text layout changed: REEL_WRITE_VECTORS=1 to rewrite web/test/fixtures/textruns.json, then check the preview tests')

    def test_preview_table_matches(self):
        sys.path.insert(0, str(ROOT))
        from studio import fonts
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 's.ts'; fonts.gen_ts(p)
            self.assertEqual((ROOT / 'web' / 'src' / 'preview' / 'scripts.gen.ts').read_text(encoding='utf-8'), p.read_text(encoding='utf-8'),
                             'run: python -m studio.fonts gen-ts web/src/preview/scripts.gen.ts')


class Algorithm(unittest.TestCase):
    def test_clusters_keep_marks_flags_and_zwj(self):
        self.assertEqual(TL.clusters('éx'), [(0, 2), (2, 3)])
        self.assertEqual(len(TL.clusters('🇪🇸🇯🇵')), 2)
        self.assertEqual(len(TL.clusters('👨‍👩‍👧')), 1)
        self.assertEqual(len(TL.clusters('👍🏽')), 1)

    def test_rtl_words_run_from_the_right(self):
        xs, total = TL.word_layout(['שלום', 'עולם'], [40, 50], 10)
        self.assertEqual((xs, total), ([60, 0], 100))
        xs, _ = TL.word_layout(['abc', 'def'], [30, 30], 10)
        self.assertEqual(xs, [0, 40])

    def test_cjk_words_touch(self):
        xs, total = TL.word_layout(['こんにちは', '世界'], [100, 40], 12)
        self.assertEqual((xs, total), ([0, 100], 140))

    def test_chunks_break_on_script_punctuation(self):
        ws = [{'w': w, 's': i * 0.3, 'e': i * 0.3 + 0.2} for i, w in enumerate(['مرحبا،', 'كيف', 'حالك'])]
        self.assertEqual([[w['w'] for w in c[2]] for c in TL.chunk_words(ws, 3)], [['مرحبا،'], ['كيف', 'حالك']])

    def test_refs(self):
        self.assertEqual(TL.parse_ref('anton'), ('kind', 'anton'))
        self.assertEqual(TL.parse_ref('user:Mi Fuente'), ('user', 'Mi Fuente'))
        self.assertEqual(TL.parse_ref('Playfair Display:700i'), ('gf', 'Playfair Display', 700, True, None))
        self.assertEqual(TL.parse_ref('Noto Sans:900:w62.5'), ('gf', 'Noto Sans', 900, False, 62.5))
        if TL.catalog():
            self.assertEqual(TL.canonical('roboto:700'), 'Roboto:700')
            self.assertEqual(TL.canonical('Noto Emoji:900'), 'Noto Emoji:700')
            self.assertIsNone(TL.canonical('No Such Family'))


def have(ref):
    c = TL.canonical(ref)
    return bool(c) and any(os.path.isfile(os.path.join(d, TL.file_name(c))) for d in TL.cache_dirs())


class Drawing(unittest.TestCase):
    """Real faces: needs the fallback fonts (python -m studio.fonts setup); skipped without them."""

    def setUp(self):
        os.environ['REEL_FONT_FETCH'] = '0'
        TL._resolved.clear(); TL._chains.clear()

    def test_plain_latin_is_unchanged(self):
        from PIL import ImageFont
        f = TL.chain('anton', 64); ref = ImageFont.truetype(str(ROOT / 'vendor/fonts/Anton-Regular.ttf'), 64, layout_engine=ImageFont.Layout.BASIC)
        for s in ['HELLO WORLD', 'Avatar To', '1,234.5%']:
            self.assertTrue(f.plain(s))
            self.assertEqual(f.getlength(s), ref.getlength(s))
            self.assertEqual(f.getbbox(s, stroke_width=3), ref.getbbox(s, stroke_width=3))

    def test_block_fit_wrap_keeps_the_size(self):
        sys.path.insert(0, str(ROOT))
        from studio.motion import Block
        text = ['Your title here and it is long enough to need lines']
        shrink, wrap = Block(text, 200, 'montb', 950), Block(text, 200, 'montb', 950, fit='wrap')
        self.assertLess(shrink.size, 200); self.assertEqual(len(shrink.lines), 1)
        self.assertEqual(wrap.size, 200); self.assertGreater(len(wrap.lines), 2)
        self.assertTrue(all(w <= 950 for _, _, w, _ in wrap.lines))
        one = Block(['Supercalifragilisticexpialidocious'], 300, 'montb', 950, fit='wrap')   # one word: shrinks
        self.assertLess(one.size, 300); self.assertEqual(len(one.lines), 1)

    @unittest.skipUnless(have('Noto Sans:900:w62.5') and have('Noto Sans Arabic:900'), 'fallback fonts not fetched')
    def test_fallback_and_shaping(self):
        from PIL import Image, ImageDraw
        f = TL.chain('anton', 64)
        rs = f.runs('HI Привет')
        self.assertEqual([r.ref for r in rs], [None, 'Noto Sans:900:w62.5'])
        rs = f.runs('مرحبا بالعالم')
        self.assertTrue(all(r.dir == 'rtl' for r in rs))
        self.assertEqual(rs[0].text, 'بالعالم')                      # the second word is drawn first (leftmost)
        if TL.HAVE_RAQM:                                              # joined letters: narrower than isolated forms
            iso = sum(TL.face(rs[0].font.path).at(64).getlength(ch) for ch in 'بالعالم')
            self.assertLess(rs[0].adv, iso)
        im = Image.new('L', (900, 120)); ImageDraw.Draw(im).text((10, 10), 'HI Привет مرحبا 😀', font=f, fill=255, stroke_width=2)
        self.assertGreater(im.getextrema()[1], 0)
        bb = f.getbbox('HI Привет مرحبا')
        self.assertGreater(bb[2], f.getlength('HI '))


if __name__ == '__main__':
    unittest.main()

"""REEL_PATH_MAP in the engine: a Windows project read in a container (same cases as server/test/pathmap.test.ts).

    .venv/Scripts/python -m unittest tests.test_pathmap -v
"""
import json, os, shutil, sys, tempfile, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from studio import pathmap as PM  # noqa: E402

CONTAINER = ('C:/Users/Jonathan Paredes/Videos=/media;C:/Users/Jonathan Paredes/reel-studio-stable/library=/app/library;'
             'C:/Users/*/reel-studio*/library=/app/library;C:/Users/Jonathan Paredes/Documents=/host/documents')


class SinglePaths(unittest.TestCase):
    m = PM.PathMap(CONTAINER)

    def test_parse(self):
        r = PM.parse(' C:\\Users\\me\\Videos\\ = /media/ ;\n/old/root=/new ; broken ; =x')
        self.assertEqual([(x.frm, x.to, x.win, x.wildcard) for x in r],
                         [('C:/Users/me/Videos', '/media', True, False), ('/old/root', '/new', False, False)])
        self.assertTrue(PM.PathMap('').empty)

    def test_windows_paths_any_case_any_slash_whole_segments(self):
        m = self.m
        self.assertEqual(m.local_path('C:/Users/Jonathan Paredes/videos/laura_02.studio/words_out.json'), '/media/laura_02.studio/words_out.json')
        self.assertEqual(m.local_path('C:\\Users\\Jonathan Paredes\\Videos\\laura_02.mp4'), '/media/laura_02.mp4')
        self.assertEqual(m.local_path('c:/users/jonathan paredes/VIDEOS'), '/media')
        self.assertEqual(m.local_path('C:/Users/Jonathan Paredes/Videos2/x.mp4'), 'C:/Users/Jonathan Paredes/Videos2/x.mp4')
        self.assertEqual(m.local_path('relative/words_out.json'), 'relative/words_out.json')

    def test_wildcards_and_first_match(self):
        m = self.m
        self.assertEqual(m.local_path('C:/Users/Jonathan Paredes/reel-studio/library/music/mixkit/452-playboi.mp3'), '/app/library/music/mixkit/452-playboi.mp3')
        self.assertEqual(m.local_path('C:/Users/other/reel-studio-wt-x/library/sfx/a.wav'), '/app/library/sfx/a.wav')
        self.assertEqual(m.local_path('C:/Users/a/b/reel-studio/library/x'), 'C:/Users/a/b/reel-studio/library/x')

    def test_store_uses_first_exact_entry(self):
        m = self.m
        self.assertEqual(m.store_path('/media/laura_02.studio/plan.json'), 'C:/Users/Jonathan Paredes/Videos/laura_02.studio/plan.json')
        self.assertEqual(m.store_path('/app/library/music/mixkit/452-playboi.mp3'),
                         'C:/Users/Jonathan Paredes/reel-studio-stable/library/music/mixkit/452-playboi.mp3')
        self.assertEqual(m.store_path('/mediax/a.mp4'), '/mediax/a.mp4')

    def test_reverse_map_on_windows(self):
        w = PM.PathMap('/media=C:/Users/me/Videos')
        self.assertEqual(w.local_path('/media/a.studio/words_out.json'), 'C:/Users/me/Videos/a.studio/words_out.json')
        self.assertEqual(w.store_path('C:\\Users\\Me\\Videos\\a.mp4'), '/media/a.mp4')


class JsonValues(unittest.TestCase):
    def test_plan_round_trip(self):
        m = PM.PathMap(CONTAINER)
        plan = {'music': {'file': 'C:/Users/Jonathan Paredes/reel-studio-stable/library/music/mixkit/452-playboi.mp3'},
                'effects': [
                    {'fx': 'cutaway', 'images': 'C:/Users/Jonathan Paredes/Documents/out/film (vertical).mp4@36.5|@14.167|C:\\Users\\Jonathan Paredes\\Videos\\b.png'},
                    {'fx': 'captions', 'words': 'C:/Users/Jonathan Paredes/videos/laura_02.studio/words_out.json'},
                    {'fx': 'messages', 'comments': json.dumps([{'avatar': 'C:/Users/Jonathan Paredes/Videos/ana.jpg'}])},
                    {'fx': 'text', 'text': 'C:/ is a drive', 'n': 3}]}
        loc = m.to_local(plan)
        self.assertEqual(loc['music']['file'], '/app/library/music/mixkit/452-playboi.mp3')
        self.assertEqual(loc['effects'][0]['images'], '/host/documents/out/film (vertical).mp4@36.5|@14.167|/media/b.png')
        self.assertEqual(loc['effects'][1]['words'], '/media/laura_02.studio/words_out.json')
        self.assertEqual(json.loads(loc['effects'][2]['comments'])[0]['avatar'], '/media/ana.jpg')
        self.assertIs(loc['effects'][3], plan['effects'][3])
        self.assertIn('C:/', plan['effects'][1]['words'])
        back = m.to_store(loc)
        self.assertEqual(back['effects'][1]['words'], 'C:/Users/Jonathan Paredes/Videos/laura_02.studio/words_out.json')
        self.assertEqual(m.to_local(back), loc)

    def test_identity_without_map(self):
        v = {'a': 'C:/x/y'}
        self.assertIs(PM.PathMap(None).to_local(v), v)


class EngineBoundary(unittest.TestCase):
    """load_json / save_json and the plan loader of the renderer use REEL_PATH_MAP from the environment."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix='rs_pathmap_')); self.old = os.environ.get('REEL_PATH_MAP')
        os.environ['REEL_PATH_MAP'] = f'Z:/Old PC/Videos={self.tmp.as_posix()}'

    def tearDown(self):
        if self.old is None: os.environ.pop('REEL_PATH_MAP', None)
        else: os.environ['REEL_PATH_MAP'] = self.old
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_load_and_save_json(self):
        from studio.common import load_json, save_json
        f = self.tmp / 'analysis.json'
        f.write_text(json.dumps({'video': 'Z:\\Old PC\\Videos\\clip.mp4', 'sheets': ['Z:/Old PC/Videos/clip.studio/sheets/1.png']}), encoding='utf-8')
        a = load_json(f)
        self.assertEqual(a['video'], f'{self.tmp.as_posix()}/clip.mp4')
        save_json(f, a)
        self.assertEqual(json.loads(f.read_text(encoding='utf-8'))['video'], 'Z:/Old PC/Videos/clip.mp4')

    def test_render_plan_loader(self):
        from studio import render as R
        p = self.tmp / 'plan.json'
        p.write_text(json.dumps({'music': {'file': 'Z:/Old PC/Videos/song.mp3'},
                                 'effects': [{'fx': 'captions', 'start': 0, 'end': 1, 'words': 'Z:/Old PC/Videos/clip.studio/words_out.json'}]}), encoding='utf-8')
        self.assertEqual(R.plan_meta(str(p))['music']['file'], f'{self.tmp.as_posix()}/song.mp3')
        self.assertEqual(R.load_plan(str(p))[0]['words'], f'{self.tmp.as_posix()}/clip.studio/words_out.json')

    def test_rewrite_migration(self):
        proj = self.tmp / 'clip.studio'; (proj / 'versions').mkdir(parents=True)
        (proj / 'plan.json').write_text(json.dumps({'effects': [{'fx': 'captions', 'words': 'Z:/Old PC/Videos/clip.studio/words_out.json'}]}), encoding='utf-8')
        (proj / 'versions' / 'a.json').write_text(json.dumps({'effects': [{'fx': 'text', 'text': 'hi'}]}), encoding='utf-8')
        self.assertEqual(PM.rewrite(self.tmp, dry_run=True, log=lambda *_: None), 1)
        self.assertIn('Z:/Old PC', (proj / 'plan.json').read_text(encoding='utf-8'))
        self.assertEqual(PM.rewrite(self.tmp, log=lambda *_: None), 1)
        self.assertEqual(json.loads((proj / 'plan.json').read_text(encoding='utf-8'))['effects'][0]['words'], f'{self.tmp.as_posix()}/clip.studio/words_out.json')
        self.assertEqual(PM.rewrite(self.tmp, log=lambda *_: None), 0)


if __name__ == '__main__':
    unittest.main()

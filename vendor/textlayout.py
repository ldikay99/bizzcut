"""Text in any script for the engine: font references, glyph-by-glyph fallback per script, shaping, right-to-left.

fx.font(ref, size) returns a ChainFont: a Pillow FreeTypeFont of the primary face, so every ImageDraw.text, getbbox
and getlength call keeps working, that lays a string out in runs when the primary face lacks a character or the
text needs shaping. Plain text the primary face covers takes the old path unchanged (BASIC layout: whole-pixel
advances, no kerning), which is what the live preview (web/src/preview/fonts.ts) reproduces pixel for pixel.

Font references (the `font` param of every text effect, docs/CONTRACT.md):
  * a bundled kind: anton, bold, serif, mono, hand, ui, uim, uib, mont, monts, montb, didone, didoneb, didonei
  * any family of the free catalogue (vendor/fonts/catalog.json): "Roboto", "Roboto:700", "Playfair Display:700i",
    "Noto Sans:900:w62.5" (weight, i = italic, w = width axis); downloaded once into the font cache
  * a font the user uploaded to the project: "user:<name>" (the project's fonts/ folder)

Layout of a string (the same algorithm as web/src/preview/textruns.ts; tests/test_textlayout.py checks vectors):
  1. clusters: a base character with its marks, joiners, variation selectors, emoji modifiers and ZWJ sequences
  2. each cluster takes the first face that has all its characters: the primary, the fallback of its script
     (SCRIPTS), the base fallback (Noto Sans / Serif / Mono at the primary's weight), Noto Emoji; none -> primary
  3. direction: right-to-left scripts are R, other letters and digits L, the rest neutral (a neutral between two
     clusters of the same direction takes it, else the paragraph's: the direction of the first strong cluster)
  4. runs: consecutive clusters with the same face and direction; a run is shaped (libraqm) when it is R or holds a
     script that needs shaping, else drawn with BASIC like plain text
  5. visual order: levels 0 / 1 / 2 (L runs in an R paragraph stay in order inside the reversed line)
  6. pen positions are whole pixels: a BASIC run advances by its rounded glyph advances, a shaped run by its rounded
     total advance
Without libraqm (Pillow built without it) shaped runs fall back to BASIC with R runs reversed, and `degraded()` says
why, so the problem is reported instead of drawn silently wrong.
"""
import json, math, os, re, sys, threading, unicodedata


def _preload_fribidi():
    """Windows: Pillow's libraqm loads FriBiDi by its bare name, and a venv's python.exe only launches the base
    interpreter, so a fribidi-0.dll in the venv is not found; loaded by its full path first, it is (setup_env.py puts it
    in the venv's Scripts folder). Also done by studio/__init__.py; here for code that imports this module alone."""
    if sys.platform != 'win32':
        return
    import ctypes
    for d in (os.path.dirname(sys.executable), os.path.join(sys.prefix, 'Scripts')):
        f = os.path.join(d, 'fribidi-0.dll')
        if os.path.exists(f):
            try:
                ctypes.CDLL(f)
            except OSError:
                pass
            return


# before Pillow's font module: it tries FriBiDi when it loads
_preload_fribidi()

from PIL import Image, ImageFont, ImageChops, features  # noqa: E402

ROOT = os.path.dirname(os.path.abspath(__file__))
FONT_DIR = os.path.join(ROOT, 'fonts')
BASIC, RAQM = ImageFont.Layout.BASIC, ImageFont.Layout.RAQM
HAVE_RAQM = bool(features.check('raqm'))

# ---------- scripts: (name, ranges, fallback families, flags) ----------
# flags: r = right to left, s = needs shaping, n = written without spaces between words (captions join, lines break
# between clusters). The first family is the fallback; 'han' picks its family by language (HAN_BY_LANG).
SCRIPTS = [
    ('arabic', [(0x0600, 0x06FF), (0x0750, 0x077F), (0x0870, 0x08FF), (0xFB50, 0xFDFF), (0xFE70, 0xFEFF), (0x10E60, 0x10E7F), (0x1EE00, 0x1EEFF)], ['Noto Sans Arabic'], 'rs'),
    ('hebrew', [(0x0590, 0x05FF), (0xFB1D, 0xFB4F)], ['Noto Sans Hebrew'], 'rs'),
    ('syriac', [(0x0700, 0x074F), (0x0860, 0x086F)], ['Noto Sans Syriac'], 'rs'),
    ('thaana', [(0x0780, 0x07BF)], ['Noto Sans Thaana'], 'rs'),
    ('nko', [(0x07C0, 0x07FF)], ['Noto Sans NKo'], 'rs'),
    ('samaritan', [(0x0800, 0x085F)], ['Noto Sans Samaritan'], 'rs'),
    ('devanagari', [(0x0900, 0x097F), (0xA8E0, 0xA8FF)], ['Noto Sans Devanagari'], 's'),
    ('bengali', [(0x0980, 0x09FF)], ['Noto Sans Bengali'], 's'),
    ('gurmukhi', [(0x0A00, 0x0A7F)], ['Noto Sans Gurmukhi'], 's'),
    ('gujarati', [(0x0A80, 0x0AFF)], ['Noto Sans Gujarati'], 's'),
    ('oriya', [(0x0B00, 0x0B7F)], ['Noto Sans Oriya'], 's'),
    ('tamil', [(0x0B80, 0x0BFF)], ['Noto Sans Tamil'], 's'),
    ('telugu', [(0x0C00, 0x0C7F)], ['Noto Sans Telugu'], 's'),
    ('kannada', [(0x0C80, 0x0CFF)], ['Noto Sans Kannada'], 's'),
    ('malayalam', [(0x0D00, 0x0D7F)], ['Noto Sans Malayalam'], 's'),
    ('sinhala', [(0x0D80, 0x0DFF)], ['Noto Sans Sinhala'], 's'),
    ('thai', [(0x0E00, 0x0E7F)], ['Noto Sans Thai'], 'sn'),
    ('lao', [(0x0E80, 0x0EFF)], ['Noto Sans Lao'], 'sn'),
    ('tibetan', [(0x0F00, 0x0FFF)], ['Noto Serif Tibetan'], 's'),
    ('myanmar', [(0x1000, 0x109F), (0xA9E0, 0xA9FF), (0xAA60, 0xAA7F)], ['Noto Sans Myanmar'], 'sn'),
    ('georgian', [(0x10A0, 0x10FF), (0x1C90, 0x1CBF), (0x2D00, 0x2D2F)], ['Noto Sans Georgian'], ''),
    ('armenian', [(0x0530, 0x058F)], ['Noto Sans Armenian'], ''),
    ('ethiopic', [(0x1200, 0x139F), (0x2D80, 0x2DDF)], ['Noto Sans Ethiopic'], 's'),
    ('khmer', [(0x1780, 0x17FF), (0x19E0, 0x19FF)], ['Noto Sans Khmer'], 'sn'),
    ('hangul', [(0x1100, 0x11FF), (0x3130, 0x318F), (0xA960, 0xA97F), (0xAC00, 0xD7FF)], ['Noto Sans KR'], ''),
    ('kana', [(0x3040, 0x30FF), (0x31F0, 0x31FF), (0xFF66, 0xFF9F)], ['Noto Sans JP'], 'n'),
    ('han', [(0x2E80, 0x2FDF), (0x3000, 0x303F), (0x3190, 0x319F), (0x31C0, 0x31EF), (0x3200, 0x33FF), (0x3400, 0x4DBF),
             (0x4E00, 0x9FFF), (0xF900, 0xFAFF), (0xFE30, 0xFE4F), (0xFF00, 0xFF65), (0xFFA0, 0xFFEF), (0x20000, 0x323AF)], ['Noto Sans SC'], 'n'),
    ('emoji', [(0x1F000, 0x1FAFF), (0x2190, 0x21FF), (0x2300, 0x23FF), (0x25A0, 0x27BF), (0x2900, 0x297F), (0x2B00, 0x2BFF)],
     ['Noto Emoji', 'Noto Sans Symbols 2', 'Noto Sans Symbols'], 's'),
]
HAN_BY_LANG = {'ja': 'Noto Sans JP', 'ko': 'Noto Sans KR', 'zh-tw': 'Noto Sans TC', 'zh-hant': 'Noto Sans TC', 'zh-hk': 'Noto Sans HK'}
EMOJI_FAMILY = 'Noto Emoji'
# base fallback per build of the primary: Latin, Cyrillic, Greek and whatever no script entry names
BASE_FAMILY = {'sans': ('Noto Sans', None), 'serif': ('Noto Serif', None), 'mono': ('Noto Sans Mono', None), 'cond': ('Noto Sans', 62.5)}

# bundled kinds: (file, variation axes or None, weight, italic, build) - the weight / build choose the fallbacks
KINDS = {
    'bold': ('ArchivoBlack-Regular.ttf', None, 900, False, 'sans'), 'serif': ('InstrumentSerif-Italic.ttf', None, 400, True, 'serif'),
    'mono': ('SpaceMono-Bold.ttf', None, 700, False, 'mono'), 'hand': ('PermanentMarker-Regular.ttf', None, 700, False, 'sans'),
    'ui': ('Inter.ttf', (24, 640), 640, False, 'sans'), 'uim': ('Inter.ttf', (24, 540), 540, False, 'sans'),
    'uib': ('Inter.ttf', (32, 860), 860, False, 'sans'), 'anton': ('Anton-Regular.ttf', None, 900, False, 'cond'),
    'mont': ('Montserrat.ttf', (700,), 700, False, 'sans'), 'monts': ('Montserrat.ttf', (600,), 600, False, 'sans'),
    'montb': ('Montserrat.ttf', (800,), 800, False, 'sans'), 'didone': ('PlayfairDisplay.ttf', (500,), 500, False, 'serif'),
    'didoneb': ('PlayfairDisplay.ttf', (800,), 800, False, 'serif'), 'didonei': ('PlayfairDisplay-Italic.ttf', (500,), 500, True, 'serif'),
}
# when a catalogue family cannot be had (offline, no licence), the bundled kind of the same category and weight
SUBSTITUTE = {'Serif': ('didone', 'didoneb'), 'Display': ('anton', 'anton'), 'Handwriting': ('hand', 'hand'),
              'Monospace': ('mono', 'mono'), 'Sans Serif': ('ui', 'uib')}


def bucket(w):
    """Fallback weights come in three steps so a few files serve every primary: 400, 700, 900."""
    return 400 if w < 550 else 700 if w < 750 else 900


def _flatten():
    starts, ends, idx = [], [], []
    rows = sorted((a, b, i) for i, (_, rs, _, _) in enumerate(SCRIPTS) for a, b in rs)
    for a, b, i in rows: starts.append(a); ends.append(b); idx.append(i)
    return starts, ends, idx


_STARTS, _ENDS, _IDX = _flatten()


def script_of(cp):
    """Index into SCRIPTS of a code point, or -1 (Latin, Cyrillic, Greek, symbols the base fallback covers)."""
    import bisect
    k = bisect.bisect_right(_STARTS, cp) - 1
    return _IDX[k] if k >= 0 and cp <= _ENDS[k] else -1


def _flags(cp):
    i = script_of(cp); return SCRIPTS[i][3] if i >= 0 else ''


# ---------- character classes (kept identical to the preview's: tests compare) ----------
def is_extend(ch, prev):
    """Does `ch` stay in the cluster of the character before it?"""
    cp = ord(ch)
    if prev is None: return False
    if prev == '‍': return True                                          # ZWJ joins the next character
    if cp in (0x200C, 0x200D) or 0xFE00 <= cp <= 0xFE0F or 0xE0100 <= cp <= 0xE01EF or 0x1F3FB <= cp <= 0x1F3FF or 0xE0020 <= cp <= 0xE007F:
        return True
    if 0x1F1E6 <= cp <= 0x1F1FF and 0x1F1E6 <= ord(prev) <= 0x1F1FF: return None   # regional indicator pairs: decided by count
    return unicodedata.category(ch)[0] == 'M'


def clusters(s):
    """[(start, end)] of grapheme-like clusters (see is_extend; regional indicators pair up)."""
    out = []; ri = 0
    for i, ch in enumerate(s):
        prev = s[i - 1] if i else None
        ext = is_extend(ch, prev)
        if ext is None:                                                         # second of a flag pair joins
            ext = ri % 2 == 1
        cp = ord(ch)
        ri = ri + 1 if 0x1F1E6 <= cp <= 0x1F1FF else 0
        if ext and out: out[-1][1] = i + 1
        else: out.append([i, i + 1])
    return [(a, b) for a, b in out]


def direction(ch):
    """'R', 'L' or 'N' of a cluster's base character."""
    cat = unicodedata.category(ch)
    if cat[0] in 'LN':
        return 'R' if 'r' in _flags(ord(ch)) else 'L'
    return 'N'


IGNORABLE = re.compile('[‌‍︀-️\U000e0100-\U000e01ef]')


def no_space(s):
    """True when the text is written without spaces between words (CJK, Thai, Lao, Khmer, Myanmar)."""
    for ch in s:
        if not ch.isspace() and 'n' in _flags(ord(ch)): return True
    return False


def para_dir(s):
    for ch in s:
        d = direction(ch)
        if d != 'N': return d
    return 'L'


def visual_order(dirs, para):
    """Indices of units (runs or words) in visual order from their resolved directions, levels 0/1/2."""
    if para == 'L': lv = [0 if d == 'L' else 1 for d in dirs]
    else: lv = [1 if d == 'R' else 2 for d in dirs]
    order = list(range(len(dirs)))
    for level in range(max(lv, default=0), 0, -1):
        i = 0
        while i < len(order):
            if lv[order[i]] >= level:
                j = i
                while j < len(order) and lv[order[j]] >= level: j += 1
                order[i:j] = order[i:j][::-1]; i = j
            else:
                i += 1
    return order


def resolve_dirs(dirs, para):
    """Neutral units take the direction of their neighbours when both agree, else the paragraph's."""
    out = list(dirs); n = len(dirs)
    for i, d in enumerate(dirs):
        if d != 'N': continue
        prev = next((dirs[j] for j in range(i - 1, -1, -1) if dirs[j] != 'N'), para)
        nxt = next((dirs[j] for j in range(i + 1, n) if dirs[j] != 'N'), para)
        out[i] = prev if prev == nxt else para
    return out


# ---------- font references ----------
_REF = re.compile(r'^(?P<family>[^:]+?)(?::(?P<w>\d{3})?(?P<i>i)?)?(?::w(?P<wd>\d+(?:\.\d+)?))?$')


def parse_ref(ref):
    """'Family[:700][i][:w62.5]' -> (family, weight or None, italic, width or None); kinds and user: refs as is."""
    ref = str(ref or '').strip()
    if ref in KINDS: return ('kind', ref)
    if ref.startswith('user:'): return ('user', ref[5:])
    if ref.lower().endswith(':italic'): ref = ref[:-7] + ':i'
    m = _REF.match(ref)
    if not m: return None
    return ('gf', m['family'].strip(), int(m['w']) if m['w'] else None, bool(m['i']), float(m['wd']) if m['wd'] else None)


_catalog = None
def catalog():
    """family (lower case) -> entry of vendor/fonts/catalog.json (empty when missing)."""
    global _catalog
    if _catalog is None:
        try:
            with open(os.path.join(FONT_DIR, 'catalog.json'), encoding='utf-8') as fh: doc = json.load(fh)
            _catalog = {f['f'].lower(): f for f in doc['families']}
        except (OSError, ValueError, KeyError):
            _catalog = {}
    return _catalog


def canonical(ref):
    """A catalogue ref with its family spelled as in the catalogue and the weight / italic / width it really has:
    'roboto:650' -> 'Roboto:700'. None when the family is not in the catalogue."""
    p = parse_ref(ref)
    if not p or p[0] != 'gf': return None
    _, fam, w, it, wd = p
    e = catalog().get(fam.lower())
    if not e: return None
    styles = e['w']                                                            # ['400', '700', '400i', ...]
    want = w or 400
    ups = [int(s) for s in styles if not s.endswith('i')]; its = [int(s[:-1]) for s in styles if s.endswith('i')]
    pool = its if it and its else ups or its
    it = bool(it and its) or not ups
    best = min(pool, key=lambda x: (abs(x - want), x)) if pool else 400
    ax = dict((a['t'], (a['min'], a['max'])) for a in e.get('a', []))
    if wd is not None:
        if 'wdth' in ax: wd = min(max(wd, ax['wdth'][0]), ax['wdth'][1])
        else: wd = None
    if wd is not None and abs(wd - 100) < 1e-6: wd = None
    out = f"{e['f']}:{best}{'i' if it else ''}"
    return out + (f':w{wd:g}' if wd is not None else '')


def slug(family):
    return re.sub(r'[^a-z0-9]+', '-', family.lower()).strip('-')


def file_name(cref):
    """'Noto Sans:900:w62.5' -> 'noto-sans/900-w62.5.ttf' (inside a cache dir)."""
    _, fam, w, it, wd = parse_ref(cref)
    return f"{slug(fam)}/{w}{'i' if it else ''}{f'-w{wd:g}' if wd else ''}.ttf"


def state_dir():
    if os.environ.get('REEL_STATE_DIR'): return os.environ['REEL_STATE_DIR']
    if sys.platform == 'win32' and os.environ.get('LOCALAPPDATA'): return os.path.join(os.environ['LOCALAPPDATA'], 'reel-studio')
    return os.path.join(os.path.expanduser('~'), '.reel-studio')


def cache_dirs():
    """Where downloaded fonts are looked for: the setup cache (vendor/fonts/cache, also in the Docker image) and the
    server's state (REEL_FONT_CACHE, default <state>/fonts), where new downloads go."""
    return [os.path.join(FONT_DIR, 'cache'), write_dir()]


def write_dir():
    return os.environ.get('REEL_FONT_CACHE') or os.path.join(state_dir(), 'fonts')


# the project whose user fonts `user:` refs name, and its language (picks the Han fallback: ja, ko, zh-TW); kept in the
# environment too, so render worker processes see it however they are started
_project = {'dir': os.environ.get('REEL_PROJECT_DIR') or None, 'lang': (os.environ.get('REEL_TEXT_LANG') or '').lower() or None}
def set_context(project_dir=None, lang=None):
    _project['dir'] = str(project_dir) if project_dir else None
    _project['lang'] = (str(lang).lower() if lang else None)
    os.environ['REEL_PROJECT_DIR'] = _project['dir'] or ''; os.environ['REEL_TEXT_LANG'] = _project['lang'] or ''
    _chains.clear(); _resolved.clear()


def user_font_path(name, project_dir=None):
    d = project_dir or _project['dir']
    if not d or not re.fullmatch(r'[\w.-]{1,80}', name, re.UNICODE) or name.startswith('.'): return None
    for ext in ('.ttf', '.otf'):
        p = os.path.join(d, 'fonts', name + ext)
        if os.path.isfile(p): return p
    return None


_warned = set()
def warn(msg):
    if msg in _warned: return
    _warned.add(msg)
    print(f'fonts: {msg}', file=sys.stderr)


_resolved = {}
_lock = threading.Lock()
def resolve(ref, fetch=None):
    """ref -> (path, axes, weight, italic, build, substitute kind or None) or None. Downloads catalogue fonts on first
    use unless REEL_FONT_FETCH=0; a family that cannot be had becomes the bundled kind of its category."""
    p = parse_ref(ref)
    if p is None: return None
    if p[0] == 'kind':
        f, axes, w, it, b = KINDS[p[1]]; return (os.path.join(FONT_DIR, f), axes, w, it, b, None)
    if p[0] == 'user':
        path = user_font_path(p[1])
        if not path: warn(f'user font {p[1]!r} not found in the project'); return resolve('uib')
        w, it, b = face_info(path); return (path, None, w, it, b, None)
    key = (ref, _project['dir'])
    if key in _resolved: return _resolved[key]
    c = canonical(ref)
    out = None
    if c:
        rel = file_name(c)
        path = next((os.path.join(d, rel) for d in cache_dirs() if os.path.isfile(os.path.join(d, rel))), None)
        if path is None and (fetch if fetch is not None else os.environ.get('REEL_FONT_FETCH', '1') != '0'):
            try:
                import fontfetch
                with _lock: path = fontfetch.ensure(c)
            except Exception as ex:                                            # offline, no licence: substitute
                warn(f'{c}: {ex}')
        if path:
            _, fam, w, it, _ = parse_ref(c); e = catalog().get(fam.lower(), {})
            build = {'Serif': 'serif', 'Monospace': 'mono'}.get(e.get('c'), 'sans')
            out = (path, None, w, it, build, None)
        else:
            e = catalog().get(parse_ref(c)[1].lower(), {})
            reg, bold = SUBSTITUTE.get(e.get('c'), SUBSTITUTE['Sans Serif'])
            kind = bold if (parse_ref(c)[2] or 400) >= 600 else reg
            r = resolve(kind); out = r[:5] + (kind,)
    _resolved[key] = out
    return out


def face_info(path):
    """(weight, italic, build) of a font file from its OS/2, post and PANOSE tables (user fonts)."""
    try:
        from fontTools.ttLib import TTFont
        f = TTFont(path, lazy=True, fontNumber=0)
        os2 = f['OS/2'] if 'OS/2' in f else None
        w = int(os2.usWeightClass) if os2 else 400
        it = bool(os2 and os2.fsSelection & 1) or ('post' in f and f['post'].italicAngle != 0)
        build = 'sans'
        if 'post' in f and f['post'].isFixedPitch: build = 'mono'
        elif os2 is not None and getattr(os2, 'panose', None) is not None and os2.panose.bFamilyType == 2 and 2 <= os2.panose.bSerifStyle <= 10:
            build = 'serif'
        return max(100, min(900, w)), it, build
    except Exception:
        return 400, False, 'sans'


_cmaps = {}
def cmap(path):
    """Code points a font file maps (cached per file)."""
    s = _cmaps.get(path)
    if s is None:
        try:
            from fontTools.ttLib import TTFont
            f = TTFont(path, lazy=True, fontNumber=0)
            s = frozenset(f.getBestCmap() or {})
        except Exception:
            s = frozenset()
        _cmaps[path] = s
    return s


# ---------- fallback chain ----------
def fallback_refs(weight, italic, build, cp, han=None):
    """Catalogue refs to try, in order, for a character the primary lacks (`han`: the family for Han characters)."""
    w = bucket(weight); out = []
    i = script_of(cp)
    if i >= 0:
        name, _, fams, _ = SCRIPTS[i]
        if name == 'han': fams = [han or han_family()]
        for fam in fams:
            ref = f'{fam}:{w}'
            if fam == EMOJI_FAMILY: ref = f'{fam}:{min(w, 700)}'
            out.append(ref)
    fam, wd = BASE_FAMILY.get(build, BASE_FAMILY['sans'])
    it = 'i' if italic and build in ('sans', 'serif') else ''
    out.append(f'{fam}:{w}{it}' + (f':w{wd:g}' if wd else ''))
    if EMOJI_FAMILY not in (f.split(':')[0] for f in out): out.append(f'{EMOJI_FAMILY}:{min(w, 700)}')
    return out


def han_family(s=''):
    """Han characters take the project's language (ja, ko, zh-TW...); without one, Japanese when the text has kana,
    Korean when it has Hangul, else Simplified Chinese."""
    lang = _project['lang'] or ''
    fam = HAN_BY_LANG.get(lang) or HAN_BY_LANG.get(lang.split('-')[0])
    if fam: return fam
    if lang.startswith('zh'): return 'Noto Sans SC'
    for ch in s:
        n = SCRIPTS[script_of(ord(ch))][0] if script_of(ord(ch)) >= 0 else ''
        if n == 'kana': return 'Noto Sans JP'
        if n == 'hangul': return 'Noto Sans KR'
    return 'Noto Sans SC'


class Face:
    """A font file at the engine's settings: one Pillow font per (size, layout)."""
    __slots__ = ('path', 'axes', 'fonts')

    def __init__(self, path, axes):
        self.path, self.axes, self.fonts = path, axes, {}

    def at(self, size, layout=BASIC):
        k = (size, layout)
        f = self.fonts.get(k)
        if f is None:
            f = ImageFont.truetype(self.path, size, layout_engine=layout if (layout == BASIC or HAVE_RAQM) else BASIC)
            if self.axes:
                try: f.set_variation_by_axes(list(self.axes))
                except Exception: pass
            self.fonts[k] = f
        return f


_faces = {}
def face(path, axes=None):
    k = (path, axes)
    if k not in _faces: _faces[k] = Face(path, axes)
    return _faces[k]


SHAPE = re.compile('[̀-ͯ҃-҉֑-ࣿऀ-෿฀-࿿က-႟ᄀ-ᇿሀ-᎟'
                   'ក-៿᪰-᫿᷀-᷿‌‍⃐-⃿꣠-ꣿꥠ-꥿ꧠ-꧿'
                   'ꩠ-ꩿיִ-﷿︀-️︠-︯ﹰ-﻿\U00010e60-\U00010e7f\U0001ee00-\U0001eeff'
                   '\U0001f000-\U0001faff\U000e0020-\U000e007f\U000e0100-\U000e01ef]')


class Run:
    __slots__ = ('text', 'font', 'dir', 'shaped', 'x', 'adv', 'ref')

    def __repr__(self): return f'Run({self.text!r}, {self.ref}, {self.dir}, shaped={self.shaped}, x={self.x}, adv={self.adv})'


class ChainFont(ImageFont.FreeTypeFont):
    """The primary face at one size, with fallback runs for what it lacks (see the module docstring)."""

    def __init__(self, ref, size):
        r = resolve(ref) or resolve('uib')
        path, axes, self.weight, self.italic, self.build, self.substitute = r
        super().__init__(path, size, layout_engine=BASIC)
        if axes:
            try: self.set_variation_by_axes(list(axes))
            except Exception: pass
        self.ref, self.primary, self._cmap = ref, face(path, axes), cmap(path)
        self._runs, self._plain, self._len = {}, {}, {}
        self._fb = {}                                                          # fallback ref -> (Face, cmap) or None

    # -- layout --
    def plain(self, s):
        """True when the primary face draws the string alone, the old way (remembered per string)."""
        p = self._plain.get(s)
        if p is None:
            cm = self._cmap
            p = not SHAPE.search(s) and all(ord(ch) in cm for ch in s if ch not in '\n\r')
            if len(self._plain) > 4096: self._plain.clear()
            self._plain[s] = p
        return p

    def _fallback(self, ref):
        if ref not in self._fb:
            r = resolve(ref)
            self._fb[ref] = (face(r[0], r[1]), cmap(r[0]), ref) if r and r[5] is None else None
        return self._fb[ref]

    def _pick(self, s, a, b, han=None):
        """(Face, ref) for the cluster s[a:b]: the first that maps all its characters (ignorables aside), else the
        first that maps its base, else the primary."""
        chars = [ord(ch) for ch in s[a:b] if not IGNORABLE.match(ch)] or [ord(s[a])]
        if all(c in self._cmap for c in chars): return self.primary, None
        cands = [self._fallback(r) for r in fallback_refs(self.weight, self.italic, self.build, chars[0], han)]
        cands = [c for c in cands if c]
        for fc, cm, ref in cands:
            if all(c in cm for c in chars): return fc, ref
        if chars[0] in self._cmap: return self.primary, None
        for fc, cm, ref in cands:
            if chars[0] in cm: return fc, ref
        return self.primary, None

    def runs(self, s):
        """The string as positioned runs in visual order (cached per string)."""
        hit = self._runs.get(s)
        if hit is not None: return hit
        cl = clusters(s)
        han = han_family(s)
        picks = [self._pick(s, a, b, han) for a, b in cl]
        dirs = [direction(s[a]) for a, _ in cl]
        para = next((d for d in dirs if d != 'N'), 'L')
        rd = resolve_dirs(dirs, para)
        runs = []
        for (a, b), (fc, ref), d in zip(cl, picks, rd):
            if runs and runs[-1][1] is fc and runs[-1][2] == d: runs[-1][0].append(s[a:b])
            else: runs.append(([s[a:b]], fc, d, ref))
        out = []
        for parts, fc, d, ref in runs:
            r = Run(); r.text = ''.join(parts); r.dir = 'rtl' if d == 'R' else 'ltr'; r.ref = ref
            r.shaped = d == 'R' or bool(SHAPE.search(r.text))
            if r.shaped and not HAVE_RAQM:
                warn('libraqm is not available: Arabic, Hebrew, Indic and Thai text is drawn without shaping')
                r.shaped = False
                if d == 'R': r.text = ''.join(r.text[a:b] for a, b in reversed(clusters(r.text)))
            r.font = fc.at(self.size, RAQM if r.shaped else BASIC)
            r.adv = int(round(r.font.getlength(r.text, direction=r.dir if r.shaped else None))) if r.text else 0
            out.append(r)
        order = visual_order(['R' if r.dir == 'rtl' else 'L' for r in out], para)
        out = [out[i] for i in order]
        x = 0
        for r in out: r.x = x; x += r.adv
        if len(self._runs) > 512: self._runs.clear()
        self._runs[s] = out
        return out

    # -- the FreeTypeFont API ImageDraw uses --
    def getlength(self, text, mode='', direction=None, features=None, language=None):
        if self.plain(text):
            if mode or direction or features or language: return super().getlength(text, mode, direction, features, language)
            n = self._len.get(text)                                      # effects measure the same words every frame
            if n is None:
                if len(self._len) > 4096: self._len.clear()
                n = self._len[text] = super().getlength(text)
            return n
        return sum(r.adv for r in self.runs(text))

    def _baseline(self, text, anchor, total, ink):
        """Offset of the pen origin (left end of the baseline) from the anchor point."""
        anchor = anchor or 'la'
        asc, desc = self.getmetrics()
        dx = {'l': 0, 'm': -total / 2, 'r': -total}[anchor[0]]
        v = anchor[1]
        if v == 'a': dy = asc
        elif v == 's': dy = 0
        elif v == 'd': dy = -desc
        elif v == 'm': dy = (asc - desc) / 2
        elif v == 't': dy = -ink[1]
        else: dy = -ink[3]
        return dx, dy

    def _ink(self, text, mode, features, language, stroke_width):
        """Union of the runs' boxes, relative to the pen origin on the baseline."""
        rs = self.runs(text); total = sum(r.adv for r in rs)
        l, t, rt, b = 0, math.inf, total, -math.inf
        for r in rs:
            if not r.text.strip(): continue
            bb = r.font.getbbox(r.text, mode, r.dir if r.shaped else None, features, language, stroke_width, 'ls')
            l, t, rt, b = min(l, r.x + bb[0]), min(t, bb[1]), max(rt, r.x + bb[2]), max(b, bb[3])
        if t == math.inf: t = b = 0
        return rs, total, (l - (stroke_width if l == 0 else 0), t, rt + (stroke_width if rt == total else 0), b)

    def getbbox(self, text, mode='', direction=None, features=None, language=None, stroke_width=0, anchor=None):
        if self.plain(text): return super().getbbox(text, mode, direction, features, language, stroke_width, anchor)
        rs, total, ink = self._ink(text, mode, features, language, stroke_width)
        dx, dy = self._baseline(text, anchor, total, ink)
        return (math.floor(ink[0] + dx), math.floor(ink[1] + dy), math.ceil(ink[2] + dx), math.ceil(ink[3] + dy))

    def getmask2(self, text, mode='', direction=None, features=None, language=None, stroke_width=0, anchor=None,
                 ink=0, start=None, *args, **kwargs):
        if self.plain(text):
            return super().getmask2(text, mode, direction, features, language, stroke_width, anchor, ink, start, *args, **kwargs)
        rs, total, box = self._ink(text, mode, features, language, stroke_width)
        dx, dy = self._baseline(text, anchor, total, box)
        x0, y0 = math.floor(box[0] + dx), math.floor(box[1] + dy)
        w, h = max(1, math.ceil(box[2] + dx) - x0), max(1, math.ceil(box[3] + dy) - y0)
        rgba = mode == 'RGBA'
        out = Image.new('RGBA' if rgba else 'L', (w, h), 0)
        for r in rs:
            if not r.text.strip(): continue
            core, off = r.font.getmask2(r.text, mode, r.dir if r.shaped else None, features, language, stroke_width, 'ls',
                                        ink, start, *args, **kwargs)
            m = Image.Image()._new(core)
            px, py = int(math.floor(dx + r.x)) + off[0] - x0, int(math.floor(dy)) + off[1] - y0
            if rgba:
                out.alpha_composite(m.convert('RGBA'), (max(0, px), max(0, py)), (max(0, -px), max(0, -py)))
            else:
                if m.mode != 'L': m = m.convert('L')
                region = (px, py, px + m.width, py + m.height)
                out.paste(ImageChops.lighter(out.crop(region), m), region)
        if mode == '1': out = out.point(lambda v: 255 if v >= 128 else 0)
        return out.im, (x0, y0)

    def getmask(self, text, mode='', *args, **kwargs):
        return self.getmask2(text, mode, *args, **kwargs)[0]


_chains = {}
def chain(ref, size):
    k = (ref, int(size), _project['dir'], _project['lang'])
    f = _chains.get(k)
    if f is None:
        if len(_chains) > 600: _chains.clear()
        f = _chains[k] = ChainFont(ref, max(6, int(size)))
    return f


def degraded():
    """Why complex scripts are drawn without shaping, or None."""
    return None if HAVE_RAQM else 'Pillow has no libraqm (install libraqm / fribidi: see setup_env.py)'


# ---------- what a text needs: used before a render to fetch fallbacks once ----------
def refs_for(text, primary):
    """Catalogue refs a text drawn in `primary` may need (its fallbacks), so they can be fetched up front."""
    r = resolve(primary, fetch=False)
    if not r: return []
    cm = cmap(r[0]); out = []
    for ch in set(text):
        cp = ord(ch)
        if cp in cm or ch.isspace() or IGNORABLE.match(ch): continue
        for ref in fallback_refs(r[2], r[3], r[4], cp)[:1]:
            if ref not in out: out.append(ref)
    return out


# ---------- words: order, gaps and caption chunks (mirrored in web/src/preview/textruns.ts) ----------
def word_dir(w):
    """'R', 'L' or 'N' (no strong character) of a word."""
    for ch in w:
        d = direction(ch)
        if d != 'N': return d
    return 'N'


def has_rtl(s):
    return any('r' in _flags(ord(ch)) for ch in s)


def word_layout(words, widths, space):
    """x of each word (logical order in, positions out) on one line and the line's width: words of a right-to-left
    paragraph run from the right, a left-to-right word group inside it keeps its order; two neighbours written
    without spaces (CJK, Thai) touch."""
    n = len(words)
    if not n: return [], 0
    dirs = [word_dir(w) for w in words]
    para = next((d for d in dirs if d != 'N'), 'L')
    order = visual_order(resolve_dirs(dirs, para), para) if 'R' in dirs else list(range(n))
    xs = [0] * n; x = 0
    for k, i in enumerate(order):
        if k:
            j = order[k - 1]
            x += 0 if (no_space(words[i]) and no_space(words[j])) else space
        xs[i] = x; x += widths[i]
    return xs, x


def word_lines(words, widths, space, max_w, wrap=False):
    """Words of a caption chunk on one line, or (wrap) on as many lines as keep each within max_w, breaking between
    words in reading order: [(indices, xs, width)] with xs relative to the line's left end (word_layout per line)."""
    groups = [list(range(len(words)))]
    if wrap and len(words) > 1:
        groups, cur = [], []
        for j in range(len(words)):
            cand = cur + [j]
            if cur and word_layout([words[i] for i in cand], [widths[i] for i in cand], space)[1] > max_w:
                groups.append(cur); cur = [j]
            else:
                cur = cand
        groups.append(cur)
    out = []
    for g in groups:
        xs, w = word_layout([words[i] for i in g], [widths[i] for i in g], space); out.append((g, xs, w))
    return out


BREAK_AFTER = set('.,?!:;。、！？，：；،؛؟।॥')


def word_weight(w):
    """How much of a caption chunk a word fills: 1, or for words written without spaces a third per cluster."""
    if no_space(w): return max(1, len(clusters(w))) / 3
    return 1


def chunk_words(ws, max_words=3, gap=0.35):
    """Group timed words [{w,s,e}] into caption chunks: break on punctuation (any script), pauses over `gap` or when
    the chunk's weight reaches max_words. -> [(start, end, words)]"""
    groups, cur, wt = [], [], 0.0
    for i, w in enumerate(ws):
        cur.append(w); wt += word_weight(w['w']); nxt = ws[i + 1] if i + 1 < len(ws) else None
        if wt >= max_words - 1e-9 or w['w'][-1:] in BREAK_AFTER or not nxt or nxt['s'] - w['e'] > gap:
            groups.append(cur); cur, wt = [], 0.0
    out = []
    for k, ch in enumerate(groups):                       # a chunk stays until the next one starts, or a short hold after its last word
        end = ch[-1]['e'] + 0.45
        if k + 1 < len(groups): end = min(end, groups[k + 1][0]['s'] - 0.06)
        out.append((ch[0]['s'] - 0.06, end, ch))
    return out


# ---------- line wrapping (fit: wrap) ----------
NO_START = set(')]}、。，．！？）」』】〕〉》ー々ゝゞヽヾ'
               'ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ'
               '.,!?:;،؛؟।॥')                      # never at the start of a line
NO_END = set('([{「『【〔〈《（')             # never at the end of a line


def break_units(s):
    """The pieces a line may break between: words with their trailing spaces, and single clusters of scripts written
    without spaces (kept together around punctuation that may not start or end a line)."""
    units = []; prev = ''
    for a, b in clusters(s):
        t = s[a:b]
        if units:
            ns = no_space(t) or no_space(prev)
            can = (prev[-1:].isspace() and not t.isspace()) or (ns and not t.isspace() and not prev[-1:].isspace())
            if can and (t[:1] in NO_START or prev[-1:] in NO_END): can = False
            if can: units.append(t)
            else: units[-1] += t
        else:
            units.append(t)
        prev = t
    return units


def wrap(line, measure, max_w):
    """Greedy line breaking: as many units per line as fit in max_w (measure(text) -> width, trailing spaces not
    counted); a unit wider than max_w gets a line of its own (the caller shrinks for it)."""
    if measure(line) <= max_w: return [line]
    out, cur = [], ''
    for u in break_units(line):
        cand = cur + u
        if cur and measure(cand.rstrip()) > max_w:
            out.append(cur.rstrip()); cur = u.lstrip()
        else:
            cur = cand
    if cur.strip() or not out: out.append(cur.rstrip())
    return out

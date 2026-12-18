"""The free font catalogue and its download cache (only fixed hosts, only OFL / Apache / UFL fonts).

  catalog.json   vendor/fonts/catalog.json: every family of Google Fonts (metadata only: family, category, scripts,
                 styles, axes, popularity), bundled so search works offline; `refresh_catalog()` rebuilds it
  ensure(ref)    the file of one catalogue style ('Roboto:700', 'Noto Sans:900:w62.5'), downloaded on first use:
                 the static instance Google Fonts serves for exactly that style (the same bytes the engine, the live
                 preview and scenes use), checked with fontTools, with the family's licence text next to it. A family
                 whose licence is not OFL, Apache or UFL is refused.
Cache layout (textlayout.cache_dirs()): <dir>/<slug>/<style>.ttf, <dir>/<slug>/LICENSE.txt, <dir>/<slug>/meta.json.
Writes are atomic (temp file + rename), so concurrent renders may fetch the same style safely.
"""
import json, os, re, time, urllib.parse, urllib.request
import textlayout as TL

CSS = 'https://fonts.googleapis.com/css2?family={q}&display=block'
META = 'https://fonts.google.com/metadata/fonts'
LICENCE = 'https://raw.githubusercontent.com/google/fonts/main/{kind}/{dir}/{file}'
LICENCE_FILES = (('ofl', 'OFL.txt', 'SIL OPEN FONT LICENSE'), ('apache', 'LICENSE.txt', 'Apache License'), ('ufl', 'UFL.txt', 'UBUNTU FONT LICENCE'))
HOSTS = ('fonts.googleapis.com', 'fonts.gstatic.com', 'raw.githubusercontent.com', 'fonts.google.com')
MAX_BYTES = 40 << 20                      # the largest static CJK instance is ~ 10 MB
UA = 'reel-studio-fonts/1'                # a non-browser agent: Google Fonts answers with whole TrueType files


def _get(url, limit=MAX_BYTES, timeout=60):
    host = urllib.parse.urlsplit(url).hostname
    if urllib.parse.urlsplit(url).scheme != 'https' or host not in HOSTS: raise ValueError(f'refused host {host}')
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        if urllib.parse.urlsplit(r.geturl()).hostname not in HOSTS: raise ValueError('redirected off the font hosts')
        data = r.read(limit + 1)
    if len(data) > limit: raise ValueError(f'{url}: larger than {limit >> 20} MB')
    return data


def _atomic(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f'{path}.{os.getpid()}.{time.monotonic_ns()}.tmp'
    with open(tmp, 'wb') as fh: fh.write(data)
    os.replace(tmp, path)


def licence(family, folder):
    """The family's licence text, fetched once into its cache folder: (kind, path). Raises when it is not free."""
    meta_p = os.path.join(folder, 'meta.json')
    if os.path.isfile(meta_p):
        try:
            m = json.load(open(meta_p, encoding='utf-8'))
            if m.get('licence') in ('ofl', 'apache', 'ufl') and os.path.isfile(os.path.join(folder, 'LICENSE.txt')):
                return m['licence'], os.path.join(folder, 'LICENSE.txt')
        except (OSError, ValueError):
            pass
    d = re.sub(r'[^a-z0-9]', '', family.lower())
    for kind, file, mark in LICENCE_FILES:
        try: text = _get(LICENCE.format(kind=kind, dir=d, file=file), 1 << 20, 30)
        except Exception: continue
        if mark.lower() not in text[:4000].decode('utf-8', 'replace').lower(): continue
        _atomic(os.path.join(folder, 'LICENSE.txt'), text)
        _atomic(meta_p, json.dumps({'family': family, 'licence': kind, 'source': 'Google Fonts', 'fetched': time.strftime('%Y-%m-%d')}).encode())
        return kind, os.path.join(folder, 'LICENSE.txt')
    raise ValueError(f'{family}: no OFL / Apache / UFL licence found, not downloaded')


def css_query(cref):
    _, fam, w, it, wd = TL.parse_ref(cref)
    q = urllib.parse.quote_plus(fam)
    if wd: return f'{q}:ital,wdth,wght@{int(it)},{wd:g},{w}'
    return f'{q}:ital,wght@{int(it)},{w}'


def ensure(cref, dest=None):
    """Path of a canonical catalogue ref's file, downloading it when no cache dir has it."""
    rel = TL.file_name(cref)
    for d in TL.cache_dirs():
        p = os.path.join(d, rel)
        if os.path.isfile(p): return p
    dest = dest or TL.write_dir()
    path = os.path.join(dest, rel); folder = os.path.dirname(path)
    fam = TL.parse_ref(cref)[1]
    licence(fam, folder)
    css = _get(CSS.format(q=css_query(cref)), 1 << 20, 30).decode('utf-8', 'replace')
    urls = re.findall(r"url\((https://fonts\.gstatic\.com/[^)]+)\)\s*format\('truetype'\)", css)
    if len(urls) != 1 or 'unicode-range' in css: raise ValueError(f'{cref}: unexpected answer from the font service')
    data = _get(urls[0])
    validate(data)
    _atomic(path, data)
    return path


def validate(data, max_glyphs=70000):
    """A usable TrueType / OpenType font (fontTools parses it, it maps characters and has outlines). Raises otherwise."""
    import io
    from fontTools.ttLib import TTFont
    if data[:4] not in (b'\x00\x01\x00\x00', b'OTTO', b'true', b'wOF2', b'wOFF'): raise ValueError('not a font file')
    f = TTFont(io.BytesIO(data), lazy=False, fontNumber=0)
    if not f.getBestCmap(): raise ValueError('the font maps no characters')
    if 'glyf' not in f and 'CFF ' not in f and 'CFF2' not in f: raise ValueError('the font has no outlines')
    if f['maxp'].numGlyphs > max_glyphs: raise ValueError('too many glyphs')
    return f


# ---------- catalogue ----------
CATS = {'Sans Serif', 'Serif', 'Display', 'Handwriting', 'Monospace'}


def refresh_catalog(out=None):
    """Rebuild vendor/fonts/catalog.json from Google Fonts' public metadata (open-source families only)."""
    raw = _get(META, 20 << 20).decode('utf-8')
    doc = json.loads(raw[raw.index('{'):])
    fams = []
    for f in doc['familyMetadataList']:
        if not f.get('isOpenSource', True) or f.get('category') not in CATS: continue
        fams.append({'f': f['family'], 'c': f['category'], 's': [s for s in f.get('subsets', []) if s != 'menu'],
                     'w': sorted(f.get('fonts', {}), key=lambda s: (s.endswith('i'), int(s.rstrip('i')))),
                     'a': [{'t': a['tag'], 'min': a['min'], 'max': a['max']} for a in f.get('axes', [])],
                     'p': f.get('popularity') or 99999, **({'cl': f['classifications']} if f.get('classifications') else {}),
                     **({'color': True} if f.get('colorCapabilities') else {})})
    fams.sort(key=lambda e: e['p'])
    out = out or os.path.join(TL.FONT_DIR, 'catalog.json')
    body = {'source': 'Google Fonts metadata', 'updated': time.strftime('%Y-%m-%d'), 'count': len(fams), 'families': fams}
    _atomic(out, json.dumps(body, ensure_ascii=False, separators=(',', ':')).encode('utf-8'))
    return len(fams)


# fallbacks fetched at setup (setup_env.py, the Docker image): the base families at the three weights and every
# script the product promises; the rest of SCRIPTS comes on first use
SETUP = ['Noto Sans:{w}', 'Noto Sans:{w}:w62.5', 'Noto Serif:{w}', 'Noto Sans Mono:{w}', 'Noto Sans Arabic:{w}', 'Noto Sans Hebrew:{w}',
         'Noto Sans Devanagari:{w}', 'Noto Sans Thai:{w}', 'Noto Emoji:{e}', 'Noto Sans SC:{w}', 'Noto Sans JP:{w}', 'Noto Sans KR:{w}']


def setup_refs(cjk_weights=(400, 700, 900)):
    out = []
    for tpl in SETUP:
        ws = cjk_weights if any(k in tpl for k in (' SC', ' JP', ' KR')) else (400, 700, 900)
        for w in ws:
            r = TL.canonical(tpl.format(w=w, e=min(w, 700)))
            if r and r not in out: out.append(r)
    for w in (400, 700, 900):                                                 # italics of the serif / sans fallbacks
        for fam in ('Noto Sans', 'Noto Serif'):
            r = TL.canonical(f'{fam}:{w}i')
            if r and r not in out: out.append(r)
    return out

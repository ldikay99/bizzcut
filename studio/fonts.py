"""Fonts for any script: resolve references, validate user fonts, fetch the fallbacks at setup.

    python -m studio.fonts resolve <ref> [<ref> ...] [--project <dir>] [--lang ja] [--json]
        every ref (a bundled kind, a catalogue family 'Roboto:700', 'user:<name>') -> the file the engine draws it
        with, downloaded into the font cache on first use: {ref, canonical, path, weight, italic, build, substitute,
        licence}. `substitute` names the bundled kind used when the family cannot be had (offline, not free).
    python -m studio.fonts validate <file> [--out <file.ttf>] [--max-mb 20] [--json]
        a user's font file: parsed with fontTools, WOFF / WOFF2 converted to TrueType / OpenType (--out), size and
        glyph limits; -> {family, style, weight, italic, build, glyphs, scripts, bytes, ext}
    python -m studio.fonts setup [--cjk 900] [--dest vendor/fonts/cache] [--json]
        fetch the fallback fonts every script needs (Noto Sans / Serif / Mono, Arabic, Hebrew, Devanagari, Thai,
        emoji at 400 / 700 / 900; Chinese, Japanese and Korean at the --cjk weights) so they work offline
    python -m studio.fonts catalog-refresh      rebuild vendor/fonts/catalog.json from Google Fonts' metadata
    python -m studio.fonts gen-ts <out.ts>      the script table for the live preview (web/src/preview/scripts.gen.ts)
"""
import argparse, io, json, os, sys
from pathlib import Path

from .common import VENDOR, emit, set_json

if str(VENDOR) not in sys.path: sys.path.insert(0, str(VENDOR))
import textlayout as TL  # noqa: E402
import fontfetch  # noqa: E402


def resolve(refs, project=None, lang=None):
    TL.set_context(project, lang)
    out = []
    for ref in refs:
        p = TL.parse_ref(ref)
        if p is None or (p[0] == 'gf' and TL.canonical(ref) is None):
            out.append({'ref': ref, 'error': f'unknown font {ref!r}: a bundled kind ({", ".join(TL.KINDS)}), a family of the catalogue (search_fonts) or user:<name>'})
            continue
        r = TL.resolve(ref)
        if r is None:
            out.append({'ref': ref, 'error': 'cannot be resolved'}); continue
        path, _axes, w, it, build, sub = r
        canon = ref if p[0] != 'gf' else TL.canonical(ref)
        lic = None
        if p[0] == 'gf' and not sub:
            try: lic = json.load(open(os.path.join(os.path.dirname(path), 'meta.json'), encoding='utf-8')).get('licence')
            except (OSError, ValueError): lic = None
        if p[0] == 'user' and not TL.user_font_path(p[1]):
            sub = 'uib'
        out.append({'ref': ref, 'canonical': canon, 'path': path, 'weight': w, 'italic': it, 'build': build,
                    'fallback_weight': TL.bucket(w), 'substitute': sub, 'licence': lic, 'kind': p[0]})
    return out


SCRIPT_PROBES = {'latin': 'Aa', 'cyrillic': 'Жж', 'greek': 'Ωω', 'vietnamese': 'ỆẠ', **{name: chr(rs[0][0] + (0x10 if rs[0][0] < 0x1000 else 0))
                 for name, rs, _, _ in TL.SCRIPTS}}
SCRIPT_PROBES.update({'arabic': 'بم', 'hebrew': 'אש', 'devanagari': 'कन', 'thai': 'กข', 'han': '中文', 'kana': 'あア', 'hangul': '한글',
                      'emoji': '\U0001F600'})


def validate(path, out=None, max_mb=20):
    """Check a user's font file and return what it is; `out`: write it as TrueType / OpenType there."""
    data = Path(path).read_bytes()
    if len(data) > max_mb << 20: raise ValueError(f'font larger than {max_mb} MB')
    f = fontfetch.validate(data)
    flavor = getattr(f, 'flavor', None)
    ext = '.otf' if 'CFF ' in f or 'CFF2' in f else '.ttf'
    if out:
        if flavor:                                                            # WOFF / WOFF2 -> plain sfnt
            f.flavor = None; buf = io.BytesIO(); f.save(buf); data = buf.getvalue()
        Path(out).parent.mkdir(parents=True, exist_ok=True)
        tmp = Path(str(out) + '.tmp'); tmp.write_bytes(data); os.replace(tmp, out)
    name = f['name']
    family = name.getBestFamilyName() or Path(path).stem
    style = name.getBestSubFamilyName() or 'Regular'
    cm = f.getBestCmap() or {}
    scripts = [s for s, probe in SCRIPT_PROBES.items() if all(ord(c) in cm for c in probe)]
    tmpf = Path(str(out or path))
    w, it, build = TL.face_info(str(tmpf)) if out or not flavor else (400, False, 'sans')
    if 'fvar' in f: variable = [a.axisTag for a in f['fvar'].axes]
    else: variable = []
    return {'family': family, 'style': style, 'weight': w, 'italic': it, 'build': build, 'glyphs': f['maxp'].numGlyphs,
            'chars': len(cm), 'scripts': scripts, 'bytes': len(data), 'ext': ext, 'variable_axes': variable}


WEIGHT_RANGE = {400: '1 549', 700: '550 749', 900: '750 1000'}     # textlayout.bucket as CSS font-weight ranges


def scene_faces(text, lang=None, primaries=None):
    """Fallback faces for a scene's texts (scenes are HTML: the browser falls back glyph by glyph through a font stack):
    the characters the kit's faces lack, grouped by the font textlayout would draw them with, each font subset to
    the text's characters it has (WOFF2, inline; its neighbours too, so joining and shaping work), at the three
    fallback weights. -> {css, stacks: {kit face: [families]}, bytes, fonts}. Scripts the text does not use cost nothing."""
    import base64
    from fontTools import subset as fts
    TL.set_context(None, lang)
    primaries = primaries or {'ui': 'sans', 'display': 'serif'}
    kit = {'ui': 'Inter.ttf', 'display': 'PlayfairDisplay.ttf'}
    css, stacks, total, used, han, done = [], {}, 0, [], TL.han_family(text), set()
    for face, build in primaries.items():
        cm = TL.cmap(os.path.join(TL.FONT_DIR, kit.get(face, 'Inter.ttf')))
        need = sorted({ord(ch) for ch in text if ord(ch) not in cm and not ch.isspace() and not TL.IGNORABLE.match(ch)})
        groups = {}                                                        # family -> {weight: [ref, code points]}
        for w in (400, 700, 900):
            for cp in need:
                for ref in TL.fallback_refs(w, False, build, cp, han):
                    r = TL.resolve(ref)
                    if not r or r[5] or cp not in TL.cmap(r[0]): continue
                    groups.setdefault(ref.split(':')[0], {}).setdefault(w, [ref, set()])[1].add(cp)
                    break
        fams = []
        for fam, by_w in groups.items():
            name = f'RSF {fam}'; fams.append(name)
            for w, (ref, cps) in sorted(by_w.items()):
                if (name, w) in done: continue
                done.add((name, w))
                path = TL.resolve(ref)[0]; fcm = TL.cmap(path)
                opts = fts.Options(); opts.flavor = 'woff2'; opts.layout_features = ['*']; opts.name_IDs = []; opts.notdef_outline = True
                f = fts.load_font(path, opts); sub = fts.Subsetter(opts)
                sub.populate(unicodes=sorted(cps | {ord(ch) for ch in text if ord(ch) in fcm and not ch.isspace()}))
                sub.subset(f); buf = io.BytesIO(); fts.save_font(f, buf, opts); data = buf.getvalue(); total += len(data)
                css.append(f"@font-face{{font-family:'{name}';src:url(data:font/woff2;base64,{base64.b64encode(data).decode()}) format('woff2');"
                           f"font-weight:{WEIGHT_RANGE[w]};font-display:block}}")
                used.append({'ref': ref, 'chars': len(cps), 'bytes': len(data)})
        stacks[face] = fams
    return {'css': ''.join(css), 'stacks': stacks, 'bytes': total, 'fonts': used}


def gen_ts(out):
    rows = [[name, [[a, b] for a, b in rs], fams, flags] for name, rs, fams, flags in TL.SCRIPTS]
    body = {'scripts': rows, 'hanByLang': TL.HAN_BY_LANG, 'emoji': TL.EMOJI_FAMILY,
            'base': {k: [v[0], v[1]] for k, v in TL.BASE_FAMILY.items()},
            'kinds': {k: {'weight': v[2], 'italic': v[3], 'build': v[4]} for k, v in TL.KINDS.items()}}
    text = ('// Generated by `python -m studio.fonts gen-ts` from vendor/textlayout.py: do not edit by hand\n'
            '// (tests/test_textlayout.py fails when this file and the engine table differ).\n'
            f'export const TABLE = {json.dumps(body, ensure_ascii=False)} as const;\n')
    Path(out).write_text(text, encoding='utf-8')


def main(argv=None):
    ap = argparse.ArgumentParser(prog='python -m studio.fonts', description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    c = sub.add_parser('resolve'); c.add_argument('refs', nargs='+'); c.add_argument('--project'); c.add_argument('--lang')
    c = sub.add_parser('validate'); c.add_argument('file'); c.add_argument('--out'); c.add_argument('--max-mb', type=int, default=20)
    c = sub.add_parser('setup'); c.add_argument('--cjk', default='900'); c.add_argument('--dest', default=str(VENDOR / 'fonts' / 'cache'))
    sub.add_parser('catalog-refresh')
    c = sub.add_parser('gen-ts'); c.add_argument('out')
    c = sub.add_parser('scene-faces'); c.add_argument('--text-file', required=True); c.add_argument('--lang')
    c.add_argument('--primary', action='append', default=[], help='face=build pairs of the kit faces (default ui=sans, display=serif)')
    for p in sub.choices.values(): p.add_argument('--json', action='store_true')
    a = ap.parse_args(argv)
    if a.json: set_json(True)
    try:
        if a.cmd == 'resolve':
            fonts = resolve(a.refs, a.project, a.lang)
            for f in fonts: print(json.dumps(f, ensure_ascii=False))
            emit('result', ok=True, fonts=fonts, shaping=TL.degraded() is None)
        elif a.cmd == 'validate':
            r = validate(a.file, a.out, a.max_mb); print(json.dumps(r, ensure_ascii=False)); emit('result', ok=True, **r)
        elif a.cmd == 'setup':
            cjk = tuple(int(w) for w in str(a.cjk).split(',') if w.strip())
            got, failed, total = [], [], 0
            from concurrent.futures import ThreadPoolExecutor

            def one(ref):
                try: return ref, fontfetch.ensure(ref, dest=a.dest), None
                except Exception as ex: return ref, None, str(ex)
            with ThreadPoolExecutor(4) as ex:
                for ref, p, err in ex.map(one, fontfetch.setup_refs(cjk)):
                    if p: got.append(ref); total += os.path.getsize(p); print(f'fonts: {ref}  {os.path.getsize(p) >> 10} KB')
                    else: failed.append({'ref': ref, 'error': err}); print(f'fonts: {ref} FAILED {err}')
            print(f'fonts: {len(got)} fallback fonts, {total / 1e6:.1f} MB in {a.dest}; shaping (libraqm): {"yes" if TL.HAVE_RAQM else "NO - " + TL.degraded()}')
            emit('result', ok=not failed, fonts=len(got), bytes=total, failed=failed, shaping=TL.HAVE_RAQM)
        elif a.cmd == 'catalog-refresh':
            n = fontfetch.refresh_catalog(); print(f'fonts: {n} families'); emit('result', ok=True, families=n)
        elif a.cmd == 'scene-faces':
            text = Path(a.text_file).read_text(encoding='utf-8')
            r = scene_faces(text, a.lang, dict(x.split('=', 1) for x in a.primary) or None)
            emit('result', ok=True, **r)
        elif a.cmd == 'gen-ts':
            gen_ts(a.out); emit('result', ok=True, out=a.out)
    except Exception as ex:
        emit('error', msg=str(ex))
        if not a.json: raise
        sys.exit(1)


if __name__ == '__main__':
    main()

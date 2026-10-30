#!/usr/bin/env python
"""Build our emoji and sticker library from the item sets (docs/EMOJI.md).

  .venv/bin/python tools/emoji/build.py                 write library/emoji/{catalog.json, draw.json, svg/<style>/<name>.svg}
  .venv/bin/python tools/emoji/build.py --check         validate only (names, keywords, categories, node format)
  .venv/bin/python tools/emoji/build.py --sheet out.png [--sets faces,hands] [--names a,b] [--size 112] [--bg dark]
                                                         a contact sheet of both styles straight from the sets
                                                         (nothing written to the library)
"""
import argparse, importlib, json, math, os, re, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE); sys.path.insert(0, REPO)

import kit  # noqa: E402

SETS = ['faces', 'hands', 'hearts', 'symbols', 'arrows', 'money', 'time', 'communication', 'tech', 'media', 'clinic', 'food', 'nature']
CATEGORIES = {
    'faces': 'faces and expressions', 'hands': 'hands and gestures', 'hearts': 'hearts and love',
    'symbols': 'stars, sparkles, fire, checks, crosses, signs', 'arrows': 'arrows and directions', 'money': 'money and shopping',
    'time': 'time and calendar', 'communication': 'chat, phone, mail, alerts', 'tech': 'business, office and tech',
    'media': 'camera, music, video, party', 'clinic': 'health, dental and clinic', 'food': 'food and drink', 'nature': 'weather, plants and nature',
}
NAME_RE = re.compile(r'^[a-z0-9]+(-[a-z0-9]+)*$')
TOKEN_RE = re.compile(r'^(#[0-9A-Fa-f]{6}|[psakw])([+-]\d{1,2})?$')
OUT = os.path.join(REPO, 'library', 'emoji')


def load(sets):
    kit.ITEMS.clear()
    for s in sets:
        try: importlib.import_module(f'set_{s}')
        except ModuleNotFoundError as err:
            if err.name != f'set_{s}': raise
    return list(kit.ITEMS)


def check(items):
    errs, seen = [], set()
    for it in items:
        if not NAME_RE.match(it.name): errs.append(f'{it.name}: name must be lower-case words joined by "-"')
        if it.name in seen: errs.append(f'{it.name}: duplicate name')
        seen.add(it.name)
        if it.cat not in CATEGORIES: errs.append(f'{it.name}: unknown category {it.cat}')
        if len(it.keys) < 3: errs.append(f'{it.name}: needs at least 2 keywords besides its name')
        for k, v in it.colors.items():
            if not re.match(r'^#[0-9A-Fa-f]{6}$', v): errs.append(f'{it.name}: colour {k} = {v} is not #RRGGBB')
        for st in ('flat', 'volume'):
            nodes = kit.render(it, st)
            if not nodes: errs.append(f'{it.name}: empty {st} drawing')
            for i, n in enumerate(nodes):
                if 'c' in n and not (0 <= n['c'] < i): errs.append(f'{it.name}/{st}: node {i} clips to a later node')
                if not re.match(r'^M[-\d. MLCZ]+$', n['d']): errs.append(f'{it.name}/{st}: node {i} has a bad path')
                for v in (n.get('f'), n.get('s')):
                    toks = [v] if isinstance(v, str) else [s[1] for s in v['s']] if isinstance(v, dict) else []
                    for t in toks:
                        if not TOKEN_RE.match(t): errs.append(f'{it.name}/{st}: node {i} colour "{t}" is not p / s / a / k / w / #RRGGBB (+/-n)')
    return errs


def write(items):
    cat = {'grid': kit.G, 'styles': ['flat', 'volume'], 'categories': CATEGORIES, 'items': []}
    draw = {}
    svgdir = os.path.join(OUT, 'svg')
    if os.path.isdir(svgdir): shutil.rmtree(svgdir)
    for st in ('flat', 'volume'): os.makedirs(os.path.join(svgdir, st), exist_ok=True)
    for it in sorted(items, key=lambda x: (SETS.index(x.cat) if x.cat in SETS else 99, x.name)):
        cat['items'].append({'name': it.name, 'category': it.cat, 'keywords': it.keys, 'colors': it.colors})
        draw[it.name] = {}
        for st in ('flat', 'volume'):
            nodes = kit.render(it, st); draw[it.name][st] = nodes
            with open(os.path.join(svgdir, st, f'{it.name}.svg'), 'w', encoding='utf-8') as f: f.write(kit.svg(nodes, it.colors, f'{it.name[:3]}{st[0]}') + '\n')
    with open(os.path.join(OUT, 'catalog.json'), 'w', encoding='utf-8') as f: json.dump(cat, f, indent=1, ensure_ascii=False); f.write('\n')
    with open(os.path.join(OUT, 'draw.json'), 'w', encoding='utf-8') as f: json.dump(draw, f, separators=(',', ':')); f.write('\n')
    return cat


def sheet(items, out, size=112, bg='light', cols=12):
    from PIL import Image, ImageDraw, ImageFont
    from studio import emoji as E
    font = ImageFont.truetype(os.path.join(REPO, 'vendor', 'fonts', 'Inter.ttf'), 12) if os.path.exists(os.path.join(REPO, 'vendor', 'fonts', 'Inter.ttf')) else ImageFont.load_default()
    cell_w, cell_h = size + 14, size + 30
    rows = math.ceil(len(items) / cols)
    W = cols * cell_w * 2 + 40; H = rows * cell_h + 50
    back = (238, 240, 244) if bg == 'light' else (28, 30, 36)
    fg = (50, 52, 60) if bg == 'light' else (210, 214, 222)
    im = Image.new('RGB', (W, H), back); dr = ImageDraw.Draw(im)
    for si, st in enumerate(('flat', 'volume')):
        x0 = 10 + si * (cols * cell_w + 20)
        dr.text((x0, 12), f'{st}  ({len(items)} items)', fill=fg, font=font)
        for i, it in enumerate(items):
            cx, cy = x0 + (i % cols) * cell_w, 40 + (i // cols) * cell_h
            cols_rgb = {k: E.hex_rgb(v) for k, v in it.colors.items()}
            arr = E.raster(kit.render(it, st), size, cols_rgb)
            tile = Image.fromarray(arr, 'RGBA'); im.paste(tile, (cx, cy), tile)
            dr.text((cx, cy + size + 2), it.name[:17], fill=fg, font=font)
    im.save(out)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true'); ap.add_argument('--sheet'); ap.add_argument('--sets'); ap.add_argument('--names')
    ap.add_argument('--size', type=int, default=112); ap.add_argument('--bg', default='light'); ap.add_argument('--cols', type=int, default=12)
    o = ap.parse_args()
    items = load(o.sets.split(',') if o.sets else SETS)
    if o.names: want = o.names.split(','); items = [it for it in items if it.name in want]
    errs = check(items)
    for e in errs: print('!!', e)
    if o.sheet:
        print(sheet(items, o.sheet, o.size, o.bg, o.cols)); return 1 if errs else 0
    if errs: return 1
    if o.check: print(f'{len(items)} items ok'); return 0
    cat = write(items)
    counts = {}
    for it in cat['items']: counts[it['category']] = counts.get(it['category'], 0) + 1
    size = os.path.getsize(os.path.join(OUT, 'draw.json'))
    print(json.dumps({'items': len(cat['items']), 'categories': counts, 'draw_json_bytes': size}))
    return 0


if __name__ == '__main__':
    sys.exit(main())

"""python hacer_indice.py <copia de github.com/google/fonts> [versión del commit]
Rehace indice.json y familias/ (las incluidas) desde el catálogo de Google Fonts. Solo para quien mantiene BizzCut."""
import json, os, re, shutil, sys
A = os.path.dirname(os.path.abspath(__file__)); G = sys.argv[1]; V = sys.argv[2] if len(sys.argv) > 2 else 'main'
NOM = {'latin': 'latino', 'latin-ext': 'latino-extendido', 'cyrillic': 'cirilico', 'cyrillic-ext': 'cirilico-extendido', 'greek': 'griego', 'greek-ext': 'griego-extendido', 'vietnamese': 'vietnamita', 'chinese-simplified': 'chino', 'chinese-traditional': 'chino-tradicional', 'chinese-hongkong': 'chino-hong-kong', 'japanese': 'japones', 'korean': 'coreano', 'arabic': 'arabe', 'hebrew': 'hebreo', 'devanagari': 'hindi', 'thai': 'tailandes', 'bengali': 'bengali', 'ethiopic': 'etiope', 'armenian': 'armenio', 'georgian': 'georgiano', 'khmer': 'jemer', 'myanmar': 'birmano', 'symbols': 'simbolos', 'math': 'matematicas'}
CAT = {'SANS_SERIF': 'sans', 'SERIF': 'serif', 'DISPLAY': 'display', 'HANDWRITING': 'manuscrita', 'MONOSPACE': 'mono'}
# Las que elige el motor cuando la letra del estilo no trae el alfabeto. La primera de cada fila es la de siempre.
ALFABETOS = {
 'latino': dict(sans='Inter', serif='Playfair Display', display='Anton', manuscrita='Caveat', mono='JetBrains Mono'),
 'cirilico': dict(sans='Montserrat', serif='Playfair Display', display='Unbounded', manuscrita='Caveat', mono='JetBrains Mono'),
 'griego': dict(sans='Inter', serif='EB Garamond', display='Comfortaa', manuscrita='Mynerve', mono='JetBrains Mono'),
 'vietnamita': dict(sans='Montserrat', serif='Playfair Display', display='Anton', manuscrita='Dancing Script', mono='JetBrains Mono'),
 'chino': dict(sans='Noto Sans SC', serif='Noto Serif SC', display='ZCOOL QingKe HuangYou', manuscrita='Ma Shan Zheng'),
 'chino-tradicional': dict(sans='Noto Sans TC', serif='Noto Serif TC', manuscrita='LXGW WenKai TC'),
 'japones': dict(sans='Noto Sans JP', serif='Noto Serif JP', display='Dela Gothic One', manuscrita='Yusei Magic'),
 'coreano': dict(sans='Noto Sans KR', serif='Nanum Myeongjo', display='Black Han Sans', manuscrita='Nanum Pen Script'),
 'arabe': dict(sans='Cairo', serif='Amiri', display='Lalezar', manuscrita='Aref Ruqaa'),
 'hebreo': dict(sans='Heebo', serif='Frank Ruhl Libre', display='Secular One', manuscrita='Playpen Sans Hebrew'),
 'hindi': dict(sans='Noto Sans Devanagari', serif='Noto Serif Devanagari', display='Baloo 2', manuscrita='Kalam'),
 'tailandes': dict(sans='Noto Sans Thai', serif='Noto Serif Thai', display='Kanit', manuscrita='Mali'),
 **{k: dict(sans='Noto Sans ' + v) for k, v in {'bengali': 'Bengali', 'tamil': 'Tamil', 'telugu': 'Telugu', 'gujarati': 'Gujarati', 'gurmukhi': 'Gurmukhi', 'kannada': 'Kannada', 'malayalam': 'Malayalam', 'sinhala': 'Sinhala', 'jemer': 'Khmer', 'lao': 'Lao', 'birmano': 'Myanmar', 'armenio': 'Armenian', 'georgiano': 'Georgian', 'etiope': 'Ethiopic'}.items()},
}
FUERA = {'Noto Serif TC', 'LXGW WenKai TC'}                                         # muy pesadas: se traen al usarlas
INCLUIDAS = '''Inter|Montserrat|Poppins|Roboto|Roboto Condensed|Roboto Flex|Open Sans|Lato|Work Sans|DM Sans|Plus Jakarta Sans|Manrope|Outfit|Sora|Urbanist|Figtree|Lexend|Space Grotesk|Bricolage Grotesque|Hanken Grotesk|Schibsted Grotesk|Instrument Sans|Onest|Geologica|Rubik|Nunito|Quicksand|Raleway|Jost|Karla|Mulish|Barlow|Barlow Condensed|Archivo|Archivo Black|Archivo Narrow|IBM Plex Sans|Source Sans 3|Red Hat Display|Epilogue|Syne|Familjen Grotesk|Albert Sans|Public Sans|Be Vietnam Pro|Exo 2|Saira|Saira Condensed|Encode Sans|Fira Sans|Fira Sans Condensed|Titillium Web|Oswald|Bebas Neue|Anton|League Gothic|Big Shoulders Display|Teko|Fjalla One|Antonio|Pathway Extreme|Sofia Sans Extra Condensed|League Spartan|Passion One|Alfa Slab One|Titan One|Luckiest Guy|Bangers|Bowlby One|Black Ops One|Russo One|Orbitron|Audiowide|Michroma|Unbounded|Dela Gothic One|Climate Crisis|Rubik Mono One|Bungee|Monoton|Righteous|Lobster|Pacifico|Fredoka|Baloo 2|Chango|Shrikhand|Abril Fatface|Ultra|Rye|Special Elite|Press Start 2P|VT323|Silkscreen|Pixelify Sans|DotGothic16|Creepster|UnifrakturMaguntia|Limelight|Poiret One|Playfair Display|DM Serif Display|DM Serif Text|Instrument Serif|Fraunces|Cormorant Garamond|Cormorant|EB Garamond|Libre Baskerville|Libre Caslon Display|Libre Caslon Text|Bodoni Moda|Lora|Merriweather|Crimson Pro|Source Serif 4|Newsreader|Literata|Spectral|Cinzel|Marcellus|Italiana|Gloock|Young Serif|Rufina|Prata|Roboto Slab|Zilla Slab|Arvo|Bitter|Caveat|Caveat Brush|Dancing Script|Great Vibes|Allura|Parisienne|Sacramento|Satisfy|Kalam|Permanent Marker|Rock Salt|Shadows Into Light|Indie Flower|Patrick Hand|Gochi Hand|Amatic SC|Architects Daughter|Homemade Apple|Reenie Beanie|Covered By Your Grace|Nanum Pen Script|Yellowtail|Kaushan Script|Alex Brush|Mrs Saint Delafield|Pinyon Script|Playpen Sans|Comic Neue|JetBrains Mono|Space Mono|IBM Plex Mono|Roboto Mono|Fira Code|DM Mono|Courier Prime|Share Tech Mono|Comfortaa|Vollkorn|Tajawal|Rubik Glitch|Honk|Nabla|Bungee Shade|Noto Sans|Noto Serif|Noto Sans Math|Noto Sans Symbols 2'''.split('|')
def bloque(s, n):
    r, i = [], 0
    for m in re.finditer(r'^\s*' + n + r'\s*\{', s, re.M):
        i, d = m.end(), 1
        while d: d += {'{': 1, '}': -1}.get(s[i], 0); i += 1
        r.append(s[m.end():i - 1])
    return r
uno = lambda s, k, d=None: (lambda m: m.group(1) if m else d)(re.search(r'^\s*' + k + r':\s*"?([^"\n]*)"?', s, re.M))
L = []
for raiz in ('ofl', 'apache', 'ufl'):
    for c in sorted(os.listdir(f'{G}/{raiz}')):
        d = f'{G}/{raiz}/{c}'; m = f'{d}/METADATA.pb'
        if not os.path.exists(m): continue
        s = open(m, encoding='utf-8').read(); ejes = {uno(b, 'tag'): [float(uno(b, 'min_value', 0)), float(uno(b, 'max_value', 0))] for b in bloque(s, 'axes')}; ar = []
        for b in bloque(s, 'fonts'):
            f = uno(b, 'filename'); p = f'{d}/{f}'
            if f and os.path.exists(p): ar.append({'archivo': f, 'tam': os.path.getsize(p), 'peso': int(uno(b, 'weight', 400)), 'cursiva': uno(b, 'style') == 'italic', **({'ejes': ejes} if ejes and '[' in f else {})})
        lic = next((q for q in ('OFL.txt', 'LICENSE.txt', 'UFL.txt', 'LICENCE.txt') if os.path.exists(f'{d}/{q}')), None); cab = s.split('fonts {')[0]
        if ar: L.append({'nombre': uno(s, 'name'), 'dir': f'{raiz}/{c}', 'carpeta': c, 'categoria': CAT.get((re.findall(r'category:\s*"?([A-Z_]+)', s) or [''])[0], 'sans'), 'alfabetos': [NOM.get(q, q) for q in re.findall(r'^subsets:\s*"([^"]+)"', s, re.M) if q != 'menu'], 'licencia': {'ofl': 'OFL-1.1', 'apache': 'Apache-2.0', 'ufl': 'UFL-1.0'}[raiz], 'textoLicencia': lic, 'autor': uno(cab, 'designer'), 'incluida': False, 'archivos': ar})
N = {f['nombre']: f for f in L}; quiere = [n for n in dict.fromkeys(INCLUIDAS + [v for a in ALFABETOS.values() for v in a.values()]) if n not in FUERA]
print('no están en el catálogo:', [n for n in quiere if n not in N], [v for a in ALFABETOS.values() for v in a.values() if v not in N])
print('alfabeto que la familia no declara:', [(k, v) for k, a in ALFABETOS.items() for v in a.values() if v in N and k not in N[v]['alfabetos']])
F = A + '/familias'; os.makedirs(F, exist_ok=True); tot = 0
for n in quiere:
    f = N.get(n)
    if not f: continue
    if not f['textoLicencia']: print('sin licencia, no se incluye:', n); continue
    f['incluida'] = True; o = f'{F}/{f["carpeta"]}'; os.makedirs(o, exist_ok=True)
    for q in [a['archivo'] for a in f['archivos']] + [f['textoLicencia']]:
        if not os.path.exists(f'{o}/{q}'): shutil.copyfile(f'{G}/{f["dir"]}/{q}', f'{o}/{q}')
    tot += sum(a['tam'] for a in f['archivos'])
viejo = json.load(open(A + '/indice.json', encoding='utf-8')) if os.path.exists(A + '/indice.json') else {}
J = {'origen': f'https://raw.githubusercontent.com/google/fonts/{V}', 'paquetes': viejo.get('paquetes', []), 'alfabetos': ALFABETOS}
with open(A + '/indice.json', 'w', encoding='utf-8', newline='\n') as h: h.write(json.dumps(J, ensure_ascii=False)[:-1] + ', "familias": [\n' + ',\n'.join(json.dumps(f, ensure_ascii=False, separators=(',', ':')) for f in L) + '\n]}\n')
print(len(L), 'familias', sum(len(f['archivos']) for f in L), 'archivos ·', sum(f['incluida'] for f in L), 'incluidas,', tot // 2**20, 'MB · sin licencia:', [f['nombre'] for f in L if not f['textoLicencia']][:10])
g = sorted(((sum(a['tam'] for a in f['archivos']) // 2**20, f['nombre']) for f in L if f['incluida']), reverse=True); print(g[:30])

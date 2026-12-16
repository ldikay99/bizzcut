"""Storyboard de «¿Qué hay adentro?»: 10 cuadros 1080x1920 con fotos reales recortadas, en collage de papel."""
import cv2, numpy as np, os, glob, sys
from PIL import Image, ImageDraw, ImageFont
A = os.path.dirname(os.path.abspath(__file__)); R = A + '/trabajo/rec/'; W, H = 1080, 1920; rng = np.random.default_rng(4)
def rec(n): return cv2.imread(R + n + '.png', -1)
def foto(n): return cv2.imread(glob.glob(f'{A}/material/*/{n}.*')[0])
def hexa(h): return tuple(int(h[k:k + 2], 16) for k in (5, 3, 1))
def liso(c): return np.full((H, W, 3), hexa(c), np.uint8).astype(np.float32)
def poli(c, p, col): m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [np.int32(np.array(p) * 16)], 255, cv2.LINE_AA, 4); m = m[..., None] / 255.; c[:] = c * (1 - m) + np.float32(hexa(col)) * m
def rayos(a, b, cx, cy, n=14, g=0):
    c = liso(a)
    for k in range(n): t = g + k * 2 * np.pi / n; d = np.pi / n / 1.02; poli(c, [(cx, cy), (cx + 2600 * np.cos(t), cy + 2600 * np.sin(t)), (cx + 2600 * np.cos(t + d), cy + 2600 * np.sin(t + d))], b)
    return c
def franjas(a, b, an=135, g=0):
    c = liso(a); r = np.array([[np.cos(g), -np.sin(g)], [np.sin(g), np.cos(g)]])
    for x in range(-2000, 3000, an * 2): poli(c, (np.array([(x, -2500), (x + an, -2500), (x + an, 2500), (x, 2500)]) @ r.T) + (540, 960), b)
    return c
def cuadros(a, b, l=216):
    c = liso(a)
    for y in range(0, H // l + 1):
        for x in range(0, W // l + 1):
            if (x + y) % 2: poli(c, [(x * l, y * l), (x * l + l, y * l), (x * l + l, y * l + l), (x * l, y * l + l)], b)
    return c
def ondas(a, b, cx, cy, p=150):
    c = liso(a)
    for k in range(16, 0, -1): t = np.linspace(0, 6.283, 180); r = k * p * (1 + .035 * np.sin(t * 9 + k)); poli(c, np.c_[cx + r * np.cos(t), cy + r * np.sin(t)], b if k % 2 else a)
    return c
def mundo_en(fr, dentro, f, zoom=1., dx=0, dy=0, crudo=False):
    """Pone la foto f dentro de la pulpa, con sombra en el borde para que se sienta hondo."""
    y, x = np.where(dentro > 100); a, b, c, d = y.min(), y.max() + 1, x.min(), x.max() + 1; h, w = b - a, d - c
    e = max(h / f.shape[0], w / f.shape[1]) * zoom; g = cv2.resize(f, None, fx=e, fy=e, interpolation=cv2.INTER_AREA if e < 1 else cv2.INTER_CUBIC); oy = int(np.clip((g.shape[0] - h) / 2 + dy * h, 0, g.shape[0] - h)); ox = int(np.clip((g.shape[1] - w) / 2 + dx * w, 0, g.shape[1] - w))
    o = fr.astype(np.float32); p = o[..., :3].copy(); p[a:b, c:d] = g[oy:oy + h, ox:ox + w]; m = dentro[..., None] / 255.
    s = cv2.GaussianBlur(dentro, (0, 0), w * .035).astype(np.float32) / 255; s = np.clip((s - .5) * 2, 0, 1)[..., None]; s = np.roll(s, (int(w * .012), int(w * .012)), (0, 1)); p *= .38 + .62 * s; o[..., :3] = o[..., :3] * (1 - m) + p * m; return np.clip(o, 0, 255).astype(np.uint8)
def agranda(fr, n): e = n / fr.shape[1]; g = cv2.resize(fr, None, fx=e, fy=e, interpolation=cv2.INTER_AREA if e < 1 else cv2.INTER_LANCZOS4); return g
def pega(c, fr, x, y, an, g=0, papel=9, sombra=.38, dist=16, esp=False, ex=1.):
    """Pega un recorte centrado en (x, y) con orilla de papel blanco y sombra dura suave, como collage."""
    fr = agranda(fr, an); fr = fr[:, ::-1] if esp else fr
    if ex != 1: fr = cv2.resize(fr, None, fx=ex, fy=1)
    q = int(np.hypot(*fr.shape[:2])) + 60; M = cv2.getRotationMatrix2D((fr.shape[1] / 2, fr.shape[0] / 2), g, 1); M[:, 2] += q / 2 - fr.shape[1] / 2, q / 2 - fr.shape[0] / 2
    al = fr[..., 3:] / 255.; pm = np.dstack([fr[..., :3] * al, fr[..., 3]]).astype(np.float32); t = cv2.warpAffine(pm, M, (q, q), flags=cv2.INTER_LINEAR); al = t[..., 3] / 255
    k = cv2.GaussianBlur(cv2.dilate(al, cv2.getStructuringElement(2, (papel * 2 + 1,) * 2)), (0, 0), 1.2) if papel else al; T = np.zeros((H, W, 3), np.float32); Al = np.zeros((H, W), np.float32); K = Al.copy()
    x0, y0 = int(x - q / 2), int(y - q / 2); a, b, u, v = max(0, y0), min(H, y0 + q), max(0, x0), min(W, x0 + q)
    if a >= b or u >= v: return c
    T[a:b, u:v] = t[a - y0:b - y0, u - x0:v - x0, :3]; Al[a:b, u:v] = al[a - y0:b - y0, u - x0:v - x0]; K[a:b, u:v] = k[a - y0:b - y0, u - x0:v - x0]
    s = cv2.GaussianBlur(cv2.warpAffine(K, np.float32([[1, 0, dist * .6], [0, 1, dist]]), (W, H)), (0, 0), dist * .55) * sombra; c *= (1 - s)[..., None]; c[:] = c * (1 - K[..., None]) + np.float32([240, 247, 250]) * K[..., None]; c[:] = c * (1 - Al[..., None]) + T; return c
F = {n: f'{A}/trabajo/f/{n}.ttf' for n in ('slab', 'bowlby', 'titan', 'chango')}
def ficha(l, f, t, fondo, tinta):
    """Una letra impresa en un trozo de papel recortado a mano."""
    fu = ImageFont.truetype(F[f], t); b = fu.getbbox(l, anchor='ls'); p = int(t * .15); w, h = b[2] - b[0] + p * 2, int(t * 1.12); i = Image.new('RGBA', (w + 24, h + 24)); d = ImageDraw.Draw(i); j = lambda: int(rng.integers(0, max(3, int(t * .10))))
    d.polygon([(j(), j()), (w + 20 - j(), j()), (w + 20 - j(), h + 20 - j()), (j(), h + 20 - j())], fill=fondo); d.text((p - b[0] + 10, int(h * .86) + 8), l, font=fu, fill=tinta, anchor='ls'); return cv2.cvtColor(np.array(i), cv2.COLOR_RGBA2BGRA)
def letras(c, txt, y, t, cols, an=980, paso=.80):
    while True:
        rng2 = np.random.default_rng(7); L = []
        for k, l in enumerate(txt):
            if l == ' ': L.append(None); continue
            fo, ti = cols[int(rng2.integers(len(cols)))] if k % 2 else cols[k // 2 % len(cols)]; L.append(ficha(l, ('slab', 'bowlby', 'titan', 'chango')[int(rng2.integers(4))], t, fo, ti))
        w = sum(t * .5 if z is None else z.shape[1] * .90 for z in L)
        if w <= an: break
        t = int(t * an / w) - 1
    x = 540 - w / 2
    for z in L:
        if z is None: x += t * .5; continue
        pega(c, z, x + z.shape[1] * .45, y + float(rng.normal(0, t * .05)), z.shape[1], float(rng.normal(0, 4)), papel=0, dist=9, sombra=.42); x += z.shape[1] * .90
    return c
def mitad(fr, lado, borde=0): g = fr.copy(); m = fr.shape[1] // 2; n = np.arange(fr.shape[0]); z = (np.sin(n / 23.) * 3).astype(int); X = np.arange(fr.shape[1])[None]; g[..., 3] = np.where((X < m + z[:, None]) if lado == 'i' else (X >= m + z[:, None]), g[..., 3], 0); return g
def gotas(c, x, y, cols, n, r0, r1, s=3):
    r = np.random.default_rng(s)
    for k in range(n):
        t = r.uniform(0, 6.283); d = r.uniform(r0, r1); q = r.uniform(10, 42); cx, cy = x + d * np.cos(t), y + d * np.sin(t); u = np.linspace(0, 6.283, 24); e = np.c_[q * 1.7 * np.cos(u) * (1 + .25 * np.cos(u)), q * .62 * np.sin(u)]; ro = np.array([[np.cos(t), -np.sin(t)], [np.sin(t), np.cos(t)]]); p = e @ ro.T + (cx, cy); poli(c, p + (5, 9), '#00000' + '0') if False else None; poli(c, p, cols[k % len(cols)])
    return c
BN = [('#ffffff', '#141414'), ('#141414', '#ffffff')]
def fruta(n, f, **k):
    d = cv2.imread(R + n + '_dentro.png', 0)
    if n == 'aguacate': d = cv2.GaussianBlur(cv2.erode(cv2.copyMakeBorder(d, 2, 2, 2, 2, 0), cv2.getStructuringElement(2, (57, 57)))[2:-2, 2:-2], (0, 0), 5); d = cv2.GaussianBlur(((d > 127) * 255).astype(np.uint8), (0, 0), 1)
    return mundo_en(rec(n), d, foto(f), **k)
def coco():
    c = rec('coco'); h = cv2.cvtColor(c[..., :3], cv2.COLOR_BGR2HSV); v = cv2.dilate(((h[..., 0] > 32) & (h[..., 0] < 90) & (h[..., 1] > 70)).astype(np.uint8), np.ones((15, 15), np.uint8)); c[..., 3][v > 0] = 0
    a = cv2.morphologyEx(c[..., 3], cv2.MORPH_OPEN, cv2.getStructuringElement(2, (61, 61))); c[..., 3] = cv2.GaussianBlur(((cv2.GaussianBlur(a, (0, 0), 9) > 127) * 255).astype(np.uint8), (0, 0), 1); return c
def carne(m, lado):
    """Franja blanca de coco en el corte, con su orilla oscura de cáscara."""
    m = m.copy(); h, w = m.shape[:2]; a = m[..., 3] > 127; n = np.arange(w)
    for y in range(h):
        q = np.where(a[y])[0]
        if len(q) < 60: continue
        g = min(.055 * w * min(1, len(q) / (w * .22)), len(q) * .55) + 5 * np.sin(y / 17.); d = (q.max() - n) if lado == 'i' else (n - q.min()); z = (d >= 0) & (d < g) & a[y]; t = np.clip(d[z] / g, 0, 1)[:, None]; m[y, z, :3] = np.clip(np.float32([238, 248, 252]) * (1 - .10 * t) - 8 * np.sin(d[z] / 5. + y / 9.)[:, None] * .3, 0, 255); o = (d >= g) & (d < g + 13) & a[y]; m[y, o, :3] = (34, 52, 74)
    return m

def c1():
    c = rayos('#1f4bff', '#3d69ff', 540, 1270, 12, .2); pega(c, rec('mandarina'), 500, 1290, 900, -4, 12, dist=26); pega(c, rec('cuchillo'), 800, 830, 660, -78, 8, dist=30)
    letras(c, '¿QUÉ HAY', 250, 190, BN + [('#ffd400', '#141414'), ('#ff4fa0', '#ffffff')]); return letras(c, 'ADENTRO?', 445, 190, BN + [('#ff6a00', '#ffffff'), ('#ffd400', '#141414')])
def c2():
    c = rayos('#1f4bff', '#ffffff', 540, 1060, 16, .1); gotas(c, 540, 1060, ['#ff7a00', '#ffb000', '#ffd400'], 46, 330, 900); m = rec('mandarina'); pega(c, mitad(m, 'i'), 405, 1090, 900, 13, 10, dist=26); pega(c, mitad(m, 'd'), 690, 1075, 900, -14, 10, dist=26); return pega(c, rec('cuchillo'), 548, 1050, 1080, -54, 8, dist=34)
def c3():
    c = rayos('#1f4bff', '#3d69ff', 540, 1180, 12, .45); pega(c, fruta('naranja', 'globos', zoom=1.25, dy=-.2), 540, 1240, 900, 6, 12, dist=28)
    for n, x, y, an, g in (('globo_2', 205, 560, 250, 8), ('globo_5', 560, 275, 190, -5), ('globo_7', 905, 800, 170, 6), ('globo_0', 800, 460, 330, -7), ('globos2_0', 500, 960, 690, 3)): pega(c, rec(n), x, y, an, g, 8, dist=22)
    return c
def c4():
    c = franjas('#25d0b6', '#8df0de', 135, .0); pega(c, fruta('sandia', 'tulipanes', zoom=1.15), 560, 1060, 930, -12, 12, dist=30)
    for x, y, an, g, e in ((250, 1500, 620, 10, False), (850, 1560, 600, -12, True), (540, 1650, 760, 0, False)): pega(c, rec('tulipan1'), x, y, an, g, 8, dist=20, esp=e)
    return c
def c5():
    c = liso('#ff2f87')
    for x, y, an, g, e in ((90, 420, 760, 35, False), (1010, 560, 720, -60, True), (60, 1640, 760, -35, False), (1030, 1600, 760, 60, True)): pega(c, rec('hoja'), x, y, an, g, 8, dist=24, esp=e)
    pega(c, fruta('aguacate', 'guacamayas', zoom=1.2, dx=-.1), 540, 1080, 1000, 10, 12, dist=30); pega(c, rec('vuelo_0'), 400, 590, 800, 8, 8, dist=34); return pega(c, rec('vuelo_1'), 730, 1480, 720, -6, 8, dist=34, esp=True)
def c6():
    c = cuadros('#7a2cff', '#9a5cff'); pega(c, fruta('limon', 'girasoles', zoom=1.2, dx=.1), 540, 1000, 900, -8, 12, dist=30)
    for n, x, y, an, g in (('girasol_0', 190, 520, 360, 0), ('girasol_0', 880, 430, 280, 40), ('girasol_0', 930, 1420, 430, 80), ('girasol_0', 210, 1500, 520, 150), ('girasol_0', 610, 1680, 330, 20)): pega(c, rec(n), x, y, an, g, 8, dist=22)
    return c
def c7():
    c = ondas('#ff7a1a', '#ff9d3c', 540, 1060); pega(c, fruta('kiwi', 'terrazas1', zoom=1.2), 540, 1110, 830, 8, 12, dist=30)
    for n, x, y, an, g, ex in (('mari1', 320, 640, 500, 18, 1), ('mari4', 800, 420, 430, -22, .72), ('mari3', 850, 1010, 330, -14, 1), ('mari2', 190, 1280, 340, 26, .6), ('mari1', 800, 1580, 420, -30, .8), ('mari3', 330, 270, 230, 10, .7)): pega(c, rec(n), x, y, an, g, 7, dist=30, ex=ex)
    return c
def c8():
    c = liso('#d9d2c5'); pega(c, coco(), 540, 1120, 760, 0, 12, dist=24); return letras(c, '¿Y ESTE?', 430, 170, [('#ffffff', '#4a453d'), ('#4a453d', '#ffffff')], 760)
def mar(z=1.): f = foto('arrecife'); e = 1920 / f.shape[0] * z; g = cv2.resize(f, None, fx=e, fy=e, interpolation=cv2.INTER_CUBIC); cx, cy = int(513 * e), int(325 * e); x0 = int(np.clip(cx - 540, 0, g.shape[1] - W)); y0 = int(np.clip(cy - 960, 0, g.shape[0] - H)); g = g[y0:y0 + H, x0:x0 + W].astype(np.float32); u = cv2.GaussianBlur(g, (0, 0), 3); return np.clip(g * 1.35 - u * .35, 0, 255)
def c9():
    c = mar(1.0); m = coco(); pega(c, carne(mitad(m, 'i'), 'i'), 190, 960, 1240, 5, 14, dist=44, sombra=.5); return pega(c, carne(mitad(m, 'd'), 'd'), 890, 960, 1240, -5, 14, dist=44, sombra=.5)
def c10():
    c = liso('#ffd400'); B = ['#1f4bff', '#25d0b6', '#ff2f87', '#7a2cff', '#ff7a1a', '#ffffff']; P = [fruta('naranja', 'globos', zoom=1.25, dy=-.2), fruta('sandia', 'tulipanes', zoom=1.15), fruta('aguacate', 'guacamayas', zoom=1.2, dx=-.1), fruta('limon', 'girasoles', zoom=1.2, dx=.1), fruta('kiwi', 'terrazas1', zoom=1.2)]
    co = coco(); e = np.zeros(co.shape[:2], np.uint8); cv2.ellipse(e, (co.shape[1] // 2, co.shape[0] // 2), (int(co.shape[1] * .45), int(co.shape[0] * .45)), 0, 0, 360, 255, -1, 16); co[..., :3] = np.where(e[..., None] > 127, np.uint8([238, 248, 252]), co[..., :3]); d = np.zeros(co.shape[:2], np.uint8); cv2.ellipse(d, (co.shape[1] // 2, co.shape[0] // 2), (int(co.shape[1] * .37), int(co.shape[0] * .37)), 0, 0, 360, 255, -1, 16); an = foto('arrecife'); P.append(mundo_en(co, d, an[190:470, 330:700], zoom=1.0))
    for k, fr in enumerate(P):
        x, y = (k % 2) * 540, (k // 2) * 640; poli(c, [(x, y), (x + 540, y), (x + 540, y + 640), (x, y + 640)], B[k])
    for k, fr in enumerate(P): x, y = (k % 2) * 540 + 270, (k // 2) * 640 + (290 if k < 2 else 350 if k > 3 else 320); pega(c, fr, x, y, 440 if fr.shape[1] >= fr.shape[0] else 400, (-6, 5, 6, -5, 7, 0)[k], 9, dist=20)
    letras(c, 'NO LO SABES', 650, 130, BN + [('#ffd400', '#141414')], 980); return letras(c, 'HASTA ABRIRLO', 1285, 130, BN + [('#ffd400', '#141414')], 1000)
def grano(c): g = cv2.GaussianBlur(np.random.default_rng(1).normal(0, 1, (H, W)).astype(np.float32), (0, 0), .8) * 5; return np.clip(c + g[..., None], 0, 255).astype(np.uint8)
T = [('0,0 – 1,4', 'La pregunta', 'Una mandarina entera. Las letras caen una a una y el cuchillo se asoma.', 'Papel, papel, papel… y silencio'),
     ('1,4 – 1,8', '¡Tac!', 'Corte seco. El fondo explota en rayos blancos y salta el jugo.', 'Golpe de cuchillo en tabla'),
     ('1,8 – 3,6', 'Naranja', 'Adentro hay un cielo. Los globos se escapan hacia arriba.', 'Entra el ritmo, soplo de aire'),
     ('3,6 – 5,3', 'Sandía', '¡Tac! Un campo de tulipanes que crece y se sale por abajo.', 'Golpe, hojas que brotan'),
     ('5,3 – 7,2', 'Aguacate', '¡Tac! Una selva. Dos guacamayas salen volando hacia ti.', 'Golpe, aleteo y graznido'),
     ('7,2 – 8,7', 'Limón', '¡Tac! Girasoles que giran y llenan la pantalla.', 'Golpe, el ritmo sube'),
     ('8,7 – 10,4', 'Kiwi', '¡Tac! Un valle verde, y las mariposas aletean de verdad.', 'Golpe, aleteo suave'),
     ('10,4 – 11,6', 'El feo', 'Todo se detiene. Sin color. Un coco sucio en el centro.', 'La música se corta'),
     ('11,6 – 13,4', 'El mejor', 'Se abre a pantalla completa: un arrecife real con forma de corazón.', 'Crujido, ola y vuelve la música'),
     ('13,4 – 15,0', 'El remate', 'Todas abiertas. La frase cae letra por letra y se cierran: vuelve a empezar.', 'Seis golpes seguidos')]
def hoja():
    fn = lambda n, t, p=400: (lambda f: (f.set_variation_by_axes([p] if len(f.get_variation_axes()) == 1 else [p, 100]), f)[1])(ImageFont.truetype(f'{A}/trabajo/f/{n}.ttf', t)); cw, ch, m = 560, 996, 44; X = m + 5 * (cw + m); Y = 190 + 2 * (ch + 300) - 70; i = Image.new('RGB', (X, Y), '#ffffff'); d = ImageDraw.Draw(i)
    d.text((m, 58), '¿Qué hay adentro?', font=fn('archivo', 78, 800), fill='#141414'); d.text((X - m, 84), '15 segundos · vertical · fotos reales en collage, movimiento cuadro a cuadro', font=fn('archivo', 36, 500), fill='#555555', anchor='ra')
    for k, (t, n, q, so) in enumerate(T):
        x, y = m + (k % 5) * (cw + m), 190 + (k // 5) * (ch + 300); i.paste(Image.open(f'{A}/trabajo/cuadros/{k + 1:02d}.png').resize((cw, ch), 1), (x, y)); y += ch + 20
        d.text((x, y), f'{k + 1}. {n}', font=fn('archivo', 38, 800), fill='#141414'); d.text((x + cw, y + 5), t + ' s', font=fn('archivo', 30, 600), fill='#d6246e', anchor='ra'); f = fn('archivo', 29, 450); y += 54; l = ''
        for p in q.split() + [None]:
            if p is None or d.textlength(l + ' ' + p, font=f) > cw: d.text((x, y), l.strip(), font=f, fill='#333333'); y += 38; l = ''
            l += ' ' + (p or '')
        d.text((x, y + 8), 'Sonido: ' + so, font=fn('archivo', 26, 500), fill='#7a7a7a')
    i.save(A + '/salida/storyboard.jpg', quality=92)
if __name__ == '__main__':
    q = [int(x) for x in sys.argv[1].split(',')] if len(sys.argv) > 1 else range(1, 11); os.makedirs(A + '/trabajo/cuadros', exist_ok=True)
    for k in q: cv2.imwrite(f'{A}/trabajo/cuadros/{k:02d}.png', grano(globals()[f'c{k}']()))
    hoja()

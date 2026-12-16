"""Muestra de estilo: Dayanne recortada en papel, 10 poses por segundo, con trazos a mano que se dibujan y tiemblan."""
import sys, os, cv2, numpy as np
A = os.path.dirname(os.path.abspath(__file__)); Q = os.path.join(A, '..', 'que-hay-adentro'); sys.path.insert(0, Q)
import storyboard as S
from PIL import Image, ImageDraw, ImageFont
W, H = 1080, 1920; FU = {'b': A + '/trabajo/f/caveat-brush.ttf', 'g': A + '/trabajo/f/gochi-hand.ttf'}
def sal(u): u = np.clip(u, 0, 1); return 1 - (1 - u) ** 3
def rebote(u): u = np.clip(u, 0, 1); return 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2
def ella(n, k, modo='color'):
    i = cv2.imread(f'{A}/trabajo/mate/{n}_{k:02d}.png', -1); f = i[..., :3].astype(np.float32) / 255; a = i[..., 3].copy(); a[-3:] = a[-4]
    f = np.clip(f, 0, 1) ** .74; f = np.clip((f - .5) * 1.10 + .52, 0, 1); g = f @ np.float32([.114, .587, .299])
    if modo == 'bn': g = np.clip((g - .42) * 1.45 + .50, 0, 1); y, x = np.mgrid[0:H, 0:W]; t = (np.sin((x + y) * .42) * np.sin((x - y) * .42)) * .16; f = np.repeat(np.clip(g + t * (1 - np.abs(g * 2 - 1)), 0, 1)[..., None], 3, 2)
    else: f = np.clip(g[..., None] + (f - g[..., None]) * 1.18, 0, 1) * np.float32([.97, 1.0, 1.03]); f = np.clip(f, 0, 1)
    return np.dstack([f * 255, a]).astype(np.uint8)
def tijera(fr, eps=7, r=15, s=0):
    """Contorno de papel cortado con tijera: recto por tramos, con un margen blanco irregular."""
    b = cv2.copyMakeBorder((fr[..., 3] > 110).astype(np.uint8) * 255, 60, 60, 60, 60, cv2.BORDER_CONSTANT); b[-61:] = b[-62]; b = cv2.morphologyEx(b, cv2.MORPH_CLOSE, cv2.getStructuringElement(2, (45, 45))); b = cv2.dilate(b, cv2.getStructuringElement(2, (r * 2 + 1,) * 2)); c, _ = cv2.findContours(b, 0, 2); o = b * 0; rg = np.random.default_rng(s)
    for q in c:
        if cv2.contourArea(q) > 5000: p = cv2.approxPolyDP(q, eps, True)[:, 0] + rg.normal(0, 2.2, (len(cv2.approxPolyDP(q, eps, True)), 2)); cv2.fillPoly(o, [np.int32(p * 16)], 255, cv2.LINE_AA, 4)
    return o
def pega_ella(c, fr, x, y, e, g=0, s=0, papel='#fbf8f2'):
    m = tijera(fr, s=s); al = cv2.copyMakeBorder(fr, 60, 60, 60, 60, cv2.BORDER_CONSTANT); h, w = m.shape; M = cv2.getRotationMatrix2D((w / 2, h - 60), g, e); M[:, 2] += x - w / 2, y - (h - 60)
    P = cv2.warpAffine(m, M, (W, H), flags=cv2.INTER_AREA if e < 1 else cv2.INTER_LINEAR).astype(np.float32) / 255; a = al[..., 3:] / 255.; t = cv2.warpAffine(np.dstack([al[..., :3] * a, al[..., 3]]).astype(np.float32), M, (W, H), flags=cv2.INTER_LINEAR)
    z = cv2.GaussianBlur(cv2.warpAffine(P, np.float32([[1, 0, 16], [0, 1, 22]]), (W, H)), (0, 0), 14) * .42; c *= (1 - z)[..., None]; c[:] = c * (1 - P[..., None]) + np.float32(S.hexa(papel)) * P[..., None]; q = t[..., 3:] / 255 * P[..., None]; c[:] = c * (1 - q) + t[..., :3] * P[..., None]; return c
RU = cv2.GaussianBlur(np.random.default_rng(2).normal(0, 1, (H, W)).astype(np.float32), (0, 0), 1.3); RU /= RU.std()
def suaviza(p, n=26):
    p = np.float32(p); o = []
    for k in range(len(p) - 1):
        a, b, c, d = p[max(0, k - 1)], p[k], p[k + 1], p[min(len(p) - 1, k + 2)]; t = np.linspace(0, 1, n, endpoint=False)[:, None]; o.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    return np.vstack(o + [p[-1:]])
def trazo(c, p, col, g, u, s, curva=True):
    """Trazo de marcador: se dibuja hasta u (0-1) y tiembla un poco en cada pose (s)."""
    if u <= 0: return c
    p = suaviza(p) if curva else np.float32(p); p = p[:max(2, int(len(p) * min(1, u)))]; r = np.random.default_rng(s); n = max(2, len(p) // 14 + 2); d = np.stack([np.interp(np.linspace(0, 1, len(p)), np.linspace(0, 1, n), r.normal(0, 3.2, n)) for _ in (0, 1)], 1); p = p + d; m = np.zeros((H, W), np.uint8); gr = g * (1 + .22 * np.interp(np.linspace(0, 1, len(p)), np.linspace(0, 1, n), r.normal(0, 1, n)))
    for k in range(len(p) - 1): cv2.line(m, tuple(int(v * 8) for v in p[k]), tuple(int(v * 8) for v in p[k + 1]), 255, max(2, int(gr[k])), cv2.LINE_AA, 3)
    m = m / 255. * np.clip(1.25 + RU * .33, .25, 1); c[:] = c * (1 - m[..., None]) + np.float32(S.hexa(col)) * m[..., None]; return c
def mano(c, txt, x, y, t, col, u, s, g=0, f='b'):
    """Letra a mano que aparece de izquierda a derecha."""
    if u <= 0: return c
    i = Image.new('L', (W, H)); fu = ImageFont.truetype(FU[f], t); ImageDraw.Draw(i).text((x, y), txt, font=fu, fill=255, anchor='mm'); r = np.random.default_rng(s); m = np.array(i); wt = fu.getlength(txt); m[:, int(x - wt / 2 + wt * min(1, u) + (40 if u >= 1 else 0)):] = 0; M = cv2.getRotationMatrix2D((x, y), g + r.normal(0, .5), 1); M[:, 2] += r.normal(0, 1.6, 2); m = cv2.warpAffine(m, M, (W, H)) / 255. * np.clip(1.3 + RU * .3, .3, 1); c[:] = c * (1 - m[..., None]) + np.float32(S.hexa(col)) * m[..., None]; return c
def rasgado(c, pts, col, s=0, sombra=.35):
    """Pedazo de papel de color con el borde rasgado y su filo blanco."""
    r = np.random.default_rng(s); p = np.float32(pts); q = []
    for a, b in zip(p, np.roll(p, -1, 0)): n = max(3, int(np.hypot(*(b - a)) / 16)); t = np.linspace(0, 1, n, endpoint=False)[:, None]; q.append(a + (b - a) * t + r.normal(0, 5.5, (n, 2)))
    q = np.vstack(q); m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [np.int32(q * 16)], 255, cv2.LINE_AA, 4); m = m / np.float32(255); z = cv2.GaussianBlur(cv2.warpAffine(m, np.float32([[1, 0, 8], [0, 1, 14]]), (W, H)), (0, 0), 10) * sombra; c *= (1 - z)[..., None]; c[:] = c * (1 - m[..., None]) + 250 * m[..., None]; n = cv2.warpAffine(cv2.erode(m, np.ones((9, 9), np.uint8)), np.float32([[1, 0, -2], [0, 1, 4]]), (W, H)); c[:] = c * (1 - n[..., None]) + np.float32(S.hexa(col)) * n[..., None]; return c
FI = {}
def fichas(c, txt, y, t, cols, T, t0, paso=.07, an=940):
    k0 = (txt, t)
    if k0 not in FI:
        r = np.random.default_rng(5); FI[k0] = [None if l == ' ' else (S.ficha(l, ('slab', 'bowlby', 'titan', 'chango')[int(r.integers(4))], t, *cols[k % len(cols)]), r.normal(0, 4), r.normal(0, t * .05)) for k, l in enumerate(txt)]
    L = FI[k0]; w = sum(t * .4 if z is None else z[0].shape[1] * .9 for z in L); x = 540 - w / 2; n = 0
    for z in L:
        if z is None: x += t * .4; continue
        u = (T - t0 - n * paso) / .2; n += 1
        if u > 0: S.pega(c, z[0], x + z[0].shape[1] * .45, y + z[2] - (1 - rebote(u)) * 260, int(z[0].shape[1]), z[1] + (1 - sal(u)) * 25, papel=0, dist=9, sombra=.42)
        x += z[0].shape[1] * .9
    return c
BN = [('#ffffff', '#141414'), ('#141414', '#ffffff')]
def vuelta(x, y, a, b, n=1.15, g=-.2, t0=-2.2): t = np.linspace(t0, t0 + 6.283 * n, 15); r = 1 + .05 * np.linspace(-1, 1, 15); q = np.c_[a * r * np.cos(t), b * r * np.sin(t)]; return q @ np.array([[np.cos(g), np.sin(g)], [-np.sin(g), np.cos(g)]]) + (x, y)
def estrella(x, y, r, g=0): return [(x + (r if k % 2 == 0 else r * .42) * np.sin(g + k * np.pi / 5), y - (r if k % 2 == 0 else r * .42) * np.cos(g + k * np.pi / 5)) for k in range(11)]
def recta(p, n=40): p = np.float32(p); return np.vstack([np.linspace(a, b, max(2, int(np.hypot(*(b - a)) / 8))) for a, b in zip(p[:-1], p[1:])])
def ea(T, k):
    c = S.liso('#ffcf0d'); rasgado(c, [(90, 720), (985, 640), (1030, 1600), (50, 1640)], '#1f4bff', 3); s = k; e = sal(T / .35)
    pega_ella(c, ella('a', min(21, k)), 540, 1935 + (1 - rebote(T / .4)) * 900, 1.0, (-1.2, 1.0, -.4)[k % 3] * .8, k); rasgado(c, [(-40, 1800), (1120, 1770), (1120, 1990), (-40, 1990)], '#ff4f3a', 4)
    trazo(c, [(960, 640), (1015, 730), (985, 840), (880, 905)], '#ffffff', 17, (T - 1.15) / .3, s); trazo(c, recta([(925, 835), (870, 908), (960, 935)]), '#ffffff', 17, (T - 1.42) / .15, s, False); mano(c, 'esta soy yo', 760, 560, 118, '#141414', (T - .85) / .35, s, 5)
    for j, (x, y) in enumerate(((170, 590), (90, 690))): trazo(c, recta(estrella(x, y, 52 - j * 14, .2 + j)), '#ffffff', 12, (T - .6 - j * .12) / .25, s + j, False)
    co = BN + [('#ff4f3a', '#ffffff'), ('#ffffff', '#1f4bff')]; fichas(c, 'MI', 220, 135, co, T, .2); return fichas(c, 'HISTORIA', 385, 112, co[::-1], T, .34)
def eb(T, k):
    c = S.franjas('#ff8fb8', '#ffa9c8', 120, .5); s = k; rasgado(c, [(50, 900), (1010, 830), (1045, 1740), (25, 1770)], '#fff4d6', 8)
    pega_ella(c, ella('b', min(21, k), 'bn'), 530 + (1 - sal(T / .3)) * 900, 1935, 1.0, (1.0, -.6, .4)[k % 3] * .8, k); rasgado(c, [(-40, 1815), (1120, 1845), (1120, 1990), (-40, 1990)], '#25a08f', 9)
    r = np.random.default_rng(11); t = np.linspace(0, 1, 46); ov = np.c_[590 + 250 * np.cos(t * 41) * (.55 + .45 * np.sin(t * 9 + 1)), 505 + 150 * np.sin(t * 37 + .6) * (.6 + .4 * np.cos(t * 7))]; trazo(c, ov, '#141414', 13, (T - .4) / 1.0, s)
    for j, (x, y, g, t0) in enumerate(((165, 560, -14, .7), (965, 700, 12, .95), (120, 830, 8, 1.2))): mano(c, '?', x, y, 250 - j * 40, ('#e8274b', '#1f4bff', '#141414')[j], 1 if T > t0 else 0, s + j, g)
    return mano(c, '¿y ahora qué?', 540, 225, 175, '#141414', (T - .9) / .5, s, -3)
def ec(T, k):
    c = S.rayos('#12b5a6', '#2cc9ba', 540, 1250, 12, .1 + (k // 2) * .04); s = k
    for j in range(14): t = 3.35 + j * .222; a, b = 660, 860 + (j % 2) * 60; trazo(c, recta([(540 + a * np.cos(t), 1260 + a * np.sin(t) * 1.02), (540 + b * np.cos(t), 1260 + b * np.sin(t) * 1.02)]), '#fff06a', 17, (T - .25 - j * .025) / .16, s + j, False)
    R = S.rec
    for j, (n, x, y, an, t0) in enumerate((('girasol_0', 130, 1330, 330, .35), ('girasol_0', 965, 1440, 380, .45), ('tulipan1', 150, 1650, 480, .25))): u = rebote((T - t0) / .28); u > .05 and S.pega(c, R(n), x, y, max(8, int(an * u)), k * (3, -3, 0)[j], 8, dist=18)
    pega_ella(c, ella('c', min(22, k)), 540, 1935 + (1 - rebote(T / .35)) * 900, 1.0, (-1.0, .8, 0)[k % 3] * .8, k)
    for j, (n, x, y, an, t0) in enumerate((('mari1', 160, 800, 290, .6), ('mari3', 925, 700, 240, .8), ('mari4', 960, 985, 170, 1.0))):
        if T > t0: v = T - t0; S.pega(c, R(n), x + (-1) ** j * v * 22, y - v * 60 + 14 * np.sin(k * 1.3 + j), an, (18, -16, 12)[j], 6, dist=26, ex=(1, .62, .34, .62)[(k + j) % 4])
    rasgado(c, [(-40, 1800), (1120, 1830), (1120, 1990), (-40, 1990)], '#ffcf0d', 12); fichas(c, '¡Y AQUÍ', 215, 138, BN + [('#ff2f87', '#ffffff'), ('#ffcf0d', '#141414')], T, .5, .06); return fichas(c, 'ESTOY!', 410, 138, BN + [('#ffcf0d', '#141414'), ('#ff2f87', '#ffffff')], T, .9, .06)
ESC = ((ea, 22), (eb, 22), (ec, 23))
def pose(n):
    k = n
    for f, d in ESC:
        if k < d: c = f(k / 10 + .05, k); break
        k -= d
    g = cv2.GaussianBlur(np.random.default_rng(n % 4).normal(0, 1, (H, W)).astype(np.float32), (0, 0), .8) * 5; cv2.imwrite(f'{A}/trabajo/p/{n:03d}.png', np.clip(c + g[..., None], 0, 255).astype(np.uint8)); return n
if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    cv2.setNumThreads(1); N = [int(x) for x in sys.argv[1].split(',')] if len(sys.argv) > 1 else range(sum(d for _, d in ESC))
    with ProcessPoolExecutor(8) as e:
        for j, n in enumerate(e.map(pose, N)): print(f'pose {j + 1}/{len(N)}', flush=True) if j % 8 == 7 else None

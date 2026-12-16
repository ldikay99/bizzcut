"""Taller de papel del piloto: fondos, recortes con tijera, papel rasgado, marcador que tiembla y letras. Todo en 1080x1920, BGR float."""
import os, cv2, numpy as np
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFont
cv2.setNumThreads(1)          # antes de cualquier operación: si no, los procesos hijos se quedan esperando hilos que no existen
A = os.path.dirname(os.path.abspath(__file__)); W, H = 1080, 1920
FU = {n: f'{A}/trabajo/f/{n}.ttf' for n in ('slab', 'bowlby', 'titan', 'chango', 'archivo')}; FU.update(b=A + '/trabajo/f/caveat-brush.ttf', g=A + '/trabajo/f/gochi-hand.ttf')
EL = lambda r: cv2.getStructuringElement(2, (int(r) * 2 + 1,) * 2)
def sal(u): u = np.clip(u, 0, 1); return 1 - (1 - u) ** 3
def rebote(u): u = np.clip(u, 0, 1); return 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2
def hexa(h): return np.float32([int(h[k:k + 2], 16) for k in (5, 3, 1)])
def liso(c): return np.full((H, W, 3), hexa(c), np.float32)
RU = cv2.GaussianBlur(np.random.default_rng(2).normal(0, 1, (H, W)).astype(np.float32), (0, 0), 1.3); RU /= RU.std()
FIB = cv2.GaussianBlur(np.random.default_rng(3).normal(0, 1, (H, W)).astype(np.float32), (0, 0), 14); FIB /= FIB.std()

# ── mezcla por recuadro: solo se toca la zona que cambia ──
def caja(m, mar=2):
    x, y, w, h = cv2.boundingRect((m > 0).astype(np.uint8)); return (slice(max(0, y - mar), min(H, y + h + mar)), slice(max(0, x - mar), min(W, x + w + mar))) if w else None
def tinta(c, m, col):
    """m: máscara 0-1; col: '#hex' o imagen."""
    b = caja(m)
    if b: q = m[b][..., None]; c[b] = c[b] * (1 - q) + (hexa(col) if isinstance(col, str) else col[b]) * q
    return c
def sombra(c, m, dx, dy, r, f):
    z = cv2.GaussianBlur(cv2.resize(cv2.warpAffine(m, np.float32([[1, 0, dx], [0, 1, dy]]), (W, H)), (W // 4, H // 4), interpolation=cv2.INTER_AREA), (0, 0), max(.6, r / 4)); c *= (1 - f * cv2.resize(z, (W, H)))[..., None]; return c
def poligono(p): m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [np.int32(np.float32(p) * 16)], 255, cv2.LINE_AA, 4); return m / np.float32(255)
def poli(c, p, col): return tinta(c, poligono(p), col)

# ── fondos ──
def rayos(a, b, cx, cy, n=14, g=0):
    c = liso(a)
    for k in range(n): t = g + k * 2 * np.pi / n; d = np.pi / n; poli(c, [(cx, cy), (cx + 2600 * np.cos(t), cy + 2600 * np.sin(t)), (cx + 2600 * np.cos(t + d), cy + 2600 * np.sin(t + d))], b)
    return c
def ondas(a, b, cx, cy, p=150, f=0):
    c = liso(a)
    for k in range(16, 0, -1): t = np.linspace(0, 6.283, 180); r = k * p * (1 + .035 * np.sin(t * 9 + k + f)); poli(c, np.c_[cx + r * np.cos(t), cy + r * np.sin(t)], b if k % 2 else a)
    return c
def lunares(a, b, p=120, r=26):
    c = liso(a); m = np.zeros((H, W), np.uint8)
    for j, y in enumerate(range(0, H + p, p // 2)):
        for x in range(0, W + p, p): cv2.circle(m, (int((x + (j % 2) * p / 2) * 16), y * 16), r * 16, 255, -1, cv2.LINE_AA, 4)
    return tinta(c, m / np.float32(255), b)
@lru_cache(2)
def _cuaderno():
    c = liso('#fdf4de')
    for x in range(30, W, 60): c[:, x - 1:x + 1] = c[:, x - 1:x + 1] * .25 + hexa('#a9d3ee') * .75
    for y in range(24, H, 60): c[y - 1:y + 1] = c[y - 1:y + 1] * .25 + hexa('#a9d3ee') * .75
    c[:, 88:92] = hexa('#ff8d86'); return c * (1 + .006 * FIB)[..., None]
def cuaderno(): return _cuaderno().copy()

# ── papel ──
def borde(pts, s, am=5.5, paso=16):
    r = np.random.default_rng(s); p = np.float32(pts); q = []
    for a, b in zip(p, np.roll(p, -1, 0)): n = max(2, int(np.hypot(*(b - a)) / paso)); t = np.linspace(0, 1, n, endpoint=False)[:, None]; q.append(a + (b - a) * t + r.normal(0, am, (n, 2)))
    return np.vstack(q)
def rasgado(c, pts, col, s=0, f=.35, filo=8, am=5.5):
    """Papel de color con borde rasgado y su filo blanco. col puede ser una imagen (por ejemplo, una página garabateada)."""
    m = poligono(borde(pts, s, am)); sombra(c, m, 7, 12, 10, f); tinta(c, m, '#fdfcf8'); n = cv2.warpAffine(cv2.erode(m, np.ones((filo, filo), np.uint8)), np.float32([[1, 0, -1], [0, 1, 3]]), (W, H))
    return tinta(c, n, np.clip((hexa(col) if isinstance(col, str) else col) * (1 + .007 * FIB)[..., None], 0, 255))
def tijera(pts, s=0, am=3): return borde(pts, s, am, 140)
def carton(c, pts, col, s=0, f=.35, d=12): m = poligono(tijera(pts, s)); sombra(c, m, d * .6, d, d * .8, f); return tinta(c, m, np.clip(hexa(col) * (1 + .007 * FIB)[..., None], 0, 255))
@lru_cache(64)
def rec(n): return cv2.imread(f'{A}/trabajo/rec/{n}.png', -1)
def pega(c, fr, x, y, an, g=0, papel=8, f=.38, dist=16, ex=1., orilla='#faf7f0'):
    """Pega un recorte centrado en (x, y), de ancho an, con orilla de papel y sombra."""
    if an < 6: return c
    h, w = fr.shape[:2]; e = an / w
    if e < .6: fr = cv2.resize(fr, None, fx=e, fy=e, interpolation=cv2.INTER_AREA); h, w = fr.shape[:2]; e = 1
    p = int(papel / e) + 8; fr = cv2.copyMakeBorder(fr, p, p, p, p, cv2.BORDER_CONSTANT); h, w = fr.shape[:2]; r = np.deg2rad(g); co, se = np.cos(r) * e, np.sin(r) * e; M = np.float32([[co * ex, se, 0], [-se * ex, co, 0]]); M[:, 2] = np.float32([x, y]) - M[:, :2] @ (w / 2, h / 2)
    al = fr[..., 3:].astype(np.float32) / 255; t = cv2.warpAffine(np.dstack([fr[..., :3] * al, al]).astype(np.float32), M, (W, H), flags=cv2.INTER_LINEAR if e <= 1 else cv2.INTER_CUBIC); a = np.clip(t[..., 3], 0, 1)
    if a.max() <= 0: return c
    k = cv2.GaussianBlur(cv2.dilate(a, EL(papel)), (0, 0), 1.1) if papel else a; sombra(c, k, dist * .6, dist, dist * .6, f); tinta(c, k, orilla); b = caja(a)
    if b: c[b] = c[b] * (1 - a[b][..., None]) + np.clip(t[b][..., :3], 0, 255)
    return c

# ── Dayanne: solo luz y tinta de impresión; nunca se toca su forma ──
def _busto(a):
    """Recorte de busto con base redondeada: las mangas que la cámara cortó recto quedan cortadas con tijera."""
    y, x = np.mgrid[0:H, 0:W].astype(np.float32); ok = (y < 1180) | ((np.abs((x - 540) / 530) ** 3.2 + np.abs((y - 1180) / 730) ** 3.2) < 1); return a * cv2.GaussianBlur((ok & (x > 14) & (x < W - 14)).astype(np.float32), (0, 0), 1.5)
def _trama(g, p, an): y, x = np.mgrid[0:H, 0:W].astype(np.float32); c, s = np.cos(an), np.sin(an); return np.cos((x * c + y * s) * 2 * np.pi / p) * np.cos((-x * s + y * c) * 2 * np.pi / p) * .5
@lru_cache(6)
def ella(n, k, modo='dia', busto=False, tin='#1f3bff', pap='#ffffff', punto=13):
    i = cv2.imread(f'{A}/trabajo/mate2/{n}_{k:02d}.png', -1); f = i[..., :3].astype(np.float32) / 255; a = i[..., 3].astype(np.float32) / 255; a[-3:] = a[-4]
    if modo in ('neon', 'bn', 'riso') and n in NEON:                                     # luz morada del estudio: se quita el exceso de magenta, como un balance de blancos
        B, G, R = [f[..., q] for q in range(3)]; ex = np.clip(np.minimum(B, R) - G, 0, 1); B2 = B - ex * .95 - np.clip(B - R, 0, 1) * .55; f2 = np.dstack([B2, G + ex * .16, R - ex * .10]); f = np.clip(f2 * ((f @ LUM + .02) / (np.clip(f2, 0, 1) @ LUM + .02))[..., None] ** .6, 0, 1)
    if n == 'rie': ci = np.clip(np.minimum(f[..., 0], f[..., 1]) - f[..., 2], 0, 1); q = cv2.GaussianBlur(np.clip(ci * 9, 0, 1), (0, 0), 3)[..., None]; f = f * (1 - q) + (f @ LUM)[..., None] * np.float32([.97, .98, 1.04]) * q      # reflejo turquesa de la pantalla en el lente: se vuelve un brillo gris
    g = f @ LUM
    if modo in ('dia', 'neon'):
        f = f ** (.74 if modo == 'dia' else .92); f = np.clip((f - .5) * 1.08 + .52, 0, 1); g = (f @ LUM)[..., None]; f = np.clip(g + (f - g) * (1.16 if modo == 'dia' else .92), 0, 1) * np.float32([.97, 1, 1.03])
    else:
        v = a > .9; lo, hi = np.percentile(g[v], (2, 99.3)); g = np.clip((g - lo) / (hi - lo), 0, 1) ** (.98 if modo == 'bn' else .84); u = cv2.GaussianBlur(g, (0, 0), 2.5); g = np.clip(g + (g - u) * .9, 0, 1); p = np.clip((g + _trama(g, punto, .6) * (.34 if modo == 'bn' else .62) * (1 - np.abs(g * 2 - 1) ** 2) - .5) * (1.5 if modo == 'bn' else 2.4) + .5, 0, 1)[..., None]
        f = (hexa('#151515') if modo == 'bn' else hexa(tin)) / 255 * (1 - p) + hexa('#f7f5f0' if modo == 'bn' else pap) / 255 * p
    if busto: a = _busto(a)
    return np.dstack([np.clip(f, 0, 1) * 255, a]).astype(np.float32)
LUM = np.float32([.114, .587, .299]); NEON = ('sueno', 'duda', 'i_ok', 'i_pelo', 'i_manos', 'rie')
def silueta(a, s, r=13, eps=6, busto=False):
    """Contorno de papel cortado con tijera: recto por tramos y con margen irregular."""
    P = 70; b = cv2.copyMakeBorder((a > .45).astype(np.uint8) * 255, P, P, P, P, cv2.BORDER_CONSTANT)
    if not busto: b[-P - 1:] = b[-P - 2]
    b = cv2.morphologyEx(b, cv2.MORPH_CLOSE, EL(24)); b = cv2.dilate(b, EL(r)); c, _ = cv2.findContours(b, 0, 2); o = b * 0; rg = np.random.default_rng(s)
    for q in c:
        if cv2.contourArea(q) > 9000: p = cv2.approxPolyDP(q, eps, True)[:, 0]; cv2.fillPoly(o, [np.int32((p + rg.normal(0, 1.8, p.shape)) * 16)], 255, cv2.LINE_AA, 4)
    return o, P
def pega_ella(c, fr, x, y, e, g=0, s=0, orilla='#fbf8f2', busto=False, recorte=None, f=.42, r=13):
    """(x, y): dónde cae el centro del borde inferior de la toma. recorte: máscara que limita dónde se ve (marco, rasgadura)."""
    m, P = silueta(fr[..., 3], s, r / max(e, .5), 6, busto); h, w = m.shape; t = cv2.copyMakeBorder(fr, P, P, P, P, cv2.BORDER_CONSTANT)
    if e < .6: q = e; m = cv2.resize(m, None, fx=q, fy=q, interpolation=cv2.INTER_AREA); t = np.dstack([t[..., :3] * t[..., 3:], t[..., 3]]); t = cv2.resize(t, None, fx=q, fy=q, interpolation=cv2.INTER_AREA)
    else: q = 1; t = np.dstack([t[..., :3] * t[..., 3:], t[..., 3]])
    M = cv2.getRotationMatrix2D((w * q / 2, (h - P) * q), g, e / q); M[:, 2] += x - w * q / 2, y - (h - P) * q; k = cv2.warpAffine(m, M, (W, H), flags=cv2.INTER_LINEAR).astype(np.float32) / 255; t = cv2.warpAffine(t, M, (W, H), flags=cv2.INTER_LINEAR if e <= 1 else cv2.INTER_CUBIC)
    if recorte is not None: k = k * recorte
    sombra(c, k, 14, 20, 15, f) if recorte is None else None; tinta(c, k, orilla); b = caja(k)
    if b: a = np.clip(t[b][..., 3:], 0, 1) * k[b][..., None]; c[b] = c[b] * (1 - a) + np.clip(t[b][..., :3], 0, 255) * k[b][..., None]
    return c

# ── marcador ──
def suaviza(p, n=22):
    p = np.float32(p); o = []; t = np.linspace(0, 1, n, endpoint=False)[:, None]
    for k in range(len(p) - 1): a, b, c, d = p[max(0, k - 1)], p[k], p[k + 1], p[min(len(p) - 1, k + 2)]; o.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    return np.vstack(o + [p[-1:]])
def recta(p): p = np.float32(p); return np.vstack([np.linspace(a, b, max(2, int(np.hypot(*(b - a)) / 8))) for a, b in zip(p[:-1], p[1:])])
def raya(p, g, u, s, curva=True, tiembla=3.0, desde=0.):
    """Máscara de un trazo dibujado hasta u, que tiembla en cada pose s."""
    p = suaviza(p) if curva else recta(p); L = len(p); i0 = int(L * np.clip(desde, 0, 1)); p = p[i0:max(i0 + 2, int(L * np.clip(u, 0, 1)))]; r = np.random.default_rng(s); n = max(2, L // 14 + 2); q = np.linspace(0, 1, n); t = np.linspace(0, 1, L)[i0:i0 + len(p)]
    p = p + np.stack([np.interp(t, q, r.normal(0, tiembla, n)) for _ in (0, 1)], 1); gr = g * (1 + .2 * np.interp(t, q, r.normal(0, 1, n))) * np.clip(.55 + np.minimum(np.arange(len(p)), np.arange(len(p))[::-1]) / 7, 0, 1); m = np.zeros((H, W), np.uint8); z = np.int32(p * 8)
    for k in range(len(p) - 1): cv2.line(m, tuple(map(int, z[k])), tuple(map(int, z[k + 1])), 255, max(2, int(round(gr[k]))), cv2.LINE_AA, 3)
    return m / np.float32(255) * np.clip(1.22 + RU * .30, .3, 1)
def trazo(c, p, col, g, u, s, curva=True, **k): return c if u <= 0 else tinta(c, raya(p, g, u, s, curva, **k), col)
def flecha(c, p, col, g, u, s, t=48):
    """Flecha: primero el cuerpo y luego la punta."""
    trazo(c, p, col, g, u / .75, s); q = suaviza(p)
    if u > .75: d = q[-1] - q[-9]; d /= np.hypot(*d) + 1e-6; n = np.float32([-d[1], d[0]]); trazo(c, [q[-1] - d * t + n * t * .7, q[-1], q[-1] - d * t - n * t * .7], col, g, (u - .75) / .25, s + 1, False)
    return c
def estrella(x, y, r, g=0): return [(x + (r if k % 2 == 0 else r * .42) * np.sin(g + k * np.pi / 5), y - (r if k % 2 == 0 else r * .42) * np.cos(g + k * np.pi / 5)) for k in range(11)]
def corazon(x, y, r, g=0): t = np.linspace(.25, 6.45, 22); q = np.c_[16 * np.sin(t) ** 3, -(13 * np.cos(t) - 5 * np.cos(2 * t) - 2 * np.cos(3 * t) - np.cos(4 * t))] * r / 16; return q @ np.float32([[np.cos(g), np.sin(g)], [-np.sin(g), np.cos(g)]]) + (x, y)
def ovillo(cx, cy, rx, ry, n, s=0):
    """Enredo continuo que crece del centro hacia fuera."""
    r = np.random.default_rng(s); t = np.linspace(0, 1, n); a = np.cumsum(r.uniform(.9, 2.3, n) * np.where(r.random(n) < .12, -1, 1)); d = (.18 + .82 * np.minimum(1, t * 1.15)) * r.uniform(.45, 1.0, n); return np.c_[cx + rx * d * np.cos(a), cy + ry * d * np.sin(a)]
@lru_cache(64)
def _letra(txt, t, f): fu = ImageFont.truetype(FU[f], t); w = int(fu.getlength(txt)); i = Image.new('L', (w + 80, int(t * 1.7))); ImageDraw.Draw(i).text((40, int(t * .85)), txt, font=fu, fill=255, anchor='lm'); return np.array(i), w
def mano(c, txt, x, y, t, col, u, s, g=0, f='b', sombra_=None, grosor=0):
    """Letra a mano que aparece de izquierda a derecha y tiembla. (x, y) es el centro."""
    if u <= 0: return c
    m, w = _letra(txt, t, f); m = m.copy(); m[:, int(40 + w * min(1, u)) if u < 1 else m.shape[1]:] = 0; r = np.random.default_rng(s); m = cv2.dilate(m, EL(grosor)) if grosor else m
    M = cv2.getRotationMatrix2D((m.shape[1] / 2, m.shape[0] / 2), g + r.normal(0, .45), 1 + r.normal(0, .004)); M[:, 2] += x - m.shape[1] / 2 + r.normal(0, 1.4), y - m.shape[0] / 2 + r.normal(0, 1.4); m = cv2.warpAffine(m, M, (W, H)) / np.float32(255)
    if sombra_: tinta(c, cv2.warpAffine(m, np.float32([[1, 0, 5], [0, 1, 7]]), (W, H)), sombra_)
    return tinta(c, m * np.clip(1.3 + RU * .28, .35, 1), col)

# ── letras de revista ──
@lru_cache(8)
def _fichas(txt, t, cols):
    r = np.random.default_rng(sum(map(ord, txt)) + t); o = []; n = 0
    for l in txt:
        if l == ' ': o.append(None); continue
        fo, ti = cols[n % len(cols)]; fu = ImageFont.truetype(FU[('slab', 'bowlby', 'titan', 'chango')[int(r.integers(4))]], t); b = fu.getbbox(l, anchor='ls'); p = int(t * .15); w, h = b[2] - b[0] + p * 2, int(t * 1.14); i = Image.new('RGBA', ((w + 24) * 2, (h + 24) * 2)); d = ImageDraw.Draw(i); j = lambda: int(r.integers(0, max(3, int(t * .20)))); ac = l in 'ÁÉÍÓÚ'
        d.polygon([(j(), j()), ((w + 22) * 2 - j(), j()), ((w + 22) * 2 - j(), (h + 22) * 2 - j()), (j(), (h + 22) * 2 - j())], fill=fo); f2 = ImageFont.truetype(fu.path, int(t * 2 * (.84 if ac else 1))); b2 = f2.getbbox(l, anchor='ls'); d.text(((w + 22) - (b2[0] + b2[2]) / 2, int(h * 2 * .87) + 14), l, font=f2, fill=ti, anchor='ls')
        o.append((cv2.cvtColor(np.array(i), cv2.COLOR_RGBA2BGRA), w + 24, r.normal(0, 3.6), r.normal(0, t * .045))); n += 1
    return o
def fichas(c, txt, y, t, cols, T, t0, paso=.06, cx=540, s=0):
    L = _fichas(txt, t, tuple(cols)); w = sum(t * .4 if z is None else z[1] * .9 for z in L); x = cx - w / 2; n = 0; r = np.random.default_rng(s)
    for z in L:
        if z is None: x += t * .4; continue
        u = (T - t0 - n * paso) / .2; n += 1
        if u > 0: pega(c, z[0], x + z[1] * .45, y + z[3] - (1 - rebote(u)) * 240, z[1], z[2] + (1 - sal(u)) * 24 + r.normal(0, .5), papel=0, dist=9, f=.40)
        x += z[1] * .9
    return c
def grano(c, n): g = cv2.GaussianBlur(np.random.default_rng(n % 5).normal(0, 1, (H, W)).astype(np.float32), (0, 0), .8) * 5; return np.clip(c + g[..., None], 0, 255).astype(np.uint8)

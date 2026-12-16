"""«¿Qué hay adentro?» en movimiento: 15 s, 32 pulsos a 128 bpm, collage de fotos reales en stop-motion (poses de 2 fotogramas).

  animacion.py            dibuja todas las poses y arma trabajo/imagen.mp4
  animacion.py 3,8,11.5   dibuja solo esos pulsos en trabajo/h/ (para revisar)
"""
import sys, os, cv2, numpy as np, subprocess, time
from functools import lru_cache
import storyboard as S
A = S.A; W, H, FPS = 1080, 1920, 30; FP = FPS * 60 / 128; P = A + '/trabajo/p/'
hexa = S.hexa
def F(b): return int(round(b * FP))                       # pulso -> fotograma
def desde(b, x): return (b * FP - .5 - F(x)) / 2 + .002      # poses que han pasado desde el pulso x
def sal(u): u = min(1, max(0, u)); return 1 - (1 - u) ** 3
def late(b): return 1 + (.045, .020, -.010, 0)[min(3, int((b % 1 + .001) * FP / 2))]      # la fruta salta con cada pulso
def entra(u): u = min(1, max(0, u)); return u * u * u
def reb(u): u = min(1, max(0, u)); return 1 + 2.4 * (u - 1) ** 3 + 1.4 * (u - 1) ** 2
def mz(a, b, u): return a + (b - a) * u
def tiembla(q, k, a=1.): r = np.random.default_rng([q, int(k)]); return r.normal(0, 1.3 * a), r.normal(0, 1.3 * a), r.normal(0, .45 * a)

# ── recortes, limpios ─────────────────────────────────────────────────────────────────────────────
def _quita(i, p): cv2.fillPoly(i3 := i[..., 3].copy(), [np.int32(p)], 0); i[..., 3] = cv2.GaussianBlur(i3, (0, 0), .8); return i
def _tono(i, d, s=1., v=1.): h = cv2.cvtColor(i[..., :3], cv2.COLOR_BGR2HSV).astype(np.float32); h[..., 0] = (h[..., 0] + d) % 180; h[..., 1] = np.clip(h[..., 1] * s, 0, 255); h[..., 2] = np.clip(h[..., 2] * v, 0, 255); return np.dstack([cv2.cvtColor(h.astype(np.uint8), cv2.COLOR_HSV2BGR), i[..., 3]])
def _coco():
    """El coco sin la hojita verde ni los mordiscos del recorte: lo que falta se rellena con su propia cáscara, traída de más adentro."""
    i = S.rec('coco'); a = S.coco()[..., 3]; h, w = a.shape; c = max(cv2.findContours((a > 127).astype(np.uint8), 0, 2)[0], key=len); hull = np.zeros((h, w), np.uint8); cv2.fillPoly(hull, [cv2.convexHull(c)], 255); hull = cv2.copyMakeBorder(hull, 90, 90, 90, 90, cv2.BORDER_CONSTANT); hull = cv2.GaussianBlur(hull, (0, 0), 34)[90:-90, 90:-90]; ov = np.zeros_like(hull); cv2.ellipse(ov, ((w / 2, h / 2), (w * .985, h * .985), 0), 255, -1, cv2.LINE_AA); hull = np.minimum(((hull > 127) * 255).astype(np.uint8), ov); hull = cv2.GaussianBlur(hull, (0, 0), 1)
    falta = cv2.dilate(((hull > 20) & (cv2.erode(a, np.ones((9, 9), np.uint8)) < 250)).astype(np.uint8) * 255, np.ones((9, 9), np.uint8)); borde = cv2.erode(hull, np.ones((15, 15), np.uint8)); falta = np.maximum(cv2.bitwise_and(falta, borde), cv2.bitwise_and(falta, (a < 200).astype(np.uint8) * 255))
    y, x = np.mgrid[0:h, 0:w].astype(np.float32); q = .74; g = cv2.remap(i[..., :3], w / 2 + (x - w / 2) * q + 20, h / 2 + (y - h / 2) * q, cv2.INTER_LINEAR); m = cv2.GaussianBlur(falta, (0, 0), 7)[..., None] / 255.; return np.dstack([(i[..., :3] * (1 - m) + g * m).astype(np.uint8), hull])
@lru_cache(None)
def Z(n):
    """Recorte por nombre, con los arreglos que cada foto necesita."""
    if n == 'mandarina':
        i = S.rec(n); _quita(i, [(369, 86), (450, 86), (480, 200), (480, 249), (470, 247), (436, 229), (412, 213), (398, 196), (380, 166), (368, 152)]); _quita(i, [(452, 277), (492, 268), (492, 310), (446, 310)]); i[455:, :, 3] = 0; i[:, :, 3] = cv2.GaussianBlur(i[:, :, 3], (0, 0), .7); return i
    if n == 'aguacate_entero':
        i = S.rec(n); _quita(i, [(140, 407), (185, 418), (230, 422), (285, 421), (325, 413), (372, 394), (402, 372), (478, 372), (478, 441), (100, 441)]); b = i[..., :3].astype(np.float32) / 255; b = b ** .72 * np.float32([.82, 1.10, .98]); i[..., :3] = np.clip(b * 255, 0, 255); return i
    if n == 'kiwi_ent':                                             # foto pequeña y gris: se iguala la luz, se le da volumen y su café de verdad
        i = S.rec(n); a = i[..., 3]; h, w = a.shape; g = cv2.cvtColor(i[..., :3], cv2.COLOR_BGR2GRAY).astype(np.float32) / 255; d = g - cv2.GaussianBlur(g, (0, 0), 22); s = np.sqrt(cv2.GaussianBlur(d * d, (0, 0), 45)) + .015; d = cv2.GaussianBlur(d / s * .052, (0, 0), 1.3); y, x = np.mgrid[0:h, 0:w]; u, v = (x / w - .5) * 2, (y / h - .5) * 2; z = np.sqrt(np.clip(1.06 - u * u - v * v * .92, 0, 1)); L = np.clip(.60 * z - .30 * u * .5 - .30 * v + .16, 0, 1); pe = cv2.GaussianBlur(np.random.default_rng(3).normal(0, 1, (h, w)).astype(np.float32), (0, 0), sigmaX=1.2, sigmaY=4.5); g = np.clip(.16 + .62 * L + d + pe / pe.std() * .028, 0, 1); q = [0, .3, .6, 1]; i[..., :3] = np.dstack([np.interp(g, q, c) for c in ([8, 30, 72, 150], [18, 62, 122, 204], [34, 98, 168, 236])]); return i
    if n.startswith('girasol'):
        i = S.rec(n); q = cv2.cvtColor(i[..., :3], cv2.COLOR_BGR2HSV); m = ((q[..., 0] < 30) | (q[..., 2] < 45)) & (i[..., 3] > 127); yy, xx = np.mgrid[0:m.shape[0], 0:m.shape[1]]; m |= np.hypot(xx - 98, yy - 118) < 75; m = cv2.morphologyEx(m.astype(np.uint8) * 255, cv2.MORPH_OPEN, cv2.getStructuringElement(2, (7, 7))); l, s, st, _ = cv2.connectedComponentsWithStats(m); m = (s == 1 + np.argmax(st[1:, 4])).astype(np.uint8) * 255; m = cv2.GaussianBlur(m, (0, 0), 2); i[..., 3] = cv2.GaussianBlur(((m > 127) * 255).astype(np.uint8), (0, 0), .8); return i
    if n == 'naranja': i = S.rec(n); e = _elip('naranja'); m = np.zeros(i.shape[:2], np.uint8); cv2.ellipse(m, (e[0], (e[1][0] * 1.153, e[1][1] * 1.153), e[2]), 255, -1); m[:600] = 255; i[..., 3] = np.minimum(i[..., 3], cv2.GaussianBlur(m, (0, 0), 1)); return i
    if n == 'globo_r': i = S.rec('globos2_0'); p = [(564, 130), (570, 90), (590, 50), (625, 18), (680, 2), (745, 2), (830, 13), (880, 46), (913, 98), (917, 150), (900, 205), (865, 257), (820, 307), (790, 347), (772, 377), (766, 386), (754, 392), (753, 431), (724, 433), (723, 392), (712, 380), (700, 350), (660, 292), (610, 232), (573, 182)]; return _poli(i, p)
    if n == 'globo_c': i = S.rec('globos2_0'); p = [(143, 172), (150, 130), (175, 96), (220, 73), (300, 61), (380, 75), (430, 108), (453, 152), (456, 190), (442, 240), (412, 300), (372, 360), (342, 404), (326, 430), (306, 462), (308, 470), (308, 521), (280, 521), (279, 470), (258, 428), (245, 402), (210, 342), (170, 272), (148, 217)]; return _poli(i, p)
    if n == 'globo_2b': return _tono(Z('globo_2'), -18, 1.5)
    if n == 'globo_7b': return _tono(Z('globo_7'), 150, 1.1)
    if n == 'tulipan_am': i = Z('tulipan1'); q = _tono(i, 22, 1.0, 1.12); h0 = cv2.cvtColor(i[..., :3], cv2.COLOR_BGR2HSV); m = cv2.GaussianBlur((((h0[..., 0] < 22) | (h0[..., 0] > 165)) & (h0[..., 1] > 90)).astype(np.float32), (0, 0), 1.2)[..., None]; i = i.copy(); i[..., :3] = i[..., :3] * (1 - m) + q[..., :3] * m; return i
    if n == 'tulipan_ro': i = Z('tulipan1'); q = _tono(i, -14, .72, 1.12); h0 = cv2.cvtColor(i[..., :3], cv2.COLOR_BGR2HSV); m = cv2.GaussianBlur((((h0[..., 0] < 22) | (h0[..., 0] > 165)) & (h0[..., 1] > 90)).astype(np.float32), (0, 0), 1.2)[..., None]; i = i.copy(); i[..., :3] = i[..., :3] * (1 - m) + q[..., :3] * m; return i
    if n == 'coco': return _coco()
    if n == 'coco_gris': i = _coco(); g = cv2.cvtColor(i[..., :3], cv2.COLOR_BGR2GRAY)[..., None].astype(np.float32); i[..., :3] = np.clip((g + (i[..., :3] - g) * .30) * .95, 0, 255); return i
    return S.rec(n)
def _elip(n): d = cv2.imread(f'{S.R}{n}_dentro.png', 0); return cv2.fitEllipse(max(cv2.findContours((d > 127).astype(np.uint8), 0, 2)[0], key=len))
def _poli(i, p): m = np.zeros(i.shape[:2], np.uint8); cv2.fillPoly(m, [np.int32(p)], 255, cv2.LINE_AA); i[..., 3] = cv2.GaussianBlur(np.minimum(i[..., 3], m), (0, 0), .9); p = np.array(p); x0, y0 = np.maximum(p.min(0) - 3, 0); x1, y1 = p.max(0) + 4; return i[y0:y1, x0:x1].copy()
@lru_cache(None)
def mip(n, k): i = Z(n); e = 1.25 ** k; return cv2.resize(i, None, fx=e, fy=e, interpolation=cv2.INTER_AREA)

# ── pegar una pieza (solo toca su pedazo de pantalla) ─────────────────────────────────────────────────
def pega(c, fr, x, y, an, g=0, papel=9, sombra=.38, dist=16, esp=False, ex=1., ey=1., ax=.5, ay=.5):
    """Pieza de papel: orilla blanca, sombra y foto. (ax, ay) es el punto del recorte que queda en (x, y)."""
    if an < 6: return c
    w0 = (Z(fr) if isinstance(fr, str) else fr).shape[1]; e = an / w0
    if e < .8:
        if isinstance(fr, str): fr = mip(fr, int(np.ceil(np.log(e) / np.log(1.25))))
        else: fr = cv2.resize(fr, None, fx=e, fy=e, interpolation=cv2.INTER_AREA)
    elif isinstance(fr, str): fr = Z(fr)
    h, w = fr.shape[:2]; e = an / w; t = np.deg2rad(g); co, si = np.cos(t), np.sin(t); sx, sy = e * ex * (-1 if esp else 1), e * ey
    M = np.array([[co * sx, si * sy], [-si * sx, co * sy]]); o = np.array([x, y]) - M @ (w * ax, h * ay); q = (M @ np.array([(0, w, w, 0), (0, 0, h, h)])).T + o; pad = int(papel + dist * 2.6 + 6)
    x0, y0 = np.floor(q.min(0)).astype(int) - pad; x1, y1 = np.ceil(q.max(0)).astype(int) + pad; x0, y0, x1, y1 = max(x0, -pad), max(y0, -pad), min(x1, W + pad), min(y1, H + pad)
    if x1 - x0 < 4 or y1 - y0 < 4 or x0 >= W or y0 >= H or x1 <= 0 or y1 <= 0: return c
    n = (x1 - x0, y1 - y0); D = np.column_stack([M, o - (x0, y0)]); al = fr[..., 3].astype(np.float32) / 255; t = cv2.warpAffine(np.dstack([fr[..., :3] * al[..., None], al]), D, n, flags=cv2.INTER_LINEAR); al = t[..., 3]
    k = cv2.GaussianBlur(cv2.dilate(al, cv2.getStructuringElement(2, (papel * 2 + 1,) * 2)), (0, 0), 1.1) if papel else al
    z = cv2.resize(k, (max(2, n[0] // 4), max(2, n[1] // 4)), interpolation=cv2.INTER_AREA); z = cv2.GaussianBlur(cv2.warpAffine(z, np.float32([[1, 0, dist * .15], [0, 1, dist * .25]]), z.shape[::-1]), (0, 0), max(.6, dist * .14)); z = cv2.resize(z, n, interpolation=cv2.INTER_LINEAR) * sombra
    a, b, u, v = max(0, y0), min(H, y1), max(0, x0), min(W, x1); s = np.s_[a - y0:b - y0, u - x0:v - x0]; R = c[a:b, u:v].astype(np.float32); R *= (1 - z[s])[..., None]; k = k[s][..., None]; R = R * (1 - k) + np.float32([240, 247, 250]) * k if papel else R; R = R * (1 - al[s][..., None]) + t[s][..., :3]; c[a:b, u:v] = np.clip(R + .5, 0, 255); return c
def poli(c, p, col): cv2.fillPoly(c, [np.int32(np.round(np.array(p) * 16))], hexa(col), cv2.LINE_AA, 4)
def liso(col): c = np.empty((H, W, 3), np.uint8); c[:] = hexa(col); return c
def revela(c, B, m, papel=0, sombra=.42, dist=26):
    """Pone la hoja B encima, con la forma m, su filo blanco y su sombra."""
    k = cv2.dilate(m, cv2.getStructuringElement(2, (papel * 2 + 1,) * 2)) if papel else m; z = cv2.resize(k, (W // 4, H // 4), interpolation=cv2.INTER_AREA); z = cv2.GaussianBlur(cv2.warpAffine(z, np.float32([[1, 0, 0], [0, 1, 1]]), (W // 4, H // 4), borderMode=cv2.BORDER_REPLICATE), (0, 0), dist / 4); z = cv2.resize(z, (W, H)).astype(np.float32)[..., None] / 255 * sombra
    R = c * (1 - z); k = k[..., None].astype(np.float32) / 255; R = R * (1 - k) + np.float32([240, 247, 250]) * k; k = m[..., None].astype(np.float32) / 255; c[:] = np.clip(R * (1 - k) + B * k + .5, 0, 255); return c
def ruido(n, s, a=1.): r = np.random.default_rng(s); q = sum(np.interp(np.arange(n), np.linspace(0, n, n // p + 2), r.normal(0, g, n // p + 2)) for p, g in ((120, 15), (34, 7), (9, 4.5), (3, 1.8))); return q * a

# ── fondos ────────────────────────────────────────────────────────────────────────────────────
def rayos(c, b, cx, cy, n, g, fr=.98):
    for k in range(n): t = g + k * 2 * np.pi / n; d = np.pi / n * fr; t += (np.pi / n - d) / 2; poli(c, [(cx, cy), (cx + 2600 * np.cos(t), cy + 2600 * np.sin(t)), (cx + 2600 * np.cos(t + d), cy + 2600 * np.sin(t + d))], b)
    return c
def f_azul(b): return rayos(liso('#1f4bff'), '#3d69ff', 540, 1250, 12, .2 + .018 * (b if b < 16 else b - 32))
def f_menta(b):
    c = liso('#25d0b6'); o = (b * 26) % 270
    for x in range(-270, W + 270, 270): poli(c, [(x + o, -5), (x + 135 + o, -5), (x + 135 + o, H + 5), (x + o, H + 5)], '#8df0de')
    return c
def f_rosa(b): c = liso('#ff2f87'); c[384:768] = c[1152:1536] = hexa('#ff4c98'); return c
def f_morado(b):
    c = liso('#7a2cff')
    for y in range(9):
        for x in range(5):
            if (x + y) % 2: poli(c, [(x * 216, y * 216), (x * 216 + 216, y * 216), (x * 216 + 216, y * 216 + 216), (x * 216, y * 216 + 216)], '#9a5cff')
    return c
def anillo(cx, cy, r, f, n=240): t = np.linspace(0, 2 * np.pi, n); q = r * (1 + .035 * np.sin(t * 9 + f)); return np.c_[cx + q * np.cos(t), cy + q * np.sin(t)]
def f_naranja(b):
    c = liso('#ff7a1a'); o = (b * .16) % 2
    for k in range(16, -1, -1): r = (k + o) * 150; r > 4 and poli(c, anillo(540, 1060, r, k + b * .12), '#ff9d3c' if k % 2 else '#ff7a1a')
    return c
def f_gris(b): return liso('#d9d2c5')

# ── frutas abiertas con su mundo en movimiento ──────────────────────────────────────────────────────
@lru_cache(None)
def foto(n): return S.foto(n)
@lru_cache(None)
def molde(n, an):
    """Fruta abierta a su tamaño final: la cáscara, la máscara de la pulpa y la sombra honda del borde."""
    fr = Z(n)
    d = cv2.imread(f'{S.R}{n}_dentro.png', 0)
    if n == 'aguacate': d = cv2.GaussianBlur(cv2.erode(cv2.copyMakeBorder(d, 2, 2, 2, 2, cv2.BORDER_CONSTANT), cv2.getStructuringElement(2, (57, 57)))[2:-2, 2:-2], (0, 0), 5)
    e = an / fr.shape[1]; t = (an, int(fr.shape[0] * e)); it = cv2.INTER_AREA if e < 1 else cv2.INTER_CUBIC; fr = cv2.resize(fr, t, interpolation=it); d = cv2.GaussianBlur(cv2.resize(d, t, interpolation=cv2.INTER_LINEAR), (0, 0), max(1, 3 * e)); d = cv2.GaussianBlur(((d > 127) * 255).astype(np.uint8), (0, 0), .9); return _hondo(fr, d)
def _hondo(fr, d):
    y, x = np.where(d > 8); bx = y.min(), y.max() + 1, x.min(), x.max() + 1; w = bx[3] - bx[2]; s = cv2.GaussianBlur(d, (0, 0), w * .035).astype(np.float32) / 255; s = np.clip((s - .5) * 2, 0, 1); s = np.roll(s, (int(w * .014), int(w * .014)), (0, 1)); return fr, d[bx[0]:bx[1], bx[2]:bx[3], None].astype(np.float32) / 255, (.36 + .64 * s)[bx[0]:bx[1], bx[2]:bx[3], None], bx
@lru_cache(None)
def molde_coco(an):
    co = Z('coco'); e = an / co.shape[1]; co = cv2.resize(co, (an, int(co.shape[0] * e)), interpolation=cv2.INTER_AREA if e < 1 else cv2.INTER_CUBIC); h, w = co.shape[:2]; m = np.zeros((h, w), np.uint8); cv2.ellipse(m, (w // 2, h // 2), (int(w * .455), int(h * .455)), 0, 0, 360, 255, -1, cv2.LINE_AA); o = cv2.dilate(m, np.ones((5, 5), np.uint8))[..., None] / 255.; co[..., :3] = co[..., :3] * (1 - o) + np.float32([34, 52, 74]) * o; o = m[..., None] / 255.; co[..., :3] = co[..., :3] * (1 - o) + np.float32([238, 248, 252]) * o
    d = np.zeros((h, w), np.uint8); cv2.ellipse(d, (w // 2, h // 2), (int(w * .375), int(h * .375)), 0, 0, 360, 255, -1, cv2.LINE_AA); return _hondo(co, d)
def abierta(n, f, an, zoom=1.2, dx=0., dy=0., g=0., viento=0., b=0., nubes=False):
    fr, m, s, (y0, y1, x0, x1) = molde_coco(an) if n == 'coco' else molde(n, an); h, w = y1 - y0, x1 - x0; ph = foto(f); ph = ph[190:470, 330:700] if n == 'coco' else ph; e = max(h / ph.shape[0], w / ph.shape[1]) * zoom
    if e < .8: ph = cv2.resize(ph, None, fx=e * 1.05, fy=e * 1.05, interpolation=cv2.INTER_AREA); e /= e * 1.05
    t = np.deg2rad(g); co, si = np.cos(t) / e, np.sin(t) / e; y, x = np.mgrid[0:h, 0:w].astype(np.float32); u, v = x - w / 2, y - h / 2; lx, ly = (ph.shape[1] - w / e) / 2, (ph.shape[0] - h / e) / 2; X = ph.shape[1] / 2 + u * co - v * si + np.clip(dx * w / e, -lx, lx); Y = ph.shape[0] / 2 + u * si + v * co + np.clip(dy * h / e, -ly, ly)
    if viento: X += viento / e * np.sin(y * .022 + x * .008 - b * 3.4) * (.35 + .65 * y / h); Y += viento * .4 / e * np.sin(x * .02 + b * 2.6)
    q = cv2.remap(ph, np.float32(X), np.float32(Y), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT).astype(np.float32)
    if nubes: z = np.sin(x * .0065 - b * 1.1 + np.sin(y * .006) * 1.3) * np.sin(y * .008 + b * .25 + x * .002); q *= (1 - .30 * np.clip(z * 1.6, 0, 1))[..., None]
    o = fr.copy(); r = o[y0:y1, x0:x1, :3]; o[y0:y1, x0:x1, :3] = np.clip(r * (1 - m) + q * s * m, 0, 255); return o

# ── cortar ──────────────────────────────────────────────────────────────────────────────────────
CARNE = {'mandarina': ('#ffb52e', '#fff0c2'), 'sandia_ent': ('#ff4a58', '#eef9d6'), 'aguacate_entero': ('#e6ee84', '#9cc84a'), 'limon_entero': ('#ffea80', '#fffbe0'), 'kiwi_ent': ('#93d436', '#c9ee7a')}
@lru_cache(None)
def mitades(n, an, g, d):
    """Parte el recorte por una línea en la dirección d de la pantalla (g es el giro con que se pega). Cada mitad enseña su franja de pulpa."""
    fr = Z(n); e = an / fr.shape[1]; fr = cv2.resize(fr, (an, int(fr.shape[0] * e)), interpolation=cv2.INTER_AREA if e < 1 else cv2.INTER_CUBIC); h, w = fr.shape[:2]; t = np.deg2rad(d - g); ux, uy = np.cos(t), -np.sin(t); y, x = np.mgrid[0:h, 0:w].astype(np.float32); cy = h * (.66 if n == 'mandarina' else .5); lo = (x - w / 2) * ux + (y - cy) * uy; q = (x - w / 2) * -uy + (y - cy) * ux + np.sin(lo / 23.) * 4 + np.sin(lo / 61.) * 5
    al = fr[..., 3]; dt = cv2.distanceTransform((al > 127).astype(np.uint8), cv2.DIST_L2, 5); a = np.minimum(.062 * w, dt * .9) * (1 + .12 * np.sin(lo / 31.)); o = []; cuerpo = cv2.GaussianBlur((dt > w * .05).astype(np.float32), (0, 0), 8) > .12
    for s in (1, -1):
        z = q * s; m = fr.copy(); m[..., 3] = al * np.clip(z + .5, 0, 1); f = (z < a) & (al > 60) & cuerpo; m[f, :3] = hexa(CARNE[n][0]); r = f & ((dt < w * .020) | (z > a - w * .008)); m[r, :3] = hexa(CARNE[n][1]); o.append(m)
    return o[0], o[1], (-uy, ux)
def dirv(d): return np.array([np.cos(np.deg2rad(d)), -np.sin(np.deg2rad(d))])
def cuchillo(c, tip, d, an=1000, k=0): x, y, g = tiembla(77, k); return pega(c, 'cuchillo', tip[0] + x, tip[1] + y, an, d + 35.4 + g, 8, dist=34, ax=.995, ay=.99)
def gotas(c, x, y, cols, n, t, s, v=(60, 190), q=(10, 40), cae=5.5, vida=9):
    """Jugo: gotas de papel que salen disparadas, se estiran y caen. t son poses desde el golpe."""
    if t < 0 or t > vida: return c
    r = np.random.default_rng(s); G = []
    for k in range(n):
        a = r.uniform(0, 2 * np.pi); ve = r.uniform(*v); z = r.uniform(*q) * min(1, .5 + t * .35) * np.clip((vida - t) / 3, 0, 1); d = 130 + ve * 5.2 * (1 - np.exp(-(t + .45) / 2.9)); px, py = x + d * np.cos(a), y + d * np.sin(a) + cae * t * t
        if z < 2: continue
        vx, vy = np.cos(a) * ve * np.exp(-t / 2.9), np.sin(a) * ve * np.exp(-t / 2.9) + cae * 2 * t; h = np.arctan2(vy, vx); u = np.linspace(0, 2 * np.pi, 22); p = np.c_[z * 1.7 * np.cos(u) * (1 + .28 * np.cos(u)), z * .62 * np.sin(u)]; G.append((p @ np.array([[np.cos(h), np.sin(h)], [-np.sin(h), np.cos(h)]]) + (px, py), cols[k % len(cols)]))
    z = np.zeros((H // 4, W // 4), np.uint8); [cv2.fillPoly(z, [np.int32((p / 4 + (1, 2)) * 16)], 255, cv2.LINE_AA, 4) for p, _ in G]; z = cv2.resize(cv2.GaussianBlur(z, (0, 0), 1.6), (W, H)).astype(np.float32) / 255 * .30; m = z > .004; c[m] = c[m] * (1 - z[m])[:, None]
    for p, q_ in G: poli(c, p, q_)
    return c
def tajo(c, p, d, t):
    """El filo: una lámina blanca y fina a lo largo del corte, solo en la pose del golpe y la siguiente."""
    if 0 <= t < 2: v = dirv(d); n = np.array([-v[1], v[0]]); g = 15 if t < 1 else 5; p = np.array(p); poli(c, [p - v * 1500, p + n * g, p + v * 1500, p - n * g], '#ffffff')
    return c
def parte(c, n, x, y, an, g, d, t, cols, s, abre, L=560, ka=1000, fuera=250):
    """La secuencia del golpe: t = poses desde el corte. «abre» dibuja la fruta abierta debajo."""
    v = dirv(d); i, j, (nx, ny) = mitades(n, an, g, d); k = int(t)
    if t >= 1: abre()
    if t < 8:
        se = (16, 92, 92 + fuera, 92 + fuera * 2.1, 92 + fuera * 3.3, 92 + fuera * 4.6, 92 + fuera * 6, 3000)[k]; n1 = v @ np.array([[0, -1], [1, 0]]); gi = (1, 7, 17, 28, 40, 52, 60, 60)[k]; ca = (0, -18, -62, -70, -30, 60, 190, 400)[k]
        for m, z in ((i, 1), (j, -1)):
            N = np.array([-v[1], v[0]]); sx = z * se; pega(c, m, x + N[0] * sx, y + N[1] * sx + ca, an, g - z * gi * np.sign(N[0] if abs(N[0]) > .3 else N[1]), 11, dist=28 + k * 5)
    tajo(c, (x, y), d, t); gotas(c, x, y, cols, 44, t, s)
    if t < 5: q = (0, 0, .22, .9, 1.9)[k]; cuchillo(c, np.array([x, y]) + v * (L - q * 900), d - (0, 0, 2, 6, 10)[k], ka, k)
    return c
def alza(c, x, y, d, t, L=560, ka=1000):
    """El cuchillo se prepara: t = poses que faltan para el golpe (1 es la última)."""
    v = dirv(d); q = {3: 1250, 2: 820, 1: 930}.get(int(np.ceil(t)));
    if q: cuchillo(c, np.array([x, y]) + v * (L - q), d + (4 if t <= 1 else 0), ka, t)
    return c
def sacude(c, t, f=1.):
    """Golpe de cámara: tres poses."""
    if not 0 <= t < 3: return c
    x, y, e = ((9, -15, 1.030), (-6, 9, 1.018), (2, -3, 1.008))[int(t)]; e = 1 + (e - 1) * f; return cv2.warpAffine(c, np.float32([[e, 0, 540 * (1 - e) + x * f], [0, e, 960 * (1 - e) + y * f]]), (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)

# ── letras de papel ────────────────────────────────────────────────────────────────────────────────
@lru_cache(None)
def linea(txt, y, t, cols, an=980, s=4):
    cols = list(cols); S.rng = np.random.default_rng(s); r = np.random.default_rng(s + 50)
    while True:
        r2 = np.random.default_rng(7); L = []
        for k, l in enumerate(txt):
            if l == ' ': L.append(None); continue
            fo, ti = cols[int(r2.integers(len(cols)))] if k % 2 else cols[k // 2 % len(cols)]; L.append(S.ficha(l, ('slab', 'bowlby', 'titan', 'chango')[int(r2.integers(4))], t, fo, ti))
        w = sum(t * .5 if z is None else z.shape[1] * .9 for z in L)
        if w <= an: break
        t = int(t * an / w) - 1
    x = 540 - w / 2; o = []
    for z in L:
        if z is None: x += t * .5; continue
        o.append((z, x + z.shape[1] * .45, y + float(r.normal(0, t * .05)), float(r.normal(0, 4)))); x += z.shape[1] * .9
    return o
def caen(c, L, b, t0, paso, k, sube=None, q0=0, ola=None):
    """Las fichas caen una a una; cada una llega grande y torcida y se aplasta contra el papel. «sube»: pulsos desde que se van volando."""
    for j, (z, x, y, g) in enumerate(L):
        u = (b - t0 - j * paso) * FP / 2
        if u < 0: continue
        e, gi, di = ((1.75, 22, 60), (.92, -5, 8), (1.03, 2, 10))[int(u)] if u < 3 else (1, 0, 9); dx, dy, dg = tiembla(200 + q0 + j, k // 2, .6)
        if sube is not None and sube > 0: v = max(0, sube - .05 * ((j * 5) % 7)); dy -= 1150 * v * v + 60 * v; dg += (-1) ** j * v * 38; dx += np.sin(v * 5 + j) * 22; di += v * 24
        if ola is not None: o = (b - ola - j * .045) * FP / 2; h = (14, 30, 16, 0)[int(o)] if 0 <= o < 3 else 0; dy -= h; di += h * .7; dg += (-1) ** j * h * .16
        pega(c, z, x + dx, y + dy, int(z.shape[1] * e), g + gi * (-1) ** j + dg, 0, dist=di, sombra=.42)
    return c
BN = (('#ffffff', '#141414'), ('#141414', '#ffffff')); AM, RS, NA = ('#ffd400', '#141414'), ('#ff4fa0', '#ffffff'), ('#ff6a00', '#ffffff')

# ── escenas ─────────────────────────────────────────────────────────────────────────────────────
JN = ('#ff7a00', '#ffb000', '#ffd400')
def titulo(c, b, k, sube=None): caen(c, linea('¿QUÉ HAY', 250, 190, BN + (AM, RS)), b, .10, .105, k, sube); return caen(c, linea('ADENTRO?', 445, 190, BN + (NA, AM)), b, .88, .105, k, sube, 20)
def pregunta(b, k):
    c = f_azul(b); t = desde(b, 3)
    if b < 3:
        dx, dy, dg = tiembla(1, k // 2); dx, dy, dg = (0, 0, 0) if k < 2 else (dx, dy, dg); q = np.sin(b * np.pi) ** 2 * .018; mi = 0
        if b > 2.5: mi = (b - 2.5) / .5; dx += (-1) ** k * 5 * mi
        pega(c, 'mandarina', 500 + dx, 1290 + 208 + dy, 900, -4 + dg, 12, dist=26, ex=1 + q + .03 * mi, ey=1 - q - .05 * mi, ay=1.)
        if b > 1.05:
            u = reb((b - 1.05) / .55); v = sal((b - 2.45) / .4); cuchillo(c, (mz(mz(1120, 645, u), 590, v), mz(mz(330, 1160, u), 830, v)), mz(-114 + 5 * np.sin(b * 5), -97, v), mz(660, 900, v), k)
        return titulo(c, b, k)
    fr = (1, .98, .94, .9, .84, .7, .45, .2)[min(7, int(t))]; rayos(c, '#ffffff', 540, 1060, 16, .1 + .012 * t, fr); i, j, _ = mitades('mandarina', 900, 0, -90); a = (0, .62, .9, 1, 1.05, 1.10, 1.2, 1.5)[min(7, int(t))]; dx, dy, dg = tiembla(1, k)
    pega(c, i, 540 - 150 * a + 20, 1170 - 75 * a + dy, 900, 13 * a, 10, dist=28); pega(c, j, 540 + 150 * a + 10, 1170 - 85 * a - dy, 900, -14 * a, 10, dist=28); tajo(c, (548, 1060), -90, t); gotas(c, 540, 1080, JN, 60, t, 3, v=(70, 230), q=(11, 44), cae=3.2, vida=12)
    q = (0, 0, 0, 0, .02, .05, .5, 1.5)[min(7, int(t))]; cuchillo(c, (552, 1713 - q * 1100), -90 + dg, 1080, k); titulo(c, b, k); return sacude(c, t, 1.2)
GL = (('globo_c', -140, 1.06, 370, 0, 330), ('globo_r', 150, 1.14, 400, .12, 345), ('globo_2', -330, .95, 250, .28, 400), ('globo_0', 290, .95, 330, .5, 350), ('globo_7', 60, 1.0, 180, .62, 480), ('globo_2b', -60, 1.0, 290, 1.02, 400), ('globo_7b', 360, 1.0, 190, 1.0, 440), ('globo_r', -270, 1.0, 330, 1.42, 400), ('globo_c', 170, 1.0, 340, 1.75, 400), ('globo_2', -20, 1, 220, 2.15, 430), ('globo_0', -300, 1, 270, 2.45, 430), ('globo_7', 280, 1, 210, 2.6, 430))
def naranja(b, k):
    c = f_azul(b); t = desde(b, 4); u = b - 4; titulo(c, b, k, u + .12); dx, dy, dg = tiembla(2, k // 2); e = (.80, 1.09, .97, 1.02)[int(t)] if t < 4 else late(b)
    pega(c, abierta('naranja', 'globos', 900, zoom=1.42 - .05 * u, dy=-.16 + .055 * u, dx=.03 * np.sin(b)), 540 + dx, 1240 + dy, int(900 * e), 6 + dg - 1.2 * u, 12, dist=28)
    if t < 4:
        i, j, _ = mitades('mandarina', 900, 0, -90); v = (1, 2.4, 4.2, 6.4)[int(t)]
        for m, z in ((i, -1), (j, 1)): pega(c, m, 540 + z * (190 + 150 * v), 1080 + 34 * v * v - 60 * v, 900, -z * (18 + 13 * v), 10, dist=30)
    for j, (n, x, s, an, t0, ve) in reversed(list(enumerate(GL))):
        v = u - t0
        if v <= 0: continue
        q = sal(v / .75); y = 1230 - 1.45 * ve * v - 80 * v * v; pega(c, n, 540 + x * (.35 + .65 * sal(v / 1.1)) + 16 * np.sin(v * 3.1 + j * 2), y, an * (.28 + .72 * q), 6 * np.sin(v * 2.6 + j * 1.7) + tiembla(30 + j, k // 2)[2], 8, dist=12 + 14 * q)
    return c
def petalos(c, u, b):
    """Pétalos de papel que el viento levanta del campo."""
    if u <= 0: return c
    r = np.random.default_rng(17)
    for j in range(22):
        t0, x, v, z, f, g = r.uniform(0, 1.3), r.uniform(-60, 1000), r.uniform(560, 900), r.uniform(17, 31), r.uniform(0, 6.28), r.uniform(0, 6.28); w = u - t0
        if w <= 0: continue
        q = np.linspace(0, 1, 12); a = np.abs(np.cos(w * 5 + f)) * .42 + .16; e = np.r_[np.c_[(q - .5) * 2.2 * z, np.sin(q * np.pi) ** .8 * z * a * 1.5], np.c_[(.5 - q) * 2.2 * z, -np.sin(q * np.pi) ** .8 * z * a * 1.1]]; h = g + w * 3; e = e @ np.array([[np.cos(h), np.sin(h)], [-np.sin(h), np.cos(h)]]) + (x + 150 * w + 46 * np.sin(w * 3.6 + f), 1640 - v * w); x0, y0 = np.maximum(np.int32(e.min(0)) - 2, 0); x1, y1 = np.int32(e.max(0)) + (12, 18)
        if x1 <= 0 or y1 <= 0 or x0 >= W or y0 >= H: continue
        R = c[y0:y1, x0:x1]; m = np.zeros(R.shape[:2], np.uint8); cv2.fillPoly(m, [np.int32((e + (5, 10) - (x0, y0)) * 16)], 255, cv2.LINE_AA, 4); m = cv2.GaussianBlur(m, (0, 0), 2.2)[..., None] / 255. * .34; R[:] = R * (1 - m); poli(c, e, ('#ff3b2e', '#ffd21f', '#ff5fa8', '#ff3b2e')[j % 4])
    return c
def sandia(b, k):
    c = f_menta(b); u = b - 8; t = desde(b, 8); dx, dy, dg = tiembla(3, k // 2)
    def ab(): e = (1, .90, 1.08, .97, 1.02)[int(t)] if t < 5 else late(b); pega(c, abierta('sandia', 'tulipanes', 930, zoom=1.12 + .16 * sal(u / 2.4), viento=7, b=b), 560 + dx, 1000 + dy, int(930 * e), -12 + dg + 1.4 * np.sin(b * 1.6), 12, dist=30)
    if t < 8: parte(c, 'sandia_ent', 545, 1000, 740, 6, -62, t, ('#ff3b4e', '#ff6a78', '#ffffff'), 8, ab, L=640)
    else: ab()
    for j, (n, x, y, an, t0, e) in enumerate((('tulipan_am', 140, 1980, 700, .30, 0), ('tulipan_ro', 950, 1990, 720, .46, 1), ('tulipan1', 530, 2040, 960, .12, 0), ('tulipan_am', 780, 2100, 640, .95, 1), ('tulipan1', 250, 2120, 700, 1.1, 1))):
        q = (u - t0) / .42
        if q > 0: r = reb(q); pega(c, n, x, y + 10, an * (.55 + .45 * r), 5.0 * np.sin(b * 3.1 + j * 1.9) + tiembla(40 + j, k // 2)[2], 8, dist=20, esp=bool(e), ey=max(.15, r), ay=1.)
    petalos(c, u - .7, b); return sacude(c, t)
ALA = (('vuelo_0', 88 / 523, 22 / 217, 523), ('vuelo_1', 92 / 444, 165 / 287, 444))
def guaca(c, x, y, e, g, fase, esp, alto=0):
    """Guacamaya que aletea: las dos posturas reales de ala, ancladas en el ojo. e = escala."""
    f = fase % 4; n, ax, ay, w = ALA[0 if f < 2 else 1]; return pega(c, n, x, y - (14 if f < 2 else -10) * e, w * e, g + (3 if f in (1, 3) else 0), 8, dist=alto or 18 + 12 * e, esp=esp, ax=ax, ay=ay, ey=(1, .90, 1, .92)[int(f)])
def aguacate(b, k):
    c = f_rosa(b); u = b - 11; t = desde(b, 11); dx, dy, dg = tiembla(4, k // 2)
    for j, (x, y, an, g, e) in enumerate(((-20, 330, 800, 35, 0), (1110, 520, 780, -60, 1), (-30, 1740, 800, -35, 0), (1110, 1660, 820, 60, 1))):
        r = reb((u - .05 - .07 * j) / .4)
        if u > .05 + .07 * j: pega(c, 'hoja', x + (90 if x < 540 else -90) * r - (0 if x < 540 else 0), y, an * (.35 + .65 * r), g + (1 - r) * (50 if e else -50) + 3.5 * np.sin(b * 2.4 + j * 1.6), 8, dist=24, esp=bool(e))
    def ab(): e = (1, .90, 1.08, .97, 1.02)[int(t)] if t < 5 else late(b); pega(c, abierta('aguacate', 'guacamayas', 1000, zoom=1.34 - .06 * u, dx=-.10 + .03 * np.sin(b * 1.4), dy=.02 * np.sin(b * 2.1), viento=3, b=b), 540 + dx, 1080 + dy, int(1000 * e), 10 + dg - 1.2 * np.sin(b * 1.5), 12, dist=30)
    if t < 8: parte(c, 'aguacate_entero', 540, 1070, 800, 0, -148, t, ('#c5dc4e', '#eef29a', '#7fae35'), 12, ab, L=620)
    else: ab()
    for x0, y0, x1, y1, e0, e1, t0, es, g in ((470, 1040, 60, 500, .5, 2.15, .38, 0, 8), (600, 1160, 1010, 1640, .5, 2.2, .62, 1, -4)):
        v = u - t0
        if v > 0: q = sal(v / 1.25); z = 1 + max(0, v - 1.05) * .75; guaca(c, mz(x0, x1, q) + (-1 if not es else 1) * max(0, v - 1.05) * 560 + (190 if not es else -190) * q, mz(y0, y1, q) - max(0, v - 1.05) * 260, mz(e0, 1.55, q) * z, g + 4 * np.sin(v * 4), int(v * FP / 2), bool(es))
    return sacude(c, t)
SO = ((190, 520, 370, .38), (880, 430, 300, .52), (940, 1430, 450, .44), (200, 1490, 540, .58), (610, 1690, 360, .68), (520, 250, 330, .95), (60, 960, 330, 1.10), (1040, 900, 360, 1.18), (860, 1790, 420, 1.30), (330, 1840, 380, 1.42), (60, 180, 330, 1.50), (1020, 120, 340, 1.60), (740, 620, 260, 1.72))
def limon(b, k):
    c = f_morado(b); u = b - 14; t = desde(b, 14); dx, dy, dg = tiembla(5, k // 2)
    def ab(): e = (1, .90, 1.08, .97, 1.02)[int(t)] if t < 5 else late(b); pega(c, abierta('limon', 'girasoles', 900, zoom=1.24 + .05 * u, dx=.08, g=2.5 * np.sin(b * 1.7), viento=5, b=b), 540 + dx, 1000 + dy, int(900 * e), -8 + dg + 3 * u, 12, dist=30)
    if t < 8: parte(c, 'limon_entero', 540, 1000, 900, 14, -112, t, ('#ffe11a', '#fff27a', '#ffffff'), 15, ab, L=600)
    else: ab()
    for j, (x, y, an, t0) in enumerate(SO):
        v = u - t0
        if v > 0: q = reb(v / .5); s = -1 if j % 2 else 1; lej = t0 > .9; pega(c, 'girasol_0', x if lej else mz(540, x, q), y if lej else mz(1000, y, q), an * max(.1, q) * (1 + .05 * max(0, v)), s * (v * 62 + j * 40) - s * (1 - sal(v / .5)) * 160, 8, dist=22)
    return sacude(c, t)
MA = (('mari1', 320, 640, 500, 18, .38), ('mari4', 800, 440, 430, -22, .48), ('mari3', 860, 1010, 330, -14, .72), ('mari2', 180, 1290, 350, 26, .60), ('mari1', 800, 1590, 420, -30, .54), ('mari3', 330, 290, 240, 10, .9), ('mari4', 260, 1660, 300, 24, 1.15), ('mari2', 900, 190, 230, -16, 1.3))
def mariposa(c, n, x, y, an, g, f): a = (1., .80, .46, .22, .52, .86)[int(f) % 6]; return pega(c, n, x, y - (1 - a) * 12, an, g, 7, dist=22 + 18 * (1 - a), ex=a, ey=1 + (1 - a) * .05)
def kiwi(b, k):
    c = f_naranja(b); u = b - 17; t = desde(b, 17); dx, dy, dg = tiembla(6, k // 2)
    def ab(): e = (1, .90, 1.08, .97, 1.02)[int(t)] if t < 5 else late(b); pega(c, abierta('kiwi', 'terrazas1', 830, zoom=1.36 - .06 * u, dx=-.14 + .11 * u, dy=.02, b=b, nubes=True), 540 + dx, 1110 + dy, int(830 * e), 8 + dg - 1.5 * u, 12, dist=30)
    if t < 8: parte(c, 'kiwi_ent', 540, 1100, 580, -10, -78, t, ('#7cc62a', '#b6e35a', '#e9f7b5'), 18, ab, L=600, fuera=230)
    else: ab()
    for j, (n, x, y, an, g, t0) in enumerate(MA):
        v = u - t0
        if v > 0: q = sal(v / .85); z = v * FP / 2; pega_ = mariposa(c, n, mz(540, x, q) + 15 * np.sin(v * 3.3 + j), mz(1110, y, q) - 22 * v + 18 * np.sin(v * 5.2 + j * 2), an * (.22 + .78 * q), g + 7 * np.sin(v * 2.9 + j), z + j * 2 if v < .9 else z * .72 + j * 2)
    return sacude(c, t)
@lru_cache(None)
def grieta():
    r = np.random.default_rng(21); n = 15; y = np.linspace(0, 1, n); x = r.normal(0, .020, n); x[0] = 0; ra = []
    for k in (3, 6, 8, 11): s = r.choice((-1, 1)); ra.append((k, [(x[k] + s * .055, y[k] + .030), (x[k] + s * .085, y[k] + .075)]))
    return x, y, ra
def coco_roto(p, luz):
    """El coco gris con la grieta hasta p (0-1) y, si hay luz, el turquesa que se cuela."""
    i = Z('coco_gris'); w = 760; i = cv2.resize(i, (w, int(i.shape[0] * w / i.shape[1])), interpolation=cv2.INTER_AREA); h = i.shape[0]
    if p > 0:
        x, y, ra = grieta(); m = np.zeros((h, w, 3), np.uint8); m[:] = i[..., :3]; q = np.c_[w / 2 + x * w, y * h]; n = max(2, int(p * len(q) + .5)); L = []
        for o, g, co in ((4, 13, (150, 160, 168)), (0, 12, (22, 30, 40))):
            for k in range(n - 1): cv2.line(m, tuple(np.int32((q[k] + (o, o)) * 8)), tuple(np.int32((q[k + 1] + (o, o)) * 8)), co, max(3, int(g * (1 - .55 * k / n))), cv2.LINE_AA, 3)
            for k, t in ra:
                if k < n - 1:
                    e = np.array([q[k]] + [(w / 2 + a * w, b * h) for a, b in t]); [cv2.line(m, tuple(np.int32((e[j] + (o, o)) * 8)), tuple(np.int32((e[j + 1] + (o, o)) * 8)), co, 6 - 2 * j, cv2.LINE_AA, 3) for j in (0, 1)]
        if luz > 0:
            for g, co in ((8 + 20 * luz, (190, 205, 30)), (3 + 10 * luz, (245, 250, 190))): [cv2.line(m, tuple(np.int32(q[k] * 8)), tuple(np.int32(q[k + 1] * 8)), co, max(1, int(g)), cv2.LINE_AA, 3) for k in range(n - 1)]
        i[..., :3] = m
    return i
def migas(c, x, y, n, t, s, f=1.): return gotas(c, x, y, ('#8f8574', '#6d6455', '#b9ae9b'), n, t, s, v=(40 * f, 130 * f), q=(5, 17), cae=9, vida=7)
GR = (('#ffffff', '#4a453d'), ('#4a453d', '#ffffff'))
def feo(b, k, solo_fondo=False):
    c = f_gris(b); le = lambda: caen(c, linea('¿Y ESTE?', 430, 170, GR, 760), b, 21.0, .085, k, None, 60)
    if solo_fondo: return le()
    t, t1, t2 = desde(b, 20.35), desde(b, 22), desde(b, 23); dx, dy, dg = tiembla(7, k // 3, .5); ex = ey = 1; g = dg
    if t < 0: y = None
    elif t < 4: y = (-1000, -420, 0, -34)[int(t)]; ex, ey = ((.96, 1.05), (.95, 1.06), (1.09, .90), (.98, 1.03))[int(t)]; g = (-14, -7, 2, 0)[int(t)]
    else: y = 0
    p = luz = 0
    if 0 <= t1 < 4: ey = (.90, 1.04, .98, 1)[int(t1)]; ex = 2 - ey; dx += (-12, 9, -4, 0)[int(t1)]
    if t1 >= 0: p = .38
    if 0 <= t2 < 4: ey = (.86, 1.06, .97, 1)[int(t2)]; ex = 2 - ey; dx += (16, -12, 6, 0)[int(t2)]; g += (3, -3, 1.5, 0)[int(t2)]
    if t2 >= 0: p = min(1, .72 + .28 * sal((b - 23.45) / .4)); q = max(0, (b - 23.4) / .6); luz = q; dx += (-1) ** k * 9 * q; g += (-1) ** k * 1.3 * q; ex += .03 * q
    if y is not None: pega(c, coco_roto(p, luz), 540 + dx, 1120 + 378 + y + dy, 760, g, 12, dist=24 if y == 0 else 50, ex=ex, ey=ey, ay=1.)
    migas(c, 540, 1440, 16, t - 2, 31, .8); migas(c, 540, 780, 18, t1, 32); migas(c, 540, 800, 30, t2, 33, 1.4)
    cima = 1498 - 752 * ey
    T = None                                                       # el cuchillo: se asoma, pega y rebota; otra vez, más fuerte
    if 21.45 < b < 22: u = sal((b - 21.45) / .3); v = entra((b - 21.8) / .2); T = (560, mz(mz(120, 560, u), 480, v), -90, 0)
    elif 0 <= t1 < 2: T = (552, cima + 34, -90, 0)
    elif t1 >= 2 and b < 23: u = sal((t1 - 2) / 3); v = sal((b - 22.65) / .3); T = (552 + 70 * u * (1 - v), 752 - 250 * u - 60 * v, -90 - 16 * u * (1 - v) + 5 * np.sin(t1 * 2.4) * (1 - v), 1)
    elif 0 <= t2 < 5: T = (548, cima + 62, -90 + (-2, 3, -2, 1, 0)[int(t2)], 0)
    elif t2 >= 5: u = entra((b - 23.7) / .32); T = (548, cima + 62 - 1150 * u, -90, 1)
    if T: cuchillo(c, T[:2], T[2], 820, k)
    le()
    return sacude(sacude(sacude(c, t1, .7), t2, 1.2), t - 2, .6) if b < 24 else c
@lru_cache(None)
def mar0(): f = foto('arrecife'); e = 1920 / f.shape[0] * 1.02; g = cv2.resize(f, None, fx=e, fy=e, interpolation=cv2.INTER_LANCZOS4).astype(np.float32); u = cv2.GaussianBlur(g, (0, 0), 3); g = np.clip(g * 1.35 - u * .35, 0, 255).astype(np.uint8); h = cv2.cvtColor(g, cv2.COLOR_BGR2HSV); m = cv2.GaussianBlur(((h[..., 1] > 130) & (h[..., 0] > 78)).astype(np.float32), (0, 0), 9); return g, m, int(513 * e), int(325 * e)
def mar(b, z=1.):
    """El arrecife: el agua se mueve (poco) y brilla; el coral casi no."""
    g, m, cx, cy = mar0(); y, x = np.mgrid[0:H // 4, 0:W // 4].astype(np.float32); x *= 4; y *= 4; X = cx + (x - 540) / z; Y = cy + (y - 960) / z; Y += max(0, 960 / z - cy) + 2; X, Y = np.float32(X), np.float32(Y); v = cv2.remap(m, X, Y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); t = b * 1.9; a = 1.2 + 4.6 * v
    q = np.sin(X * .021 + 1.7 * np.sin(Y * .011 + t * .7) + t) * np.sin(Y * .027 + 1.5 * np.sin(X * .013 - t * .6) - t * .8); X += a * np.sin(Y * .030 + t * 1.3 + np.sin(X * .008) * 2); Y += a * .7 * np.sin(X * .026 - t + np.sin(Y * .010) * 2); X, Y = np.float32(X), np.float32(Y); c = cv2.remap(g, cv2.resize(X, (W, H), interpolation=cv2.INTER_LINEAR), cv2.resize(Y, (W, H), interpolation=cv2.INTER_LINEAR), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    l = cv2.resize(np.clip(np.abs(q) * -3.2 + 1, 0, 1) ** 1.5 * v * 12, (W, H), interpolation=cv2.INTER_CUBIC); l = cv2.GaussianBlur(l, (0, 0), 3); return np.clip(c + l[..., None] * np.float32([1, 1, .8]), 0, 255).astype(np.uint8)
@lru_cache(None)
def medio_coco(l): m = S.carne(S.mitad(Z('coco'), l), l); q = m.copy(); q[..., :3] = cv2.GaussianBlur(m[..., :3], (0, 0), 1.3); n = m.shape[1]; x = np.abs(np.arange(n) - n / 2) < n * .085; m[:, x, :3] = q[:, x, :3]; return m
@lru_cache(None)
def raja(): n = H + 200; return np.cumsum(np.random.default_rng(6).normal(0, 1.6, n)) * .25 + ruido(n, 9, 1.1)
def mejor(b, k):
    u = b - 24; t = desde(b, 24); la = max(0, 1 - (u % 1) * FP / 2 / 3) if u >= 1 else 0; c = mar(b, 1.0 + .30 * (1 - sal(u / 4.2)) + .030 * la); dx, dy, dg = tiembla(8, k // 2)
    if t < 5:                                                     # el papel gris se rasga por la mitad con todo y letras
        G = feo(min(b, 23.99), k, True); e = raja()[:H]; s = (34, 190, 430, 720, 1000)[int(t)]; X = np.arange(W)[None]; lin = (540 + e - e.mean())[:, None]
        for z in (-1, 1): m = (np.clip((X - z * s - lin) * z + .5, 0, 1) * 255).astype(np.uint8); B = cv2.warpAffine(G, np.float32([[1, 0, z * s], [0, 1, 0]]), (W, H), borderValue=hexa('#d9d2c5')); revela(c, B, m, 9)
    q = (.10, .45, .84, 1.06, .99, 1.01)[int(t)] if t < 6 else 1.01 + .20 * sal((u - .85) / 4); an = int(mz(780, 1240, min(1, (.12, .5, .9, 1.02)[int(t)] if t < 4 else 1)))
    for l, z in (('i', -1), ('d', 1)): pega(c, medio_coco(l), 540 + z * 352 * q + dx, mz(1120, 960, min(1, q)) + dy * z, an, -z * (5 * q + 1.2 * np.sin(b * 1.7)), 14, dist=44, sombra=.5)
    if u > .75: v = (u - .75) / 3.1; guaca(c, mz(-330, 1330, v), 1560 - 330 * v + 26 * np.sin(v * 9), 1.35, -4 + 4 * np.sin(v * 8), int((u - .75) * FP / 2), True, 62)
    gotas(c, 540, 960, ('#ffffff', '#b8fff2', '#27d3c6', '#0fa9b5'), 64, t, 41, v=(90, 260), q=(10, 40), cae=4.5, vida=11); migas(c, 540, 960, 26, t, 42, 2.); return sacude(c, t, 1.4)
TI = (('#1f4bff', 'naranja', 'globos', dict(zoom=1.3, dy=-.2), 'mandarina', -6), ('#25d0b6', 'sandia', 'tulipanes', dict(zoom=1.15, viento=4), 'sandia_ent', 5), ('#ff2f87', 'aguacate', 'guacamayas', dict(zoom=1.2, dx=-.1, viento=2), 'aguacate_entero', 6), ('#7a2cff', 'limon', 'girasoles', dict(zoom=1.2, dx=.1, viento=3), 'limon_entero', -5), ('#ff7a1a', 'kiwi', 'terrazas1', dict(zoom=1.25, nubes=True), 'kiwi_ent', 7), ('#ffffff', 'coco', 'arrecife', dict(zoom=1.04, viento=3), 'coco', 0))
CAE = [28 + .25 * j for j in range(6)]; CIE = 31.; FIN = 31.6
ANC = (440, 400, 440, 415, 375, 440); ENT = (400, 330, 400, 430, 300, 400)
def baldosa(j, b, k):
    col, n, f, kw, ent, g = TI[j]; i = np.empty((H, W, 3), np.uint8); i[:700, :600] = hexa(col); y = 290 if j < 2 else 350 if j > 3 else 320; dx, dy, dg = tiembla(90 + j, k // 2, .7); t = desde(b, CIE)
    if t >= 0: e = (.80, 1.10, .97)[int(t)] if t < 3 else 1; pega(i, ent, 270 + dx, y + dy, ENT[j] * e, g + dg, 9, dist=20)
    else: z = (b + .5 * (j % 2)) % 1 * FP / 2; e = 1 + (.085, .035, -.015, 0)[min(3, int(z))] * (b > 29.5); pega(i, abierta(n, f, ANC[j], b=b, **kw), 270 + dx, y + dy, int(ANC[j] * e), g + dg, 9, dist=20)
    return i[:640, :540]
def remate(b, k):
    c = mejor(b, k) if b < CAE[5] + .2 else liso('#ffd400')
    for j in range(6):
        t = desde(b, CAE[j])
        if t < 0: continue
        i = baldosa(j, b, k); x, y = (j % 2) * 540, (j // 2) * 640
        if t < 1.5: s = 1.16 if t < .5 else 1.03; pega(c, np.dstack([i, np.full(i.shape[:2], 255, np.uint8)]), x + 270, y + 320, 540 * s, ((-5, 4, 5, -4, -5, 4)[j]) * (1 if t < .5 else .25), 10, dist=40 if t < .5 else 18)
        else: c[y:y + 640, x:x + 540] = i
    caen(c, linea('NO LO SABES', 640, 132, BN + (AM,), 980), b, 28.50, .048, k, None, 80, 30.); caen(c, linea('HASTA ABRIRLO', 1280, 132, BN + (AM,), 1000), b, 28.90, .034, k, None, 100, 30.3)
    for j in range(6): c = sacude(c, desde(b, CAE[j]), .35) if 0 <= desde(b, CAE[j]) < 1.6 else c
    if b >= FIN:                                                    # la baldosa azul crece hasta ser otra vez el primer fotograma
        q = (b - FIN) / (32 - FIN); u = 1.0 if q > .78 else sal(q * 1.02) * (.55 + .45 * q); r = 1 - (1 - min(1, u)); X, Y = mz(540, 1080 + 60, r), mz(640, H + 60, r); B = f_azul(b); pega(B, 'mandarina', mz(270, 500, r), mz(290 + 92, 1498, r), mz(400, 900, r), mz(-6, -4, r), int(mz(9, 12, r)), dist=mz(20, 26, r), ay=1., ey=1 if r < 1 else 1); m = np.zeros((H, W), np.uint8)
        if r >= .999: return B
        g = .035 * np.sin(np.pi * r); e = ruido(2200, 3, .35); p = [(-80, -80), (X + g * 900, -80)] + [(X + g * 900 * (1 - s) + e[int(s * 1000)], s * Y) for s in np.linspace(0, 1, 60)] + [(X * (1 - s) - 80 * s, Y + g * 900 * s + e[1000 + int(s * 1000)]) for s in np.linspace(0, 1, 60)]; cv2.fillPoly(m, [np.int32(np.array(p) * 16)], 255, cv2.LINE_AA, 4); revela(c, B, m, 10)
    return c

# ── cambios de escena, uno distinto cada vez ────────────────────────────────────────────────────────
def t_rasga(c, B, m):
    """Papel que se rasga y sube desde abajo."""
    y = (1330, 560, -60)[min(2, int(m))]; n = W + 200; e = ruido(n, 4, 1.5); f = e + 14 + np.abs(ruido(n, 5, .9)); X = np.arange(W); Y = np.arange(H)[:, None]; l = y + (X - 540) * -.16; a = (np.clip(Y - (l + e[:W]) + .5, 0, 1) * 255).astype(np.uint8); w = (np.clip(Y - (l + f[:W] + 10) + .5, 0, 1) * 255).astype(np.uint8); revela(c, np.full_like(B, 248), a, 0); r = w[..., None] / np.float32(255); c[:] = c * (1 - r) + B * r; return c
def t_tiras(c, B, m):
    """Cinco tiras de papel entran desde la derecha, desfasadas."""
    h = H / 5
    for j in (1, 3, 0, 4, 2):
        u = (m + 1 - (.15, .5, 1.0, 0, .75)[j]) / 2.6
        if u <= 0: continue
        x = mz(1200, -80, sal(u) if u < 1 else 1); d = 26 * (-1) ** j; k = np.zeros((H, W), np.uint8); cv2.fillPoly(k, [np.int32(np.array([(x, j * h - 14 - (j == 0) * 40), (W + 60, j * h - 14 - (j == 0) * 40), (W + 60, j * h + h + 14 + (j == 4) * 40), (x + d, j * h + h + 14 + (j == 4) * 40)]) * 16)], 255, cv2.LINE_AA, 4); revela(c, B, k, 6 if u < 1 else 0, sombra=.34 if u < 1 else 0)
    return c
def t_cuadros(c, B, m):
    """El tablero aparece cuadro por cuadro en diagonal."""
    k = np.zeros((H, W), np.uint8)
    for y in range(9):
        for x in range(5):
            u = (m + 1.2 - (x + (8 - y)) / 12 * 2.1) / 1.2
            if u > 0: l = 110 * min(1.0, reb(u)) if u < 1 else 110; g = (1 - sal(u)) * .7; X, Y = x * 216 + 108, y * 216 + 108; p = np.array([(-l, -l), (l, -l), (l, l), (-l, l)]) @ np.array([[np.cos(g), np.sin(g)], [-np.sin(g), np.cos(g)]]) + (X, Y); cv2.fillPoly(k, [np.int32(p * 16)], 255, cv2.LINE_AA, 4)
    return revela(c, B, k, 5)
def t_ondas(c, B, m):
    """Una mancha naranja que crece desde el centro en ondas."""
    k = np.zeros((H, W), np.uint8); r = (330, 820, 1350)[min(2, int(m))]; cv2.fillPoly(k, [np.int32(anillo(540, 1060, r, m, 300) * 16)], 255, cv2.LINE_AA, 4); return revela(c, B, k, 12)
def t_hoja(c, B, m):
    """Una hoja gris que cae planeando y lo tapa todo."""
    y, g, e = ((-1250, 17, 1.25), (-640, -11, 1.2), (-170, 6, 1.12), (0, 0, 1.0))[min(3, int(m))]; q = cv2.boxPoints(((540, 960 + y), (W * e + 40, H * e + 40), g)); k = np.zeros((H, W), np.uint8); cv2.fillPoly(k, [np.int32(q * 16)], 255, cv2.LINE_AA, 4); return revela(c, B, k, 10, sombra=.5, dist=60)
def llega(c, n, x, y, an, g, m, modo):
    """La fruta entera entra; m = poses desde que empezó la escena."""
    if m < 1: return c
    k = int(m); dx, dy, dg = tiembla(60, k)
    X, Y, G, ex, ey = {'cae': ((0, -900, -12, .95, 1.06), (0, -330, -6, .94, 1.08), (0, 18, 0, 1.10, .88), (0, -22, 1, .98, 1.03)), 'rueda': ((760, 0, -150, 1, 1), (330, -10, -62, 1, 1), (-34, 0, 9, 1.04, .97), (8, 0, -2, 1, 1)), 'bota': ((-820, -260, 70, 1, 1), (-380, 0, 28, 1.08, .90), (-70, -150, 6, .97, 1.05), (0, 12, 0, 1.06, .93)), 'brota': ((0, 1150, 26, .95, 1.06), (0, 260, 12, .94, 1.08), (0, -90, -5, 1, 1), (0, 6, 0, 1.06, .95))}[modo][min(3, k - 1)]
    return pega(c, n, x + X + dx, y + Y + dy, an, g + G + dg, 11, dist=26 + min(40, abs(Y) * .08), ex=ex, ey=ey)
ESC = ((8, f_menta, t_rasga, sandia, ('sandia_ent', 545, 1000, 740, 6), 'cae', -62, 640), (11, f_rosa, t_tiras, aguacate, ('aguacate_entero', 540, 1070, 800, 0), 'rueda', -148, 620), (14, f_morado, t_cuadros, limon, ('limon_entero', 540, 1000, 900, 14), 'bota', -112, 600), (17, f_naranja, t_ondas, kiwi, ('kiwi_ent', 540, 1100, 580, -10), 'brota', -78, 600))
ANT = .8
def cuadro(f, k):
    """Dibuja la pose que empieza en el fotograma f (k = número de pose)."""
    b = (f + .5) / FP
    if b < 3: return pregunta(b, k)
    if b < 4: return pregunta(b, k)
    prev = naranja
    for co, fo, tr, es, fr, modo, d, L in ESC:
        if f < F(co - ANT): return prev(b, k)
        if f < F(co):
            m = (f - F(co - ANT)) / 2; c = fo(b)
            if m < 3: c = tr(prev(b, k), c, m)
            llega(c, *fr, m, modo); return alza(c, fr[1], fr[2], d, (F(co) - f) / 2, L)
        prev = es
    if f < F(19.45): return kiwi(b, k)
    if f < F(20): return t_hoja(kiwi(b, k), f_gris(b), (f - F(19.45)) / 2)
    if f < F(24): c = feo(b, k); return sacude(c, (f - F(20)) / 2, .8)
    if f < F(28): return mejor(b, k)
    return remate(b, k)

# ── poses y video ────────────────────────────────────────────────────────────────────────────────
MARCAS = [0, 3, 4, 8 - ANT, 8, 11 - ANT, 11, 14 - ANT, 14, 17 - ANT, 17, 19.45, 20, 20.35, 22, 23, 24] + CAE + [CIE, FIN, 32]
def poses():
    """[(fotograma de inicio, cuántos dura)]: de 2 en 2, pero cada golpe empieza exactamente en su fotograma."""
    o = []; m = sorted({F(x) for x in MARCAS})
    for a, b in zip(m, m[1:]): s = list(range(a, b, 2)); s = s[:-1] if len(s) > 1 and b - s[-1] == 1 else s; o += [(x, y - x) for x, y in zip(s, s[1:] + [b])]
    return o
@lru_cache(None)
def grano(k): return (cv2.GaussianBlur(np.random.default_rng(k).normal(0, 1, (H, W)).astype(np.float32), (0, 0), .8) * 5)[..., None]
def dibuja(a): k, (f, _), d = a; c = cuadro(f, k); cv2.imwrite(f'{d}{k:03d}.png', np.clip(c + grano(k % 4), 0, 255).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 1]); return k
if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    cv2.setNumThreads(1); Q = poses(); T = [(k, q, P) for k, q in enumerate(Q)]; os.makedirs(P, exist_ok=True)
    if len(sys.argv) > 1:
        d = A + '/trabajo/h/'; os.makedirs(d, exist_ok=True); q = set()
        for x in sys.argv[1].split(','):
            a, z = (float(v) for v in (x.split('-') if '-' in x else (x, x))); q |= {k for k, (f, n) in enumerate(Q) if f + n > F(a) and f <= F(z)}
        T = [(k, Q[k], d) for k in sorted(q)]; print('poses', [f'{k}:{Q[k][0] / FP:.2f}' for k in sorted(q)])
    t0 = time.time()
    with ProcessPoolExecutor(4) as e:
        for j, _ in enumerate(e.map(dibuja, T)):
            if j % 8 == 7 or j + 1 == len(T): s = time.time() - t0; print(f'pose {j + 1}/{len(T)}  {100 * (j + 1) // len(T)} %  faltan {s / (j + 1) * (len(T) - j - 1):.0f} s', flush=True)
    if len(sys.argv) == 1:
        assert sum(n for _, n in Q) == 450; l = A + '/trabajo/lista.txt'; open(l, 'w').write(''.join(f"file '{P}{k:03d}.png'\n" * n for k, (_, n) in enumerate(Q)))
        subprocess.run(['ffmpeg', '-v', 'error', '-stats', '-y', '-r', '30', '-f', 'concat', '-safe', '0', '-i', l, '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv420p,setsar=1,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709', '-r', '30', '-frames:v', '450', '-c:v', 'libx264', '-profile:v', 'high', '-level:v', '4.0', '-preset', 'slow', '-crf', '17', '-maxrate', '20M', '-bufsize', '20M', '-g', '60', '-threads', '4', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', A + '/trabajo/imagen.mp4'], check=True); print('listo: trabajo/imagen.mp4')

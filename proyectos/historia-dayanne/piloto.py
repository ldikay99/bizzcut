"""«Mi historia», piloto de 15 s: Dayanne recortada en papel, 12 poses por segundo, con trazos de marcador que se dibujan y tiemblan.
piloto.py poses [n,n…] | video | hoja        128 pulsos por minuto, 32 pulsos, 450 fotogramas. Los cortes caen en los pulsos 4, 8, 12, 16, 20, 24 y 28."""
import sys, os, cv2, time, subprocess, numpy as np
from functools import lru_cache
from papel import *
P = .46875; PPS = 12; FPS = 30; SUB = A + '/trabajo/poses'
def gira(p, cx, cy, g): r = np.deg2rad(g); p = np.float32(p); return p @ np.float32([[np.cos(r), np.sin(r)], [-np.sin(r), np.cos(r)]]) + (cx, cy)
def rect(w, h, dx=0, dy=0): return [(dx - w / 2, dy - h / 2), (dx + w / 2, dy - h / 2), (dx + w / 2, dy + h / 2), (dx - w / 2, dy + h / 2)]
def cinta(c, x, y, g, col='#ffd84a', w=190, h=58): m = poligono(borde(gira(rect(w, h), x, y, g), int(x), 2.2, 12)); sombra(c, m, 3, 5, 5, .25); return tinta(c, m * .86, col)
def meneo(k, a=.9): return (-1.0, .8, -.3, .6)[(k // 2) % 4] * a
def ala(k, j=0): return (1, .66, .36, .66)[(k + j) % 4]

def mata(c, x, y, e, col, g, u, s):
    """Matita de pasto: tres hojas que salen del mismo punto."""
    for j, (dx, dy) in enumerate(((-30, -42), (2, -66), (34, -38))): trazo(c, [(x + dx * .12 * e, y), (x + dx * .35 * e, y + dy * .6 * e), (x + dx * e, y + dy * e)], col, g, u * 3 - j, s + j)
    return c

# 1 ── LA FOTO: cuaderno, instantánea dibujada, ella se sale del marco ─────────────────────────────────────────
CAMINO = [(-30, 1700), (150, 1640), (300, 1710), (420, 1640), (350, 1570), (300, 1660), (460, 1760), (640, 1700), (700, 1610), (625, 1590), (620, 1690), (780, 1770), (930, 1700), (1010, 1640)]
def s1(T, k):
    c = cuaderno(); s = k // 2; cx, cy, g = 548, 1000, -3.5; e = rebote((T + .10) / .35)
    flecha(c, CAMINO, '#12a58c', 15, (T - .25) / 1.45, s + 30, 46)                                # el camino: empieza aquí y termina en la última página
    carton(c, gira(rect(790, 960), cx, cy, g), '#ffffff', 3, .34, 16); v = gira(rect(680, 700, 0, -78), cx, cy, g); poli(c, v, '#ff6846')
    m = poligono(v); f = rayos('#ff6846', '#ff8266', cx, cy + 120, 11, .2 + s * .03); tinta(c, m, f)
    ventana = poligono(gira([(-340, -900), (340, -900), (340, 272), (-340, 272)], cx, cy, g))
    pega_ella(c, ella('hola', min(19, k), 'dia'), cx + 6, 1312 + (1 - rebote((T - .06) / .36)) * 760, .72, meneo(k, .7), k, recorte=ventana)
    tinta(c, poligono(gira(rect(790, 205, 0, 378), cx, cy, g)) * 1., '#ffffff')
    cinta(c, 250, 560, -38); cinta(c, 862, 528, 36, '#8fe0c8')
    mano(c, 'mi historia', 520, 318, 225, '#1b1b1b', (T + .12) / .62, s, -3); trazo(c, [(200, 432), (420, 416), (640, 408), (850, 392), (580, 438), (480, 450)], '#ff4d3d', 15, (T - .52) / .3, s + 1)
    mano(c, 'esta soy yo', cx + 18, 1372, 128, '#2b4dff', (T - .98) / .36, s, g)
    for j, (x, y, r, q, t0) in enumerate(((122, 742, 56, .2, .70), (92, 905, 34, -.2, .82), (1002, 800, 44, .3, .94))): trazo(c, estrella(x, y, r, q), '#ffb400', 12, (T - t0) / .22, s + j, False)
    trazo(c, corazon(1000, 1010, 46, .2), '#ff4d3d', 12, (T - 1.30) / .25, s + 8); flecha(c, [(120, 1270), (60, 1130), (110, 1030), (205, 1060)], '#2b4dff', 13, (T - 1.30) / .36, s + 9, 44)
    return c

# 2 ── EL SUEÑO: pequeñita, en un globo de papel ─────────────────────────────────────────────────────────────
def nube(c, x, y, e, s, col='#ffffff'):
    m = np.zeros((H, W), np.uint8); r = np.random.default_rng(s)
    for j, (dx, dy, q) in enumerate(((-150, 20, 78), (-70, -30, 100), (45, -52, 118), (150, 8, 86), (0, 40, 92))): cv2.circle(m, (int((x + dx * e) * 16), int((y + dy * e) * 16)), int(q * e * r.uniform(.92, 1.08) * 16), 255, -1, cv2.LINE_AA, 4)
    cv2.rectangle(m, (int(x - 160 * e), int(y + 20 * e)), (int(x + 170 * e), int(y + 98 * e)), 255, -1); q, _ = cv2.findContours(m, 0, 2); p = cv2.approxPolyDP(max(q, key=cv2.contourArea), 7, True)[:, 0]; m = poligono(p); sombra(c, m, 10, 18, 14, .25); return tinta(c, m, np.clip(hexa(col) * (1 + .006 * FIB)[..., None], 0, 255))
def globo(c, bx, by, R, s):
    """Globo de gajos de cartulina con contorno de marcador."""
    t = np.linspace(0, 1, 41) ** 1.25; an = np.where(t < .47, np.sqrt(np.maximum(0, 1 - (1 - np.minimum(1, t / .47)) ** 2)), 1 - .84 * np.clip((t - .47) / .53, 0, 1) ** 1.75); y = by - R + t * 2.32 * R; col = ('#ff4d3d', '#ffd21f', '#ff8fb8', '#ffffff', '#ff8fb8', '#ffd21f', '#ff4d3d')
    q = np.sin(np.linspace(-np.pi / 2, np.pi / 2, 8)); L = lambda z: np.c_[bx + R * an * z, y]; m = poligono(np.vstack([L(-1.035), L(1.035)[::-1]])); sombra(c, m, 14, 24, 18, .32); tinta(c, m, '#ffffff')
    for j in range(7): poli(c, np.vstack([L(q[j] * .985), L(q[j + 1] * .985)[::-1]]), col[j])
    for j in (1, 2, 3, 4, 5, 6): trazo(c, L(q[j] * .985)[::5], '#1b1b1b', 6, 1, s + j, tiembla=1.6)
    return by + 1.32 * R
def s2(T, k):
    c = liso('#79ccff') * (1 + .005 * FIB)[..., None]; s = k // 2; sub = T * 26
    sol = (915, 610); poli(c, [(sol[0] + 108 * np.cos(a) * (1 + .03 * np.sin(5 * a)), sol[1] + 108 * np.sin(a)) for a in np.linspace(0, 6.283, 26)], '#ffd21f')
    for j in range(11): a = j * 6.283 / 11 + .1; trazo(c, [(sol[0] + 140 * np.cos(a), sol[1] + 140 * np.sin(a)), (sol[0] + (188 + 22 * (j % 2)) * np.cos(a), sol[1] + (188 + 22 * (j % 2)) * np.sin(a))], '#ffffff', 13, (T - .15 - j * .03) / .12, s + j, False)
    for j, (n, x, y, an, t0) in enumerate((('globo_2', 120, 925, 118, .25), ('globo_5', 955, 985, 96, .45), ('globo_0', 800, 1120, 84, .65))):
        u = rebote((T - t0) / .3); pega(c, rec(n), x + 6 * np.sin(k * .5 + j), y - sub * 1.6 + (1 - u) * 60, int(an * max(0, u)), 4 * np.sin(k * .4 + j), 5, dist=12)
    nube(c, 165 + T * 12, 560 + sub, .80, 4); nube(c, 960 - T * 14, 1260 + sub * 2, .86, 5)
    e = rebote(T / .55); bx = 520 + 12 * np.sin(k * .42); by = 632 + (1 - e) * 1150 - T * 12; gi = 1.8 * np.sin(k * .42 + 1); R = 218; am = by + 3.0 * R
    trazo(c, [(60, 1640), (60, 1480), (170, 1385), (275, 1440), (235, 1540), (140, 1500), (200, 1380), (330, am + 60)], '#ffffff', 12, (T - .35) / .9, s + 20) if e > .9 else None
    cu = by + 1.32 * R
    for d in (-1, -.34, .34, 1): trazo(c, [(bx + d * 44, cu - 4), (bx + d * 192, am + 10)], '#1b1b1b', 7, 1, s + int(d * 3) + 9, False, tiembla=1.6)
    globo(c, bx, by, R, s); rim = poligono([(bx - 330, 0), (bx + 330, 0), (bx + 330, am + 22), (bx - 330, am + 22)])
    pega_ella(c, ella('sueno', k if k < 11 else 21 - k if k < 22 else 0, 'neon', True), bx + 8, am + 52, .37, gi, k, busto=True, recorte=rim, r=8)
    ce = [(bx - 205, am), (bx + 205, am - 4), (bx + 158, am + 168), (bx - 156, am + 170)]; carton(c, ce, '#c98a4b', 5, .34, 16)
    for j in range(1, 5): z = j / 5; trazo(c, [(bx - 205 + 48 * z + 8, am + 168 * z), (bx + 205 - 47 * z - 8, am + 168 * z)], '#7a4a1d', 8, 1, s + j, False, tiembla=2)
    for j in range(-4, 5): trazo(c, [(bx + j * 45, am + 8), (bx + j * 35, am + 160)], '#7a4a1d', 7, 1, s + j + 30, False, tiembla=2)
    carton(c, [(bx - 222, am - 24), (bx + 222, am - 28), (bx + 218, am + 20), (bx - 218, am + 22)], '#e0a868', 6, .3, 8)
    d = T * 34; rasgado(c, [(-40, 1600 + d), (300, 1520 + d), (640, 1620 + d), (1120, 1500 + d), (1120, 2000), (-40, 2000)], '#57c46a', 7); rasgado(c, [(-40, 1730 + d * 1.5), (420, 1760 + d * 1.5), (800, 1660 + d * 1.5), (1120, 1750 + d * 1.5), (1120, 2000), (-40, 2000)], '#2b9d5c', 8)
    for j, x in enumerate((110, 190, 700, 960, 1020)): y = (1640, 1660, 1700, 1640, 1655)[j] + d * 1.2; mata(c, x, y, .95, '#eafff0', 8, (T - .5 - j * .08) / .25, s + j)
    for j, (x, y) in enumerate(((150, 425), (812, 880), (900, 830))): trazo(c, [(x - 34, y - 14), (x - 14, y - 26), (x, y), (x + 16, y - 26), (x + 36, y - 12)], '#1b3f7a', 8, (T - .8 - j * .1) / .16, s + j)
    return mano(c, 'soñé en grande', 500, 318, 178, '#ffffff', (T - .42) / .6, s, -2, sombra_='#1f6fb0')

# 3 ── LA DUDA: sin color, enorme, y el enredo crece detrás de ella ──────────────────────────────────────────────
OV = [ovillo(540, 700, 640, 480, 74, 5), ovillo(540, 760, 590, 520, 62, 9)]
def s3(T, k):
    c = liso('#d9d3c8') * (1 + .008 * FIB)[..., None]; s = k // 2; e = 1.13 + .012 * (k // 2)
    trazo(c, OV[0], '#161616', 13, .06 + (T - .05) / 1.55, s); trazo(c, OV[1], '#161616', 7, (T - .55) / 1.2, s + 1)
    pega_ella(c, ella('duda', k if k < 13 else 25 - k, 'bn', punto=11), 548, 1945, e, meneo(k, .5), k)
    for j, (x, y, t, g, t0) in enumerate(((130, 690, 300, -14, .47), (968, 640, 250, 13, .94), (985, 960, 180, -8, 1.41))):
        if T >= t0 - .02: mano(c, '?', x, y - 20 * (1 - rebote((T - t0) / .2)), t, '#e8203f', 1, s + j, g, grosor=3)
    trazo(c, [(60, 905), (128, 985), (70, 1010), (150, 1120)], '#e8203f', 17, (T - 1.2) / .16, s + 5, False)
    u = rebote((T - .30) / .25)
    if u > .02: d = (1 - u) * -380; rasgado(c, np.float32([(105, 232), (950, 206), (972, 398), (88, 424)]) + (0, d), '#ffffff', 21, .42); mano(c, '¿y ahora qué?', 530, 314 + d, 168, '#161616', (T - .42) / .5, s, -2)
    return c

# 4 ── EL INTENTO: cinco veces ella, cada una impresa en una tinta ───────────────────────────────────────────────
COP = [('i_ok', 262, 925, .45, '#1f3bff', '#fff3b8', 0), ('i_grito', 812, 925, .45, '#d5162f', '#ffe1ea', 1), ('i_pelo', 536, 1400, .52, '#0b7a52', '#eafbe9', 2), ('i_cruza', 262, 1792, .47, '#6a21c9', '#fff0d6', 2.5), ('i_manos', 818, 1792, .47, '#e0531a', '#e9f6ff', 3)]
PAP = [('#ffd21f', [(-40, 862), (540, 835), (1120, 872)], 31), ('#ff5d8f', [(-40, 1318), (540, 1342), (1120, 1306)], 32), ('#1f3bff', [(-40, 1712), (500, 1690), (1120, 1722)], 33)]
def s4(T, k):
    c = lunares('#ffb98a', '#ffc9a3', 120, 25); s = k // 2; N = {'i_ok': 11, 'i_grito': 13, 'i_pelo': 16, 'i_cruza': 13, 'i_manos': 13}
    for fila in ((0, 1), (2,), (3, 4)):
        for j in fila:
            n, x, y, e, ti, pa, b = COP[j]; t = T - b * P
            if t > -.02: q = int((t + .02) * PPS) + (3 if n == 'i_pelo' else 0); q = q if q < N[n] else 2 * N[n] - 2 - q; pega_ella(c, ella(n, max(0, q), 'riso', True, ti, pa, 21), x, y + (1 - rebote((t + .05) / .26)) * 420, e, meneo(k + j, 1.4), k + j, busto=True, r=9)
        col, p, se = PAP[{0: 0, 2: 1, 3: 2}[fila[0]]]; rasgado(c, p + [(1120, 2000), (-40, 2000)], col, se, .38)
    for j, (x, y) in enumerate(((505, 640), (1010, 500), (812, 1010), (505, 1500), None)[:4]):
        t = T - COP[j][6] * P - .20; trazo(c, [(x - 40, y - 42), (x + 40, y + 42)], '#e8203f' if j < 2 else '#161616', 18, t / .09, s + j, False); trazo(c, [(x + 42, y - 40), (x - 38, y + 44)], '#e8203f' if j < 2 else '#161616', 18, (t - .10) / .09, s + j + 5, False)
    flecha(c, [(300, 1150), (185, 1110), (130, 1170), (170, 1232)], '#161616', 14, (T - 1.02) / .22, s + 11, 40); flecha(c, [(792, 1140), (890, 1090), (965, 1140), (935, 1232)], '#161616', 14, (T - 1.24) / .22, s + 12, 40)
    for j in range(5): x = 452 + j * 44; (trazo(c, [(x, 1752), (x + 6, 1862)], '#ffffff', 15, (T - COP[j][6] * P - .1) / .1, s + j, False) if j < 4 else trazo(c, [(430, 1838), (612, 1772)], '#ffffff', 15, (T - 3 * P - .1) / .12, s + j, False))
    return mano(c, 'una y otra vez', 505, 322, 180, '#161616', (T - .04) / .80, s, -2)

# 5 ── EL GIRO: la página del enredo se rasga y aparece ella, que voltea a mirar ─────────────────────────────────────
@lru_cache(3)
def pagina(s):
    c = liso('#f7f4ec') * (1 + .006 * FIB)[..., None]
    for j, (x, y, a, b, n, g) in enumerate(((540, 700, 640, 560, 90, 14), (500, 1300, 640, 620, 96, 14), (600, 980, 560, 900, 70, 8))): trazo(c, ovillo(x, y, a, b, n, 40 + j), '#161616', g, 1, s + j)
    rasgado(c, [(150, 520), (940, 490), (965, 712), (128, 738)], '#ffffff', 22, .4); return mano(c, 'hasta que…', 545, 612, 188, '#e8203f', 1, s, -3)
JAG = np.c_[540 + np.cumsum(np.random.default_rng(8).normal(0, 13, 60)) * .9 + 26 * np.sin(np.arange(60) * .9), np.linspace(-60, 1980, 60)]
def media(c, pg, lado, dx, g):
    q = np.vstack([JAG, [(1700, 1980), (1700, -60)] if lado > 0 else [(-620, 1980), (-620, -60)]]); r = np.random.default_rng(3); M = cv2.getRotationMatrix2D((540 + lado * 540, 1920), g, 1); M[:, 2] += (dx * lado, 0); hom = lambda p: np.c_[p, np.ones(len(p))] @ M.T
    blanco = JAG + np.c_[-lado * (16 + 9 * r.random(60)), np.zeros(60)]; m2 = poligono(hom(np.vstack([blanco, q[60:]]))); sombra(c, m2, -lado * 14, 14, 18, .42); tinta(c, m2, '#fffdf8'); return tinta(c, poligono(hom(q)), cv2.warpAffine(pg, M, (W, H), borderMode=cv2.BORDER_REPLICATE))
def s5(T, k):
    s = k // 2; pg = pagina(s % 3); a = (0 if T < .2 else 14 + 26 * sal((T - .2) / .22)) if T < P - .02 else 40 + 130 * rebote((T - P + .02) / .22) if T < 2 * P - .05 else 170 + 560 * sal((T - 2 * P + .08) / .22)
    if T < .2: return pg.copy()
    c = rayos('#ffcf12', '#ffe067', 540, 1150, 14, .1 + s * .035); u = T - 2 * P
    if u > -.06:
        for j in range(18):
            t = j * 6.283 / 18 + .06; a0, b0 = 640 + 26 * (j % 2), 800 + 90 * (j % 2)
            if abs(np.angle(np.exp(1j * (t + np.pi / 2)))) > .62 and 50 < 540 + a0 * np.cos(t) < 1030: trazo(c, [(540 + a0 * np.cos(t), 1200 + a0 * np.sin(t)), (540 + b0 * np.cos(t), 1200 + b0 * np.sin(t))], '#ffffff', 18, (u - .02 - (j % 3) * .04) / .12, s + j, False)
    q = int(max(0, (T - .46) * PPS)); pega_ella(c, ella('giro', min(17, q), 'dia'), 540, 1946, 1.03, meneo(k, .6), k)
    rasgado(c, [(-40, 1800), (560, 1772), (1120, 1806), (1120, 2000), (-40, 2000)], '#ff5d8f', 41, .3)
    if u > -.06:                                                                       # pedacitos de papel que saltan con la rasgadura
        r = np.random.default_rng(6)
        for j in range(26):
            v = u + .06; x = 540 + r.normal(0, 150); vx = r.normal(0, 900); y0 = r.uniform(300, 1500); vy = r.uniform(-900, -100); x = x + vx * v * 1.25 + vx * .05; y = y0 + vy * v + 1500 * v * v; g = r.uniform(0, 360) + v * r.normal(0, 400); w = r.uniform(26, 62); co = ('#ffffff', '#161616', '#ff5d8f', '#1f3bff')[j % 4]
            if -50 < y < 1900 and abs(x - 540) < 600 and (abs(x - 540) > 440 or 450 < y < 700): m = poligono(borde(gira(rect(w, w * .7), x, y, g), j, 2, 14)); sombra(c, m, 4, 7, 6, .25); tinta(c, m, co)
    if a < 700: media(c, pg, -1, a, a * .010); media(c, pg, 1, a, -a * .010)
    if u > .02: mano(c, '¡algo cambió!', 500, 330, 196, '#1f3bff', (u - .02) / .26, s, -3, sombra_='#ffffff'); trazo(c, [(190, 462), (480, 442), (800, 428), (560, 470)], '#ff3d5a', 15, (u - .34) / .2, s)
    return c

# 6 ── POCO A POCO: un jardín dibujado crece a su alrededor ────────────────────────────────────────────────────
def flor(c, x, y, r, col, cen, u, s):
    for j in range(7):
        a = j * 6.283 / 7 + .2; d = np.float32([np.cos(a), np.sin(a)]); n = np.float32([-d[1], d[0]]); o = np.float32([x, y]); trazo(c, [o + d * r * .3, o + d * r * .8 + n * r * .34, o + d * r * 1.12, o + d * r * .8 - n * r * .34, o + d * r * .3], col, 14, u * 7 - j, s + j)
    return trazo(c, [(x + r * .22 * np.cos(t), y + r * .22 * np.sin(t)) for t in np.linspace(0, 12, 14)], cen, 15, (u - .75) / .25, s + 9)
TAL = [(138, 1090, 262, 0, 'girasol_0', 1), (352, 905, 84, .30, '#ff7a1a', 0), (962, 800, 86, .52, '#ff3d75', 0), (282, 1345, 74, .74, '#1f3bff', 0), (120, 1545, 92, .15, '#ffffff', 0)]
def s6(T, k):
    c = ondas('#cbb8ff', '#d8caff', 540, 1050, 150, s0 := k // 3); s = k // 2
    for j, (x, y, an, t0, q, foto) in enumerate(TAL[:4]):
        b = {0: 210, 1: 330, 2: 1010, 3: 250}[j]; trazo(c, [(b, 1800), (b + (x - b) * .2 + 26, 1800 + (y - 1800) * .35), (x - 22, 1800 + (y - 1800) * .7), (x, y)], '#12804a', 19, (T - t0 + .05) / .36, s + j)
        h = 1800 + (y - 1800) * .42; sg = 1 if j % 2 else -1; trazo(c, [(b + 14, h), (b + 14 + sg * 60, h - 60), (b + 14 + sg * 112, h - 46), (b + 14 + sg * 66, h + 4), (b + 14, h)], '#12804a', 14, (T - t0 - .22) / .16, s + j + 9)
    for j, (x, y, an, t0, q, foto) in enumerate(TAL[:4]): u = (T - t0 - .28); (pega(c, rec(q), x, y, int(an * max(0, rebote(u / .24))), 6 * np.sin(k * .5 + j), 8, dist=18) if foto else flor(c, x, y, an, q, '#5b2a12', u / .4, s + j)) if u > 0 else None
    pega_ella(c, ella('rie', min(23, k), 'neon'), 678, 1806 + (1 - rebote((T + .08) / .34)) * 820, .77, meneo(k, .8), k, busto=False)
    rasgado(c, [(-40, 1742), (330, 1700), (720, 1748), (1120, 1704), (1120, 2000), (-40, 2000)], '#2b9d5c', 51, .34)
    for j, (x, y, an, t0, q, foto) in list(enumerate(TAL))[4:]:
        trazo(c, [(x + 8, 1890), (x - 20, 1780), (x + 14, 1680), (x, y + 30)], '#0c5f36', 18, (T - t0) / .26, s + j); u = T - t0 - .2
        if u > 0: pega(c, rec(q), x, y, int(an * max(0, rebote(u / .24))), 6 * np.sin(k * .5 + j), 8, dist=16) if foto else flor(c, x, y, an, q, '#5b2a12', u / .4, s + j)
    for j, x in enumerate((90, 250, 400, 560, 700)): y = 1872 - 22 * (j % 2); mata(c, x, y, 1.05, '#bff3cf', 9, (T - .3 - j * .06) / .25, s + j)
    u = rebote((T - .42) / .28); pega(c, rec('tulipan1'), 948, 1800 + (1 - u) * 260, 390, 5 * np.sin(k * .5), 9, dist=18) if u > .02 else None
    for j, (n, x, y, an, g, t0) in enumerate((('mari1', 150, 600, 230, 16, .55), ('mari3', 850, 545, 190, -14, .95))):
        if T > t0: v = T - t0; pega(c, rec(n), x + (-1) ** j * (1 - sal(v / .6)) * -200, y + (1 - sal(v / .6)) * 260 + 10 * np.sin(k * 1.2 + j), an, g, 6, dist=24, ex=ala(k, j))
    return mano(c, 'poco a poco', 500, 322, 205, '#4a1fb8', (T - .30) / .6, s, -2, sombra_='#f3edff')

# 7 ── QUIEN ES HOY: letras de revista, sol de papel y, al final, la foto vuelve al cuaderno ─────────────────────────
BN = [('#ffffff', '#161616'), ('#161616', '#ffffff')]
def s7(T, k, q=None):
    c = liso('#ff5238') * (1 + .006 * FIB)[..., None]; s = k // 2; e = rebote((T + .10) / .34); x0, y0 = 552, 1180
    a = np.linspace(0, 6.283, 40)[:-1]; carton(c, np.c_[x0 + 505 * e * np.cos(a) * (1 + .012 * np.sin(a * 7)), y0 + 505 * e * np.sin(a)], '#ffd21f', 2, .30, 16)
    pega_ella(c, ella('aqui', min(27, k) if q is None else q, 'dia'), 546, 1944 + (1 - rebote((T + .04) / .34)) * 820, 1.03, meneo(k, .8), k)
    rasgado(c, [(-40, 1796), (420, 1822), (1120, 1780), (1120, 2000), (-40, 2000)], '#1f3bff', 61, .34)
    for j, (x, y, r, g, t0, q) in enumerate(((100, 770, 60, -.25, .62, 1), (990, 770, 54, .25, .76, 1), (62, 985, 46, .2, .90, 0), (1032, 985, 42, -.2, 1.02, 0))): trazo(c, corazon(x, y, r, g), '#ffffff', 14, (T - t0) / .25, s + j) if q else trazo(c, estrella(x, y, r, g), '#161616', 13, (T - t0) / .22, s + j, False)
    for j, x in enumerate((90, 250, 830, 990)): trazo(c, [(x - 46, 1880), (x - 24, 1846), (x, 1880), (x + 24, 1846), (x + 46, 1880)], '#ffffff', 12, (T - .6 - j * .1) / .25, s + j)
    fichas(c, 'Y AQUÍ', 313, 146, [BN[0], ('#1f3bff', '#ffffff'), BN[1], ('#ffd21f', '#161616')], T, .08, .055, 524, s); return fichas(c, 'ESTOY', 528, 176, [('#ffd21f', '#161616'), BN[0], ('#ff8fb8', '#161616'), BN[1], ('#1f3bff', '#ffffff')], T, P - .04, .06, 538, s + 1)
@lru_cache(1)
def _foto(): return grano(s7(1.80, 22, 16), 1).astype(np.float32)
def s8(T, k):
    c = cuaderno(); s = k // 2; e = sal((T - .06) / .34); g = 3.2 * e; cx, cy = 540 + (532 - 540) * e, 1005 + (900 - 1005) * e; w = 1080 + (610 - 1080) * e; h = w * 1.45; m = w * .075
    trazo(c, [(-30, 1660), (140, 1740), (320, 1690), (400, 1770), (320, 1830), (270, 1750), (450, 1680), (640, 1760), (800, 1690), (905, 1735)], '#12a58c', 15, (T - .30) / .8, s + 30); trazo(c, corazon(965, 1722, 50, .1), '#ff4d3d', 14, (T - 1.10) / .22, s + 31)
    carton(c, gira([(-w / 2 - m, -h / 2 - m), (w / 2 + m, -h / 2 - m), (w / 2 + m, h / 2 + m * 4.1), (-w / 2 - m, h / 2 + m * 4.1)], cx, cy, g), '#ffffff', 3, .34, 18)
    v = np.float32(gira(rect(w, h), cx, cy, g)); M = cv2.getPerspectiveTransform(np.float32([(0, 222), (1080, 222), (1080, 1788), (0, 1788)]), v); tinta(c, poligono(v), cv2.warpPerspective(_foto(), M, (W, H), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE))
    if T > .42: cinta(c, 560, 420, 1, '#8fe0c8', 230, 62)
    mano(c, 'continuará…', 516, 1422, 140, '#2b4dff', (T - .50) / .52, s, g); trazo(c, [(225, 1538), (430, 1552), (680, 1566), (830, 1570), (600, 1592)], '#ff4d3d', 14, (T - 1.02) / .24, s + 1)
    for j, (x, y, r, q, t0) in enumerate(((118, 560, 58, .2, .50), (96, 730, 36, -.2, .62), (985, 1190, 46, .3, .74))): trazo(c, estrella(x, y, r, q), '#ffb400', 12, (T - t0) / .22, s + j, False)
    trazo(c, corazon(985, 600, 54, .2), '#ff4d3d', 13, (T - .86) / .26, s + 8); trazo(c, corazon(108, 1180, 42, -.25), '#ff4d3d', 12, (T - 1.0) / .24, s + 9)
    if T > .94: u = sal((T - .94) / .5); pega(c, rec('mari1'), 880 + (1 - u) * 260, 462 - (1 - u) * 190, 240, 22, 6, dist=14 + 18 * (1 - u), ex=ala(k) if u < 1 else (1, 1, .8, 1, 1, 1, .7, .9)[k % 8])
    if T < .15: c += (255 - c) * (.82 if k == 0 else .34)                                  # el único destello: la cámara
    return c

ESC = [(s1, 0), (s2, 4), (s3, 8), (s4, 12), (s5, 16), (s6, 20), (s7, 24), (s8, 28)]; INI = [round(b * P * FPS) for _, b in ESC] + [450]
def plan():
    """[(escena, pose)] únicas y, para cada fotograma, cuál le toca."""
    L, F = [], []
    for e in range(len(ESC)):
        for f in range(INI[e], INI[e + 1]):
            q = (e, int((f - INI[e]) * PPS / FPS + 1e-6)); L.append(q) if not L or L[-1] != q else None; F.append(len(L) - 1)
    return L, F
def pose(n): e, k = plan()[0][n]; cv2.imwrite(f'{SUB}/{n:03d}.png', grano(ESC[e][0](k / PPS + .02, k), n), [cv2.IMWRITE_PNG_COMPRESSION, 2]); return n
def poses(N):
    from concurrent.futures import ProcessPoolExecutor
    os.makedirs(SUB, exist_ok=True); t0 = time.time()
    with ProcessPoolExecutor(4, initializer=cv2.setNumThreads, initargs=(1,)) as x:
        for j, n in enumerate(x.map(pose, N)): print(f'[{j + 1}/{len(N)} · {100 * (j + 1) // len(N)} % · faltan {(time.time() - t0) / (j + 1) * (len(N) - j - 1):.0f} s] pose {n}', flush=True)
HOJA = [(20, 0, 4, 'La foto', 'Un cuaderno y una instantánea. Ella se asoma y se sale del marco. «mi historia».', 'Guitarra sola, marcador sobre papel'),
        (40, 4, 8, 'El sueño', 'Pequeñita, en un globo de cartulina que despega. Todo alrededor es papel.', 'Se suman flauta y campanitas, aire'),
        (65, 8, 12, 'La duda', 'Se va el color. Ella enorme, y un enredo negro crece detrás de su cabeza.', 'Piano en menor, tachones cada vez más rápidos'),
        (90, 12, 16, 'El intento', 'Cinco veces ella, cada una impresa en una tinta. Tachones y cuenta de palitos.', 'Una nota más alta por cada intento, redoble'),
        (98, 16, 18, 'Hasta que…', 'La página del enredo se rasga por la mitad y se le ve un pedacito de sonrisa.', 'Silencio… y papel que se rasga'),
        (112, 18, 20, 'El giro', 'La página sale volando. Vuelve el color y ella voltea a mirar.', 'Entra la banda completa'),
        (136, 20, 24, 'Poco a poco', 'Un jardín dibujado a mano crece a su alrededor, con flores y mariposas reales.', 'Melodía completa, trazos y aleteo'),
        (153, 24, 28, 'Quien es hoy', 'Grande, riéndose, con un sol de papel detrás y letras de revista que caen.', 'Golpecitos de papel, el punto más alto'),
        (182, 28, 32, 'Continuará…', 'Clic: todo se vuelve la foto del cuaderno del principio. Lista para su historia.', 'Cámara, cinta y la guitarra sola otra vez')]
def hoja():
    def fn(t, p): f = ImageFont.truetype(FU['archivo'], t); f.set_variation_by_axes([p] if len(f.get_variation_axes()) == 1 else [p, 100]); return f
    cw, ch, m, col = 560, 996, 44, 5; X = m + col * (cw + m); Y = 190 + 2 * (ch + 300) - 40; i = Image.new('RGB', (X, Y), '#ffffff'); d = ImageDraw.Draw(i); s = lambda b: f'{b * P:.1f}'.replace('.', ',')
    d.text((m, 58), 'Mi historia', font=fn(78, 800), fill='#141414'); d.text((X - m, 84), '15 segundos · vertical · Dayanne recortada en papel, cuadro a cuadro y con trazos a mano', font=fn(36, 500), fill='#555555', anchor='ra')
    for k, (n, a, b, t, q, so) in enumerate(HOJA):
        x, y = m + (k % col) * (cw + m), 190 + (k // col) * (ch + 300); i.paste(Image.open(f'{SUB}/{n:03d}.png').resize((cw, ch), 1), (x, y)); d.rectangle((x, y, x + cw - 1, y + ch - 1), outline='#dddddd'); y += ch + 20
        d.text((x, y), f'{k + 1}. {t}', font=fn(38, 800), fill='#141414'); d.text((x + cw, y + 5), f'{s(a)} – {s(b)} s', font=fn(30, 600), fill='#d6246e', anchor='ra'); y += 54
        for txt, f, c, al in ((q, fn(29, 450), '#333333', 38), ('Sonido: ' + so, fn(26, 500), '#7a7a7a', 34)):
            l = ''
            for p in txt.split() + [None]:
                if p is None or d.textlength(l + ' ' + p, font=f) > cw: d.text((x, y), l.strip(), font=f, fill=c); y += al; l = ''
                l += ' ' + (p or '')
            y += 8
    x, y = m + 4 * (cw + m), 190 + ch + 300; l = ''; f = fn(34, 500); d.text((x, y), 'Para Dayanne', font=fn(44, 800), fill='#141414'); y += 74
    for par in ('Los textos son de muestra: no cuentan nada de tu vida. Los cambiamos por tus palabras.', 'Hay una versión sin música, solo con los sonidos del papel, para poner tu voz encima.', 'Con fotos tuyas, objetos o tu letra a mano, los recortes serían de tu historia de verdad.', 'Nada se publica sin tu aprobación.'):
        for p in par.split() + [None]:
            if p is None or d.textlength(l + ' ' + p, font=f) > cw: d.text((x, y), l.strip(), font=f, fill='#333333'); y += 46; l = ''
            l += ' ' + (p or '')
        y += 26
    i.save(A + '/salida/storyboard.jpg', quality=92)
if __name__ == '__main__':
    o = sys.argv[1] if len(sys.argv) > 1 else 'poses'; L, F = plan()
    if o == 'poses': poses([int(x) for x in sys.argv[2].split(',')] if len(sys.argv) > 2 else range(len(L)))
    if o == 'video':
        for n, au in (('historia_piloto', 'mezcla'), ('historia_piloto_sin_musica', 'solo_efectos')):
            x = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-i', f'{A}/trabajo/audio/{au}.wav', '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
                '-c:v', 'libx264', '-profile:v', 'high', '-level', '4.0', '-preset', 'slow', '-crf', '17', '-maxrate', '20M', '-bufsize', '25M', '-threads', '4', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-t', '15', '-movflags', '+faststart', f'{A}/salida/{n}.mp4'], stdin=subprocess.PIPE)
            u = None
            for f, i in enumerate(F):
                if i != u: im = cv2.imread(f'{SUB}/{i:03d}.png').tobytes(); u = i
                x.stdin.write(im); (f + 1) % 45 == 0 and print(f'[{n}] fotograma {f + 1}/450 · {(f + 1) * 100 // 450} %', flush=True)
            x.stdin.close(); assert x.wait() == 0
    if o == 'hoja': hoja()

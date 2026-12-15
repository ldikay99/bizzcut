#!/usr/bin/env python3
"""Este video dura 30 segundos. Montaje completo sobre material real.
   montaje.py foto 1.2,5,9.8 hoja.jpg   |   montaje.py video salida.mp4 [procesos]"""
import cv2, numpy as np, sys, os, glob, math, subprocess, functools
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from concurrent.futures import ProcessPoolExecutor
cv2.setNumThreads(1)
A = os.path.dirname(os.path.abspath(__file__)); M = A + '/material/'; W, H, FPS, DUR = 1080, 1920, 30, 30
CX, CY, R = 540, 1345, 596
lerp = lambda a, b, k: a + (b - a) * k
def r(t, a, b): return min(1., max(0., (t - a) / (b - a)))
def suave(t, a, b): k = r(t, a, b); return k * k * (3 - 2 * k)
def sale(t, a, b, n=3): return 1 - (1 - r(t, a, b)) ** n
def entra(t, a, b, n=3): return r(t, a, b) ** n

class Clip:
    """Lee fotogramas por número; barato si se piden en orden."""
    def __init__(s, f, tam=None, guarda=0): s.f, s.tam, s.c, s.i, s.n, s.g, s.m = M + f, tam, None, -1, None, guarda, {}
    def __call__(s, i):
        i = max(0, int(i))
        if i in s.m: return s.m[i]
        if i == s.i and s.n is not None: return s.n
        if s.c is None or i < s.i or i > s.i + 90:
            s.c = cv2.VideoCapture(s.f); s.c.set(cv2.CAP_PROP_POS_FRAMES, i); s.i = i - 1
        while s.i < i:
            ok, f = s.c.read(); s.i += 1
            if not ok: return s.n
        s.n = cv2.resize(f, s.tam, interpolation=cv2.INTER_AREA) if s.tam else f
        if len(s.m) < s.g: s.m[i] = s.n
        return s.n
ojo, sol, rayo, torm, glo, bebe = Clip('ojo.mp4', None, 160), Clip('sol.mp4', (2048, 2048)), Clip('rayo.mp4'), Clip('tormenta.mp4'), Clip('glorieta.mp4', (2560, 1440)), Clip('bebe2.mp4', (2560, 1440))
TIERRA = sorted(glob.glob(M + 'tierra/*.jpg'))
HORA = np.array([int(os.path.basename(p)[7:9]) + int(os.path.basename(p)[9:11]) / 60 for p in TIERRA])

def pon(img, sx, sy, e, x, y, giro=0, borde=cv2.BORDER_CONSTANT):
    """Lleva el punto (sx,sy) de la imagen al punto (x,y) del cuadro con escala e."""
    c, s = math.cos(giro) * e, math.sin(giro) * e
    m = np.float32([[c, -s, x - c * sx + s * sy], [s, c, y - s * sx - c * sy]])
    return cv2.warpAffine(img, m, (W, H), flags=cv2.INTER_CUBIC if e > .9 else cv2.INTER_LINEAR, borderMode=borde).astype(np.float32) / 255
YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)
def disco(x, y, rad, borde=2.): return np.clip((rad - np.hypot(XX - x, YY - y)) / borde + .5, 0, 1)[..., None]
def halo(x, y, s): return np.exp(-((XX - x) ** 2 + (YY - y) ** 2) / (2 * s * s))[..., None]
def franja(y0, y1): return np.clip((YY - y0) / (y1 - y0), 0, 1)[..., None] ** 2 * (3 - 2 * np.clip((YY - y0) / (y1 - y0), 0, 1)[..., None])
def curva(i, g=1., c=0.): i = np.clip(i, 0, None) ** g; return lerp(i, i * i * (3 - 2 * np.clip(i, 0, 1)), c)
def pantalla(a, b): return 1 - (1 - np.clip(a, 0, 1)) * (1 - np.clip(b, 0, 1))
def brillo(i, umbral=.7, s=28, k=.5):
    p = cv2.resize(np.clip(i - umbral, 0, 1), (W // 4, H // 4), interpolation=cv2.INTER_AREA); p = cv2.GaussianBlur(p, (0, 0), s / 4); return i + k * cv2.resize(p, (W, H))

@functools.lru_cache(1)
def pupila():
    P = {}
    for k in range(44, 152):
        g = cv2.GaussianBlur(cv2.cvtColor(ojo(k), cv2.COLOR_BGR2GRAY), (0, 0), 3)[260:660, 740:1120]; d = cv2.distanceTransform((g < 30).astype(np.uint8), cv2.DIST_L2, 5)
        _, v, _, p = cv2.minMaxLoc(d)                                 # el mayor círculo negro que cabe: la pupila, sin las pestañas
        if v > 45: P[k] = (p[0] + 740, p[1] + 260, v)
    ks = np.array(sorted(P)); va = np.array([P[k] for k in ks]); x = np.arange(160); o = np.stack([np.interp(x, ks, va[:, j]) for j in range(3)], 1)
    q = np.pad(o, ((9, 9), (0, 0)), 'edge'); w = np.hanning(19); w /= w.sum(); return np.stack([np.convolve(q[:, j], w, 'valid') for j in range(3)], 1)

def ver_ojo(k, e, x, y):
    px, py, pr = pupila()[min(159, int(k))]; i = pon(ojo(k), px, py, e, x, y, 0, cv2.BORDER_REPLICATE)
    i = curva(i * .80, 1.45, .35) * np.float32([.86, .95, 1.04]); l = i.mean(2, keepdims=True); i = lerp(l, i, 1.08)
    v = np.clip(1 - ((XX - x) / (900 + 260 * e)) ** 2 * .9, 0, 1)[..., None]
    a, b = y - py * e, y + (1080 - py) * e; return i * v * franja(a + 6, a + 6 + 330 * min(e, 2)) * (1 - franja(b - 300 * min(e, 2), b - 6)), pr * e
def ver_tierra(h, x, y, rad, luz=1., noche=1.):
    k = np.interp(h, HORA, np.arange(len(HORA))); a = int(k); b = min(a + 1, len(TIERRA) - 1); e = rad / 902.
    i = lerp(leer(a), leer(b), k - a); i = pon(i, 904, 904, e, x, y); m = disco(x, y, rad * .994, max(2., 3 * e))
    i = curva(i, 1.12, .25) * np.float32([1.03, 1., 1.0]) * luz; pie = np.clip((y + rad * .972 - YY) / (rad * .10), 0, 1)[..., None]
    return i * m * pie, m
@functools.lru_cache(4)
def leer(k): return cv2.imread(TIERRA[k]).astype(np.float32)

def escena(t):
    """Imagen sin textos en el segundo t."""
    if t < 5.0:                                                     # ojo, y el Sol que nace en la pupila
        k = 39.6 + 24 * t; z = entra(t, 3.2, 4.75, 2.2); e = lerp(1.0, 1.07, suave(t, 0, 3.4)) * 15 ** z; y = lerp(1150, CY, suave(t, 3.0, 4.6))
        if z < 1:
            i, pr = ver_ojo(k, e, CX, y); i *= lerp(1, 0, r(e, 9, 14))
        else: i, pr = np.zeros((H, W, 3), np.float32), 3000
        if t > 2.9:
            rs = R * (.03 ** (1 - sale(t, 2.9, 5.0, 1.6))); s = ver_sol(t, CX, y, rs) * suave(t, 2.9, 3.7); i = pantalla(i, s * disco(CX, y, pr * .97, pr * .12))
        return i
    if t < 9.0: return ver_sol(t, CX, CY, R * lerp(1, 1.035, suave(t, 5, 10)))
    if t < 14.0:                                                    # eclipse, amanecer y viaje hacia la noche de tormenta
        f = sale(t, 8.9, 10.35, 2.6); x = lerp(CX + 1330, CX, f); y = lerp(CY - 190, CY, f); z = entra(t, 13.15, 14.0, 2.6); rad = R * 1.035 * lerp(1, 1.05, suave(t, 10.3, 13.6)) * 3.4 ** z
        h = np.interp(t, [8.9, 10.2, 11.2, 14.0], [7.2, 8.1, 11.2, 19.6]); x -= 330 * (3.4 ** z - 1) * .42; y -= 60 * (3.4 ** z - 1)
        luz = lerp(.07, 1.06, suave(t, 10.0, 11.4)); i, m = ver_tierra(h, x, y, rad, luz); s = ver_sol(t, CX, CY, R * 1.035) * (1 - suave(t, 10.5, 11.6))
        d = np.hypot(XX - x, YY - y)[..., None]; aire = np.exp(-np.clip(d - rad, 0, None) / (rad * .022)) * np.exp(-np.clip(rad - d, 0, None) / (rad * .03)); lado = np.clip(((XX - x) + (YY - y))[..., None] / rad * .5 + .35, 0, 1)
        i = i + s * (1 - m) + aire * np.float32([1., .66, .34]) * .55 * lerp(lado * suave(t, 10.0, 10.8), .55, suave(t, 11.2, 12.5))
        g = suave(t, 9.95, 10.3) * (1 - suave(t, 10.4, 11.5))         # destello del amanecer, donde asoma de verdad
        if g > 0: X, Y = x + rad * .80, y + rad * .60; i = pantalla(i, g * (halo(X, Y, 26) * 1.3 + halo(X, Y, 120) * np.float32([.55, .75, 1.]) * .75 + np.exp(-np.abs(YY - Y) / 5)[..., None] * np.exp(-np.abs(XX - X) / 260)[..., None] * .5))
        return i * (1 - suave(t, 13.88, 14.0))
    if t < 18.0:
        if t < 16.0:                                                # las ramas bajan; el golpe cae en 14,86 (fotograma 93)
            q = t - 14; i = pon(rayo(68 + q * 29), 560, 0, 1.05 + .035 * suave(t, 14, 16), 540, 530); i = curva(i * 1.06, 1.12, .3) * np.float32([1.10, .95, .96])
            return brillo(i, .72, 40, .35) * franja(530, 690)
        else:
            q = t - 16.0; k = 42.6 + q * 11.2; a = torm(k).astype(np.float32); i = pon(lerp(a, torm(int(k) + 1).astype(np.float32), k - int(k)), 1130, 540, 1.80 + .045 * q, 540, 960); i = curva(i * 1.12, 1.05, .28)
        return brillo(i, .72, 40, .45) * lerp(.62, 1, franja(120, 900))
    if t < 21.75:                                                   # la glorieta late como un iris
        q = t - 18; k = 50 + q * 23.976; f = (q % (6 / 7)); p = math.exp(-f * 7) * (1 - math.exp(-f * 60)); z = entra(t, 20.95, 21.75, 2.4)
        c0 = interp(k, GLO[0]); e = 1.52 * interp(50, GLO[0])[2] / c0[2] * lerp(1, 1.05, r(q, 0, 3)) * (1 + .022 * p) * 7 ** z
        i = pon(glo(k), c0[0], c0[1], e, CX, 900, .012 * q, cv2.BORDER_REFLECT); i = curva(i * (1.15 + .40 * p), 1.08, .3) * np.float32([.80, .93, 1.1]); i = brillo(i, .62, 30, .45)
        d = np.hypot(XX - CX, YY - 900)[..., None] / (560 * 7 ** z); i *= lerp(.30, 1, np.clip((d - .62) / .3, 0, 1)); return i * (1 - suave(t, 21.35, 21.75))
    if t < 26.0:
        q = t - 21.75; e = 1.0 + .012 * q; i = pon(bebe(20 + q * 24), 1560, 1440, e, 540, 1975); i = curva(i * .98, 1.2, .3) * np.float32([.82, .95, 1.07]); i = brillo(i, .6, 46, .35)
        return i * franja(545, 930) * suave(t, 21.75, 22.4) * (1 - suave(t, 25.8, 26.0))
    return final(t)
def final(t):
    k = 37 + (t - 26.0) * 24 if t < 29.35 else np.interp(t, [29.35, 29.8], [45, 33]); i, _ = ver_ojo(k, lerp(1.12, 1.0, suave(t, 25.9, 29.8)), CX, 1150)
    return i * (1 - suave(t, 29.78, 29.97))
def ver_sol(t, x, y, rad):
    i = pon(sol(np.clip((t - 2.9) * 30, 0, 299)), 1024, 1024, rad / 791., x, y); i = curva(i * 1.42, .92, .25) * np.float32([.75, .96, 1.1]); d = np.hypot(XX - x, YY - y)[..., None] / rad; return brillo(i, .55, 34, .55) * np.clip((1.27 - d) / .17, 0, 1) ** 1.5

# ── textos ──────────────────────────────────────────────────────────────────────────────────────────────
TF = lambda n, s: ImageFont.truetype(f'{A}/trabajo/f/{n}.ttf', s)
CREMA = (255, 247, 234)
@functools.lru_cache(256)
def linea(txt, fuente, tam, junta=0, celdas=False):
    """Una línea como máscara; en las cifras cada dígito ocupa lo mismo para que el contador no tiemble."""
    f = TF(fuente, tam); anc = [f.getlength(c) for c in txt]; d = max(f.getlength(c) for c in '0123456789')
    w = [d if celdas and c.isdigit() else a + junta for c, a in zip(txt, anc)]
    if not celdas and junta == 0: w = [f.getlength(txt)]
    i = Image.new('L', (int(sum(w)) + 80, int(tam * 1.5) + 40), 0); D = ImageDraw.Draw(i); x = 40
    if not celdas and junta == 0: D.text((40, 20), txt, 255, f)
    else:
        for c, a, q in zip(txt, anc, w): D.text((x + (q - a if celdas and c.isdigit() else 0) / 2, 20), c, 255, f); x += q
    return np.asarray(i)
def pinta(img, m, cx, y, op, difumina=0., e=1.):
    if op <= .003: return
    h, w = m.shape; M2 = np.float32([[e, 0, cx - e * w / 2], [0, e, y - 20 * e]]); y0, y1 = max(0, int(y - 70)), min(H, int(y + h * e + 70)); M2[1, 2] -= y0
    a = cv2.warpAffine(m, M2, (W, y1 - y0), flags=cv2.INTER_LINEAR).astype(np.float32) / 255
    if difumina > .3: a = cv2.GaussianBlur(a, (0, 0), difumina)
    s = cv2.GaussianBlur(a, (0, 0), 22)[..., None] * .55 * op; z = img[y0:y1]; z *= 1 - s; a = a[..., None] * op; z *= 1 - a; z += a * np.float32(CREMA[::-1]) / 255
def miles(n): return f'{int(n):,}'.replace(',', '.')
# (entra, sale, y, texto o función, fuente, tamaño, cifra)
C = [
 (.25, 3.0, 400, 'Este video dura', 'serif', 84, 0), (.55, 3.1, 490, '30 segundos.', 'serif', 150, 0),
 (5.1, 8.75, 372, 'El Sol ya convirtió en luz', 'serif', 66, 0), (5.35, 8.85, 440, lambda t: miles(t * 4.26e6 // 1000 * 1000), 'serif', 156, 1), (5.6, 8.75, 618, 'toneladas de sí mismo.', 'serif', 66, 0),
 (10.75, 13.45, 372, 'Tú ya viajaste', 'serif', 66, 0), (10.95, 13.5, 438, lambda t: miles(t * 29.78) + ' km', 'serif', 170, 1), (11.5, 13.45, 630, 'alrededor del Sol, sin moverte.', 'serif', 62, 0),
 (15.15, 17.85, 372, 'En el planeta brillaron', 'serif', 66, 0), (15.25, 17.9, 432, lambda t: miles(t * 44), 'serif', 200, 1), (15.45, 17.85, 650, 'rayos.', 'serif', 66, 0),
 (18.2, 21.2, 690, 'Tu corazón latió unas', 'serif', 60, 0), (18.3, 21.25, 735, lambda t: miles(t * 70 / 60 + 1e-6), 'serif', 250, 1), (18.6, 21.2, 1010, 'veces.', 'serif', 60, 0),
 (22.5, 25.75, 372, 'Y nacieron', 'serif', 70, 0), (22.7, 25.8, 432, lambda t: miles(t * 4.19), 'serif', 200, 1), (23.1, 25.75, 650, 'personas.', 'serif', 70, 0),
 (26.7, 29.4, 400, '30 segundos', 'serif', 120, 0), (27.15, 29.45, 530, 'parecían poco.', 'cursiva', 120, 0)]
FUENTE = [(5.9, 8.6, 'Imagen real · observatorio SDO de la NASA, 14 may 2024'), (11.6, 13.3, 'Fotos reales · satélite GOES-19 de la NOAA, 14 dic 2026'), (14.1, 15.98, 'Rayo real en cámara lenta · MrNousia, CC BY 3.0')]
def textos(i, t):
    for a, b, y, tx, f, tam, cif in C:
        if a <= t <= b:
            k = sale(t, a, a + .65); s = entra(t, b - .3, b, 2); pinta(i, linea(tx(t) if callable(tx) else tx, f, tam, 0, bool(cif)), CX, y + 26 * (1 - k) - 14 * s, k * (1 - s), 9 * (1 - k) + 7 * s)
    for a, b, tx in FUENTE:
        if a <= t <= b:
            m = linea(tx, 'sans', 30, .3); o = suave(t, a, a + .5) * (1 - suave(t, b - .4, b)); w = m.shape[1] - 80 + 56; y0, x0 = 1356, CX - w // 2
            d = np.hypot(np.clip(np.abs(XX[y0:y0 + 64, x0:x0 + w] - CX + .5) - w / 2 + 32, 0, None), YY[y0:y0 + 64, x0:x0 + w] - y0 - 31.5); i[y0:y0 + 64, x0:x0 + w] *= 1 - (np.clip(32 - d, 0, 1) * .66 * o)[..., None]; pinta(i, m, CX, 1369, .95 * o)
    op = suave(t, .35, .9) * (1 - suave(t, 29.5, 29.9))            # cuenta atrás
    if op > 0:
        n = 4; q = 120; g = Image.new('L', (q * n, q * n), 0); D = ImageDraw.Draw(g); D.ellipse([8 * n, 8 * n, (q - 8) * n, (q - 8) * n], outline=80, width=3 * n); D.arc([8 * n, 8 * n, (q - 8) * n, (q - 8) * n], -90 + 360 * t / 30, 270, 255, width=int(3.6 * n))
        f = TF('sans', 38 * n); D.text((q * n / 2, q * n / 2), str(max(0, 30 - int(t))), 255, f, 'mm'); m = np.asarray(g.resize((q, q), Image.LANCZOS)).astype(np.float32)[..., None] / 255 * op * .95
        z = i[228:228 + q, CX - q // 2:CX + q // 2]; z *= 1 - .45 * op * np.exp(-(np.hypot(*np.mgrid[-60:60, -60:60]) / 46) ** 4)[..., None]; z *= 1 - m; z += m * np.float32(CREMA[::-1]) / 255

def cuadro(n):
    t = n / FPS; rap = (3.5 < t < 5.0) or (13.2 < t < 14) or (21 < t < 21.75) or (9 < t < 10)
    i = sum(escena(min(t + j / 6 * .55 / FPS * 1.6, 29.99)) for j in range(6)) / 6 if rap else escena(t)
    i = np.clip(i, 0, None); i = i / (1 + np.clip(i - .86, 0, None) * .6); i *= (1 - .22 * (((XX - 540) / 760) ** 2 + ((YY - 960) / 1250) ** 2) / 1.2)[..., None]
    i = i.astype(np.float32).copy(); g = np.random.default_rng(n).normal(0, 1, (H // 2, W // 2)).astype(np.float32); g = cv2.resize(g, (W, H), interpolation=cv2.INTER_LINEAR)[..., None]
    i += g * .016 * (.35 + np.clip(i.mean(2, keepdims=True), 0, 1) ** .5); textos(i, t); return (np.clip(i, 0, 1) * 255 + .5).astype(np.uint8)
GLO = None
def medir_glorieta():
    """Centro y radio del anillo iluminado, fotograma a fotograma."""
    f = A + '/trabajo/glorieta.npy'
    if os.path.exists(f): return np.load(f)
    o = []
    for k in range(0, 150, 6):
        g = cv2.GaussianBlur(cv2.resize(glo(k), (640, 360)).max(2).astype(np.float32), (0, 0), 3); mej = (-1,)
        for cx in range(280, 372, 4):
            for cy in range(150, 232, 4):
                a = np.linspace(0, 2 * np.pi, 72, endpoint=False)
                for ra in range(60, 180, 4):
                    x, y = (cx + ra * np.cos(a)).astype(int), (cy + ra * np.sin(a)).astype(int); ok = (y >= 0) & (y < 360)
                    if ok.mean() < .8: continue
                    x2, y2 = (cx + ra * .68 * np.cos(a)).astype(int), (cy + ra * .68 * np.sin(a)).astype(int); v = np.percentile(g[y[ok], x[ok]], 30) - g[np.clip(y2, 0, 359), x2].mean()
                    if v > mej[0]: mej = (v, cx, cy, ra)
        o.append((k, mej[1] * 4, mej[2] * 4, mej[3] * 4)); print(o[-1], flush=True)
    o = np.array(o, float); p = [np.polyval(np.polyfit(o[:, 0], o[:, j], 2), np.arange(156)) for j in (1, 2, 3)]; o = np.stack(p, 1); np.save(f, o); return o
def interp(k, g): k = min(max(k, 0), len(g) - 1.001); a = int(k); return lerp(g[a], g[a + 1], k - a)
def preparar():
    global GLO
    GLO = (medir_glorieta(),)
def tramo(a):
    ini, fin, sal = a; preparar()
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-c:v', 'ffv1', '-level', '3', sal], stdin=subprocess.PIPE)
    for n in range(ini, fin):
        p.stdin.write(cuadro(n).tobytes())
        if (n - ini) % 30 == 29: print(f'  tramo {ini:3d}-{fin:3d}: {100 * (n - ini + 1) // (fin - ini):3d} %', flush=True)
    p.stdin.close(); return p.wait()
if __name__ == '__main__':
    if sys.argv[1] == 'foto':
        preparar(); ts = [float(x) for x in sys.argv[2].split(',')]; L = [cuadro(int(round(t * FPS))) for t in ts]; col = min(6, len(L)); an = int(sys.argv[4]) if len(sys.argv) > 4 else 330
        L = [cv2.resize(x, (an, an * 16 // 9), interpolation=cv2.INTER_AREA) for x in L]; L += [np.zeros_like(L[0])] * (-len(L) % col); cv2.imwrite(sys.argv[3], np.vstack([np.hstack(L[k:k + col]) for k in range(0, len(L), col)]), [1, 90])
    else:
        n = int(sys.argv[3]) if len(sys.argv) > 3 else 6; N = FPS * DUR; preparar(); T = A + '/trabajo/'; co = np.linspace(0, N, n * 2 + 1).astype(int); J = [(co[k], co[k + 1], f'{T}t{k:02d}.mkv') for k in range(n * 2)]
        solo = [int(x) for x in sys.argv[4].split(',')] if len(sys.argv) > 4 else range(len(J))      # rehacer solo algunos tramos
        with ProcessPoolExecutor(n) as e: assert not any(e.map(tramo, [J[k] for k in solo]))
        open(T + 'lista.txt', 'w').writelines(f"file '{j[2]}'\n" for j in J)
        subprocess.check_call(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', T + 'lista.txt', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-profile:v', 'high', '-level', '4.0', '-maxrate', '20M', '-bufsize', '24M', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709', '-movflags', '+faststart', sys.argv[2]]); print('listo', sys.argv[2])

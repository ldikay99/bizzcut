"""collage-fotos: fotos reales recortadas con tijera, pegadas sobre papel de color y movidas en stop-motion.

    from collage import *
    def cuadro(t):                                  # t en segundos; devuelve la hoja dibujada
        h = Hoja(1080, 1920).rayos('#1f4bff', '#3d69ff')
        h.pega('rec/mandarina.png', 540, 1200, 820, g=tiembla(t, 1)[2])
        return h.letras('¿QUÉ HAY?', 300, 190, t - .2)
    imagen(cuadro(1.5), 'salida/pieza.png')         # imagen fija
    video(cuadro, 5, 'salida/pieza.mp4')            # video listo para redes (sin sonido)
    video(cuadro, 5, 'salida/capa.mov')             # capa transparente para ponerla sobre CUALQUIER otro video o estilo

Para una capa transparente, crea la hoja sin color: Hoja(1080, 1920). Los recortes salen de recortar.py.
Python con OpenCV, NumPy y Pillow (el de ../reel-studio/.venv sirve). Guía: docs/estilos/collage-fotos.md
"""
import os, subprocess, time, cv2, numpy as np
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFont
AQUI = os.path.dirname(os.path.abspath(__file__)); cv2.setNumThreads(1)
LETRAS = ('slab', 'bowlby', 'titan', 'chango')
NEGRO, BLANCO = ('#141414', '#ffffff'), ('#ffffff', '#141414')                          # (papel, tinta)
AMARILLO, ROSA, NARANJA, AZUL = ('#ffd400', '#141414'), ('#ff4fa0', '#ffffff'), ('#ff6a00', '#ffffff'), ('#1f4bff', '#ffffff')
POSE = 1 / 15                                                                            # cada pose dura 2 fotogramas de 30

# ── ritmo ──
def sal(u): u = min(1., max(0., u)); return 1 - (1 - u) ** 3                             # llega frenando
def entra(u): u = min(1., max(0., u)); return u ** 3                                     # arranca despacio
def rebota(u): u = min(1., max(0., u)); return 1 + 2.4 * (u - 1) ** 3 + 1.4 * (u - 1) ** 2   # se pasa un poco y vuelve
def mezcla(a, b, u): return a + (b - a) * u
def tiembla(t, quien, f=1.):
    """(dx, dy, giro) de una pieza puesta a mano: cambia cada dos poses. «quien» es un número distinto por pieza."""
    r = np.random.default_rng([quien, int(max(0, t) / POSE / 2 + 1e-6)]); return r.normal(0, 1.3 * f), r.normal(0, 1.3 * f), r.normal(0, .45 * f)
def cae(t, desde=0.):
    """(escala, giro, altura de sombra) de algo que cae sobre la mesa: grande y torcido, se aplasta, se queda. None si aún no llega."""
    k = int((t - desde) / POSE + 1e-6); return None if t < desde else ((1.75, 22, 60), (.92, -5, 8), (1.03, 2, 12))[k] if k < 3 else (1, 0, 12)

# ── ayudas ──
def color(h): return np.float32([int(h[k:k + 2], 16) for k in (5, 3, 1)])
def circulo(n): return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(n) * 2 + 1,) * 2)
@lru_cache(128)
def lee(ruta):
    i = cv2.imread(ruta, -1)
    if i is None: raise FileNotFoundError(ruta)
    return i if i.ndim == 3 and i.shape[2] == 4 else np.dstack([i[..., :3], np.full(i.shape[:2], 255, np.uint8)])
@lru_cache(256)
def _mip(ruta, k): e = 1.25 ** k; return cv2.resize(lee(ruta), None, fx=e, fy=e, interpolation=cv2.INTER_AREA)
@lru_cache(512)
def ficha(letra, fuente, t, papel, tinta, s):
    """Una letra de revista en su trocito de papel mal cortado."""
    r = np.random.default_rng(s); f = ImageFont.truetype(f'{AQUI}/fuentes/{fuente}.ttf', t); b = f.getbbox(letra, anchor='ls'); p = int(t * .15); w, h = int(b[2] - b[0] + p * 2), int(t * 1.12); sube = max(0, int(-b[1] - h * .80)); h += sube
    i = Image.new('RGBA', (w + 24, h + 24)); d = ImageDraw.Draw(i); j = lambda: int(r.integers(0, max(3, int(t * .10)))); d.polygon([(j(), j()), (w + 20 - j(), j()), (w + 20 - j(), h + 20 - j()), (j(), h + 20 - j())], fill=papel); d.text((p - b[0] + 10, int((h - sube) * .86) + 8 + sube), letra, font=f, fill=tinta, anchor='ls'); return cv2.cvtColor(np.array(i), cv2.COLOR_RGBA2BGRA)
@lru_cache(64)
def fila(txt, t, colores, ancho, s=7):
    """Acomoda las fichas en una línea; si no caben en «ancho», achica la letra."""
    while True:
        r = np.random.default_rng(s); L = []
        for k, l in enumerate(txt):
            if l == ' ': L.append(None); continue
            pa, ti = colores[int(r.integers(len(colores)))] if k % 2 else colores[k // 2 % len(colores)]; L.append(ficha(l, LETRAS[int(r.integers(4))], t, pa, ti, s * 100 + k))
        w = sum(t * .5 if z is None else z.shape[1] * .9 for z in L)
        if w <= ancho: break
        t = int(t * ancho / w) - 1
    x, o = -w / 2, []
    for z in L:
        if z is None: x += t * .5; continue
        o.append((z, x + z.shape[1] * .45, float(r.normal(0, t * .05)), float(r.normal(0, 4)))); x += z.shape[1] * .9
    return o

@lru_cache(64)
def papelito(txt, t, papel='#ffffff', tinta='#141414'):
    """La tira con su texto, como recorte (BGRA)."""
    f = ImageFont.truetype(AQUI + '/fuentes/caveat-brush.ttf', t); w, h = int(f.getlength(txt) + t * 1.1), int(t * 1.55); i = Image.new('RGBA', (w, h)); d = ImageDraw.Draw(i); r = np.random.default_rng(len(txt)); n = max(4, w // 60); xs = np.linspace(3, w - 4, n); d.polygon([(a, 3 + r.uniform(0, t * .07)) for a in xs] + [(a, h - 4 - r.uniform(0, t * .07)) for a in xs[::-1]], fill=papel); d.text((w / 2, h * .49), txt, font=f, fill=tinta, anchor='mm'); return cv2.cvtColor(np.array(i), cv2.COLOR_RGBA2BGRA)

class Hoja:
    """La mesa. c es BGRA premultiplicado: sin color de fondo queda transparente. Todo método devuelve la hoja, para encadenar."""
    def __init__(s, w=1080, h=1920, fondo=None):
        s.w, s.h = w, h; s.c = np.zeros((h, w, 4), np.float32)
        if fondo: s.c[:] = (*color(fondo), 1)
    def _pon(s, z, col, m): q = m[..., None]; s.c[z] = s.c[z] * (1 - q) + np.concatenate([np.broadcast_to(col, (*m.shape, 3)), np.ones((*m.shape, 1), np.float32)], 2) * q; return s
    def _masc(s, p): m = np.zeros((s.h, s.w), np.uint8); cv2.fillPoly(m, [np.int32(np.round(np.float32(p) * 16))], 255, cv2.LINE_AA, 4); return m / np.float32(255)
    def poli(s, p, col):
        p = np.float32(p); x0, y0 = np.maximum(np.floor(p.min(0)).astype(int) - 2, 0); x1, y1 = np.minimum(np.ceil(p.max(0)).astype(int) + 3, (s.w, s.h))
        if x1 <= x0 or y1 <= y0: return s
        m = np.zeros((y1 - y0, x1 - x0), np.uint8); cv2.fillPoly(m, [np.int32(np.round((p - (x0, y0)) * 16))], 255, cv2.LINE_AA, 4); return s._pon(np.s_[y0:y1, x0:x1], color(col), m / np.float32(255))
    # fondos: un color saturado y su tono claro; uno distinto por escena
    def liso(s, a): s.c[:] = (*color(a), 1); return s
    def rayos(s, a, b, cx=None, cy=None, n=12, g=.2):
        s.liso(a); cx, cy, R = s.w / 2 if cx is None else cx, s.h * .62 if cy is None else cy, np.hypot(s.w, s.h) * 1.2
        for k in range(n): t = g + k * 2 * np.pi / n; d = np.pi / n; s.poli([(cx, cy), (cx + R * np.cos(t), cy + R * np.sin(t)), (cx + R * np.cos(t + d), cy + R * np.sin(t + d))], b)
        return s
    def franjas(s, a, b, an=135, corre=0):
        s.liso(a)
        for x in range(-an * 2, s.w + an * 2, an * 2): q = x + corre % (an * 2); s.poli([(q, -5), (q + an, -5), (q + an, s.h + 5), (q, s.h + 5)], b)
        return s
    def cuadros(s, a, b, l=216):
        s.liso(a); [s.poli([(x * l, y * l), (x * l + l, y * l), (x * l + l, y * l + l), (x * l, y * l + l)], b) for y in range(s.h // l + 1) for x in range(s.w // l + 1) if (x + y) % 2]; return s
    def ondas(s, a, b, cx=None, cy=None, paso=150, corre=0):
        s.liso(a); cx, cy = s.w / 2 if cx is None else cx, s.h * .55 if cy is None else cy; t = np.linspace(0, 2 * np.pi, 240); o = corre % 2
        for k in range(int(np.hypot(s.w, s.h) / paso) + 2, -1, -1): r = (k + o) * paso * (1 + .035 * np.sin(t * 9 + k)); s.poli(np.c_[cx + r * np.cos(t), cy + r * np.sin(t)], b if k % 2 else a)
        return s
    # piezas
    def pega(s, fr, x, y, an, g=0, papel=9, dist=16, sombra=.38, esp=False, ex=1., ey=1., ax=.5, ay=.5):
        """Recorte (ruta o BGRA) de ancho an, con orilla blanca y sombra. (ax, ay) es el punto del recorte que cae en (x, y). dist = qué tan alto flota."""
        if an < 6: return s
        ruta = fr if isinstance(fr, str) else None; i = lee(ruta) if ruta else fr; e = an / i.shape[1]
        if e < .8: i = _mip(ruta, int(np.ceil(np.log(e) / np.log(1.25)))) if ruta else cv2.resize(i, None, fx=e, fy=e, interpolation=cv2.INTER_AREA)
        h, w = i.shape[:2]; e = an / w; t = np.deg2rad(g); co, si = np.cos(t), np.sin(t); sx, sy = e * ex * (-1 if esp else 1), e * ey; M = np.array([[co * sx, si * sy], [-si * sx, co * sy]]); o = np.array([x, y]) - M @ (w * ax, h * ay); q = (M @ np.array([(0, w, w, 0), (0, 0, h, h)])).T + o; pad = int(papel + dist * 2.6 + 6)
        x0, y0 = np.maximum(np.floor(q.min(0)).astype(int) - pad, -pad); x1, y1 = np.minimum(np.ceil(q.max(0)).astype(int) + pad, (s.w + pad, s.h + pad)); a, b, u, v = max(0, y0), min(s.h, y1), max(0, x0), min(s.w, x1)
        if b - a < 2 or v - u < 2: return s
        n = (int(x1 - x0), int(y1 - y0)); al = i[..., 3].astype(np.float32) / 255; p = cv2.warpAffine(np.dstack([i[..., :3] * al[..., None], al]), np.column_stack([M, o - (x0, y0)]), n, flags=cv2.INTER_LINEAR); al = p[..., 3]; k = cv2.GaussianBlur(cv2.dilate(al, circulo(papel)), (0, 0), 1.1) if papel else al
        z = cv2.resize(k, (max(2, n[0] // 4), max(2, n[1] // 4)), interpolation=cv2.INTER_AREA); z = cv2.GaussianBlur(cv2.warpAffine(z, np.float32([[1, 0, dist * .15], [0, 1, dist * .25]]), z.shape[::-1]), (0, 0), max(.6, dist * .14)); z = cv2.resize(z, n, interpolation=cv2.INTER_LINEAR) * sombra; r, d = np.s_[a:b, u:v], np.s_[a - y0:b - y0, u - x0:v - x0]
        s._pon(r, np.float32([0, 0, 0]), z[d])
        if papel: s._pon(r, np.float32([240, 247, 250]), k[d])
        s.c[r] = s.c[r] * (1 - al[d][..., None]) + p[d]; return s
    def letras(s, txt, y, t=190, desde=99., colores=(NEGRO, BLANCO, AMARILLO, ROSA), ancho=None, x=None, paso=.05, s_=7):
        """Letras de revista que caen una a una. desde = segundos desde que empieza a caer la primera (sin dar nada: ya están puestas)."""
        for j, (z, dx, dy, g) in enumerate(fila(txt, t, tuple(colores), ancho or int(s.w * .90), s_)):
            q = cae(desde, j * paso)
            if q: e, gi, di = q; a, b, c = tiembla(desde, 200 + j + s_ * 50, .6); s.pega(z, (s.w / 2 if x is None else x) + dx + a, y + dy + b, int(z.shape[1] * e), g + gi * (-1) ** j + c, 0, max(9, di), .42)
        return s
    def tira(s, txt, x, y, t=64, g=-1.5, papel='#ffffff', tinta='#141414', dist=14):
        """Una frase entera, escrita a pincel en una tira de papel: para lo que debe leerse de corrido (la llamada a la acción)."""
        i = papelito(txt, t, papel, tinta); return s.pega(i, x, y, i.shape[1], g, 0, dist)
    def gotas(s, x, y, cols, t, n=44, s_=3, fuerza=(60, 190), cae=5.5):
        """Jugo, confeti o chispas de papel que saltan desde (x, y). t = segundos desde el golpe."""
        k = t / POSE
        if not 0 <= k <= 11: return s
        r = np.random.default_rng(s_)
        for j in range(n):
            a = r.uniform(0, 2 * np.pi); ve = r.uniform(*fuerza); z = r.uniform(10, 40) * min(1, .5 + k * .35) * np.clip((11 - k) / 3, 0, 1); d = 130 + ve * 5.2 * (1 - np.exp(-(k + .45) / 2.9))
            if z < 2: continue
            h = np.arctan2(np.sin(a) * ve * np.exp(-k / 2.9) + cae * 2 * k, np.cos(a) * ve * np.exp(-k / 2.9)); u = np.linspace(0, 2 * np.pi, 22); p = np.c_[z * 1.7 * np.cos(u) * (1 + .28 * np.cos(u)), z * .62 * np.sin(u)]; s.poli(p @ np.array([[np.cos(h), np.sin(h)], [-np.sin(h), np.cos(h)]]) + (x + d * np.cos(a), y + d * np.sin(a) + cae * k * k), cols[j % len(cols)])
        return s
    def trazo(s, p, col, g=12, u=1., t=0., curva=True):
        """Marcador a mano: flechas, subrayados, círculos. u va de 0 a 1 mientras se dibuja; tiembla con t."""
        if u <= 0: return s
        p = np.float32(p)
        if curva and len(p) > 2: q = np.linspace(0, 1, 22, endpoint=False)[:, None]; p = np.vstack([.5 * (2 * b + (c - a) * q + (2 * a - 5 * b + 4 * c - d) * q ** 2 + (3 * b - a - 3 * c + d) * q ** 3) for a, b, c, d in ((p[max(0, k - 1)], p[k], p[k + 1], p[min(len(p) - 1, k + 2)]) for k in range(len(p) - 1))] + [p[-1:]])
        else: p = np.vstack([np.linspace(a, b, max(2, int(np.hypot(*(b - a)) / 8))) for a, b in zip(p[:-1], p[1:])])
        L = len(p); r = np.random.default_rng([int(g), int(max(0, t) / POSE / 2)]); n = L // 14 + 2; q, l = np.linspace(0, 1, n), np.linspace(0, 1, L); p = p + np.stack([np.interp(l, q, r.normal(0, 3, n)) for _ in (0, 1)], 1); gr = g * (1 + .2 * np.interp(l, q, r.normal(0, 1, n))); p = p[:max(2, int(L * min(1, u)))]; m = np.zeros((s.h, s.w), np.uint8); z = np.int32(p * 8)
        for k in range(len(p) - 1): cv2.line(m, tuple(map(int, z[k])), tuple(map(int, z[k + 1])), 255, max(2, int(round(gr[k]))), cv2.LINE_AA, 3)
        return s._pon(np.s_[:, :], color(col), m / np.float32(255))
    def rasga(s, otra, y, s_=0):
        """Cambio de escena: la hoja «otra» sube desde abajo con el filo roto hasta la altura y."""
        r = np.random.default_rng(s_); x = np.arange(0, s.w + 1, 6); b = y + sum(np.interp(x, np.linspace(0, s.w, s.w // p + 2), r.normal(0, a, s.w // p + 2)) for p, a in ((120, 15), (34, 7), (9, 4)))
        for d, f in ((-16, None), (0, otra)):
            m = s._masc(np.vstack([np.c_[x, b + d], [(s.w + 5, s.h + 5), (-5, s.h + 5)]]))
            if f is None: s._pon(np.s_[:, :], np.float32([0, 0, 0]), np.clip(cv2.GaussianBlur(m, (0, 0), 14), 0, 1) * .35); s._pon(np.s_[:, :], np.float32([240, 247, 250]), m)
            else: s.c = s.c * (1 - m[..., None]) + f.c * m[..., None]
        return s
    def sacude(s, t, f=1.):
        """Golpe de cámara de tres poses; t = segundos desde el golpe."""
        k = int(t / POSE + 1e-6)
        if t < 0 or k > 2: return s
        x, y, e = ((9, -15, 1.030), (-6, 9, 1.018), (2, -3, 1.008))[k]; e = 1 + (e - 1) * f; s.c = cv2.warpAffine(s.c, np.float32([[e, 0, s.w / 2 * (1 - e) + x * f], [0, e, s.h / 2 * (1 - e) + y * f]]), (s.w, s.h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT); return s
    def final(s, k=0, grano=5):
        """BGR opaco (o BGRA si la hoja es transparente), con grano de impresión."""
        a = s.c[..., 3:]; b = np.where(a > 1e-3, s.c[..., :3] / np.maximum(a, 1e-3), 0); b = b + _grano(s.w, s.h, k % 4) * grano * (a > 0); b = np.clip(b + .5, 0, 255).astype(np.uint8); return b if a.min() > .999 else np.dstack([b, np.clip(a * 255 + .5, 0, 255).astype(np.uint8)])
@lru_cache(8)
def _grano(w, h, k): return cv2.GaussianBlur(np.random.default_rng(k).normal(0, 1, (h, w)).astype(np.float32), (0, 0), .8)[..., None]

# ── trucos con recortes ──
def mitades(fr, inclina=0, pulpa='#ffb52e', filo='#fff0c2'):
    """Parte un recorte en dos por el medio y le pinta la pulpa del corte. Devuelve (izquierda, derecha)."""
    i = lee(fr) if isinstance(fr, str) else fr; h, w = i.shape[:2]; y, x = np.mgrid[0:h, 0:w].astype(np.float32); t = np.deg2rad(inclina); lo = (x - w / 2) * np.sin(t) + (y - h / 2) * np.cos(t); q = (x - w / 2) * np.cos(t) - (y - h / 2) * np.sin(t) + np.sin(lo / 23) * 4 + np.sin(lo / 61) * 5; al = i[..., 3]; dt = cv2.distanceTransform((al > 127).astype(np.uint8), cv2.DIST_L2, 5); a = np.minimum(.062 * w, dt * .9); cuerpo = cv2.GaussianBlur((dt > w * .05).astype(np.float32), (0, 0), 8) > .12; o = []
    for s in (-1, 1): z = q * s; m = i.copy(); m[..., 3] = al * np.clip(z + .5, 0, 1); f = (z < a) & (al > 60) & cuerpo; m[f, :3] = color(pulpa); m[f & ((dt < w * .02) | (z > a - w * .008)), :3] = color(filo); o.append(m)
    return o
def mundo(fr, dentro, foto, zoom=1.15, dx=0., dy=0.):
    """Mete una foto dentro de un recorte abierto. «dentro» es la máscara del hueco (recortar.py --hueco la crea)."""
    i = (lee(fr) if isinstance(fr, str) else fr).copy(); d = cv2.imread(dentro, 0) if isinstance(dentro, str) else dentro; f = lee(foto)[..., :3] if isinstance(foto, str) else foto; y, x = np.where(d > 8); a, b, c, e = y.min(), y.max() + 1, x.min(), x.max() + 1; h, w = b - a, e - c; q = max(h / f.shape[0], w / f.shape[1]) * max(1, zoom); g = cv2.resize(f, None, fx=q, fy=q, interpolation=cv2.INTER_AREA if q < 1 else cv2.INTER_CUBIC); oy = int(np.clip((g.shape[0] - h) / 2 + dy * h, 0, g.shape[0] - h)); ox = int(np.clip((g.shape[1] - w) / 2 + dx * w, 0, g.shape[1] - w))
    s = np.clip((cv2.GaussianBlur(d, (0, 0), w * .035).astype(np.float32) / 255 - .5) * 2, 0, 1); s = np.roll(s, (int(w * .014),) * 2, (0, 1))[a:b, c:e, None]; m = d[a:b, c:e, None] / np.float32(255); r = i[a:b, c:e, :3]; i[a:b, c:e, :3] = np.clip(r * (1 - m) + g[oy:oy + h, ox:ox + w] * (.36 + .64 * s) * m, 0, 255); return i

# ── salida ──
def imagen(h, ruta): os.makedirs(os.path.dirname(os.path.abspath(ruta)), exist_ok=True); i = h.final(); cv2.imwrite(ruta, i, [cv2.IMWRITE_JPEG_QUALITY, 94]); print('listo:', ruta)
def _pose(a): f, t, k = a; return f(t).final(k).tobytes()
BT = 'setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709'
def video(cuadro, dur, ruta, golpes=(), procesos=4):
    """Dibuja 15 poses por segundo y arma el video a 30. golpes = segundos donde una pose nueva DEBE empezar justo ahí (cortes, impactos).
    .mp4: H.264 4.0 BT.709. .mov: ProRes 4444 con transparencia, para ponerlo encima de otro video. Necesita if __name__ == '__main__'."""
    from concurrent.futures import ProcessPoolExecutor
    n = round(dur * 30); m = sorted({0, n} | {round(g * 30) for g in golpes if 0 < g < dur}); P = []
    for a, b in zip(m, m[1:]): q = list(range(a, b, 2)); q = q[:-1] if len(q) > 1 and b - q[-1] == 1 else q; P += [(x, y - x) for x, y in zip(q, q[1:] + [b])]
    h = cuadro(0); alfa = ruta.endswith('.mov'); pix = 'bgra' if alfa else 'bgr24'; os.makedirs(os.path.dirname(os.path.abspath(ruta)), exist_ok=True)
    if not alfa and h.c[..., 3].min() < .999: raise ValueError('La hoja es transparente: pon un fondo o guarda en .mov')
    sal_ = ['-vf', f'scale=in_range=full:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format={"yuva444p10le" if alfa else "yuv420p"},setsar=1,{BT}'] + (['-c:v', 'prores_ks', '-profile:v', '4444', '-alpha_bits', '16'] if alfa else ['-c:v', 'libx264', '-profile:v', 'high', '-level:v', '4.0', '-preset', 'slow', '-crf', '17', '-maxrate', '20M', '-bufsize', '20M', '-g', '60', '-movflags', '+faststart']) + ['-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709']
    ff = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', pix, '-s', f'{h.w}x{h.h}', '-r', '30', '-i', '-', *sal_, '-threads', '4', ruta], stdin=subprocess.PIPE); t0 = time.time()
    with ProcessPoolExecutor(procesos) as e:
        for j, b in enumerate(e.map(_pose, [(cuadro, f / 30, k) for k, (f, _) in enumerate(P)])):
            if alfa and len(b) == h.w * h.h * 3: b = np.dstack([np.frombuffer(b, np.uint8).reshape(h.h, h.w, 3), np.full((h.h, h.w), 255, np.uint8)]).tobytes()
            ff.stdin.write(b * P[j][1])
            if j % 10 == 9 or j + 1 == len(P): s = time.time() - t0; print(f'pose {j + 1}/{len(P)}  {100 * (j + 1) // len(P)} %  faltan {s / (j + 1) * (len(P) - j - 1):.0f} s', flush=True)
    ff.stdin.close()
    if ff.wait(): raise RuntimeError('ffmpeg falló')
    print('listo:', ruta)

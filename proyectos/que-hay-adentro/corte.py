"""«Lo bueno está adentro»: las frutas, ahora con un mensaje. La fruta es tu video sin editar; cada corte es algo que hace BizzCut.
17,8 s, 38 pulsos a 128. Usa las escenas de animacion.py (no la cambia) y les pone botón de play, textos y un cierre nuevo.

  corte.py              dibuja todo y arma trabajo/imagen_corte.mp4
  corte.py 3,8.9,32     solo esos pulsos, en trabajo/hc/
El sonido y las entregas: musica_corte.py video"""
import sys, os, time, subprocess, cv2, numpy as np
from functools import lru_cache
A = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, A + '/../../kit/estilos/collage-fotos')
import animacion as M, collage as K
from animacion import F, FP, W, H, desde, sal, entra, reb, mz, tiembla, pega, caen, linea, sacude, BN, AM, RS, NA
FINAL = 38; NF = 534; P = A + '/trabajo/pc/'
BA = (('#ffffff', '#141414'), ('#141414', '#ffffff')); MEN = ('#12b39c', '#ffffff')

# ── toda fruta entera lleva un botón de play de papel: es un video. El cuchillo lo parte con ella ──
JUEGA = {'mandarina': (.50, .66, .36), 'sandia_ent': (.5, .5, .40), 'aguacate_entero': (.5, .5, .36), 'limon_entero': (.5, .5, .32), 'kiwi_ent': (.5, .5, .46), 'coco_gris': (.5, .5, .38)}
_Z = M.Z
@lru_cache(None)
def Z(n):
    i = _Z(n)
    if n not in JUEGA: return i
    i = i.copy(); h, w = i.shape[:2]; fx, fy, d = JUEGA[n]; x, y, r = w * fx, h * fy, w * d / 2; t = np.linspace(0, 2 * np.pi, 26, endpoint=False); q = r * (1 + np.random.default_rng(5).normal(0, .016, 26)); disco = np.c_[x + q * np.cos(t), y + q * np.sin(t)]; tri = np.array([(x - r * .30, y - r * .46), (x + r * .52, y + r * .02), (x - r * .28, y + r * .48)])
    def masc(p, dy=0.): m = np.zeros((h, w), np.uint8); cv2.fillPoly(m, [np.int32((p + (dy * .5, dy)) * 16)], 255, cv2.LINE_AA, 4); return m.astype(np.float32) / 255
    c = i[..., :3].astype(np.float32); c *= 1 - cv2.GaussianBlur(masc(disco, r * .10), (0, 0), r * .07)[..., None] * .5
    for p, co in ((disco, '#fbf8f1' if n != 'coco_gris' else '#e8e3d8'), (tri, '#ff2d3d' if n != 'coco_gris' else '#5a544a')): m = masc(p)[..., None]; c = c * (1 - m) + np.float32(M.hexa(co)) * m
    i[..., :3] = np.clip(c, 0, 255); return i
M.Z = Z

# ── textos ──
def titulo(c, b, k, sube=None): caen(c, linea('TU VIDEO', 345, 190, BN + (AM, RS)), b, .06, .085, k, sube); return caen(c, linea('SIN EDITAR', 530, 190, BN + (NA, AM)), b, .70, .085, k, sube, 20)
M.titulo = titulo
def con(escena, *textos):
    """La misma escena con sus letras encima: (texto, y, tamaño, colores, pulso, paso)."""
    def f(b, k):
        c = escena(b, k)
        for j, (tx, y, t, co, b0, pa) in enumerate(textos): caen(c, linea(tx, y, t, co, 990), b, b0, pa, k, None, 300 + 40 * j + int(b0))
        return c
    return f
naranja = M.naranja = con(M.naranja, ('LO BUENO', 355, 190, BN + (AM,), 4.95, .05), ('ESTÁ ADENTRO', 530, 190, BN + (NA,), 5.40, .05))
def gana(escena, a, z, co, b0): return con(escena, (a, 335, 165, BN, b0, .05), (z, 515, 215, co, b0 + .17, .05))       # «SIN» arriba, la palabra que importa abajo y enorme
sandia = gana(M.sandia, 'SIN', 'SILENCIOS', (BN[0], RS, BN[1]), 8.25); aguacate = gana(M.aguacate, 'SIN', 'ERRORES', (AM, BN[0], BN[1]), 11.25); limon = gana(M.limon, 'CON', 'SUBTÍTULOS', (BN[1], AM, RS), 14.25); kiwi = M.kiwi = gana(M.kiwi, 'CON', 'EFECTOS', (BN[0], MEN, BN[1]), 17.25)
M.ESC = tuple((*e[:3], s, *e[4:]) for e, s in zip(M.ESC, (sandia, aguacate, limon, kiwi)))
_caen = M.caen
def caen_feo(c, L, b, t0, paso, k, sube=None, q0=0, ola=None):
    if q0 != 60: return _caen(c, L, b, t0, paso, k, sube, q0, ola)
    _caen(c, linea('¿Y EL QUE', 345, 170, M.GR, 900), b, 20.60, .05, k, None, 60); _caen(c, linea('NUNCA SUBISTE?', 515, 170, M.GR, 990), b, 21.0, .045, k, None, 75)
    u = (b - 21.75) * FP / 2
    if u >= 0: e, g, d = ((1.5, 9, 50), (.95, -3, 8), (1.02, 1, 12))[int(u)] if u < 3 else (1, 0, 12); i = K.papelito('guardado en borradores', 62, '#f6f1e6', '#4a453d'); pega(c, i, 540, 1600, int(i.shape[1] * e), -2 + g, 0, dist=d)
    return c
M.caen = caen_feo
mejor = M.mejor = con(M.mejor, ('LO BUENO', 365, 190, BN + (AM,), 24.85, .045), ('YA LO GRABASTE', 540, 190, BN + (RS,), 25.25, .045))

# ── el cierre: una línea de tiempo de verdad, se corta el silencio y los clips se juntan ──
Y = 945; C1, C2 = 29, 30; X1, X2 = 405, 675
@lru_cache(None)
def clip(n, an, al, col):
    i = np.zeros((al, an, 4), np.uint8); i[..., 3] = 255; i[..., :3] = M.hexa(col); m = 13
    if n:
        f = cv2.imread(f'{A}/trabajo/cuadros/{n}.png')[470:1600]; e = max((an - 2 * m) / f.shape[1], (al - 2 * m) / f.shape[0]); f = cv2.resize(f, None, fx=e, fy=e, interpolation=cv2.INTER_AREA); y, x = (f.shape[0] - al + 2 * m) // 2, (f.shape[1] - an + 2 * m) // 2; i[m:-m, m:-m, :3] = f[y:y + al - 2 * m, x:x + an - 2 * m]; return i
    r = np.random.default_rng(1); co = (*M.hexa('#8d867a'), 255); i[al * 6 // 10 - 3:al * 6 // 10 + 3, 26:-26, :3] = co[:3]
    for x, h in zip(range(32, an - 25, 17), r.uniform(4, 15, 40)): cv2.line(i, (x, al * 6 // 10 - int(h)), (x, al * 6 // 10 + int(h)), co, 5)
    q = K.Image.fromarray(i); K.ImageDraw.Draw(q).text((an / 2, al * .36), 'silencio', font=K.ImageFont.truetype(K.AQUI + '/fuentes/caveat-brush.ttf', 68), fill=(*M.hexa('#5d574c'), 255), anchor='mm'); return np.array(q)
def cierre(b, k):
    c = M.rayos(M.liso('#7a2cff'), '#9a5cff', 540, Y, 14, .2 + .02 * b); v = max(0, b - C2); u = sal((v - .22) / .5); ent = reb((b - 28.1) / .5); z = 30.95
    lat = M.late(b) if b > 31.9 else 1
    for j, (n, x, col, s) in enumerate((('04', 202, '#25d0b6', 1), ('05', 878, '#ff2f87', -1))): dx, dy, dg = tiembla(400 + j, k // 2); pega(c, clip(n, 400, 450, col), x + s * 136 * u + dx - s * 700 * (1 - ent), Y + dy, int(400 * lat), (-2, 2)[j] * (1 - u) + dg, 9, dist=20)
    if v < 1.6: w = max(0, v - .06) / 1.5; dx, dy, dg = tiembla(402, k // 2); pega(c, clip(None, 270, 450, '#cfc7b8'), 540 + dx + 80 * w, Y + dy + (1900 * w * w - 260 * w) - 900 * (1 - ent), 270, dg - 58 * w, 9, dist=18 + 44 * min(1, w))
    for g, x in ((C1, X1), (C2, X2)):
        t = desde(b, g); M.gotas(c, x, Y, ('#cfc7b8', '#ffffff', '#8d867a'), 24, t, int(x), v=(30, 115), q=(8, 30)); M.tajo(c, (x, Y), -90, t)
        if b < g and g - b < .62: q = sal((.62 - g + b) / .3); M.cuchillo(c, (x, mz(-200, Y - 330, q) - 60 * entra((b - g + .2) / .2)), -90 + 4 * (1 - q), 900, k)
        elif 0 <= t < 5: M.cuchillo(c, (x, Y + 330 - (0, 0, 90, 620, 1500)[int(t)]), -90 + (0, 2, -2, 3, 0)[int(t)], 900, k)
    caen(c, linea('BIZZCUT', 385, 240, (AM, BN[0], RS, BN[1]), 900, 4), b, 30.55, .06, k, None, 500); caen(c, linea('CORTA EL RESTO', 592, 190, BN + (AM,), 990), b, 30.98, .045, k, None, 520)
    for tx, t, y, g, pa, b0 in (('Comenta CORTE y te envío el link', 74, 1290, -1.6, '#ffd400', 31.9), ('tu editor de video con IA: tú solo se lo pides', 47, 1415, .9, '#ffffff', 32.4)):
        q = (b - b0) * FP / 2
        if q >= 0: e, gi, d = ((1.45, 7, 60), (.95, -2, 8), (1.02, .8, 14))[int(q)] if q < 3 else (1 + (.022 if y < 1300 and b > 33 and (b % 1) * FP / 2 < 1 else 0), 0, 14); i = K.papelito(tx, t, pa); dx, dy, dg = tiembla(410 + t, k // 2, .5); pega(c, i, 500 + dx, y + dy, int(i.shape[1] * e), g + gi + dg * .5, 0, dist=d)
    return sacude(sacude(c, desde(b, C1), .7), desde(b, C2), 1.)
def inicio(b):
    """El primer fotograma, para cerrar el bucle."""
    c = M.rayos(M.liso('#1f4bff'), '#3d69ff', 540, 1250, 12, .2 + .018 * (b - FINAL)); return pega(c, 'mandarina', 500, 1290 + 208, 900, -4, 12, dist=26, ay=1.)
def cuadro(f, k):
    b = (f + .5) / FP
    if f < F(28): return M.cuadro(f, k)
    m = (f - F(28)) / 2
    if m < 3: return M.t_tiras(mejor(b, k), cierre(b, k), m)
    n = (f - F(37.45)) / 2
    return cierre(b, k) if n < 0 else M.t_rasga(cierre(b, k), inicio(b), n) if n < 2 else inicio(b)

# ── poses y video ──
MARCAS = [x for x in M.MARCAS if x < 28] + [28, C1, C2, 30.55, 31.9, 32.4, 37.45]
def poses():
    o = []; m = sorted({F(x) for x in MARCAS} | {NF})
    for a, b in zip(m, m[1:]): s = list(range(a, b, 2)); s = s[:-1] if len(s) > 1 and b - s[-1] == 1 else s; o += [(x, y - x) for x, y in zip(s, s[1:] + [b])]
    return o
def dibuja(a): k, (f, _), d = a; cv2.imwrite(f'{d}{k:03d}.png', np.clip(cuadro(f, k) + M.grano(k % 4), 0, 255).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 1]); return k
if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    Q = poses(); d = P; T = [(k, q, P) for k, q in enumerate(Q)]
    if len(sys.argv) > 1:
        d = A + '/trabajo/hc/'; q = set()
        for x in sys.argv[1].split(','): q |= {k for k, (f, n) in enumerate(Q) if f <= F(float(x)) < f + n}
        T = [(k, Q[k], d) for k in sorted(q)]; print('poses', ' '.join(f'{k:03d}={Q[k][0] / FP:.2f}' for k in sorted(q)))
    os.makedirs(d, exist_ok=True); t0 = time.time()
    with ProcessPoolExecutor(4) as e:
        for j, _ in enumerate(e.map(dibuja, T)):
            if j % 10 == 9 or j + 1 == len(T): s = time.time() - t0; print(f'pose {j + 1}/{len(T)}  {100 * (j + 1) // len(T)} %  faltan {s / (j + 1) * (len(T) - j - 1):.0f} s', flush=True)
    if len(sys.argv) == 1:
        assert sum(n for _, n in Q) == NF; l = A + '/trabajo/lista_corte.txt'; open(l, 'w').write(''.join(f"file '{P}{k:03d}.png'\n" * n for k, (_, n) in enumerate(Q)))
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-r', '30', '-f', 'concat', '-safe', '0', '-i', l, '-vf', f'scale=in_range=full:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv420p,setsar=1,{K.BT}', '-r', '30', '-frames:v', str(NF), '-c:v', 'libx264', '-profile:v', 'high', '-level:v', '4.0', '-preset', 'slow', '-crf', '17', '-maxrate', '20M', '-bufsize', '20M', '-g', '60', '-threads', '4', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', A + '/trabajo/imagen_corte.mp4'], check=True); print('listo: trabajo/imagen_corte.mp4')

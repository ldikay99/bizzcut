"""Un objeto: .venv/bin/python probar.py objeto salida.png [ancho alto muestras] [solo]   (solo = PNG con fondo transparente)"""
import sys, time, os, tempfile
from r3d import *
from objetos.consola import consola
from objetos.estudio_grabacion import *
tmp = tempfile.mkdtemp()
V = {  # fondo, objeto, giro, altura, cámara
 'consola': ('#FFCC00', lambda: consola(tmp), (14, -7, 24), .5, dict(mira=(0, 0, 1), dist=33, elev=52, lente=80)),
 'microfono': ('#FF4A12', lambda: microfono(acento='#FFC800'), (0, 0, 24), 0, dict(mira=(0, 0, 4.35), dist=28, elev=14, lente=80)),
 'camara': ('#5B2BFF', lambda: camara_cine(), (0, 0, 24), 0, dict(mira=(0, 0, 4.4), dist=29, elev=16, lente=80)),
 'claqueta': ('#FFCC00', lambda: claqueta(tmp), (64, 0, 18), 0, dict(mira=(0, 0, 4.6), dist=36, elev=16, lente=80)),
 'play': ('#1FB8FF', lambda: play(), (58, 0, 24), 0, dict(mira=(0, 0, 3), dist=27, elev=20, lente=80)),
 'tijeras': ('#FF3D7F', lambda: tijeras(), (16, -8, 32), .8, dict(mira=(0, 0, 1), dist=33, elev=56, lente=80)),
 'audifonos': ('#00B894', lambda: audifonos(), (-12, 0, 34), .4, dict(mira=(0, 0, 3.9), dist=29, elev=14, lente=80)),
 'celular': ('#FF3D7F', lambda: celular(tmp), (62, 0, 24), .3, dict(mira=(0, 0, 4.7), dist=34, elev=16, lente=80)),
}
solo = sys.argv[-1] == 'solo'; A = [x for x in sys.argv[1:] if x != 'solo']
n, sal = A[:2]; w, h, m = map(int, A[2:5] if len(A) > 4 else (480, 600, 24))
t = time.time(); c, f, rot, z, cam = V[n]
if solo: c = '#e9e9ec'   # estudio neutro: el objeto suelto no queda teñido
nueva(); tamano(w, h); fondo(c); estudio(c, mira=cam['mira']); g = f(); g.rotation_euler = [math.radians(a) for a in rot]; asentar(g, z); camara(**cam)
if n == 'tijeras': destello((0, 1, 2), (-.14, -.27, 1), (7, 5), 900, 15, (-2, 2, 0))
sacar(sal, w, h, m, solo=solo); print(n, round(time.time() - t), 's')
if solo:
    from PIL import Image
    im = Image.open(sal); bb = im.split()[3].point(lambda v: 255 if v > 3 else 0).getbbox(); im.crop((max(bb[0] - 30, 0), max(bb[1] - 30, 0), min(bb[2] + 30, im.width), min(bb[3] + 30, im.height))).save(sal)

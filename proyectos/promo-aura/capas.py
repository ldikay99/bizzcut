"""Fondos limpios de las imágenes reales de Aura, para animar sus elementos encima.

Las imágenes de `img/original/` son las del README de Aura (hechas con su interfaz real). Cada escena muestra
primero el fondo sin los elementos y después los va revelando con recortes de la MISMA imagen, en su mismo sitio
(clip-path en el HTML). Aquí solo se fabrica el fondo vacío:
  - habla y permiso: el cielo se ajusta con un polinomio suave y reemplaza solo la zona de los elementos;
  - senala: dentro de la ventana todo es blanco (#fff); donde el número 1 cruza el borde, el cielo se interpola
    y el borde de la ventana se copia de más arriba.
Uso (desde la raíz del repo): python3 proyectos/promo-aura/capas.py
"""
import pathlib

import numpy as np
from PIL import Image

AQUI = pathlib.Path(__file__).parent
ORIG, DEST = AQUI / "img" / "original", AQUI / "img"


def cielo(a, fuera, grado=6):
    """Ajusta el degradado del fondo con los píxeles de `fuera` (True = fondo) y lo devuelve entero."""
    h, w, _ = a.shape
    ys, xs = np.nonzero(fuera)
    paso = max(1, len(xs) // 80000)
    xs, ys = xs[::paso], ys[::paso]

    def base(x, y):
        x = x / w * 2 - 1
        y = y / h * 2 - 1
        return np.stack([x ** i * y ** j for i in range(grado + 1) for j in range(grado + 1 - i)], -1)

    A = base(xs.astype(float), ys.astype(float))
    gy, gx = np.mgrid[0:h, 0:w]
    G = base(gx.ravel().astype(float), gy.ravel().astype(float))
    out = np.zeros(a.shape, float)
    for c in range(3):
        coef, *_ = np.linalg.lstsq(A, a[ys, xs, c].astype(float), rcond=None)
        out[..., c] = (G @ coef).reshape(h, w)
    return out


def suave(m, r):
    """Borde suave de una máscara 0..1 (desenfoque de caja separable, r px)."""
    k = np.ones(2 * r + 1) / (2 * r + 1)
    m = np.apply_along_axis(lambda v: np.convolve(v, k, "same"), 0, m)
    return np.apply_along_axis(lambda v: np.convolve(v, k, "same"), 1, m)


def vaciar_cielo(nombre, cajas):
    a = np.asarray(Image.open(ORIG / f"{nombre}.png").convert("RGB")).astype(float)
    tapa = np.zeros(a.shape[:2])
    for x0, y0, x1, y1 in cajas:
        tapa[y0:y1, x0:x1] = 1
    bg = cielo(a, tapa == 0)
    resto = np.abs(a - bg).max(-1)[tapa == 0]
    print(f"{nombre}: error del cielo fuera de los elementos p99={np.percentile(resto, 99):.2f} niveles")
    m = np.clip(suave(tapa, 10) * 1.6, 0, 1)[..., None]
    m = np.maximum(m, tapa[..., None])
    out = a * (1 - m) + bg * m
    Image.fromarray(np.clip(out + 0.5, 0, 255).astype(np.uint8)).save(DEST / f"{nombre}_fondo.png")


# habla: la onda (133-1071 × 73-142) y las burbujas, la gota y «Hecho» (357-902 × 226-558), con margen
vaciar_cielo("habla", [(110, 55, 1095, 162), (335, 205, 925, 580)])
# permiso: la tarjeta «¿Lo hago?» (206-984 × 59-434) y la gota y la cuenta atrás (339-1112 × 521-680)
vaciar_cielo("permiso", [(185, 40, 1005, 455), (318, 500, 1135, 700)])

# senala: etiquetas y anillo sobre blanco; el número 1 sobre el borde de la ventana
a = np.asarray(Image.open(ORIG / "senala.png").convert("RGB")).copy()
boton = a[521:591, 798:1003].copy()
for x0, y0, x1, y1 in [(450, 434, 754, 524), (494, 514, 754, 612), (748, 472, 1052, 642)]:
    a[y0:y1, x0:x1] = 255
# el botón mide 800-999 × 524-587; fuera de su rectángulo redondeado (radio 14) el brillo del anillo se colaba
yy, xx = np.mgrid[521:591, 798:1003]
dx = np.maximum(np.maximum(800 + 14 - xx, xx - (999 - 14)), 0)
dy = np.maximum(np.maximum(524 + 14 - yy, yy - (587 - 14)), 0)
fuera_boton = (xx < 800) | (xx > 999) | (yy < 524) | (yy > 587) | (dx * dx + dy * dy > 15 * 15)
boton[fuera_boton] = 255
a[521:591, 798:1003] = boton
# el número 1: fuera de la ventana, el cielo se interpola entre la fila de arriba y la de abajo;
# el borde de la ventana (x 138-147) se copia de más arriba y dentro de la ventana es blanco
y0, y1 = 332, 440
arr, aba = a[y0 - 1, 100:138].astype(float), a[y1, 100:138].astype(float)
for y in range(y0, y1):
    u = (y - y0 + 1) / (y1 - y0 + 1)
    a[y, 100:138] = (arr * (1 - u) + aba * u + 0.5).astype(np.uint8)
a[y0:y1, 138:147] = a[y0 - 110:y1 - 110, 138:147]
a[y0:y1, 147:198] = 255
Image.fromarray(a).save(DEST / "senala_fondo.png")
print("senala: listo")

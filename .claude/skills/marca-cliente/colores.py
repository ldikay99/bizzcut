#!/usr/bin/env python3
"""Colores dominantes de un logo, medidos. Uso: python colores.py logo.png [cuantos]
Ignora lo transparente, lo casi blanco y lo casi negro, y junta los tonos parecidos."""
import sys
from PIL import Image

def principal(ruta, cuantos=5):
    im = Image.open(ruta).convert("RGBA")
    im.thumbnail((240, 240))
    cuenta = {}
    datos = im.tobytes()
    for i in range(0, len(datos), 4):
        r, g, b, a = datos[i:i + 4]
        if a < 128:
            continue
        if min(r, g, b) > 238 or max(r, g, b) < 22:      # blanco y negro no cuentan como color de marca
            continue
        clave = (r // 16, g // 16, b // 16)               # junta tonos vecinos
        s = cuenta.setdefault(clave, [0, 0, 0, 0])
        s[0] += r; s[1] += g; s[2] += b; s[3] += 1
    total = sum(s[3] for s in cuenta.values())
    if not total:
        print("El logo solo tiene blanco, negro o transparencia: los colores hay que preguntarlos.")
        return
    grupos = sorted(cuenta.values(), key=lambda s: -s[3])
    salida = []
    for s in grupos:                                       # une grupos a menos de 40 de distancia
        c = (s[0] / s[3], s[1] / s[3], s[2] / s[3])
        for o in salida:
            if sum((a - b) ** 2 for a, b in zip(c, o[0])) ** 0.5 < 40:
                o[1] += s[3]
                break
        else:
            salida.append([c, s[3]])
    for c, n in sorted(salida, key=lambda o: -o[1])[:cuantos]:
        if n / total < 0.02:
            break
        r, g, b = (round(v) for v in c)
        luz = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
        print(f"#{r:02x}{g:02x}{b:02x}  {100 * n / total:5.1f} %   texto encima: {'negro' if luz > 0.55 else 'blanco'}")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    principal(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 5)

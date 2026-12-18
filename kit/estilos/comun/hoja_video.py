#!/usr/bin/env python3
"""Pasa un video a hojas de cuadros (sprites) para meterlo en una composición HTML + GSAP como video de verdad.

El motor (render.js) decodifica todas las <img> al cargar; un <video> no se puede buscar cuadro a cuadro sin saltos.
Las hojas sí: cada cuadro es un trozo de una imagen ya decodificada, así que el video avanza exacto con la línea de tiempo.

  hoja_video.py video.mp4 carpeta/nombre --ancho 480 [--fps 30] [--desde 0 --dur 15.6] [--recorte x:y:w:h]
                [--croma 0x65DC08 [--tolerancia 0.16 --suave 0.06]] [--gris] [--calidad 82] [--por-hoja 56]

  --croma   quita una pantalla verde/azul (color del fondo, mídelo en un cuadro); sale WebP con transparencia
  --ia      quita el fondo de cualquier toma con IA (Robust Video Matting del motor, bizzcut/motor); más lento.
            Córrelo con motor/.venv/bin/python. Sirve para el TEXTO DETRÁS DE LA PERSONA con video:
            hoja normal de la toma abajo, títulos en medio, hoja --ia de la misma toma encima.
  --gris    blanco y negro (la toma cruda del panel BEFORE, por ejemplo)

Escribe nombre_0.webp, nombre_1.webp, ... y nombre.js (window.HOJAS[nombre] = {w, h, fps, cols, filas, n, hojas}).
En la página: <script src="carpeta/nombre.js"></script>, <script src=".../hoja_video.js"></script> y HV.video(...).
"""
import argparse, json, math, os, subprocess, sys, tempfile
from PIL import Image


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('video'); ap.add_argument('salida')
    ap.add_argument('--ancho', type=int, default=480); ap.add_argument('--fps', type=float, default=30)
    ap.add_argument('--desde', type=float, default=0); ap.add_argument('--dur', type=float)
    ap.add_argument('--recorte'); ap.add_argument('--croma'); ap.add_argument('--tolerancia', type=float, default=0.16)
    ap.add_argument('--suave', type=float, default=0.06); ap.add_argument('--ia', action='store_true')
    ap.add_argument('--gris', action='store_true'); ap.add_argument('--calidad', type=int, default=82)
    ap.add_argument('--por-hoja', type=int, default=56)
    a = ap.parse_args()

    alfa = bool(a.croma or a.ia)
    vf = []
    if a.recorte: vf.append('crop=' + a.recorte)
    vf.append(f'fps={a.fps}')
    if a.croma:
        vf += ['format=rgba', f'chromakey={a.croma}:{a.tolerancia}:{a.suave}', 'despill=type=green:mix=0.6:expand=0.2']
    vf.append(f'scale={a.ancho}:-2:flags=lanczos')
    if a.gris: vf.append('hue=s=0')
    vf.append('format=rgba' if alfa else 'format=rgb24')
    tmp = tempfile.mkdtemp(prefix='hoja_')
    cmd = ['ffmpeg', '-v', 'error', '-y', '-ss', str(a.desde)] + (['-t', str(a.dur)] if a.dur else []) + \
          ['-i', a.video, '-vf', ','.join(vf), os.path.join(tmp, '%05d.png')]
    subprocess.run(cmd, check=True)
    cuadros = sorted(os.listdir(tmp))
    if not cuadros: sys.exit('ffmpeg no sacó cuadros')
    if a.ia: matting(tmp, cuadros)

    w, h = Image.open(os.path.join(tmp, cuadros[0])).size
    n = len(cuadros); por = min(a.por_hoja, n)
    cols = max(1, min(por, int(math.sqrt(por * h / w) + .999)))
    filas = math.ceil(por / cols)
    base = os.path.basename(a.salida); carp = os.path.dirname(a.salida) or '.'
    os.makedirs(carp, exist_ok=True)
    hojas = []
    for k in range(0, n, por):
        hoja = Image.new('RGBA' if alfa else 'RGB', (cols * w, filas * h), (0, 0, 0, 0) if alfa else (0, 0, 0))
        for j, f in enumerate(cuadros[k:k + por]):
            hoja.paste(Image.open(os.path.join(tmp, f)), ((j % cols) * w, (j // cols) * h))
        nombre = f'{base}_{len(hojas)}.webp'
        hoja.save(os.path.join(carp, nombre), quality=a.calidad, method=4, alpha_quality=90)
        hojas.append(nombre)
    meta = dict(w=w, h=h, fps=a.fps, cols=cols, filas=filas, por=por, n=n, hojas=hojas)
    open(os.path.join(carp, base + '.js'), 'w').write(
        f'(window.HOJAS = window.HOJAS || {{}})[{json.dumps(base)}] = Object.assign({json.dumps(meta)}, '
        f'{{base: document.currentScript.src.replace(/[^/]*$/, "")}});\n')
    for f in cuadros: os.remove(os.path.join(tmp, f))
    os.rmdir(tmp)
    print(f'{base}: {n} cuadros de {w}×{h} en {len(hojas)} hojas de {cols}×{filas}')


def matting(tmp, cuadros):
    """Quita el fondo con Robust Video Matting (motor/), cuadro a cuadro con memoria entre cuadros."""
    rs = os.environ.get('MOTOR') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'motor')
    sys.path.insert(0, rs)
    import numpy as np
    from studio.matting import Net
    net = Net('rvm')
    for f in cuadros:
        p = os.path.join(tmp, f); im = Image.open(p).convert('RGB'); x = np.asarray(im)
        al = (net(x) * 255).astype(np.uint8)
        Image.fromarray(np.dstack([x, al]), 'RGBA').save(p)


if __name__ == '__main__':
    main()

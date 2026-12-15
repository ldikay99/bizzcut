#!/usr/bin/env python3
"""Hojas para revisar el banco con los ojos: por cada grupo, sus variaciones una tras otra,
con forma de onda arriba y espectrograma abajo (escala logarítmica, 90 dB). Una hoja por categoría.
Uso: python scripts/hojas.py [categoria ...]   → hojas/<categoria>.png
"""
import json, os, subprocess, sys, tempfile
import numpy as np
import soundfile as sf
from motor import *

def hoja(cat, sonidos, salida, ancho=900, alto=150):
    grupos = {}
    for c in sonidos: grupos.setdefault(c["clave"], []).append(c)
    tmp = tempfile.mkdtemp(prefix="hojas_"); filas = []
    for gi, (clave, g) in enumerate(sorted(grupos.items())):
        partes = []
        for c in g:
            y = cargar(os.path.join(RAIZ, c["archivo"])); y = y / (np.abs(y).max() + 1e-12) * 0.9
            partes += [y, np.zeros((int(0.12 * SR), 2))]
        y = np.concatenate(partes); w = os.path.join(tmp, f"{gi}.wav"); sf.write(w, y, SR, subtype="PCM_16")
        png = os.path.join(tmp, f"{gi}.png"); nombre = clave.replace("banco:", "") + f"  ({len(g)} · {len(y) / SR:.1f} s)"
        fc = (f"[0:a]asplit[a][b];[a]aformat=channel_layouts=mono,showwavespic=s={ancho}x{alto // 2}:colors=0x2b6cb0[w];"
              f"[b]aformat=channel_layouts=mono,showspectrumpic=s={ancho}x{alto}:legend=0:fscale=log:scale=log:drange=90:color=magma[s];"
              f"color=c=0xf6f3ec:s={ancho}x{alto // 2}[bg];[bg][w]overlay[w2];[w2][s]vstack,"
              f"drawtext=text='{nombre}':x=6:y=4:fontsize=15:fontcolor=black:box=1:boxcolor=white@0.8")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", w, "-filter_complex", fc, "-frames:v", "1", png], check=True)
        filas.append(png)
    cols = 2 if len(filas) > 6 else 1; filas_n = -(-len(filas) // cols)
    ent = sum((["-i", f] for f in filas), [])
    h = alto + alto // 2
    lay = "|".join(f"{(i // filas_n) * ancho}_{(i % filas_n) * h}" for i in range(len(filas)))
    fc = "".join(f"[{i}:v]" for i in range(len(filas))) + f"xstack=inputs={len(filas)}:layout={lay}:fill=white" if len(filas) > 1 else "[0:v]null"
    subprocess.run(["ffmpeg", "-v", "error", "-y", *ent, "-filter_complex", fc, "-frames:v", "1", salida], check=True)
    return salida

if __name__ == "__main__":
    cat = json.load(open(os.path.join(RAIZ, "catalogo.json"), encoding="utf-8"))["sonidos"]
    os.makedirs(os.path.join(RAIZ, "hojas"), exist_ok=True)
    cats = sys.argv[1:] or sorted({c["categoria"] for c in cat})
    for k in cats:
        print(hoja(k, [c for c in cat if c["categoria"] == k], os.path.join(RAIZ, "hojas", k + ".png")), flush=True)

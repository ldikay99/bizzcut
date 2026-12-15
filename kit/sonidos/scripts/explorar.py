#!/usr/bin/env python3
"""Mira una grabación fuente antes de usarla: sus golpes, cuánto duran, qué tan fuertes y brillantes son.
Uso: python scripts/explorar.py 0307 0308 [--umbral -34] [--silencio 90]"""
import sys, os, json
import numpy as np
from motor import *

def resumen(num, umbral=-34.0, silencio=90.0, tope=7):
    y = cargar(os.path.join(RAIZ, "fuentes", "bsb", f"{int(num):04d}.wav"))
    e = env_rms(y, 5.0); pk = e.max(); suelo = np.percentile(e, 10)
    ev = eventos(y, umbral, silencio)
    fichas = json.load(open(os.path.join(RAIZ, "fuentes", "FUENTES.json"), encoding="utf-8"))
    print(f"\n{int(num):04d} · {fichas.get(f'{int(num):04d}', {}).get('titulo', '?')} · {len(y) / SR:.2f} s · pico {db(np.abs(y).max()):.1f} dB · "
          f"suelo {db(suelo):.0f} dB (SNR {db(pk / suelo):.0f}) · corr {np.corrcoef(y[:, 0], y[:, 1])[0, 1]:.2f} · {len(ev)} eventos")
    fila = []
    for k, (a, b) in enumerate(ev[:tope]):
        s = y[a:b]; m = s.mean(1); S = np.abs(np.fft.rfft(m * np.hanning(len(m)))) ** 2; f = np.fft.rfftfreq(len(m), 1 / SR)
        fila.append(f"{k}:{a / SR:.2f}s/{(b - a) / SR * 1000:.0f}ms/{db(env_rms(s, 5).max() / pk):.0f}dB/{(S * f).sum() / S.sum() / 1000:.1f}k")
    print("  " + "  ".join(fila))

if __name__ == "__main__":
    a = sys.argv[1:]; um, si = -34.0, 90.0
    if "--umbral" in a: i = a.index("--umbral"); um = float(a[i + 1]); del a[i:i + 2]
    if "--silencio" in a: i = a.index("--silencio"); si = float(a[i + 1]); del a[i:i + 2]
    for n in a: resumen(n, um, si)

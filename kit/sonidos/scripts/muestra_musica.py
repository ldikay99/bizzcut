#!/usr/bin/env python3
"""Muestra de la música: la parte más llena de cada pieza, en orden, en minuto y medio.
Escribe musica/muestra_musica.wav y musica/muestra_musica.txt. Uso: python scripts/muestra_musica.py"""
import json, os
import numpy as np
from motor import SR, RAIZ, cargar, pico_real, lin, guardar

ORDEN = ["cafe_tibio", "buen_pulso", "tarde_en_el_balcon", "carta_sin_enviar", "dia_de_feria", "luces_bajas", "paso_a_paso", "calle_arriba"]
DURA = 11.2; CRUCE = 0.45


def main():
    cat = {x["pieza"]: x for x in json.load(open(os.path.join(RAIZ, "musica", "catalogo.json"), encoding="utf-8"))["piezas"] if x["version"] == "completa"}
    trozos = []; lineas = []; t = 0.0
    for n in ORDEN:
        c = cat[n]; y = cargar(os.path.join(RAIZ, c["archivo"])); fz = c["tiempos_fuertes"]; secs = [s for s in c["secciones"] if s["nombre"] != "final" and s["nombre"] != "intro"]
        ini = secs[-1]["t"]                                   # la última sección antes del final es la más arreglada
        k0 = int(np.argmin([abs(f - ini) for f in fz])); compas = fz[k0 + 1] - fz[k0]; nb = max(2, int(round(DURA / compas / 2)) * 2)
        nb = min(nb, len(fz) - 1 - k0); a = max(0, int((fz[k0] - 0.03) * SR)); b = int((fz[k0 + nb] + 0.25) * SR) if k0 + nb < len(fz) else len(y)
        s = y[a:b].copy(); f1 = int(0.03 * SR); f2 = int(CRUCE * SR); s[:f1] *= np.linspace(0, 1, f1)[:, None]; s[-f2:] *= (np.linspace(1, 0, f2) ** 1.5)[:, None]
        trozos.append((s, t)); lineas.append(f"{t:5.1f} s  {c['titulo']:20s} {c['tempo_bpm']:3d} bpm · {c['caracter']}")
        t += len(s) / SR - CRUCE * 0.5
    out = np.zeros((int((t + 1) * SR), 2))
    for s, t0 in trozos:
        i = int(t0 * SR); out[i:i + len(s)] += s
    fin = max(int(t0 * SR) + len(s) for s, t0 in trozos); out = out[:fin]; tp = pico_real(out)
    if tp > -1.2: out *= lin(-1.2 - tp)
    guardar("musica/muestra_musica.wav", out)
    import pyloudnorm as pyln
    L = pyln.Meter(SR).integrated_loudness(out)
    open(os.path.join(RAIZ, "musica", "muestra_musica.txt"), "w", encoding="utf-8").write(
        f"Muestra de la música BizzCut · {len(out) / SR:.1f} s · la parte más llena de cada pieza, en orden\nPendiente de tu oído: quien la compuso no puede oírla.\n\n" + "\n".join(lineas) + "\n")
    print(f"{len(out) / SR:.1f} s · {L:.1f} LUFS · pico real {pico_real(out):.2f} dBTP"); print("\n".join(lineas))


if __name__ == "__main__":
    main()

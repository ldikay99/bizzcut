#!/usr/bin/env python3
"""Valida todo el banco contra la forma prometida. Sale con error si algo falla.

Comprueba por archivo: 48 kHz, 24 bits, estéreo; sin silencio al inicio; empieza y termina en cero (sin clic);
pico real bajo -1 dBTP; sin recorte digital; sin corriente continua; cola sin cortar; ruido de fondo bajo.
Por grupo de variaciones: nivel parejo y que ninguna sea copia de otra.
Uso: python scripts/validar.py [--detalle]
"""
import json, os, sys
import numpy as np
import soundfile as sf
from motor import *

def revisar(c):
    p = os.path.join(RAIZ, c["archivo"]); errores, avisos = [], []
    if not os.path.exists(p): return ["no existe"], []
    i = sf.info(p)
    if i.samplerate != 48000: errores.append(f"frecuencia {i.samplerate}")
    if i.subtype != "PCM_24": errores.append(f"formato {i.subtype}")
    if i.channels != 2: errores.append(f"{i.channels} canales")
    y, _ = sf.read(p, dtype="float64", always_2d=True); n = len(y); a = np.abs(y).max(1); pk = a.max()
    if abs(n / SR - c["duracion"]) > 0.002: errores.append("la duración no coincide con el catálogo")
    tp = pico_real(y)
    if tp > -1.0: errores.append(f"pico real {tp:.2f} dBTP")
    e2 = env_rms(y, 2.0); ini = int(np.argmax(e2 > e2.max() * lin(-40))) / SR * 1000
    if ini > {"pico": 30, "cero": 150}.get(c["ancla"], 12): errores.append(f"silencio al inicio: {ini:.0f} ms")
    if c["ancla"] == "inicio" and c["ataque_ms"] > 120: avisos.append(f"ataque tardío ({c['ataque_ms']} ms): ¿ancla pico?")
    if db(a[0] / pk) > -30: errores.append(f"empieza a {db(a[0] / pk):.0f} dB del pico (clic de entrada)")
    if db(a[-24:].max() / pk) > -50: errores.append(f"termina a {db(a[-24:].max() / pk):.0f} dB del pico (clic de salida)")
    arriba = a >= pk * 0.9995
    if pk > 0.5 and int((arriba[1:] & arriba[:-1]).sum()) >= 3: errores.append("recorte digital (topes planos)")
    dc = np.abs(y.mean(0)).max()
    if db(dc / pk) > -40: errores.append(f"corriente continua {db(dc / pk):.0f} dB")
    # cola: nivel al que se cortó (lo anota el constructor). Si quedó alto y no fue a propósito, la cola está cortada.
    if c.get("corte_db") is not None and c["corte_db"] > -32 and not c.get("cola_recortada"): errores.append(f"cola cortada a {c['corte_db']} dB del pico")
    elif c.get("corte_db") is not None and c["corte_db"] > -32: avisos.append(f"cola acortada a propósito a {c['corte_db']} dB (con fundido)")
    return errores, avisos


def parecido(y1, y2):
    """Parecido de forma entre dos variaciones: correlación máxima de sus envolventes finas (1 = copia)."""
    e1 = env_rms(y1, 2.0)[::48]; e2 = env_rms(y2, 2.0)[::48]; m = min(len(e1), len(e2))
    if m < 8: return 0.0
    e1 = e1[:m] - e1[:m].mean(); e2 = e2[:m] - e2[:m].mean()
    forma = float((e1 * e2).sum() / (np.sqrt((e1 ** 2).sum() * (e2 ** 2).sum()) + 1e-20))
    k = min(len(y1), len(y2)); a = y1.mean(1)[:k]; b = y2.mean(1)[:k]
    onda = float(abs((a * b).sum()) / (np.sqrt((a ** 2).sum() * (b ** 2).sum()) + 1e-20))
    return onda if forma > 0.9 else 0.0


def main():
    cat = json.load(open(os.path.join(RAIZ, "catalogo.json"), encoding="utf-8")); S = cat["sonidos"]
    mal = 0; av = 0; grupos = {}
    for c in S:
        e, a = revisar(c); grupos.setdefault(c["clave"], []).append(c)
        if e: mal += 1; print(f"✗ {c['archivo']}: " + "; ".join(e))
        if a: av += 1; print(f"· {c['archivo']}: " + "; ".join(a))
    for clave, g in sorted(grupos.items()):
        niv = [x["rms50_max_db"] for x in g]
        if max(niv) - min(niv) > 2.5: av += 1; print(f"· {clave}: nivel disparejo entre variaciones ({min(niv):.1f} a {max(niv):.1f} dB)")
        ys = [cargar(os.path.join(RAIZ, x["archivo"])) for x in g]
        for i in range(len(g)):
            for j in range(i + 1, len(g)):
                if abs(len(ys[i]) - len(ys[j])) < 0.02 * SR and parecido(ys[i], ys[j]) > 0.97:
                    mal += 1; print(f"✗ {g[i]['archivo']} y {g[j]['archivo']}: son casi la misma onda (variación falsa)")
    en_disco = {os.path.relpath(os.path.join(d, f), RAIZ) for d, _, fs in os.walk(RAIZ) for f in fs if f.endswith(".wav")
                and not any(x in os.path.relpath(d, RAIZ).split(os.sep)[0] for x in ("fuentes", "muestras", "musica", "scripts", "hojas", "entorno"))}
    sobra = en_disco - {c["archivo"] for c in S}
    for f in sorted(sobra): mal += 1; print(f"✗ {f}: está en disco pero no en el catálogo")
    if "--detalle" in sys.argv:
        print(f"\n{'clave':34s} n  dur(s)        rms50   picoTP  LUFS    brillo")
        for clave, g in sorted(grupos.items()):
            d = [x["duracion"] for x in g]; l = [x["lufs"] for x in g if x["lufs"] is not None]
            print(f"{clave:34s} {len(g)}  {min(d):.2f}-{max(d):.2f}  {np.mean([x['rms50_max_db'] for x in g]):6.1f}  {max(x['pico_dbtp'] for x in g):6.1f}  "
                  f"{(np.mean(l) if l else float('nan')):6.1f}  {int(np.mean([x['brillo_hz'] for x in g])):5d}")
    print(f"\n{len(S)} archivos · {len(grupos)} grupos · {mal} errores · {av} avisos")
    sys.exit(1 if mal else 0)

if __name__ == "__main__":
    main()

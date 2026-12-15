#!/usr/bin/env python3
"""Graba las piezas de música en todas sus versiones y escribe musica/catalogo.json.

Uso: python scripts/hacer_musica.py [pieza …] [--version completa|30s|15s|bucle|voz]
Cada pieza sale en musica/<pieza>/: <pieza>.wav (completa), _30s, _15s, _bucle y _voz (despejada, para debajo de una voz).
"""
import json, os, sys, time
import numpy as np
from motor import SR, RAIZ, db, lin, pico_real, guardar, env_rms
from banda import masterizar, rms_rapido
from canciones import PIEZAS

VERSIONES = ["completa", "30s", "15s", "bucle", "voz"]; TOPE = {"30s": 30.0, "15s": 15.0}
SUF = {"completa": "", "30s": "_30s", "15s": "_15s", "bucle": "_bucle", "voz": "_voz"}
QUE = {"completa": "pieza entera", "30s": "corte de 30 s con final de verdad", "15s": "corte de 15 s con final de verdad", "bucle": "bucle sin costura: se repite sin salto",
       "voz": "versión despejada para ir debajo de una voz: sin melodía y con la batería más ligera"}


_CC0 = "CC0 1.0 (dominio público): se puede usar, modificar, vender y redistribuir sin pedir permiso ni dar crédito"
CREDITOS = {"nota": "Toda la música es composición original de BizzCut, escrita en scripts/canciones.py. Los instrumentos grabados vienen de estas bibliotecas CC0 "
                    "(licencia comprobada en el archivo LICENSE de cada repositorio el 2026-12-15); el resto es síntesis propia (scripts/banda.py). No hace falta dar crédito; se da por cortesía.",
            "instrumentos": [
                {"titulo": "VSCO 2: Community Edition", "autor": "Versilian Studios (Sam Gossner y colaboradores)", "url": "https://github.com/sgossner/VSCO-2-CE", "licencia": _CC0, "usado_en": "piano vertical, marimba, glockenspiel, arpa, flauta, sección de cellos"},
                {"titulo": "Virtuosity Drums", "autor": "Versilian Studios / Karoryfer Samples", "url": "https://github.com/sfzinstruments/virtuosity_drums", "licencia": _CC0, "usado_en": "batería y percusión latina"},
                {"titulo": "Growlybass", "autor": "Karoryfer Samples", "url": "https://github.com/sfzinstruments/karoryfer.growlybass", "licencia": _CC0, "usado_en": "bajo eléctrico"},
                {"titulo": "Meatbass", "autor": "Karoryfer Samples", "url": "https://github.com/sfzinstruments/karoryfer.meatbass", "licencia": _CC0, "usado_en": "contrabajo"},
                {"titulo": "Emilyguitar", "autor": "Karoryfer Samples", "url": "https://github.com/sfzinstruments/karoryfer.emilyguitar", "licencia": _CC0, "usado_en": "guitarra acústica"},
                {"titulo": "Black and Green Guitars", "autor": "Karoryfer Samples", "url": "https://github.com/sfzinstruments/karoryfer.black-and-green-guitars", "licencia": _CC0, "usado_en": "guitarra eléctrica en golpes cortos"},
                {"titulo": "Chasquidos de dedos del banco BizzCut (cuerpo/chasquido)", "autor": "ver CREDITOS.json del banco", "url": "", "licencia": _CC0, "usado_en": "percusión"}]}


def grabar(nombre, version):
    import pyloudnorm as pyln
    P = PIEZAS[nombre](); m, dur, fuertes, secs = P.construir(version)
    if version == "bucle": y = m.mezclar(dur, bucle=True)
    elif version == "voz": y = m.mezclar(dur, silenciar=("melodia", "adorno"), bajar={"bateria": -4.0})
    else: y = m.mezclar(dur)
    if version != "bucle":
        e = rms_rapido(y, 50.0); fin = len(y) - int(np.argmax(e[::-1] > e.max() * lin(-52))); fin = min(len(y), fin + int(0.15 * SR))
        if version in TOPE: fin = min(fin, int(TOPE[version] * SR))
        y = y[:fin].copy(); k = min(len(y), int((0.9 if version in TOPE else 0.5) * SR)); y[-k:] *= (np.linspace(1, 0, k) ** 1.5)[:, None]
    y, red = masterizar(y, bucle=(version == "bucle"))
    if version == "bucle":                              # la costura: que el último valor enlace con el primero
        salto = float(np.abs(y[0] - y[-1]).max())
    rel = f"musica/{nombre}/{nombre}{SUF[version]}.wav"
    if version == "bucle":                              # un bucle no puede acabar en cero: se escribe tal cual
        import soundfile as sf
        os.makedirs(os.path.dirname(os.path.join(RAIZ, rel)), exist_ok=True); sf.write(os.path.join(RAIZ, rel), y, SR, subtype="PCM_24")
    else: guardar(rel, y)
    M = pyln.Meter(SR); e = rms_rapido(y, 400.0)
    info = {"archivo": rel, "pieza": nombre, "titulo": P.titulo, "version": version, "que_es": QUE[version], "caracter": P.caracter, "uso": P.uso, "instrumentos": P.instrumentos,
            "tempo_bpm": P.bpm, "compas": f"{P.tiempos}/4", "tonalidad": P.tonalidad, "duracion": round(len(y) / SR, 3), "lufs": round(float(M.integrated_loudness(y)), 1),
            "pico_dbtp": round(float(pico_real(y)), 2), "crestas_db": round(float(red), 1), "rango_db": round(float(db(np.percentile(e, 95)) - db(np.percentile(e[e > lin(-60)], 10))), 1),
            "tiempos_fuertes": [round(float(t), 3) for t in fuertes if t < len(y) / SR], "secciones": [{"t": round(float(t), 3), "nombre": n} for t, n in secs if t < len(y) / SR],
            "origen": "composición original de BizzCut, tocada con muestras CC0 y síntesis propia"}
    if version == "bucle": info["costura"] = round(salto, 5)
    return info


def main():
    arg = [a for a in sys.argv[1:] if not a.startswith("--")]; vers = VERSIONES
    if "--version" in sys.argv: vers = [sys.argv[sys.argv.index("--version") + 1]]; arg = [a for a in arg if a not in vers]
    nombres = arg or list(PIEZAS); ruta = os.path.join(RAIZ, "musica", "catalogo.json")
    cat = json.load(open(ruta, encoding="utf-8")) if os.path.exists(ruta) else {"piezas": []}
    total = len(nombres) * len(vers); k = 0; t0 = time.time()
    for n in nombres:
        for v in vers:
            k += 1; info = grabar(n, v); cat["piezas"] = [x for x in cat["piezas"] if x["archivo"] != info["archivo"]] + [info]
            falta = (time.time() - t0) / k * (total - k)
            print(f"[{k}/{total} · {100 * k // total} % · faltan {falta:.0f} s] {info['archivo']}: {info['duracion']:.1f} s · {info['lufs']} LUFS · {info['pico_dbtp']} dBTP · crestas −{info['crestas_db']} dB", flush=True)
    cat["piezas"].sort(key=lambda x: x["archivo"]); cat["nota"] = "Música original de BizzCut. −14 LUFS, pico real por debajo de −1 dBTP, WAV 48 kHz 24 bits."
    json.dump(cat, open(ruta, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump(CREDITOS, open(os.path.join(RAIZ, "musica", "CREDITOS.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Pista de muestra: recorre el banco por categorías en menos de un minuto.
Escribe muestras/muestra_banco.wav y muestras/muestra_banco.txt (qué suena en cada segundo).
Uso: python scripts/muestra.py"""
import json, os
import numpy as np
from motor import *

ORDEN = ["camara/obturador", "camara/disparo_corto", "camara/rafaga", "camara/claqueta", "raton/clic", "raton/doble_clic", "raton/rueda",
         "teclado/tecla", "teclado/tecla", "teclado/enter", "teclado/barra", "teclado/rafaga_media", "teclado/celular_rafaga",
         "interfaz/clic", "interfaz/tic", "interfaz/pop", "interfaz/burbuja", "interfaz/interruptor", "interfaz/abrir", "interfaz/cerrar",
         "interfaz/notificacion", "interfaz/exito", "interfaz/error",
         "aire/whip", "aire/whoosh_corto", "aire/whoosh_medio", "aire/paso", "aire/soplo", "movimiento/deslizar", "movimiento/zoom_entra",
         "movimiento/subida", "movimiento/bajada", "movimiento/arrastrar_soltar", "cinta/rebobinar", "cinta/glitch",
         "golpes/suave", "golpes/cuerpo", "oficina/sello", "oficina/grapadora", "papel/pagina", "papel/rasgar", "papel/libro",
         "escritura/lapiz", "escritura/marcador", "objetos/tijeras", "objetos/cinta_adhesiva", "objetos/cremallera", "objetos/cinta_metrica",
         "dinero/moneda", "dinero/caja_registradora", "agua/gota", "agua/burbuja", "agua/chapuzon", "frio/hielo_vaso", "frio/hielo_crujido",
         "fuego/llamarada", "fuego/siseo", "madera/toque", "madera/mazo", "metal/timbre", "vidrio/brindis", "tela/sacudida",
         "rebotes/pingpong_serie", "objetos/resorte", "caidas/piedra", "cuerpo/chasquido", "cuerpo/latido", "tiempo/tictac"]

def main():
    cat = json.load(open(os.path.join(RAIZ, "catalogo.json"), encoding="utf-8"))["sonidos"]; por = {}
    for c in cat: por.setdefault(c["clave"][6:], []).append(c)
    turno = {}; t = 0.3; capas = []; lineas = []
    for k in ORDEN:
        g = por[k]; i = turno.get(k, 0); turno[k] = i + 1; c = g[i % len(g)]
        y = cargar(os.path.join(RAIZ, c["archivo"])); tope = int(1.1 * SR)
        if len(y) > tope:
            y = y[:tope].copy(); f = int(0.15 * SR); y[-f:] *= np.linspace(1, 0, f)[:, None] ** 2
        capas.append((y, t, 0.0)); lineas.append(f"{t:6.2f} s  {c['archivo']:42s} {c['uso']}")
        t += len(y) / SR + (0.10 if len(y) < 0.3 * SR else 0.16)
    m = mezclar(*capas); m = np.concatenate([m, np.zeros((int(0.3 * SR), 2))])
    tp = pico_real(m); m *= lin(-1.5 - tp) if tp > -1.5 else 1.0
    d = os.path.join(RAIZ, "muestras"); os.makedirs(d, exist_ok=True)
    guardar("muestras/muestra_banco.wav", m)
    open(os.path.join(d, "muestra_banco.txt"), "w", encoding="utf-8").write(f"Pista de muestra del banco BizzCut · {len(m) / SR:.1f} s · {len(ORDEN)} sonidos\n\n" + "\n".join(lineas) + "\n")
    import pyloudnorm as pyln
    print(f"{len(m) / SR:.1f} s · {len(ORDEN)} sonidos · {pyln.Meter(SR).integrated_loudness(m):.1f} LUFS · pico real {pico_real(m):.1f} dBTP")

if __name__ == "__main__":
    main()

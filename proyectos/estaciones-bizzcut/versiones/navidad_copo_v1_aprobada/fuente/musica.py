#!/usr/bin/env python3
"""Música original del video de Copo + Navidad: 62 pulsos = 31 s. Re mayor, 120 pulsos por minuto.

  0–2,5   grabar es fácil: contrabajo a saltitos y glockenspiel       7–10    tijeras: la banda camina; golpe seco en cada corte y acorde en 9,0
  2,5–5   editar es eterno: menor, tictac de cuerdas, se cansa        10–12,5 ¡listo!: el tema con toda la banda
  5–7     Copo sale de la nieve: acorde abierto y piano juguetón      12,5–16 el regalo: silencio, cae en 13,0 y sube hacia la parte aprobada

Desde el segundo 16 es la música aprobada de Navidad, nota por nota, con sus tiempos originales:

Los compases arrancan en 1, 3, 5, 7, 9, 11 y 13 s (antes hay media anacrusa), así cada cuadro cambia en un tiempo fuerte:
  0–1    anacrusa: pizzicato y cascabel, pregunta del glockenspiel     7–9    se abre: la banda completa, tema
  1–3    la caja (golpe en 1,5) y el primer asomo del tema             9–11   la carta: piano juguetón; tres campanitas en 10 · 10,25 · 10,5
  3–5    FRÍO: respira, cellos y notas sueltas muy agudas              11–13  el comentario: casi nada, se detiene en el clic y remonta tras el hielo
  5–7    CALIENTE: bajo que sube, cellos que crecen, acorde en 6,0     13–15  remate en Re y despedida que vuelve a la anacrusa
Ninguna melodía está tomada de un villancico."""
import os, sys
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.abspath(os.path.join(AQUI, "..", "..", "..", "kit", "sonidos", "scripts")))
import numpy as np
import banda
from banda import Mesa, SR, rms_rapido
from motor import lin
NIVEL = 2.5          # dB sobre el nivel base de la música en la mezcla


def componer():
    from pedalboard import LowpassFilter, HighShelfFilter, Compressor
    banda.BANCO_PERC["cascabel"] = (os.path.join(AQUI, "trabajo", "cascabel_*.wav"), .5)
    m = Mesa(120, semilla=24)
    m.pista("glock", -24, pan=.12, rev=.30, humano=(3, .05), hp_hz=500, grupo="melodia"); m.pista("brillo", -31, pan=-.3, rev=.45, humano=(4, .06), hp_hz=700, grupo="melodia")
    m.pista("piano", -23, pan=-.12, rev=.14, humano=(4, .06), hp_hz=110); m.pista("arpa", -28, pan=.3, rev=.3, humano=(4, .06), hp_hz=180)
    m.pista("bajo", -21.5, rev=.03, humano=(4, .05), hp_hz=38, mono=True, grupo="bajo", fx=[LowpassFilter(3200)]); m.pista("cellos", -25.5, rev=.25, humano=(5, .04), hp_hz=70, fx=[HighShelfFilter(5000, -2)])
    m.pista("cascabel", -32, pan=.2, rev=.15, humano=(3, .08), hp_hz=1800, grupo="bateria"); m.pista("dedos", -27, pan=-.2, rev=.22, humano=(3, .06), hp_hz=250, grupo="bateria"); m.pista("bombo", -25, rev=.04, humano=(2, .05), hp_hz=35, mono=True, grupo="bateria", fx=[LowpassFilter(2500)])
    D = 32   # la parte aprobada empieza aquí
    bat0 = m.bat
    def n(p, i, no, b, *a, **k): return real.nota(p, i, no, b + D, *a, **k)
    def ac(p, i, no, b, *a, **k): return real.acorde(p, i, no, b + D, *a, **k)
    def fr(p, i, b, *a, **k): return real.frase(p, i, b + D, *a, **k)
    class _B:
        def bat(self, p, g, b, *a, **k): return bat0(p, g, b + D, *a, **k)
    real, m = m, _B()
    def casca(b0, b1, v=.6, paso=.5):
        x = b0; k = 0
        while x < b1 - 1e-6: m.bat("cascabel", "cascabel", x, v * (1 if k % 2 == 0 else .62)); x += paso; k += 1
    def dedos(*bs, v=.8):
        for b in bs: m.bat("dedos", "chasquido", b, v)
    # 0–1 s · anacrusa
    for b, p in ((0, "D3"), (1, "A2"), (1.5, "A2")): n("bajo", "contrabajo", p, b, .4, .75)
    casca(0, 3, .5); fr("glock", "glock", 0, "A5:.5 D6:.5 F#6:.5 E6:.5", .7); dedos(1, v=.6)
    # 1–3 s · la caja: pregunta, silencio de un suspiro y estallido en 1,5 s (pulso 3)
    n("bajo", "contrabajo", "A2", 2, .4, .8); n("bajo", "contrabajo", "C#3", 2.5, .35, .85); ac("piano", "piano", ["G4", "C#5", "E5"], 2, .25, .55); ac("piano", "piano", ["A4", "C#5", "G5"], 2.5, .25, .65)
    ac("piano", "piano", ["D4", "F#4", "A4", "D5", "F#5"], 3, 1.6, .85); n("bajo", "contrabajo", "D2", 3, 1.4, .95); m.bat("bombo", "bombo", 3, .8); ac("cellos", "cellos", ["D3", "A3"], 3, 2.6, .7)
    for k, p in enumerate("D5 F#5 A5 B5 D6 F#6 A6".split()): n("arpa", "arpa", p, 3 + k * .125, 1, .7)
    fr("glock", "glock", 3, "D6:.5 C#6:.5 A5:.5 B5:1 F#5:.5", .8); casca(3, 6, .6); dedos(4, 5.5, v=.75); n("bajo", "contrabajo", "B2", 4.5, .4, .7); n("bajo", "contrabajo", "A2", 5, .4, .7); n("bajo", "contrabajo", "G2", 5.5, .4, .7)
    # 3–5 s · FRÍO: respira
    ac("cellos", "cellos", ["G2", "D3", "B3"], 6, 2.0, .42); ac("cellos", "cellos", ["E2", "B2", "G3"], 8, 1.9, .45)
    ac("piano", "piano", ["B4", "D5", "F#5"], 6, 1.8, .42, rasgueo=30); ac("piano", "piano", ["G4", "B4", "D5"], 8, 1.6, .42, rasgueo=30)
    fr("glock", "glock", 6.5, "F#6:1 D6:.5 B5:1 A5:1", .55); n("brillo", "glock", "B6", 7.5, 1.5, .5); n("brillo", "glock", "D7", 8.5, 1.5, .5); n("brillo", "glock", "F#6", 9, 1.5, .5); m.bat("cascabel", "cascabel", 9, .4)
    # 5–7 s · CALIENTE: crece
    for k, p in enumerate("E2 E2 G2 G2 A2 A2 B2 C#3".split()): n("bajo", "contrabajo", p, 10 + k * .5, .4, .7 + .035 * k)
    ac("cellos", "cellos", ["E2", "B2", "G3"], 9.9, 2.0, .55); ac("cellos", "cellos", ["A2", "E3", "C#4", "G4"], 12, 1.95, .9); m.bat("bombo", "bombo", 12, .95); m.bat("bombo", "bombo", 13, .7)
    for k in range(3): ac("piano", "piano", ["G4", "B4", "E5"], 10.5 + k * .5, .2, .5 + .08 * k)
    ac("piano", "piano", ["A3", "E4", "G4", "C#5", "E5"], 12, .7, .9); ac("piano", "piano", ["G4", "C#5", "E5"], 13, .22, .75); ac("piano", "piano", ["A4", "C#5", "G5"], 13.5, .22, .85)
    fr("glock", "glock", 12, "E6:.5 C#6:.25 D6:.25 E6:.5 G6:.5", .75); casca(12, 14, .7, .25); dedos(11, 13, 13.5, v=.8)
    for k, p in enumerate("A5 B5 C#6 E6".split()): n("arpa", "arpa", p, 13.5 + k * .125, .8, .7)
    # 7–9 s · se abre: tema con toda la banda
    for b, p in ((14, "D2"), (14.75, "A2"), (15.5, "D3"), (16, "B2"), (16.75, "F#2"), (17.5, "A2")): n("bajo", "contrabajo", p, b, .5, .9)
    ac("cellos", "cellos", ["D3", "A3", "F#4"], 14, 1.95, .75); ac("cellos", "cellos", ["B2", "F#3", "D4"], 16, 1.95, .75)
    for b, c in ((14, "D4 F#4 A4 D5"), (15, "F#4 A4 D5"), (15.75, "F#4 A4 D5"), (16, "B3 F#4 A4 D5"), (17, "F#4 B4 D5"), (17.5, "F#4 A4 C#5")): ac("piano", "piano", c.split(), b, .38, .78)
    fr("glock", "glock", 14, "F#6:.5! A5:.5 D6:.5 C#6:.5 A5:.5 B5:.5! F#5:.5 A5:.5", .88); fr("brillo", "glock", 15.5, "A6:.5 -:1 D7:.5", .55); casca(14, 18, .85); dedos(15, 17, 17.75, v=.95)
    for b in (14, 15.5, 16): m.bat("bombo", "bombo", b, .85)
    # 9–11 s · la carta
    for b, p in ((18, "G2"), (19, "D3"), (20, "A2"), (20.5, "C#3"), (21, "D3")): n("bajo", "contrabajo", p, b, .4, .8)
    fr("piano", "piano", 18, "G5:.25 B5:.25 D6:.5 B5:.25 A5:.25 G5:.5", .6); ac("piano", "piano", ["B3", "D4", "G4"], 18, .3, .55); ac("piano", "piano", ["B3", "D4", "G4"], 19, .3, .5); ac("piano", "piano", ["C#4", "G4", "A4"], 20, .3, .6); ac("piano", "piano", ["C#4", "G4", "A4"], 20.5, .3, .6); ac("piano", "piano", ["D4", "F#4", "A4"], 21, .8, .7)
    fr("glock", "glock", 20, "E6:.5 F#6:.5 A6:1", .85); ac("cellos", "cellos", ["G2", "D3", "B3"], 18, 1.9, .5); ac("cellos", "cellos", ["A2", "E3"], 20, 1, .5); ac("cellos", "cellos", ["D3", "A3"], 21, .9, .5); casca(18, 21.5, .6); dedos(19, 21, v=.8)
    # 11–13 s · el comentario: se queda en puntas de pie; tras el hielo, remonta
    n("bajo", "contrabajo", "E2", 22, .5, .75); n("bajo", "contrabajo", "B2", 23, .35, .6); ac("piano", "piano", ["G4", "B4", "D5"], 22, .25, .45); dedos(22.5, 23.5, v=.6); n("brillo", "glock", "B6", 22, 1.2, .5)
    for k, p in enumerate("E5 G5 B5 D6".split()): n("glock", "glock", p, 22.8 + k * .2667, .5, .55)
    ac("cellos", "cellos", ["A2", "E3", "G3"], 24, 1.95, .55); n("bajo", "contrabajo", "A2", 24, .4, .8)
    ac("piano", "piano", ["A3", "G4", "C#5", "E5"], 25, .4, .85); m.bat("bombo", "bombo", 25, .9); n("bajo", "contrabajo", "A2", 25, .4, .95)
    for k, p in enumerate("E5 G5 A5 C#6 E6 G6 A6 C#7".split()): n("arpa", "arpa", p, 25 + k * .125, .9, .65 + .04 * k)
    casca(25, 26, .7, .25)
    # 13–15 s · remate
    ac("piano", "piano", ["D3", "A3", "D4", "F#4", "A4", "D5"], 26, 2.6, .95, rasgueo=9); n("bajo", "contrabajo", "D2", 26, 2.4, 1); m.bat("bombo", "bombo", 26, 1); ac("cellos", "cellos", ["D2", "A2", "F#3", "D4"], 26, 2.5, .8)
    fr("glock", "glock", 26, "D6:.5! A5:.5 B5:.5 F#6:1 E6:.5 D6:.5", .85); n("brillo", "glock", "D7", 26, 2, .7); n("brillo", "glock", "A6", 27.5, 1.5, .5); casca(26, 28, .7); dedos(27, 28, v=.75)
    n("bajo", "contrabajo", "A2", 29.2, .3, .7); ac("piano", "piano", ["C#4", "G4", "A4"], 29.2, .25, .5); m.bat("cascabel", "cascabel", 29.2, .6)
    # ---------- 16 s nuevos ----------
    D = 0
    # 0–2,5 · grabar es fácil
    for b, p in ((0, "D3"), (.5, "A2"), (1, "D3"), (2, "B2"), (2.5, "F#2"), (3, "B2"), (4, "G2"), (4.5, "A2")): n("bajo", "contrabajo", p, b, .38, .78)
    for b, c in ((.5, "F#4 A4 D5"), (1.5, "F#4 A4 D5"), (2.5, "F#4 B4 D5"), (3.5, "F#4 B4 D5"), (4, "G4 B4 D5")): ac("piano", "piano", c.split(), b, .2, .58)
    fr("glock", "glock", 0, "A5:.5 D6:.5 F#6:.5 E6:.5 D6:1 A5:.5 B5:.5 -:.5", .75); casca(0, 4.5, .55); dedos(1, 3, v=.75); m.bat("bombo", "bombo", .5, .6)
    # 2,5–5 · editar es eterno: se oscurece y el reloj no para
    ac("cellos", "cellos", ["B2", "F#3", "D4"], 5, 2.4, .5); ac("cellos", "cellos", ["G2", "D3", "B3"], 7.5, 1.2, .5); ac("cellos", "cellos", ["A2", "E3", "C#4", "G4"], 8.7, 1.2, .72)
    for k in range(10): n("piano", "piano", "F#5" if k % 2 == 0 else "D5", 5 + k * .5, .15, .34 - .008 * k)
    for b, p in ((5, "B2"), (6, "B2"), (7, "A2"), (7.5, "G2"), (8.5, "E2"), (9, "A2")): n("bajo", "contrabajo", p, b, .45, .62)
    fr("glock", "glock", 6, "F#6:.75 D6:.75 B5:1", .42); m.bat("bombo", "bombo", 6.5, .5)
    for k, p in enumerate("A4 C#5 E5 G5 A5 C#6 E6 G6".split()): n("arpa", "arpa", p, 9 + k * .125, .9, .55 + .05 * k)
    casca(9, 10, .7, .25)
    # 5–7 · solo pídelo
    ac("piano", "piano", ["D3", "A3", "D4", "F#4", "A4", "D5"], 10, .9, .9, rasgueo=9); n("bajo", "contrabajo", "D2", 10, .8, 1); m.bat("bombo", "bombo", 10, 1); ac("cellos", "cellos", ["D3", "A3", "F#4"], 10, 1.9, .65); n("brillo", "glock", "D7", 10, 1.4, .6)
    fr("piano", "piano", 11, "F#5:.25 A5:.25 D6:.5 A5:.25 B5:.25 A5:.5", .62); fr("piano", "piano", 13, "G5:.25 A5:.25 C#6:.5", .68)
    for b, p in ((11, "A2"), (12, "G2"), (12.5, "D3"), (13, "A2"), (13.5, "C#3")): n("bajo", "contrabajo", p, b, .4, .8)
    ac("piano", "piano", ["B3", "D4", "G4"], 12, .3, .5); ac("piano", "piano", ["C#4", "G4", "A4"], 13, .3, .6); ac("cellos", "cellos", ["G2", "D3", "B3"], 12, .95, .5); ac("cellos", "cellos", ["A2", "E3"], 13, .9, .5); casca(10, 14, .6); dedos(11, 12, 13, v=.8)
    # 7–10 · adiós, silencios
    for b, p in ((14, "D2"), (14.5, "A2"), (15, "D3"), (16, "B2"), (16.75, "G2"), (17, "A2"), (17.25, "B2")): n("bajo", "contrabajo", p, b, .35, .85)
    ac("piano", "piano", ["F#4", "A4", "D5"], 14.5, .2, .62); ac("piano", "piano", ["F#4", "A4", "D5"], 15, .18, .85); ac("piano", "piano", ["F#4", "B4", "D5"], 16, .18, .85); m.bat("bombo", "bombo", 14, .85)
    for k, p in enumerate(("B5", "C#6", "D6")): n("glock", "glock", p, 16.75 + k * .25, .5, .75 + .05 * k)
    ac("piano", "piano", ["G4", "A4", "C#5", "E5"], 17.5, .3, .7); ac("piano", "piano", ["D4", "F#4", "A4", "D5", "F#5"], 18, 1.0, .92); n("bajo", "contrabajo", "D2", 18, .8, .95); m.bat("bombo", "bombo", 18, .95); fr("glock", "glock", 18, "F#6:.5! D6:.5", .85)
    ac("cellos", "cellos", ["D3", "A3", "F#4"], 14, 1.9, .55); ac("cellos", "cellos", ["B2", "F#3", "D4"], 16, 1.9, .55); ac("cellos", "cellos", ["A2", "E3", "C#4", "G4"], 18.9, 1.1, .75); casca(14, 18.5, .65); dedos(15, 16, 17.5, v=.85)
    for k, p in enumerate("A4 C#5 E5 G5 A5 C#6 E6 A6".split()): n("arpa", "arpa", p, 19 + k * .125, .8, .6 + .05 * k)
    n("bajo", "contrabajo", "A2", 19, .4, .8); n("bajo", "contrabajo", "C#3", 19.5, .4, .85)
    # 10–12,5 · ¡listo!
    for b, p in ((20, "D2"), (20.75, "A2"), (21.5, "D3"), (22, "B2"), (22.75, "F#2"), (23, "G2"), (24, "A2"), (24.5, "C#3")): n("bajo", "contrabajo", p, b, .45, .9)
    for b, c in ((20, "D4 F#4 A4 D5"), (21, "F#4 A4 D5"), (21.5, "F#4 A4 D5 F#5"), (22, "B3 F#4 A4 D5"), (23, "G4 B4 D5"), (24, "G4 A4 C#5")): ac("piano", "piano", c.split(), b, .38, .78)
    fr("glock", "glock", 20, "F#6:.5! A5:.5 D6:.5 A6:.5! F#6:.5 D6:.5 B5:.5! D6:.5 E6:.5 C#6:.25", .86); fr("brillo", "glock", 21.5, "A6:.5 D7:.5", .6); ac("cellos", "cellos", ["D3", "A3", "F#4"], 20, 1.95, .7); ac("cellos", "cellos", ["B2", "F#3", "D4"], 22, .95, .7); ac("cellos", "cellos", ["G2", "D3", "B3"], 23, 1.5, .7)
    casca(20, 24.5, .82); dedos(21, 22, 23, 24, v=.92)
    for b in (20, 21.5, 22, 23): m.bat("bombo", "bombo", b, .85)
    # 12,5–16 · el regalo
    n("bajo", "contrabajo", "G2", 26, 1.2, .95); m.bat("bombo", "bombo", 26, 1); ac("piano", "piano", ["G3", "D4", "G4", "B4"], 26, 1.0, .85); ac("cellos", "cellos", ["G2", "D3", "B3"], 26, 1.95, .6)
    for k, p in enumerate("G5 B5 D6 G6 B6".split()): n("arpa", "arpa", p, 26.5 + k * .125, 1, .7)
    fr("glock", "glock", 27, "D6:.5 B5:.5 A5:.5 F#5:.5 D6:.5 A5:.5", .75)
    for b, p in ((27.5, "D3"), (28, "D3"), (28.5, "A2"), (29, "B2"), (29.5, "F#2"), (30, "E2"), (30.5, "G2"), (31, "A2"), (31.5, "C#3")): n("bajo", "contrabajo", p, b, .4, .75)
    for b, c in ((28, "F#4 A4 D5"), (28.5, "F#4 A4 D5"), (29.5, "F#4 B4 D5"), (30, "G4 B4 E5"), (31, "G4 A4 C#5")): ac("piano", "piano", c.split(), b, .25, .58)
    ac("cellos", "cellos", ["D3", "A3", "F#4"], 28, 1.95, .5); ac("cellos", "cellos", ["E2", "B2", "G3"], 30, .95, .5); ac("cellos", "cellos", ["A2", "E3", "C#4"], 31, .9, .6); casca(27, 32, .55); dedos(28, 29, 30, 31, v=.75)
    for k, p in enumerate("E5 G5 A5 C#6".split()): n("glock", "glock", p, 31 + k * .25, .4, .6)
    return real


def grabar(dur=31.0):
    m = componer(); y = m.mezclar(dur, cola_s=3.0); n = int(dur * SR); y = y[:n]
    from pedalboard import Pedalboard, Compressor
    y = Pedalboard([Compressor(threshold_db=-18, ratio=1.6, attack_ms=25, release_ms=160)])(y.T.astype(np.float32), SR).T.astype(np.float64)[:n]; f = int(.06 * SR); y[-f:] *= np.linspace(1, 0, f)[:, None]; return y

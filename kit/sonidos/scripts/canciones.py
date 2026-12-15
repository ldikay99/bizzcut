#!/usr/bin/env python3
"""Las piezas de música del banco BizzCut. Todas son composiciones originales escritas aquí, nota por nota:
progresión, melodía, arreglo por secciones y final. Nada imita canciones ni artistas.

Cada pieza declara su armonía por compás (bajo, acorde), su melodía escrita y cómo toca cada instrumento.
Las formas dicen qué secciones suenan en cada versión: completa, 30 s, 15 s, bucle y «voz» (despejada, sin melodía).
"""
from pedalboard import LowpassFilter, HighShelfFilter, LowShelfFilter, PeakFilter, Delay, Chorus, Compressor, Distortion
from banda import Mesa, midi

PIEZAS = {}


def pieza(cls):
    PIEZAS[cls.nombre] = cls; return cls


class Pieza:
    nombre = titulo = caracter = uso = tonalidad = ""; bpm = 100; tiempos = 4; swing = 0.0; unidad = 0.5; kit = "estudio"; instrumentos = ""
    armonia = {}; melodia = {}; formas = {}

    def pistas(s, m): ...
    def acompanar(s, m, b, i, n, bajo, acorde, sig, nv, sec): ...
    def ritmo(s, m, b, i, n, nv, sec): ...
    def cantar(s, m, b, i, texto, nv, sec): ...
    def cierre(s, m, b): return 2

    def construir(s, version, semilla=1):
        """Devuelve (mesa, duración en s, tiempos fuertes, secciones)."""
        forma = s.formas["completa" if version == "voz" else version]
        m = Mesa(s.bpm, s.tiempos, s.swing, s.unidad, semilla, s.kit, ligera=(version == "voz")); s.pistas(m); b = 0.0; T = s.tiempos
        for paso in forma:
            sec, nv = paso[0], paso[1]; con_mel = paso[2] if len(paso) > 2 else True; tramo = paso[3] if len(paso) > 3 else None
            if sec == "cierre":
                m.secciones.append((m.t(b), "final")); k = s.cierre(m, b); m.fuertes += [m.t(b + j * T) for j in range(k)]; b += k * T; continue
            arm = s.armonia[sec]; mel = [x.strip() for x in s.melodia.get(sec, "").split("|")] if s.melodia.get(sec) else []
            idx = list(range(len(arm)))[slice(*tramo)] if tramo else list(range(len(arm)))
            m.secciones.append((m.t(b), sec))
            for j, i in enumerate(idx):
                bajo, acorde = arm[i]; sig = arm[(i + 1) % len(arm)][0] if j + 1 < len(idx) else None
                s.k = i; m.fuertes.append(m.t(b)); s.acompanar(m, b, j, len(idx), bajo, acorde, sig, nv, sec); s.ritmo(m, b, j, len(idx), nv, sec)
                if con_mel and mel and i < len(mel) and mel[i]: s.cantar(m, b, i, mel[i], nv, sec)
                b += T
        return m, m.t(b), m.fuertes, m.secciones


def _hh(m, b, vel=(0.6, 0.4), paso=0.5, pista="bateria", pieza="hh", hasta=4.0):
    k = 0; x = 0.0
    while x < hasta - 1e-6:
        m.bat(pista, pieza, b + x, vel[k % len(vel)]); x += paso; k += 1


# ═══════════════════════════════════════════════════════════════════════════════════════════════════════
@pieza
class CafeTibio(Pieza):
    nombre, titulo = "cafe_tibio", "Café tibio"; bpm = 80; swing = 0.07; unidad = 0.25; kit = "lofi"; tonalidad = "Do mayor"
    caracter = "Lo-fi cálido y pausado: piano vertical, contrabajo, batería polvorienta y una guitarra que canta"
    uso = "Videos tranquilos, tutoriales, rutinas, detrás de cámaras"; instrumentos = "piano vertical, contrabajo, guitarra acústica, glockenspiel, batería"
    A = [("D2", "F3 A3 C4 E4"), ("G1", "F3 A3 B3 E4"), ("C2", "E3 G3 B3 D4"), ("A1", "G3 B3 C4 E4")] * 2
    B = [("F2", "A3 C4 E4 G4"), ("E2", "G3 B3 D4 E4"), ("D2", "F3 A3 C4 E4"), ("G1", "F3 A3 C4 D4")] * 2
    armonia = {"intro": [("C2", "E3 G3 B3 D4"), ("A1", "G3 B3 C4 E4")], "A": A, "B": B}
    melodia = {"A": "-:.5 A4:.5 C5:.5 E5:1 D5:.5 C5:1 | B4:1.5 A4:.5 G4:1 -:1 | -:.5 G4:.5 B4:.5 D5:1 C5:.5 B4:1 | A4:1.5 G4:.5 E4:2 |"
                    "-:.5 A4:.5 C5:.5 E5:1 G5:.5 E5:1 | D5:1.5 B4:.5 G4:1 -:1 | -:.5 E5:.5 D5:.5 B4:1 G4:.5 A4:1 | C5:2 -:2",
               "B": "A4:1 C5:1 E5:1.5 D5:.5 | B4:2 -:.5 G4:.5 B4:1 | A4:1 C5:1 F5:1.5 E5:.5 | D5:2 B4:2 |"
                    "A4:1 C5:1 E5:1 G5:1 | G5:1.5 E5:.5 D5:1 B4:1 | C5:1 A4:1 F4:1 A4:1 | G4:3 -:1"}
    formas = {"completa": [("intro", 0, False), ("A", 1), ("B", 2), ("A", 2), ("cierre", 2)], "30s": [("A", 2), ("cierre", 2)],
              "15s": [("A", 2, True, (4, 8)), ("cierre", 2)], "bucle": [("A", 2), ("B", 2)]}

    def pistas(s, m):
        m.pista("bateria", -20, rev=0.03, humano=(6, 0.08), hp_hz=35, grupo="bateria", fx=[LowpassFilter(9000), Compressor(threshold_db=-14, ratio=3, attack_ms=10, release_ms=90)])
        m.pista("bajo", -19.5, rev=0.0, humano=(6, 0.06), hp_hz=35, mono=True, grupo="bajo", fx=[LowpassFilter(2500)])
        m.pista("piano", -21.5, rev=0.14, humano=(9, 0.08), hp_hz=120, fx=[LowpassFilter(3600), Chorus(rate_hz=0.5, depth=0.12, mix=0.25)])
        m.pista("canto", -20.5, pan=0.12, rev=0.2, humano=(10, 0.07), hp_hz=150, grupo="melodia")
        m.pista("brillo", -29, pan=-0.2, rev=0.25, hp_hz=400, grupo="adorno")

    def acompanar(s, m, b, i, n, bajo, acorde, sig, nv, sec):
        ac = acorde.split(); r = midi(bajo)
        m.acorde("piano", "piano", ac, b, 1.6, 0.6, rasgueo=14); m.acorde("piano", "piano", ac[1:], b + 1.75, 1.1, 0.48, rasgueo=10)
        if i % 2: m.nota("piano", "piano", ac[2], b + 3.0, 0.5, 0.45); m.nota("piano", "piano", ac[3], b + 3.5, 0.5, 0.5)
        if sec == "intro": return
        m.nota("bajo", "contrabajo", r, b, 1.5, 0.85); m.nota("bajo", "contrabajo", r, b + 1.75, 0.6, 0.6); m.nota("bajo", "contrabajo", r + 7, b + 2.5, 0.9, 0.72)
        if sig: m.nota("bajo", "contrabajo", midi(sig) + (2 if i % 2 else -1), b + 3.5, 0.45, 0.6)

    def ritmo(s, m, b, i, n, nv, sec):
        if nv == 0:
            m.bat("bateria", "hh_pie", b + 1, 0.5); m.bat("bateria", "hh_pie", b + 3, 0.5)
            if i == n - 1: m.bat("bateria", "caja_seca", b + 3.5, 0.45); m.bat("bateria", "caja_seca", b + 3.75, 0.6)
            return
        for x, v in ((0, 0.85), (1.75, 0.55), (2.5, 0.75)): m.bat("bateria", "bombo", b + x, v)
        for x in (1, 3): m.bat("bateria", "aro" if (nv == 1 or m.ligera) else "caja_seca", b + x, 0.72)
        _hh(m, b, (0.6, 0.4))
        if nv == 2 and not m.ligera:
            m.bat("bateria", "hh", b + 1.75, 0.3); m.bat("bateria", "hh", b + 3.75, 0.32)
            if i % 4 == 3: m.bat("bateria", "hh_abierto", b + 3.5, 0.5, dur=0.45)
        if i == n - 1 and not m.ligera: m.bat("bateria", "caja_seca", b + 3.5, 0.4); m.bat("bateria", "caja_seca", b + 3.75, 0.55)

    def cantar(s, m, b, i, texto, nv, sec):
        m.frase("canto", "guitarra", b, texto, 0.74 + 0.06 * (i % 4 in (0, 2)), ligado=1.0)
        if nv == 2 and sec == "A" and i % 2 == 0: m.frase("brillo", "glock", b, texto, 0.5, octava=1)

    def cierre(s, m, b):
        m.acorde("piano", "piano", "C3 G3 B3 D4 E4".split(), b, 5.5, 0.6, rasgueo=38); m.nota("bajo", "contrabajo", "C2", b, 4.0, 0.8)
        m.frase("canto", "guitarra", b, "G4:.5 B4:.5 E5:3", 0.7, 1.0); m.nota("brillo", "glock", "G6", b + 1, 2, 0.45); m.bat("bateria", "hh_pie", b, 0.5)
        return 2


@pieza
class BuenPulso(Pieza):
    nombre, titulo = "buen_pulso", "Buen pulso"; bpm = 104; swing = 0.03; unidad = 0.25; tonalidad = "Mi menor (dórico)"
    caracter = "Funk seco y con ganas: bajo eléctrico que camina, guitarra en golpes cortos, piano eléctrico y batería apretada"
    uso = "Promos con energía, presentaciones de producto, antes y después"; instrumentos = "bajo eléctrico, guitarra eléctrica, piano eléctrico, piano, batería, pandereta, congas"
    A = [("E2", "D4 G4 B4"), ("E2", "D4 G4 B4"), ("A2", "C#4 E4 G4"), ("A2", "C#4 E4 G4")] * 2
    B = [("C3", "B3 E4 G4"), ("B2", "A3 D4 F#4"), ("A2", "G3 C4 E4"), ("B2", "A3 D#4 F#4")] * 2
    armonia = {"intro": A[:2], "A": A, "B": B}
    RIFF = ["E2:.75 E2:.25 -:.5 G2:.5 A2:.25 -:.25 B2:.5 D3:.5 E3:.25 D3:.25", "E2:.75 E2:.25 -:.5 D3:.5 E3:.5 -:.5 B2:.25 A2:.25 G2:.5",
            "A2:.75 A2:.25 -:.5 C#3:.5 E3:.25 -:.25 G3:.5 E3:.5 A2:.5", "A2:.75 A2:.25 -:.5 G2:.5 A2:.5 -:.5 B2:.25 C#3:.25 D3:.25 D#3:.25"]
    melodia = {"A": "-:.5 B4:.5 D5:.5 E5:1 D5:.5 B4:.5 A4:.5 | G4:.75 A4:.75 B4:.5 -:2 | -:.5 C#5:.5 E5:.5 G5:1 E5:.5 C#5:.5 B4:.5 | A4:.75 B4:.75 C#5:.5 -:2 |"
                    "-:.5 B4:.5 D5:.5 E5:1 G5:.5 E5:.5 D5:.5 | B4:.75 D5:.75 E5:.5 -:2 | -:.5 C#5:.5 E5:.5 A5:1 G5:.5 E5:.5 C#5:.5 | E5:1.5 D5:.5 B4:2",
               "B": "E5:1.5 G5:.5 B5:2 | A5:1 F#5:1 D5:2 | C5:1.5 E5:.5 G5:2 | F#5:1 D#5:1 B4:2 | E5:1.5 G5:.5 B5:2 | A5:1 F#5:1 D5:2 | C5:1.5 E5:.5 G5:2 | D#5:.5 F#5:.5 A5:1 B5:2"}
    formas = {"completa": [("intro", 0, False), ("A", 1), ("B", 2), ("A", 2), ("cierre", 2)], "30s": [("A", 2), ("B", 2, True, (4, 8)), ("cierre", 2)],
              "15s": [("A", 2, True, (4, 8)), ("B", 2, True, (6, 8)), ("cierre", 2)], "bucle": [("A", 2), ("B", 2)]}

    def pistas(s, m):
        m.pista("bateria", -18, rev=0.05, humano=(4, 0.07), hp_hz=35, grupo="bateria", fx=[Compressor(threshold_db=-14, ratio=2.5, attack_ms=12, release_ms=90)])
        m.pista("percu", -27, pan=0.25, rev=0.08, humano=(6, 0.1), hp_hz=180, grupo="bateria")
        m.pista("bajo", -18.5, rev=0.0, humano=(4, 0.06), hp_hz=35, mono=True, grupo="bajo", fx=[Compressor(threshold_db=-16, ratio=3, attack_ms=8, release_ms=120), LowpassFilter(4500)])
        m.pista("guitarra", -23, pan=-0.3, rev=0.06, humano=(5, 0.1), hp_hz=200)
        m.pista("teclas", -23.5, pan=0.28, rev=0.1, humano=(6, 0.08), hp_hz=160, fx=[Chorus(rate_hz=0.8, depth=0.15, mix=0.3)])
        m.pista("canto", -20.5, rev=0.12, humano=(6, 0.07), hp_hz=200, grupo="melodia")

    def acompanar(s, m, b, i, n, bajo, acorde, sig, nv, sec):
        ac = acorde.split(); r = midi(bajo)
        if sec == "B":
            sept = 11 if s.k % 4 == 0 else 10
            for x, st, d, v in ((0, 0, .7, .9), (.75, 0, .25, .6), (1.5, 12, .4, .7), (2.5, 7, .4, .8), (3.0, sept, .45, .7), (3.5, 12, .3, .75)): m.nota("bajo", "bajo", r + st, b + x, d, v)
        else: m.frase("bajo", "bajo", b, s.RIFF[s.k % 4], 0.85, ligado=0.8)
        if nv == 0: return
        for x, v in ((0.75, .7), (1.5, .75), (2.25, .5), (3.0, .75), (3.75, .5)): m.acorde("guitarra", "electrica_corta", ac, b + x, 0.2, v, rasgueo=5, sube=(x * 4) % 2 == 0)
        m.acorde("teclas", "epiano", ac, b, 0.45, 0.62); m.acorde("teclas", "epiano", ac, b + 2.5, 0.3, 0.55)
        if nv == 2 and i % 2: m.acorde("teclas", "epiano", [midi(x) + 12 for x in ac[1:]], b + 3.5, 0.4, 0.5)

    def ritmo(s, m, b, i, n, nv, sec):
        for x, v in ((0, .9), (0.75, .55), (2.5, .85)) + (((3.25, .6),) if i % 2 else ()): m.bat("bateria", "bombo", b + x, v)
        if nv == 0:
            _hh(m, b, (0.6, 0.35, 0.5, 0.35), 0.25)
            if i == n - 1:
                for k in range(4): m.bat("bateria", "caja", b + 3 + k * 0.25, 0.45 + 0.13 * k)
            else: m.bat("bateria", "aro", b + 1, 0.7); m.bat("bateria", "aro", b + 3, 0.7)
            return
        for x in (1, 3): m.bat("bateria", "aro" if m.ligera else "caja", b + x, 0.8)
        if not m.ligera:
            for x, v in ((1.75, .3), (2.25, .28), (3.75, .33)): m.bat("bateria", "fantasma", b + x, v)
        _hh(m, b, (0.62, 0.36, 0.5, 0.36), 0.25, hasta=3.5); m.bat("bateria", "hh_abierto", b + 3.5, 0.55, dur=0.45)
        if nv == 2 and not m.ligera:
            m.bat("percu", "pandereta", b + 1, 0.6); m.bat("percu", "pandereta", b + 3, 0.6)
            for x, pz, v in ((0.5, "conga_seca", .5), (1.5, "conga", .6), (2.75, "conga_seca", .5), (3.5, "conga", .6), (3.75, "tumba", .55)): m.bat("percu", pz, b + x, v)
        if i == n - 1 and not m.ligera:
            for k in range(3): m.bat("bateria", "caja", b + 3.25 + k * 0.25, 0.5 + 0.15 * k)
        if i == 0 and nv == 2: m.bat("bateria", "plato", b, 0.6)

    def cantar(s, m, b, i, texto, nv, sec):
        m.frase("canto", "piano", b, texto, 0.8, ligado=0.85); m.frase("canto", "piano", b, texto, 0.62, ligado=0.85, octava=-1)

    def cierre(s, m, b):
        for pz, v in (("bombo", .95), ("plato", .7), ("caja", .8)): m.bat("bateria", pz, b, v)
        m.nota("bajo", "bajo", "E2", b, 1.6, 0.95); m.acorde("teclas", "epiano", "D4 F#4 G4 B4".split(), b, 2.2, 0.7)
        m.acorde("guitarra", "electrica_corta", "D4 G4 B4".split(), b, 0.3, 0.8, rasgueo=6); m.nota("canto", "piano", "E5", b, 1.5, 0.8); m.nota("canto", "piano", "E4", b, 1.5, 0.7)
        return 1


@pieza
class TardeEnElBalcon(Pieza):
    nombre, titulo = "tarde_en_el_balcon", "Tarde en el balcón"; bpm = 132; tonalidad = "Re mayor"
    caracter = "Bossa suave: guitarra que acompaña, contrabajo, aro y shaker, y una flauta que canta sin prisa"
    uso = "Comida, viajes, estilo de vida, marcas con calma"; instrumentos = "guitarra acústica, contrabajo, flauta, piano, batería con aro, shaker"
    A = [("D2", "F#3 A3 C#4"), ("D2", "F#3 A3 C#4"), ("E2", "G3 B3 D4"), ("A1", "G3 C#4 E4"), ("F#2", "A3 C#4 E4"), ("B1", "A3 D#4 F#4"), ("E2", "G3 B3 D4"), ("A1", "G3 C#4 E4")]
    B = [("G2", "F#3 B3 D4"), ("G2", "G3 A#3 E4"), ("F#2", "A3 C#4 E4"), ("B1", "A3 D#4 F#4"), ("E2", "G3 B3 D4"), ("E2", "G#3 D4 E4"), ("A1", "G3 D4 E4"), ("A1", "G3 C#4 E4")]
    armonia = {"intro": A[:4], "A": A, "A2": A, "B": B}
    melodia = {"A": "-:1 F#5:1.5 E5:.5 C#5:1 | A4:2.5 -:.5 A4:.5 B4:.5 | D5:1.5 B4:.5 G4:1.5 A4:.5 | B4:1 A4:2 -:1 | -:1 A5:1.5 F#5:.5 E5:1 | D#5:2.5 -:.5 D#5:.5 E5:.5 | G5:1.5 E5:.5 D5:1.5 B4:.5 | C#5:1 E5:2 -:1",
               "A2": "-:1 F#5:1.5 E5:.5 C#5:1 | A4:2.5 -:.5 A4:.5 B4:.5 | D5:1.5 B4:.5 G4:1.5 A4:.5 | B4:1 A4:2 -:1 | -:1 A5:1.5 F#5:.5 E5:1 | D#5:2.5 -:.5 D#5:.5 E5:.5 | G5:1.5 E5:.5 D5:1 B4:1 | A4:1 C#5:1 D5:2",
               "B": "B4:1 D5:1 F#5:2 | A#4:1 D5:1 E5:2 | A4:1 C#5:1 E5:1.5 F#5:.5 | D#5:3 -:1 | G4:1 B4:1 D5:2 | G#4:1 B4:1 D5:1.5 E5:.5 | D5:2 E5:2 | C#5:3 -:1"}
    formas = {"completa": [("intro", 0, False), ("A", 1), ("A2", 1), ("B", 2), ("A2", 2), ("cierre", 2)], "30s": [("intro", 0, False, (0, 2)), ("A2", 2), ("B", 2, True, (4, 8)), ("cierre", 2)],
              "15s": [("intro", 0, False, (2, 4)), ("A2", 2, True, (4, 8)), ("cierre", 2)], "bucle": [("A", 2), ("B", 2)]}

    def pistas(s, m):
        m.pista("bateria", -23, rev=0.08, humano=(6, 0.08), hp_hz=40, grupo="bateria")
        m.pista("percu", -29.5, pan=0.3, rev=0.08, humano=(8, 0.12), hp_hz=300, grupo="bateria")
        m.pista("bajo", -19.5, rev=0.02, humano=(7, 0.06), hp_hz=35, mono=True, grupo="bajo", fx=[LowpassFilter(3000)])
        m.pista("guitarra", -20.5, pan=-0.22, rev=0.14, humano=(9, 0.09), hp_hz=100)
        m.pista("piano", -25, pan=0.25, rev=0.18, humano=(10, 0.08), hp_hz=180)
        m.pista("canto", -20, pan=0.08, rev=0.24, humano=(10, 0.05), hp_hz=220, grupo="melodia")

    def acompanar(s, m, b, i, n, bajo, acorde, sig, nv, sec):
        ac = acorde.split(); r = midi(bajo)
        for x, v in (((0, .7), (1.5, .6), (3.0, .65)) if i % 2 == 0 else ((0.5, .62), (2.0, .68), (3.5, .6))): m.acorde("guitarra", "guitarra", ac, b + x, 0.9, v, rasgueo=9)
        m.nota("guitarra", "guitarra", r + 12, b, 1.4, 0.6); m.nota("guitarra", "guitarra", r + 19 if r + 19 < midi(ac[0]) else r + 12, b + 2, 1.4, 0.55)
        if sec == "intro" and i < 2: return
        q = r + 7 if r + 7 <= midi("E2") + 7 else r - 5
        m.nota("bajo", "contrabajo", r, b, 1.4, 0.8); m.nota("bajo", "contrabajo", r, b + 1.5, 0.45, 0.55); m.nota("bajo", "contrabajo", q, b + 2, 1.4, 0.75); m.nota("bajo", "contrabajo", q, b + 3.5, 0.45, 0.55)
        if nv == 2 and not m.ligera and i % 2 == 1: m.acorde("piano", "piano", [midi(x) + 12 for x in ac], b + 2.5, 1.2, 0.5, rasgueo=22)

    def ritmo(s, m, b, i, n, nv, sec):
        for k in range(8): m.bat("percu", "shaker" if k % 2 == 0 else "shaker_sube", b + k * 0.5, 0.55 if k % 2 == 0 else 0.4)
        if nv == 0 and i < 2: return
        for x in ((0, 1.5, 3) if i % 2 == 0 else (1, 2.5)): m.bat("bateria", "aro", b + x, 0.66)
        for x, v in ((0, .55), (1.5, .4), (2, .5), (3.5, .4)): m.bat("bateria", "bombo", b + x, v)
        if nv >= 1 and not m.ligera: _hh(m, b, (0.42, 0.3))

    def cantar(s, m, b, i, texto, nv, sec):
        m.frase("canto", "flauta", b, texto, 0.74 + 0.05 * (i % 2 == 0), ligado=1.02)

    def cierre(s, m, b):
        for k, nn in enumerate("D3 A3 F#4 A4 C#5 E5".split()): m.nota("guitarra", "guitarra", nn, b + k * 0.5, 6 - k * 0.5, 0.62)
        m.nota("bajo", "contrabajo", "D2", b, 5, 0.8); m.nota("canto", "flauta", "F#5", b + 0.5, 4.5, 0.66); m.bat("bateria", "aro", b, 0.6); m.bat("percu", "shaker", b, 0.5)
        m.acorde("piano", "piano", "F#4 A4 C#5 E5".split(), b + 3, 3, 0.45, rasgueo=40)
        return 2


@pieza
class CartaSinEnviar(Pieza):
    nombre, titulo = "carta_sin_enviar", "Carta sin enviar"; bpm = 76; tonalidad = "La menor / Do mayor"
    caracter = "Piano íntimo: una mano que arpegia y otra que canta, con cellos que entran al final"
    uso = "Historias personales, testimonios propios, cierres emotivos"; instrumentos = "piano vertical, sección de cellos"
    _m = {"Am": "A2 E3 A3 C4 E4 C4 A3 E3", "F": "F2 C3 F3 A3 C4 A3 F3 C3", "C": "C3 G3 C4 E4 G4 E4 C4 G3", "G/B": "B2 G3 B3 D4 G4 D4 B3 G3", "G": "G2 D3 G3 B3 D4 B3 G3 D3", "Em": "E2 B2 E3 G3 B3 G3 E3 B2"}
    A = [("A2", _m["Am"]), ("F2", _m["F"]), ("C3", _m["C"]), ("B2", _m["G/B"]), ("A2", _m["Am"]), ("F2", _m["F"]), ("C3", _m["C"]), ("G2", _m["G"])]
    B = [("F2", _m["F"]), ("G2", _m["G"]), ("E2", _m["Em"]), ("A2", _m["Am"]), ("F2", _m["F"]), ("G2", _m["G"]), ("C3", _m["C"]), ("C3", _m["C"])]
    armonia = {"intro": A[:2], "A": A, "B": B, "A3": A}
    melodia = {"A": "E5:1.5 D5:.5 C5:1 E5:1 | A5:2 G5:1 F5:1 | E5:1.5 D5:.5 C5:1 G4:1 | D5:3 -:1 | E5:1.5 D5:.5 C5:1 E5:1 | A5:1.5 C6:.5 B5:1 A5:1 | G5:2 E5:1 C5:1 | D5:2 B4:2",
               "B": "C5:1 F5:1 A5:1.5 G5:.5 | G5:1 D5:1 B4:2 | B4:1 E5:1 G5:1.5 E5:.5 | E5:2 C5:2 | C5:1 F5:1 A5:1 C6:1 | B5:1.5 A5:.5 G5:1 D5:1 | E5:2 G5:2 | C5:4"}
    melodia["A3"] = melodia["A"]
    formas = {"completa": [("intro", 0, False), ("A", 1), ("B", 2), ("A3", 2, True, (4, 8)), ("cierre", 2)], "30s": [("A", 1, True, (2, 8)), ("cierre", 2)],
              "15s": [("A", 1, True, (2, 4)), ("cierre", 2)], "bucle": [("A", 1), ("B", 2)]}

    def pistas(s, m):
        m.pista("izquierda", -21.5, pan=-0.1, rev=0.2, humano=(11, 0.09), hp_hz=60, fx=[HighShelfFilter(cutoff_frequency_hz=2500, gain_db=6.0)])
        m.pista("canto", -19.5, pan=0.1, rev=0.24, humano=(12, 0.06), hp_hz=150, grupo="melodia", fx=[HighShelfFilter(cutoff_frequency_hz=2500, gain_db=7.0)])
        m.pista("cellos", -27, rev=0.3, humano=(20, 0.04), hp_hz=60, grupo="adorno", fx=[LowpassFilter(3500)])

    def acompanar(s, m, b, i, n, bajo, acorde, sig, nv, sec):
        for k, nn in enumerate(acorde.split()): m.nota("izquierda", "piano", nn, b + k * 0.5, 1.4 if k else 3.8, (0.62 if k == 0 else 0.42 + 0.06 * (k == 4)) + 0.06 * (nv == 2))
        if nv == 2 or sec == "A3":
            r = midi(bajo); r = r if r >= midi("C2") else r + 12
            m.nota("cellos", "cellos", r, b, 4.1, 0.5); m.nota("cellos", "cellos", r + 7, b, 4.1, 0.45)
        if m.ligera and i % 2 == 0: m.nota("izquierda", "piano", midi(acorde.split()[4]) + 12, b + 2, 2, 0.4)

    def cantar(s, m, b, i, texto, nv, sec):
        v = (0.7, 0.8, 0.76, 0.66)[i % 4] + 0.05 * (nv == 2); m.frase("canto", "piano", b, texto, v, ligado=1.05)
        if sec == "A3": m.frase("canto", "piano", b, texto, v - 0.18, ligado=1.05, octava=-1)

    def cierre(s, m, b):
        m.frenar(b + 1, b + 8, 1.9)
        for k, nn in enumerate("F2 C3 F3 A3 C4 A3 F3 C3".split()): m.nota("izquierda", "piano", nn, b + k * 0.5, 1.4, 0.5 - 0.02 * k)
        m.frase("canto", "piano", b, "A5:1 G5:1 E5:1 D5:1", 0.66, 1.05)
        m.acorde("izquierda", "piano", "C2 G2 E3 G3 C4".split(), b + 4, 7, 0.55, rasgueo=55); m.nota("canto", "piano", "C5", b + 4.25, 6, 0.6); m.nota("canto", "piano", "E5", b + 4.6, 6, 0.5)
        m.nota("cellos", "cellos", "C2", b + 4, 5, 0.45); m.nota("cellos", "cellos", "G2", b + 4, 5, 0.4)
        return 2


@pieza
class DiaDeFeria(Pieza):
    nombre, titulo = "dia_de_feria", "Día de feria"; bpm = 116; tonalidad = "Sol mayor"
    caracter = "Acústica alegre: guitarra rasgueada, bombo que pisa, chasquidos y pandereta, y una melodía de marimba y campanitas"
    uso = "Promos alegres, lanzamientos, anuncios de oferta, videos de comunidad"; instrumentos = "guitarra acústica, contrabajo, marimba, glockenspiel, bombo, chasquidos, pandereta, shaker"
    _c = {"G": ("G2", "G2 B2 D3 G3 B3 G4"), "D": ("D2", "D3 A3 D4 F#4"), "Em": ("E2", "E2 B2 E3 G3 B3 E4"), "C": ("C2", "C3 E3 G3 C4 E4")}
    A = list(map(_c.get, "G D Em C G D Em C".split())); B = list(map(_c.get, "C G D Em C G D D".split()))
    armonia = {"intro": A[:4], "A": A, "B": B}
    melodia = {"A": "D5:.5 G5:1 G5:.5 E5:.5 D5:.5 B4:1 | D5:.5 F#5:1 F#5:.5 E5:.5 D5:.5 A4:1 | B4:.5 E5:1 E5:.5 D5:.5 B4:.5 G4:1 | C5:.5 E5:.5 G5:1 E5:1 -:1 |"
                    "D5:.5 G5:1 G5:.5 E5:.5 D5:.5 B4:1 | D5:.5 F#5:1 F#5:.5 A5:.5 F#5:.5 D5:1 | E5:.5 G5:1 G5:.5 F#5:.5 E5:.5 D5:1 | C5:1 D5:1 E5:1 G5:1",
               "B": "E5:1.5 G5:.5 E5:2 | D5:1.5 G5:.5 B5:2 | A5:1.5 F#5:.5 D5:2 | E5:1 G5:1 B5:2 | C6:1.5 B5:.5 G5:2 | B5:1.5 A5:.5 G5:2 | A5:1 F#5:1 D5:1 F#5:1 | A5:3 -:1"}
    formas = {"completa": [("intro", 0, False), ("A", 1), ("B", 2), ("A", 2), ("cierre", 2)], "30s": [("A", 2), ("B", 2, True, (4, 8)), ("cierre", 2)],
              "15s": [("intro", 0, False, (2, 4)), ("A", 2, True, (4, 8)), ("cierre", 2)], "bucle": [("A", 2), ("B", 2)]}

    def pistas(s, m):
        m.pista("bateria", -20.5, rev=0.07, humano=(6, 0.07), hp_hz=35, grupo="bateria", fx=[Compressor(threshold_db=-14, ratio=3, attack_ms=10, release_ms=90)])
        m.pista("palmas", -23.5, pan=0.1, rev=0.12, humano=(9, 0.1), hp_hz=250, grupo="bateria")
        m.pista("percu", -28, pan=-0.3, rev=0.08, humano=(8, 0.12), hp_hz=300, grupo="bateria")
        m.pista("bajo", -19.5, rev=0.0, humano=(6, 0.06), hp_hz=35, mono=True, grupo="bajo", fx=[LowpassFilter(3000)])
        m.pista("guitarra", -20, pan=-0.15, rev=0.1, humano=(7, 0.09), hp_hz=95, fx=[Compressor(threshold_db=-18, ratio=2.5, attack_ms=15, release_ms=120)])
        m.pista("canto", -21, pan=0.15, rev=0.18, humano=(8, 0.07), hp_hz=200, grupo="melodia")
        m.pista("brillo", -25, pan=-0.1, rev=0.22, humano=(8, 0.07), hp_hz=500, grupo="melodia")

    def acompanar(s, m, b, i, n, bajo, acorde, sig, nv, sec):
        ac = acorde.split(); r = midi(bajo)
        for x, v, baja in ((0, .8, True), (1, .68, True), (1.5, .5, False), (2.5, .55, False), (3, .7, True), (3.5, .5, False)):
            m.acorde("guitarra", "guitarra", ac if baja else ac[-4:], b + x, 1.0, v, rasgueo=11 if baja else 8, sube=baja)
        if sec == "intro" and i < 2: return
        m.nota("bajo", "contrabajo", r, b, 1.4, 0.85); m.nota("bajo", "contrabajo", r, b + 2, 1.0, 0.75); m.nota("bajo", "contrabajo", r + 7, b + 3.5, 0.45, 0.6)

    def ritmo(s, m, b, i, n, nv, sec):
        if sec == "intro" and i < 2: return
        for x, v in ((0, .9), (2, .85), (2.5, .5)): m.bat("bateria", "bombo", b + x, v)
        for x in (1, 3):
            m.bat("palmas", "chasquido", b + x, 0.8)
            if not m.ligera: m.bat("palmas", "pandereta", b + x, 0.6)
        if nv == 2 and not m.ligera:
            for k in range(8): m.bat("percu", "shaker" if k % 2 == 0 else "shaker_sube", b + k * 0.5, 0.55 if k % 2 == 0 else 0.4)
        if i == n - 1 and nv >= 1 and not m.ligera:
            for x in (3, 3.5): m.bat("palmas", "chasquido", b + x + 0.25, 0.6)

    def cantar(s, m, b, i, texto, nv, sec):
        m.frase("canto", "marimba", b, texto, 0.78, ligado=1.0)
        if nv == 2 or sec == "B": m.frase("brillo", "glock", b, texto, 0.55, octava=1)

    def cierre(s, m, b):
        m.acorde("guitarra", "guitarra", "G2 B2 D3 G3 B3 G4".split(), b, 5, 0.85, rasgueo=26); m.nota("bajo", "contrabajo", "G1", b, 3, 0.85)
        m.bat("bateria", "bombo", b, 0.9); m.bat("palmas", "pandereta", b, 0.7); m.bat("palmas", "chasquido", b, 0.8)
        m.acorde("canto", "marimba", "B4 D5 G5".split(), b, 3, 0.75, rasgueo=30); m.nota("brillo", "glock", "G6", b + 0.5, 3, 0.5)
        return 2


@pieza
class LucesBajas(Pieza):
    nombre, titulo = "luces_bajas", "Luces bajas"; bpm = 120; tonalidad = "La menor"
    caracter = "House elegante: bombo a negras, platillo al aire, piano eléctrico que respira con el bombo y un piano que deja caer pocas notas"
    uso = "Moda, tecnología, producto en cámara lenta, promos nocturnas"; instrumentos = "piano eléctrico (síntesis), colchón y sub (síntesis), piano vertical, batería, shaker, chasquidos"
    A = [("A1", "G3 B3 C4 E4"), ("F1", "G3 A3 C4 E4"), ("C2", "G3 B3 C4 E4"), ("G1", "G3 B3 D4 E4")] * 2
    B = [("D2", "F3 A3 C4 E4"), ("E2", "G3 B3 D4 E4"), ("F2", "A3 C4 E4 G4"), ("G2", "G3 B3 D4 G4")] * 2
    armonia = {"intro": A[:4], "A": A, "B": B, "puente": A[:4]}
    melodia = {"A": "-:2.5 E5:.5 G5:.5 A5:.5 | A5:2 -:.5 G5:.5 E5:.5 C5:.5 | -:2.5 D5:.5 E5:.5 G5:.5 | G5:1.5 E5:.5 D5:2 | -:2.5 E5:.5 G5:.5 A5:.5 | C6:2 -:.5 B5:.5 A5:.5 G5:.5 | -:2.5 E5:.5 G5:.5 B5:.5 | A5:1.5 G5:.5 E5:2",
               "B": "F5:1.5 E5:.5 D5:1 A4:1 | G5:1.5 E5:.5 D5:1 B4:1 | A5:1.5 G5:.5 E5:1 C5:1 | D5:2 B4:2 | F5:1.5 E5:.5 D5:1 A4:1 | G5:1.5 E5:.5 D5:1 B4:1 | A5:1.5 G5:.5 E5:1 C5:1 | D5:1 G5:1 B5:2",
               "puente": "-:2.5 E5:.5 G5:.5 A5:.5 | A5:2 -:.5 G5:.5 E5:.5 C5:.5 | -:2.5 D5:.5 E5:.5 G5:.5 | G5:1.5 E5:.5 D5:2"}
    formas = {"completa": [("intro", 0, False), ("A", 1), ("B", 2), ("puente", -1), ("A", 2), ("cierre", 2)], "30s": [("A", 2), ("B", 2, True, (4, 8)), ("cierre", 2)],
              "15s": [("intro", 0, False, (2, 4)), ("A", 2, True, (4, 8)), ("cierre", 2)], "bucle": [("A", 2), ("B", 2)]}

    def pistas(s, m):
        m.pista("bateria", -17.5, rev=0.04, humano=(2.5, 0.05), hp_hz=30, grupo="bateria", fx=[Compressor(threshold_db=-12, ratio=2.5, attack_ms=15, release_ms=80)])
        m.pista("percu", -26.5, pan=0.2, rev=0.1, humano=(5, 0.12), hp_hz=300, grupo="bateria")
        m.pista("bajo", -20.5, rev=0.0, humano=(2, 0.04), hp_hz=30, mono=True, grupo="bajo", fx=[LowpassFilter(900)])
        m.pista("teclas", -21.5, rev=0.16, humano=(5, 0.07), hp_hz=150, fx=[Chorus(rate_hz=0.6, depth=0.2, mix=0.35), LowpassFilter(5000)])
        m.pista("colchon", -27, rev=0.3, humano=(0, 0.02), hp_hz=200)
        m.pista("canto", -20.5, rev=0.2, humano=(8, 0.07), hp_hz=250, grupo="melodia", fx=[Delay(delay_seconds=0.375, feedback=0.28, mix=0.2)])

    def acompanar(s, m, b, i, n, bajo, acorde, sig, nv, sec):
        ac = acorde.split(); r = midi(bajo); r = r + 12 if r < midi("A1") else r
        m.acorde("teclas", "epiano", ac, b, 1.4, 0.62); m.acorde("teclas", "epiano", ac, b + 1.5, 1.1, 0.5); m.acorde("teclas", "epiano", ac[1:], b + 2.75, 1.1, 0.5)
        if nv != 0: m.acorde("colchon", "colchon", [midi(ac[0]) + 12, midi(ac[2]) + 12, midi(ac[3]) + 12], b, 3.9, 0.6)
        if nv >= 1:
            for x in (0.5, 1.5, 2.5, 3.5): m.nota("bajo", "sub", r, b + x, 0.42, 0.85)
            if i % 2: m.nota("bajo", "sub", r + 12, b + 3.75, 0.2, 0.7)
        elif nv == -1: m.nota("bajo", "sub", r, b, 3.6, 0.7)

    def ritmo(s, m, b, i, n, nv, sec):
        if nv == -1:
            for k in range(8): m.bat("percu", "shaker" if k % 2 == 0 else "shaker_sube", b + k * 0.5, 0.5 if k % 2 == 0 else 0.38)
            if i == n - 1:
                for k in range(8): m.bat("bateria", "caja_seca", b + 2 + k * 0.25, 0.3 + 0.07 * k)
            return
        for x in range(4): m.bat("bateria", "bombo", b + x, 0.92)
        m.bombear("teclas", [x for x in range(int(b), int(b) + 4)], -5.5, 230); m.pistas["teclas"]["bombeo_ac"] = True
        for x in (0.5, 1.5, 2.5, 3.5): m.bat("bateria", "hh_abierto", b + x, 0.5, dur=0.3)
        if nv >= 1:
            for x in (1, 3):
                m.bat("bateria", "aro" if m.ligera else "caja_seca", b + x, 0.6); m.bat("percu", "chasquido", b + x, 0.7)
        if nv == 2 and not m.ligera:
            _hh(m, b, (0.2, 0.34, 0.2, 0.3), 0.25)
            for k in range(8): m.bat("percu", "shaker" if k % 2 == 0 else "shaker_sube", b + k * 0.5, 0.5 if k % 2 == 0 else 0.38)
        if i == 0 and nv == 2: m.bat("bateria", "plato", b, 0.55)

    def cantar(s, m, b, i, texto, nv, sec):
        m.frase("canto", "piano", b, texto, 0.76, ligado=0.95)
        if nv == 2 and sec == "A": m.frase("canto", "piano", b, texto, 0.55, ligado=0.95, octava=1)

    def cierre(s, m, b):
        m.bat("bateria", "bombo", b, 0.95); m.bat("bateria", "plato", b, 0.65); m.acorde("teclas", "epiano", "G3 B3 C4 E4".split(), b, 5, 0.7); m.nota("bajo", "sub", "A1", b, 2.5, 0.9)
        m.acorde("colchon", "colchon", "A3 C4 E4 B4".split(), b, 4.5, 0.6); m.nota("canto", "piano", "A5", b, 4, 0.75); m.nota("canto", "piano", "E5", b, 4, 0.6)
        return 2


@pieza
class PasoAPaso(Pieza):
    nombre, titulo = "paso_a_paso", "Paso a paso"; bpm = 96; tonalidad = "Do mayor"
    caracter = "Electrónica tranquila: marimba que no para, cuerda pulsada que comenta, colchón suave y un pulso discreto"
    uso = "Tutoriales, explicaciones en pantalla, demos de producto: acompaña sin distraer"; instrumentos = "marimba, cuerda pulsada, colchón y sub (síntesis), batería suave, shaker"
    _o = {"C": ("C2", "C4 G4 E5 G4 D5 G4 E5 G4"), "Am": ("A1", "A3 G4 E5 G4 C5 G4 E5 G4"), "F": ("F2", "F4 A4 E5 A4 C5 A4 E5 A4"), "G": ("G2", "G4 B4 D5 B4 G5 B4 D5 B4"),
          "Em": ("E2", "E4 G4 D5 G4 B4 G4 D5 G4"), "Gs": ("G2", "G4 C5 D5 C5 G5 B4 D5 B4")}
    A = list(map(_o.get, "C Am F G C Am F G".split())); B = list(map(_o.get, "Am Em F Gs Am Em F Gs".split()))
    armonia = {"intro": A[:4], "A": A, "B": B}
    melodia = {"A": "-:1 E5:1 G5:1.5 E5:.5 | D5:1 C5:1 A4:2 | -:1 C5:1 E5:1.5 C5:.5 | B4:1 D5:1 G4:2 | -:1 E5:1 G5:1.5 A5:.5 | G5:1 E5:1 C5:2 | -:1 A4:1 C5:1.5 E5:.5 | D5:2 B4:2",
               "B": "C5:1.5 E5:.5 A5:2 | G5:1.5 E5:.5 B4:2 | A4:1.5 C5:.5 F5:2 | E5:1 D5:1 B4:2 | C5:1.5 E5:.5 A5:2 | B5:1.5 G5:.5 E5:2 | A5:1 G5:1 E5:1 C5:1 | D5:3 -:1"}
    formas = {"completa": [("intro", 0, False), ("A", 1), ("B", 2), ("A", 2), ("cierre", 2)], "30s": [("intro", 0, False, (2, 4)), ("A", 2), ("cierre", 2)],
              "15s": [("A", 2, True, (4, 8)), ("cierre", 2)], "bucle": [("A", 2), ("B", 2)]}

    def pistas(s, m):
        m.pista("bateria", -22.5, rev=0.06, humano=(4, 0.06), hp_hz=35, grupo="bateria")
        m.pista("percu", -29, pan=0.25, rev=0.1, humano=(7, 0.12), hp_hz=300, grupo="bateria")
        m.pista("bajo", -21.5, rev=0.0, humano=(2, 0.04), hp_hz=30, mono=True, grupo="bajo", fx=[LowpassFilter(700)])
        m.pista("marimba", -21, pan=-0.18, rev=0.16, humano=(6, 0.1), hp_hz=150)
        m.pista("colchon", -26.5, rev=0.3, humano=(0, 0.02), hp_hz=200)
        m.pista("canto", -21.5, pan=0.2, rev=0.26, humano=(8, 0.07), hp_hz=200, grupo="melodia", fx=[Delay(delay_seconds=0.3125, feedback=0.25, mix=0.18)])

    def acompanar(s, m, b, i, n, bajo, acorde, sig, nv, sec):
        ns = acorde.split(); r = midi(bajo)
        for k, nn in enumerate(ns): m.nota("marimba", "marimba", nn, b + k * 0.5, 0.5, 0.66 if k % 2 == 0 else 0.48)
        if sec == "intro" and i < 2: return
        m.acorde("colchon", "colchon", [ns[0], ns[1], ns[2]], b, 3.9, 0.6)
        m.nota("bajo", "sub", r, b, 2.3, 0.8); m.nota("bajo", "sub", r, b + 2.5, 1.3, 0.7)

    def ritmo(s, m, b, i, n, nv, sec):
        if nv == 0: return
        m.bat("bateria", "bombo", b, 0.75); m.bat("bateria", "bombo", b + 2.5, 0.6); m.bat("bateria", "aro", b + 1, 0.55); m.bat("bateria", "aro", b + 3, 0.55)
        if not m.ligera:
            for k in range(8): m.bat("percu", "shaker" if k % 2 == 0 else "shaker_sube", b + k * 0.5, 0.5 if k % 2 == 0 else 0.36)
        if nv == 2 and not m.ligera: _hh(m, b, (0.4, 0.28))

    def cantar(s, m, b, i, texto, nv, sec):
        m.frase("canto", "pulsada", b, texto, 0.75, ligado=1.0)

    def cierre(s, m, b):
        for k, nn in enumerate("G4 C5 D5 C5 G5 B4 D5 B4".split()): m.nota("marimba", "marimba", nn, b + k * 0.5, 0.5, 0.6 - 0.02 * k)
        m.nota("bajo", "sub", "G2", b, 3.6, 0.75); m.acorde("colchon", "colchon", "G4 C5 D5".split(), b, 3.9, 0.55); m.bat("bateria", "bombo", b, 0.7); m.bat("bateria", "aro", b + 1, 0.5); m.bat("bateria", "aro", b + 3, 0.5)
        m.frase("canto", "pulsada", b, "D5:1 E5:1 G5:1 B4:1", 0.7)
        m.acorde("marimba", "marimba", "C4 G4 E5".split(), b + 4, 3, 0.7, rasgueo=28); m.nota("canto", "pulsada", "C5", b + 4, 3, 0.75); m.nota("bajo", "sub", "C2", b + 4, 2.5, 0.8)
        m.acorde("colchon", "colchon", "E4 G4 D5".split(), b + 4, 3.5, 0.55); m.bat("bateria", "bombo", b + 4, 0.75)
        return 3


@pieza
class CalleArriba(Pieza):
    nombre, titulo = "calle_arriba", "Calle arriba"; bpm = 96; tonalidad = "La menor"
    caracter = "Latino moderno: bombo a negras con el aro en contratiempo, bajo eléctrico en tresillo, guitarra arpegiada, congas, güiro y marimba al frente"
    uso = "Promos con sabor, comida, moda urbana, anuncios de evento"; instrumentos = "guitarra acústica, bajo eléctrico, marimba, batería, congas, bongós, güiro, shaker"
    _g = {"Am": ("A1", "A2 E3 A3 C4 E4 C4 A3 E3"), "Dm": ("D2", "D3 A3 D4 F4 A4 F4 D4 A3"), "G": ("G1", "G2 D3 G3 B3 D4 B3 G3 D3"), "CE": ("C2", "C3 G3 C4 E4 E2 B2 E3 G#3"),
          "F": ("F1", "F2 C3 F3 A3 C4 A3 F3 C3"), "Em": ("E2", "E2 B2 E3 G3 B3 G3 E3 B2"), "E7": ("E2", "E2 B2 E3 G#3 D4 G#3 E3 B2")}
    A = list(map(_g.get, "Am Dm G CE Am Dm G CE".split())); B = list(map(_g.get, "F G Em Am F G E7 E7".split()))
    armonia = {"intro": A[:2], "A": A, "B": B}
    melodia = {"A": "E5:.75 E5:.75 C5:.5 A4:1 C5:1 | D5:.75 D5:.75 F5:.5 A5:1 F5:1 | D5:.75 D5:.75 B4:.5 G4:1 B4:1 | C5:.75 E5:.75 G5:.5 G#5:1 B5:1 |"
                    "A5:.75 A5:.75 E5:.5 C5:1 E5:1 | F5:.75 F5:.75 D5:.5 A4:1 D5:1 | G5:.75 G5:.75 D5:.5 B4:1 D5:1 | E5:1 G5:1 E5:1 D5:1",
               "B": "A5:1.5 F5:.5 C5:2 | B5:1.5 G5:.5 D5:2 | G5:1.5 E5:.5 B4:2 | A4:1 C5:1 E5:2 | A5:1.5 F5:.5 C5:2 | B5:1.5 G5:.5 D5:2 | G#5:1 B5:1 D6:2 | E6:1 D6:1 B5:1 G#5:1"}
    formas = {"completa": [("intro", 0, False), ("A", 1), ("B", 2), ("A", 2), ("cierre", 2)], "30s": [("intro", 0, False), ("A", 2), ("cierre", 2)],
              "15s": [("intro", 0, False, (1, 2)), ("A", 2, True, (4, 8)), ("cierre", 2)], "bucle": [("A", 2), ("B", 2)]}

    def pistas(s, m):
        m.pista("bateria", -18, rev=0.05, humano=(3.5, 0.06), hp_hz=32, grupo="bateria", fx=[Compressor(threshold_db=-13, ratio=2.5, attack_ms=12, release_ms=90)])
        m.pista("percu", -24.5, pan=0.28, rev=0.1, humano=(7, 0.1), hp_hz=150, grupo="bateria")
        m.pista("bajo", -18.5, rev=0.0, humano=(4, 0.06), hp_hz=32, mono=True, grupo="bajo", fx=[Compressor(threshold_db=-16, ratio=3, attack_ms=8, release_ms=120), LowpassFilter(3500)])
        m.pista("guitarra", -21.5, pan=-0.25, rev=0.14, humano=(7, 0.09), hp_hz=110)
        m.pista("canto", -20, pan=0.1, rev=0.18, humano=(7, 0.07), hp_hz=200, grupo="melodia")
        m.pista("brillo", -27, pan=-0.1, rev=0.2, hp_hz=300, grupo="adorno")

    def acompanar(s, m, b, i, n, bajo, acorde, sig, nv, sec):
        ns = acorde.split(); r = midi(bajo); r = r + 12 if r < midi("E1") + 3 else r
        for k, nn in enumerate(ns): m.nota("guitarra", "guitarra", nn, b + k * 0.5, 1.3, 0.72 if k % 4 == 0 else 0.55)
        if sec == "intro": return
        r2 = midi("E2") if ns[4] == "E2" else r
        for x, rr, st, v in ((0, r, 0, .9), (0.75, r, 0, .65), (1.5, r, 7, .75), (2, r2, 0, .85), (2.75, r2, 0, .65), (3.5, r2, 12 if i % 2 else 7, .75)): m.nota("bajo", "bajo", rr + st, b + x, 0.5, v)

    def ritmo(s, m, b, i, n, nv, sec):
        m.bat("percu", "guiro_largo", b, 0.6); m.bat("percu", "guiro", b + 1, 0.5); m.bat("percu", "guiro_largo", b + 2, 0.6); m.bat("percu", "guiro", b + 3, 0.5)
        if nv == 0:
            if i == n - 1:
                for k, pz in enumerate(("bongo_agudo", "bongo_agudo", "bongo_grave", "bongo_agudo", "bongo_grave", "bongo_grave")): m.bat("percu", pz, b + 2.5 + k * 0.25, 0.5 + 0.07 * k)
            return
        for x in range(4): m.bat("bateria", "bombo", b + x, 0.88)
        for x, v in ((0.75, .7), (1.5, .78), (2.75, .68), (3.5, .78)): m.bat("bateria", "aro" if (nv == 1 or m.ligera) else "caja_seca", b + x, v)
        if nv == 2 and not m.ligera:
            _hh(m, b, (0.45, 0.3))
            for x, pz, v in ((0.5, "conga_seca", .5), (1.0, "conga", .6), (1.75, "conga_seca", .45), (2.5, "conga", .6), (3.0, "tumba", .65), (3.5, "tumba", .55)): m.bat("percu", pz, b + x, v)
            if i == 0: m.bat("bateria", "plato", b, 0.55)
        if i == n - 1 and not m.ligera:
            for k, pz in enumerate(("bongo_agudo", "bongo_grave", "bongo_agudo", "bongo_grave")): m.bat("percu", pz, b + 3 + k * 0.25, 0.55 + 0.1 * k)

    def cantar(s, m, b, i, texto, nv, sec):
        m.frase("canto", "marimba", b, texto, 0.8, ligado=1.0)
        if nv == 2: m.frase("brillo", "piano", b, texto, 0.5, ligado=0.9, octava=-1)

    def cierre(s, m, b):
        for pz, v in (("bombo", .95), ("plato", .65), ("caja_seca", .8)): m.bat("bateria", pz, b, v)
        m.nota("bajo", "bajo", "A1", b, 2, 0.95); m.acorde("guitarra", "guitarra", "A2 E3 A3 C4 E4 A4".split(), b, 4, 0.85, rasgueo=22)
        m.acorde("canto", "marimba", "A4 C5 E5".split(), b, 3, 0.8, rasgueo=25); m.bat("percu", "tumba", b, 0.7)
        return 2

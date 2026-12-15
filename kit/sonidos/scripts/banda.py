#!/usr/bin/env python3
"""La banda: instrumentos reales (muestras CC0) y unos pocos sintetizados, tocados nota por nota, y la mesa de mezcla.

Instrumentos grabados: piano vertical, marimba, glockenspiel, xilófono, arpa, flauta y cellos (VSCO 2 CE);
bajo eléctrico, contrabajo, guitarra acústica y guitarra eléctrica (Karoryfer); batería y percusión latina (Virtuosity Drums).
Sintetizados aquí: piano eléctrico, colchón, sub y cuerda pulsada.
"""
import os, re, glob
from fractions import Fraction
import numpy as np
import soundfile as sf
from scipy.signal import resample_poly
from motor import SR, RAIZ, estereo, lin, db, hp, lp, pico_real, env_rms
import instrumentos as I
from instrumentos import midi, hz

VSCO, INST = I.VSCO, I.INST
BAT = os.path.join(INST, "virtuosity_drums", "Samples")
ORDEN = {"pp": 0, "p": 1, "mp": 2, "mf": 3, "f": 4, "ff": 5}
_mapas, _notas, _rr = {}, {}, {}


def _nm(letra, bemol, octava, corr=0):
    return I.NOTAS[letra.upper()] + (-1 if bemol in ("b",) else 1 if bemol in ("#", "s") else 0) + 12 * (int(octava) + 1) + corr


def mapa(inst):
    """[(midi, capa, ruta)] de un instrumento grabado."""
    if inst in _mapas: return _mapas[inst]
    K = os.path.join(INST, "karoryfer."); out = []
    def reco(patron, rx, corr=0, capa=lambda g: 0):
        for p in sorted(glob.glob(patron)):
            g = re.search(rx, os.path.basename(p))
            if g: out.append((_nm(g.group(1), g.group(2), g.group(3), corr), capa(g), p))
    if inst == "bajo": reco(K + "growlybass/sustain/*.wav", r"^([a-g])(b?)(\d)_(pp|p|f|ff)_rr\d", -12, lambda g: ORDEN[g.group(4)])
    elif inst == "contrabajo": reco(K + "meatbass/Samples/pizz/*.wav", r"^([a-g])(b?)(\d)_vl(\d)_rr\d", 0, lambda g: int(g.group(4)))
    elif inst == "guitarra": reco(K + "emilyguitar/notes/*.wav", r"^([a-g])(b?)(\d)_(p|mp|mf|f)_rr\d", 0, lambda g: ORDEN[g.group(4)])
    elif inst == "electrica_corta": reco(K + "black-and-green-guitars/Samples/green/stac/*.wav", r"^staccato_([a-g])(b?)(\d)_rr\d", -12)
    elif inst == "flauta": reco(f"{VSCO}/Woodwinds/Flute/susvib/*.wav", r"_([A-G])(#?)(\d)_v(\d)_\d", 12, lambda g: int(g.group(4)))
    elif inst == "cellos": reco(f"{VSCO}/Strings/Cello Section/susvib/*.wav", r"_([A-G])(#?)(\d)_v(\d)_\d", 12, lambda g: int(g.group(4)))
    if inst == "electrica_corta":       # el repositorio trae muestras dañadas: solo valen las que conservan su tamaño de cabecera
        import struct
        out = [x for x in out if struct.unpack("<I", open(x[2], "rb").read(8)[4:])[0] + 8 == os.path.getsize(x[2])]
    elif inst not in ("bajo", "contrabajo", "guitarra", "flauta", "cellos"): out = [(m + CORRIGE.get(inst, 0), c, p) for m, c, p in I.mapa(inst)]
    if not out: raise RuntimeError(f"no encuentro muestras de {inst}")
    _mapas[inst] = out; return out


CORRIGE = {"marimba": 12, "glock": 12, "xilofono": 12}        # estas muestras suenan una octava por encima de su nombre
SUELTA = {"piano": 0.22, "bajo": 0.07, "contrabajo": 0.10, "guitarra": 0.16, "electrica": 0.10, "electrica_corta": 0.05, "flauta": 0.14, "cellos": 0.35,
          "marimba": 0.30, "glock": 0.9, "xilofono": 0.2, "arpa": 0.5}
ENTRA = {"flauta": 0.035, "cellos": 0.12}
SUENA = {"marimba", "glock", "arpa", "xilofono"}          # se dejan sonar: la duración escrita no las corta


def tocar(inst, n, vel=0.8, dur=0.5):
    """Una nota de un instrumento (grabado o sintetizado). Devuelve estéreo a 48 kHz."""
    n = midi(n)
    if inst in SINTES: return SINTES[inst](n, vel, dur)
    m = mapa(inst); capas = sorted({c for _, c, _ in m}); capa = capas[min(len(capas) - 1, int(vel * len(capas) * 0.999))]
    cand = [x for x in m if x[1] == capa]; base = min({x[0] for x in cand}, key=lambda b: (abs(b - n), b > n))
    rutas = [x[2] for x in cand if x[0] == base]; k = _rr.get((inst, n), 0); _rr[(inst, n)] = k + 1; p = rutas[k % len(rutas)]
    clave = (p, n - base)
    if clave not in _notas:
        y = I._cargar(p); r = 2 ** ((n - base) / 12)
        if abs(r - 1) > 1e-6:
            fr = Fraction(1 / r).limit_denominator(128); y = resample_poly(y, fr.numerator, fr.denominator, axis=0)
        _notas[clave] = y
        if len(_notas) > 900: _notas.pop(next(iter(_notas)))
    y = _notas[clave]; s = SUELTA.get(inst, 0.12)
    if inst in SUENA: dur = max(dur, 2.2)
    a = min(len(y), int(dur * SR)); b = min(len(y), a + int(s * SR)); y = y[:b].copy()
    if b > a: y[a:b] *= (np.linspace(1, 0, b - a) ** 2)[:, None]
    if inst in ENTRA:
        k = min(len(y), int(ENTRA[inst] * SR)); y[:k] *= np.linspace(0, 1, k)[:, None]
    return y * (0.45 + 0.55 * vel)


# ── sintetizados ──────────────────────────────────────────────────────────────────────────────────────────
def _fin(y, dur, suelta):
    a = min(len(y), int(dur * SR)); b = min(len(y), a + int(suelta * SR)); y = y[:b]
    if b > a: y[a:b] *= np.linspace(1, 0, b - a) ** 2
    return y


def epiano(n, vel, dur):
    """Piano eléctrico por FM: cuerpo redondo con un «tin» de lengüeta al atacar y trémolo estéreo suave."""
    f = hz(n); N = int((dur + 0.5) * SR); t = np.arange(N) / SR
    ind = (0.5 + 2.0 * vel) * np.exp(-t / 0.4) + 0.18
    y = np.sin(2 * np.pi * f * t + ind * np.sin(2 * np.pi * f * t)) * np.exp(-t / 2.2)
    if f * 14 < 9000: y += np.sin(2 * np.pi * f * 14 * t) * np.exp(-t / 0.035) * 0.10 * vel
    y += np.sin(2 * np.pi * f * 2.003 * t) * np.exp(-t / 0.9) * 0.08
    y *= 1 - np.exp(-t / 0.0025); y = _fin(y, dur, 0.28); t = t[:len(y)]
    tr = 0.14 * np.sin(2 * np.pi * 4.6 * t + n)
    return np.stack([y * (1 + tr), y * (1 - tr)], 1) * (0.35 + 0.65 * vel) * 0.5


def colchon(n, vel, dur):
    """Colchón: tres sierras desafinadas, filtradas, que entran y salen despacio."""
    f = hz(n); N = int((dur + 0.9) * SR); t = np.arange(N) / SR; y = np.zeros((N, 2))
    for k, (d, pan) in enumerate(((-0.07, -0.6), (0.0, 0.0), (0.08, 0.6))):
        ff = f * 2 ** (d / 12); s = np.zeros(N)
        for h in range(1, int(min(24, 7000 / ff)) + 1): s += np.sin(2 * np.pi * ff * h * t + k * h) / h
        y[:, 0] += s * (1 - pan) / 2; y[:, 1] += s * (1 + pan) / 2
    e = np.minimum(1, t / 0.45); a = int(dur * SR); e[a:] *= np.linspace(1, 0, N - a) ** 1.5
    return lp(y * e[:, None], 1800) * 0.12 * (0.5 + 0.5 * vel)


def sub(n, vel, dur):
    f = hz(n); N = int((dur + 0.08) * SR); t = np.arange(N) / SR
    y = np.tanh(1.6 * (np.sin(2 * np.pi * f * t) + 0.25 * np.sin(4 * np.pi * f * t) * np.exp(-t / 0.15))) * (1 - np.exp(-t / 0.004))
    y = _fin(y, dur, 0.06); return np.stack([y, y], 1) * 0.5 * (0.5 + 0.5 * vel)


def pulsada(n, vel, dur):
    """Cuerda pulsada: armónicos que se apagan más rápido cuanto más agudos, como una cuerda de verdad."""
    f = hz(n); N = int(max(dur + 0.4, 1.6) * SR); t = np.arange(N) / SR; y = np.zeros(N); pos = 0.21
    for h in range(1, int(min(22, 10000 / f)) + 1):
        a = np.sin(np.pi * h * pos) / h ** (1.5 - 0.5 * vel)
        y += a * np.sin(2 * np.pi * f * h * (1 + 0.00012 * h * h) * t) * np.exp(-t * (1.6 + 0.22 * h * h))
    y *= 1 - np.exp(-t / 0.0012); k = int(0.25 * SR); y[-k:] *= np.linspace(1, 0, k)
    return np.stack([y, y], 1) * 0.6 * (0.4 + 0.6 * vel)


SINTES = {"epiano": epiano, "colchon": colchon, "sub": sub, "pulsada": pulsada}

# ── batería y percusión ───────────────────────────────────────────────────────────────────────────────────
# pieza: (carpeta, articulación, [(micrófono, ganancia)], pico de referencia)
_CERCA = [("snaremic", 1.0), ("oh", 0.55), ("room", 0.25)]
PIEZAS = {"bombo": ("kick", "kick_snoff", [("kickmic", 1.0), ("oh", 0.3), ("room", 0.18)], 1.0),
          "caja": ("snare", "snare_center", _CERCA, 0.85), "caja_seca": ("snareoff", "snareoff_center", _CERCA, 0.8),
          "aro": ("snare", "snare_crossstick", _CERCA, 0.5), "fantasma": ("snare", "snare_offcenter", _CERCA, 0.8),
          "hh": ("hh", "hh_closed", [("oh", 1.0), ("room", 0.2)], 0.30), "hh_medio": ("hh", "hh_half", [("oh", 1.0), ("room", 0.2)], 0.32),
          "hh_abierto": ("hh", "hh_open", [("oh", 1.0), ("room", 0.2)], 0.36), "hh_pie": ("hh", "hh_pedal", [("oh", 1.0), ("room", 0.2)], 0.25),
          "ride": ("ride", "ride_ride", [("oh", 1.0), ("room", 0.25)], 0.30), "campana": ("ride", "ride_bell", [("oh", 1.0), ("room", 0.25)], 0.32),
          "plato": ("crash", "crash_crash", [("oh", 1.0), ("room", 0.3)], 0.42)}
PERC = {"shaker": ("shaker", "Shake1D", 0.22), "shaker_sube": ("shaker", "Shake1U", 0.2), "pandereta": ("tambourine", "Tamb1_Shake", 0.3),
        "conga": ("conga", "Conga_22_HitN", 0.5), "conga_seca": ("conga", "Conga_17_HitHM1", 0.42), "tumba": ("tumba", "Tumba_24_HitN", 0.55),
        "bongo_agudo": ("bongoh", "BongoH_Hit1", 0.4), "bongo_grave": ("bongol", "BongoL_Hit1", 0.42), "claves": ("claves", "Claves1_Hit", 0.3),
        "cencerro": ("cowbell", "Cowbell1_Normal", 0.28), "cabasa": ("cabasa", "Cabasa1_Rub", 0.22), "guiro": ("guiro", "Guiro_Fast", 0.3),
        "guiro_largo": ("guiro", "Guiro_Med", 0.3), "triangulo": ("triangle", "Triangle1_Hit_", 0.2)}
BANCO_PERC = {"chasquido": ("cuerpo/chasquido_*.wav", 0.5)}       # sonidos del propio banco usados como percusión
_golpes, _niveles = {}, {}


def _capas_bat(pieza, mic):
    carpeta, art = PIEZAS[pieza][:2]; d = {}
    for p in glob.glob(f"{BAT}/{mic}/{carpeta}/{mic}_{art}_vl*.flac"):
        g = re.search(r"_vl(\d+)(?:_rr(\d+))?\.flac$", p); d.setdefault(int(g.group(1)), []).append(p)
    return {k: sorted(v) for k, v in d.items()}


def _capas_perc(pieza):
    carpeta, marca, _ = PERC[pieza]; d = {}
    for p in glob.glob(f"{BAT}/perc/close/{carpeta}/*.wav"):
        b = os.path.basename(p)
        if marca not in b: continue
        g = re.search(r"_v(\d+)_", b) or re.search(r"_(\d+)_\d+(?:_rr\d+)?_Close", b)
        d.setdefault(int(g.group(1)) if g else 1, []).append(p)
    return {k: sorted(v) for k, v in d.items()}


def _leer(p):
    y, sr = sf.read(p, dtype="float64", always_2d=True); y = estereo(y)
    if sr != SR:
        fr = Fraction(SR, sr); y = resample_poly(y, fr.numerator, fr.denominator, axis=0)
    return y


def golpe(pieza, vel=0.8, kit="estudio", max_s=3.0):
    """Un golpe de batería o percusión. kit="lofi" usa el micrófono barato del juego, para ritmos polvorientos."""
    k = _rr.get(("bat", pieza), 0); _rr[("bat", pieza)] = k + 1
    if pieza in BANCO_PERC:
        rutas = sorted(glob.glob(os.path.join(RAIZ, BANCO_PERC[pieza][0]))); p = rutas[k % len(rutas)]
        if p not in _golpes:
            y = _leer(p); _golpes[p] = y * BANCO_PERC[pieza][1] / (np.abs(y).max() + 1e-9)
        return _golpes[p] * (0.6 + 0.4 * vel)
    if pieza in PERC:
        capas = _capas_perc(pieza); niveles = sorted(capas); mics = None; ref = PERC[pieza][2]
    else:
        mics = [("lofi", 1.0)] if kit == "lofi" else PIEZAS[pieza][2]; capas = _capas_bat(pieza, mics[0][0]); niveles = sorted(capas); ref = PIEZAS[pieza][3]
    if not niveles: raise RuntimeError(f"no encuentro la pieza {pieza}")
    i = min(len(niveles) - 1, int(vel * len(niveles) * 0.999))
    if len(niveles) > 8: i = int(np.clip(i + (k * 7 % 3) - 1, 0, len(niveles) - 1))       # cajas con 36 niveles: no repetir la misma
    rutas = capas[niveles[i]]; p = rutas[k % len(rutas)]; clave = (p, kit)
    if clave not in _golpes:
        y0 = _leer(p); e = np.abs(y0).max(1); ini = max(0, int(np.argmax(e > e.max() * 0.03)) - int(0.0015 * SR)); y = y0[ini:ini + int(max_s * SR)].copy()
        if mics:
            y *= mics[0][1]
            for mic, g in mics[1:]:
                q = p.replace(f"/{mics[0][0]}/", f"/{mic}/").replace(f"/{mics[0][0]}_", f"/{mic}_")
                if os.path.exists(q):
                    z = _leer(q)[ini:ini + len(y)]; y[:len(z)] += z * g
        f = int(0.01 * SR); y[-f:] *= np.linspace(1, 0, f)[:, None]
        # cada capa queda en un pico previsible: la dinámica natural se conserva en el timbre y se ordena en el nivel
        y *= ref * (0.32 + 0.68 * (i + 1) / len(niveles)) / (np.abs(y).max() + 1e-9)
        _golpes[clave] = y
    return _golpes[clave] * (0.8 + 0.2 * vel)


def rms_rapido(y, ms=400.0):
    """Envolvente RMS con ventana larga, por suma acumulada (la de motor.py es exacta pero lenta con ventanas grandes)."""
    m = (estereo(y) ** 2).mean(1); w = max(1, int(ms * SR / 1000)); c = np.concatenate([[0.0], np.cumsum(m)])
    i = np.arange(len(m)); a = np.maximum(0, i - w // 2); b = np.minimum(len(m), i + w // 2 + 1)
    return np.sqrt(np.maximum(0.0, (c[b] - c[a]) / (b - a)) + 1e-20)


# ── la mesa ──────────────────────────────────────────────────────────────────────────────────────────────
class Mesa:
    def __init__(s, bpm, tiempos=4, swing=0.0, unidad=0.5, semilla=1, kit="estudio", ligera=False):
        s.bpm, s.tiempos, s.swing, s.unidad, s.kit, s.ligera = bpm, tiempos, swing, unidad, kit, ligera
        s.rng = np.random.default_rng(semilla); s.pistas = {}; s.notas = []; s.estira = []; s.fuertes = []; s.secciones = []

    def pista(s, nombre, nivel=-22.0, pan=0.0, rev=0.1, fx=None, humano=(7.0, 0.07), hp_hz=110.0, mono=False, grupo="armonia"):
        s.pistas[nombre] = dict(nivel=nivel, pan=pan, rev=rev, fx=fx or [], humano=humano, hp=hp_hz, mono=mono, grupo=grupo, notas=[], bombeo=None)

    def frenar(s, b0, b1, factor):
        """Ritardando: entre los tiempos b0 y b1 el pulso se va estirando hasta «factor»."""
        s.estira.append((b0, b1, factor))

    def t(s, b):
        """Tiempo (s) de un pulso, con swing y ritardandos."""
        if s.swing:
            c = 2 * s.unidad; x = (b % c) / c; x = x * (0.5 + s.swing) / 0.5 if x < 0.5 else 0.5 + s.swing + (x - 0.5) * (0.5 - s.swing) / 0.5
            b = (b // c) * c + x * c
        seg = b * 60.0 / s.bpm
        for b0, b1, f in s.estira:
            if b > b0:
                x = min(b, b1) - b0; seg += (x * x / (2 * (b1 - b0))) * (f - 1) * 60.0 / s.bpm
                if b > b1: seg += (b - b1) * (f - 1) * 60.0 / s.bpm
        return seg

    def nota(s, pista, inst, n, b, dur=1.0, vel=0.8):
        p = s.pistas[pista]; ms, dv = p["humano"]
        t0 = max(0.0, s.t(b) + s.rng.normal(0, ms / 1000.0)); d = max(0.03, s.t(b + dur) - s.t(b))
        p["notas"].append(("n", inst, midi(n), t0, d, float(np.clip(vel * (1 + s.rng.normal(0, dv)), 0.05, 1.0))))

    def bat(s, pista, pieza, b, vel=0.8, dur=None):
        p = s.pistas[pista]; ms, dv = p["humano"]
        t0 = max(0.0, s.t(b) + s.rng.normal(0, ms / 1000.0))
        p["notas"].append(("g", pieza, 0, t0, None if dur is None else s.t(b + dur) - s.t(b), float(np.clip(vel * (1 + s.rng.normal(0, dv)), 0.05, 1.0))))

    def acorde(s, pista, inst, notas, b, dur=1.0, vel=0.75, rasgueo=0.0, sube=True):
        """Varias notas a la vez. rasgueo (ms entre cuerdas) las abre como una mano sobre la guitarra."""
        ns = [midi(x) for x in notas]; ns = ns if sube else ns[::-1]
        for i, n in enumerate(ns):
            s.nota(pista, inst, n, b + i * rasgueo / 1000.0 * s.bpm / 60.0, dur, vel * (1 - 0.04 * i if rasgueo else 1))

    def frase(s, pista, inst, b, texto, vel=0.8, ligado=0.95, octava=0):
        """Melodía escrita: "E5:1.5 D5:.5 -:1 C5:2!" (nota:duración en tiempos, - es silencio, ! acentúa). Devuelve los tiempos que ocupa."""
        x = 0.0
        for tok in texto.split():
            if tok == "|": continue
            ac = tok.endswith("!"); tok = tok.rstrip("!"); nn, d = tok.split(":"); d = float(d)
            if nn != "-": s.nota(pista, inst, midi(nn) + 12 * octava, b + x, d * ligado, min(1.0, vel * (1.18 if ac else 1.0)))
            x += d
        return x

    def bombear(s, pista, tiempos, db_baja=-5.0, ms=220.0):
        s.pistas[pista]["bombeo"] = ([s.t(b) for b in tiempos], db_baja, ms)

    # ── mezcla ──
    def mezclar(s, dur_s, bucle=False, silenciar=(), bajar=None, cola_s=4.0):
        from pedalboard import Pedalboard, Reverb, Compressor, Limiter, HighpassFilter
        # en un bucle todo se graba con un margen delante: lo que los filtros adelantan al primer ataque se pliega sobre el final
        pre = int(0.3 * SR) if bucle else 0
        N = int((dur_s + cola_s) * SR) + pre; total = np.zeros((N, 2)); envio = np.zeros((N, 2)); bajar = bajar or {}
        for nombre, p in s.pistas.items():
            if nombre in silenciar or p["grupo"] in silenciar or not p["notas"]: continue
            buf = np.zeros((N, 2))
            for tipo, inst, n, t0, d, v in p["notas"]:
                i = int(t0 * SR) + pre
                if i >= N: continue
                if tipo == "n": y = tocar(inst, n, v, d)
                else:
                    y = golpe(inst, v, s.kit)
                    if d is not None:
                        a = min(len(y), int(d * SR)); b = min(len(y), a + int(0.04 * SR)); y = y[:b].copy(); y[a:b] *= np.linspace(1, 0, b - a)[:, None]
                y = y[:N - i]; buf[i:i + len(y)] += y
            if p["hp"]: buf = hp(buf, p["hp"])
            if p["mono"]: buf[:] = buf.mean(1, keepdims=True)
            if p["fx"]: buf = Pedalboard(p["fx"])(buf.T.astype(np.float32), SR).T.astype(np.float64)[:N]
            e = rms_rapido(buf, 400.0); act = e[e > lin(-50)]
            if not len(act): continue
            buf *= lin(p["nivel"] + bajar.get(nombre, bajar.get(p["grupo"], 0.0))) / np.sqrt(np.mean(act ** 2))
            # crestas de cada pista: lo que pasa de 9 dB sobre su nivel se redondea (tope a +13), así el máster casi no trabaja
            buf, _ = redondear(buf, p["nivel"] + 9.0, p["nivel"] + 13.0)
            if p["bombeo"]:
                ts, dbb, ms = p["bombeo"]; g = np.ones(N); k = int(ms * SR / 1000); curva = 1 - (1 - lin(dbb)) * np.exp(-np.arange(k) / (k / 4.0))
                for t0 in ts:
                    i = int(t0 * SR) + pre
                    if i < N: g[i:i + k] = np.minimum(g[i:i + k], curva[:N - i])
                buf *= g[:, None]
            if p["pan"]:
                buf[:, 0] *= min(1.0, 1 - p["pan"]); buf[:, 1] *= min(1.0, 1 + p["pan"])
            total += buf; envio += buf * p["rev"]
        if np.abs(envio).max() > 0:
            rv = Pedalboard([HighpassFilter(250), Reverb(room_size=0.32, damping=0.6, wet_level=1.0, dry_level=0.0, width=0.9)])
            total += rv(envio.T.astype(np.float32), SR).T.astype(np.float64)[:N]
        L = int(dur_s * SR)
        if bucle:
            y = total[pre:pre + L].copy(); c = total[pre + L:]; c = c[:L]; y[:len(c)] += c; y[L - pre:] += total[:pre]
        else:
            y = total[:L + int(cola_s * SR)]
        return y


def limitar(y, techo_db=-1.5, mira_ms=4.0, suelta_ms=140.0):
    """Limitador con anticipación y suelta lenta: baja solo lo que pasa del techo y vuelve despacio, para no rizar los graves."""
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    T = lin(techo_db); falta = np.maximum(1.0, np.abs(y).max(1) / T)             # cuánto hay que dividir en cada muestra
    if falta.max() <= 1.0: return y, 0.0
    B = 48; n = len(falta) // B + 1; bl = np.pad(falta, (0, n * B - len(falta)), constant_values=1.0).reshape(n, B).max(1)
    d = np.exp(-B / (suelta_ms * SR / 1000.0)); r = np.empty(n); x = 1.0
    for k in range(n):                                                               # suelta exponencial, a pasos de 1 ms
        x = bl[k] if bl[k] > x else 1.0 + (x - 1.0) * d
        r[k] = x
    g = np.repeat(r, B)[:len(falta)]; k = max(1, int(mira_ms * SR / 1000))
    g = maximum_filter1d(g, 2 * k + 1, mode="nearest"); g = uniform_filter1d(g, k, mode="nearest"); g = np.maximum(g, falta)
    return y / g[:, None], float(db(g.max()))


def redondear(y, desde_db=-7.0, techo_db=-1.7):
    """Redondea las crestas (golpes de bombo y caja) con una curva suave en vez de aplastar toda la mezcla con el limitador."""
    k = lin(desde_db); T = lin(techo_db); a = np.abs(y); sobre = a > k
    if not sobre.any(): return y, 0.0
    z = y.copy(); z[sobre] = np.sign(y[sobre]) * (k + (T - k) * np.tanh((a[sobre] - k) / (T - k)))
    return z, float(db(a.max()) - db(np.abs(z).max()))


def masterizar(y, lufs=-14.0, techo=-1.2, bucle=False):
    """Pegamento suave, sonoridad a −14 LUFS y pico real por debajo de −1 dBTP. Devuelve (audio, dB que se recortan las crestas más altas).
    En un bucle se procesa tres veces seguido y se toma la copia del medio, para que compresor y limitador no dejen un salto en la costura."""
    from pedalboard import Pedalboard, Compressor
    import pyloudnorm as pyln
    m = pyln.Meter(SR); L = len(y)
    if bucle: y = np.concatenate([y, y, y])
    y = Pedalboard([Compressor(threshold_db=-20, ratio=1.8, attack_ms=25, release_ms=180)])(y.T.astype(np.float32), SR).T.astype(np.float64)
    red = 0.0
    for _ in range(7):
        falta = lufs - m.integrated_loudness(y)
        if abs(falta) < 0.05 and red: break
        y = y * lin(falta); pico = np.abs(y).max()
        y, _r = redondear(y); y, _l = limitar(y, techo - 0.5); red = max(red, float(db(pico) - db(np.abs(y).max())))
    tp = pico_real(y)
    if tp > techo: y *= lin(techo - tp)
    if bucle: y = y[L:2 * L]
    return y, red

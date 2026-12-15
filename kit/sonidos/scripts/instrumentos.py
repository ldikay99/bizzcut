#!/usr/bin/env python3
"""Instrumentos de verdad, tocados nota por nota desde muestras CC0 (VSCO 2 Community Edition y Karoryfer).

nota("marimba", 72, vel=0.8, dur=0.5) devuelve el audio estéreo a 48 kHz de esa nota: busca la muestra grabada
más cercana, la afina por remuestreo y le pone la duración pedida con una suelta natural.
Sirve a los efectos con tono (avisos, éxito, error) y a toda la música.
"""
import os, re, glob
from fractions import Fraction
import numpy as np
import soundfile as sf
from scipy.signal import resample_poly
from motor import SR, RAIZ, estereo, env_rms, lin, db

VSCO = os.path.join(RAIZ, "fuentes", "vsco2")
INST = os.path.join(RAIZ, "fuentes", "instrumentos")
NOTAS = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def midi(nombre):
    """"C4" → 60, "F#3" o "Fs3" → 54, "Bb2" → 46."""
    if isinstance(nombre, (int, float)): return int(nombre)
    m = re.fullmatch(r"([A-Ga-g])([#sb]?)(-?\d)", nombre.strip())
    return NOTAS[m.group(1).upper()] + {"#": 1, "s": 1, "b": -1, "": 0}[m.group(2)] + 12 * (int(m.group(3)) + 1)


def hz(m): return 440.0 * 2 ** ((midi(m) - 69) / 12)

_mapas = {}; _audio = {}


def _por_nombre(patron, regex, grupo_din=None):
    out = []
    for p in sorted(glob.glob(patron)):
        m = re.search(regex, os.path.basename(p))
        if m: out.append((midi(m.group(1)), int(m.group(grupo_din)) if grupo_din else 1, p))
    return out


def mapa(inst):
    """Lista de (nota midi, capa de dinámica, ruta) de un instrumento."""
    if inst in _mapas: return _mapas[inst]
    if inst == "marimba": m = _por_nombre(f"{VSCO}/Percussion/Marimba/*.wav", r"Outrigger_([A-G][#sb]?\d)_")
    elif inst == "glock": m = _por_nombre(f"{VSCO}/Percussion/Glock/*.wav", r"medium_([A-G][#sb]?\d)")
    elif inst == "xilofono": m = _por_nombre(f"{VSCO}/Percussion/Xylo/*.wav", r"Medium_([A-G][#sb]?\d)_")
    elif inst == "arpa": m = _por_nombre(f"{VSCO}/Strings/Harp/*.wav", r"KSHarp_([A-G][#sb]?\d)_")
    elif inst == "piano":
        m = []
        for p in sorted(glob.glob(f"{VSCO}/Keys/Upright Piano/Player_dyn*_rr1_*.wav")):
            g = re.search(r"dyn(\d)_rr1_(\d+)", p); m.append((21 + 2 * int(g.group(2)), int(g.group(1)), p))
    else: raise KeyError(inst)
    if not m: raise RuntimeError(f"no encuentro muestras de {inst}")
    _mapas[inst] = m; return m


def _cargar(p, pre_ms=2.0):
    """Muestra a 48 kHz, sin el silencio de antes del ataque."""
    if p not in _audio:
        try: y, sr = sf.read(p, dtype="float64", always_2d=True)
        except Exception:        # WAV con cabecera que libsndfile no entiende: lo decodifica ffmpeg
            import subprocess
            crudo = subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
            y = np.frombuffer(crudo, dtype="<f4").reshape(-1, 2).astype("float64"); sr = SR
        y = estereo(y)
        if sr != SR:
            fr = Fraction(SR, sr); y = resample_poly(y, fr.numerator, fr.denominator, axis=0)
        e = env_rms(y, 2.0); i = int(np.argmax(e > e.max() * lin(-32))); i = max(0, i - int(pre_ms * SR / 1000))
        y = y[i:].copy(); k = int(0.001 * SR); y[:k] *= np.linspace(0, 1, k)[:, None]
        _audio[p] = y
        if len(_audio) > 400: _audio.pop(next(iter(_audio)))
    return _audio[p]


def nota(inst, n, vel=0.8, dur=None, suelta=0.12, capas=3):
    """Una nota. vel 0..1 elige la capa de dinámica (si hay) y el volumen. dur en segundos (None = la muestra entera)."""
    n = midi(n); m = mapa(inst)
    dins = sorted({d for _, d, _ in m}); din = dins[min(len(dins) - 1, int(vel * len(dins) * 0.999))]
    cand = [x for x in m if x[1] == din] or m
    base, _, p = min(cand, key=lambda x: (abs(x[0] - n), x[0] > n))
    y = _cargar(p); r = 2 ** ((n - base) / 12)
    largo = len(y) if dur is None else min(len(y), int((dur + suelta + 0.05) * SR * r) + 64)
    y = y[:largo]
    if abs(r - 1) > 1e-6:
        fr = Fraction(1 / r).limit_denominator(96); y = resample_poly(y, fr.numerator, fr.denominator, axis=0)
    if dur is not None:
        a = min(len(y), int(dur * SR)); b = min(len(y), a + int(suelta * SR)); y = y[:b].copy()
        if b > a: y[a:b] *= (np.linspace(1, 0, b - a) ** 2)[:, None]
    return y * (0.35 + 0.65 * vel ** 1.5)


def normal(y, pico=0.9):
    return y / (np.abs(y).max() + 1e-12) * pico

#!/usr/bin/env python3
"""Sonidos diseñados desde cero (sin grabaciones): aire, pops, tonos de madera y vidrio, golpes.
Cada función recibe una semilla: misma semilla, mismo sonido. Las variaciones cambian parámetros, no solo ruido."""
import numpy as np
from motor import *


def _tray(n, puntos):
    """Trayectoria de frecuencia en escala logarítmica: [(t_rel, Hz)]."""
    t = np.linspace(0, 1, n); xs, ys = zip(*puntos)
    return np.exp(np.interp(t, xs, np.log(ys)))


def _turbulencia(n, rng, cantidad=0.18, hz=28.0):
    x = lp(ruido(n + 2000, rng)[:, :1], hz, 2)[1000:1000 + n, 0]; x /= np.abs(x).max() + 1e-12
    return 1 + cantidad * x


def _viaje(y, rng, cuanto=0.35, sentido=None):
    """El sonido cruza un poco de un lado al otro (sin perder el centro)."""
    n = len(y); s = sentido if sentido is not None else rng.choice([-1, 1])
    p = np.linspace(-cuanto, cuanto, n) * s
    gl = np.cos((p + 1) * np.pi / 4) * np.sqrt(2); gr = np.sin((p + 1) * np.pi / 4) * np.sqrt(2)
    return y * np.stack([gl, gr], 1)


def whoosh(semilla, dur=0.45, f=(500, 2600, 900), centro=0.5, sube=0.22, baja=0.3, q=1.1, cuerpo_db=-7.0,
           brillo_db=0.0, viaje=0.35, forma=2.0):
    """Paso de aire: ruido con filtro que sube y baja. f = (inicio, pico, final) en Hz."""
    rng = azar(semilla); n = int(dur * SR)
    j = lambda v, p=0.08: v * (1 + rng.uniform(-p, p))
    fc = _tray(n, [(0, j(f[0])), (centro, j(f[1])), (1, j(f[2]))])
    e = campana_t(n, centro, sube, baja, forma) * _turbulencia(n, rng)
    alto = aire(n, rng, fc, q, color=1.0)
    bajo = aire(n, rng, fc * 0.42, q * 0.6, color=1.5)
    y = (alto + bajo * lin(cuerpo_db)) * e[:, None]
    y = hp(y, 110); y = estante(y, 6000, brillo_db)
    return _viaje(y, rng, viaje)


def whip(semilla, dur=0.17, f=(900, 6500, 3000), q=1.7):
    """Latigazo corto y fino: para cortes rápidos y textos que entran de golpe."""
    return whoosh(semilla, dur, f, centro=0.6, sube=0.2, baja=0.16, q=q, cuerpo_db=-14, brillo_db=2, viaje=0.25, forma=2.4)


def subida(semilla, dur=0.6, f=(350, 5200), q=1.4, corte_ms=35):
    """Subida corta: el aire crece y se corta en seco. El pico cae casi al final."""
    rng = azar(semilla); n = int(dur * SR)
    fc = _tray(n, [(0, f[0]), (1, f[1])])
    t = np.linspace(0, 1, n); c = 1 - corte_ms / 1000 / dur
    e = np.where(t < c, (t / c) ** 2.6, np.cos((t - c) / (1 - c) * np.pi / 2) ** 2) * _turbulencia(n, rng, 0.12)
    y = (aire(n, rng, fc, q, 1.0) + aire(n, rng, fc * 0.5, q * 0.7, 1.5) * lin(-9)) * e[:, None]
    return _viaje(hp(y, 120), rng, 0.2)


def bajada(semilla, dur=0.6, f=(5200, 300), q=1.3):
    """Bajada corta: entra con aire y se apaga hacia lo grave."""
    rng = azar(semilla); n = int(dur * SR)
    fc = _tray(n, [(0, f[0]), (1, f[1])])
    t = np.linspace(0, 1, n); a = 0.06
    e = np.where(t < a, (t / a) ** 1.5, (1 - (t - a) / (1 - a)) ** 2.2) * _turbulencia(n, rng, 0.12)
    y = (aire(n, rng, fc, q, 1.0) + aire(n, rng, fc * 0.5, q * 0.7, 1.5) * lin(-8)) * e[:, None]
    return _viaje(hp(y, 100), rng, 0.2)


def pop(semilla, f0=430.0, salto=1.9, t60=0.055, chasq_db=-15.0, dur=0.09):
    """Pop de boca o de corcho pequeño: tono que sube muy rápido y se apaga."""
    rng = azar(semilla); n = int(dur * SR); f0 *= 1 + rng.uniform(-0.05, 0.05)
    y = barrido(n, f0, f0 * salto, t60, curva=0.55)
    y += 0.25 * barrido(n, f0 * 2.02, f0 * salto * 2.02, t60 * 0.6, curva=0.55)
    k = int(0.0012 * SR); y[:k] *= np.linspace(0, 1, k)
    y = estereo(y) + chasquido(n, rng, 1800, 7000, 0.003) * lin(chasq_db)
    return lp(y, 7500)


def burbuja(semilla, f0=520.0, salto=2.1, t60=0.07, n_blips=1, sep=0.055):
    """Burbuja: como el pop pero más redonda y con cola de agua; puede traer dos o tres seguidas."""
    rng = azar(semilla); capas = []
    for i in range(n_blips):
        f = f0 * (1 + 0.22 * i) * (1 + rng.uniform(-0.04, 0.04)); n = int(0.14 * SR)
        b = barrido(n, f, f * salto, t60 * (1 - 0.15 * i), curva=0.8)
        k = int(0.004 * SR); b[:k] *= 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, k))
        b *= 1 + 0.25 * np.sin(2 * np.pi * 38 * np.arange(n) / SR + rng.uniform(0, 6))
        capas.append((estereo(b), i * sep * (1 + rng.uniform(-0.15, 0.15)), -2.5 * i))
    return lp(mezclar(*capas), 6000)


def tic(semilla, f=2100.0, t60=0.028, madera=True, chasq_db=-8.0, dur=0.06):
    """Tic seco de madera o plástico: marca pasos, cuentas y puntos de una lista."""
    rng = azar(semilla); n = int(dur * SR); f *= 1 + rng.uniform(-0.04, 0.04)
    razones = (1, 1.62, 2.47, 3.9) if madera else (1, 2.1, 3.3, 5.2)
    modos = [(f * r, t60 / (1 + 0.6 * i), 1.0 / (1 + 1.3 * i)) for i, r in enumerate(razones)]
    y = estereo(modal(n, modos, rng)) + chasquido(n, rng, f * 1.2, min(f * 5, 14000), 0.0025) * lin(chasq_db)
    return y


def clic_ui(semilla, f=1050.0, t60=0.03, chasq_db=-5.0, dur=0.07):
    """Clic de interfaz, blando y corto: botones, casillas, selección."""
    rng = azar(semilla); n = int(dur * SR); f *= 1 + rng.uniform(-0.04, 0.04)
    modos = [(f, t60, 1.0), (f * 1.74, t60 * 0.6, 0.5), (f * 2.9, t60 * 0.35, 0.22)]
    y = estereo(modal(n, modos, rng, golpe_ms=0.4)) + chasquido(n, rng, 1400, 6500, 0.003) * lin(chasq_db)
    return lp(y, 9000)


def nota(f, dur=0.6, t60=0.32, material="madera", rng=None, mazo_ms=1.2):
    """Una nota de lámina golpeada con mazo blando. madera = marimba; vidrio = copa; metal = lámina."""
    n = int(dur * SR)
    if material == "madera": modos = [(f, t60, 1.0), (f * 3.93, t60 * 0.22, 0.22), (f * 9.5, t60 * 0.08, 0.06)]
    elif material == "vidrio": modos = [(f, t60 * 1.5, 1.0), (f * 2.76, t60 * 0.8, 0.3), (f * 5.4, t60 * 0.4, 0.12), (f * 8.9, t60 * 0.2, 0.04)]
    else: modos = [(f, t60 * 1.2, 1.0), (f * 2.0, t60 * 0.9, 0.35), (f * 3.01, t60 * 0.5, 0.18), (f * 4.2, t60 * 0.3, 0.07)]
    y = estereo(modal(n, modos, rng, golpe_ms=mazo_ms))
    if rng is not None: y = y + chasquido(n, rng, 700, 3500, 0.004) * lin(-22)
    return y


def frase(semilla, notas, sep=0.085, material="madera", t60=0.3, dur_nota=0.55, db_por_nota=0.0, abre=0.12):
    """Varias notas seguidas (Hz). Para avisos, éxito y error: suena a instrumento pequeño, no a pitido."""
    rng = azar(semilla); capas = []
    for i, f in enumerate(notas):
        y = nota(f, dur_nota, t60, material, rng)
        y = paneo(y, rng.uniform(-abre, abre)) * 0.5 + y * 0.5
        capas.append((y, i * sep * (1 + rng.uniform(-0.06, 0.06)), db_por_nota * i + rng.uniform(-0.6, 0.6)))
    return mezclar(*capas)


def golpe(semilla, f=(130, 58), t60=0.13, ruido_db=-8.0, banda=(140, 1100), ruido_t60=0.045, dur=0.3, empuje=0.0):
    """Golpe sordo: tono grave que cae + golpe de ruido filtrado. Suave (cojín) o con cuerpo (bombo seco)."""
    rng = azar(semilla); n = int(dur * SR)
    f0 = f[0] * (1 + rng.uniform(-0.05, 0.05)); f1 = f[1] * (1 + rng.uniform(-0.05, 0.05))
    y = barrido(n, f0, f1, t60, curva=0.45); k = int(0.002 * SR); y[:k] *= np.linspace(0, 1, k)
    y = estereo(y) + chasquido(n, rng, banda[0], banda[1], ruido_t60) * lin(ruido_db)
    if empuje: y = saturar(y * 0.9, empuje)
    return y


def resorte(semilla, f=190.0, dur=0.55, vibra=17.0, prof=0.35, t60=0.4):
    """Resorte: tono que tiembla y se frena. Para rebotes y cosas que saltan."""
    rng = azar(semilla); n = int(dur * SR); t = np.arange(n) / SR; f *= 1 + rng.uniform(-0.06, 0.06)
    vib = np.sin(2 * np.pi * vibra * (1 + 0.5 * t / dur) * t) * prof * np.exp(-2.2 * t / dur)
    fi = f * (1 + vib) * (1 + 0.25 * np.exp(-t / 0.03))
    fase = 2 * np.pi * np.cumsum(fi) / SR
    y = (np.sin(fase) + 0.4 * np.sin(2.76 * fase) + 0.18 * np.sin(5.4 * fase)) * np.exp(-6.91 * t / t60)
    y = estereo(y) + chasquido(n, rng, 900, 5000, 0.006) * lin(-12)
    return lp(hp(y, 90), 7000)


def latido(semilla, bpm=72.0, n_latidos=1, f=58.0):
    """Latido: dos golpes graves (lub-dub). n_latidos > 1 hace una serie regular."""
    rng = azar(semilla); capas = []; paso = 60.0 / bpm
    for i in range(n_latidos):
        a = golpe(semilla * 7 + i, (f * 1.5, f * 0.8), 0.11, -14, (60, 420), 0.05, 0.28)
        b = golpe(semilla * 7 + i + 100, (f * 1.8, f), 0.085, -13, (80, 520), 0.04, 0.24)
        capas += [(a, i * paso, 0), (b, i * paso + min(0.3, paso * 0.32), -3.5)]
    return lp(mezclar(*capas), 900)


def glitch(semilla, dur=0.3, cortes=7, base=1400.0):
    """Glitch suave: trocitos de aire y de tono que tartamudean. Sin chirridos digitales."""
    rng = azar(semilla); n = int(dur * SR); y = np.zeros((n, 2)); t = 0
    cama = aire(n, rng, base * 1.8, 0.9, 1.0) * 0.6
    while t < n:
        g = int(rng.uniform(0.012, 0.05) * SR); g = min(g, n - t)
        if g < 64: break
        if rng.random() < 0.55:
            f = base * 2 ** (rng.integers(-5, 8) / 12)
            trozo = estereo(np.sin(2 * np.pi * f * np.arange(g) / SR) * 0.5) + cama[t:t + g] * 0.5
        else: trozo = cama[t:t + g].copy()
        if rng.random() < 0.3: trozo *= 0.0
        k = min(48, g // 4); w = np.ones(g); w[:k] = np.linspace(0, 1, k); w[-k:] = np.linspace(1, 0, k)
        y[t:t + g] = paneo(trozo * w[:, None], rng.uniform(-0.6, 0.6)) * 0.6 + trozo * w[:, None] * 0.4
        t += g
    return lp(hp(y * campana_t(n, 0.4, 0.5, 0.6)[:, None], 250), 8000)


def cinta(semilla, dur=0.7, sentido=1, f=(700, 3200)):
    """Cinta que corre (rebobinar o adelantar): aire con tono que sube o baja y un temblor rápido."""
    rng = azar(semilla); n = int(dur * SR); t = np.linspace(0, 1, n)
    fa, fb = (f if sentido > 0 else f[::-1]); fc = _tray(n, [(0, fa), (0.75, fb), (1, fb * (0.8 if sentido > 0 else 1.1))])
    temblor = 1 + 0.35 * np.sin(2 * np.pi * np.cumsum(18 + 40 * t) / SR * 1.0 + rng.uniform(0, 6))
    e = env(n, [(0, 0), (0.06, 0.8), (0.75, 1), (0.93, 0.9), (1, 0)], 1.3) * temblor
    y = aire(n, rng, fc, 2.4, 0.5) * e[:, None]
    chirr = np.sin(2 * np.pi * np.cumsum(fc * 1.5) / SR) * e * 0.10
    return hp(y + estereo(chirr), 300)


def roce(semilla, dur=0.22, f=(1800, 3200, 1500), q=0.8, grano=0.0):
    """Roce suave de dedo o de tela: deslizar, arrastrar. grano > 0 le pone textura (papel, lija fina)."""
    rng = azar(semilla); n = int(dur * SR)
    fc = _tray(n, [(0, f[0]), (0.5, f[1]), (1, f[2])])
    e = campana_t(n, 0.45, 0.3, 0.35, 2.0) * _turbulencia(n, rng, 0.25 + grano, 60 + 400 * grano)
    return _viaje(hp(aire(n, rng, fc, q, 1.0) * e[:, None], 300), rng, 0.25)


def vapor(semilla, dur=0.9, f=(2500, 6500, 4200), ataque=0.05):
    """Vapor: chorro de aire agudo que entra de golpe y se apaga despacio. El vapor de verdad es ruido, así que aquí la síntesis no engaña."""
    rng = azar(semilla); n = int(dur * SR); t = np.linspace(0, 1, n)
    fc = _tray(n, [(0, f[0]), (0.15, f[1]), (1, f[2])])
    e = np.where(t < ataque, (t / ataque) ** 1.5, np.exp(-(t - ataque) / 0.28)) * _turbulencia(n, rng, 0.22, 45)
    e = e * np.minimum(1, (1 - t) / 0.08)
    y = (aire(n, rng, fc, 0.7, 0.3) + aire(n, rng, fc * 0.4, 0.6, 1.0) * lin(-12)) * e[:, None]
    return hp(y, 500)

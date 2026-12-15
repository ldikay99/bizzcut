#!/usr/bin/env python3
"""Sonidos compuestos: varias grabaciones CC0 (y a veces aire sintetizado) armadas en un solo gesto."""
import numpy as np
from motor import *
import sintesis as S
import instrumentos as I

_f = None
def F(num):
    """Grabación fuente ya reparada (la carga construir.py)."""
    import construir
    return construir.fuente(num)

def golpe_de(num, i, umbral=-34.0, silencio=90.0, hp_hz=60, cola=-50.0):
    y = F(num); a, b = eventos(y, umbral, silencio)[i]
    return recortar(hp(y[a:b], hp_hz), -40.0, 1.5, cola, 15.0)

def norm(y, r=-20.0): return nivelar(y, r, -3.0)


def frase_real(semilla, inst="marimba", notas=("E5", "A5"), sep=0.09, dur=0.45, lp_hz=None, vel=0.8, sube=0.0, **_):
    """Dos o tres notas de un instrumento real (marimba, glockenspiel, arpa, xilófono). Seco: la sala se recorta."""
    rng = azar(semilla); capas = []
    for k, n in enumerate(notas):
        y = I.nota(inst, n, vel=min(1.0, vel + sube * k), dur=dur, suelta=0.18)
        e = np.exp(-np.arange(len(y)) / SR / (dur * 0.55))[:, None]           # caída más corta que la de la sala
        capas.append((norm(y * e), k * sep * (1 + rng.uniform(-0.05, 0.05)), rng.uniform(-0.5, 0.5) + 0.6 * k * (1 if sube else 0)))
    y = mezclar(*capas)
    return lp(y, lp_hz) if lp_hz else y


def burbujas(semilla, cuantas=2, sep=0.07, sube=2.0, **_):
    """Dos o tres burbujas reales seguidas, cada una un poco más aguda: algo que sube o se llena."""
    rng = azar(semilla); y = F(1074); evs = [e for e in eventos(y, -34.0, 90.0) if 0.035 * SR < e[1] - e[0] < 0.11 * SR]
    idx = rng.choice(len(evs), cuantas, replace=False); capas = []
    for k, i in enumerate(idx):
        a, b = evs[i]; s = recortar(hp(y[a:b], 80), -40.0, 1.0, -50.0, 10.0)
        capas.append((norm(tono(s, sube * k)), k * sep * (1 + rng.uniform(-0.2, 0.2)), -1.5 * k))
    return mezclar(*capas)


def caja_registradora(semilla, campana=479, **_):
    """Caja registradora: campanilla, cajón que sale y monedas que se acomodan."""
    rng = azar(semilla)
    c = recortar(hp(F(campana), 200), -40.0, 1.5, -50.0, 20.0, max_s=1.1)
    cj = F(1499); cj = recortar(hp(cj, 60), -38.0, 1.5, -45.0, 20.0, max_s=0.7)
    y193 = F(193); evs = [e for e in eventos(y193, -34.0, 90.0) if 0.06 * SR < e[1] - e[0] < 0.7 * SR]
    capas = [(norm(c, -20), 0.0, 0.0), (norm(cj, -20), 0.09, -5.0)]
    for k in range(3):
        a, b = evs[int(rng.integers(len(evs)))]; m = recortar(hp(y193[a:b], 300), -40.0, 1.0, -48.0, 15.0, max_s=0.5)
        capas.append((norm(m, -22), 0.36 + 0.11 * k + rng.uniform(0, 0.03), -6.0 - 2 * k))
    return mezclar(*capas)


def cinta_metrica(semilla, largo=6, cierre=True, **_):
    """Cinta métrica: la lámina sale con su tableteo y, si cierre, vuelve y golpea la carcasa."""
    rng = azar(semilla); y = F(443); evs = [e for e in eventos(y, -34.0, 90.0) if 0.2 * SR < e[1] - e[0] < 0.6 * SR]
    capas = []; t = 0.0
    for k in range(largo if not cierre else 2):
        a, b = evs[int(rng.integers(len(evs)))]; s = recortar(hp(y[a:b], 300), -38.0, 1.0, -45.0, 10.0, max_s=0.32)
        s = tono(s, -5 + rng.uniform(-1, 1) + (0.4 * k if not cierre else 0))
        capas.append((norm(s, -22), t, -1.0)); t += len(s) / SR * 0.62
    if cierre:
        z = S.cinta(semilla, dur=0.34, sentido=1, f=(900, 3600))                 # la lámina que vuelve corriendo
        capas.append((norm(z, -24), t, -4.0)); t += 0.33
        g = golpe_de(9, 1, hp_hz=120); capas.append((norm(tono(g, -4), -19), t, 0.0))
    return mezclar(*capas)


def sello(semilla, **_):
    """Sello de goma: golpe sordo sobre papel y mesa, con el clic del mango."""
    rng = azar(semilla)
    m = golpe_de(1025, int(rng.integers(0, 6)), hp_hz=40)                         # golpe grave en tablas
    p = golpe_de(576, int(rng.integers(0, 6)), hp_hz=80)                          # tela/lona: lo blando del sello
    c = golpe_de(1580, 0, hp_hz=400)                                              # clic de mecanismo
    return mezclar((norm(tono(m, 3), -18), 0.004, 0.0), (norm(p, -20), 0.0, -4.0), (norm(tono(c, -3), -24), 0.0, -9.0))


def arrastrar_soltar(semilla, solo=None, **_):
    """Arrastrar y soltar: clic de agarre, roce mientras se mueve y golpe blando al soltar. solo = 'arrastrar' | 'soltar'."""
    rng = azar(semilla)
    clic = golpe_de(29, 1 + int(rng.integers(0, 3)), hp_hz=300)
    y = F(1818 if semilla % 2 else 1819); roce = recortar(hp(y, 250), -36.0, 1.5, -40.0, 20.0)
    i = int(rng.uniform(0.15, 0.35) * len(roce)); d = int(rng.uniform(0.28, 0.42) * SR); roce = roce[i:i + d].copy()
    roce *= campana_t(len(roce), 0.45, 0.3, 0.33)[:, None]
    y4 = F(1204); ev4 = [e for e in eventos(y4, -34.0, 90.0) if 0.14 * SR < e[1] - e[0] < 0.42 * SR]
    e4 = ev4[int(rng.integers(len(ev4)))]; cae = recortar(hp(y4[e4[0]:e4[1]], 45), -38.0, 1.5, -50.0, 20.0)      # vaso que se posa: golpe corto y redondo
    if solo == "arrastrar": return mezclar((norm(clic, -27), 0.0, -4.0), (norm(roce, -24), 0.03, 0.0))
    if solo == "soltar": return norm(cae, -19)
    return mezclar((norm(clic, -27), 0.0, -4.0), (norm(roce, -24), 0.03, 0.0), (norm(cae, -19), 0.03 + len(roce) / SR - 0.05, 0.0))


def abrir(semilla, cerrar=False, **_):
    """Abrir (o cerrar) una ventana o un panel: aire corto que sube + pop real; al cerrar, aire que baja + golpe blando."""
    rng = azar(semilla)
    if not cerrar:
        a = S.whoosh(semilla, dur=0.2, f=(500, 2600, 3400), centro=0.7, sube=0.3, baja=0.14, q=1.2, cuerpo_db=-8)
        y = F(1038); evs = eventos(y, -34.0, 90.0); e = evs[int(rng.integers(len(evs)))]
        p = recortar(hp(y[e[0]:e[1]], 100), -30.0, 1.0, -48.0, 10.0)
        return mezclar((norm(a, -23), 0.0, 0.0), (norm(tono(p, 3), -21), 0.13, 0.0))
    a = S.whoosh(semilla, dur=0.22, f=(3200, 1800, 400), centro=0.3, sube=0.14, baja=0.3, q=1.2, cuerpo_db=-6)
    g = golpe_de(576, int(rng.integers(0, 6)), hp_hz=50)
    return mezclar((norm(a, -23), 0.0, 0.0), (norm(g, -20), 0.15, 0.0))


def rueda(semilla, pasos=6, **_):
    """Rueda del ratón: varios dientes seguidos, suaves. Para scroll."""
    rng = azar(semilla); y = F(2655); evs = [e for e in eventos(y, -34.0, 60.0) if 0.03 * SR < e[1] - e[0] < 0.08 * SR]
    capas = []; t = 0.0
    for k in range(pasos):
        a, b = evs[int(rng.integers(len(evs)))]; s = recortar(lp(hp(y[a:b], 500), 6500), -38.0, 0.8, -45.0, 8.0, max_s=0.04)
        capas.append((norm(tono(s, rng.uniform(-3, -1)), -28), t, rng.uniform(-2.5, 0))); t += rng.uniform(0.034, 0.05) * (1 + 0.5 * k / pasos)
    return mezclar(*capas)


def glitch_real(semilla, num=2156, dur=0.32, **_):
    """Glitch suave hecho con cinta real: trocitos que se repiten y saltan, sin chirridos digitales."""
    rng = azar(semilla); y = hp(F(num), 200); n = int(dur * SR); out = np.zeros((n, 2)); t = 0
    while t < n:
        g = int(rng.uniform(0.014, 0.045) * SR); rep = int(rng.choice([1, 1, 2, 3])); a = int(rng.uniform(0.1, 0.8) * (len(y) - g))
        trozo = y[a:a + g].copy(); k = min(40, g // 4); w = np.ones(g); w[:k] = np.linspace(0, 1, k); w[-k:] = np.linspace(1, 0, k); trozo *= w[:, None]
        if rng.random() < 0.3: trozo = trozo[::-1]
        for _ in range(rep):
            m = min(g, n - t)
            if m <= 0: break
            if rng.random() > 0.2: out[t:t + m] += trozo[:m]
            t += g
    return lp(out * campana_t(n, 0.35, 0.5, 0.6, 2.0)[:, None], 9000)


def zoom(semilla, entra=True, dur=0.32, **_):
    """Zoom: soplido real que se acerca (o se aleja) con un filtro que sube (o baja)."""
    rng = azar(semilla); y = F(747); evs = [e for e in eventos(y, -34.0, 90.0) if 0.7 * SR < e[1] - e[0] < 1.4 * SR]
    a, b = evs[int(rng.integers(len(evs)))]; s = hp(y[a:b], 150); i = int(0.1 * len(s)); s = s[i:i + int(dur * SR)].copy(); n = len(s)
    t = np.linspace(0, 1, n); e = (t ** 1.8 if entra else (1 - t) ** 1.6)
    e *= np.minimum(1, np.minimum(t / 0.04, (1 - t) / 0.06))
    brillo = S.whoosh(semilla, dur=n / SR, f=((600, 3200, 5200) if entra else (5200, 2600, 500)), centro=(0.8 if entra else 0.15),
                      sube=(0.45 if entra else 0.12), baja=(0.14 if entra else 0.5), q=1.6, cuerpo_db=-12)
    m = min(n, len(brillo))
    return mezclar((norm(s[:m] * e[:m, None], -24), 0.0, -3.0), (norm(brillo[:m], -22), 0.0, 0.0))


def _rugido(dur, t0=1.5, hp_hz=70):
    """Tramo de fuego de verdad (llama grande, grave y continua)."""
    y = F(1340); t0 = max(0.2, min(t0, len(y) / SR - dur - 0.1)); a = int(t0 * SR); return hp(y[a:a + int(dur * SR)].copy(), hp_hz)


def llamarada(semilla, dur=1.3, con_fosforo=True, **_):
    """Algo se prende: chasquido de fósforo y una llama real que sube de golpe y se asienta."""
    rng = azar(semilla); r = _rugido(dur, 1.0 + 1.7 * (semilla % 4)); n = len(r); t = np.arange(n) / SR
    e = np.minimum(1, t / 0.05) * (0.25 + 0.75 * np.exp(-t / 0.33)) * np.minimum(1, (dur - t) / 0.35)
    aire_ = S.whoosh(semilla, dur=0.42, f=(300, 1500, 500), centro=0.3, sube=0.16, baja=0.4, q=0.7, cuerpo_db=-2, brillo_db=-3)
    capas = [(norm(r * e[:, None], -20), 0.03, 0.0), (norm(aire_, -22), 0.0, -3.0)]
    if con_fosforo:
        f = golpe_de(4, 0, hp_hz=300, cola=-45.0); capas.append((norm(f, -22), 0.0, -2.0))
    return mezclar(*capas)


def fogata(semilla, t0=5.0, dur=2.2, rugido_db=-9.0, **_):
    """Fogata: chisporroteo de leña de una grabación sobre el rumor grave de otra llama."""
    y = F(2857); a = int(t0 * SR); ch = limpiar(hp(y[a:a + int(dur * SR)].copy(), 200), fuerza=0.5)
    r = lp(_rugido(dur, 0.8 + (semilla % 5) * 1.3), 2500)
    m = mezclar((norm(ch, -22), 0.0, 0.0), (norm(r, -22), 0.0, rugido_db))
    n = len(m); k1 = int(0.08 * SR); k2 = int(min(0.6, dur * 0.25) * SR)
    m[:k1] *= np.linspace(0, 1, k1)[:, None] ** 2; m[-k2:] *= np.linspace(1, 0, k2)[:, None] ** 2
    return np.concatenate([m, np.zeros((16, 2))])


# ── pasadas de aire hechas con grabaciones (whooshes, latigazos, subidas y bajadas) ───────────────────────
def _env_lento(y, ms=60.0):
    m = (y ** 2).mean(1); w = max(1, int(ms * SR / 1000)); c = np.concatenate([[0.0], np.cumsum(m)]); i = np.arange(len(m))
    a = np.maximum(0, i - w // 2); b = np.minimum(len(m), i + w // 2 + 1); return np.sqrt((c[b] - c[a]) / (b - a) + 1e-20)


def _estirar(y, factor):
    """Alarga sin cambiar el tono (vocoder de fase): para texturas de aire y tela, que lo aguantan bien."""
    import librosa
    return np.stack([librosa.effects.time_stretch(y[:, c].astype(np.float32), rate=1.0 / factor) for c in range(2)], 1).astype(np.float64)


def _tono(y, st):
    from fractions import Fraction
    from scipy.signal import resample_poly
    if abs(st) < 0.01: return y
    fr = Fraction(2 ** (-st / 12)).limit_denominator(64); return resample_poly(y, fr.numerator, fr.denominator, axis=0)


def _textura(num, dur, semilla, tono=0.0, plana=0.75, hp_hz=90, continua=False):
    """Tramo vivo de una grabación continua (tela, viento, papel, aire), llevado a «dur» segundos y con su volumen aplanado
    en parte: conserva el grano real, pero la forma del gesto la pone la pasada."""
    rng = azar(semilla * 7 + int(num)); y = hp(F(num), hp_hz); falta = int(dur * 2 ** (tono / 12) * SR) + 64
    if len(y) > falta + SR // 10:
        e = _env_lento(y, 200.0); paso = max(1, (len(y) - falta) // 60); ini = np.arange(0, len(y) - falta, paso)
        if continua: e = _env_lento(y, 30.0)                 # el tramo sin huecos, para que ninguna capa entre de golpe
        fuerza = np.array([(e[i:i + falta].min() if continua else e[i:i + falta].mean()) for i in ini])
        mejores = ini[np.argsort(fuerza)[::-1][:(3 if continua else max(3, len(ini) // 5))]]
        a = int(mejores[int(rng.integers(len(mejores)))]); s = y[a:a + falta].copy()
    else:
        ev = eventos(y, -40.0, 120.0); a, b = max(ev, key=lambda q: q[1] - q[0]) if ev else (0, len(y)); s = y[a:b].copy()
        s = _estirar(s, falta / len(s) * 1.02)[:falta]
    s = _tono(s, tono); e = _env_lento(s, 70.0); s = s / (e[:, None] / e.max() + 0.05) ** plana
    return s / (np.abs(s).max() + 1e-12)


def _paso(num, i=0, tono=0.0, hp_hz=70):
    """Una pasada real (vara, cuerda o espada que corta el aire), afinada. Devuelve (audio, muestra del pico)."""
    y = F(num); ev = eventos(y, -34.0, 90.0); a, b = ev[i % len(ev)]; pre = int(0.04 * SR); a = max(0, a - pre)
    s = _tono(hp(y[a:b + int(0.08 * SR)], hp_hz), tono); k = min(len(s), int(0.03 * SR)); s[:k] *= np.linspace(0, 1, k)[:, None] ** 2
    s[-k:] *= np.linspace(1, 0, k)[:, None] ** 2
    return s / (np.abs(s).max() + 1e-12), int(np.argmax(_env_lento(s, 12.0)))


def pasada(semilla, dur=0.5, pico=0.62, capas=(), golpe=None, de=-0.7, a=0.7, doppler=(1.5, -3.0), forma=2.3, cola=4.5, oscuro=700.0,
           apoyo_db=-15.0, corta=None, reverso=None, techo=7500.0, presencia=None, entra_golpe=None, continua=False, **_):
    """Algo pasa por delante: se acerca despacio, tiene un pico claro, baja de tono al pasar, cruza de un lado al otro y se va rápido.
    capas: [(grabación, tono, dB)] texturas reales que hacen el cuerpo · golpe: (grabación, evento, tono, dB) pasada real puesta en el pico
    corta: "despues" deja solo el acercamiento (subida) · "antes" deja solo la salida (bajada) · reverso: (grabación, evento, tono, dB) al revés."""
    rng = azar(semilla); n = int(dur * SR); tp = int(pico * n); t = np.arange(n); margen = 1.25
    cuerpo = np.zeros((int(n * margen) + 256, 2))
    for num, tono, g in capas:
        s = _textura(num, dur * margen + 0.02, semilla, tono, continua=continua); m = min(len(s), len(cuerpo)); cuerpo[:m] += s[:m] * lin(g)
    # Doppler: se lee la textura más deprisa antes del pico y más despacio después
    st = doppler[0] + (doppler[1] - doppler[0]) / (1 + np.exp(-(t - tp) / (0.07 * n))); vel = 2 ** (st / 12); pos = np.cumsum(vel); pos *= min(1.0, (len(cuerpo) - 2) / pos[-1])
    i0 = np.floor(pos).astype(int); fr = (pos - i0)[:, None]; y = cuerpo[i0] * (1 - fr) + cuerpo[i0 + 1] * fr
    # forma: acercamiento lento que acelera, salida rápida
    e = np.where(t <= tp, (t / max(1, tp)) ** forma, np.exp(-(t - tp) / max(1.0, (n - tp) / cola)))
    e *= np.minimum(1.0, (n - t) / (0.12 * (n - tp) + 1)); e *= 0.85 + 0.15 * np.clip(_env_lento(rng.normal(size=(n, 2)), 25.0) / 0.7, 0.5, 1.4)
    # lejos suena opaco, al pasar se abre
    w = (e / e.max())[:, None] ** 0.6; y = (lp(y, oscuro) * (1 - w) + y * w) * e[:, None]
    capas_fin = [(norm(y, -22), 0.0, 0.0)]
    if apoyo_db is not None:           # aire sintetizado, solo de apoyo y muy por debajo
        ap = S.whoosh(semilla, dur=dur, f=(400, 2400, 700), centro=pico, sube=0.3, baja=0.16, q=0.8)
        capas_fin.append((norm(ap[:n], -22), 0.0, apoyo_db))
    if golpe:
        num, i, tono, g = golpe; s, pk = _paso(num, i, tono)
        if entra_golpe: k = min(max(pk, 64), int(entra_golpe * SR / 1000)); s = s[max(0, pk - k):].copy(); s[:min(k, pk)] *= (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, min(k, pk))))[:, None] ** 1.5; pk = min(k, pk)   # entra de a poco: sin borde en los agudos
        capas_fin.append((norm(s, -22), max(0.0, (tp - pk) / SR), g))
    if reverso:
        num, i, tono, g = reverso; s, pk = _paso(num, i, tono); s = s[::-1]; capas_fin.append((norm(s, -22), max(0.0, (tp - (len(s) - pk)) / SR), g))
    y = mezclar(*capas_fin)
    y = np.concatenate([y, np.zeros((max(0, n - len(y)), 2))])[:n]; f = max(64, int(0.18 * (n - tp))); y[-f:] *= np.linspace(1, 0, f)[:, None] ** 1.5      # la pasada real no alarga la salida
    y = lp(estante(y, 1400.0, presencia if presencia is not None else (9.0 if oscuro >= 600 else 4.0)), techo); n2 = len(y); t2 = np.arange(n2)       # presencia: que se oiga también en el altavoz de un teléfono
    # cruza de un lado al otro, pasando por el centro en el pico
    p = de + (a - de) / (1 + np.exp(-(t2 - tp) / (0.06 * n))); ang = (p + 1) * np.pi / 4; mono = y.mean(1)
    y = 0.2 * y + 0.8 * np.stack([mono * np.cos(ang), mono * np.sin(ang)], 1) * np.sqrt(2)
    if corta == "despues":
        f = int(0.012 * SR); y = y[:tp + f].copy(); y[-f:] *= np.linspace(1, 0, f)[:, None] ** 2
    elif corta == "antes":
        f = int(0.004 * SR); i = max(0, tp - f); y = y[i:].copy(); y[:f] *= np.linspace(0, 1, f)[:, None]
    return np.concatenate([y, np.zeros((16, 2))])


def latigazo(semilla=0, paso=(573, 0, 6.0), tela=None, chasquido_db=None, de=-0.5, a=0.5, **_):
    """Latigazo: una pasada real muy rápida (afinada hacia arriba), con tela o un chasquido de látigo encima."""
    s, pk = _paso(*paso); capas = [(norm(s, -22), 0.0, 0.0)]
    if tela:
        num, i, tono, g = tela; q, pk2 = _paso(num, i, tono, hp_hz=300); capas.append((norm(q, -22), max(0.0, (pk - pk2) / SR), g))
    if chasquido_db is not None:
        q, pk2 = _paso(2949, 0, 0.0, hp_hz=500); q = q[:int(0.12 * SR)]; q[-480:] *= np.linspace(1, 0, 480)[:, None]; capas.append((norm(q, -22), max(0.0, (pk - pk2) / SR + 0.01), chasquido_db))
    y = mezclar(*capas); n = len(y); t = np.arange(n); p = de + (a - de) / (1 + np.exp(-(t - pk) / (0.1 * n))); ang = (p + 1) * np.pi / 4; mono = y.mean(1)
    return 0.35 * y + 0.65 * np.stack([mono * np.cos(ang), mono * np.sin(ang)], 1) * np.sqrt(2)

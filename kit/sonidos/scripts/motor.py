#!/usr/bin/env python3
"""Motor del banco de sonidos BizzCut: utilidades de audio, medidas y síntesis.

Todo trabaja en float64, 48 kHz, forma (n, 2). Nada aquí lee librerías comerciales.
"""
import os
import numpy as np
import soundfile as sf
from math import gcd
from scipy.signal import butter, sosfilt, sosfiltfilt, resample_poly, stft, istft

SR = 48000
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ULTIMO_CORTE = -99.0


# ───────────────────────── básicos ─────────────────────────
def db(x): return 20 * np.log10(np.maximum(np.abs(x), 1e-12))
def lin(d): return 10 ** (d / 20)


def estereo(y):
    y = np.asarray(y, dtype=np.float64)
    if y.ndim == 1: y = np.stack([y, y], 1)
    if y.shape[1] == 1: y = np.repeat(y, 2, 1)
    return y[:, :2]


def cargar(path):
    y, sr = sf.read(path, dtype="float64", always_2d=True)
    y = estereo(y)
    if sr != SR:
        g = gcd(SR, sr); y = resample_poly(y, SR // g, sr // g, axis=0)
    return y


def desaturar(y, max_corrida=10):
    """Repara el recorte digital corto: cada corrida de muestras pegadas al tope se reconstruye con una curva cúbica
    apoyada en las muestras sanas de los lados. Devuelve (audio, reparadas, [corridas largas que no se pudieron reparar])."""
    from scipy.interpolate import CubicSpline
    y = y.copy(); reparadas = 0; malas = []
    for c in range(y.shape[1]):
        x = y[:, c]; pk = np.abs(x).max()
        if pk < 0.97: continue
        tope = np.abs(x) >= pk * 0.9985
        idx = np.nonzero(tope)[0]
        if len(idx) < 2: continue
        cortes = np.nonzero(np.diff(idx) > 1)[0]; ini = np.r_[idx[0], idx[cortes + 1]]; fin = np.r_[idx[cortes], idx[-1]]
        for a, b in zip(ini, fin):
            L = b - a + 1
            if L < 2: continue
            if L > max_corrida or a < 6 or b > len(x) - 7: malas.append((int(a), int(b))); continue
            xs = np.r_[np.arange(a - 5, a), np.arange(b + 1, b + 6)]
            x[a:b + 1] = CubicSpline(xs, x[xs])(np.arange(a, b + 1)); reparadas += L
    return y, reparadas, malas


def cargar_fuente(path):
    """Carga una grabación fuente reparando recortes cortos. Devuelve (audio a 48 kHz, tramos malos en muestras de 48 kHz).
    Tras reparar baja 1 dB para dejar sitio a los picos reconstruidos."""
    y, sr = sf.read(path, dtype="float64", always_2d=True)
    y, rep, malas = desaturar(estereo(y))
    if rep: y = y * 0.89
    if sr != SR:
        g = gcd(SR, sr); y = resample_poly(y, SR // g, sr // g, axis=0)
    return y, [(int(a * SR / sr), int(b * SR / sr) + 1) for a, b in malas]


def hp(y, f, orden=2): return sosfiltfilt(butter(orden, f, "highpass", fs=SR, output="sos"), y, axis=0)
def lp(y, f, orden=2): return sosfiltfilt(butter(orden, min(f, SR * 0.49), "lowpass", fs=SR, output="sos"), y, axis=0)
def bp(y, f1, f2, orden=2): return sosfiltfilt(butter(orden, [f1, min(f2, SR * 0.49)], "bandpass", fs=SR, output="sos"), y, axis=0)


def estante(y, f, g_db, alto=True):
    """Estante suave: suma o resta la banda por encima (alto) o por debajo de f."""
    banda = hp(y, f, 1) if alto else lp(y, f, 1)
    return y + banda * (lin(g_db) - 1)


def campana(y, f, g_db, q=1.0):
    b = bp(y, f / (2 ** (0.5 / q)), f * (2 ** (0.5 / q)), 1)
    return y + b * (lin(g_db) - 1)


def env_rms(y, ms=5.0):
    m = (estereo(y) ** 2).mean(1); w = max(1, int(ms * SR / 1000))
    return np.sqrt(np.convolve(m, np.ones(w) / w, "same") + 1e-20)


def pico_real(y):
    return float(db(np.abs(resample_poly(estereo(y), 4, 1, axis=0)).max()))


def fundidos(y, entra_ms=1.0, sale_ms=15.0, curva=2.0):
    y = y.copy(); n = len(y)
    a = min(int(entra_ms * SR / 1000), n // 4); b = min(int(sale_ms * SR / 1000), n // 2)
    if a > 0: y[:a] *= (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, a)))[:, None]
    if b > 0: y[-b:] *= (np.linspace(1, 0, b) ** curva)[:, None]
    y[-1] = 0.0
    return y


def recortar(y, umbral_db=-42.0, pre_ms=1.5, cola_db=-55.0, cola_min_ms=20.0, max_s=None, sale_ms=None, entra_ms=None):
    """Quita el silencio del inicio (deja pre_ms antes del ataque) y corta la cola cuando cae a cola_db."""
    y = estereo(y); e = env_rms(y, 2.0); pk = e.max()
    i0 = int(np.argmax(e > pk * lin(umbral_db)))
    i0 = max(0, i0 - int(pre_ms * SR / 1000))
    e2 = env_rms(y, 10.0); sobre = np.nonzero(e2 > e2.max() * lin(cola_db))[0]
    i1 = min(len(y), int(sobre[-1]) + int(cola_min_ms * SR / 1000)) if len(sobre) else len(y)
    if max_s: i1 = min(i1, i0 + int(max_s * SR))
    global ULTIMO_CORTE
    ULTIMO_CORTE = round(float(db(e2[min(i1, len(e2)) - 1] / e2.max())), 1)      # nivel donde se cortó la cola, respecto al pico
    y = y[i0:i1]
    dur = len(y) / SR
    s = sale_ms if sale_ms is not None else float(np.clip(dur * 1000 * 0.25, 8, 120))
    return fundidos(y, entra_ms if entra_ms is not None else min(1.0, pre_ms), s)


def nivelar(y, rms50_db=-18.0, techo_dbtp=-1.5):
    """Sube o baja hasta que la parte más fuerte (RMS de 50 ms) quede en rms50_db; nunca pasa de techo_dbtp."""
    y = estereo(y); r = env_rms(y, 50.0).max()
    y = y * (lin(rms50_db) / r)
    tp = pico_real(y)
    if tp > techo_dbtp: y = y * lin(techo_dbtp - tp)
    return y


def saturar(y, empuje_db=6.0):
    g = lin(empuje_db); return np.tanh(y * g) / np.tanh(g)


def transitorio(y, mas_db=4.0, ms=8.0):
    """Realza (o suaviza, con valores negativos) el ataque comparando una envolvente rápida con una lenta."""
    rapida = env_rms(y, 1.0); lenta = env_rms(y, ms * 4)
    dif = np.clip(db(rapida) - db(lenta), 0, 12) / 12
    return y * lin(mas_db * dif)[:, None]


def ancho(y, cantidad=1.0):
    m = y.mean(1, keepdims=True); s = (y - m); return m + s * cantidad


def haas(y, ms=0.35, lado=1):
    """Un pelo de anchura para fuentes mono, sin eco: retraso sub-milisegundo y filtros distintos por canal."""
    y = estereo(y).copy(); d = int(ms * SR / 1000)
    if d > 0:
        c = y[:, lado].copy(); c[d:] = c[:-d]; c[:d] = 0; y[:, lado] = c
    return y


def paneo(y, p):
    """p en [-1, 1], o un vector por muestra. Ley de potencia constante."""
    y = estereo(y); m = y.mean(1)
    ang = (np.asarray(p) + 1) * np.pi / 4
    return np.stack([m * np.cos(ang), m * np.sin(ang)], 1) * np.sqrt(2)


def mezclar(*capas):
    """mezclar((y, t_inicio_s, ganancia_db), ...) → suma alineada."""
    n = max(int(t * SR) + len(y) for y, t, g in capas)
    out = np.zeros((n, 2))
    for y, t, g in capas:
        i = int(t * SR); out[i:i + len(y)] += estereo(y) * lin(g)
    return out


def tono(y, semitonos):
    """Cambio de tono por remuestreo (también cambia la duración, como en una cinta)."""
    r = 2 ** (semitonos / 12); n = int(len(y) / r)
    x = np.linspace(0, len(y) - 1, n); i = x.astype(int); f = (x - i)[:, None]
    j = np.minimum(i + 1, len(y) - 1)
    return y[i] * (1 - f) + y[j] * f


def limpiar(y, ruido=None, fuerza=1.0, suelo_db=-18.0):
    """Puerta espectral suave: baja lo que no supera el ruido de fondo de la propia grabación.
    El perfil de ruido sale de `ruido` (un tramo en silencio) o de los cuadros más callados."""
    y = estereo(y); nfft = 1024; salto = 256; out = []
    for c in range(2):
        f, t, Z = stft(y[:, c], SR, nperseg=nfft, noverlap=nfft - salto)
        M = np.abs(Z)
        if ruido is not None:
            _, _, Zr = stft(estereo(ruido)[:, c], SR, nperseg=nfft, noverlap=nfft - salto); perfil = np.abs(Zr).mean(1)
        else:
            en = M.sum(0); k = max(3, int(len(en) * 0.12)); perfil = M[:, np.argsort(en)[:k]].mean(1)
        umbral = perfil[:, None] * 2.2 * fuerza
        g = np.clip((M - umbral) / (M + 1e-12), lin(suelo_db), 1.0)
        # suaviza la ganancia en tiempo y frecuencia para que no "burbujee"
        g = np.maximum(g, np.roll(g, 1, 1) * 0.7)
        nucleo = np.ones(3) / 3
        g = np.apply_along_axis(lambda v: np.convolve(v, nucleo, "same"), 0, g)
        _, x = istft(Z * g, SR, nperseg=nfft, noverlap=nfft - salto)
        out.append(x[:len(y)])
    n = min(len(out[0]), len(out[1])); return np.stack([out[0][:n], out[1][:n]], 1)


def eventos(y, umbral_db=-34.0, silencio_ms=90.0, cola_db=-50.0, min_ms=12.0, pre_ms=3.0, cola_max_s=2.5):
    """Separa una grabación en sus golpes o tomas. Devuelve [(inicio, fin)] en muestras, con cola natural."""
    y = estereo(y); e = env_rms(y, 5.0); pk = e.max(); n = len(e)
    act = e > pk * lin(umbral_db); gap = int(silencio_ms * SR / 1000)
    d = np.diff(np.r_[0, act.astype(np.int8), 0]); ini = np.nonzero(d == 1)[0]; fin = np.nonzero(d == -1)[0]
    if not len(ini): return []
    # une lo que está separado por menos de `gap`
    A = [int(ini[0])]; J = []
    for k in range(1, len(ini)):
        if ini[k] - fin[k - 1] >= gap: J.append(int(fin[k - 1])); A.append(int(ini[k]))
    J.append(int(fin[-1])); out = []
    for k, (a, j) in enumerate(zip(A, J)):
        rp = e[a:j].max(); tope = min(n, j + int(cola_max_s * SR), A[k + 1] if k + 1 < len(A) else n)
        bajo = np.nonzero(e[j:tope] <= rp * lin(cola_db))[0]
        c = j + int(bajo[0]) if len(bajo) else tope
        ini_ = max(0, a - int(pre_ms * SR / 1000))
        if (j - a) >= int(min_ms * SR / 1000) * 0.5 and (c - ini_) >= int(min_ms * SR / 1000): out.append((ini_, c))
    return out


# ───────────────────────── medidas ─────────────────────────
def medir(y):
    import pyloudnorm as pyln
    y = estereo(y); n = len(y); mono = y.mean(1)
    a = np.abs(y).max(1); pk = a.max()
    ataque = int(np.argmax(a > pk * 0.3))
    r50 = env_rms(y, 50.0); pico = int(np.argmax(r50))
    S = np.abs(np.fft.rfft(mono * np.hanning(n))) ** 2; f = np.fft.rfftfreq(n, 1 / SR)
    z = np.concatenate([y, np.zeros((max(0, int(0.45 * SR) - n), 2))]) if n < int(0.45 * SR) else y
    try: lufs = float(pyln.Meter(SR).integrated_loudness(z))
    except Exception: lufs = float("-inf")
    e5 = env_rms(y, 5.0); edb = db(e5 / e5.max()); ip = int(np.argmax(e5))
    bajo = np.nonzero(edb[ip:] < -30)[0]
    return {
        "duracion": round(n / SR, 3),
        "ataque_ms": round(ataque / SR * 1000, 1),
        "pico_ms": round(pico / SR * 1000, 1),
        "pico_dbtp": round(pico_real(y), 2),
        "rms_db": round(float(db(np.sqrt((y ** 2).mean()))), 2),
        "rms50_max_db": round(float(db(r50.max())), 2),
        "lufs": round(lufs, 1) if np.isfinite(lufs) else None,
        "brillo_hz": int((S * f).sum() / (S.sum() + 1e-20)),
        "graves_pct": round(float(S[f < 200].sum() / (S.sum() + 1e-20) * 100), 1),
        "caida30_ms": int(bajo[0] / SR * 1000) if len(bajo) else int((n - ip) / SR * 1000),
        "inicio_db": round(float(db(np.abs(y[:8]).max())), 1),
        "final_db": round(float(db(np.abs(y[-48:]).max())), 1),
        "correlacion": round(float(np.corrcoef(y[:, 0], y[:, 1])[0, 1]) if y[:, 0].std() > 0 and y[:, 1].std() > 0 else 1.0, 2),
    }


def guardar(rel, y):
    p = os.path.join(RAIZ, rel); os.makedirs(os.path.dirname(p), exist_ok=True)
    y = estereo(y); y[-1] = 0.0
    sf.write(p, y, SR, subtype="PCM_24")
    return p


# ───────────────────────── síntesis ─────────────────────────
def azar(semilla): return np.random.default_rng(semilla)


def ruido(n, rng, color=0.0):
    """Ruido estéreo sin correlación. color 0 = blanco, 1 = rosa, 2 = marrón."""
    x = rng.standard_normal((n, 2))
    if color:
        X = np.fft.rfft(x, axis=0); f = np.fft.rfftfreq(n, 1 / SR); f[0] = f[1]
        X *= (f[:, None] / 1000.0) ** (-color / 2); x = np.fft.irfft(X, n, axis=0)
    return x / (np.abs(x).max() + 1e-12)


def env(n, puntos, curva=1.0):
    """Envolvente por tramos: puntos = [(t_rel 0..1, valor)], interpolada y elevada a `curva`."""
    t = np.linspace(0, 1, n); xs, ys = zip(*puntos)
    return np.interp(t, xs, ys) ** curva


def campana_t(n, centro=0.5, sube=0.25, baja=0.35, forma=2.0):
    """Envolvente de whoosh: sube hasta `centro` y cae, con lados de distinta anchura (fracciones de n)."""
    t = np.linspace(0, 1, n)
    w = np.where(t < centro, sube, baja)
    e = np.exp(-0.5 * (np.abs(t - centro) / w) ** forma * 4)
    # los bordes llegan a cero de verdad (si no, el sonido empezaría o acabaría con un escalón)
    b0, b1 = e[0], e[-1]; borde = np.where(t < centro, b0, b1)
    return np.clip((e - borde) / (1 - borde), 0, 1)


def aire(n, rng, fc, q=1.2, color=1.0, inclin_db_oct=0.0):
    """Ruido con filtro que se mueve: fc es un vector (Hz) por muestra o un número. Se hace en STFT,
    así el barrido es suave y no hay filtros inestables. q alto = banda estrecha (silba); bajo = aire ancho."""
    x = ruido(n + 4096, rng, color); nfft = 2048; salto = 256
    fc = np.broadcast_to(np.asarray(fc, dtype=float), (n,))
    q = np.broadcast_to(np.asarray(q, dtype=float), (n,))
    out = []
    for c in range(2):
        f, t, Z = stft(x[:, c], SR, nperseg=nfft, noverlap=nfft - salto)
        idx = np.clip((t * SR).astype(int), 0, n - 1)
        F = np.maximum(f, 20.0)[:, None]; C = fc[idx][None, :]; Q = q[idx][None, :]
        oct_ = np.log2(F / C)
        G = np.exp(-0.5 * (oct_ * Q) ** 2) * lin(inclin_db_oct * oct_)
        _, y = istft(Z * G, SR, nperseg=nfft, noverlap=nfft - salto)
        out.append(y[:n])
    y = np.stack(out, 1); return y / (np.abs(y).max() + 1e-12)


def modal(n, modos, rng=None, golpe_ms=0.0):
    """Resonador modal: modos = [(f_hz, caida_s (a -60 dB), amplitud)]. Suena a objeto golpeado.
    golpe_ms > 0 suaviza el ataque como un mazo blando."""
    t = np.arange(n) / SR; y = np.zeros(n)
    for f, t60, a in modos:
        fase = rng.uniform(0, 0.4) if rng is not None else 0.0
        y += a * np.sin(2 * np.pi * f * t + fase) * np.exp(-6.91 * t / max(t60, 1e-4))
    if golpe_ms > 0:
        k = max(2, int(golpe_ms * SR / 1000)); y[:k] *= 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, k))
    return y


def barrido(n, f0, f1, t60, curva=1.0, fase=0.0):
    """Seno que se desliza de f0 a f1 con caída exponencial: gotas, pops, burbujas, golpes con cuerpo."""
    t = np.arange(n) / SR; u = (t / t[-1]) ** curva
    f = f0 * (f1 / f0) ** u
    return np.sin(2 * np.pi * np.cumsum(f) / SR + fase) * np.exp(-6.91 * t / t60)


def chasquido(n, rng, f1, f2, t60=0.004):
    """Golpecito de ruido filtrado: el 'tac' de contacto de cualquier clic."""
    x = bp(ruido(n, rng), f1, f2, 2) * np.exp(-6.91 * np.arange(n)[:, None] / SR / t60)
    return x / (np.abs(x).max() + 1e-12)


def cuerpo(y, resonancias, mezcla=0.5):
    """Hace sonar un ruido dentro de una 'caja': banco de resonadores (f, q, ganancia)."""
    out = np.zeros_like(y)
    for f, q, g in resonancias:
        out += bp(y, f / (2 ** (0.5 / q)), f * (2 ** (0.5 / q)), 1) * g
    return y * (1 - mezcla) + out * mezcla


def granos(fuente, n, rng, tam_ms=(20, 60), densidad=40.0, tono_st=(-2, 2), pos=None):
    """Nube granular: reparte trocitos de `fuente` a lo largo de n muestras."""
    fuente = estereo(fuente); out = np.zeros((n, 2)); t = 0.0
    while t < n / SR:
        g = int(rng.uniform(*tam_ms) * SR / 1000)
        p = rng.uniform(0, 1) if pos is None else float(np.clip(pos(t / (n / SR)) + rng.normal(0, 0.03), 0, 1))
        a = int(p * max(1, len(fuente) - g * 2)); trozo = fuente[a:a + g * 2]
        trozo = tono(trozo, rng.uniform(*tono_st))[:g]
        if len(trozo) < 16: t += 1 / densidad; continue
        trozo = trozo * np.hanning(len(trozo))[:, None]
        i = int(t * SR); m = min(len(trozo), n - i)
        if m > 0: out[i:i + m] += paneo(trozo[:m], rng.uniform(-0.5, 0.5))
        t += rng.exponential(1 / densidad)
    return out

#!/usr/bin/env python3
"""Efectos de sonido de un reel, sacados de librerías profesionales y puestos al fotograma.

Lee `sonido.json` del proyecto:
  {
    "voz": "salida/v6.mp4",                 // de aquí sale la voz (para agacharse debajo de ella y para la mezcla de prueba)
    "salida": "salida/sfx.wav",             // solo los efectos (stem)
    "prueba": "salida/v6_sfx.wav",          // voz + efectos, solo audio
    "librerias": {"boom": "/media/.../Sounds"},
    "agachar_db": 4,                        // cuánto bajan los efectos cuando hay voz
    "limitador": true,                      // opcional: contiene los picos en vez de bajar toda la pista (golpes secos del banco propio)
    "sonidos": {
      "foto":   {"archivo": "banco:camara/obturador", "db": -6},   // banco propio (kit/sonidos): turna sus variaciones solo
      "viento": {"archivo": "boom:Boom Library - Casual UI/Designed/UIMvmt_WHOOSH NEUTRAL-Wind Blow_B00M_CUDS.wav",
                 "var": [1, 3],             // variaciones del kit que se turnan (los archivos traen varias tomas)
                 "ancla": "pico",           // pico: el punto más fuerte cae en t (whooshes) · inicio: el ataque cae en t
                 "hp": 150, "lp": 14000,    // filtros de 18 dB/oct
                 "max": 1.2,                // corta la cola con fundido (s)
                 "db": -8}
    },
    "cues": [[16.00, "viento", "entra a la escena"], [22.82, "golpe", "sello 24/7", {"db": -2}]]
  }

Banco propio («banco:»): los sonidos de kit/sonidos, que sí se pueden redistribuir. "banco:camara/obturador" turna todas
sus variaciones; "banco:camara/obturador_2" usa solo esa; "var": [1, 3] elige por número. Traen su ancla en el catálogo
(inicio, pico o cero) y no necesitan "librerias" ni "kit". Lista: kit/sonidos/catalogo.json.

Cada sonido se nivela por su parte más fuerte (RMS de 50 ms a -18 dBFS) y después se le aplica su `db` (y el de la cue).
Los kits de Boom traen varias tomas en un archivo: se separan por silencio conservando la cola natural.

Uso:  python kit/herramientas/sonido.py proyectos/<reel>/sonido.json [--sin-prueba]
"""
import json, os, re, subprocess, sys
import numpy as np
import soundfile as sf
import pyloudnorm as pyln
from scipy.signal import butter, sosfilt, resample_poly

SR = 48000


def leer_json(p):
    txt = re.sub(r"(?m)^\s*//.*$|(?<=[,\[{\s])//[^\n]*", "", open(p, encoding="utf-8").read())
    return json.loads(txt)


def cargar(path):
    y, sr = sf.read(path, dtype="float32", always_2d=True)
    if y.shape[1] == 1: y = np.repeat(y, 2, 1)
    y = y[:, :2]
    if sr != SR:
        from math import gcd
        g = gcd(SR, sr); y = resample_poly(y, SR // g, sr // g, axis=0).astype("float32")
    return y


def tomas(y, umbral_db=-50, silencio_ms=120, cola_db=-62):
    """Separa un kit en sus tomas, cada una con su cola natural."""
    m = np.abs(y).mean(1); pk = m.max() + 1e-12
    env = np.convolve(m, np.ones(240) / 240, "same")
    act = env > pk * 10 ** (umbral_db / 20)
    gap = int(silencio_ms * SR / 1000); n = len(m); out = []; i = 0
    while i < n:
        if not act[i]: i += 1; continue
        a = j = i
        while j < n:
            if act[j]: j += 1; continue
            k = j
            while k < n and not act[k] and k - j < gap: k += 1
            if k - j >= gap or k >= n: break
            j = k
        rp = env[a:j].max(); c = j
        while c < n and env[c] > rp * 10 ** (cola_db / 20) and c - j < SR * 2: c += 1
        seg = y[max(0, a - int(0.004 * SR)):c]
        if len(seg) >= int(0.02 * SR) and rp >= pk * 0.05: out.append(seg.copy())
        i = j + 1
    return out or [y]


def filtrar(y, hp=None, lp=None):
    if hp: y = sosfilt(butter(3, hp, "highpass", fs=SR, output="sos"), y, axis=0)
    if lp: y = sosfilt(butter(3, lp, "lowpass", fs=SR, output="sos"), y, axis=0)
    return y.astype("float32")


def rms50(y):
    m = (y ** 2).mean(1); w = int(0.05 * SR)
    return np.sqrt(np.convolve(m, np.ones(w) / w, "same") + 1e-12)


BANCO = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "sonidos")
_catalogo = None


def del_banco(clave):
    """"camara/obturador" → todas sus variaciones (obturador_1.wav, _2...) · "camara/obturador_2" → solo esa.
    Devuelve [(ruta, ficha del catálogo)]. El banco propio vive en kit/sonidos y se puede redistribuir."""
    global _catalogo
    if _catalogo is None:
        _catalogo = {c["archivo"]: c for c in json.load(open(os.path.join(BANCO, "catalogo.json"), encoding="utf-8"))["sonidos"]}
    clave = clave[:-4] if clave.endswith(".wav") else clave
    fichas = [c for a, c in _catalogo.items() if re.fullmatch(re.escape(clave) + r"_\d+\.wav", a)]
    fichas.sort(key=lambda c: int(re.search(r"_(\d+)\.wav$", c["archivo"]).group(1)))
    if not fichas and clave + ".wav" in _catalogo: fichas = [_catalogo[clave + ".wav"]]
    if not fichas:
        import difflib
        nombres = sorted({c["clave"][6:] for c in _catalogo.values()})
        cerca = difflib.get_close_matches(clave, nombres, 4, 0.4)
        raise SystemExit(f"El banco no tiene «{clave}». Parecidos: {', '.join(cerca) or 'ninguno'}. Lista completa: kit/sonidos/catalogo.json")
    return [(os.path.join(BANCO, c["archivo"]), c) for c in fichas]


def preparar(spec, libs):
    pref, _, rel = spec["archivo"].partition(":")
    if pref == "banco":
        # banco propio: cada variación es un archivo. "var": [1, 3] elige por número de archivo; sin "var" se turnan todas.
        fichas = del_banco(rel)
        if spec.get("var") is not None:
            quiero = spec["var"] if isinstance(spec["var"], list) else [spec["var"]]
            fichas = [fichas[(v - 1) % len(fichas)] for v in quiero]
        vs = [cargar(p) for p, _ in fichas]; elegidas = list(range(len(vs)))
        if spec.get("recorte"): vs = [y[int(spec["recorte"][0] * SR):int(spec["recorte"][1] * SR)] for y in vs]
        spec = {"hp": None, "ancla": fichas[0][1].get("ancla", "inicio"), **spec}      # ya vienen limpios y con su ancla
    else:
        path = os.path.join(libs[pref], rel) if rel else spec["archivo"]
        y = cargar(path)
        if spec.get("recorte"): y = y[int(spec["recorte"][0] * SR):int(spec["recorte"][1] * SR)]   # tramo [a, b] s del archivo
        vs = tomas(y) if spec.get("kit", True) else [y]
        elegidas = spec.get("var", [0]); elegidas = elegidas if isinstance(elegidas, list) else [elegidas]
    out = []
    for v in elegidas:
        s = filtrar(vs[v % len(vs)], spec.get("hp", 80), spec.get("lp"))
        if spec.get("max") and len(s) > spec["max"] * SR:
            s = s[:int(spec["max"] * SR)]; nf = int(0.12 * SR); s[-nf:] *= np.linspace(1, 0, nf)[:, None] ** 2
        r = rms50(s); s *= 10 ** (-18 / 20) / r.max()
        ni = int(0.002 * SR); s[:ni] *= np.linspace(0, 1, ni)[:, None]
        nf = min(int(0.03 * SR), len(s) // 4); s[-nf:] *= np.linspace(1, 0, nf)[:, None]
        r = rms50(s)
        if spec.get("ancla", "inicio") == "pico": ancla = int(np.argmax(r))
        elif spec.get("ancla") == "cero": ancla = 0                                     # el archivo empieza en t (ráfagas)
        else: ancla = int(np.argmax(np.abs(s).mean(1) > np.abs(s).max() * 0.3)) + int(spec.get("adelanto", 0.0) * SR)
        out.append((s, ancla))
    return out


def voz_de(video):
    p = subprocess.run(["ffmpeg", "-v", "error", "-i", video, "-vn", "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
                       capture_output=True, check=True)
    return np.frombuffer(p.stdout, "float32").reshape(-1, 2).copy()


def envolvente_voz(v):
    m = np.sqrt(np.convolve((v ** 2).mean(1), np.ones(960) / 960, "same") + 1e-12)
    db = 20 * np.log10(m + 1e-9)
    hay = np.clip((db + 42) / 10, 0, 1)                 # 0 en silencio (< -42 dBFS), 1 con voz (> -32)
    # ataque 10 ms, suelta 180 ms
    out = np.empty_like(hay); a = np.exp(-1 / (0.010 * SR)); r = np.exp(-1 / (0.180 * SR)); x = 0.0
    for i in range(0, len(hay), 48):                    # cada ms
        h = hay[i]; x = a * x + (1 - a) * h if h > x else r * x + (1 - r) * h; out[i:i + 48] = x
    return out


def limitar(y, techo_db=-2.0, mira_ms=2.0, suelta_ms=80.0):
    """Limitador con anticipación: baja solo los picos que pasan del techo, sin distorsión audible.
    Se activa con "limitador": true en la partitura; sirve cuando los golpes secos no dejan subir el conjunto."""
    from scipy.ndimage import minimum_filter1d, uniform_filter1d
    T = 10 ** (techo_db / 20); a = np.abs(y).max(1); g = np.minimum(1.0, T / np.maximum(a, 1e-9))
    k = max(1, int(mira_ms * SR / 1000)); n = len(g)
    g = minimum_filter1d(g, 2 * k + 1, mode="nearest")
    r = np.exp(-1 / (suelta_ms * SR / 1000)); out = np.empty(n); x = 1.0
    for i in range(n):
        x = g[i] if g[i] < x else 1 - (1 - x) * r
        out[i] = x
    out = uniform_filter1d(np.minimum(out, g), k, mode="nearest")
    return (y * out[:, None]).astype("float32")


def pico_real(y):
    return 20 * np.log10(np.abs(resample_poly(y, 4, 1, axis=0)).max() + 1e-12)


def main():
    cfg_path = sys.argv[1]; base = os.path.dirname(os.path.abspath(cfg_path)); c = leer_json(cfg_path)
    R = lambda p: p if os.path.isabs(p) else os.path.join(base, p)
    # sin voz (promo mudo): una pista de silencio de "duracion" segundos; los efectos van solos
    voz = voz_de(R(c["voz"])) if c.get("voz") else np.zeros((int(c["duracion"] * SR), 2), "float32"); dur = len(voz) / SR
    sonidos = {k: preparar(s, c.get("librerias", {})) for k, s in c["sonidos"].items()}
    turno = {k: 0 for k in sonidos}
    ANCLAS = {k: sp.get("ancla") or (del_banco(sp["archivo"][6:])[0][1].get("ancla", "inicio") if sp["archivo"].startswith("banco:") else "inicio")
              for k, sp in c["sonidos"].items()}
    bus = np.zeros((len(voz) + SR * 3, 2), "float32"); filas = []
    for cue in c["cues"]:
        t, sid, nota = cue[0], cue[1], cue[2] if len(cue) > 2 else ""
        extra = cue[3] if len(cue) > 3 else {}
        opciones = sonidos[sid]; s, ancla = opciones[extra.get("var", turno[sid]) % len(opciones)]; turno[sid] += 1
        g = 10 ** ((c.get("ganancia_db", 0) + c["sonidos"][sid].get("db", 0) + extra.get("db", 0)) / 20)
        i0 = int(round(t * SR)) - ancla; a, b = max(0, i0), i0 + len(s)
        bus[a:b] += s[a - i0:] * g
        filas.append((t, sid, nota, ANCLAS[sid]))
    bus = bus[:len(voz)]
    # se agacha debajo de la voz
    hay = envolvente_voz(voz); bus *= (10 ** (-c.get("agachar_db", 4) * hay / 20))[:, None]
    if c.get("limitador"): bus = limitar(bus)
    tp = pico_real(bus)
    if tp > -1.5: bus *= 10 ** ((-1.5 - tp) / 20)
    sal = R(c["salida"]); sf.write(sal, bus, SR, subtype="PCM_24")
    medidor = pyln.Meter(SR)
    lv, ls = medidor.integrated_loudness(voz), medidor.integrated_loudness(bus)
    print(f"{len(filas)} sonidos en {dur:.1f} s ({len(filas) / dur * 10:.1f} cada 10 s)")
    rb, rv = rms50(bus), rms50(voz)
    print("     t  sonido     desfase  nivel  voz   (dBFS; desfase = dónde cae el pico/ataque respecto a t)")
    for t, sid, nota, anc in filas:
        a, b = (int((t - 0.2) * SR), int((t + 0.3) * SR)) if anc == "pico" else (int((t - 0.04) * SR), int((t + 0.08) * SR))
        w = rb[max(0, a):b]
        if anc == "pico": d = (np.argmax(w) + max(0, a)) / SR - t
        else:
            seg = np.abs(bus[max(0, a):b]).mean(1); d = (np.argmax(seg > seg.max() * 0.3) + max(0, a)) / SR - t
        nb, nv = 20 * np.log10(w.max() + 1e-9), 20 * np.log10(rv[int(t * SR)] + 1e-9)
        print(f"  {t:6.2f}  {sid:10s} {d * 1000:+5.0f} ms {nb:5.1f} {nv:5.1f}  {nota}")
    if c.get("voz"): print(f"voz {lv:.1f} LUFS · efectos {ls:.1f} LUFS ({lv - ls:.1f} LU por debajo) · pico real efectos {pico_real(bus):.1f} dBTP")
    else: print(f"efectos {ls:.1f} LUFS · pico real {pico_real(bus):.1f} dBTP")
    print(f"→ {sal}")
    if c.get("prueba") and "--sin-prueba" not in sys.argv:
        mix = voz + bus; tpm = pico_real(mix)
        if tpm > -1.0: mix *= 10 ** ((-1.0 - tpm) / 20)
        sf.write(R(c["prueba"]), mix, SR, subtype="PCM_24")
        print(f"mezcla {medidor.integrated_loudness(mix):.1f} LUFS, pico real {pico_real(mix):.1f} dBTP → {R(c['prueba'])}")


if __name__ == "__main__":
    main()

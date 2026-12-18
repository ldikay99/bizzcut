#!/usr/bin/env python3
"""Voz y efectos del video «El profe Arturo».
- voz.wav : la voz (edge-tts en-US-AndrewMultilingualNeural, -2 %, frases unidas con pausas diseñadas) colocada a LEAD s, limpia y normalizada (-16 LUFS, pico -1,5 dBTP).
- sfx.wav : la pista de efectos sola, armada con los eventos de escenas/NN_*.sfx.json (tiempos al fotograma).
  Fuentes: SOLO /home/dikay/Documentos/bizzcut/motor/studio/sound (cc0ui = CC0, cc0 = CC0 grabados, bank = sintetizados por el proyecto).
  Cada efecto se normaliza por su ventana más fuerte de 50 ms y queda `db` por debajo de esa referencia (≈ -18 a -30 dB bajo la voz).
Uso: python3 mezcla.py   → voz.wav, sfx.wav (48 kHz estéreo, misma duración que el video)
"""
import json, glob, os, subprocess, sys
import numpy as np

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(AQUI, "escenas"))
from comun import LEAD, TOTAL  # noqa: E402

SR = 48000
SND = "/home/dikay/Documentos/bizzcut/motor/studio/sound"
N = int(round(TOTAL * SR))


def leer(path, ch=1):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", str(ch), "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def ruta(fuente):
    tipo, nombre = fuente.split(":", 1)
    return {"ui": f"{SND}/cc0ui/{nombre}.mp3", "bank": f"{SND}/bank/{nombre}.wav", "cc0": f"{SND}/cc0/{nombre}.flac"}[tipo]


def escribir(path, y):
    st = np.stack([y, y], 1).astype(np.float32)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "pcm_s24le", path],
                   input=st.tobytes(), check=True)


# ---------------- voz
v = leer(os.path.join(AQUI, "voz", "voz_cruda.wav"))
voz = np.zeros(N, np.float32)
a = int(LEAD * SR)
voz[a:a + len(v)] = v[:N - a]
tmp = os.path.join(AQUI, "voz", "_voz_colocada.wav")
escribir(tmp, voz)
# limpieza suave (pasa altos 70 Hz) y normalización en dos pasadas
med = subprocess.run(["ffmpeg", "-hide_banner", "-i", tmp, "-af", "highpass=f=70,loudnorm=I=-16:TP=-1.5:LRA=9:print_format=json", "-f", "null", "-"],
                     capture_output=True, text=True).stderr
j = json.loads(med[med.rindex("{"):med.rindex("}") + 1])
ln = (f"highpass=f=70,loudnorm=I=-16:TP=-1.5:LRA=9:measured_I={j['input_i']}:measured_TP={j['input_tp']}:"
      f"measured_LRA={j['input_lra']}:measured_thresh={j['input_thresh']}:offset={j['target_offset']}:linear=true")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp, "-af", ln + ",aresample=48000", "-ac", "2", "-c:a", "pcm_s24le",
                "-t", f"{TOTAL:.4f}", os.path.join(AQUI, "voz.wav")], check=True)
os.remove(tmp)

# ---------------- efectos
REF = 10 ** (-12 / 20)   # ventana más fuerte de 50 ms → -12 dBFS RMS antes de aplicar `db` (deja los efectos ~18–22 dB bajo la voz)
cache = {}
sfx = np.zeros(N, np.float32)
eventos = []
for f in sorted(glob.glob(os.path.join(AQUI, "escenas", "[0-9]*.sfx.json"))):
    d = json.load(open(f))
    for e in d["sfx"]:
        eventos.append(dict(e, tg=d["t0"] + e["t"], escena=os.path.basename(f)[:-9]))
for e in eventos:
    p = ruta(e["f"])
    if p not in cache:
        x = leer(p)
        w = int(0.05 * SR)
        rms = max(np.sqrt(np.mean(x[i:i + w] ** 2)) for i in range(0, max(1, len(x) - w), w // 2)) if len(x) > w else np.sqrt(np.mean(x ** 2))
        cache[p] = x * (REF / max(rms, 1e-6))
    x = cache[p]
    if e.get("desde"):
        x = x[int(e["desde"] * SR):]
    if e.get("dur"):
        x = x[:int(e["dur"] * SR)].copy()
        fo = min(len(x), int(0.06 * SR))
        x[-fo:] *= np.linspace(1, 0, fo)
    x = x.copy()
    fi = min(len(x), int(0.004 * SR))
    x[:fi] *= np.linspace(0, 1, fi)
    g = 10 ** (e["db"] / 20)
    i0 = int(round(e["tg"] * SR))
    n = min(len(x), N - i0)
    if n > 0:
        sfx[i0:i0 + n] += x[:n] * g
pk = np.max(np.abs(sfx))
if pk > 0.5:   # techo de seguridad: los efectos nunca pasan de -6 dBFS
    sfx *= 0.5 / pk
escribir(os.path.join(AQUI, "sfx.wav"), sfx)
json.dump(sorted(eventos, key=lambda e: e["tg"]), open(os.path.join(AQUI, "sfx_eventos.json"), "w"), indent=1, ensure_ascii=False)
print(f"voz.wav y sfx.wav listos · {TOTAL:.2f} s · {len(eventos)} efectos · pico sfx {20 * np.log10(max(np.max(np.abs(sfx)), 1e-9)):.1f} dBFS")

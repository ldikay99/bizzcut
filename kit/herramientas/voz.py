#!/usr/bin/env python3
"""Voz con ElevenLabs, con los tiempos de cada carácter (para sincronizarla con los cortes del video).

La key se lee de ELEVENLABS_API_KEY o de ~/.config/elevenlabs.env (nunca del repo).
Uso:
  python kit/herramientas/voz.py <voice_id> "<texto>" salida.mp3 [--modelo eleven_multilingual_v2]
         [--estabilidad 0.45 (v3: 0 | 0.5 | 1)] [--similitud 0.8] [--estilo 0.3] [--velocidad 1.0]
Escribe salida.mp3 y salida.json ({"texto", "caracteres", "inicio", "fin"} en segundos)."""
import base64, json, os, sys, urllib.request, urllib.error

# La consola de Windows no siempre es UTF-8: sin esto, una tilde o una flecha detiene el programa.
for _s in (__import__("sys").stdout, __import__("sys").stderr):
    if hasattr(_s, "reconfigure"):
        _s.reconfigure(encoding="utf-8", errors="replace")


argv = sys.argv[1:]
def opt(n, d):
    return argv[argv.index("--" + n) + 1] if "--" + n in argv else d
pos = [a for i, a in enumerate(argv) if not a.startswith("--") and not (i and argv[i - 1].startswith("--"))]
voz, texto, salida = pos[:3]

key = os.environ.get("ELEVENLABS_API_KEY")
if not key:
    for l in open(os.path.expanduser("~/.config/elevenlabs.env"), encoding="utf-8"):
        if l.startswith("ELEVENLABS_API_KEY="): key = l.split("=", 1)[1].strip()

modelo = opt("modelo", "eleven_multilingual_v2")
cuerpo = {"text": texto, "model_id": modelo,
          "voice_settings": {"stability": float(opt("estabilidad", 0.45)), "similarity_boost": float(opt("similitud", 0.8)),
                             "style": float(opt("estilo", 0.3)), "use_speaker_boost": True, "speed": float(opt("velocidad", 1.0))}}
if modelo.startswith("eleven_v3"):   # v3 (con etiquetas de emoción [excited], [laughs]…): estabilidad 0 creativa · 0,5 natural · 1 robusta
    cuerpo["voice_settings"] = {"stability": float(opt("estabilidad", 0.0)), "similarity_boost": float(opt("similitud", 0.8))}
req = urllib.request.Request(f"https://api.elevenlabs.io/v1/text-to-speech/{voz}/with-timestamps?output_format={opt("formato", "mp3_44100_128")}",
                             data=json.dumps(cuerpo).encode(), headers={"xi-api-key": key, "Content-Type": "application/json"})
try:
    r = json.load(urllib.request.urlopen(req, timeout=120))
except urllib.error.HTTPError as e:
    sys.exit(f"ElevenLabs {e.code}: {e.read().decode()[:400]}")
open(salida, "wb").write(base64.b64decode(r["audio_base64"]))
al = r.get("alignment") or {}
json.dump({"texto": texto, "caracteres": al.get("characters", []), "inicio": al.get("character_start_times_seconds", []),
           "fin": al.get("character_end_times_seconds", [])}, open(os.path.splitext(salida)[0] + ".json", "w", encoding="utf-8"), ensure_ascii=False)
print(f"→ {salida} ({al.get('character_end_times_seconds', [0])[-1]:.2f} s)")

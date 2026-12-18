# Pista de efectos de la promo: cada evento de las escenas (sonido/eventos.json, tiempos absolutos al fotograma) → un sonido
# de fuentes con licencia verificada de reel-studio/studio/sound: cc0ui/glass (CC0, familia principal), cc0/*.flac (CC0
# grabados) y bank/*.wav (sintetizados por el proyecto). Sutil: por debajo de la voz (~20 dB) y con un leve ducking.
# Uso: python3 sonido/sfx.py  → sonido/sfx.wav (48 kHz estéreo) + sonido/sfx_mapa.txt (qué sonó y cuándo)
import json, os, subprocess, sys
import numpy as np

AQUI = os.path.dirname(os.path.abspath(__file__))
SND = "/home/dikay/Documentos/bizzcut/motor/studio/sound"
SR = 48000
ev = json.load(open(os.path.join(AQUI, "eventos.json")))
DUR = max(e["fin"] for e in ev)
ENV = json.load(open(os.path.join(AQUI, "..", "voz", "envolvente.json")))

_cache = {}
def carga(rel):
    if rel not in _cache:
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(SND, rel), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                             capture_output=True, check=True).stdout
        a = np.frombuffer(raw, np.float32).copy()
        pk = np.max(np.abs(a)) or 1
        _cache[rel] = a / pk            # pico a 0 dBFS; la ganancia la pone la tabla
    return _cache[rel]

G = "cc0ui/glass/"
# tipo → (archivo(s), dB de pico, opciones). Las listas rotan por aparición (variación sin azar).
MAPA = {
    "clic": ([G + "press.mp3"], -27),
    "enter": (["cc0/key_3.flac", "cc0/key_4.flac"], -25),
    "atajo": ([G + "paste.mp3"], -30),
    "linea": (["bank/tick_1.wav", "bank/tick_2.wav", "bank/tick_3.wav"], -38, {"min": 0.14}),
    "respuesta": ([G + "success.mp3"], -28),
    "pop": ([G + "open.mp3"], -32),
    "ventana_entra": (["bank/whoosh_2.wav"], -27),
    "rebobinar": (["bank/glitch_1.wav"], -26, {"extra": "rebobinado"}),
    "wire": (["bank/scan_1.wav"], -30),
    "levantar": (["bank/swoosh_up_1.wav"], -28),
    "aparece": (["bank/reveal_1.wav"], -28),
    "obturador": (["cc0/shutter_1.flac"], -27),
    "voz": (["bank/swell_1.wav"], -34),
    "llamada": ([G + "connect.mp3"], -30),
    "mover": (["bank/swish_1.wav"], -30),
    "pildora": (["bank/whip_1.wav", "bank/whip_2.wav", "bank/whip_3.wav", "bank/whip_4.wav"], -30),
    "pantalla": ([G + "expand.mp3"], -27),
    "codigo": (["cc0/typing_bed.flac"], -33, {"cama": True}),
    "escribir": (["cc0/typing_bed.flac"], -31, {"cama": True}),
    "listo": ([G + "check.mp3"], -28),
    "en_linea": ([G + "success.mp3"], -26),
    "autofill": ([G + "select.mp3"], -31),
    "tarjeta": (["bank/card_1.wav", "bank/card_2.wav", "bank/card_3.wav", "bank/card_4.wav"], -30),
    "vuela": (["bank/swish_2.wav", "bank/swish_3.wav", "bank/swish_4.wav", "bank/swish_5.wav"], -32),
    "encaje": ([G + "snap.mp3"], -27),
    "editor": (["bank/whoosh_thump_1.wav"], -29),
    "esquina": ([G + "collapse.mp3"], -28),
    "corte": (["bank/cut_hit_1.wav", "bank/cut_hit_2.wav", "bank/cut_hit_3.wav"], -30),
    "ripple": ([G + "swipe.mp3"], -29),
    "entra_pantalla": ([G + "forward.mp3"], -30),
    "tachar": (["bank/swish_3.wav"], -30),
    "golpe": (["bank/impact_2.wav", "bank/sub_drop_1.wav"], -24, {"capas": True}),
    "tarjeta_final": (["bank/reveal_2.wav"], -28),
    "dm": ([G + "send.mp3"], -27),
}
SILENCIO = {"mano", "carga", "spinner", "zoom", "zoom_suave", "exito", "menu", "seleccion", "cerrar", "arrastre"}  # exito duplica a respuesta

pista = np.zeros(int((DUR + 0.5) * SR), np.float32)
def poner(a, t, db, fade_out=0.0):
    i = int(round(t * SR))
    if i >= len(pista): return
    a = a * (10 ** (db / 20))
    if fade_out:
        n = min(len(a), int(fade_out * SR)); a = a.copy(); a[-n:] *= np.linspace(1, 0, n)
    j = min(len(pista), i + len(a)); pista[i:j] += a[: j - i]

cuenta, ultimo, mapa, faltan = {}, {}, [], set()
for e in sorted(ev, key=lambda x: x["t"]):
    tipo = e["tipo"]
    if tipo in SILENCIO: continue
    if tipo not in MAPA: faltan.add(tipo); continue
    archivos, db, *op = MAPA[tipo]; op = op[0] if op else {}
    if op.get("min") and e["t"] - ultimo.get(tipo, -9) < op["min"]: continue
    ultimo[tipo] = e["t"]
    k = cuenta.get(tipo, 0); cuenta[tipo] = k + 1
    if op.get("cama"):   # tramo continuo de tecleo real, del largo del evento, con fundidos
        d = max(0.15, float(e.get("dur", 0.6)))
        bed = carga(archivos[0]); off = int(((k * 1.37) % 6.5) * SR)
        a = bed[off: off + int(d * SR)].copy()
        n = min(len(a) // 3, int(0.04 * SR)); a[:n] *= np.linspace(0, 1, n); a[-n:] *= np.linspace(1, 0, n)
        poner(a, e["t"], db); mapa.append(f'{e["t"]:7.3f}  {tipo:15s} {archivos[0]} ({d:.2f} s)')
        continue
    elegidos = archivos if op.get("capas") else [archivos[k % len(archivos)]]
    for idx, f in enumerate(elegidos):
        a = carga(f)
        if op.get("extra") == "rebobinado":   # rebobinado: un whoosh al revés debajo del glitch
            r = carga("bank/whoosh_3.wav")[::-1].copy()
            poner(r, e["t"] - 0.05, db - 2)
        poner(a, e["t"], db - (6 if idx else 0))
        mapa.append(f'{e["t"]:7.3f}  {tipo:15s} {f}')

# ducking suave: -4 dB mientras suena la voz (envolvente suavizada)
env = np.array(ENV, np.float32)
k = np.ones(9) / 9; env = np.convolve(np.clip(env * 3, 0, 1), k, "same")
g = 10 ** (-4 * env / 20)
gs = np.interp(np.arange(len(pista)) / SR, np.arange(len(g)) / 30, g, right=1.0)
pista *= gs.astype(np.float32)
pista *= 10 ** (4 / 20)   # ganancia de bus: ~21 dB por debajo de la voz a -16 LUFS
pico = np.max(np.abs(pista))
if pico > 0.5: pista *= 0.5 / pico   # techo -6 dBFS
est = np.stack([pista, pista], 1)
raw = (np.clip(est, -1, 1) * 32767).astype(np.int16).tobytes()
salida = os.path.join(AQUI, "sfx.wav")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "pcm_s24le", salida], input=raw, check=True)
open(os.path.join(AQUI, "sfx_mapa.txt"), "w").write("\n".join(mapa) + "\n")
print("sfx.wav", round(len(pista) / SR, 2), "s ·", len(mapa), "sonidos · pico", round(20 * np.log10(max(1e-9, np.max(np.abs(pista)))), 1), "dBFS")
if faltan: print("SIN SONIDO (tipos no mapeados):", sorted(faltan))

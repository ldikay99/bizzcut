"""Transcribe voz/voz_raw.wav con faster-whisper y lo compara con el guion y con los tiempos de WordBoundary.
Uso: /home/dikay/Documentos/bizzcut/motor/.venv/bin/python voz/verificar.py"""
import json, os, re, subprocess, difflib, sys
import numpy as np
from faster_whisper import WhisperModel
AQUI = os.path.dirname(os.path.abspath(__file__))
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(AQUI, "voz_raw.wav"), "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True, check=True).stdout
x = np.frombuffer(raw, np.float32)
m = WhisperModel(sys.argv[1] if len(sys.argv) > 1 else "medium", device="cpu", compute_type="int8", cpu_threads=4)
segs, _ = m.transcribe(x, language="es", word_timestamps=True, beam_size=5)
W = [(w.start, w.end, w.word.strip()) for s in segs for w in s.words]
json.dump(W, open(os.path.join(AQUI, "whisper.json"), "w"), ensure_ascii=False)
P = json.load(open(os.path.join(AQUI, "palabras.json")))
n = lambda s: re.sub(r"[^\wáéíóúñü]", "", s.lower())
a, b = [n(p["w"]) for p in P], [n(w[2]) for w in W]
print("whisper:", " ".join(w[2] for w in W))
dif, dt = 0, []
for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
    if op == "equal":
        for k in range(i2 - i1):
            dt.append(W[j1 + k][0] - P[i1 + k]["t0"])
    else:
        dif += 1
        print(f"DIFIERE {op}: guion {[p['w'] for p in P[i1:i2]]} @ {P[i1]['t0'] if i1 < len(P) else '-'} → whisper {[w[2] for w in W[j1:j2]]}")
dt = np.array(dt)
print(f"{dif} diferencias · desfase whisper−WordBoundary: mediana {np.median(dt)*1000:.0f} ms, p95 |{np.percentile(np.abs(dt),95)*1000:.0f}| ms, máx {np.max(np.abs(dt))*1000:.0f} ms")

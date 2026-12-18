# Transcribe tomas con tiempos por palabra (faster-whisper medium, CPU).
# Uso:  WHISPER_PY=/home/dikay/Documentos/bizzcut/motor/.venv/bin/python
#       $WHISPER_PY kit/montaje/transcribir.py toma1.mp4 toma1.json [toma2.mp4 toma2.json ...]
# Salida: [{"s","e","t","w":[[ini, fin, palabra, prob], ...]}, ...] en segundos del ARCHIVO (no del montaje).
import sys, json, subprocess, time
import numpy as np
from faster_whisper import WhisperModel

m = WhisperModel("medium", device="cpu", compute_type="int8", cpu_threads=8)
for src, out in zip(sys.argv[1::2], sys.argv[2::2]):
    t0 = time.time()
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", src, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True).stdout
    a = np.frombuffer(raw, np.float32)
    segs, _ = m.transcribe(a, language="es", word_timestamps=True, condition_on_previous_text=False,
                           vad_filter=True, vad_parameters={"min_silence_duration_ms": 400}, beam_size=5)
    res = [{"s": s.start, "e": s.end, "t": s.text, "w": [[w.start, w.end, w.word, w.probability] for w in s.words]} for s in segs]
    json.dump(res, open(out, "w"), ensure_ascii=False)
    print(out, round(len(a) / 16000, 1), "s de audio en", round(time.time() - t0, 1), "s", flush=True)

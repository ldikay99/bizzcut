#!/usr/bin/env python3
"""Tomas de Dayanne del reel v3: recorte 9:16 centrado en su cara (1080x1920, 30 fps) con margen para transiciones.
Uso: ../../../motor/.venv/bin/python tomas.py [ids...]   ->  tomas/<id>.mp4 + tomas/tomas.json (cara y recorte)."""
import json, os, subprocess, sys
import cv2, numpy as np
os.chdir(os.path.dirname(os.path.abspath(__file__)))
R = "/home/dikay/Documentos/bizzcut/challenge/"
SRC = {"D1": "Dia_01/Camera Recording - Oct 30, 2026 (1).mp4", "D2": "Dia_02/Camera Recording - Oct 28, 2026.mp4",
       "D3": "Dia_03/Camera Recording - Oct 30, 2026 (2).mp4", "D4": "Dia_03/Camera Recording - Oct 30, 2026 (3).mp4",
       "D5": "Dia_04/Camera Recording - Oct 31, 2026.mp4", "D6": "Dia_05/Camera Recording - Oct 31, 2026 (1).mp4"}
MARGEN = 0.30
# id: (toma, inicio en la fuente, duración en el reel)  -- tiempos del reel en montaje.py
TOMAS = {
    "s1a":  ("D1", 2.30, 1.00),
    "s1b":  ("D1", 4.25, 0.80),
    "s5a":  ("D2", 4.5333, 0.95, 588),   # sigue al último cuadro de S4 (D2 4,5 s, recorte 486x864 en 649,216)
    "s5b":  ("D3", 60.00, 0.95),
    "s5c":  ("D5", 182.40, 0.55),
    "s5d1": ("D6", 59.90, 0.35),
    "s5d2": ("D1", 6.05, 0.40),
    "s6a":  ("D4", 16.60, 1.00),
    "s6b":  ("D4", 450.30, 1.04),
    "s6c":  ("D4", 424.80, 1.06),
    "s6r":  ("D2", 91.70, 1.06),     # la "referencia" de la pantalla dividida
    "s8a":  ("D5", 140.40, 0.76),
    "s8b":  ("D6", 309.20, 0.75),
    "s8c":  ("D5", 22.00, 0.75),
    "s10":  ("D1", 465.40, 2.10),
    "s7h":  ("D4", 425.86, 1.74),     # el clip héroe del muro (sigue al s6c con duotono)
}
def main():
    fd = cv2.FaceDetectorYN.create("/home/dikay/Documentos/bizzcut/motor/vendor/models/yunet.onnx", "", (960, 540), 0.6, 0.3, 20)

    def caras(f, t0, dur):
        xs, ys, ws = [], [], []
        for k in range(6):
            t = t0 + dur * (k + 0.5) / 6
            p = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", f, "-frames:v", "1", "-vf", "scale=960:540", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], capture_output=True)
            img = np.frombuffer(p.stdout, np.uint8).reshape(540, 960, 3)
            r = fd.detect(img)[1]
            if r is not None and len(r):
                b = max(r, key=lambda b: b[2] * b[3]); xs.append((b[0] + b[2] / 2) * 2); ys.append((b[1] + b[3] / 2) * 2); ws.append(b[2] * 2)
        return float(np.median(xs)), float(np.median(ys)), float(np.median(ws))


    info = json.load(open("tomas/tomas.json")) if os.path.exists("tomas/tomas.json") else {}
    ids = sys.argv[1:] or list(TOMAS)
    for i in ids:
        d, s, dur = TOMAS[i][:3]; f = R + SRC[d]
        cx, cy, fw = caras(f, s, dur)
        x0 = TOMAS[i][3] if len(TOMAS[i]) > 3 else int(round(min(1920 - 608, max(0, cx - 304)) / 2) * 2)
        a = max(0, s - MARGEN)
        out = f"tomas/{i}.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{a:.3f}", "-i", f, "-t", f"{dur + 2 * MARGEN + (s - a - MARGEN):.3f}",
                        "-vf", f"fps=30,crop=608:1080:{x0}:0,scale=1080:1920:flags=lanczos,setsar=1,format=yuv420p",
                        "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "10", "-color_primaries", "bt709", "-color_trc", "bt709",
                        "-colorspace", "bt709", out], check=True)
        info[i] = {"toma": d, "src": s, "dur": dur, "pre": round(s - a, 3), "x0": x0, "cara_src": [round(cx), round(cy), round(fw)]}
        print(i, d, s, "x0", x0, "cara", round(cx), round(cy), round(fw))
    json.dump(info, open("tomas/tomas.json", "w"), indent=1)


if __name__ == "__main__":
    main()

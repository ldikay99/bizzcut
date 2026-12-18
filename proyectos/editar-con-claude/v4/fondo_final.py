#!/usr/bin/env python3
"""Persona del fondo en el render final: en los planos nocturnos (D4-D6) no debe aparecer ninguna cara aparte de la de Dayanne."""
import json, subprocess, sys
import cv2, numpy as np
V = sys.argv[1]
fd = cv2.FaceDetectorYN.create("/home/dikay/Documentos/bizzcut/motor/vendor/models/yunet.onnx", "", (540, 960), 0.6, 0.3, 20)
TR = [("s5c", 9.0, 9.55), ("s5d1", 9.55, 9.90), ("s6a", 10.30, 11.30), ("s6b", 11.30, 12.34), ("split_tu_toma", 12.34, 13.40), ("s8a", 15.80, 16.60), ("s8c", 16.60, 17.40)]
res = {}
for nm, a, b in TR:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{a:.3f}", "-i", V, "-t", f"{b - a:.3f}", "-vf", "scale=540:960", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], capture_output=True).stdout
    F = np.frombuffer(raw, np.uint8).reshape(-1, 960, 540, 3); extra = 0; peor = []; capa = 0
    al = []
    for L in ("capas/frente.mov", "capas/detras.mov"):
        r2 = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{a:.3f}", "-i", L, "-t", f"{b - a:.3f}", "-vf", "scale=540:960", "-f", "rawvideo", "-pix_fmt", "rgba", "-"], capture_output=True).stdout
        al.append(np.frombuffer(r2, np.uint8).reshape(-1, 960, 540, 4)[..., 3])
    for i, f in enumerate(F):
        if nm == "split_tu_toma": f = f.copy(); f[:485] = 0
        r = fd.detect(f)[1]
        n = 0 if r is None else len(r)
        if n > 1:
            otras = sorted(r, key=lambda b: -b[2] * b[3])[1:]; real = 0
            for bx in otras:   # ¿la cara secundaria está dentro de un elemento gráfico (teléfonos, fotos del collage)?
                x0, y0, w, h = [int(v) for v in bx[:4]]; x0, y0 = max(0, x0), max(0, y0)
                k = min(i, len(al[0]) - 1)
                m = max(float((al[0][k][y0:y0 + h, x0:x0 + w] > 128).mean()), float((al[1][min(i, len(al[1]) - 1)][y0:y0 + h, x0:x0 + w] > 128).mean()))
                if m < 0.5: real += 1
                else: capa += 1
            if real: extra += 1; peor.append(round(a + i / 30, 2))
    res[nm] = dict(cuadros=len(F), caras_en_graficos=capa, cuadros_con_otra_cara_real=extra, tiempos=peor[:10])
    print(nm, res[nm], flush=True)
json.dump(res, open(V + ".fondo.json", "w"), indent=1)

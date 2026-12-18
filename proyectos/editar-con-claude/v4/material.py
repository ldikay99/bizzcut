#!/usr/bin/env python3
"""Material gráfico del reel v3 a partir de las tomas reales:
  capas/img/tel_<k>.jpg   sprites de los 5 teléfonos del S6 (rejilla 6x5 de 270x480, 15 fps)
  capas/img/rec_<k>.jpg   recortes B/N para el collage del S8
  muro/teja_<k>.npy       48 miniaturas del muro (una por efecto) del S7 (30 fotogramas a 15 fps, 216x384) + muro/muro.json
Uso: .venv/bin/python material.py [tel|rec|muro]"""
import json, os, subprocess, sys
import cv2, numpy as np
os.chdir(os.path.dirname(os.path.abspath(__file__)))
import looks
from tomas import R, SRC

fd = cv2.FaceDetectorYN.create("/home/dikay/Documentos/bizzcut/motor/vendor/models/yunet.onnx", "", (960, 540), 0.6, 0.3, 20)


def frame(d, t, w=960, h=540):
    p = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", R + SRC[d], "-frames:v", "1", "-vf", f"scale={w}:{h}",
                        "-f", "rawvideo", "-pix_fmt", "bgr24", "-"], capture_output=True)
    return np.frombuffer(p.stdout, np.uint8).reshape(h, w, 3)


def cara_x(d, t):
    r = fd.detect(frame(d, t))[1]
    if r is None or not len(r): return None
    b = max(r, key=lambda b: b[2] * b[3])
    if b[2] < 60: return None
    return (b[0] + b[2] / 2) * 2


def clip(d, t, dur, w, h, fps=15, x=None):
    """Fotogramas RGB (n, h, w, 3) de la toma d desde t, recorte 9:16 centrado en la cara."""
    cx = x if x is not None else (cara_x(d, t + dur / 2) or 960)
    x0 = int(min(1920 - 608, max(0, cx - 304)))
    p = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", R + SRC[d], "-t", f"{dur:.3f}", "-vf",
                        f"fps={fps},crop=608:1080:{x0}:0,scale={w}:{h}:flags=lanczos", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True)
    return np.frombuffer(p.stdout, np.uint8).reshape(-1, h, w, 3)


def base(d, img):
    return looks.dia(img) if d in ("D1", "D2", "D3") else looks.noche(img)


def sprite(frames, path, cols=6):
    n, h, w, _ = frames.shape; rows = (n + cols - 1) // cols
    g = np.zeros((rows * h, cols * w, 3), np.uint8)
    for k, f in enumerate(frames): g[(k // cols) * h:(k // cols + 1) * h, (k % cols) * w:(k % cols + 1) * w] = f
    cv2.imwrite(path, cv2.cvtColor(g, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 90])


def telefonos():
    # (toma, inicio, look): el del centro (k=2) es la "referencia" = la misma toma s6r con duotono
    T = [("D1", 443.4, "cine"), ("D3", 82.2, "bn"), ("D2", 91.7, "duotono"), ("D5", 351.6, "moody"), ("D6", 748.2, "rosa")]   # v4: tramos con los ojos abiertos
    for k, (d, t, lk) in enumerate(T):
        fr = clip(d, t, 26 / 15, 270, 480)[:26]
        f = {"cine": looks.cine, "bn": lambda i: looks.bn(i, 5), "duotono": looks.duotono, "moody": looks.moody, "rosa": lambda i: looks.rosa(i)}[lk]
        fr = np.stack([f(base(d, x)) for x in fr])
        sprite(fr, f"capas/img/tel_{k}.jpg"); print("tel", k, d, t, lk, fr.shape)


def recortes():
    T = [("D1", 379.8), ("D3", 22.6), ("D2", 99.9), ("D4", 62.8)]   # v4: ojos abiertos
    for k, (d, t) in enumerate(T):
        f = clip(d, t, 0.1, 540, 960)[0]
        g = looks.bn(base(d, f), 10, seed=k)[120:840]          # de la frente al pecho
        cv2.imwrite(f"capas/img/rec_{k}.jpg", cv2.cvtColor(g, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 88]); print("rec", k, d, t)


def muro():
    os.makedirs("muro", exist_ok=True)
    rng = np.random.default_rng(7)
    dur = {"D1": 467, "D2": 595, "D3": 327, "D4": 469, "D5": 948, "D6": 801}
    tejas, k = [], 0
    efectos = list(range(len(looks.MURO)))
    for d in ["D1", "D2", "D3", "D4", "D5", "D6"] * 12:
        if k >= len(looks.MURO): break
        for _ in range(8):
            t = float(rng.uniform(15, dur[d] - 10))
            if d == "D2" and 110 < t < 135: continue
            cx = cara_x(d, t + 1)
            if cx is not None: break
        else:
            continue
        e = efectos[k % len(efectos)]; nombre, fn = looks.MURO[e]
        n = 30
        if nombre == "CÁMARA LENTA":
            fr = clip(d, t, 1.0, 216, 384, fps=30, x=cx)[:n]
        else:
            fr = clip(d, t, 2.0, 216, 384, x=cx)[:n]
        if len(fr) < n: fr = np.concatenate([fr, fr[-1:].repeat(n - len(fr), 0)])
        out = []
        for j, x in enumerate(fr):
            x = base(d, x)
            if nombre == "ZOOM":
                s = 1.0 + 0.35 * (0.5 - 0.5 * np.cos(j / n * 2 * np.pi)); M = cv2.getRotationMatrix2D((108, 160), 0, s); x = cv2.warpAffine(x, M, (216, 384), borderMode=cv2.BORDER_REFLECT)
            elif nombre == "SACUDIDA":
                r2 = np.random.default_rng(j); M = cv2.getRotationMatrix2D((108, 192), float(r2.uniform(-3, 3)), 1.12); M[:, 2] += r2.uniform(-8, 8, 2); x = cv2.warpAffine(x, M, (216, 384), borderMode=cv2.BORDER_REFLECT)
            elif fn is not None:
                x = fn(x, j)
            out.append(x)
        np.save(f"muro/teja_{k:02d}.npy", np.stack(out).astype(np.uint8))
        tejas.append({"k": k, "toma": d, "t": round(t, 2), "efecto": nombre}); print("teja", k, d, round(t, 1), nombre)
        k += 1
    json.dump(tejas, open("muro/muro.json", "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    que = sys.argv[1:] or ["tel", "rec", "muro"]
    if "tel" in que: telefonos()
    if "rec" in que: recortes()
    if "muro" in que: muro()

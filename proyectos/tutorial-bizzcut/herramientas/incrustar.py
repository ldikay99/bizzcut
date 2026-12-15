#!/usr/bin/env python3
"""Incrusta los videos reales en las escenas renderizadas (cámara quieta en esos tramos).
    python3 herramientas/incrustar.py [escena ...]
Lee video/salida/<escena>.overlays.json [{clip, ss, t0, t1, x, y, w, h, r}] (px reales 1920×1080, tiempo local de la escena)
y escribe video/salida/<escena>_inc.mp4: H.264 High 4.0, yuv420p, BT.709 completo, 30 fps, mismos fotogramas que la escena."""
import json, os, subprocess as sp, sys
from PIL import Image, ImageDraw
T = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SAL = os.path.join(T, "video", "salida")
MASC = os.path.join(SAL, "mascaras"); os.makedirs(MASC, exist_ok=True)

def mascara(w, h, r):
    p = os.path.join(MASC, f"m_{w}x{h}_r{r}.png")
    if not os.path.exists(p):
        im = Image.new("L", (w * 4, h * 4), 0)
        ImageDraw.Draw(im).rounded_rectangle([0, 0, w * 4 - 1, h * 4 - 1], radius=r * 4, fill=255)
        im.resize((w, h), Image.LANCZOS).save(p)
    return p

def frames(p):
    return int(sp.run(["ffprobe", "-v", "error", "-count_packets", "-select_streams", "v:0", "-show_entries", "stream=nb_read_packets",
                       "-of", "csv=p=0", p], capture_output=True, text=True).stdout.strip())

nombres = sys.argv[1:] or sorted(f[:-14] for f in os.listdir(SAL) if f.endswith(".overlays.json"))
for n in nombres:
    base = os.path.join(SAL, n + ".mp4"); ov = json.load(open(os.path.join(SAL, n + ".overlays.json")))
    out = os.path.join(SAL, n + "_inc.mp4")
    ins = ["-i", base]; f = []; prev = "[0:v]"
    for k, o in enumerate(ov):
        d = o["t1"] - o["t0"] + 0.2
        ins += ["-ss", f"{o['ss']:.3f}", "-t", f"{d:.3f}", "-i", o["clip"]]; ci = len(ins) // 2 - 1 if False else None
        vi = sum(1 for a in ins if a == "-i") - 1
        f.append(f"[{vi}:v]fps=30,scale={o['w']}:{o['h']}:flags=lanczos,format=yuva420p,setpts=PTS-STARTPTS+{o['t0']:.4f}/TB[c{k}]")
        if o.get("r"):
            ins += ["-loop", "1", "-i", mascara(o["w"], o["h"], o["r"])]
            mi = sum(1 for a in ins if a == "-i") - 1
            f.append(f"[{mi}:v]format=gray,trim=0:{o['t1'] + 1:.3f}[m{k}]")
            f.append(f"[c{k}][m{k}]alphamerge[a{k}]"); src = f"[a{k}]"
        else:
            src = f"[c{k}]"
        f.append(f"{prev}{src}overlay={o['x']}:{o['y']}:enable='between(t,{o['t0']:.4f},{o['t1']:.4f})':eof_action=pass:shortest=0[v{k}]"); prev = f"[v{k}]"
    f.append(f"{prev}format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[out]")
    sp.run(["nice", "-n", "15", "ffmpeg", "-v", "error", "-y", *ins, "-filter_complex", ";".join(f), "-map", "[out]", "-an",
            "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-profile:v", "high", "-level", "4.0", "-pix_fmt", "yuv420p", "-r", "30",
            "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv",
            "-frames:v", str(frames(base)), "-movflags", "+faststart", out], check=True)
    print(f"{n}_inc.mp4 · {frames(out)} fotogramas (escena {frames(base)})")

#!/usr/bin/env python3
"""Tutorial BizzCut: une las escenas (con los videos reales incrustados) y les pone la voz continua de Dayanne.
    python3 herramientas/mezclar.py
- video: concat (-c copy) de video/salida/<escena>[_inc].mp4 en el orden de video/escenas/comun.py:CORTES → maestro_mudo.mp4
- audio: voz intacta con 0,5 s de entrada + efectos de interfaz de cada escena a −12 dB + el sonido real de la promo
  mientras se reproduce en la escena 07 (−10 dB bajo la voz). Dos pasadas a −14 LUFS, limitador, AAC 192k 48 kHz.
- salida: tutorial-bizzcut/salida/bizzcut_tutorial.mp4 y salida/tutorial_hoja_1fps.jpg."""
import json, os, re, subprocess as sp, sys
T = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); V = os.path.join(T, "video"); SAL = os.path.join(V, "salida")
sys.path.insert(0, os.path.join(V, "escenas")); os.chdir(V)
from comun import CORTES, FIN, LEAD  # noqa: E402
VOZ = os.path.join(T, "voz", "voz.mp3"); OUT = os.path.join(T, "salida", "bizzcut_tutorial.mp4")
AUDIO_PROMO = {"07_promo": ("/home/dikay/Documentos/bizzcut/proyectos/promo-sonido-a/salida/audio_final.wav", -10)}
run = lambda *a, **k: sp.run(list(a), check=True, **k)
dur = lambda p: float(sp.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p], capture_output=True, text=True).stdout)
orden = [c[0] for c in CORTES]; ini = [c[1] for c in CORTES]
arch = {n: (n + "_inc.mp4" if os.path.exists(os.path.join(SAL, n + "_inc.mp4")) else n + ".mp4") for n in orden}
durs, offs, o = [], [], 0.0
for k, n in enumerate(orden):
    d = dur(os.path.join(SAL, arch[n])); durs.append(d); offs.append(o)
    esp = (ini[k + 1] if k + 1 < len(ini) else FIN) - ini[k]
    if abs(o - ini[k]) > 0.02 or abs(d - esp) > 0.04:
        print(f"aviso: {n} empieza en {o:.3f} (esperado {ini[k]:.3f}), dura {d:.3f} (esperado {esp:.3f})")
    o += d
total = o
open(os.path.join(SAL, "concat.txt"), "w").write("".join(f"file '{arch[n]}'\n" for n in orden))
mudo = os.path.join(SAL, "maestro_mudo.mp4")
run("ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", os.path.join(SAL, "concat.txt"), "-an", "-c", "copy", mudo)
ins = ["-i", VOZ]; f = [f"[0:a]aresample=48000,pan=stereo|c0=c0|c1=c0,adelay={int(LEAD * 1000)}:all=1[voz]"]; fx = []; extra = []
for k, n in enumerate(orden):
    w = os.path.join(SAL, n + "_sfx.wav")
    if os.path.exists(w):
        ins += ["-i", w]; j = ins.count("-i") - 1
        f.append(f"[{j}:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:{durs[k]:.4f},adelay={int(round(offs[k] * 1000))}:all=1[s{k}]"); fx.append(f"[s{k}]")
    if n in AUDIO_PROMO:
        src, db = AUDIO_PROMO[n]
        for q, ov in enumerate(json.load(open(os.path.join(SAL, n + ".overlays.json")))):
            ins += ["-i", src]; j = ins.count("-i") - 1; d = ov["t1"] - ov["t0"]
            f.append(f"[{j}:a]aresample=48000,aformat=channel_layouts=stereo,atrim={ov['ss']:.3f}:{ov['ss'] + d:.3f},asetpts=PTS-STARTPTS,"
                     f"afade=t=in:d=0.15,afade=t=out:st={d - 0.25:.3f}:d=0.25,volume={db}dB,adelay={int(round((offs[k] + ov['t0']) * 1000))}:all=1[p{k}_{q}]")
            extra.append(f"[p{k}_{q}]")
todo = fx + extra
f.append("".join(fx) + f"amix=inputs={len(fx)}:normalize=0:dropout_transition=0,volume=-12dB[fx]")
f.append("[voz][fx]" + "".join(extra) + f"amix=inputs={2 + len(extra)}:normalize=0:dropout_transition=0,apad,atrim=0:{total:.4f}[pre]")
os.makedirs(os.path.join(SAL, "mezcla"), exist_ok=True)
pre = os.path.join(SAL, "mezcla", "pre.wav"); fin = os.path.join(SAL, "mezcla", "final.wav")
run("ffmpeg", "-v", "error", "-y", *ins, "-filter_complex", ";".join(f), "-map", "[pre]", "-c:a", "pcm_s24le", pre)
def integrada(p):
    r = sp.run(["ffmpeg", "-hide_banner", "-nostats", "-i", p, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    s = r[r.rindex("Summary:"):]
    return float(re.search(r"I:\s+(-?[\d.]+) LUFS", s).group(1)), float(re.search(r"Peak:\s+(-?[\d.]+) dBFS", s).group(1))
i0, _ = integrada(pre); g = -14.0 - i0
for _ in range(3):
    run("ffmpeg", "-v", "error", "-y", "-i", pre, "-af", f"volume={g:.2f}dB,alimiter=limit=0.84:attack=1:release=40:level=false,afade=t=out:st={total - 0.5:.3f}:d=0.5", "-c:a", "pcm_s24le", fin)
    i1, pk = integrada(fin)
    if abs(i1 + 14.0) <= 0.2:
        break
    g += -14.0 - i1
os.makedirs(os.path.dirname(OUT), exist_ok=True)
run("ffmpeg", "-v", "error", "-y", "-i", mudo, "-i", fin, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
    "-t", f"{total:.4f}", "-movflags", "+faststart", OUT)
print(f"{OUT}\n  duración {dur(OUT):.3f} s · voz {i0:.1f} → {i1:.1f} LUFS (ganancia {g:+.1f} dB) · pico real {pk:.1f} dBTP")
H = os.path.join(SAL, "hoja1")
if os.path.isdir(H):
    os.makedirs("/tmp/bizzcut-papelera", exist_ok=True); os.rename(H, f"/tmp/bizzcut-papelera/hoja1_bizzcut_{os.getpid()}")
os.makedirs(H)
run("ffmpeg", "-v", "error", "-i", OUT, "-vf", "fps=1,scale=320:-1,drawtext=text='%{eif\\:t+0.5\\:d}':x=6:y=6:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.6", "-start_number", "0", os.path.join(H, "%03d.jpg"))
N = len(os.listdir(H)); F = (N + 9) // 10
run("ffmpeg", "-v", "error", "-y", "-start_number", "0", "-i", os.path.join(H, "%03d.jpg"), "-vf", f"tile=10x{F}:padding=3:color=0x333333", "-frames:v", "1", "-q:v", "3", os.path.join(T, "salida", "tutorial_hoja_1fps.jpg"))
for p in range(0, (N + 49) // 50):
    sp.run(["ffmpeg", "-v", "error", "-y", "-start_number", str(p * 50), "-i", os.path.join(H, "%03d.jpg"), "-vf", "tile=10x5:padding=3:color=0x333333", "-frames:v", "1", "-q:v", "3", os.path.join(H, f"parte{p}.jpg")])
print(f"  {N} fotos → salida/tutorial_hoja_1fps.jpg")

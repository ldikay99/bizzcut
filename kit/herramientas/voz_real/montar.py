# Join retimed scenes + place each real voice clip at its scene offset + shift, loudness -14 LUFS, AAC.
import json, sys, subprocess

# La consola de Windows no siempre es UTF-8: sin esto, una tilde o una flecha detiene el programa.
for _s in (__import__("sys").stdout, __import__("sys").stderr):
    if hasattr(_s, "reconfigure"):
        _s.reconfigure(encoding="utf-8", errors="replace")

VID, PLAN, OUT = sys.argv[1], sys.argv[2], sys.argv[3]          # video dir, plan json, output mp4
plan = json.load(open(PLAN, encoding="utf-8")); off = 0.0; ins = []; filt = []; partes = []
for i, p in enumerate(plan):
    mp4 = f"{VID}/salida/{p['esc']}.mp4"
    d = float(subprocess.run(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",mp4],capture_output=True,text=True, encoding="utf-8", errors="replace").stdout)
    partes.append(f"file '{mp4}'")
    t = off + p["shift"]; trim = max(0.0, -t)
    ins += ["-i", p["audio"]]
    filt.append(f"[{i+1}:a]aresample=48000,aformat=channel_layouts=mono,atrim=start={trim:.4f},asetpts=PTS-STARTPTS,adelay={int(round(max(t,0)*1000))}:all=1[a{i}]")
    print(f"{p['esc']}: escena {off:.2f}-{off+d:.2f}  voz desde {t:.2f}")
    off += d
open(OUT + ".lista", "w", encoding="utf-8").write("\n".join(partes) + "\n")
mix = "".join(f"[a{i}]" for i in range(len(plan))) + f"amix=inputs={len(plan)}:normalize=0:duration=longest,pan=stereo|c0=c0|c1=c0,apad=whole_dur={off:.4f},atrim=end={off:.4f}[a]"
cmd = ["nice","-n","15","ffmpeg","-v","error","-y","-f","concat","-safe","0","-i",OUT+".lista"] + ins + ["-filter_complex",";".join(filt)+";"+mix,"-map","0:v","-map","[a]","-c:v","copy","-c:a","aac","-b:a","192k","-movflags","+faststart",OUT]
tmp = OUT + ".tmp.mp4"; cmd[cmd.index(OUT)] = tmp
subprocess.run(cmd, check=True)
r = subprocess.run(["ffmpeg","-i",tmp,"-af","ebur128","-f","null","-"],capture_output=True,text=True, encoding="utf-8", errors="replace").stderr
I = float([l for l in r.splitlines() if l.strip().startswith("I:")][-1].split()[1]); g = -14.0 - I
subprocess.run(["nice","-n","15","ffmpeg","-v","error","-y","-i",tmp,"-af",f"volume={g:.2f}dB,alimiter=limit=0.84:level=false,aresample=48000","-c:v","copy","-c:a","aac","-b:a","192k","-movflags","+faststart",OUT],check=True)
import os; os.remove(tmp); print("total", round(off, 3), "ganancia", round(g, 2))

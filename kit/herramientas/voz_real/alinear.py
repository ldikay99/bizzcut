# Re-time tiempos.json to the real voice: original word tokens, real word times (aligned with difflib), per-block duration.
import json, sys, re, math, subprocess, difflib, unicodedata
import numpy as np

# La consola de Windows no siempre es UTF-8: sin esto, una tilde o una flecha detiene el programa.
for _s in (__import__("sys").stdout, __import__("sys").stderr):
    if hasattr(_s, "reconfigure"):
        _s.reconfigure(encoding="utf-8", errors="replace")

P, AUD, ORDEN = sys.argv[1], sys.argv[2], sys.argv[3].split(",")   # project video dir, audio dir, audio file names in scene order
T = json.load(open(f"{P}/tiempos.json", encoding="utf-8"))
def norm(s):
    s = unicodedata.normalize("NFD", s.lower()); s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]", "", s)
def energia(f):
    a = np.frombuffer(subprocess.run(["ffmpeg","-v","error","-i",f,"-ac","1","-ar","16000","-f","f32le","-"],capture_output=True).stdout, np.float32)
    w = 160; r = np.sqrt(np.convolve(a**2, np.ones(w)/w, "same")); db = 20*np.log10(r+1e-9)
    idx = np.where(db > -42)[0]; return idx[0]/16000, idx[-1]/16000, len(a)/16000
out = {}; plan = []
for esc, fa in zip(T.keys(), ORDEN):
    o = T[esc]; f = f"{AUD}/{fa}.mp3"; ini, fin_e, larg = energia(f)
    rw = [w for seg in json.load(open(f"{P}/../voz/real/{fa}.json", encoding="utf-8")) for w in seg["w"]]
    ot = [norm(p[2]) for p in o["pal"]]; rt = [norm(w[2]) for w in rw]
    sm = difflib.SequenceMatcher(None, ot, rt, autojunk=False)
    tiempos = [None]*len(ot)
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == "equal":
            for k in range(i2-i1): tiempos[i1+k] = (rw[j1+k][0], rw[j1+k][1])
        elif op == "replace":   # e.g. «Bizzgrowth Ecommerce» heard as «Visgrowth e -commerce»: spread over the real span
            a0, a1 = rw[j1][0], rw[j2-1][1]; n = i2-i1
            for k in range(n): tiempos[i1+k] = (a0+(a1-a0)*k/n, a0+(a1-a0)*(k+1)/n)
    faltan = [o["pal"][i][2] for i, t in enumerate(tiempos) if t is None]
    shift = 0.25 - ini
    # interpolate unmatched between neighbours
    for i in range(len(tiempos)):
        if tiempos[i] is None:
            prev = next((tiempos[j][1] for j in range(i-1,-1,-1) if tiempos[j]), ini)
            nxt = next((tiempos[j][0] for j in range(i+1,len(tiempos)) if tiempos[j]), fin_e)
            tiempos[i] = (prev, max(prev, nxt))
    pal = [[round(s+shift,3), round(e+shift,3), o["pal"][i][2]] for i,(s,e) in enumerate(tiempos)]
    pal[0][0] = max(pal[0][0], 0.25)
    fin = round(fin_e + shift, 3); tail = max(0.3, o["dur"] - o["fin"])
    dur = math.ceil((fin + tail) * 30) / 30
    out[esc] = {"fin": fin, "dur": round(dur, 4), "pal": pal, "texto": o["texto"]}
    plan.append({"esc": esc, "audio": f, "shift": round(shift, 4), "dur": round(dur, 4)})
    print(f"{esc}: dur {o['dur']:.2f} -> {dur:.2f}  fin {o['fin']:.2f} -> {fin:.2f}  shift {shift:+.3f}  sin match: {faltan}")
json.dump(out, open(sys.argv[4], "w", encoding="utf-8"), ensure_ascii=False)
json.dump(plan, open(sys.argv[5], "w", encoding="utf-8"), indent=1)
print("total", round(sum(p["dur"] for p in plan), 2))

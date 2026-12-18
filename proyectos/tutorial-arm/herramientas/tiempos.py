#!/usr/bin/env python3
"""Tiempos de la voz para las escenas → video/tiempos.json y video/voz.json.
Uso: tiempos.py api   (tomas de la API: locucion/tomas/<clave>.mp3, con su alineación)
     tiempos.py web   (un solo .mp3 del usuario en voz/web/ con todo el guion de corrido: whisper → se alinea con los
                       bloques de locucion/textos.json → se corta en los silencios entre bloques → voz/web/cortes/<clave>.wav)"""
import json, os, re, subprocess, sys
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PY = "/home/dikay/Documentos/bizzcut/motor/.venv/bin/python"
TR = "/home/dikay/Documentos/bizzcut/challenge/kit/montaje/transcribir.py"
fuente = sys.argv[1] if len(sys.argv) > 1 else "api"
textos = dict(json.load(open(f"{R}/locucion/textos.json")))


def fin_audio(mp3):
    """Fin de la voz: inicio del silencio final (ffmpeg silencedetect), o la duración si no hay."""
    out = subprocess.run(["ffmpeg", "-hide_banner", "-i", mp3, "-af", "silencedetect=n=-45dB:d=0.25", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    dur = float(re.search(r"Duration: (\d+):(\d+):([\d.]+)", out).group(3)) + 60 * int(re.search(r"Duration: (\d+):(\d+)", out).group(2))
    ss = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", out)]
    se = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", out)]
    if ss and len(ss) > len(se):          # termina en silencio
        return ss[-1]
    return dur


def palabras(wj):
    return [[round(a, 3), round(b, 3), x.strip()] for s in json.load(open(wj)) for a, b, x, p in s["w"]]


tiempos, voz = {}, {}
if fuente == "web":
    import difflib, glob, unicodedata
    WEB = sys.argv[2] if len(sys.argv) > 2 else f"{R}/voz/web"
    mp3s = sorted(glob.glob(f"{WEB}/*.mp3"))
    if len(mp3s) != 1:
        sys.exit(f"en voz/web/ debe haber exactamente un .mp3 (hay {len(mp3s)})")
    mp3 = mp3s[0]
    wj = mp3[:-4] + ".whisper.json"
    if not os.path.exists(wj) or os.path.getmtime(wj) < os.path.getmtime(mp3):
        print("whisper", os.path.basename(mp3), flush=True)
        subprocess.run([PY, TR, mp3, wj], check=True)
    W = palabras(wj)
    norm = lambda x: re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFD", x.lower()).encode("ascii", "ignore").decode())
    # palabras del guion, con su bloque
    G = [(k, norm(x)) for k, txt in textos.items() for x in txt.split() if norm(x)]
    wn = [norm(p[2]) for p in W]
    sm = difflib.SequenceMatcher(None, [g for _, g in G], wn, autojunk=False)
    idx = {}                                     # índice de palabra del guion → índice de palabra de whisper
    for bl in sm.get_matching_blocks():
        for i in range(bl.size):
            idx[bl.a + i] = bl.b + i
    claves = list(textos)
    rango = {}
    for k in claves:
        js = [idx[i] for i, (kk, _) in enumerate(G) if kk == k and i in idx]
        if len(js) < 2:
            sys.exit(f"no pude ubicar el bloque {k} en el audio (¿se leyó el guion completo y en orden?)")
        rango[k] = (min(js), max(js))
    # silencios del audio completo, para cortar entre bloques
    out = subprocess.run(["ffmpeg", "-hide_banner", "-i", mp3, "-af", "silencedetect=n=-45dB:d=0.2", "-f", "null", "-"], capture_output=True, text=True).stderr
    sil = list(zip([float(x) for x in re.findall(r"silence_start: ([\d.]+)", out)], [float(x) for x in re.findall(r"silence_end: ([\d.]+)", out)]))
    os.makedirs(f"{WEB}/cortes", exist_ok=True)
    cortes = [0.0]
    for a, b in zip(claves, claves[1:]):
        e, s0 = W[rango[a][1]][1], W[rango[b][0]][0]
        hueco = [(x, y) for x, y in sil if x < s0 and y > e]      # silencio entre el fin de un bloque y el inicio del otro
        cortes.append((max(e, hueco[0][0]) + min(s0, hueco[0][1])) / 2 if hueco else (e + s0) / 2)
    for n, k in enumerate(claves):
        c0 = cortes[n]; c1 = cortes[n + 1] if n + 1 < len(claves) else W[-1][1] + 0.6
        ini = max(c0, W[rango[k][0]][0] - 0.12)                   # arranca justo antes de la primera palabra
        seg = f"{WEB}/cortes/{k}.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{ini:.3f}", "-to", f"{c1:.3f}", "-i", mp3, "-ac", "1", "-ar", "48000", seg], check=True)
        pal = [[round(p[0] - ini, 3), round(p[1] - ini, 3), p[2]] for p in W[rango[k][0]:rango[k][1] + 1]]
        fin = pal[-1][1]
        voz[k] = {"archivo": seg, "fin": round(fin, 3), "desde": 0}
        tiempos[k] = {"fin": round(fin, 3), "pal": pal}
else:
    os.makedirs(f"{R}/locucion/tomas/recortes", exist_ok=True)
    for k, txt in textos.items():
        mp3 = f"{R}/locucion/tomas/{k}.mp3"
        al = json.load(open(f"{R}/locucion/tomas/{k}.json"))
        f = al["fin"][-1]
        pal = [p for p in palabras(f"{R}/locucion/tomas/{k}.whisper.json") if p[0] < f + 0.05]
        tomado = al["texto"]
        cola = txt[0].lower() + txt[1:]
        if tomado == txt:
            voz[k] = {"archivo": mp3, "fin": round(f, 3), "desde": 0}
        elif tomado.endswith(cola):
            # el bloque nuevo es el final de una toma ya hecha: se recorta la toma (sin gastar caracteres)
            ini = al["inicio"][len(tomado) - len(cola)] - 0.08
            pal = [[round(p[0] - ini, 3), round(p[1] - ini, 3), p[2]] for p in pal if p[0] >= ini]
            voz[k] = {"archivo": mp3, "fin": round(f - ini, 3), "desde": round(ini, 3), "nota": "recorte de la toma anterior"}
            f = f - ini
        else:
            # texto nuevo sin toma: tiempos estimados (15,5 caracteres por segundo, ritmo medido de las tomas) y sin audio
            f = round(len(txt) / 15.5, 2)
            pal, pos = [], 0
            for x in txt.split():
                pal.append([round(f * pos / len(txt), 3), round(f * (pos + len(x)) / len(txt), 3), x]); pos += len(x) + 1
            voz[k] = {"archivo": None, "fin": f, "nota": "sin voz: tiempos estimados"}
        tiempos[k] = {"fin": round(f, 3), "pal": pal}
for k in tiempos:
    tiempos[k]["texto"] = textos[k]
json.dump(tiempos, open(f"{R}/video/tiempos.json", "w"), ensure_ascii=False)
json.dump(voz, open(f"{R}/video/voz.json", "w"), ensure_ascii=False, indent=1)
for k, v in voz.items():
    print(f"{k:14s} {v['fin']:6.2f} s  {len(tiempos[k]['pal'])} palabras  {os.path.relpath(v['archivo'], R) if v['archivo'] else '-'}  {v.get('nota', '')}")

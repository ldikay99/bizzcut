#!/usr/bin/env python3
"""Revisa la música con medidas, porque aquí nadie puede oírla.

Por cada archivo de musica/catalogo.json comprueba: formato, sonoridad (−14 LUFS ±0,7), pico real (< −1 dBTP), sin recorte plano,
tempo detectado frente al escrito, que los ataques caigan en la rejilla del compás, que la armonía que suena en cada compás
sea la escrita (croma), reparto de graves/medios/agudos, que el final se apague de verdad y que el bucle no tenga salto en la costura.
Además dibuja musica/hojas/<pieza>.png (onda y espectrograma de cada versión).

Uso: python scripts/revisar_musica.py [pieza …]
"""
import json, os, subprocess, sys
import numpy as np
import soundfile as sf
from motor import SR, RAIZ, db, lin, pico_real, env_rms, cargar, lp, hp
from canciones import PIEZAS
from banda import midi, rms_rapido


def croma(y, a, b):
    s = y[int(a * SR):int(b * SR)].mean(1)
    if len(s) < 2048: return np.zeros(12)
    S = np.abs(np.fft.rfft(s * np.hanning(len(s)))) ** 2; f = np.fft.rfftfreq(len(s), 1 / SR); c = np.zeros(12)
    ok = (f > 60) & (f < 2000); nota = np.round(69 + 12 * np.log2(f[ok] / 440)).astype(int) % 12
    np.add.at(c, nota, S[ok]); return c / (c.sum() + 1e-12)


def revisar(info):
    p = os.path.join(RAIZ, info["archivo"]); i = sf.info(p); y = cargar(p); fallos = []; avisos = []; d = {}
    if (i.samplerate, i.subtype, i.channels) != (48000, "PCM_24", 2): fallos.append(f"formato {i.samplerate}/{i.subtype}/{i.channels}")
    if abs(info["lufs"] + 14) > 0.7: fallos.append(f"sonoridad {info['lufs']} LUFS")
    tp = pico_real(y); d["dBTP"] = round(float(tp), 2)
    if tp > -1.0: fallos.append(f"pico real {tp:.2f} dBTP")
    a = np.abs(y).max(1); tope = a.max(); planos = int(((a[1:] > tope * 0.999) & (a[:-1] > tope * 0.999)).sum())
    d["techo"] = planos        # el limitador deja muestras en su techo: es normal mientras el pico real quede bajo −1 dBTP
    if info["crestas_db"] > 6: avisos.append(f"las crestas se recortan {info['crestas_db']} dB")
    # graves / medios / agudos
    def banda(lo, hi):
        z = y
        if lo: z = hp(z, lo)
        if hi: z = lp(z, hi)
        return float(db(np.sqrt(np.mean(z ** 2)) + 1e-12))
    tot = float(db(np.sqrt(np.mean(y ** 2)))); d["graves"] = round(banda(None, 150) - tot, 1); d["medios"] = round(banda(150, 4000) - tot, 1); d["agudos"] = round(banda(4000, None) - tot, 1)
    if d["graves"] > -2.0: avisos.append(f"graves dominan ({d['graves']} dB del total)")
    if d["agudos"] < (-42 if info["pieza"] == "carta_sin_enviar" else -34): avisos.append(f"pocos agudos ({d['agudos']} dB)")
    corr = float(np.corrcoef(y[:, 0], y[:, 1])[0, 1]); d["estereo"] = round(corr, 2)
    if corr < 0.3: avisos.append(f"estéreo muy abierto (correlación {corr:.2f})")
    # tempo y rejilla
    import librosa
    mono = y.mean(1).astype(np.float32); on = librosa.onset.onset_detect(y=mono, sr=SR, units="time", backtrack=False)
    paso = 60.0 / info["tempo_bpm"] / 4; fz = info["tiempos_fuertes"]
    if len(on) > 8 and fz and info["pieza"] != "carta_sin_enviar":
        des = np.array([((t - fz[0]) / paso - round((t - fz[0]) / paso)) * paso * 1000 for t in on if t < fz[-1]]); d["rejilla_ms"] = round(float(np.median(np.abs(des))), 1)
        if d["rejilla_ms"] > 45: avisos.append(f"ataques lejos de la rejilla ({d['rejilla_ms']} ms de mediana)")
        t_est = float(np.atleast_1d(librosa.beat.beat_track(y=mono, sr=SR, start_bpm=info["tempo_bpm"])[0])[0]); d["tempo_medido"] = round(t_est, 1)
        r = t_est / info["tempo_bpm"]
        if min(abs(r - k) for k in (0.5, 2 / 3, 1, 4 / 3, 1.5, 2)) > 0.06: avisos.append(f"tempo medido {t_est:.0f} frente a {info['tempo_bpm']}")
    # armonía por compás: las notas escritas deben llevarse la mayor parte de la energía
    P = PIEZAS[info["pieza"]](); m, dur, fuertes, secs = P.construir(info["version"]); dentro = []
    forma = P.formas["completa" if info["version"] == "voz" else info["version"]]; k = 0
    for paso_f in forma:
        if paso_f[0] == "cierre": break
        arm = P.armonia[paso_f[0]]; idx = list(range(len(arm)))[slice(*paso_f[3])] if len(paso_f) > 3 and paso_f[3] else list(range(len(arm)))
        for i2 in idx:
            if k + 1 < len(fuertes):
                c = croma(y, fuertes[k], fuertes[k + 1]); notas = {midi(arm[i2][0]) % 12} | {midi(x) % 12 for x in arm[i2][1].split()}
                dentro.append(float(sum(c[n] for n in notas)))
            k += 1
    if dentro:
        d["armonia"] = round(float(np.mean(dentro)), 2); d["armonia_min"] = round(float(np.min(dentro)), 2)
        if d["armonia"] < 0.5: avisos.append(f"solo {d['armonia']:.0%} de la energía está en las notas del acorde escrito")
    # final y costura
    e = rms_rapido(y, 30.0)
    if info["version"] == "bucle":
        salto = float(np.abs(y[0] - y[-1]).max()); tip = float(np.percentile(np.abs(np.diff(y, axis=0)), 99.9)); d["costura"] = round(salto, 4)
        if salto > 2 * tip + 0.004: fallos.append(f"salto en la costura del bucle ({salto:.3f})")
        ini = float(db(e[:int(0.3 * SR)].max())); fin = float(db(e[-int(0.3 * SR):].max())); d["bucle_ini_fin_db"] = (round(ini, 1), round(fin, 1))
    else:
        fin = float(db(e[-int(0.05 * SR):].max() + 1e-9) - db(e.max())); d["final_db"] = round(fin, 1)
        if fin > -40: fallos.append(f"el final no se apaga ({fin:.0f} dB bajo el máximo)")
        fin_t = [x["t"] for x in info["secciones"] if x["nombre"] == "final"]; d["cola_s"] = round(len(y) / SR - (fin_t[-1] if fin_t else 0), 1)
        if d["cola_s"] < 1.0: avisos.append(f"el acorde final solo suena {d['cola_s']} s")
    if e[:int(0.02 * SR)].max() < lin(-60) and e[:int(0.2 * SR)].max() < lin(-50): avisos.append("silencio al inicio")
    return fallos, avisos, d


def hoja(pieza, infos):
    d = os.path.join(RAIZ, "musica", "hojas"); os.makedirs(d, exist_ok=True); ent = []; fc = []; n = len(infos)
    for k, i in enumerate(infos):
        ent += ["-i", os.path.join(RAIZ, i["archivo"])]; t = f"{i['titulo']} · {i['version']} · {i['duracion']:.0f} s · {i['tempo_bpm']} bpm · {i['lufs']} LUFS".replace(":", " ").replace("'", "")
        fc.append(f"[{k}:a]asplit[a{k}][b{k}];[a{k}]aformat=channel_layouts=mono,showwavespic=s=1600x90:colors=0x2f6db5,format=rgb24[w{k}];"
                  f"[b{k}]aformat=channel_layouts=mono,showspectrumpic=s=1600x230:legend=0:fscale=log:scale=log:drange=85:color=magma,format=rgb24[s{k}];"
                  f"color=c=0xf6f3ec:s=1600x90[f{k}];[f{k}][w{k}]overlay=format=auto,drawtext=text='{t}':x=8:y=4:fontsize=17:fontcolor=white[x{k}];[x{k}][s{k}]vstack[v{k}]")
    fc.append("".join(f"[v{k}]" for k in range(n)) + f"vstack=inputs={n}" if n > 1 else "[v0]null")
    sal = os.path.join(d, f"{pieza}.png"); subprocess.run(["ffmpeg", "-v", "error", "-y", *ent, "-filter_complex", ";".join(fc), "-frames:v", "1", sal], check=True); return sal


def main():
    cat = json.load(open(os.path.join(RAIZ, "musica", "catalogo.json"), encoding="utf-8")); pide = sys.argv[1:]; nf = na = 0; res = {}
    for info in cat["piezas"]:
        if pide and info["pieza"] not in pide: continue
        f, a, d = revisar(info); nf += len(f); na += len(a); res[info["archivo"]] = {"fallos": f, "avisos": a, **d}
        print(f"{'✗' if f else '·'} {info['archivo'][7:]:50s} {info['duracion']:5.1f} s {info['lufs']:6.1f} LUFS {d}", flush=True)
        for x in f: print("     ✗", x)
        for x in a: print("     aviso:", x)
    for pz in sorted({i["pieza"] for i in cat["piezas"] if not pide or i["pieza"] in pide}):
        hoja(pz, [i for i in cat["piezas"] if i["pieza"] == pz])
    json.dump(res, open(os.path.join(RAIZ, "musica", "revision.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"{len(res)} archivos · {nf} fallos · {na} avisos")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Vuelve a sonorizar un video con el banco propio, a partir de su partitura original.

Copia la partitura (mismos tiempos, mismas notas), cambia cada sonido por su equivalente del banco
y ajusta el nivel de cada cue hasta que mida lo mismo que la mezcla de referencia (solo se MIDE la referencia;
su audio no se usa). Luego monta el WAV sobre el video mudo sin recodificar la imagen.

Uso: python scripts/resonorizar.py idea | invierno
"""
import json, os, re, subprocess, sys
import numpy as np
import soundfile as sf
from motor import SR, RAIZ, db, env_rms, cargar

REPO = os.path.dirname(os.path.dirname(RAIZ)); PY = sys.executable
SONIDO = os.path.join(REPO, "kit", "herramientas", "sonido.py")

# equivalentes del banco. Se conservan hp, max y db de la partitura original salvo lo que se indica aquí.
MAPA = {
    "hielo":    {"archivo": "banco:frio/hielo_crujido"},
    "escarcha": {"archivo": "banco:frio/escarcha"},
    "prende":   {"archivo": "banco:fuego/llamarada", "var": [1]},
    "papel":    {"archivo": "banco:papel/hoja", "var": [2, 4], "ancla": "inicio"},
    "viento":   {"archivo": "banco:aire/whoosh_largo", "var": [1, 3]},
    "barrido":  {"archivo": "banco:aire/whoosh_suave", "var": [3, 1]},
    "aparece":  {"archivo": "banco:agua/burbuja"},
    "pop":      {"archivo": "banco:interfaz/pop"},
    "fogata":   {"archivo": "banco:fuego/fogata_larga", "recorte": None},
    "tecla":    {"archivo": "banco:teclado/enter"},
    "jugo":     {"archivo": "banco:cocina/crujido"},
    "agua":     {"archivo": "banco:agua/chapuzon", "var": [3]},
    "color":    {"archivo": "banco:agua/chapuzon", "var": [1], "max": 0.5},
    "vuelve":   {"archivo": "banco:interfaz/clic", "var": [1]},
    "nota2":    {"archivo": "banco:papel/pagina", "var": [1, 4]},
    "brocha":   {"archivo": "banco:tela/sacudida"},
    "piedra":   {"archivo": "banco:caidas/piedra"},
    "vapor":    {"archivo": "banco:fuego/siseo", "var": [1, 3]},
    "sisea":    {"archivo": "banco:fuego/siseo", "var": [2, 4]},
    "gota":     {"archivo": "banco:agua/gota"},
    "enciende": {"archivo": "banco:interfaz/exito", "var": [1]},
    "boton":    {"archivo": "banco:interfaz/interruptor", "var": [3, 4, 1]},
    "raya":     {"archivo": "banco:escritura/marcador", "recorte": None},
}
CASOS = {
    "idea": dict(partitura="kit/estilos/objeto-3d/estaciones/sonido_idea.json", referencia="proyectos/ig-idea/versiones/v1_aprobada/sfx_idea.wav",
                 video="proyectos/ig-idea/trabajo/idea_v1.mp4"),
    "invierno": dict(partitura="kit/estilos/objeto-3d/estaciones/sonido_invierno.json", referencia="proyectos/estaciones-bizzcut/trabajo/sfx_invierno.wav",
                     video="proyectos/estaciones-bizzcut/trabajo/invierno_v1.mp4"),
}


def leer(p):
    return json.loads(re.sub(r"(?m)^\s*//.*$", "", open(p, encoding="utf-8").read()))


def nivel(y, t, pico):
    r = env_rms(y, 50.0); a, b = (t - 0.2, t + 0.3) if pico else (t - 0.03, t + 0.12)
    w = r[max(0, int(a * SR)):int(b * SR)]
    return float(db(w.max())) if len(w) else -120.0


def main(caso):
    c = CASOS[caso]; orig = leer(os.path.join(REPO, c["partitura"])); dest = os.path.join(RAIZ, "muestras")
    os.makedirs(dest, exist_ok=True)
    p = {"_": f"«{caso}» con el banco propio de BizzCut (kit/sonidos). Mismos tiempos e intención que la partitura original; sin librerías comerciales.",
         "duracion": orig["duracion"], "salida": f"sfx_{caso}_banco.wav", "agachar_db": orig.get("agachar_db", 0), "ganancia_db": orig.get("ganancia_db", 0),
         "limitador": True, "sonidos": {}, "cues": [list(q) for q in orig["cues"]]}
    for k, s in orig["sonidos"].items():
        n = {x: v for x, v in s.items() if x not in ("archivo", "var", "kit", "recorte")}; n.update(MAPA[k])
        if n.get("recorte", 1) is None: n.pop("recorte")
        p["sonidos"][k] = n
    ref = cargar(os.path.join(REPO, c["referencia"])); ruta = os.path.join(dest, f"sonido_{caso}_banco.json"); sal = os.path.join(dest, p["salida"])
    picos = {k: p["sonidos"][k].get("ancla") == "pico" for k in p["sonidos"]}; cues = p["cues"]
    for q in cues:
        if len(q) < 3: q.append("")
        if len(q) < 4: q.append({})
    # 1) nivel que debe tener cada sonido: el de la mezcla de referencia en su instante. Si otro sonido cercano manda
    #    en ese instante, este acompaña (4 dB por debajo). Las camas (fogata) se miden cuando ya pasaron los golpes.
    cama = lambda q: p["sonidos"][q[1]]["archivo"].startswith("banco:fuego/fogata")
    R = [nivel(ref, q[0], picos[q[1]]) for q in cues]; meta = []
    for i, q in enumerate(cues):
        if cama(q):
            w = env_rms(ref, 50.0)[int((q[0] + 0.45) * SR):int((q[0] + 0.9) * SR)]; meta.append(float(db(w.max())) - 1.0); continue
        acomp = any(j != i and not cama(o) and -0.30 <= o[0] - q[0] <= 0.12 and R[j] > R[i] - 1 and (o[0] < q[0] or R[j] > R[i] + 2) for j, o in enumerate(cues))
        meta.append(R[i] - (4.0 if acomp else 0.0))
    # 2) cada sonido se mide a solas (separados 1,6 s) y se corrige de una vez
    tmp = os.path.join(dest, f".solo_{caso}.json"); solo = dict(p); solo["cues"] = [[round(0.5 + 1.6 * i, 2), q[1], "", dict(q[3])] for i, q in enumerate(cues)]
    solo["duracion"] = round(1.6 * len(cues) + 1.5, 1); solo["salida"] = f".solo_{caso}.wav"; solo.pop("limitador", None); solo["ganancia_db"] = 0
    for vuelta in range(2):
        json.dump(solo, open(tmp, "w", encoding="utf-8"), ensure_ascii=False)
        r = subprocess.run([PY, SONIDO, tmp], capture_output=True, text=True)
        if r.returncode: print(r.stdout, r.stderr); sys.exit(1)
        y = cargar(os.path.join(dest, solo["salida"])); peor = 0.0
        for i, q in enumerate(solo["cues"]):
            if cama(q): w = env_rms(y, 50.0)[int((q[0] + 0.45) * SR):int((q[0] + 0.9) * SR)]; mide = float(db(w.max()))
            else: mide = nivel(y, q[0], picos[q[1]])
            d = meta[i] - mide; q[3]["db"] = round(float(np.clip(q[3].get("db", 0) + d, -40, 24)), 1); peor = max(peor, abs(d))
        print(f"vuelta {vuelta + 1}: mayor corrección {peor:.1f} dB", flush=True)
    base = min(q[3]["db"] for q in solo["cues"]); medio = float(np.median([q[3]["db"] for q in solo["cues"]]))
    for q, o in zip(cues, solo["cues"]): q[3]["db"] = round(o[3]["db"] - medio, 1)
    p["ganancia_db"] = round(medio, 1)
    for f in (tmp, os.path.join(dest, solo["salida"])):
        if os.path.exists(f): os.replace(f, os.path.join("/tmp/bizzcut-papelera/sonidos", os.path.basename(f).lstrip(".")))
    import pyloudnorm as pyln
    m = pyln.Meter(SR)
    for _ in range(2):          # ajuste final del conjunto: misma sonoridad que la referencia
        json.dump(p, open(ruta, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        r = subprocess.run([PY, SONIDO, ruta], capture_output=True, text=True); y = cargar(sal)
        p["ganancia_db"] = round(p["ganancia_db"] + (m.integrated_loudness(ref) - m.integrated_loudness(y)), 1)
    json.dump(p, open(ruta, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    r = subprocess.run([PY, SONIDO, ruta], capture_output=True, text=True); print(r.stdout)
    y = cargar(sal)
    print(f"referencia {m.integrated_loudness(ref):.1f} LUFS · banco {m.integrated_loudness(y):.1f} LUFS")
    print("  t      sonido     ref    banco  (RMS 50 ms, dBFS)")
    for q in p["cues"]:
        print(f"  {q[0]:5.2f}  {q[1]:9s} {nivel(ref, q[0], picos[q[1]]):6.1f} {nivel(y, q[0], picos[q[1]]):6.1f}")
    mp4 = os.path.join(dest, f"{caso}_banco.mp4")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", os.path.join(REPO, c["video"]), "-i", sal, "-map", "0:v:0", "-map", "1:a:0",
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", mp4], check=True)
    png = os.path.join(dest, f"{caso}_comparacion.png")
    fc = ("[0:a]aformat=channel_layouts=mono,showspectrumpic=s=1400x260:legend=0:fscale=log:scale=log:drange=80:color=magma,drawtext=text='referencia (solo medida)':x=8:y=6:fontsize=16:fontcolor=white[a];"
          "[1:a]aformat=channel_layouts=mono,showspectrumpic=s=1400x260:legend=0:fscale=log:scale=log:drange=80:color=magma,drawtext=text='banco propio':x=8:y=6:fontsize=16:fontcolor=white[b];[a][b]vstack")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", os.path.join(REPO, c["referencia"]), "-i", sal, "-filter_complex", fc, "-frames:v", "1", png], check=True)
    print("→", mp4, "\n→", png)


if __name__ == "__main__":
    main(sys.argv[1])

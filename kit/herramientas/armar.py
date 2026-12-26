"""Arma el reel desde las TOMAS EN CRUDO, según el montaje.json del proyecto.

Uso (desde la raíz del repo):
    python kit/herramientas/armar.py proyectos/<reel>/montaje.json --solo-corte   # paso 1: solo las tomas cortadas → salida/corte.mp4
    python kit/herramientas/armar.py proyectos/<reel>/montaje.json                # paso final: todo → salida/final.mp4
    python kit/herramientas/armar.py proyectos/<reel>/montaje.json --rapido       # igual, en calidad baja para revisar rápido

montaje.json (rutas relativas a la carpeta del montaje.json; tiempos en segundos):
{
  "tomas": [                                   // la pista principal, en orden: imagen + voz
    {"archivo": "tomas/A001.mov", "desde": 3.2, "hasta": 8.0},
    {"archivo": "tomas/A001.mov", "desde": 12.0, "hasta": 15.5, "zoom": 1.15},       // punch-in fijo
    {"archivo": "tomas/A002.mov", "desde": 0.5, "hasta": 6.0, "entrada": "destello"} // destello blanco en el corte
  ],
  "encima": [                                  // videos que tapan la imagen (la voz sigue): B-roll y escenas de gráficos
    {"video": "tomas/broll_celular.mov", "inicio": 16.0, "desde": 2.0, "dur": 8.0},
    {"video": "salida/escena_bandeja.mp4", "inicio": 24.0}
  ],
  "destellos": [54.0],                         // destellos blancos sueltos (en tiempo del reel)
  "capa": "salida/capa_subs.mov",              // subtítulos con alfa (render.js --alfa)
  "musica": {"archivo": "musica/cama.mp3", "db": -24},   // opcional: se baja sola cuando hay voz
  "audio": {"lufs": -14, "pico": -1.5},
  "salida": "salida/final.mp4"
}
"inicio" de "encima", "destellos" y los tiempos de los subtítulos son del REEL (después de cortar), no de las tomas.

CORTAR POR FRASES (con muchas tomas, después de inventario.py):
  "inventario": "inventario/frases.json",
  "tomas": [
    {"frases": ["A003#2", "A003#3"]},            // frases de una misma toma, en el orden que se quieran
    {"frases": "A005#1-A005#4", "zoom": 1.15},     // rango
    {"frases": ["A007#2"], "entrada": "destello"}
  ]
  Cada frase se corta pegada a la voz: el borde se ajusta con la energía del audio (no corta finales de palabra) y las
  pausas internas de más de "pausa_max" (0,40 s por defecto) se quitan. Entre frases queda un respiro natural (~0,2 s).
  Si al quitar una pausa queda un salto dentro del mismo plano, las piezas alternan encuadre (punch-in de 1,12×, o
  vuelta a 1,0 si el bloque ya tiene zoom): es corte seco, no transición. "punch": false lo desactiva.
  Ajustes opcionales en la raíz o en cada toma: "pausa_max", "aire_antes" (0,06), "aire_despues" (0,14).
  "mantener_pausas": true en un bloque deja ese tramo ENTERO, con sus silencios, de la primera frase a la última: para
  pausas intencionales (muestra algo, escribe, un gesto, una reacción). "extender": [antes, después] suma segundos a los
  bordes del tramo (por ejemplo, para dejar que termine de mostrar el celular). También sirve sin mantener_pausas.

B-ROLL PEGADO A UN BLOQUE ("cubrir"): tapa la imagen del bloque con otros videos, uno tras otro, mientras la voz del
bloque sigue. Es lo normal para las tomas de VOZ EN OFF (la cámara apuntando a la pared) y para mostrar pantallas:
    {"frases": ["A010#1"], "cubrir": [{"video": "tomas/celular.mov", "desde": 3.0, "dur": 4.5},
                                     {"video": "tomas/celular.mov", "desde": 68.0}],   // el último llena hasta el final
     "cubrir_desde": 0.5}                                    // opcional: segundos de cara antes de que entre el B-roll
  El audio del B-roll NUNCA se usa (suele traer voces de fondo). Si el B-roll se acaba antes, se ve la toma de abajo.
  Si se cambian frases o el orden, el B-roll se mueve con su bloque: no hay que recalcular tiempos.
  Deja salida/corte_mapa.txt: qué frase cae en qué segundo del reel.
"""
import argparse
import json
import pathlib
import re
import subprocess
import sys

# La consola de Windows no siempre es UTF-8: sin esto, una tilde o una flecha detiene el programa.
for _s in (__import__("sys").stdout, __import__("sys").stderr):
    if hasattr(_s, "reconfigure"):
        _s.reconfigure(encoding="utf-8", errors="replace")


import numpy as np

W, H, FPS = 1080, 1920, 30
LLENAR = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},setsar=1,fps={FPS}"
H264 = ["-c:v", "libx264", "-profile:v", "high", "-level:v", "4.0", "-pix_fmt", "yuv420p",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-movflags", "+faststart"]


def tiene_audio(f):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", str(f)],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    return bool(r.stdout.strip())


def duracion(f):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)], capture_output=True, text=True, encoding="utf-8", errors="replace")
    return float(r.stdout.strip())


def rms_10ms(archivo, cache={}):
    if archivo not in cache:
        r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", archivo, "-map", "0:a:0", "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"],
                           capture_output=True)
        x = np.frombuffer(r.stdout, dtype=np.int16).astype(np.float32) / 32768
        n = len(x) // 160
        e = np.sqrt((x[:n * 160].reshape(n, 160) ** 2).mean(1)) if n else np.zeros(1)
        cache[archivo] = (e, max(float(np.percentile(e, 15)) * 3.0, 0.006))
    return cache[archivo]


def borde(archivo, t, direccion, limite, maximo):
    """Ajusta el borde de una frase a la voz real. Whisper suele alargar los finales y adelantar los inicios: primero
    recorta hacia adentro (hasta 0,4 s) si ahí no hay voz; si la voz sigue, extiende hacia afuera (hasta 'maximo')."""
    e, umbral = rms_10ms(archivo)
    # umbral bajo: las "s" finales y las respiraciones tienen poca energía y no se pueden comer
    hay_voz = lambda x: 0 <= int(x * 100) < len(e) and e[int(x * 100)] >= umbral * 0.5
    # voz sostenida = 5 de los 6 cuadros de 10 ms hacia adentro: un clic o un roce del micrófono no cuentan como voz
    sostenida = lambda x: sum(hay_voz(x - 0.01 * j * direccion) for j in range(6)) >= 5
    if not sostenida(t):
        # hacia adentro: al final poco (0,15 s: las colas de palabra son suaves); al inicio hasta 0,45 s, porque
        # Whisper suele pegar la primera palabra al arranque de la toma
        for k in range(1, 16 if direccion > 0 else 46):
            x = t - 0.01 * k * direccion
            if sostenida(x):
                return x
        return t
    k = 0
    while k * 0.01 < maximo:                         # hacia afuera: la voz sigue más allá de lo que marcó Whisper
        x = t + 0.01 * direccion
        if (direccion < 0 and x <= limite) or (direccion > 0 and x >= limite) or not hay_voz(x):
            break
        t = x
        k += 1
    return t


def expandir_frases(m, base):
    """Convierte las tomas {"frases": [...]} en tomas {"archivo", "desde", "hasta"} cortadas pegadas a la voz."""
    if not any("frases" in tm for tm in m["tomas"]):
        return m["tomas"], []
    if "inventario" not in m:
        sys.exit('montaje.json usa "frases": falta "inventario": "inventario/frases.json"')
    inv = json.loads((base / m["inventario"]).read_text(encoding="utf-8"))
    por_id = {f["id"]: f for f in inv["frases"]}
    orden = {f["id"]: k for k, f in enumerate(inv["frases"])}
    tomas = []
    for nb, tm in enumerate(m["tomas"]):
        if "frases" not in tm:
            tomas.append({**tm, "_bloque": nb})
            continue
        ids = tm["frases"]
        if isinstance(ids, str):
            rango = re.match(r"^(.+#\d+)-(.+#\d+)$", ids.strip())
            a, b = (rango.group(1), rango.group(2)) if rango else (ids.strip(), ids.strip())
            if a not in orden or b not in orden:
                sys.exit(f"rango de frases desconocido: {ids}")
            ids = [f["id"] for f in inv["frases"] if orden[a] <= orden[f["id"]] <= orden[b]]
        faltan = [i for i in ids if i not in por_id]
        if faltan:
            sys.exit(f"frases que no están en el inventario: {faltan}")
        pmax = tm.get("pausa_max", m.get("pausa_max", 0.40))
        a_ini = tm.get("aire_antes", m.get("aire_antes", 0.06))
        a_fin = tm.get("aire_despues", m.get("aire_despues", 0.14))
        primera = True
        arranque = len(tomas)
        if tm.get("mantener_pausas"):
            tomas_ids = {por_id[i]["toma"] for i in ids}
            if len(tomas_ids) != 1:
                sys.exit(f"mantener_pausas: todas las frases deben ser de la misma toma ({ids})")
            fr0, fr1 = por_id[ids[0]], por_id[ids[-1]]
            archivo = inv["tomas"][fr0["toma"]]["archivo"]
            dur_t = inv["tomas"][fr0["toma"]]["dur"]
            todas_pal = [w for f in inv["frases"] if f["toma"] == fr0["toma"] for w in f["palabras"]]
            k0 = todas_pal.index(fr0["palabras"][0]); k1 = todas_pal.index(fr1["palabras"][-1])
            lim_ini = todas_pal[k0 - 1]["h"] + 0.02 if k0 > 0 else 0.0
            lim_fin = todas_pal[k1 + 1]["d"] - 0.02 if k1 + 1 < len(todas_pal) else dur_t
            ext = tm.get("extender", [0, 0])
            d = max(0.0, max(lim_ini, borde(archivo, fr0["palabras"][0]["d"], -1, lim_ini, 0.25) - a_ini) - ext[0])
            h = min(dur_t, min(lim_fin, borde(archivo, fr1["palabras"][-1]["h"], +1, lim_fin, 0.35) + a_fin) + ext[1])
            pieza = {"archivo": archivo, "desde": round(d, 3), "hasta": round(h, 3), "_frase": f"{ids[0]}…{ids[-1]}",
                     "_texto": " ".join(por_id[i]["texto"] for i in ids), "_bloque": nb}
            for k in ("zoom", "entrada"):
                if k in tm:
                    pieza[k] = tm[k]
            tomas.append(pieza)
            continue
        for fid in ids:
            fr = por_id[fid]
            archivo = inv["tomas"][fr["toma"]]["archivo"]
            todas_pal = [w for f in inv["frases"] if f["toma"] == fr["toma"] for w in f["palabras"]]
            pal = fr["palabras"]
            # tramos de la frase separados por pausas internas largas
            tramos, act = [], [pal[0]]
            for w0, w1 in zip(pal, pal[1:]):
                if w1["d"] - w0["h"] > pmax:
                    tramos.append(act); act = []
                act.append(w1)
            tramos.append(act)
            for tr in tramos:
                k0 = todas_pal.index(tr[0]); k1 = todas_pal.index(tr[-1])
                lim_ini = todas_pal[k0 - 1]["h"] + 0.02 if k0 > 0 else 0.0
                lim_fin = todas_pal[k1 + 1]["d"] - 0.02 if k1 + 1 < len(todas_pal) else inv["tomas"][fr["toma"]]["dur"]
                d = max(lim_ini, borde(archivo, tr[0]["d"], -1, lim_ini, 0.25) - a_ini)
                h = min(lim_fin, borde(archivo, tr[-1]["h"], +1, lim_fin, 0.35) + a_fin)
                pieza = {"archivo": archivo, "desde": round(d, 3), "hasta": round(h, 3), "_frase": fid,
                         "_texto": " ".join(w["p"] for w in tr), "_bloque": nb}
                for k in ("zoom",):
                    if k in tm:
                        pieza[k] = tm[k]
                if primera and tm.get("entrada"):
                    pieza["entrada"] = tm["entrada"]
                primera = False
                tomas.append(pieza)
        if not tm.get("mantener_pausas"):
            # 1) si entre dos piezas de la misma toma se quitó casi nada (< 0,15 s), no se corta: una sola pieza
            piezas = []
            for x in tomas[arranque:]:
                if piezas and x["archivo"] == piezas[-1]["archivo"] and piezas[-1]["desde"] < x["desde"] and x["desde"] - piezas[-1]["hasta"] < 0.15:
                    piezas[-1]["hasta"] = max(piezas[-1]["hasta"], x["hasta"])
                    piezas[-1]["_texto"] += " " + x["_texto"]
                    if x["_frase"] not in piezas[-1]["_frase"]:
                        piezas[-1]["_frase"] += "+" + x["_frase"].split("#")[-1]
                else:
                    piezas.append(x)
            # 2) salto dentro del mismo plano (se quitó una pausa): punch-in alterno para que el salto no se note.
            #    Es un corte seco con otro encuadre, no una transición. "punch": false lo desactiva.
            base_z = tm.get("zoom", 1.0)
            otro_z = 1.0 if base_z >= 1.1 else round(base_z * 1.12, 3)
            for j, x in enumerate(piezas):
                if tm.get("punch", True) and len(piezas) > 1:
                    z = base_z if j % 2 == 0 else otro_z
                    if z != 1.0:
                        x["zoom"] = z
                    else:
                        x.pop("zoom", None)
            tomas[arranque:] = piezas
        if tm.get("extender") and not tm.get("mantener_pausas"):   # p. ej. dejar el giro después de "ven y te muestro"
            ext = tm["extender"]
            ini = next(x for x in tomas if x["_bloque"] == nb)
            fin = tomas[-1]
            dur_t = inv["tomas"][por_id[ids[0]]["toma"]]["dur"]
            ini["desde"] = round(max(0.0, ini["desde"] - ext[0]), 3)
            fin["hasta"] = round(min(inv["tomas"][por_id[ids[-1]]["toma"]]["dur"], fin["hasta"] + ext[1]), 3)
    return tomas, []


def proxy(video, desde, dur, filtro, carpeta):
    """El pedazo [desde, desde+dur] de video, ya encuadrado, en H.264 casi sin pérdida. Se reutiliza si no cambió nada."""
    import hashlib
    st = pathlib.Path(video).stat()
    clave = hashlib.sha1(f"{video}|{st.st_size}|{st.st_mtime}|{desde:.3f}|{dur:.3f}|{filtro}".encode()).hexdigest()[:16]
    carpeta.mkdir(parents=True, exist_ok=True)
    out = carpeta / f"{pathlib.Path(video).stem}_{desde:.2f}_{clave}.mp4"
    if not out.exists():
        tmp = out.with_suffix(".tmp.mp4")
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-ss", f"{desde:.3f}", "-t", f"{dur + 0.25:.3f}", "-i", str(video),
                        "-map", "0:v:0", "-vf", filtro, "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "12",
                        "-pix_fmt", "yuv420p", "-map_metadata", "-1", str(tmp)], check=True)
        tmp.rename(out)
    return str(out)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("montaje")
    ap.add_argument("--solo-corte", action="store_true", help="solo las tomas cortadas (para transcribir y medir tiempos)")
    ap.add_argument("--rapido", action="store_true", help="calidad baja, para revisar")
    a = ap.parse_args()
    mj = pathlib.Path(a.montaje).resolve()
    base = mj.parent
    m = json.loads(mj.read_text(encoding="utf-8"))
    ruta = lambda p: str((base / p).resolve())

    m["tomas"], _ = expandir_frases(m, base)
    entradas, filtros, cortes = [], [], []
    mapa = []
    vs, as_ = [], []
    t = 0.0
    for tm in m["tomas"]:   # cada pieza dura un número exacto de cuadros: si no, la imagen se desfasa de la voz y del B-roll
        tm["hasta"] = round(tm["desde"] + round((tm["hasta"] - tm["desde"]) * FPS) / FPS, 4)
    for i, tm in enumerate(m["tomas"]):
        dur = tm["hasta"] - tm["desde"]
        if dur <= 0:
            sys.exit(f"toma {i + 1}: 'hasta' debe ser mayor que 'desde'")
        idx = sum(1 for e in entradas if e == "-i")
        entradas += ["-ss", str(tm["desde"]), "-t", f"{dur:.3f}", "-i", ruta(tm["archivo"])]
        z = tm.get("zoom", 1.0)
        zoom = f",scale=trunc(iw*{z}/2)*2:trunc(ih*{z}/2)*2,crop={W}:{H},setsar=1" if z != 1.0 else ""
        filtros.append(f"[{idx}:v]{LLENAR}{zoom},trim=duration={dur:.3f},setpts=PTS-STARTPTS[tv{i}]")
        if tiene_audio(ruta(tm["archivo"])):
            # fundidos de 12 ms en cada borde: sin clics en las uniones
            filtros.append(f"[{idx}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=duration={dur:.3f},asetpts=PTS-STARTPTS,"
                           f"afade=t=in:d=0.012,afade=t=out:st={max(0.0, dur - 0.012):.3f}:d=0.012[ta{i}]")
        else:
            filtros.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={dur:.3f}[ta{i}]")
        vs.append(f"[tv{i}]"); as_.append(f"[ta{i}]")
        if tm.get("entrada") == "destello" and t > 0:
            cortes.append(t)
        origen = tm.get("_frase") or f"{pathlib.Path(tm['archivo']).name} {tm['desde']:.2f}–{tm['hasta']:.2f}"
        mapa.append(f"{t:7.2f}–{t + dur:7.2f}  {origen}  {tm.get('_texto', '')}")
        t += dur
    total = t
    filtros.append(f"{''.join(v + a_ for v, a_ in zip(vs, as_))}concat=n={len(vs)}:v=1:a=1[v0][voz]")
    # B-roll de cada bloque ("cubrir"): se traduce a "encima" con tiempos del reel
    bloques_org = json.loads(mj.read_text(encoding="utf-8"))["tomas"]
    inicio_pieza, acum = [], 0.0
    for tm in m["tomas"]:
        inicio_pieza.append(acum); acum += tm["hasta"] - tm["desde"]
    encima = list(m.get("encima", []))
    for nb, b in enumerate(bloques_org):
        if not b.get("cubrir"):
            continue
        idxs = [k for k, tm in enumerate(m["tomas"]) if tm.get("_bloque") == nb]
        b0 = inicio_pieza[idxs[0]]
        b1 = inicio_pieza[idxs[-1]] + m["tomas"][idxs[-1]]["hasta"] - m["tomas"][idxs[-1]]["desde"]
        tt = b0 + b.get("cubrir_desde", 0.0)
        for j, c in enumerate(b["cubrir"]):
            ultimo = j == len(b["cubrir"]) - 1
            dur = (b1 - tt) if (ultimo and "dur" not in c) else min(c["dur"], b1 - tt)
            queda = duracion(ruta(c["video"])) - c.get("desde", 0.0)
            if dur > queda + 0.01:
                print(f"⚠ bloque {nb + 1}: el B-roll {pathlib.Path(c['video']).name} desde {c.get('desde', 0.0)} solo tiene "
                      f"{queda:.2f} s y se piden {dur:.2f} s: se vería la toma de abajo. Ajusta 'desde' o 'dur'.")
            dur = round(round(dur * FPS) / FPS, 4)
            if dur <= 0.05:
                break
            encima.append({"video": c["video"], "inicio": round(tt, 3), "desde": c.get("desde", 0.0), "dur": round(dur, 3),
                           **({"zoom": c["zoom"]} if "zoom" in c else {})})
            mapa.append(f"{tt:7.2f}–{tt + dur:7.2f}  ↳ B-roll {pathlib.Path(c['video']).name} {c.get('desde', 0.0):.1f}+{dur:.1f}s")
            tt = round(tt + dur, 4)
    actual = "[v0]"

    if not a.solo_corte:
        for k, e in enumerate(encima):
            idx = sum(1 for x in entradas if x == "-i")
            desde = e.get("desde", 0.0)
            dur = e.get("dur") or (duracion(ruta(e["video"])) - desde)
            fin = e["inicio"] + dur
            z = e.get("zoom", 1.0)
            zoom = f",scale=trunc(iw*{z}/2)*2:trunc(ih*{z}/2)*2,crop={W}:{H},setsar=1" if z != 1.0 else ""
            # proxy: cada pedazo de B-roll se corta antes a 1080×1920 H.264 y se guarda en salida/_broll/. Abrir a la vez
            # una docena de 4K HEVC del iPhone agota la memoria y ffmpeg muere sin decir nada; con proxies el armado
            # final solo decodifica videos chicos (y volver a armar es más rápido, porque los proxies se reutilizan).
            entradas += ["-i", proxy(ruta(e["video"]), desde, dur, LLENAR + zoom, pathlib.Path(ruta(m.get("salida", "salida/final.mp4"))).parent / "_broll")]
            zoom = ""
            # tpad: sostiene el último cuadro. Al pasar de 60 a 30 fps el clip puede quedar un cuadro corto, y en ese hueco
            # se vería la toma de abajo (la pared de una voz en off). La ventana 'enable' sigue mandando dónde termina.
            filtros.append(f"[{idx}:v]{LLENAR}{zoom},trim=duration={dur:.3f},setpts=PTS-STARTPTS,"
                           f"tpad=stop_mode=clone:stop_duration=0.2,setpts=PTS+{e['inicio']}/TB[e{k}]")
            filtros.append(f"{actual}[e{k}]overlay=eof_action=pass:enable='gte(t,{e['inicio']})*lt(t,{fin:.3f})'[ve{k}]")
            actual = f"[ve{k}]"
        for k, d in enumerate(sorted(cortes + m.get("destellos", []))):
            t0 = max(0.0, d - 0.08)
            filtros.append(f"color=white:s={W}x{H}:r={FPS}:d=0.24,format=rgba,fade=in:st=0:d=0.08:alpha=1,"
                           f"fade=out:st=0.1:d=0.14:alpha=1,setpts=PTS+{t0:.3f}/TB[f{k}]")
            filtros.append(f"{actual}[f{k}]overlay=eof_action=pass:enable='between(t,{t0:.3f},{t0 + 0.24:.3f})'[vf{k}]")
            actual = f"[vf{k}]"
        if m.get("capa"):
            idx = sum(1 for x in entradas if x == "-i")
            entradas += ["-i", ruta(m["capa"])]
            filtros.append(f"{actual}[{idx}:v]overlay=format=auto:eof_action=pass[vc]")
            actual = "[vc]"

    au = m.get("audio", {})
    voz = "[voz]"
    if m.get("musica") and not a.solo_corte:
        idx = sum(1 for x in entradas if x == "-i")
        entradas += ["-stream_loop", "-1", "-i", ruta(m["musica"]["archivo"])]
        db = m["musica"].get("db", -24)
        filtros.append(f"[voz]asplit[voz1][voz2]")
        filtros.append(f"[{idx}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=duration={total:.3f},volume={db}dB[mus]")
        filtros.append("[mus][voz2]sidechaincompress=threshold=0.04:ratio=5:attack=30:release=400[musb]")
        filtros.append("[voz1][musb]amix=inputs=2:duration=first:normalize=0[mezcla]")
        voz = "[mezcla]"
    filtros.append(f"{voz}loudnorm=I={au.get('lufs', -14)}:TP={au.get('pico', -1.5)}:LRA=11,aresample=48000[a]")
    filtros.append(f"{actual}format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709[v]")

    salida = ruta("salida/corte.mp4" if a.solo_corte else m.get("salida", "salida/final.mp4"))
    pathlib.Path(salida).parent.mkdir(parents=True, exist_ok=True)
    calidad = ["-preset", "ultrafast", "-crf", "26"] if a.rapido else ["-preset", "medium", "-crf", "17"]
    cmd = ["ffmpeg", "-nostdin", "-v", "error", "-stats", "-y", *entradas, "-filter_complex", ";\n".join(filtros),
           "-map", "[v]", "-map", "[a]", "-t", f"{total:.3f}", "-r", str(FPS), *H264, *calidad, "-c:a", "aac", "-b:a", "192k", "-map_metadata", "-1", "-write_tmcd", "0", salida]
    print(f"{len(m['tomas'])} tomas · {total:.2f} s → {salida}")
    subprocess.run(cmd, check=True)
    print(f"listo: {salida} ({total:.2f} s)")
    mapa.sort(key=lambda l: (float(l.split("–")[0]), "↳" in l))
    (pathlib.Path(salida).parent / "corte_mapa.txt").write_text("\n".join(mapa) + "\n", encoding="utf-8")
    if a.solo_corte:   # lo que se espera oír: transcribir.py lo compara con lo que de verdad quedó
        esperado = [{"t": inicio_pieza[k], "texto": tm.get("_texto", "")} for k, tm in enumerate(m["tomas"])]
        (pathlib.Path(salida).parent / "corte_esperado.json").write_text(json.dumps(esperado, ensure_ascii=False), encoding="utf-8")
    if a.solo_corte:
        print("Siguiente paso: transcribir este corte (kit/herramientas/transcribir.py). "
              f"La capa de subtítulos debe durar {total:.2f} s (data-duration en capa_subs.html).")


if __name__ == "__main__":
    main()

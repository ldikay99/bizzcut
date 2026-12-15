#!/usr/bin/env python3
"""Música a la medida de un video: graba la pieza con el largo y el pulso justos para que entre con intención y su acorde final
caiga en el momento clave del cierre, la pone por debajo de los efectos y une todo al video sin recodificar la imagen.

Uso (desde kit/sonidos, con el python de challenge/kit/sonido/.venv):
    python scripts/a_medida.py            todos los de la tabla VIDEOS que estén listos
    python scripts/a_medida.py 04_visible idea

Cómo decide:
  · la pieza se vuelve a grabar con una forma corta (unos compases + su cierre escrito); nada de cortar ni fundir una canción larga;
  · el pulso se ajusta unos pocos puntos para que el acorde final caiga en «final» (el segundo del golpe de cierre del video);
  · los efectos mandan: la música se agacha cuando suena un efecto y su nivel se fija para que los efectos queden por encima;
  · la mezcla sale a −14 LUFS con pico real por debajo de −1 dBTP."""
import json, os, re, subprocess, sys
import numpy as np
import soundfile as sf
from motor import SR, RAIZ, cargar, pico_real, lin, db
from banda import rms_rapido, masterizar
from banda import limitar as _limitar
from scipy.signal import resample_poly
from canciones import PIEZAS

REPO = os.path.abspath(os.path.join(RAIZ, "..", ".."))
LANZ = os.path.join(REPO, "proyectos", "lanzamiento", "videos")
# entra: segundo en que entra la música · final: segundo donde cae el acorde final · tras: pulsos entre el inicio del cierre y su acorde final
VIDEOS = {
    "01_tiempo":  dict(pieza="calle_arriba", entra=0.0, final=16.68, forma=[("intro", 0, False, (1, 2)), ("A", 2, True, (2, 8)), ("cierre", 2)],
                       por_que="Bloques de videojuego que caen: latino moderno con bombo a negras. Entra con el primer bloque y cierra en el golpe de TIEMPO.", fx="mezcla.wav"),
    "02_hoy":     dict(pieza="dia_de_feria", entra=0.0, final=16.34, forma=[("intro", 0, False), ("A", 2, True, (4, 8)), ("cierre", 2)],
                       por_que="Papel recortado y calendario: acústica alegre hecha a mano. Cuatro compases ligeros mientras llegan las excusas, la banda entra en «era hoy» y cierra cuando late HOY.", fx="mezcla.wav"),
    "03_lista":   dict(pieza="tarde_en_el_balcon", entra=0.78, final=17.08, forma=[("intro", 0, False, (3, 4)), ("A", 1, True, (0, 4)), ("A2", 2, True, (4, 8)), ("cierre", 2)],
                       por_que="Cuaderno y rotulador: bossa suave de guitarra. Entra con el clic del bolígrafo y cierra en el golpe de LISTA.", fx="mezcla.wav"),
    "04_visible": dict(pieza="luces_bajas", entra=4.0, final=19.62, forma=[("A", 2), ("cierre", 2)],
                       por_que="Tipografía y reto contrarreloj: house elegante. La cuenta atrás va sola, la música entra con el mazo de «Tiempo» y cierra en VISIBLE.", fx="mezcla.wav"),
    "05_pieza":   dict(pieza="cafe_tibio", entra=0.0, final=18.06, forma=[("intro", 0, False), ("A", 2, True, (4, 8)), ("cierre", 2)],
                       por_que="Un chat tranquilo donde se pide y llega: lo-fi cálido. Dos compases de entrada, la guitarra canta desde el segundo pedido y cierra en el golpe de PIEZA.", fx="mezcla.wav"),
    "06_plano":   dict(pieza="carta_sin_enviar", entra=1.66, final=18.22, tras=4, forma=[("A", 1, True, (4, 8)), ("cierre", 2)],
                       por_que="Un plano que se dibuja con calma: piano íntimo. El trazo inicial va solo, el piano entra con el PASO 1 y su último acorde cae en el sello PLANO.", fx="trabajo/sfx.wav"),
    "07_onda":    dict(pieza="paso_a_paso", entra=0.0, final=22.48, tras=4, forma=[("A", 1, False, (0, 6)), ("A", 2, True, (6, 8)), ("cierre", 2)], baja=2.0,
                       por_que="Explica cómo está hecho un sonido: electrónica tranquila, sin melodía mientras se oyen los ejemplos; la melodía entra en «EN UN REEL» y cierra en COMENTA.", fx="trabajo/sfx_final.wav"),
    "08_cara":    dict(pieza="luces_bajas", entra=1.32, final=19.50, forma=[("intro", 0, False, (3, 4)), ("A", 2), ("cierre", 2)],
                       por_que="Que un producto no se vea barato: house elegante. Entra con el golpe de «barata» y cierra en CARA.", fx="trabajo/sfx.wav"),
    "09_estudio": dict(pieza="buen_pulso", entra=0.08, final=21.50, forma=[("intro", 0, False, (1, 2)), ("A", 2), ("cierre", 2)],
                       por_que="Seis oficios trabajando: funk con ganas. Entra con la claqueta y cierra en ESTUDIO.", fx="trabajo/sfx_final.wav"),
    "10_truco":   dict(pieza="tarde_en_el_balcon", entra=0.12, final=20.10, forma=[("intro", 0, False, (1, 4)), ("A2", 2), ("cierre", 2)],
                       por_que="Paseo por una galería con adivinanza: bossa suave. Entra con el primer foco y cierra en el mazo de TRUCO.", fx="trabajo/sfx.wav"),
    "idea":       dict(pieza="dia_de_feria", entra=0.0, final=3.92, forma=[("A", 2, True, (6, 8)), ("cierre", 2)],
                       por_que="Nieve, fuego y fruta saliendo del código: acústica alegre. Dos compases y el acorde final en el estallido de color.",
                       fx=os.path.join(RAIZ, "muestras", "sfx_idea_banco.wav"), mudo=os.path.join(RAIZ, "muestras", "idea_banco.mp4"),
                       partitura=os.path.join(RAIZ, "muestras", "sonido_idea_banco.json"), sale=os.path.join(RAIZ, "muestras", "idea_banco_con_musica.mp4")),
}


def medir(f):
    e = subprocess.run(["ffmpeg", "-nostats", "-i", f, "-map", "0:a", "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    r = e[e.rindex("Summary:"):]; return float(re.search(r"I:\s+(-?[\d.]+)", r).group(1)), float(re.search(r"Peak:\s+(-?[\d.]+)", r).group(1))


def huella_video(f):
    return subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-map", "0:v", "-c", "copy", "-f", "md5", "-"], capture_output=True, text=True).stdout.strip()


TECHO = -1.8          # techo del limitador: deja sitio a lo que el AAC sube el pico al codificar


def limitar(y, techo):
    """Limitador a cuatro veces la frecuencia de muestreo: contiene también los picos que caen entre muestras (pico real)."""
    o, red = _limitar(resample_poly(y, 4, 1, axis=0), techo, mira_ms=16.0, suelta_ms=560.0); return resample_poly(o, 1, 4, axis=0)[:len(y)], red


def suave(s, quita):
    """Redondea solo la punta de un golpe (los pocos milisegundos del ataque) «quita» dB, sin tocar su cuerpo: no bombea como un limitador.
    Se hace a cuatro veces la frecuencia de muestreo para que tampoco queden picos entre muestras."""
    if quita <= 0.05: return s
    x = resample_poly(s, 4, 1, axis=0); p = np.abs(x).max(); tope = p * lin(-quita); u = tope * lin(-3.0); a = np.abs(x); m = a > u
    x[m] = np.sign(x[m]) * (u + (tope - u) * np.tanh((a[m] - u) / (tope - u)) / np.tanh((p - u) / (tope - u))); return resample_poly(x, 1, 4, axis=0)[:len(s)]


def efectos(part, D, tope_red=4.0):
    """Mezcla de efectos de una partitura cuidando los golpes, uno por uno, en vez de subir todo contra el limitador:
      1. los efectos flojos se acercan a los fuertes (cada uno su ganancia);
      2. a cada golpe que aun así se pasaría se le redondea solo la punta del ataque, lo justo;
      3. el limitador general queda para lo que se suma: no reduce más de «tope_red» dB.
    Objetivo −17 LUFS; si para llegar hay que redondear alguna punta más de 6 dB, se queda en −18. Devuelve (mezcla sin limitar, datos)."""
    import pyloudnorm as pyln
    sys.path.insert(0, os.path.join(REPO, "kit", "herramientas")); import sonido as SN
    c = SN.leer_json(part); n = int(round(D * SR)); son = {k: SN.preparar(sp, c.get("librerias", {})) for k, sp in c["sonidos"].items()}; turno = {k: 0 for k in son}; piezas = []
    for cue in c["cues"]:
        t, sid = cue[0], cue[1]; extra = cue[3] if len(cue) > 3 else {}; op = son[sid]; s, ancla = op[extra.get("var", turno[sid]) % len(op)]; turno[sid] += 1
        s = np.asarray(s, dtype=np.float64) * lin(c["sonidos"][sid].get("db", 0) + extra.get("db", 0))
        piezas.append([int(round(t * SR)) - ancla, s, float(db(rms_rapido(s, 50.0).max() + 1e-12)), float(db(np.abs(resample_poly(s, 4, 1, axis=0)).max() + 1e-12))])
    ref = float(np.median([p[2] for p in piezas])); M = pyln.Meter(SR); techo = TECHO
    def armar(sube, quita):
        bus = np.zeros((n + 3 * SR, 2))
        for (i0, s, L, P), d, q in zip(piezas, sube, quita):
            s2 = suave(s, q) * lin(d); a = max(0, i0); b = min(len(bus), i0 + len(s2)); bus[a:b] += s2[a - i0:b - i0]
        return bus[:n]
    def probar(quiere, r):
        sube = [(ref - L) * (1 - r) for _, _, L, _ in piezas]; quita = [0.0] * len(piezas); G = 0.0   # cada efecto se acerca al nivel medio: los flojos suben y los muy fuertes bajan
        for _ in range(5):
            bus = armar(sube, quita); G = quiere - M.integrated_loudness(bus)
            for _ in range(3):
                out, _ = limitar(bus * lin(G), techo); G += quiere - M.integrated_loudness(out)
            quita = [min(15.0, max(0.0, P + d + G - (techo + tope_red - 2.0))) for (_, _, _, P), d in zip(piezas, sube)]
        bus = armar(sube, quita)
        for _ in range(4):
            out, _ = limitar(bus * lin(G), techo); G += quiere - M.integrated_loudness(out)
        out, _ = limitar(bus * lin(G), techo); red = float(max(0.0, db(np.abs(resample_poly(bus * lin(G), 4, 1, axis=0)).max() + 1e-12) - techo))
        return dict(bus=bus * lin(G), sube=sube, quita=quita, red=red, L=float(M.integrated_loudness(out)), r=r, quiere=quiere)
    mejor = None; todos = []
    for quiere, tope in ((-17.0, 4.0), (-18.0, 6.0)):
        for r in (1.0, 0.7, 0.5, 0.35):
            x = probar(quiere, r); todos.append(x)
            if max(x["quita"]) <= tope and x["red"] <= 5.0: mejor = x; break
        if mejor: break
    if not mejor: mejor = min([x for x in todos if x["quiere"] == -18.0], key=lambda x: max(x["quita"]) + max(0.0, x["red"] - 4.0))
    x = mejor; cuerpo = [float(db(rms_rapido(suave(s, q), 50.0).max() + 1e-12) - L) for (_, s, L, _), q in zip(piezas, x["quita"])]
    viejo = probar(-17.0, 1.0) if False else None
    bus0 = armar([0.0] * len(piezas), [0.0] * len(piezas)); G0 = -17.0 - M.integrated_loudness(bus0)
    for _ in range(6):
        o0, _ = limitar(bus0 * lin(G0), techo); G0 += -17.0 - M.integrated_loudness(o0)
    red0 = float(max(0.0, db(np.abs(bus0 * lin(G0)).max() + 1e-12) - techo))
    return x["bus"], dict(objetivo=x["quiere"], lufs_efectos=round(x["L"], 1), limitador_reduce_db=round(x["red"], 1), subiendo_todo_reduciria_db=round(red0, 1),
                          flojos_subidos=int(sum(1 for d in x["sube"] if d > 0.5)), de=len(piezas), subida_maxima_db=round(float(max(x["sube"])), 1), fuertes_bajados=int(sum(1 for d in x["sube"] if d < -0.5)), bajada_maxima_db=round(float(-min(x["sube"])), 1),
                          puntas_redondeadas=int(sum(1 for q in x["quita"] if q > 1.0)), punta_maxima_db=round(float(max(x["quita"])), 1), punta_mediana_db=round(float(np.median(x["quita"])), 1),
                          cuerpo_pierde_max_db=round(float(-min(cuerpo)), 1))


def codificar(mudo, out_fn, sale, wav, lo, hi):
    """Limita, codifica en AAC y repite bajando el techo si el AAC sube el pico. out_fn(techo) devuelve el audio."""
    techo = TECHO; tmp = sale + ".nuevo.mp4"
    for _ in range(5):
        out = out_fn(techo); sf.write(wav, out, SR, subtype="PCM_24")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", mudo, "-i", wav, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-cutoff", "20000", "-aac_pns", "0", "-ar", "48000", "-shortest", "-movflags", "+faststart", tmp], check=True)
        I, Pk = medir(tmp)
        print(f"    techo {techo:.2f} dB -> {I} LUFS, pico {Pk} dBTP", flush=True)
        if Pk <= -1.15: break
        techo -= (Pk + 1.15) + 0.15
    assert huella_video(tmp) == huella_video(mudo), "la imagen cambió"
    assert lo <= I <= hi and Pk <= -1.0, f"fuera de medida: {I} LUFS, {Pk} dBTP"
    os.replace(tmp, sale); return I, Pk, techo


def grabar(c, dur_video):
    """Graba la pieza con su forma a medida, ajustando el pulso para que el acorde final caiga en c['final']."""
    base = PIEZAS[c["pieza"]].bpm; bpm = base; quiere = c["final"] - c["entra"]
    for _ in range(3):
        P = PIEZAS[c["pieza"]](); P.bpm = bpm; P.formas = dict(P.formas, medida=c["forma"]); m, dur, fuertes, secs = P.construir("medida")
        compases_antes = sum((len(P.armonia[p[0]][slice(*p[3])]) if len(p) > 3 else len(P.armonia[p[0]])) for p in c["forma"] if p[0] != "cierre")
        tf = m.t(compases_antes * P.tiempos + c.get("tras", 0))            # con ritardando incluido
        if abs(tf - quiere) < 0.004: break
        bpm *= tf / quiere
    y = m.mezclar(dur); y, _ = masterizar(y)
    pulso = 60.0 / bpm; pulsos = [c["entra"] + k * pulso for k in range(int((dur_video - c["entra"]) / pulso) + 1)]
    return y, bpm, base, [c["entra"] + f for f in fuertes], pulsos, c["entra"] + tf


def hacer(nombre):
    import pyloudnorm as pyln
    c = VIDEOS[nombre]; d = os.path.join(LANZ, nombre)
    mudo = c.get("mudo") or os.path.join(d, "salida", "video_sin_sonido.mp4"); fxp = c["fx"] if os.path.isabs(c["fx"]) else os.path.join(d, c["fx"])
    part = c.get("partitura") or os.path.join(d, "sonido.json"); sale = c.get("sale") or os.path.join(d, "salida", "video_con_musica.mp4")
    D = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mudo], capture_output=True, text=True).stdout)
    n = int(round(D * SR)); os.makedirs(os.path.join(RAIZ, "muestras", "con_musica"), exist_ok=True); ef = None
    if True:
        fx, ef = efectos(part, D); wavfx = os.path.join(RAIZ, "muestras", "con_musica", nombre + "_efectos.wav")
        if c.get("mudo"): t0 = TECHO
        else:
            I0, P0, t0 = codificar(mudo, lambda techo: limitar(fx, techo)[0], os.path.join(d, "salida", "video.mp4"), wavfx, -18.7, -16.3); ef.update(video_lufs=I0, video_pico=P0)
        ef["limitador_reduce_db"] = round(float(max(0.0, db(np.abs(resample_poly(fx, 4, 1, axis=0)).max() + 1e-12) - t0)), 1)
    y, bpm, base, compases, pulsos, tfin = grabar(c, D)
    mus = np.zeros((n, 2)); i0 = int(c["entra"] * SR); k = min(len(y), n - i0); mus[i0:i0 + k] = y[:k]
    f = int(0.35 * SR); mus[-f:] *= (np.linspace(1, 0, f) ** 1.5)[:, None]; mus[-int(0.03 * SR):] = 0
    cues = [q for q in json.loads(re.sub(r"(?m)^\s*//.*$", "", open(part, encoding="utf-8").read()))["cues"]]
    from scipy.ndimage import maximum_filter1d, minimum_filter1d, uniform_filter1d
    M = pyln.Meter(SR); fxl = limitar(fx, TECHO)[0]          # los efectos entran como en el video sin música: con sus golpes vivos
    Lfx = M.integrated_loudness(fxl); Lmu0 = M.integrated_loudness(mus); efx = rms_rapido(fxl, 50.0); lf = db(maximum_filter1d(efx, int(0.10 * SR)) + 1e-9)
    def con_musica(g, obj=6.0):
        """La música a «g» dB, agachada justo lo necesario (hasta 12 dB) para que cada efecto quede 6 dB por encima de ella mientras suena."""
        m = mus * lin(g); lm = db(rms_rapido(m, 200.0) + 1e-9); baja = -np.clip(obj - (lf - lm), 0.0, 12.0) * (lf > -52.0)
        baja = uniform_filter1d(minimum_filter1d(baja, int(0.06 * SR)), int(0.09 * SR)); return m * lin(baja)[:, None]
    def margenes(m):
        emu = rms_rapido(m, 200.0); r = []
        for q in cues:
            a = max(0, int((q[0] - 0.06) * SR)); b = min(n, int((q[0] + 0.3) * SR))
            if b <= a or emu[a:b].max() < 1e-5: continue
            i = a + int(np.argmax(efx[a:b])); r.append(float(db(efx[i]) - db(emu[max(0, i - 2400):i + 2400].mean())))
        return np.array(r)
    def resolver(techo, quiere, obj):
        g = (quiere - 1.0) - Lmu0
        for _ in range(9):
            m = con_musica(g, obj); out, _ = limitar(fxl + m, techo); L = M.integrated_loudness(out)
            if abs(L - quiere) < 0.06: break
            g += float(np.clip((quiere - L) * 1.3, -4.0, 4.0))
        return out, m, float(max(0.0, db(np.abs(resample_poly(fxl + m, 4, 1, axis=0)).max() + 1e-12) - techo)), abs(L - quiere) < 0.15
    # −14 LUFS con cada efecto 6 dB sobre la música; si no cabe (efectos muy seguidos o flojos), primero se baja un poco el total y luego el margen
    for quiere, obj in ((-14.0, 6.0), (-14.3, 6.0), (-14.6, 6.0), (-14.6, 4.5), (-14.6, 3.0), (-14.6, 1.5)):
        out, m, redm, llega = resolver(TECHO, quiere, obj); mg = margenes(m)
        if llega and redm <= 4.0 and np.percentile(mg, 15) >= obj - 0.7: break
    wav = os.path.join(RAIZ, "muestras", "con_musica", nombre + ".wav")
    I, Pk, t1 = codificar(mudo, lambda techo: resolver(techo, quiere, obj)[0], sale, wav, -15.0, -13.0); out, m, redm, llega = resolver(t1, quiere, obj); mg = margenes(m); Lmu = M.integrated_loudness(m); g = 0.0
    cerca = [(q[0], q[1], min(pulsos, key=lambda p: abs(p - q[0])) - q[0]) for q in cues]
    enc = [f"{t:.2f} {nm} ({dt * 1000:+.0f} ms)" for t, nm, dt in cerca if abs(dt) <= 0.06 and t >= c["entra"]]
    P = PIEZAS[c["pieza"]]
    return dict(video=nombre, archivo=os.path.relpath(sale, REPO), cancion=P.titulo, por_que=c["por_que"], dura=round(D, 2), entra=c["entra"], acorde_final=round(tfin, 2),
                pulso_bpm=round(bpm, 1), pulso_original=base, cambio_de_pulso=f"{(bpm / base - 1) * 100:+.1f} %", compases=[round(x, 2) for x in compases if x < D],
                lufs=I, pico_dbtp=Pk, musica_bajo_efectos_db=round(float(Lfx - (Lmu + g)), 1), margen_efecto_sobre_musica_db=dict(mediana=round(float(np.median(mg)), 1), minimo=round(float(mg.min()), 1), p15=round(float(np.percentile(mg, 15)), 1)),
                efectos_sobre_el_pulso=enc, efectos_total=len([q for q in cues if q[0] >= c["entra"]]), imagen="copiada sin recodificar (misma huella md5 que el video mudo)", limitador_con_musica_db=round(redm, 1), margen_buscado_db=obj, efectos={k: v for k, v in (ef or {}).items() if k != "cues"})


def main():
    quien = [a for a in sys.argv[1:] if a in VIDEOS] or list(VIDEOS); inf = os.path.join(RAIZ, "muestras", "con_musica", "medidas.json")
    todo = json.load(open(inf, encoding="utf-8")) if os.path.exists(inf) else {}
    for i, nm in enumerate(quien):
        r = hacer(nm); todo[nm] = r; json.dump(todo, open(inf, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print(f"[{i + 1}/{len(quien)}] {nm}: {r['cancion']} a {r['pulso_bpm']} bpm ({r['cambio_de_pulso']}) · entra {r['entra']} s · acorde final {r['acorde_final']} s · {r['lufs']} LUFS · pico {r['pico_dbtp']} dBTP · "
              f"limitador {r['limitador_con_musica_db']} dB · solo efectos: {r['efectos']} · música {r['musica_bajo_efectos_db']} dB bajo los efectos · margen mediana {r['margen_efecto_sobre_musica_db']['mediana']} / mínimo {r['margen_efecto_sobre_musica_db']['minimo']} dB · sobre el pulso {len(r['efectos_sobre_el_pulso'])}/{r['efectos_total']}", flush=True)
    json.dump(todo, open(inf, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    with open(os.path.join(RAIZ, "muestras", "con_musica", "LEEME.txt"), "w", encoding="utf-8") as f:
        f.write("Videos con música · pendiente de tu oído (quien los mezcló no puede oír; abajo van las medidas)\n\n")
        for nm, r in todo.items():
            f.write(f"{nm} · {r['archivo']}\n  {r['cancion']}: {r['por_que']}\n  Pulso {r['pulso_bpm']} bpm ({r['cambio_de_pulso']} sobre el original). Entra en {r['entra']} s; el acorde final cae en {r['acorde_final']} s de {r['dura']} s.\n"
                    f"  {r['lufs']} LUFS, pico real {r['pico_dbtp']} dBTP. En el total, la música va {abs(r['musica_bajo_efectos_db'])} dB por {'encima' if r['musica_bajo_efectos_db'] < 0 else 'debajo'} de los efectos, pero se agacha bajo cada uno: cada efecto queda {r['margen_efecto_sobre_musica_db']['mediana']} dB (mediana) sobre la música que suena con él, mínimo {r['margen_efecto_sobre_musica_db']['minimo']} dB.\n"
                    + (f"  Solo efectos (salida/video.mp4): {r['efectos']['video_lufs']} LUFS, pico {r['efectos']['video_pico']} dBTP. Subiendo toda la mezcla contra el limitador, este habría reducido {r['efectos']['subiendo_todo_reduciria_db']} dB; "
                       f"ahora reduce {r['efectos']['limitador_reduce_db']} dB como máximo: se subieron uno por uno {r['efectos']['flojos_subidos']} de {r['efectos']['de']} efectos flojos (hasta {r['efectos']['subida_maxima_db']} dB), se bajaron {r['efectos']['fuertes_bajados']} muy fuertes (hasta {r['efectos']['bajada_maxima_db']} dB) y a {r['efectos']['puntas_redondeadas']} golpes se les redondeó "
                       f"solo la punta del ataque (mediana {r['efectos']['punta_mediana_db']} dB, máximo {r['efectos']['punta_maxima_db']} dB); el cuerpo de ningún golpe pierde más de {r['efectos']['cuerpo_pierde_max_db']} dB.\n" if (r.get('efectos') or {}).get('video_lufs') else "")
                    + f"  Con música el limitador reduce {r['limitador_con_musica_db']} dB como máximo.\n"
                    f"  Efectos que caen sobre el pulso (±60 ms): {', '.join(r['efectos_sobre_el_pulso']) or 'ninguno'}.\n  Imagen: {r['imagen']}.\n\n")


if __name__ == "__main__":
    main()

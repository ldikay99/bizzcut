#!/usr/bin/env python3
"""Pipeline de voz → video final. No llama a ElevenLabs.

    python3 voz/mezclar.py --desde api     # voz provisional: tomas de la API (02 y 12 recortadas al guion nuevo)
    python3 voz/mezclar.py --desde web     # voz de la web: el/los .mp3 que haya en voz/web/

--desde web acepta un solo archivo con todo el guion de corrido (cualquier nombre) o los 12 bloques con los nombres
de texto_api.json (01_gancho.mp3 … 12_cierre.mp3). Pasos:
  1. referencia (voz/ref): palabras contra las que cuentan los índices t(i) de cada escena
  2. tomas (voz/tomas_<fuente>): whisper con tiempos por palabra; un archivo único se alinea con los 12 textos de
     texto_api.json y se corta en el silencio entre bloques; las pausas internas > 1,0 s se acortan a 0,6 s
  3. escenas: se regeneran los HTML (cada clic cae en su palabra: comun.toma alinea por texto)
  4. render: solo las escenas cuyo HTML cambió (hash), una a una bajo el lock de GPU, --workers 1 --audio
  5. mezcla (EQ, de-esser, compresión suave, sin reverb, efectos de interfaz a -9 dB, -16 LUFS, pico <= -1,5 dBTP)
     y unión con -c:v copy → salida/tutorial_crm.mp4, hoja.jpg y guion.md
  6. verificación: whisper sobre la mezcla y desfase de cada palabra contra lo que esperan las escenas
Opciones: --solo-tomas (para en el paso 2) · --sin-verificar."""
import argparse, glob, hashlib, json, os, shutil, statistics, subprocess as sp, sys
import numpy as np

AQ = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQ)
V = os.path.join(RAIZ, "video")
ESC = os.path.join(V, "salida", "esc")
TOMAS, REF, WEB = (os.path.join(AQ, d) for d in ("tomas", "ref", "web"))
WHISPER_PY = "/home/dikay/Documentos/bizzcut/motor/.venv/bin/python"
TRANSCRIBIR = "/home/dikay/Documentos/bizzcut/challenge/kit/montaje/transcribir.py"
RENDER = "/home/dikay/Documentos/bizzcut/challenge/kit/herramientas/render.js"
LOCK = "/tmp/bizzcut-rend.lock"
SR = 44100
sys.path.insert(0, AQ)
from alinear import alinear, norm, palabras_de_texto  # noqa: E402

TEXTO = json.load(open(os.path.join(AQ, "texto_api.json")))
ORDEN = list(TEXTO)
PANTALLA = json.load(open(os.path.join(AQ, "pantalla.json")))

# Voz provisional de los bloques cuyo guion cambió después de generarlos: tramos (índices de palabra de la toma de la
# API, inclusive) y pausa en segundos antes de cada tramo siguiente. Sin gastar caracteres.
EMPALMES = {
    "02_presentacion": ([(7, 15)], []),                    # «te presento BizzGrowth CRM, nuestro proyecto open source.»
    "12_cierre": ([(0, 4), (5, 7), (11, 24)], [0.4, 0.5]),  # «El proyecto es open source. Búscalo en GitHub. Y si quieres…»
}


def log(*a):
    print(*a, flush=True)


def dur_archivo(p):
    return float(sp.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p],
                        capture_output=True, text=True, check=True).stdout)


def leer(p):
    raw = sp.run(["ffmpeg", "-v", "error", "-i", p, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def escribir_wav(a, p):
    sp.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-c:a", "pcm_s24le", p],
           input=a.astype(np.float32).tobytes(), check=True)


def silencio(a, t0, t1):
    """Instante más silencioso (RMS en ventanas de 30 ms) entre t0 y t1."""
    if t1 - t0 < 0.03:
        return (t0 + t1) / 2
    h = int(SR * 0.005); w = int(SR * 0.03)
    i0, i1 = max(0, int(t0 * SR)), min(len(a), int(t1 * SR))
    best, bt = None, (t0 + t1) / 2
    for i in range(i0, max(i0 + 1, i1 - w), h):
        r = float(np.sqrt(np.mean(a[i:i + w] ** 2) + 1e-12))
        if best is None or r < best:
            best, bt = r, (i + w / 2) / SR
    return bt


def empalmar(a, tramos, pausas):
    """Une tramos [(t0, t1)] de `a` con fundidos de 10 ms y silencios `pausas` entre ellos."""
    f = int(SR * 0.01); out = []; pos = []; t = 0.0
    for k, (t0, t1) in enumerate(tramos):
        x = a[int(t0 * SR):int(t1 * SR)].copy()
        n = min(f, len(x) // 2)
        if n:
            x[:n] *= np.linspace(0, 1, n); x[-n:] *= np.linspace(1, 0, n)
        out.append(x); pos.append((t0, t1, t)); t += len(x) / SR
        if k < len(pausas):
            out.append(np.zeros(int(pausas[k] * SR), np.float32)); t += pausas[k]
    return np.concatenate(out), pos


def mover(palabras, pos):
    """Palabras [[ini, fin, txt]] del original → tiempos del audio empalmado."""
    out = []
    for ini, fin, txt in palabras:
        c = (ini + fin) / 2
        for t0, t1, d in pos:
            if t0 <= c <= t1:
                out.append([round(max(0, ini - t0) + d, 3), round(min(fin, t1) - t0 + d, 3), txt]); break
    return out


def palabras_w(ruta):
    return [[a, b, t.strip()] for sg in json.load(open(ruta)) for a, b, t, _ in sg["w"]]


def guardar_toma(d, n, a, ws, extra):
    escribir_wav(a, os.path.join(d, n + ".wav"))
    json.dump([{"s": ws[0][0], "e": ws[-1][1], "t": " ".join(w[2] for w in ws), "w": [[x, y, " " + t, 1.0] for x, y, t in ws]}],
              open(os.path.join(d, n + ".w.json"), "w"), ensure_ascii=False)
    fin = min(len(a) / SR, ws[-1][1] + 0.1)
    json.dump({"fin": [round(fin, 3)], "texto": TEXTO[n], **extra}, open(os.path.join(d, n + ".json"), "w"), ensure_ascii=False)


# ---------------------------------------------------------------- 1. referencia
def cambio(n):
    return norm(json.load(open(os.path.join(TOMAS, n + ".json")))["texto"]) != norm(TEXTO[n])


def preparar_ref():
    os.makedirs(REF, exist_ok=True)
    for n in ORDEN:
        if cambio(n):   # guion nuevo: la referencia es el texto
            ws = palabras_de_texto(TEXTO[n])
            json.dump([{"s": 0, "e": ws[-1][1], "t": TEXTO[n], "w": [[a, b, " " + t, 1.0] for a, b, t in ws]}],
                      open(os.path.join(REF, n + ".w.json"), "w"), ensure_ascii=False)
        else:
            shutil.copy(os.path.join(TOMAS, n + ".w.json"), os.path.join(REF, n + ".w.json"))


# ---------------------------------------------------------------- 2a. tomas de la API (provisional)
def preparar_api():
    d = os.path.join(AQ, "tomas_api"); os.makedirs(d, exist_ok=True)
    for n in ORDEN:
        for e in (".mp3", ".wav"):
            if os.path.exists(os.path.join(d, n + e)):
                os.remove(os.path.join(d, n + e))
        if not cambio(n):
            for e in (".mp3", ".w.json", ".json"):
                shutil.copy(os.path.join(TOMAS, n + e), os.path.join(d, n + e))
            continue
        if n not in EMPALMES:
            sys.exit(f"{n}: el guion cambió y no hay toma; agrega un empalme en EMPALMES o usa --desde web")
        a = leer(os.path.join(TOMAS, n + ".mp3")); ws = palabras_w(os.path.join(TOMAS, n + ".w.json"))
        tramos = []
        for i, j in EMPALMES[n][0]:
            # whisper corre los bordes de las palabras cortas: se busca el silencio hasta 0,25 s antes
            t0 = silencio(a, ws[i][0] - 0.25, ws[i][0] + 0.03) if i else max(0.0, ws[0][0] - 0.05)
            hi = ws[j + 1][0] if j + 1 < len(ws) else len(a) / SR
            t1 = silencio(a, ws[j][1] - 0.03, min(hi + 0.03, ws[j][1] + 0.25)) if j + 1 < len(ws) else min(len(a) / SR, ws[j][1] + 0.35)
            tramos.append((t0, t1))
        x, pos = empalmar(a, tramos, EMPALMES[n][1])
        guardar_toma(d, n, x, mover(ws, pos), {"empalme": [[round(p, 3) for p in t] for t in tramos]})
        log(f"  {n}: empalme provisional {len(x) / SR:.2f} s")


# ---------------------------------------------------------------- 2b. tomas de la web
def transcribir(src):
    out = os.path.join(WEB, "_" + os.path.splitext(os.path.basename(src))[0] + ".w.json")
    if not (os.path.exists(out) and os.path.getmtime(out) > os.path.getmtime(src)):
        log(f"  whisper: {os.path.basename(src)}")
        sp.run([WHISPER_PY, TRANSCRIBIR, src, out], check=True)
    return palabras_w(out)


def acortar_pausas(a, ws, t0, t1, maxp=1.0, queda=0.6):
    """Tramos de [t0, t1] sin el exceso de las pausas internas > maxp (se dejan `queda` s)."""
    tramos, ini = [], t0
    for w, s in zip(ws, ws[1:]):
        gap = s[0] - w[1]
        if gap > maxp:
            c = silencio(a, w[1] + 0.15, s[0] - 0.15); ex = gap - queda
            a0 = max(w[1] + 0.12, c - ex / 2); a1 = min(s[0] - 0.12, a0 + ex)
            tramos.append((ini, a0)); ini = a1
    tramos.append((ini, t1))
    return tramos


def toma_web(d, n, a, ws, t0, t1, src, cobertura):
    tramos = acortar_pausas(a, ws, t0, t1)
    x, pos = empalmar(a, tramos, [0.0] * (len(tramos) - 1))
    guardar_toma(d, n, x, mover(ws, pos), {"origen": os.path.basename(src), "tramo": [round(t0, 3), round(t1, 3)], "cobertura": cobertura})
    return len(x) / SR


def preparar_web():
    d = os.path.join(AQ, "tomas_web"); os.makedirs(d, exist_ok=True)
    fs = sorted(f for f in glob.glob(os.path.join(WEB, "*")) if os.path.splitext(f)[1].lower() in (".mp3", ".wav", ".m4a", ".ogg", ".flac")
                and not os.path.basename(f).startswith("_"))
    if not fs:
        sys.exit("No hay audio en voz/web/")
    por_nombre = {os.path.splitext(os.path.basename(f))[0]: f for f in fs}
    filas = []
    if all(n in por_nombre for n in ORDEN):                      # 12 archivos, uno por bloque
        for n in ORDEN:
            a = leer(por_nombre[n]); ws = transcribir(por_nombre[n])
            par, emp = alinear(palabras_de_texto(TEXTO[n]), ws, len(a) / SR)
            t0 = max(0.0, ws[0][0] - 0.15); t1 = min(len(a) / SR, ws[-1][1] + 0.35)
            cob = round(sum(emp) / len(emp), 2)
            filas.append((n, toma_web(d, n, a, ws, t0, t1, por_nombre[n], cob), cob))
    elif len(fs) == 1:                                           # un solo archivo con todo el guion de corrido
        src = fs[0]; a = leer(src); ws = transcribir(src); total = len(a) / SR
        ref, blk, t = [], [], 0.0
        for n in ORDEN:
            for x, y, w in palabras_de_texto(TEXTO[n]):
                ref.append([x + t, y + t, w]); blk.append(n)
            t = ref[-1][1] + 1.0
        par, emp = alinear(ref, ws, total)
        lim = {}
        for n in ORDEN:
            idx = [i for i, b in enumerate(blk) if b == n]; m = [i for i in idx if emp[i]] or idx
            lim[n] = [par[m[0]][0], par[m[-1]][1], round(sum(emp[i] for i in idx) / len(idx), 2)]
        cortes = [0.0]
        for n, s in zip(ORDEN, ORDEN[1:]):
            e0, s1 = lim[n][1], lim[s][0]
            cortes.append(silencio(a, e0, s1) if s1 > e0 else (e0 + s1) / 2)
        cortes.append(total)
        for k, n in enumerate(ORDEN):
            s0, e0, cob = lim[n]
            # bordes de la palabra según el audio: desde el silencio más cercano antes de la primera palabra
            t0 = max(cortes[k], s0 - 0.15); t1 = min(cortes[k + 1], e0 + 0.35)
            mine = [w for w in ws if t0 <= (w[0] + w[1]) / 2 <= t1]
            if not mine:
                sys.exit(f"{n}: no encontré sus palabras en el audio (cobertura {cob})")
            filas.append((n, toma_web(d, n, a, mine, t0, t1, src, cob), cob))
    else:
        sys.exit("voz/web/ debe tener un solo audio, o los 12 con los nombres de texto_api.json")
    log("  bloque              dur API  dur web  texto reconocido")
    for n, du, cob in filas:
        ap = json.load(open(os.path.join(TOMAS, n + ".json")))["fin"][-1]
        log(f"  {n:18s} {ap:7.2f}  {du:7.2f}  {cob * 100:4.0f} %" + ("   <-- revisar" if cob < 0.8 else ""))


# ---------------------------------------------------------------- 3-4. escenas y render
def escenas():
    man_p = os.path.join(V, "salida", "manifiesto.json")
    antes = json.load(open(man_p)) if os.path.exists(man_p) else {}
    for f in sorted(glob.glob(os.path.join(V, "escenas", "[0-9][0-9]_*.py"))):
        sp.run([sys.executable, f], cwd=V, check=True, stdout=sp.DEVNULL)
    man = json.load(open(man_p))
    for n in ORDEN:
        a = antes.get(n, {}).get("dur")
        if a != man[n]["dur"]:
            log(f"  {n}: {a} → {man[n]['dur']} s")
    return man


def sha(p):
    return hashlib.sha1(open(p, "rb").read()).hexdigest()


def renderizar():
    os.makedirs(ESC, exist_ok=True); os.makedirs(os.path.dirname(LOCK), exist_ok=True); hechos = []
    for n in ORDEN:
        h = sha(os.path.join(V, n + ".html")); hp = os.path.join(ESC, n + ".hash"); mp4 = os.path.join(ESC, n + ".mp4")
        if os.path.exists(mp4) and os.path.exists(hp) and open(hp).read().strip() == h:
            continue
        log(f"  render {n} …")
        for e in (".mp4", "_con_audio.mp4", "_sfx.wav"):
            if os.path.exists(os.path.join(ESC, n + e)):
                os.remove(os.path.join(ESC, n + e))
        with open(os.path.join(ESC, n + ".log"), "w") as lg:
            r = sp.run(["flock", LOCK, "node", RENDER, ".", n + ".html", os.path.join("salida", "esc", n + ".mp4"), "--workers", "1", "--audio"],
                       cwd=V, stdout=lg, stderr=sp.STDOUT)
        if r.returncode:
            sys.exit(f"FALLO el render de {n} (ver video/salida/esc/{n}.log)")
        open(hp, "w").write(h); hechos.append(n)
    return hechos


# ---------------------------------------------------------------- 5. mezcla, unión, hoja y guion
def toma_audio(d, n):
    for e in (".wav", ".mp3"):
        if os.path.exists(os.path.join(d, n + e)):
            return os.path.join(d, n + e)
    sys.exit(f"falta la toma {n} en {d}")


def armar(fuente, man):
    d = os.path.join(AQ, "tomas_" + fuente)
    durs = [dur_archivo(os.path.join(ESC, n + ".mp4")) for n in ORDEN]   # duración real (cuadros enteros)
    offs = [sum(durs[:k]) for k in range(len(ORDEN))]; total = sum(durs)
    lst = os.path.join(ESC, "concat.txt")
    open(lst, "w").write("".join(f"file '{n}.mp4'\n" for n in ORDEN))
    mudo = os.path.join(V, "salida", "maestro_mudo.mp4")
    sp.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", mudo], check=True)
    ins, filt = [], []
    for k, n in enumerate(ORDEN):
        ins += ["-i", toma_audio(d, n)]
        ms = int(round((offs[k] + man[n]["voz0"]) * 1000))
        filt.append(f"[{k}:a]aresample=48000,aformat=channel_layouts=mono,highpass=f=75,equalizer=f=220:t=q:w=1.2:g=-1.5,"
                    f"equalizer=f=3200:t=q:w=1.4:g=1.5,deesser=i=0.35:m=0.5:f=0.5,"
                    f"acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120:makeup=2,adelay={ms}:all=1[v{k}]")
    K = len(ORDEN)
    for k, n in enumerate(ORDEN):
        ins += ["-i", os.path.join(ESC, n + "_sfx.wav")]
        ms = int(round(offs[k] * 1000))
        filt.append(f"[{K + k}:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:{durs[k]:.3f},adelay={ms}:all=1[s{k}]")
    filt.append("".join(f"[v{i}]" for i in range(K)) + f"amix=inputs={K}:normalize=0:dropout_transition=0,pan=stereo|c0=c0|c1=c0[voz]")
    filt.append("".join(f"[s{i}]" for i in range(K)) + f"amix=inputs={K}:normalize=0:dropout_transition=0,volume=-9dB[fx]")
    filt.append(f"[voz][fx]amix=inputs=2:normalize=0,apad,atrim=0:{total:.3f}[pre]")
    os.makedirs(os.path.join(AQ, "mezcla"), exist_ok=True)
    pre = os.path.join(AQ, "mezcla", "pre.wav"); fin = os.path.join(AQ, "mezcla", "final.wav")
    sp.run(["ffmpeg", "-v", "error", "-y", *ins, "-filter_complex", ";".join(filt), "-map", "[pre]", "-c:a", "pcm_s24le", pre], check=True)
    r = sp.run(["ffmpeg", "-hide_banner", "-i", pre, "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"],
               capture_output=True, text=True)
    m = json.loads(r.stderr[r.stderr.rindex("{"):r.stderr.rindex("}") + 1])
    af = (f"loudnorm=I=-16:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:"
          f"measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true,"
          f"alimiter=limit=0.85:attack=2:release=50:level=false,aresample=48000")
    sp.run(["ffmpeg", "-v", "error", "-y", "-i", pre, "-af", af, "-c:a", "pcm_s24le", fin], check=True)
    os.makedirs(os.path.join(RAIZ, "salida"), exist_ok=True)
    out = os.path.join(RAIZ, "salida", "tutorial_crm.mp4")
    sp.run(["ffmpeg", "-v", "error", "-y", "-i", mudo, "-i", fin, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
            "-ar", "48000", "-t", f"{total:.3f}", "-movflags", "+faststart", out], check=True)
    # hoja: un cuadro cada 5 s con su tiempo
    n_f = int(total // 5) + 1; filas = (n_f + 5) // 6
    vf = ("fps=1/5:start_time=0,scale=384:-1,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:"
          "text='%{pts\\:gmtime\\:0\\:%M\\\\\\:%S}':x=8:y=8:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=4,"
          f"tile=6x{filas}:padding=4:color=white")
    sp.run(["ffmpeg", "-v", "error", "-y", "-i", out, "-vf", vf, "-frames:v", "1", "-q:v", "3", os.path.join(RAIZ, "salida", "hoja.jpg")], check=True)
    guion(fuente, man, offs, total)
    return out, offs, total


def mmss(t):
    return f"{int(t // 60)}:{t % 60:04.1f}"


def guion(fuente, man, offs, total):
    voz = ("provisional: ElevenLabs API, eleven_multilingual_v2 (02 y 12 empalmadas de tomas anteriores; la voz final llega de la web)"
           if fuente == "api" else "ElevenLabs (web), generada por el usuario")
    s = [f"# Tutorial · Bizzgrowth CRM — guion narrado\n\nVoz: {voz}. Video: `salida/tutorial_crm.mp4`.\n\n"
         "Tiempos del video final. «Voz» marca cuándo empieza a hablar en cada escena.\n"]
    durs = [offs[k + 1] - offs[k] for k in range(len(offs) - 1)] + [total - offs[-1]]
    for k, n in enumerate(ORDEN):
        s.append(f"\n## {mmss(offs[k])} – {mmss(offs[k] + durs[k])} · {PANTALLA[n]['titulo']}\n\n"
                 f"**Voz desde {mmss(offs[k] + man[n]['voz0'])}:** {TEXTO[n]}\n\n*En pantalla:* {PANTALLA[n]['pantalla']}\n")
    s.append(f"\nDuración total: {mmss(total)}.\n")
    open(os.path.join(RAIZ, "guion.md"), "w").write("".join(s))


# ---------------------------------------------------------------- 6. verificación
def verificar(fuente, man, offs):
    sys.path.insert(0, os.path.join(V, "escenas"))
    os.environ.setdefault("PYTHONDONTWRITEBYTECODE", "1")
    import importlib; comun = importlib.import_module("comun")
    esperado = []
    for k, n in enumerate(ORDEN):
        pal, _ = comun.toma(n)
        esperado += [[a + offs[k] + man[n]["voz0"], b + offs[k] + man[n]["voz0"], t] for a, b, t in pal]
    fin = os.path.join(AQ, "mezcla", "final.wav"); wj = os.path.join(AQ, "mezcla", "final.w.json")
    sp.run([WHISPER_PY, TRANSCRIBIR, fin, wj], check=True, stdout=sp.DEVNULL)
    oido = palabras_w(wj)
    par, emp = alinear(esperado, oido, dur_archivo(fin))
    dif = [abs(par[i][0] - esperado[i][0]) for i in range(len(esperado)) if emp[i]]
    log(f"  verificación: {sum(emp)}/{len(emp)} palabras reconocidas; desfase mediana {statistics.median(dif):.3f} s, máx {max(dif):.3f} s")


def medir(out):
    v = json.loads(sp.run(["ffprobe", "-v", "error", "-show_streams", "-of", "json", out], capture_output=True, text=True).stdout)["streams"]
    vs = next(s for s in v if s["codec_type"] == "video"); au = next(s for s in v if s["codec_type"] == "audio")
    r = sp.run(["ffmpeg", "-hide_banner", "-nostats", "-i", out, "-map", "0:a", "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    i = r[r.rindex("Integrated loudness"):]
    lufs = float(i.split("I:")[1].split()[0]); tp = float(i.split("Peak:")[1].split()[0])
    log(f"  {vs['width']}x{vs['height']} {vs['r_frame_rate']} {vs['codec_name']} level {vs['level']} "
        f"{vs.get('color_primaries')}/{vs.get('color_transfer')}/{vs.get('color_space')}/{vs.get('color_range')} · "
        f"{au['codec_name']} {int(au.get('bit_rate', 0)) // 1000} kb/s · {lufs} LUFS · pico {tp} dBTP · {dur_archivo(out):.2f} s")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--desde", choices=["api", "web"], required=True)
    ap.add_argument("--solo-tomas", action="store_true")
    ap.add_argument("--sin-verificar", action="store_true")
    o = ap.parse_args()
    log("1. referencia"); preparar_ref()
    log("2. tomas"); preparar_api() if o.desde == "api" else preparar_web()
    if o.solo_tomas:
        return
    open(os.path.join(AQ, "fuente.txt"), "w").write(o.desde + "\n")
    log("3. escenas"); man = escenas()
    log("4. render"); r = renderizar(); log(f"  re-renderizadas: {', '.join(r) or 'ninguna'}")
    log("5. mezcla y unión"); out, offs, total = armar(o.desde, man); medir(out)
    if not o.sin_verificar:
        log("6. verificación"); verificar(o.desde, man, offs)
    log(f"listo: {out} ({mmss(total)})")


if __name__ == "__main__":
    main()

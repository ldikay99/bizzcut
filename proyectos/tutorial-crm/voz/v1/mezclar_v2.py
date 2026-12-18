#!/usr/bin/env python3
"""Video final con la voz definitiva (voz/web/audio_crm.mpeg). No llama a ElevenLabs.

    python3 voz/mezclar.py                # todo: cortar voz → escenas → render de lo que cambió → mezcla → mp4, hoja y guion
    python3 voz/mezclar.py --sin-verificar

1. voz/montar_voz.py: whisper (en caché) → cortes en los silencios entre frases → pausas de PAUSAS → tiempos por escena
2. escenas: se regeneran los HTML (cada t(i) es una palabra de la voz)
3. render: solo las escenas cuyo HTML cambió (hash), una a una bajo el lock de GPU, --workers 1 --audio
4. mezcla: voz continua con limpieza suave (paso alto 70 Hz y de-esser leve; sin compresión, sin EQ, sin reverb) +
   efectos de interfaz a -12 dB; AAC 256k; -16 LUFS integrados y pico real <= -1 dBTP; unión con -c:v copy
5. salida/tutorial_crm.mp4, salida/hoja.jpg (un cuadro cada 5 s), guion.md
6. verificación: whisper sobre la mezcla final y desfase de cada palabra contra lo que esperan las escenas"""
import argparse, glob, hashlib, json, os, re, statistics, subprocess as sp, sys

AQ = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQ)
V = os.path.join(RAIZ, "video")
ESC = os.path.join(V, "salida", "esc")
WHISPER_PY = "/home/dikay/Documentos/bizzcut/motor/.venv/bin/python"
TRANSCRIBIR = "/home/dikay/Documentos/bizzcut/challenge/kit/montaje/transcribir.py"
RENDER = "/home/dikay/Documentos/bizzcut/challenge/kit/herramientas/render.js"
LOCK = "/tmp/bizzcut-rend.lock"
sys.path.insert(0, AQ)
from alinear import alinear  # noqa: E402

PANTALLA = {
    "01_pregunta": ("La pregunta", "Faro CRM ya adaptado, corriendo en localhost: tablero, la asistente Luz, el logo, los colores y la barra de direcciones."),
    "02_hoy": ("Qué vamos a hacer", "Lámina: isotipo real y «Bizzgrowth CRM» → Open source → GitHub → Claude Code."),
    "03_que_es": ("Qué es y para quién", "Capturas reales con datos de demo: canales, tipos de negocio, leads, bandeja de Chatwoot, agenda, etapas y la IA respondiendo."),
    "04_construir": ("Vamos a construirlo", "Cuatro tarjetas: GitHub → clonar → instalar con Claude Code → personalizar."),
    "05_github": ("Paso 1 · GitHub", "Página pública del repo (sin sesión) → botón Code → copiar la dirección HTTPS."),
    "06_clonar": ("Paso 2 · Clonar y abrir en VS Code", "git clone con su salida real en Terminal → cd + code . → VS Code con el repo."),
    "07_instalar": ("Paso 3 · Instalar con Claude Code", "claude en la terminal de VS Code → el pedido → lee el README (requisitos) → el instalador falla por la red de Docker → lo resuelve con --subred → en marcha."),
    "08_panel": ("El panel", "Entrar con el usuario de prueba → leads por canal → columnas por etapa → conversaciones en Chatwoot → agenda del equipo."),
    "09_marca": ("Paso 4 · Personalizar la marca", "Claude Code: el pedido, diff real del logotipo y de la paleta, reconstrucción del panel."),
    "10_agente": ("Paso 4 · El agente de IA", "PATCH y publicación de la IA (versión 2) → Inteligencia artificial › Comportamiento: Luz, el negocio, los servicios y las instrucciones."),
    "11_whatsapp": ("WhatsApp y proveedor de IA", "QR real de Chatwoot/Evolution → teléfono ilustrativo escanea → «¡Conectado!» → líneas reales del .env (DEEPSEEK_API_KEY vacío) → chat ilustrativo y la misma conversación en la bandeja."),
    "12_resultado": ("El resultado", "Antes/después del inicio de sesión, Luz, el tablero de Faro y lo que sigue: modificarlo, agregar funcionalidades, integrar automatizaciones."),
    "13_repo": ("El repositorio", "github.com/Bizzgrowth/bizzgrowth-crm, open source · MIT, «Link en la descripción»."),
    "14_frase": ("Cierre", "Lámina final: «El futuro de los negocios no es tener más herramientas, es construir sistemas que trabajen por ti»."),
}


def log(*a):
    print(*a, flush=True)


def dur_archivo(p):
    return float(sp.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p],
                        capture_output=True, text=True, check=True).stdout)


def escenas():
    sp.run([sys.executable, os.path.join(AQ, "montar_voz.py")], check=True)
    open(os.path.join(AQ, "fuente.txt"), "w").write("final\n")
    tabla = json.load(open(os.path.join(AQ, "escenas_final.json")))
    for n, *_ in tabla:
        sp.run([sys.executable, os.path.join(V, "escenas", n + ".py")], cwd=V, check=True, stdout=sp.DEVNULL)
    return tabla


def renderizar(orden):
    os.makedirs(ESC, exist_ok=True); os.makedirs(os.path.dirname(LOCK), exist_ok=True); hechos = []
    for n in orden:
        h = hashlib.sha1(open(os.path.join(V, n + ".html"), "rb").read()).hexdigest()
        hp, mp4 = os.path.join(ESC, n + ".hash"), os.path.join(ESC, n + ".mp4")
        if os.path.exists(mp4) and os.path.exists(hp) and open(hp).read().strip() == h:
            continue
        log(f"  render {n} …")
        for e in (".mp4", "_con_audio.mp4", "_sfx.wav", ".hash"):
            if os.path.exists(os.path.join(ESC, n + e)):
                os.remove(os.path.join(ESC, n + e))
        with open(os.path.join(ESC, n + ".log"), "w") as lg:
            r = sp.run(["flock", LOCK, "node", RENDER, ".", n + ".html", os.path.join("salida", "esc", n + ".mp4"), "--workers", "1", "--audio"],
                       cwd=V, stdout=lg, stderr=sp.STDOUT)
        if r.returncode:
            sys.exit(f"FALLO el render de {n} (ver video/salida/esc/{n}.log)")
        open(hp, "w").write(h); hechos.append(n)
    return hechos


def mmss(t):
    return f"{int(t // 60)}:{t % 60:04.1f}"


def armar(tabla):
    orden = [r[0] for r in tabla]
    durs = [dur_archivo(os.path.join(ESC, n + ".mp4")) for n in orden]
    offs = [sum(durs[:k]) for k in range(len(orden))]; total = sum(durs)
    for (n, s0, d, *_), o, dd in zip(tabla, offs, durs):
        if abs(o - s0) > 0.02 or abs(dd - d) > 0.02:
            log(f"  aviso: {n} empieza en {o:.3f} (esperado {s0:.3f}) y dura {dd:.3f} (esperado {d:.3f})")
    lst = os.path.join(ESC, "concat.txt")
    open(lst, "w").write("".join(f"file '{n}.mp4'\n" for n in orden))
    mudo = os.path.join(V, "salida", "maestro_mudo.mp4")
    sp.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", mudo], check=True)
    voz = os.path.join(AQ, "mezcla", "voz_continua.wav")
    ins, filt = ["-i", voz], ["[0:a]aresample=48000,highpass=f=70,deesser=i=0.2:m=0.5:f=0.5,pan=stereo|c0=c0|c1=c0[voz]"]
    for k, n in enumerate(orden):
        ins += ["-i", os.path.join(ESC, n + "_sfx.wav")]
        filt.append(f"[{k + 1}:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:{durs[k]:.4f},adelay={int(round(offs[k] * 1000))}:all=1[s{k}]")
    K = len(orden)
    filt.append("".join(f"[s{i}]" for i in range(K)) + f"amix=inputs={K}:normalize=0:dropout_transition=0,volume=-12dB[fx]")
    filt.append(f"[voz][fx]amix=inputs=2:normalize=0,apad,atrim=0:{total:.4f}[pre]")
    pre = os.path.join(AQ, "mezcla", "pre.wav"); fin = os.path.join(AQ, "mezcla", "final.wav")
    sp.run(["ffmpeg", "-v", "error", "-y", *ins, "-filter_complex", ";".join(filt), "-map", "[pre]", "-c:a", "pcm_s24le", pre], check=True)
    r = sp.run(["ffmpeg", "-hide_banner", "-i", pre, "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"],
               capture_output=True, text=True)
    m = json.loads(r.stderr[r.stderr.rindex("{"):r.stderr.rindex("}") + 1])
    af = (f"loudnorm=I=-16:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:"
          f"measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true,"
          f"alimiter=limit=0.84:attack=1:release=40:level=false,aresample=48000")
    sp.run(["ffmpeg", "-v", "error", "-y", "-i", pre, "-af", af, "-c:a", "pcm_s24le", fin], check=True)
    os.makedirs(os.path.join(RAIZ, "salida"), exist_ok=True)
    out = os.path.join(RAIZ, "salida", "tutorial_crm.mp4")
    sp.run(["ffmpeg", "-v", "error", "-y", "-i", mudo, "-i", fin, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k",
            "-ar", "48000", "-t", f"{total:.4f}", "-movflags", "+faststart", out], check=True)
    n_f = int(total // 5) + 1; filas = (n_f + 5) // 6
    vf = ("fps=1/5:start_time=0,scale=384:-1,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:"
          "text='%{pts\\:gmtime\\:0\\:%M\\\\\\:%S}':x=8:y=8:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=4,"
          f"tile=6x{filas}:padding=4:color=white")
    sp.run(["ffmpeg", "-v", "error", "-y", "-i", out, "-vf", vf, "-frames:v", "1", "-q:v", "3", os.path.join(RAIZ, "salida", "hoja.jpg")], check=True)
    guion(tabla, offs, durs, total)
    return out, offs, total


def guion(tabla, offs, durs, total):
    s = ["# Tutorial · Bizzgrowth CRM — guion narrado\n\nVoz: Dayanne (ElevenLabs, generada por el usuario en la web; texto de "
         "`voz/web/texto_usuario.md`). Video: `salida/tutorial_crm.mp4`.\n\nTiempos del video final; el texto es lo que dice la voz en cada escena.\n"]
    W = [[a, b, t.strip()] for sg in json.load(open(os.path.join(AQ, "web", "_audio_crm.w.json"))) for a, b, t, _ in sg["w"]]
    texto = open(os.path.join(AQ, "web", "texto_usuario.md")).read().split()
    # el texto con su puntuación (el del usuario), repartido por escena según la alineación con la transcripción
    par, emp = alinear([[0, 0, w] for w in texto], W, W[-1][1])
    idx_texto = [min(range(len(texto)), key=lambda i: abs(par[i][0] - W[j][0]) + (0 if emp[i] else 9)) for j in range(len(W))]
    for k, (n, s0, d, i0, _) in enumerate(tabla):
        i1 = tabla[k + 1][3] if k + 1 < len(tabla) else len(W)
        a = idx_texto[i0]; b = idx_texto[i1] if i1 < len(W) else len(texto)
        tit, pan = PANTALLA[n]
        s.append(f"\n## {mmss(offs[k])} – {mmss(offs[k] + durs[k])} · {tit}\n\n**Voz:** {' '.join(texto[a:b])}\n\n*En pantalla:* {pan}\n")
    s.append(f"\nDuración total: {mmss(total)}.\n")
    open(os.path.join(RAIZ, "guion.md"), "w").write("".join(s))


def medir(out):
    v = json.loads(sp.run(["ffprobe", "-v", "error", "-show_streams", "-of", "json", out], capture_output=True, text=True).stdout)["streams"]
    vs = next(s for s in v if s["codec_type"] == "video"); au = next(s for s in v if s["codec_type"] == "audio")
    r = sp.run(["ffmpeg", "-hide_banner", "-nostats", "-i", out, "-map", "0:a", "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    i = r[r.rindex("Integrated loudness"):]
    lufs = float(re.search(r"I:\s+(-?[\d.]+)", i).group(1)); tp = float(re.search(r"Peak:\s+(-?[\d.]+)", i).group(1))
    log(f"  {vs['width']}x{vs['height']} {vs['r_frame_rate']} {vs['codec_name']} level {vs['level']} "
        f"{vs.get('color_primaries')}/{vs.get('color_transfer')}/{vs.get('color_space')}/{vs.get('color_range')} · "
        f"{au['codec_name']} {int(au.get('bit_rate', 0)) // 1000} kb/s {au['sample_rate']} Hz · {lufs} LUFS · pico real {tp} dBTP · {dur_archivo(out):.2f} s")


def verificar(tabla, offs):
    esperado = []
    for (n, *_), o in zip(tabla, offs):
        for sg in json.load(open(os.path.join(AQ, "ref", n + ".w.json"))):
            esperado += [[a + o, b + o, t.strip()] for a, b, t, _ in sg["w"]]
    fin = os.path.join(AQ, "mezcla", "final.wav"); wj = os.path.join(AQ, "mezcla", "final.w.json")
    sp.run([WHISPER_PY, TRANSCRIBIR, fin, wj], check=True, stdout=sp.DEVNULL)
    oido = [[a, b, t.strip()] for sg in json.load(open(wj)) for a, b, t, _ in sg["w"]]
    par, emp = alinear(esperado, oido, dur_archivo(fin))
    dif = [abs(par[i][0] - esperado[i][0]) for i in range(len(esperado)) if emp[i]]
    log(f"  verificación: {sum(emp)}/{len(emp)} palabras reconocidas en la mezcla; desfase mediana {statistics.median(dif):.3f} s, "
        f"p95 {sorted(dif)[int(len(dif) * .95)]:.3f} s, máx {max(dif):.3f} s")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sin-verificar", action="store_true")
    o = ap.parse_args()
    log("1-2. voz y escenas"); tabla = escenas()
    log("3. render"); r = renderizar([t[0] for t in tabla]); log(f"  re-renderizadas: {', '.join(r) or 'ninguna'}")
    log("4-5. mezcla, unión, hoja y guion"); out, offs, total = armar(tabla); medir(out)
    if not o.sin_verificar:
        log("6. verificación"); verificar(tabla, offs)
    log(f"listo: {out} ({mmss(total)})")


if __name__ == "__main__":
    main()

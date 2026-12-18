#!/usr/bin/env python3
"""Voz definitiva (voz/web/audio_crm.mpeg, grabada por el usuario en la web de ElevenLabs) → pista continua + escenas.

No acelera ni estira la voz: solo corta en los silencios entre frases, inserta las pausas de PAUSAS (silencio puro) y
recorta pausas internas de más de MAX_PAUSA s. Escribe:
  voz/mezcla/voz_continua.wav          la voz completa, ya con las pausas, en la línea de tiempo del video
  voz/tomas_final/<escena>.w.json      palabras de cada escena (tiempos locales a la escena) + <escena>.json {"fin": [dur]}
  voz/ref/<escena>.w.json              las mismas palabras: los índices t(i) de cada .anim.js cuentan sobre estas
  voz/escenas_final.json               [nombre, inicio, dur, primera palabra global, texto]
Cada escena empieza en un cuadro exacto (30 fps) y dura lo que hay hasta la siguiente."""
import json, os, subprocess as sp, sys
import numpy as np

AQ = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(AQ, "web", "audio_crm.mpeg")
WJ = os.path.join(AQ, "web", "_audio_crm.w.json")
WHISPER_PY = "/home/dikay/Documentos/bizzcut/motor/.venv/bin/python"
TRANSCRIBIR = "/home/dikay/Documentos/bizzcut/challenge/kit/montaje/transcribir.py"
SR, FPS = 44100, 30
MAX_PAUSA, QUEDA = 0.9, 0.6

# escena → índice (en la transcripción completa) de su primera palabra
ESCENAS = [   # v3: un plano continuo por paso; los cortes, solo en cambios de frase
    ("v3_01_github", 0),         # ¿Y si pudieras…? Hoy te voy a mostrar… Este CRM… Vamos a construirlo. Primero, entramos a GitHub…
    ("v3_06_clonar", 104),       # Abrimos la terminal, clonamos… Después abrimos la carpeta en VS Code
    ("v3_07_instalar", 123),     # y ejecutamos Claude Code… errores de instalación.
    ("v3_08_panel", 166),        # Una vez tenemos el sistema funcionando, entramos al panel…
    ("v3_09_personalizar", 193), # Ahora viene lo interesante: vamos a personalizarlo…
    ("v3_10_agente", 218),       # Segundo, configuramos nuestro agente de IA…
    ("v3_11_whatsapp", 240),     # Después conectamos WhatsApp mediante Chatwoot…
    ("v3_12_resultado", 256),    # ¿El resultado?… Y esto es solo el comienzo…
    ("v3_13_repo", 291),         # El repositorio es open source y te dejo el enlace en la descripción.
]
# silencio añadido justo antes de la palabra (para que respire la voz)
PAUSAS = {93: 0.7, 104: 0.5, 240: 1.0}
FIN_EN = 303   # v3: la voz termina antes de «Porque el futuro…» (frase final quitada); None = voz completa
TRAS_ULTIMA = 1.5   # cola desde el final de la última palabra («descripción»)
AL_FINAL = {93, 104}   # estas pausas quedan al final de la escena anterior (las demás, al inicio de la escena)
COLA = 2.2   # lámina final quieta después de la última palabra


def leer(p):
    raw = sp.run(["ffmpeg", "-v", "error", "-i", p, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def rms_min(a, t0, t1):
    h, w = int(SR * 0.005), int(SR * 0.03)
    i0, i1 = max(0, int(t0 * SR)), min(len(a), int(t1 * SR))
    best, bt = None, (t0 + t1) / 2
    for i in range(i0, max(i0 + 1, i1 - w), h):
        r = float(np.sqrt(np.mean(a[i:i + w] ** 2) + 1e-12))
        if best is None or r < best:
            best, bt = r, (i + w / 2) / SR
    return bt, 20 * np.log10(best or 1e-9)


def silencios(a, umbral=-42, minimo=0.12):
    """Tramos [(ini, fin)] por debajo de `umbral` dB (ventanas de 10 ms) de al menos `minimo` s."""
    h = int(SR * 0.01)
    db = 20 * np.log10(np.array([np.sqrt(np.mean(a[i:i + h] ** 2) + 1e-12) for i in range(0, len(a) - h, h)]))
    q, out, i = db < umbral, [], 0
    while i < len(q):
        if q[i]:
            j = i
            while j < len(q) and q[j]:
                j += 1
            if (j - i) / 100 >= minimo:
                out.append((i / 100, j / 100))
            i = j
        else:
            i += 1
    return out


def main():
    if not (os.path.exists(WJ) and os.path.getmtime(WJ) > os.path.getmtime(SRC)):
        sp.run([WHISPER_PY, TRANSCRIBIR, SRC, WJ], check=True)
    W = [[a, b, t.strip()] for sg in json.load(open(WJ)) for a, b, t, _ in sg["w"]]
    a = leer(SRC); total = len(a) / SR
    # 1) puntos de corte en el original: silencio entre la palabra anterior y la primera de cada escena (y de cada pausa)
    puntos = sorted(set([i for _, i in ESCENAS if i] + list(PAUSAS) + ([FIN_EN] if FIN_EN else [])))
    # whisper corre los bordes de palabra: manda el silencio real más cercano (centro a menos de 0,8 s del cambio)
    sil, corte = silencios(a), {}
    for i in puntos:
        m = (W[i - 1][1] + W[i][0]) / 2
        cand = [(abs((s0 + s1) / 2 - m), (s0 + s1) / 2) for s0, s1 in sil if abs((s0 + s1) / 2 - m) < 0.8]
        if cand:
            corte[i] = min(cand)[1]
        else:
            t, db = rms_min(a, W[i - 1][0] + 0.12, W[i][0] + 0.08); corte[i] = t
            print(f"  «{W[i - 1][2]} | {W[i][2]}»: sin pausa real, corte de escena en {t:.2f} s ({db:.0f} dB; la voz sigue de corrido)")
            if i in PAUSAS:
                sys.exit("no se puede insertar una pausa donde no hay silencio")
    if FIN_EN:   # se corta en el silencio antes de la frase quitada; la cola completa TRAS_ULTIMA desde «descripción»
        fin_ori = corte[FIN_EN]
        a = a[:int(fin_ori * SR)]; total = fin_ori
        globals()["COLA"] = max(0.0, TRAS_ULTIMA - (fin_ori - W[FIN_EN - 1][1]))
        W = [[x, min(y, fin_ori - 0.01), w] for x, y, w in W[:FIN_EN]]
    # 2) pausas internas largas (> MAX_PAUSA): se acortan a QUEDA
    quitar = []
    for k in range(len(W) - 1):
        t0, t1 = W[k][1], W[k + 1][0]
        if t1 - t0 > MAX_PAUSA:
            c, _ = rms_min(a, t0 + 0.1, t1 - 0.1); ex = t1 - t0 - QUEDA
            quitar.append((c - ex / 2, c + ex / 2))
    # 3) pista continua: tramos del original + silencios insertados; mapa tiempo original → tiempo del video
    eventos = sorted([(corte[i], "pausa", PAUSAS[i]) for i in PAUSAS] + [(q0, "quitar", q1) for q0, q1 in quitar])
    trozos, mapa, pos, ori = [], [], 0.0, 0.0
    f = int(SR * 0.006)

    def tramo(x0, x1):
        nonlocal pos
        x = a[int(x0 * SR):int(x1 * SR)].copy()
        n = min(f, len(x) // 2)
        if n and x0 > 0:
            x[:n] *= np.linspace(0, 1, n)
        if n and x1 < total:
            x[-n:] *= np.linspace(1, 0, n)
        trozos.append(x); mapa.append((x0, x1, pos)); pos += len(x) / SR

    for t, tipo, v in eventos:
        tramo(ori, t)
        if tipo == "pausa":
            trozos.append(np.zeros(int(v * SR), np.float32)); pos += int(v * SR) / SR; ori = t
        else:
            ori = v
    tramo(ori, total)
    trozos.append(np.zeros(int(COLA * SR), np.float32)); pos += int(COLA * SR) / SR
    voz = np.concatenate(trozos); largo = len(voz) / SR

    def nuevo(t):
        for x0, x1, p in mapa:
            if x0 - 1e-6 <= t <= x1 + 1e-6:
                return p + (t - x0)
        # dentro de un tramo quitado: al inicio del tramo siguiente
        return next(p for x0, x1, p in mapa if x0 >= t)

    Wn = [[nuevo(x), nuevo(y), w] for x, y, w in W]
    # 4) escenas: inicio en el cuadro más cercano al corte (ya movido); la primera en 0, la última hasta el final
    ini = []
    for n, i in ESCENAS:
        if i == 0:
            ini.append(0.0); continue
        # con pausa insertada, la escena arranca con su silencio
        c = nuevo(corte[i])
        if i in PAUSAS:
            c = [p for x0, x1, p in mapa if abs(x0 - corte[i]) < 1e-6][0] - (0 if i in AL_FINAL else PAUSAS[i])
        ini.append(round(c * FPS) / FPS)
    fin_total = int(largo * FPS) / FPS
    ini.append(fin_total)
    os.makedirs(os.path.join(AQ, "tomas_final"), exist_ok=True); os.makedirs(os.path.join(AQ, "ref"), exist_ok=True)
    os.makedirs(os.path.join(AQ, "mezcla"), exist_ok=True)
    tabla = []
    for k, (n, i) in enumerate(ESCENAS):
        s0, s1 = ini[k], ini[k + 1]
        j1 = ESCENAS[k + 1][1] if k + 1 < len(ESCENAS) else len(W)
        ws = [[round(Wn[j][0] - s0, 3), round(Wn[j][1] - s0, 3), Wn[j][2]] for j in range(i, j1)]
        wj = [{"s": ws[0][0], "e": ws[-1][1], "t": " ".join(w[2] for w in ws), "w": [[x, y, " " + t, 1.0] for x, y, t in ws]}]
        for d in ("tomas_final", "ref"):
            json.dump(wj, open(os.path.join(AQ, d, n + ".w.json"), "w"), ensure_ascii=False)
        dur = round((s1 - s0), 4)
        json.dump({"fin": [dur], "inicio": round(s0, 4), "primera": i}, open(os.path.join(AQ, "tomas_final", n + ".json"), "w"))
        tabla.append([n, round(s0, 4), dur, i, " ".join(w[2] for w in ws)])
    json.dump(tabla, open(os.path.join(AQ, "escenas_final.json"), "w"), ensure_ascii=False, indent=1)
    voz = voz[:int(fin_total * SR)]
    sp.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-c:a", "pcm_s24le",
            os.path.join(AQ, "mezcla", "voz_continua.wav")], input=voz.astype(np.float32).tobytes(), check=True)
    for n, s0, dur, i, tx in tabla:
        print(f"  {n:14s} {s0:7.2f}  {dur:6.2f} s  {tx[:70]}")
    print(f"  total {fin_total:.2f} s · pausas internas acortadas: {len(quitar)} · pausas añadidas: {PAUSAS}")


if __name__ == "__main__":
    main()

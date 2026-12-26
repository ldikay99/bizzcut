"""Transcribe el reel ya cortado con tiempos por palabra y deja un BORRADOR de subtítulos en el estilo caso-cliente.

Uso (desde la raíz del repo, con el entorno activado: source .venv/bin/activate):
    python kit/herramientas/transcribir.py proyectos/<reel>/salida/corte.mp4 proyectos/<reel>

Deja en la carpeta del reel:
    palabras.json        cada palabra con su inicio y fin en segundos  [{"p": "Hola", "d": 0.12, "h": 0.40}, ...]
    transcripcion.txt    frases con tiempos, para leer y corregir
    bloques_borrador.js  BLOQUES listos para pegar en capa_subs.html (hay que revisarlos: ver docs/02-subtitulos.md)

IMPORTANTE: transcribe el video YA CORTADO (el que sale de armar.py --solo-corte), no las tomas sueltas:
los tiempos de los subtítulos tienen que ser los del reel final.
"""
import argparse
import json
import pathlib
import re
import subprocess
import sys
import tempfile
import wave

# La consola de Windows no siempre es UTF-8: sin esto, una tilde o una flecha detiene el programa.
for _s in (__import__("sys").stdout, __import__("sys").stderr):
    if hasattr(_s, "reconfigure"):
        _s.reconfigure(encoding="utf-8", errors="replace")


import numpy as np

# palabras que casi nunca son la "clave" de un bloque
VACIAS = set("""a al algo ante bajo con contra de del desde donde durante e el ella ellas ellos en entre era es esa ese eso esta este esto
fue ha han hasta la las le les lo los me mi mis muy nos o para pero por que qué se si sí sin sobre son su sus te tu tú un una uno unos y ya yo
como cómo cuando más menos tan también""".split())


def extraer_audio(video, wav):
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(video), "-map", "0:a:0", "-vn", "-ac", "1", "-ar", "16000",
                    "-c:a", "pcm_s16le", str(wav)], check=True)


def transcribir(wav, modelo, idioma):
    from faster_whisper import WhisperModel
    w = wave.open(str(wav))
    audio = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    m = WhisperModel(modelo, device="cpu", compute_type="int8")
    segs, _ = m.transcribe(audio, language=idioma, word_timestamps=True, beam_size=5)
    frases, palabras = [], []
    for s in segs:
        frases.append((s.start, s.end, s.text.strip()))
        for x in s.words or []:
            palabras.append({"p": x.word.strip(), "d": round(x.start, 2), "h": round(x.end, 2)})
    return frases, palabras


def bloques(palabras, max_pal=4, pausa=0.25):
    """Agrupa en bloques de 1 a 4 palabras, cortando en pausas y signos. Elige como clave la palabra más larga con contenido."""
    grupos, actual = [], []
    for i, w in enumerate(palabras):
        actual.append(w)
        sig = palabras[i + 1] if i + 1 < len(palabras) else None
        fin_frase = re.search(r"[.?!…]$", w["p"])   # las comas no cortan el bloque
        if len(actual) >= max_pal or fin_frase or sig is None or sig["d"] - w["h"] > pausa:
            grupos.append(actual)
            actual = []
    out = []
    for gi, g in enumerate(grupos):
        limpias = [re.sub(r"[^\wáéíóúñü]", "", w["p"].lower()) for w in g]
        candidatas = [i for i, l in enumerate(limpias) if l not in VACIAS] or list(range(len(g)))
        k = max(candidatas, key=lambda i: (len(limpias[i]), i))   # empate: la de más atrás (la clave suele cerrar)
        t0 = g[0]["d"]
        t1 = grupos[gi + 1][0]["d"] if gi + 1 < len(grupos) else g[-1]["h"] + 0.4
        out.append({"t0": round(t0, 2), "t1": round(min(t1, g[-1]["h"] + 1.2), 2),
                    "relleno": [(w["p"], w["d"]) for w in g[:k]], "clave": (g[k]["p"], g[k]["d"]),
                    "remate": [(w["p"], w["d"]) for w in g[k + 1:]]})
    return out


def limpia(w):
    """Sin puntos, comas ni puntos suspensivos al final (el estilo no los muestra); ¿? ¡! se quedan."""
    return re.sub(r"[.,;:…]+$", "", w)


def a_js(bs):
    q = lambda s: json.dumps(s, ensure_ascii=False)
    lineas = ["// BORRADOR generado por transcribir.py: revisa palabras, claves, cortes e invitados antes de renderizar.",
              "const BLOQUES = ["]
    for b in bs:
        partes = []
        if b["relleno"]:
            partes.append('R("relleno", [' + ", ".join(f"[{q(limpia(w))}, {t}]" for w, t in b["relleno"]) + "])")
        partes.append(f'R("clave", [[{q(limpia(b["clave"][0]))}, {b["clave"][1]}]])')
        if b["remate"]:
            partes.append('R("remate", [' + ", ".join(f"[{q(limpia(w))}, {t}]" for w, t in b["remate"]) + "])")
        lineas.append(f'  B({b["t0"]:.2f}, {b["t1"]:.2f}, [{", ".join(partes)}]),')
    lineas.append("];")
    return "\n".join(lineas) + "\n"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("video")
    ap.add_argument("carpeta", help="carpeta del reel (proyectos/<reel>)")
    ap.add_argument("--modelo", default="large-v3-turbo", help="modelo de Whisper: large-v3-turbo (por defecto: rápido y preciso), medium, small (más rápido), large-v3 (el más lento)")
    ap.add_argument("--idioma", default="es")
    a = ap.parse_args()
    dest = pathlib.Path(a.carpeta)
    dest.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        wav = pathlib.Path(tmp) / "audio.wav"
        extraer_audio(a.video, wav)
        print(f"Transcribiendo con Whisper {a.modelo} (la primera vez descarga el modelo)…", file=sys.stderr)
        frases, palabras = transcribir(wav, a.modelo, a.idioma)
    (dest / "palabras.json").write_text(json.dumps(palabras, ensure_ascii=False, indent=0), encoding="utf-8")
    (dest / "transcripcion.txt").write_text("\n".join(f"[{d:6.2f} - {h:6.2f}] {t}" for d, h, t in frases) + "\n", encoding="utf-8")
    (dest / "bloques_borrador.js").write_text(a_js(bloques(palabras)), encoding="utf-8")
    print(f"{len(palabras)} palabras → {dest}/palabras.json, transcripcion.txt, bloques_borrador.js")
    comparar_con_esperado(pathlib.Path(a.video), palabras)


def comparar_con_esperado(video, palabras):
    """Si el video es un corte de armar.py, compara lo que se oye con las frases elegidas: palabras comidas o colados."""
    esp = video.with_name("corte_esperado.json")
    if not esp.exists():
        return
    import difflib
    n = lambda t: re.sub(r"[^\wáéíóúñü ]", " ", t.lower()).split()
    piezas = json.loads(esp.read_text(encoding="utf-8"))
    esperado = [w for p in piezas for w in n(p["texto"])]
    oido = [(w2, x["d"]) for x in palabras for w2 in n(x["p"])]
    sm = difflib.SequenceMatcher(None, esperado, [w for w, _ in oido], autojunk=False)
    problemas = []
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == "equal":
            continue
        t = oido[j1][1] if j1 < len(oido) else (oido[-1][1] if oido else 0)
        problemas.append(f"  {t:6.2f} s  se esperaba «{' '.join(esperado[i1:i2]) or '—'}» y se oye «{' '.join(w for w, _ in oido[j1:j2]) or '—'}»")
    if problemas:
        print(f"\n⚠ El corte no suena exactamente como las frases elegidas ({len(problemas)} diferencias). Revisa con el oído o "
              "ajusta 'aire_antes' / 'aire_despues' / los ids. Algunas son solo errores de transcripción:\n" + "\n".join(problemas))
    else:
        print("✓ El corte dice exactamente las frases elegidas: ninguna palabra comida ni colada.")


if __name__ == "__main__":
    main()

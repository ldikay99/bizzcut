#!/usr/bin/env python3
"""Construye el banco de sonidos BizzCut a partir de recetas.py (grabaciones CC0 + síntesis propia).

Uso:  python scripts/construir.py            (todo)
      python scripts/construir.py camara/    (solo lo que empiece así; el catálogo se rehace completo)
Escribe los WAV (48 kHz, 24 bits, estéreo), catalogo.json y CREDITOS.json. Es reproducible: mismas recetas, mismos archivos.
"""
import json, os, sys, time
import numpy as np
import motor
from motor import *
import sintesis as S

FUENTES = json.load(open(os.path.join(RAIZ, "fuentes", "FUENTES.json"), encoding="utf-8"))
FUENTES["vsco2"] = {"titulo": "VSCO 2: Community Edition (instrumentos de orquesta muestreados)", "autor": "Versilian Studios — Sam Gossner y colaboradores",
                    "url": "https://github.com/sgossner/VSCO-2-CE", "licencia": "CC0 1.0 (dominio público)",
                    "licencia_en_la_pagina": "archivo LICENSE del repositorio: CC0 1.0 Universal", "comprobado": "2026-12-15"}
P_ORIGENES = os.path.join(RAIZ, "fuentes", "origenes.json")
ORIGENES = json.load(open(P_ORIGENES, encoding="utf-8")) if os.path.exists(P_ORIGENES) else {}
_cache = {}


def fuente(num):
    num = f"{int(num):04d}"
    if num not in _cache:
        if len(_cache) > 6: _cache.pop(next(iter(_cache)))
        _cache[num] = cargar_fuente(os.path.join(RAIZ, "fuentes", "bsb", num + ".wav"))
    return _cache[num][0]


def tramo_malo(num, a, b):
    """True si en [a, b) de la fuente hay un recorte digital largo que no se pudo reparar."""
    fuente(num); return any(x < b and z > a for x, z in _cache[f"{int(num):04d}"][1])


def saturada(y):
    """True si la grabación trae topes planos (recorte digital) en su parte más fuerte."""
    a = np.abs(y).max(1); pk = a.max()
    if pk < 0.98: return False
    arriba = a >= pk * 0.999
    return int((arriba[1:] & arriba[:-1]).sum()) >= 3


def medidas_eventos(y, evs, num=None):
    e5 = env_rms(y, 5.0); pk = e5.max(); out = []
    for k, (a, b) in enumerate(evs):
        s = y[a:b]; m = s.mean(1); Sp = np.abs(np.fft.rfft(m * np.hanning(len(m)))) ** 2; f = np.fft.rfftfreq(len(m), 1 / SR)
        antes = a - evs[k - 1][1] if k else a; despues = (evs[k + 1][0] - b) if k + 1 < len(evs) else len(y) - b
        out.append(dict(k=k, a=a, b=b, ms=(b - a) / SR * 1000, nivel=float(db(e5[a:b].max() / pk)),
                        brillo=float((Sp * f).sum() / (Sp.sum() + 1e-20)), antes=antes / SR * 1000, despues=despues / SR * 1000,
                        fin=float(db(e5[max(a, b - int(0.012 * SR)):b].mean() / e5[a:b].max())),
                        sat=tramo_malo(num, a, b) if num is not None else False))
    return out


def elegir_sueltos(num, n, dur=(40, 400), nivel=(-14, 0), brillo=(0, 30000), aislado_ms=25, umbral=-34.0, silencio=90.0, salto=0, despues_ms=20, fin_db=-38.0):
    """Elige n golpes sueltos, limpios y distintos entre sí, repartidos a lo largo de la grabación."""
    y = fuente(num); evs = eventos(y, umbral, silencio); m = medidas_eventos(y, evs, num)
    if os.environ.get("VER"): print("   ", num, " ".join(f"{x['ms']:.0f}ms/{x['nivel']:.0f}dB/{x['brillo']/1000:.1f}k/{x['antes']:.0f}-{x['despues']:.0f}{'S' if x['sat'] else ''}" for x in m[:40]))
    ok = [x for x in m if dur[0] <= x["ms"] <= dur[1] and nivel[0] <= x["nivel"] <= nivel[1] and brillo[0] <= x["brillo"] <= brillo[1]
          and x["antes"] >= aislado_ms and x["despues"] >= despues_ms and x["fin"] <= fin_db and not x["sat"]]
    if not ok: raise RuntimeError(f"ningún golpe cumple (pedía {n})")
    if len(ok) < n: print(f"    aviso: en {num} solo {len(ok)} golpes cumplen (pedía {n})"); n = len(ok); salto = 0
    idx = np.round(np.linspace(0, len(ok) - 1, n + 2 * salto)).astype(int)[salto:salto + n] if salto else np.round(np.linspace(0, len(ok) - 1, n)).astype(int)
    return [(ok[i]["a"], ok[i]["b"]) for i in idx]


def elegir_tramos(num, n, dur, umbral=-34.0, silencio=45.0, margen=(0.8, 1.3), min_golpes=3):
    """Elige n tramos seguidos de duración parecida a `dur` (s) que empiecen y terminen en un silencio: ráfagas reales."""
    y = fuente(num); evs = eventos(y, umbral, silencio, cola_max_s=0.4); cand = []
    for i in range(len(evs)):
        a = evs[i][0]
        if i and a - evs[i - 1][1] < 0.03 * SR: continue
        for j in range(i, len(evs)):
            b = evs[j][1]; d = (b - a) / SR
            if d > dur * margen[1]: break
            sig = evs[j + 1][0] - b if j + 1 < len(evs) else SR
            if d >= dur * margen[0] and sig >= 0.05 * SR and (j - i + 1) >= min_golpes and not tramo_malo(num, a, b):
                act = sum(e[1] - e[0] for e in evs[i:j + 1]) / (b - a)
                cand.append((abs(d - dur) / dur - 0.3 * act, a, b)); break
    cand.sort(); out = []
    for _, a, b in cand:
        if all(b <= x or a >= z for x, z in out): out.append((a, b))
        if len(out) == n: break
    if len(out) < n: raise RuntimeError(f"solo {len(out)} tramos de ~{dur} s (pedía {n})")
    return sorted(out)


def procesar(y, o):
    """Cadena para grabaciones: limpia, recorta, da forma y nivela."""
    y = estereo(y).copy()
    if o.get("mono"): y = estereo(y.mean(1))
    y = hp(y, o.get("hp", 70))
    if o.get("limpiar"): y = limpiar(y, fuerza=o["limpiar"])
    if o.get("lp"): y = lp(y, o["lp"])
    if o.get("tono"): y = tono(y, o["tono"])
    if o.get("invertir"): y = y[::-1].copy()
    y = recortar(y, o.get("umbral_ini", -38.0), o.get("pre_ms", 1.5), o.get("cola_db", -55.0), 20.0, o.get("max_s"), o.get("sale_ms"), o.get("entra_ms"))
    if o.get("transitorio"): y = transitorio(y, o["transitorio"])
    if o.get("brillo_db"): y = estante(y, 5000, o["brillo_db"])
    if o.get("grave_db"): y = estante(y, 180, o["grave_db"], alto=False)
    return y


def generar(item, o):
    """item → (audio, origen, fuentes usadas)."""
    tipo = item[0]
    if tipo == "sint":
        _, fn, kw = item
        y = fn(**kw) if callable(fn) else getattr(S, fn)(**kw)
        y = recortar(estereo(y), -40.0, 1.0, o.get("cola_db", -60.0), 15.0, o.get("max_s"), o.get("sale_ms"), o.get("entra_ms", 1.0))
        return y, "síntesis propia", []
    if tipo == "seg":
        _, num, a, b, kw = item
        if tramo_malo(num, a, b): raise RuntimeError(f"la fuente {num} está saturada en ese tramo (recorte largo, no reparable)")
        return procesar(fuente(num)[a:b], {**o, **kw}), "grabación CC0 editada", [f"{int(num):04d}"]
    if tipo == "mezcla":
        _, fn, kw, nums = item
        y = fn(**{k: v for k, v in kw.items() if not k.startswith("_")})
        y = recortar(estereo(y), o.get("umbral_ini", -48.0), 1.5, o.get("cola_db", -58.0), 20.0, o.get("max_s"), o.get("sale_ms"))
        if "umbral_ini" in o:
            k = min(len(y), int(o.get("entra_ms", 4.0) * SR / 1000)); y[:k] *= np.linspace(0, 1, k)[:, None]
        return y, kw.get("_origen", "grabaciones CC0 mezcladas"), [x if isinstance(x, str) else f"{int(x):04d}" for x in nums]
    raise ValueError(tipo)


def expandir(r):
    """Convierte las piezas de una receta en items concretos (resuelve las elecciones automáticas)."""
    items = []
    for p in r["piezas"]:
        t = p[0]
        if t == "ev":
            _, num, idx, kw = p; y = fuente(num); evs = eventos(y, kw.pop("umbral", -34.0), kw.pop("silencio", 90.0))
            for i in (idx if isinstance(idx, (list, tuple)) else [idx]):
                a, b = evs[i]; items.append(("seg", num, a, b, dict(kw)))
        elif t == "todo":
            _, num, kw = p; items.append(("seg", num, 0, len(fuente(num)), dict(kw)))
        elif t == "tiempo":
            _, num, t0, t1, kw = p; items.append(("seg", num, int(t0 * SR), int(t1 * SR), dict(kw)))
        elif t == "auto":
            _, num, n, kw = p; kw = dict(kw); sel = {k: kw.pop(k) for k in ("dur", "nivel", "brillo", "aislado_ms", "umbral", "silencio", "salto", "despues_ms", "fin_db") if k in kw}
            try:
                for a, b in elegir_sueltos(num, n, **sel): items.append(("seg", num, a, b, kw))
            except RuntimeError as e: print(f"    aviso: {num}: {e}")
        elif t == "tramo":
            _, num, n, dur, kw = p; kw = dict(kw); sel = {k: kw.pop(k) for k in ("umbral", "silencio", "margen", "min_golpes") if k in kw}
            for a, b in elegir_tramos(num, n, dur, **sel): items.append(("seg", num, a, b, kw))
        else: items.append(p)
    return items


def main():
    sys.modules.setdefault("construir", sys.modules["__main__"])
    from recetas import RECETAS
    filtro = [a for a in sys.argv[1:] if not a.startswith("-")]
    catalogo = []; usados = {}; t0 = time.time(); fallos = []
    for ri, r in enumerate(RECETAS):
        base = r["nombre"]; hacer = not filtro or any(base.startswith(f) for f in filtro)
        o = r.get("opc", {})
        try: items = expandir(r) if hacer else None
        except Exception as e: fallos.append(f"{base}: {e}"); print(f"  ✗ {base}: {e}"); continue
        k = 0
        while True:
            k += 1
            rel = f"{base}_{k}.wav" if r.get("numerar", True) else f"{base}.wav"
            if hacer:
                if k > len(items): break
                try:
                    y, origen, nums = generar(items[k - 1], o)
                    y = nivelar(y, r["nivel"], o.get("techo", -1.5)); guardar(rel, y)
                    meta = {"origen": origen, "fuentes": nums, "corte_db": motor.ULTIMO_CORTE, "recortado": bool(o.get("max_s") or o.get("corte_adrede") or (items[k - 1][0] == "seg" and items[k - 1][4].get("max_s")))}
                    ORIGENES[rel] = meta
                except Exception as e: fallos.append(f"{rel}: {e}"); print(f"  ✗ {rel}: {e}"); continue
            p = os.path.join(RAIZ, rel)
            if not os.path.exists(p) or rel not in ORIGENES: break
            meta = ORIGENES[rel]
            m = medir(cargar(p))
            for nmr in meta["fuentes"]: usados.setdefault(nmr, []).append(rel)
            catalogo.append({"archivo": rel, "clave": "banco:" + base, "categoria": base.split("/")[0], "uso": r["uso"],
                             "ancla": r.get("ancla", "inicio"), "etiquetas": r["etiquetas"], "origen": meta["origen"],
                             "fuentes": [FUENTES[x]["url"] for x in meta["fuentes"]], **m, "corte_db": meta.get("corte_db"), "cola_recortada": meta.get("recortado", False)})
            if not r.get("numerar", True): break
        if hacer: print(f"[{ri + 1}/{len(RECETAS)}] {base}: {k - 1} archivos · {time.time() - t0:.0f} s", flush=True)
    if not filtro:
        # lo que quedó en disco de recetas anteriores y ya no sale de ninguna se va a la papelera (nunca se borra)
        hechos = {c["archivo"] for c in catalogo}; pap = "/tmp/bizzcut-papelera/sonidos"; os.makedirs(pap, exist_ok=True)
        for d in sorted(os.listdir(RAIZ)):
            if d in ("fuentes", "muestras", "musica", "scripts", "hojas", "entorno") or not os.path.isdir(os.path.join(RAIZ, d)): continue
            for f in sorted(os.listdir(os.path.join(RAIZ, d))):
                if f.endswith(".wav") and f"{d}/{f}" not in hechos:
                    os.replace(os.path.join(RAIZ, d, f), os.path.join(pap, f"{d}__{f}")); ORIGENES.pop(f"{d}/{f}", None); print(f"  a la papelera: {d}/{f}")
    json.dump(ORIGENES, open(P_ORIGENES, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    catalogo.sort(key=lambda c: c["archivo"])
    cats = {}
    for c in catalogo: cats[c["categoria"]] = cats.get(c["categoria"], 0) + 1
    json.dump({"banco": "BizzCut Sonidos", "version": VERSION, "formato": "WAV 48 kHz · 24 bits · estéreo", "total": len(catalogo),
               "categorias": cats, "campos": CAMPOS, "sonidos": catalogo},
              open(os.path.join(RAIZ, "catalogo.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    cred = {"nota": "Grabaciones de dominio público (CC0 1.0) usadas como materia prima. La licencia se comprobó en la página de cada sonido. "
                    "CC0 no exige atribución; se agradece igual a su autor.",
            "fuentes": [{**{k: v for k, v in FUENTES[n].items() if k != "archivo"}, "usado_en": sorted(usados[n])} for n in sorted(usados)]}
    json.dump(cred, open(os.path.join(RAIZ, "CREDITOS.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"\n{len(catalogo)} sonidos en {len(cats)} categorías: " + ", ".join(f"{k} {v}" for k, v in sorted(cats.items())))
    if fallos: print(f"{len(fallos)} FALLOS:\n  " + "\n  ".join(fallos)); sys.exit(1)


VERSION = "1.0"
CAMPOS = {
    "archivo": "ruta dentro de kit/sonidos", "clave": "cómo pedirlo en sonido.py (turna las variaciones)",
    "uso": "para qué sirve", "ancla": "inicio = el ataque va en el fotograma · pico = el punto más fuerte va en el fotograma (whooshes, subidas) · cero = el archivo empieza en el fotograma (ráfagas)",
    "duracion": "segundos", "ataque_ms": "dónde arranca el sonido (primer 30 % del pico)", "pico_ms": "dónde está su parte más fuerte (RMS de 50 ms)",
    "pico_dbtp": "pico real", "rms_db": "RMS de todo el archivo", "rms50_max_db": "RMS de 50 ms más alto (lo que iguala cada categoría)",
    "lufs": "sonoridad integrada (los muy cortos se miden rellenos con silencio)", "brillo_hz": "centro de gravedad del espectro",
    "graves_pct": "energía bajo 200 Hz", "caida30_ms": "cuánto tarda en caer 30 dB desde el pico", "correlacion": "1 = centrado, cerca de 0 = ancho",
    "corte_db": "nivel al que se cortó la cola, respecto al pico (más bajo = cola más completa)", "cola_recortada": "true si la cola se acortó a propósito con fundido",
    "origen": "síntesis propia o grabación CC0", "fuentes": "páginas de las grabaciones CC0 usadas",
}

if __name__ == "__main__":
    main()

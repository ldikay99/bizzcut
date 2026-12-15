#!/usr/bin/env python3
"""Baja grabaciones CC0 de BigSoundBank (Joseph Sardin) y anota su ficha.

Cada sonido tiene su página; solo se acepta si la página dice, literal,
"License CC0 (public domain)". La ficha (título, autor, URL, licencia, descripción,
fecha de comprobación) queda en fuentes/FUENTES.json y el WAV original en fuentes/bsb/.

Uso: python scripts/bajar_cc0.py 0307 0308 ...      (números de sonido)
     python scripts/bajar_cc0.py --buscar "paper"   (lista páginas candidatas)
"""
import html, json, os, re, sys, time, urllib.parse, urllib.request, datetime

AQUI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEST = os.path.join(AQUI, "fuentes", "bsb"); FICHAS = os.path.join(AQUI, "fuentes", "FUENTES.json")
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"
BASE = "https://bigsoundbank.com"
MAX_MB = 40


def get(u, binario=False):
    r = urllib.request.Request(u, headers={"User-Agent": UA})
    d = urllib.request.urlopen(r, timeout=60).read()
    return d if binario else d.decode("utf-8", "ignore")


def texto(h):
    t = re.sub(r"<script.*?</script>|<style.*?</style>", "", h, flags=re.S)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", t)))


def buscar(q):
    h = get(BASE + "/search?q=" + urllib.parse.quote(q))
    return sorted(set(re.findall(r"href=['\"](/[^'\"]*-s\d{3,5}\.html)['\"]", h)))


def bajar(num, fichas):
    num = f"{int(num):04d}"
    wav = os.path.join(DEST, num + ".wav")
    if num in fichas and os.path.exists(wav): return "ya"
    # la página se encuentra por su número: /x-sNNNN.html redirige a la buena
    h = get(f"{BASE}/x-s{num}.html")
    t = texto(h)
    if "License CC0 (public domain)" not in t: return "SIN CC0: no se baja"
    titulo = re.search(r"<title>(.*?)</title>", h, re.S).group(1).split("—")[0].strip()
    can = re.search(r"rel=['\"]canonical['\"] href=['\"]([^'\"]+)", h)
    url = can.group(1) if can else f"{BASE}/x-s{num}.html"
    m = re.search(r"Make a donation (.*?) Listen 0:00", t.split("License CC0 (public domain)", 1)[1])
    desc = m.group(1).strip() if m else ""
    mb = re.search(r"WAV \(([\d.,]+) (KB|MB)\)", t)
    peso = float(mb.group(1).replace(",", "")) / (1024 if mb.group(2) == "KB" else 1) if mb else 0
    if peso > MAX_MB: return f"muy largo ({peso:.0f} MB): no se baja"
    d = None
    for carpeta in ("bwf-en", "bwf-fr", "wav"):
        try: d = get(f"{BASE}/UPLOAD/{carpeta}/{num}.wav", True)
        except Exception: d = None
        if d and d[:4] == b"RIFF": break
    if not d or d[:4] != b"RIFF": return "sin WAV"
    open(wav, "wb").write(d)
    fichas[num] = {"titulo": html.unescape(titulo), "autor": "Joseph SARDIN - BigSoundBank.com", "url": url,
                   "licencia": "CC0 1.0 (dominio público)", "licencia_en_la_pagina": "License CC0 (public domain): Free and royalty-free",
                   "descripcion": desc[:300], "comprobado": datetime.date.today().isoformat(), "archivo": f"fuentes/bsb/{num}.wav"}
    return f"ok {peso:.1f} MB · {titulo}"


if __name__ == "__main__":
    os.makedirs(DEST, exist_ok=True)
    if sys.argv[1] == "--buscar":
        for q in sys.argv[2:]: print("##", q); print("  " + " ".join(x[1:-5] for x in buscar(q))); time.sleep(0.7)
        sys.exit()
    fichas = json.load(open(FICHAS, encoding="utf-8")) if os.path.exists(FICHAS) else {}
    nums = sys.argv[1:]
    for i, n in enumerate(nums):
        try: r = bajar(n, fichas)
        except Exception as e: r = f"ERROR {e}"
        print(f"[{i + 1}/{len(nums)}] {int(n):04d} {r}", flush=True)
        if r != "ya":
            json.dump(fichas, open(FICHAS, "w", encoding="utf-8"), ensure_ascii=False, indent=1); time.sleep(0.6)

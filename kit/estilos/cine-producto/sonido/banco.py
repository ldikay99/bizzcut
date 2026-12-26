"""Prepara, una sola vez, los sonidos que usa el estilo. Lo llama «cine.mjs instala sonido».
  python banco.py <carpeta destino>
Los WAV del banco no están en el repo. Aquí se copian sus programas a una carpeta aparte (así el repo no cambia), se bajan las
grabaciones CC0 que hacen falta y se construyen. Se puede cortar y repetir: lo que ya está no se vuelve a bajar."""
import json, os, re, shutil, subprocess, sys
sys.stdout.reconfigure(encoding="utf-8")
AQUI = os.path.dirname(os.path.abspath(__file__)); RAIZ = AQUI
while not os.path.exists(os.path.join(RAIZ, "kit", "herramientas", "render.js")) and os.path.dirname(RAIZ) != RAIZ: RAIZ = os.path.dirname(RAIZ)
KIT = os.path.join(RAIZ, "kit", "sonidos"); DEST = os.path.abspath(sys.argv[1])
os.makedirs(os.path.join(DEST, "fuentes"), exist_ok=True); shutil.copytree(os.path.join(KIT, "scripts"), os.path.join(DEST, "scripts"), dirs_exist_ok=True)
for f in ("catalogo.json", "CREDITOS.json", "fuentes/origenes.json", "LICENCIA.md"):
    if not os.path.exists(os.path.join(DEST, f)): shutil.copy(os.path.join(KIT, f), os.path.join(DEST, f))
R = json.load(open(os.path.join(AQUI, "recetas.json"), encoding="utf-8")); usa = set()
for l in [*R["sucesos"].values(), *R["materiales"].values()]: usa |= {c["s"] for c in l if not c["s"].startswith("sin/")}
usa |= set(sys.argv[2:]); cat = json.load(open(os.path.join(KIT, "catalogo.json"), encoding="utf-8"))["sonidos"]; clave = lambda a: re.sub(r"(_\d+)?\.wav$", "", a); nums = set(); hay = {clave(c["archivo"]) for c in cat}
if usa-hay: raise SystemExit(f"recetas.json pide sonidos que el banco no tiene: {', '.join(sorted(usa-hay))}")
for c in cat:
    if clave(c["archivo"]).startswith(tuple(usa)): nums |= set(re.findall(r"s(\d{4})\.html", json.dumps(c.get("fuentes", []))))
print(f"{len(usa)} sonidos, a partir de {len(nums)} grabaciones de dominio público (CC0)", flush=True)
def corre(*a, calla=False):
    arranca = "import sys, runpy; sys.path[:0] = [sys.argv[1], 'scripts']; import sin_wmi; sys.argv = sys.argv[2:]; runpy.run_path(sys.argv[0], run_name='__main__')"
    r = subprocess.run([sys.executable, "-c", arranca, AQUI, *a], cwd=DEST, stdout=subprocess.PIPE if calla else None, stderr=subprocess.STDOUT if calla else None, env={**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUTF8": "1", "OPENBLAS_NUM_THREADS": "1"}); return r.returncode, (r.stdout or b"").decode("utf-8", "replace")
tiene = lambda n: os.path.exists(os.path.join(DEST, "fuentes", "bsb", n+".wav"))
print("Construyendo los sonidos (unos minutos)…" if all(map(tiene, nums)) else "Bajando…", flush=True)
for vuelta in range(4):       # el catálogo no nombra todas las grabaciones de cada mezcla: si al construir falta una, se baja y se repite
    corre("scripts/bajar_cc0.py", *sorted(n for n in nums if not tiene(n))) if not all(map(tiene, nums)) else None; faltan = [n for n in sorted(nums) if not tiene(n)]
    if faltan: raise SystemExit(f"No se pudieron bajar {len(faltan)}: {', '.join(faltan)}. Repite la orden: sigue donde quedó.")
    cod, txt = corre("scripts/construir.py", *sorted(usa), calla=True); otras = {n for n in re.findall(r"bsb\W+(\d{4})\.wav", txt) if not tiene(n)}
    if not otras: break
    nums |= otras; print(f"Faltaban {len(otras)} grabaciones más", flush=True)
if cod: print(txt[-1500:])
mal = [u for u in usa if not any(os.path.exists(os.path.join(DEST, c["archivo"])) for c in cat if clave(c["archivo"]) == u)]
if mal: raise SystemExit("No se construyeron: "+", ".join(mal))
print("✓ Banco de sonidos listo en", DEST)

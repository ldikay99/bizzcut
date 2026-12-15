# T01 · «¿Y si editar tus videos fuera tan fácil como pedirlo? Cortar tus tomas, ponerle subtítulos, crear imágenes para Instagram
# o una promo animada de tu producto, todo hablando con Claude.»
# Real: tomas del Día 3, reel de cliente con subtítulos (v6), imágenes de IG aprobadas y la promo de BizzSound.
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import *  # noqa: F403

R = 1.25
def L(v): return f"{v / R:.3f}px"
seg = "".join(f'<i class="hk-sg{" hk-x" if k in (2, 5, 8) else ""}" id="sg{k}" style="flex:{f}"></i>' for k, f in enumerate([3, 2, 2, 4, 3, 1, 3, 2, 1, 3]))
TAR = (f'<div class="hk-card" id="cA" style="left:60px;top:200px;width:420px"><img class="hk-toma" src="assets/img/toma1.jpg"/>'
       f'<div class="hk-tl">{seg}</div><div class="hk-meta"><span>5 tomas · 54:54</span><b id="cAm">→ 17:31</b></div></div>'
       f'<div class="hk-lab" id="lA" style="left:60px;top:600px;width:420px">Cortar tus tomas</div>'
       f'<div class="hk-card hk-tel" id="cB" style="left:{L(640)};top:{L(250)};width:{L(324)};height:{L(576)}"><img src="assets/clips/poster_gyg.jpg"/><img class="hk-fin" id="fB" src="assets/clips/fin_01_gancho_0.jpg"/></div>'
       f'<div class="hk-lab" id="lB" style="left:{L(640)};top:{L(250 + 576 + 18)};width:{L(324)}">Subtítulos</div>'
       f'<div id="cC" style="position:absolute;left:830px;top:200px;width:340px;height:420px">'
       + "".join(f'<img class="hk-ig" id="ig{k}" src="assets/img/ig{k + 1}.jpg" style="left:{40 + 70 * k}px;transform:rotate({(k - 1) * 8}deg)"/>' for k in range(3)) +
       '</div><div class="hk-lab" id="lC" style="left:830px;top:600px;width:340px">Imágenes para Instagram</div>'
       f'<div class="hk-card hk-tel" id="cD" style="left:{L(1520)};top:{L(250)};width:{L(324)};height:{L(576)}"><img src="assets/clips/poster_promo_h.jpg"/><img class="hk-fin" id="fD" src="assets/clips/fin_01_gancho_1.jpg"/></div>'
       f'<div class="hk-lab" id="lD" style="left:{L(1520)};top:{L(250 + 576 + 18)};width:{L(324)}">Promo animada</div>')
HOME = (f'{saludo("greet")}'
        f'{composer("hc", "Describe una tarea o pide algo…", "Edita mi clase, ponle subtítulos y hazme una promo", carpeta="bizzcut").replace("ca-comp", "ca-comp home", 1)}')
APP = claude_app("ca", HOME, nav="Code", titulo="")
cuerpo = escena("s", 0, 0, pantalla("cam",
    f'{menubar("mb2", "Claude", ["Archivo", "Edición", "Visualización", "Ventana", "Ayuda"], fecha=FECHA, hora=HORA)}'
    f'{APP}<div id="velo"></div><div id="tarj" class="capa50">{TAR}</div>'))
CSS = """
.capa50 { position: absolute; inset: 0; z-index: 50; pointer-events: none; }
#velo { position: absolute; inset: 0; background: rgba(246,243,236,.82); backdrop-filter: blur(6px); z-index: 45; opacity: 0; }
.hk-card { position: absolute; background: #fff; border-radius: 18px; box-shadow: 0 24px 50px -12px rgba(60,40,20,.35), 0 0 0 1px rgba(0,0,0,.05); overflow: hidden; opacity: 0; }
.hk-card img { display: block; width: 100%; height: 100%; object-fit: cover; }
.hk-card .hk-toma { height: 236px; }
.hk-tel { border-radius: 18px; }
.hk-card .hk-fin { position: absolute; inset: 0; opacity: 0; }
.hk-tl { display: flex; gap: 3px; height: 34px; margin: 14px 14px 0; }
.hk-sg { display: block; border-radius: 5px; background: #d97757; opacity: .85; }
.hk-sg.hk-x { background: #e5484d; }
.hk-meta { display: flex; justify-content: space-between; padding: 10px 16px 14px; font: 600 15px var(--ui); color: #6b6a64; }
.hk-meta b { color: #23784a; opacity: 0; }
.hk-ig { position: absolute; top: 20px; width: 200px; height: 356px; object-fit: cover; border-radius: 16px; box-shadow: 0 20px 40px -10px rgba(60,40,20,.4); opacity: 0; }
.hk-lab { position: absolute; text-align: center; font: 700 22px var(--ui); color: #1f1e1d; opacity: 0; }
"""
escribir_escena("01_gancho", cuerpo, CSS)
overlays("01_gancho", [
    {"clip": "/home/dikay/Documentos/bizzcut/proyectos/gyg/salida/v6.mp4", "ss": 2.0, "t0": round(wpy("01_gancho", "subtitulos") + 0.4, 3), "t1": round(wpy("01_gancho", "todo") - 0.1, 3), "x": 640, "y": 250, "w": 324, "h": 576, "r": 22},
    {"clip": "/home/dikay/Documentos/bizzcut/proyectos/promo-sonido-a/salida/promo_sonido_mudo.mp4", "ss": 20.9, "t0": round(wpy("01_gancho", "promo") + 0.4, 3), "t1": round(wpy("01_gancho", "todo") - 0.1, 3), "x": 1520, "y": 250, "w": 324, "h": 576, "r": 22}])

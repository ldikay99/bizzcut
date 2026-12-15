# T09 · «Así de fácil es editar con BizzCut: tus tomas, tus ideas y Claude haciendo la edición por ti. Clases, reels, imágenes y
# promos, rápido y con tu estilo. Pruébalo y cuéntame qué fue lo primero que editaste.»
# Cierra donde abrió la presentación: la consola amarilla. Las salidas son reales (clase Día 3, reel, IG, promo).
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import *  # noqa: F403

LOGO = logo_bizzcut(150, "#111", "#FFD60A")
SAL = [("tc", "assets/clips/poster_d3.jpg", "Clases"), ("tr", "assets/img/est_caso.jpg", "Reels"),
       ("ti", "assets/img/ig1.jpg", "Imágenes"), ("tp", "assets/clips/poster_promo.jpg", "Promos")]
CAJ = [(80, 296, 760, 428), (890, 230, 315, 560), (1225, 230, 315, 560), (1560, 230, 315, 560)]
TILES = "".join(f'<div class="hz-tile" id="{i}" style="left:{x}px;top:{y}px;width:{ww}px;height:{hh}px"><img src="{src}"/><span class="hz-tlab">{t}</span></div>'
                for (i, src, t), (x, y, ww, hh) in zip(SAL, CAJ))
cuerpo = escena("s", 0, 0, f'''<div class="hz-hero" id="hero"><div class="hz-mundo" id="mundo">
  <div id="conw" style="position:absolute;left:1060px;top:70px;width:760px;height:1000px;transform-origin:380px 520px"><div id="con"></div></div>
  <div class="hz-ttl" id="t1" style="left:130px;top:200px;width:900px;font-size:150px;letter-spacing:-6px">Así de<br><span class="bx">fácil.</span></div>
  <div class="hz-in" id="in1" style="left:136px;top:600px"><img src="assets/img/toma1.jpg"/><span>Tus tomas</span></div>
  <div class="hz-in hz-in-t" id="in2" style="left:600px;top:600px"><b>“Arma la clase con apoyos”</b><span>Tus ideas</span></div>
  {TILES}
  <div class="hz-chipk" id="rap" style="position:absolute;left:50%;top:880px;transform:translateX(-50%)"><i></i>Rápido y con tu estilo</div>
  <div class="hz-wm" id="wm" style="left:130px;top:330px">{LOGO}<span>BizzCut</span></div>
  <div class="hz-sub" id="sub1" style="left:136px;top:525px;width:860px">Nuestro editor de video<br>con inteligencia artificial.</div>
  <div id="ccur" style="position:absolute;left:0;top:0;width:1920px;height:1080px"></div>
</div><div class="hz-grano"></div></div>''')
CSS = CSS_HERO + """
.hz-in { position: absolute; display: flex; flex-direction: column; gap: 12px; padding: 14px; background: #fff; border-radius: 24px; box-shadow: 0 26px 50px -14px rgba(80,50,0,.45); opacity: 0; }
.hz-in img { width: 400px; height: 225px; object-fit: cover; border-radius: 14px; display: block; }
.hz-in span { font: 700 30px Inter; color: #111; padding: 0 6px 4px; }
.hz-in-t b { display: block; width: 380px; height: 225px; box-sizing: border-box; padding: 40px 28px; border-radius: 16px; background: #f4efe4; font: 600 36px/1.25 Inter; color: #3b3305; }
.hz-tile { position: absolute; border-radius: 30px; overflow: hidden; background: #111; box-shadow: 0 36px 70px -18px rgba(80,50,0,.55); opacity: 0; }
.hz-tile img { width: 100%; height: 100%; object-fit: cover; display: block; }
.hz-tlab { position: absolute; left: 20px; bottom: 20px; background: #111; color: #FFD60A; font: 800 40px/1 Jakarta; letter-spacing: -1px; padding: 12px 22px 14px; border-radius: 18px; }
#rap { opacity: 0; font-size: 34px; padding: 16px 32px; }
#t1, #wm, #sub1 { opacity: 0; }
"""
PREVIO = JS_O3D + r"""
const C = consola('#con', { rz: -24 });
C.cuerpo.style.setProperty('--rx', '46deg'); C.cuerpo.style.setProperty('--rz', '-24deg');
C.cuerpo.style.transform = 'rotateX(var(--rx)) rotateZ(var(--rz))';
cursorClaude(document.getElementById('ccur'), 0, 0, '#FF7A1A');
document.getElementById('ccur').firstElementChild.id = 'clcur';
"""
escribir_escena("09_cierre", cuerpo, CSS, js_previo=PREVIO)

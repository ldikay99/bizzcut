# T06 · «Ahora, imágenes. Le pido: hazme 3 imágenes para Instagram de BizzCut. Con el estilo de imágenes, el producto aparece
# como un objeto en 3D… Y si solo quiero el objeto, se lo pido en PNG, sin fondo… Parecen hechas con un generador de imágenes,
# pero… se editan en segundos. Cambias un texto o un color y BizzCut la vuelve a crear igual de bien.»
# Real: las tres imágenes aprobadas (objeto-3d), la consola amarilla en PNG transparente y la variante verde, hecha con el kit.
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import *  # noqa: F403

GRID = (f'<div class="igs h" id="igs">' + "".join(f'<div class="ig" id="ig{k}"><img src="assets/img/ig{k}.jpg"/></div>' for k in (1, 2, 3)) + '</div>')
PNG = (f'<div class="pngv h" id="pngv"><div class="chk"></div><img src="assets/img/consola.png" id="pngi"/><span class="pn-t">PNG · sin fondo</span></div>')
AD = (f'<div class="ads h" id="ads"><div class="ad"><img src="assets/img/ig1.jpg"/><span>Antes</span></div>'
      f'<div class="ad-ar">{ic(I_CHEV, 22, 2.4, "#8a877e")}</div><div class="ad" id="ad2"><img src="assets/img/ig1_verde.jpg"/><span class="nv">Después</span></div></div>')
items = [m_user("u1", "Hazme 3 imágenes para Instagram de BizzCut", oculto=False),
         m_tool("t1", "Leyó la ficha <b>objeto-3d.md</b>", I_BOOK, detalle="imágenes de producto"),
         m_claude("a1", 'Listas, con el estilo <b>objeto 3D</b>: BizzCut como una consola, titular grande y un color fuerte en cada una.'),
         GRID,
         m_user("u2", "Dame solo la consola amarilla en PNG, sin fondo"),
         archivo_card("fc", "bizzcut_consola_amarilla.png", "PNG transparente · 3305 × 2679", icono=I_IMG, botones=("Descargar",)),
         PNG,
         m_user("u3", "Cámbiale el titular a «Tu clase lista en minutos» y ponla en verde"),
         m_tool("t2", "Editó <b>ig_1</b>: titular y color", I_IMG, detalle="misma plantilla"),
         AD]
CH = chat("ch", items, composer("cc", "Responde a Claude…", carpeta="bizzcut"), abajo=True)
HOME = (f'<div id="home">{saludo("greet")}'
        f'{composer("hc", "Describe una tarea o pide algo…", "Hazme 3 imágenes para Instagram de BizzCut", carpeta="bizzcut").replace("ca-comp", "ca-comp home", 1)}</div>')
CH1 = f'<div id="ch0w">{chat("c0", [m_user("u0", "Arma la clase y ponle apoyos visuales", oculto=False), m_claude("a0", "Listo: tu clase quedó de 17:31, con 20 apoyos sincronizados y tu cámara en una esquina.", oculto=False)], composer("c0c", "Responde a Claude…", carpeta="bizzcut"))}</div>'
APP = claude_app("ca", CH1 + f'<div id="homew" style="opacity:0">{HOME}</div><div id="chw" style="opacity:0">{CH}</div>', nav="Code", titulo="Clase del Día 3 con apoyos", rec_on=None)
cuerpo = escena("s", 0, 0, pantalla("cam",
    f'{menubar("mb2", "Claude", ["Archivo", "Edición", "Visualización", "Ventana", "Ayuda"], fecha=FECHA, hora=HORA)}{APP}{CURSOR("cur")}'))
CSS = """
.igs { display: flex; gap: 14px; }
.ig { width: 200px; height: 356px; border-radius: 12px; overflow: hidden; box-shadow: 0 6px 20px rgba(60,40,20,.18); }
.ig img { width: 100%; height: 100%; object-fit: cover; display: block; }
.pngv { position: relative; width: 470px; height: 340px; border-radius: 14px; overflow: hidden; border: 1px solid #e8e4da; }
.chk { position: absolute; inset: 0; background-color: #fff; background-image: linear-gradient(45deg,#e9e9ec 25%,transparent 25%,transparent 75%,#e9e9ec 75%), linear-gradient(45deg,#e9e9ec 25%,transparent 25%,transparent 75%,#e9e9ec 75%);
  background-size: 22px 22px; background-position: 0 0, 11px 11px; opacity: 0; }
.pngv img { position: absolute; left: 50%; top: 50%; width: 400px; margin: -162px 0 0 -200px; }
.pn-t { position: absolute; left: 12px; bottom: 10px; font: 600 12px var(--ui); background: rgba(31,30,29,.8); color: #fff; padding: 3px 9px; border-radius: 6px; }
.ads { display: flex; align-items: center; gap: 14px; }
.ad { position: relative; width: 190px; height: 338px; border-radius: 12px; overflow: hidden; box-shadow: 0 6px 20px rgba(60,40,20,.18); }
.ad img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ad span { position: absolute; left: 10px; top: 10px; font: 600 12px var(--ui); background: rgba(255,255,255,.9); padding: 3px 9px; border-radius: 6px; }
.ad span.nv { background: #1f1e1d; color: #fff; }
.ca-chat .ca-msgs { bottom: 136px; }
"""
escribir_escena("06_imagenes", cuerpo, CSS)

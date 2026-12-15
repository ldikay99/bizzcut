# T08 · «Y algo que me encanta es que antes de entregarte nada, BizzCut revisa su propio trabajo fotograma por fotograma. Y si algo
# no te gusta, se lo dices como a tu editor: el titular más grande, quita esa toma, cambia este color. Y cuando algo te encanta,
# le pides que lo guarde como estilo. Así, la próxima vez sale igual de bien desde el primer intento, y tu editor aprende contigo.»
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import *  # noqa: F403

tiles = "".join(f'<div class="tl" id="tl{k}"><img src="assets/hoja/h{k}.jpg"/><i class="tk">{ic(I_CHECK, 10, 3.4, "#fff")}</i><i class="bad"></i></div>' for k in range(24))
HOJA = (f'<div class="rv h" id="rv"><div class="rv-h"><span class="rv-ic">{ic(I_EYE, 15, 2, "#fff")}</span><b>Revisando promo_bizzsound.mp4</b>'
        f'<em>hoja de fotogramas</em><span class="rv-n"><span id="rvn">0</span> / 900</span></div>'
        f'<div class="rv-g">{tiles}<i class="rv-scan" id="scan"></i></div>'
        f'<div class="rv-f h" id="rvf"><span class="bdot"></span>Fotograma 412: el texto se salía del borde → <b>corregido</b></div></div>')
OK = lambda i, t: f'<div class="hecho h" id="{i}">{ok_ic(16)}<span>{t}</span></div>'
ESTS = [("Casos de clientes", False), ("Videos de producto", False), ("Tutoriales", False), ("Reels promocionales", False), ("Promos animadas", False), ("Imágenes para redes · objeto 3D", True)]
LIST = (f'<div class="sl h" id="sl"><div class="sl-h">{ic(I_BOOK, 14, 2)}<b>Estilos de BizzCut</b></div>' +
        "".join(f'<div class="sl-r{" nuevo" if n else ""}" id="sl{k}"><span>{t}</span>{"<em>nuevo</em>" if n else ""}</div>' for k, (t, n) in enumerate(ESTS)) + '</div>')
items = [m_user("u0", "Hazme una promo animada de BizzSound, mi banco de sonidos", oculto=False),
         m_claude("a0", 'Tu promo está lista. Y como vendes un producto, también dejé <b>BizzSound</b> completo, ordenado y listo para enviar a quien comente.', oculto=False),
         archivo_card("f0", "promo_bizzsound.mp4", "Video 9:16 · 0:30 · con efectos de sonido", thumb="assets/clips/poster_promo.jpg", thumb_w=40, botones=("Abrir",), oculto=False),
         m_think("th", "Revisando antes de entregar"),
         HOJA,
         m_user("u1", "El titular más grande"), OK("k1", "Titular al 120 %"),
         m_user("u2", "Quita esa toma"), OK("k2", "Quité la toma 3 y ajusté el ritmo"),
         m_user("u3", "Cambia este color"), OK("k3", "Listo, ahora en verde"),
         m_user("u4", "Me encantó. Guárdalo como estilo"),
         m_tool("t1", "Escribió la ficha <b>objeto-3d.md</b>", I_DOC, detalle="reglas del estilo"),
         m_tool("t2", "Guardó la <b>plantilla</b> del estilo", I_ART, detalle="lista para reusar"),
         m_claude("a1", 'Guardado. El estilo <b>objeto 3D</b> ya es parte de BizzCut: la próxima vez lo uso tal cual, desde el primer intento.'),
         LIST]
CH = chat("ch", items, composer("cc", "Responde a Claude…", "Me encantó. Guárdalo como estilo", carpeta="bizzcut"), abajo=True)
APP = claude_app("ca", CH, nav="Code", titulo="Promo de BizzSound")
cuerpo = escena("s", 0, 0, pantalla("cam",
    f'{menubar("mb2", "Claude", ["Archivo", "Edición", "Visualización", "Ventana", "Ayuda"], fecha=FECHA, hora=HORA)}{APP}{CURSOR("cur")}'))
CSS = """
.rv { background: #fff; border: 1px solid #e8e4da; border-radius: 14px; box-shadow: 0 2px 12px rgba(60,40,20,.05); overflow: hidden; font-family: var(--ui); }
.rv-h { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-bottom: 1px solid #f0ede6; font-size: 14px; }
.rv-ic { width: 26px; height: 26px; border-radius: 8px; background: #1f1e1d; display: grid; place-items: center; }
.rv-h em { font-style: normal; color: #8a877e; font-size: 12.5px; }
.rv-n { margin-left: auto; font: 600 13px var(--mono); color: #c2603e; }
.rv-g { position: relative; display: grid; grid-template-columns: repeat(12, 1fr); gap: 5px; padding: 10px 12px 12px; }
.tl { position: relative; aspect-ratio: 9 / 16; border-radius: 5px; overflow: hidden; background: #eee; }
.tl img { width: 100%; height: 100%; object-fit: cover; display: block; }
.tl .tk { position: absolute; right: 3px; bottom: 3px; width: 15px; height: 15px; border-radius: 50%; background: #2f9e5b; display: grid; place-items: center; opacity: 0; }
.tl .bad { position: absolute; inset: 0; border-radius: 5px; box-shadow: inset 0 0 0 3px #e5484d; opacity: 0; }
.rv-scan { position: absolute; top: 8px; bottom: 8px; left: 10px; width: 3px; background: #d97757; box-shadow: 0 0 14px 4px rgba(217,119,87,.55); }
.rv-f { display: flex; align-items: center; gap: 8px; padding: 0 14px 12px; font-size: 13px; color: #3d3d3a; }
.rv-f b { color: #23784a; }
.bdot { width: 8px; height: 8px; border-radius: 50%; background: #e5484d; }
.hecho { align-self: flex-start; display: inline-flex; align-items: center; gap: 8px; font: 500 14px var(--ui); color: #23784a; }
.hecho .okc { opacity: 1; }
.sl { align-self: flex-start; width: 400px; background: #fff; border: 1px solid #e8e4da; border-radius: 14px; padding: 6px 14px 8px; font-family: var(--ui); }
.sl-h { display: flex; align-items: center; gap: 8px; padding: 6px 0 8px; font-size: 13.5px; color: #6b6a64; }
.sl-h b { color: #1f1e1d; }
.sl-r { display: flex; align-items: center; justify-content: space-between; padding: 6px 0; border-top: 1px solid #f3f0ea; font-size: 14px; color: #3d3d3a; }
.sl-r em { font-style: normal; font-size: 11.5px; font-weight: 700; color: #fff; background: #d97757; padding: 2px 8px; border-radius: 999px; }
.sl-r.nuevo { color: #1f1e1d; font-weight: 600; }
"""
escribir_escena("08_revisar", cuerpo, CSS)

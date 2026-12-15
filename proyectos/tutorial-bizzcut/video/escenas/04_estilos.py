# T04 · «Lo más poderoso de BizzCut son sus estilos. Cada estilo es un tipo de pieza con sus propias reglas: reels de casos
# de clientes, videos de producto, tutoriales como este, reels promocionales, promos animadas e imágenes para redes.
# Tú solo dices qué quieres y BizzCut le indica a Claude qué estilo usar y cómo hacerlo, sin mezclar uno con otro.»
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import *  # noqa: F403

EST = [("caso", "Casos de clientes", "est_caso.jpg", "v", ["Reel 9:16: Dayanne cuenta el caso", "Solo tomas reales, en crudo", "Subtítulos con la palabra clave"]),
       ("producto", "Videos de producto", "est_producto.jpg", "h", ["16:9 con el producto real en pantalla", "Sin personas", "Cada escena cae en su palabra"]),
       ("tutorial", "Tutoriales", "est_tutorial.jpg", "h", ["16:9 en una Mac real", "Se ve todo funcionando", "Ritmo tranquilo, sin saltos"]),
       ("reel", "Reels promocionales", "est_reel.jpg", "v", ["Reel 9:16 con Dayanne", "La app de Claude en pantalla", "Edición con sabor: zooms y efectos"]),
       ("promo", "Promos animadas", "est_promo.jpg", "v", ["El producto como objeto en 3D", "Cámara en movimiento y efectos de sonido", "Cierre: «Comenta la palabra»"]),
       ("img", "Imágenes para redes", "ig1.jpg", "v", ["Producto como objeto en 3D", "Titular grande y color fuerte", "Sin personas"])]
prev = "".join(f'<img class="g-pv{" g-v" if o == "v" else ""}" id="pv-{k}" src="assets/img/{f}"/>' for k, n, f, o, r in EST)
info = "".join(f'<div class="g-inf" id="in-{k}"><b>{n}</b><em>Estilo de BizzCut · ficha con reglas</em><div class="g-rh">Reglas</div>'
               + "".join(f'<div class="g-ru">{ic(I_CHECK, 13, 2.6, "#2f9e5b")}<span>{x}</span></div>' for x in r) + '</div>' for k, n, f, o, r in EST)
tira = "".join(f'<div class="g-it" id="it-{k}"><div class="g-th"><img src="assets/img/{f}"/></div><span>{n}</span></div>' for k, n, f, o, r in EST)
GAL = (f'<div class="gal"><div class="g-stage"><div class="g-ph" id="g-ph">{carpeta_ico(90, "#9fb8d3")}<span>6 estilos</span></div>{prev}</div>'
       f'<div class="g-side"><div class="g-ph2" id="g-ph2"></div>{info}</div><div class="g-strip">{tira}</div></div>')
FIND = finder_win("fd", "Estilos de BizzCut", GAL, (118, 52, 1300, 770), sel="Documentos", wid="fdw")

# chat nuevo: «hazme un reel con mis tomas de hoy»
CHIPS = [("caso", "Casos de clientes"), ("producto", "Videos de producto"), ("tutorial", "Tutoriales"), ("reel", "Reels promocionales"),
         ("promo", "Promos animadas"), ("img", "Imágenes para redes")]
chips = "".join(f'<span class="sc" id="sc-{k}">{n}</span>' for k, n in CHIPS)
RESP = ('Para un reel con tus tomas uso el estilo <b>Reel promocional</b>, y solo ese. Sigo su ficha:'
        '<ul><li>Tú eres la protagonista, en 9:16.</li><li>Gancho en los dos primeros segundos.</li>'
        '<li>Se ve la app de Claude, nunca una terminal.</li></ul>')
items2 = [m_user("u2", "Hazme un reel con mis tomas de hoy", oculto=False),
          m_tool("t4", "Leyó la ficha <b>reel-promo.md</b>", I_BOOK, detalle="estilos de BizzCut"),
          f'<div class="scs h" id="scs">{chips}</div>',
          m_claude("a2", RESP)]
CH2 = chat("c2", items2, composer("c2c", "Responde a Claude…", carpeta="bizzcut"))
HOME = (f'<div id="home" style="opacity:0">{saludo("greet")}'
        f'{composer("hc", "Describe una tarea o pide algo…", "Hazme un reel con mis tomas de hoy", carpeta="bizzcut").replace("ca-comp", "ca-comp home", 1)}</div>')
CH1 = f'<div id="ch1w">{chat("ch", items_preparar(oculto=False), composer("cc", "Responde a Claude…", carpeta="bizzcut"))}</div>'
APP = claude_app("ca", CH1 + HOME + f'<div id="ch2w" style="opacity:0">{CH2}</div>', nav="Code", titulo="Preparar BizzCut para editar")
cuerpo = escena("s", 0, 0, pantalla("cam",
    f'<div id="mbc">{menubar("mb2", "Claude", ["Archivo", "Edición", "Visualización", "Ventana", "Ayuda"], fecha=FECHA, hora=HORA)}</div>'
    f'<div id="mbf" style="opacity:0">{menubar("mb1", "Finder", FINDER_MENUS, fecha=FECHA, hora=HORA)}</div>'
    f'{APP}<div id="fdwrap" style="opacity:0;position:absolute;inset:0;z-index:50">{FIND}</div>{CURSOR("cur")}'))
CSS = """
.gal { position: absolute; inset: 0; background: #fff; }
.g-stage { position: absolute; left: 0; top: 0; right: 330px; bottom: 170px; background: #f4f4f5; display: grid; place-items: center; overflow: hidden; }
.g-pv { position: absolute; left: 50%; top: 50%; width: 760px; height: 428px; margin: -214px 0 0 -380px; object-fit: contain; border-radius: 8px; opacity: 0;
  box-shadow: 0 10px 30px rgba(0,0,0,.18); }
.g-pv.g-v { width: 280px; height: 498px; margin: -249px 0 0 -140px; }
.g-ph { display: flex; flex-direction: column; align-items: center; gap: 8px; color: #8d8b87; font-size: 15px; }
.g-side { position: absolute; right: 0; top: 0; width: 330px; bottom: 170px; border-left: 1px solid #ececec; padding: 26px 24px; }
.g-inf { position: absolute; left: 24px; right: 24px; top: 26px; opacity: 0; }
.g-inf b { display: block; font-size: 22px; font-weight: 700; letter-spacing: -.01em; }
.g-inf em { display: block; font-style: normal; color: #8d8b87; font-size: 13px; margin-top: 4px; }
.g-rh { margin: 24px 0 10px; font-size: 12px; font-weight: 700; color: #8d8b87; letter-spacing: .06em; text-transform: uppercase; }
.g-ru { display: flex; gap: 10px; align-items: flex-start; font-size: 15.5px; line-height: 1.35; padding: 8px 0; border-top: 1px solid #f0f0f0; }
.g-ru svg { flex: none; margin-top: 3px; }
.g-strip { position: absolute; left: 0; right: 0; bottom: 0; height: 170px; border-top: 1px solid #ececec; display: flex; justify-content: center; gap: 22px; padding-top: 16px; }
.g-it { display: flex; flex-direction: column; align-items: center; gap: 8px; width: 150px; opacity: 0; }
.g-th { width: 110px; height: 110px; border-radius: 10px; overflow: hidden; box-shadow: 0 1px 4px rgba(0,0,0,.25); border: 3px solid transparent; }
.g-th img { width: 100%; height: 100%; object-fit: cover; display: block; }
.g-it span { font-size: 13px; padding: 2px 8px; border-radius: 5px; white-space: nowrap; }
.g-it.on .g-th { border-color: #0a7aff; } .g-it.on span { background: #0a7aff; color: #fff; }
.scs { display: flex; flex-wrap: wrap; gap: 8px; }
.sc { padding: 7px 13px; border-radius: 999px; border: 1px solid #e3dfd3; background: #fff; font: 600 13.5px var(--ui); color: #6b6a64; }
.m-a ul { margin: 8px 0 0 22px; } .m-a li { margin: 3px 0; }
"""
escribir_escena("04_estilos", cuerpo, CSS)

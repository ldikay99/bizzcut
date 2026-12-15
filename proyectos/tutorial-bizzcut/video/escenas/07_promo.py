# T07 · «Y si quieres un video promocional sin salir en cámara, le pido a Claude una promo animada de mi producto. BizzCut la arma
# con movimiento de cámara, el producto como protagonista, efectos de sonido sincronizados y un cierre que invita a comentar.
# Y no solo me entrega el video: también me deja listo el producto para enviarlo a quien lo pida.»
# Real: la promo de BizzSound (promo-sonido-a) y su banco entregado (BizzSound/, 700 sonidos en 13 carpetas + LEEME).
import os, sys, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import *  # noqa: F403

ONDA = json.load(open(os.path.join(RAIZ, "assets", "onda_promo.json")))
barras = "".join(f'<i style="height:{3 + 40 * v:.0f}px"></i>' for v in ONDA)
LADOS = (f'<div class="lab" id="lb1" style="left:236px;top:170px">{ic(I_EYE, 18, 2)}<span>Cámara en movimiento</span></div>'
         f'<div class="lab" id="lb2" style="left:236px;top:300px">{ic(I_SPARK, 18, 2)}<span>El producto, protagonista</span></div>'
         f'<div class="lab lab-w" id="lb3" style="left:1000px;top:250px">{ic(I_WAVE, 18, 2)}<span>Efectos de sonido sincronizados</span>'
         f'<div class="sfx"><div class="sfx-b">{barras}</div><i class="sfx-h" id="sfxh"></i></div></div>'
         f'<div class="lab" id="lb4" style="left:1000px;top:470px">{ic(I_CHAT, 18, 2)}<span>Cierre: «Comenta SOUND»</span></div>')
QT = quicktime("qt", "promo_bizzsound.mp4", "assets/clips/poster_promo.jpg", (568, 46, 396, 734), (0, 30, 396, 704))
CARPETAS = [("01_Transiciones", 230, 74), ("02_Whooshes", 41, 69), ("03_Reverse", 5, 14), ("04_Risers", 57, 20), ("05_Clicks_UI", 4, 28),
            ("06_Notificaciones", 7, 20), ("07_Pops_Texto", 11, 28), ("08_Impactos", 48, 92), ("09_Glitch", 29, 48), ("10_Texturas", 581, 71),
            ("11_Ambientes", 253, 24), ("12_Percusion_Musical", 11, 110), ("13_Foley_Organicos", 109, 102)]
filas = [(f"bf{k}", carpeta_ico(16), n, "14 dic 2026", f"{mb} MB", f"{c} sonidos") for k, (n, mb, c) in enumerate(CARPETAS)]
filas.append(("bfl", f'<span style="display:inline-grid">{ic(I_DOC, 15, 1.6, "#6b6a64")}</span>', "LEEME.md", "14 dic 2026", "4 KB", "Cómo usarlo"))
FIND = finder_win("fd", "BizzSound", finder_lista("fl", filas), (300, 70, 940, 640), sel="Documentos", wid="fdw")
RESP = 'Tu promo está lista. Y como vendes un producto, también dejé <b>BizzSound</b> completo, ordenado y listo para enviar a quien comente.'
items = [m_user("u1", "Hazme una promo animada de BizzSound, mi banco de sonidos", oculto=False),
         pasos("ps", [("r1", "Estilo: promo animada, sin personas", "", "")], titulo="Armando la promo"),
         m_claude("a1", RESP),
         archivo_card("f1", "promo_bizzsound.mp4", "Video 9:16 · 0:30 · con efectos de sonido", thumb="assets/clips/poster_promo.jpg", thumb_w=40, botones=("Abrir",)),
         archivo_card("f2", "BizzSound", "Carpeta · 700 sonidos en 13 categorías · LEEME", icono=I_FOLD, botones=("Mostrar en Finder",))]
CH = chat("ch", items, composer("cc", "Responde a Claude…", carpeta="bizzcut"))
HOME = (f'<div id="home">{saludo("greet")}'
        f'{composer("hc", "Describe una tarea o pide algo…", "Hazme una promo animada de BizzSound, mi banco de sonidos", carpeta="bizzcut").replace("ca-comp", "ca-comp home", 1)}</div>')
APP = claude_app("ca", f'<div id="homew">{HOME}</div><div id="chw" style="opacity:0">{CH}</div>', nav="Code", titulo="")
cuerpo = escena("s", 0, 0, pantalla("cam",
    f'<div id="mbc">{menubar("mb2", "Claude", ["Archivo", "Edición", "Visualización", "Ventana", "Ayuda"], fecha=FECHA, hora=HORA)}</div>'
    f'<div id="mbq" style="opacity:0">{menubar("mb3", "QuickTime Player", ["Archivo", "Edición", "Visualización", "Ventana", "Ayuda"], fecha=FECHA, hora=HORA)}</div>'
    f'<div id="mbf" style="opacity:0">{menubar("mb1", "Finder", FINDER_MENUS, fecha=FECHA, hora=HORA)}</div>'
    f'{APP}<div id="velo"></div><div id="qtwrap" class="capa50" style="opacity:0">{QT}<img id="qtf" src="assets/clips/fin_07_promo_0.jpg" style="position:absolute;left:568px;top:76px;width:396px;height:704px;opacity:0;z-index:61"/>{LADOS}</div>'
    f'<div id="fdwrap" class="capa50" style="opacity:0">{FIND}</div>{CURSOR("cur")}'))
CSS = """
.capa50 { position: absolute; inset: 0; z-index: 50; }
#velo { position: absolute; inset: 0; background: rgba(20,18,16,.55); z-index: 45; opacity: 0; }
.lab { position: absolute; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; width: 300px; padding: 14px 18px; border-radius: 16px; background: #fff; color: #1f1e1d;
  font: 600 18.5px var(--ui); box-shadow: 0 12px 30px rgba(0,0,0,.25); opacity: 0; }
.lab svg { color: #d97757; flex: none; }
.lab-w { width: 320px; }
.sfx { position: relative; width: 100%; margin-top: 4px; }
.sfx-b { display: flex; align-items: center; gap: 1px; height: 46px; }
.sfx-b i { display: block; width: 1.4px; border-radius: 1px; background: #d97757; }
.sfx-h { position: absolute; left: 0; top: 0; width: 2px; height: 46px; background: #1f1e1d; }
"""
escribir_escena("07_promo", cuerpo, CSS)
a, b = ventana_escena("07_promo")
T0, T1 = 6.6, 13.6
overlays("07_promo", [{"clip": "/home/dikay/Documentos/bizzcut/proyectos/promo-sonido-a/salida/promo_sonido_mudo.mp4", "ss": 20.2,
                       "t0": T0, "t1": T1, "x": 710, "y": 95, "w": 495, "h": 880, "r": 0}])

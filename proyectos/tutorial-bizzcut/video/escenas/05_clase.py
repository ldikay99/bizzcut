# T05 · «Empecemos por lo más común: editar un video. Grabé una clase en varias tomas, con repeticiones, pausas y muchos
# errores… Le paso las tomas a Claude y le digo: arma la clase y ponle apoyos visuales. BizzCut escucha cada toma, encuentra
# la mejor versión de cada frase, quita los silencios y lo que sobra, y crea videos de apoyo sincronizados… Yo quedo en una
# esquina… Lo que antes me tomaba horas de edición y dinero, ahora sale en minutos.»
# Real: las 5 tomas del Día 3 (54:54 en bruto), la clase armada (17:31, Dia_03.mp4) y sus apoyos.
import os, sys, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import *  # noqa: F403

TOMAS = [("toma1.jpg", "Camera Recording - Oct 30, 2026 (2).mp4", "5:28"), ("toma2.jpg", "Camera Recording - Oct 30, 2026 (3).mp4", "7:49"),
         ("toma3.jpg", "Screen & Camera Recording - Oct 30, 2026.mp4", "19:42"), ("toma4.jpg", "Screen & Camera Recording - Oct 30, 2026 (1).mp4", "19:55"),
         ("toma5.jpg", "Screen & Camera Recording - Oct 30, 2026 (2).mp4", "2:01")]
def corto(n):
    return n if len(n) <= 22 else n[:11] + "…" + n[-9:]
icons = "".join(f'<div class="tk" id="tk{k}"><div class="tk-th"><img src="assets/img/{f}"/><em>{d}</em></div><span id="tk{k}-n">{corto(n)}</span></div>'
                for k, (f, n, d) in enumerate(TOMAS))
ON = json.load(open(os.path.join(RAIZ, "assets", "onda_toma1.json")))
sil = {i for a, b in ON["sil"] for i in range(a, b)}
barras = "".join(f'<i style="height:{4 + 70 * v:.0f}px"{" class=s" if i in sil else ""}></i>' for i, v in enumerate(ON["env"]))
marcas = "".join(f'<div class="mk mk-p" style="left:{a * 3}px;width:{(b - a) * 3}px">' + ('<span>pausa</span>' if b - a > 8 else '') + '</div>' for a, b in ON["sil"])
ONDA = (f'<div class="onda" id="onda"><div class="on-h"><b>Camera Recording - Oct 30, 2026 (2).mp4</b><span>audio · 1 min</span></div>'
        f'<div class="on-w"><div class="on-b">{barras}</div><div id="mkp">{marcas}</div>'
        f'<div class="mk mk-r" id="mr1" style="left:90px;width:63px"><span>repetida</span></div><div class="mk mk-r" id="mr2" style="left:204px;width:63px"><span>repetida</span></div>'
        f'<div class="mk mk-e" id="me1" style="left:310px;width:30px"><span>error</span></div><div class="mk mk-e" id="me2" style="left:453px;width:24px"><span>error</span></div>'
        f'<div class="lbl" id="lp">pausas</div></div></div>')
FIND = finder_win("fd", "Clase Día 3", f'<div class="tks">{icons}</div>{ONDA}', (24, 44, 800, 700), sel="Documentos", wid="fdw")

ADJ = (f'<span class="adj"><span class="adj-p">' + "".join(f'<img src="assets/img/toma{k}.jpg" style="left:{(k - 1) * 7}px;top:{(k - 1) * 3}px"/>' for k in (1, 2, 3)) +
       f'</span><span class="adj-t"><b>5 videos</b><em>Clase Día 3 · 54:54</em></span></span>')
ondas = "".join(f'<span class="mo" id="mo{k}">' + "".join(f'<i style="height:{3 + 18 * abs(((i * 37 + k * 11) % 17) / 17 - .4) + 6 * (i % 3 == 0):.0f}px"></i>' for i in range(34)) + '</span>' for k in range(5))
apoyos = "".join(f'<img class="ap" id="ap{k}" src="assets/img/apoyo{k}.jpg"/>' for k in range(1, 9))
P = pasos("ps", [("r1", "Escuchando las 5 tomas", "54:54", f'<div class="mos">{ondas}<span class="mscan" id="mscan"></span></div>'),
                 ("r2", "Eligiendo la mejor versión de cada frase", "frase por frase", ""),
                 ("r3", "Quitando silencios y lo que sobra", "54:54 → 17:31", ""),
                 ("r4", "Creando apoyos visuales sincronizados", "con tu voz", f'<div class="aps">{apoyos}</div>'),
                 ("r5", "Tu cámara en una esquina", "recuadro", "")], titulo="Armando tu clase")
items = [m_user("u1", "Arma la clase y ponle apoyos visuales", adjunto=f'<div style="margin-bottom:8px">{ADJ}</div>', oculto=False), P,
         archivo_card("fc", "Dia_03_clase.mp4", "Video · 17:31 · 1920×1080", thumb="assets/clips/poster_d3.jpg", botones=("Abrir", "Mostrar en Finder"), thumb_w=100)]
CH = chat("ch", items, composer("cc", "Responde a Claude…", carpeta="bizzcut"))
HOME = (f'<div id="home">{saludo("greet")}'
        f'{composer("hc", "Describe una tarea o pide algo…", "Arma la clase y ponle apoyos visuales", carpeta="bizzcut", adjunto=ADJ).replace("ca-comp", "ca-comp home", 1)}</div>')
APP = claude_app("ca", HOME + f'<div id="chw" style="opacity:0">{CH}</div>', nav="Code")
# reproductor: video 1088×612 lógicos (1360×765 reales)
QT = quicktime("qt", "Dia_03_clase.mp4", "assets/clips/poster_d3.jpg", (80, 66, 1088, 642), (0, 30, 1088, 612))
NOTI = (f'<div class="noti" id="noti"><span class="no-ic">{app_icon("claude", 34)}</span><div><b>Claude</b><span>Tu clase está lista: 5 tomas → 17:31, con apoyos.</span></div><em>ahora</em></div>')
GHOST = f'<div class="ghost" id="ghost"><img src="assets/img/toma1.jpg"/><img src="assets/img/toma2.jpg"/><img src="assets/img/toma3.jpg"/><b>5</b></div>'
cuerpo = escena("s", 0, 0, pantalla("cam",
    f'<div id="mbf">{menubar("mb1", "Finder", FINDER_MENUS, fecha=FECHA, hora=HORA)}</div>'
    f'<div id="mbc" style="opacity:0">{menubar("mb2", "Claude", ["Archivo", "Edición", "Visualización", "Ventana", "Ayuda"], fecha=FECHA, hora=HORA)}</div>'
    f'<div id="mbq" style="opacity:0">{menubar("mb3", "QuickTime Player", ["Archivo", "Edición", "Visualización", "Ventana", "Ayuda"], fecha=FECHA, hora=HORA)}</div>'
    f'{APP}<div id="fdwrap" class="capa50">{FIND}</div><div id="qtwrap" class="capa50" style="opacity:0">{QT}</div>{NOTI}{GHOST}{CURSOR("cur")}'))
CSS = """
.capa50 { position: absolute; inset: 0; z-index: 50; }
.tks { position: absolute; left: 0; right: 0; top: 0; display: flex; flex-wrap: wrap; gap: 18px 10px; padding: 22px 20px; }
.tk { width: 176px; display: flex; flex-direction: column; align-items: center; gap: 7px; opacity: 0; }
.tk-th { position: relative; width: 160px; height: 90px; border-radius: 6px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,.3); border: 3px solid transparent; }
.tk-th img { width: 100%; height: 100%; object-fit: cover; display: block; }
.tk-th em { position: absolute; right: 4px; bottom: 4px; font: 600 10px var(--ui); font-style: normal; color: #fff; background: rgba(0,0,0,.6); padding: 1px 5px; border-radius: 4px; }
.tk span { font-size: 11.5px; padding: 1px 6px; border-radius: 4px; white-space: nowrap; }
.tk.on .tk-th { border-color: #0a7aff; } .tk.on span { background: #0a7aff; color: #fff; }
.onda { position: absolute; left: 20px; right: 20px; bottom: 18px; height: 210px; border-radius: 10px; background: #f6f6f7; border: 1px solid #e6e6e8; padding: 14px 18px; opacity: 0; }
.on-h { display: flex; justify-content: space-between; font-size: 12.5px; } .on-h span { color: #8d8b87; }
.on-w { position: relative; margin-top: 22px; height: 140px; }
.on-b { position: absolute; left: 0; top: 0; height: 100px; display: flex; align-items: center; gap: 1px; }
.on-b i { display: block; width: 2px; border-radius: 2px; background: #5e6a7d; }
.on-b i.s { background: #c9ccd2; }
.mk { position: absolute; top: -6px; height: 112px; border-radius: 6px; opacity: 0; }
.mk-p { background: repeating-linear-gradient(45deg, rgba(150,150,160,.22) 0 5px, transparent 5px 10px); border: 1.4px dashed #9aa0aa; }
.mk-r { background: rgba(10,122,255,.12); border: 1.6px solid #0a7aff; }
.mk-e { background: rgba(229,72,77,.14); border: 1.6px solid #e5484d; }
.mk span { position: absolute; left: 50%; bottom: -24px; transform: translateX(-50%); font: 600 11.5px var(--ui); white-space: nowrap; padding: 1px 7px; border-radius: 5px; color: #fff; }
.mk-r span { background: #0a7aff; } .mk-p span { background: #8a909a; } .mk-e span { background: #e5484d; }
.lbl { position: absolute; left: 0; bottom: 0; font: 600 11.5px var(--ui); color: #fff; background: #8a909a; padding: 1px 7px; border-radius: 5px; opacity: 0; }
.adj { display: inline-flex; align-items: center; gap: 10px; padding: 6px 12px 6px 6px; border: 1px solid #ebe7de; border-radius: 12px; background: #fbfaf7; }
.adj-p { position: relative; width: 74px; height: 42px; }
.adj-p img { position: absolute; width: 60px; height: 34px; object-fit: cover; border-radius: 5px; border: 2px solid #fff; box-shadow: 0 2px 5px rgba(0,0,0,.2); }
.adj-t b { display: block; font: 600 13.5px var(--ui); } .adj-t em { display: block; font: 400 12px var(--ui); color: #8a877e; font-style: normal; }
.m-ub .adj { background: #fff; }
.mos { position: relative; display: flex; gap: 10px; padding: 8px 0 2px 32px; overflow: hidden; }
.mo { display: flex; align-items: center; gap: 1.5px; height: 26px; padding: 0 6px; border-radius: 6px; background: #f6f4ef; }
.mo i { display: block; width: 2px; border-radius: 1px; background: #8a877e; }
.mscan { position: absolute; top: 4px; bottom: 0; left: 32px; width: 3px; background: #d97757; box-shadow: 0 0 10px 2px rgba(217,119,87,.6); }
.aps { display: flex; gap: 6px; padding: 8px 0 2px 32px; }
.ap { width: 72px; height: 41px; object-fit: cover; border-radius: 5px; box-shadow: 0 1px 4px rgba(0,0,0,.2); opacity: 0; }
.noti { position: absolute; right: 14px; top: 34px; width: 340px; display: flex; gap: 10px; align-items: center; padding: 11px 13px; border-radius: 16px; z-index: 70;
  background: rgba(246,244,240,.88); backdrop-filter: blur(20px); box-shadow: 0 0 0 .5px rgba(0,0,0,.12), 0 12px 34px rgba(0,0,0,.18); font-size: 12.5px; opacity: 0; }
.noti b { display: block; font-size: 13px; } .noti span { color: #3d3d3a; } .noti em { margin-left: auto; align-self: flex-start; font-style: normal; color: #8a877e; font-size: 11.5px; }
.ghost { position: absolute; left: 0; top: 0; width: 120px; height: 70px; z-index: 80; opacity: 0; }
.ghost img { position: absolute; width: 100px; height: 56px; object-fit: cover; border-radius: 6px; border: 2px solid #fff; box-shadow: 0 6px 16px rgba(0,0,0,.3); }
.ghost img:nth-child(2) { left: 6px; top: 4px; } .ghost img:nth-child(3) { left: 12px; top: 8px; }
.ghost b { position: absolute; right: 0; top: -8px; width: 26px; height: 26px; border-radius: 50%; background: #ff3b30; color: #fff; display: grid; place-items: center; font: 700 13px var(--ui); }
"""
escribir_escena("05_clase", cuerpo, CSS)
a, b = ventana_escena("05_clase")
# el video real: la clase armada del Día 3 desde el segundo 56 (un equipo de IA que se arma frente a Dayanne)
T0 = 24.6
overlays("05_clase", [{"clip": "/home/dikay/Documentos/ai_challenge/Dia_03/Dia_03.mp4", "ss": 56.0, "t0": T0, "t1": round(b - a, 4),
                       "x": 100, "y": 120, "w": 1360, "h": 765, "r": 0}])

# T03 · «Para empezar, abrimos la app de Claude y le damos la carpeta de BizzCut. Le pedimos: prepara BizzCut para editar.
# Claude lee cómo funciona nuestro editor, instala lo que necesita y nos avisa cuando está listo, sin comandos…»
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import *  # noqa: F403

SAF = ico_color(46, "linear-gradient(#3fb6ff,#1a6dff)", '<svg width="34" height="34" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="#fff" stroke-width="1.4"/><path d="M15.5 8.5l-2.2 4.8-4.8 2.2 2.2-4.8z" fill="#fff"/></svg>')
NOT = ico_color(46, "linear-gradient(#fff6c8,#ffe066)", '<div style="position:absolute;left:8px;right:8px;top:14px;height:2px;background:#d8b740;box-shadow:0 7px 0 #d8b740,0 14px 0 #d8b740"></div>')
FOT = ico_color(46, "conic-gradient(#ff9500,#ffcc00,#34c759,#5ac8fa,#007aff,#af52de,#ff2d55,#ff9500)")
AJU = ico_color(46, "linear-gradient(#b8b8bd,#86868b)", '<svg width="30" height="30" viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="none" stroke="#fff" stroke-width="2.4" stroke-dasharray="2.5 1.6"/><circle cx="12" cy="12" r="3" fill="#fff"/></svg>')
DOCK = dock("dk", [("dk-fi", ico_finder(46)), ("dk-sa", SAF), ("dk-no", NOT), ("dk-fo", FOT), ("dk-cl", app_icon("claude", 46)), ("dk-aj", AJU)])

# diálogo de abrir carpeta (hoja de la app)
FILAS = [("bizzcut", True), ("Clientes", False), ("Facturas 2026", False), ("Fotos del local", False), ("Presentaciones", False)]
filas = "".join(f'<div class="dl-r" id="dl-r{k}">{carpeta_ico(18)}<span>{n}</span></div>' for k, (n, _) in enumerate(FILAS))
DIALOGO = (f'<div class="dlg" id="dlg"><div class="dl-side"><div class="dl-h">Favoritos</div><div class="dl-s">Escritorio</div>'
           f'<div class="dl-s on">Documentos</div><div class="dl-s">Descargas</div></div><div class="dl-main"><div class="dl-bar">'
           f'{carpeta_ico(16)}<b>Documentos</b></div><div class="dl-list">{filas}</div><div class="dl-bt"><span class="dl-b">Cancelar</span>'
           f'<span class="dl-b dl-b1" id="dl-ok">Abrir</span></div></div></div>')

HOME = (f'<div id="home">{saludo("greet")}'
        f'{composer("hc", "Describe una tarea de código o pide algo…", "Prepara BizzCut para editar", carpeta="bizzcut", carpeta_oculta=True).replace("ca-comp", "ca-comp home", 1)}'
        f'{DIALOGO}</div>')

items = items_preparar()
CHAT = chat("ch", items, composer("cc", "Responde a Claude…", carpeta="bizzcut"))
APP = claude_app("ca", HOME + f'<div id="chatw" style="opacity:0">{CHAT}</div>', nav="Chats", titulo="")
cuerpo = escena("s", 0, 0, pantalla("cam",
    f'<div id="mb">{menubar("mb1", "Finder", FINDER_MENUS, fecha=FECHA, hora=HORA)}</div>'
    f'<div id="mbc" style="opacity:0">{menubar("mb2", "Claude", ["Archivo", "Edición", "Visualización", "Ventana", "Ayuda"], fecha=FECHA, hora=HORA)}</div>'
    f'<div id="appw" style="opacity:0">{APP}</div>{DOCK}{CURSOR("cur")}'))
CSS = """
.dlg { position: absolute; left: 50%; top: 170px; width: 600px; height: 360px; margin-left: -300px; border-radius: 12px; background: #fff; display: flex; overflow: hidden; z-index: 20; opacity: 0;
  box-shadow: 0 0 0 .5px rgba(0,0,0,.25), 0 26px 70px rgba(0,0,0,.28); font-size: 13.5px; }
.dl-side { width: 150px; background: #f1f0ee; padding: 14px 10px; border-right: 1px solid #e3e3e3; }
.dl-h { font-size: 11px; font-weight: 700; color: #8d8b87; margin: 4px 6px 8px; }
.dl-s { padding: 6px 8px; border-radius: 6px; color: #2a2a2a; } .dl-s.on { background: rgba(0,0,0,.08); }
.dl-main { flex: 1; display: flex; flex-direction: column; }
.dl-bar { height: 44px; display: flex; align-items: center; gap: 8px; padding: 0 16px; border-bottom: 1px solid #ececec; }
.dl-list { flex: 1; padding: 8px; }
.dl-r { display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 6px; color: #2a2a2a; }
.dl-bt { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 16px; border-top: 1px solid #ececec; }
.dl-b { padding: 5px 16px; border-radius: 6px; border: 1px solid #d6d6d6; font-weight: 500; } .dl-b1 { background: #0a7aff; color: #fff; border-color: #0a7aff; }
"""
escribir_escena("03_preparar", cuerpo, CSS)

# T02 · «Hoy te presento BizzCut, nuestro editor de video con inteligencia artificial, y te muestro cómo usarlo de principio a fin.
# BizzCut es un editor de video distinto. Adentro tiene todo lo que necesita para editar como lo haría un editor profesional: las
# plantillas, los estilos que ya probamos y aprobamos y las instrucciones de cómo trabajamos. Tú pides y Claude edita con BizzCut.»
# BizzCut es el protagonista: la consola amarilla del estilo objeto-3d (la que eligió Dayanne), con cámara en movimiento.
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import *  # noqa: F403

LOGO = logo_bizzcut(150, "#111", "#FFD60A")
CHISPA = '<svg viewBox="0 0 24 24"><path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8z" fill="currentColor"/></svg>'
TH = "".join(f'<img src="assets/img/apoyo{k}.jpg"/>' for k in (2, 5, 6, 7))
EST = "".join(f'<span style="background:{c}">{n}</span>' for n, c in [("Casos", "#FF2E88"), ("Producto", "#2A55FF"), ("Tutorial", "#00A88F"),
                                                                      ("Reels", "#6E3BFF"), ("Promos", "#FF7A1A"), ("Imágenes", "#111")])
cuerpo = escena("s", 0, 0, f'''<div class="hz-hero" id="hero"><div class="hz-mundo" id="mundo">
  <div id="conw" style="position:absolute;left:1060px;top:70px;width:760px;height:1000px;transform-origin:380px 520px"><div id="con"></div></div>
  <div class="hz-wm" id="wm" style="left:130px;top:236px">{LOGO}<span>BizzCut</span></div>
  <div class="hz-sub" id="sub1" style="left:136px;top:430px;width:860px">Nuestro editor de video<br>con inteligencia artificial.</div>
  <div id="chips" style="position:absolute;left:136px;top:600px;display:flex;flex-wrap:wrap;gap:16px;width:880px">
    <span class="hz-chipk" id="ck1"><i></i>Prepararlo</span><span class="hz-chipk" id="ck2"><i></i>Editar una clase</span>
    <span class="hz-chipk" id="ck3"><i></i>Imágenes</span><span class="hz-chipk" id="ck4"><i></i>Promos</span></div>
  <div class="hz-ttl" id="t2" style="left:130px;top:200px;width:900px">Un editor<br><span class="bx">distinto.</span></div>
  <div class="hz-ttl" id="t3" style="left:130px;top:150px;width:940px;font-size:84px;letter-spacing:-3px">Adentro, todo lo de<br><span class="bx">un editor pro.</span></div>
  <div class="hz-card3" id="cd1" style="left:130px;top:470px;width:430px"><h4>PLANTILLAS</h4><b>Escenas listas</b><div class="cth">{TH}</div></div>
  <div class="hz-card3" id="cd2" style="left:600px;top:520px;width:420px"><h4>ESTILOS</h4><b>Probados y aprobados</b><div class="cest">{EST}</div></div>
  <div class="hz-card3" id="cd3" style="left:330px;top:770px;width:500px"><h4>INSTRUCCIONES</h4><b>Cómo trabajamos</b>
    <div class="cdoc"><i style="width:92%"></i><i style="width:78%"></i><i style="width:86%"></i><i style="width:60%"></i></div></div>
  <div class="hz-ttl" id="t4" style="left:130px;top:250px;width:940px">Tú pides.<br><span class="bx">Claude edita.</span></div>
  <div class="hz-cl-pill" id="clp" style="position:absolute;left:136px;top:560px">{CHISPA}con BizzCut</div>
  <div id="ord" style="position:absolute;left:0;top:0;width:1920px;height:1080px"></div>
  <div id="ccur" style="position:absolute;left:0;top:0;width:1920px;height:1080px"></div>
</div><div class="hz-grano"></div></div>''')
CSS = CSS_HERO + """
.cth { display: flex; gap: 10px; margin-top: 16px; } .cth img { width: 86px; height: 49px; object-fit: cover; border-radius: 8px; box-shadow: 0 2px 6px rgba(0,0,0,.2); }
.cest { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; } .cest span { color: #fff; font: 700 19px Inter; padding: 6px 14px; border-radius: 20px; }
.cdoc { margin-top: 16px; display: flex; flex-direction: column; gap: 10px; } .cdoc i { display: block; height: 10px; border-radius: 5px; background: #e6e3dc; }
#t2, #t3, #t4, #cd1, #cd2, #cd3, #clp, #sub1, #wm, #chips .hz-chipk { opacity: 0; }
"""
PREVIO = JS_O3D + r"""
const C = consola('#con', { rz: -24 });
C.cuerpo.style.setProperty('--rx', '46deg'); C.cuerpo.style.setProperty('--rz', '-24deg');
C.cuerpo.style.transform = 'rotateX(var(--rx)) rotateZ(var(--rz))';
orden(document.getElementById('ord'), 1010, 96, 'Edita mi clase', '#FF7A1A', -3);
document.getElementById('ord').firstElementChild.id = 'orden';
cursorClaude(document.getElementById('ccur'), 0, 0, '#FF7A1A');
document.getElementById('ccur').firstElementChild.id = 'clcur';
"""
escribir_escena("02_bizzcut", cuerpo, CSS, js_previo=PREVIO)

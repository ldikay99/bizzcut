# Tutorial de BizzCut (16:9) · piezas comunes.
# Cada escena: escenas/NN_nombre.py arma el HTML; escenas/NN_nombre.anim.js lo anima con el motor del kit.
# Tiempos: la voz continua (voz/palabras.json) entra con LEAD s de silencio; cada escena cubre [ini, fin) del video.
# En el JS, w("palabra", k) es el inicio LOCAL de la k-ésima palabra que empieza así dentro de la escena (wf: su final).
import html as H
import json
import os
import sys

KIT = "/home/dikay/Documentos/bizzcut/challenge/kit"
sys.path.insert(0, os.path.join(KIT, "componentes"))
from componentes import *  # noqa: E402,F403
from componentes import escribir as _escribir_kit  # noqa: E402

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
TUT = os.path.dirname(RAIZ)
LEAD = 0.5
FPS = 30
# cortes en tiempo de video (cuadros enteros a 30 fps), siempre en una pausa de la voz
CORTES = [("01_gancho", 0.0), ("02_bizzcut", 11.3), ("03_preparar", 33.4), ("04_estilos", 48.2), ("05_clase", 69.8),
          ("06_imagenes", 101.6), ("07_promo", 3868 / 30), ("08_revisar", 147.7), ("09_cierre", 5108 / 30)]
FIN = 184.0
PAL = json.load(open(os.path.join(TUT, "voz", "palabras.json"), encoding="utf-8"))
FECHA, HORA = "lun 14 dic", "4:12 p. m."


def ventana_escena(nombre):
    k = [c[0] for c in CORTES].index(nombre)
    a = CORTES[k][1]
    b = CORTES[k + 1][1] if k + 1 < len(CORTES) else FIN
    return a, b


def wpy(nombre, q, k=1, fin=False):
    """Tiempo local (s) de la k-ésima palabra que empieza por q, dentro de la escena (igual que w() en JS)."""
    import unicodedata, re as _re
    n = lambda t: _re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFD", t.lower()).encode("ascii", "ignore").decode())
    a, b = ventana_escena(nombre); c = 0
    for p in PAL:
        t0 = p[0] + LEAD - a
        if t0 < 0 or p[0] + LEAD >= b: continue
        if n(p[2]).startswith(n(q)):
            c += 1
            if c == k: return round((p[1] if fin else p[0]) + LEAD - a, 3)
    raise KeyError(q)


def escribir_escena(nombre, cuerpo, css="", ancho=1920, alto=1080, js_previo=""):
    a, b = ventana_escena(nombre)
    dur = round(round((b - a) * FPS) / FPS, 4)
    pal = [[round(p[0] + LEAD - a, 3), round(p[1] + LEAD - a, 3), p[2]] for p in PAL if a - 0.05 <= p[0] + LEAD < b]
    cab = (f"const DUR = {dur}, INI = {a};\nconst PAL = {json.dumps(pal, ensure_ascii=False)};\n"
           "const _n = (s) => s.toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-z0-9]/g, '');\n"
           "function w(q, k = 1, fin = false) { const qq = _n(q); let c = 0; for (const p of PAL) { if (_n(p[2]).startsWith(qq) && ++c === k) return fin ? p[1] : p[0]; } throw new Error('palabra ' + q + ' #' + k); }\n"
           "const wf = (q, k = 1) => w(q, k, true);\n"
           "function we(q, k = 1, fin = false) { const qq = _n(q); let c = 0; for (const p of PAL) { if (_n(p[2]) === qq && ++c === k) return fin ? p[1] : p[0]; } throw new Error('palabra exacta ' + q + ' #' + k); }\n")
    anim = open(os.path.join(AQUI, nombre + ".anim.js"), encoding="utf-8").read()
    open(os.path.join(AQUI, nombre + ".js"), "w", encoding="utf-8").write(cab + js_previo + "\n" + anim)
    cwd = os.getcwd()
    os.chdir(RAIZ)
    try:
        _escribir_kit(nombre, dur, cuerpo, CSS_BASE + css, ancho, alto)
    finally:
        os.chdir(cwd)
    return dur


def overlays(nombre, lista):
    """Videos reales que se incrustan después del render (ffmpeg), en px reales de 1920×1080 y tiempo local de la escena.
    lista: [{clip, ss, t0, t1, x, y, w, h, r}] → salida/<nombre>.overlays.json"""
    os.makedirs(os.path.join(RAIZ, "salida"), exist_ok=True)
    json.dump(lista, open(os.path.join(RAIZ, "salida", nombre + ".overlays.json"), "w"), indent=1)


esc = H.escape

# ---------------------------------------------------------------- íconos (trazo, 16×16)
def ic(path, s=16, sw=1.6, color="currentColor", fill="none"):
    return (f'<svg width="{s}" height="{s}" viewBox="0 0 24 24" fill="{fill}" stroke="{color}" stroke-width="{sw}" '
            f'stroke-linecap="round" stroke-linejoin="round">{path}</svg>')


I_CHAT = '<path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/>'
I_PROY = '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>'
I_ART = '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>'
I_CODE = '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>'
I_PLUS = '<path d="M12 5v14M5 12h14"/>'
I_SLID = '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'
I_UP = '<path d="M12 19V5M6 11l6-6 6 6"/>'
I_DOC = '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>'
I_FOLD = '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>'
I_PLAY = '<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>'
I_CHECK = '<path d="M5 12.5l4.5 4.5L19 7.5"/>'
I_TERM = '<path d="M5 8l4 4-4 4M12 16h7"/>'
I_IMG = '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>'
I_DL = '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'
I_CHEV = '<path d="M9 6l6 6-6 6"/>'
I_DOWN = '<path d="M6 9l6 6 6-6"/>'
I_SPARK = '<path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z"/>'
I_WAVE = '<path d="M3 12h2M7 8v8M11 5v14M15 9v6M19 11v2"/>'
I_EYE = '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'
I_BOOK = '<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 19a2 2 0 012-2h13"/>'
I_SEND = I_UP


def ok_ic(s=18):
    return f'<span class="okc" style="width:{s}px;height:{s}px">{ic(I_CHECK, int(s * .68), 3, "#fff")}</span>'


def spin_ic(s=16):
    return f'<span class="spn" style="width:{s}px;height:{s}px"></span>'


# ---------------------------------------------------------------- app de Claude (escritorio)
RECIENTES = ["Promo de BizzSound", "Imágenes de BizzCut para IG", "Clase del Día 3 con apoyos", "Reel con mis tomas",
             "Guion del tutorial", "Ideas de contenido diciembre"]


def claude_app(sid, main_html, nav="Code", recientes=RECIENTES, rec_on=None, titulo="", wid=None):
    navs = [("Chats", I_CHAT), ("Proyectos", I_PROY), ("Artefactos", I_ART), ("Code", I_CODE)]
    nv = "".join(f'<div class="ca-nv{" on" if n == nav else ""}" id="{sid}-nv-{n.lower()}">{ic(p, 16, 1.7)}<span>{n}</span></div>' for n, p in navs)
    rc = "".join(f'<div class="ca-rc{" on" if r == rec_on else ""}">{esc(r)}</div>' for r in recientes)
    return (f'<div class="capp" id="{wid or sid}">'
            f'<div class="ca-side"><div class="ca-top">{LIGHTS}<span class="ca-tog"></span></div>'
            f'<div class="ca-logo">Claude</div>'
            f'<div class="ca-new" id="{sid}-new"><span class="ca-plus">{ic(I_PLUS, 13, 2.6, "#fff")}</span>Nuevo chat</div>'
            f'<div class="ca-nav">{nv}</div><div class="ca-rh">Recientes</div><div id="{sid}-recs">{rc}</div>'
            f'<div class="ca-user"><span class="ca-av">D</span><div><b>Dayanne</b><em>Plan Max</em></div></div></div>'
            f'<div class="ca-main" id="{sid}-main"><div class="ca-title" id="{sid}-title">{esc(titulo)}</div>{main_html}</div></div>')


def composer(cid, placeholder="¿Qué editamos hoy?", texto="", carpeta="bizzcut", adjunto="", ancho=700, carpeta_oculta=False):
    """Caja de escritura. texto → .tw para M.type (#cid-tx). La carpeta se muestra como chip (#cid-fold)."""
    tx = f'<span class="tw" id="{cid}-tx">{esc(texto)}</span><span class="ca-caret" id="{cid}-caret"></span>' if texto else f'<span class="ca-caret" id="{cid}-caret"></span>'
    fold = (f'<span class="ca-chip" id="{cid}-fold"{" style=&quot;opacity:0&quot;" if False else ""}>{ic(I_FOLD, 13, 1.8)}{carpeta}</span>'
            if carpeta else "")
    if carpeta_oculta and carpeta:
        fold = (f'<span class="ca-chip" id="{cid}-fold"><span id="{cid}-f0">{ic(I_FOLD, 13, 1.8)}Seleccionar carpeta</span>'
                f'<span id="{cid}-f1" style="display:none">{ic(I_FOLD, 13, 1.8)}{carpeta}</span></span>')
    return (f'<div class="ca-comp" id="{cid}" style="width:{ancho}px"><div class="ca-adj" id="{cid}-adj">{adjunto}</div>'
            f'<div class="ca-in"><span class="ca-ph" id="{cid}-ph">{esc(placeholder)}</span>{tx}</div>'
            f'<div class="ca-tools"><span class="ca-tb">{ic(I_PLUS, 15, 1.8)}</span><span class="ca-tb">{ic(I_SLID, 15, 1.7)}</span>{fold}'
            f'<span class="ca-model">Opus 5.5 {ic(I_DOWN, 11, 2)}</span><span class="ca-send" id="{cid}-send">{ic(I_SEND, 15, 2.4, "#fff")}</span></div></div>')


def saludo(gid, texto="Buenas tardes, Dayanne"):
    return f'<div class="ca-greet" id="{gid}"><span class="ca-gl">{burst(34, "#d97757")}</span><h1>{esc(texto)}</h1></div>'


def chat(cid, items, comp_html, top=60, abajo=False):
    """Conversación. Por defecto crece hacia abajo desde arriba (chat nuevo); abajo=True la ancla sobre la caja y los
    mensajes nuevos empujan hacia arriba a los anteriores (como el scroll real en una conversación larga)."""
    st = "bottom:150px;justify-content:flex-end" if abajo else f"top:{top}px"
    return (f'<div class="ca-chat" id="{cid}"><div class="ca-msgs" id="{cid}-msgs" style="{st}">{"".join(items)}</div>'
            f'<div class="ca-cwrap">{comp_html}</div></div>')


def m_user(mid, texto, adjunto="", oculto=True):
    return f'<div class="m-u{" h" if oculto else ""}" id="{mid}"><div class="m-ub">{adjunto}{texto}</div></div>'


def m_claude(mid, html, oculto=True):
    return f'<div class="m-a{" h" if oculto else ""}" id="{mid}">{html}</div>'


def m_tool(mid, texto, icono=I_DOC, oculto=True, detalle="", hecho=False):
    d = f'<em>{detalle}</em>' if detalle else ""
    return (f'<div class="m-tool{" h" if oculto else ""}{" done" if hecho else ""}" id="{mid}"><span class="m-ti">{ic(icono, 14, 1.8)}</span><span>{texto}</span>{d}'
            f'<span class="m-st"><span class="spn" id="{mid}-sp"></span><span class="okc" id="{mid}-ok">{ic(I_CHECK, 10, 3.2, "#fff")}</span></span></div>')


def m_think(mid, texto="Pensando", oculto=True):
    return f'<div class="m-think{" h" if oculto else ""}" id="{mid}"><span class="m-tb" id="{mid}-b">{burst(20, "#d97757")}</span><span>{texto}…</span></div>'


def pasos(pid, filas, titulo=None, oculto=True, hecho=False):
    """Tarjeta de progreso: filas [(id, texto, meta, extra_html)]. Cada fila: spinner #id-sp → check #id-ok; meta #id-m."""
    h = f'<div class="ps-h">{burst(16, "#d97757")}<span>{titulo}</span></div>' if titulo else ""
    rows = "".join(f'<div class="ps-r{"" if hecho else " h"}{" done" if hecho else ""}" id="{i}"><div class="ps-l"><span class="ps-ic"><span class="spn" id="{i}-sp"></span>'
                   f'<span class="okc" id="{i}-ok">{ic(I_CHECK, 11, 3.2, "#fff")}</span></span><span class="ps-t">{t}</span>'
                   f'<span class="ps-m" id="{i}-m">{m}</span></div>{x}</div>' for i, t, m, x in filas)
    return f'<div class="m-ps{" h" if oculto else ""}" id="{pid}">{h}{rows}</div>'


def archivo_card(fid, nombre, meta, thumb=None, icono=I_PLAY, botones=("Abrir",), oculto=True, ancho=None, thumb_w=96):
    th = (f'<span class="fc-th" style="width:{thumb_w}px"><img src="{thumb}"/><span class="fc-pl">{ic(icono, 14, 2, "#fff")}</span></span>' if thumb
          else f'<span class="fc-ic">{ic(icono, 20, 1.6)}</span>')
    bt = "".join(f'<span class="fc-b{" fc-b1" if k == 0 else ""}" id="{fid}-b{k}">{b}</span>' for k, b in enumerate(botones))
    st = f' style="width:{ancho}px"' if ancho else ""
    return (f'<div class="m-fc{" h" if oculto else ""}" id="{fid}"{st}>{th}<div class="fc-tx"><b>{nombre}</b><em>{meta}</em></div>'
            f'<div class="fc-bs">{bt}</div></div>')


def estilo_chip(cid, texto, oculto=True):
    return f'<div class="m-sty{" h" if oculto else ""}" id="{cid}">{ic(I_BOOK, 13, 1.9)}<span>{texto}</span></div>'


# ---------------------------------------------------------------- escritorio de macOS
def dock(did, apps):
    """apps: [(id, html_icono)]."""
    its = "".join(f'<div class="dk-i" id="{i}">{h}<span class="dk-dot" id="{i}-dot"></span></div>' for i, h in apps)
    return f'<div class="dock" id="{did}">{its}</div>'


def ico_finder(s):
    return (f'<div class="appico" style="width:{s}px;height:{s}px;background:linear-gradient(90deg,#3d9df6 50%,#e8f1fb 50%)">'
            f'<svg width="{s * .7}" height="{s * .7}" viewBox="0 0 20 20"><path d="M10 2v16" stroke="#1d2b3a" stroke-width="1.2"/>'
            f'<circle cx="6" cy="7" r="1" fill="#1d2b3a"/><circle cx="14" cy="7" r="1" fill="#1d2b3a"/>'
            f'<path d="M5 13c3 2.4 7 2.4 10 0" stroke="#1d2b3a" stroke-width="1.2" fill="none"/></svg></div>')


def ico_color(s, bg, glyph=""):
    return f'<div class="appico" style="width:{s}px;height:{s}px;background:{bg}">{glyph}</div>'


def ico_bizzcut(s):
    return f'<div class="appico" style="width:{s}px;height:{s}px;background:#FFD60A">{logo_bizzcut(int(s * .7), "#111", "#FFD60A")}</div>'


def logo_bizzcut(s, color, fondo):
    return (f'<svg width="{s}" height="{s}" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="{color}"/>'
            f'<rect x="17" y="8" width="30" height="48" rx="7" fill="{fondo}"/><path d="M27 21v22l17-11z" fill="{color}"/>'
            f'<path d="M12 47L52 17" stroke="{color}" stroke-width="5" stroke-linecap="round"/>'
            f'<path d="M12 47L52 17" stroke="{fondo}" stroke-width="1.6" stroke-linecap="round"/></svg>')


def carpeta_ico(s=64, color="#56a6f2"):
    return (f'<svg width="{s}" height="{s * .8:.0f}" viewBox="0 0 20 16"><path d="M1 3a2 2 0 012-2h4.6l1.8 2H17a2 2 0 012 2v9a2 2 0 01-2 2H3a2 2 0 01-2-2z" fill="{color}" opacity=".75"/>'
            f'<path d="M1 5.5h18V14a2 2 0 01-2 2H3a2 2 0 01-2-2z" fill="{color}"/></svg>')


# ventana de Finder flotante con contenido libre
def finder_win(sid, titulo, contenido, caja, sel="Documentos", wid=None):
    return ventana(finder(sid, titulo, sel, contenido), caja, wid=wid or f"{sid}-win")


# reproductor (QuickTime) con hueco para el video real: rect lógico del video
def quicktime(qid, titulo, poster, caja, video_rect):
    x, y, w, h = caja
    vx, vy, vw, vh = video_rect   # relativo a la ventana
    return (f'<div class="qt" id="{qid}" style="left:{x}px;top:{y}px;width:{w}px;height:{h}px">'
            f'<div class="qt-bar">{LIGHTS}<span class="qt-t">{esc(titulo)}</span></div>'
            f'<img class="qt-v" id="{qid}-v" src="{poster}" style="left:{vx}px;top:{vy}px;width:{vw}px;height:{vh}px"/>'
            f'<div class="qt-ctl" id="{qid}-ctl"><span>{ic(I_PLAY, 16, 2, "#fff")}</span><i><b id="{qid}-prog"></b></i><em id="{qid}-tc">0:00</em></div></div>')


CSS_BASE = r"""
@font-face { font-family: "Inter"; src: url("fonts/inter-400.woff2"); font-weight: 400; }
@font-face { font-family: "Inter"; src: url("fonts/inter-500.woff2"); font-weight: 500; }
@font-face { font-family: "Inter"; src: url("fonts/inter-600.woff2"); font-weight: 600; }
@font-face { font-family: "Inter"; src: url("fonts/inter-700.woff2"); font-weight: 700; }
@font-face { font-family: "Mono"; src: url("fonts/jbmono-400.woff2"); font-weight: 400; }
@font-face { font-family: "Mono"; src: url("fonts/jbmono-600.woff2"); font-weight: 600; }
#root .h { display: none; }
.done .spn { opacity: 0; } .done .okc { opacity: 1 !important; }
.wall { background: radial-gradient(120% 90% at 30% 20%, #f3e6d3 0%, #e7d6c1 45%, #cfd8d2 100%); }
/* ---------- app de Claude ---------- */
.capp { position: absolute; left: 0; top: 24px; width: 1536px; height: 840px; background: #faf9f5; display: flex; font-family: var(--ui); color: #1f1e1d; z-index: 10; overflow: hidden; }
.ca-side { width: 250px; flex: none; background: #f3f1ea; border-right: 1px solid #e6e2d8; display: flex; flex-direction: column; padding: 12px 12px; font-size: 14px; position: relative; }
.ca-top { display: flex; align-items: center; gap: 70px; padding: 4px 6px 14px; }
.ca-tog { width: 17px; height: 14px; border: 1.6px solid #8a877e; border-radius: 3.5px; position: relative; }
.ca-tog::after { content: ""; position: absolute; left: 4px; top: 0; bottom: 0; border-left: 1.6px solid #8a877e; }
.ca-logo { font-family: "Serif"; font-size: 22px; font-weight: 500; letter-spacing: -.01em; padding: 2px 8px 14px; }
.ca-new { display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 9px; color: #c2603e; font-weight: 600; }
.ca-plus { width: 22px; height: 22px; border-radius: 50%; background: #d97757; display: grid; place-items: center; }
.ca-nav { display: flex; flex-direction: column; gap: 2px; margin: 8px 0 14px; }
.ca-nv { display: flex; align-items: center; gap: 11px; padding: 7px 8px; border-radius: 8px; color: #3d3d3a; }
.ca-nv.on { background: #e8e4d8; color: #1f1e1d; font-weight: 600; }
.ca-rh { font-size: 12px; color: #8a877e; padding: 6px 8px; font-weight: 500; }
.ca-rc { padding: 6px 8px; color: #3d3d3a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; border-radius: 7px; font-size: 13.5px; }
.ca-rc.on { background: #e8e4d8; color: #1f1e1d; }
.ca-user { margin-top: auto; display: flex; align-items: center; gap: 10px; padding: 12px 8px 4px; border-top: 1px solid #e6e2d8; }
.ca-user b { display: block; font-size: 14px; font-weight: 600; } .ca-user em { display: block; font-style: normal; font-size: 12px; color: #8a877e; }
.ca-av { width: 30px; height: 30px; border-radius: 50%; background: #5b3a29; color: #fff; display: grid; place-items: center; font-weight: 600; font-size: 13px; flex: none; }
.ca-main { flex: 1; position: relative; min-width: 0; }
.ca-title { position: absolute; left: 0; right: 0; top: 0; height: 46px; display: flex; align-items: center; justify-content: center; font-size: 14px; color: #3d3d3a; font-weight: 500; }
.ca-greet { position: absolute; left: 0; right: 0; top: 250px; display: flex; align-items: center; justify-content: center; gap: 14px; }
.ca-greet h1 { font-family: "Serif"; font-weight: 500; font-size: 40px; letter-spacing: -.015em; color: #2b2a27; }
.ca-comp { position: absolute; background: #fff; border: 1px solid #e3dfd3; border-radius: 20px; padding: 14px 16px 10px;
  box-shadow: 0 4px 18px rgba(60, 40, 20, .06); }
.ca-comp.home { left: 50%; top: 322px; transform: translateX(-50%); }
.ca-in { position: relative; min-height: 46px; font-size: 16.5px; line-height: 1.5; color: #1f1e1d; }
.ca-ph { position: absolute; left: 0; top: 0; color: #9b988f; white-space: nowrap; }
.ca-caret { display: inline-block; width: 1.6px; height: 1.15em; background: #1f1e1d; vertical-align: -.2em; opacity: 0; }
.ca-tools { display: flex; align-items: center; gap: 8px; margin-top: 6px; }
.ca-tb { width: 32px; height: 32px; border-radius: 9px; border: 1px solid #e8e5dc; display: grid; place-items: center; color: #6b6a64; }
.ca-chip { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 11px; border-radius: 9px; border: 1px solid #e8e5dc; color: #3d3d3a; font-size: 13.5px; font-weight: 500; background: #faf9f5; }
.ca-model { margin-left: auto; font-size: 13.5px; color: #6b6a64; display: flex; align-items: center; gap: 4px; }
.ca-send { width: 34px; height: 34px; border-radius: 10px; background: #d97757; display: grid; place-items: center; }
.ca-adj:empty { display: none; }
.ca-adj { margin-bottom: 10px; display: flex; gap: 8px; }
.ca-chat { position: absolute; inset: 0; clip-path: inset(46px 0 0 0); }
.ca-msgs { position: absolute; left: 50%; width: 740px; margin-left: -370px; display: flex; flex-direction: column; gap: 14px; }
.ca-cwrap { position: absolute; left: 50%; bottom: 24px; transform: translateX(-50%); }
.ca-cwrap .ca-comp { position: relative; }
.m-u { display: flex; justify-content: flex-end; }
.m-ub { max-width: 600px; background: #f0eee6; border-radius: 16px; padding: 10px 15px; font-size: 15.5px; line-height: 1.5; }
.m-a { font-family: "Serif"; font-size: 17px; line-height: 1.55; color: #1f1e1d; }
.m-a b { font-weight: 500; color: #000; }
.m-tool { align-self: flex-start; display: flex; align-items: center; gap: 9px; padding: 7px 11px; border: 1px solid #e8e5dc; border-radius: 10px; background: #fff; font-size: 13.5px; color: #4a4944; }
.m-tool em { font-style: normal; color: #9b988f; font-size: 12.5px; }
.m-ti { color: #8a877e; display: grid; }
.m-st { position: relative; width: 16px; height: 16px; margin-left: 4px; }
.m-st > * { position: absolute; inset: 0; }
.spn { display: inline-block; border-radius: 50%; border: 2.2px solid #ece7dd; border-top-color: #d97757; box-sizing: border-box; }
.m-st .spn { width: 16px; height: 16px; }
.okc { display: inline-grid; place-items: center; border-radius: 50%; background: #2f9e5b; opacity: 0; }
.m-st .okc { width: 16px; height: 16px; }
.m-think { display: flex; align-items: center; gap: 10px; font-size: 14.5px; color: #8a877e; font-family: var(--ui); }
.m-tb { display: grid; width: 20px; height: 20px; }
.m-ps { background: #fff; border: 1px solid #e8e4da; border-radius: 14px; padding: 4px 16px; box-shadow: 0 2px 12px rgba(60, 40, 20, .05); font-family: var(--ui); }
.ps-h { display: flex; align-items: center; gap: 9px; font-size: 14px; font-weight: 600; padding: 10px 0 6px; color: #2b2a27; }
.ps-r { border-top: 1px solid #f1eee7; padding: 10px 0; }
.ps-h + .ps-r { border-top: 0; }
.ps-l { display: flex; align-items: center; gap: 12px; font-size: 15px; font-weight: 500; color: #2b2a27; }
.ps-ic { position: relative; width: 20px; height: 20px; flex: none; }
.ps-ic > * { position: absolute; inset: 0; width: 20px; height: 20px; }
.ps-m { margin-left: auto; font: 500 13px var(--mono); color: #8a877e; }
.m-fc { align-self: flex-start; display: flex; align-items: center; gap: 14px; padding: 10px; padding-right: 14px; border: 1px solid #e8e4da; border-radius: 14px; background: #fff; box-shadow: 0 2px 12px rgba(60, 40, 20, .05); font-family: var(--ui); }
.fc-th { position: relative; height: 56px; border-radius: 8px; overflow: hidden; background: #222; flex: none; }
.fc-th img { width: 100%; height: 100%; object-fit: cover; display: block; }
.fc-pl { position: absolute; right: 5px; bottom: 5px; width: 22px; height: 22px; border-radius: 50%; background: rgba(0, 0, 0, .55); display: grid; place-items: center; }
.fc-ic { width: 44px; height: 44px; border-radius: 10px; background: #f3f1ea; display: grid; place-items: center; color: #6b6a64; flex: none; }
.fc-tx b { display: block; font-size: 15px; font-weight: 600; } .fc-tx em { display: block; font-style: normal; font-size: 12.5px; color: #8a877e; margin-top: 2px; }
.fc-bs { margin-left: 18px; display: flex; gap: 6px; }
.fc-b { padding: 6px 12px; border-radius: 8px; font-size: 13px; font-weight: 600; border: 1px solid #dedad0; color: #3d3d3a; }
.fc-b1 { background: #1f1e1d; color: #fff; border-color: #1f1e1d; }
.m-sty { align-self: flex-start; display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 999px; background: #fbeee8; color: #b4532f; font-size: 13.5px; font-weight: 600; font-family: var(--ui); }
/* ---------- dock ---------- */
.dock { position: absolute; left: 50%; bottom: 8px; transform: translateX(-50%); display: flex; gap: 8px; padding: 7px 9px 9px; border-radius: 20px;
  background: rgba(246, 243, 240, .55); backdrop-filter: blur(20px) saturate(160%); box-shadow: 0 0 0 .5px rgba(0, 0, 0, .14), 0 10px 30px rgba(0, 0, 0, .14); z-index: 40; }
.dk-i { position: relative; transform-origin: 50% 100%; }
.dk-dot { position: absolute; left: 50%; bottom: -6px; width: 4px; height: 4px; margin-left: -2px; border-radius: 50%; background: #2b2b2b; opacity: 0; }
/* ---------- reproductor ---------- */
.qt { position: absolute; background: #1c1c1e; border-radius: 10px; overflow: hidden; z-index: 60;
  box-shadow: 0 0 0 .5px rgba(0, 0, 0, .6), inset 0 0 0 .5px rgba(255, 255, 255, .14), 0 30px 80px rgba(0, 0, 0, .45); }
.qt-bar { height: 30px; display: flex; align-items: center; padding: 0 12px; gap: 12px; background: #2a2a2c; }
.qt-t { position: absolute; left: 0; right: 0; text-align: center; font-size: 13px; color: #d8d8dc; font-weight: 500; pointer-events: none; }
.qt-v { position: absolute; object-fit: cover; display: block; background: #000; }
.qt-ctl { position: absolute; left: 50%; bottom: 16px; width: 360px; margin-left: -180px; height: 40px; border-radius: 12px; background: rgba(40, 40, 44, .72);
  backdrop-filter: blur(10px); display: flex; align-items: center; gap: 12px; padding: 0 14px; color: #fff; opacity: 0; }
.qt-ctl i { flex: 1; height: 4px; border-radius: 2px; background: rgba(255, 255, 255, .3); overflow: hidden; display: block; }
.qt-ctl i b { display: block; height: 100%; width: 100%; background: #fff; transform: scaleX(.02); transform-origin: 0 50%; }
.qt-ctl em { font-style: normal; font: 500 12px var(--mono); }
/* ---------- piezas sueltas ---------- */
.thumb { position: absolute; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0, 0, 0, .25); background: #222; }
.thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
"""


LISTO = ('<b>BizzCut está listo para editar.</b> Ya conozco sus plantillas, sus seis estilos y cómo trabajan. '
         'Puedo armar clases y reels con tus tomas, crear imágenes y hacer promos animadas. ¿Qué editamos hoy?')


def items_preparar(oculto=True):
    """La conversación de «Prepara BizzCut para editar» (escena 3); oculto=False: ya terminada (fondo de la escena 4)."""
    o = oculto
    return [m_user("u1", "Prepara BizzCut para editar", oculto=False),
            m_tool("t1", "Leyó <b>CLAUDE.md</b>", I_DOC, detalle="cómo trabaja el editor", oculto=o, hecho=not o),
            m_tool("t2", "Leyó <b>README.md</b>", I_DOC, detalle="qué trae BizzCut", oculto=o, hecho=not o),
            m_tool("t3", "Leyó las <b>6 fichas de estilos</b>", I_BOOK, detalle="reglas de cada pieza", oculto=o, hecho=not o),
            pasos("ps", [("p1", "Herramientas de video", "ffmpeg · whisper", ""),
                         ("p2", "Motor de animación y render", "listo", ""),
                         ("p3", "Fuentes y plantillas", "6 estilos", "")], titulo="Instalando lo que necesita", oculto=o, hecho=not o),
            m_claude("a1", LISTO, oculto=o),
            f'<div class="okpill{" h" if o else ""}" id="okp">{ok_ic(18)}<span>BizzCut listo</span></div>']


CSS_BASE += """
.okpill { align-self: flex-start; display: inline-flex; align-items: center; gap: 8px; padding: 7px 14px 7px 8px; border-radius: 999px; background: #eaf6ee; color: #23784a; font: 600 14px var(--ui); }
.okpill .okc { opacity: 1; }
.ca-chip span { display: inline-flex; align-items: center; gap: 6px; }
"""


# ---------------------------------------------------------------- héroe: BizzCut como objeto 3D (estilo objeto-3d aprobado)
O3D = "/home/dikay/Documentos/bizzcut/kit/estilos/objeto-3d"
JS_O3D = open(os.path.join(O3D, "comun.js"), encoding="utf-8").read() + "\n" + open(os.path.join(O3D, "disp.js"), encoding="utf-8").read() + r"""
// consola amarilla aprobada (negra con naranja) dentro de #con; devuelve {esc, cuerpo, tapa, pads:{CORTE:el,…}, perillas}
function consola(sel, extra) {
  const el = document.querySelector(sel);
  const tapa = bizzcut(el, Object.assign({ x: 0, y: 0, escala: 1, rx: 46, rz: -24, cuerpo: '#1b1b20', canto: '#0c0c0f', pad: '#2b2b32', acento: '#FF7A1A',
    pant: '#0f0f13', tinta: '#f2f2f4', gris: '#8a8a94', lit: [], perilla: -1, leds: 10, sombra: .45, estado: '−38 s DE SILENCIOS' }, extra || {}));
  const cuerpo = tapa.parentElement, esc = cuerpo.parentElement;
  const pads = {};
  tapa.querySelectorAll('div').forEach((d) => { if (/^(CORTE|ZOOM|SUBS|FX|B-ROLL|SFX|MÚSICA|EXPORTAR)$/.test(d.textContent) && d.style.height === '96px') pads[d.textContent] = d; });
  Object.entries(pads).forEach(([n, d]) => { d.id = 'pad-' + n.replace(/[^A-Z]/g, ''); });
  cuerpo.id = 'con-cuerpo'; esc.id = 'con-esc';
  return { esc, cuerpo, tapa, pads };
}
"""
CSS_HERO = """
.hz-hero { position: absolute; inset: 0; overflow: hidden; background: radial-gradient(120% 90% at 72% 60%, #FFE45C 0%, #FFD60A 45%, #FFB800 100%); font-family: "Inter"; color: #111; }
.hz-grano { position: absolute; inset: 0; pointer-events: none; opacity: .05; mix-blend-mode: overlay;
 background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='240' height='240' filter='url(%23n)'/></svg>"); }
.hz-mundo { position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; transform-origin: 0 0; }
.hz-wm { position: absolute; display: flex; align-items: center; gap: 26px; font: 800 150px/1 Jakarta; letter-spacing: -6px; }
.hz-wm svg { width: 150px; height: 150px; }
.hz-cl-pill { display: inline-flex; align-items: center; gap: 12px; font: 600 30px Inter; border: 2.5px solid #111; border-radius: 40px; padding: 12px 26px; }
.hz-cl-pill svg { width: 28px; height: 28px; color: #E0582B; }
.hz-ttl { position: absolute; font: 800 104px/.98 Jakarta; letter-spacing: -4px; }
.hz-ttl span.bx { display: inline-block; background: #111; color: #FFD60A; padding: 0 24px 12px; border-radius: 22px; margin-top: 10px; transform: rotate(-2deg); }
.hz-sub { position: absolute; font: 600 46px/1.25 Inter; color: #3b3305; }
.hz-chipk { display: inline-flex; align-items: center; gap: 12px; background: #111; color: #fff; font: 700 30px Inter; padding: 14px 26px; border-radius: 40px; box-shadow: 0 18px 40px rgba(80,50,0,.3); }
.hz-chipk i { width: 14px; height: 14px; border-radius: 50%; background: #FF7A1A; display: block; }
.hz-card3 { position: absolute; background: #fff; border-radius: 30px; box-shadow: 0 30px 60px -16px rgba(80,50,0,.45); padding: 24px 28px; }
.hz-card3 h4 { font: 600 16px Mono; letter-spacing: .16em; color: #8a8c95; margin-bottom: 8px; }
.hz-card3 b { display: block; font: 800 44px/1.05 Jakarta; letter-spacing: -1.5px; color: #111; }
"""

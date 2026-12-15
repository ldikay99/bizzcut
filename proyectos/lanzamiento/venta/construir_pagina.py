#!/usr/bin/env python3
"""Arma pagina-de-venta.html: un solo archivo, con las imágenes y el video adentro.
Uso: python3 construir_pagina.py [carpeta de bizzcut-estudio]
Todo lo que muestra sale del producto armado: piezas de muestras/, paneles y conteos reales. El precio y el enlace
de compra son espacios por completar (busca PRECIO y ENLACE_DE_COMPRA en este archivo)."""
import base64, glob, json, os, re, sys

AQUI = os.path.dirname(os.path.abspath(__file__))
EST = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(AQUI, "../../../../bizzcut-estudio"))
PROD, CAPA, PAQ = os.path.join(EST, "producto"), os.path.join(EST, "fabrica/capa"), os.path.join(EST, "paquetes")

PRECIO = "[PRECIO]"                    # ← por completar
PRECIO_SONIDOS = "[PRECIO CON SONIDOS]"  # ← por completar
ENLACE_DE_COMPRA = "#"                 # ← enlace de Whop o Gumroad
CONTACTO = "[CORREO O CANAL DE SOPORTE]"

def b64(ruta, tipo):
    return f"data:{tipo};base64," + base64.b64encode(open(ruta, "rb").read()).decode()
img = lambda rel: b64(os.path.join(CAPA, rel), "image/jpeg")
mini = lambda n: img(f"docs/presentacion/img/{n}.jpg")
panel = lambda n: img(f"docs/presentacion/paneles/{n}.jpg")
fuente = lambda n: b64(os.path.join(PROD, "kit/estilos/objeto-3d/fuentes", n), "font/woff2")

# conteos reales
skills = len(glob.glob(os.path.join(PROD, ".claude/skills/*/SKILL.md")))
agentes = len(glob.glob(os.path.join(PROD, ".claude/agents/*.md")))
estilos = len([d for d in glob.glob(os.path.join(PROD, "kit/estilos/*/")) if os.path.basename(d.rstrip("/")) != "comun"])
graficos = len(glob.glob(os.path.join(PROD, "kit/estilos/*/referencia.jpg")))
ideas = sum(len(re.findall(r"(?m)^\| \d+ \|", open(f, encoding="utf-8").read())) for f in glob.glob(os.path.join(PROD, "docs/ideas/*.md")))
efectos = musica = 0
cs = os.path.join(PAQ, "CONTENIDO_SONIDOS.txt")
if os.path.exists(cs) and glob.glob(os.path.join(PAQ, "*-con-sonidos.zip")):
    d = dict(p.split("=") for p in open(cs).read().split()); efectos, musica = int(d["efectos"]), int(d["musica"])
video = os.path.join(AQUI, "media/cartel_540.mp4")
video_tag = (f'<video autoplay muted loop playsinline poster="{mini("video5")}" src="{b64(video, "video/mp4")}"></video>'
             if os.path.exists(video) else f'<img src="{mini("video5")}" alt="Último fotograma del video de muestra">')

galeria = "".join(f'<img loading="lazy" src="{mini(n)}" alt="Pieza de ejemplo: {t}">' for n, t in [
    ("cafeteria", "cafetería"), ("floristeria", "floristería"), ("jugos", "jugos"), ("gimnasio", "gimnasio"),
    ("panaderia", "panadería"), ("navidad", "campaña de Navidad"), ("veterinaria", "veterinaria"), ("dental", "clínica dental")])
refs = "".join(f'<img loading="lazy" src="{mini("ref_" + n)}" alt="Estilo {n}">' for n in
               ["editorial-suizo", "cuaderno-marcador", "datos-historia", "papel-recortado", "semitono-retro", "interfaz-ampliada", "isometrico"]
               if os.path.exists(os.path.join(CAPA, f"docs/presentacion/img/ref_{n}.jpg")))

sonidos_bloque = ""
if efectos:
    con_musica = f" y {musica} piezas de música original (en una descarga aparte, más liviana)" if musica else ""
    sonidos_bloque = f"""
<section class="sec claro"><div class="col">
  <h2>Y si quieres que suene</h2>
  <p class="bajada">La edición con sonidos suma un banco propio de <b>{efectos} efectos</b>{con_musica}: golpes, whooshes, papel, clics y pops, cada uno puesto en su fotograma. Puedes usarlos en tus videos y en los de tus clientes. No se pueden revender sueltos.</p>
</div></section>"""
precio_sonidos = f"""<div class="caja"><h3>Con sonidos</h3><p class="precio">{PRECIO_SONIDOS}</p><p>Todo lo anterior, más el banco de {efectos} efectos{f" y {musica} piezas de música" if musica else ""}.</p><a class="boton" href="{ENLACE_DE_COMPRA}">Quiero esta</a></div>""" if efectos else ""

FAQ = [
 ("¿Necesito saber diseñar o programar?", "No. Le escribes a tu IA lo que quieres, como le escribirías a un diseñador. Sí necesitas poder abrir una terminal y copiar una línea para instalar; la guía lo explica paso a paso."),
 ("¿Qué IA necesito? ¿Viene incluida?", "No viene incluida. Necesitas una IA que trabaje dentro de tu computador: que lea archivos y ejecute comandos. BizzCut se hizo y se probó con Claude Code; también trae instrucciones para Codex, Gemini CLI y Cursor. Esa IA se paga aparte, a su proveedor. Un chat en el navegador no sirve."),
 ("¿En qué computador funciona?", "macOS, Linux y Windows con WSL. No hace falta tarjeta gráfica; con 8 GB de memoria alcanza. La instalación y las piezas de esta página se probaron en Linux. En macOS y en Windows con WSL sigue los mismos pasos, pero todavía no la hemos probado en equipos reales: si no logras instalarla, aplica la política de reembolso."),
 ("¿Cuánto tarda?", "Medido en un computador de escritorio de 8 hilos y sin tarjeta gráfica dedicada al render: instalar, entre minuto y medio y tres minutos y medio; una imagen, de 3 a 5 segundos de cálculo; un video de 6 segundos, __TVIDEO__. A eso súmale lo que tu IA tarda en pensar y revisar: cuenta de 1 a 3 minutos por imagen."),
 ("¿Edita mis videos grabados? ¿Hace fotos de personas?", "No. BizzCut hace piezas gráficas: imágenes y videos animados sin personas. No corta tomas, no pone subtítulos sobre alguien hablando, no genera fotos realistas de gente ni clona voces."),
 ("¿Las piezas se parecen todas?", f"El estilo de letras de material es reconocible, y por eso trae {graficos} estilos gráficos más y te deja crear los tuyos. Tu marca, tus colores y tu texto cambian cada pieza." if graficos else "El estilo es reconocible. Tu marca, tus colores y tu texto cambian cada pieza, y puedes pedirle a tu IA materiales, íconos y fondos nuevos."),
 ("¿Puedo usarlo para mis clientes?", "Sí. Puedes hacer contenido para terceros y cobrar por ese servicio. Lo que no puedes es revender o compartir BizzCut."),
 ("¿Mis archivos se suben a algún lado?", "BizzCut no sube nada: las piezas se calculan en tu computador. Tu IA sí envía a su proveedor lo que le escribes y los archivos que lee, según sus propias condiciones."),
 ("¿Y si no me funciona?", "Trae un comando de diagnóstico que dice qué falta y cómo arreglarlo. Si aun así no logras tu primera pieza, aplica la política de reembolso."),
]

css = """
@font-face{font-family:Jak;font-weight:800;src:url(%s) format('woff2')}@font-face{font-family:Int;font-weight:400;src:url(%s) format('woff2')}@font-face{font-family:Int;font-weight:600;src:url(%s) format('woff2')}
*{box-sizing:border-box;margin:0}html{scroll-behavior:smooth}
body{font:400 18px/1.55 Int,system-ui,sans-serif;color:#2a1a0c;background:#fff8ec;-webkit-font-smoothing:antialiased}
img,video{max-width:100%%;display:block}
h1,h2,h3{font-family:Jak,system-ui,sans-serif;font-weight:800;letter-spacing:-.03em;line-height:1.05;text-wrap:balance}
h1{font-size:clamp(40px,7vw,84px)}h2{font-size:clamp(32px,5vw,58px)}h3{font-size:24px}
.col{max-width:1120px;margin:0 auto;padding:0 22px}.angosta{max-width:760px}
.sec{padding:clamp(56px,9vw,110px) 0}.claro{background:#fff}.sol{background:#ffb703}.tinta{background:#241003;color:#fff3dc}
.bajada{font-size:clamp(19px,2.3vw,24px);max-width:680px;margin-top:18px;text-wrap:pretty}
.centro{text-align:center}.centro .bajada{margin-left:auto;margin-right:auto}
.heroe{padding:28px 0 0;background:#ffb703}.heroe img{border-radius:22px;box-shadow:0 30px 60px -30px rgba(120,60,0,.6)}
.heroe .txt{padding:clamp(34px,6vw,64px) 0 clamp(44px,7vw,80px)}
.boton{display:inline-block;margin-top:28px;padding:18px 34px;border-radius:999px;background:#241003;color:#fff;font:600 19px Int,system-ui;text-decoration:none}
.boton:hover{background:#000}.boton.luz{background:#ffb703;color:#241003}
.chico{font-size:15px;opacity:.75;margin-top:14px}
.pasos{display:grid;grid-template-columns:repeat(3,1fr);gap:22px;margin-top:44px}
.paso{background:#fff8ec;border-radius:22px;padding:28px}.paso b{display:block;font:800 54px Jak;color:#ff6a1a;line-height:1}.paso h3{margin:10px 0 8px}
.paso code,.cita{display:block;margin-top:14px;padding:14px 16px;border-radius:12px;background:#241003;color:#ffe9c4;font:500 15px/1.45 ui-monospace,Menlo,monospace;overflow-wrap:anywhere}
.cita{font:400 18px/1.5 Int;background:#fff;color:#2a1a0c;border-left:6px solid #ff6a1a;border-radius:6px 14px 14px 6px}
.galeria{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-top:44px}.galeria img{border-radius:18px;box-shadow:0 18px 30px -18px rgba(60,30,0,.5)}
.refs{display:flex;flex-wrap:wrap;justify-content:center}.refs img{border-radius:12px;width:calc(25%% - 12px)}
.panel{border-radius:22px;margin-top:40px;box-shadow:0 30px 50px -34px rgba(60,30,0,.55)}
.dos{display:grid;grid-template-columns:1.2fr .8fr;gap:44px;align-items:center}.dos video,.dos img{border-radius:28px;max-height:640px;margin:0 auto;box-shadow:0 30px 50px -30px rgba(0,0,0,.6)}
.lista{list-style:none;padding:0;margin-top:26px;display:grid;gap:14px}.lista li{padding-left:34px;position:relative}.lista li:before{content:'';position:absolute;left:0;top:.42em;width:16px;height:16px;border-radius:50%%;background:#ff6a1a}
.no li:before{background:none;border:3px solid #b9a58c}
.cajas{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:22px;margin-top:44px}.caja{background:#fff;color:#2a1a0c;border-radius:24px;padding:34px;text-align:left}
.precio{font:800 46px Jak;margin:12px 0;letter-spacing:-.03em}
details{border-bottom:1px solid #ecdcc2;padding:20px 0}summary{font:600 20px Int;cursor:pointer;list-style:none;display:flex;justify-content:space-between;gap:16px}summary:after{content:'+';font:400 28px/1 Int;color:#ff6a1a}details[open] summary:after{content:'–'}details p{margin-top:12px;max-width:680px}
footer{padding:44px 0;font-size:14px;opacity:.8}
@media(max-width:860px){.pasos{grid-template-columns:1fr}.galeria{grid-template-columns:repeat(2,1fr)}.refs img{width:calc(50%% - 8px)}.dos{grid-template-columns:1fr}body{font-size:17px}}
""" % (fuente("jakarta-800.woff2"), fuente("inter-400.woff2"), fuente("inter-600.woff2"))

html = f"""<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>BizzCut · Tú lo pides y sale así</title>
<meta name="description" content="Un estudio de contenido que maneja tu IA: le escribes una frase y hace la imagen o el video con tu marca.">
<style>{css}</style></head><body>

<header class="heroe"><div class="col">
  <img src="{panel('portada')}" alt="BizzCut: piezas de ejemplo para una cafetería, una floristería, una panadería y más">
  <div class="txt angosta">
    <h1>Le escribes una frase. Sale la pieza.</h1>
    <p class="bajada">BizzCut es un estudio de contenido que maneja tu IA. Tú pides; ella hace la imagen o el video con tu marca y te lo entrega revisado.</p>
    <a class="boton" href="#precio">Ver qué incluye</a>
    <p class="chico">Todo lo que ves en esta página se hizo con BizzCut. Los negocios son inventados; las piezas, no.</p>
  </div>
</div></header>

<section class="sec claro"><div class="col centro">
  <h2>Así se pide</h2>
  <div class="pasos" style="text-align:left">
    <div class="paso"><b>1</b><h3>Instalas</h3><p>Una línea en la terminal. No pide contraseña y todo queda dentro de la carpeta.</p><code>./instalar.sh</code></div>
    <div class="paso"><b>2</b><h3>Dices quién eres</h3><p>Nombre, colores y logo. Una sola vez.</p><div class="cita">«Mi negocio se llama Huellitas y mis colores son verde y amarillo.»</div></div>
    <div class="paso"><b>3</b><h3>Pides</h3><p>Como le escribirías a un diseñador.</p><div class="cita">«Una historia para el 2x1 en capuchinos de hoy, con letras de chocolate.»</div></div>
  </div>
</div></section>

<section class="sec"><div class="col centro">
  <h2>Las palabras son objetos</h2>
  <p class="bajada">CAFÉ es de chocolate. FRUTA tiene pulpa. La oferta está escrita a mano. Nada de esto viene de un banco de fotos: se calcula en tu computador, y por eso el texto sale exacto.</p>
  <div class="galeria">{galeria}</div>
</div></section>

<section class="sec claro"><div class="col">
  <h2>Tu marca, una sola vez</h2>
  <p class="bajada">Desde ahí, cada pieza sale con tu nombre, tu logo y tu forma de hablar. ¿Haces contenido para otros? Guarda una marca por cliente.</p>
  <img class="panel" loading="lazy" src="{panel('marca')}" alt="La misma oferta con cuatro marcas distintas">
</div></section>

<section class="sec"><div class="col">
  <h2>La campaña de cada temporada</h2>
  <p class="bajada">Nieve para Navidad, fruta para el verano, flores para mayo. La misma pieza sale para historia, publicación y formato horizontal.</p>
  <img class="panel" loading="lazy" src="{panel('temporada')}" alt="Campañas de temporada en varios tamaños">
</div></section>

<section class="sec tinta"><div class="col dos">
  <div><h2>«Ahora anímala.»</h2>
  <p class="bajada">Las palabras caen con peso, la cámara lo siente, la nota llega de lado. Seis segundos listos para publicar, sin que nadie salga a cámara.</p>
  <p class="chico">Este video se hizo con la plantilla que viene incluida.{"" if efectos else " La edición sin sonidos entrega los videos mudos."}</p></div>
  {video_tag}
</div></section>
""" + (f"""
<section class="sec claro"><div class="col centro">
  <h2>{graficos} estilos más, para no repetirte</h2>
  <p class="bajada">Una frase enorme, un apunte a mano, un dato con su gráfico, papel recortado, un afiche a dos tintas, la pantalla de tu app, un recorrido en miniatura.</p>
  <div class="galeria refs">{refs}</div>
</div></section>""" if graficos else "") + sonidos_bloque + f"""

<section class="sec"><div class="col angosta">
  <h2>Antes de comprar</h2>
  <ul class="lista">
    <li><b>Necesitas una IA que trabaje en tu computador,</b> como Claude Code. Se paga aparte, a su proveedor. No viene incluida.</li>
    <li><b>Para macOS, Linux y Windows con WSL.</b> Probado de principio a fin en Linux; en macOS y en Windows con WSL los pasos son los mismos. Sin tarjeta gráfica. Necesita internet para instalar y hasta 1,5 GB de disco.</li>
    <li><b>Tienes que abrir una terminal</b> y copiar una línea. La guía lo explica paso a paso.</li>
  </ul>
  <ul class="lista no">
    <li><b>No edita videos grabados</b> ni pone subtítulos sobre alguien hablando.</li>
    <li><b>No genera fotos de personas</b> ni clona voces.</li>
    <li><b>No publica por ti</b> ni promete ventas: hace las piezas.</li>
  </ul>
</div></section>

<section class="sec sol" id="precio"><div class="col centro">
  <h2>Qué recibes</h2>
  <div class="cajas">
    <div class="caja"><h3>BizzCut</h3><p class="precio">{PRECIO}</p>
      <p>{estilos} estilos, {skills} guías de trabajo para tu IA, {agentes} perfiles de agente{f", {ideas} ideas por tipo de negocio" if ideas else ""}, plantillas, ejemplos y la guía para empezar. Pago único. Licencia para tu negocio y para el contenido de tus clientes.</p>
      <a class="boton" href="{ENLACE_DE_COMPRA}">Quiero BizzCut</a></div>
    {precio_sonidos}
  </div>
  <p class="chico">La IA no está incluida. Reembolso: lee la política antes de comprar.</p>
</div></section>

<section class="sec claro"><div class="col angosta">
  <h2>Preguntas</h2>
  {"".join(f"<details><summary>{p}</summary><p>{r}</p></details>" for p, r in FAQ)}
</div></section>

<footer><div class="col">
  <p>BizzCut no está afiliado a Anthropic, OpenAI, Google, Cursor, Meta ni TikTok, ni cuenta con su respaldo. Sus nombres se mencionan solo para explicar con qué funciona.</p>
  <p style="margin-top:8px">Soporte: {CONTACTO}</p>
</div></footer>
</body></html>"""

tv = os.path.join(AQUI, "media/tiempo_video.txt")
html = html.replace("__TVIDEO__", open(tv).read().strip() if os.path.exists(tv) else "unos minutos")
sal = os.path.join(AQUI, "pagina-de-venta.html")
open(sal, "w", encoding="utf-8").write(html)
print(f"{sal}  ({os.path.getsize(sal) / 1e6:.1f} MB) · estilos {estilos} · skills {skills} · agentes {agentes} · ideas {ideas} · efectos {efectos} · música {musica}")

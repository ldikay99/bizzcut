# Bizzcut · instrucciones para Claude

**Lo primero, en cualquier pedido: el criterio de calidad.** Se carga solo con la línea de abajo; si no ves su contenido, abre `docs/criterio.md` y léelo entero antes de seguir.

@docs/criterio.md

BizzCut es un estudio de contenido que maneja cualquier IA: imágenes, carruseles, historias, anuncios, promos, reels, videos de producto, tutoriales y clases. Nació como el kit de reels de Bizzgrowth, y los reels (verticales, 1080×1920, 30 fps, a partir de **tomas en crudo**) siguen siendo una parte: quien graba narra, y tú preparas el corte, los subtítulos, las escenas, el armado y la revisión.

**Empieza siempre por la skill `crear-contenido`** y elige el estilo con `docs/cual-estilo.md`. Cada look es un **estilo** con su ficha en `docs/estilos/<nombre>.md` y su código en `kit/estilos/<nombre>/` cuando lo tiene.

| Estilo | Qué es | Formato |
|---|---|---|
| **editorial-suizo** | Tipografía enorme, grilla y un solo color | imagen y video |
| **papel-recortado** | Collage de cartulina en stop motion | imagen y video |
| **collage-fotos** | Fotos reales recortadas, letras de revista y stop-motion. También como capa transparente sobre otros estilos | imagen, video y capa |
| **cuaderno-marcador** | Hoja cuadriculada, escrito y dibujado a mano | imagen y video |
| **datos-historia** | Un gráfico que demuestra una frase | imagen y video |
| **semitono-retro** | Afiche impreso a dos tintas | imagen y video |
| **interfaz-ampliada** | La pantalla real del producto, enorme | imagen y video |
| **isometrico** | Un mundo pequeño que explica un recorrido | imagen y video |
| **imagen con foto** | 12 composiciones × 7 looks (cine, revista, lujo, brutal, noche, expediente, limpio): `docs/07-imagenes.md`, skill `imagen`. Incluye `editar-foto` y `meme` | imagen |
| **objeto-3d** | Producto como objeto 3D, **sin personas**. Su versión de **temporada**, con letras de nieve, fuego o fruta, está en `kit/estilos/objeto-3d/estaciones/` (skill `imagen-temporada`) | imagen y video |
| **temporada-video** | Reel vertical de campaña con historia: un objeto guía, letras de materiales y un mundo de color por escena, **sin personas** (skill `imagen-temporada`) | 9:16 |
| **objeto-render** | Imágenes fijas y objetos con luz calculada en Blender. Para animar se usa objeto-3d | imagen |
| **promo-animada** | Promo 3D de un producto, con cámara virtual, **sin personas** | 9:16 |
| **estudio** | **Por defecto en videos generados.** Reel desde un solo archivo de datos (`pieza.json`), con siete estilos, sin programar; saca hoja, variantes y varios videos a la vez. Sin personas, salvo la plantilla `antes-y-despues`, que edita una toma grabada (skill `reel-estudio`, guía `kit/estudio/LEEME.md`) | 9:16, 16:9, 1:1, 4:5 |
| **cine-producto** | Reel cinematográfico de cualquier negocio desde **un solo archivo** (`pieza.json`): objetos que caen con peso, cámara continua y mudo salvo que pidan sonido, **sin personas** (skill `reel-cine-producto`) | 9:16 |
| **reel-promo** | Reel promocional con una persona a cámara | 9:16 |
| **caso-cliente** (violeta) | Reel de un caso de cliente | 9:16 |
| **explicador-tarjetas** | Una persona explica algo (herramienta, truco, proceso, servicio) y cada idea es una tarjeta viva, con mascota pixel y «comenta la palabra» | 9:16 |
| **producto-promo** | Video que vende un software (`proyectos/producto-*/`) | 16:9 |
| **tutorial-repo** | Instalar, usar y adaptar un repo | 16:9 |

Los gráficos (todos hasta isometrico) van sin 3D y se arman igual, en HTML: `docs/06-piezas-html.md`. La excepción es collage-fotos, que se hace en Python y sí admite personas recortadas.

**Cada pieza tiene UN estilo base: ubica el pedido, lee esa ficha y no mezcles sus reglas con las de otro.** Se le puede sumar un acento de otro estilo cuando lo piden o cuando a la pieza le falta algo concreto; cómo hacerlo está en `docs/cual-estilo.md`, sección 6. Si el pedido cabe en dos, elige y dilo. Qué preguntar y cómo: `docs/preguntas.md`. Si no cabe en ninguno, pregunta si se arma uno nuevo (ver «Un estilo nuevo» en la skill `crear-contenido`). No fuerces caso-cliente ni 3D en todo.

## Qué más hay en el repo
- `challenge/`: el AI Challenge completo, con su kit, sus skills y sus agentes en `challenge/.claude/`. Sus videos de clase usan el estilo **challenge** (paleta crema), y ese estilo no se usa fuera de las clases.
- `laboratorio/`: código propio de OpusVideos (engine-film y otros), como fuente de ideas.
- `motor/`: el motor de reel-studio dentro del repo (recorte de persona, cuerpo, profundidad, objetos, cortes, oídos, sonido, editor web y MCP). Se instala con `./instalar.sh`. Qué hace cada comando y cuándo usarlo: `docs/05-motor.md`.
- `docs/ideas/`: 72 ideas de piezas por tipo de negocio.

## Tres pasos, en este orden
Toda pieza de video pasa por aquí. No se salta ni se junta ningún paso, aunque el pedido parezca claro.

**Antes del storyboard, escribe el propósito en una frase** (`docs/criterio.md`, sección 1) **y define de qué tipo es:**
- **100 % generado:** todo sale del código, sin grabar nada.
- **Con persona:** alguien aparece o habla. Si ya hay tomas en crudo, se editan. Si no las hay, no se detiene el trabajo: se arma como plantilla, con un avatar en una capa aparte (archivo, posición, anclas de cabeza y hombros, y tiempos de la voz) que después se cambia por la grabación. Se entrega con el guion y los pasos para reemplazarlo.
- **Mixto:** escenas generadas con tramos de persona. Marca en la hoja cuáles son.

1. **Storyboard.** Todas las escenas en una hoja, con su tiempo y sus textos. Arriba, el tipo y el propósito. Se aprueba antes de seguir.
2. **Variantes.** De 2 a 4 versiones de las mismas escenas clave, con letra (A, B, C), que se distingan de verdad en color, luz, tipografía o composición. **Decide la persona:** «me gusta esta» o «combina esta con esta». La IA puede recomendar, nunca elegir por ella.
3. **Video.** Solo con el storyboard y la variante aprobados. Cada versión se guarda aparte; no se reemplaza ninguna (skill `revision-final`).

**El nivel que se exige está en `docs/criterio.md`:** texto, color, luz, materiales reales y la lista de sí o no que se pasa antes de mostrar algo. Un solo «no» y no se muestra.

## Si falta algo, se instala
Este repo lo maneja una IA, y se espera que lo amplíe. Que una herramienta no esté, o que el kit no la conecte todavía, **no es motivo para decir «no hay» ni para cambiar lo que pidieron por algo parecido**.
1. **Antes de empezar, revisa todo lo que la pieza necesita** y junta lo que falta en una sola lista.
2. **Muéstrala y pide un solo sí:** qué es, para qué sirve, cuánto pesa, si cuesta y si su licencia permite vender lo que se haga. «Para la voz me falta esto: pesa 350 MB y es gratis. ¿Lo instalo?».
3. **Con el sí, instala, conéctalo al kit, pruébalo y sigue** con lo que pidieron. No preguntes otra vez por lo ya aprobado. Lo que no esté en la lista se pregunta aparte.
4. **Si falla, busca la causa y arréglala.** Solo si de verdad no se puede, di qué probaste y por qué no, y deja que la persona elija otra cosa. Nunca la cambies en silencio.

Sin un sí no se instala, no se descarga ni se paga nada. Lo que sirva para otras piezas queda en el kit, con una línea que diga cómo se usa.

## Antes de empezar un reel
1. Lee `docs/01-flujo.md` (el flujo completo, igual para todos los estilos) y la ficha del estilo elegido (`docs/estilos/<estilo>.md`).
2. Mira el ejemplo del estilo: para caso-cliente, `proyectos/fede/`. Es el estándar aprobado: subtítulos (`capa_subs.html`) y tres escenas.
3. Si el entorno no está instalado (falta `.venv/` o `kit/herramientas/node_modules/`), dilo, pide el sí y corre `./instalar.sh` (en Windows, `instalar.ps1`).

## Cuando llega solo un enlace, o un video pesado
- **Si te pasan solo un enlace** a un video de una red (YouTube, Instagram, Facebook, X, Threads, TikTok…), **primero se baja** con `descargar.py` y después se trabaja con el archivo: nunca se analiza, se copia ni se describe un video a partir de la página. Queda en `material/descargas/` (no va al repo) con su `.json` de datos y sus subtítulos si los hay. Si el sitio pide sesión, la herramienta explica cómo usar `--cookies-from-browser`; las cookies nunca se guardan en el repo.
- **Si un video pesa demasiado** para enviarlo o subirlo, `comprimir.py` lo deja liviano sin pérdida visible, o por debajo de un tamaño (`--mb 16` para WhatsApp). Nunca pisa el original.
- Un video bajado de una red ya está editado: sirve de **referencia**, no de base para un reel (ver «Solo tomas en crudo»).
- Detalle, opciones y mediciones: `docs/08-herramientas.md`.

## Cuando llega mucho material
Lo normal: decenas de tomas, repeticiones, arranques falsos y silencios. Al principio no tiene sentido, y es normal.
1. `inventario.py` sobre la carpeta (`material/<sesión>/`). Transcribe una vez y queda en caché.
2. Lee el `_inventario/inventario.md` completo y mira `tomas.jpg`.
3. Arma el **mapa del material**: qué temas o reels hay, qué frases dicen cada cosa, qué versión usar de las repetidas (★ es la última completa, pero escucha si dudas) y qué tomas son B-roll.
4. Muéstraselo a quien pidió el reel antes de cortar.
5. Corta por frases (`"frases": [...]` en `montaje.json`). Las voces en off y las pantallas se cubren con `"cubrir"`. Antes de quitar un silencio marcado ▲, mira su foto: puede ser un gesto o algo que está mostrando.
6. Verifica: `transcribir.py` sobre el corte avisa si se comió o se coló alguna palabra.

## Reglas que no se rompen
- **Corte seco por defecto.** Los saltos dentro del mismo plano se tapan con punch-in, que es automático. Destellos entre tomas: 1 o 2 por reel como máximo.
- **El audio del B-roll no se usa nunca.**
- **Zona segura 9:16:** nada importante por encima de 270 px, por debajo de 1440 px ni a la derecha de 940 px. Tabla única, con los demás formatos, en `docs/06-piezas-html.md`. Subtítulos de cámara: tamaño y posición **fijos** abajo (`abajo: 1420`, `claveMax: 130`), sin medir la cara. Insignias fijas arriba (`y: 0.22`). Se revisa con `revisar.py --zonas`.
- **Solo tomas en crudo.** Nunca uses como base un video ya editado, porque sus subtítulos quemados quedarían duplicados con los nuestros. Nunca tapes ni borres textos quemados con desenfoques, parches o rellenos. Si solo hay un video editado, avisa y pide las tomas originales.
- **Datos reales del caso.** Nombres, mensajes, horas, canales y cifras salen del cliente. Si faltan, se preguntan; no se inventan.
- **Nada oscuro por defecto.** Fondos claros o de color vivo. Lo oscuro entra cuando lo piden el tema (concierto, suspenso, fuego), la luz de la escena (un contraluz) o la persona.
- **Nada en serie.** Los ejemplos del kit son una posibilidad, no la plantilla. Dos piezas seguidas de una marca cambian al menos dos de tres: composición, look y color de fondo (`node kit/imagenes/imagen.mjs --reciente`).
- **Vertical pensado para vertical.** Nada de recortar un diseño horizontal: cada escena se compone para 1080×1920.
- **Sonido, solo si lo piden.** Una pieza sin voz se trabaja y se entrega muda; con persona, se cuida su voz y nada más. Cómo hacerlo cuando lo pidan: skill `sonido-y-voz`.
- **La voz la elige la persona,** de la gratis a la de pago, o la suya; con tomas en crudo, transcripción corregida y solo los extras que pida: `docs/voz.md`.
- **Español real**, como se habla. Los términos que se dicen en inglés (dashboard, lead) quedan en inglés.
- **Animación determinista.** Todo va en la línea de tiempo GSAP pausada:
  - nada de `tl.call`, `onUpdate`, `setTimeout`, `@keyframes`, `transition` ni `Math.random`;
  - los cambios de estado se hacen con `tl.set` y tweens.
- **Sin desbordes.** Cumple las reglas de `docs/03-escenas.md`: flex para el texto variable, ancho del texto más largo, `nowrap` + `ellipsis`, escritura letra por letra con el texto completo invisible desde el inicio.
- **Una sola franja de subtítulos** en las escenas (`y: 0.15`, `modo: "tenue"`). En los tramos con escena, los bloques se sacan de `capa_subs.html`.
- **Revisión con fotos.** Usa `render.js --fotos` y `revisar.py`. No abras videos en un reproductor para revisarlos. Revisa antes de decir que algo está listo y di qué revisaste.
- **No sobrescribas** un `salida/final.mp4` ya entregado o publicado: guarda la versión nueva con otro nombre (`final_v2.mp4`). Lo aprobado se congela en `proyectos/<p>/versiones/vN_…/` (ver skill `revision-final`).
- **Verdad.** Ninguna cifra, testimonio, cliente ni resultado inventado; lo que es de ejemplo lo dice.

## Comandos (desde la raíz del repo; Python con `source .venv/bin/activate`)
| Para | Comando |
|---|---|
| Inventario de muchas tomas (primer paso) | `python kit/herramientas/inventario.py material/<sesión>` |
| Reel nuevo | `./nuevo_reel.sh <nombre>` |
| Cortar (por frases, por segundos o el export del motor) | `python kit/herramientas/armar.py proyectos/<r>/montaje.json --solo-corte` |
| Transcribir el corte | `python kit/herramientas/transcribir.py proyectos/<r>/salida/corte.mp4 proyectos/<r>` |
| Fotos de una composición | `node kit/herramientas/render.js proyectos/<r> <comp>.html - --fotos 1,4,8 --carpeta proyectos/<r>/salida/fotos` |
| Lo mismo, con otros procesos corriendo | Antepón `kit/herramientas/turno.sh foto` (fotos) o `kit/herramientas/turno.sh video` (render), y añade `--cpu --workers 1` |
| Capa de subtítulos | `node kit/herramientas/render.js proyectos/<r> capa_subs.html proyectos/<r>/salida/capa_subs.mov --alfa` |
| Imagen con foto o meme: sacar y revisar | `node kit/imagenes/imagen.mjs proyectos/<p>/pieza.html` |
| Editar una foto (fondo, borrar, luz, formato) | `python kit/imagenes/foto.py` (solo explica sus opciones) |
| **Video generado desde datos** (nueva, revisa, hoja, variantes, borrador, final, mide, ayuda) | `node kit/estudio/estudio.mjs <orden> proyectos/<p>` |
| Reel cinematográfico (nueva, revisa, fotos, mide, borrador, final) | `node kit/estilos/cine-producto/cine.mjs <orden> proyectos/<p>` |
| Escena | `node kit/herramientas/render.js proyectos/<r> escena_x.html proyectos/<r>/salida/escena_x.mp4` |
| Escena a 60 fps (o 24) | Lo mismo con `--fps 60`: pide 60 instantes reales y sube solo el nivel H.264 a 4.2 |
| Bajar un video de un enlace | `python kit/herramientas/descargar.py <enlace>` → `material/descargas/` |
| Comprimir un video | `python kit/herramientas/comprimir.py <video>` (calidad) o `… --mb 16` (tamaño máximo) |
| Armar | `python kit/herramientas/armar.py proyectos/<r>/montaje.json [--rapido]` |
| Revisar | `python kit/herramientas/revisar.py proyectos/<r>/salida/final.mp4 [--uniones t1,t2] [--en t --grande]` |

## El motor (`motor/`)
Para cortar mucho material, punch-ins, transiciones, el recorte de la persona (**texto detrás de la persona**), dónde cabe un texto sin tapar la cara, profundidad, objetos, revisar el sonido (`listen check`), música y máster, usa **el motor** (`motor/`, por CLI `python -m studio` o por MCP). Ver `docs/05-motor.md`. El estilo medido es `st_caso-cliente-violeta`. Se exporta **sin subtítulos**, porque los subtítulos los pone este kit.

## Dónde está cada cosa
- `kit/estilos/caso-cliente/`: `caso.css` y `caso.js` (`CC.subtitulos`, `CC.insignia`, `CC.ICONOS`). API en `docs/02-subtitulos.md`.
- `kit/estilos/<estilo>/`: CSS, JS, fuentes, ejemplos y referencias de cada estilo gráfico; lo común, en `kit/estilos/comun/` (`pieza.js`, `pieza.css`, GSAP, licencias).
- `kit/estudio/`: el motor de videos generados: escenas listas, estilos, plantillas y exportador. **No escribas otro motor ni otro exportador dentro de un proyecto;** si falta una escena, amplía este.
- `kit/estudio/EFECTOS.md`: efectos listos que se escriben en `pieza.json` (muestra: `kit/estudio/efectos.jpg`). Míralos antes de programar una escena.
- `kit/fotos/`: 519 fotos libres con buscador (`node kit/fotos/fotos.mjs busca "…"`). Búscalas aquí antes que en internet.
- `kit/imagenes/`: composiciones, looks, memes, edición de fotos, ejemplos y referencias.
- `kit/herramientas/`: `render.js`, `turno.sh`, `armar.py`, `transcribir.py`, `revisar.py`, `sonido.py`, `descargar.py`, `comprimir.py`. Render, descarga y compresión: `docs/08-herramientas.md`. Diseño de sonido copiado de una referencia: `kit/oido/LEEME.md`. Sonido de un video sin voz: `docs/sonido-por-capas.md`.
- `proyectos/_plantilla/`: `capa_subs.html`, `escena_plantilla.html` y `montaje.json`.
- `referencia/`: mediciones del reel original (tokens, análisis, fotogramas). Son de consulta: no hay que editarlas.

Para usar este repo con otra IA: `AGENTS.md` (tabla de pedidos, muestras aprobadas y lo aprendido con las correcciones).

## Skills y agentes
Empieza por la skill `crear-contenido`: elige formato, estilo y orden. En `.claude/skills/` hay una por tipo de pieza (`imagen`, `editar-foto`, `meme`, `pieza-grafica`, `carrusel`, `historia-instagram`, `anuncio-pagado`, las de imagen, promo, reel, cine, video y clase) y las de oficio (`marca-cliente`, `calendario-contenido`, `guion-video-corto`, `texto-publicacion`, `multiplicar-pieza`, `sonido-y-voz`, `revision-final`). El equipo de agentes está en `.claude/agents/`. Lo que se exige está en `docs/criterio.md`; lo aprendido con las correcciones, en `docs/experiencia.md`. Instalar y pedir, para quien no programa: `docs/guia-equipo.md`. Las skills del motor están enlazadas como `.claude/skills/motor-*` y sus 70 recetas en `motor/knowledge/recipes/`.

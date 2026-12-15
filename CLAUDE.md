# Bizzcut · instrucciones para Claude

Bizzcut es el kit de edición de reels de Bizzgrowth. Los reels son verticales (1080×1920, 30 fps) y se hacen a partir de **tomas en crudo**. Dayanne narra y graba; tú preparas el corte, los subtítulos, las escenas de gráficos, el armado y la revisión.

Cada look es un **estilo** con su ficha en `docs/estilos/<nombre>.md` (y su código en `kit/estilos/<nombre>/` cuando lo tiene). Hay siete:
- **caso-cliente** (violeta): reels de casos de clientes.
- **producto-promo** (16:9): videos de producto que venden software (ejemplos en `proyectos/producto-*/`).
- **tutorial-repo** (16:9): tutoriales de instalar, usar y adaptar un repo.
- **reel-promo** (9:16): reel promocional **con Dayanne** a cámara.
- **promo-animada** (9:16): promo animada de un producto, **sin personas**.
- **objeto-3d**: imágenes 9:16 de producto, **sin personas** (kit en `kit/estilos/objeto-3d/`). Su versión 16:9 de **temporada o campaña**, con letras de nieve, fuego o fruta, está en `kit/estilos/objeto-3d/estaciones/`: skill `imagen-temporada`.
- **objeto-render**: la evolución de objeto-3d para **imágenes fijas y objetos sueltos**, con luz calculada en Blender, **sin personas** (kit en `kit/estilos/objeto-render/`). Para animar se sigue usando objeto-3d.

**Primero ubica el pedido en UN estilo y lee solo esa ficha. No mezcles reglas entre estilos.** Si el pedido cabe en dos (por ejemplo, «una promo de BizzCut»: imagen, promo animada o reel con Dayanne), haz una sola pregunta corta. Si no cabe en ninguno, pregunta si se arma uno nuevo (ver "Un estilo nuevo" en la skill `crear-contenido`). No fuerces caso-cliente en todo.

## Qué más hay en el repo
- `challenge/`: el AI Challenge completo, con su kit, sus skills y sus agentes en `challenge/.claude/`. Sus videos de clase usan el estilo **challenge** (paleta crema), y ese estilo no se usa fuera de las clases.
- `laboratorio/`: código propio de OpusVideos (engine-film y otros), como fuente de ideas.
- `../reel-studio`: el editor, que se instala con `./instalar.sh`.

## Antes de empezar un reel
1. Lee `docs/01-flujo.md` (el flujo completo, igual para todos los estilos) y la ficha del estilo elegido (`docs/estilos/<estilo>.md`).
2. Mira el ejemplo del estilo: para caso-cliente, `proyectos/fede/`. Es el estándar aprobado: subtítulos (`capa_subs.html`) y tres escenas.
3. Si el entorno no está instalado (falta `.venv/` o `kit/herramientas/node_modules/`), corre `./instalar.sh`.

## Cuando llega mucho material
Lo normal: decenas de tomas, repeticiones, arranques falsos y silencios. Al principio no tiene sentido, y es normal.
1. `inventario.py` sobre la carpeta (`material/<sesión>/`). Transcribe una vez y queda en caché.
2. Lee el `_inventario/inventario.md` completo y mira `tomas.jpg`.
3. Arma el **mapa del material**: qué temas o reels hay, qué frases dicen cada cosa, qué versión usar de las repetidas (★ es la última completa, pero escucha si dudas) y qué tomas son B-roll.
4. Muéstraselo a Dayanne antes de cortar.
5. Corta por frases (`"frases": [...]` en `montaje.json`). Las voces en off y las pantallas se cubren con `"cubrir"`. Antes de quitar un silencio marcado ▲, mira su foto: puede ser un gesto o algo que está mostrando.
6. Verifica: `transcribir.py` sobre el corte avisa si se comió o se coló alguna palabra.

## Reglas que no se rompen
- **Corte seco por defecto.** Los saltos dentro del mismo plano se tapan con punch-in, que es automático. Destellos: 1 o 2 por reel como máximo.
- **El audio del B-roll no se usa nunca.**
- **Zona segura de Reels/TikTok:** nada importante por encima de 270 px, por debajo de 1440 px ni a la derecha de 940 px. Subtítulos de cámara: tamaño y posición **fijos** abajo (`abajo: 1420`, `claveMax: 130`), sin medir la cara. Insignias fijas arriba (`y: 0.22`). Se revisa con `revisar.py --zonas`.
- **Solo tomas en crudo.** Nunca uses como base un video ya editado, porque sus subtítulos quemados quedarían duplicados con los nuestros. Nunca tapes ni borres textos quemados con desenfoques, parches o rellenos. Si solo hay un video editado, avisa y pide las tomas originales.
- **Datos reales del caso.** Nombres, mensajes, horas, canales y cifras salen del cliente. Si faltan, se preguntan; no se inventan.
- **Nada oscuro por defecto.** Las paletas oscuras ya fueron rechazadas: fondos claros o de color vivo, como el violeta del estilo caso-cliente.
- **Vertical pensado para vertical.** Nada de recortar un diseño horizontal: cada escena se compone para 1080×1920.
- **Español real**, como se habla. Los términos que se dicen en inglés (dashboard, lead) quedan en inglés.
- **Animación determinista.** Todo va en la línea de tiempo GSAP pausada:
  - nada de `tl.call`, `onUpdate`, `setTimeout`, `@keyframes`, `transition` ni `Math.random`;
  - los cambios de estado se hacen con `tl.set` y tweens.
- **Sin desbordes.** Cumple las reglas de `docs/03-escenas.md`: flex para el texto variable, ancho del texto más largo, `nowrap` + `ellipsis`, escritura letra por letra con el texto completo invisible desde el inicio.
- **Una sola franja de subtítulos** en las escenas (`y: 0.15`, `modo: "tenue"`). En los tramos con escena, los bloques se sacan de `capa_subs.html`.
- **Revisión con fotos.** Usa `render.js --fotos` y `revisar.py`. No abras videos en un reproductor para revisarlos. Revisa antes de decir que algo está listo y di qué revisaste.
- **No sobrescribas** un `salida/final.mp4` que Dayanne ya tenga o haya publicado: guarda la versión nueva con otro nombre (`final_v2.mp4`).

## Comandos (desde la raíz del repo; Python con `source .venv/bin/activate`)
| Para | Comando |
|---|---|
| Inventario de muchas tomas (primer paso) | `python kit/herramientas/inventario.py material/<sesión>` |
| Reel nuevo | `./nuevo_reel.sh <nombre>` |
| Cortar (por frases, por segundos o el export de reel-studio) | `python kit/herramientas/armar.py proyectos/<r>/montaje.json --solo-corte` |
| Transcribir el corte | `python kit/herramientas/transcribir.py proyectos/<r>/salida/corte.mp4 proyectos/<r>` |
| Fotos de una composición | `node kit/herramientas/render.js proyectos/<r> <comp>.html - --fotos 1,4,8 --carpeta proyectos/<r>/salida/fotos` |
| Capa de subtítulos | `node kit/herramientas/render.js proyectos/<r> capa_subs.html proyectos/<r>/salida/capa_subs.mov --alfa` |
| Escena | `node kit/herramientas/render.js proyectos/<r> escena_x.html proyectos/<r>/salida/escena_x.mp4` |
| Armar | `python kit/herramientas/armar.py proyectos/<r>/montaje.json [--rapido]` |
| Revisar | `python kit/herramientas/revisar.py proyectos/<r>/salida/final.mp4 [--uniones t1,t2] [--en t --grande]` |

## reel-studio
Para cortar mucho material, punch-ins, transiciones, el recorte de la persona, música y máster, usa **reel-studio** (`../reel-studio`, por MCP). Ver `docs/05-reel-studio.md`. El estilo medido es `st_caso-cliente-violeta`. Se exporta **sin subtítulos**, porque los subtítulos los pone este kit.

## Dónde está cada cosa
- `kit/estilos/caso-cliente/`: `caso.css` y `caso.js` (`CC.subtitulos`, `CC.insignia`, `CC.ICONOS`). API en `docs/02-subtitulos.md`.
- `kit/herramientas/`: `render.js`, `armar.py`, `transcribir.py`, `revisar.py`.
- `proyectos/_plantilla/`: `capa_subs.html`, `escena_plantilla.html` y `montaje.json`.
- `referencia/`: mediciones del reel original (tokens, análisis, fotogramas). Son de consulta: no hay que editarlas.

Para usar este repo con otra IA: `AGENTS.md` (tabla de pedidos, muestras aprobadas y lo aprendido con las correcciones).

## Skills y agentes
Empieza por la skill `crear-contenido`: elige formato, estilo y orden. Hay una por tipo de pieza en `.claude/skills/` y un equipo de agentes en `.claude/agents/`. Lo aprendido con las correcciones está en `docs/experiencia.md`. Las skills y recetas del editor están en `reel-studio/skills/` y `reel-studio/conocimiento/`.

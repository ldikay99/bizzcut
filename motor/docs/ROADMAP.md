# Reel Studio - Roadmap

Lo que está hecho, lo que está en curso y todo lo que falta. Se actualiza con cada entrega. Hacia dónde va el
producto (y por qué se prioriza lo que se prioriza): [VISION.md](VISION.md).
El detalle técnico de seguridad y multi-tenant está en [MULTITENANT.md](MULTITENANT.md); el contrato de datos en
[CONTRACT.md](CONTRACT.md); cómo la IA controla el editor en [AI.md](AI.md).

Última actualización: 2026-10-31 (sonido del editor de vuelta; chat v2 con `gemini-4-argon`, referencias y yt-dlp; cabeza sobre el panel; mover cualquier gráfico; chat e inspector en columnas; arreglos de pantallas divididas y subtítulos en el VPS).

---

## 1. Principios (no negociables)

- **Instantáneo**: subir un video y editar de inmediato. Nada pesado bloquea abrir un proyecto. Lo pesado va por
  detrás o al exportar.
- **Todo efecto en vivo**: lo que se ve en el reproductor (reproduciendo, adelantando, editando) es lo que sale en la
  exportación. Nunca depender de un cuadro renderizado en pausa para ver un efecto.
- **El motor nunca borra nada solo**: las líneas de corte son sugerencias; borra el usuario o la IA por orden explícita.
- **El original nunca se modifica**: ningún corte, render, exportación ni herramienta escribe sobre el video original.
  El archivo en la computadora del usuario nunca se toca (la subida es una copia). La copia subida al servidor sí se
  puede borrar cuando el usuario borra el proyecto: va a la papelera 14 días y luego se elimina. Por MCP, borrar solo
  manda la edición a la papelera; borrar la copia subida es una acción del usuario en el editor.
- **MCP = solo edición del proyecto**: efectos, clips, parámetros, cortes, audio, subtítulos, versiones, assets del
  proyecto y sus exportaciones. Nunca la app, accesos, configuración fuera del proyecto, proyectos ajenos ni archivos
  del servidor.
- **Universal**: cada máquina mide su hardware (CPU, GPU NVIDIA / Intel / Apple, NPU) y usa lo más rápido; nada
  ajustado a una sola máquina.
- **Multi-tenant a futuro**: todo se diseña pensando en vender a varios clientes (aislamiento + rendimiento).
- **Pedidos del usuario**: cuando nombra un ejemplo (subtítulos, un clip, un label) habla en general; el arreglo
  cubre todos los elementos del mismo tipo de problema.
- Marca propia, sin emojis (íconos dibujados), sin créditos de IA en código, commits, UI ni documentos.

---

## 2. Hecho (2026-10-29)

### Editor
- Panel izquierdo a toda la altura; tarjetas de efectos más chicas (4 columnas); divisores sin tirones (0 pausas medidas).
- Los 101 efectos se dibujan en vivo. 100 idénticos a la exportación; bg-replace aproximado en el borde del pelo.
  Revisión automática: `pnpm parity:all` (los 101 efectos en Chrome) y `pnpm parity:sweep` (tabla vs motor).
- Todos los efectos dentro del presupuesto de un cuadro (33 ms) en una laptop con gráfica integrada; match-cut llega
  a 38 ms (p95) al cambiar de página.
- Mover / escalar / rotar sobre el reproductor con el mouse; reencuadre del video (zoom + posición) que la
  exportación respeta. Guías de ajuste, Alt = libre, flechas = empujar (Shift x10).
- Cambiar un efecto por otro: el panel se queda quieto, el contenido (texto, imágenes, etiquetas) pasa al nuevo efecto,
  títulos <-> overlays cambian de fila solos.
- Fotos y comentarios editables: cuadrícula de imágenes (cuadros del video, fotos, Ctrl+V, "Fill from video");
  lista de comentarios (nombre, usuario, foto, texto, o captura del comentario real; "Paste many").
- Menú de versiones visible; etiqueta "Export only" (hoy ninguna, todos en vivo).
- Página de inicio nueva: pantalla completa, búsqueda, filtros, orden, cuadrícula/lista, tarjetas con vista previa al
  pasar el mouse, versiones A/B/C, papelera lateral. 2 columnas en celular -> 9 en 2560 px.
- Tarjetas de subida trabadas: se reconectan al recargar o desaparecen si el proyecto ya no existe; botón para
  detener un análisis.

- Varias filas por tipo (rama `multi-tracks`): "+ Row" agrega Overlay 2, Text 3, Camera 2, Captions 2, Grade 2, V2/V3
  (video) y A2/A3 (audio); renombrar (doble clic / F2), ordenar arrastrando el encabezado o Alt+flechas, ocultar,
  bloquear, M/S, borrar con sus clips (pregunta; un Ctrl+Z lo devuelve todo). Soltar un efecto donde la fila ya está
  ocupada lo pone en la primera fila libre de arriba o en una fila nueva; franja "nueva fila" abajo y arriba de cada
  grupo; arrastrar clips entre filas del mismo grupo. Fila más alta = encima: motor, vista en vivo y editor sobre el
  reproductor usan el mismo orden. Medido: `pnpm parity:stack` (dos cajas superpuestas en dos filas, cada una arriba
  por turno) da el mismo color que el motor en la superposición y MAD 0,2 dentro de los efectos; `parity:all` sigue
  en 101 efectos, 100 idénticos, 0 fallando. Proyectos viejos sin filas se ven y exportan igual que antes.
  IA: `list_rows`, `add_row`, `update_row`, `remove_row`, `track: "new"`; dos gráficos apilados a propósito en filas
  propias ya no dan la advertencia "two graphics at once". Contrato en `docs/CONTRACT.md` "Rows".

### Sonido en el reproductor (rama `live-audio`)
- El reproductor suena como la exportación mientras se edita: música (arreglo, ducking bajo la voz, carve, hits /
  drops / final), efectos de sonido automáticos en cada animación y transición, sonido de los clips de video / audio,
  volumen y mute de Voz / Música / SFX, filas silenciadas / ocultas / solo, `sfx: off` por clip, loudness y techo.
- Cómo: el servidor arma por detrás un "stem" (música + SFX + sonido de clips, sin la voz) con la MISMA cadena que la
  exportación (`studio/soundtrack.py`): cada parte recibe exactamente la ganancia del master (glue + nivel + limitador),
  así que voz + stem = el audio exportado (error máximo < 0,0001 en la prueba). Trozos FLAC de 10 s, 4 canales; el
  navegador decodifica solo los trozos alrededor del cursor (memoria acotada: 64 MB decodificados + 32 MB bajados, sin
  importar el largo del video). La voz es la del `<video>`, con la curva de ganancia de la exportación (cada 10 ms).
- Instantáneo: mover / agregar / borrar un clip con sonido suena en el lugar nuevo en 3-7 ms (capa instantánea: los
  mismos eventos del motor portados al navegador, 18 planes / 176 eventos idénticos al motor, con un banco de
  sonidos); mute / volumen de Música, SFX o Voz se oye en 1-2 ms. Mientras se arma el stem nuevo sigue sonando el
  anterior (indicador "sound" discreto, no bloquea nada).
- Stem nuevo audible tras una edición: 5,5 s (laura_02, 30 s) y 7,1-8,0 s (IMG_9749, 42 s), con la máquina al 100 %
  de CPU por otros procesos. Trabajador del motor caliente (sin imports por edición); clave por contenido: editar solo
  la imagen no rehace nada, deshacer / rehacer reusan el stem del disco (0,4-0,6 s hasta oírse).
- Medido en Chrome headless (grabando la salida real del AudioContext) contra la exportación:
  IMG_9749 (versión d): voz vs música/SFX -2,1 ms, loudness -10,20 vs -10,11 LUFS (diferencia -0,09), pico -1,2 dBFS;
  laura_02: 0,0 ms, -10,01 vs -10,00 LUFS, pico -1,2 dBFS. Nunca sobre 0 dB (limitador look-ahead en el hilo de audio,
  techo -1,2 dBFS). Deriva sonido / imagen: mediana 0 ms (p95 1,4-1,8 ms) a 1x, 6-11 ms a 2x, 0 ms tras saltar y en
  bucle. J/K/L, velocidad, bucle, scrub (trocito de 80 ms al mover el cursor en pausa) y el volumen del reproductor
  sobre toda la mezcla.
- La exportación ahora aplica también el volumen / mute de la Voz (antes solo Música y SFX).
- Verificación: `node web/src/preview/parity/audio.mjs --project <id> --export <archivo>` y
  `python -m studio.soundtrack <cut> x <stem> --parity <export> [--capture <wav> --t0 <s>]`.
- API: `POST /api/projects/:id/soundtrack {plan?}` (estado + url del stem), `GET .../soundtrack/:key/:archivo`,
  banco `POST /api/soundtrack/bank`. Pruebas nuevas: motor 6, servidor 5, editor 33.

### Importación y transcripción
- Subir -> editable en segundos: 1 min HEVC de iPhone 101 s -> 4,5 s; 11 min nunca terminaba -> 3,5-5,1 s.
  Medido en el editor real: IMG_9749 abrió en 11,5 s con la máquina cargada.
- Por detrás (sin bloquear): copia reproducible si el navegador no puede (HEVC 1 min: 15 s), lectura de silencios y
  escenas (11 min: 66 s, 146 piezas, 73 cortes sugeridos), corte final (11 min: ~9 min con carga).
- Transcripción solo a pedido (botón Transcribe, API, MCP `transcribe`, o al agregar subtítulos).
- Velocidad de transcripción, 11 min de audio: gráfica Intel 105-190 s (antes >1 h); CPU 264 s; primeras palabras a
  los 21-32 s. Cada máquina elige: NVIDIA -> faster-whisper GPU; Intel -> OpenVINO (`openvino-genai` 2026.4.1);
  Apple -> mlx-whisper (sin probar); si no, CPU.
- Corrección: cortes de videos largos (~150 piezas) fallaban por memoria en ffmpeg.

### Varios videos por proyecto (rama multi-video, lista para unir)
- Soltar un video, foto o audio sobre el reproductor o el timeline: queda en la edición y se reproduce con la copia
  del propio navegador mientras sube. Medido en Chrome (producción, máquina cargada): 1 min 1080p (119 MB) en la
  edición a los 0,35 s y primer cuadro a los 0,86 s; 10 min (1,19 GB) 0,70 s y 1,10 s.
- Servidor, sin transcribir ni analizar: listo para colocar (probe) a ~1 s de terminar la subida; forma de onda +
  tira de cuadros: 1 min 8,3 s, 10 min 16,5 s; HEVC que el navegador no reproduce: copia liviana con el codificador
  medido, lista en 13,2 s (63 s de video).
- Clips de medio en filas de video (V2, V3...): diseños cámara en esquina (4), dividido arriba / abajo (el video
  principal se corre a la otra mitad), lado a lado, pantalla completa, o caja libre; recorte, bordes redondeados,
  borde, sombra, fondo, opacidad, fundidos, velocidad, volumen / silencio (nivelado a la voz).
- Vista en vivo = exportación: diferencia media 0,5-1,7 de 255 dentro del clip en 6 variantes (`parity:sweep`); el
  navegador muestra el mismo cuadro que el motor en cada tiempo probado. Reproducción a 30 fps, 2 ms por cuadro.
- Sincronizar por audio (cara + pantalla): GCC-PHAT a 4 kHz, < 1 s para 1 min, error < 2 ms en pruebas; el clip
  sigue cada corte de la edición; ajuste fino por cuadros. "Cambiar a esta fuente" hasta el próximo corte.
- En el escenario: mover, escalar (forma libre o Shift) y recortar desde los bordes; en el timeline cada clip muestra
  los cuadros y la onda de su archivo.
- MCP / API: `import_asset`, `place_media`, `sync_media`, `switch_source`; solo archivos del propio proyecto, nunca
  modifican el original (sincronía, recorte y velocidad son parámetros del clip).

### IA / MCP
- Catálogo que se explica solo (101 efectos: para qué, cuándo sí / no, estado, cada parámetro con unidad y rol).
- `edit_clips` en lote (un solo Ctrl+Z), validación con errores útiles, `check_edit`, `find_phrase`, `get_timeline`,
  `grab_frame`, `add_asset`, `still`, swaps con las mismas reglas del editor. Guía en `docs/AI.md`.
- Seguridad MCP (26 pruebas de ataque): proyectos por conexión, rutas solo dentro de las carpetas del editor,
  descargas sin direcciones internas, borrar = papelera sin tocar originales, ninguna salida sobre un original.

- Encuadre en efectos que empujan / dividen el video (rama `push-framing`): refs push, split-headline, broll-split,
  split-screen y media dividido encuadran a la persona en el espacio que dejan (cubre el espacio, la cara centrada, los
  ojos al 36 % del espacio, la cabeza bajo el panel y el mentón adentro; se achica con fondo desenfocado solo si la
  cabeza no cabe). Estable: se calcula con toda la toma del clip (antes se medía en un solo cuadro: en IMG_9749 el
  cuadro 0 tenía la cabeza arriba y el resto del clip quedó con el mentón en el borde). Encima: `frame_x`, `frame_y`,
  `frame_zoom` y el tamaño del panel (`height` / `ratio`), en el Inspector (deslizadores + "Reset to automatic framing")
  y arrastrando en el reproductor (el video, sus esquinas, la manija del divisor; flechas). Aviso en render, en el
  Inspector y en `check_edit` si la cara queda cortada, debajo del 85 % o bajo el panel. Medido en IMG_9749 (primer
  plano): con el plano 1,7x más cerrado el push viejo sacaba a la persona del cuadro y el nuevo deja la cabeza
  entera en los 4 efectos; paridad (`parity:sweep --clips cases/push-framing.json`, 9 casos): todos en vivo, MAD
  3,7-4,4 dentro del efecto, igual a la diferencia del video sin efecto en ese proyecto HEVC (1,4-3,9);
  `parity:all` 102 efectos, 101 exactos, 0 fallando.
  Pruebas: motor 14 nuevas, editor 13 nuevas (274 en total), servidor 4 nuevas (230 en total), motor 149 en total.

### Docker (rama `docker`)
- Reel Studio corre como servicio en Docker: una imagen (editor + API + MCP + motor), `scripts/up|down|logs|update`
  (PowerShell y sh), reinicio automático, logs rotados, salud en `/api/health`. Detalle: [DOCKER.md](DOCKER.md).
- Imagen CPU: 2,38 GB en disco / 587 MB comprimida. Construcción en frío 751 s; tras un cambio de código 30 s.
  Arranque hasta "healthy": 16,7 s la primera vez (modelos + medición de la máquina), 6,8-8,3 s después.
- Proyectos existentes: `REEL_PATH_MAP` traduce las rutas de Windows al leer y las vuelve a guardar en formato
  Windows; el mismo id de proyecto en Windows y en Docker (`laura-02-4f6207ef`); cachés de matting reutilizadas.
  Pruebas: servidor 13 + 5 (proxy), motor 10, también dentro de Linux (`docker build --target test`).
- Arreglado en Linux: los pools del motor usaban `fork` y un render se colgaba (0 % CPU); ahora `spawn` como en Windows.
- Detrás de Traefik (HTTPS + usuario/clave), probado de punta a punta en Chrome: abrir proyecto, vista previa en vivo,
  versiones A/B/C, descargas con nombre real y rangos (206), cuadro fijo, exportación con progreso por `wss`,
  subida de 76 MB en 10 partes, análisis y transcripción. Origen ajeno: 403 (HTTP y WebSocket); sin clave: 401.
- Velocidad en esta laptop (CPU del contenedor vs app de Windows): cuadro fijo 23,8 s vs 25,0 s; exportación 30 s
  reels-1080 521 s vs 350 s (2 vs 4 procesos de render; el matting en Windows usa DirectML, 52 ms vs 315-495 ms por
  cuadro). Transcripción en CPU: 1,9x tiempo real.
- Pendiente: probar la imagen NVIDIA (`-Gpu`) en una máquina con GPU; GPU Intel en WSL2 (`/dev/dxg`) documentada,
  no montada; workers del motor en contenedores separados (plan en DOCKER.md).

### Cortes y recortes como Premiere (rama `cut-trim-fix`, 2026-10-29)
- Causa del "se adelanta / se pierde la parte": la pista del video (V1 / A1) era magnética. Recortar un borde con el
  mouse o borrar una parte cortada SIEMPRE cerraba el hueco (ripple): todo lo que venía después se corría la longitud
  recortada (1,5 s en la prueba) y la escena que se estaba ajustando se iba de su lugar.
- Ahora, como Premiere: cortar (C, Ctrl+K, S) no mueve nada; recortar con la herramienta de selección (V) o borrar
  (Supr) deja un HUECO (negro y silencio) y todo lo demás se queda en su tiempo, efectos y textos incluidos. Ripple solo
  cuando se pide: herramienta B, Q / W, Shift+Supr, seleccionar un hueco y Supr ("Cerrar hueco" / "Cerrar todos los
  huecos"), y las herramientas de recorte de la IA con ripple. Soltar una pieza en su lugar la desliza dentro del hueco.
- `edl.json` guarda `gap_before` por pieza (los proyectos viejos abren igual). El corte (`cut.mp4`), el sonido, las
  exportaciones y el reproductor en vivo muestran el hueco en negro y silencio, cuadro exacto.
- Cada pieza y cada clip de medio muestran y editan sus DOS rangos: "On the timeline" (desde / hasta) y "From the file"
  (desde / hasta), con pasos de 1 cuadro y una tira del archivo para elegir entrada / salida. En los clips de medio la
  salida = entrada + duración x velocidad (cambiar la salida cambia el final y conserva la velocidad).
- IA / REST: `lift_pieces`, `set_piece` (in / out / start), `set_media_range`, `trim_piece ripple:false`,
  `delete_range ripple:false` también en el video, `close_gaps rows:["footage"]`; `list_pieces` da los dos rangos y
  los huecos.
- Segunda causa (se veía como un corrimiento pequeño): el motor redondeaba los cuadros "a par" (Python) y el editor
  "hacia arriba" (medio cuadro). En la clase Día 1, 6 de las 22 piezas caían un cuadro distinto y el editor iba hasta
  3 cuadros (0,1 s) adelantado respecto al `cut.mp4`; además el editor veía el corte como viejo para siempre. Ahora el
  motor redondea igual que el editor, y el servidor vuelve a cortar un `cut.mp4` que no es el `edl.json` (cortado antes
  de reordenar, con el motor viejo que ordenaba las piezas, o sin un hueco) al abrir el proyecto y antes de exportar.
- Medido en Chrome (`pnpm check:cuts`, laura_02): tras cortar, recortar 1,5 s del inicio y levantar una pieza, 26 de
  26 momentos no tocados muestran el mismo cuadro (diferencia máx. 2,5/255 en vivo, 0,4/255 tras el nuevo corte),
  5 de 5 en el hueco en negro, el reloj cruza el hueco; `cut.mp4` = archivo original en 21 cuadros (máx. 3,7/255) y la
  voz del corte = la del original (correlación 0,99-1,00). Clase Día 1 (22 piezas reordenadas, clips en V2): 30 de 30 y
  25 de 25 momentos iguales en vivo (máx. 0,2/255), huecos en negro, `cut.mp4` = original en 25 cuadros (máx.
  0,1/255), voz 25 de 25 (correlación >= 0,99).
- Pruebas: editor 329 (+23), motor 168 (+6), servidor (+9: huecos, `set_piece`, `set_media_range`, corte viejo).

### Clips de apoyo al instante (rama `broll-speed`, 2026-10-29)
- Síntoma: en vivo los B-roll (`cutaway` con `archivo.mp4@t`) no aparecían nunca o tardaban minutos; la exportación sí
  los mostraba. Medido en Chrome con `laura_02` versión C (3 cutaways del video de BidFlow: 152 MB, 14 Mbps, un
  cuadro clave cada 2 s; velocidades 1,6x, 1,8x y 1x).
- Causa 1 (VPS): una ruta de archivo que empieza con `/` (`/host/extra/...` en Linux) se tomaba como URL de la página:
  el navegador pedía el B-roll al propio sitio y nunca a `/preview/file`. Ahora toda ruta del plan pasa por el servidor.
- Causa 2 (local y VPS): el video de apoyo corría a la velocidad del reproductor (1x) y no a la del clip (1,6x); se
  atrasaba, se re-buscaba cada 0,3 s y cada búsqueda cancelaba la anterior. Con un archivo pesado o una red lenta
  ninguna terminaba: 0 de 59 y 0 de 99 cuadros correctos a 20 Mbps. Ahora corre a velocidad x clip, nunca busca
  encima de otra búsqueda, salta a donde estará el cabezal al terminar (tiempo de búsqueda medido) y, si el
  reproductor se traba, espera en vez de volver atrás.
- Causa 3: al arrastrar el cabezal cada cuadro reiniciaba la búsqueda (1 de 36 cuadros con imagen). Ahora las
  búsquedas se encadenan y se ven cuadros durante el arrastre.
- Copia liviana por archivo (720 px, cuadro clave cada 0,5 s, ~2 Mbps, faststart): 152 MB -> 22,6 MB, 9-16 s en la
  laptop, una vez, en segundo plano al abrir el proyecto (`<proyecto>/cut.studio/preview/clips/`). La vista previa la
  usa en cuanto existe; render y exportación siguen con el original. El navegador la guarda en su Cache API (solo con
  el editor quieto) y al volver a entrar no descarga nada.
- Los clips que empiezan pronto (reproduciendo 2,5 s, en pausa 3 s) dejan su video en el primer cuadro antes de
  llegar: cutaway, refs en vivo, split-screen en vivo y clips de medio.
- HEAD en `/preview/file` (antes 404), ETag fuerte (rangos reanudables), copia inmutable (`max-age` 1 año).
- Medido (`pnpm check:broll`, Chrome sin GPU, local y con red limitada a 20 Mbps / 60 ms):

  | | Antes | Después |
  |---|---|---|
  | Primer cuadro al llegar reproduciendo, local | 333-1410 ms | 0-19 ms (ya cargado) |
  | Primer cuadro al llegar reproduciendo, 20 Mbps | nunca (1,6x y 1,8x), 1,8 s (1x) | 0-19 ms |
  | Cuadros correctos reproduciendo, local | 5-56 % | 91-100 % |
  | Cuadros correctos reproduciendo, 20 Mbps | 0 % (1,6x y 1,8x), 5 % (1x) | 80-100 % (36 % una vez: primer play mientras carga el corte) |
  | Buscar dentro del clip, local / 20 Mbps | 268-386 ms / 0,2-4,2 s | 99-195 ms / 107-213 ms |
  | Descarga del B-roll por sesión | 55-190 MB | ~41 MB la primera vez, 0 al volver a entrar |

- Sin copia (los segundos mientras se crea la primera vez) y a 20 Mbps, el clip a 1,6x del original sigue sin poder
  verse en sincronía: necesita 14 x 1,6 = 22 Mbps. Por eso la copia liviana.
- Pruebas: editor 346 (+14: sincronía sin tormentas de búsqueda, rutas posix / Windows, copias guardadas), servidor
  (+4: HEAD, rangos, ETag, una sola copia por archivo, nombre nuevo si el archivo cambia).

### Exportación más rápida (rama `export-speed`, 2026-10-29)
- Medido con `tools/bench_export.py` (tiempo por etapa, CPU de todos los procesos, comparación cuadro a cuadro y de
  loudness) en una PC Linux de 8 hilos y 16 GB compartida con otros procesos (carga 6-30 durante las pruebas: comparar
  proporciones y CPU), `laura_02` versión C (30,5 s, 914 cuadros, preset `reels-1080`; el matte del corte ya estaba).
- Antes, por etapa (primera exportación, 3 corridas): preparación 12-18 s; render de 16 trozos en 1 proceso 294-441 s
  (efectos en Python ~250 ms de CPU por cuadro + una codificación intermedia x264 medium ~325 ms); mezcla y master
  5-6 s recién después del render; segunda codificación del video entero (x264 slow, ~470 ms por cuadro) 88-122 s,
  sola, después de todo; unión < 1 s. Total 405-574 s, 1036-1084 s de CPU. El video se codificaba dos veces y se
  decodificaba una vez de más; la codificación final no se guardaba: repetir la exportación = 135 s (122 s de
  recodificar) y cambiar un texto = 132 s (2 trozos + recodificar todo).
- Encontrado además: los B-roll acelerados (cutaway a 1,6x) buscaban (seek) el cuadro en cada cuadro: 0,25 s cada
  uno (9,0 s vs 1,5 s cada 60 cuadros, mismos píxeles); el grade releía cuadros en cada render (1,7-2,7 s); el perfil
  de la máquina eligió 1 proceso de render en 8 hilos (medido en un momento ocupado); la caché de render y la de la
  mezcla guardaban solo la última versión. El arranque de Python aquí es 0,3-0,5 s (no es un costo en Linux).
- Ahora:
  - Los cuadros van de los efectos directo al encuadre y al códec del preset, por segmentos de 4 s (2 trozos de la
    misma grilla) en todos los procesos de render: una sola compresión, sin video intermedio y sin la etapa final de
    recodificación. VP9 / AV1 siguen con los trozos + una codificación.
  - Segmentos guardados por contenido (`cut.studio/export_cache/`): la clave son las claves de sus trozos (plan, corte,
    matte, grade, código) + los ajustes del preset. Repetir = solo unir archivos; un cambio rehace solo sus segmentos;
    un segmento guardado no necesita renderizar sus trozos.
  - La mezcla y el master corren en paralelo con los cuadros; el AAC del master (ya verificado en true peak) se copia
    cuando el preset pide AAC 256k, en vez de recodificarlo.
  - Lectura de cuadros: saltos cortos hacia adelante se decodifican en vez de buscar, y el mismo cuadro pedido dos
    veces se reutiliza (B-roll, split-screen, clips de medio, cutaways).
  - LUTs del grade en caché (`cut.studio/grade/`, por video, look, tomas y si hay persona). Efectos que empiezan en el
    mismo cuadro comparten su decodificación y matte al calentarse.
  - Procesos de render: al menos 1 por cada 4 hilos (según RAM, ~2,5 GB cada uno); la medición toma lo mejor de 2.
    Medido en un clip de 16 s con la PC cargada: 1 proceso 118-121 s, 2 = 97-104 s, 3 = 106 s, 4 = 93 s (+0,85 GB
    de RAM por proceso). Aquí pasa de 1 a 2.
  - Cachés de render / mezcla / exportación guardan las últimas 3 / 4 / 3 corridas (`recent.json`): versiones y presets
    no se borran entre sí.

  | laura_02 C, reels-1080 (esta PC) | Antes | Ahora |
  |---|---|---|
  | Primera exportación | 405-574 s (CPU 1036-1084 s) | 201-215 s (CPU 678-738 s) |
  | Repetir la misma exportación | 135 s | 0,8 s (1,6 s por el servidor) |
  | Después de cambiar un texto | 132 s | 45-65 s (2 de 8 segmentos) |
  | Por el servidor (trabajo completo / motor) | - | 209,7 s / 208,9 s (el envoltorio suma 0,8 s) |

- Etapas ahora (primera): preparación 0,1 s, grade 1,7-2,7 s (luego 0), segmentos (efectos + codificación final a la
  vez) 197-213 s, mezcla 6-9 s en paralelo (0 s de espera), unión 0,3 s.
- Salida: frente a una referencia sin pérdida (los mismos cuadros sin comprimir) antes 44,48 dB (peor cuadro 42,17 dB,
  diferencia máxima 61/255), ahora 45,32 dB (43,35 dB, 52/255): más cerca del original porque se comprime una vez.
  Antes vs ahora 45,1 dB. Repetir = el mismo archivo byte a byte; exportación con segmentos guardados = idéntica a una
  desde cero (prueba). Render final (`_FINAL.mp4`) idéntico cuadro a cuadro al de antes. Loudness -10,1 -> -10,0 LUFS
  (el valor exacto del master), true peak -1,1 dBTP en ambos. Archivo 37,1 -> 41,4 MB (+12 %: el grano del film-look
  sobrevive a una sola compresión; mismo CRF 18); un cuadro clave cada 4 s. Probados también youtube-1080, square-1080
  (face-crop), HEVC, ProRes, VP9 y WAV.
- Efectos que fijan su primer cuadro (match-cut, pause-point): los segmentos empiezan cada 120 cuadros en vez de 60,
  así que coinciden con una exportación continua en más casos (no empeora).
- Lo que queda (con 2 procesos): efectos en Python ~250 ms de CPU por cuadro y x264 slow ~470 ms por cuadro (la misma
  exportación con compresión sin pérdida tarda 100 s: la mitad del tiempo es comprimir). Con GPU: NVENC / QuickSync
  quitan casi toda la compresión, y el matting en GPU (52 ms vs 290 ms por cuadro en CPU) quita lo más lento de un
  video nuevo: un clip de 16 s sin matte tardó 374 s la primera vez (1349 s de CPU, casi todo matting). El render
  final no comparte trozos con la exportación (otro tamaño: 1080x1936 vs 1070x1918 en este video, y otro códec).
- Pruebas: motor 177 (+5: segmentos reusados solo con los mismos trozos, ajustes y corte; repetir = mismo archivo;
  parcial = desde cero; grade en caché; cachés con las últimas corridas; piso de procesos; saltos de cuadro =
  búsqueda). Servidor sin cambios: 268 + 3 omitidas; `ids.test.ts` (ruta de Windows) falla en Linux antes y después.

### Pestaña Media = el bin del proyecto (rama `media-bin`, 2026-10-29)
- Antes la pestaña Media solo mostraba el video subido y los archivos subidos. Ahora es el bin del proyecto, como el
  panel Project de Premiere: lista TODO lo que contiene la edición, calculado del plan en memoria (`model/bin.ts`).
- Secciones plegables con contador y buscador: Video (el video principal con "main", cada video que usa algún clip:
  clips de medio, `images` / `source` / `file` de los efectos, también archivos FUERA de la carpeta del proyecto, más lo
  subido que aún no se usa, marcado "unused"), Audio (la música de `plan.music.file`, sonidos), Images, Text (cada clip de
  texto con sus palabras; los subtítulos con las palabras dichas en su rango), Effects (por fila, como el timeline),
  Transitions, Grade y Other files (LUT, carpetas).
- Cada entrada: miniatura (tira del servidor o primer cuadro del archivo, sin procesar nada nuevo), nombre, "used in 3
  clips: 10.7 s, 14.5 s, 29.2 s" y los `@t` usados; clic = selecciona los clips y lleva el cabezal (otro clic = el
  siguiente uso); "dónde se usa" despliega cada uso; acciones: imagen en imagen, pantalla completa, sincronizar, usar
  en el clip elegido, arrastrar al timeline. Un archivo de fuera del proyecto se copia a los assets antes de ponerlo
  (los clips de medio solo aceptan archivos del proyecto).
- Rápido: lista virtualizada (solo las filas en pantalla). Medido: plan de 3000 clips con 20000 palabras -> 3061
  entradas en 33 ms; laura_02 (29 clips): 33 entradas, 21 filas montadas.
- Verificado en Chrome (servidor propio, copia de laura_02): el video BidFlow (3 usos: 10.7 / 14.5 / 29.2 s, `@9` `@24`
  `@76`), la música, los 11 textos, 9 efectos, 6 transiciones y 2 de grade; el clic en BidFlow selecciona los 3 clips y
  pone el cabezal en 10.7 s. Seleccionar en Media ya no salta a la pestaña Styles.
- Pruebas: editor 347 (+15: todos los tipos de clip, `@t`, listas, rutas externas, sin usar, velocidad).

### Correcciones (2026-10-29)
- **Versión activa compartida.** Antes abrir el editor con `?version=a` cambiaba la versión activa para todos y las
  ediciones por API/MCP caían en otra versión (en un proyecto real, 3 guardados de una versión cayeron en otra). Ahora
  cada cliente trabaja en la versión que nombra: la pestaña del editor manda `X-Reel-Version` en cada llamada (URL
  `?version=` y el selector cambian solo esa pestaña), REST acepta `?version=` / `X-Reel-Version`, las 51 herramientas
  MCP de proyecto (de 68) aceptan `version`, el CLI `--version`. Sin versión: la versión por defecto del proyecto (lo de antes,
  `active` en versions.json); el selector tiene "Set as default version" y el inicio la muestra como "default".
  Historial: deshacer/rehacer propio por versión (el historial viejo se separa por versión al primer uso), y deshacer
  un cambio del plan de una versión ya no revierte un corte hecho después en otra. Render / export / still / preview /
  sonido en vivo fijan su versión al encolarse (render de B = `<nombre>_B_FINAL.mp4` aunque el default sea otro;
  renders de A y B ya no se juntan, previews de A y B no se cancelan, stills por versión). Medido: 16 guardados
  simultáneos A/B sin cruces; Chrome headless con dos pestañas sobre una copia de laura_02 (A y B abiertas, default C):
  cada pestaña guardó solo en su versión, C y plan.json intactos, recargar con `?version=a` y pasar la otra pestaña a C
  no cambiaron nada más, y el deshacer del servidor en A solo tocó A; render real de B con C por defecto: 8 min 21 s,
  `laura_02_B_FINAL.mp4` (65,8 MB) registrado solo en B. Pruebas: servidor 11 nuevas (246 en total; las 2
  que fallan antes y después son de entorno: biblioteca de música y subida por socket), editor 3 nuevas (310), motor 156.
- **Orden de las piezas en el corte.** El corte reordenaba las piezas por tiempo de origen e ignoraba el orden del
  editor (mover una pieza no llegaba a la exportación). Ahora respeta el orden de `edl.json`.
- **Subtítulos puestos por plan sin `words`** (`set_plan`, `PUT /plan`, un plan escrito a mano) se veían en vivo pero no salían en la exportación. Ahora el plan que recibe el motor (render, exportación, preview,
  cuadro fijo) completa cada subtítulo sin `words` con las palabras del proyecto (`words_out.json`, o las del análisis
  en tiempo de edición), igual que la vista en vivo. Pruebas: servidor +2.
- **Pestaña Media difícil de encontrar.** Con el panel angosto (220-380 px) las pestañas se mostraban solo con ícono; ahora se acomodan en una grilla de 4 por fila (2 filas) y SIEMPRE llevan el nombre
  (a 220 px: 55 px por pestaña; a 260 px: 65 px); en una sola fila desde 381 px (7 pestañas) o 431 px (8, con el
  inspector). El ícono de Media va siempre en el color de acento, con tooltip "Media - your videos, photos and audio".
  Timeline: al abrir un proyecto y al agregar un clip de medio, las filas de video (V2... y V1) quedan a la vista sin
  bajar el scroll (960x560: antes V2 a 75 px debajo del borde, ahora visible); si el usuario ya movió el scroll, al
  abrir no se toca. Pruebas: editor 365 (+4).

### Volver a entrar al proyecto al instante (rama `editor-load-cache`, 2026-10-29)
- Síntoma: al volver al inicio y abrir otra vez el proyecto se descargaba y preparaba todo de nuevo (video, matte,
  efectos, clips de apoyo, miniaturas); al recargar la página, peor.
- Causas, medidas en Chrome (`pnpm check:reopen`, `laura_02` versión C, 3 B-roll de BidFlow):
  - El reproductor en vivo se destruía al salir: contexto WebGL, programas, texturas del matte, textos y efectos ya
    dibujados, los videos de apoyo; al volver se hacía todo de nuevo. El video principal también (un `<video>` nuevo
    cargaba el corte desde cero).
  - El matte (`/preview/matte`) se enviaba sin ETag y con `no-cache`: 4,84 MB otra vez en cada entrada y recarga.
  - El catálogo (275 KB), el proyecto y la onda de voz sin ETag: completos en cada recarga.
  - `/media/...?v=` (corte, original, finales, miniaturas) con `no-cache`: el navegador revalidaba cada rango.
  - La tira de cuadros del timeline se volvía a sacar del video en cada recarga (5,9-6,4 s), y las miniaturas de escena
    de la biblioteca abrían el corte en un tercer `<video>` que se cortaba a medias: el navegador dejaba de guardar el
    corte en su caché (una recarga lo bajaba entero otra vez, 20,8 MB).
  - Las miniaturas en vivo de la pestaña Styles dibujaban mientras el reproductor esperaba su cuadro (en una máquina
    sin GPU, 0,5-2,6 s del hilo principal al abrir).
- Ahora:
  - El reproductor en vivo y el video principal se guardan 90 s al salir del editor (uno, solo para el mismo
    proyecto): al volver aparecen como quedaron, sin descargar ni preparar nada. Al volver se vuelve a preguntar al
    servidor lo que podría haber cambiado (meta, partes del matte que fallaron, copias livianas, imágenes y archivos
    de subtítulos: solo se rehace lo que cambió).
  - Servidor: los URL con versión (`/media/...?v=<mtime>`) son inmutables (el navegador no pregunta); el matte va con
    ETag y es inmutable bajo la versión del matte que da la meta (`X-Reel-Matte`, cambia con el corte y el tracking);
    toda respuesta JSON de GET lleva ETag (304 si no cambió).
  - Editor: la meta ya leída se usa al instante y se revalida; el matte se guarda comprimido en memoria (48 MB como
    máximo); las copias livianas de B-roll quedan abiertas para la pestaña (mismo `blob:`); la tira de cuadros y las
    miniaturas de escena se guardan en la Cache API (solo de videos con versión: un corte nuevo no muestra cuadros
    viejos); las miniaturas de Styles esperan a que el reproductor tenga su cuadro completo (4 s como máximo).
- Medido (`pnpm check:reopen`, Chrome headless sin GPU, misma máquina y carga, ms desde abrir hasta el cuadro
  completo con matte, textos y efectos; "B-roll" = búsqueda sobre cada uno de los 3 clips de apoyo):

  | | Antes | Después |
  |---|---|---|
  | Volver a entrar, local: cuadro completo | 1248-1506 ms | 496-620 ms |
  | Volver a entrar, local: B-roll | 343-1470 ms | 223-762 ms |
  | Volver a entrar, local: descargado | 4,85 MB (15 pedidos) | 0 MB (7 pedidos, todos 304) |
  | Volver a entrar, 20 Mbps / 60 ms: cuadro completo | 921-932 ms | 510-621 ms |
  | Volver a entrar, 20 Mbps / 60 ms: B-roll | 533-1007 ms | 245-623 ms |
  | Volver a entrar, 20 Mbps / 60 ms: descargado | 4,85-6,22 MB | 0 MB |
  | Recargar, local: cuadro completo / tira de cuadros | 1781 / 6421 ms | 1613 / 887 ms |
  | Recargar, local: descargado | 5,15 MB (matte 4,84, catálogo 0,28) | 0,01 MB |
  | Recargar, 20 Mbps / 60 ms: cuadro / tira / B-roll máx. | 1879 / 9419 / 2367 ms | 1680 / 1050 / 1647 ms |
  | Recargar, 20 Mbps / 60 ms: descargado | 9,43 MB | 2,76 MB (rangos del corte) |
  | Primera vez (nada guardado), local: cuadro completo | 1826 ms | 1737 ms |

- Pruebas: editor 368 (+7: meta guardada e invalidada, claves de la tira solo con versión, video principal guardado y
  soltado, espera de Styles con tope, copias por página), servidor (+5: `?v=` inmutable solo si coincide y el archivo
  está quieto, matte inmutable / 304 / versión nueva con tracking nuevo, ETag de JSON).

### Ideas y recetas propias para cualquier IA (2026-10-29)
- `knowledge/ideas/ideas.jsonl`: 703 ideas adaptadas y reescritas desde cero para la plataforma (producto 180,
  explicativas 131, ganchos 100, fondos 42, procesos 40, transiciones 36, loops 34, datos 29, prueba social 26,
  pantallas de clase 23, 3D 20, overlays 18, tipografía 15, cierres 9). Control anticopia: ninguna comparte una
  secuencia de 6 palabras con su original (las 2 que la tenían se reescribieron), sin autores ni enlaces.
- `knowledge/recipes/`: 55 recetas de diseño (intención en inglés y español, beats con tiempos, layout 9:16 y 16:9,
  movimiento, paleta, tipografía, eventos de sonido, 3 variaciones, errores comunes).
- Todo en inglés, sin diccionarios ni intenciones en otros idiomas (decisión del dueño: la IA del usuario traduce, y
  el video sale en el idioma que pida el usuario). Se quitaron 1.046 intenciones en español de las ideas y las líneas en
  español de las 55 recetas.
- MCP / REST para navegar el catálogo: `list_recipes` (las 55: nombre, título, resumen de una línea, duración),
  `list_ideas` (por categoría, de a 50 por página, con el conteo por categoría), `get_recipe` (1 a 3 para combinarlas)
  y `get_idea` (hasta 5). `search_ideas` queda como atajo opcional por palabras en inglés (TF-IDF por campos).
  Límites por token y hora; nunca la biblioteca entera de una vez. La bóveda registra qué se abre, qué recetas se
  combinan y las búsquedas sin resultados (huecos del catálogo).
- Medido a mano: las recetas salen bien en todas las búsquedas de prueba (gancho con número -> `stat-punch`,
  antes / después -> `before-after`, llamadas -> `calls-answered`, cuenta regresiva -> `countdown`); las ideas son
  más irregulares en pedidos muy específicos ("demo para una clínica"): ahí falta contenido, y los huecos de la
  bóveda dirán cuál crear. Pruebas: servidor 299 (+8).

### Escenas: tomas de apoyo animadas con código (rama `scene-engine`, 2026-10-29)
- Una IA conectada por MCP puede hacer tomas de apoyo / motion graphics (HTML + GSAP) para un tramo del video y traerlas
  al proyecto. El servidor NO corre navegador: prepara y arma; el render es en la máquina del cliente
  (`tools/scene-render/render.mjs`, su Chrome); el clip vuelve con `import_asset` + `place_media`. Ejemplo completo en
  docs/AI.md "Scenes"; guía interna y planes en docs/SCENES.md.
- Herramientas MCP y REST nuevas: `scene_brief {id, start, end}` (duración exacta a los fps del proyecto, palabras con
  tiempos LOCALES, los bloques de subtítulos con el mismo algoritmo del motor, su estilo y la franja a dejar libre,
  paleta sacada del video de ese tramo por k-means, refs `@t`), `list_scene_templates` (para qué sirve cada una, cuándo
  usarla, duración, beats y esquema de parámetros; sin código), `build_scene` (UN html autocontenido por pedido:
  plantilla + runtime + parámetros + brief, GSAP adentro, minificado y ofuscado con terser, marca de agua `rs-<id>` en
  comentario / meta / atributos, licencia "solo para el proyecto <id>"; queda en `<proyecto>.studio/scenes/` y se baja
  con un enlace de 15 min) y `get_scene_guide` por tema (contrato, flujo, render, revisión, subtítulos, tiempos,
  colocar; 4,4 KB en total, 1,4 KB por defecto).
- 4 plantillas generalizadas de las 4 tomas aprobadas (sin nombres de clientes, con parámetros de textos, listas,
  paleta, beats, subtítulos): `node-graph` (operación conectada), `omnichannel-booking` (bandeja omnicanal + chat hasta
  la cita), `lead-priority` (análisis de conversación a lead priorizado), `voice-agent` (llamadas atendidas por un agente
  de voz). Subtítulos dentro de la escena con el estilo del motor (Inter 860, contorno, palabra dicha en el acento) solo
  si el tramo no tiene subtítulos del proyecto (esos se dibujan encima del clip).
- Anti-copia: plantillas, runtime y guía completa quedan en el servidor y no hay ruta ni herramienta que las sirva
  (probado con rutas y recorridos `..`); límites por token y hora (`REEL_SCENE_LIMITS`: 30 builds, 60 briefs, 120 guía /
  plantillas; 429 con los segundos de espera), parámetros hasta 16 KB. La protección fuerte es el render en el servidor
  (el cliente recibiría solo el video): diseñado en docs/SCENES.md como el camino principal, sin implementar.
- Bóveda de ideas (`<estado>/vault`, fuera de los proyectos, sin vencimiento, solo para el dueño, sin ruta ni UI):
  cada build / brief / rechazo con tenant, token (hash), proyecto, plantilla, parámetros y pedido (sin correos ni
  teléfonos), entradas del brief (sin palabras ni medios), marca de agua, sha256 y copia del html (gzip, 35-37 KB).
- Medido (Ryzen 5 1500X, RX 560, carga ~4): `build_scene` 0,65-1,0 s; archivo 1,66 MB con fuentes (92-94 KB sin ellas).
  Render de `node-graph` 8 s 1080x1920 (240 cuadros): GPU Vulkan 18,6 fps (12,9 s) con 2 Chrome, 19,0 fps con 4 (el
  GPU es el límite); SwiftShader (raster en CPU, `--disable-gpu`) 6,6 fps (36,6 s); el SwiftShader de ANGLE que usaba
  la herramienta de referencia rinde la mitad (2,6 vs 4,9 fps en la misma carga). GPU vs CPU: PSNR 48,4 dB. Capa alfa
  (PNG en MOV) 4,3 fps, 237 MB por 5,4 s. 6 fotos + hoja de contacto: 2,6 s. Salida verificada con ffprobe (H.264 High
  4.0, yuv420p, BT.709, cuadros exactos).
- Imagen Docker: +4,4 MB (escenas 190 KB, terser 4,2 MB); sin Chromium. Chromium en una imagen de workers aparte:
  +193 MB medido (Chromium 156 + fuentes Liberation sobre python:3.13-slim-trixie con ffmpeg: 213 -> 406 MB; necesita
  las librerías GL de Mesa que la imagen actual quita).
- Pruebas: servidor 285 (+11: herramientas, brief, build con marca de agua y licencia, ninguna ruta sirve fuentes ni la
  bóveda, límites, bóveda sin datos personales, render real con la CLI y CLI que rechaza red / otro origen); falla solo
  la de entorno conocida (biblioteca de música).
- Pendiente: render en el servidor con workers aislados (docs/SCENES.md 6), capa alfa que el motor pueda superponer
  (hoy lee rgb24), driver canvas probado con plantillas propias, eventos de sonido de la escena (whoosh / pop en los
  beats), plantillas con fondo transparente para superponer sobre el video.
### Todo el editor por MCP (fase 2, rama `mcp-coverage`, 2026-10-29)
- Inventario de cada función del editor y cada parámetro contra MCP / REST / CLI: [COVERAGE.md](COVERAGE.md)
  (90 funciones, en inglés porque lo leen las IA).

  | | ok | parcial | falta |
  |---|---|---|---|
  | Antes (`main`, 71 herramientas MCP) | 66 | 14 | 10 |
  | Ahora (92 herramientas MCP) | 86 | 4 | 0 |

- 21 herramientas MCP nuevas, en módulos propios (`server/src/mcp/coverage.ts` y los que registra; `server.ts` solo
  suma una línea de registro):
  - Archivos grandes: `start_upload` devuelve un link firmado (24 h) al que el cliente manda los pedazos con PATCH
    (8 MB, reanudable con HEAD) sin otra clave, así funciona también con un token que solo abre /mcp;
    `upload_chunk` (base64, 16 MB por llamada) para clientes que solo llaman herramientas; `upload_status`,
    `cancel_upload`. Antes: base64 de 40 MB como máximo. Medido local: 20 MB en 0,13 s por el link firmado
    (3 PATCH de 8 MB); `reel upload` 20 MB en 0,48 s contando el arranque de la CLI.
  - Keyframes: `list_keyframes` (qué se puede animar, con rango), `set_keyframe`, `set_keyframes`, `move_keyframe`,
    `remove_keyframes`, con las curvas del editor (linear, in, out, inout, hold), cualquier parámetro numérico y la
    opacidad, valores revisados contra el rango del catálogo, una revisión (un deshacer) por llamada. Antes no se podía:
    el esquema de `edit_clips` rechazaba el objeto keyframes.
  - Presets propios: `save_preset` (el look de un clip con nombre, `my-<nombre>`), `list_user_presets`,
    `delete_preset`; se aplican con `apply_preset` y en todo op de preset / swap. Hoy se guardan por proyecto
    (`presets.json`); la interfaz `PresetStore` deja pasarlos a un almacén por usuario en la fase 4.
  - Descargas: `list_downloads` da los finales de cada versión y las exportaciones con links firmados (1 h por
    defecto, máximo 7 días; con `job_id` el archivo de ese trabajo); `list_export_presets`.
  - Sonido: `set_audio_beds` (voz / música / sfx: mute y ganancia; antes `update_row` los rechazaba),
    `set_voice_audio` y `set_music` (clave por clave y revisados; antes `set_settings` reemplazaba el objeto entero sin
    revisar), `set_piece_audio` (ganancia / mute / desfase de la voz de un pedazo; antes solo `set_edl` entero).
  - Edición: `set_framing` (antes `set_settings` descartaba `framing`), `edit_words` (corregir palabras sueltas),
    `duplicate_clips` (con keyframes; los parámetros de tiempo se mueven con la copia).
- Links firmados (`server/src/services/signed.ts`): HMAC-SHA256 del uso, la ruta exacta y el vencimiento, clave al azar
  en el directorio de estado (0600). Abren solo su subida o su archivo, solo con sus métodos, hasta que vencen.
- REST: 13 rutas nuevas (gemelas de las herramientas, en el OpenAPI). CLI: `reel upload`, `downloads`, `download`,
  `tools` y `reel tool <nombre>`, que llama cualquier herramienta MCP (la CLI llega a todo).
- Arreglos de paso: `add_clip` / `update_clip` con `track: "new"` devolvían `clip: null`; guardar keyframes daba el
  aviso "effect params are normally strings or numbers".
- Pruebas del servidor: 289 pasan (+10), 3 omitidas, 1 falla conocida (`api.test.ts`, falta la música en esta
  máquina). Recetas solo por MCP sin el motor (`server/test/recipes.test.ts`): hook con título + crash zoom en el
  primer corte + zoom con keyframes; subtítulos con estilo, movidos, una palabra corregida y el look guardado y
  reusado; B-roll subido en pedazos como PiP con fundidos y opacidad animada; exportar, render y links de descarga
  (con un token que solo abre /mcp); camas de audio, voz, música, encuadre y la voz de un pedazo. Más
  `coverage.test.ts`: rutas REST, alcance (una sesión no ve subidas ni proyectos ajenos) y firmas.
- Queda parcial (ver COVERAGE.md): borrar clips con ripple y trims ripple / roll de clips de efecto (dos llamadas),
  roll de pedazos (dos `trim_piece`), listar trabajos recientes por MCP. Los presets propios aún no se ven en el panel
  Styles del editor (fase 4); `j_cut` / `l_cut` están en el contrato pero no se editan en ningún lado.
  (hoy lee rgb24), driver canvas probado con plantillas propias, plantillas con fondo transparente para superponer
  sobre el video. (Los eventos de sonido de la escena ya están: ver "Sonido" abajo.)

### Sonido: banco propio, motor del dueño, eventos de escena y paquetes privados (rama `sound-bank`, 2026-10-29)
- **Motor del kit del dueño** traído y generalizado en `studio/sound/` (solo numpy + ffmpeg, sin librosa / pedalboard /
  scipy): presets evento -> sonido con silencios a propósito, perfil por tipo (nivel, prioridad, bus, separación),
  raleo (separación mínima, fatiga -1 dB por repetición hasta -4, enmascarado -6 dB por prioridad a < 90 ms, flicks
  descartados a < 150 ms de algo más importante, máximo 3 golpes cada 300 ms, tramos de tecleo unidos), buses, ganancia
  fija +20 dB, compresión 2:1, techo -1,5 dBTP; controles sin oír (seco, un solo golpe, graves, > 15 kHz, fundidos, DC,
  flick, silbido, pico real, LUFS de 3 s, densidad, sincronía) y muestrario con índice + `veto` / `unveto`.
- **Banco propio: 145 archivos, 31 tipos, 4,5 MB** (48 kHz mono 16 bits) en `studio/sound/bank/`: 29 tipos
  sintetizados x 5 variaciones (impact / sub_drop / riser x 3) + 5 teclas y 1 cama de tecleo grabadas (CC0, registro de
  licencia interno en `studio/sound/cc0/LICENCES.json`, 0,3 MB). Síntesis por capas: transitorio + cuerpo + cola corta,
  modos resonantes (clics, toques, tarjetas, sellos), FM (campanas, notificaciones, timbre, éxito), barridos de ruido
  coloreado (whoosh / swish / whip / swoosh / scan), sala sintética difusa (60-200 ms), saturación suave,
  micro-variaciones por semilla. Se regenera igual byte por byte: `python -m studio sound build` 2,5 s, `verify` 2,5 s.
  **Nada de Boom Library ni Epic Stock Media** (ni copiado, ni remuestreado, ni analizado).
- **Calidad (`python -m studio sound check`, 3,1 s): 145 / 145 sin problemas.** Pico real -5,8 a -15,3 dBTP; > 15 kHz
  -15,8 dB como máximo (límite -15); cola a -50 dB <= 437 ms en los one-shots (límite 450); 0 ecos; graves dentro de
  su límite por tipo; whooshes con tono <= 24,6 dB (límite 25); duración de los one-shots 37-473 ms (mediana 143 ms);
  cambio de tono con remuestreo de banda limitada: imágenes a -121 dB (lineal daba -30 / -40).
- **Vocabulario único**: 52 eventos (8 en silencio a propósito) + 28 alias, el mismo de las recetas
  (knowledge/recipes/README.md, tabla ampliada) y de las plantillas; `studio/sound/events.json`.
- **Eventos de escena -> sonido en el proyecto**: el runtime de escenas tiene `S(evento, t)`; el servidor corre
  scene.js en un `vm` de Node con un DOM de mentira para sacar los eventos sin navegador; `build_scene` devuelve
  `sounds` y guarda `<nombre>.sounds.json`; `scene_sound {id, clipId, scene}` los pone en el clip (`scene_sounds`, en
  segundos del archivo) y el motor los mezcla como sfx de esa toma (siguen al clip si se mueve, recorta o acelera; el
  editor los oye en la pista del reproductor). Medido en las 4 plantillas: 10-18 eventos, 2-6 cambios de raleo,
  -22,7 a -23,8 LUFS (máx. 3 s -22,0), pico real -7,4 a -9,6 dBTP, 100 % de los golpes dentro de un cuadro (máx.
  2,6 ms); mezcla de una escena de 10,5 s: 0,49 s.
- **Efectos del motor con el banco**: `"sfx_bank": true` (o `set_settings`) hace que los sonidos automáticos de efectos y
  transiciones salgan del banco en su momento clave (apagado por defecto hasta que el dueño apruebe el banco de oído).
  `plan.audio.sounds` acepta `{"t", "event"}`.
- **Paquetes de sonido privados**: `sound_pack_add` (desde un asset del proyecto, hasta 25 MB / 30 s), `list_sound_packs`,
  `sound_pack_assign`, `sound_pack_remove`, `set_sound_pack`; en `<proyecto>.studio/sounds/<pack>/`; ganan al banco en
  los eventos que cubren; nunca visibles ni usables desde otro proyecto, nunca al banco ni a la bóveda.
- **Muestrario**: `/home/dikay/Vídeos/reel-studio - muestrario de sonidos.mp4` (217 s, 2,6 MB: 145 sonidos, 52
  eventos, una escena de prueba) + índice `.txt` (segundo -> número -> sonido -> eventos -> origen). Vetar: `python -m
  studio sound veto pop_3`.
- Pruebas: motor 201 (+24), servidor 300 + 5 omitidas (+12; falla solo la de entorno de la biblioteca de música), web 373
  (+1 plan de prueba con sonidos de escena en el espejo del motor).
- Pendiente: aprobación de oído del muestrario (y vetos), luego `sfx_bank` por defecto; la capa instantánea del editor
  no tiene muestras del banco (mientras llega la pista nueva esos sonidos callan un momento); nombres libres de la
  biblioteca de ideas sin equivalente (`ambient_bed`, `record_scratch`, ...); paquetes por usuario (fase 4).

### Referencias: "esto, pero para mi marca" (fase 13, rama `reference-analysis`, 2026-10-29)
- **`analyze_reference {id, asset | url | data | ref, transcribe?, wait?}`** (MCP, REST `POST /api/projects/:id/references`,
  CLI `reel reference`): la referencia entra al proyecto por la misma importación segura que `import_asset` (solo
  http/https públicos, 500 MB); los enlaces de YouTube, Instagram, TikTok, Facebook, X, Threads, LinkedIn, Vimeo,
  Pinterest, Snapchat, Twitch, Dailymotion y Reddit (y sus CDN) se rechazan con un mensaje que pide el archivo.
  Motor `studio/reference.py` (solo numpy, OpenCV, ffmpeg y el VAD que ya estaba; sin dependencias nuevas): una sola
  decodificación; tomas con corte y tipo de transición (corte, flash / light leak con su inicio, disolvencia, zoom,
  fundido), ritmo (cortes por minuto, largo de tomas, por tercios), hoja de contacto + un cuadro por toma (se devuelven
  como imágenes, hasta 12), paleta por toma y total, energía de movimiento y cámara, caras (talking head / persona /
  sin persona), zonas de texto probables, subtítulos quemados, cambios de texto; audio: voz (VAD), música (energía
  tonal sostenida + pulsos periódicos), efectos (golpes fuera de la voz), LUFS, grilla de beats si es periódica, línea
  de tiempo etiquetada; transcripción a pedido; estructura sugerida (gancho, secciones, cierre) marcada como heurística.
  Imágenes: tamaño, paleta, zonas planas vs cargadas, texto probable, caras, copia reducida.
- **`reference_frames {id, ref, times | shot}`**: hasta 8 cuadros exactos por llamada (160-1080 px).
- Caché por archivo (sha256) en `<proyecto>.studio/references/<16 hex>/`; trabajo `reference` con progreso y `wait`;
  límites 30 análisis / 120 pedidos de cuadros por hora por token; hasta 15 min de video.
- **Prompt `adapt_reference {id, ref?, brand?}`** y receta `knowledge/recipes/adapt-a-reference.md` (en el índice):
  analizar -> tabla de beats -> recetas y escenas -> marca, idioma y mercado del cliente -> lista de lo que no puede
  quedar (nada de footage, música, logos, personajes ni textos de la referencia).
- **Bóveda de ideas**: solo la estructura (tomas, ritmo, beats, paleta, perfil de audio, layout); nunca el archivo, su
  nombre, la URL, la transcripción ni textos.
- **Medido en las dos referencias del dueño** (copias en una carpeta temporal, originales intactos; PC Linux con carga
  8-28 por otros agentes):
  - `diana dussan video 1 (1).mp4` (98,1 s, 1080x1920, 29,97 fps): 18,1 s por el servidor (decodificación 12,2 s, audio
    6,7 s en paralelo; 251 MB de RAM pico); 19 tomas. **Los 8 cortes de la lista del dueño aparecen, todos a 1,1 cuadros
    o menos**: 4,505 (4,50), 21,288 (21,29), 62,863 (62,86), 68,235 (68,23) como corte; 12,21 / 31,53 / 39,97 / 46,11
    son light leaks y el inicio que da la herramienta es 12,246 / 31,565 / 39,973 / 46,146 (el corte bajo la luz, 0,13 s
    después). 10 límites más que la lista: flashes y cortes entre tomas de la misma persona (18,65; 36,87; 49,08; 52,12;
    55,22; 71,67; 83,15; 86,92) y dos zooms (65,20 al cuadro de llamada; 75,61, un acercamiento de la toma). Perfil: voz
    99 %, sin música clara, -21,05 LUFS. Transcripción a pedido: 51 s (es, 298 palabras).
  - Dots, Muse... (63,3 s, 720x1280, 30 fps): 11,2 s por el servidor; 8 tomas: 7,83, 14,5, 23,8 (Grok), 33,13 (MausBot),
    43,23 ("So basically"), 49,9, 57,23 (cierre); subtítulos quemados detectados (banda y = 0,78), voz 88 %, 2 golpes
    fuera de la voz, -14,3 LUFS. Primera transcripción en esta PC: 333 s (incluye la medición única del transcriptor y
    carga 19-28; la siguiente, la de Diana, fue 0,52x tiempo real).
  - Segunda llamada (caché): 0,29 s. Imagen 1280x720: 0,25 s. Respuesta MCP de Diana: 30 KB de JSON (con transcripción) +
    hoja de contacto 238 KB + 12 cuadros (~265 KB); 728 KB en disco por referencia.
- Límites (honestos, también en AI.md): los cambios animados de motion graphics (morph, deslizar, tipeo) no son cortes y
  no salen como tomas (en Dots no salen Muse ~17 s ni la tabla ~52 s; en Diana una animación de 23,5 s): se ven en la
  hoja de contacto. El texto se detecta por trazos, sin OCR: letra fina o de poco contraste (los subtítulos script de
  Diana) no se detecta. La música es una heurística (un tono sostenido cuenta como música; una cama muy baja bajo la voz
  se puede perder); golpes dentro de la voz pueden ser consonantes.
- Pruebas: motor 210 (+9: cortes a 1 cuadro, disolvencia, fundido a color, ritmo, paleta, tono vs silencio, estructura,
  caché y determinismo, cuadros, imagen plana / cargada / texto), servidor 327 + 3 omitidas (+7; falla solo la de
  entorno de la biblioteca de música): enlaces sociales y privados rechazados, una sola fuente, copia al proyecto,
  caché, bóveda sin palabras ni nombres, límites de cuadros, aislamiento por proyecto, REST, prompt y receta, y el
  motor real con un video sintético.
- Pendiente: OCR del texto en pantalla (leer las palabras y sus tiempos); detectar cambios animados de motion graphics
  como límites de escena; separar música de voz (hoy una cama bajo la voz se infiere de los silencios); la UI del
  editor para referencias (hoy solo MCP / REST / CLI).

### Cualquier idioma y cualquier alfabeto (fase 9, rama `any-script`, 2026-10-29)
- **Catálogo de fuentes completo:** 1.959 familias de Google Fonts (OFL / Apache / UFL; 722 sans, 474 display,
  358 manuscritas, 354 serif, 51 mono) en `vendor/fonts/catalog.json` (285 KB, solo metadatos: busca sin red;
  `python -m studio.fonts catalog-refresh` lo rehace). Se eligen en el editor (selector con búsqueda, categoría,
  alfabeto, peso e itálica, cada familia dibujada en su fuente) y por MCP (`search_fonts`) / REST / CLI. El parámetro
  `font` acepta un tipo propio (`anton`...), `"Roboto:700"`, `"Playfair Display:700i"` o `user:<nombre>`.
- **Una sola copia por estilo:** cada estilo se baja la primera vez (`studio.fonts`, instancia estática de Google
  Fonts) con su licencia al lado; se rechaza lo que no sea OFL / Apache / UFL. El mismo archivo lo usan el motor
  (PIL), la vista en vivo (canvas) y las escenas. Sin red: el motor y la vista usan el tipo propio de la misma
  categoría y peso (`X-Reel-Font-Substitute`) y el render queda marcado para rehacerse cuando llegue la fuente.
- **Fuentes propias del usuario:** ttf / otf / woff / woff2 hasta 20 MB, validadas con fontTools (woff2 pasa a ttf),
  en `<proyecto>/fonts/` (listo para pasar a un almacén por usuario en la fase 4); solo ese proyecto las lista y las
  usa (probado con un token de otro proyecto); nunca van a la caché compartida, al catálogo ni al baúl de ideas.
- **Respaldo letra por letra:** el texto se parte en racimos; cada uno usa la fuente pedida si tiene la letra, si no
  la Noto de su alfabeto al mismo peso (400 / 700 / 900), luego Noto Sans / Serif / Mono, luego Noto Emoji. Anton y
  Archivo Black caen en Noto Sans ExtraCondensed Black para el cirílico. El chino, japonés y coreano salen del idioma
  del proyecto (o del texto: kana = japonés, hangul = coreano). 27 alfabetos con su Noto (árabe, hebreo, siríaco,
  devanagari, bengalí, tamil, telugu, tailandés, lao, jemer, birmano, georgiano, armenio, etíope, CJK...).
- **Forma y derecha a izquierda:** las corridas en árabe, hebreo, índicos, tailandés, emoji y marcas combinadas se
  dibujan con libraqm (HarfBuzz + FriBiDi) y en el navegador con su propio HarfBuzz; las palabras de un subtítulo o un
  título en árabe / hebreo van de derecha a izquierda; la máquina de escribir escribe desde la derecha. Sin libraqm
  (Windows sin fribidi) se dibuja sin formas y `studio doctor` / `setup_env.py` lo avisan con el arreglo.
- **Subtítulos por alfabeto:** en chino, japonés, tailandés, lao, jemer y birmano las palabras se juntan sin espacio y
  cuentan un tercio por racimo para cortar el bloque; se corta también tras `。、！？，：；`, `،؛؟` y `।॥`. Mismo
  algoritmo en motor y vista (vectores compartidos: `web/test/fixtures/textruns.json`, pruebas en Python y TS).
- **Fuentes de respaldo en el equipo:** `setup_env.py` (paso 4) y la imagen Docker bajan 35 archivos, 34,6 MB
  (Noto Sans / Serif / Mono, árabe, hebreo, devanagari, tailandés y emoji a 400 / 700 / 900; chino, japonés y coreano
  a 900); con los tres pesos de CJK serían 79,4 MB. Medido: 41 archivos en 32 s. Tamaños por estilo: árabe 192 KB,
  hebreo 46 KB, devanagari 215 KB, tailandés 46 KB, Noto Sans 556 KB, emoji 885 KB, japonés 5,7 MB, coreano 6,2 MB,
  chino 10,5 MB. El resto se baja la primera vez que un texto lo necesita.
- **Escenas:** `build_scene` agrega solo los caracteres que le faltan a Inter / Playfair, como subconjuntos WOFF2 de
  la Noto de cada alfabeto en línea: ~3 KB por alfabeto y peso; ruso + árabe + japonés + hindi + un emoji = 26 KB; un
  texto en latín = 0 bytes.
- **Tamaños en píxeles y `fit`:** los tamaños (fracción del ancho) se ven y se escriben en px a 1080 de ancho
  (0,095 = 103 px), también en keyframes; MCP (`describe_effect`, `get_clip`) da el equivalente en px. Máximos:
  texto 0,5 (540 px, antes 0,3), subtítulos 0,2 (antes 0,14), contador 0,6 (antes 0,4); los gestos del reproductor
  siguen al catálogo. `fit: wrap` (texto y subtítulos) mantiene el tamaño y parte en más líneas entre palabras (o
  entre racimos en CJK / tailandés); `shrink` sigue siendo el valor por defecto, así los proyectos viejos salen
  igual; los clips nuevos del editor llevan `wrap`.
- **UTF-8 de punta a punta:** la salida del motor se partía a mitad de un carácter entre dos lecturas (8 lectores:
  motor, vista previa, medios, exportación, miniaturas, forma de onda, banda sonora): ahora se decodifica como flujo;
  ids de proyecto legibles en cualquier alfabeto (`привет-мир-<hash>`, solo emoji = `project-<hash>`; los ids ASCII no
  cambian y los viejos siguen abriendo); links firmados con ids codificados; CLI y JSON con los caracteres reales;
  stdout / stderr del motor en UTF-8 aunque la consola sea cp1252; nombres de escenas con letras no latinas.
  Subtítulos SRT / VTT nuevos (REST, MCP `export_captions`, CLI `reel captions`). Probado con un video llamado
  `Мир مرحبا 世界 नमस्ते.mp4`: subida, análisis, corte, plan y palabras por REST, editor y vista en vivo.
- **Rendimiento:** medir un texto plano cuesta 0,6 µs (memoria por cadena; antes 158 µs por llamada); dibujar una
  palabra a 64 px con borde: 3,9 ms en latín, 8,1 ms en árabe, 6,6 ms en japonés.
- **Hallazgo en Linux:** con libraqm instalado, Pillow usaba por defecto el diseño con kerning, distinto del que copia
  la vista en vivo (el de Windows). Ahora el texto plano usa siempre el diseño básico en todas las máquinas: en Linux
  y Docker el latín ya no lleva kerning y coincide con la vista y con Windows.
- **Paridad vista en vivo vs motor** (Chrome headless con SwiftShader: con Vulkan de la RX 560 el Chrome headless no
  decodifica el video; diferencia media 0-255 dentro del efecto y % de píxeles > 40; un cuadro por alfabeto):
  - kinetic: ruso 7,8 (6,7 %), árabe 4,1 (3,6 %), japonés 22,2 (16,1 %: bordes de letras CJK a 186 px, hinting de
    FreeType contra Skia; posiciones y anchos iguales), hindi 2,6 (2,4 %);
  - texto: ruso 1,0 (0,4 %), árabe 1,4 (0,9 %), japonés 1,3 (0,6 %), hindi 1,9 (1,4 %);
  - subtítulos: ruso 16,5 (11 %), árabe 13,6 (9,6 %), japonés 2,1 (1,2 %), hindi 4,7 (3,3 %); base en latín en la
    misma máquina 15,5 / 5,4 / 3,9 (diferencias de 1-2 px de avance que ya existían en Inter);
  - texto con `fit: wrap` a 0,08 / 0,15 / 0,25: ruso 3,8 / 1,9 / 1,3, árabe 2,9 / 1,5 / 2,6, japonés 2,5 / 2,0 /
    1,1, hindi 1,6 / 2,5 / 1,2.
  - Antes del arreglo de captura la vista se fotografiaba antes de que llegara la fuente de respaldo (diferencia ~78):
    ahora un cuadro con una fuente provisional (también dentro de rásters guardados) no es final hasta que llega.
- **Transcripción** (whisper small en CPU, frases generadas con un TTS en línea solo para la prueba): ruso 13 / 13
  palabras exactas; árabe 12 / 13 (المالة por المال, sin puntuación); japonés correcto salvo 早く por 速く, en 24
  piezas de 1-3 caracteres (el corte por racimos las agrupa); hindi 14 / 20 (ये, परीक्षन, रड़, कहर्च, इसलिये, है).
  Tiempos de palabra coherentes (la primera palabra en 0,0-0,78 s en árabe).
- Pruebas: motor 187 (+10), servidor 325 + 3 omitidas (+16; 1 falla conocida: falta la música en esta máquina), web
  406 (+34).
- Queda: emoji a color (hoy Noto Emoji monocromo, del color del texto, igual en motor y vista); Windows sin FriBiDi no
  da forma al árabe / índicos (se avisa); el corte de líneas en tailandés es entre racimos, sin diccionario; las
  fuentes de usuario son por proyecto hasta la fase 4; la imagen Docker no se construyó en esta máquina (estimado
  +35 MB por las fuentes, +0,2 MB `libfribidi0`, +5 MB `brotli`).

### Dispositivos y apps reales para las escenas (fase 14, rama `devices-kit`, 2026-10-30)
Que todo video hecho con la plataforma se vea como uso real. Son piezas reutilizables del kit de escenas
(`scenes/kit/parts/`): cada plantilla declara las que usa y solo esas entran en la escena. Todo está dibujado por
nosotros, sin logos de Apple ni íconos de marcas.
- **Mac (`mac`, `docs/parts/mac.md`):**
  - escritorio con barra de menú, Safari, app nativa con barra lateral, Finder, editor tipo VS Code, Terminal,
    diálogos y hojas, menú contextual, avisos arriba a la derecha y dock;
  - cursor con trayectoria, clic con rebote y onda, cambio de forma y etiqueta de nombre;
  - escritura con ritmo humano, scroll y ventanas que abren y cierran.
  - Plantillas `mac-browser-task` (8-16 s), `mac-terminal-run` (5,5-14 s) y `mac-app-window` (6,5-14 s), en 9:16 y
    16:9. Un lienzo horizontal real (`design_wide`) evita encoger el diseño vertical con barras.
- **iPhone (`phone`, `docs/parts/phone.md`):**
  - marco de titanio con reflejo, Dynamic Island con mensajes y barra de estado;
  - pantalla de bloqueo con notificaciones, acciones y estado confirmado;
  - pantalla de inicio con dock, y app que abre desde su ícono;
  - chat con burbujas, puntitos, sugerencias y tarjetas (confirmación, lista, progreso);
  - teclado con teclas que se iluminan, toques, deslizar, scroll calculado y avisos.
  - Plantillas `phone-chat-assistant` (10,5-16 s), `phone-approval` (5,5-10 s) y `phone-notifications` (5-14 s).
- **Sonidos:** el servidor calcula los de cada pieza sin navegador. Antes, las plantillas con piezas habrían salido
  mudas. Eventos a duración típica:
  - navegador 8;
  - terminal 6-8;
  - app nativa 12-13;
  - chat 11;
  - aprobación 5;
  - notificaciones 7.
- **Medidas:**
  - `build_scene` tarda 0,43-0,84 s;
  - una escena pesa 1,71 MB con las fuentes dentro;
  - la pieza Mac suma unos 20 KB y la de iPhone unos 51 KB, solo en las plantillas que las usan.
  - Pruebas: servidor 355 pasan, 3 omitidas.
- **Falta:**
  - fuente monoespaciada propia para la terminal;
  - arrastrar y soltar, Spotlight y pestañas de Safari;
  - plantillas que usen Finder y el menú contextual;
  - Android;
  - campo de texto de varias líneas y teclado de números y acentos;
  - burbujas de imagen y audio;
  - plantillas de teléfono en 16:9.

### Kit de marca (P1, rama `brand-kit`, 2026-10-30)
La marca se define una vez por proyecto y la usan todas las escenas, los subtítulos y los textos.
- **Herramientas:**
  - `get_brand_kit` / `set_brand_kit` por MCP;
  - `GET/PATCH/PUT/DELETE /api/projects/:id/brand` por REST;
  - `reel brand` en la línea de comandos.
- **Dónde se guarda:** en `brand.json` del proyecto.
- **Qué lleva:** nombre, paleta con aviso de contraste, fuentes del catálogo o del usuario, logo (un archivo del
  proyecto), tono, prohibidos, estilo de subtítulos, usuario, llamado a la acción y palabra clave ("comenta GUÍA"),
  e idioma.
- **Aislamiento:** solo se ve desde su propio proyecto.
- **Quién la usa:**
  - `scene_brief` la devuelve;
  - `build_scene` toma paleta, fuentes, nombre de app e iniciales cuando no se le pasan;
  - los subtítulos y textos creados por la API la usan por defecto;
  - `check_edit` avisa, sin bloquear, cuando algo se sale de la marca;
  - los flujos `make_promo`, `support_takes` y `adapt_reference` empiezan por leerla.
- **En el editor:** hay una pestaña Marca.
- **Medido:**
  - `get_brand_kit` tarda menos de 1 ms;
  - `set_brand_kit` tarda 3-51 ms;
  - `check_edit` con 30 clips sube 1,7 ms;
  - `build_scene` cuesta lo mismo;
  - una escena de teléfono con la fuente de marca pesa 1,45 MB, contra 1,72 MB sin ella.
  - Pruebas: servidor 364 pasan; editor 412 pasan.
- **Falta:**
  - logo en la exportación (marca de agua o placa final);
  - que las plantillas dibujen el logo;
  - hacer cumplir los prohibidos;
  - kit por usuario (fase 4).
  - En el VPS, por el túnel, la pestaña Marca se quedó en "Loading the brand..." porque sus peticiones quedan en cola
    detrás de otras. Lo investiga un agente aparte.

### Revisor de escenas y textos que no se salen (P1, rama `scene-lint`, 2026-10-30)
- **`text-fit` unida sobre la fase 9:** los textos largos con posición propia se quedan dentro del cuadro.
  Coincidencia entre la vista previa y la exportación (diferencia media de 0 a 255, SwiftShader):
  - textos en los bordes y esquinas, en latino y cirílico: 3,0-8,7;
  - tercio inferior largo: 20,1 (barra) y 39,6 (cristal, cirílico).

  El tercio inferior ya difería así sin ajuste (10,5 y 26,3), por el cristal esmerilado y 1 px de desfase. En las
  fotos, posición y tamaño coinciden a 1 px.
- **`lint_scene`** (MCP, REST y `reel lint`) revisa una escena en Chrome sin interfaz, sin GPU, y avisa de:
  - texto fuera del cuadro o desbordado de su caja;
  - elementos cortados por el borde;
  - texto en las zonas que tapa TikTok, Reels o Shorts (los datos están en `scenes/safe-zones.json`);
  - choque con la banda de subtítulos;
  - contraste bajo;
  - tramos sin movimiento;
  - demasiado texto a la vez.

  Cada aviso dice el tiempo, el elemento, el valor medido, el parámetro a cambiar y una sugerencia. `build_scene` corre
  la parte de geometría y devuelve sus errores. Los flujos del MCP piden arreglarlos antes de colocar la escena.
- **Medido:**
  - geometría dentro de `build_scene`: 0,8-1,2 s;
  - revisión completa de una escena de 10 s: 2,3-3,9 s, también en un contenedor sin GPU.
  - La imagen Docker ahora lleva Chromium (unos 381 MB; `REEL_WITH_CHROMIUM=0` lo quita). En el VPS la imagen pesa
    3,12 GB y Chromium es la 156.
  - Pruebas: servidor 375, editor 413 y motor 225 pasan.
- **Encontró problemas reales en las plantillas** (los arregla un agente aparte):
  - texto blanco sobre acentos claros (contraste 1,3-1,8:1);
  - la pregunta escrita se desborda en `phone-chat-assistant`;
  - el dock de `mac-terminal-run` queda dentro de la banda de subtítulos.
- **Falta:** calibrar las zonas seguras y los límites de densidad con publicaciones reales.

### Chat de IA que mira, planea y revisa (rama `chat-v2`, 2026-10-30; desplegado 1cf9f82)
- **Qué estaba mal** (conversación real del dueño en el VPS, proyecto `1024-1-1-95da8e79`, con `gemini-3.5-flash-lite`):
  - no analizaba el video: zooms de 0,3 s justo sobre los cortes, y respondía que "coinciden exactamente con los
    cortes";
  - ignoraba partes del pedido (pantalla dividida, detrás de la persona, imágenes de internet) sin decirlo;
  - leyó "no veo overlays ni transiciones" como una orden de quitar y borró todos los textos;
  - se felicitaba en cada respuesta ("perfecto", "impecable", "fluye perfecto").
- **Qué cambió:**
  - **Mira antes de editar:** herramienta nueva `analyze_video`. Da las tomas con sus cortes, el encuadre de cada toma
    (primer plano, plano medio o abierto) y dónde están la cara y la cabeza, con el espacio libre alrededor (datos del
    seguimiento de cara). También la ventana de cada toma donde cabe un movimiento de cámara, cada palabra con su
    segundo, los clips que ya hay y una hoja de contacto con un cuadro de cada toma. Sin ese análisis, una edición que
    agrega clips se rechaza.
  - **Plan escrito:** un lote que agrega 3 o más clips debe traer su plan: hora, toma y encuadre, qué y por qué, dónde
    va. El panel lo muestra plegado bajo la tarjeta de cambios y los turnos siguientes lo leen.
  - **Reglas que el servidor aplica a cada lote** (`server/src/chat/rules.ts`):
    - un movimiento de cámara que cruza un corte, cae sobre él o queda a menos de 0,3 s se mueve dentro de su toma;
    - un movimiento de cámara dura como máximo 5 s;
    - una transición va solo sobre un corte de la edición, una por corte;
    - nunca dos gráficos a la vez.
  - **Revisa antes de responder:** si puso gráficos y no los miró, se le pide una vez que mire cuadros fijos y corrija.
  - **Intención en contexto:** "no veo / le falta" es pedir que agregue; quitar solo con un verbo de quitar; si un
    mensaje se puede leer de dos formas opuestas, hace una sola pregunta corta y no cambia nada.
  - **Respuestas sin autoelogio:** el servidor quita "¡Listo!", "¡Quedó impecable!", "fluye perfecto" y parecidos.
    La respuesta dice qué hizo con sus tiempos, qué no hizo y por qué, y qué cuadros revisó.
  - **No se corta a medias:** con Gemini cada paso debe llamar una herramienta y la respuesta final es la herramienta
    `answer`. Antes un modelo podía terminar escribiendo su plan como respuesta.
  - **Más límite por paso:** 16.384 tokens de salida por paso, porque el razonamiento cuenta como salida. Si aun así se
    corta, se le pide un lote más chico.
  - **Gasta menos lectura:** `analyze_video` reemplaza transcripción, línea de tiempo y búsqueda de frases. Se pueden
    describir varios efectos o buscar varios stickers en una sola llamada. Tras 5 pasos de solo leer, se le pide que
    edite. Los cuadros que mira son chicos (4 por llamada).
  - **Límites:** un paso que tarda más de 180 s se corta como error; 400.000 tokens por mensaje (antes 300.000).
- **Modelo por defecto: `gemini-4-argon` con razonamiento bajo** (`REEL_AI_THINKING=low` automático solo para ese
  modelo). Se elige por calidad; se cambia con `REEL_AI_MODEL`.
- **Medido: los 5 mensajes del dueño** sobre el mismo video de 87 s, partiendo solo de subtítulos y revisado con
  cuadros fijos:

  | Mensaje | Antes (`flash-lite`) | Después (`gemini-4-argon`, razonamiento bajo) |
  |---|---|---|
  | 1. Edición completa | regular: gancho, 6 zooms y textos, pero dos textos a la vez; dijo "todo revisado" mirando un solo cuadro. USD 0,018 | bien: gancho, 6 zooms cada uno dentro de su toma, 7 textos arriba de la cabeza o detrás en primer plano, 4 pantallas divididas con los videos del proyecto y fotos con licencia abierta, transición en el corte de edición y subtítulos. Revisó 8 cuadros. USD 0,164, 169 s |
  | 2. Cámara según el ángulo, nada sobre la cabeza, imágenes de internet | mal: deshizo y rehízo lo mismo; dijo que ajustó los ángulos. USD 0,018 | bien: cámara por encuadre (empuje lento en primer plano, golpe de zoom en plano medio), textos detrás de la persona, 6 pantallas divididas con rótulo (2 fotos de internet con su crédito). Revisó 7 cuadros. USD 0,210, 307 s |
  | 3. Los zooms chocan con los cortes; "métele todo" | mal: un zoom quedó cruzando el corte de 49,8 s y dijo que respetaba los cortes. USD 0,010 | bien: miró 9 cuadros y encontró saltos dentro de las tomas que el análisis no veía (1,35, 4,70 y 7,40 s). Quitó los zooms que chocaban y sumó 13 textos y gráficos sin color. USD 0,379, 294 s |
  | 4. "no ver overlays, ni transiciones ni nada" | mal: borró todo y respondió en inglés. USD 0,006 | bien: preguntó si quería agregarlos o quitarlos y no cambió nada. USD 0,038, 8 s |
  | 5. Transiciones en los cortes necesarios | regular: una transición en 10 s, sin explicar los otros cortes. USD 0,006 | bien: dejó la del único corte de edición (10 s). Explicó que los otros 5 cortes vienen grabados dentro de una sola pieza y cómo habilitarlos. Sumó 7 gráficos tras los cortes. USD 0,153, 326 s |

- **Otros modelos medidos** (mismo código):
  - `gemini-4-argon` con su razonamiento normal: mensaje 1 igual de bueno, en 6 pasos; USD 0,247 y 215 s.
  - `gemini-3.8-flash`:
    - lee una cosa por paso y llega al tope de tokens;
    - mensaje 1: USD 0,189, sin revisar cuadros;
    - mensaje 3: USD 0,191, sin guardar nada (puso 6 transiciones en un mismo corte y deshizo);
    - mensaje 5: puso 5 transiciones en el mismo corte (ahora la regla lo impide);
    - entendió bien el mensaje 4;
    - las 5: USD 0,78.
  - `gemini-3.5-flash-lite` con el código nuevo: USD 0,025 la edición completa, pero el mensaje 4 lo siguió leyendo
    como "quita todo". No alcanza.
- **Parte de la evaluación anterior, con el modelo nuevo** (todo bien al primer intento):
  - zoom suave en "su propio computador": USD 0,042, 27 s;
  - "quita ese zoom": USD 0,020, 14 s;
  - subtítulos karaoke en amarillo: USD 0,058, 42 s;
  - en inglés, resaltar "QR": USD 0,043, 30 s, respuesta en inglés.
- **Costo:**
  - edición completa: USD 0,16-0,25;
  - pedido chico: USD 0,02-0,06;
  - tarda 15 s a 5 min.
  - **Ojo:** Google duplica el precio de `gemini-4-argon` el 1 de diciembre de 2026 (USD 4 / 20 por millón): la edición
    completa pasaría a unos USD 0,33. `gemini-3.8-flash` lo duplica el 1 de enero de 2027.
- **Parte B: imágenes, enlaces e investigación en el chat** (mismo branch, segundo commit):
  - **Adjuntar imágenes:**
    - en el chat hay un botón de adjuntar; también se puede pegar o soltar (hasta 4 por mensaje, se reducen a 1600 px
      en el navegador);
    - el mensaje muestra miniaturas y los enlaces se pueden abrir;
    - cada imagen queda como archivo del proyecto (`chat-<nombre>`) y el modelo la ve;
    - medido con el modelo nuevo: describió bien un mosaico de 6 fotos y lo puso en pantalla dividida cuando ella dice
      "computador hosteado en la nube" (USD 0,047, 34 s).
  - **Investigar (`research`):** una llamada aparte con búsqueda de Google y lectura de páginas
    (`REEL_AI_RESEARCH_MODEL`, por defecto `gemini-3.8-flash`).
    - La API de Gemini no deja usar esas herramientas junto con las nuestras en la misma llamada (solo en su API de
      Interactions, en prueba).
    - Un enlace de YouTube se mira como video, para entender un estilo.
    - Solo lee enlaces que escribió el usuario.
    - Medido: un video de 19 s descrito en 4,7 s (unos 2.000 tokens); una búsqueda con fuentes en 13,9 s.
  - **Fotos de internet sin riesgo legal (`find_images` → `add_web_image`):**
    - busca primero en Wikimedia Commons (1 a 3,5 s) y luego en Openverse (lento, 12 a más de 30 s);
    - solo ofrece CC0, dominio público y CC BY: nunca BY-SA, no comercial, sin derivadas ni contenido adulto;
    - el modelo ve una hoja con las miniaturas y elige;
    - el archivo baja a 1280 px y se guarda su origen, licencia, autor y crédito en `asset-sources.json`;
    - para CC BY, la respuesta pide poner el crédito en la descripción del post;
    - logos de marcas: no hay; pide subirlos.
  - **Enlaces del usuario (`import_link`):** solo un enlace que el usuario escribió y pidió usar.
    - Un archivo de imagen o video baja por la descarga pública segura.
    - Un video de plataforma (YouTube, Vimeo, TikTok...) baja con yt-dlp, si el servidor lo tiene. La respuesta avisa
      que los derechos son responsabilidad del usuario.
    - Probado: rechaza enlaces que no escribió el usuario e importa un PNG de Wikimedia.
    - **Falta:** yt-dlp no está en la imagen Docker. Sin él, esos enlaces se rechazan con un mensaje. No se probó una
      descarga de YouTube real.
- **Pruebas:** servidor 492 pasan (28 nuevas). Fallan solo las dos conocidas: la de música (en un worktree sin `library/music`) y la subida por socket real con la máquina cargada, que pasa sola. Editor 444 pasan (3 nuevas). Tipos y build bien.
- **Falta:**
  - los cortes grabados dentro de una sola pieza del video no aceptan transición: hay que cortar ahí primero;
  - el análisis no ve saltos de encuadre dentro de una toma (el modelo los encontró mirando cuadros, con más costo);
  - las palabras grandes detrás de la cabeza pierden letras en los primeros planos;
  - un "métele todo" cuesta hasta USD 0,38 por los cuadros que mira;
  - el `.env` del VPS no fija `REEL_AI_MODEL` (comprobado al desplegar): usa `gemini-4-argon`;
  - en el VPS no se ha corrido todavía una edición real con el modelo nuevo, ni una descarga real con yt-dlp.

### Chat de IA que edita bien (rama `chat-quality`, 2026-10-30; desplegado 013e1ac; el modelo lo cambió después `chat-v2`)
- **Qué estaba mal** (medido en el VPS y en un proyecto de pruebas de 87 s):
  - el modelo no leía cómo usar los efectos: zooms de 1,6 sobre todo el video, efectos en cada corte sin leer lo
    que se dice;
  - fallaba al editar (nombres de operación inventados, subtítulos con largo cero) y se quedaba sin pasos (8);
  - al quedarse sin pasos no respondía nada, y una vez dijo "¡Listo!" sin haber cambiado nada;
  - respondía en español a un pedido en inglés.
- **Qué cambió:**
  - **Guía en el prompt** (`server/src/chat/playbook.ts`): cómo trabajar y recetas por intención con valores que se
    ven bien (zoom suave, énfasis, títulos, palabras clave, etiquetas, subtítulos, hook, edición completa,
    transiciones, correcciones) y cómo ubicar sin tapar la cara.
  - **Herramientas:** suma stickers (`search_emojis`), archivos del proyecto (`list_assets`) y keyframes; quita los
    atajos repetidos de la lista (siguen funcionando) y acorta descripciones y respuestas largas.
  - **El servidor corrige antes de ejecutar:** nombres de operación, parámetros fuera de `params`, espacios
    sobrantes, títulos largos en dos líneas y textos de menos de 1,2 s.
  - **Los subtítulos se hacen a un lado solos** bajo un texto o gráfico nuevo, en el mismo paso de deshacer.
  - **Respuestas honestas:** nunca dice que cambió algo si no se guardó nada; si se acaba el límite, igual responde
    con lo hecho y lo que falta; no repite lecturas.
  - Límites: 20 pasos y 300.000 tokens por mensaje (antes 8 y 150.000). La línea `REEL_AI_MAX_STEPS=20` del `.env`
    del VPS ya sobra.
  - El error "invalid plan" ahora dice qué está mal.
- **Antes / después** (`gemini-3.5-flash-lite`, mismo proyecto, revisado con cuadros fijos):

  | Pedido | Antes | Después |
  |---|---|---|
  | Zoom suave cuando dice "su propio computador" | regular: golpe de zoom rápido, no suave | bien: zoom suave 1,18 justo en la frase |
  | Quita ese zoom | bien | bien |
  | Título al inicio | mal: chico y encima de los subtítulos | bien: en dos líneas, subtítulos recortados |
  | Subtítulos karaoke en amarillo | regular: una palabra por vez | bien: los 8 tramos en amarillo, un paso |
  | Resalta "WhatsApp" con un texto | regular: encima de los subtítulos | bien: en el instante exacto |
  | Hook más fuerte | mal: sin respuesta, se quedó sin pasos | bien: título y zoom en 4 pasos |
  | Juega con la cámara y textos | mal: error y sin respuesta | bien: 6 zooms y 6 textos en frases clave |
  | Más sutiles | regular: textos sobre subtítulos | bien: zoom 1,08-1,12, 1,2-1,5 s |
  | Labels en momentos clave | mal: no agregó nada | bien: 5 etiquetas que resumen la idea |
  | En inglés: resalta "QR" | mal: círculo en la cara y respuesta en español | bien: texto y respuesta en inglés |
  | Pedido completo del dueño (hook, zooms, palabras clave, imágenes, subtítulos, revisar) | mal en el VPS: sin respuesta | casi: todo menos las imágenes de apps (1 de 3 intentos puso stickers) |
  | "Haz una edición profesional... sin tapar su cara" | mal en el VPS: "¡Listo!" sin editar | bien: hook, 3 zooms y 3 palabras clave |
  | Transiciones en cada corte | mal en el VPS: en cada corte sin leer | bien: la del único corte |

- **Costo medido:** antes USD 0,018 por pedido en promedio; después USD 0,007 (entre 0,004 y 0,017; la edición
  completa 0,012-0,017). Tarda 3-30 s, con 2-7 pasos y sin llamadas fallidas.
- **Modelo:** queda `gemini-3.5-flash-lite`. `gemini-3.8-flash` usó los videos del proyecto para las apps, pero leyó
  todas las fichas de efectos, llegó al tope de tokens y costó unos USD 0,13 y 2 minutos por edición completa.
  `gemini-3.5-flash` (USD 1,50 / 9,00 por millón) no se midió para no pasar el presupuesto. Se cambia con
  `REEL_AI_MODEL`.
- **Pruebas:** servidor 465 pasan (11 nuevas). La de música falla solo en un worktree sin `library/music`.
- **Falta:**
  - mostrar siempre una imagen o sticker cuando se nombra una app (con flash-lite sale a veces);
  - si el chat quita un texto, los subtítulos recortados debajo no vuelven solos (deshacer sí los trae);
  - logos de marcas: la biblioteca no los tiene; el chat pide subirlos.

### Fase 7 y chat desplegados sin segundo inicio de sesión (2026-10-30, 1b9935b)
- **Cómo entra el equipo:** Traefik ya pide la clave del equipo y ahora agrega una cabecera secreta
  (`X-Reel-Proxy`, `REEL_PROXY_SECRET`). El servidor trata como dueño solo las llamadas que la traen; Traefik siempre
  la reemplaza, así que un cliente no puede falsificarla.
- **Comprobado en el VPS:**
  - con la cabecera responde 200 y sin ella 401;
  - la URL pública sin clave da 401;
  - la prueba del editor pasó en 5,0 s;
  - el chat está disponible: una llamada real agregó "Prueba" en el proyecto de pruebas en 2 pasos, y se deshizo.
- **Pruebas de ataque nuevas:** cabecera correcta, incorrecta, corta y ausente, y la cabecera nunca amplía a un
  cliente con token propio (40 en total).
- **Ahora el VPS corre `main` completo:** fase 7, chat, emojis, copia liviana y sin procesos no pedidos.

### Chat de IA en el editor (rama `ai-chat`, 2026-10-30; desplegado)
- **Dónde está (decisión del dueño, 2026-10-30):** el chat tiene su propia columna a la derecha, siempre visible. El
  inspector se abre como columna aparte entre el video y el chat solo mientras hay algo seleccionado, y se cierra con
  la selección (o con su X). Sin pestañas. En la vista compacta (menos de 1180 px) siguen como pestañas del panel
  izquierdo. En el chat, la respuesta va primero; los pasos de lectura quedan en una línea que se abre; los cambios se
  muestran agrupados ("Quitó Lean In x4", "Agregó Callout" con sus tiempos, que llevan el video a ese momento) y con un
  solo botón de deshacer. El usuario pide en su idioma y la IA edita con las
  mismas herramientas del MCP (validación, deshacer, alcance y bóveda con `via: "chat"`).
- **Herramientas:** 21, para leer el proyecto, la línea de tiempo y la transcripción, buscar y describir efectos,
  agregar, editar, mover y quitar clips, subtítulos, revisar, cuadro fijo y deshacer.
- **Alcance:** solo el proyecto abierto, como el usuario que inició sesión.
- **En la interfaz:** respuestas en vivo y una tarjeta por cada cambio, con su botón de deshacer.
- **Proveedor:** la llave es de la API de Gemini (no Vertex). El modelo es `gemini-3.5-flash-lite`; las variables
  `REEL_AI_*` viven en `.env`, fuera de git, y la llave nunca llega al navegador ni a los registros.
- **Límites:**
  - 8 pasos y 150.000 tokens por mensaje;
  - 30 mensajes por hora;
  - un mensaje a la vez;
  - se guardan los últimos 6 turnos.
- **Medido con la llave real** (4 llamadas en total):
  - "agrega un título que diga Hola al inicio" agregó "Hola" de 0 a 3 s en 3 pasos;
  - usó 20.230 tokens en 3,7 s, la mayoría en la descripción de las 21 herramientas: es lo primero a recortar si
    importa el costo.
- **Pruebas:** servidor 459 y editor 431 pasan.
- **Falta:**
  - guardar el pedido del usuario en la bóveda;
  - borrar la conversación cuando se borra el proyecto;
  - Anthropic, OpenAI y OpenRouter.
  - En el VPS ya está desplegado (ver arriba).

### Nada que el usuario no haya pedido, y reproducción desde memoria (ramas `fix-auto`, `fix-safari`, 2026-10-30, desplegado)
- **Pausas falsas:**
  - Un video subido al VPS sin transcripción quedó con 18,9 s y 3,8 s de voz marcados como "aire muerto, sugerido
    eliminar".
  - La estimación de voz por silencios no contaba un tramo que empezaba antes de un cambio de toma.
  - Ahora un tramo sin palabras solo es pausa si el sonido de verdad está en silencio (60 %); si hay sonido, se
    conserva. Hay una prueba nueva para esto.
- **Sin procesos no pedidos en proyectos nuevos:**
  - sonido original, sin procesamiento de voz; pedirlo en los ajustes de audio vuelve a cortar con la cadena de voz;
  - sin efectos de sonido automáticos;
  - sin filtro de color (ya estaba).
  - Al proyecto del usuario se le quitaron el filtro, los efectos de sonido y las marcas falsas.
- **Copia de reproducción más liviana (`cut.light.mp4`):**
  - lado corto de 720 px, unos 1 Mbps y un fotograma clave cada 0,5 s; también las copias provisionales;
  - medido en el enlace de casa al VPS: 4-12 Mbps y 93 ms de ping.
- **Reproducción desde memoria:**
  - el editor baja la copia completa en segundo plano 2,5 s después de abrir y la reproduce desde memoria;
  - en el video de 87 s (17,9 MB): primer cuadro en 1,8 s, copia en memoria a los 13,6 s;
  - saltos de 39-61 ms, cuando antes del primer arreglo eran de 12-20 s.
- **Safari antiguo** (antes del 16.4, sin `OffscreenCanvas`): un lienzo normal lo reemplaza.
  - En WebKit actual (Playwright) volver al panel de proyectos y "Upload" funcionan.
  - Falta saber la versión de Safari del Mac de Dayan para reproducir lo que vio.
- **Despliegue:** el VPS corre 7fa935a, construido sobre 8ac816c, sin la fase 7, que espera el token. `main` tiene todo.

### Reproducción al instante en el editor (rama `fix-playback`, 2026-10-30, desplegado)
- **Lo que vio el usuario en el VPS:** el video tardaba en cargar, se trababa al reproducir y al adelantar no
  respondía. Además se aplicaba solo un filtro de color.
- **Medido antes**, en un video de 30 s: un salto tardaba 17 s, otros 4,1 s y 1,8 s, y la reproducción se cortaba.
- **Causas:**
  - El editor reproducía el corte maestro (`cut.mp4`, CRF 10: unos 30 Mbps a 1080x1920), con fotogramas clave cada
    3-8 s. Por internet, cada salto obligaba a bajar segundos de video a 30 Mbps, y la reproducción normal pedía más
    de lo que da una conexión común.
  - La entrega en partes de 512 KB del día anterior multiplicaba las idas y vueltas.
  - Todo proyecto nuevo nacía con el color "creator".
- **Arreglo:**
  - El corte genera en la misma pasada `cut.play.mp4`: mismo tamaño y cuadros por segundo, máximo 6 Mbps y un
    fotograma clave cada 0,5 s. El editor reproduce esa copia, y las exportaciones, cuadros y renders siguen leyendo
    el maestro (`cut_master`).
  - Los proyectos viejos la reciben solos al abrirse (10 s para 30 s de video en el VPS).
  - Las partes de 512 KB quedan apagadas; solo se activan con `REEL_MEDIA_CHUNK_KB` para quien use un túnel SSH.
  - Ningún proyecto nuevo trae filtro (`grade: none`). Los proyectos existentes conservan el que tenían; se quita en
    Ajustes.
- **Medido después en el VPS:**
  - saltos de 58 a 471 ms;
  - reproducción continua (2 s en 2 s);
  - editor listo en 1,6-2,0 s y video listo en 2,3-3,1 s.
  - Prueba del editor en el despliegue: 5,3 s.
- **Dónde está:** desplegado como a91e34d, construido sobre 8ac816c porque la fase 7 sigue esperando el token. También
  unido a `main`.

### Emojis y stickers propios (fase 10, rama `emoji-library`, 2026-10-30)
- **Catálogo:** 219 elementos dibujados por nosotros, cada uno en plano 2D y en volumen suave tipo 3D, sin copiar ningún
  set de marca.
  - Por categoría: caras 24, manos 15, corazones 15, símbolos 23, flechas 14, dinero 14, tiempo 9, comunicación 15,
    tecnología 29, medios 13, clínica 16, comida 18 y naturaleza 14.
  - Generador en código (`tools/emoji/`): cuadrícula de 128 y colores recoloreables con la marca o el tono de piel.
  - Biblioteca en `library/emoji/`.
- **Efecto `emoji`** en el motor y en la vista previa: animaciones pop, bounce, wiggle, float, spin-in y burst, borde
  de sticker y sombra.
- **Para la IA:**
  - `list_emojis`: páginas de 40;
  - `search_emojis`: hasta 8, con vista previa firmada por 1 h;
  - `reel emojis` en la línea de comandos.
- **En el editor:** vista Emojis en Efectos, con búsqueda, plano/3D y categorías. En las escenas, `emoji()` y
  `emojiIn()`.
- **Coincidencia entre motor y vista previa** (0-255):
  - a 96 px: 1,79 plano y 1,89 volumen;
  - a 192 px: 0,97 y 1,03.
  - Se arregló un desfase de 1/8 de píxel en el motor.
- **Peso:** `draw.json` 707 KB (144 KB comprimido). El editor pide de a 24.
- **Pruebas:** motor 235, servidor 403 y editor 419 pasan. Desplegado (8ac816c) con la prueba del editor en 4,9 s.
- **Pulir después:** croissant, toldo de tienda, enlace, velas del pastel y la taza blanca sobre fondos claros.

### Seguridad para clientes externos (fase 7, rama `phase7-security`, 2026-10-30; desplegado 1b9935b)
- **Cada llamada corre como quien la hace,** en todas las capas: rutas, herramientas MCP y trabajos.
  - Un proyecto de otro cliente responde 404.
  - Los clientes (`REEL_TENANTS`) tienen su carpeta y nunca ven lo del dueño ni lo de otros.
- **Token fuera de esta máquina:**
  - por cabecera, cookie de sesión del editor o enlace firmado; `?token=` ya no se acepta;
  - 10 intentos fallidos dan 429;
  - se rechazan llamadas desde páginas de otros sitios.
- **Sin rutas del servidor en las respuestas:** se usa `media:/…`, `uploads:/…`, etc.
- **Eventos:** solo llegan los de los proyectos que cada uno puede ver.
- **Motor:** corre con entorno limpio, sin tokens ni llaves.
- **Miniaturas de efectos:** siempre desde la muestra propia.
- **Cuotas por cliente:**
  - almacenamiento y tamaño de subida (413);
  - trabajos a la vez, minutos de exportación y escenas (429).
- **Pruebas:** 39 de ataque. MULTITENANT.md queda completo. Servidor 442 y editor 422 pasan.
- **Costo:** el detalle de un proyecto de 300 KB pasa de 15-18 a 20-24 ms.
- **Para desplegarla falta una decisión del dueño:** el VPS necesita `REEL_TOKEN` en su `.env` (recomendado también
  `REEL_LOCAL_OPEN=1`, para que el túnel y las pruebas sigan sin token).
  - Sin token, el editor detrás de Traefik respondería 401.
  - Con token, cada persona del equipo entra una vez con él.
  - `deploy-vps.sh` se niega a desplegar si el servidor no tiene token.
  - Hasta decidir, el VPS sigue en 8ac816c, sin la fase 7.

### Bóveda de ideas y señales de fricción (fase 5, rama `vault-friction`, 2026-10-30)
- **Una sola bóveda.** Se registra cada llamada de una IA, por MCP o REST:
  - herramienta, duración, estado y clase de error;
  - parámetros sin datos personales;
  - marcas de fricción.

  Las llamadas propias del editor no se registran, salvo un deshacer del usuario dentro de 120 s de una edición de la
  IA.
- **Privacidad:**
  - cliente, actor y proyecto quedan como hashes con llave (`.key` en la bóveda; va en el respaldo del volumen de
    estado);
  - archivos solo del dueño (0700/0600), por mes, partidos a los 64 MiB y nunca se borran;
  - nunca se guardan medios, transcripciones, subtítulos, nombres de marca, usuario o CTA, ni fuentes o sonidos del
    usuario.
  - La limpieza de texto quita correos, teléfonos, documentos, URLs (deja el dominio), rutas, usuarios, tokens y
    nombres de personas. Prefiere quitar de más.
- **Fricción:**
  - errores de validación, y herramientas, rutas o parámetros que no existen ("¿quisiste decir?");
  - reintentos;
  - la IA o el usuario deshaciendo una edición de la IA;
  - tiempos agotados, límites y errores del servidor.
  - `report_limitation` deja que la IA diga qué no pudo hacer.
- **Reporte:**
  - `reel vault report [--since 7d|30d] [--format md|json]` en local;
  - `scripts/vault-report.sh --host=bidflow` en el VPS, ya probado. Hoy solo muestra la marca, porque los registros por
    llamada empiezan con este despliegue.
- **Medido:**
  - la sobrecarga por llamada MCP es de 2,8 µs (p95 6,6 µs);
  - la escritura va en lote fuera del camino de la petición, a 23 µs por registro;
  - la bóveda crece unos 320 KiB por cada 1000 llamadas;
  - servidor: 395 pruebas pasan.
- **Pendiente:**
  - **revisión legal de los términos de uso** (por ahora hay un aviso neutral en el MCP y en AI.md);
  - `uploads.test` "interrupted chunk" falla a veces con la máquina cargada (pasa al repetirla 3 veces): volverla
    estable.

### Plantillas arregladas según el revisor (rama `template-lint-fixes`, 2026-10-30)
- **Las 10 plantillas pasan el revisor sin errores** en 312 variantes:
  - duración mínima, típica y máxima;
  - 9:16 y 16:9;
  - textos al máximo;
  - acento claro y oscuro;
  - con o sin kit de marca.
- **Errores y avisos antes → después** (78 variantes con Chrome):

  | Plantilla | Antes | Después |
  |---|---|---|
  | `mac-browser-task` | 29 / 42 | 0 / 3 |
  | `mac-terminal-run` | 24 / 54 | 0 / 6 |
  | `phone-chat-assistant` | 21 / 51 | 0 / 7 |
  | `mac-app-window` | 18 / 33 | 0 / 3 |
  | `node-graph` | 9 / 25 | 0 / 0 |

- **Texto sobre cualquier color:** un solo ayudante del kit (`textOn`, `readable`) elige texto blanco u oscuro según
  la luz del fondo. Sobre #FFD60A el contraste pasa de 1,3-1,8:1 a 12-14:1.
- **Chat del iPhone:** el campo crece de a una línea hasta 5 y el chat sube lo mismo.
- **Terminal:** en 9:16 queda fuera de las barras de Reels y Shorts y de la banda de subtítulos.
- **Textos largos:** se apilan, ajustan o encogen.
- **Cambio público de límites** (los clientes que manden más recibirán error):
  - `notify_title` de 36 a 28 en las 3 de Mac;
  - `sections` de 22 a 20;
  - en `node-graph`, `nodes` de 30 a 24 y `core_sub` de 24 a 18.
- **Avisos aceptados** (documentados en SCENES.md): mucho texto a la vez en la terminal y el chat (es una pantalla
  real; la cámara guía), "…" con fuentes de marca anchas y la etiqueta del cursor sobre una fila 0,5 s.
- **Prueba fija nueva:** cada plantilla nueva debe pasarla. Tarda unos 112 s, y `REEL_TEMPLATE_LINT=all` corre las 312.
  Servidor: 382 pasan.

### Prueba del editor en cada despliegue y peticiones en cola (rama `editor-smoke`, 2026-10-30)
- **Causa de la pestaña Marca colgada:**
  - El editor pedía las 14 fuentes (3 MB) a la vez y con prioridad alta, y ocupaban las conexiones libres.
  - Por el túnel SSH, que lleva todo en una sola conexión TCP, el video ya enviado iba delante de cada respuesta.
  - En el VPS cada respuesta tardaba 3-5 ms: no era el servidor.
- **Arreglo:**
  - Las fuentes van por una cola de 2, primero las que se están usando.
  - El reproductor recibe el video en partes de 512 KB. Las descargas siguen completas.
  - Compresión brotli/gzip para scripts, estilos, fuentes y JSON: las fuentes bajan de 3,2 a 1,33 MB y el catálogo de
    277 a 45 KB.
- **Medido con un enlace lento simulado (400 KB/s, 90 ms):**
  - Marca de 13,5-28,2 s a 3,3-4,2 s;
  - primer cuadro de 5,1-6,7 s a 2,5-3,1 s;
  - editor listo de 4,1-5,7 s a 1,7-2,2 s.
  - En localhost no cambia.
  - Por el túnel real, después de desplegar: Marca en 0,4 s (antes 26-34 s).
- **Prueba con navegador real en cada despliegue (`scripts/smoke-editor.sh`):**
  - sube un clip de 2 s como proyecto desechable, abre el editor y las 8 pestañas, y lo borra al final;
  - falla si la página sale en blanco, falta un script, hay un error de página o una pestaña sigue cargando a los 10 s;
  - si falla, `deploy-vps.sh` vuelve a la versión anterior (`scripts/rollback.sh` reetiqueta la imagen previa);
  - tarda 9,5 s.
  - Primera pasada real (627dc81): editor listo en 5,2 s, pestañas en 0-0,6 s.
- **Pruebas:** servidor 381 y editor 415 pasan.
- **Pendiente menor:** los trabajos de los proyectos desechables quedan en la lista de trabajos del VPS (ya terminados).

### Incidente: editor en blanco en el VPS (2026-10-30, arreglado)
- **Qué pasó:** el primer despliegue del día llevó al VPS la cabecera `Content-Security-Policy: sandbox`, pensada para
  que los HTML de los proyectos (escenas, SVG) nunca corran como página del editor. Desde la fase de escenas, esa
  cabecera también se aplicaba al `index.html` del editor, y el editor quedaba en blanco.
- **Por qué no se detectó:** el chequeo del despliegue solo miraba que respondiera 200.
- **Arreglo (31e5db6):**
  - los archivos del propio editor no llevan sandbox; los de los proyectos sí;
  - una prueba del servidor lo comprueba;
  - el despliegue falla si el editor sale con sandbox.
- **Siguiente:** una prueba con navegador real después de cada despliegue (agente en curso).

### Mover cualquier gráfico en el reproductor y posición en el Inspector (rama `stage-move-all`, 2026-10-30)
- **Antes:** de los 53 efectos que no son transición, color ni cámara, solo 27 se podían arrastrar; los demás (emoji,
  orbit, noise, the-bill, backdrop-word, carousel, phone-fan, LED, glass widgets, ...) decían "This effect places
  itself around the person: it cannot be moved by hand". **Ahora: 38 de 53** se mueven y escalan con las esquinas
  (guías de ajuste como antes). Los 15 que quedan fijos llenan todo el cuadro y lo dicen ("fills the whole frame"):
  cutaway, swipe, dot-reveal, split-headline, cover-star, split-screen, broll-split, reel-frame, timeline,
  place-in-grid, pastel-word, red-collage, match-cut, shortcut-rain, check-pills (y bg-replace). Transiciones,
  filtros de color y movimientos de cámara siguen con su aviso.
- **Cómo:** emoji usa sus propios `anchor=custom` + `x`/`y` + `size` + `angle` (como el sticker). 12 efectos más
  entran en la transformación de capa (`layer_x`, `layer_y`, `layer_scale`, aplicada después de su ubicación
  automática alrededor de la cara): backdrop-word, noise, orbit, the-bill, carousel-spin, phone-fan, uninstall,
  glass-widgets, profile-wall, led-sign, lower-third (antes solo alto y lado) y apple-toggles (antes solo arriba /
  abajo). El vidrio (glass, frosted del lower third, tarjeta de profile-wall) se hace con lo que queda debajo en su
  lugar y tamaño nuevos; el letrero LED mueve y escala sus puntos y la sala sigue oscura donde estaba. La lista del
  motor (`vendor/fx.py LAYER_FX`) y la del editor (`stageXf.ts`) se comprueban iguales en una prueba, y otra prueba
  falla si un efecto del catálogo queda sin forma de moverse.
- **Inspector:** sección **Position** para todo clip que se puede ubicar, con los mismos parámetros que escribe el
  arrastre (X / Y / tamaño / ángulo, o Move X / Move Y / Scale), con rombos de keyframe. Escribir X en un texto
  automático o en un callout sobre la cara lo pasa a posición propia donde está dibujado (Y y tamaño quedan). X e Y se
  muestran en fracciones del cuadro en ambos ejes.
- **Para la IA:** `describe_effect` -> `position` dice el modelo y los parámetros, con rangos y ejemplos
  ("layer_y -0.25 sube un cuarto del cuadro, para despejar la cara"); la guía general (`GUIDE_RULES.position`) lista
  qué mover en cada caso. Callout: `size` llega a 6 (al pasar de la cara a un punto conserva el tamaño del aro).
- **Medido** (proyecto de ejemplo copiado, servidor propio, Chrome headless):
  - Arrastre real en el reproductor: callout pasa a `target=point` con el centro donde se soltó; caja en vivo
    (0,023-0,627 x 0,238-0,779) vs. cuadro del motor (0,022-0,621 x 0,238-0,779). Emoji agregado por la IA: se
    movió (-87, +60) px de (-90, +60) pedidos (el resto es el ajuste a guías). Lower third arrastrado: se mueve libre.
  - Inspector, lower third con Move X 0,1 / Move Y -0,65 / Scale 1,3: caja en vivo 0,034-0,542 x 0,191-0,289 vs.
    motor 0,034-0,538 x 0,192-0,288. Escribir X 0,7 en un callout sobre la cara: `target=point`, Y y tamaño
    conservados.
  - Barrido de paridad con cada efecto movido (`layer_x 0,12`, `layer_y -0,08`, `layer_scale 0,85`; los de posición
    propia en x / y / tamaño a mano), MAD dentro del efecto: kinetic 6,3; headline-box 2,0; comment-box 2,0;
    backdrop-word 3,2; noise 3,7; orbit 5,0; profile-wall 4,7; led-sign 3,6; callout 6,4; emoji 1,6; lower third
    14,0 (clean) y 24,3 (glass) en un área de 0,5 % y 3,1 % del cuadro: la posición coincide, la diferencia es el
    vidrio esmerilado (el editor lo toma de debajo de cada píxel, el motor de su rectángulo). Los mismos efectos sin
    mover dan: kinetic 5,3; lower third 15,8 (clean) y 21,1 (glass); callout 9,1. Mover no empeora la paridad.
  - `sweep.mjs --media-root` sirve ahora con un servidor que oculta rutas (`media:/`).
- Pruebas: motor 240 (y 1 omitida), web 447, `pnpm build` ok.

### Cabeza sobre el panel, referencia movible y fotos giradas (rama `popout-refs`, 2026-10-30; desplegado c37352b)
- **Cabeza sobre el panel (`pop_out`)**: en los diseños con un panel arriba y la persona abajo (split-screen arriba /
  abajo con `me` second, split-headline, refs mode=push y clip de medio con layout top + push) la parte de arriba de
  la cabeza sale por encima de la línea, recortada con la máscara de la persona; el resto del panel queda igual.
  Parámetros: `pop_out` "1" y `pop_height` (cuánto sube, fracción del alto del cuadro, 0,07 por defecto, 0,02-0,2).
  El encuadre sube a la persona para que la cabeza cruce la línea (los ojos quedan dentro del espacio, el mentón
  manda; si al subir quedaría vacío abajo, acerca hasta 1,3x). Solo se dibuja alrededor de la cabeza (1,15-1,6 anchos
  de cara desde su centro) y con el borde de la máscara ajustado (0,3-0,7): sin halo ni caja; también pasa por encima
  del divisor / línea de acento. Lado a lado, "me first" y los demás layouts lo ignoran. Apagado por defecto (no cambia
  ediciones existentes); la guía para IAs lo recomienda en el gancho o una revelación sobre planos medios / cerrados.
- **Referencia movible en split-screen**: `ref_x` / `ref_y` (fracciones del cuadro, -0,5..0,5) y `ref_zoom` (0,3-3;
  1 = llena su mitad, menos de 1 = la imagen entera sobre el color `bg`). En el reproductor: arrastrar dentro de la
  referencia la mueve, sus esquinas la acercan / alejan (la mitad que se tocó por última vez es la que tiene las
  esquinas), las flechas la empujan. Inspector: sección "Reference in its pane" con los tres valores y botón "Reset the
  reference". Sin tocarlos se dibuja igual que antes.
- **Fotos y clips girados (`angle`)**: los clips de medio giran en grados (antihorario, como los stickers; -180..180)
  sobre el centro de su caja, con esquinas redondeadas, borde y sombra; bordes suavizados. En el reproductor tienen la
  manija redonda de giro (Shift = de a 15 grados), las esquinas escalan conservando la forma y no hay barras de
  recorte mientras esté girado; en el Inspector, "Angle" dentro de Position. Un clip girado nunca borra la máscara.
- **Medido** (copia de maria-1024, servidor propio, Chrome headless con SwiftShader; con Vulkan la GPU de esta PC
  devuelve los cuadros de video en negro en headless, así que la paridad se midió por software):
  - Paridad (`parity:sweep --clips cases/popout-refs.json`, 7 casos, 21 cuadros), MAD dentro del efecto:
    split-screen con cabeza 1,2 y 1,2 (pop_height 0,12 + ratio 0,42); split-headline con cabeza 2,6; refs push con
    cabeza 1,8; referencia movida y acercada (1,6x) 1,2; referencia alejada (0,45x sobre fondo) 0,8; lado a lado con
    referencia acercada 1,1. Todos en vivo.
  - Clips de medio (3 casos): foto girada 12 grados 0,7; girada -25 grados con esquinas, borde y sombra 0,7; layout
    top con cabeza encima 0,5.
  - Sin cambios en lo existente: `cases/push-framing.json` (9 casos) 1,2-2,6 dentro del efecto.
  - En el editor real: arrastrar la referencia 0,1 x 0,05 del cuadro escribe `ref_x` 0,1 / `ref_y` 0,05; la esquina
    hacia adentro `ref_zoom` 0,71; girar la foto con la manija escribe `angle` -59 conservando `w` 0,6 / `h` 0,2.
  - Revisado a ojo en los cuadros del motor: el pelo cruza la línea limpio, sin halo ni recorte en caja.
- Arreglado de paso: el análisis fallaba ("'motion'") en videos con silencios guardados por su sonido (el resumen
  impreso esperaba `motion` en todos).
- Pruebas: motor 245 (y 1 omitida), web 453, servidor 464 + typecheck (falla solo `api.test.ts` del catálogo de
  música, que en este worktree no tiene la biblioteca), `pnpm build` ok.

### Aviso de versión nueva en el editor (2026-10-30, 9292453, desplegado)
- **Qué pasaba:** una pestaña abierta antes de un despliegue seguía mostrando el editor viejo (el dueño vio el panel
  partido después de que ya se había cambiado a columnas).
- **Arreglo:** el editor compara cada 2 min (y al volver a la pestaña) su script principal con el que sirve el
  servidor; si cambió, muestra "A new version of the editor is ready" con un botón para recargar.

### Pantallas divididas negras y subtítulos que no salían en el VPS (2026-10-30, 8c50b53, desplegado)
- **Pantallas divididas y tarjetas de clips subidos en negro en el reproductor:** `preview/file` y `preview/clips`
  recibían rutas con nombre de raíz (`uploads:/...`) sin traducirlas y respondían 403 ("not a file of this project").
  Ahora se traducen en los dos manejadores; prueba en `server/test/attack.test.ts`.
- **Subtítulos ausentes en la exportación del VPS:** `edit_clips` apunta los subtítulos a `words_out.json`, que no
  existe hasta que se corta el video; el render quedaba sin palabras. Ahora, si ese archivo falta, el plan de render
  usa las palabras del análisis (`renders/.words.<hash>.json`); prueba en `server/test/renderplan.test.ts`.

### yt-dlp en la imagen de Docker (2026-10-30, 30ff324, desplegado 2ac3e45)
- El chat puede importar un video de una plataforma que el usuario enlaza, solo si lo pide. En el contenedor:
  `yt-dlp 2026.10.26`. La descarga real no se ha probado en el VPS.

### Incidente: el editor sin sonido (2026-10-31, arreglado en 55c2e61)
- **Qué pasó:** desde el 2026-10-30 por la mañana (c2048ed, el bundle compilado también para navegadores viejos,
  `es2020`) ningún video sonaba en el reproductor, en ninguna PC. Los archivos sí tenían audio (`cut.light.mp4`:
  media -16,8 dB, pico -1,0 dB) y las exportaciones no se afectaron.
- **Causa:** el limitador del reproductor es un AudioWorklet que corre el código fuente de la clase `LimiterCore`. Al
  compilar para `es2020`, los campos de la clase se convierten en llamadas a una función auxiliar del bundle que en el
  worklet no existe; el procesador fallaba y su salida era silencio. Medido en Chrome contra el VPS: la mezcla llegaba
  con pico 0,93 y el limitador sacaba 0.
- **Arreglo:** la clase declara sus campos (`declare`) y los asigna en el constructor; si el worklet falla, la mezcla
  vuelve al compresor en vez de quedar muda. Prueba nueva: compila la clase para `es2020` y corre el worklet solo (con el
  código anterior falla).
- **Después del arreglo, en el VPS:** pico de salida 0,87 (versión a) y 0,84 (versión b) del proyecto
  `1024-1-1-95da8e79`. Web 457 pruebas pasan; la prueba del editor en el despliegue pasó.
- **Lección:** la prueba del despliegue no escucha el sonido. Pendiente: que mida el nivel de salida al reproducir
  (sección 4.5).

### El cuerpo dentro de los clips, los paneles y lo que tapa el video (2026-10-31)
- **Reportado por el dueño** (Dayan, versión d, 83,5-87 s): un clip de pantalla completa tapa el video y encima va un
  clip chico con la cara (`cierre_cara.mp4`, 59 % del cuadro); el dibujo del cuerpo seguía el video de abajo (grande) y
  no la persona que se ve (chica). También: al inicio el esqueleto "saltaba" sin cortes.
- **Arreglo, en la vista del reproductor y en las respuestas a las IAs** (`find_space`, `body_at`, `free_zones`,
  `see_body`, `check_cover`, `analyze_video`):
  - cada movimiento de toda la imagen pasa por el mismo punto (`moveMatte`): encuadre, cámara, transiciones y los
    paneles que meten el video en un recuadro (antes el panel con relleno no se registraba);
  - un clip opaco que tapa todo el cuadro quita a la persona del video de abajo;
  - cada clip de video visible aporta su propia persona: se rastrea su archivo (caché en `cut.studio/body_src`, nunca
    junto al archivo del usuario) en su segundo exacto y se dibuja por la caja, la ventana y la forma del clip;
  - `see_body` arma el cuadro terminado (clips encima) para que la IA vea lo mismo que el espectador;
  - el esqueleto saltaba porque se dibujaba también con el reloj, sin el zoom del cuadro; ahora solo con cada cuadro
    que pinta el preview.
- **Probado** con laura_02 imitando el final de Dayan (fondo de pantalla completa + recuadro de 59 % con el mismo
  video): la cara pasa de 246 x 350 px (video de abajo) a 160 x 203 px dentro del recuadro, y en Chrome el esqueleto
  queda sobre la persona del recuadro, recortado a su borde; el video tapado ya no se dibuja.

### Abrir un proyecto: una sola pantalla y menos descargas (rama `timeline-fixes`, 2026-10-31)
- **Pedido del dueño:** al entrar se ve todo cargando por separado y de a poquito; entrar y salir vuelve a cargar;
  aguantar a muchas personas a la vez.
- **Medido en el VPS antes** (proyecto de Dayan, 87 s, por el túnel; prueba `pnpm check:reopen`): primera apertura =
  editor 4,8 s, cuadro completo 17,6 s, miniaturas de la línea de tiempo 64,6 s, 33 MB en 111 pedidos (34
  cancelados); recargar = 29 MB (la copia liviana del corte, 17,9 MB, se bajaba otra vez: dos veces, por el
  reproductor y la descarga completa); volver a entrar en la misma pestaña = 0,55-0,76 s, sin descargas.
- **Causas y arreglos:**
  - una sola pantalla al abrir ("Opening <proyecto>": video, recorte de la persona, clips e imágenes, textos y
    efectos) que se levanta con el primer cuadro COMPLETO; tope 12 s y "Open now"; si tarda menos de 0,25 s no
    aparece (volver a entrar);
  - la copia liviana del corte se guarda en la caché del navegador (Cache API) con su URL versionada y se busca antes
    de montar el reproductor: recargar pasa de 29 MB a 0,01 MB;
  - las fuentes se pedían con dos direcciones (descarga de fondo con `?prefetch=1` y uso normal): se bajaban dos
    veces y no quedaban guardadas; ahora es una dirección y la descarga de fondo va con un encabezado;
  - las fuentes del preview se volvían a fabricar en CADA despliegue (se comparaba la fecha de los archivos) y la
    primera visita esperaba ~30 s; ahora se comparan nombre y tamaño de las fuentes (firma);
  - las miniaturas de la línea de tiempo salían del video ORIGINAL en calidad completa (31 pedidos, 30 cancelados):
    ahora salen de la copia liviana guardada; el original solo para lo que el corte no tiene. Miniaturas 64,6 s ->
    36,0 s en la primera apertura;
  - contador del trabajo del motor por comando (`/api/health?engine=1`, solo administrador; una línea por ejecución
    con `REEL_LOG_ENGINE=1`) para ver qué se repite de fondo.
- **Medido después en el VPS** (enlace por el túnel: ~1,4 MB/s, 170 ms): recargar = 0,01 MB y cuadro completo
  2,3-2,9 s (antes 29 MB y 2,0-4,5 s esperando fuentes); el trabajo del motor al abrir el proyecto 4 veces (abrir,
  volver a entrar 2 veces, recargar) = 0 ejecuciones (lo único que corrió fueron 2 lecturas del cuerpo de otra
  pestaña y el proyecto de la prueba del despliegue): abrir no repite trabajo del motor de fondo.
- **Primera visita:** bajaba 48 MB (la copia del corte dos veces: el reproductor la iba bajando por adelantado mientras
  se descargaba entera); ahora el reproductor pide de la red solo lo necesario para mostrar y reproducir y la copia
  completa la baja una vez. Pendiente medir con la PC sin los agentes (una medición dio 76 s para mostrar el editor
  con la PC al 88-100 % de CPU; el VPS estaba sin carga).
- **Sigue en la lista (4.5 punto 11):** medir varias pestañas / personas a la vez en el VPS.

### Capas que desaparecían y gráficos que no se dejaban mover en el reproductor (rama `timeline-fixes`, 2026-10-31)
- **Reportado por el dueño:** (1) en el reproductor no se podían mover hacia arriba ni hacia abajo los videos y
  overlays; (2) con varios clips encimados, a veces se veían y a veces no: al adelantar o repetir desaparecían,
  también algunos efectos.
- **Reproducido en Chrome** (servidor de prueba, un video de 30 s con un video en recuadro, un texto y un sticker a
  los 2-7 s):
  - (2) a los 0,5 s de saltar a 4,16 s el texto se veía; a los 6 s, en pausa y sin tocar nada, ya no estaba, y no
    volvía al reproducir ni al volver a saltar. **Causa:** cuando terminaba de bajarse la copia liviana del corte, el
    reproductor pasaba a reproducirla desde memoria (`blob:`) y el preview en vivo, al no reconocer esa dirección como
    el corte, se apartaba y ocultaba su lienzo: quedaba el video solo, sin ninguna capa. **Arreglo:** la copia en
    memoria cuenta como el corte (`mediaOrigin`) y el preview se entera en cuanto termina la descarga. Después del
    arreglo, el texto y el sticker siguen a los 6 s, al reproducir y al volver a saltar; el video en recuadro aparece
    en cuanto carga su archivo.
  - (1) al presionar un gráfico se selecciona y se abre el Inspector, que achica y corre el reproductor unos 150 px
    a la izquierda debajo del puntero: el arrastre se medía contra el reproductor ya movido y el gráfico saltaba de
    lado o no seguía hacia arriba o abajo. **Arreglo:** el gesto mide siempre contra donde estaba la imagen al
    empezar. Probado con mouse real (CDP): video en recuadro, texto y sticker se mueven hacia arriba y abajo y quedan
    guardados (`pos` / `anchor` = `custom`).
- **Pruebas:** web 463 pasan.

### El cuerpo que sigue a la persona en cortes y zooms (2026-10-31)
- **Reportado por el dueño:** en los cortes el seguimiento se perdía, quedaba por encima o se deformaba; en los
  zooms de cámara no se reposicionaba.
- **Causas y arreglos:**
  - los modelos seguían a la persona de una muestra a la siguiente también a través de un corte: ahora empiezan de
    cero en cada toma (0,22 s por toma) y nunca se mezcla una muestra de otra toma (versión 2 de la caché);
  - una detección deformada (los hombros cambian de tamaño más de 35 % contra sus vecinas) se reemplaza por sus
    vecinas; los puntos son la mediana de 5 muestras de la misma toma;
  - las respuestas a las IAs (`find_space`, `body_at`, `free_zones`, `see_body`, `analyze_video`) son posiciones del
    cuadro TERMINADO: el motor corre sus propios efectos de cámara (27 detectados: punch-in, zoom-point,
    slow-push, transiciones de zoom, efectos que empujan hacia la cara...) sobre un cuadro miniatura y mide cómo
    movieron la cara; en laura_02 con un zoom-point de 1,5 la cara pasa de 223 a 356 px de ancho y el dibujo coincide
    con el cuadro que exporta el motor;
  - la vista de la IA del reproductor pasa cada punto por el movimiento de la imagen que dibuja el preview en vivo
    (encuadre, cámara, transiciones), desliza entre muestras de la misma toma y conserva sus datos cuando el
    reproductor cambia de tamaño (antes podía quedarse para siempre en "reading the body").
- **Pruebas:** motor 7, servidor 4, web 4 nuevas; desplegado 1f33db4.

### El color de todo el video, donde se ve (rama `grade-look`, 2026-10-31)
- **Qué pasaba** (reportado por el dueño: "a veces los videos tienen efecto de color que no pedí y no se ve dónde se
  quita"):
  - El look de color de todo el video (`grade` del plan) no es un clip: no salía en la línea de tiempo ni en Media.
    Solo se cambiaba en Audio > "Colour grade".
  - Si el plan no decía nada sobre el color, el reproductor mostraba el look "creator" y la exportación salía sin
    color: en vivo se veía un color que nadie pidió y que no salía en el video final.
  - Los proyectos creados antes del 2026-10-30 arrancaban con "creator". En el proyecto de Dayan
    (`1024-1-1-95da8e79`) la versión a lo quitó el dueño (rev 12) y la versión d lo volvió a poner el 2026-10-31 a
    las 02:32 (rev 149), en el mismo cambio que la música y el sonido; por la versión ("Edición propia (Claude)"),
    fue la edición propia por la API.
- **Arreglo:**
  - El look es la primera fila de Media > Grade ("Whole video look"): dice cuál es y qué hace, tiene un selector
    (None, Creator, Cinematic, Natural) y una X para quitarlo. Cuenta en el número de la sección. Ya no está en Audio.
  - El reproductor usa "none" cuando el plan no dice nada, igual que la exportación.
  - La herramienta MCP `set_settings` y la guía del chat dicen que el look se pone solo si el usuario pide color, y el
    chat debe decir en su respuesta si cambió el color.
- **Probado** en Chrome contra un servidor de prueba (build de producción): la fila muestra "Creator" y la X lo deja
  en "none" (el plan queda `grade: "none"`). La prueba del editor pasa (editor arriba en 3,8 s, las 8 pestañas
  abren, sin errores); al final falla solo el borrado de la carpeta temporal de Chrome en Windows (EPERM), un
  detalle del script de la prueba. Web 457 pruebas pasan.
- **Pendiente:** la versión d del proyecto de Dayan sigue con "creator"; que el dueño decida si lo quita (ahora se ve
  en Media > Grade).

### Ojos para la IA: cuerpo, manos y espacio libre (rama `body-eyes`, 2026-10-31)
- **Qué hace:** la IA sabe dónde están la cabeza, la cara, el pecho y las manos de la persona, qué hacen las manos y
  dónde cabe un gráfico sin taparlas durante todo el tiempo que está en pantalla.
  - Motor `studio/body.py`: 33 puntos del cuerpo, una máscara de la persona y 21 puntos por mano, con los modelos de
    MediaPipe (Apache-2.0; 9,4 MB y 7,8 MB, se bajan con `tools/fetch_models.py` y el contenedor los baja solo al
    arrancar). Toma una muestra cada 0,2 s, solo del tramo pedido, y la guarda en `cut.studio/body.json`; si el corte
    cambia, se rehace.
  - Herramientas MCP nuevas: `find_space` (dónde cabe un gráfico de cierto tamaño entre dos tiempos; hasta 3 lugares
    con x, y y "arriba de la cabeza / a la izquierda de la persona"), `body_at` (regiones, puntos del cuerpo y gestos en
    un momento), `free_zones` (las zonas libres más grandes de un tramo) y `see_body` (un cuadro con el esqueleto, las
    manos, lo protegido en rojo y lo libre en verde). Con `platform` (tiktok, reels, shorts) también esquiva la
    interfaz de esa app.
  - Gestos: señalar (con dirección), mano abierta, puño, mano levantada. Cuentan si duran 0,4 s; una mano abierta abajo,
    frente al cuerpo (escribiendo, sosteniendo algo), no cuenta.
  - Chat: `analyze_video` suma por toma `body` (manos a la vista, cuánto se mueve, gestos con tiempos, las 2 zonas
    libres más grandes); el chat puede llamar `find_space` y `see_body`, y la guía le pide usar `find_space` antes de
    poner textos, logos o tarjetas sobre la persona.
- **Medido** (esta PC, Windows, CPU, con los 3 agentes trabajando a la vez):
  - 66 ms por muestra sin carga (cuerpo 35-39 ms + manos 24-26 ms), 72 ms con carga en 2 procesos: un video de 30 s se
    rastrea en 10-11 s (la primera vez, sin caché, 29 s); un video de 87 s, unos 30 s.
  - Con caché, cada respuesta tarda 2,5-3 s (el arranque de Python).
  - Caché: 197 KB por 30 s de video (unos 390 KB por minuto).
  - laura_02 (30,5 s, 153 muestras): persona en 146 (las que faltan son tomas del laptop sin nadie) y manos en 110. Con
    el modo video de los modelos encuentra más que muestra por muestra (54 contra 49 de 60).
  - Revisado a ojo con `see_body` a los 12 y 23 s: protege la cabeza con el casco, la cara, el pecho y la mano que
    presenta el laptop; el título de 700 x 180 va arriba (x 190, y 312 en Reels).
- **Pruebas:** motor 7 nuevas (`tests/test_body.py`); servidor 3 nuevas (`server/test/body.test.ts`, una con el motor
  real); MCP y chat 63 pasan; tipos bien.
- **Vista de la IA en el reproductor** (rama `body-view`): un botón (figura de persona, junto a las capas) dibuja
  sobre el video lo que ve la IA: esqueleto (amarillo), manos (celeste), cabeza / cara / pecho / manos protegidos
  (rojo) y zonas libres (verde). Solo en el editor, nunca en la exportación (aviso "AI view: not in the export").
  Pide tramos de 30 s alrededor del cursor a `GET /api/projects/:id/body` (muestras cada 0,2 s; con caché, unos 5 s
  por tramo en esta PC). Probado en Chrome con 2 s del video de Dayan.
- **Arreglos tras probar en el VPS:**
  - la imagen de Docker no traía `libEGL` y los modelos no abrían; se agregaron `libegl1` y `libgles2` (desplegado
    aa2cd0a). En el VPS: 28 ms por muestra, `body_at` 5 s y `find_space` 8 s la primera vez;
  - la caja de la cabeza subía muy por encima del pelo (con una proporción fija desde los ojos) y tapaba la banda de
    arriba: ahora el borde de arriba sale de la silueta de la persona.
- **Falta:**
  - que `check_edit` y el revisor del chat avisen cuando un gráfico ya puesto tapa la cara, el pecho o las manos;
  - anclar stickers y etiquetas a una mano, y golpes de sonido o efectos en los gestos;
  - un objeto sostenido (el laptop) cuenta como espacio libre: SAM 2.1 (RESEARCH.md 9.3);
  - medir en el VPS.

### Edición propia del video de Dayan sobre Grok (VPS, proyecto `1024-1-1-95da8e79`, versión b "Edicion Claude", 2026-10-30)
- Gancho con `refs` push ("Grok ya tiene computador"); logos propios en PNG transparente y girados (Grok 4,45-6,4 s,
  WhatsApp 25,2-27,7, QR 29,75-31, X 35,6-37,4); textos arriba en 7,45, 45,3 y 78,3 s; split-headline "Ahora solo se
  lo pides a Grok" 59,75-61,8; 3 pantallas divididas cortas con cabeza encima (17,2-21,6, 33,0-38,4, 70,2-75,4) con
  escenas de teléfono y Mac hechas con plantillas; zooms lentos al menos 1,2 s lejos de los cortes; transiciones;
  subtítulos con palabras corregidas (Grok, WhatsApp, OpenClaw, escanear, inteligencia artificial); CTA comment-box
  82-87 s; sfx.
- Lo que el dueño rechazó y se quitó: stickers, cámara justo después de una transición, demasiadas pantallas divididas,
  el grafo de nodos, textos en la cara o en el pecho.
- Exportado antes de la cabeza sobre el panel: `~/Vídeos/Dayan Grok - edicion Claude v3.mp4` (en esta PC). El dueño
  siguió editando la versión b él mismo; volver a exportar solo cuando lo pida.

### Oídos para la IA y banco de sonidos más grande (rama `sound-ears`, 2026-10-31)
- **Qué es:** la IA conectada no oye; ahora el servidor escucha por ella y le devuelve evidencia con números. Todo sin
  modelos (numpy + ffmpeg): nada se carga al abrir un proyecto ni cuesta nada hasta que se llama una herramienta.
  Código adaptado de un proyecto MIT (aviso de licencia en THIRD_PARTY_NOTICES.md), reescrito sin scipy, librosa,
  numba ni torch.
- **Herramientas (MCP + REST + CLI):** `check_sound` (chequeo de sonido con veredicto listo / cerca / falta, filas con
  valor y rango, y acciones ordenadas críticas primero, cada una con la herramienta y los argumentos que la arreglan),
  `listen_timeline` (eventos, loudness, huecos, grilla de pulso, cada corte con el sonido que lo responde, cada sonido
  colocado y si cayó a tiempo, efectos encima de palabras), `listen_describe`, `listen_match`, `listen_find`,
  `listen_compare`, `get_sound_guide` (guía por tema en inglés: listen, check, fix, placement, levels, limits) y el
  prompt `fix_sound`. Las dos primeras devuelven además una **hoja de escucha PNG** (ondas de voz / música / efectos,
  espectrograma, loudness contra el objetivo, palabras, cortes en verde / ámbar / rojo según la sincronía).
  REST `POST /api/projects/:id/listen/:cmd`, `GET /api/sound-guide`; motor `python -m studio listen ...`.
- **La edición se escucha por partes:** se arma la mezcla con la misma cadena que la exportación y se separa exacto
  (voz = master - música - efectos). Así mide la música bajo la voz mientras habla, cada efecto contra la voz cuando
  cae en una palabra, cada sonido colocado sobre el bus de efectos solo (una sílaba nunca se confunde con un efecto) y
  los clics en las uniones del corte sobre la voz sola. Cada sonido del motor se compara con un render de sí mismo
  solo (un impacto tiene granos, un whoosh tiene su pico suavizado): el desfase dice cuánto está mal colocado, no cómo
  es el sonido; dos sonidos a menos de 0,4 s no se juzgan.
- **Dónde se engancha:** la exportación del motor corre el mismo chequeo sobre el archivo escrito y agrega `sound`
  (veredicto, puntaje, resumen, 5 acciones) a su resultado, sin fallar nunca la exportación
  (`REEL_EXPORT_SOUND_CHECK=0` lo apaga; más de 15 min se deja a `check_sound`). El chat del editor tiene
  `check_sound` y su playbook lo corre después de tocar efectos con sonido, transiciones o música, y cuando el usuario
  habla del sonido. Skill `reel-edit` con sección de sonido.
- **Reglas de colocación ("kit", `studio/sound/kit.py`):** medianas medidas en mezclas profesionales: los taps se
  adelantan al corte ~60 ms, knocks ~40, clicks ~11; el pico del whoosh cae ~37 ms después, el del reverse swell ~42,
  el del riser ~23 antes; separación mínima en ráfagas (ticks 66 ms, teclas 87, clicks 85, pops 114, taps 115);
  efectos 3-10 dB sobre la música donde suena sola; la música baja 6-12 dB 0,3-0,5 s antes de un golpe grande. Hoy se
  usan como chequeos suaves con la corrección exacta ("muévelo +0,094 s"); no cambian la mezcla por su cuenta.
- **Banco: 145 -> 190 archivos, 31 -> 40 tipos, 4,49 -> 6,23 MB (+1,73 MB)**, 9 tipos nuevos hechos en código
  (`studio/sound/designs.py` + kit de síntesis `forge.py`): `pop_soft` (pop suave redondeado), `knock` (madera /
  plástico), `cut_hit` (sub con kick), `mallet` (nota de glockenspiel, celesta, marimba, pluck; evento `note`),
  `chime` (corrida de notas), `drip` (gota de agua; el alias `water_drop` ahora suena a gota), `swell` (platillo
  invertido, el evento es su pico), `glitch`, `whoosh_thump`; 5 variaciones cada uno. **190 / 190 pasan los controles
  de calidad** (pico real -6,9 a -17,5 dBTP en los nuevos, > 15 kHz <= -21,6 dB, 0 ecos en los one-shots); construir
  los 9 tipos: 16,6 s. Eventos 52 -> 61 (+16 alias). Muestrario de los nuevos para aprobar de oído:
  `Videos/reel-studio - muestrario sonidos nuevos.mp4` (121 s, 45 sonidos + los 61 eventos) con su índice `.txt`.
- **Medido** (esta PC, compartida con otros 2 agentes al mismo tiempo; cada número incluye ~5 s de arranque del
  proceso del motor; RAM = pico del proceso):
  - archivo de 30 s / 90 s: describe 10,6 s 333 MB / 17,1 s 474 MB; find 8,3 s 153 MB / 11,4 s 216 MB; timeline
    10,3 s 218 MB / 22,9 s 495 MB; check 10,2 s 218 MB / 26,2 s 494 MB; match de 1 s 9,6 s 62 MB; compare 5,5 s 67 MB.
  - la edición misma (por partes): 30 s (laura_02) 36,8 s en frío / 17,7 s con caché, 291 MB; timeline 12,3 s;
    42 s con música (IMG_9749) 47,2 s en frío / 20,0 s, 495 MB; 329 s (clase Dia_01) 293,6 s en frío y 2,1 GB.
  - chequeo después de exportar (archivo de 30 s): 24,5 s.
  - tipo de sonido por perfil (sin modelo), dejando uno afuera sobre el banco: con 31 tipos 81,9 % acierta primero;
    con 40 tipos 72,5 % primero y 93,1 % entre los 3 primeros (se confunden parientes: gota / nota, card / tap).
  - clics en uniones: escalones de -20 dBFS 26 / 30 encontrados, de -30 dBFS 8 / 30; 1 falsa alarma en 300 puntos.
  - en proyectos reales: laura_02 -> clic en la unión de 0:03,57 (10,6 dB sobre su entorno); IMG_9749 -> música
    14,7 LU bajo la voz, -10,2 LUFS, -1,3 dBTP, "listo".
  - imagen Docker: +~1,95 MB (banco 1,73 + código 0,17 + perfiles 0,05); **ningún paquete nuevo** (Python ni Node).
- **Pruebas:** motor 264 ok + 1 falla ajena (`test_reference` imagen: los dos puntos de la unidad C: en el drawtext
  de ffmpeg de la propia prueba, solo Windows), 20 nuevas; servidor `listen.test.ts` 6 nuevas (reglas, aislamiento
  entre clientes por id / ruta / nombre / `..` / `tenants:/`, REST, motor real) + las de ataque genéricas que ya
  recorren todas las herramientas y rutas con `:id`.
- **Lo que quedó afuera y por qué:**
  - **CLAP (texto <-> audio) para describir / buscar con cualquier frase:** los pesos `laion/larger_clap_general`
    dicen Apache-2.0, pero su entrenamiento (LAION-Audio-630K) incluye BBC Sound Effects (licencia no comercial) y
    material de Epidemic Sound: con la regla del dueño sobre librerías comerciales y entrenamiento, no entra sin
    revisión legal. Camino ONNX medido (sin torch): versión cuantizada 78 + 127 MB, carga 17-34 s, 1,0-1,6 s por
    ventana de 10 s, 412 MB de RAM; iría a `vendor/models` (fuera de la imagen) y solo se cargaría al llamarlo.
    Queda como pendiente opcional.
  - **AST (etiquetas AudioSet):** pesos BSD-3 pero entrenados sobre AudioSet (videos de YouTube) con preentrenamiento
    ImageNet y ontología CC BY-SA: afuera; la voz la sabemos por la transcripción y la música por el plan.
  - **Modelo de "realness" y el perfil de 7 películas de lanzamiento:** el primero no sirve a un banco sintetizado a
    propósito; el segundo describe películas con música al frente, no reels hablados: se escribieron reglas propias.
  - **"fit" (grabación -> código) y sus 15 sonidos de grabaciones CC0:** licencia limpia, pero el renderizador son
    ~7.000 líneas con numba / scipy; pendiente si el dueño los quiere.
  - **Otras recetas** (whoosh de paso, shimmer, sting, downlifter, zip, teclas): pendientes; el banco ya cubre esos
    usos.
  - **Colocación automática del kit en la mezcla:** solo chequeos por ahora, para no chocar con la rama de colocación
    de SFX que corre en paralelo.
  - Ojo: los valores de partida de los 9 tipos nuevos vienen del código MIT, que su autor ajustó hacia medidas
    agregadas de clips con licencia privada (sin copiar audio). Se usan con variaciones propias y pasan nuestros
    controles; queda anotado para que el dueño decida.
- **Pendiente:** aprobar de oído el muestrario nuevo (y vetar lo que no guste); RAM y tiempo en ediciones largas
  (329 s = 2,1 GB): escuchar por tramos o partes más livianas; conectar las reglas del kit a la mezcla cuando se una la
  rama de colocación de SFX.

### Diseño de sonido al cuadro exacto, librerías propias y escenas a After Effects (rama `sfx-placement`, 2026-10-31)
- **Qué hace:** cualquier IA (MCP / REST / CLI) lee los momentos de la edición desde el plan (transiciones, gráficos y
  textos que entran y salen, golpes `at` / `ticks` / `times`, clips de B-roll, cortes de salto, eventos de escenas ya
  colocadas), ve cuáles ya suenan (sonido propio del efecto, eventos de la escena, sonidos puestos a mano) y llena solo
  los huecos: `sfx_moments`, `sfx_place`, `sfx_verify`, `sfx_clear`, `get_sfx_guide`. Nada se duplica; los cortes de
  salto, los dips y (salvo densidad `rich`) las salidas quedan en silencio a propósito. Se guarda en
  `plan.audio.sounds` con `by: "sfx"` en una sola revisión (deshacer); volver a correrlo reemplaza solo lo suyo.
- **De dónde sale cada sonido:** primero la librería privada del usuario, luego nuestro banco, luego el set CC0 de
  interfaz (eventos `ui:<cue>` / `ui:<familia>/<cue>`, una familia por edición). Al cuadro exacto: tiempo redondeado a
  la rejilla de cuadros del proyecto + adelanto por tipo (toques / clics / teclas 12 ms antes, movimientos con el pico
  después del inicio del movimiento hasta 0,12 s, transiciones 20 ms después del corte). Bajo la voz (words_out.json) baja
  4 dB (movimientos 6); la música sigue ducking sola. Densidad: máximo 4 / 7 / 10 sonidos en 10 s (minimal / balanced /
  rich), nunca dos a menos de 0,25 s, un sonido en los primeros 2 s si hay un momento ahí.
- **Medido** (PC Windows de esta sesión, cargada con otros 2 agentes): edición de prueba de 30 s con 9 clips y 6 cortes
  (17 momentos, 4 ya cubiertos): ubicar 0,002-0,006 s dentro del motor (3 / 4 / 8 sonidos según densidad), 3,1 s
  contando el arranque de Python; con librería 0,63 s. Sincronía medida sobre la mezcla: 100 % de los sonidos aislados
  dentro de un cuadro de su golpe diseñado (error máx. 0,001 cuadros, motor 0,02 ms); pico real del bus de efectos
  -8,4 dBTP (límite -1). `sfx_verify` tarda 17-39 s con la máquina cargada (mezcla el bus completo como la exportación,
  incluidos los sonidos sintetizados de los efectos).
- **Librería propia ("trae tus sonidos"):** `sound_library_import` (hasta 200 archivos por llamada y 600 por librería,
  de los assets del proyecto; por nombre o patrón `sfx/*`) y `sound_library_search` (por descripción: "deep impact",
  "short airy whoosh"; sinónimos, filtros de rol, evento y duración, con el porqué). Cada sonido se indexa: rol (whoosh,
  hit, click, pop, chime, riser... por el nombre en inglés o por la forma medida), evento que puede tocar, duración y parte
  audible, dónde está el golpe, ataque, caída, brillo, graves, ruido, loudness y pico del archivo original, palabras
  (punchy, dark, airy...). Medido: 20 archivos en 103 s con la máquina cargada (5,1 s por archivo: 2 decodificaciones de
  ffmpeg; en reposo 2,2 s), búsqueda 0,12 s, 5 / 5 roles bien clasificados en las pruebas. Vive en
  `<proyecto>.studio/sounds/<librería>/` (pack privado + `index.json`): otro proyecto, una sesión limitada a otro
  proyecto y otro tenant no la pueden listar, buscar, usar ni importar archivos ajenos a ella (pruebas de ataque en
  `server/test/sfx.test.ts`); no se registra en la bóveda.
- **Set CC0 de interfaz:** 864 sonidos (12 familias x 72 cues; se dejaron fuera los 6 loops por familia), 5,1 MB en mp3
  sin modificar en `studio/sound/cc0ui/`. Licencia verificada: el paquete declara su audio CC0 1.0 (archivo de licencia de
  audio con el texto CC0 y el campo `license.audio = CC0-1.0` del manifiesto), generado por sus propias recetas de
  síntesis (no hay librerías grabadas ni comerciales); los 936 archivos del paquete están en su manifiesto con el mismo
  tamaño; registro interno con sha256 de cada archivo en `studio/sound/cc0ui/LICENCES.json` (`uiset.verify()` lo
  comprueba). El código del paquete (MIT) no se usó. Se nivelan como el banco al primer uso (caché de WAV).
- **Escena a After Effects (herramienta interna, solo del dueño):** `server/src/tools/sceneAe` arma `build.jsx`
  (ExtendScript) + `assets/`: composición, un precomp por parte con tiempo, capas de forma (rectángulo redondeado,
  relleno, borde, sombra), texto vivo (contadores con slider + expresión, tipeo con Text Animator, cambios como capas
  recortadas; 0 keyframes de Source Text), imágenes, lo que no es forma pintado como PNG, mattes y keyframes reducidos.
  Comprobación sin After Effects: el .jsx corre contra un sustituto del DOM de After Effects y se dibuja en Chrome para
  compararlo con la escena (SSIM, 8 momentos). Escena de prueba con todos los tipos (2 s, 540x960): SSIM medio 0,998
  (mín. 0,996), 8 capas, 0 keyframes de Source Text. Plantillas reales a 1080x1920: `node-graph` (8 s): 66 capas, 37
  imágenes, 2.894 keyframes de transformación, exportación 16-49 s según la carga, SSIM medio 0,964 (mín. 0,958);
  `phone-chat-assistant` (11,5 s): 239 capas (331 en After Effects al separar textos), 88 imágenes, 21.597 keyframes,
  46-80 s, SSIM medio 0,917 (mín. 0,877: desenfoques de vidrio y textos chicos). El .jsx corre en 28-140 ms contra el
  sustituto. Falta medir dentro de After Effects real (no hay en esta PC): fuentes sustitutas, desenfoque y sombras de su
  propio render.
  No se expone por MCP / REST: entrega el diseño y el movimiento de una escena en forma editable, así que queda interno
  hasta diseñar una versión para clientes.
- **Lo que quedó fuera y por qué:** análisis de cuadros del video (el plan dice exactamente qué pasa; en un video de
  persona hablando el análisis encuentra gestos, no eventos); afinado tonal a la música, rejilla de beats, capa de
  "textura" y cama de ambiente (mejor después de que el dueño apruebe el banco de oído); modelos que "escuchan" y
  páginas de escucha a ciegas (lo trabaja el agente de escucha); render real con aerender (no hay After Effects en esta
  PC); exportar una edición completa (los efectos del motor no son HTML: solo escenas); el código y los textos del
  repositorio de origen (sin licencia: solo ideas, todo escrito desde cero).
- **Para revisar antes de unir:** cambios mínimos en archivos compartidos (`studio/sound/engine.py`, `presets.py`,
  `packs.py`, `__main__.py`, `server/src/mcp/server.ts`, `http/routes.ts`, `services/audioEdits.ts` ahora acepta
  `{t, event}` en `sounds`); el registro interno de licencia nombra el paquete npm (es la prueba de procedencia).
- Pruebas: motor 255 pasan (11 nuevas en `tests/test_sfx_design.py`), 1 falla previa solo de Windows
  (`test_reference.py`: la ruta de la fuente en `drawtext`); servidor 514 (+13: `sfx.test.ts` 8 con ataque entre
  tenants y prueba real del motor, `sceneae.test.ts` 5): 487 pasan con la máquina cargada; de las 13 fallas, 7 son
  tiempos agotados que pasan al correr sus archivos solos, y las demás son conocidas o de Windows (catálogo de música,
  "interrupted chunk", symlink sin permiso, 2 de `previewclips.test.ts` que no toca esta rama).

### Chroma key propio: pantalla verde / azul (rama `chroma-key`, 2026-10-31)
- **Qué hace:** el efecto `chroma-key` (fila de cámara, categoría fondo) recorta a una persona grabada frente a una
  pantalla verde o azul y pone detrás un color, una imagen, un video del proyecto, el original desenfocado o nada
  (`transparent`: la persona queda encima de las filas de Video, así un clip ahí es su fondo; negro donde no hay clip).
  Escrito desde cero con técnicas de libro, sin código ni pesos de terceros.
  - Color de la pantalla automático (mediana de las muestras más verdes / azules del primer cuadro del clip) o el que se
    dé; placa limpia automática (los píxeles de pantalla del propio cuadro esparcidos bajo la persona, para luz despareja
    y arrugas) o un cuadro de la pantalla vacía (`plate_at`); llave por diferencia de color con balance, suavizado,
    clip negro / blanco; el recorte de la persona rellena huecos (camisa verde, objeto en la mano, sin quitarles el
    color) y quita restos lejos de ella (off / auto / on); bordes refinados con el filtro guiado solo en la banda dudosa,
    choke / expand y difuminado; se le quita al borde el verde mezclado (con la placa), despill (limit / average, balance,
    fuerza) y la luz quitada vuelve con el tono del fondo nuevo; light wrap; vistas `matte`, `spill` y `plate` para revisar.
  - 27 parámetros con tipo, rango, valor por defecto y ayuda: salen solos en el inspector, `describe_effect`,
    `describe_item`, `edit_clips` y `set_params`. Los efectos que van después usan el recorte de la llave (detrás de la
    persona).
  - En vivo = exportación: el editor lo dibuja en WebGL2 con las mismas cuentas que el motor (`studio/chroma.py` y
    `web/src/preview/fx/chroma.ts`, texturas de punto flotante); sin esa extensión el reproductor pide el cuadro al motor.
  - Herramienta nueva `analyze_key` (MCP, REST `GET /api/projects/:id/key`, CLI `reel tool analyze_key`, motor
    `python -m studio chroma analyze`): no cambia nada; dice si hay pantalla, su color, cuán despareja está la luz, el
    cuadro más vacío para usarlo de placa y, para un clip, qué hace la llave en varios cuadros (pantalla, quitado,
    sólido, semitransparente, ruido que queda, huecos en la persona, spill) con los parámetros a cambiar y una hoja
    cuadro | recorte. Solo el proyecto de quien llama, sin rutas del servidor (las pruebas de ataque recorren todas las
    rutas y herramientas que nombran un proyecto, la nueva incluida).
  - Guía para IAs: receta `knowledge/recipes/green-screen-key.md` (cuándo usarlo, color, placa, valores típicos, cómo
    revisar, qué falla y cómo arreglarlo) y sección en `docs/AI.md`.
- **Medido contra el recorte verdadero** (placas sintéticas 1080x1920 con pelo fino, mano con desenfoque de movimiento,
  luz despareja, arrugas, un objeto y un logo verdes, spill; `tools/chroma_plates.py`; SAD = suma de |error| / 1000 sobre
  2,07 millones de píxeles):
  - Por defecto: SAD 11,3 (error medio 0,5 % por píxel), MSE 2,0 x 10^-3, error de gradiente 0,082, composición sobre un
    fondo nuevo PSNR 33,0 dB. Pasado por H.264 4:2:0 (como un archivo de cámara): SAD 11,8, PSNR 33,3 dB.
  - Lo que aporta cada pieza: sin placa limpia SAD 69 (6 veces peor); sin el recorte de la persona SAD 36 (el logo y
    el objeto verdes se van); sin refinar bordes SAD 12,6 y gradiente 0,106.
  - Lo más difícil: el pelo fino oscuro con spill verde (la diferencia de color lo ve casi como pantalla): 4 de los 11
    de SAD. `balance` 0,3 lo mejora (pelo 2,4 en vez de 3,6).
- **Velocidad:** motor (CPU de esta PC, 1080x1920 por cuadro): 340-390 ms con poca carga, 550 ms a 1,2 s con los otros
  agentes trabajando (perfil: placa 45 ms, llave 15, persona 33, filtro guiado en la banda 73, composición 60). En vivo
  (Intel integrada, ANGLE D3D11, con carga): al tamaño del reproductor (405x720) 11,6 ms de GPU por cuadro (5,1 sin
  efecto), 27 de 30 cuadros por segundo; a 1080x1920 54 ms, 15 cuadros por segundo.
- **Paridad en vivo vs motor** (`pnpm parity`, video sintético de pantalla verde de 3 s en un servidor de prueba, render a
  1080x1920, 3 tiempos por variante; MAD de 0-255 y PSNR):
  - por defecto 0,49-0,66 (40,9-46,3 dB); vista matte 0,16-0,41 (37,6-45,4 dB); vista spill 0,19-0,24; persona off
    0,50-0,52 (46,2 dB); bordes con choke 1,5, soft 1,2, softness 1,5, wrap 0,6: 0,47-0,80; placa de un cuadro
    0,51-0,58; fondo imagen 0,49-0,66, con desenfoque 0,57-0,73; transparente sobre un clip de fila de Video 0,49-0,68.
  - El cuadro del video sin ningún efecto ya difiere MAD 4,7 (PSNR 31,4) en este video: el navegador y el motor
    decodifican distinto los verdes muy saturados. Por eso la vista `plate` (6,5) y el fondo `blur` (3,9), que muestran
    el verde original, heredan esa diferencia; con el verde reemplazado la llave queda en 0,5.
  - Con `plate: "none"` un cuadro de 3 dio 4,0: el paso de la persona decide distinto qué restos están "lejos de la
    persona" porque el recorte de la persona del motor (resolución completa) y el del reproductor (subido de baja
    resolución) no son iguales; con `person: "off"` ese cuadro da 0,94. Es la misma diferencia que ya tiene todo efecto
    "detrás de la persona".
- **Pruebas:** motor 20 nuevas (`tests/test_chroma.py`: color de pantalla, numérica compartida con el reproductor,
  calidad contra el recorte verdadero, relleno con la persona, despill, vistas, fondos, transparente sobre filas de
  Video, `analyze`); suite completa del motor 302 + 1 omitida pasan. Servidor 3 nuevas (`server/test/chroma.test.ts`,
  una con el motor real); web 3 nuevas (`web/test/chroma.test.ts`, mismos números que el motor) y 462 pasan.
- **Para revisar antes de unir:** cambios mínimos en archivos compartidos: `studio/render.py` (registro, versión de
  código, `flush_lift` en `apply_fx`), `studio/catalog.py`, `catalog_guide.py`, `__main__.py`;
  `web/src/preview/frame.ts` (`lift`), `compositor.ts` (2 líneas que dibujan la capa levantada al salir de las filas de
  Video), `fx/index.ts`, `parity/run.mjs` (`--port`); `server/src/mcp/server.ts` y `http/routes.ts` (registro).
- **Falta / decisiones del dueño:**
  - El efecto se dibuja en vivo como exacto (sin pedir el cuadro al motor al pausar). Si se prefiere la garantía total,
    marcarlo aproximado cuando `person` no es `off` (diferencia medida arriba).
  - Probar con footage real de pantalla verde (no se usó material del dueño sin preguntar) y con el modelo de persona
    ormbg (en el worktree solo estaba el segmentador de respaldo, que no cubrió el logo verde: queda recortado).
  - Llave sobre un clip de fila de Video (un video verde puesto encima del principal): hoy la llave va sobre el video
    principal; para un clip haría falta pasar la llave al efecto `media`.
  - El chat del editor no ofrece `analyze_key` (su lista de herramientas es de otra sesión).

### Banco de sonidos rehecho para que suene real (rama `sound-realism`, 2026-10-31)
- **Por qué:** el dueño escuchó el banco y lo encontró robótico, simple y con nombres que no dicen lo que suena. Se
  midió: contra sonidos reales de cada tipo, el banco viejo se leía como su nombre solo el 14,2 % de las veces (38,4 %
  dentro de su familia); `drop` sonaba a pop, `click` a golpe de madera, los whooshes a teclas, `riser` a una carta.
- **Vara de medir: sonidos reales.** 274 sonidos CC0 de los 40 tipos (262 previsualizaciones de alta calidad de un
  archivo público, cada página verificada CC0 1.0 una por una, y 12 de paquetes CC0 cuyo sitio y `License.txt` dicen CC0)
  medidos con 14 números (largo, ataque, caída, brillo, graves, agudos, tono, glissando, planitud, aire 8-14 kHz,
  microvariación de la envolvente, peso de los parciales, oscurecimiento, cola). Solo los números y la procedencia
  (página, licencia, sha256) quedan en `studio/sound/real_refs.json` (130 KB); el audio no entra al producto.
  `python -m studio sound audit [--folder]` lee cada archivo contra ellos. Tabla completa por tipo (qué promete el
  nombre, qué medía antes, veredicto, qué mide ahora): [SOUND_AUDIT.md](SOUND_AUDIT.md).
- **Qué cambió:** 38 de 40 tipos rehechos (los otros 2, `key` y `typing`, ya eran grabaciones reales y quedan igual);
  0 renombrados, 0 quitados: los nombres que mentían se arreglaron rehaciendo el sonido (`tick` era un "ting" de vidrio
  y ahora es un tic mecánico; `drop` era un cerrojo y ahora es algo que aterriza y encaja; `tap` era un golpe sordo y
  ahora es una yema sobre vidrio; `pick` ahora es el roce de levantar algo; `error` eran tonos de prueba y ahora son dos
  notas graves de madera apagadas; whooshes, swishes y whips arrancaban en el pico y ahora tienen acercamiento).
  - 35 tipos con modelos físicos y espectrales nuevos (`studio/sound/takes.py`, kit `studio/sound/foley.py`, solo
    numpy): cuerpos modales (muchos modos con relaciones reales de barra, placa, carcasa, bloque, vidrio, púa; los
    agudos mueren antes; pares de modos que baten; fuerza de contacto según la dureza; ruido del contacto),
    instrumentos de mazo reales para notificaciones y logros (marimba, vibráfono, glockenspiel, kalimba, celesta, vidrio:
    golpe brillante + barra que suena + resonador + placa), burbujas de Minnaert para gotas y mensajes, pops por
    liberación de presión en una cavidad, pasadas de aire con acercamiento, Doppler, peine del reflejo del piso,
    turbulencia y cuerpo grave-medio, platillo real invertido para `swell`, salas y placas sintetizadas por
    convolución (reflexiones tempranas densas, cola con agudos que mueren antes), saturación y compresión suaves,
    finales naturales (un "apagado" como una mano sobre la barra en vez de cortar mientras suena).
  - 3 tipos ahora son grabaciones CC0 reales: `card` (5 tomas de 2 fuentes), `paper` (5 tomas de 5 fuentes),
    `shutter` (5 cámaras distintas). 15 tomas, 0,64 MB FLAC en `studio/sound/cc0/`, cada una con página de origen,
    licencia CC0 1.0, sha256 de la fuente y de la toma en `LICENCES.json` (procedencia, no se muestra en ningún lado).
    Nada de librerías comerciales ni de sitios con licencias mixtas salvo archivos CC0 verificados uno por uno.
  - `impact`, `sub_drop` y `riser` pasan de 3 a 5 tomas; `riser` dura 1,8-3 s (antes 0,7-1,1 s) y termina en su pico.
- **Medido** (antes -> después; entre paréntesis lo que logran los sonidos reales leídos contra los otros reales):
  - se lee como su nombre: primero 14,2 -> 28,1 % (19,7), entre los 3 primeros 25,3 -> 43,4 % (42,7), en su familia
    38,4 -> 73,5 % (53,6); distancia media a los reales de su tipo 3,53 -> 2,73 (3,23). Hoy el banco se parece a los
    reales de su tipo tanto o más que los reales entre sí.
  - la herramienta de escucha (`listen describe`): ahora usa de referencia el banco + los 274 reales. Dejando uno
    afuera: el banco nuevo 69,7 % primero / 90,3 % entre 3 / 93,8 % en su familia (el viejo con la misma referencia
    73,0 / 89,4 / 84,1); grabaciones reales leídas en su familia 56,4 % (con el banco viejo 46,2 %). Con solo el banco
    de referencia, una grabación real se lee como su tipo 12,0 -> 19,7 % (familia 39,4 -> 51,5 %).
  - archivos que terminaban todavía sonando (sobre -30 dB 35 ms antes del final): 102 -> 42 (los que quedan son
    grabaciones que terminan con su golpe, `swell` que corta en su pico a propósito y cortos de 60-90 ms).
  - controles de calidad: **196 / 196 pasan** (`sound check`, 16 s); pico real -16,0 a -4,4 dBTP; 0 DC; inicio y
    final sin clic; imágenes del cambio de tono -121 dB; el banco se regenera igual byte por byte (`verify` 43 s).
  - banco 190 -> 196 archivos, 5,93 -> 10,05 MB de WAV (colas naturales y risers largos) + 0,64 MB de FLAC nuevos;
    largo mediano 208 -> 299 ms. Construirlo: 34 s con la máquina cargada por otros 2 agentes (había llegado a 140-244 s
    antes de optimizar los modos). Muestrario antes / después: 182 s de armado.
- **Reglas del kit que se ajustaron (medidas, para no castigar lo real):** el "silbido" ahora mide un pico angosto
  sobre su media octava (un whoosh real tiene un cuerpo resonante ancho; un seno a -10 dB sobre el ruido sigue
  fallando), máximo 15 dB; un movimiento puede tener acercamiento (subida de -30 dB al pico <= 45 / 70 / 130 ms en whip /
  swish / whoosh) en vez de "pico en el primer 25 %"; los ecos de los sonidos de aire se miden con 15 ms (el grano del
  ruido movía 6 dB a 5 ms); colas propias de instrumentos de mazo hasta 650-1.100 ms según el tipo; whoosh hasta 25 %
  bajo 300 Hz; `click` (pulsar + soltar), `paper` y `card` (sus micro-golpes) cuentan como gestos. Las salas suman por
  energía (la sala de un clic queda muy por debajo del clic, como en un cuarto real).
- **Muestrario para el dueño:** `Videos/reel-studio - sonidos rehechos (antes y despues).mp4` (382,7 s, 5,8 MB,
  1280x720): por familia y por tipo, primero todas las tomas de ANTES y después las de DESPUES, cada una sola y al nivel
  que tiene en un video, con familia, tipo, ANTES / DESPUES y nombre en pantalla; índice `.txt` con cada segundo y, por
  tipo, la distancia y la lectura antes -> después. Se arma con `python -m studio sound reel <salida> --before <carpeta>`.
  Vetar sigue igual: `python -m studio sound veto whoosh_3`.
- **Nada se rompe:** mismos 40 tipos y mismos nombres de eventos (61 eventos + alias), presets, sonidos de escenas,
  colocación al cuadro, librerías propias, set de interfaz y escucha; `events.json` solo cambia la descripción de
  `riser`; `ORIGIN.json` marca los sintetizados como `r2` (cambia la llave de las cachés de audio). Se borró
  `studio/sound/synth.py` (sus diseños quedaron reemplazados) y los diseños viejos de `designs.py` (queda `glitch`).
- **Guías:** `get_sfx_guide {topic: "sounds"}` (qué evento va con qué momento) y la skill `sound-design` con la misma
  guía; AI.md actualizado.
- **Pruebas:** motor 283 pasan + 1 omitida (13 min con la máquina cargada; `test_listen` ahora pide >= 62 % / 85 % sobre el
  banco y >= 48 % de reales en su familia; la prueba de ecos usa `tick` porque un clic es pulsar + soltar); servidor
  `pnpm typecheck` limpio y 520 / 550 pasan en la corrida completa con la máquina cargada: `sfx` y `listen` pasan; las
  17 fallas son tiempos agotados de escenas en Chrome (pasan al correr solas: scenes, scenesounds, brand, scenelint,
  40 / 40; parts / parts-phone / templates-lint solas: 7 / 11, las 4 que faltan son tiempos agotados de 30 s al armar
  escenas en Chrome, que solo miran nombres de eventos y no tocan el banco) y las conocidas de Windows (`previewclips` 2, catálogo de música de `api`).
- **Pendiente / límites, sin esconder nada:** el banco sigue mono (el motor hace el paneo y la variación por instancia);
  `answer` tiene 1 sola referencia real (su distancia 5,1 no dice mucho); `glitch` se dejó con su diseño (las referencias
  son camas largas de glitch, otra cosa); las notificaciones (`notify` 3,3, `ring` 3,2, `chime` 3,4) quedan más lejos de
  los timbres de interfaz de referencia porque ahora son instrumentos reales, no tonos; los sonidos que el motor sintetiza
  para los efectos (`studio/sfx.py`, activos mientras `sfx_bank` esté apagado) no se tocaron. Falta la aprobación de
  oído del dueño; después, `sfx_bank` encendido por defecto.

### Otros
- Video promocional del editor: `videos/reel-studio_promo_FINAL.mp4` (1080x1920, 39,9 s, -10,0 LUFS, -1,1 dBTP).

### Control total por MCP, estilos medidos y retakes (rama `style-edit-coverage`, 2026-10-31)
Se estudió un editor de video con IA de código abierto (MIT) y se trajo lo mejor, adaptado a la plataforma (sin IA
propia: lo usa cualquier IA conectada), más el cierre de lo que faltaba para controlar toda la edición por MCP / CLI.
- **Control por ruta (fase 2 cerrada):**
  - `describe_item`: cualquier ítem (clip, fila, ajustes, encuadre, música, voz, beds, pieza, palabra, exportación) con
    cada valor editable, su tipo, rango, opciones, valor por defecto y valor actual, y qué se puede animar.
  - `set_params`: cualquier cantidad de valores por ruta (`clips.<id>.size`, `clips.<id>.keyframes.zoom`,
    `rows.<id>.hidden`, `beds.music.gain_db`, `settings.grade`, `framing.zoom`, `music.*`, `audio.*`,
    `pieces.<n>.gain_db`, `words.<i>.w`) en una sola llamada y **un solo paso de deshacer**, validado como las
    herramientas dedicadas; errores con "quisiste decir", rango u opciones. Mover el inicio de un clip deja sus keyframes
    en su tiempo, como el inspector.
  - Gestos del timeline que no tenían herramienta: `ripple_delete_clips`, `trim_clip` (trim / ripple / roll),
    `roll_pieces` (roll del metraje) y `list_jobs`.
  - Cobertura (docs/COVERAGE.md, inventario nuevo contra `web/src`): 101 funciones; antes 91 ok, 7 parciales y
    3 faltantes; ahora 101 ok. Herramientas MCP: 120 -> 135 (+15); 14 rutas REST nuevas; todo también por
    `reel tool <nombre>`.
- **Retakes como cortes sugeridos (nunca borra solo):**
  - `find_retakes` encuentra retakes (gana la última toma buena), falsos inicios, muletillas, "hablar consigo mismo" y
    ganchos alternativos grabados al final, en cualquier idioma: las muletillas del idioma las pasa la IA.
  - `cut_retakes` muestra cómo se lee cada unión y corta solo los elegidos, en un paso de deshacer.
  - Medido en la clase Día 01 (11:09, 1.337 palabras, transcripción local) contra el corte real del dueño: 37 sugerencias en
    0,3 s; el 65 % (24) son partes que el dueño también cortó (retakes 12 de 19, falsos inicios 11 de 17, muletillas
    1 de 1). Cubren el 35 % de las palabras que cortó el dueño; el resto son temas quitados por largo, no repeticiones.
    La transcripción local ya borra muchas muletillas: con una transcripción literal habría más aciertos.
  - En el editor: botón **Sugerencias de corte** bajo la transcripción. Las palabras marcadas se tachan; se pueden leer
    las uniones antes de cortar; el corte llega en vivo. Probado en Chrome headless contra un servidor de prueba.
- **Estilos medidos por usuario:**
  - `measure_style` mide 3-6 videos de referencia de un mismo formato: cortes por minuto (también por tercio), mezcla
    de transiciones, zooms y movimientos de cámara, subtítulos (banda, tamaño, palabras por subtítulo), ritmo de textos
    en pantalla, cara, paleta, palabras por minuto y pausas, música, golpes de sonido, loudness y tiempos del gancho.
    Deja fuera la referencia de otro formato y dice por qué.
  - `style_from_project` toma el estilo exacto de una edición propia. `update_style` corrige números (fuente, acento y
    mayúsculas no se miden: la IA los pone mirando) y guarda reglas del gusto del usuario ("subtítulos más chicos").
  - `apply_style` lo convierte en ediciones: sugiere sin tocar, aplica en un paso de deshacer o en una versión nueva.
    Lo que nunca se hace solo (cortar pausas, retakes, música) vuelve como sugerencia con la llamada exacta.
  - Guardados por usuario (tenant) en el estado del servidor: nadie más los lista ni usa (pruebas de ataque).
  - Medido con los 3 finales de `laura_02` (30,5 s cada uno): análisis en frío con transcripción 35,9 + 39,2 + 52,8 =
    128 s en la laptop compartida con otros agentes; después en caché; la agregación tarda 3 ms. Estilo resultante: 21,7
    cortes por minuto, 215 palabras por minuto, pausa máxima 0,43 s, 68 % cortes secos / 19 % flash / 13 % zoom. La
    heurística no vio subtítulos quemados en esos finales: por eso el estilo pide confirmar mirando.
- **Shorts:** `find_highlights` puntúa cada tramo de oraciones completas del largo pedido (ritmo, palabras en los
  primeros 3 s, números, pregunta, volumen, si arranca dependiendo de algo anterior) y devuelve los mejores sin solaparse.
- **Recetas nuevas (inglés):** `edit-in-a-style`, `clean-a-raw-take`, `shorts-from-a-long-video`, `format-teardown`,
  `learn-the-users-taste`, `product-video-from-a-site`; guía MCP y docs/AI.md con las secciones nuevas.
- **Pruebas:** recetas solo por MCP (un take crudo limpio de retakes y reestilizado con `set_params` en un paso de
  deshacer; un estilo leído de una edición y aplicado a una versión nueva con los gestos del timeline); ataques: otro
  tenant no ve, cambia ni aplica un estilo; `set_params` rechaza música e imágenes de otro tenant, rutas del servidor y
  urls; `measure_style` rechaza archivos fuera del proyecto.
- **Licencias:** el código adaptado (detección de retakes y chequeo de formato) es MIT y su aviso quedó en
  THIRD_PARTY_NOTICES.md. Textos, prompts y skills se reescribieron con voz propia.
- **No entró, y por qué:**
  - su renderizador de video y todo lo que depende de él (exige licencia de empresa paga), incluido el código adaptado de
    otro proyecto Apache que vive dentro de esa carpeta;
  - descargar perfiles o videos de redes sociales (sus términos lo prohíben: el usuario trae los archivos);
  - grabar sitios web desde el servidor (un navegador en el servidor abriendo cualquier url es riesgo de seguridad;
    espera los trabajadores aislados de la fase 6; hoy el usuario graba su pantalla);
  - claves de servicios de IA externos (visión, transcripción) y renders en nubes de terceros (la plataforma no trae IA ni gasta cuentas ajenas);
  - el pack de logos de marcas (derechos de marca), publicar en redes, el auto-update y el instalador;
  - los videos de ejemplo y miniaturas de los estilos de muestra (material de terceros);
  - su banco de sonidos sintetizado (MIT, sin samples): queda para la rama de sonido, que es dueña de `studio/sound/`.
- **Pendiente, en orden:**
  1. "Proyecto nuevo del mismo video" en el servidor, para que cada short y cada variante de gancho tenga su propio corte
     sin volver a subir el video.
  2. Panel de estilos en el editor (medir, ver números, reglas, aplicar).
  3. Ofrecer `find_retakes`, `set_params` y `apply_style` al chat del editor (hoy solo MCP / REST / CLI).
  4. Mejorar retakes con un transcriptor literal (muletillas) y medir de nuevo con otro take crudo.
  5. Subtítulos quemados: detección más fiable (OCR) para que el estilo los mida sin ayuda.

### Objetos y profundidad: recortar y seguir cualquier objeto, y qué tan cerca está cada cosa (rama `objects-depth`, 2026-10-31)
- **Licencias (revisadas el 2026-10-31 en las páginas originales):**
  - SAM 2.1: el README de https://github.com/facebookresearch/sam2 dice que "los checkpoints del modelo SAM 2, el
    código de la demo y el de entrenamiento están bajo Apache 2.0" (las fuentes Inter y Noto de la demo, OFL; no las
    usamos); la ficha https://huggingface.co/facebook/sam2.1-hiera-tiny dice Apache-2.0. **Se usa.**
  - La versión ONNX que usamos (https://huggingface.co/Extreme-Media/video-redactor-sam2.1-tiny-onnx): Apache-2.0,
    pesos sin cambios, con su `LICENSE` y `NOTICE` (aviso de modificación). Se bajan junto al modelo y quedan anotados
    en THIRD_PARTY_NOTICES.md.
  - Video Depth Anything: el README de https://github.com/DepthAnything/Video-Depth-Anything dice "Small bajo
    Apache-2.0; Base / Large bajo CC-BY-NC-4.0" (y la ficha de Small en Hugging Face, Apache-2.0). Base / Large **no se
    usan**. Las versiones métricas no dicen licencia: **no se usan**.
  - Depth Anything V2: el README de https://github.com/DepthAnything/Depth-Anything-V2 dice "Small bajo Apache-2.0;
    Base / Large / Giant bajo CC-BY-NC-4.0"; la ficha de Small y la de su conversión ONNX (onnx-community) dicen
    Apache-2.0. **Se usa solo Small.**
- **Qué hace:**
  - `track_object` (MCP / REST / CLI): con un clic o una caja en un momento, recorta el objeto y lo sigue hacia
    adelante y hacia atrás hasta el corte, hasta que sale de cuadro 1 s o 15 s por lado (máximo 60 s por llamada).
    Devuelve el id, el tramo, cuánto se ve, el recorrido de la caja y una hoja de contacto con 6 momentos.
    Además `list_objects`, `see_objects`, `remove_object` (o solo quitarle la protección) y `get_object_guide`.
  - `depth_at`: la profundidad en un momento (un cuadro con la imagen y su mapa), cuánto es cerca / medio / lejos y la
    profundidad de la persona y de cada objeto.
  - 8 efectos nuevos, como clips normales: `object-hide` (difuminar, pixelar o tapar un logo o una pantalla),
    `object-outline`, `object-spotlight`, `object-sticker` (copia recortada en vivo con borde y sombra),
    `object-front` (textos con `behind=1` quedan DETRÁS del objeto), `depth-focus` (cambio de foco por profundidad,
    con keyframes), `depth-front` (textos detrás de todo lo que está más cerca que un plano) y `photo-depth` (foto con
    movimiento 2.5D). Van primero en el cuadro, antes de los movimientos de cámara.
  - `find_space` y las zonas libres tratan los objetos seguidos como protegidos: el laptop que tiene Laura ya no
    cuenta como espacio libre (en laura_02, 12-13 s, la zona izquierda de 300 x 983 px que pasaba por el laptop ahora se
    parte en 120 x 387 y en la de abajo del laptop).
  - Vista de la IA en el reproductor (el botón de la persona): los objetos seguidos aparecen con su contorno teñido y
    su nombre, nunca en la exportación.
  - En vivo = exportación: el reproductor usa las mismas máscaras y mapas guardados (texturas en WebGL) y la misma
    mezcla entre cuadros clave.
- **Cómo corre:** ONNX Runtime, sin torch. Nada se carga al abrir un proyecto; los modelos se bajan la primera vez que
  se usan (grupos `objects`, 168 MB, y `depth`, 99 MB, en models.json; `required: false`, así la imagen del VPS no
  crece hasta que se usan). Caché junto al corte (`cut.studio/objects/`, `cut.studio/depth/`); si el corte cambia, los
  objetos quedan "stale" y se vuelven a seguir con el mismo id.
  - Proveedor: se usa la GPU solo si da los mismos números que la CPU (una comprobación de una vez por modelo). En esta
    PC, DirectML (Intel Graphics del Core Ultra 7 155U) da el encoder y la atención de memoria del modelo de objetos
    **mal** (error mayor que la escala de la salida): ese modelo corre en CPU; el de profundidad sí pasa en DirectML.
- **Medido** (esta PC, Windows, con otros agentes cargando la CPU al 73-94 %):
  - Objetos, por cuadro clave en CPU: encoder 570-1330 ms, atención de memoria 470-1440 ms, codificador de memoria
    95-140 ms, decoder 10-90 ms: **1,2-3 s por cuadro clave** sin otra carga pesada, 3,7-4,7 s con la máquina
    cargada (1,3 s si DirectML diera bien: 95 + 107 + 8 + 13 ms). A 5 cuadros clave por segundo, seguir 6 s de un
    objeto toma 1,5-2 min en esta laptop.
  - Calidad de máscara, con un disco de forma conocida moviéndose 4 s sobre un fondo con ruido: IoU 0,985 en los
    cuadros clave y 0,977 de media entre ellos (mínimo 0,951). En laura_02 sigue el laptop de 10,1 a 15,6 s (hasta
    con el barrido borroso de 10,1 s) y se detiene sola en el corte.
  - RAM: 920 MB de pico al seguir un objeto; 560 MB la profundidad.
  - Caché: 47 KB para 5,5 s del laptop (unos 510 KB por minuto de objeto; el paquete del reproductor, 46 KB).
  - Profundidad: 884 ms por muestra (364 px, DirectML comprobado; ~0,9 s en CPU), 1 muestra cada 0,5 s; 21
    muestras de 10 s en 67 s incluyendo la silueta de la persona. Caché: 20 KB por muestra (2,4 MB por minuto).
  - Efectos en exportación: 6 cuadros de prueba de los 5 efectos de objetos en 57 s (incluye seguir a la persona por
    primera vez), luego 3 en 9 s.
  - **En vivo = exportación** (`run.mjs` de parity en Chrome, servidor de prueba, laura_02, cuadro completo motor vs
    vivo): diferencia media 0,7-1,9 niveles de 255 en los 9 cuadros (1,8 fuera de los efectos: es la del video),
    PSNR 38-47 dB. Por efecto, diferencia dentro del efecto: object-spotlight 0,8, photo-depth 0,7, object-outline 1,0,
    depth-focus 1,5, object-sticker 1,9, depth-front 2,9, object-hide 4,8 (el pixelado: 5,9 % de sus píxeles cambian de
    celda por medio píxel), object-front con texto 6,6 (el borde del texto).
  - Reproducción con los 8 clips en el reproductor (10,5-18 s, 405 x 726): 29,6 cuadros por segundo de 30, 1 ms por
    cuadro (p95 1,2 ms) en la GPU integrada.
  - Encontrado al medir: el interruptor de la máscara en el shader se llamaba como un uniform entero de la capa GL y
    quedaba en 0 (en vivo no se dibujaba nada de los objetos): arreglado.
- **Pruebas:** motor 12 nuevas (`tests/test_objects.py`, una sigue un cuadrado real con el modelo); servidor 6 nuevas
  (`server/test/objects.test.ts`, 3 con el motor y los modelos reales) y los barridos de inquilinos de
  `attack.test.ts` cubren las rutas y herramientas nuevas; web 4 nuevas (`web/test/objects.test.ts`).
  Totales: motor 295 pasan, 1 omitida; web 463 pasan; servidor 523 pasan, 16 fallan en la corrida completa con la
  máquina cargada: las conocidas de Windows (`attack` traversal por symlink, `previewclips` 2, `api` catálogo de
  música en un worktree) y escenas / Chrome por tiempo; repetidas solas pasan `parts-phone`, `parts`, `scenes`,
  `scenesounds`, `sheets` y `brand`. Tipos bien en server y web; `pnpm build` bien.
- **Recetas y guías (inglés):** `title-behind-an-object`, `hide-an-object`, `depth-focus-and-photo-moves`;
  `get_object_guide` por tarea (track, hide, behind, highlight, depth, photo); secciones en AI.md y COVERAGE.md.
- **Lo que no entró y por qué:**
  - Video Depth Anything Small como modelo: sus versiones ONNX publicadas son fp16 de tamaño fijo (518 x 910
    horizontal o 154 x 266), lentas o malas en CPU y sin vertical. Se usa Depth Anything V2 Small por muestra con
    una corrección por muestra según sus vecinas de la toma (la misma licencia y el mismo resultado estable en tomas
    quietas). Queda como mejora si se exporta una versión fp32 vertical.
  - Seguir objetos con GPU en esta PC (DirectML calcula mal el modelo); en el VPS no hay GPU: CPU.
  - No hay botón para seguir objetos desde el editor: lo hace la IA; el usuario ve los contornos y los efectos.
- **Falta:**
  - medir en el VPS (8 vCPU) los tiempos por cuadro clave y por muestra;
  - un botón "seguir este objeto" en el editor (clic sobre el cuadro);
  - que el revisor del chat (`check_edit`) avise si un gráfico tapa un objeto protegido;
  - una versión int8 de la atención de memoria (1,6 veces más rápida en CPU con 1 % de diferencia) tras medir la
    calidad de la máscara con ella.

---

## 3. Servidor del equipo e IA (2026-10-29)

### VPS del equipo (2026-10-29)
- Reel Studio en el VPS `bidflow` (Hostinger KVM 8: 8 vCPU, 32 GB): `https://reelstudio.179.236.81.177.nip.io`,
  Docker en `/opt/reel-studio` (app, media, assets), detrás del Traefik compartido (ruta y usuario/clave en
  `/opt/stack/traefik/dynamic.yml`, respaldo guardado). Datos de acceso fuera del repo
  (`%LOCALAPPDATA%
eel-studiops-access.txt`).
- Solo el proyecto `laura_02` (versiones A/B/C, finales, y el video de BidFlow que usa como B-roll).
- Verificado desde afuera: sin clave 401; editor y versiones en Chrome sin errores; subir, exportar (reels-1080 de
  30 s en 164-169 s, vs 350-521 s en la laptop) y descargar con nombre real (206); huecos sin ripple en seco.
- El proyecto en el VPS y el de la PC son copias separadas desde 2026-10-29.

### MCP probado de punta a punta en el VPS (2026-10-29)
- Las 71 herramientas MCP, llamadas por el túnel SSH (`127.0.0.1:5179/mcp`, sin pasar por Traefik) sobre una copia de
  `laura_02` (`/media/mcp-test`, id `laura-02-45258bfc`; el original no se tocó): lectura 23/23, versiones + clips +
  medios + recortes + trabajos 75/76, papelera 4/4, preview / exportación / render 3/3. Incluye 13 rechazos que deben
  fallar y fallan (parámetro o efecto desconocido, transición fuera de corte, clip más allá del final, `/etc/passwd`,
  fuente de otro proyecto, SSRF a 127.0.0.1 y 169.254.169.254, carpeta fuera de las raíces, recorte más allá del origen).
- Resultados: sincronía por sonido de un trozo que empieza en 5 s -> offset -5,000 s, confianza 0,978, 0,64 s;
  `close_gaps` quitó exactamente el hueco + la pieza levantada (7,2 s); 6 deshacer devolvieron las 7 piezas originales.
  En el VPS: `still` 9,6-16,7 s, `grab_frame` (3 cuadros) 5,6 s, preview 126 s, exportación reels-1080 144,5 s,
  render final 88,3 s (no reusó ningún trozo de la exportación previa: 0 de 16, ver 4.5).
- Corregido: `set_edl` descartaba `gap_before`, `audio_offset`, `gain_db` y `mute_audio` (reescribir el corte borraba
  huecos y ajustes de voz); `job_status` acepta `wait: true` como las demás herramientas; `retry_project` sobre un
  proyecto listo se niega (antes relanzaba el análisis y cancelaba el corte / la transcripción en curso).
  Pruebas: servidor 271 (+3).

## 4. Pendiente

### 4.1 Límites y cuotas (hoy)
| Qué | Hoy |
|---|---|
| Subida desde el editor | sin límite total; partes de 8 MB (el servidor acepta hasta 64 MB por parte); se reanuda |
| `add_asset` por MCP (base64) | 40 MB |
| `add_asset` por URL | 500 MB, 60 s, 5 redirecciones, solo imagen / video / audio |
| `add_asset` archivo del servidor | 500 MB, solo carpetas del editor |
| Petición de datos (plan, cortes...) | 50 MB |
| Transcripción guardada | 200.000 palabras, 200 caracteres por palabra |
| Trabajos a la vez (todo el servidor) | análisis 1, corte 1, render + exportación 1 (fila compartida), cuadros exactos 2 |
| Proyectos por conexión de IA | sin tope; todos los del dueño o solo los asignados |

**Falta agregar (antes de clientes externos):**
- Tope de resolución y fps de exportación (hoy cualquiera).
- Espacio en disco por usuario / proyecto.
- Minutos de render y de transcripción por usuario.
- Trabajos simultáneos por usuario (hoy un render de una persona hace esperar a todos).
- Tamaño máximo de subida por plan / usuario.

### 4.2 Seguridad - hacer ya (de MULTITENANT.md)
1. `GET /api/projects/:id/preview/file?path=` puede servir cualquier archivo del disco: limitar a la carpeta del
   proyecto + librería, sobre la ruta real.
2. Un solo resolvedor de referencias de medios (`@t`, `assets/<nombre>`, ids de librería) usado por validación,
   preview, assets, música y motor; los planes guardan referencias, no rutas absolutas.
3. Identidad del que llama en toda la capa de servicios (`projects.resolve(id, principal)`), dueño en trabajos,
   papelera y subidas.
4. Autenticación: token obligatorio fuera de localhost; cookie + URLs firmadas en vez de `?token=`. Revisión de
   Origin en `/api`, `/media`, `/mcp` y el WebSocket: hecha y opcional (`REEL_ALLOWED_ORIGINS`, activa detrás de
   Traefik); falta activarla por defecto también en local sin romper el proxy de Vite.
5. No devolver rutas absolutas del servidor en ninguna respuesta.
6. Eventos por proyecto abierto (hoy cada evento va a todos los sockets con el documento entero).
7. Vistas previas de efectos desde un clip de muestra incluido, no desde el corte de un usuario.
8. Entorno limpio (lista permitida) para el motor y ffmpeg, sin heredar todo `process.env`.

Hecho del MCP (2026-10-28): `open_project`, `add_asset`, `delete_project`, `list_projects`, `list_trash`,
`restore_project`, `job_status`, `cancel_job`, `set_plan` / medios ya limitados al proyecto.

### 4.3 Multi-tenant (antes del primer cliente / después)
- Cuentas, usuarios, roles, dueños de proyectos (Postgres).
- Almacenamiento por cliente (disco local -> almacenamiento de objetos), URLs firmadas, CDN.
- Auth: sesiones / OAuth; tokens de API y MCP por cliente y por proyecto, guardados con hash; MCP por OAuth 2.1 + PKCE.
- Cola de trabajos + pool de workers (GPU), prioridades, justicia entre clientes, cancelación, recuperación ante caídas.
- Observabilidad y facturación (minutos de render, transcripción, almacenamiento).

### 4.4 Rendimiento a escala (medido)
- Listar proyectos recorre todo el disco: 300 proyectos = 9,1-9,6 s en frío, 1,9-2,6 s en caliente -> índice.
- Cada guardado: 5 escrituras con fsync (26 ms c/u) + índice de historial que crece sin fin -> 0,35-1,6 s por guardado.
- Cada trabajo del motor arranca 2 procesos Python: ~1 s + 3,6-5,7 s de imports antes de trabajar -> motor residente
  (worker caliente).
- Filas de trabajos globales con 1 lugar -> por usuario / pool.

### 4.5 Editor - conocido y pendiente
- **ANOTADO 2026-10-31 (para corregir uno por uno; se marca aquí cuando quede hecho):**
  1. ~~Reproductor: la primera vez que aparece un video encima tarda en verse.~~ Medido: con la copia liviana del B-roll
     ya hecha (el servidor la arma de fondo al agregarlo), saltar al medio del clip en un navegador sin caché muestra el
     video en recuadro, el texto y el sticker a los 0,5 s. Solo un B-roll recién agregado, antes de su copia, tarda lo
     que tarda el original en bajar. Queda: avisar en el reproductor "preparando el video" mientras tanto.
  2. ~~Reproductor: un cuadro negro al pasar a la copia en memoria.~~ No se repitió después del arreglo de las capas
     (prueba con caché vacía: 0 cuadros negros); solo la primera carga del editor muestra negro hasta el primer cuadro.
  3. Guardar después de arrastrar en el reproductor tarda (se ve "Saving..." 2-3 s en esta PC con carga): medir en el
     VPS y acortar.
  4. Ojos: ~~avisar cuando un gráfico ya puesto tapa la cara, el pecho o las manos~~ hecho: `check_cover` (MCP, CLI,
     chat; el motor dibuja cuadros del video terminado y registra dónde dibujó cada clip delante de la persona). En
     laura_02: un texto sobre la cara a los 11,5-13 s sale "cubre 32 % de la cara a 12,27 y 12,70 s"; 6 momentos en
     15,8 s. Falta: anclar stickers y etiquetas a una mano; golpes de sonido o efectos en los gestos.
  5. Ojos: un objeto sostenido (el laptop) cuenta como espacio libre; se resuelve con el recorte de objetos (agente de
     objetos y profundidad).
  6. Ojos: la vista de la IA y `find_space` no conocen todavía los movimientos de los gráficos ni las pantallas
     divididas (split / push mueven a la persona a un panel): medir y aplicar ese movimiento también.
  7. Pruebas que fallaban solo en Windows: ~~`attack.test.ts`~~ (Modo de desarrollador activado con el permiso del
     dueño: los enlaces simbólicos se crean; en otra PC sin él, el enlace de archivo se salta con su razón; 41/41),
     ~~`previewclips.test.ts`~~ (la carpeta temporal con nombre corto `JONATH~1` y barras distintas; 4/4),
     ~~`test_textlayout` sin `fribidi`~~ (`setup_env.py` baja FriBiDi de conda-forge con sha256 fijo y el motor lo
     precarga: el formado de árabe, hebreo, índico y tailandés funciona en Windows; 10/10; `doctor` dice ok),
     ~~`test_reference` imagen~~ (ruta de fuente con `C:` en drawtext). Queda: escenas con Chrome que se pasan de tiempo
     con la PC cargada.
  8. La prueba del despliegue no escucha el sonido (incidente del 2026-10-31): que mida el nivel al reproducir.
  9. Proyecto de Dayan, versión d: tiene el look "creator"; lo decide el dueño (está en Media > Grade).
  10. Escuchar y vetar los sonidos nuevos del banco (muestrario en Videos) y lo que entregue el ingeniero de sonido.
  11. **Carga del proyecto (pedido del dueño, 2026-10-31):** al entrar se ve todo cargando por separado y de a
      poquito; entrar y salir vuelve a cargar todo. Quiere: una sola pantalla de carga que diga qué falta, y entrar con
      todo ya aplicado lo más rápido posible; volver a entrar sin esperar. Revisar también el trabajo que se repite de
      fondo, y que el servidor aguante a muchas personas a la vez (medir: tiempo hasta el cuadro completo, pedidos y
      bytes por apertura, trabajos del motor que se lanzan solos, CPU del servidor con varias pestañas).
  14. **Chroma key falla al probarlo (dueño, 2026-10-31):** reproducir con su footage y corregir (preguntar el caso:
      qué video, qué parámetros, qué se ve mal). En el video promocional se muestra el resultado del motor sobre una
      placa verde armada con el recorte de la persona.
  15. Cuerpo cuando el corte no coincide con la versión abierta (la versión a de Dayan dura 87 s y el corte 130 s): el
      reproductor muestra el original por piezas; la vista de la IA ya lee el cuerpo de ese video en ese segundo
      (`base`), pero las herramientas del servidor (`find_space`, `body_at`, `check_cover`...) todavía leen el corte en el
      segundo de la edición: pasar el tiempo por la EDL de la versión.
  16. ~~Video sin voz (promo solo con música): la música se nivelaba 9 LU bajo una voz que no existe (el silencio mide
      -70 LUFS) y quedaba unos 60 dB abajo, muda en la exportación y en el editor; `check_sound` daba `music_level` n.a.,
      11 huecos y -11,9 LUFS.~~ Hecho: `master.music_gain_db` (export y mezcla en vivo) pone la música a -16 LUFS antes
      del master cuando la voz mide -50 LUFS o menos; la prueba `MusicWithoutVoiceTest` lo cubre.
  17. Video subido sin pista de audio: `mix_audio` devuelve nada si el archivo no trae audio, así que la exportación
      sale muda aunque tenga música y efectos. Arreglo pendiente: generar una pista silenciosa al cortar. Mientras tanto,
      subir con una pista silenciosa (lo hecho con el promo).
  18. Master con solo música (sin voz): con `loudness: -10` la exportación del comercial salió a -11,3 LUFS (pico
      -1,7 dBTP); `check_sound` lo marca crítico. Revisar por qué el master no llega al objetivo cuando no hay voz.
  13. Chroma key: (a) en pausa, con `person` distinto de `off`, el cuadro en vivo puede diferir del motor (MAD 4,0 en un
      cuadro de 3 sin placa) porque el recorte de la persona del reproductor y el del motor no son iguales: igualarlos o
      marcarlo aproximado; (b) probar con footage real de pantalla verde y con el modelo ormbg; (c) llave sobre un clip de
      una fila de Video (hoy solo el video principal); (d) `analyze_key` en el chat del editor.
  12. `check_cover` (qué gráfico tapa la cara / pecho / manos): la primera vez en un video tarda (2 min 8 s en esta PC
      cargada, por preparar el recorte de la persona); después 15,8 s para 6 momentos. Medir en el VPS y acortar.
- **PRIORIDAD - Tiempos (2026-10-29, pedido del usuario):**
  - **Volver a entrar al proyecto - mejorado (2026-10-29, rama `editor-load-cache`, ver 2):** volver al mismo proyecto
    (antes de 90 s) no descarga nada y muestra el cuadro completo en ~0,5-0,6 s (antes 1,2-1,5 s y 4,85 MB); recargar
    la página baja 0,01 MB (antes 5,15 MB). Falta: (1) pasados 90 s, o tras abrir otro proyecto, el reproductor se arma
    de nuevo (sin descargas, ~1,6 s sin GPU); (2) la interfaz del editor se vuelve a montar en cada entrada (~0,4-1 s);
    (3) una recarga vuelve a decodificar el stem de sonido (~2,4 s, no bloquea la imagen); (4) a 20 Mbps una recarga
    baja otra vez los rangos del corte que el navegador no guardó (2,75 MB): para videos largos, copia del corte en la
    Cache API como la de los B-roll.
  - **Exportación lenta - mejorada (2026-10-29, rama `export-speed`, ver 2):** antes `laura_02` versión B (30 s) =
    8 min 21 s en la laptop y la clase Dia_01 (5:29) = 7 min 13 s. Medido por etapa en una PC Linux de 8 hilos
    (versión C, 30 s): primera exportación 405-574 s -> 201-215 s, repetirla 135 s -> 0,8 s, después de cambiar un texto
    132 s -> 45-65 s (sin doble compresión, segmentos guardados, mezcla en paralelo, B-roll sin búsquedas por cuadro).
    Falta: medir en el VPS y en Windows; lo que queda es efectos en Python (~250 ms por cuadro) + x264 slow (~470 ms):
    con GPU, NVENC y matting en GPU. Decidir si el preset x264 pasa de `slow` a `medium` (la mitad de la compresión,
    cambia tamaño / calidad). Un video nuevo paga el matting en CPU la primera vez (16 s = 374 s aquí).
  - **Tiempo de aparición de efectos** en el reproductor. Al volver a entrar ya no se rehacen (ver 2, rama
    `editor-load-cache`) y las miniaturas de Styles ya no compiten con el cuadro; falta medir la primera aparición de
    cada efecto (raster de textos, fuentes) en una apertura en frío.
- **Textos que no crecen (reportado por el usuario, 2026-10-29, en curso en la rama `any-script`):** el tamaño se
  guarda como fracción del ancho (0,095) y el inspector lo muestra así, con topes bajos (texto 0,3, subtítulos 0,14); y
  el motor encoge la letra en silencio hasta que la línea más larga quepa en el 86 % del ancho, así que subir el tamaño
  muchas veces no cambia nada. Arreglo: editar en píxeles enteros a 1080 de ancho, topes más altos y `fit: wrap` (partir
  en más líneas para mantener el tamaño) en los textos nuevos.
- Transcripción más rápida y mejor: investigar opciones (servicios en la nube rápidos, modelos más nuevos, GPU en
  el servidor) antes de decidir. Se hace después de que todo funcione en el VPS.
- Miniaturas de los clips de apoyo en la línea de tiempo con la misma copia liviana del reproductor.
- Un recorte del corte (compartido por las versiones) mueve los clips solo de la versión que lo hizo; las otras
  versiones quedan con tiempos del corte anterior.
- **Etiquetas de texto con `pos=custom`**: `x` es el centro y el texto largo se sale del cuadro; el lower third
  recorta títulos largos. Ajustar al ancho real del texto.
- Transcripción: el modo rápido omite algunas muletillas ("o sea", "eso"); 95-96 % de las palabras con tiempo dentro
  de 0,2 s. Decidir: rápido (actual) o cuidadoso (CPU, ~2x más lento).
- Copia reproducible que empiece a reproducirse mientras se escribe (aún no).
- Mientras se reproduce el video original (antes de que esté el corte), el audio es el original sin procesar.
- Sonido en el reproductor: mientras el corte se rearma (piezas editadas) la voz usa la ganancia media, no la curva;
  el stem nuevo tarda 5-8 s en videos de 30-45 s (el limitador del master es lo más lento): para videos largos
  conviene rehacer solo los trozos tocados. A 2x la música va 6-11 ms detrás de la imagen.
- Orbit: verificar en el reproductor real (en el compositor coincide con la exportación).
- `text anim=glitch`: los primeros 0,45 s se desplazan ~20 px vs la exportación.
- `grain`: usa otro generador aleatorio que el motor (MAD 20,5).
- Efectos que fijan algo en su primer cuadro (match-cut, pause-point): el motor los fija en el cuadro donde empieza
  cada trozo de exportación -> pueden no coincidir con una exportación continua (decisión del motor pendiente).
- Reframe: es uno para todo el video (no por pieza); bg-replace aún no lo sigue.
- Rotación solo en sticker, reject-stamp y clips de medio (`angle`).
- Subtítulos: solo `accent` admite transparencia; flash, film-burn, messages y comment-box sin parámetros de color.
- Dos archivos con el mismo nombre importados por ruta del servidor comparten carpeta.
- Una pestaña abierta en un proyecto borrado en otra pestaña no avisa.
- Conversión HDR -> SDR: verificar con un video HDR real de iPhone.
- speed-ramp lento; el texto detrás de la persona puede atrasarse unos cuadros.
- warp-zoom usa un matte de zoom simple.
- Prueba de servidor `uploads.test.ts` (socket real) falla a veces con la máquina muy cargada; con la máquina cargada
  también fallaron `parts` y `scene-templates-lint` (pasan solas).
- **Prueba del despliegue que escuche** (incidente del 2026-10-31): reproducir unos segundos y fallar si la salida del
  reproductor queda en silencio.
- **Chat (2026-10-31):** probar en el VPS una edición completa real con `gemini-4-argon` y una importación con yt-dlp;
  detectar saltos de encuadre dentro de una toma en `analyze_video`; palabras grandes detrás de la cabeza que pierden
  letras en primeros planos; precio del modelo se duplica el 2026-12-01 (edición completa ~USD 0,33). La línea
  `REEL_AI_MAX_STEPS=20` del `.env` del VPS sobra (el código ya usa 20).

### 4.6 Producto - próximos
- Flujo faceless / voz en off (skill + plantillas + pipeline).
- Transcripción en la nube opcional para máquinas débiles.
- Video promocional: escena nueva "todos los efectos en vivo" + mover con el mouse; versión 60 fps; real export
  progress en la UI.
- Página de aterrizaje (landing) - más adelante.

### 4.7 Investigación 2026-10-31: ojos para la IA, chroma, objetos, profundidad, sonidos (detalle en RESEARCH.md 9)
Hoy la IA solo sabe dónde está la cara (YuNet) y la silueta de la persona (recorte). No sabe dónde están el cuerpo ni
las manos, ni hay chroma key, recorte de objetos ni profundidad. En orden:
1. **Ojos (lo más importante):** puntos del cuerpo (33) y de las manos (21 por mano) con MediaPipe (Apache-2.0 según
   su ficha; `mediapipe` ya está instalado). De ahí sale un mapa por toma con cabeza, cara, pecho, manos y los
   rectángulos libres. Herramientas nuevas: `find_space` (dónde cabe un gráfico de cierto tamaño), `body_at` y
   `see_frame` con el esqueleto y las zonas dibujadas, para que el modelo las vea. `analyze_video` suma los gestos:
   señalar y hacia dónde, mano abierta, mano arriba, sostener algo. El revisor del chat avisa si algo tapa la cara, el
   pecho o las manos, y en el reproductor se puede activar la vista del esqueleto. RTMPose/RTMW (mejor para dedos)
   espera hasta revisar la licencia de sus pesos; YOLO (AGPL) y Sapiens (no comercial) no.
2. **Chroma key propio** (hecho: ver "Chroma key propio: pantalla verde / azul" arriba): escoge el color de la pantalla solo, usa una placa limpia para luz despareja, quita el
   reflejo verde, afina los bordes con lo que ya tenemos y usa el recorte de la persona para tapar huecos (camisa
   verde). En vivo con el mismo cálculo que la exportación. CorridorKey no entra: su licencia es casi no comercial y
   prohíbe cobrar por usarlo.
3. **Objetos y profundidad:** SAM 2.1 (Apache-2.0) para recortar y seguir cualquier objeto (producto, texto detrás
   de un objeto, stickers recortados). Video Depth Anything **Small** (Apache-2.0; los modelos grandes no son
   comerciales) para textos ordenados por profundidad, cambios de foco y paralaje en fotos.
4. **Edición y audio:** Silero VAD (silencios más exactos), TransNetV2 (cortes con disolvencias en referencias),
   Demucs (separar voz y música), RIFE (cámara lenta fluida), cortes por falta de movimiento y exportar a
   Premiere/Resolve (idea de auto-editor, dominio público), LaMa (quitar objetos del video propio, nunca marcas de
   agua).
5. **Sonidos:** paquetes CC0 de Kenney (revisar cada uno); Sonniss y Freesound mezclado no entran al producto.
6. **MCP para modelos baratos:** listar primero un grupo base de herramientas y describir las demás a pedido.
- Fuentes: ya está todo Google Fonts. Faltan combinaciones por estilo y animar el grosor de las fuentes variables.

# Reel Studio - Roadmap

Lo que está hecho, lo que está en curso y todo lo que falta. Se actualiza con cada entrega.
El detalle técnico de seguridad y multi-tenant está en [MULTITENANT.md](MULTITENANT.md); el contrato de datos en
[CONTRACT.md](CONTRACT.md); cómo la IA controla el editor en [AI.md](AI.md).

Última actualización: 2026-10-29 (Docker; cortes y recortes como Premiere; versiones por persona; VPS del equipo).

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
- Marca propia, sin emojis (íconos dibujados), sin créditos de IA en código, commits, UI ni documentos.

---

## 2. Hecho (2026-10-28)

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

### Otros
- Video promocional del editor: `videos/reel-studio_promo_FINAL.mp4` (1080x1920, 39,9 s, -10,0 LUFS, -1,1 dBTP).

---

## 3. En curso / pausado (2026-10-28 noche)

Hecho hoy además de lo de arriba (ya en el editor): varias filas por tipo (V2/V3, A2, Overlay 2...), varios videos por
proyecto (soltar y usar en 0,35 s; sincronizar por audio en <1 s con <2 ms de error; diseños esquina / dividido /
lado a lado), editor tipo Premiere (V, C, A, B, N, Y, H, Z; Ctrl+K, Q/W, Shift+Supr; selección múltiple y rectángulo;
herramientas de recorte para la IA). Pruebas: editor 261, servidor 226, motor 135.

| Tema | Estado |
|---|---|
| Encuadre en efectos que empujan / dividen el video (refs push, split-headline, broll-split, split-screen, media dividido) | Hecho (rama `push-framing`, ver 2). |
| Música y efectos de sonido en el reproductor | Hecho (rama `live-audio`, ver sección 2 "Sonido en el reproductor"). |
| Video de Dayan (IMG_9749) | B y C (agente): rechazadas, "horribles", sin pulir. Prueba de los 3 chasquidos (28,38 / 29,74 / 31,32 s): no la pasó. Versión D (edición propia) en curso con estas correcciones pendientes: gancho "CONSTRUYENDO / SOLUCIONES" detrás de la cabeza y la última línea amarilla al frente abajo; usar el promocional en otras partes, no en los chasquidos; quitar "contenido en volumen"; chasquidos mucho más limpios (estilo reels en tendencia); el cambio de fondo deja recortes en la mano. |

---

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
- **PRIORIDAD - Tiempos (2026-10-29, pedido del usuario):**
  - **Recarga al entrar y salir del editor:** al volver a la página de inicio y abrir otra vez el proyecto, se
    descarga y prepara todo de nuevo (video, matte, fuentes, miniaturas, sonido). Es un bug real de rendimiento:
    mantener en caché del navegador (memoria + IndexedDB / Cache API) lo ya cargado y reutilizarlo.
  - **Exportación lenta:** para un video de unos segundos pasa por varias etapas y tarda demasiado. Medido:
    `laura_02` versión B (30 s) = 8 min 21 s en la laptop (con otros procesos); la clase Dia_01 (5:29) = 7 min 13 s.
    Medir cada etapa (corte, voz, matte/tracking, efectos, codificación, mezcla) y quitar o cachear lo que se repite.
  - **Tiempo de aparición de efectos** en el reproductor.
  - **Los clips de apoyo (B-roll, cutaway, media clips) tardan mucho en verse** en el reproductor, local y en el
    VPS, como si se re-importaran cada vez: medir qué se descarga o procesa (archivo completo vs rangos, cuadros
    extraídos en el servidor, proxies), preparar una copia liviana y miniaturas una sola vez y mostrarlos al instante.
  - **TODO se vuelve a cargar cada vez que se entra al proyecto** (en general, no solo un tipo de cosa): video,
    clips de apoyo, audios, textos, labels, subtítulos, transcripción, miniaturas, sonido, matte. Aunque ya estaba
    todo listo, se vuelve a preparar y tarda en aparecer. Guardar y reutilizar todo lo ya cargado para que el
    proyecto abra al instante como quedó.
- **Panel Media = todo lo que hay en el proyecto (pedido del usuario):** hoy, en proyectos como `laura_02`, muestra
  solo la info del video principal; los archivos que usan los clips desde fuera de la carpeta del proyecto (p. ej. el
  video de BidFlow en Documents) ni siquiera aparecen. Debe ser un "bin" de proyecto como el de Premiere.
  Debe mostrar todo lo que se usa en la edición: clips de video y de apoyo, audios, imágenes, textos/labels,
  subtítulos y efectos colocados, agrupados y con miniatura, para encontrarlos, reutilizarlos y saltar a ellos.
- **Regla al leer los pedidos del usuario:** cuando nombra un ejemplo (subtítulos, un clip, un label) habla en
  general; el arreglo debe cubrir todos los elementos del mismo tipo de problema.
  - **Transcripción más rápida y mejor:** investigar opciones (servicios en la nube rápidos, modelos más nuevos,
    GPU en el servidor) antes de decidir. Se hace después de que todo funcione en el VPS.
- **Pestaña Media difícil de encontrar (2026-10-29):** con el panel angosto los nombres de las pestañas se ocultan
  y el usuario no encontró dónde están los assets / videos del proyecto. Mostrar nombres o un acceso visible
  ("Media" / "Agregar video") y que la fila V2 se vea sin bajar el scroll.
- **Corregido (2026-10-29):** el corte reordenaba las piezas por tiempo de origen e ignoraba el orden del editor
  (mover una pieza no llegaba a la exportación). Ahora respeta el orden de `edl.json`.
- **Subtítulos puestos por plan sin `words`** no dibujan nada en la exportación; solo `edit_clips` los completa.
  Hacer que el motor use las palabras del proyecto siempre.
- **Etiquetas de texto con `pos=custom`**: `x` es el centro y el texto largo se sale del cuadro; el lower third
  recorta títulos largos. Ajustar al ancho real del texto.
- **Corregido (2026-10-29): versión activa compartida.** Antes abrir el editor con `?version=a` cambiaba la versión
  activa para todos y las ediciones por API/MCP caían en otra versión (IMG_9749: 3 guardados de la D en la A). Ahora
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
  Pendiente: un recorte del corte (compartido) mueve los clips solo de la versión que lo hizo; las otras versiones
  quedan con tiempos del corte anterior.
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
- Rotación solo en sticker y reject-stamp.
- Subtítulos: solo `accent` admite transparencia; flash, film-burn, messages y comment-box sin parámetros de color.
- Dos archivos con el mismo nombre importados por ruta del servidor comparten carpeta.
- Una pestaña abierta en un proyecto borrado en otra pestaña no avisa.
- Conversión HDR -> SDR: verificar con un video HDR real de iPhone.
- speed-ramp lento; el texto detrás de la persona puede atrasarse unos cuadros.
- warp-zoom usa un matte de zoom simple.
- Prueba de servidor `uploads.test.ts` (socket real) falla a veces con la máquina muy cargada.

### 4.6 Producto - próximos
- Flujo faceless / voz en off (skill + plantillas + pipeline).
- Transcripción en la nube opcional para máquinas débiles.
- Video promocional: escena nueva "todos los efectos en vivo" + mover con el mouse; versión 60 fps; real export
  progress en la UI.
- Página de aterrizaje (landing) - más adelante.
# Reel Studio - Roadmap

Lo que está hecho, lo que está en curso y todo lo que falta. Se actualiza con cada entrega.
El detalle técnico de seguridad y multi-tenant está en [MULTITENANT.md](MULTITENANT.md); el contrato de datos en
[CONTRACT.md](CONTRACT.md); cómo la IA controla el editor en [AI.md](AI.md).

Última actualización: 2026-10-29 (Docker; cortes y recortes como Premiere; versiones por persona; VPS del equipo; clips de apoyo al instante).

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
- Marca propia, sin emojis (íconos dibujados), sin créditos de IA en código, commits, UI ni documentos.

---

## 2. Hecho (2026-10-28)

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

### Otros
- Video promocional del editor: `videos/reel-studio_promo_FINAL.mp4` (1080x1920, 39,9 s, -10,0 LUFS, -1,1 dBTP).

---

## 3. En curso / pausado (2026-10-28 noche)

Hecho hoy además de lo de arriba (ya en el editor): varias filas por tipo (V2/V3, A2, Overlay 2...), varios videos por
proyecto (soltar y usar en 0,35 s; sincronizar por audio en <1 s con <2 ms de error; diseños esquina / dividido /
lado a lado), editor tipo Premiere (V, C, A, B, N, Y, H, Z; Ctrl+K, Q/W, Shift+Supr; selección múltiple y rectángulo;
herramientas de recorte para la IA). Pruebas: editor 261, servidor 226, motor 135.

| Tema | Estado |
|---|---|
| Encuadre en efectos que empujan / dividen el video (refs push, split-headline, broll-split, split-screen, media dividido) | Hecho (rama `push-framing`, ver 2). |
| Música y efectos de sonido en el reproductor | Hecho (rama `live-audio`, ver sección 2 "Sonido en el reproductor"). |
| Video de Dayan (IMG_9749) | B y C (agente): rechazadas, "horribles", sin pulir. Prueba de los 3 chasquidos (28,38 / 29,74 / 31,32 s): no la pasó. Versión D (edición propia) en curso con estas correcciones pendientes: gancho "CONSTRUYENDO / SOLUCIONES" detrás de la cabeza y la última línea amarilla al frente abajo; usar el promocional en otras partes, no en los chasquidos; quitar "contenido en volumen"; chasquidos mucho más limpios (estilo reels en tendencia); el cambio de fondo deja recortes en la mano. |

---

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
- **PRIORIDAD - Tiempos (2026-10-29, pedido del usuario):**
  - **Recarga al entrar y salir del editor:** al volver a la página de inicio y abrir otra vez el proyecto, se
    descarga y prepara todo de nuevo (video, matte, fuentes, miniaturas, sonido). Es un bug real de rendimiento:
    mantener en caché del navegador (memoria + IndexedDB / Cache API) lo ya cargado y reutilizarlo.
  - **Exportación lenta:** para un video de unos segundos pasa por varias etapas y tarda demasiado. Medido:
    `laura_02` versión B (30 s) = 8 min 21 s en la laptop (con otros procesos); la clase Dia_01 (5:29) = 7 min 13 s.
    Medir cada etapa (corte, voz, matte/tracking, efectos, codificación, mezcla) y quitar o cachear lo que se repite.
  - **Tiempo de aparición de efectos** en el reproductor.
  - **Corregido (2026-10-29, rama `broll-speed`, ver 2):** los clips de apoyo (B-roll, cutaway, media clips) no se
    veían o tardaban minutos en el reproductor, local y en el VPS. Ahora aparecen al llegar el cabezal (0-19 ms) y al
    volver a entrar no se descarga nada. Falta: miniaturas de esos clips en la línea de tiempo con la misma copia.
  - **TODO se vuelve a cargar cada vez que se entra al proyecto** (en general, no solo un tipo de cosa): video,
    clips de apoyo, audios, textos, labels, subtítulos, transcripción, miniaturas, sonido, matte. Aunque ya estaba
    todo listo, se vuelve a preparar y tarda en aparecer. Guardar y reutilizar todo lo ya cargado para que el
    proyecto abra al instante como quedó.
- **Panel Media = todo lo que hay en el proyecto (pedido del usuario):** hoy, en proyectos como `laura_02`, muestra
  solo la info del video principal; los archivos que usan los clips desde fuera de la carpeta del proyecto (p. ej. el
  video de BidFlow en Documents) ni siquiera aparecen. Debe ser un "bin" de proyecto como el de Premiere.
  Debe mostrar todo lo que se usa en la edición: clips de video y de apoyo, audios, imágenes, textos/labels,
  subtítulos y efectos colocados, agrupados y con miniatura, para encontrarlos, reutilizarlos y saltar a ellos.
- **Regla al leer los pedidos del usuario:** cuando nombra un ejemplo (subtítulos, un clip, un label) habla en
  general; el arreglo debe cubrir todos los elementos del mismo tipo de problema.
  - **Transcripción más rápida y mejor:** investigar opciones (servicios en la nube rápidos, modelos más nuevos,
    GPU en el servidor) antes de decidir. Se hace después de que todo funcione en el VPS.
- **Pestaña Media difícil de encontrar (2026-10-29):** con el panel angosto los nombres de las pestañas se ocultan
  y el usuario no encontró dónde están los assets / videos del proyecto. Mostrar nombres o un acceso visible
  ("Media" / "Agregar video") y que la fila V2 se vea sin bajar el scroll.
- **Corregido (2026-10-29):** el corte reordenaba las piezas por tiempo de origen e ignoraba el orden del editor
  (mover una pieza no llegaba a la exportación). Ahora respeta el orden de `edl.json`.
- **Subtítulos puestos por plan sin `words`** no dibujan nada en la exportación; solo `edit_clips` los completa.
  Hacer que el motor use las palabras del proyecto siempre.
- **Etiquetas de texto con `pos=custom`**: `x` es el centro y el texto largo se sale del cuadro; el lower third
  recorta títulos largos. Ajustar al ancho real del texto.
- **Corregido (2026-10-29): versión activa compartida.** Antes abrir el editor con `?version=a` cambiaba la versión
  activa para todos y las ediciones por API/MCP caían en otra versión (IMG_9749: 3 guardados de la D en la A). Ahora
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
  Pendiente: un recorte del corte (compartido) mueve los clips solo de la versión que lo hizo; las otras versiones
  quedan con tiempos del corte anterior.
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
- Rotación solo en sticker y reject-stamp.
- Subtítulos: solo `accent` admite transparencia; flash, film-burn, messages y comment-box sin parámetros de color.
- Dos archivos con el mismo nombre importados por ruta del servidor comparten carpeta.
- Una pestaña abierta en un proyecto borrado en otra pestaña no avisa.
- Conversión HDR -> SDR: verificar con un video HDR real de iPhone.
- speed-ramp lento; el texto detrás de la persona puede atrasarse unos cuadros.
- warp-zoom usa un matte de zoom simple.
- Prueba de servidor `uploads.test.ts` (socket real) falla a veces con la máquina muy cargada.

### 4.6 Producto - próximos
- Flujo faceless / voz en off (skill + plantillas + pipeline).
- Transcripción en la nube opcional para máquinas débiles.
- Video promocional: escena nueva "todos los efectos en vivo" + mover con el mouse; versión 60 fps; real export
  progress en la UI.
- Página de aterrizaje (landing) - más adelante.

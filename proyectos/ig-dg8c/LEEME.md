# Réplica del formato «editor en vivo» (enlace de Instagram)

**Referencia:** `ref/original.mp4` (1080×1920, 15,6 s, 30 fps), bajada del enlace. Metadatos en `ref/original.info.json` y transcripción por palabra en `ref/palabras.json`. `ref/` no va al repo.

## Qué es el formato
El video completo es una **ventana de editor** que muestra cómo la IA editó una toma cruda:
- **Gancho:** el comentario de un seguidor arriba («Claude can't edit videos.»).
- **PROGRAM** (AFTER): el video editado.
  - Una cámara 3D vuela entre 9 «estaciones», con desenfoque de movimiento.
  - En cada estación, la palabra clave grande en azul rebota entera detrás de la persona; las palabras de enlace salen chicas y blancas.
- **CLAUDE CODE:**
  - el pedido («Edit my raw clip with my skill.»);
  - la biblioteca de skills;
  - el código, con la línea viva que avanza;
  - el render (frame N / 468) y la CPU.
- **SOURCE** (BEFORE): la toma cruda en blanco y negro.
- **Línea de tiempo:** pistas de subtítulos, palabras grandes, efectos, paralaje, video, voz, efectos de sonido y música, con el cabezal sincronizado.
- **Fondo:** cortina oscura y pétalos que suben.

## Medidas
**Cortes de estación (s):** 0 · 1,45 · 2,55 · 4,85 · 6,05 · 7,05 · 8,0 · 9,5 · 13,05.

**Vuelos:**
| Corte (s) | Vuelo |
|---|---|
| 0 | Llegada 3D inclinada |
| 1,45 | Látigo a la izquierda |
| 2,55 | Hacia abajo |
| 4,85 | Izquierda |
| 6,05 | Zoom a través |
| 7,05 | Izquierda |
| 8,0 | Empuje |
| 9,5 | Izquierda |
| 13,05 | Zoom |

**Palabras grandes:** al tiempo exacto de la palabra hablada (whisper). Son Claude, Pro, Instead/Days, Generic, Claude, Editor, Clip, Motion, Sound, Music y Skill.

**Posiciones** (sobre 1080×1920):
- comentario en (369, 151);
- ventana en (40, 290), de 1000×1438;
- monitor de programa en (86, 399), de 910×511;
- Claude Code en (50, 934);
- Source en (700, 934);
- línea de tiempo en (50, 1414), con el segundo 0 en x 178 y 53,4 px por segundo.

## Archivos
- `reel.html`: todo en código (HTML + GSAP), incluidas las 9 estaciones, los billetes, las luces del concierto y el carrusel de reels. La persona es una silueta guía.
- `reel_final.html`: igual, sin las guías. Se genera así:
  ```
  sed 's/<html lang="en">/<html lang="en" class="final">/' reel.html > reel_final.html
  ```
- `sonido.json`: efectos del banco propio. La música es `kit/sonidos/musica/buen_pulso` (propia) desde 10,8 s, a −24 dB.
- **Salida:**
  - `salida/editor_en_vivo_v1.mp4`: sin guías;
  - `salida/editor_en_vivo_guia_v1.mp4`: con las siluetas;
  - `salida/comparativa_v1.mp4`: al lado del original.
- `versiones/v1_replica/`: congelada.

## Para usarlo con tu toma
- **Persona recortada:** en cada estación del PROGRAM va recortada sobre el fondo, delante de la palabra grande. Se recorta con reel-studio y se pone en el hueco `.persona` de cada estación.
- **SOURCE:** va la misma toma en blanco y negro.
- **Textos que cambian con cada toma:** el comentario, la marca de la app («claude studio» en `.cab .marca`), el pedido y las tarjetas de skills.

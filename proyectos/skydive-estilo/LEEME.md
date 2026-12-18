# Réplica del reel Freefall

Es una copia exacta del reel de referencia (`ref/original.mp4`, 28,4 s). Tiene los mismos tiempos, textos, colores e íconos, y la mascota cambia de accesorio en cada escena. Todo está hecho en HTML. La persona no aparece: en su lugar queda el hueco listo.

## Archivos
- `reel.html`: la réplica con guías grises que marcan dónde va la toma.
- `reel_final.html`: la misma réplica sin las guías. Es la base para poner la toma. Se genera desde `reel.html` con `sed 's/<html lang="en">/<html lang="en" class="final">/'`.
- `salida/storyboard.jpg`: el storyboard con el guion del original y su versión en español.
- `logos/`: logos oficiales de OpenAI, Claude, Gemini y GitHub, sacados de Simple Icons (licencia CC0).
- `ref/`: el original, su transcripción y los cuadros que se usaron para medir. **No va al repo.**

## Dónde va la persona (1080×1920)
| Tramo | Plano |
|---|---|
| 0–6,97, 13,33–17,9 y 21,3–25,23 s | Recuadro (al empezar cada tramo crece desde su esquina inferior izquierda en 0,42 s; la toma debe seguir ese mismo movimiento) en x 109, y 1305, de 862 px de ancho, con radio de 44 y borde de 5 px `#2b2b2b`. La toma va dentro del recuadro. Encima va el recorte sin fondo (`kit/estilos/collage-fotos/recortar.py --persona`), para que la cabeza salga por arriba del marco. |
| 6,97–9,47 y 25,23–28,4 s | Pantalla completa. «Comment / OPEN» queda por encima. |
| 9,47–13,33 y 17,9–21,3 s | No sale la persona; se sigue oyendo su voz. |

## Cómo grabar
- Vertical, a la altura de los ojos, con pared lisa y clara detrás.
- Plano medio con la cabeza arriba del centro.
- El guion se dice de corrido, en una sola toma.
- Los subtítulos de muestra son las palabras del original. Se cambian por las de la toma, palabra por palabra, con `transcribir.py`.

## Video

`salida/reel_freefall.mp4`: 1080×1920, 28,4 s, con el hueco vacío y los efectos de sonido (`sonido.json` → `salida/sfx_reel.wav`, banco propio). Cortes, entradas y subtítulos medidos cuadro a cuadro contra el original. Para rehacerlo: renderizar `reel_final.html` con `kit/herramientas/render.js` y unirle `salida/sfx_reel.wav`.

## Versiones

- `versiones/v1_replica/` + `salida/reel_freefall_v1.mp4`: réplica con los tiempos del original.
- v2 → `salida/reel_freefall_v2.mp4`: mismos tiempos con más fluidez: desenfoque de movimiento en el empuje y en las entradas rápidas, golpe de zoom en cada corte, cursor en arco con onda al hacer clic, mascota más grande que flota y aterriza con rebote, subtítulos que saltan, checks y logos que giran al entrar, cursor de escritura y ajustes de gráficos (títulos, ondas, teclas, calendario).
- v4 (actual, `versiones/v4_clawd/`) → `salida/reel_freefall_v4.mp4`: Clawd rehecho como el original: silueta con brazos a media altura, volumen (luz arriba, sombra abajo), contorno crema grueso tipo sticker; resaltador amarillo con contorno y capuchón negros, gafas pixel con brillos en escalera, moneda dorada con estrella, lentes de marco grueso con libro, casco con cresta y martillo; cara > < con el casco.
- v3 (`versiones/v3_pulida/`) → `salida/reel_freefall_v3.mp4`: v2 sin solapes (la mascota ya no tapa títulos, logos ni la barra de GitHub; sin filas cortadas) y con la mascota animada como el original: se ladea a saltos, flota y parpadea.
- `salida/comparativa_v1.mp4`, `comparativa_v2.mp4`, `comparativa_v3.mp4` y `comparativa_v4.mp4`: original y réplica lado a lado (1440×1280, con el audio del original).

## Estilo
De esta réplica salió el estilo general **explicador-tarjetas** (`docs/estilos/explicador-tarjetas.md`, `kit/estilos/explicador-tarjetas/`, skill `reel-explicador`). Esta carpeta queda como muestra; para piezas nuevas se parte de la plantilla del estilo.

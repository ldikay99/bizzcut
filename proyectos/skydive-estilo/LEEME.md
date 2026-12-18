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
| 0–7, 13,4–18,15 y 21,3–26 s | Recuadro en x 109, y 1305, de 862 px de ancho, con radio de 44 y borde de 5 px `#2b2b2b`. La toma va dentro del recuadro. Encima va el recorte sin fondo (`kit/estilos/collage-fotos/recortar.py --persona`), para que la cabeza salga por arriba del marco. |
| 7–10 y 26–28,4 s | Pantalla completa. «Comment / OPEN» queda por encima. |
| 10–13,4 y 18,15–21,3 s | No sale la persona; se sigue oyendo su voz. |

## Cómo grabar
- Vertical, a la altura de los ojos, con pared lisa y clara detrás.
- Plano medio con la cabeza arriba del centro.
- El guion se dice de corrido, en una sola toma.
- Los subtítulos de muestra son las palabras del original. Se cambian por las de la toma, palabra por palabra, con `transcribir.py`.

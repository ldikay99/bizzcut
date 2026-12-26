---
name: revision-final
description: Control de calidad obligatorio antes de entregar cualquier imagen o video. Úsala siempre al terminar una pieza, y cuando pidan "revisa esto", "¿quedó bien?" o "¿está listo?".
---

# Revisión final

No se entrega con "detalles menores". Si lo ves, lo arreglas.

**Empieza por la lista de sí o no de `docs/criterio.md`, sección 7.** Un solo «no» y la pieza no se muestra. Lo de abajo es lo que esa lista no cubre.

## Imagen
0. Si se hizo con la skill `imagen` o `meme`: `node kit/imagenes/imagen.mjs <pieza.html>` sin avisos. Eso revisa medidas; lo de abajo lo revisas tú con los ojos.
1. Tamaño exacto y un solo archivo.
2. Mírala completa a tamaño de celular: ¿se entiende en un segundo?
3. Amplía por recortes: bordes, sombras, texto, cruces entre objetos.
4. ¿Algo parece página web, plantilla o calcomanía? Rehazlo.
5. Compárala con la referencia del estilo (`kit/estilos/<estilo>/referencia.jpg` o la muestra de su skill). Si la tuya se ve peor, no está lista.
6. ¿Es el ejemplo del kit con otro texto, o se parece a la pieza anterior de la marca? Cambia composición, look o color.
7. Zonas seguras del formato (tabla en `docs/06-piezas-html.md`).

## Video
1. Hoja de fotogramas (`source .venv/bin/activate && python kit/herramientas/revisar.py <video.mp4>`, con `--uniones t1,t2`, `--en <segundo> --grande` y `--zonas`) y, a tamaño real: cada transición, cada clic, cada final de escena. Sin Python: `ffmpeg -v error -i <video.mp4> -vf fps=2 <carpeta>/f_%03d.png`.
2. Busca texto cortado, elementos cruzados, sombras repetidas, colores sucios al mezclar y destellos de un fotograma.
3. Técnico: H.264 nivel 4.0, yuv420p, BT.709, 30 fps y los fotogramas exactos. `render.js` lo comprueba solo al terminar; para un archivo armado aparte: `ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,profile,level,pix_fmt,color_space,r_frame_rate,nb_frames -of default=nw=1 <video.mp4>` (nivel 40 = 4.0).
4. Audio, si lleva: volumen, picos y desfase de cada efecto (skill `sonido-y-voz`). Si no puedes oír, dilo y da las medidas.

**Nunca abras el video en un reproductor para revisarlo:** en algunos equipos cuelga la gráfica.

## Contenido
- ¿Cumple el propósito escrito al empezar? ¿Sobra algún texto?
- Sin claves, datos de clientes reales, URL que anule la llamada a comentar ni nombres internos.
- **Verdad:** ninguna cifra, testimonio, cliente ni resultado inventado. Los datos de demostración dicen que lo son. Sin precios que nadie dio.
- Una sola llamada a la acción.
- Español real, con tildes.

## Al entregar
Quien recibe tiene poco tiempo y varias piezas abiertas:
- **Lista corta y numerada,** con todo lo que debe mirar, en un solo mensaje. Sin tablas ni historia de cómo se hizo.
- **Ruta completa** de cada archivo y su número de versión.
- **Lo flojo se dice de frente,** antes de que lo encuentre.
- **Una pregunta clara al final:** «¿A, B o una mezcla?». Puedes recomendar en una línea; elige la persona.

Di también qué cambió, qué revisaste y **qué no pudiste comprobar**. "Lo vi por fotogramas, no de corrido" es una respuesta correcta.

## Versiones: ninguna se reemplaza
Todo lo que alguien ya vio lleva número (v1, v2, v2b…) y se guarda con su fuente, también lo rechazado y los storyboards: a veces se prefiere el anterior. Un cambio es siempre un archivo nuevo.

## Cuando la aprueban: congélala
Una pieza que gustó no se vuelve a tocar. Antes de cualquier cambio:
1. Crea `proyectos/<p>/versiones/vN_<nota>/` (`v1_aprobada`, `v2_sin_musica`…).
2. Copia ahí el video, el audio, la partitura de sonido (`sonido_*.json`), la fuente (`fuente/`) **y el motor que usó** (los `.js` y `.css` del estilo tal como estaban).
3. Escribe un `LEEME.md` corto: qué es, qué gustó y el comando exacto para volver a renderizarla desde esa carpeta.
4. Comprueba que renderiza desde la copia, no desde el kit vivo.

Los cambios van en una versión nueva, nunca encima. A git van la fuente y la partitura; los `.mp4` y `.wav` se quedan en el computador. Ejemplo completo: `proyectos/ig-idea/versiones/v1_aprobada/` (no la edites).

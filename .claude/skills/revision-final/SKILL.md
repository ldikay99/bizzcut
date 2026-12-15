---
name: revision-final
description: Control de calidad obligatorio antes de entregar cualquier imagen o video. Úsala siempre al terminar una pieza, y cuando pidan "revisa esto", "¿quedó bien?" o "¿está listo?".
---

# Revisión final

No se entrega con "detalles menores". Si lo ves, lo arreglas.

## Imagen
1. Tamaño exacto y un solo archivo.
2. Mírala completa a tamaño de celular: ¿se entiende en un segundo?
3. Amplía por recortes: bordes, sombras, texto, cruces entre objetos.
4. ¿Algo parece página web, plantilla o calcomanía? Rehazlo.

## Video
1. Hoja de fotogramas (`kit/herramientas/revisar.py`) y, a tamaño real: cada transición, cada clic, cada final de escena.
2. Busca texto cortado, elementos cruzados, sombras repetidas, colores sucios al mezclar y destellos de un fotograma.
3. Técnico: `ffprobe` con H.264 nivel 4.0, yuv420p, BT.709, 30 fps y los fotogramas exactos.
4. Audio: volumen, picos y desfase de cada efecto.

**Nunca abras el video en un reproductor para revisarlo:** en algunos equipos cuelga la gráfica.

## Contenido
- ¿Vende o enseña? ¿Sobra algún texto?
- Sin claves, datos de clientes reales, URL que anule la llamada a comentar ni nombres internos.
- Español real, con tildes.

## Al entregar
Ruta completa, qué cambió, qué revisaste y **qué no pudiste comprobar**. "Lo vi por fotogramas, no de corrido" es una respuesta correcta.

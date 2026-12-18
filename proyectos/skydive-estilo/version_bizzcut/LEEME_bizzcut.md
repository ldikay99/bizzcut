# Reel de tarjetas (estilo copiado de un reel de referencia)

Referencia: `ref/original.mp4` (inglés, 28,4 s), solo para estudiar. **No va al repo ni se publica.**
Análisis: `ref/original_revision/hoja.jpg`, transcripción en `ref/transcripcion.txt`.

## El estilo
- Fondo crema `#f4f1ea` con cuadrícula fina de 72 px.
- Título negro arriba, en Inter Bold apretado.
- Una tarjeta de interfaz blanca que la cámara acerca despacio, con cursor que hace clic, interruptores y vistos verdes.
- Subtítulo en píldora negra de 1 a 3 palabras.
- Una mascota pixelada que se posa en la esquina de cada tarjeta. Aquí es propia: un bichito morado con claqueta.
- Ritmo: **mitad y mitad** (gráfica arriba, persona abajo) → **persona a pantalla completa** → **solo gráfica**, con la voz siguiendo. Cierra con «Comenta» y la palabra en amarillo.
- La persona va en un recuadro redondeado de borde oscuro, **recortada para que la cabeza se salga del marco**.

## Archivos
- `reel.html`: la composición completa (28,5 s), con el hueco de la persona en gris.
- `reel.html#final`: la misma, sin las guías grises, lista para poner la persona debajo.
- `salida/storyboard.jpg`: storyboard con guion.

## Cómo grabar las tomas
- Vertical, 1080×1920, a la altura de los ojos, con fondo liso y claro. Que la cabeza quede **arriba del centro** con aire encima.
- Una sola toma de corrido, con el guion del storyboard. Las pausas largas se cortan después.

## El hueco (coordenadas en 1080×1920)
| Tramo | Persona |
|---|---|
| 0–7, 14–18, 22–26 s | Recuadro x 110, y 1300, 860×700, radio 58, borde 5 px `#232323`. Su toma va dentro y, encima, su recorte sin fondo (`kit/estilos/collage-fotos/recortar.py --persona`). Así la cabeza sale por arriba |
| 7–10, 26–28,5 s | Pantalla completa |
| 10–14, 18–22 s | No sale; su voz sigue |

Los subtítulos de muestra se cambian por lo que diga de verdad, palabra por palabra (`transcribir.py`).

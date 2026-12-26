---
name: multiplicar-pieza
description: Convierte una pieza ya hecha (un reel, un carrusel, una imagen, un video largo o una clase) en varios formatos para otros canales, rehaciendo la composición de cada uno. Úsala cuando pidan "sácale más contenido a esto", "pásalo a historia", "hazlo carrusel", "adáptalo a 16:9", "versión para anuncio" o "recicla este video".
---

# Convertir una pieza en varios formatos

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Se multiplica **la idea**, no el archivo. Recortar un 16:9 a vertical o encoger un post dentro de una historia no es adaptar.

## Qué sale de qué
| Tienes | Puedes sacar |
|---|---|
| Reel o video corto | Portada (post), carrusel con los puntos, historia con la llamada a la acción, 2 o 3 frases sueltas en `editorial-suizo`, versión de anuncio de 6 a 10 s |
| Carrusel | Reel animado (una lámina por tramo), una historia por lámina clave, post con la portada |
| Imagen | Video de 4 a 6 s con el mismo estilo, historia, anuncio en 1:1 y 9:16 |
| Video largo o clase | De 3 a 5 clips con gancho propio, carrusel resumen, una cita |
| Dato o resultado | `datos-historia` (post), el mismo número en una historia, guion de reel que lo explica |

## Pasos
1. **Saca el núcleo:** la idea en una frase, el gancho, los 3 puntos y la llamada a la acción. Si la pieza original no los tiene, primero arregla la original.
2. **Elige destinos** con quien pide. Tres bien hechos mejor que seis.
3. **Recompón cada uno desde cero** en su tamaño:
   - 9:16 (1080×1920): zonas seguras, texto más grande, una idea.
   - 4:5 (1080×1350): más datos, se lee quieto.
   - 1:1 (1080×1080): el centro manda.
   - 16:9 (1920×1080): composición horizontal, márgenes amplios.
4. **Vuelve a escribir el texto** para cada canal: el de una historia tiene la mitad de palabras que el del post.
5. **Reutiliza el código, no el render:** si la pieza es de un estilo en HTML, copia la página, cambia `data-width` y `data-height` y recoloca. Si es video con persona, vuelve a las tomas en crudo; nunca al video ya editado con subtítulos quemados.
6. **Nombra con el destino:** `idea_post.jpg`, `idea_historia.mp4`, `idea_anuncio_1x1.mp4`.
7. `revision-final` a cada una: lo que se leía en 16:9 puede no leerse en un celular.

## Ejemplo
**Bien:** del reel «Estás guardando mal el pan» salen un carrusel de 5 láminas en `cuaderno-marcador` (un consejo por lámina), una historia con una encuesta («¿nevera o bolsa de tela?») y un post `editorial-suizo` con la frase del gancho. Cada uno compuesto en su tamaño.
**Mal:** el mismo reel con barras arriba y abajo para volverlo cuadrado, y una captura del video como «post». Subtítulos diminutos y media pantalla vacía.

## Revisión
- [ ] Cada versión se entiende sin haber visto la original.
- [ ] Nada recortado ni encogido: se compuso para ese tamaño.
- [ ] Ningún texto bajo el tamaño mínimo (34 px en 1080 de ancho).
- [ ] Las zonas seguras son las del formato de destino.
- [ ] La llamada a la acción funciona en ese canal (una historia no dice «guárdalo»).
- [ ] No se partió de un video con subtítulos quemados.

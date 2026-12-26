---
name: imagen
description: Crea una imagen fija a partir de fotos, recortes o texto, con 12 composiciones y 7 looks que se combinan (cine, revista, lujo, brutal, noche, expediente, limpio). Úsala cuando pidan un post, afiche, flyer, menú, lista de precios, horario, invitación, portada, banner o cartel con foto; algo elegante, oscuro, de terror, de lujo, juvenil o "diferente"; o cuando manden una referencia y digan "como este".
---

# Imagen

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Guía completa: `docs/07-imagenes.md`. Qué preguntar: `docs/preguntas.md`.

## Pasos
1. **Qué tiene que pasar cuando la vean.** Una frase. Si no sale de lo que dijo la persona, es tu primera pregunta.
2. **Pregunta lo que falte,** tres cosas como máximo y con tu propuesta puesta. Si ya hay contexto, sáltate este paso.
3. **Material.** Pide su foto. Si hay que arreglarla, recortarla o cambiarle el fondo: skill `editar-foto`. Sin foto propia, una libre (CC0) avisando que es de ejemplo. Nunca la foto de otro negocio.
4. **Mira qué se hizo antes:** `node kit/imagenes/imagen.mjs --reciente`.
5. **Decide en dos líneas** y dilas: «Manda la foto, así que texto al pie. Es una parrilla de noche: look de cine con ámbar».
   - Composición por lo que manda; look por el carácter (tablas en `docs/07-imagenes.md`).
   - Mira `kit/imagenes/referencia.jpg` para ubicarte.
6. **Escribe el texto** antes de componer: titular, y solo el apoyo que haga falta.
7. **Copia el ejemplo más cercano** de `kit/imagenes/ejemplos/` a `proyectos/<p>/`, corrige rutas (`../` → `../../kit/imagenes/`) y **cámbialo**: color, encuadre, tamaños, proporción.
8. **Sácala:** `node kit/imagenes/imagen.mjs proyectos/<p>/pieza.html`. Arregla todos los avisos.
9. **Mírala** completa, ampliada por partes y en `_mini.jpg`. Después, `revision-final`.

## Si mandan una referencia
1. Mírala y escribe qué la hace funcionar: dónde está el peso, cuántas letras, qué colores y en qué proporción, qué falta a propósito.
2. Pregunta qué le gusta de ahí, si no lo dijo.
3. Llévate **la razón**, no la pieza: otro texto, otra foto, otra paleta. No copies logos, personajes ni una campaña reconocible.
4. Si no cabe en ninguna composición, arma la tuya en la página con CSS propio y las clases `.im` y `f-…`. El revisor funciona igual.

## Si piden un tono que no está
Terror, infantil, navideño, años 80, periódico… Parte del look más cercano y cambia letra, color y tratamiento de la foto en la página. Si queda bien y se va a repetir, agrégalo a `looks.css` con su fila en `docs/07-imagenes.md`.
- **Terror y suspenso:** lo que no se ve asusta más. Una cosa fuera de lugar, sin sangre ni monstruo de frente.
- **Infantil:** formas grandes y tres colores; nada de letra temblorosa.
- **Lujo:** quita hasta que incomode. Sin precio, sin «exclusivo».

## No es esta skill
Letras o dibujo sin foto: `pieza-grafica`. Producto como objeto 3D: `imagen-producto`. Letras de nieve o fuego: `imagen-temporada`. Varias láminas: `carrusel`. Que dé risa: `meme`. Solo arreglar la foto: `editar-foto`.

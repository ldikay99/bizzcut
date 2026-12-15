---
name: imagen-producto
description: Crea imágenes 9:16 de un producto para redes (posts, historias, portadas) con el producto como objeto 3D y un titular-beneficio, sin personas; también objetos sueltos con luz real. Úsala cuando pidan "imagen para Instagram", "post del producto", "portada", "objeto 3D" o "que parezca hecho por un modelo de imagen".
---

# Imagen de producto

Ficha: `docs/estilos/objeto-3d.md`. Con Blender: `docs/estilos/objeto-render.md`. Muestras: `proyectos/editor-imagenes-ig/salida/`.

## Cuál usar
| Necesitas | Camino |
|---|---|
| Rápido, editable, también animable | **objeto-3d** (CSS y canvas, segundos por imagen) |
| Metal, vidrio y sombras físicas en una foto fija | **objeto-render** (Blender, minutos por imagen) |
| Formato 16:9 con letras de un material | skill `imagen-temporada` |

## Pasos
1. **El producto se vuelve un objeto.** Un editor es una consola; un banco de sonidos, una máquina de pads. Que se entienda qué hace sin leer.
2. **Titular-beneficio** enorme: lo que gana la persona, no la función.
3. **Un fondo saturado por pieza.** En una serie, un color distinto cada una.
4. Parte de `kit/estilos/objeto-3d/ejemplos/` y saca:
   `node kit/estilos/objeto-3d/rapido.mjs --tam 1080x1920 --salida <carpeta>/ <pagina.html>`
5. Amplía, corrige y entrega **un archivo por imagen**, en el tamaño exacto.

## No
Personas, capturas de videos ya editados, texto de relleno, fondos oscuros por defecto, versiones paralelas sin pedirlas.

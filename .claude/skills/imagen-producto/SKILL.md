---
name: imagen-producto
description: Crea imágenes 9:16 de un producto para redes (posts, historias, portadas) con el producto como objeto 3D y un titular-beneficio, sin personas; también objetos sueltos con luz real. Úsala cuando pidan "imagen para Instagram", "post del producto", "portada", "objeto 3D" o "que parezca hecho por un modelo de imagen".
---

# Imagen de producto

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Ficha: `docs/estilos/objeto-3d.md`. Con Blender: `docs/estilos/objeto-render.md`. Muestras: `proyectos/editor-imagenes-ig/salida/` (tres imágenes y su hoja; su fuente está en `proyectos/editor-imagenes-ig/fuente/`).

**Antes de empezar:** ¿de verdad pide un objeto? Si la pieza es una frase, un dato, un consejo o una pantalla, es otra skill: `pieza-grafica`. Si tiene **foto real** del producto, casi siempre es mejor `imagen` (ver `docs/cual-estilo.md`, «Cuándo NO usar 3D»).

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
4. Copia una página de `kit/estilos/objeto-3d/ejemplos/` (`f1.html`, `f2.html`, `f3.html` o `solo1.html`) a `proyectos/<p>/`, ajusta sus rutas al kit y saca la imagen desde la raíz del repo:
   `node kit/estilos/objeto-3d/rapido.mjs --tam 1080x1920 --salida proyectos/<p>/salida/ proyectos/<p>/<pagina>.html`
   Para 4:5 usa `--tam 1080x1350` y recompón: no se recorta la de 9:16.
5. Amplía por recortes, corrige y entrega **un archivo por imagen**, en el tamaño exacto. Después, `revision-final`.

## No
Personas, capturas de videos ya editados, texto de relleno, fondos oscuros por defecto, versiones paralelas sin pedirlas.

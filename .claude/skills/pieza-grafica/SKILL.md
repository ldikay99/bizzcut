---
name: pieza-grafica
description: Crea una imagen o un video corto (4 a 15 s) sin personas con uno de los estilos gráficos en HTML: editorial-suizo, papel-recortado, cuaderno-marcador, datos-historia, semitono-retro, interfaz-ampliada o isometrico. Úsala cuando pidan un post, un afiche, una lámina, un gráfico, un consejo ilustrado, la pantalla del producto ampliada o "algo distinto al 3D".
---

# Pieza gráfica

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

¿Lleva foto o recorte? Es la skill `imagen`. Esta es para piezas dibujadas, escritas o de datos.

Mecánica completa: `docs/06-piezas-html.md`. Cuál elegir: `docs/cual-estilo.md`.

## Pasos
1. **Elige el estilo** con `docs/cual-estilo.md` y lee su ficha en `docs/estilos/<estilo>.md`, sobre todo «Cuándo NO».
2. **Mira la referencia:** `kit/estilos/<estilo>/referencia.jpg` (imagen) y `referencia_video.jpg` (tres momentos del video). Es el nivel mínimo.
3. **Escribe el texto antes de componer:** titular, apoyo y llamada a la acción. Si no cabe en el estilo, cambia el texto, no el tamaño de la letra.
4. **Copia el ejemplo** `kit/estilos/<estilo>/ejemplo_imagen.html` o `ejemplo_video.html` a `proyectos/<p>/` y corrige las rutas. **Cambia también la disposición, no solo el texto y el color:** el ejemplo es una posibilidad, y repetirlo hace que todo parezca igual. Ideas de dónde poner cada cosa en `kit/imagenes/referencia.jpg` (`../comun/` → `../../kit/estilos/comun/`, y el CSS y JS del estilo igual). Si el estilo tiene `ejemplo_escena.js`, cópialo y cámbialo: ahí está el contenido.
5. **Pon la marca:** colores en las variables CSS del estilo (`--sz-acento`, `--dt-dato`, `--st-a`…). Las del cliente salen de la skill `marca-cliente`.
6. **Fotos de control** en una carpeta nueva, mirar a tamaño real y corregir. Repite hasta que no haya nada que arreglar.
7. **Render** por la cola y `revision-final`.

## Ejemplo
**Bien:** piden «un post para anunciar el taller del sábado» de un estudio de cerámica → `editorial-suizo`, titular «Manos al torno.», tres datos abajo, color de acento del estudio.
**Mal:** el mismo pedido resuelto con un torno en 3D, letras de barro y cinco textos alrededor: nadie encuentra la fecha.

## Revisión
- [ ] No es el ejemplo con otro texto: la disposición cambió.
- [ ] Un solo estilo, y es el que pide el objetivo, no el más vistoso.
- [ ] Se entiende en un segundo a tamaño de celular.
- [ ] Ningún texto cortado, pisado ni fuera de la zona segura.
- [ ] Fuentes del estilo, sin letras del sistema.
- [ ] Datos, nombres y cifras: reales y con permiso, o claramente de ejemplo.
- [ ] Video: dura lo que dice `data-duration` y el último segundo queda quieto para leer.

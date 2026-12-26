---
name: imagen-temporada
description: (Bizzcut) Crea imágenes 16:9 de campaña o temporada de un producto (invierno, verano, Navidad, lanzamiento) con letras hechas de un material real (nieve, fuego, fruta, hojas) y la consola en 3D, sin personas y sin Blender; también su versión en video corto. Úsala cuando pidan una imagen "de temporada", "con nieve", "con frutas", "como las de las estaciones", "que no parezca HTML" o "que parezca de un modelo de imagen", o cuando pidan animar una de ellas.
---

# Imagen de temporada

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Es la versión 16:9 del estilo **objeto-3d**. Ficha con todas las recetas: `docs/estilos/objeto-3d.md`, desde "Ambientes". Motor: `kit/estilos/objeto-3d/estaciones/`. Muestras aprobadas: `kit/estilos/objeto-3d/estaciones/referencia/`; míralas antes de empezar, son el nivel mínimo.

## Pasos
1. **Frase.** Un beneficio corto donde la palabra clave sea el material: FRÍO de nieve, CALIENTE de fuego.
2. **Campaña nueva.** Colores en `temas.js`, textos y posiciones en `TXT` (`mensaje.js`), ambiente en `FX` (`estacion.html`). Material nuevo: una función en `MAT` (`taller.js`).
3. **Sacar la imagen,** desde `kit/estilos/objeto-3d/estaciones/`:
   `node ../rapido.mjs --tam 1920x1080 --salida <carpeta>/ "estacion.html#invierno"`
4. **Revisar ampliado,** por recortes. Que ninguna palabra toque la consola, que todo se lea y que los botones queden despejados.
5. **Entregar** un solo archivo por imagen en `proyectos/<p>/salida/`, en el tamaño exacto, después de `revision-final`.

## Lo que no se negocia
- Sin personas y sin tarjetas, píldoras ni texto tipográfico puesto encima: los textos son objetos, pincel o letra a mano.
- Una sola cámara y una sola luz (arriba a la izquierda) para toda la escena.
- Cada objeto responde a la luz como el real: la fruta es translúcida y jugosa, el hielo refracta, el papel es mate.
- Todo sorteo nuevo usa su propia semilla (`rnd`, `_R`). `az()` mueve la composición aprobada.
- Si cambias el motor, vuelve a sacar las cuatro estaciones y compáralas con `referencia/`.

## En video
**Reel vertical con historia (lo primero que se usa):** ficha `docs/estilos/temporada-video.md` y base aprobada `proyectos/estaciones-bizzcut/versiones/navidad_v2_aprobada/fuente/` (Navidad, 15 s; se copia, no se edita). Antes del storyboard, contesta en el guion qué es el producto y qué hace por quien mira.

Otras bases, más cortas:
Bases: `kit/estilos/objeto-3d/estaciones/idea_ig.html` (9:16, 6 s; **aprobada**, congelada en `proyectos/ig-idea/versiones/v1_aprobada/`: no la edites, cópiala) y `video_invierno.html` (16:9, 10 s; pendiente de aprobación). Todo sale de `cuadro(t)`; tiempos en `Q`, cámara en `CAM`.
1. Fotos de control, desde la raíz del repo: `kit/herramientas/turno.sh foto node kit/herramientas/render.js kit/estilos/objeto-3d estaciones/video_invierno.html - --cpu --fotos 1,4,8 --carpeta <dir>`
2. Render: `kit/herramientas/turno.sh video node kit/herramientas/render.js kit/estilos/objeto-3d estaciones/video_invierno.html <salida.mp4> --cpu --workers 1`. Si un fotograma tarda más de 1 s, algo se está fabricando en cada fotograma: pásalo a la carga.
3. Efectos, solo si los piden: skill `sonido-y-voz`, con una copia de `kit/estilos/objeto-3d/estaciones/sonido_idea.json` (la partitura aprobada) o `sonido_invierno.json`. Solo efectos; la música la pone quien edita.

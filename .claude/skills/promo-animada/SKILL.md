---
name: promo-animada
description: Crea una promo corta y animada de un producto para redes (9:16, 15 a 30 s) sin personas, con cámara virtual y objetos 3D en movimiento. Úsala cuando pidan "promo animada", "video para vender esto", "motion graphics" o "animar el producto" y no haya nadie a cámara.
---

# Promo animada

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Ficha: `docs/estilos/promo-animada.md`. Muestras: `proyectos/promo-open-bot-avatar/promo_v2.html` (la v1, `promo.html`, fue rechazada por plana), `proyectos/promo-sonido-a/`, `-b/` y `-c/`, y `proyectos/ig-idea/versiones/v1_aprobada/` (6 s, aprobada).

Si la promo no necesita objetos 3D (una frase, una pantalla, un dato, un recorrido), es más rápido y suele quedar mejor con `pieza-grafica`: ver `docs/cual-estilo.md`.

## Lo que la hace funcionar
- **Nunca plana.** La cámara siempre viaja: acercamientos, barridos, órbitas, capas con parallax, transiciones que siguen un objeto. Todo quieto en el centro fue lo primero que se rechazó. La frase, en cambio, se queda quieta mientras se lee (`docs/criterio.md`, sección 2).
- **Una idea por toma,** con un titular grande.
- **El producto es el protagonista,** como objeto o personaje 3D.
- **Cierre:** «Comenta PALABRA y te lo enviamos». Nunca una URL: anula el comentario, que es lo que mueve el alcance.

## Pasos
1. Propósito, concepto propio y storyboard: segundo, qué se ve, qué se lee, cómo entra y cómo sale. Aprobado, variantes; elige la persona (`CLAUDE.md`, «Tres pasos, en este orden»).
2. Escena en HTML dentro de `proyectos/<p>/`, partiendo de la muestra que más se parezca. Línea de tiempo determinista (reglas en `docs/03-escenas.md` y `docs/06-piezas-html.md`): el mismo segundo da siempre la misma imagen.
3. `kit/herramientas/turno.sh foto node kit/herramientas/render.js proyectos/<p> promo.html - --cpu --fotos 1,4,8 --carpeta proyectos/<p>/salida/fotos_v1` y mirar la hoja y cada foto a tamaño real.
4. Render: `kit/herramientas/turno.sh video node kit/herramientas/render.js proyectos/<p> promo.html proyectos/<p>/salida/promo.mp4 --cpu --workers 1`. Efectos solo si los piden, con la skill `sonido-y-voz`. **Sin música:** la pone quien edita.
5. `revision-final`. Entregar el video y, si pidieron efectos, también el mudo. Si se vende un producto, va completo, no solo el video.

Para materiales vivos (congelar, quemar, derretir, encender) copia las recetas de `docs/estilos/objeto-3d.md`, sección "En video".

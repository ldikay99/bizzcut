---
name: promo-animada
description: Crea una promo corta y animada de un producto para redes (9:16, 15 a 30 s) sin personas, con cámara virtual, objetos 3D en movimiento y efectos de sonido. Úsala cuando pidan "promo animada", "video para vender esto", "motion graphics" o "animar el producto" y no haya nadie a cámara.
---

# Promo animada

Ficha: `docs/estilos/promo-animada.md`. Muestras: `proyectos/promo-open-bot-avatar/` (v2) y `proyectos/promo-sonido-a|b|c/`.

## Lo que la hace funcionar
- **Nunca plana.** La cámara siempre viaja: acercamientos, barridos, órbitas, capas con parallax, transiciones que siguen un objeto. Texto y objeto quietos en el centro fue lo primero que se rechazó.
- **Una idea por toma,** con un titular grande.
- **El producto es el protagonista,** como objeto o personaje 3D.
- **Cierre:** «Comenta PALABRA y te lo enviamos». Nunca una URL: anula el comentario, que es lo que mueve el alcance.

## Pasos
1. Concepto propio y tabla de tomas: segundo, qué se ve, cómo entra, cómo sale, qué suena.
2. Escena en HTML con línea de tiempo determinista: el mismo segundo da siempre la misma imagen.
3. `node kit/herramientas/render.js proyectos/<p> promo.html - --fotos 1,4,8 --carpeta <dir>` y mirar la hoja.
4. Render completo y efectos con la skill `sonido-y-voz`. **Sin música:** la pone quien edita.
5. Entregar el video con efectos y el mudo. Si se vende un producto, va completo, no solo el video.

Para materiales vivos (congelar, quemar, derretir, encender) copia las recetas de `docs/estilos/objeto-3d.md`, sección "En video".

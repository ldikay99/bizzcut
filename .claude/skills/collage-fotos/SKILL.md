---
name: collage-fotos
description: (BizzCut) Crea imágenes, videos o capas transparentes con fotos reales recortadas, orilla de papel blanco, letras de revista, trazos de marcador y movimiento stop-motion. Úsala cuando pidan "papel recortado", "collage", "recortes", "como el de las frutas", "stop-motion", una historia personal con fotos o videos de alguien, o ponerle un acento de papel (título, flecha, recorte, cierre) a un video de otro estilo.
---

# Collage de fotos

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Ficha con reglas, funciones y errores: `docs/estilos/collage-fotos.md`. **Léela completa.** Mira `kit/estilos/collage-fotos/referencia_video.jpg`: es el nivel mínimo.

## Pasos
1. **Propósito.** Qué debe hacer quien lo ve. De ahí sale la idea y no al revés.
2. **Decide qué es:** pieza completa (imagen o video) o acento sobre otro estilo. Si es acento, lee `docs/cual-estilo.md`, sección 6.
3. **Fotos reales** con licencia libre o del cliente, en `proyectos/<p>/material/`, con su origen en `fuentes.json`. De una persona, sus tomas.
4. **Recorta** con `recortar.py` y revisa cada recorte sobre un color fuerte.
5. **Storyboard primero:** una imagen por momento con la misma función `cuadro(t)`, en una sola lámina con tiempo y acción. Espera el visto bueno.
6. **Anima.** Copia `kit/estilos/collage-fotos/ejemplo/cierre.py` como punto de partida. Los golpes van en `golpes=`.
7. **Sonido, solo si lo piden,** con `sonido-y-voz`: papel, tijera, marcador, y cada golpe en su fotograma.
8. **Revisa** con una hoja a 4 fotogramas por segundo y ampliando los bordes; después, `revision-final`.

Si mezclas con otro video, entrega un solo archivo final, no las capas sueltas.

---
name: reel-explicador
description: (Bizzcut) Edita un reel vertical donde una persona explica algo (una herramienta, un truco, un proceso, su servicio o una noticia) con el estilo explicador-tarjetas, que convierte cada idea en una tarjeta viva sobre papel cuadriculado, con mascota pixel, subtítulos píldora y cierre de «comenta la palabra». Úsala cuando pidan un reel «explicando», «presentando una herramienta», «como el de las tarjetas», «con la mascota» o «estilo explicador».
---

# Reel explicador con tarjetas

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Ficha: `docs/estilos/explicador-tarjetas.md`. Código y plantilla: `kit/estilos/explicador-tarjetas/`. Muestra: `proyectos/skydive-estilo/` (réplica de un reel ajeno: sirve para ver el nivel, **no** es el formato que hay que repetir).

Se copian **las ideas** del estilo, adaptadas a quien graba: su tema, sus tarjetas, su orden, su duración, su color y, si quiere, su propia mascota.

1. **La toma.**
   - Solo tomas en crudo.
   - Transcribe con tiempos por palabra: `python kit/herramientas/transcribir.py <corte.mp4> proyectos/<p>`.
2. **Guion visual por frase,** como texto en la consola. Para cada frase:
   - qué tarjeta aparece y qué cambia en qué palabra;
   - dónde va la persona: recuadro, pantalla completa o nada;
   - qué cara y qué accesorio lleva la mascota.

   Muéstralo y espera el visto bueno. Pregunta solo lo que es de quien graba: la palabra para comentar, su marca y si quiere mascota.
3. **Arma la pieza.**
   - Copia `kit/estilos/explicador-tarjetas/plantilla.html` a `proyectos/<p>/pieza.html`, cambia las rutas a `../../kit/estilos/…` y construye las escenas con los ayudantes de `explicador.js`.
   - Tarjetas que parezcan interfaz real, con logos oficiales; nada recortado del video de referencia.
4. **Revisa con fotos.**
   - `node kit/herramientas/render.js proyectos/<p> pieza.html - --fotos … --carpeta …`.
   - Luego una hoja cada 0,2 s del video. Busca la lista de errores de la ficha (sección 7): la mascota tapando títulos, textos que se salen, cosas que aparecen antes de tiempo, la mascota tiesa.
5. **Exporta.**
   - Versión sin guías con `class="final"`.
   - Efectos, solo si los piden, con `kit/herramientas/sonido.py`.
   - Un solo video en `proyectos/<p>/salida/`.
   - Congela en `versiones/vN_…/` lo que guste antes de cambiarlo.
6. **La persona:** la toma va en el hueco. El recuadro crece desde su esquina en 0,42 s y la toma debe seguir ese movimiento. Para que la cabeza salga del marco hace falta recortarla (reel-studio).
7. **Entrega:** skill `revision-final`. Texto de la publicación: `texto-publicacion`.

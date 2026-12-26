---
name: copiar-formato
description: (Bizzcut) Cuando el usuario pasa solo un enlace (Instagram, TikTok, YouTube, X, Facebook, Threads) o un video de referencia y dice «copia este formato/estilo», o nada más: bajarlo, analizarlo cuadro por cuadro y recrearlo en código con nuestro motor, con huecos para la persona, más una comparativa lado a lado. Úsala con cualquier enlace de video de una red.
---

# Copiar el formato de un video de referencia

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Un enlace solo ya es el pedido: **bájalo, analízalo y recrea el formato.** No preguntes qué hacer. Pregunta solo lo que es del usuario, por ejemplo con qué marca o con qué toma suya.

## La réplica es fiel
- **Se copia la forma:** las mismas escenas, en el mismo orden, con su encuadre, efecto, ritmo, duración y formato (si la referencia es horizontal, la réplica también, salvo que pidan otra cosa).
- **Nunca se copia el mensaje.** Textos, pantallas, logo y llamada salen del propósito de la pieza (`docs/criterio.md`, sección 1). Traducir los textos del original se rechazó.
- **No la mejores por tu cuenta.** Cambiar las pantallas del original por celulares se rechazó; la réplica plano por plano se aprobó.
- **Pocos cuadros primero:** de 4 a 6, los más difíciles, cada uno **debajo** del mismo cuadro del original y al mismo tamaño. Si el tuyo pierde, se corrige antes de hacer el resto. Con esos cuadros aprobados sigue el storyboard completo.
- **Las variantes** (paso 2 de `CLAUDE.md`) cambian color, luz o letra, no las escenas.
- Un parpadeo rápido se copia, pero el texto cumple la sección 2 de `docs/criterio.md`.

## Pasos

1. **Bajar** a `proyectos/<nombre>/ref/`, que no va al repo. Usa `kit/herramientas/descargar.py <enlace>` o, si no está, `yt-dlp` actual con `--write-info-json`. Lee la descripción del post: suele explicar el formato.
2. **Medir, no suponer:**
   - **Fotogramas:** hojas cada 0,25 s (`fps=4,tile=8x4`) y recortes a resolución completa de cada zona.
   - **Cortes:** `select='gt(scene,0.15)',showinfo`.
   - **Habla:** transcribe con `kit/herramientas/transcribir.py`. Los tiempos por palabra marcan cada cambio. Si no salen palabras, **no hay voz**: lo que suena es música y diseño de sonido (no insistas transcribiendo).
   - **Sonido, solo si lo piden, con el oído** (`kit/oido/oido.py`, ver `kit/oido/LEEME.md`): `separa` (voz o coro / efectos), `escucha` sobre `sin_voz.wav` (cada efecto con tiempo, forma, banda y nivel, más una hoja con el espectrograma marcado). Ahí se ve qué golpe de imagen lleva qué sonido.
   - **Medidas:** posiciones en píxeles, colores de píxeles reales y tipografías comparadas. En los títulos, mide el degradado arriba, al medio y abajo de una letra, y mira el borde con zoom (filo claro, canto oscuro, sombra o halo). Si inventas el degradado, sale apagado (crema pálido y marrón en ig-dg5c v1, cuando el original era amarillo puro → naranja saturado con bisel).
   - **Capas, en cada texto y efecto: ¿delante o DETRÁS de la persona?** Mira si la cabeza, el pelo o los hombros tapan letras. En los formatos de cabeza parlante los títulos grandes casi siempre van detrás (la cabeza muerde la parte baja de las letras) y los textos chicos sobre el pecho van delante. Anótalo en la tabla de elementos; olvidarlo fue el error de ig-dg5c v1.
3. **Recrear en código:**
   - `proyectos/<nombre>/reel.html` con HTML + GSAP (`kit/estilos/comun/`): cada elemento se construye, **nunca se recorta del video ajeno**; los logos, oficiales;
   - **fondos y objetos se generan** con Nano Banana (`kit/imagenes/generar.py`, modelo gemini-2.5-flash-image), no se buscan en bancos de stock ni se dibujan con CSS. Los objetos que van delante (un micrófono, por ejemplo) se generan sobre blanco y se recortan con `kit/imagenes/foto.py recorta`;
   - **personas:** en trabajo local con el usuario, una presentadora o presentador **inventado y generado** con Nano Banana (varias tomas con el mismo look usando `--ref`), nunca stock ni alguien real del equipo. Las tomas fijas respiran con un empuje lento y saltos de toma en los cortes;
   - **si hay toma real de la persona, es video de verdad**: `kit/estilos/comun/hoja_video.py` pasa su toma a hojas de cuadros, con `--croma 0xRRGGBB` si es pantalla verde o `--ia` para quitar el fondo de cualquier toma, y `hoja_video.js` (`HV.video`) la reproduce cuadro a cuadro. Si el formato tiene tarjetas de video, van igual (y son un **efecto**: lo que va dentro da igual);
   - **texto detrás de la persona:** tres capas. Abajo la toma, en medio los títulos, encima la misma toma con la persona recortada y el mismo movimiento. Foto fija: `foto.py recorta toma.png toma_rec.png --entera` (lienzo entero, para que calce encima). Video: `motor/.venv/bin/python kit/estilos/comun/hoja_video.py toma.mp4 dir/nombre_rec --ia` (recorte con Robust Video Matting del motor). Muestra en `proyectos/ig-dg5c/reel.html` (capas `#detras` y `#recorte`). Para un objeto o un plano de profundidad (título detrás de una laptop o de un producto), el motor: `python -m studio objects` y `python -m studio depth` (`motor/knowledge/recipes/title-behind-an-object.md`);
   - **dónde cabe cada texto sin tapar cara ni manos:** `python -m studio body space` del motor (ver `docs/05-motor.md`);
   - tres salidas: la demo con la toma, `class="guia"` con siluetas y `class="guia final"` con huecos;
   - **diseño de sonido, solo si lo piden:** una hoja de cues (`sonido/cues.json`), un cue por golpe de imagen (corte, título, clic, destello, icono que aparece), con la familia (whoosh, riser, impacto, sub, glitch, click, pop, brillo…) y el trozo de la referencia que imita. `oido.py disena` elige en las librerías del usuario (índice de huellas de `/media/dikay/Archivos/Sounds`, los FX de `Samples & Pressets` y el banco propio) el más parecido de esa familia y a su nivel; `oido.py mezcla` lo pone en su tiempo; `oido.py compara` lo mide contra la referencia. Esas librerías son licencias del usuario: nunca van al repo;
   - **música:** solo si hace falta y bajita. Pegar stems por capas sin oírlos salió «pésimo y muy fuerte» (ig-dg8c v2): ante la duda, sin música.
4. **Revisar:**
   - fotos con `render.js --fotos`, y una de cada título junto al mismo momento del original: ¿la persona tapa las mismas letras?;
   - una hoja del video cada 0,2 s, y otra con cada cuadro clave debajo del original;
   - para entregar, el video comparativo lado a lado (hstack de 1440×1280, nivel 4.0), mirado por fotogramas: nunca en un reproductor.
5. **Entregar** en `proyectos/<nombre>/salida/`:
   - la versión final, la de guías y la comparativa;
   - congela `versiones/v1_…/`;
   - un `LEEME.md` con medidas, tiempos y cómo meter la toma.
6. **Si gusta:** el formato se guarda como **estilo general** (ficha, kit y skill), con un nombre por lo que hace, nunca por la marca del video de origen. Ejemplo: `explicador-tarjetas`.

Muestras: `proyectos/skydive-estilo/` (reel de tarjetas), `proyectos/ig-dg8c/` (editor en vivo) y `proyectos/ig-dg5c/` (ganchos: diseño de sonido por cues, persona generada).

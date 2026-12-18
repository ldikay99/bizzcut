---
name: copiar-formato
description: (Bizzcut) Cuando el usuario pasa solo un enlace (Instagram, TikTok, YouTube, X, Facebook, Threads) o un video de referencia y dice «copia este formato/estilo», o nada más: bajarlo, analizarlo cuadro por cuadro y recrearlo en código con nuestro motor, con huecos para la persona, más una comparativa lado a lado. Úsala con cualquier enlace de video de una red.
---

# Copiar el formato de un video de referencia

Un enlace solo ya es el pedido: **bájalo, analízalo y recrea el formato.** No preguntes qué hacer. Pregunta solo lo que es del usuario, por ejemplo con qué marca o con qué toma suya.

1. **Bajar** a `proyectos/<nombre>/ref/`, que no va al repo. Usa `kit/herramientas/descargar.py <enlace>` o, si no está, `yt-dlp` actual con `--write-info-json`. Lee la descripción del post: suele explicar el formato.
2. **Medir, no suponer:**
   - **Fotogramas:** hojas cada 0,25 s (`fps=4,tile=8x4`) y recortes a resolución completa de cada zona.
   - **Cortes:** `select='gt(scene,0.15)',showinfo`.
   - **Habla:** transcribe con `kit/herramientas/transcribir.py`. Los tiempos por palabra marcan cada cambio.
   - **Medidas:** posiciones en píxeles, colores de píxeles reales y tipografías comparadas.
3. **Recrear en código:**
   - `proyectos/<nombre>/reel.html` con HTML + GSAP (`kit/estilos/comun/`): cada elemento se construye, **nunca se recorta del video ajeno**; los logos, oficiales;
   - la persona va como silueta guía y `reel_final.html` (con `class="final"`) deja el hueco;
   - efectos de sonido con `kit/herramientas/sonido.py` y el banco propio; música solo propia.
4. **Revisar:**
   - fotos con `render.js --fotos`;
   - una hoja del video cada 0,2 s;
   - una comparativa lado a lado con el original (hstack de 1440×1280, nivel 4.0), mirada por fotogramas: nunca en un reproductor.
5. **Entregar** en `proyectos/<nombre>/salida/`:
   - la versión final, la de guías y la comparativa;
   - congela `versiones/v1_…/`;
   - un `LEEME.md` con medidas, tiempos y cómo meter la toma.
6. **Si gusta:** el formato se guarda como **estilo general** (ficha, kit y skill), con un nombre por lo que hace, nunca por la marca del video de origen. Ejemplo: `explicador-tarjetas`.

Muestras: `proyectos/skydive-estilo/` (reel de tarjetas) y `proyectos/ig-dg8c/` (editor en vivo).

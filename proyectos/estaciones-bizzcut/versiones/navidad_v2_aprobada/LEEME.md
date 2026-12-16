# Navidad · v2 aprobada
**No se toca ni se sobrescribe.** Al dueño le encantó: estilo, formatos y animación («estuvo perfecta»). Es la referencia de video vertical de temporada.

- `navidad.mp4`, `navidad_sin_musica.mp4`, `navidad_portada.jpg` y `audio/`: 1080×1920, 15 s, en bucle (video y audio se quedan en el computador).
- `fuente/`: la animación con su motor congelado. Receta: `docs/estilos/temporada-video.md`.

Desde la raíz del repo:
```bash
node kit/herramientas/render.js proyectos/estaciones-bizzcut/versiones/navidad_v2_aprobada/fuente navidad/video_navidad.html <mudo.mp4> --cpu --workers 1
challenge/kit/sonido/.venv/bin/python proyectos/estaciones-bizzcut/versiones/navidad_v2_aprobada/fuente/navidad/sonido.py --video <mudo.mp4> <completo.mp4> <sin_musica.mp4>
```
Para otra campaña o una versión nueva, se copia `fuente/` a otra carpeta. El guion visto desde una cuenta sin historial tenía un hueco: no explicaba qué es el producto (ver la ficha, «Primero qué es»).

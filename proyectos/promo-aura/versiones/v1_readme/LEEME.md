# Promo de Aura · v1 (la del README)
**No se toca ni se sobrescribe.** Es la versión que se puso en la cabecera del README de Aura (`docs/aura/promo.webp`). Todavía falta que el dueño la apruebe: si pide cambios, van en `versiones/v2_…`, nunca encima.

- `promo_aura.mp4`: el máster, 1920×1080, 22,5 s, 30 fps, H.264 High 4.0, BT.709, sin audio (es para un README).
- `promo.webp`: el bucle del README, 880×496, 15 fps, 22,5 s, en bucle infinito (unos 2,9 MB).
- `fuente/`: la escena con el motor congelado (`fuente/kit/`: `pieza.css`, `pieza.js`, GSAP y el estilo interfaz-ampliada con sus fuentes, tal como estaban). Las imágenes de `fuente/img/original/` son las del repo de Aura (`docs/aura/` y `aura/aura_icon.svg`); `capas.py` fabrica los fondos vacíos.

Volver a sacarla, desde la raíz del repo:
```bash
kit/herramientas/turno.sh video node kit/herramientas/render.js proyectos/promo-aura/versiones/v1_readme/fuente promo.html <salida.mp4> --cpu --workers 1
ffmpeg -i <salida.mp4> -vf "fps=15,scale=880:-2:flags=lanczos" -c:v libwebp -q:v 72 -compression_level 6 -loop 0 -an <promo.webp>
```

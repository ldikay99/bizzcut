# La presentación del repo
`vitrina.html` fabrica un panel por sección con el motor de `kit/estilos/objeto-3d/estaciones/`. Las piezas reales están en `img/`.

- Regenerar todo: `./generar.sh`. Solo uno: `./generar.sh reels`.
- Cambiar una pieza: reemplaza su imagen en `img/` (9:16 a 540 px de ancho; 16:9 a 1100).
- Título, nota y posiciones: en `V`, dentro de `vitrina.html`.

El README muestra resultados reales y cómo empezar; nada de historia del repo ni conteos. Los videos en movimiento están en `clips/`, uno por plantilla y con su nombre. Para sacar uno nuevo desde un borrador (5 segundos a partir del segundo 6):

```bash
ffmpeg -ss 6 -t 5 -i borrador.mp4 -an -vf "fps=12,scale=300:-2:flags=lanczos" -c:v libwebp_anim -quality 62 -loop 0 docs/presentacion/clips/<plantilla>.webp
```

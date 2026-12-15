# Estilo objeto-render (objetos e imágenes con luz real)

Es la evolución de **objeto-3d** para imágenes fijas. Los objetos se modelan por código y Blender (Cycles) calcula la luz: rebotes de color, reflejos, acero, vidrio, silicona, sombras y desenfoque de lente. Por eso parecen hechos por un modelo de imagen, pero se controla cada detalle: el logo y los textos salen exactos, y el mismo objeto se repite igual en todas las piezas.

**Estado:** creado el 2026-12-14 a partir de la pieza amarilla que le encantó al equipo. Primera tanda en `proyectos/objetos-render/`, pendiente de aprobación.

**Cuándo usar cada uno:** imagen fija u objeto suelto → objeto-render. Video o animación → objeto-3d (CSS), porque aquí cada foto tarda minutos.

## Reglas
- Siguen las de `objeto-3d.md`: nunca personas, un beneficio por pieza, fondo saturado, Claude en chico.
- **Un color por foto.** Fondo de un solo color, sin degradado pintado: el degradado lo hace la luz. Objeto en negro, crema y un acento que contraste con el fondo.
- **Colores probados:** amarillo `#FFCC00`, naranja `#FF4A12`, violeta `#5B2BFF`, rosado `#FF2E74`, azul `#1FB8FF`, verde `#00B894`. Acento naranja `#FF5200`.
- **Mezcla de materiales en cada objeto:** algo mate, algo brillante, algo de metal y un punto de luz. Con un solo material se ve plano.
- **Cantos siempre redondos** (bisel). Un canto vivo delata el 3D barato.
- **Composición:** un protagonista grande y de 1 a 3 objetos chicos flotando a distinta distancia, los de adelante un poco desenfocados. No tapar la pantalla ni el logo con tarjetas.
- **PNG transparente solo si lo piden.** La entrega normal es la imagen con su fondo.

## Lo que falló y cómo se arregló
| Se veía | Causa | Solución |
|---|---|---|
| Naranja rosado, amarillo pálido | Vista de color AgX/Neutral con mucha luz | Vista `Standard` y emisión baja (0.3 a 1.2) |
| Pared café o gris detrás | El fondo no recibía luz | `halo`: luz que solo ilumina el fondo |
| Objeto teñido o con manchas de color | El halo se reflejaba en él | Light linking (ya viene en `estudio()`) |
| Acero gris y opaco | No había nada que reflejar | `destello(punto, normal)` |
| Aristas en formas infladas | Tapa abombada por anillos | `derretir(objeto)` |
| PNG suelto teñido | El color del fondo rebota | Modo `solo`, con estudio neutro |

## Archivos (`kit/estilos/objeto-render/`)
- `instalar.sh`: una sola vez, unos 900 MB.
- `r3d.py`: el estudio. Materiales (`plastico`, `brillante`, `goma`, `metal`, `cromo`, `vidrio`, `luz`), formas (`prisma`, `torno`, `tubo`, `esfera`, `aro`, `calco`, `restar`, `derretir`), luces (`estudio`, `softbox`, `destello`), `camara`, `en_cuadro` (pone un objeto en un punto de la foto) y `sacar`.
- `objetos/`: `consola`, `microfono`, `camara_cine`, `claqueta`, `play`, `tijeras`, `audifonos`, `celular`, `onda`. Todos aceptan colores.
- `calcos/`: lo impreso en los objetos (letras, pantallas), en HTML.
- `piezas/`: `escenas.py` (la foto 3D), `textos.html` (titular y tarjetas) y `montar.sh` (los une). Cambiar un texto no pide repetir el render.

```bash
cd kit/estilos/objeto-render
.venv/bin/python probar.py microfono /tmp/m.png                      # vista rápida, unos 30 s
.venv/bin/python probar.py microfono m.png 1400 1750 128 solo        # PNG transparente
.venv/bin/python piezas/escenas.py minutos foto.png 1 128 && piezas/montar.sh minutos foto.png final.jpg
```

## Para un objeto nuevo
1. Escribe la función en `objetos/` con piezas simples: casi todo sale de `prisma` (contorno + canto redondo) y `torno` (perfil que gira).
2. Agrégalo a `V` en `probar.py` y míralo en chico con 24 muestras. Corrige antes de subir la calidad.
3. Final con 128 muestras. Revisa un recorte al 100 %.

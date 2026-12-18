# ig-dg5c · reel de ganchos (réplica del formato + diseño de sonido)

Referencia: un reel vertical de una editora de video (33,1 s, 1080×1920, 60 fps). En `ref/`, fuera del repo.
Lo que más importa aquí es el **diseño de sonido**: el reel no tiene voz hablada; suena un coro suave de la música y, encima, un efecto por cada golpe de imagen.

## Qué se midió (kit/oido)
- `oido/sin_voz.wav`: Demucs separa el coro (voz.wav) del resto.
- `oido/efectos.png` y `oido/efectos.json`: 62 efectos en 33 s (1,9 por segundo): impactos graves con glitch en cada título grande, whooshes de aire en los cortes al naranja, clics y pops en iconos e insignias, risers antes de cada destello.
- Cortes de imagen: 7,95 · 10,25 · 15,05 · 21,5 · 24,45 · 26,3 · 27,6 · 32,5 s.

## Estructura
| Tramo | Imagen | Sonido |
|---|---|---|
| 0 – 3 | brochazo amarillo, HERRAMIENTAS letra a letra, + y ×, píldora que se llena | impacto + glitch, whoosh, pops, clic |
| 3,3 – 7,9 | contador 19 000 → 1 000 000, «vistas», Reels | impacto, ticks de contador, riser + sub + golpe del millón, pops |
| 7,95 – 10,25 | naranja: icono 1, cursor, clic → chispas, «gancho visual» | whoosh + impacto de corte, clic, brillo, glitch de trama |
| 10,25 – 15 | rayos x → persona, cita que se escribe | glitch, teclado suave |
| 15 – 21,5 | icono 2 → guion (destello), icono 3 con insignias → anzuelo, cajas amarilla y cian | whoosh de aire, riser, brillo, clics, pops, impacto |
| 21,5 – 27,6 | combo, RESULTADO, primer plano con rayas de luz, GRABAR | pop, impacto, whoosh de aire, riser + sub |
| 27,6 – 32,5 | amarillo: cerebro, órbitas, emojis, «en los primeros 3 segundos» | whoosh, brillo, pops, moneda |
| 32,5 – 33,1 | vuelta a la persona, POR ESO, destello invertido | whoosh, glitch |

## Archivos
- `reel.html`: la réplica (HTML + GSAP). Persona: tomas generadas con Nano Banana (`gen/p_*.png`), una presentadora inventada; fondos y objetos también generados (`gen/`). Para tu toma: cambia las `<img class="toma">` o usa `hoja_video.py`.
- `sonido/cues.json`: la hoja de cues (un cue por golpe de imagen). `sonido/receta.json`: los sonidos elegidos por el oído.
- Salidas en `salida/`: `ganchos_replica.mp4` (video con sonido), `comparativa.mp4` (original | réplica) y `comparar_sonido.png`.

## Rehacer el sonido
```bash
O=~/.cache/bizzcut/oido/bin/python
$O ../../kit/oido/oido.py disena sonido/cues.json oido/sin_voz.wav sonido/receta.json
$O ../../kit/oido/oido.py mezcla sonido/receta.json salida/sfx.wav --dur 33.1
```
Para cambiar un sonido, pon `"usar": "/ruta/al/archivo.wav"` en el cue; para subirlo o bajarlo, `"db"`.

## v2 (2026-12-18): títulos detrás de la persona y con color del original
- **Capas:** como en el original, los títulos grandes (HERRAMIENTAS, el contador, RESULTADO, GRABAR, POR ESO) van **detrás** de la presentadora y la cabeza muerde la parte baja de las letras.
  - Capa `#detras` (z 3): los títulos.
  - Capa `#recorte` (z 4): las mismas tomas recortadas (`gen/p_*_rec.png`, hechas con `foto.py recorta --entera`), con el mismo movimiento que su toma.
  - Los textos chicos ("Reels", "combo", "qué") siguen delante.
- **Color medido en el original:** degradado #f9c11c → #f58c14 → #f25a0a, con filo claro arriba a la izquierda (`drop-shadow(-2px -2px 0)`), canto oscuro abajo a la derecha y sombra corta. Antes era crema → marrón con halo, y se veía apagado.
- La pastilla "me ayudaron" pasó a naranja con letra blanca, como el original.
- El sonido es el mismo `salida/sfx.wav`.
- Salidas:
  - `salida/ganchos_replica_v2.mp4`
  - `salida/comparativa_ab_v2.mp4`
- La v1 sigue en `salida/ganchos_replica.mp4`. El HTML anterior está en `versiones/v2_detras/reel_antes.html`.

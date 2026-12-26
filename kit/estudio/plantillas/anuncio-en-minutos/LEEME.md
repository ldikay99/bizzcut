# Anuncio en minutos

Plantilla de 18 segundos, sin sonido, en vertical (1080×1920) y horizontal (1920×1080). Muestra una venta completa: la tarjeta de lo que vendes, la compra, el conteo, el «se agotó» y el cierre con la palabra para comentar.

Sirve para boletas, productos, cupos de un curso, reservas o cualquier cosa que se compra en un paso.

«Palco» y «Luna Nueva» son inventados. Cambia todos los datos por los tuyos y usa solo cifras reales.

## Qué cambiar: solo `pieza.json`

| Campo | Qué es |
|---|---|
| `formato` | `9x16` o `16x9`. Cada uno tiene su propia composición. |
| `estilo`, `estilos` | La combinación de colores. Puedes agregar la tuya con cinco colores; `noche` (fondo del conteo) es opcional. |
| `marca` | Nombre y `logo` (SVG o PNG sin fondo). `logo_sobre_color` es opcional: la versión para fondos de color. |
| `tipografia` | `familia` (Inter, Outfit, Archivo, Bricolage…) o `archivo` con tu letra. |
| `objeto` | `forma` del metal: `flor`, `trebol`, `nudo`, `aro`. O `imagen`: la foto recortada de tu producto. |
| `gancho`, `tarjeta`, `compra`, `conteo`, `agotado`, `papelito`, `cierre` | Los textos de cada escena. |
| `tiempos` | Segundos de más para una escena. Con 0, el video espera lo necesario para leer cada frase. |

Las rutas de los archivos son relativas a `pieza.json`.

## Un pedido listo para pegar

> Usa la plantilla `anuncio-en-minutos` para mi negocio. Cambia solo `pieza.json`. Me llamo «Horno de Barro», vendo cajas de pan a $38.000 y el logo está en `logo.png`. Colores: naranja #D9480F, verde oscuro #1E4D3A y crema. Usa `pan.png` como objeto. Gancho: «Sale la primera caja». Quiero que comenten PAN. Revisa la pieza, corrige lo que avise y muéstrame los cuadros antes de exportar.

## Cómo se ve y se exporta

```
node kit/estudio/estudio.mjs revisa <carpeta>
node kit/estudio/estudio.mjs hoja   <carpeta>
node kit/estudio/estudio.mjs final  <carpeta> --estilos naranja
node kit/estudio/estudio.mjs final  <carpeta> --formato 16x9
```

## Qué no tocar

`base.js`, `escena.js`, `movimiento.js`, `objetos.js` y `colores.js` guardan la composición, la luz y el movimiento. Si un texto no cabe, la plantilla lo ajusta o avisa: acorta el texto en vez de mover la escena.

Para verla: abre `video.html?ver=1` con el servidor del estudio. Acepta `&formato=16x9`, `&estilo=naranja` y `&pieza=<ruta>`.

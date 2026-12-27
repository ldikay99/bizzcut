# Pantallas en movimiento

Plantilla de unos 22 segundos, muda, con 80 efectos de sonido listos para ponerle, en vertical (1080×1920) y horizontal (1920×1080). Las pantallas de varios productos se apilan, se vuelven cuadros de luz y terminan en la palabra para comentar.

Sirve para lanzar una app, mostrar un portafolio, presentar varias páginas web o anunciar un servicio que hace productos digitales.

«Debut» y las doce pantallas son inventadas. Pon tus capturas y usa solo datos reales.

## Qué cambiar: solo `pieza.json`

| Campo | Qué es |
|---|---|
| `formato` | `9x16` o `16x9`. Cada uno tiene su propia composición. |
| `estilo`, `estilos` | La combinación de colores. Trae `violeta`, `verde` y `ambar`; puedes agregar la tuya. |
| `marca` | Nombre y `logo` (SVG o PNG sin fondo). |
| `tipografia` | `familia` (Inter, Outfit, Archivo, Bricolage…) o `archivo` con tu letra. |
| `anio` | La palabra y el número que ruedan al comienzo. |
| `frases` | Lo que se lee en cada escena. `giro`, `clave` y `un` se arman con cuadros: usa una sola palabra corta. |
| `cierre` | La llamada, la palabra para comentar (3 a 8 letras) y la frase final. |
| `pantallas` | Las ventanas. Doce es lo mejor; con menos, se repiten. |
| `tiempos` | Segundos de más para una escena. Con 0, el video espera lo necesario para leer cada frase. |

### Tus capturas

En cada pantalla agrega `"imagen": "capturas/inicio.png"`. Lo ideal es 1600×1000 o más; se ve completo el ancho desde arriba. Con `"logo": "mi-logo.png"` cambias también su icono.

Sin `imagen`, la plantilla dibuja una con sus textos y colores, según `tipo`: `portada`, `panel`, `tienda`, `agenda`, `mapa`, `chat`, `musica`, `tablero`, `lectura`, `galeria`, `curso` o `anillo`. `"fondo": "oscuro"` la vuelve oscura.

Las rutas de los archivos son relativas a `pieza.json`.

## Un pedido listo para pegar

> Usa la plantilla `pantallas-en-movimiento` para mi estudio. Cambia solo `pieza.json`. Nos llamamos «Tres Ventanas» y el logo está en `logo.svg`. Pon mis capturas, que están en la carpeta `capturas`, una por pantalla, con el nombre de cada proyecto. Colores: verde #0B7A4B y amarillo #F2C230. Quiero que comenten VENTANA. Revisa la pieza, corrige lo que avise y muéstrame los cuadros antes de exportar.

## Cómo se ve y se exporta

```
node kit/estudio/estudio.mjs revisa <carpeta>
node kit/estudio/estudio.mjs hoja   <carpeta>
node kit/estudio/estudio.mjs final  <carpeta> --estilos verde
node kit/estudio/estudio.mjs final  <carpeta> --formato 16x9
```

## Ponerle los sonidos

```
node kit/estudio/estudio.mjs revisa <carpeta>
python <carpeta>/sonido/pon_sonidos.py mi-video.mp4
```

Son 80 sonidos, uno por cada cosa que pasa: teclas, ventanas que caen cada vez más fuerte, ráfaga de cámara, fuego. Si tus frases alargan una escena, se corren solos. Se hicieron mirando la versión vertical.

La primera vez baja las grabaciones y las guarda en tu equipo. De dónde sale cada una: `sonido/grabaciones.json`. La música no viene: ponla al publicar, más baja que los efectos.

## Qué no tocar

Los archivos `.js` guardan la composición, la luz y el movimiento: `vertical.js` y `horizontal.js` son las escenas de cada formato. Si un texto no cabe, la plantilla lo ajusta o avisa: acorta el texto en vez de mover la escena.

Para verla: abre `video.html?ver=1` con el servidor del estudio. Acepta `&formato=16x9`, `&estilo=verde` y `&pieza=<ruta>`.

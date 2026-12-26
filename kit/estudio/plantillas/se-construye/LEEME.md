# Se construye

Plantilla de 30 segundos, sin sonido. Alguien pide algo en un chat y se arma por etapas delante de los ojos: plano, excavación, estructura, muros, redes, vidrios, acabados, muebles, patio y cierre de noche con la palabra para comentar.

Sirve para constructoras, arquitectos, remodelaciones, locales y cualquier cosa que se arme por partes (un quiosco, un stand, un mueble grande).

«Casa Nogal» y «Quiosco Alba» son inventados. Pon tus datos y usa solo cifras reales.

## Qué cambiar: solo `pieza.json`

| Campo | Qué es |
|---|---|
| `formato` | `9x16`, `4x5`, `1x1` o `16x9` |
| `marca` | Nombre, `logo` (SVG o PNG sin fondo) y cuenta |
| `colores` | Chat, plano y palabra resaltada |
| `tipografia` | Opcional: `titulos` y `chat`, con la ruta de tu letra |
| `chat` | El pedido, renglón por renglón, y la respuesta |
| `tiempos.escribir` | Segundos en que se escribe el pedido. Súbelo si es largo |
| `plano` | Nombre del archivo, espacios y medida del frente |
| `textos` | Las frases. Entre `*asteriscos*` va lo resaltado |
| `obra` | Qué se construye (abajo) |
| `colores_obra` | Fachada, piso, madera, telas, agua… Alrededores: `tierra`, `pasto`, `follaje`, `tejas` y `vecinas` (muros de las casas vecinas). Con tonos apagados se ven más reales |
| `brillo` | 1 es normal; menos, más oscuro |
| `variantes` | Otras versiones: solo lo que cambia |

### `obra`

- `pisos`: 1 o 2. `ancho`: de 9.6 a 13.2 metros.
- `interior`: `vivienda` o `cafe`. `patio`: `piscina` o `plaza`.
- `revestimiento`: `listones`, `ladrillo`, `piedra` o `pintura`. `piso`: `porcelanato` o `entablado`.
- `piezas`: cosas tuyas que se suman a la obra.

### Para armar otra cosa

Pon `"tipo": "piezas"` en `obra` y describe cada parte en `piezas`. `ejemplo-piezas.json` es un quiosco completo hecho así.

`{ "etapa": "columnas", "orden": 0.2, "centro": [-3, 2, 1], "medida": [0.18, 3.2, 0.18], "color": "#7d5233", "material": "madera", "entra": "cae" }`

- Medidas en metros: ancho, alto y fondo. El centro del terreno es `[0, 0, 0]`; la tercera cifra crece hacia la cámara. Deja lo que armes dentro de unos 8 × 5 × 6 metros.
- `etapa`, en orden: `cimiento`, `placa1`, `columnas`, `placa2`, `cubierta`, `muros`, `redes`, `ventanas`, `acabados`, `piso`, `muebles`, `patio`. `orden` va de 0 a 1 dentro de la etapa.
- `entra`: `cae`, `sube`, `corre_x`, `corre_z` o `brota`.
- `forma`: `caja`, `cilindro`, `esfera` o `blanda`. `material`: `madera`, `entablado`, `metal`, `concreto`, `ladrillo`, `piedra`, `pintura`, `tela`, `plastico` o `luz`.
- `giro` en grados. `alumbra` (de 0.5 a 2) la vuelve lámpara.

## Un pedido listo para pegar

> Usa la plantilla `se-construye` para mi negocio. Cambia solo `pieza.json`. Me llamo «Taller Roble», hago locales de un piso y el logo está en `logo.png`. Colores: verde #1F6F54 y crema. Pon interior de café, plaza con mesas, ladrillo y piso de madera. El pedido del chat: «Necesito un local para una panadería de barrio». Quiero que comenten LOCAL. Revisa la pieza, corrige lo que avise y muéstrame los cuadros antes de exportar.

## Cómo se ve y se exporta

```
node kit/estudio/estudio.mjs revisa <carpeta>
node kit/estudio/estudio.mjs hoja   <carpeta>
node kit/estudio/estudio.mjs final  <carpeta>
```

## Qué no tocar

`motor3d.js` (luz, sombra y materiales), `obra.js` (etapas y cámara), `capas.js` (chat, plano y frases) y `pieza.js`. Si la revisión dice que una frase no se alcanza a leer, acórtala.

Para probar otros datos: `video.html?pieza=ejemplo-piezas.json`. También acepta `&formato=1x1` y `&estilo=B`. Necesita un computador con tarjeta gráfica, y exportar tarda: cada cuadro se calcula con luz real.

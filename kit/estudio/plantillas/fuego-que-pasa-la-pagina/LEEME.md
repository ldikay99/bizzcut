# Fuego que pasa la página

Plantilla vertical (1080×1920), sin sonido, de unos 30 segundos. Un cliente escribe de noche: se enciende un fósforo. Nadie le contesta y se apaga. El papel se quema y detrás aparece tu producto, que atiende, agenda, recuerda y vuelve a escribir. Cierra con la palabra para comentar.

Sirve para lo que evita perder clientes: un asistente que contesta, una agenda, una recepción, un CRM.

Candil, su logo, sus clientes y sus precios son **inventados**. Cambia todo por lo tuyo y no muestres nada que tu producto no haga.

## Qué cambiar: solo `pieza.json`

| Campo | Qué es |
|---|---|
| `estilo` | `B` de noche, solo alumbra el fuego (la principal). `A` de día, la llama es una vela. `C` cada pantalla es una hoja que se quema. |
| `negocio` | `nombre`, `cuenta`, `logo` y `simbolo` (SVG o PNG sin fondo). `chispa`: en qué punto del símbolo prende la luz de la caja, de 0 a 1 desde arriba a la izquierda. `logo_en_claro`: `true` si tu logo es oscuro, para que se lea en el cierre. |
| `colores` | `papel`, `tinta`, `caja` (la de fósforos), `marca` (tarjetas oscuras) y `confirma`. `marca` y `confirma` llevan letra blanca: usa tonos oscuros. |
| `estilos` | El fondo y el color de los títulos de cada estilo. |
| `tipografia` | Tus letras (WOFF2 o TTF). |
| `apertura`, `espera`, `silencio` | Las frases del fósforo y lo que dice la caja. |
| `clientes` | Ocho. El primero es el que atienden; el segundo, el que se queda callado. |
| `pantallas` | Los textos de cada tarjeta y la foto. La hora de `cita` debe ser la del primer horario y estar en el segundo renglón de `horas`; su día, el tercero de `dias`. |
| `cierre` | Lo que va antes de la palabra, la palabra y lo que va después. |
| `tiempos` | Segundos de más por escena. Con 0, cada escena dura lo que se tarda en leerla. |

Las rutas de tus archivos se cuentan desde `pieza.json`. Un `\n` en un texto de tarjeta obliga a cambiar de renglón.

## Un pedido listo para pegar

> Usa la plantilla `fuego-que-pasa-la-pagina` para mi negocio. Cambia solo `pieza.json`. Me llamo «___», mi cuenta es ___ y vendo ___. El logo está en `logo.svg`, el símbolo en `simbolo.svg` y la foto en `foto.jpg`. Mis colores son ___ y ___. Quiero que comenten ___. Inventa los nombres de los clientes y no prometas nada que no te dije. Pasa la revisión, corrige lo que avise y muéstrame los cuadros antes de exportar.

## Cómo se ve y se exporta

```
node kit/estudio/estudio.mjs revisa <carpeta>
node kit/estudio/estudio.mjs hoja   <carpeta>
node kit/estudio/estudio.mjs final  <carpeta> --estilos B
```

La dirección acepta `?estilo=A`, `?escala=.5` y `?pieza=<ruta>`. Solo está compuesta en vertical. El fuego se calcula cuadro por cuadro: necesita un navegador con WebGL2 y las quemas tardan más que el resto.

## Usar las piezas en otro video

Están en `modulos/` y se pueden usar por separado. `k` es el contexto de un lienzo de 1080×1920 y `t`, el segundo.

| Pieza | Archivo | Cómo se llama |
|---|---|---|
| Llama | `llama.js` | `prende(k, x, y, alto, t)` |
| Papel que se quema y deja ver lo de atrás | `incendio.js` | `incendio('id', cuadro, { focos, papel, dur, capas, luz })` devuelve el lienzo ya compuesto |
| Humo y brasa | `humo.js` | `humo(k, x, y, alto, t)`, `brasa(k, x, y, radio, calor)` |
| Tarjetas con volumen y luz de fuego | `tarjetas.js` | `losa`, `pon`, `arde` y `mundo`, explicadas al comienzo del archivo |
| Fósforo y pared de noche | `noche.js`, `fosforo.js` | `noche(k, t, fuerza, lugar)` |
| Caja de fósforos | `caja.js` | `creaCaja(etiqueta)` y `fotoCaja(caja, pose, cuadro)` |

Se apoyan unas en otras: copia la carpeta `modulos/` entera e importa solo la que necesites.

## Qué no tocar

`modulos/` guarda la composición, la luz y el movimiento. Si un texto no cabe, la plantilla lo achica y la revisión avisa: acorta el texto en vez de mover la escena.

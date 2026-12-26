# Plantilla: todo cambia, menos tú

**Para qué sirve:** muestra cómo han cambiado cosas que todos conocen (la luz, los mapas, el dinero), y que quien mira sigue haciendo su trabajo a mano. Después entra tu solución, funcionando. Sirve para cualquier negocio que quite trabajo repetido. De 18 a 28 segundos, muda, vertical y horizontal.

Farola, su logo, sus cuentas y los nombres de clientes son **inventados**. Cambia todo por lo tuyo y no anuncies nada que tu servicio no haga.

## Qué cambiar
Solo `pieza.json`. Las rutas de tus archivos se cuentan desde ese archivo. Lo que va entre `*asteriscos*` sale en el color de resalte. Un texto puede ser una frase o una lista: cada parte entra por su cuenta.

| Campo | Qué es |
|---|---|
| `marca` | `nombre`, `logo` (SVG o PNG) y `color`. El logo se arma solo en metal, por partes. Si es ancho y ya trae el nombre, no se repite debajo; para decidirlo tú, `"logo_trae_nombre": true` o `false`. Sin logo, `icono` |
| `entrada` | `texto`, la primera frase, y `fotos`, las que pasan rápido (de 4 a 8). Sin `fotos`, usa las de los temas |
| `temas` | de 2 a 5. Cada uno, `palabra` (corta) y de 2 a 6 `fotos`, de lo antiguo a lo de hoy |
| `problema` | `texto` y `foto` son opcionales y van juntos. Después, `mensajes`, `hoja` o los dos |
| `problema.mensajes` | `texto`, el mensaje que se repite; `de`, los nombres; `textos`, lo que se lee arriba |
| `problema.hoja` | `titulo`, `color`, `notas` (lo que se anota), `desde` y `hasta` (las horas del reloj), `textos`, y `nombres` si no hay mensajes |
| `solucion` | `giro` (la frase que da la vuelta), `presenta` (la que va antes del logo), `cliente`, `sello` (la etiqueta de quien contesta), `icono` (sin él salen las chispas de la IA) y `pasos` |
| `cierre` | `sigue`, `cuenta`, `otras` (hasta 3) y `llamada` |
| `colores` | opcional: `resalte`, `claro` y `papel` |
| `variantes` | otros juegos de datos. Se elige con `"estilo": "B"` |

**Fotos.** Una ruta, o `{ "archivo": "fotos/mi-foto.jpg", "foco": [0.5, 0.4, 1.2] }`: el punto que debe quedar en el centro, de 0 a 1, y cuánto acercarla. Hay 519 libres: `node kit/fotos/fotos.mjs busca "tren antiguo" --vertical`. En `problema.foto`, si es un ojo, `"reflejo": 0.07` pone los mensajes en la pupila (el número es su tamaño); el `foco` va en la pupila.

**Los pasos.** De 2 a 4, en el orden que quieras. Todos llevan `texto`, de una palabra.

| `tipo` | Qué lleva |
|---|---|
| `conversacion` | `mensajes`: hasta 4, como `{ "cliente": "…" }` o `{ "negocio": "…" }` |
| `calendario` | `titulo`, `dias` (tres), `cita` (`dia` de 1 a 3, `hora`, `nombre`) y `confirma` |
| `seguimiento` | como la conversación, con `aviso`: «Un mes después» |
| `imagen` | tu foto o captura en `archivo`, con `foco`. Opcionales: `toca` (`[x, y]`, dónde se toca), `cambia` (la imagen que aparece al tocar) y `confirma` |

El fondo, los paneles y los botones salen de `marca.color`. Con un color oscuro la letra es blanca; con uno claro, negra.

## Con voz
Sin voz, cada texto dura lo que tarda en leerse. Con voz, los textos caen cuando suenan:
```json
"voz": { "archivo": "voz.mp3", "palabras": "voz.json", "desde": 0 }
```
- **`palabras`:** un archivo o una lista con el segundo de cada palabra: `[["Todo", 0.2], ["cambia", 0.5]]`, `[{ "word": "Todo", "start": 0.2, "end": 0.45 }]` o `[{ "p": "Todo", "d": 0.2, "h": 0.45 }]`. `desde` es el segundo del audio en que empieza el video.
- **Los textos de la pantalla y la voz dicen lo mismo, en el mismo orden.** `revisa` avisa cuál no encontró.
- **Para mover uno a mano:** `"tiempos": { "giro": [9.4, 10.1], "paso-2": 13.5 }`. Los nombres: `entrada`, `tema-1`…, `problema`, `mensajes-1`…, `hoja-1`…, `giro`, `paso-1`…, `marca`, `nombre`, `sigue`, `cuenta` y `final`.

El video sale mudo. Para unirlo con la voz (si `desde` no es 0, pon `-ss` y ese segundo antes del segundo `-i`):
```
ffmpeg -i final.mp4 -i voz.mp3 -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k con-voz.mp4
```

## Un pedido para tu IA
> Copia la plantilla `todo-cambia-menos-tu` a `proyectos/mi-video`. Mi negocio se llama ___, mi cuenta es ___ y le quito a mis clientes este trabajo repetido: ___. El mensaje que más se repite es «___». Mi solución hace tres cosas: ___, ___ y ___. Cambia solo `pieza.json`: usa mi logo `logo.png`, mi color ___ y tres temas con fotos de `kit/fotos` que tengan que ver con mi oficio. No prometas nada que no te dije. Pasa `revisa`, corrige lo que avise y muéstrame la hoja antes de exportar.

## Cómo se ve y se exporta
```
node kit/estudio/estudio.mjs nueva proyectos/mi-video --plantilla todo-cambia-menos-tu
node kit/estudio/estudio.mjs revisa proyectos/mi-video --formato 9x16,16x9
node kit/estudio/estudio.mjs hoja proyectos/mi-video
node kit/estudio/estudio.mjs final proyectos/mi-video --formato 9x16,16x9
```
Sale en otros idiomas con `idiomas` (`kit/estudio/LEEME.md`, «Otro idioma»). Probada en inglés; en árabe se leen bien las frases, pero los chats y la hoja conservan su lado.

## Qué no tocar
Los `.js`, `video.html` y `letras/`: ahí están el movimiento y la luz. `revisa` dice qué texto queda chico, sin contraste, sin tiempo o fuera de la zona segura, y qué archivo falta.

La página usa el motor en `/kit/…`, así que se abre desde el servidor de BizzCut, no con doble clic.

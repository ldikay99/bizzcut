# Plantilla: una persona explica

**Para qué sirve:** una persona cuenta un problema y su solución mirando a la cámara, con los gráficos alrededor. Vertical, 30 segundos, mudo. Viene con un avatar y se cambia por tu grabación.

Canasto, su logo, su cuenta y los nombres de clientes son **inventados**. Cambia todo por lo tuyo y no anuncies nada que tu servicio no haga.

## Qué cambiar
Solo `pieza.json`. Las rutas de tus archivos se cuentan desde ese archivo.

| Campo | Qué es |
|---|---|
| `marca` | `nombre`, `logo` (SVG o PNG sin fondo; si es solo un símbolo, sale con el nombre al lado) y `cuenta` |
| `palabra` | la que la gente comenta. Corta: hasta 8 letras |
| `persona` | el avatar o tu video (abajo) |
| `cliente` | el caso que se sigue en las tarjetas: `nombre`, `icono` y `color` |
| `escenas` | los textos y las tarjetas de cada escena. El orden y los `id` no cambian |
| `colores` | `acento` manda en letras y tarjetas. Los demás: `claro` (letras blancas), `papel`, `tinta`, `hecho` (botón), `sofa`, `cojin`, `cortina` y `placa` (cierre) |
| `variantes` | otros juegos de color. Se elige con `"estilo": "B"` |

**Textos.** Cada texto de la lista tiene su sitio. Entre `*asteriscos*` sale en el color de acento. La letra va siempre a su ancho natural: si una frase es larga, se parte en renglones o baja de tamaño entera, y `revisa` avisa si queda chica. Pon una sola palabra fuerte por escena, de hasta 9 letras.

**Lo propio de cada escena**

| Escena | Qué lleva |
|---|---|
| `perdida` | `tarjetas`: dos nombres |
| `lugar-1` a `lugar-4` | dónde se pierden los clientes. `dibujo` es `{ "tipo": "icono", "icono": "correo", "color": "#c0392b" }`, `{ "tipo": "tabla", "titulo", "color", "filas" }` (la primera fila es el encabezado) o `{ "tipo": "notas", "lineas" }`. Cualquiera va en cualquier lugar |
| `quien` | `mensaje`: `linea`, `nota`, `estado`, `sello` |
| `etapa` | `columnas`: dos, con `nombre` y dos `tarjetas` cada una |
| `llamada` | `tarea`: `titulo`, `sello`, `icono`, `cuando`, `detalle`, `boton` |
| `ia` | `chat`: `cliente`, `nombre`, `icono`, `responde` |
| `cita` | `opciones`: cuatro, con `icono` y `texto`; `ficha`: `icono`, `cuando`, `detalle`, `estado` |

Los iconos son los de `kit/estilos/cine-producto/iconos/`, por su nombre, o un archivo tuyo (`"icono": "mio.svg"`). En `esfuerzo`, el segundo y el cuarto texto van dentro de la figura: hasta 11 letras.

## Cambiar la persona
Con el avatar puedes cambiar el color del suéter: `"avatar": { "ropa": "#93402a" }`. Para poner tu grabación:
```json
"persona": {
  "tipo": "video", "archivo": "yo.mp4", "desde": 0,
  "anclas": { "cabeza": [0.5, 0.32, 0.12], "hombros": [[0.24, 0.52], [0.76, 0.52]] },
  "posicion": [0, 0], "tamano": 1
}
```
- **`anclas`:** de 0 a 1 sobre el video, desde arriba a la izquierda, medidas en su primer cuadro. `cabeza` es el centro de la cara y la mitad de su ancho (como parte del ancho del video); `hombros`, el izquierdo y el derecho de la imagen. Con ellas la cara queda donde iba la del avatar y los textos se acomodan encima. Opcionales: `manoI`, `manoD` (donde se posan los iconos), `ojos` y `boca` (los recortes de la escena `ia`), como `[x, y]`.
- **Si la persona se mueve,** `anclas` puede ser una lista con su segundo: `[{ "t": 0, "cabeza": […], "hombros": […] }, { "t": 6.5, … }]`.
- **`posicion`** la mueve en píxeles (derecha, abajo), **`tamano`** la agranda y **`desde`** es el segundo de tu video en que empieza.

**Para que salga sentada en la sala, sin su fondo,** hay tres caminos:
1. **Fondo verde:** `"quitaColor": "#00b140"`, con el verde de tu video.
2. **WebM con transparencia.**
3. **Fondo normal:** con el motor de BizzCut instalado, `motor/.venv/bin/python proyectos/mi-video/recorta.py yo.mp4` (en Windows, `motor/.venv/Scripts/python.exe`). Deja `yo.ivf` y muestra el bloque `persona` con las anclas ya medidas, listo para pegar.

Con fondo normal y sin recortar, sale enmarcada como una tarjeta sobre la sala.

**Al grabar:** vertical, de frente, hasta la cintura o más abajo, con las manos dentro del cuadro y sin acercar la cámara. Donde el video corta el cuerpo, la imagen se funde a negro. Usa solo videos de quien te dio permiso.

## Los tiempos de tu voz
Cada escena dura lo que duraba con el avatar. Para que caiga con tu grabación, pon en cada una:
- **`dur`:** cuántos segundos dura. Es lo que va desde que empieza esa frase hasta que empieza la siguiente.
- **`tiempos`:** en qué segundo, contado desde el inicio de la escena, dices cada texto. Uno por texto.

```json
{ "id": "lugar-2", "textos": ["otro en", "*INSTAGRAM*"], "dur": 1.4, "tiempos": [0.1, 0.5] }
```
Los movimientos se estiran o se encogen solos. El video sale mudo: la voz se pone después, con la grabación empezando en `desde`.

## Un pedido para tu IA
> Copia la plantilla `persona-que-explica` a `proyectos/mi-video`. Mi negocio se llama ___, mi cuenta es ___ y resuelvo ___. Los lugares donde hoy se me pierden los clientes son ___. Cambia solo `pieza.json`: usa mi logo `logo.png`, mi color ___ y la palabra ___. La persona es `yo.mp4`: recórtala, mide sus anclas y pon `dur` y `tiempos` según lo que digo. No prometas nada que no te dije. Pasa `revisa`, corrige lo que avise y muéstrame la hoja antes de exportar.

## Qué no tocar
Los `.js`, `video.html`, `sala/`, `letras/` y `persona/`: ahí están el movimiento, la luz y el avatar. `revisa` dice qué texto queda chico, tapado, sin contraste, sin tiempo o fuera de la zona segura, y qué archivo falta.

Formato: solo `9x16`.

La página usa el motor en `/kit/…`, así que se abre desde el servidor de BizzCut, no con doble clic. `video.html?ver` la reproduce y `video.html?ver&t=3.2` la deja quieta en ese segundo.

# Plantilla: editar videos

**Para qué sirve:** vender un servicio que edita videos (de clientes, clases, recetas, recorridos). Alguien graba doce tomas malas hasta la noche, se las pide editar a la IA y el mismo video sale derecho, con subtítulos y con tu marca. Vertical, 28 segundos, mudo.

Toma Lima, su logo y su cuenta son **inventados**. Cambia todo por lo tuyo y no anuncies nada que tu servicio no haga.

## Qué cambiar
Solo `pieza.json`. Las rutas de tus archivos se cuentan desde ese archivo.

| Campo | Qué es |
|---|---|
| `marca` | `nombre`, `logo` (SVG o PNG sin fondo; si es solo un símbolo, sale con el nombre al lado) y `cuenta` |
| `palabra` | la que la gente comenta. Corta: hasta 8 letras |
| `colores` | `pared` manda en todo el video y `acento` va en los letreros. Los demás: `tinta`, `claro`, `carpeta`, `sello`, `visto`, `maquina`. El atardecer se calcula solo; para fijarlo, `tarde` con cinco colores, del más claro a la noche |
| `letra` | `archivo` (WOFF2 o TTF) y `peso`. Vacío: Outfit |
| `escenas` | los textos. El orden y los `id` no cambian. Las listas son líneas: si no caben, se reparten de nuevo |
| `dur`, en una escena | segundos. No hace falta: si hay más que leer, la escena espera sola |
| `objeto` | lo que la persona muestra: `cactus` (pincha), `taza` (quema) o `foto` con tu producto: `{ "tipo": "foto", "archivo": "producto.png" }`, sin fondo. `gota` es el color de la gota |
| `maquina.figura` | tu símbolo en SVG o PNG sin fondo, en vez del robot. Sale su silueta en un solo color: mejor uno con forma propia que un círculo lleno |
| `variantes` | otros juegos de color. Se elige con `"estilo": "B"` |

Siempre son doce tomas: si cambias «12 tomas», ya no coincide con lo que se ve.

## Cambiar la persona
Por defecto sale el avatar. En `persona.avatar` cambias `piel`, `pelo`, `ropa`, `delantal` y `aretes` (`false` para quitar esos dos), y `peinado`: `moño`, `corto` o `largo`.

**Una foto tuya,** recortada (PNG o WebP sin fondo), de frente y hasta la cintura:
```json
"persona": {
  "tipo": "foto", "archivo": "yo.png",
  "anclas": { "cabeza": [0.5, 0.23, 0.15], "hombros": [[0.2, 0.52], [0.8, 0.52]] },
  "posicion": [0, 0], "tamano": 1,
  "gestos": { "habla": "yo-hablando.png", "dormida": "yo-ojos-cerrados.png" }
}
```
- **`anclas`:** de 0 a 1 sobre la foto, desde arriba a la izquierda. `cabeza` es centro de la cara y radio (la mitad de su ancho, como parte del ancho de la foto); `hombros`, el izquierdo y el derecho de la imagen. Con ellas la persona queda donde iba el avatar y se inclina desde el cuello; los títulos suben si su cabeza llega más alto y el objeto se aparta de sus hombros.
- **`posicion`** la mueve en píxeles (derecha, abajo) y **`tamano`** la agranda. Los textos y el objeto la siguen.
- **`gestos`,** opcional: otra foto para `habla`, `feliz`, `molesta`, `grita` o `dormida`. Sin ellos se usa siempre la misma. Mismo encuadre, o con sus propias anclas: `{ "archivo": "…", "anclas": { … } }`.
- Una foto no mueve los brazos: en el cierre, el letrero se apoya en dos postes.

**Un video tuyo:** `"tipo": "video", "archivo": "yo.mp4"`, más `"desde": 2` para empezar en el segundo 2. Mismas anclas, medidas en su primer cuadro. Para que salga recortado: WebM con transparencia, o fondo verde y `"quitaColor": "#00b140"` (también sirve en fotos). Con fondo normal sale enmarcado como una tarjeta. Si se acaba, va y vuelve.

Usa solo fotos y videos de quien te dio permiso.

## Un pedido para tu IA
> Copia la plantilla `editar-videos` a `proyectos/mi-video`. Mi negocio se llama ___, mi cuenta es ___ y edito videos de ___. Cambia solo `pieza.json`: usa mi logo `logo.png` y mis colores ___ y ___, la persona es `yo.png` (mide sus anclas) y la palabra para comentar es ___. No prometas nada que no te dije. Pasa `revisa()`, corrige lo que avise y muéstrame la hoja antes de exportar el video.

## Qué no tocar
Los `.js` y `video.html`: ahí están el movimiento, la luz y los tiempos aprobados. `revisa()` dice qué texto queda pequeño, tapado, sin contraste o sin tiempo, y qué archivo falta.

Formatos: hecha para `9x16`. En `4x5`, `1x1` y `16x9` se ve la misma escena con otro encuadre; no se recompone.

La página usa el motor en `/kit/…`, así que se abre desde el servidor de BizzCut, no con doble clic. `video.html?ver` la reproduce y `video.html?ver&t=3.2` la deja quieta en ese segundo.

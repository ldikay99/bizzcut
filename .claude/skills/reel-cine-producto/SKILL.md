---
name: reel-cine-producto
description: Hace un reel vertical cinematográfico de cualquier negocio, sin personas y sin programar, con objetos que caen con peso, cámara continua y luz con intención. Sale mudo; el sonido, solo si lo piden. Úsala cuando pidan un video "de cine", "cinematográfico", "muy realista" o "que se construya solo", o cuando quieran mostrar varios problemas y una sola solución, o un producto que se arma por partes (hamburguesa, casa, mueble, caja de regalo).
---

# Reel cine-producto

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Ficha: `docs/estilos/cine-producto.md` (reglas y lista de revisión). Campos de `pieza.json`: `kit/estilos/cine-producto/LEEME.md`. Muestras: `kit/estilos/cine-producto/referencia.jpg` y `referencia_etapas.jpg`.

**Solo se toca `pieza.json`.** Si para lograr el pedido tienes que cambiar el código del kit, para y dilo: o el pedido es de otro estilo, o a la plantilla le falta algo que se arregla para todos.

`CINE` es `node kit/estilos/cine-producto/cine.mjs`. Funciona igual en Mac, Windows y Linux.

## 1. Entender
Preguntas, como máximo tres y con tu propuesta puesta (`docs/preguntas.md`). Lo que no puedes inventar: qué vende, qué debe hacer quien lo ve y, si hay logo, el archivo. Lee `proyectos/<cliente>/marca/MARCA.md` si existe.

Elige el formato: **¿ordena un enredo?** `caidas`. **¿tiene partes que se arman?** `etapas`.

## 2. Guion en tabla, y juicio
Antes de abrir el kit, escribe la tabla: segundo, qué se ve y qué se lee. Después juzga **cada fila** con cuatro preguntas. Si alguna falla, la fila se cambia o se quita; no se defiende.

| Pregunta | Mal | Bien |
|---|---|---|
| ¿**Llama**? ¿Alguien que no conoce la marca se queda? | «Bienvenidos a la innovación» | «¿Las citas de tu clínica viven en cuatro sitios?» |
| ¿**Se entiende sin sonido** y a la primera? | «Todo fluye» | «¿Alguien canceló? Ves el hueco al momento.» |
| ¿**Es verdad** y se puede comprobar? | «El mejor de la ciudad» | «Carne a la brasa.», si es a la brasa |
| ¿**Se ve lo que se dice**? | «Ahorra tiempo» sobre un logo | La cita entrando sola en la lista |

Quien lee tiene prisa: gancho de 3 líneas cortas o menos, una palabra por objeto, dos líneas por toma, y entre 14 y 25 segundos en total. Si el texto sirve para cualquier empresa, no sirve para esta.

## 3. Montar
```bash
CINE nueva proyectos/<p> --como clinica        # caidas · o hamburguesa / casa para etapas
CINE revisa proyectos/<p>                      # errores, avisos y el guion con sus segundos
```
El ejemplo es el punto de partida, no la pieza: cambian textos, color, objetos, tomas, mesa y **maqueta** (el resultado que se levanta al final: elige lo que el cliente gana, no el logo otra vez). Los logos y capturas van en `proyectos/<p>/marca/`. Pantallas de un producto: capturas o video reales; la `lista` dibujada es para ejemplos o para cuando no hay pantalla que mostrar, y sus datos no pueden pasar por reales.

## 4. Fotogramas clave antes de animar
```bash
CINE fotos proyectos/<p>
```
Mira la hoja y después **cada foto por separado**. Es el storyboard: enséñasela a quien la pidió **antes** de gastar tiempo en el video, porque cambiar aquí cuesta segundos. Aprobada, copia el proyecto y saca de 2 a 4 variantes de las mismas tomas (color, mesa, luz o maqueta); elige la persona.

## 5. Medir y hacer el borrador
```bash
CINE mide proyectos/<p>                        # cuánto va a tardar en ESTE computador
CINE borrador proyectos/<p> --tramo 0-6        # primero un tramo; después entero, sin --tramo
```
Di el tiempo medido antes de empezar algo largo. `mide` da tres tiempos en «etapas»: borrador, `final --rapido` y `final`. En un computador sin tarjeta gráfica el final completo puede tardar muchas horas: usa `--rapido` o déjalo de noche. Si se corta, repite la orden y sigue donde iba.

## 6. Revisar fotograma a fotograma
```bash
python kit/herramientas/revisar.py proyectos/<p>/salida/borrador_1.mp4
ffmpeg -v error -ss 3 -t 1 -i proyectos/<p>/salida/borrador_1.mp4 proyectos/<p>/salida/_trabajo/v_%03d.png
```
Saca **todos** los fotogramas de cada golpe, cada cambio de palabra y el cierre, y míralos en orden con la «Lista de revisión» de la ficha. Escribe qué encontraste, con su segundo. «No vi nada» sin haber mirado los fotogramas no es una revisión.

El video sale mudo. **Solo si pidieron sonido,** añade `--sonido` a `borrador` y `final` (método **pendiente de aprobación**, `docs/sonido-por-capas.md`): un sonido por acción que el ojo mira, el del objeto que se ve, máximo 3 por segundo, nada en las palabras ni en la llamada a la acción:
- Lee los avisos y la lista `borrador_1.md` con el video al lado.
- Si piden «más sonidos», busca qué acción se mira y no suena, y añade **ese**. Ni capas ni fondos.
- Si algo no encaja, cambia la grabación; no le sumes otra. `CINE sonido proyectos/<p> --video borrador_1` prueba el sonido nuevo sin repetir la imagen.
- **Pide que una persona lo oiga** antes de darlo por aprobado. Las medidas no dicen si un sonido encaja.

## 7. Corregir y entregar
Corrige en `pieza.json`, vuelve a sacar solo el tramo que cambió y compáralo con el anterior. Cuando esté limpio:
```bash
CINE final proyectos/<p>                       # 1080×1920, 30 fps, mudo; con --sonido solo si lo pidieron
```
### Versiones
- **Cada entrega lleva número nuevo** (v1, v2, v2b, v3…). Nunca se reemplaza ni se borra una entregada, tampoco si la rechazaron: a veces se prefiere la anterior.
- Cada `borrador` o `final` completo se guarda solo en `proyectos/<p>/versiones/vN/` con el siguiente número libre, su `pieza.json`, `marca/` y el motor que usó. Los tramos no cuentan. Para una variante, `--version v2b`.
- Al enseñar un video di su número. No edites nada dentro de `versiones/`: su `LEEME.md` dice cómo repetirla o seguir desde ella.

Después `revision-final` y `texto-publicacion`. Entrega la ruta completa, qué revisaste y qué no pudiste comprobar (si no puedes oír, dilo).

## Si algo no está instalado
`CINE instala blender` (solo «etapas») y `CINE instala sonido` (solo si pidieron sonido). Si lo pidieron y falta el banco, el video sale mudo y lo avisa: instálalo antes de entregar. Pide un solo sí para todo lo que falte (`CLAUDE.md`, «Si falta algo, se instala»).

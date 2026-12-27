# Estudio: de una idea a la hoja, con datos

Una pieza es una carpeta con `pieza.json` (y su logo o sus fotos). Se escriben datos, no programas; corregir es cambiar un dato. Funciona igual en Windows, Linux y macOS. El contrato con el exportador está en `CONTRATO.md` y lo que se exige, en `docs/criterio.md`.

## El camino, si es tu primera pieza
1. **Crea la carpeta** a partir de la plantilla más parecida (`salon-de-belleza`, `tienda-en-linea` o `taller-de-confianza`; son negocios inventados; con una persona grabada, `antes-y-despues`). Cada una tiene su `referencia.jpg`: así se ve una hoja buena:
   ```bash
   node kit/estudio/estudio.mjs nueva proyectos/mi-video --plantilla salon-de-belleza
   ```
2. **Edita `pieza.json`:** propósito, marca, textos y datos. Es el único archivo que se toca. `node kit/estudio/estudio.mjs ayuda` muestra todo lo que puedes poner.
3. **Revisa.** Dice la escena, el campo y cómo se arregla. Corrige y repite hasta que no quede ninguna ✗:
   ```bash
   node kit/estudio/estudio.mjs revisa proyectos/mi-video
   ```
4. **Saca la hoja y las variantes,** ábrelas como imagen y pásales la lista de `docs/criterio.md`, sección 7:
   ```bash
   node kit/estudio/estudio.mjs hoja proyectos/mi-video --variantes A,B,C
   ```
5. **Muéstralas y espera.** La persona aprueba la hoja y elige la variante; tú puedes recomendar, no elegir. Anota lo elegido en `"estilo"`. Si combina («la A con el cierre de la B»), pon el estilo de A y en esa escena `"composicion"` con la letra que `revisa --estilo B` muestra para ella (color y letra son siempre los de toda la pieza). Vuelve a pasar `revisa`.
6. **Exporta.** Un borrador para ver el movimiento y, si está bien, el final:
   ```bash
   node kit/estudio/estudio.mjs borrador proyectos/mi-video
   node kit/estudio/estudio.mjs final proyectos/mi-video
   ```

El video sale mudo. Para Instagram, 30 s como máximo: los tiempos salen de lo que tarda en leerse cada escena, y si la pieza se pasa, `hoja` y `revisa` avisan y dicen cuáles son las más largas. Se acorta quitando palabras, no bajando `dur`.

## Órdenes
| Orden | Opciones |
|---|---|
| `hoja` | `--estilo B`, `--formato 16x9`, `--t 0.5,3.2` (segundos sueltos, con su desenfoque y su transición), `--ancho 400`, `--variantes A,B,C` |
| `variantes` | `--estilos A,B,C` o por nombre, `--escenas 1,4,10`, `--formato` |
| `revisa` | `--estilos A,B,C` y `--formato 9x16,1x1` (o `todos`). Sale con error si queda alguna ✗; los avisos (·) se miran y se deciden |
| `borrador`, `final` | `--tramo 0-8`, `--formato 9x16,16x9`, `--estilos A,B`; aceptan varias carpetas y las sacan a la vez |
| `final` | `--calidad maxima`: de 4 a 5 veces más pesado, para archivar o volver a editar. Sin ella sale liviano, listo para publicar |
| `idiomas` | `--a en,ru,zh`: saca los textos para traducirlos. Después, `--idiomas en,ru,zh` en `revisa`, `hoja`, `variantes`, `borrador` y `final` |
| `mide` | cuánto rinde este computador |
| `ayuda` | todas las escenas, composiciones, datos, objetos y estilos |

### Plantillas con dibujo propio
Se manejan con las mismas órdenes y también se cambia solo `pieza.json`; sus campos están en el `LEEME.md` de cada una.

| Plantilla | Qué es |
|---|---|
| `editar-videos` | Un personaje 3D (o tu foto o tu video) pasa de una tarde de tomas malas a un video listo |
| `lo-mismo-todo-el-dia` | Contestas lo mismo todo el día y la IA lo hace por ti. Fondo blanco, un color vivo y objetos 3D. Dos looks: `A` y `C` |
| `se-construye` | De un pedido en un chat a la obra terminada, por etapas y en 3D: plano, excavación, estructura, acabados, muebles y noche. Casa, local o cualquier cosa que se arme por partes |
| `fuego-que-pasa-la-pagina` | Un fósforo se apaga porque nadie contestó; el papel se quema y detrás aparece tu producto atendiendo. Fuego, humo y papel quemado, también como piezas sueltas |
| `te-escribio-de-noche` | Un cliente escribe de noche, nadie contesta y se va con otro; entra el producto y ese mismo cliente queda atendido. Después, qué más hace, cómo se conecta con un QR y la palabra para comentar. Para negocios que atienden por chat. 20 a 30 s, vertical, dos variantes |
| `varias-en-una` | De 2 a 5 cosas que hoy se pagan o se hacen por separado caen como bloques de vidrio; una línea de luz dibuja la solución, se ve funcionando y todo se recoge en el bloque de la marca. Programas, servicios, oficios o planes. Vertical, horizontal y cuadrado |
| `persona-que-explica` | Una persona explica un problema y su solución, con textos y tarjetas alrededor. Viene con un avatar y se cambia por tu grabación desde `pieza.json`; se ajusta sola a tu voz y trae 67 efectos de sonido. Solo vertical |
| `todo-cambia-menos-tu` | Fotos de lo antiguo a lo de hoy (la luz, los mapas, el dinero) y quien mira sigue contestando y anotando a mano. Se apaga, enciende en el color de la marca y la solución trabaja en tres pasos: conversación, calendario, seguimiento o tu propia imagen. El logo se arma en metal. Muda o siguiendo tu voz. 18 a 28 s, vertical y horizontal |
| `anuncio-en-minutos` | Un producto o evento sale a la venta, se compra y se agota. Vertical y horizontal |
| `pantallas-en-movimiento` | Letras de puntos, pantallas y luz sobre negro, para lanzamientos. Vertical y horizontal |

Para hacer una nueva: `CONTRATO.md`, «Una pieza con su propia página».

La carpeta de la pieza puede estar en cualquier parte del disco, no solo dentro de BizzCut. Todo queda en `salida/` con número (`hoja_v1`, `hoja_v2`…): nunca se pisa ni se borra nada.

## pieza.json
Esto ya es una pieza completa:
```json
{
  "titulo": "Citas solas",
  "proposito": "La dueña de un salón ve que cada mensaje se vuelve una cita, y comenta CITA.",
  "estilo": "violeta",
  "marca": { "nombre": "Salón Mirla", "logo": "logo.svg", "icono": "tijeras", "cuenta": "@tumarca" },
  "escenas": [
    { "tipo": "gancho", "textos": ["Te escribieron", "*a las 9:40*"], "datos": { "objeto": { "tipo": "reloj", "hora": "9:40" } } },
    { "tipo": "chat", "datos": { "mensajes": ["¿Tienen cita mañana?", "Sí. ¿A las 10:00 o a las 3:00?"], "confirma": "Cita apartada" } },
    { "tipo": "cierre", "textos": ["Tu agenda,", "*siempre abierta*"], "datos": { "palabra": "CITA" } }
  ]
}
```
| Campo | Qué es | Si falta |
|---|---|---|
| `proposito` | Quién mira, qué se lleva y qué hace después | avisa |
| `tipo` | `generado`, `persona` o `mixto` | `generado` |
| `formato` | `9x16`, `16x9`, `1x1`, `4x5`. Cada uno se recompone, no se recorta | `9x16` |
| `estilo` | uno de los siete | `violeta` |
| `variantes` | qué estilos son A, B y C: `["violeta", "contraluz", "punto"]` | los elige, distintos |
| `comun` | datos que comparten todas las escenas de un tipo: `{ "edicion": { … } }` | |
| `marca` | `nombre`, `logo`, `icono`, `cuenta`, `colores: { principal, acento }` | nombre con icono |

**Cada escena**

| Campo | Qué es | Si falta |
|---|---|---|
| `tipo` | ver la tabla de abajo | obligatorio |
| `textos` | una frase, una lista de líneas, o `{ titular, abajo, apoyo, accion }` | |
| `datos` | lo propio del tipo | |
| `composicion` | `"B"` la fija en todos los estilos; `{ "punto": "A" }`, solo en ese | la elige: cambia entre escenas y entre estilos |
| `dur` | segundos | lo que tarda en leerse |
| `tono` | `base`, `vivo` (fondo de color) o `noche` | `base` |
| `camara` | `quieta`, `acerca`, `aleja`, `lado`, `orbita`, `sube` | `lado` |
| `transicion` | `corte`, `latigo`, `sube`, `luz`, `cinta`, `zoom`, `apaga`, `hoja` | la del estilo |
| `nota` | lo que se lee debajo del cuadro en la hoja | la composición |

**Dentro de un texto:** `*acento*` (cursiva o color), `==resaltado==`, `~suave~`. Se pueden juntar: `==*todo el día*==`.

Si algo está mal escrito, la orden dice la escena, el campo y cómo se arregla.

## Escenas
| Tipo | Para | Datos |
|---|---|---|
| `gancho` | la primera frase | `objeto`, o `tarjetas: [{ icono, texto }]`, de 3 a 5 |
| `titular` | una frase y un objeto | `objeto` |
| `chat` | un mensaje que se responde | `mensajes` (cliente y negocio se turnan), `nombre`, `confirma` (lo que quedó hecho: sale debajo, y con su objeto si queda sitio) |
| `antesdespues` | lo de antes y lo de ahora | `antes` y `despues: { texto, icono }` |
| `lista` | cosas que se cumplen | `items` (de 2 a 5; con `valor` si tienen precio), `total` |
| `cifra` | un número | `cifra`, `de` (para el anillo) |
| `producto` | la pantalla | `imagen` (captura real) o `pantalla: { titulo, filas, destaca }` |
| `rafaga` | de 3 a 6 palabras de golpe; en la hoja salen todas juntas | `iconos`, uno por palabra |
| `cierre` | marca, frase y «Comenta PALABRA» | `palabra` |
| `edicion` | la misma toma de una persona, cruda y editada, con textos encima y una vitrina debajo | `toma`, `texto`, `tiempos`… (ver «Con una persona») |
| `propia` | lo nuevo | `archivo` |

**Efectos listos:** fuego, papel que se quema, ráfaga de fotos, logo de metal o de vidrio, letras 3D y de oro, bloques, línea de luz, cuadritos, contador de puestos, papelitos y QR. También van en `tipo`, `transicion` y `filtro`. Míralos en `efectos.jpg` y copia el fragmento de `EFECTOS.md`.

**Objetos:** `caja`, `bolsa`, `telefono`, `letrero`, `calendario`, `globo`, `reloj`, `cifra`, `campana`, `tijeras`, `icono`, `ficha`, `logo`, `foto`, `bombillo`, `modelo` (un `.glb` propio). Se piden con `{ "tipo": "caja", "icono": "visto" }`. Los iconos están en `kit/estilos/cine-producto/iconos/`. Un icono que encierra una figura (corazón, camión) sale con volumen; uno de puras líneas (herramienta, visto) va plano sobre una placa, porque extruido parece roto.

## Estilos
`violeta` (estudio claro), `contraluz` (bermellón y turquesa), `punto` (noche, con un punto de luz sobre una conversación en relieve), `ventana` (sol, amarillo y azul), `brasa` (vidrio oscuro y luz cálida), `fucsia` (fucsia, cobalto y amarillo), `papel` (hojas al sol). Cambiar de estilo cambia también la composición, y vuelve a acomodar y a medir cada texto.

## Con una persona: antes y después
```bash
node kit/estudio/estudio.mjs nueva proyectos/mi-antes --plantilla antes-y-despues
```
Pon tu video en la carpeta y su nombre en `comun`: vale cualquiera que abra ffmpeg (celular, cámara, horizontal, cuadros variables). Las órdenes lo preparan solas la primera vez, en `salida/_tomas/`. Pensada para `9x16`; en los demás formatos el conjunto se achica, no se recompone.
```json
"comun": { "edicion": { "toma": { "archivo": "toma.mp4", "desde": 0, "anclas": { "cabeza": [0.5, 0.32, 0.25], "hombros": [[0.25, 0.53], [0.76, 0.53]] } } } },
"escenas": [
  { "tipo": "edicion", "dur": 2.2, "textos": ["esta", "*Versión*", "usa la misma", "toma cruda"], "datos": { "texto": "seleccion", "tiempos": [0.1, 0.2, 0.5, [1.5, 1.7]] } },
  { "tipo": "edicion", "dur": 3.4, "textos": { "titular": ["comenta", "*ESTILO*", "@tumarca"], "accion": ["comenta"] }, "datos": { "texto": "seleccion", "logo": true } }
]
```
- **`comun`** son datos que comparten todas las escenas de un tipo. Cada escena puede cambiarlos. La toma y la vitrina siguen de largo al pasar de una frase a otra.
- **Anclas** (opcionales, de 0 a 1 sobre el video: `[x, y, radio]` de la cabeza y los dos hombros): la luz de color respeta la piel y el acercamiento va a la cara.
- **La versión editada** la hace el motor con dos luces de color; se cambian con `luz: { izq, der, arriba }`. Si ya tienes la tuya, `despues: { "archivo": "editada.mp4" }`.
- **Tiempos:** en qué segundo de la escena entra cada línea; una lista dentro, para cada palabra. Sin ellos, los pone el estilo.
- **Lo demás:** `pantallas` (`muestrario`, `linea`, `ajustes` o tu propio `archivo`), `iconos` (hasta 3), `destello`, `zoom`, `rotulos`, `vitrina`. `ayuda` los explica.

**Estilos de texto** (`"texto"`): `seleccion`, `contorno`, `dorada`, `firma`, `ovalo`, `brasa`, `mano`, `subraya`, `acento`, `letras`, `barrido`, `sube`, `cartel`, `pluma`, `hielo`, `menuda`. La línea fuerte va entre `*asteriscos*`; las de antes y las de después toman su propia letra. `color` cambia la fuerte. Sirven en cualquier pieza: desde una escena `propia` se importan de `escena/estilos_texto.js` (`cargaLetrasTexto`, `componeTexto`, `pintaTexto`).

## Otro idioma
La misma pieza sale en los idiomas que quieras. Diseño, colores, objetos y movimiento no se tocan; `pieza.json` tampoco.
```
node kit/estudio/estudio.mjs idiomas proyectos/salon --a en,ru,zh          # 1. saca los textos
#                                                                            2. la IA llena "va" en idiomas/en.json, ru.json y zh.json
node kit/estudio/estudio.mjs revisa  proyectos/salon --idiomas en,ru,zh    # 3. mide y dice qué acortar
node kit/estudio/estudio.mjs hoja    proyectos/salon --idiomas en,ru,zh    # 4. se mira
node kit/estudio/estudio.mjs final   proyectos/salon --idiomas en,ru,zh    # 5. un video por idioma: final_en_v1.mp4…
```
El idioma se escribe por su nombre o su código (`ruso` o `ru`). Con `es,en` sale también el original. Si la pieza no está en español, ponle `"idioma": "en"`.

**El archivo de traducción** trae cada texto una sola vez, dónde sale y cuánto cabe:
```json
{ "donde": "02 antesdespues", "dice": "Se llena sola", "cabe": "2 renglones de 12 letras", "va": "It fills itself" }
```
- `va`: lo que diría una persona de ese idioma, no palabra por palabra. Una frase en lista puede llevar más o menos líneas si dice «las que quieras».
- `"igual": true` si debe quedar como el original. Un espacio (`" "`) quita ese texto en ese idioma.
- `"del kit"`: palabras que pone el motor, como «Antes» o «Comenta».
- Si el mismo texto debe decir algo distinto en un sitio, se agrega otra fila con `"solo": "escenas.3.*"`.
- `cambia`, fuera de `textos`: `{ "escenas.3.dur": 3.4 }` cambia cualquier dato solo en ese idioma. `revisa` lo llena cuando tiene que alargar una escena.
- Si cambias el original, corre `idiomas` otra vez: conserva lo traducido y pide solo lo nuevo.

**Qué hace solo:** parte los renglones como manda cada escritura, deja más o menos segundos según se lee, pone las cifras como se escriben allá y, si el texto es largo, usa otro renglón, alarga la escena o baja la letra hasta el mínimo de `docs/criterio.md`. Si ni así cabe, `revisa` dice qué texto es y cuántas letras le sobran.

| Idiomas | Cómo están |
|---|---|
| Inglés, ruso, chino, árabe | Probados en una pieza completa, en varios estilos, en vertical y horizontal |
| Francés, polaco, vietnamita, griego, japonés, coreano, tailandés, hindi, hebreo | Probados con una pieza corta |
| Los demás de esos alfabetos | Usan lo mismo; no se han probado uno por uno |
| Otros alfabetos | Salen con las letras del catálogo y `revisa` avisa que no están probados |

Antes de publicar en un idioma que nadie del equipo lee, pídele a alguien que lo lea.

- En árabe y hebreo los textos, chats y tarjetas van de derecha a izquierda. Las pantallas de ejemplo dentro de los objetos no se voltean.
- De las plantillas con dibujo propio, `anuncio-en-minutos` y `pantallas-en-movimiento` están probadas en chino y árabe. En las otras cuatro, `revisa` avisa que hay que mirarlas.
- La voz y lo que diga una persona siguen en su idioma: `revisa` lo recuerda.
- Pide todos los idiomas en la misma orden: se hacen a la vez y sale más rápido que de a uno. Cada idioma se dibuja completo; guardar los cuadros sin texto no sirve, porque el texto va impreso en los objetos, con su luz y su sombra, y las escenas cambian de duración.
- Las monedas y los horarios no se convierten: «$60.000» pasa a «$60,000», no a otra moneda.
- Una pieza creada antes de esto desde una plantilla con dibujo propio tiene su copia del código viejo: `revisa` lo dice.

## Letras
Cada estilo trae la suya. Para cambiarla, en `pieza.json`:
```json
"letras": { "titulo": "Playfair Display", "apoyo": { "archivo": "mi-letra.ttf" }, "datos": { "familia": "Oswald", "peso": 600 } }
```
Los papeles son `titulo`, `acento` (lo que va entre `*asteriscos*`), `apoyo` y `datos`; el que no se nombra queda como estaba. Sirve cualquier familia de `kit/letras/LEEME.md`, por su nombre, o un archivo que esté junto a `pieza.json`.

Si a la letra le faltan caracteres del idioma, entra sola otra de carácter parecido (gruesa con gruesa, serif con serif) para lo que falte. Se cargan solo los archivos que se usan, con su peso real. `revisa` avisa si la familia no tiene el peso pedido y da error si ninguna trae un carácter: nunca salen cuadritos vacíos.

## Qué mide `revisa`
Dibuja los cuadros y mide: tamaño de letra ya en perspectiva, contraste por tramos en el peor momento, tiempo de lectura, llamada quieta 2 s, texto que se mueve, textos encimados, tapados por un objeto (dice cuál) o fuera de la zona segura, símbolos de marcado a la vista y cruces entre escenas que dejen el cuadro casi vacío. No juzga si la idea es buena ni si el cuadro es bonito: eso se mira en la hoja.

## Escena propia
Para lo que ningún tipo cubre. En `pieza.json`: `{ "tipo": "propia", "archivo": "escena.js", "textos": ["Abrimos", "*a las 8:00*"], "dur": 3 }`, y el archivo al lado:
```js
// escena.js, junto a pieza.json. Todo sale del segundo t: nada de Math.random, relojes ni estado.
export async function crea(e) { await e.fondo({ sep: 2 }); e.titular(e.d.textos.titular, e.zona); await e.objeto({ tipo: 'caja' }, { x: 160, y: 900, w: 760, h: 760 }); }  // opcional: luz, objetos y textos del kit
export function dibuja(ctx, t, { W, H, T, tramo, sale }) { /* encima, en 2D */ }  // opcional
```
Con usar una de las dos basta. `e.zona` es la zona segura; `e.mueve(t => …)` anima; todo se mide en píxeles del formato. Lleva fondo, luz, transiciones, hoja y `revisa` como las demás, salvo lo que dibujes en 2D, que `revisa` no puede medir. Ejemplo completo: `pruebas/escena_propia/`.

## Cuánto tarda
Cada cuadro se dibuja según lo que se mueve: si está quieto, con las pasadas mínimas; si algo cruza rápido, con una por cada 3,5 píxeles de recorrido, para que el desenfoque salga liso y sin copias. Depende solo del segundo, así que el mismo cuadro sale siempre igual. Los textos quietos no se vuelven a dibujar. `borrador` va a 540 px y con 2 pasadas como máximo: en los movimientos rápidos se ven copias que en `final` no están.

La primera vez que se abre una pieza en 3D se compilan sus sombreadores; quedan guardados en la carpeta temporal del sistema y las siguientes hojas arrancan antes. Las cifras de antes y después están en `exporta/LEEME.md`.

### Una página propia que no tarde
Si tu página arma sombras y desenfoque sumando muchas fotos con la luz corrida, casi todo el tiempo se va ahí. `escena/pasadas.js` trae lo que usa el motor. Con eso, 40 o 56 fotos por cuadro quedan en 12 o 14 cuando nada corre:
```js
import { conRebajas, recorrido, pasadas, disco, abre, turno, corre } from '/kit/estudio/escena/pasadas.js';
conRebajas(R);   // una vez, con tu renderizador y sombras PCFShadowMap: leer sombras abiertas cuesta la mitad
const n = pasadas(recorrido({ raiz: escena, cam, mueve, a: t, b: t + obturador, ancho, alto }));   // mueve(t) coloca las cosas
for (let i = 0; i < n; i++) {
  mueve(t + obturador * i / n);
  const q = disco(i, n); luz.position.copy(centro).addScaledVector(X, q.x * radio).addScaledVector(Y, q.y * radio);
  abre(luz, radio * q.abre / distancia); turno([luz], i, n);   // cada foto trae abierta su parte de la sombra
  const [x, y] = corre(i); cam.setViewOffset(ancho, alto, x, y, ancho, alto);   // borde limpio
  /* dibuja en un destino con samples: 4 y súmalo × 1/n */
}
```
- Todo sale de lo que recibe: el mismo segundo da el mismo dibujo.
- Lo que después se desenfoca (un resplandor, una sombra suelta) se calcula a un cuarto del tamaño: sale igual.
- Ejemplos: `plantillas/editar-videos/motor.js` y `plantillas/fuego-que-pasa-la-pagina/modulos/lente.js`.

Cada escena arranca un instante antes de que se vea, para que al cruzar ya traiga algo. `rafaga` y `propia` no: empiezan en su segundo 0.

## Ampliar
- **Estilo:** un bloque de datos en `escena/estilos.js`.
- **Tipo de escena:** su archivo en `escena/tipos/`, una línea en `escena/tipos/index.js` y su ficha en `escena/catalogo.js`.
- **Estilo de texto:** un bloque en `escena/estilos_texto.js` (letra, tamaño, color y entrada de cada línea) y su nombre en `ESTILOS_TEXTO`, en `escena/catalogo.js`.
- **Objeto:** una función en `escena/objetos.js` que devuelva `{ g, w, h }`, y su nombre en `escena/catalogo.js`.
- **Pruebas:** `node kit/estudio/pruebas/escena.mjs --navegador` (unos 3 minutos: mide 50 escenas en los siete estilos; sin `--navegador`, un segundo). Para ver todo junto: `hoja kit/estudio/pruebas/escena_todas --estilo papel`. Idiomas y letras: `node kit/estudio/pruebas/idioma.mjs --navegador` (un minuto).

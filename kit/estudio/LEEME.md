# Estudio: de una idea a la hoja, con datos

Una pieza es una carpeta con `pieza.json` (y su logo o sus fotos). Se escriben datos, no programas; corregir es cambiar un dato. Funciona igual en Windows, Linux y macOS. El contrato con el exportador está en `CONTRATO.md` y lo que se exige, en `docs/criterio.md`.

## El camino, si es tu primera pieza
1. **Crea la carpeta** a partir de la plantilla más parecida (`salon-de-belleza`, `tienda-en-linea` o `taller-de-confianza`; son negocios inventados). Cada una tiene su `referencia.jpg`: así se ve una hoja buena:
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
| `mide` | cuánto rinde este computador |
| `ayuda` | todas las escenas, composiciones, datos, objetos y estilos |

Todo queda en `salida/` con número (`hoja_v1`, `hoja_v2`…): nunca se pisa ni se borra nada.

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
| `propia` | lo nuevo | `archivo` |

**Objetos:** `caja`, `bolsa`, `telefono`, `letrero`, `calendario`, `globo`, `reloj`, `cifra`, `campana`, `tijeras`, `icono`, `ficha`, `logo`, `foto`, `bombillo`, `modelo` (un `.glb` propio). Se piden con `{ "tipo": "caja", "icono": "visto" }`. Los iconos están en `kit/estilos/cine-producto/iconos/`. Un icono que encierra una figura (corazón, camión) sale con volumen; uno de puras líneas (herramienta, visto) va plano sobre una placa, porque extruido parece roto.

## Estilos
`violeta` (estudio claro), `contraluz` (bermellón y turquesa), `punto` (noche, con un punto de luz sobre una conversación en relieve), `ventana` (sol, amarillo y azul), `brasa` (vidrio oscuro y luz cálida), `fucsia` (fucsia, cobalto y amarillo), `papel` (hojas al sol). Cambiar de estilo cambia también la composición, y vuelve a acomodar y a medir cada texto.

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

Cada escena arranca un instante antes de que se vea, para que al cruzar ya traiga algo. `rafaga` y `propia` no: empiezan en su segundo 0.

## Ampliar
- **Estilo:** un bloque de datos en `escena/estilos.js`.
- **Tipo de escena:** su archivo en `escena/tipos/`, una línea en `escena/tipos/index.js` y su ficha en `escena/catalogo.js`.
- **Objeto:** una función en `escena/objetos.js` que devuelva `{ g, w, h }`, y su nombre en `escena/catalogo.js`.
- **Pruebas:** `node kit/estudio/pruebas/escena.mjs --navegador` (unos 3 minutos: mide 50 escenas en los siete estilos; sin `--navegador`, un segundo). Para ver todo junto: `hoja kit/estudio/pruebas/escena_todas --estilo papel`.

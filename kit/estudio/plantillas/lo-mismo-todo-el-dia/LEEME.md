# Lo mismo todo el día

Video de 28 a 30 s, sin cámara y sin sonido, para negocios que contestan siempre las mismas preguntas. Muestra el cansancio, presenta un asistente que responde y cierra con «comenta la palabra».

Un solo `pieza.json`, dos looks:

| `estilo` | Cómo se ve |
|---|---|
| `A` | Luz de estudio, blanco con un color vivo y un acento, muchos objetos y barridos con desenfoque |
| `C` | Contraluz, un disco de luz que viaja y un solo objeto enorme por escena |

«Tienda Lumo», sus precios, existencias, pedido y guía son inventados. Pon datos tuyos y verdaderos.

## Qué se cambia (solo en `pieza.json`)
- **`marca`**: logo en versión oscura, símbolo, cuenta y colores de cada look. El símbolo es una silueta de una sola pieza o de pocas: sale con volumen en la escena 7. Con dos colores se recalcula todo lo demás.
- **`textos`**: van en el orden del video. Cada lista lleva las mismas líneas que el ejemplo. En `respuesta`, `frente`, `otras` y `pie` salen en A; `cifra`, `tras` y `corto`, en C. `mensaje` y cada opción del letrero pueden llevar una o dos líneas.
- **`objetos`**: qué se ve en cada escena.
  - De la plantilla: `telefono`, `bolsa`, `despertador`, `arena`, `caja`, `vestido`, `camion`, `rollo`, `toldo` y, en `donde`, `pin`.
  - Del motor: `calendario`, `reloj`, `campana`, `tijeras`, `bombillo`, `foto`, `modelo` y más; `foto` pide `{ "tipo": "foto", "imagen": "mi-foto.png" }`.
  - Cualquier icono del kit por su nombre: `perro`, `pizza`, `casa`…
  - `"remate": "ninguno"` quita el toldo del cierre.
- **`tipografia`**: una letra del kit (`inter`, `archivo`, `anton`, `instrument-serif`) o la ruta de un archivo tuyo.
- **`tiempos`** (opcional): segundos por escena, por ejemplo `{ "gancho": 1.4 }`, o por look, `{ "A": { "gancho": 1.4 } }`. Si no lo pones, cada escena se alarga sola cuando tiene más que leer.

Un texto largo baja de tamaño y, si queda pequeño, la revisión lo dice. Nunca se corta.

## Pedido para una IA
> Adapta la plantilla `lo-mismo-todo-el-dia` a mi negocio: [qué vendo, a quién, qué me preguntan todo el día]. Cambia solo `pieza.json` y los archivos de logo y símbolo. Usa mis colores [principal] y [acento] y la palabra [PALABRA]. No inventes precios, cifras ni promesas: si falta un dato, pregúntame. Escoge objetos de mi negocio. Corre la revisión en A y en C, corrige los avisos y muéstrame la hoja antes de exportar.

## Cómo se ve y se exporta
```
node kit/estudio/estudio.mjs revisa <carpeta>
node kit/estudio/estudio.mjs hoja   <carpeta>
node kit/estudio/estudio.mjs final  <carpeta> --estilos A,C
```
Formatos: `9x16`, `4x5`, `1x1` y `16x9`. En los anchos la composición queda al centro.

## Qué no se toca
`video.html`, `motor/` y `looks/`: ahí están la luz, el movimiento y los cortes. El 3D gasta de 4 a 12 pasadas por cuadro según lo que se mueva (`motor/foto.js`); subirlas solo lo hace más lento.

# Subtítulos e insignias

El subtítulo es la firma del estilo. Cada bloque tiene **1 a 4 palabras** en hasta tres niveles:

| Nivel | Cómo se ve | Para qué |
|---|---|---|
| `relleno` | Inter 700 blanco, 58 px | las palabras de paso ("Acompáñame a") |
| `clave` | **Tinos (tipo Times) 700, degradado violeta**, se ajusta al ancho (92–210 px) y pisa un poco la línea de arriba | **la palabra con más peso** |
| `remate` | Inter 700, 44 px, debajo | lo que cierra la frase ("del país") |

## Cómo se escribe un bloque

```js
const R = (n, ws) => ({ nivel: n, palabras: ws });
const B = (t0, t1, lineas, extra = {}) => ({ t0, t1, lineas, ...extra });

B(3.12, 4.20, [
  R("clave",  [["odontólogos", 3.12]]),
  R("remate", [["del", 3.62], ["país", 3.80]]),
], { insignia: { icono: "diente", t: 3.16, t1: 3.86 } })
```

- `t0` y `t1`: cuándo aparece y cuándo se va el bloque. El `t1` de un bloque suele ser el `t0` del siguiente.
- Cada palabra lleva **su** segundo, sacado de `palabras.json`, y aparece justo cuando se dice.
- Tiempos en segundos **del reel cortado**.

## Opciones del bloque (el `extra`)

| Campo | Valor | Para qué |
|---|---|---|
| `invitado: true` | | habla el cliente o invitado: la primera línea va en **verde lima #AAE330** |
| `alinear: "zigzag"` | | relleno a la izquierda, clave al centro y remate a la derecha (cierres, frases cortas) |
| `abajo` | px de 1080×1920 | base del bloque. Sobre cámara, **fija para todo el reel**: `abajo: 1420` con `claveMax: 130`. No se mide la cara ni se achica: ella se mueve; tamaño y posición fijos |
| `x`, `y` | 0–1 del cuadro | posición sin `abajo`. En gráficos: `y: 0.15` |
| `modo` | `"aparecer"` (por defecto) o `"tenue"` | `tenue`: las palabras se ven al 35 % hasta que se dicen. Se usa en las escenas de gráficos |
| `ancho` | 0.52 por defecto | ancho máximo de la clave, como fracción del cuadro |
| `insignia` | objeto o lista | ver abajo |

## Zona segura de Reels, TikTok y Shorts

La interfaz de las redes tapa parte del video. Los límites (arriba 270, abajo 1440, derecha 940, izquierda 64, en 1080×1920) están en una sola tabla: `docs/06-piezas-html.md`, «Zonas seguras».

- `caso.js` mide cada subtítulo al crearlo. Si se sale, lo achica (si es más ancho que la zona) y lo mueve hacia adentro. Las medidas están en `CC.ZONA`.
- Las **escenas de gráficos** también tienen que caber: su contenido va dentro de la zona segura y por debajo de la franja de subtítulos.
- Las **insignias** van arriba, en un lugar fijo (`y: 0.22`), nunca encima de la cara.
- **Siempre se revisa con la zona marcada:** `python kit/herramientas/revisar.py salida/final.mp4 --zonas` pinta en rojo lo que tapa la interfaz.

## Cómo elegir la clave

- Es el **sustantivo o verbo con más peso**: automatizar, odontólogos, pendiente, responder. Nunca un artículo ni un conector.
- Una clave por bloque. Si hay dos palabras importantes, van en dos bloques.
- `transcribir.py` elige la palabra más larga que no sea vacía: es solo un punto de partida y **siempre hay que revisarla**.
- Los signos de pregunta van pegados a la palabra: `["IA?", 14.76]`. El "¿" va en la primera palabra del bloque.

## Insignias de vidrio

Aparecen con un pop, debajo de la clave, cuando se **nombra un objeto o lugar**:

```js
{ insignia: { icono: "whatsapp", t: 10.5, burbuja: "+99" } }
{ insignia: [ { icono: "diente", t: 3.16, t1: 3.86 },
              { icono: "colombia", t: 3.86, t1: 4.44, tam: 190, crece: { t: 4.18, s: 1.42, dy: -150 } } ] }
```

| Campo | Qué hace |
|---|---|
| `icono` | `whatsapp`, `robot`, `torta`, `diente`, `colombia` (silueta real, Natural Earth), **o** un `<svg>…</svg>` propio, **o** un emoji (`'<span style="font-size:96px">🎂</span>'`) |
| `t`, `t1` | cuándo entra y cuándo sale (por defecto, el `t1` del bloque) |
| `burbuja` | globo rojo ("+99") |
| `tam` | tamaño en px (168 por defecto) |
| `x`, `y` | posición (por defecto, centrada debajo del texto) |
| `crece: {t, s, dy}` | en `t` crece a `s` veces y sube `dy` px. Sirve cuando el texto se va y la insignia se queda sola |

Para una insignia **fuera de un subtítulo**, en una escena: `CC.insignia(tl, raiz, {icono, x, y, t, t1, burbuja, tam})`.

**Íconos nuevos:** se agregan a `ICONOS`, en `kit/estilos/caso-cliente/caso.js`. Tienen que ser SVG propios o de fuentes libres, como el mapa de Natural Earth, que es de dominio público. Nunca logos o stickers bajados de internet sin licencia, y nada con marca de agua.

## Errores que ya pasaron (no repetir)

- **La clave se veía antes de decirse.** El degradado va en cada palabra (`.clave .p`), no en la línea. Ya está resuelto en el CSS: no lo muevas.
- **Tildes y "g/j/p" cortadas en la clave.** Los `.p` de la clave llevan relleno y margen negativo, ya incluidos. Si cambias el tamaño a mano, revisa a resolución completa.
- **Bloques encimados.** Dos bloques nunca se cruzan en el tiempo: el `t1` de uno es menor o igual que el `t0` del siguiente.
- **Subtítulos de cámara encima de una escena de gráficos.** En esos tramos los subtítulos los pone la escena. Se sacan de `capa_subs.html`.

# Efectos listos
Fuego, metal, vidrio, letras con volumen y más, sin programar: se escriben en `pieza.json` como cualquier escena y se mezclan entre sí y con las del motor. Míralos en `kit/estudio/efectos.jpg`.

- Sirven en 9:16, 16:9, 4:5 y 1:1. Si no dices `dur`, cada uno dura lo que se tarda en leer.
- Los colores salen de la marca. Lo que va entre `*asteriscos*` sale en el color de acento.
- `revisa` avisa si falta un dato o un archivo, y `ayuda` los lista en la terminal.
- Los nombres de fotos y logos de aquí son de ejemplo: pon los tuyos en la carpeta de la pieza.
- Para sacar la hoja, igual que siempre: `node kit/estudio/estudio.mjs hoja <carpeta>`.

| Efecto | Va en | Qué hace |
|---|---|---|
| `fuego` | `"tipo"` | Un fósforo encendido alumbra la frase |
| `quema` | `"transicion"` | La escena es una hoja que se quema y deja ver la siguiente |
| `fotos` | `"tipo"` | Ráfaga de fotos con una palabra fija encima |
| `televisor` | `"filtro"` | Televisor viejo: líneas, franja, grano y colores corridos |
| `arma` | `"tipo"` | El logo se arma con piezas que llegan girando |
| `vidrio` | `"tipo"` | El logo enorme, de vidrio, con los cantos encendidos |
| `letras3d` | `"tipo"` | La frase se suelta en letras con volumen y la cámara las atraviesa |
| `oro` | `"tipo"` | Letras de oro con volumen que se levantan, brillan y pueden caer |
| `bloques` | `"tipo"` | Bloques de vidrio con icono que caen con peso sobre una mesa |
| `dibuja` | `"tipo"` | Una línea de luz dibuja tu imagen y la vuelve real |
| `cuadritos` | `"tipo"` | Una palabra o tu imagen hecha de cuadritos que se encienden |
| `puestos` | `"tipo"` | Un contador que llena puestos hasta el número |
| `papelitos` | `"tipo"` | Estallan papelitos y boletas con tu nombre alrededor de la frase |
| `qr` | `"tipo"` | Un código QR de verdad y el celular que lo lee |
| `tele` | `"transicion"` | Se apaga como un televisor viejo: raya, punto y la siguiente se enciende |
| `rebobina` | `"transicion"` | La imagen se rebobina con los colores corridos |

## Para mezclarlos
- **Tres o cuatro por pieza bastan.** Un protagonista por escena; entre dos efectos fuertes, una frase limpia (`titular`, `producto`, `lista`).
- **Un ejemplo que funciona:** `fotos` (lo que pasa) → `quema` → `arma` (el logo) → `cierre`.
- `fotos` y `letras3d` cortan seco con la que sigue, porque ya terminan en movimiento.
- Para que alguien escanee el código de verdad, usa `qr` en B: queda entero y quieto. No pongas el `filtro` encima.
- Las cifras de `puestos` y el enlace de `qr` son reales, del negocio.

## Transiciones y filtro
Van en la escena que **entra**:

```json
{ "tipo": "titular", "textos": ["Y ahora", "*sí*"], "transicion": { "tipo": "quema", "desde": "esquina" } },
{ "tipo": "titular", "textos": ["Se *acabó*"], "transicion": "tele" },
{ "tipo": "titular", "textos": ["Otra *vez*"], "transicion": "rebobina" },
{ "tipo": "gancho", "textos": ["Hace *años*"], "filtro": "televisor" }
```

| Transición | Dura | Datos |
|---|---|---|
| `quema` | 1,6 s | `desde`: hoja, centro, abajo, esquina, lados; `semilla`: número, otro dibujo del fuego |
| `tele` | 0,8 s | |
| `rebobina` | 0,7 s | |

## Escenas
### fuego
Un fósforo encendido alumbra la frase.

- **A:** la llama arde junto a la frase
- **B:** la llama se apaga y queda el humo; el remate entra al apagarse

Textos: titular; abajo (remate).

| Dato | Qué es |
|---|---|
| `apaga` | segundo en que se apaga (B) |
| `semilla` | número: otra llama distinta |

```json
{ "tipo": "fuego", "composicion": "A", "textos": ["Alguien", "te *escribió*"] },
{ "tipo": "fuego", "composicion": "B", "textos": { "titular": ["Se apagó"], "abajo": ["y nadie lo *vio*"] } }
```

### fotos
Ráfaga de fotos con una palabra fija encima.

- **A:** televisor viejo: destello y colores corridos en cada cambio
- **B:** limpio: corte seco y un empujón de cámara

Textos: titular: la palabra que se queda quieta (opcional).

| Dato | Qué es |
|---|---|
| `fotos` | ["foto.jpg", …] o [{ imagen, x, y, zoom }], de 3 a 12; x e y de 0 a 1 dicen qué parte se ve |
| `por_foto` | true: cada palabra de textos cambia con las fotos |
| `lugar` | arriba, medio (por defecto) o abajo: dónde va la frase, para no tapar una cara |

```json
{ "tipo": "fotos", "composicion": "A", "textos": ["Todo *cambia*"], "datos": { "fotos": ["cafe-azul.jpg", "escenario.jpg", "taco.jpg", "publico.jpg", "perro-ventana.jpg"] } },
{ "tipo": "fotos", "composicion": "B", "textos": ["Pruébalo"], "datos": { "fotos": ["palitos-pan.jpg", "taco.jpg", "parrilla.jpg", "trompo.jpg"] } }
```

### arma
El logo se arma con piezas que llegan girando.

- **A:** metal sobre negro
- **B:** con sus propios colores, sobre claro

Textos: titular; abajo (opcionales, debajo del logo).

| Dato | Qué es |
|---|---|
| `logo` | "otro.svg": otro archivo; si no, el de la marca (SVG o PNG; se separa solo por color y por manchas) |
| `icono` | un icono del kit en vez del logo |
| `acabado` | plata, oro o color (los colores del logo) |
| `fondo` | color de fondo |
| `arma` | segundos que tarda en armarse (1.2) |
| `tamano` | 1 = normal |
| `semilla` | número: otras entradas |

```json
{ "tipo": "arma", "composicion": "A", "textos": ["Palco"], "datos": { "logo": "simbolo.svg", "acabado": "oro" } },
{ "tipo": "arma", "composicion": "B" }
```

### vidrio
El logo enorme, de vidrio, con los cantos encendidos.

- **A:** la cámara se le acerca y la frase va encima
- **B:** entero y girando, con la frase debajo

Textos: titular (opcional).

| Dato | Qué es |
|---|---|
| `logo` | "simbolo.svg": mejor el símbolo solo, sin el nombre; si no, el logo de la marca |
| `icono` | un icono del kit en vez del logo |
| `luz` | color de los cantos; si no, el principal de la marca |

```json
{ "tipo": "vidrio", "composicion": "A", "textos": ["Pide un *deseo*"], "datos": { "logo": "simbolo.svg" } },
{ "tipo": "vidrio", "composicion": "B", "textos": ["Palco"], "datos": { "logo": "simbolo.svg", "luz": "#4aa8ff" } }
```

### letras3d
La frase se suelta en letras con volumen y la cámara las atraviesa.

- **A:** noche, como en un televisor viejo
- **B:** limpio, sobre el color de la marca

Textos: titular: de 1 a 6 palabras.

| Dato | Qué es |
|---|---|
| `vuela` | segundos del vuelo (0.8) |
| `fondo` | color de fondo (B) |

```json
{ "tipo": "letras3d", "composicion": "A", "textos": ["Nadie", "te *avisó*"] },
{ "tipo": "letras3d", "composicion": "B", "textos": ["Hazlo", "*hoy*"] }
```

### oro
Letras de oro con volumen que se levantan, brillan y pueden caer.

- **A:** renglones rectos: lo que va entre *asteriscos* es de oro
- **B:** la última línea va en arco, con un icono o un remate dentro

Textos: titular: de 1 a 3 líneas; en B, abajo (dentro del arco).

| Dato | Qué es |
|---|---|
| `cae` | true o false: al final las letras se sueltan y caen (en B caen si no dices nada) |
| `color` | color del metal; si no, oro |
| `icono` | un icono de metal dentro del arco (B) |
| `fondo` | color de la cortina |
| `imagen` | "foto.jpg" desenfocada en vez de la cortina |

```json
{ "tipo": "oro", "composicion": "A", "textos": ["Mírate en", "*ORO*"] },
{ "tipo": "oro", "composicion": "B", "textos": ["Hoy", "GRATIS"], "datos": { "icono": "regalo" } }
```

### bloques
Bloques de vidrio con icono que caen con peso sobre una mesa.

- **A:** caen y la frase queda arriba
- **B:** caen y la cámara se detiene en cada uno con su palabra

Textos: titular.

| Dato | Qué es |
|---|---|
| `cosas` | de 2 a 5: [{ icono o logo, palabra, color, tinta }]; la palabra es obligatoria en B |
| `mesa` | nogal, roble o negra |
| `hoja` | false quita la hoja de cuentas, el lápiz y la hojita que en B salta de un bloque a otro; "foto.jpg" pone la tuya |

```json
{ "tipo": "bloques", "composicion": "A", "textos": ["¿Tres programas para *un* local?"], "datos": { "cosas": [{ "icono": "recibo" }, { "icono": "billete" }, { "icono": "caja" }] } },
{ "tipo": "bloques", "composicion": "B", "textos": ["Todo aparte"], "datos": { "mesa": "roble", "hoja": false, "cosas": [{ "icono": "calendario", "palabra": "Turnos" }, { "icono": "recibo", "palabra": "Pedidos" }] } }
```

### dibuja
Una línea de luz dibuja tu imagen y la vuelve real.

- **A:** la imagen queda flotando, con la frase aparte
- **B:** se abre hasta llenar la pantalla, con la frase encima

Textos: titular (opcional).

| Dato | Qué es |
|---|---|
| `imagen` | "foto.jpg" o la pantalla de tu producto |
| `luz` | color de la línea; si no, el principal de la marca |
| `dibuja` | segundos que tarda en dibujarse |
| `x` | en B, de 0 a 1: qué parte queda al centro |
| `y` | en B, de 0 a 1 |
| `foto` | true o false, si no acierta: con foto dibuja las formas y con pantalla cada borde |
| `papel` | color de fondo si la imagen es transparente |

```json
{ "tipo": "dibuja", "composicion": "A", "textos": ["Lo abres y", "ves *todo*"], "datos": { "imagen": "panel.png", "luz": "#35d48a" } },
{ "tipo": "dibuja", "composicion": "B", "textos": ["Hecho a *mano*"], "datos": { "imagen": "cafe-canela.jpg" } }
```

### cuadritos
Una palabra o tu imagen hecha de cuadritos que se encienden.

- **A:** palabra blanca sobre negro
- **B:** palabra del color de la marca sobre claro
- **C:** tu imagen se forma con símbolos y se vuelve nítida

Textos: titular: en A y B, de 1 a 3 palabras, una por línea.

| Dato | Qué es |
|---|---|
| `imagen` | "foto.jpg" (C) |
| `x` | en C, de 0 a 1: qué parte se ve |
| `y` | en C, de 0 a 1 |
| `forma` | segundos que tarda en formarse (C) |
| `fondo` | color de fondo (A y B) |

```json
{ "tipo": "cuadritos", "composicion": "A", "textos": ["PERO", "*nadie*"] },
{ "tipo": "cuadritos", "composicion": "C", "textos": ["Te *espera*"], "datos": { "imagen": "perro-ventana.jpg" } }
```

### puestos
Un contador que llena puestos hasta el número.

- **A:** de noche, con los puestos encendidos
- **B:** claro

Textos: titular: qué se cuenta, de 1 a 4 palabras.

| Dato | Qué es |
|---|---|
| `hasta` | el número al que llega (real) |
| `de` | total de puestos, si no se llenan todos |
| `llena` | segundos que tarda (1.7) |
| `color` | color de las filas de adentro |
| `fondo` | color de fondo |

```json
{ "tipo": "puestos", "composicion": "A", "textos": ["Boletas vendidas"], "datos": { "hasta": 500 } },
{ "tipo": "puestos", "composicion": "B", "textos": ["cupos tomados"], "datos": { "hasta": 38, "de": 50 } }
```

### papelitos
Estallan papelitos y boletas con tu nombre alrededor de la frase.

- **A:** sobre claro
- **B:** sobre el color de la marca

Textos: titular: de 1 a 5 palabras.

| Dato | Qué es |
|---|---|
| `papel` | "Entra uno" o ["ENTRA", "UNO"]: lo que dice cada boleta; si no, el nombre de la marca |
| `imagen` | "cupon.jpg": tu propia imagen en las boletas |
| `colores` | ["#e3008c", "#1f35ff", "#ffe500"] |
| `fondo` | color de fondo |
| `semilla` | número: otro estallido |

```json
{ "tipo": "papelitos", "composicion": "A", "textos": ["Se", "*agotó*"], "datos": { "papel": ["ENTRA", "UNO"] } },
{ "tipo": "papelitos", "composicion": "B", "textos": ["Hoy es", "tu día"] }
```

### qr
Un código QR de verdad y el celular que lo lee.

- **A:** con el celular que lo escanea
- **B:** el código solo, enorme

Textos: titular.

| Dato | Qué es |
|---|---|
| `enlace` | lo que abre el código, hasta 106 letras |
| `imagen` | "mi-qr.png" si ya tienes el tuyo |
| `celular` | lo que dice el celular al leer («Escanea») |
| `listo` | lo que dice al terminar («Listo») |

```json
{ "tipo": "qr", "composicion": "A", "textos": ["Pide desde tu *mesa*"], "datos": { "enlace": "https://ejemplo.com/carta", "listo": "Tu carta" } },
{ "tipo": "qr", "composicion": "B", "textos": ["Mira la *carta*"], "datos": { "enlace": "https://ejemplo.com/carta" } }
```

## Agregar otro
1. Su dibujo en `escena/tipos/<nombre>.js` y su línea en `escena/efectos/index.js`.
2. Su ficha en `escena/efectos/catalogo.js`: qué hace, composiciones, datos y qué exige. De ahí salen `ayuda`, `revisa` y esta página.
3. Dos ejemplos en `efectos/pieza.json` (`nombre` y `nombre.2`) y `node kit/estudio/efectos/catalogo.mjs`, que rehace la hoja y este archivo.

El mismo segundo tiene que dar siempre el mismo dibujo: nada de relojes ni de `Math.random`.

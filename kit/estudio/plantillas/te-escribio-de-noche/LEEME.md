# Te escribió de noche

Plantilla vertical de 20 a 30 segundos, sin sonido. Un cliente escribe de noche, nadie contesta y a la mañana ya se fue con otro. Entra tu producto, con su nombre y qué es, y el mismo cliente queda atendido. Después, qué más hace, cómo se empieza y la palabra para comentar.

Sirve para cualquier negocio que atiende por chat: guarderías, restaurantes, clínicas, inmobiliarias, tiendas.

«Timbre», «Casa Trufa», «Comanda» y «Fonda Brasa» son inventados, igual que las personas. Pon tus datos y muestra solo lo que tu producto hace de verdad.

## Qué cambiar: solo `pieza.json`

| Campo | Qué es |
|---|---|
| `marca` | Nombre, `logo` (SVG o PNG sin fondo, en versión clara) y cuenta. Con `"logo": ""` se escribe el nombre |
| `marca.punto_del_logo` | Opcional: dónde aterriza el punto de luz. `[x, y, radio]`, de 0 a 1 del ancho y el alto; el radio, del ancho. Bórralo si tu logo no tiene punto |
| `producto` | Nombre y qué hace, en una frase |
| `negocio` | El negocio que lo usa y su `icono` (los de `kit/estilos/cine-producto/iconos/`) |
| `canal` | Por dónde escriben: `icono` (`chat`, `whatsapp` o uno del kit) y color |
| `cliente` | Quién escribe, qué dice, su color y, si quieres, la foto que acompaña el mensaje |
| `problema` | Las dos horas (de 24 horas), el titular, cómo se fue y qué perdiste |
| `solucion` | La respuesta, la siguiente pregunta y lo que quedó hecho |
| `que_mas_hace` | De cero a cuatro funciones: `grupo`, `etiquetas`, `foto` y `anuncio`. Salen en el orden en que las escribas; borra las que tu producto no tenga |
| `empieza` | Cómo se conecta. Bórralo si no se usa un código |
| `cierre` | Frase, invitación y palabra para comentar |
| `colores` | `acento` (cajas y palabra final), `punto`, `principal`, `confirma`, `burbuja` y `noche` |
| `fondos` | Una foto por escena, o `"luces"` para un fondo hecho por código. Con `{ "foto": "…", "encuadre": [x, y, zoom] }` eliges qué parte se ve |
| `tipografia` | Opcional: ruta de tu letra para `titulos` y `chat` |
| `tiempos` | Opcional: segundos de una escena si la quieres más larga, como `{ "solucion": 7 }` |

- Entre `*asteriscos*` va lo que sale en la caja de color.
- `encuadre` es `[x, y, zoom]`: 0 es izquierda o arriba, 1 es derecha o abajo.
- Las fotos y el logo se buscan desde la carpeta de `pieza.json`.
- La variante `B` cambia las fotos de fondo por luces. En `variantes` puedes agregar otras: solo se escribe lo que cambia, dentro de `cambia`.

## El código QR

`empieza.qr` es el texto o el enlace que lleva, hasta 106 letras. La plantilla dibuja el código sola. El del ejemplo dice «Comenta TIMBRE»: no abre nada.

Si ya tienes uno, pon su imagen en `imagen_qr` (cuadrada, con fondo blanco). No uses un código de vinculación real de tu cuenta: cualquiera que vea el video podría escanearlo.

## Tiempos y textos largos

Cada escena dura lo que tarda en leerse: 0,3 segundos por palabra y nunca menos de 1 por frase. Si un texto es largo, primero baja de tamaño, después pasa a otro renglón y las tarjetas se acomodan. Los nombres muy largos se recortan.

Con las cuatro funciones y textos cortos quedan casi 30 segundos exactos. Si `revisa` dice que se pasa, acorta o quita una función.

`ejemplo-restaurante.json` es otro negocio hecho con los mismos campos. Para verlo, copia la carpeta y ponlo en lugar de `pieza.json`.

## Un pedido listo para pegar

> Usa la plantilla `te-escribio-de-noche` para mi negocio. Cambia solo `pieza.json`. Mi producto se llama «Agenda Viva» y contesta el chat de una clínica dental. El cliente escribe «¿Tienen cita el lunes?» a las 10 de la noche. De las funciones deja solo etiquetas y grupo. Colores: turquesa #12A594 y azul #17305E; el logo está en `logo.png`. Que comenten CITA. Revisa la pieza, corrige lo que avise y muéstrame los cuadros antes de exportar.

## Cómo se ve y se exporta

```
node kit/estudio/estudio.mjs revisa   <carpeta>
node kit/estudio/estudio.mjs hoja     <carpeta>
node kit/estudio/estudio.mjs borrador <carpeta> --tramo 0-8
node kit/estudio/estudio.mjs final    <carpeta>
```

`revisa` mira la pieza entera y avisa si un texto queda pequeño, se sale, se encima, tiene poco contraste o no se alcanza a leer.

## Qué no se toca

`video.html`, `pieza.js` y `modulos/`. Solo está compuesta en vertical (9x16).

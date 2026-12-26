# Estilo cine-producto (reel cinematográfico de un negocio, 9:16, sin personas)

Objetos que caen con peso sobre una mesa, una sola cámara que nunca corta, luz con intención y un final que vuelve al lugar del inicio. Se hace **desde un solo archivo** (`proyectos/<p>/pieza.json`): la IA cambia textos, colores, logos y objetos, y el kit calcula tiempos, cámara y textos. Sale mudo; con `--sonido`, también pone los efectos.

**Estado (25 de diciembre de 2026).** Aprobado por quien lo pidió, en la pieza de la que sale este estilo: el arranque (los objetos que caen y la cámara que los recorre), el aspecto general y el final con maqueta. **Todavía sin aprobar**, y por eso puede cambiar: el sonido (se rechazó el método de muchas capas y el nuevo está por elegirse) y el movimiento de «etapas». Los ejemplos del kit, de negocios inventados, y las maquetas `local` y `casa` tampoco están aprobados.

## Dos formatos
| Formato | Historia | Va bien para | Se dibuja con |
|---|---|---|---|
| **caidas** | Varios problemas, una solución: caen de 2 a 4 objetos, la cámara para en cada uno, se apaga la lámpara, la luz dibuja una pantalla, se ve la solución, vuelve la mesa ya vacía, cae solo el producto y el resultado se levanta como maqueta | Software, clínica, servicios, tienda en línea: todo lo que **ordena un enredo** | HTML y three.js. Rápido |
| **etapas** | El producto se arma solo, pieza por pieza, y termina completo | Restaurante, constructora, muebles, regalos: todo lo que **tiene partes** | Blender. Más lento |

## Cuándo sí y cuándo no
- **Sí:** quieres que alguien que no conoce la marca se quede mirando y entienda, sin sonido, qué problema resuelve o cómo se hace lo que vende.
- **No, usa otro:** hay una persona que habla (`reel-promo`, `caso-cliente`), hay buena foto o video real de la comida o el lugar (`imagen`, `collage-fotos`: lo real convence más), es una sola frase o un dato (`editorial-suizo`, `datos-historia`), o se necesita en minutos.
- **Con `promo-animada` se diferencia** en que aquí no se escribe código: si lo que piden no cabe en `pieza.json`, es una promo animada hecha a mano.

## Reglas
- **Una sola cámara continua.** Cada paso nace de algo que se ve: un golpe, una luz que se apaga, un borde que se enciende. Sin cortes, destellos ni fundidos.
- **Todo pesa.** Cae acelerando, golpea, rebota según su material y se queda quieto.
- **Cada palabra vive con su objeto:** entra cuando la cámara llega y sale cuando se va.
- **La luz cuenta algo:** la lámpara se apaga cuando termina el problema; en «etapas», la hora avanza con el trabajo.
- **El final vuelve al inicio:** el mismo lugar, ya resuelto. En «caidas» cae solo el producto y **el resultado se levanta de la hoja como una maqueta que enciende sus luces** (`maqueta`). Que sea lo que el cliente gana: su local funcionando, su casa hecha. Nunca un fondo liso con un logo.
- **Solo si piden sonido: uno por acción que el ojo mira,** el del objeto que se ve, máximo 3 por segundo. Las palabras y la cámara no suenan; en la llamada a la acción, calma; entre golpes, silencio.
- **La llamada a la acción es casi tan grande como el remate** y se queda al menos 2,7 segundos: «Comenta «PALABRA» y te escribo al DM.». Sin URL y sin dar a entender que se regala lo que no se regala.
- **Los logos van enteros y nítidos.** Ni borrosos, ni tapados, ni deformados. El de otra marca, solo con su permiso o si de verdad hace falta, y sin afirmar que falla.
- **Sin personas y sin música**, salvo que la pidan.
- Texto en la zona segura (tabla en `docs/06-piezas-html.md`); el kit lo mide y avisa.

## Color, letra y luz
- Un color de marca manda y aparece en la luz, el bloque y la palabra clave. Los objetos del problema van en colores distintos entre sí.
- Letra: Plus Jakarta Sans, 800 para lo que se dice y 600 para el apoyo. Blanca, con sombra suave debajo.
- Mesa: `madera`, `madera-clara`, `negra` o un color. Oscurecer la escena es un momento, no el ambiente de toda la pieza.
- En «etapas» la luz sigue las horas: `mañana`, `mediodia`, `tarde`, `noche` o `estudio`.

## Lista de revisión
Son los errores que de verdad salieron. Se busca **cada uno**, fotograma a fotograma, antes de enseñar la pieza.

| Error | Cómo se ve | Qué hacer |
|---|---|---|
| Palabra atrasada | La cámara ya va en otro objeto y sigue el nombre del anterior | Los tiempos los pone el kit. Si tocaste `tiempos`, quítalos |
| Desenfoque escalonado | En lo rápido se ven varias copias en vez de un barrido | Es normal en el borrador (menos instantes por fotograma). En el final no puede quedar |
| Elemento cortado | Un objeto a medias en el borde, sin querer | Cambia el orden o quita un objeto. En «etapas», ajusta `escena.camara` |
| Texto que tapa | La letra cae encima del producto, o un objeto cruza por detrás de una palabra | Texto más corto o `"sitio": "arriba"` en esa toma |
| Llamada a la acción pequeña | Es lo menos visible del cierre | Dos líneas cortas. Si es larga, el kit la achica |
| Final vacío | Fondo liso y un nombre | Debe verse el mismo lugar del inicio y algo que aún se mueve |
| Suena a estática | Un siseo de fondo, como una radio mal sintonizada | `cine.mjs siseo` sobre el video. Quita aire y fondos |
| Demasiados sonidos | Suena a ruido de cosas y ninguno se reconoce | Uno por acción, y se quita el que no se eche de menos: `docs/sonido-por-capas.md` |
| Un sonido no encaja | Se oye algo que no es lo que se ve | Ningún programa lo detecta: lo oye una persona. Cambia la grabación en vez de sumarle otra |
| Parpadeo | En un solo fotograma, una parte sale negra o cambia de brillo | El kit repite solo los que salen con partes negras. Si queda alguno, bórralo de `salida/_trabajo/cuadros_…` y repite la orden |
| Volumen bajo | En el celular casi no se oye | Pico entre −3 y −1 dBTP (el kit lo mide) y prueba en un celular de verdad. Con pocos golpes el LUFS sale bajo y es normal |
| Lo que miro no suena | El golpe principal o la luz que se enciende, en silencio | Ese sí se añade. Lo que rebota o pasa al fondo, no |
| Frase que no dice nada | «La solución que necesitas» | Se quita o dice algo que solo sirva para ese negocio |
| Pantalla quieta | Dos segundos de pantalla sin que pase nada | Con `lista`, que la fila de `llega` sea la que cuenta el texto. Con producto real, usa `video` en vez de `imagen` |
| Toma casi negra | Un segundo en el que no se ve nada | Acórtala o dale una luz que lleve el ojo |

## Archivos
`kit/estilos/cine-producto/`: `cine.mjs` (todas las órdenes), `LEEME.md` (cada campo de `pieza.json`), `ejemplos/`, `maquetas/`, `iconos/`, `motor/` (página, física, cámara, tiempos), `etapas/` (Blender), `sonido/` (receta y mezcla). Muestras: `referencia.jpg` y `referencia_etapas.jpg`. Cómo se trabaja: skill `reel-cine-producto`.

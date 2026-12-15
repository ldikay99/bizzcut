# Estilo isometrico (un mundo pequeño que explica un recorrido)

Una maqueta vista siempre desde el mismo ángulo, hecha de cajas de colores planos: una tienda, una mesa, una camioneta, una casa. Sirve para que se entienda **cómo funciona** algo de un vistazo: qué pasa primero, qué pasa después y dónde.

Código: `kit/estilos/isometrico/` (`iso.css`, `iso.js`). Referencias: `referencia.jpg`, `referencia_video.jpg`. Ejemplo: Envíos Colibrí, mensajería (ficticia); su mundo está en `ejemplo_escena.js`.

## Cuándo usarlo
- Procesos y recorridos: cómo llega un pedido, cómo se agenda, qué pasa después de pagar, cómo trabajamos.
- Logística, domicilios, servicios a domicilio, inmobiliarias, coworkings, clínicas, e-commerce.
- Explicar un servicio que no se puede fotografiar.

## Cuándo NO
- Vender un producto por antojo o por belleza: el isométrico explica, no seduce.
- Procesos de más de cuatro pasos: el mundo se llena y nada se distingue.
- Si el recorrido no importa (un solo beneficio): usa `editorial-suizo` o `interfaz-ampliada`.

## Colores
Fondo `#f4efe4`, tinta `#1b2a4a`. Tres colores de marca: coral `#ff7a59`, verde agua `#1fb5a3`, amarillo `#ffc94a`. Suelo `#cdebe0`. Cada caja sale en tres tonos del mismo color, calculados solos: techo claro, cara izquierda media, cara derecha oscura.

## Tipografía
**Outfit** variable (SIL OFL 1.1, `fuentes/outfit-var.woff2`): 800 para el titular y los pasos, 500 para el apoyo.

## Cómo se construye
`const m = Iso.mundo(svg, { u, ox, oy })` y después `m.caja(x, y, z, ancho, fondo, alto, color)`, `m.tejado`, `m.poli` para puertas y ventanas, `m.grupo` para lo que se mueve junto. **`m.ordenar()` al final**: pinta de atrás hacia delante. `m.px(x, y, z)` devuelve dónde cae un punto, para poner encima marcadores (`.is-marca`). Lo que se mueve va en un carril por delante de los edificios, así nunca queda mal tapado.

## Movimiento
El mundo se arma (`Iso.caer`: cada pieza cae y se asienta) y después algo lo recorre (`Iso.viajar`, en casillas). Cada parada enciende su marcador y su paso. Una sola cosa viaja.

## Errores típicos
- Girar o escalar una pieza por su cuenta: rompe la proyección y se nota al instante.
- Olvidar `m.ordenar()`, o dar a una pieza apilada una clave menor que la de su base: queda escondida.
- Contornos, degradados o texturas: son caras planas.
- Texto dentro del mundo. Los textos van fuera, en los pasos.
- Demasiado detalle: una casa son dos cajas y un tejado.

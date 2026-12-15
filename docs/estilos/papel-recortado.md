# Estilo papel-recortado (collage de cartulina, stop motion)

Todo es papel de color cortado con tijera y apoyado sobre una mesa: bordes irregulares, grano, dos sombras por pieza y letras en retazos. Cálido, artesanal y cercano. En video se mueve a 12 saltos por segundo, como un stop motion.

Código: `kit/estilos/papel-recortado/` (`papel.css`, `papel.js`). Referencias: `referencia.jpg`, `referencia_video.jpg`. Ejemplo: La Huerta de Lola, jugos (ficticio); su escena está en `ejemplo_escena.js`.

## Cuándo usarlo
- Comida y bebida, mercados, panaderías, heladerías, floristerías, jugueterías, talleres, guarderías.
- Producto del día, menú, receta en pasos, temporada, fechas especiales.
- Cuando no hay buenas fotos del producto: el recorte lo reemplaza con encanto.

## Cuándo NO
- Software, finanzas, salud o servicios legales: resta seriedad.
- Productos cuyo valor es el detalle real (joyería, inmuebles): ahí va foto o captura.
- Más de 12 palabras en retazos: se vuelve ilegible. El resto del texto va en una tira.

## Colores
Fondo de cartulina `#f4e7c6` y tinta azul oscura `#1f2f4a` (nunca negro). Cinco o seis papeles saturados por pieza; los del ejemplo: `#f7c948`, `#f08a1c`, `#e0651b`, `#3f9455`, `#f39aa6`, `#2f918c`, `#fffaf0`. Para otra marca, cambia los papeles y deja el crema.

## Tipografía
**Bricolage Grotesque** variable (SIL OFL 1.1, `fuentes/bricolage-var.woff2`), peso 800. Titular con `Papel.letras`: una letra por retazo, cada una con su papel, su tamaño y su giro. Lo demás, en una tira de papel.

## Cómo se construye
`Papel.preparar(mesa)` una vez; después `Papel.circulo`, `tira`, `hoja`, `poligono` y `letras`. Cada objeto se arma con formas simples superpuestas (el vaso es un trapecio, el jugo otro encima). La capa (`capa`) decide qué tapa a qué, y la sombra (`s0` pegada, `s1` normal, `s2` levantada) dice a qué altura está.

## Movimiento
`Pieza.registrar(tl, { pasos: 12 })`. Las piezas caen con giro y se aplastan al tocar (`Papel.caer`) o entran deslizando (`Papel.deslizar`). `Papel.temblor` las mueve apenas cada 1/6 s. Orden: fondo, objeto principal, titular, ingredientes, rótulos.

## Errores típicos
- Formas perfectas: un círculo sin facetas se ve vectorial. Deja el borde irregular.
- Todas las sombras iguales: lo que está encima lleva `s2`.
- Textos con letra de computador flotando sin papel debajo.
- Animación fluida a 30 por segundo: pierde el encanto. Siempre `pasos: 12`.
- Piezas sueltas que no se tocan: en un collage todo se monta un poco sobre lo de al lado.

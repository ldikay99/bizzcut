# Estilo datos-historia (un gráfico que demuestra una frase)

Periodismo de datos en una lámina: el titular dice la conclusión, el gráfico la demuestra y **un solo dato** lleva color. Todo lo demás es gris. Serio, limpio y creíble.

Código: `kit/estilos/datos-historia/` (`datos.css`, `datos.js`). Referencias: `referencia.jpg`, `referencia_video.jpg`. Ejemplo: La Espiga, panadería (ficticia, con datos de ejemplo).

## Cuándo usarlo
- Hay un número que cambia una decisión: horas pico, antes y después medido, cuánto se ahorra, cuánto se agota.
- Resultados reales de un cliente o del propio negocio, con su permiso y su fuente.
- Informes, B2B, software, finanzas, educación, salud: públicos que desconfían de lo vistoso.

## Cuándo NO
- **Si no hay datos reales.** No se inventan cifras para llenar un gráfico. Sin datos, usa otro estilo.
- Más de siete barras o más de una idea: se parte en un carrusel.
- Marcas que venden emoción (comida, moda): un gráfico las enfría.

## La regla de la verdad
Todo gráfico lleva su fuente en el pie. Si los datos son de demostración, el pie lo dice: «Datos de ejemplo». Nunca se presenta como real lo que no lo es.

## Colores
Fondo `#f5f3ee`, tinta `#16181d`, texto secundario `#77746c`, barras apagadas `#cdc9bf` y **el dato** en `#2447e0` (`--dt-dato`, cámbialo por el color de la marca). Lo que falta se dibuja con línea punteada, no con color.

## Tipografía
**Source Serif 4** 700 para el titular y los números grandes; **IBM Plex Sans** 400 y 600 para etiquetas; **IBM Plex Mono** 500 para el sello y la fuente. Las tres son SIL OFL 1.1 y están en `fuentes/`.

## Cómo se construye
Estructura fija: sello, titular (la conclusión, con la parte clave en `<em>`), bajada (qué se mide), gráfico y pie con la fuente. `Datos.barras(contenedor, { datos, max })` o `Datos.linea(...)`. Marca el dato con `dato: true` y lo que no existe con `vacio: 'texto'`. `Datos.nota` pone una anotación con su guía.

## Movimiento
`Datos.crecer`: las barras suben de izquierda a derecha y la del dato, al final y más despacio. `Datos.trazar` dibuja la línea. Los números que corren van con `Datos.contar` y exigen `Pieza.registrar(tl, { cuadro: Datos.cuadro })`. El número cambia en el mismo instante que su barra.

## Errores típicos
- Titular que describe («Ventas por hora») en vez de concluir («Se acaba antes de las 11»).
- Dos colores de dato. Leyendas: se rotula directo sobre el gráfico.
- Animar `scale` dentro del SVG: la barra se va de su sitio. Se animan atributos.
- Ejes sin unidades o eje vertical que no empieza en cero en un gráfico de barras.

# Estilo editorial-suizo (tipografía, grilla y un solo color)

Un afiche de escuela suiza: papel blanco roto, letra negra enorme pegada a la izquierda y **un** color de acento. No lleva fotos, iconos, sombras ni degradados. La idea se dice con palabras y con tamaño.

Código: `kit/estilos/editorial-suizo/` (`suizo.css`, `suizo.js`). Referencias: `referencia.jpg` y `referencia_video.jpg` ahí mismo. Ejemplo: Barro Lento, taller de cerámica ficticio.

## Cuándo usarlo
- Anuncios con fecha: evento, taller, apertura, convocatoria, lanzamiento.
- Una frase que se defiende sola: manifiesto, postura, antes y después dicho en palabras.
- Servicios profesionales y marcas sobrias: estudios, consultoras, arquitectura, educación, cultura.
- Portada de carrusel cuando el gancho es una frase.

## Cuándo NO
- Si hay que **mostrar** el producto (comida, ropa, una app): aquí no hay imagen.
- Marcas juguetonas o infantiles: se siente frío.
- Textos largos: caben dos o tres líneas de titular y tres datos, nada más.

## Colores
| Uso | Valor |
|---|---|
| Papel | `#f1eee6` |
| Tinta | `#111110` |
| Acento, uno por pieza | `#e8380d`: cámbialo por el color de la marca en `--sz-acento` |
| Gris de apoyo | `#8b877d` |

## Tipografía
Una sola familia en dos anchos: **Archivo** variable (SIL OFL 1.1, `fuentes/archivo-var.woff2`). Titular condensado al 62 %, peso 900, mayúsculas, interlineado 0,84. Etiquetas anchas al 125 %, peso 600, 21 px, espaciadas. El contraste entre los dos anchos es el estilo.

## Composición
Grilla de 6 columnas (`.sz-grilla`); todo se alinea a una línea de columna. Titular a la izquierda, nunca centrado. Un círculo o una barra de acento con `multiply` puede cruzar el texto. Abajo, una regla y dos o tres datos en columnas (cuándo, para quién, cómo entrar).

## Movimiento
Las líneas suben desde su máscara (`Suizo.titular`), las reglas se dibujan (`Suizo.regla`), una barra tacha cada línea de lo viejo por su centro (`Suizo.tachar`, que mide las líneas). Curva `expo.out`, sin rebotes ni fundidos lentos. El círculo deriva despacio para que nada quede del todo quieto.

## Errores típicos
- Titular que se sale: mide el ancho. A 222 px caben 9 letras en 936 px.
- Poner el titular en `<h1>` sin tamaño propio: el navegador lo duplica. `.sz-titular` ya lo fija en `1em`.
- Dos colores de acento, o acento sobre acento (texto rojo sobre círculo rojo no se lee).
- Centrar. Añadir un icono «para que no quede vacío»: el vacío es parte.

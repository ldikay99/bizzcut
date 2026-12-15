# Estilo interfaz-ampliada (la pantalla real, enorme, y la cámara en el detalle)

La interfaz del producto ocupa casi toda la pieza y la cámara viaja hasta el único detalle que importa: el turno que se llena, el número que sube, el botón que se toca. Fuera de la pantalla solo hay **una frase** en serif. Es la forma más honesta de vender software: se ve funcionando.

Código: `kit/estilos/interfaz-ampliada/` (`interfaz.css`, `interfaz.js`). Referencias: `referencia.jpg`, `referencia_video.jpg`. Ejemplo: Turnito, un sistema de reservas ficticio; su interfaz está en `ejemplo_ui.js`.

## Cuándo usarlo
- Apps, sistemas, tiendas en línea, automatizaciones: cualquier producto que tenga pantalla.
- Mostrar **una** función o **un** resultado en 5 a 10 segundos.
- Novedades del producto, onboarding, anuncios pagados de software.

## Cuándo NO
- El producto no tiene pantalla o su interfaz es fea: no se maquilla, se elige otro estilo.
- Para contar todo el producto: eso es `video-producto`.
- Videos 16:9 con una Mac completa: eso es `tutorial-producto`.

## La regla de lo real
La interfaz es **la del producto**: una captura real, o su réplica en HTML con sus mismos textos, colores y medidas. Los datos son ficticios y creíbles; nunca de clientes reales. Di siempre qué es captura y qué es réplica.

## Colores
Fuera: un degradado suave de dos tonos claros (`--ia-fondo-1`, `--ia-fondo-2`). Dentro: los colores **del producto**. En el ejemplo, índigo `#5146e6` y verde `#0f9d58` para lo nuevo. El color de marca aparece poco: botón, barra y la frase en cursiva.

## Tipografía
Fuera, **Instrument Serif** normal y cursiva (SIL OFL 1.1). Dentro, la del producto; por defecto **Inter** 400 a 700 (SIL OFL 1.1). Archivos en `fuentes/`. El choque entre la serif editorial y la interfaz es intencional.

## Cómo se construye
`.ia-ventana` es el recorte; `.ia-camara`, lo que se mueve dentro. La ventana se sale por abajo: no es un celular dibujado. `Interfaz.encuadre` y `Interfaz.camara` llevan un punto de la interfaz al centro de la ventana; `Interfaz.centro(el, camara)` dice dónde está ese punto. Los `.ia-velo` aclaran lo que queda fuera de foco.

## Movimiento
La cámara va y se queda: tres o cuatro encuadres por pieza, no un paseo. Lo que cambia, cambia dentro de la interfaz (`Interfaz.cambio`: libre → reservado). El dedo (`Interfaz.toque`) toca una sola vez, al final. Los contadores cambian en el mismo instante que la fila que los causa.

## Errores típicos
- Ampliar tanto que la fila se corta: a 960 px de ventana, una fila completa no admite zoom; se amplía un dato suelto (hasta 1,7).
- Marco de celular, manos o un escritorio alrededor: sobran.
- Dos frases fuera de la pantalla, o repetir en la frase lo que ya dice la interfaz.
- Desenfocar con `filter: blur` en video: lento. Usa los velos.
- Interfaz inventada «tipo dashboard»: si el producto no lo tiene, no se muestra.

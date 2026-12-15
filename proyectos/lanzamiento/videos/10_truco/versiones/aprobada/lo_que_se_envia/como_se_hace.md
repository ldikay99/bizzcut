# Cómo se hace una imagen solo con código

Las cuatro piezas del video (invierno, primavera, verano y otoño) son una página web que se dibuja sola y a la que se le toma una captura. Sin fotos y sin programa de diseño.

## La receta, en 5 pasos
1. **Una ficha con lo que cambia.** Titular, colores y material de cada estación. La misma plantilla produce las cuatro.
2. **El objeto en capas.** La consola es un bloque con grosor, una tapa, una pantalla y botones, inclinado en 3D.
3. **Los materiales se calculan.** La nieve son «bolas» que se funden en un mapa de alturas; después se calcula la luz punto por punto. Así empieza el código real:
   `function masa(cv, bolas, { funde = 5, grano = 5, luz = '#ffffff', sombra = '#8fb9e6' … })`
   Las flores, las hojas y las frutas son dibujos vectoriales hechos con fórmulas y repetidos con variaciones.
4. **Azar con semilla fija.** Cada copo y cada hoja cae «al azar», pero la misma ficha da siempre la misma imagen. Por eso se puede corregir un detalle sin perder el resto.
5. **Una captura.** El navegador abre la página y guarda la imagen en el tamaño exacto.

## Cómo reconocer una imagen hecha así
- Los textos se pueden seleccionar y cambiar sin rehacer nada.
- Las sombras caen todas hacia el mismo lado.
- Puedes pedir «la misma, pero de otoño» y sale igual de cuidada.

## Para intentarlo con una IA
«Hazme una página HTML de 1920×1080 sin imágenes externas: un producto dibujado en capas con CSS 3D, un titular grande y un fondo de [estación]. Todo el azar con semilla fija.» Después pide cambios de a uno y mira cada captura ampliada.

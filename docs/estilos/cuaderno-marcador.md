# Estilo cuaderno-marcador (hoja cuadriculada, escrito y dibujado a mano)

Una hoja de cuaderno con título a marcador, notas a mano, dibujos de línea, flechas y resaltador. Se siente como el apunte de alguien que sabe y te lo explica rápido. En video, todo se escribe y se dibuja delante de ti.

Código: `kit/estilos/cuaderno-marcador/` (`cuaderno.css`, `cuaderno.js`). Referencias: `referencia.jpg`, `referencia_video.jpg`. Ejemplo: Verde Vivo, vivero (ficticio); su hoja está en `ejemplo_escena.js`.

## Cuándo usarlo
- Enseñar: consejos, pasos, errores comunes, listas para guardar, mini clases.
- Negocios donde quien vende es quien sabe: viveros, nutrición, veterinarias, academias, contadores, entrenadores, talleres.
- Contenido de «guárdalo»: es el formato que más se guarda porque parece un apunte.

## Cuándo NO
- Lanzamientos y ofertas: no transmite urgencia ni deseo.
- Marcas de lujo o tecnología que quieren verse pulidas.
- Más de tres ideas por hoja. Si son más, es un carrusel de varias hojas.

## Colores
Papel `#fbfaf4`, cuadrícula azul pálido, margen rojo. Marcadores: negro azulado `#1c1c26`, verde `#1f9d63`, rojo `#e4472f`, azul `#2b62d9`. Resaltador `#ffe83d`, siempre **debajo** del texto. Un color por idea, no por adorno.

## Tipografía
**Permanent Marker** (Apache 2.0) para títulos y números; **Caveat** 600 a 700 (SIL OFL 1.1) para las notas. Archivos en `fuentes/`. Ninguna letra de computador, ni siquiera en la firma.

## Cómo se construye
`const c = Cuaderno.abrir(hoja, semilla)` y después `c.texto`, `c.trazo` (línea por puntos con pulso), `c.circulo`, `c.flecha`, `c.caja`, `c.subrayado`, `c.resaltar`, `c.rayos`. Los dibujos son pocas líneas: una maceta son dos trapecios; una hoja, cinco puntos.

## Movimiento
`Cuaderno.escribir` revela el texto de izquierda a derecha y `Cuaderno.dibujar` traza cada línea a velocidad constante. Encadena con el segundo que devuelven. Al final, `Cuaderno.encajar(tl, fin, segundos)` ajusta todo a la duración: deja el último segundo quieto para leer.

## Errores típicos
- Texto y dibujo que se pisan: mide dónde termina cada línea antes de poner el icono.
- Trazos demasiado limpios o rectos: sube `pulso`.
- Resaltar todo. Un resaltado por hoja.
- Dibujos con relleno o sombreado: es línea, nada más.
- Escribir más rápido de lo que se puede leer: 1 300 a 1 500 px por segundo como máximo.

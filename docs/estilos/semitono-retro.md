# Estilo semitono-retro (afiche impreso a dos tintas)

Un afiche de imprenta vieja: papel crema, dos tintas planas, sombras hechas con trama de puntos, letra slab enorme y la segunda tinta un poco corrida. Donde las tintas se cruzan aparece una tercera. Tiene carácter, humor y nostalgia.

Código: `kit/estilos/semitono-retro/` (`semitono.css`, `semitono.js`). Referencias: `referencia.jpg`, `referencia_video.jpg`. Ejemplo: Café Cometa (ficticio); el afiche está en `ejemplo_escena.js`.

## Cuándo usarlo
- Cafés, bares, hamburgueserías, cervecerías, barberías, tiendas de discos, ropa urbana, tatuajes, ferias y conciertos.
- Un producto estrella dicho en dos palabras: «DOBLE ESPRESSO».
- Marcas con actitud, o cuando el feed necesita una pieza que rompa.

## Cuándo NO
- Clínicas, bancos, software empresarial: se lee como broma.
- Si hay que explicar algo: aquí cabe un grito, no un párrafo.
- Marcas con paleta suave o minimalista: choca con todo lo demás que publiquen.

## Colores
Papel `#f2e8d3`. Tinta 1 coral `#ff5647` y tinta 2 azul `#2450c8`; su cruce da un morado casi negro. Para otra marca, cambia `--st-a` y `--st-b`: una tinta clara y cálida, otra oscura y fría. **Nunca una tercera tinta.**

## Tipografía
**Alfa Slab One** (SIL OFL 1.1) para la palabra; **Barlow Condensed** 600 y 800 (SIL OFL 1.1) para rótulos. Todo en mayúsculas. Archivos en `fuentes/`.

## Cómo se construye
Dos capas `.st-tinta a` y `.st-tinta b`: lo que va dentro se imprime en ese color y `multiply` hace la mezcla. Los dibujos son siluetas en SVG. Las sombras son `Semitono.trama(ancho, alto, { tono })` usada como máscara. El titular va relleno en una tinta y con el contorno corrido en la otra. Marco doble, estrellas, cinta y sello dentado (`Semitono.estrella`). `Semitono.preparar` pone motas y grano encima.

## Movimiento
Se imprime: `Semitono.pasada` trae la primera tinta de arriba abajo, `Semitono.registrar` hace caer la segunda desde fuera de registro, `Semitono.sello` golpea el papel. Con `pasos: 12` y `Semitono.vibrar` cada salto parece una hoja distinta del tiraje.

## Errores típicos
- Degradados, sombras suaves o transparencias: todo es plano o es trama.
- Trama demasiado fina (menos de 10 px de paso): desaparece en el celular y hace muaré.
- El texto del sello mezclado con lo de abajo: el sello va con `mix-blend-mode: normal`.
- Registro perfecto: sin la tinta corrida parece un vector cualquiera.
- Más de siete palabras grandes.

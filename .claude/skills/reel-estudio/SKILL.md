---
name: reel-estudio
description: Hace un video corto 100 % generado, sin personas y sin programar, a partir de un solo archivo de datos (pieza.json), con gancho, chat que responde, antes y después, listas, cifras, pantalla de producto y cierre. Saca la hoja y las variantes en un paso y exporta varios videos a la vez. Úsala por defecto cuando pidan un reel, un anuncio o un video para vender un servicio, una app o un negocio y no haya nadie a cámara, o cuando pidan "algo rápido", "varias versiones" o "el mismo video en vertical y horizontal". También cuando digan "cambia el idioma a…", "tradúcelo" o "pásalo a inglés, ruso, chino…".
---

# Reel desde datos (motor `kit/estudio`)

**Empieza por aquí en todo video generado.** Solo se programa lo que este motor no tiene.

1. Lee `docs/criterio.md` y `kit/estudio/LEEME.md`. El segundo trae el camino completo, las órdenes y el formato de `pieza.json`.
2. Escribe el propósito en una frase: quién mira, qué se lleva y qué hace después.
3. Crea la pieza desde la plantilla más parecida y edita **solo** `pieza.json`:
   `node kit/estudio/estudio.mjs nueva proyectos/<p> --plantilla salon-de-belleza`
4. `revisa` hasta que no quede ninguna ✗. Después, `hoja --variantes A,B,C`. Abre las imágenes y míralas de verdad.
5. **Muéstralas y espera.** La persona aprueba la hoja y elige la variante, o las combina.
6. `borrador`, míralo a 6 cuadros por segundo o más, y `final`. Para varios videos o formatos, una sola orden: salen a la vez.

## Que no salga igual a otro
- Cambia composiciones, objetos y orden de escenas; la plantilla es un punto de partida, no la pieza.
- La historia manda: problema, por qué duele, solución funcionando en grande, qué cambia, llamada a la acción. Quita la escena que no sirva a eso.
- Una frase, una idea. Si no cabe, se quitan palabras, no tiempo.

## Cuando digan «cambia el idioma a…»
No edites `pieza.json` ni el código, ni preguntes por el diseño: queda igual.
1. `node kit/estudio/estudio.mjs idiomas <carpeta> --a en,ru,zh` (los que pidan, juntos).
2. Abre cada `idiomas/<código>.json` y llena `va`. Escribe lo que diría alguien de ese país al vender eso, corto y natural, dentro de `cabe`. La palabra para comentar tiene que ser corta y fácil de escribir.
3. `revisa <carpeta> --idiomas en,ru,zh`. Si sobra texto, acórtalo en ese archivo; los segundos los ajusta solo. Hasta que no quede ninguna ✗.
4. `hoja <carpeta> --idiomas en,ru,zh`. Míralas: renglones, palabras sueltas y letras completas. Muéstralas.
5. Con el visto bueno, `final <carpeta> --idiomas en,ru,zh`. Sale un archivo por idioma y no se pisa nada.

Si hay voz o una persona hablando, dilo: eso sigue en el idioma original. Si `revisa` avisa que el alfabeto no está probado, dilo también. Detalle: `kit/estudio/LEEME.md`, «Otro idioma». Para cambiar la letra: «Letras», ahí mismo.

## Que el storyboard no tarde
Lo que demora no es dibujar la hoja, que sale en segundos: es buscar fotos y programar escenas una detrás de otra.
1. **Haz la lista antes de empezar:** escenas, fotos, objetos 3D, logo y voz. Marca qué sale con datos y qué hay que programar. Lo que ya existe en una plantilla o en el motor se usa, no se vuelve a escribir.
   - **Efectos ya hechos** (fuego, papel que se quema, ráfaga de fotos, televisor viejo, logo de metal, vidrio, letras con volumen, código QR…): mira `kit/estudio/efectos.jpg` y copia el fragmento de `kit/estudio/EFECTOS.md`.
   - **Fotos:** `node kit/fotos/fotos.mjs busca "tema 1" "tema 2" --vertical` busca en 519 fotos libres y muestra una hoja en segundos. Solo si no hay, `consigue`.
2. **Escribe primero `pieza.json`** con todos los textos y tiempos, y saca la hoja con recuadros donde falten fotos o escenas. Así la historia se corrige antes de gastar tiempo en el dibujo.
3. **Reparte lo que falta y que avance a la vez,** si tu IA maneja varios agentes: uno las fotos, uno cada escena programada, uno el logo 3D y otro la voz. A cada uno dale sus archivos (`imagenes/`, `escenas/<nombre>.js`, `logo.js`), los segundos que le tocan y el tamaño del cuadro. Nadie edita el archivo de otro ni `pieza.json`.
4. **Uno solo junta,** saca la hoja, la mira completa y corrige. Los renders pesados van de a uno: dos escenas 3D a la vez no terminan antes.
5. **Con menos de tres cosas por programar, no repartas:** explicar el encargo tarda más que hacerlo.
6. **Anota el tiempo** desde el pedido hasta la hoja lista. Si algo tardó más que el resto, guárdalo en el kit para no repetirlo.

## Si falta algo
Una escena que no existe se escribe en un `.js` propio con el tipo `propia` (`kit/estudio/LEEME.md`). Si sirve para otras piezas, pásala después a `kit/estudio/escena/`, con su prueba y su línea en la guía. No copies el motor dentro del proyecto ni escribas otro exportador.

Hay plantillas con dibujo propio (`editar-videos`, `lo-mismo-todo-el-dia`, `anuncio-en-minutos`, `pantallas-en-movimiento`, `fuego-que-pasa-la-pagina`, `se-construye`, `te-escribio-de-noche`, `varias-en-una`, `persona-que-explica` y `todo-cambia-menos-tu`): se usan igual y sus campos están en su `LEEME.md`.

## Cuándo no es esta
- Alguien habla o aparece: `reel-promo`, `reel-caso-cliente` o `reel-explicador`. La excepción es mostrar la misma toma cruda y editada: esa sí va aquí, con `--plantilla antes-y-despues`.
- Objetos que caen con peso, algo que se arma por partes o una cámara que no corta: `reel-cine-producto`.
- Papel, collage, afiche o solo letra: `pieza-grafica` o `collage-fotos`.
- Fuego, agua, humo o tela de verdad: se hace la toma aparte y se prueba sola (`docs/criterio.md`, sección 5).

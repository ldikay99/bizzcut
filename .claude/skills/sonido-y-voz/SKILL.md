---
name: sonido-y-voz
description: Pone efectos de sonido al fotograma, encaja una voz real con la animación y deja la mezcla lista. Úsala cuando pidan sonido, efectos, SFX, voz en off, sincronizar una voz o normalizar el audio de cualquier pieza.
---

# Sonido y voz

**Solo si lo piden.** Ninguna pieza lleva efectos ni música por iniciativa propia, aunque su ficha explique cómo se hacen. Sin voz y sin pedido, se entrega muda y se dice.

## Efectos
**Empieza por `docs/sonido-por-capas.md`, «Lo último que más gustó»:** es el método aprobado, con dos ejemplos completos, y se mezcla con `kit/herramientas/efectos.py`. Donde lo de abajo diga otra cosa, manda ese.

`python kit/herramientas/sonido.py <sonido.json>`. Lee una lista de momentos, sincroniza cada sonido por su pico o su ataque y avisa del desfase. Ejemplo completo: `kit/estilos/objeto-3d/estaciones/sonido_invierno.json`.

- **Entre golpes, silencio.** Un fondo de aire o whooshes encadenados suenan a estática. Para medirlo: `node kit/estilos/cine-producto/cine.mjs siseo <video>`.
- **Sonidos de editor de reels:** whooshes suaves, clics, pops, papel, foley. Si piden algo tecnológico o cinematográfico, sigue siendo con grabaciones reales, secas y con cuerpo: nunca campanas, platillos ni brillos de síntesis.
- **Lo que se ve es lo que suena:** hielo si se congela, antorcha si prende, papel si cae una nota.
- No repitas el mismo sonido seguido: usa variaciones.
- Sin cama de ambiente y **sin música**, salvo que la pidan.
- **Banco propio primero:** `"archivo": "banco:camara/obturador"` toma el sonido de `kit/sonidos/` (propio o CC0, se puede vender y redistribuir). Cada cue usa la variación siguiente; `"banco:camara/obturador_2"` fija una y `"var": [1, 3]` elige por número. El ancla ya viene puesta. Qué hay: `kit/sonidos/catalogo.json`. Guía corta: `kit/sonidos/LEEME.md`.
- **Video sin voz con objetos que caen, chocan o se arman:** un sonido por acción que el ojo mira, máximo 3 por segundo, y que lo oiga una persona antes de aprobar: `docs/sonido-por-capas.md`.
- Si los golpes secos no dejan subir el conjunto, pon `"limitador": true` en la partitura.
- Las librerías comerciales no están en el repo ni se pueden redistribuir: lo que se entrega o se vende sale del banco propio. Cambia `librerias` por tus carpetas solo para trabajo interno.

## Copiar el diseño de sonido de una referencia (el oído)
`kit/oido/oido.py` (entorno `~/.cache/bizzcut/oido/bin/python`, guía en `kit/oido/LEEME.md`) escucha como un editor de sonido:
1. `separa ref.mp4 oido/`: Demucs separa voz o coro de efectos (`sin_voz.wav`).
2. `escucha oido/sin_voz.wav --hoja oido/efectos.png`: cada efecto con tiempo, forma (golpe, crece, cola), qué es (whoosh, riser, impacto, glitch, pop, click…), banda y nivel. La hoja muestra el espectrograma marcado.
3. Hoja de cues `sonido/cues.json`: un cue por golpe de imagen, con familia y el trozo de la referencia que imita. La batería de la música también da golpes: los cues salen de la imagen, no de cada ataque.
4. `disena sonido/cues.json oido/sin_voz.wav sonido/receta.json`: en las librerías del usuario (índice de huellas, `oido.py indexa` una vez) busca el más parecido de esa familia, sin repetir, al nivel medido.
5. `mezcla sonido/receta.json salida/sfx.wav` y `compara salida/sfx.wav oido/sin_voz.wav --hoja c.png`: bandas, densidad, cresta y acentos que faltan.

## Música
- **Ante la duda, sin música.** Unos stems synthwave pegados por capas sin oírlos salieron «pésimos y muy fuertes»: si va música, bajita y medida contra la referencia.
- **Un solo archivo final.** Si la música está pedida o aprobada, se entrega con efectos y música ya unidos; no se sacan además la muda ni la versión sin música.
- Piezas originales en `kit/sonidos/musica/` (lista con carácter, tempo y uso en `LISTA.txt`; datos en `catalogo.json`): entera, corte de 30 s y de 15 s con final, bucle y versión `_voz` despejada para ir debajo de una voz.
- Todas a −14 LUFS. Debajo de una voz, usa la versión `_voz` y bájala unos 12 a 16 dB.
- Los tiempos fuertes de cada pieza están en el catálogo: corta la imagen ahí.
- Música a la medida de un video ya montado: `python kit/sonidos/scripts/a_medida.py` (tabla `VIDEOS`: pieza, segundo en que entra y segundo del golpe de cierre). Graba la pieza con el largo justo, deja los efectos por encima y entrega −14 LUFS. No subas toda la mezcla de efectos contra el limitador: ese programa sube los flojos uno por uno.

## Voz
**Qué voz, la elige la persona:** ninguna, la suya, la de sus tomas o una de IA, gratis o de pago. Opciones y qué hacer con tomas en crudo: `docs/voz.md`.
- El guion se entrega **completo y de corrido**, listo para pegar.
- La voz real manda: se transcribe por palabra y la animación se amarra a ella (`kit/herramientas/voz_real/LEEME.md`). Suele ir un 10 a 20 % más rápida que la guía.
- No se usa la voz de alguien sin su permiso. Las claves van en un archivo de entorno fuera del repo.

## Mezcla
Con voz: −14 LUFS, efectos por debajo. Sin voz: pico real bajo −1,5 dBTP.

Si no puedes oír, dilo. Los números confirman sincronía y volumen, no que suene bonito.

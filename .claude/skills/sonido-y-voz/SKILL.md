---
name: sonido-y-voz
description: Pone efectos de sonido al fotograma, encaja una voz real con la animación y deja la mezcla lista. Úsala cuando pidan sonido, efectos, SFX, voz en off, sincronizar una voz o normalizar el audio de cualquier pieza.
---

# Sonido y voz

## Efectos
`python kit/herramientas/sonido.py <sonido.json>`. Lee una lista de momentos, sincroniza cada sonido por su pico o su ataque y avisa del desfase. Ejemplo completo: `kit/estilos/objeto-3d/estaciones/sonido_invierno.json`.

- **Sonidos de editor de reels:** whooshes suaves, clics, pops, papel, foley. Nada cinematográfico ni futurista.
- **Lo que se ve es lo que suena:** hielo si se congela, antorcha si prende, papel si cae una nota.
- No repitas el mismo sonido seguido: usa variaciones.
- Sin cama de ambiente y **sin música**, salvo que la pidan.
- Las librerías no están en el repo. Cambia `librerias` por tus carpetas, o genera lo que falte.

## Voz
- El guion se entrega **completo y de corrido**, listo para pegar.
- La voz real manda: se transcribe por palabra y la animación se amarra a ella (`kit/herramientas/voz_real/LEEME.md`). Suele ir un 10 a 20 % más rápida que la guía.
- No se usa la voz de alguien sin su permiso. Las claves van en un archivo de entorno fuera del repo.

## Mezcla
Con voz: −14 LUFS, efectos por debajo. Sin voz: pico real bajo −1,5 dBTP.

Si no puedes oír, dilo. Los números confirman sincronía y volumen, no que suene bonito.

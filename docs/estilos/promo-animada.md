# Estilo promo-animada (promo de producto para redes, 9:16, sin personas)

Es una promo corta y animada que vende un producto, por ejemplo un banco de sonidos o un avatar para la IA, con el producto como **objeto en movimiento**. Lleva cámara virtual y un CTA de comentario. No sale nadie a cámara. Es la versión en video de [objeto-3d](objeto-3d.md).

**Ejemplos:**
- `proyectos/promo-open-bot-avatar/`. La v2 (`promo_v2.html`, `salida/promo_v2_sfx.mp4`) reemplazó a la v1, que fue rechazada por plana.
- `proyectos/promo-sonido-a|b|c/`. Son las tres versiones de **BizzSound**, la consola de pads, cada una con su producto entregado en `banco/`.

## Reglas
- **Nunca plano.** El rechazo de la v1 fue «muy plano, no vi creatividad, no vi cámara, movimiento». Lleva cámara virtual siempre: push-ins, whip pans, órbitas 3D, parallax por capas, transiciones que siguen un objeto, desenfoque de movimiento. Lo único quieto es la frase mientras se lee.
- **El producto es el protagonista,** como objeto físico o personaje en 3D: la consola de BizzSound, los muñecos peludos de Open Bot. Claude aparece en chico, como cursor o píldora «Claude».
- **Una idea por toma,** con titular grande: «Claude edita.», «475 sonidos», «Lo escucha. Lo edita. Lo acomoda.».
- **Sonido, solo si lo piden:**
  - Solo efectos de editor de reels: whooshes suaves, reverse cálidos, clicks, pops, tape stop y foley. Nada cinematográfico ni futurista, y que no se repita el mismo tipo.
  - Sin cama de ambiente.
  - **Sin música**: la pone el usuario. Si la pide, es un interlude corto donde está el beat (build up, drop, remate al final), nunca de principio a fin.
- **Voz:** por defecto ninguna. No se propone. Si la pide, elige entre las opciones de `docs/voz.md`. Que suene natural y cálida, «no seco, no robot».
- **CTA:**
  - «Comenta PALABRA y te lo enviamos por DM» (ejemplos: «Comenta "AVATAR"», «Comenta SOUND»).
  - **Nunca una URL en pantalla**, porque anula el comentario.
  - Nunca «te lo mostramos».
  - Precios, si hay, solo en USD.
- **Se entrega el producto completo** junto con el video: carpeta propia con subcarpetas por caso de uso, archivos limpios, LEEME y catálogo. «¿Qué vendo, un video sin material?»
- **Entrega:** el video; si pidieron efectos, con ellos y también mudo.

## Si se hacen varias versiones en paralelo
Se fijan solo el objetivo, el público y las restricciones técnicas. Paleta, referencia y lista de escenas quedan libres. Cada agente ve las versiones anteriores para no repetirlas y propone su concepto antes de construir.

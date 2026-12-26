# Estilo collage-fotos (fotos reales recortadas, papel de color y stop-motion)

Fotos de verdad recortadas con tijera, con su orilla blanca y su sombra, pegadas sobre papel de colores fuertes. Letras de revista que caen una a una y movimiento a saltos, como hecho a mano. **Aprobado el 2026-12-15** («el estilo de papel recortado me encanta»).

Código: `kit/estilos/collage-fotos/` (`collage.py`, `recortar.py`). Muestras: `referencia_video.jpg` (video completo) y `referencia.jpg` (cierre con llamada a la acción). Fuente completa de un video de 15 s: `proyectos/que-hay-adentro/`.

**No es `papel-recortado`.** Aquel dibuja las cosas con cartulina y sirve cuando no hay fotos. Este usa **fotos reales**. Si hay fotos, va este.

## Cuándo usarlo
- Comida, productos, viajes, moda, mascotas, eventos: todo lo que tenga fotos con color.
- Historias personales o de marca: la persona recortada, con trazos de marcador.
- Parar el dedo en redes: una pregunta, un antes y después, una lista, una comparación.
- **Como acento sobre otro estilo:** un título, un recorte que entra, un cierre (ver «Mezclarlo»).

## Cuándo NO
- Demostrar cómo funciona un software paso a paso: ahí va la pantalla real.
- Temas graves (salud, duelo, legal) o marcas de lujo sobrio.
- Si las fotos son malas o con marca de agua. Primero se consiguen buenas.

## Las reglas que lo hacen funcionar
1. **Fotos reales y con licencia** (CC0 o del cliente). Se anota de dónde salió cada una.
2. **Un fondo distinto por escena:** rayos, franjas, cuadros, ondas o liso, en dos tonos del mismo color saturado.
3. **Una transición distinta por escena:** corte con golpe, papel rasgado, tiras, la pieza que crece hasta llenar. Repetir la misma aburre.
4. **Un protagonista grande** (del 70 al 90 % del ancho) y de 3 a 6 acompañantes que se montan sobre él.
5. **Un momento de calma:** una escena sin color y sin música antes de la mejor. Sin eso todo pesa igual.
6. **Todo golpe cae en el pulso,** haya o no música. Sonido, solo si lo piden. Pulsos a fotograma exacto con `golpes=`.
7. **El mensaje está desde el segundo 0, no solo al final.** Lo que se ve es una metáfora del producto y cada escena dice algo de él. Pegarle una llamada a la acción a un video que habla de otra cosa no funciona: «un video de frutas de papel, ¿qué me dice a mí?». Ejemplo resuelto: `proyectos/que-hay-adentro/corte.py` (la fruta es tu video sin editar, con botón de play; cada corte es un beneficio).
8. **Textos dentro de la zona segura:** entre y 270 y 1440, y la llamada a la acción entre x 64 y 940.

## Colores y letras
Fondos: azul `#1f4bff`/`#3d69ff`, menta `#25d0b6`/`#8df0de`, rosa `#ff2f87`/`#ff4c98`, morado `#7a2cff`/`#9a5cff`, naranja `#ff7a1a`/`#ff9d3c`, gris de calma `#d9d2c5`. Para un cliente, cambia estos por los suyos y deja el blanco y el negro en las letras.

Letras de revista: Alfa Slab One, Bowlby One, Titan One y Chango, mezcladas. Máximo 4 palabras por línea. Lo que debe leerse de corrido (la llamada a la acción) va en una `tira` con Caveat Brush, nunca en letras sueltas.

## Cómo se hace
Python con OpenCV (el de `.venv`, o `motor/.venv` si ahí está instalado). No usa navegador ni GPU.

**1. Recortar.** `recortar.py foto.jpg rec/cosa.png`; con `--color 140` quita la sombra pegada (súbelo si queda algo), con `--caja` o `--puntos` saca algo de una foto con fondo, con `--hueco` prepara el agujero para meter otra foto, y con `--persona inicio,duración` saca a alguien de un video. **Mira cada recorte sobre un color fuerte antes de usarlo.**

**2. Armar.** Una función `cuadro(t)` que devuelve una `Hoja`:

| Función | Para qué |
|---|---|
| `Hoja(w, h)` + `.rayos .franjas .cuadros .ondas .liso` | La mesa. Sin fondo queda transparente |
| `.pega(recorte, x, y, ancho, g=giro, dist=altura)` | Poner un recorte con orilla y sombra |
| `.letras(txt, y, tamaño, segundos)` | Letras de revista que caen una a una |
| `.tira(txt, x, y, tamaño)` | Frase completa a pincel |
| `.trazo(puntos, color, grosor, u)` | Marcador: flechas, subrayados, círculos |
| `.gotas(x, y, colores, t)`, `.sacude(t)` | Jugo o confeti, y el golpe de cámara |
| `.rasga(otra, y)` | Pasar a otra escena rompiendo el papel |
| `mitades(recorte)`, `mundo(recorte, hueco, foto)` | Partir algo en dos; meter una foto dentro |
| `tiembla(t, n)`, `cae(t, desde)`, `sal`, `entra`, `rebota` | El pulso de lo hecho a mano |

**3. Sacar.** `imagen(hoja, 'x.png')`; `video(cuadro, seg, 'x.mp4', golpes=(…))`; `video(cuadro, seg, 'x.mov')` con transparencia. El sonido, si lo piden, se agrega con la skill `sonido-y-voz`. Ejemplo completo: `ejemplo/cierre.py` (`foto`, `video` o `capa`).

## Mezclarlo con otro estilo
Saca la pieza en `.mov` (transparente) y ponla encima de cualquier video:

```bash
ffmpeg -i base.mp4 -itsoffset 3.2 -i capa.mov -filter_complex "[0][1]overlay=eof_action=pass:format=auto" … salida.mp4
```

Qué pedazo llevar según lo que falte:

| A la pieza le falta | Lleva de aquí |
|---|---|
| Gancho en el primer segundo | `letras` con una pregunta |
| Explicar un antes y después | `mitades` o `rasga` |
| Señalar algo en una pantalla o en una toma | `trazo` (flecha o círculo) |
| Que la persona resalte | la persona recortada sobre `rayos` por 1 o 2 s |
| Que actúen al final | `tira` con la llamada a la acción |

Las reglas para mezclar sin que parezca un disfraz están en `docs/cual-estilo.md`, sección 6.

## Con personas
Solo luz, color y tinta de impresión: **nunca** se les cambia la cara, el cuerpo ni la ropa, ni se las pone donde no estuvieron. No se inventa nada de su vida. La persona aprueba antes de publicar.

## Errores típicos
- Sombras y hojas pegadas al recorte: se ven quietas en la foto y saltan al moverse.
- Movimiento suave a 30 por segundo: pierde el encanto. Siempre 15 poses por segundo.
- Temblor grande: parece un error. Uno o dos píxeles bastan.
- Todas las sombras iguales: lo que está más alto lleva `dist` mayor.
- Luces de color del estudio: al corregirlas, mira los lentes y el pelo, que quedan con manchas turquesa o moradas.

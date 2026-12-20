# Promo de Aura (16:9, 22,5 s)

Promo corta de **Aura**, la asistente de voz de BizzGrowth, para la cabecera del README de Aura.

- **Estilo base:** `interfaz-ampliada` (la pantalla real y la cámara en el detalle), en 16:9, con la skill `pieza-grafica`. Una frase en Instrument Serif fuera de la pantalla; dentro, solo lo que Aura tiene de verdad.
- **Material real:** `img/original/` son las imágenes del README de Aura (`docs/aura/*.png`, hechas con su interfaz real) y su ícono (`aura/aura_icon.svg`). Nada de interfaz inventada. Los datos de la pantalla son los de ejemplo que ya trae el README (Marta Ruiz, 600 123 456).
- **Cómo se anima:** `capas.py` fabrica `img/*_fondo.png`, cada imagen sin sus elementos. En `promo.html` cada elemento vuelve en su sitio como un recorte (`clip-path`) de la imagen original. La onda de voz es la del HUD de Aura (`aura/hud.py`), portada a canvas en `onda.js`, con la misma geometría, colores y física.
- **Sin sonido:** es para un README (las imágenes animadas no llevan audio). Si se usa en redes, los efectos van con la skill `sonido-y-voz`.

## Guion
| Segundo | Se ve |
|---|---|
| 0–3 | La onda de Aura y la promesa: «Le hablas. *Ella lo hace.*» y «Aura, la asistente de voz que maneja tu computadora por ti.» |
| 3–9 | «Pídeselo *en voz alta.*»: su onda escucha y aparece «Abre Spotify y pon mi lista de concentración». «Ella *se encarga.*»: la onda habla, la respuesta con «Hecho» y la gota con su visto |
| 9–13,5 | «Te señala *dónde pulsar.*»: el paso 1, «Escribe tu correo», «Pulsa Guardar» y el anillo que se dibuja alrededor de Guardar |
| 13,5–18 | «Pregunta solo *cuando importa.*»: «¿Lo hago?» antes de enviar el correo y la cuenta atrás con la gota en pausa |
| 18–22,5 | Ícono, «Aura», «Le hablas. *Ella lo hace.*» y «Un producto de BizzGrowth»; fundido al fondo vacío para que el bucle no salte |

## Volver a sacarla (desde la raíz del repo, en Linux o WSL)
```bash
python3 proyectos/promo-aura/capas.py      # solo si cambian las imágenes de img/original/
kit/herramientas/turno.sh foto node kit/herramientas/render.js proyectos/promo-aura promo.html - --cpu --fotos 4.4,6.75,12.9,17.2,21.5 --carpeta proyectos/promo-aura/salida/fotos_n
kit/herramientas/turno.sh video node kit/herramientas/render.js proyectos/promo-aura promo.html proyectos/promo-aura/salida/promo_aura.mp4 --cpu --workers 1
# bucle para el README: WebP animado de 880 px a 15 fps
ffmpeg -i proyectos/promo-aura/salida/promo_aura.mp4 -vf "fps=15,scale=880:-2:flags=lanczos" -c:v libwebp -q:v 72 -compression_level 6 -loop 0 -an proyectos/promo-aura/salida/promo.webp
```
Si el clon tiene fines de línea CRLF (Windows), `turno.sh` no arranca: usa `bash <(tr -d '\r' < kit/herramientas/turno.sh) …`.

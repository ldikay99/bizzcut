# Revisión

Se revisa con **fotos**, no reproduciendo el video. Claude no puede ver un video, pero sí imágenes. Además, una hoja de fotogramas muestra cosas que de corrido se escapan: un cuadro en blanco, un texto cortado, un bloque que se pisa con otro.

## Las herramientas

```bash
# composición sin renderizar el video (segundos de la escena): lo más rápido para iterar
node kit/herramientas/render.js proyectos/<reel> escena_x.html - --fotos 1,3.5,7,10.5 --carpeta proyectos/<reel>/salida/fotos

# video terminado: hoja con un fotograma cada 2 s (o --cada 1)
python kit/herramientas/revisar.py proyectos/<reel>/salida/final.mp4

# cada unión, cuadro por cuadro (de 0,2 s antes a 0,4 s después)
python kit/herramientas/revisar.py proyectos/<reel>/salida/final.mp4 --uniones 24,37.1,43.4

# fotogramas sueltos a tamaño completo, para leer textos chicos
python kit/herramientas/revisar.py proyectos/<reel>/salida/final.mp4 --en 33.5,35.2 --grande
```

Las imágenes quedan en `salida/final_revision/`.

## Qué mirar

**Primero, si la pieza merece mostrarse:** la lista de sí o no de [criterio.md](criterio.md), sección 7. Lo de aquí abajo es lo técnico.

**Cuántos fotogramas:** en los cambios, de 6 a 10 por segundo; una hoja cada 2 s no enseña un parpadeo ni un texto que salta. Hoja a tamaño de celular (vertical 200 px de ancho por cuadro; horizontal, 400):

```bash
ffmpeg -v error -y -ss 4 -t 4 -i proyectos/<p>/salida/video.mp4 -vf "fps=8,scale=200:-1,tile=8x4" -frames:v 1 proyectos/<p>/salida/hoja.jpg
```

**En cada escena (fotos en los instantes de cambio y en el último fotograma):**
- [ ] Ningún texto cortado, desbordado ni encimado: chats, chips, etiquetas, filas.
- [ ] Nunca dos subtítulos a la vez. La franja de arriba queda libre de otros elementos.
- [ ] Cada cosa entra cuando se nombra, contrastando con `palabras.json`.
- [ ] Nunca más de 2,5 s sin cambio visible.
- [ ] Nada importante en la zona de la interfaz de Reels (abajo y a la derecha).
- [ ] Ningún cuadro vacío al principio ni al final.

**En el reel armado:**
- [ ] Las uniones (`--uniones`) cortan limpio, sin cuadros negros ni de otra toma.
- [ ] Subtítulos de cámara sincronizados con la boca. Si se adelantan o atrasan en todo el reel, el `corte.mp4` cambió después de transcribir: hay que volver a transcribir.
- [ ] La clave del invitado en verde lima, solo cuando habla el invitado.
- [ ] Audio: `armar.py` lo deja en −14 LUFS y −1,5 dBTP. Si hay música, que no tape la voz.
- [ ] Duración: `capa_subs.html` lleva `data-duration` igual a la del corte.

## Cuando algo sale mal

| Qué se ve | Causa típica | Arreglo |
|---|---|---|
| Un estado o contador que no cambia nunca | `tl.call` / `onUpdate` | `tl.set` (ver 03-escenas.md) |
| Algo aparece congelado o en otro lugar | animación CSS o `setTimeout` | pasarla a la línea de tiempo |
| La clave aparece antes de decirse | se movió el degradado del CSS | dejar `caso.css` como está |
| Subtítulos dobles | la toma no era cruda (traía subtítulos quemados) | usar la toma original del celular |
| Todo corrido unos segundos | se transcribió otra versión del corte | volver a transcribir `salida/corte.mp4` |
| Texto con otra tipografía | no cargó la fuente | revisar `kit/fuentes/` y la ruta `../../kit/...` |

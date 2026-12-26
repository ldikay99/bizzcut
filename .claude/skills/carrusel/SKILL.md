---
name: carrusel
description: Diseña un carrusel de Instagram o LinkedIn (láminas 1080×1350) con gancho en la portada, una idea por lámina, continuidad visual entre láminas y cierre con llamada a la acción. Úsala cuando pidan "un carrusel", "un post de varias imágenes", "una guía deslizable" o "pasa esto a carrusel".
---

# Carrusel

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Un carrusel es una promesa en la portada y su cumplimiento lámina a lámina. Si la portada no promete nada, nadie desliza.

## Estructura
| Lámina | Qué lleva | Regla |
|---|---|---|
| 1 · Portada | El gancho: un resultado, un error o una pregunta | 8 palabras como máximo. Sin logo grande |
| 2 | Por qué importa, o el problema dicho con un ejemplo | Aquí se decide si siguen |
| 3 a N−1 | Una idea por lámina, numerada | Titular de 6 palabras y 2 líneas de apoyo |
| N · Cierre | Resumen en una línea y **una** llamada a la acción | «Guárdalo», «Envíaselo a…» o «Comenta PALABRA» |

De 5 a 8 láminas. Más de 10 solo si cada una se sostiene sola.

## Pasos
1. **Escribe todo el texto primero**, lámina por lámina, como lista. Muéstralo antes de diseñar.
2. **Elige un estilo** (`docs/cual-estilo.md`). Los que mejor aguantan varias láminas: `editorial-suizo` (frases), `cuaderno-marcador` (pasos), `datos-historia` (un dato por lámina), `isometrico` (un paso del recorrido por lámina).
3. **Arma la continuidad:**
   - misma grilla, mismos márgenes y mismo lugar para el número (`02/07`) en todas;
   - un elemento que **cruza el borde** entre una lámina y la siguiente: una línea, una flecha o media forma que se completa al deslizar;
   - en la portada, una pista de que hay más: flecha o el borde de la lámina 2.
4. **Constrúyelo como una sola pieza.** Copia `.claude/skills/carrusel/plantilla.html` a `proyectos/<p>/carrusel.html` (cambia `../../../kit` por `../../kit`). Cada `<section data-start="N" data-duration="1">` es una lámina: la foto del segundo 0.5 es la primera, la del 1.5 la segunda. Una lámina más = una sección más, `data-duration` de la raíz +1 y un tiempo más en `--fotos`.
   `kit/herramientas/turno.sh foto node kit/herramientas/render.js proyectos/<p> carrusel.html - --cpu --fotos 0.5,1.5,2.5,3.5,4.5 --carpeta proyectos/<p>/salida/laminas_v1`
5. **Revisa en fila:** pega las láminas una al lado de otra y mira los bordes:
   `cd proyectos/<p>/salida/laminas_v1 && ffmpeg -v error -y -i f001_0.5s.png -i f002_1.5s.png -i f003_2.5s.png -i f004_3.5s.png -i f005_4.5s.png -filter_complex hstack=5 fila.jpg`
6. Entrega `01.jpg` a `0N.jpg` y el texto de la publicación (skill `texto-publicacion`).

## Ejemplo
**Bien** (vivero): portada «3 razones por las que se te muere la suculenta» → una razón por lámina con su dibujo → cierre «Guárdalo para tu próxima planta».
**Mal:** portada «Tips de jardinería» → láminas con párrafos → cierre con tres llamadas a la acción y el teléfono. No promete nada, no se lee y no dice qué hacer.

## Revisión
- [ ] La portada se entiende sola y da ganas de deslizar.
- [ ] Una idea por lámina; ninguna pasa de 25 palabras.
- [ ] Texto mínimo de 34 px en 1080 de ancho.
- [ ] El número de lámina y los márgenes no saltan de una a otra.
- [ ] Lo que cruza el borde coincide al píxel en ambas láminas.
- [ ] El centro 1080×1080 de la portada funciona en la cuadrícula del perfil.
- [ ] Una sola llamada a la acción, en la última.

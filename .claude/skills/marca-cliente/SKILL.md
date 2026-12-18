---
name: marca-cliente
description: Prepara la ficha de marca de un cliente (logo, colores, tipografía y tono) a partir de lo que entregó, sin inventar nada, para aplicarla a cualquier estilo. Úsala cuando llegue un cliente nuevo, cuando pidan "con los colores de mi marca", "que se parezca a mi negocio", "usa mi logo" o antes de la primera pieza de cualquier negocio.
---

# Contenido a partir de la marca del cliente

Se trabaja con lo que el cliente **dio**. Lo que falta se pregunta; no se completa imaginando.

## Qué pedir (una sola vez)
- Logo en el mejor archivo que tenga (SVG o PNG grande con fondo transparente).
- Sus colores, si los sabe. Si no, salen del logo.
- De 3 a 5 publicaciones suyas que le gusten y una que no.
- Cómo le habla a sus clientes: ¿de tú o de usted?, ¿con humor o serio?
- Lo que **no** se puede decir o mostrar.

## Pasos
1. **Carpeta:** `proyectos/<cliente>/marca/` con los archivos tal como llegaron (no se editan los originales). Si son datos de un cliente real, esa carpeta no va al repo.
2. **Colores del logo,** medidos, no a ojo:
   `source .venv/bin/activate && python .claude/skills/marca-cliente/colores.py proyectos/<cliente>/marca/logo.png`
   Imprime los colores dominantes en hexadecimal con su porcentaje. Ignora blanco, negro y transparente.
3. **Asigna papeles:** un color **principal** (el que más pesa en el logo), uno de **acento** y un neutro claro para fondos. Si el logo tiene un solo color, el acento se pregunta; mientras tanto, usa el principal y neutros.
4. **Comprueba el contraste:** el texto sobre el color principal tiene que leerse. Si no se lee en blanco ni en negro, ese color va solo en formas, no bajo texto.
5. **Tipografía:** si el cliente tiene una con licencia y da el archivo, se usa. Si no, se usa la del estilo elegido y **se dice**; no se busca «una parecida» a la del logo para hacerla pasar por la suya.
6. **Tono:** saca tres frases reales de sus publicaciones o mensajes y escribe tres reglas («tutea», «frases cortas», «nunca dice “oferta”»).
7. **Escribe `proyectos/<cliente>/marca/MARCA.md`** con la plantilla de abajo.
8. **Aplica** en el estilo elegido cambiando solo sus variables CSS (`--sz-acento`, `--dt-dato`, `--st-a` y `--st-b`, `--ia-marca`, `--is-a`…; en la skill `imagen`, `--fondo`, `--tinta` y `--acento`). El estilo conserva sus reglas.

## Plantilla de `MARCA.md`
```
# <Negocio>
Qué vende y a quién: …
Logo: marca/logo.svg · versión clara: … · zona libre alrededor: la altura de una letra
Colores: principal #…… · acento #…… · fondo #…… · texto #……   (medidos del logo el <fecha>)
Tipografía: <la suya, con licencia> | la del estilo (no entregó la suya)
Tono: 1) … 2) … 3) …   Ejemplo real: «…»
No se dice / no se muestra: …
Ya contestó: <lo que dijo en encargos anteriores, para no volver a preguntarlo>
Pendiente de preguntar: …
```

## El logo
- Se usa el archivo original: no se redibuja, no se recolorea, no se deforma ni se le añaden efectos.
- Pequeño y en una esquina, o en el cierre. Nunca es el protagonista de la pieza.
- Si solo hay un JPG con fondo blanco, se usa sobre blanco y se pide uno mejor.

## Ejemplo
**Bien:** el logo de una cafetería trae terracota `#c4552d` y crema. Ficha: principal terracota, fondo crema, acento «pendiente de preguntar». En `semitono-retro`, `--st-a` pasa a terracota y `--st-b` se queda en un azul oscuro neutro, avisando que el segundo color es una propuesta.
**Mal:** «le puse un verde menta porque combina», una tipografía «igualita» bajada de internet y un eslogan que el cliente nunca dijo.

## Revisión
- [ ] Cada color de la ficha viene del logo o lo dio el cliente; lo propuesto está marcado como propuesta.
- [ ] El logo es el archivo original, sin tocar.
- [ ] Ningún eslogan, dato o promesa que el cliente no haya dado.
- [ ] El tono tiene un ejemplo real que lo respalda.
- [ ] La lista de «pendiente de preguntar» existe y se le envió.
- [ ] Nada de un cliente real quedó dentro del repo.

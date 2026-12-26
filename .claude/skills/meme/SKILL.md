---
name: meme
description: Crea memes para una marca o una persona con su propia foto o una libre, en cinco formatos (leyenda, clásico, paneles, versus y etiquetas). Úsala cuando pidan "un meme", "algo chistoso", "algo con humor", "un post gracioso", "que se haga viral" o "algo que se sientan identificados".
---

# Meme

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Un meme es una situación que la gente reconoce, contada en dos segundos. El diseño casi no importa; **el chiste lo es todo**. Muestras: `kit/imagenes/referencia_memes.jpg`.

## 1. Encuentra la situación
Si no la dio, haz **una** pregunta: «¿Qué es eso que te pasa siempre con tus clientes (o en tu trabajo) y que cuando lo cuentas los demás dicen "¡me pasa!"?».
- Tiene que ser concreta. «Los lunes son difíciles» no. «El cliente que pide el logo más grande por quinta vez» sí.
- Se ríe **de uno mismo o de la situación**, no del cliente, de un grupo ni de alguien con nombre.

## 2. Escribe tres versiones antes de diseñar
Quita palabras hasta que se rompa. La gracia va **al final**, o en la foto. Enseña las tres en texto si la persona quiere opinar; si no, elige tú la más corta.

**Bien:** «Cliente: "es un cambio chiquito" / Yo a las 2 a. m.:» con un gato de ojos enormes. La foto termina el chiste.
**Mal:** «Cuando un cliente te pide un cambio pequeño pero en realidad te toma toda la noche 😂😂». Lo explica, y explicado no da risa.

## 3. Elige el formato
| Formato | Para | Clase |
|---|---|---|
| Leyenda arriba, foto abajo | Casi todo. «Yo cuando…», diálogo y reacción | `m-leyenda` |
| Letra con filo, arriba y abajo | Humor clásico, dos golpes | `m-clasico` |
| Filas de foto y frase | Esto no / esto sí; de menos a más | `m-paneles` |
| Lado a lado | Expectativa y realidad, antes y ahora | `m-versus` |
| Nombres sobre la foto | Cuando la escena ya es la metáfora | `m-etiquetas` |

Copia `kit/imagenes/ejemplos/meme_<formato>.html` a `proyectos/<p>/`, cambia texto y foto, y saca con `node kit/imagenes/imagen.mjs proyectos/<p>/meme.html`.

## 4. La foto
- **La cara manda:** perro, gato u objeto con «expresión», o la persona que pide el meme, si quiere salir.
- Suya o libre (CC0). Las plantillas famosas (Drake, el novio distraído…) son fotos con dueño: para la cuenta de una marca no se usan. Se hace el mismo formato con foto propia.
- No uses a un desconocido, un famoso ni un menor. No pongas en boca de alguien real algo que no dijo.

## 5. Que siga pareciendo un meme
- Sin degradados, logo grande, colores de marca ni llamada a la acción. En cuanto parece anuncio, deja de dar risa. Si hace falta, el nombre va en `.firma`, chiquito.
- Con la ortografía de cómo habla la gente, pero sin errores que distraigan.
- La venta va en el texto de la publicación, no en la imagen (skill `texto-publicacion`).

## Antes de entregar
- [ ] ¿Se entiende sin explicarlo a alguien de fuera del negocio? Si solo lo entiende el gremio, que sea a propósito.
- [ ] ¿Alguien podría sentirse burlado? Cambia el blanco del chiste.
- [ ] ¿La última palabra es la que da risa?
- [ ] Se lee en `_mini.jpg`.

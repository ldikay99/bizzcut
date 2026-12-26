---
name: anuncio-pagado
description: Prepara las piezas y los textos de un anuncio pagado para Instagram, Facebook o TikTok: versiones por formato, texto principal, título y variantes para probar. Úsala cuando pidan "un anuncio", "una pauta", "creativos para ads", "para Meta Ads" o "variantes para probar". No configura ni publica campañas.
---

# Anuncio pagado

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

Un anuncio llega a gente que **no conoce la marca** y que no pidió verlo. Tiene que entenderse solo, sin sonido y en dos segundos.

## En qué se diferencia de una publicación
- **No hay contexto.** El nombre del negocio y qué vende deben quedar claros en la pieza.
- **Una oferta, una acción.** El botón lo pone la plataforma («Enviar mensaje», «Más información»): la pieza no lleva «comenta» ni «link en bio».
- **Se prueba.** Nunca se entrega una sola versión.
- **Lo que promete, se cumple.** Las plataformas rechazan promesas de resultados, antes y después de salud, y textos que señalan a la persona («¿Estás gordo?»). Revisa las políticas vigentes de la plataforma antes de entregar: cambian.

## Con qué se hace
Con foto real, la skill `imagen`: cada variante en una **composición distinta**, así se prueba algo de verdad y no tres veces lo mismo. Sin foto, `pieza-grafica`.

## Qué se entrega
| Pieza | Detalle |
|---|---|
| Imagen o video en 9:16 | Historias y reels. Zonas seguras |
| La misma idea en 4:5 o 1:1 | Feed. Recompuesta, no recortada |
| Texto principal | 1 a 3 líneas; lo importante en la primera |
| Título | 5 palabras o menos, junto al botón |
| Variantes | 2 o 3 ganchos distintos sobre la misma oferta |

Video: de 6 a 15 s, con el producto y la oferta en los primeros 2 s.

## Pasos
1. **Pregunta lo que es del cliente:** qué ofrece, a quién, hasta cuándo, qué pasa cuando tocan el botón (¿mensaje, formulario, tienda?) y qué no se puede prometer. No inventes descuentos ni precios.
2. **Una frase de oferta:** qué recibe, quién y qué tiene que hacer. Ejemplo: «Agenda de reservas para barberías: pruébala con tu propio local».
3. **Tres ganchos** de moldes distintos (skill `guion-video-corto`): un dolor, un resultado, una demostración.
4. **Elige el estilo** por lo que hay que probar (`docs/cual-estilo.md`): `interfaz-ampliada` si es software, `objeto-3d` o `papel-recortado` si es producto, `datos-historia` si hay un resultado real, `editorial-suizo` si la oferta es la noticia.
5. **Construye la versión base** y de ella las variantes: cambia **una** cosa por variante (el gancho, o la imagen, o el color), para saber qué funcionó.
6. **Recompón** cada variante en 9:16 y en 4:5 o 1:1.
7. **Textos:** principal, título y una descripción corta por variante.
8. Entrega en `proyectos/<p>/salida/anuncios/` con nombres claros (`A_dolor_9x16.mp4`, `A_dolor_4x5.jpg`) y un `textos.md`.

## Ejemplo
**Bien** (sistema de reservas):
- A · dolor: «¿Otra vez el teléfono mientras cortas?» + la agenda llenándose.
- B · resultado: «Tus clientes reservan solos.» + la misma pantalla. (Sin cifras: «dos turnos nuevos» solo si el cliente tiene el dato.)
- C · demostración: 8 s de la interfaz, sin titular, y al final el nombre.
Texto principal: «Deja de contestar el teléfono con las tijeras en la mano. La agenda se arma sola.» Título: «Pruébalo en tu barbería».

**Mal:** una sola pieza con el logo gigante, «¡Somos la mejor app del mercado! Garantizamos el doble de clientes» y «link en bio». Promesa que no se puede cumplir, sin prueba y con una llamada que en un anuncio no existe.

## Revisión
- [ ] Se entiende sin sonido y sin conocer la marca.
- [ ] En 2 s se sabe qué es y para quién.
- [ ] Una oferta y ninguna llamada a la acción dentro de la pieza que compita con el botón.
- [ ] Sin promesas de resultados, testimonios ni cifras inventadas; sin precios que el cliente no dio.
- [ ] Cada variante cambia una sola cosa.
- [ ] Versiones 9:16 y 4:5 o 1:1 compuestas, no recortadas.
- [ ] Se avisó que la aprobación final depende de las políticas de la plataforma.

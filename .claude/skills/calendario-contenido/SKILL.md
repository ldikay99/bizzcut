---
name: calendario-contenido
description: Arma el calendario de contenido de un negocio para una semana o un mes: qué pieza sale cada día, con qué objetivo, en qué formato y con qué estilo, de modo que se pueda producir con este repo. Úsala cuando pidan "un calendario", "un plan de contenido", "qué publico este mes", "una parrilla" o "organízame las redes".
---

# Calendario de contenido

Un calendario no es una lista de fechas: es decidir **para qué** sale cada pieza y que el conjunto no se repita.

## Antes de llenar
Tres datos que solo el negocio sabe. Si no los dio, pregúntalos juntos:
1. **Qué quiere vender este mes** (un producto, un servicio, una fecha).
2. **Cuántas piezas puede sostener** de verdad. Tres buenas por semana ganan a siete flojas.
3. **Qué fechas propias tiene:** aniversario, temporada alta, lanzamiento, cierre.

No inventes efemérides. Las fechas comerciales (Día de la Madre, Amor y Amistad) cambian según el país: confírmalas con el cliente.

## La mezcla
Cada pieza cumple **un** papel. Reparte así una semana de tres o cuatro piezas:

| Papel | Para qué | Estilos que le sirven | Cuántas |
|---|---|---|---|
| Atraer | Que te descubra quien no te sigue | reel con persona, `semitono-retro`, `editorial-suizo` | 1 |
| Enseñar | Que te guarden y vuelvan | `cuaderno-marcador`, carrusel, `isometrico` | 1 |
| Demostrar | Que te crean | `datos-historia`, `interfaz-ampliada`, `reel-caso-cliente` | 1 |
| Vender | Que escriban hoy | `objeto-3d`, `papel-recortado`, historia con llamada a la acción | 1, no más |

Si todo vende, nadie mira. Si nada vende, nadie compra.

## Pasos
1. **Ficha de marca** lista (skill `marca-cliente`).
2. **Tres o cuatro temas del mes,** sacados de lo que el negocio vende y de lo que sus clientes preguntan. Ideas por tipo de negocio: `docs/ideas/`.
3. **Llena la tabla.** Una fila por pieza:
   `fecha | papel | idea en una frase | gancho | formato | estilo | llamada a la acción | qué necesito del cliente`
4. **Revisa el conjunto:** no más de dos piezas seguidas con el mismo estilo ni con el mismo papel; como máximo tres estilos en el mes.
5. **Marca lo que depende del cliente** (fotos, datos, permisos) con fecha límite: sin eso, la pieza no sale.
6. **Ordena la producción:** primero las que no dependen de nadie; las que comparten estilo, juntas.
7. Entrega la tabla en `proyectos/<cliente>/calendario_<mes>.md`. Las historias del día a día no se planean aquí: van aparte (skill `historia-instagram`).

## Ejemplo (una semana de una panadería)
| Día | Papel | Idea | Formato · estilo | Llamada |
|---|---|---|---|---|
| Lun | Enseñar | Cómo guardar el pan para que dure | Carrusel · cuaderno-marcador | Guárdalo |
| Mié | Demostrar | Se acaba antes de las [hora], con sus ventas reales | Post · datos-historia | Comenta PAN |
| Vie | Vender | Pan del sábado: nueces y miel | Post · papel-recortado | Aparta el tuyo |
| Sáb | Atraer | El sonido de la corteza al cortar | Reel corto con tomas reales | Envíaselo a… |

**Mal:** «Lunes: frase motivacional. Martes: promoción. Miércoles: frase motivacional. Jueves: promoción…». No tiene temas, no enseña ni demuestra y se podría publicar en cualquier negocio.

## Revisión
- [ ] Cada fila tiene papel, gancho y llamada a la acción.
- [ ] Ninguna pieza se podría publicar tal cual en la competencia.
- [ ] Las fechas especiales las confirmó el cliente.
- [ ] Todo se puede producir con un estilo del repo; lo que exige fotos o tomas del cliente está marcado.
- [ ] La cantidad es la que el negocio dijo que puede sostener.
- [ ] Ninguna cifra ni resultado prometido que no exista.

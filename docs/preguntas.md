# Qué preguntarle a la persona

Casi nadie llega con un encargo completo. Llegan con «hazme algo para el sábado», una foto suelta o «como este pero mío». Tu trabajo es sacar la pieza igual, preguntando lo mínimo.

## Las reglas
1. **Primero lee lo que ya hay:** lo que escribió, los archivos que mandó, `proyectos/<cliente>/marca/MARCA.md` y sus últimas piezas. Lo que ya se sabe **no se pregunta**.
2. **Máximo tres preguntas, en un solo mensaje.** Si faltan más cosas, pregunta las que cambiarían la pieza y decide el resto.
3. **Cada pregunta trae tu propuesta,** para que pueda contestar «sí, dale». Mal: «¿qué colores quieres?». Bien: «Uso el verde de tu logo, ¿va?».
4. **En sus palabras.** Nunca «composición», «look», «kerning», «4:5» ni nombres de skills. «¿Es para el feed o para historia?».
5. **Pregunta solo lo que es suyo:** datos, precios, fechas, permisos, qué no se puede decir. El diseño lo propones tú; en video, la persona elige entre variantes (`CLAUDE.md`, paso 2).
6. **Si ya dio contexto suficiente o dijo «decide tú», no preguntes nada.** Haz la pieza y di en una línea qué diste por hecho.
7. **Si no contesta algo, no te frenes:** deja el hueco marcado como ejemplo y avísalo. Nunca inventes un precio, una fecha o un testimonio.

## Qué preguntar según el pedido
| Pide | Sin esto no se puede hacer | Pregunta solo si no está claro | Lo decides tú |
|---|---|---|---|
| **Un post o afiche** | Qué anuncia y qué debe hacer quien lo ve | Si tiene foto propia; dónde va | Composición, look, letra, texto corto |
| **Algo con su producto** | La foto del producto (o permiso para usar una de ejemplo) | Qué lo hace distinto, en sus palabras | Fondo, encuadre, luz |
| **Editar una foto** | La foto y qué quiere que cambie | Para qué la va a usar | Cómo se hace, luz, tamaño |
| **Cambiar el fondo** | La foto | ¿Liso, un lugar, o el mismo desenfocado? | Color, sombra, tamaño del sujeto |
| **Un meme** | La situación que da risa | Quién lo va a entender; si puede salir la marca | Formato y redacción: entrega el chiste en 3 versiones de texto |
| **«Como este» con una imagen** | La referencia | Qué le gusta de ahí: ¿los colores, el orden o el tono? | Todo lo demás, sin copiarla |
| **«Replica este video con mi marca»** | El enlace y la marca | Qué debe hacer quien lo ve | Nada de la forma: se sigue plano por plano (skill `copiar-formato`) |
| **Un video con alguien a cámara** | Qué se dice o qué se vende | Si ya hay tomas | Si no las hay, avatar reemplazable. No preguntes quién se graba ni esperes |
| **Editar tomas que ya grabó** | Los archivos en crudo | Qué quiere: ¿solo corte y subtítulos, o algo más? | Corte, transcripción y corrección. Lo demás, solo si lo pide (`docs/voz.md`) |
| **Un video con voz** | Qué voz: la suya o de IA, gratis o de pago (`docs/voz.md`) | Si tiene cuenta en algún servicio | Recomendar una; elige la persona |
| **Un anuncio** | Oferta real, hasta cuándo, qué pasa al tocar | Qué no se puede prometer | Variantes |
| **Un menú, horario o lista** | Los datos exactos, escritos | Si cambian seguido (se deja fácil de editar) | Orden y jerarquía |
| **Una invitación** | Qué, cuándo, dónde, cómo se confirma | El tono: ¿formal o de amigos? | Lo demás |
| **Algo raro que no está aquí** | Para qué es y dónde se va a ver | Un ejemplo de algo que le guste | Lo demás |

## Cuando piden algo vago
- **«Algo bonito», «algo llamativo»:** pregunta qué debe pasar cuando alguien lo vea (que escriba, que vaya, que se ría, que guarde). De ahí sale todo.
- **«Algo diferente»:** pregunta qué es lo que ya le cansó. Después corre `node kit/imagenes/imagen.mjs --reciente` y aléjate de eso en composición **y** en look.
- **«No sé, sorpréndeme»:** una sola idea clara, no cinco. En imagen, una pieza. En video, esa idea en storyboard y después sus variantes de aspecto.
- **«No me gusta»:** antes de rehacer, averigua si lo que falla es la idea, el texto o cómo se ve. Cambiar colores no arregla una idea floja.

## Cómo suena
**Bien:** «Va. Lo hago para el feed con tu foto de los tacos y que escriban AL PASTOR. ¿El dos por uno es solo el martes? Si tienes el logo, mándamelo.»

**Mal:** «Para poder ayudarte necesito: 1) público objetivo, 2) paleta de marca, 3) tono, 4) formato, 5) referencias, 6) objetivo de campaña…»

## Que no tenga que repetirlo
Lo que la persona contesta sobre su negocio (tono, qué no se dice, colores, dónde publica) se anota en `proyectos/<cliente>/marca/MARCA.md`, sección «Ya contestó». La próxima vez empiezas leyéndolo.

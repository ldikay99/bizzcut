---
name: crear-contenido
description: Punto de entrada para cualquier pedido de contenido. Úsala primero cuando pidan una imagen, un meme, editar una foto, un post, un carrusel, un reel, una historia, un anuncio, una promo, un video de producto, un tutorial, una clase, un calendario o "algo para redes", sobre todo si no dicen el formato. Elige la pieza, el estilo, la skill y el orden de trabajo.
---

# Crear contenido

**Antes de empezar, lee `docs/criterio.md`** (lo que se exige) y pasa su lista de sí o no antes de mostrar algo.

## 1. Qué clase de pedido es
No todos piden igual. Antes de pensar en estilos, ubica cuál de estos es:

| Dice algo como… | Es | Ve a |
|---|---|---|
| «Quítale el fondo», «borra eso», «se ve oscura», «hazla vertical» | **Arreglar** una foto que ya existe. No se rediseña nada | `editar-foto` |
| «Algo chistoso», «un meme» | **Humor.** Manda el chiste, no el diseño | `meme` |
| «Replica este video», «copia este formato», o un enlace de video | **Réplica.** Se copia la forma, plano por plano; el mensaje es propio | `copiar-formato` |
| «Como este», y manda una imagen | **Referencia.** Se toma la razón, no la pieza | `imagen`, «Si mandan una referencia» |
| «Cámbiale el precio», «la misma pero en azul» | **Corregir** algo ya hecho. Se cambia solo eso, en una versión nueva | Su proyecto |
| «Pásalo a historia», «sácame más de este video» | **Adaptar** | `multiplicar-pieza` |
| «¿Qué publico?», «no sé qué poner» | **Idea** | `calendario-contenido`, `docs/ideas/` |
| «Algo diferente», «algo bonito» | **Vago** | `docs/preguntas.md`, «Cuando piden algo vago» |
| Un post, un afiche, un video, un anuncio… | **Crear.** Sigue abajo | |

**Preguntas a la persona:** `docs/preguntas.md`. Máximo tres, en un mensaje, con tu propuesta puesta. Si ya hay contexto o dijo «decide tú», ninguna.

Para crear, tres cosas que casi siempre se responden con lo que ya dijeron:
- **¿Se mueve?** No: imagen, carrusel o meme. Sí: video.
- **¿Sale una persona?** Sí: reel o clase, con sus tomas en crudo o, si no las hay, con un avatar reemplazable. No: pieza gráfica, promo, video de producto o tutorial. En parte: mixto. Los tres tipos están en `CLAUDE.md`, «Tres pasos, en este orden».
- **¿Dónde se ve?** Feed: 1080×1350. Reel o historia: 1080×1920. Computador, YouTube o página: 1920×1080.

## 2. Elige el estilo
**Lee `docs/cual-estilo.md`.** Se elige por lo que la pieza tiene que lograr (que deseen, que aprendan, que crean, que entiendan), no por lo más vistoso. Si es una imagen con foto o recorte, se decide además la **composición**, aparte del look: `docs/07-imagenes.md`. No todo es 3D: una frase, un dato o una explicación casi nunca lo necesitan. Un estilo base por pieza. Si el pedido mezcla varios, uno manda y el otro es un acento: sección 6 de ese documento.

## 3. Abre la skill
**Qué pieza**

| Pedido | Skill |
|---|---|
| Post, afiche, menú, invitación, portada o banner **con foto**; tono elegante, oscuro, de lujo, juvenil… | `imagen` |
| Arreglar una foto: fondo, objetos, luz, formato | `editar-foto` |
| Meme, humor | `meme` |
| Post, afiche, lámina, gráfico o video corto **dibujado o solo con letra** | `pieza-grafica` |
| Collage con fotos reales, «papel recortado», stop-motion, historia personal, o un acento de papel sobre otro video | `collage-fotos` |
| Carrusel | `carrusel` |
| Historia de Instagram | `historia-instagram` |
| Anuncio pagado y sus variantes | `anuncio-pagado` |
| Imagen de un producto como objeto 3D | `imagen-producto` |
| Imagen de temporada o campaña; letras de nieve, fuego, fruta | `imagen-temporada` |
| **Reel, anuncio o video de un negocio, app o servicio, sin personas (por defecto)**: se escribe en datos, no en código | `reel-estudio` |
| **La misma toma, antes y después de editarla**, con estilos de texto y una vitrina | `reel-estudio`, plantilla `antes-y-despues` |
| Reel cinematográfico de cualquier negocio, sin personas: varios problemas y una solución, o algo que se arma solo por partes | `reel-cine-producto` |
| Promo animada 3D sin personas | `promo-animada` |
| Reel promocional con alguien a cámara | `reel-promo` |
| Reel de un caso de cliente | `reel-caso-cliente` |
| Reel donde alguien explica algo (herramienta, truco, proceso, servicio) con tarjetas y mascota | `reel-explicador` |
| Video 16:9 que vende un software | `video-producto` |
| Tutorial de instalar, usar o adaptar un producto | `tutorial-producto` |
| Clase con apoyos visuales | `clase-con-apoyos` |

**Antes y después de la pieza**

| Necesitas | Skill |
|---|---|
| Logo, colores y tono de un cliente, sin inventar | `marca-cliente` |
| Qué publicar esta semana o este mes | `calendario-contenido` |
| Gancho y guion de un video corto | `guion-video-corto` |
| El texto de la publicación y la llamada a la acción | `texto-publicacion` |
| Sacar varios formatos de una pieza | `multiplicar-pieza` |
| Efectos de sonido, voz o mezcla | `sonido-y-voz` |
| Revisar antes de entregar (**siempre**) | `revision-final` |

¿Sin idea? `docs/ideas/` tiene 72, por tipo de negocio.

Si el pedido cabe en dos, elige la que mejor cumpla el objetivo y dilo; pregunta solo si cambia lo que la persona va a recibir. Si no cabe en ninguno, sigue «Un estilo nuevo».

## 4. Orden de trabajo
1. **Marca.** Si es para un cliente y no existe `proyectos/<cliente>/marca/MARCA.md`, primero `marca-cliente`.
2. **Mira la muestra aprobada** del estilo: es el nivel mínimo de calidad, **no la plantilla**. Mira también qué se hizo antes (`node kit/imagenes/imagen.mjs --reciente`) para no repetirlo.
3. **Propósito, antes del storyboard.** Una frase: quién mira, qué se lleva y **qué hace después** (`docs/criterio.md`, sección 1: no todo resuelve un problema). Si es para publicar, el storyboard ya trae la llamada a la acción y la idea conduce a ella. Un video bonito sin propósito no sirve para publicar: ya pasó con `que-hay-adentro`. Y si promociona algo, debe decir **qué es y para qué sirve** a alguien que nunca oyó de la marca: la cuenta puede no tener historial que lo explique (pasó con Navidad).
4. **Texto primero:** titular, apoyo y llamada a la acción, antes de componer.
5. **Imagen: composición. Video: storyboard y variantes,** según los tres pasos de `CLAUDE.md`. Todas las escenas en una hoja, con tiempo y texto; aprobada, de 2 a 4 variantes con letra. **Elige la persona.** Sin las dos aprobaciones no se anima.
6. **Construye** con el kit. Un video generado empieza en `kit/estudio/` (skill `reel-estudio`): datos, no código. Nunca desde cero: casi todo ya existe en `kit/`, `challenge/kit/`, `motor/` o `laboratorio/`.
7. **Fotos de control** antes de renderizar, con la lista de sí o no de `docs/criterio.md`. Corrige. Repite. Un efecto de fuego, agua, humo o tela se prueba antes, solo, en un clip corto.
8. **Render** por la cola (`kit/herramientas/turno.sh`) y `revision-final`. Sonido, solo si lo pidieron.
9. **Entrega** en `proyectos/<p>/salida/`, con la ruta completa, el texto de la publicación y qué revisaste.
10. **Si la aprueban, congélala** en `proyectos/<p>/versiones/vN_…/` (ver `revision-final`).

## 5. Con agentes
Si tu herramienta tiene subagentes, los perfiles están en `.claude/agents/`: `estratega`, `director`, `guionista-comercial`, `disenador-grafico`, `artista-visual`, `animador-escenas`, `sonidista`, `revisor-calidad`. Si no los tiene, asume esos papeles en ese orden: lee cada perfil cuando te toque su parte.

Para versiones paralelas, fija solo objetivo, público y restricciones técnicas. Si fijas también paleta y escenas, salen todas iguales. Eso es para ideas distintas; las variantes del paso 2 comparten escenas y cambian de aspecto.

## 6. Un estilo nuevo
1. Pide o busca una referencia que le guste a la persona y muéstrasela antes de construir.
2. Mide: tipografías, colores, tamaños, ritmo.
3. Código en `kit/estilos/<nombre>/` (parte de `kit/estilos/comun/`; mecánica en `docs/06-piezas-html.md`), con un ejemplo de imagen, uno de video y `referencia.jpg`. Fuentes solo con licencia libre y con el archivo dentro del estilo.
4. Ficha en `docs/estilos/<nombre>.md`: cuándo usarlo, cuándo no, colores, tipografía, movimiento y errores típicos.
5. Cuando lo aprueben: fila en `docs/cual-estilo.md`, en `CLAUDE.md` y en `AGENTS.md`.

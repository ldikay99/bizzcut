---
name: crear-contenido
description: Punto de entrada para cualquier pedido de contenido. Úsala primero cuando pidan una imagen, un post, un carrusel, un reel, una historia, un anuncio, una promo, un video de producto, un tutorial, una clase, un calendario o "algo para redes", sobre todo si no dicen el formato. Elige la pieza, el estilo, la skill y el orden de trabajo.
---

# Crear contenido

## 1. Traduce el pedido a una pieza
Tres preguntas que casi siempre se responden con lo que ya dijeron:
- **¿Se mueve?** No: imagen o carrusel. Sí: video.
- **¿Sale una persona?** Sí: reel (con sus tomas en crudo) o clase. No: pieza gráfica, promo, video de producto o tutorial.
- **¿Dónde se ve?** Feed: 1080×1350. Reel o historia: 1080×1920. Computador, YouTube o página: 1920×1080.

## 2. Elige el estilo
**Lee `docs/cual-estilo.md`.** Se elige por lo que la pieza tiene que lograr (que deseen, que aprendan, que crean, que entiendan), no por lo más vistoso. No todo es 3D: una frase, un dato o una explicación casi nunca lo necesitan. Un estilo base por pieza. Si el pedido mezcla varios, uno manda y el otro es un acento: sección 6 de ese documento.

## 3. Abre la skill
**Qué pieza**

| Pedido | Skill |
|---|---|
| Post, afiche, lámina, gráfico o video corto sin personas, en un estilo gráfico | `pieza-grafica` |
| Collage con fotos reales, «papel recortado», stop-motion, historia personal, o un acento de papel sobre otro video | `collage-fotos` |
| Carrusel | `carrusel` |
| Historia de Instagram | `historia-instagram` |
| Anuncio pagado y sus variantes | `anuncio-pagado` |
| Imagen de un producto como objeto 3D | `imagen-producto` |
| Imagen de temporada o campaña; letras de nieve, fuego, fruta | `imagen-temporada` |
| Promo animada 3D sin personas | `promo-animada` |
| Reel promocional con alguien a cámara | `reel-promo` |
| Reel de un caso de cliente | `reel-caso-cliente` |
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

Si el pedido cabe en dos, haz **una** pregunta corta. Si no cabe en ninguno, sigue «Un estilo nuevo».

## 4. Orden de trabajo
1. **Marca.** Si es para un cliente y no existe `proyectos/<cliente>/marca/MARCA.md`, primero `marca-cliente`.
2. **Mira la muestra aprobada** del estilo. Es el nivel mínimo.
3. **Idea y propósito, antes del storyboard.** Dos frases: qué siente o entiende quien la ve, y **qué debe hacer después** (comentar, guardar, seguir, compartir, comprar). Si es para publicar, el storyboard ya trae la llamada a la acción y la idea conduce a ella. Un video bonito sin propósito no sirve para publicar: ya pasó con `que-hay-adentro`. Y si promociona algo, debe decir **qué es y para qué sirve** a alguien que nunca oyó de la marca: la cuenta puede no tener historial que lo explique (pasó con Navidad).
4. **Texto primero:** titular, apoyo y llamada a la acción, antes de componer.
5. **Plan por momentos** (video) o **composición** (imagen). En video, qué se oye y qué se ve en cada segundo.
6. **Construye** con el kit. Nunca desde cero: casi todo ya existe en `kit/`, `challenge/kit/`, `reel-studio/` o `laboratorio/`.
7. **Fotos de control** antes de renderizar. Corrige. Repite.
8. **Render** por la cola (`kit/herramientas/turno.sh`), sonido y `revision-final`.
9. **Entrega** en `proyectos/<p>/salida/`, con la ruta completa, el texto de la publicación y qué revisaste.
10. **Si la aprueban, congélala** en `proyectos/<p>/versiones/vN_…/` (ver `revision-final`).

## 5. Con agentes
Si tu herramienta tiene subagentes, los perfiles están en `.claude/agents/`: `estratega`, `director`, `guionista-comercial`, `disenador-grafico`, `artista-visual`, `animador-escenas`, `sonidista`, `revisor-calidad`. Si no los tiene, asume esos papeles en ese orden: lee cada perfil cuando te toque su parte.

Para versiones paralelas, fija solo objetivo, público y restricciones técnicas. Si fijas también paleta y escenas, salen todas iguales.

## 6. Un estilo nuevo
1. Pide o busca una referencia que le guste a la persona y muéstrasela antes de construir.
2. Mide: tipografías, colores, tamaños, ritmo.
3. Código en `kit/estilos/<nombre>/` (parte de `kit/estilos/comun/`; mecánica en `docs/06-piezas-html.md`), con un ejemplo de imagen, uno de video y `referencia.jpg`. Fuentes solo con licencia libre y con el archivo dentro del estilo.
4. Ficha en `docs/estilos/<nombre>.md`: cuándo usarlo, cuándo no, colores, tipografía, movimiento y errores típicos.
5. Cuando lo aprueben: fila en `docs/cual-estilo.md`, en `CLAUDE.md` y en `AGENTS.md`.

---
name: crear-contenido
description: Punto de entrada para cualquier pedido de contenido. Úsala primero cuando pidan una imagen, un reel, una promo, un video de producto, un tutorial, una clase o "algo para redes", sobre todo si no dicen el formato. Elige el estilo, los agentes y el orden de trabajo.
---

# Crear contenido

## 1. Traduce el pedido a una pieza
Tres preguntas que casi siempre se responden con lo que ya dijeron:
- **¿Se mueve?** No: imagen. Sí: video.
- **¿Sale una persona?** Sí: reel (con sus tomas en crudo) o clase. No: promo, video de producto o tutorial.
- **¿Dónde se ve?** Redes: 1080×1920. Computador, YouTube o página: 1920×1080.

| Pedido | Skill |
|---|---|
| Imagen de un producto para redes; objeto suelto | `imagen-producto` |
| Imagen de temporada o campaña; letras de nieve, fuego, fruta | `imagen-temporada` |
| Promo animada sin personas | `promo-animada` |
| Reel promocional con alguien a cámara | `reel-promo` |
| Reel de un caso de cliente | `reel-caso-cliente` |
| Video corto que vende un software | `video-producto` |
| Tutorial de instalar, usar o adaptar un producto | `tutorial-producto` |
| Clase con apoyos visuales | `clase-con-apoyos` |
| Efectos de sonido, voz o mezcla | `sonido-y-voz` |
| Revisar antes de entregar (siempre) | `revision-final` |

Si el pedido cabe en dos, haz **una** pregunta corta. Si no cabe en ninguno, sigue "Un estilo nuevo".

## 2. Orden de trabajo
1. **Mira la muestra aprobada** del estilo. Es el nivel mínimo.
2. **Idea en una frase.** Qué siente o entiende quien la ve. Si no vende o no enseña, no se construye.
3. **Plan por momentos** (video) o **composición** (imagen). En video, qué se oye y qué se ve en cada segundo.
4. **Construye** con el kit. Nunca desde cero: casi todo ya existe en `kit/`, `challenge/kit/`, `reel-studio/` o `laboratorio/`.
5. **Fotos de control** antes de renderizar. Corrige. Repite.
6. **Render**, sonido y `revision-final`.
7. **Entrega** en `proyectos/<p>/salida/`, con la ruta completa y qué revisaste.

## 3. Con agentes
Si tu herramienta tiene subagentes, los perfiles están en `.claude/agents/`: `director`, `guionista-comercial`, `artista-visual`, `animador-escenas`, `sonidista`, `revisor-calidad`. Si no los tiene, asume esos papeles en ese orden: lee cada perfil cuando te toque su parte.

Para versiones paralelas, fija solo objetivo, público y restricciones técnicas. Si fijas también paleta y escenas, salen todas iguales.

## 4. Un estilo nuevo
1. Pide o busca una referencia que le guste a la persona y muéstrasela antes de construir.
2. Mide: tipografías, colores, tamaños, ritmo.
3. Código en `kit/estilos/<nombre>/`, ficha en `docs/estilos/<nombre>.md`, muestra en `proyectos/`.
4. Cuando lo aprueben: skill en `.claude/skills/`, fila en esta tabla y en `AGENTS.md`.

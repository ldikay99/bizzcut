# Guía para cualquier IA que trabaje en este repo

Vale para Codex, Gemini, Cursor o la que sea. Claude Code lee `CLAUDE.md` solo; si tú no lo haces, léelo completo ahora: ahí están los estilos, las reglas y los comandos.

## Cómo empezar
1. **Abre `.claude/skills/crear-contenido/SKILL.md`.** Traduce cualquier pedido a una pieza, un estilo y un orden de trabajo.
2. **Lee la skill del formato y su ficha.** Son texto normal: si tu herramienta no las carga sola, ábrelas tú.
3. **Mira la muestra aprobada.** Es el nivel mínimo, no una inspiración.
4. **Lee `docs/experiencia.md` una vez.** Qué funciona, qué se rechazó y por qué.

| Si piden | Skill (`.claude/skills/`) | Muestra aprobada |
|---|---|---|
| Imagen de temporada o campaña, letras de un material | `imagen-temporada` | `kit/estilos/objeto-3d/estaciones/referencia/` |
| Imagen o post de un producto, objeto suelto | `imagen-producto` | `proyectos/editor-imagenes-ig/salida/` |
| Promo animada, sin personas | `promo-animada` | `proyectos/promo-open-bot-avatar/` |
| Reel promocional con una persona | `reel-promo` | `proyectos/editar-con-claude/` |
| Reel de un caso de cliente | `reel-caso-cliente` | `proyectos/fede/` |
| Video corto que vende un software | `video-producto` | `proyectos/producto-constructora/` |
| Tutorial de un repo o producto | `tutorial-producto` | `proyectos/tutorial-crm/`, `proyectos/tutorial-bizzcut/` |
| Clase: guion, apoyos y montaje | `clase-con-apoyos` | `challenge/kit/ejemplos/dia-01/` |
| Efectos, voz o mezcla | `sonido-y-voz` | `kit/estilos/objeto-3d/estaciones/sonido_invierno.json` |
| Revisar antes de entregar, **siempre** | `revision-final` | |

**Equipo de agentes** (`.claude/agents/`): `director`, `guionista-comercial`, `artista-visual`, `animador-escenas`, `sonidista`, `revisor-calidad`. Las clases tienen los suyos en `challenge/.claude/agents/`. Sin subagentes, asume cada papel por turno.

**Edición con tomas reales:** `reel-studio/skills/` y `reel-studio/conocimiento/recipes/`, una receta por efecto.

## Siempre
- **Sin claves, videos, audios ni datos de clientes** en el repo.
- **Sin personas** en imágenes de producto. La app se llama **BizzCut**.
- **No borres:** mueve a una papelera. No sobrescribas entregas.
- **Avance visible** en los procesos largos: no tapes la salida con `tail` ni `grep`.

## Los proyectos del estilo nuevo
| Carpeta | Qué es | Estado |
|---|---|---|
| `proyectos/estaciones-bizzcut/` | Las cuatro estaciones y el sonido del video de invierno | Imágenes **aprobadas**; video pendiente |
| `proyectos/tutorial-bizzcut/` | Tutorial completo de BizzCut: guion, escenas, tiempos de la voz y mezcla | Entregado |
| `proyectos/objetos-render/` | Objetos y piezas hechos en Blender | Prueba; sin aprobar |
| `proyectos/helado-bizzcut/` | Consola congelada, en Blender | Antecedente de la imagen de invierno |
| `proyectos/splash-bizzcut/` | Splash de pintura | **Descartado** (se veía falso). Solo como registro de lo que no funcionó |
| `proyectos/vaso/` | Vaso de agua con luz calculada | En pausa |

Los videos, los audios y las tomas no están en el repo: viven en el computador. Sin ellos se puede leer y editar todo, pero el tutorial no se puede volver a renderizar completo.

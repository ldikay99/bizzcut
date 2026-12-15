# Guía para cualquier IA que trabaje en este repo

Vale para Codex, Gemini, Cursor o la que sea. Claude Code lee `CLAUDE.md` solo; si tú no lo haces, léelo completo ahora: ahí están los estilos, las reglas y los comandos.

## Cómo empezar
1. **Ubica el pedido en un solo estilo** (tabla de abajo) y lee su ficha en `docs/estilos/`. No mezcles reglas entre estilos.
2. **Lee la skill si existe.** Son instrucciones en texto normal, aunque tu herramienta no las cargue sola: `.claude/skills/*/SKILL.md` y `challenge/.claude/skills/*/SKILL.md`.
3. **Mira las muestras aprobadas antes de hacer nada.** Son el nivel mínimo, no una inspiración.

| Si piden | Estilo | Muestra aprobada |
|---|---|---|
| Imagen 16:9 de temporada o campaña; letras de nieve, fuego o fruta; «que no parezca HTML» | objeto-3d, temporada: `.claude/skills/imagen-temporada/SKILL.md` | `kit/estilos/objeto-3d/estaciones/referencia/` |
| Imagen o post 9:16 de un producto | objeto-3d | `proyectos/editor-imagenes-ig/salida/` (código en `kit/estilos/objeto-3d/ejemplos/`) |
| Objetos sueltos con luz de Blender | objeto-render | `proyectos/objetos-render/salida/` |
| Promo animada de un producto, sin personas | promo-animada | ficha |
| Reel con Dayanne hablando | reel-promo | ficha |
| Reel de un caso de cliente | caso-cliente: `.claude/skills/reel-caso-cliente/SKILL.md` | `proyectos/fede/` |
| Video 16:9 de un producto de software | producto-promo | ficha |
| Tutorial de un repo o producto | tutorial-repo | `proyectos/tutorial-bizzcut/` |
| Clase del AI Challenge | challenge (`challenge/CLAUDE.md`) | `challenge/kit/ejemplos/dia-01/` |

## Lo que se aprendió a punta de correcciones
- **Decide y avanza.** Pregunta solo lo que de verdad le toca decidir al usuario, y una sola cosa a la vez.
- **Nada de texto de relleno.** Cada palabra en pantalla dice algo. Subtítulos genéricos, píldoras y tarjetas de interfaz se rechazaron.
- **Que no parezca una página web.** Letras como objetos de un material, notas escritas a mano, íconos en vez de palabras, una sola cámara y una sola luz.
- **Los detalles mínimos son los que dan vida:** translucidez, brillo, humedad, sombra teñida. Revisa siempre ampliado, por recortes.
- **Sin personas** en imágenes de producto. La app se llama **BizzCut**.
- **Un archivo por imagen,** en el tamaño exacto (1920×1080 o 1080×1920). Sin versiones paralelas, @2x ni PNG transparentes, salvo que los pidan.
- **Entrega sin pendientes.** Si ves un detalle malo, arréglalo antes de mostrar.
- **Videos promocionales:** efectos de sonido, sin música ni voz (la música la pone quien edita). Sonidos de reel, no futuristas.
- **No borres nada:** mueve a una papelera. No sobrescribas entregas.
- **Di la verdad de lo que revisaste.** Si solo lo viste por fotogramas, dilo. No inventes tiempos ni resultados.
- **Procesos largos con avance visible.** No tapes la salida con `tail` ni `grep`.
- **Nunca subas** videos, audios, archivos `.env` ni claves.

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

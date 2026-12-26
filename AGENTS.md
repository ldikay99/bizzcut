# Guía para cualquier IA que trabaje en este repo

Vale para Codex, Gemini, Cursor o la que sea. Claude Code lee `CLAUDE.md` solo; si tú no lo haces, léelo completo ahora: ahí están los estilos, las reglas y los comandos.

## Cómo empezar
**Antes que nada, abre `docs/criterio.md` y léelo entero.** Es lo que se exige en cualquier pieza y la lista de sí o no que se pasa antes de mostrar algo. Vale también para pedidos pequeños.

1. **Abre `.claude/skills/crear-contenido/SKILL.md`.** Distingue si piden crear, arreglar una foto, un meme, copiar una referencia o corregir algo, y lleva a la skill correcta. Qué preguntarle a la persona: `docs/preguntas.md`.
2. **Elige el estilo con `docs/cual-estilo.md`.** No todo es 3D: se elige por lo que la pieza tiene que lograr.
3. **Lee la skill del formato y la ficha del estilo** (`docs/estilos/<estilo>.md`). Son texto normal: si tu herramienta no las carga sola, ábrelas tú.
4. **Mira la muestra aprobada.** Es el nivel mínimo de calidad, no una plantilla: no entregues el ejemplo con otro texto.
5. **Lee `docs/experiencia.md` una vez:** qué se rechazó y por qué.
6. **Todo video sigue tres pasos:** storyboard, variantes que elige la persona, video. Antes, su propósito y su tipo: 100 % generado, con persona o mixto. Reglas en `CLAUDE.md`, «Tres pasos, en este orden».
7. **Si falta algo, se instala:** una sola lista, un solo sí de la persona, y se sigue con lo que pidió. Nada de «no hay, intento con otra cosa». Reglas en `CLAUDE.md`, «Si falta algo, se instala».

## Qué pieza
| Si piden | Skill (`.claude/skills/`) | Muestra |
|---|---|---|
| Post, afiche, menú, invitación, portada o banner con foto; o «como este» | `imagen` | `kit/imagenes/referencia.jpg` |
| Editar una foto: fondo, borrar, luz, formato | `editar-foto` | `kit/imagenes/referencia_fotos.jpg` |
| Meme | `meme` | `kit/imagenes/referencia_memes.jpg` |
| Post, gráfico o video corto dibujado o solo con letra | `pieza-grafica` | `kit/estilos/<estilo>/referencia.jpg` |
| Collage con fotos reales, o un acento de papel sobre otro video | `collage-fotos` | `kit/estilos/collage-fotos/referencia_video.jpg` |
| Carrusel | `carrusel` | `.claude/skills/carrusel/plantilla.html` |
| Historia de Instagram | `historia-instagram` | |
| Anuncio pagado y variantes | `anuncio-pagado` | |
| Imagen de un producto como objeto | `imagen-producto` | `proyectos/editor-imagenes-ig/salida/` |
| Imagen de temporada, letras de un material | `imagen-temporada` | `kit/estilos/objeto-3d/estaciones/referencia/` |
| Reel de temporada o campaña con historia | `imagen-temporada` | `kit/estilos/objeto-3d/estaciones/referencia/navidad_video.jpg` |
| Promo animada 3D, sin personas | `promo-animada` | `proyectos/promo-open-bot-avatar/`, `proyectos/ig-idea/versiones/v1_aprobada/` |
| **Reel, anuncio o video de un negocio, app o servicio, sin personas (por defecto)** | `reel-estudio` | `kit/estudio/plantillas/*/referencia.jpg` |
| Lo repetitivo de un negocio, resuelto: fondo blanco y objetos 3D | `reel-estudio`, plantilla `lo-mismo-todo-el-dia` | `kit/estudio/plantillas/lo-mismo-todo-el-dia/referencia.jpg` |
| Una casa, un local o algo que se construye por etapas en 3D | `reel-estudio`, plantilla `se-construye` | `kit/estudio/plantillas/se-construye/referencia.jpg` |
| Fuego, papel que se quema o clientes que se enfrían | `reel-estudio`, plantilla `fuego-que-pasa-la-pagina` | `kit/estudio/plantillas/fuego-que-pasa-la-pagina/referencia.jpg` |
| Vender un asistente o servicio que contesta el chat: el cliente que se pierde de noche y cómo queda atendido | `reel-estudio`, plantilla `te-escribio-de-noche` | `kit/estudio/plantillas/te-escribio-de-noche/referencia.jpg` |
| Varias herramientas, gastos o servicios separados que se vuelven una sola solución | `reel-estudio`, plantilla `varias-en-una` | `kit/estudio/plantillas/varias-en-una/referencia.jpg` |
| Una persona que explica un problema y su solución, con avatar o con su propia grabación | `reel-estudio`, plantilla `persona-que-explica` | `kit/estudio/plantillas/persona-que-explica/referencia.jpg` |
| Todo ha cambiado menos la forma de trabajar del cliente: trabajo repetido a mano que pasa a hacerse solo, con fotos de antes y de hoy | `reel-estudio`, plantilla `todo-cambia-menos-tu` | `kit/estudio/plantillas/todo-cambia-menos-tu/referencia.jpg` |
| Anuncio de un producto o evento que se vende y se agota | `reel-estudio`, plantilla `anuncio-en-minutos` | `kit/estudio/plantillas/anuncio-en-minutos/referencia.jpg` |
| Lanzamiento con letras en movimiento y pantallas, sobre negro | `reel-estudio`, plantilla `pantallas-en-movimiento` | `kit/estudio/plantillas/pantallas-en-movimiento/referencia.jpg` |
| Un personaje 3D cuenta el problema y la solución (o la persona, con su foto o su video) | `reel-estudio`, plantilla `editar-videos` | `kit/estudio/plantillas/editar-videos/referencia.jpg` |
| La misma toma de una persona, cruda y editada, con estilos de texto | `reel-estudio`, plantilla `antes-y-despues` | `kit/estudio/plantillas/antes-y-despues/referencia.jpg` |
| Reel cinematográfico de un negocio, sin personas: varios problemas y una solución, o algo que se arma solo | `reel-cine-producto` | `kit/estilos/cine-producto/referencia.jpg`, `referencia_etapas.jpg` |
| Reel promocional con una persona | `reel-promo` | `proyectos/editar-con-claude/` |
| Reel de un caso de cliente | `reel-caso-cliente` | `proyectos/fede/` |
| Reel donde alguien explica algo con tarjetas y mascota | `reel-explicador` | `kit/estilos/explicador-tarjetas/plantilla.html`, `proyectos/skydive-estilo/` |
| Solo un enlace de video (IG, TikTok, YouTube, X…) o «copia este formato» | `copiar-formato` | `proyectos/ig-dg8c/`, `proyectos/ig-dg5c/`, `proyectos/skydive-estilo/` |
| Video 16:9 que vende un software | `video-producto` | `proyectos/producto-constructora/` |
| Tutorial de un repo o producto | `tutorial-producto` | `proyectos/tutorial-crm/`, `proyectos/tutorial-bizzcut/` |
| Clase: guion, apoyos y montaje | `clase-con-apoyos` | `challenge/kit/ejemplos/dia-01/` |

## Antes y después de la pieza
| Si necesitas | Skill |
|---|---|
| Logo, colores y tono del cliente, sin inventar | `marca-cliente` |
| Calendario de la semana o del mes | `calendario-contenido` |
| Gancho y guion de video corto | `guion-video-corto` |
| Texto de la publicación y llamada a la acción | `texto-publicacion` |
| Varios formatos a partir de una pieza | `multiplicar-pieza` |
| Efectos, voz o mezcla, **solo si los piden** (qué voz, la elige la persona: `docs/voz.md`) | `sonido-y-voz` |
| Sonido de un video sin voz: uno por acción, cómo elegirlo y comprobarlo (pendiente de aprobación) | `docs/sonido-por-capas.md` |
| Copiar el diseño de sonido de un reel (separar, reconocer, buscar en librerías, comparar) | `sonido-y-voz` + `kit/oido/LEEME.md` |
| Revisar antes de entregar, **siempre** | `revision-final` |

## Los estilos
| Estilo | Sirve para | Ficha en `docs/estilos/` |
|---|---|---|
| imagen con foto | 12 composiciones × 7 looks | `../07-imagenes.md` |
| editorial-suizo | Una frase, un evento, una postura | `editorial-suizo.md` |
| papel-recortado | Comida, producto del día, marcas cálidas | `papel-recortado.md` |
| collage-fotos | Parar el dedo con fotos reales, historias; acento sobre otros estilos | `collage-fotos.md` |
| cuaderno-marcador | Enseñar, consejos para guardar | `cuaderno-marcador.md` |
| datos-historia | Un número real que convence | `datos-historia.md` |
| semitono-retro | Marcas con actitud, afiches | `semitono-retro.md` |
| interfaz-ampliada | Software funcionando, una función | `interfaz-ampliada.md` |
| isometrico | Procesos y recorridos | `isometrico.md` |
| objeto-3d, objeto-render | Producto como objeto, temporada | `objeto-3d.md`, `objeto-render.md` |
| temporada-video | Reel vertical de campaña con historia | `temporada-video.md` |
| promo-animada | Promo 3D con cámara | `promo-animada.md` |
| estudio | Cualquier video generado desde datos: gancho, chat, antes y después, producto, cierre | `../../kit/estudio/LEEME.md` |
| efectos listos | Fuego, papel que se quema, fotos en ráfaga, logo de metal o vidrio, letras 3D, QR, televisor viejo: van en `pieza.json` | `../../kit/estudio/EFECTOS.md` |
| fotos libres | 519 fotos por tema, con buscador | `../../kit/fotos/LEEME.md` |
| cine-producto | Reel cinematográfico de cualquier negocio desde un solo archivo | `cine-producto.md` |
| caso-cliente, reel-promo | Reels con personas | `caso-cliente.md`, `reel-promo.md` |
| explicador-tarjetas | Alguien explica algo y cada idea es una tarjeta viva | `explicador-tarjetas.md` |
| producto-promo, tutorial-repo | Videos 16:9 de software | `producto-promo.md`, `tutorial-repo.md` |

Los gráficos en HTML se arman igual (collage-fotos va en Python, ver su ficha): `docs/06-piezas-html.md`. Ideas por tipo de negocio (72): `docs/ideas/`.

**Equipo de agentes** (`.claude/agents/`): `estratega`, `director`, `guionista-comercial`, `disenador-grafico`, `artista-visual`, `animador-escenas`, `sonidista`, `revisor-calidad`. Las clases tienen los suyos en `challenge/.claude/agents/`. Sin subagentes, asume cada papel por turno.

**Edición con tomas reales:** el motor en `motor/` (ver `docs/05-motor.md`), con sus skills enlazadas en `.claude/skills/motor-*` y `motor/knowledge/recipes/`, una receta por efecto. Se instala con `./instalar.sh`.

## Siempre
- **Sin claves, videos, audios ni datos de clientes** en el repo.
- **Verdad:** ninguna cifra, testimonio, cliente ni resultado inventado. Lo que es de ejemplo lo dice. Lo que falta se pregunta.
- **Render por la cola:** `kit/herramientas/turno.sh video …` o `turno.sh foto …`, con `--cpu --workers 1`. En Windows sin WSL y en macOS no hay cola: un render a la vez.
- **Sin personas** en imágenes de producto. La app se llama **BizzCut**.
- **No borres:** mueve a una papelera. No sobrescribas entregas.
- **Lo aprobado se congela.** Cuando una pieza gusta, se copia a `proyectos/<p>/versiones/vN_<nota>/` con su video, su audio, su partitura de sonido, su fuente y el motor que usó, más un `LEEME.md`. Los cambios van en una versión nueva (`v2_…`), nunca encima. Ejemplo: `proyectos/ig-idea/versiones/v1_aprobada/`. A git van la fuente y la partitura; los `.mp4` y `.wav` se quedan en el computador.
- **Avance visible** en los procesos largos: no tapes la salida con `tail` ni `grep`.

## Los proyectos del estilo nuevo
| Carpeta | Qué es | Estado |
|---|---|---|
| `proyectos/estaciones-bizzcut/` | Las cuatro estaciones y el sonido del video de invierno | Imágenes **aprobadas**; video de invierno entregado |
| `proyectos/estaciones-bizzcut/navidad/` | Video navideño vertical de 15 s (`video_navidad.html`, `sonido.py`, `musica.py`), CTA «Comenta FRÍO y te envío el link» | **Aprobado** y congelado en `versiones/navidad_v2_aprobada/`. Receta: `docs/estilos/temporada-video.md` |
| `proyectos/tutorial-bizzcut/` | Tutorial completo de BizzCut: guion, escenas, tiempos de la voz y mezcla | Entregado |
| `proyectos/ig-idea/` | Video IDEA para Instagram, en bucle de 6 s | **v1 aprobada** y congelada |
| `proyectos/lanzamiento/` | Textos de venta y estado en `ESTADO.md` | En revisión del dueño |
| `proyectos/treinta-segundos/` | «Este video dura 30 segundos»: material real (NASA, NOAA, bancos libres) con contadores en vivo. Créditos y cifras en `CREDITOS.md` | En revisión del dueño |
| `proyectos/que-hay-adentro/` | Video de frutas en collage de fotos, 15 s, con música propia | Estilo **aprobado**: es la base de `collage-fotos`. Segunda versión con mensaje y llamada a la acción: `corte.py` («Lo bueno está adentro», 17,8 s), en revisión del dueño |
| `proyectos/objetos-render/` | Objetos y piezas hechos en Blender | Prueba; sin aprobar |
| `proyectos/helado-bizzcut/` | Consola congelada, en Blender | Antecedente de la imagen de invierno |
| `proyectos/splash-bizzcut/` | Splash de pintura | **Descartado** (se veía falso). Solo como registro de lo que no funcionó |
| `proyectos/vaso/` | Vaso de agua con luz calculada | En pausa |

Los videos, los audios y las tomas no están en el repo: viven en el computador. Sin ellos se puede leer y editar todo, pero el tutorial no se puede volver a renderizar completo.

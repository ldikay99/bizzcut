# Encargo común

Varios agentes trabajan a la vez mientras el dueño del proyecto duerme. Objetivo general: que BizzCut (este repo, un estudio de contenido que maneja cualquier IA) pueda venderse, con contenido que haga que la gente quiera escribirle. El nivel esperado es el de `docs/presentacion/paneles/` y `proyectos/ig-idea/salida/idea.mp4`.

**Lee primero:** `AGENTS.md`, `docs/experiencia.md`, `.claude/skills/crear-contenido/SKILL.md` y la skill del formato que te toque. Raíz: `/home/dikay/Documentos/bizzcut`.

## Autonomía
- Decide y avanza. Nadie va a contestar preguntas: no uses formularios de confirmación ni esperes permisos. Lo que sea decisión del dueño, anótalo en tu informe y sigue con lo demás.
- No lances otros agentes.
- Termina con piezas acabadas, no con planes. Si no alcanza el tiempo, menos piezas pero perfectas, y di cuáles faltan.

## Límites
- **Nada sale del computador:** no publiques, no subas, no hagas commit ni push, no escribas a nadie, no gastes créditos de servicios (Higgsfield, ElevenLabs), no uses conectores ni artifacts. Sí puedes buscar en la web y descargar recursos CC0.
- **No borres nunca** (ni `rm`, ni `git clean`, ni `reset`, ni `prune`): mueve a `/tmp/bizzcut-papelera/`. No sobrescribas entregas existentes.
- **Escribe solo en tu carpeta asignada.** Otros están tocando el resto.
- No leas ni imprimas `.env`, `~/.config/*.env` ni claves. Sin sudo, sin docker, sin cambiar la configuración del sistema.
- **Sin personas** (ni Dayanne ni nadie), sin datos reales de clientes, sin Clawd ni logos ajenos como protagonistas. No menciones a Jonathan.
- **Verdad:** nada de testimonios, cifras de ventas, clientes ni estadísticas inventadas. Si das un dato, que sea comprobable y anota la fuente. No pongas precios: no están decididos.
- **Sonidos:** solo los de `kit/sonidos/` (propios o CC0). Prohibidas las librerías de `/media/dikay/Archivos/Sounds` y cualquier cosa derivada de ellas, incluido `challenge/kit/sonido/banco`: su licencia no deja redistribuirlas.

## El equipo es uno y se comparte (8 hilos, 15 GB de memoria, poca libre)
- Todo render de video: `kit/herramientas/turno.sh video node kit/herramientas/render.js <proyecto> <comp.html> <salida.mp4> --cpu --workers 1`. Es una cola: espera tu turno, en segundo plano.
- Toda tanda de fotos: `kit/herramientas/turno.sh foto node kit/herramientas/render.js <proyecto> <comp.html> - --cpu --fotos t1,t2 --carpeta <dir>`, o `rapido.mjs` para imágenes fijas.
- Que un fotograma no tarde más de ~1 s: fabrica los materiales pesados una vez al cargar, no en cada fotograma. Un video de 10 s llegó a tardar 37 minutos por no hacerlo.
- No tapes la salida de procesos largos con `tail` o `grep`. No dejes Chrome ni procesos tuyos abiertos. No abras reproductores.

## Calidad
- Mira tus piezas de verdad: abre las hojas de fotos, amplía los detalles y corrige antes de renderizar el final. Revisa el video terminado por fotogramas.
- Español real, con tildes, natural de Latinoamérica. Textos cortos que se lean en un celular.
- Zonas seguras de Instagram 9:16: nada importante en los 220 px de arriba, los 350 de abajo ni los 120 de la derecha en la mitad inferior.
- No puedes oír: dilo así en el informe y da las medidas.

## Al terminar
Escribe `INFORME.md` en tu carpeta: qué hiciste, rutas completas, qué comprobaste y cómo, qué falta y qué debe decidir el dueño. Tu respuesta final, en 15 líneas como mucho, con lo mismo resumido.

## Versiones (pedido del dueño)
Cuando una pieza quede terminada y vayas a cambiarla, no la pises: guarda la anterior en `versiones/vN/` con su fuente, su partitura y sus salidas, y trabaja en la siguiente. `proyectos/ig-idea/versiones/v1_aprobada/` es intocable, y es **la referencia de sonido**: al dueño le encantó cómo están puestos los efectos (su `sonido_idea.json` muestra el criterio: cada cosa suena a lo que es, la nota cae un instante antes del cambio, el golpe grande va en el cambio y nada se repite seguido). Imita ese criterio con el banco nuevo.

## Cómo se te va a evaluar
Lee `CRITERIO.md` antes de construir y otra vez antes de entregar. El dueño lo dijo así: «que no parezcan bobadas, que tenga sentido». En tu informe, di por cada pieza en una frase qué cuenta, a quién le importa y cuál es su recompensa. Si no te sale la frase, cambia la pieza.

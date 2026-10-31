# Reel Studio - Traspaso (para retomar en otra PC / otra sesión)

Fecha: 2026-10-31. Este archivo resume el contexto que no está en el código: cómo trabaja el usuario, dónde está todo
y qué sigue. El detalle de lo hecho y lo pendiente, con números, está en [ROADMAP.md](ROADMAP.md). **La visión del producto,
que manda sobre todo diseño, está en [VISION.md](VISION.md): leerla antes de construir.**
Otros docs: [CONTRACT.md](CONTRACT.md) (formatos y API), [AI.md](AI.md) (control por MCP), [DOCKER.md](DOCKER.md)
(contenedor y VPS), [MULTITENANT.md](MULTITENANT.md) (seguridad y escala).

## 1. Reglas del usuario (obligatorias)

- Responder en español, casual, sin emojis (en ningún lado: UI, docs, commits; usar íconos dibujados / SVG).
- **Sin créditos de IA** en commits, código, UI ni documentos (no nombrar asistentes ni proveedores de IA).
  Commits siempre como: `git -c user.name=ldikay99 -c user.email=solopvppro@gmail.com commit ...`, **sin** la línea
  `Co-Authored-By` aunque el entorno la sugiera (unos 100 commits del 2026-10-29 al 2026-10-31 ya en `origin` la
  llevan; no se reescribió la historia publicada).
- Repo privado `Bizzgrowth/reel-studio`, rama `main`. Push cuando algo está terminado y probado.
- Marca propia, controles y scrollbars personalizados, diseño responsive sin elementos encimados.
- **Universal**: nada ajustado a una sola máquina; el hardware se mide por máquina (`studio/hw.py`).
- **Instantáneo**: subir un video y editar al momento; nada pesado bloquea abrir un proyecto; transcripción solo a
  pedido; todo efecto se ve en vivo igual que en la exportación.
- **El motor nunca borra footage por su cuenta**: los cortes sugeridos son sugerencias; borra el usuario o la IA.
- **El original nunca se modifica.** La copia subida al servidor sí se borra cuando el usuario borra el proyecto
  (papelera 14 días). Por MCP, borrar solo manda la edición a la papelera.
- **MCP / API = solo edición del proyecto** (efectos, clips, parámetros, cortes, audio, subtítulos, versiones, assets
  del proyecto, exportaciones). Nunca la app, accesos, configuración, proyectos ajenos ni archivos del servidor.
  A futuro se vende como SaaS multi-tenant: diseñar pensando en aislamiento y rendimiento.
- "Otra versión" = una versión NUEVA, nunca sobrescribir. Un entregable por versión: `<nombre>_<ID>_FINAL.mp4`.
- Audio: voz fuerte y pareja, picos nunca sobre 0 dB; master -10 LUFS, true peak <= -1 dB.
- Transiciones: zoom (in / out / through / crash) según contexto, light leak, flash, blur-dissolve. **Rechazados**:
  whip, push-transition, slide, divisores, desenfoque fuerte de fondo, `the-bill`. Etiquetas pequeñas nunca detrás
  de la persona. Colores con transparencia (RGBA).
- Pruebas en navegador: **solo Google Chrome** (headless por CDP), nunca Microsoft Edge. Verificar que el build de
  producción carga antes de actualizar el editor del usuario.
- **Mientras el servidor corre, editar planes solo por su API**, nunca escribir `plan.json` / versiones a mano.
- **Limpiar siempre** al terminar trabajo de agentes: worktrees ya unidos y sus ramas, carpetas temporales, Chrome
  headless, servidores de prueba, cuadros de prueba (`renders/still_*.png`), renders rechazados. Nunca tocar procesos
  ni carpetas de otros proyectos sin preguntar.
- Cuando el usuario nombra un ejemplo (un clip, los subtítulos) habla **en general**: el arreglo cubre todo lo del
  mismo tipo.
- Agentes: elegir el modelo según la tarea (tareas simples de UI / listas / docs -> modelo liviano; depuración
  difícil, rendimiento, motor, seguridad -> el más capaz). Darles brief completo, worktree propio, puertos propios, y
  decirles que no toquen el editor del usuario.
- El roadmap se actualiza con cada entrega, **siempre con números** (tiempos, tamaños, límites). Resúmenes al usuario
  cortos y claros, con los números, sin ocultar información.
- No culpar al hardware del usuario por la lentitud.
- **Visión del producto en [VISION.md](VISION.md) y fases en [PHASES.md](PHASES.md)**: leerlos antes de diseñar.
- **Sin créditos a nadie** (ni IA, ni autores, ni proveedores); los avisos legales de licencias de librerías se
  mantienen en THIRD_PARTY_NOTICES.md.
- **Skills, agentes, guías para IAs, recetas e ideas: en inglés** (las IAs los entienden mejor), sin diccionarios ni
  intenciones en otros idiomas: la IA del usuario traduce. Los videos salen en el idioma que pida el usuario. Lo que
  lee el dueño (ROADMAP, este archivo, VISION.md, respuestas en el chat) en español.
- **Calidad primero, sin riesgo legal ni de seguridad.**
- **Respuestas al usuario:** listas numeradas o con viñetas, sin tablas; corto, con los números, sin ocultar nada. Avisar
  de cada tarea larga qué se está haciendo.
- **Entregar solo lo pedido.** Cuando dice que algo ya está bien ("no quiero perder más tiempo re-editando un
  frame"), se deja como está y se sigue. Cuando pide "variantes", varían diseño, composición y movimiento, no solo los
  colores; nada de franjas o degradados oscuros pegados detrás de los subtítulos.
- **"Toma esta referencia y mejórala":** se conserva lo que funciona en ella (los personajes con cara, la estructura,
  el estilo luminoso) y se mejora la narrativa, la interacción y el acabado; no se cambia de género. "Premium y limpio"
  = fondos claros con color suave y difuminado, tarjetas de cristal, tipografía serif + sans, personajes 2D que miran,
  parpadean y reaccionan. No es 3D ni objetos abstractos (esferas, cromo), ni colores secos y planos. Antes de construir,
  mirar la hoja de contacto de la referencia. Ejemplo bueno: `estudio-promo/proyectos/08-asistentes-ia/personajes.html`.
- **Antes de trabajar:** `git fetch` (en 2026-10-29 la copia local estaba 6 commits atrás de `origin`).
- **Ritmo de trabajo (2026-10-30):** las tareas del plan van de a 2 agentes en paralelo, nunca más. Los agentes **no pueden
  lanzar subagentes ni forks**: cada encargo lo dice explícitamente (el 2026-10-30 uno lanzó 5 y hubo que detenerlos). Cuando terminan:
  revisar su trabajo uno mismo, unir a `main`, desplegar al VPS (`scripts/deploy-vps.sh`, después de ver que no hay
  trabajos activos) y lanzar las 2 siguientes del plan sin esperar a que el usuario lo pida.
- **Uso de la cuenta:** cuando el usuario dice "hazlo tú", se hace en la sesión principal, sin lanzar agentes (cada
  agente gasta uso aparte). No lanzar agentes nuevos sin que lo pida si el uso diario está alto.
- **Cuando el usuario habla del editor, habla del VPS**, no del localhost: se trabaja sobre el VPS por el túnel
  (`http://localhost:5179`, sección 3). CLI contra el VPS: `cd server && REEL_URL=http://localhost:5179 node bin/reel.js
  tool <nombre> '<json>'` (`grab_frame` hasta 8 tiempos por llamada; `job_status` lleva `jobId`; con `LC_ALL=C` para
  que la coma decimal no rompa `printf`).
- **Edición con gusto (lo que el dueño rechazó en el video de Dayan, 2026-10-30):** stickers de relleno, movimientos de
  cámara justo después de una transición, muchas pantallas divididas seguidas, la persona casi sin verse, textos sobre
  la cara o el pecho. Usar la banda de arriba para títulos, referencias reales y logos en PNG transparente.
- **Siempre revisar uno mismo** el trabajo de los agentes (hojas de contacto, cuadros, pruebas) antes de entregarlo o
  unirlo.

## 1b. PC Linux (desde 2026-10-29)

- Repo en `/home/dikay/Documentos/reel-studio`; `python3 setup_env.py` ya corrido (`.venv`, modelos, música, node).
  En esta PC pip tiene `user = true` global: anteponer `PIP_USER=0 PIP_CONFIG_FILE=/dev/null` a pip y a `setup_env.py`.
- 16 GB de RAM con `earlyoom`, que mata procesos grandes con menos de 5 % libre: pocos procesos pesados a la vez.
- GPU AMD RX 560: Chrome solo con Vulkan (`--use-angle=vulkan`); GL-EGL la cuelga. Video H.264 nivel 4.0 BT.709.
  No abrir videos en reproductores para revisarlos: sacar cuadros con ffmpeg.
- Puede haber otra sesión de Claude trabajando en la misma carpeta: nunca `git add -A` en la raíz, no tocar sus
  archivos ni procesos. Los worktrees de agentes viven en `.claude/worktrees/` (ignorados por git).
- `pkill -f` con un patrón que aparece en la propia línea de comando mata la propia shell: matar por PID.

## 2. Estructura y comandos

- `studio/` motor Python (render, corte, audio, transcripción, efectos), `vendor/fx.py` efectos base.
- `server/` API + MCP + sirve la web (Node, fastify). `web/` editor (React + Vite). `docs/`, `tools/`, `tests/`.
- Setup en una PC nueva: `python setup_env.py` (venv `.venv`, dependencias, modelos en `vendor/models`, música en
  `library/music`; ambos gitignorados), luego `pnpm install` en `server/` y `web/`.
- Pruebas (2026-10-31): motor `.venv/bin/python -m pytest -q tests` en Linux (246; en Windows
  `.venv/Scripts/python`); servidor `cd server && pnpm test` (500); web `cd web && pnpm test` (457); tipos `pnpm exec tsc --noEmit` en server y web. Fallas conocidas cuando falta la
  música o la máquina está cargada: `api.test.ts` (catálogo de música) y `uploads.test.ts` (socket real); en Linux
  también `ids.test.ts` (ids de rutas de Windows).
- Comprobaciones en Chrome: `pnpm parity:all` (los 102 efectos en vivo vs motor), `pnpm check:cuts`
  (cortes/recortes), `pnpm check:broll` (clips de apoyo, tiempos a primer cuadro), `pnpm check:reopen` (primera
  apertura vs volver a entrar vs recargar: bytes, pedidos y tiempo al cuadro completo por recurso).
- Correr local sin Docker: `cd server && pnpm build && PORT=5178 REEL_ROOT=<repo> REEL_PYTHON=<venv python>
  REEL_WEB_DIST=<repo>/web/dist node dist/main.js` (en la PC original corre como proceso de Windows propio, no desde
  una terminal, para que no lo cierre la gestión de memoria). Con Docker: `scripts/up.ps1` / `up.sh` (ver DOCKER.md).

## 3. VPS del equipo

- Host SSH `bidflow` (Hostinger KVM 8: 8 vCPU, 32 GB, Ubuntu 26.04, Docker). Comparte máquina con BidFlow y un
  entorno autocad: no tocar sus contenedores.
- URL: `https://reelstudio.179.236.81.177.nip.io`, usuario `equipo`. **La contraseña NO está en el repo**: pedírsela
  al usuario (en la PC original está en `%LOCALAPPDATA%\reel-studio\vps-access.txt`).
- `/opt/reel-studio/app` (código + `.env` + `docker-compose.vps.yml`), `/opt/reel-studio/media` (proyectos;
  `external/` = archivos que los planes referencian desde Documents), `/opt/reel-studio/assets` (modelos y música).
- Traefik compartido con file provider: ruta `reelstudio`, middleware `reelstudio-auth` (basic auth) y servicio
  `http://reel-studio:5178` en `/opt/stack/traefik/dynamic.yml` (se guardan respaldos `dynamic.yml.bak-*`).
- `.env` del VPS: rutas de arriba, `REEL_PATH_MAP` (C:/Users/Jonathan Paredes/Videos=/media; library; Documents=/host/extra),
  `REEL_CPUS=6`, `REEL_MEMORY=12g`, `REEL_PUBLIC_URL` / `REEL_ALLOWED_ORIGINS` / `REEL_ALLOWED_HOSTS` con el dominio.
- Actualizar: `scripts/deploy-vps.sh` desde un checkout con todo confirmado (sube solo HEAD, conserva `.env`,
  `docker-compose.vps.yml` y `backups/`, respalda el estado, reconstruye, espera `healthy` y vuelve a la imagen y al
  código anterior si algo falla; el `.env` del VPS tiene `REEL_COMPOSE_EXTRA=docker-compose.vps.yml`). Después probar
  desde afuera (sin clave 401, editor abre, exportar y descargar). La versión desplegada queda en `app/REVISION`.
- MCP del VPS sin contraseña desde una PC con la llave SSH: túnel `ssh -N -L 5179:127.0.0.1:5178 bidflow` (en la PC
  Linux es el servicio de usuario `reel-vps-tunnel`) y `http://127.0.0.1:5179/mcp`. Proyecto de prueba para la IA:
  `/media/mcp-test` (id `laura-02-45258bfc`), nunca el original.
- Proyectos: `laura_02` (versiones A/B/C, finales y el B-roll de BidFlow; copia separada de la de la PC original desde
  2026-10-29) y el video de Dayan sobre Grok subido desde el editor, `uploads/1024 (1)(1).mp4`, id
  `1024-1-1-95da8e79`: versión a = pruebas del chat del dueño; versión b "Edicion Claude" = edición propia (ROADMAP 2),
  que el dueño siguió editando.
- **Chat de IA en el VPS:** `REEL_AI_API_KEY` (API de Gemini) solo en `/opt/reel-studio/app/.env` y en el `.env` local
  de esta PC, nunca en git, registros ni mensajes. Modelo por defecto `gemini-4-argon` con razonamiento bajo
  (`REEL_AI_MODEL` / `REEL_AI_THINKING` lo cambian; el VPS no los fija). 20 pasos por mensaje (máximo 40). Edición
  completa USD 0,16-0,25; el precio se duplica el 2026-12-01. `REEL_AI_MAX_STEPS=20` en el `.env` del VPS sobra.
  La imagen trae `yt-dlp` (2026.10.26) para los enlaces de video que el usuario pida importar.
- Escenas para los proyectos: se arman con las plantillas (`build_scene`) y se renderizan en esta PC con
  `node /home/dikay/Documentos/ai_challenge/kit/herramientas/render.js . x.html x.mp4 --workers 3`, se suben con
  `reel asset` y se colocan como clip.
- Medido en el VPS: exportar 30 s en Reels 1080 = 164-169 s (en la laptop 350-521 s).

## 4. Proyectos y datos (PC original)

- `C:\Users\Jonathan Paredes\Videos`: `laura_02` (A/B/C y finales), `bruto.proxy`, subidas en `uploads/`.
- Video de Dayani (CEO de BizzGrowth), `uploads/IMG_9749.MOV`, proyecto `img-9749-418d9869`: versión A = corte del
  usuario; B y C (de un agente) rechazadas; versión D = edición propia; final en `Videos/IMG_9749_D_FINAL.mp4`.
  No subir videos de Dayani al VPS por cuenta propia (el de Grok lo subió el dueño desde el editor).
- Clase del reto: `Documents/ai_challenge/Dia_01` (videos de apoyo generados aparte; no modificar esa carpeta salvo
  dejar el final). Proyecto `dia-01-tu-stack-ia-...`, final `Dia_01_Tu_stack_IA_FINAL.mp4` (5:29, sin música).
- Promo del editor: `Videos/reel-studio_promo_FINAL.mp4`.

## 4b. Antes de abrir al público (decisión del usuario, 2026-10-30)
Por ahora la plataforma la usa solo el equipo. Lo siguiente queda anotado y **no se trabaja hasta que se vaya a abrir
al público**:
1. Revisión legal de los términos de uso, incluido el registro anónimo del uso (bóveda, fase 5). Hoy hay solo un aviso
   neutral en el MCP y en AI.md.
2. Volver estable `server/test/uploads.test.ts` "interrupted chunk": falla a veces con la máquina cargada y pasa al
   repetirla.
3. Lo que quede de la fase 7 (seguridad para clientes externos) y calibrar las zonas seguras del revisor con
   publicaciones reales.

## 5. Qué sigue (prioridad del usuario)

**VPS con fase 7 (2026-10-30):** el `.env` del VPS tiene:
- `REEL_TOKEN`, para llamadas directas con token;
- `REEL_LOCAL_OPEN=1`, para que el túnel y las pruebas del despliegue sigan sin token;
- `REEL_PROXY_SECRET`;
- `REEL_AI_API_KEY`, para el chat.

Ninguno está en git. Traefik (`/opt/stack/traefik/dynamic.yml`, se edita con `sudo`; respaldos `.bak-*`) agrega la
cabecera `X-Reel-Proxy` con ese secreto en el middleware `reelstudio-proxy`, después de `reelstudio-auth`. Así el
equipo entra solo con la clave de Traefik, sin un segundo inicio de sesión. Si se cambia el secreto, hay que cambiarlo
en los dos lados.

**Estado al 2026-10-31** (VPS en `main`; todo unido, desplegado y en `origin`; sin agentes ni ramas abiertas):
- Último arreglo: el editor volvió a sonar (incidente en ROADMAP 2). Recién desplegados: chat v2 (`gemini-4-argon`,
  imágenes adjuntas, investigación, fotos con licencia libre, yt-dlp), cabeza sobre el panel, referencia movible,
  fotos giradas, mover cualquier gráfico, chat e inspector en columnas, aviso de versión nueva.
- El dueño va a probar el chat v2 en el VPS con el mismo pedido de antes, en una versión limpia del proyecto de Dayan.

Lo siguiente, en orden:
1. Lo que el dueño pida al probar el chat v2 (sus quejas pasadas: no editaba, se colgaba, se felicitaba, tapaba la
   cara, no usaba imágenes ni referencias).
2. Volver a exportar la versión b del proyecto de Dayan cuando el dueño lo pida (él la está editando).
3. Pendientes del chat y la prueba del despliegue que escuche (ROADMAP 4.5).
4. Lo demás de ROADMAP 4.5 (tiempos de carga, exportación, transcripción) y 4.2 (seguridad); lo de "antes de abrir al
   público" (4b) espera.

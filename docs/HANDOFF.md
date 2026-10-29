# Reel Studio - Traspaso (para retomar en otra PC / otra sesión)

Fecha: 2026-10-29. Este archivo resume el contexto que no está en el código: cómo trabaja el usuario, dónde está todo
y qué sigue. El detalle de lo hecho y lo pendiente, con números, está en [ROADMAP.md](ROADMAP.md). **La visión del producto,
que manda sobre todo diseño, está en [VISION.md](VISION.md): leerla antes de construir.**
Otros docs: [CONTRACT.md](CONTRACT.md) (formatos y API), [AI.md](AI.md) (control por MCP), [DOCKER.md](DOCKER.md)
(contenedor y VPS), [MULTITENANT.md](MULTITENANT.md) (seguridad y escala).

## 1. Reglas del usuario (obligatorias)

- Responder en español, casual, sin emojis (en ningún lado: UI, docs, commits; usar íconos dibujados / SVG).
- **Sin créditos de IA** en commits, código, UI ni documentos (no nombrar asistentes ni proveedores de IA).
  Commits siempre como: `git -c user.name=ldikay99 -c user.email=solopvppro@gmail.com commit ...`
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

## 2. Estructura y comandos

- `studio/` motor Python (render, corte, audio, transcripción, efectos), `vendor/fx.py` efectos base.
- `server/` API + MCP + sirve la web (Node, fastify). `web/` editor (React + Vite). `docs/`, `tools/`, `tests/`.
- Setup en una PC nueva: `python setup_env.py` (venv `.venv`, dependencias, modelos en `vendor/models`, música en
  `library/music`; ambos gitignorados), luego `pnpm install` en `server/` y `web/`.
- Pruebas: motor `.venv/Scripts/python -m unittest discover -s tests` (172); servidor `cd server && pnpm test` (277);
  web `cd web && pnpm test` (368); tipos `pnpm exec tsc --noEmit` en server y web. Fallas conocidas cuando falta la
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
- Solo está el proyecto `laura_02` (versiones A/B/C, finales y el B-roll de BidFlow). Desde 2026-10-29 es una copia
  separada de la de la PC original: lo que se edite en uno no llega solo al otro.
- Medido en el VPS: exportar 30 s en Reels 1080 = 164-169 s (en la laptop 350-521 s).

## 4. Proyectos y datos (PC original)

- `C:\Users\Jonathan Paredes\Videos`: `laura_02` (A/B/C y finales), `bruto.proxy`, subidas en `uploads/`.
- Video de Dayani (CEO de BizzGrowth), `uploads/IMG_9749.MOV`, proyecto `img-9749-418d9869`: versión A = corte del
  usuario; B y C (de un agente) rechazadas; versión D = edición propia; final en `Videos/IMG_9749_D_FINAL.mp4`.
  No subir videos de Dayani al VPS.
- Clase del reto: `Documents/ai_challenge/Dia_01` (videos de apoyo generados aparte; no modificar esa carpeta salvo
  dejar el final). Proyecto `dia-01-tu-stack-ia-...`, final `Dia_01_Tu_stack_IA_FINAL.mp4` (5:29, sin música).
- Promo del editor: `Videos/reel-studio_promo_FINAL.mp4`.

## 5. Qué sigue (prioridad del usuario)

El usuario está probando el editor en el VPS y dará las tareas. Lo pendiente que ya pidió (detalle en ROADMAP 4.5):

1. **Tiempos**: que nada se vuelva a cargar al reentrar al proyecto (video, clips, textos, subtítulos, transcripción,
   sonido, matte); que los efectos aparezcan al instante; exportación mucho más rápida (medir cada etapa);
   transcripción más rápida y mejor (investigar opciones: nube, modelos nuevos, GPU).
2. GPU: si el VPS no alcanza, una RTX 4090 por hora en Hostinger (~$0,42/h) solo como worker de render /
   transcripción, encendida a demanda; requiere separar el motor en workers (plan en DOCKER.md).
3. Seguridad antes de clientes externos (ROADMAP 4.2): `preview/file` acotado, resolvedor único de rutas de medios,
   identidad en toda la capa de servicios, token obligatorio fuera de localhost, eventos por proyecto, etc.
4. Debilidades conocidas: primera reproducción remota de un B-roll acelerado antes de que exista su copia liviana;
   un recorte del video principal solo acomoda los clips de la versión que lo hizo; textos largos con `pos=custom`
   se salen del cuadro (arreglo en la rama `text-fit`, falta comparar en Chrome); nombres de los rangos del inspector en inglés.

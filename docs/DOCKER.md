# Reel Studio en Docker

## Resumen (español)

Reel Studio corre como un servicio: un solo contenedor con el editor web, la API, el MCP y el motor de video.
Se reinicia solo (`restart: unless-stopped`), guarda logs rotados y no depende de terminales abiertas.

**Arrancar (Windows):**

```powershell
cd C:\Users\Jonathan Paredes\reel-studio
scripts\up.ps1          # la primera vez crea .env desde .env.example, construye la imagen y arranca
```

Abre `http://127.0.0.1:5178` (o el `REEL_PORT` que pongas en `.env`; mientras el editor de Windows siga en 5178,
usa otro puerto, por ejemplo 5180). Otros comandos: `scripts\logs.ps1`, `scripts\down.ps1`, `scripts\update.ps1`.

**Dónde quedan tus datos:**

| Qué | Dónde | Se pierde con `down`? |
|---|---|---|
| Videos y proyectos (`<video>.studio`) | tu carpeta `REEL_MEDIA_DIR` (por defecto `C:\Users\Jonathan Paredes\Videos`), montada en `/media` | Nunca |
| Estado del servidor, perfil de la máquina, miniaturas de efectos | volumen `reel-studio_state` | No (solo `down -DeleteData`) |
| Modelos de IA (matting, rostro, voz) | volumen `reel-studio_models` (se descargan solos la primera vez) | No |
| Música | volumen `reel-studio_music` | No |
| Modelos de transcripción (whisper) | volumen `reel-studio_cache` | No |

**Tus proyectos existentes siguen funcionando.** Los proyectos guardan rutas de Windows (`C:/Users/.../Videos/...`).
`REEL_PATH_MAP` en `.env` las traduce a rutas del contenedor al leer y las vuelve a escribir en formato Windows al
guardar, así que puedes abrir el mismo proyecto en Docker y en la app de Windows. El id del proyecto es el mismo en
los dos (los enlaces y los tokens MCP siguen sirviendo).

**GPU:** el contenedor normal usa CPU (funciona en cualquier máquina). En un PC o VPS con NVIDIA:
`scripts\up.ps1 -Gpu`. En este portátil la GPU Intel (DirectML) no está disponible dentro de Linux, por eso el
matting es más lento que en la app de Windows; ver "Rendimiento".

**VPS:** copia la carpeta de videos, el repo y `.env`; en el VPS `scripts/up.sh` (o con Traefik:
`scripts/up.sh --traefik`). Detalles abajo en "Moving to a VPS" y "VPS behind Traefik".

**Copias de seguridad:** la carpeta de videos es lo importante (contiene todos los proyectos). El estado se respalda
solo en cada `update` (`backups/`), o a mano con el comando de "Backups".

---

## Contents

1. [Quick start](#quick-start)
2. [What runs where](#what-runs-where)
3. [Configuration (.env)](#configuration-env)
4. [Existing projects: path mapping](#existing-projects-path-mapping)
5. [Data, volumes and backups](#data-volumes-and-backups)
6. [Updating](#updating)
7. [GPU](#gpu)
8. [Moving to a VPS](#moving-to-a-vps)
9. [VPS behind Traefik](#vps-behind-traefik)
10. [Multi-tenant readiness: engine workers](#multi-tenant-readiness-engine-workers)
11. [Performance and measurements](#performance-and-measurements)
12. [Troubleshooting](#troubleshooting)

## Quick start

Windows (Docker Desktop, WSL2 backend):

```powershell
scripts\up.ps1                         # .env from .env.example on the first run, build if needed, start, wait for healthy
scripts\up.ps1 -SeedModels "C:/Users/Jonathan Paredes/reel-studio/vendor/models" -SeedMusic "C:/Users/Jonathan Paredes/reel-studio/library/music"
                                       # first run without downloading: copies models / music from an existing checkout
scripts\logs.ps1                       # follow the log
scripts\down.ps1                       # stop (volumes and media are kept)
scripts\update.ps1 [-Pull]             # back up state, rebuild, restart, roll back if unhealthy
```

Linux / macOS / WSL / a VPS: the same with `scripts/up.sh`, `logs.sh`, `down.sh`, `update.sh` (flags `--gpu`,
`--traefik`, `--env-file=...`, `--seed-models=...`, `--seed-music=...`, `--build`, `--pull`); `rollback.sh` goes
back to the image that ran before the last update (`reel-studio:previous-<tag>`) without building.

Plain compose works too: `docker compose up -d --build`, `docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d`.

## What runs where

One image, one service (`reel-studio`):

- `node /app/server/dist/main.js`: REST API, `/media` file serving (ETag, byte ranges), the WebSocket events
  (`/api/events`), MCP over HTTP (`/mcp`) and the built web editor (`/`), all on port 5178.
- The engine (`python -m studio ...` from `/app`, venv `/opt/venv`) is started per job by the server, plus a
  long-lived soundtrack worker. Worker pools use `spawn` on Linux too (see `studio/__init__.py`).
- `tini` is PID 1; the entrypoint (`docker/entrypoint.sh`) checks models and music on start, measures the machine
  once per hostname (`python -m studio.hw`, ~15 s) and then `exec`s the server.
- Health: `GET /api/health` every 30 s (`docker ps` shows `healthy`).
- Runs as the non-root user `reel` (uid/gid 1000, build args `UID` / `GID`).

Image layout (`Dockerfile`, multi-stage, cached layers):

| Stage | What |
|---|---|
| `web-build` | `pnpm install --frozen-lockfile` + `pnpm build` of `web/` (only re-runs when `web/` changes) |
| `server-build` / `server-deps` | TypeScript build of `server/`, production `node_modules` (pure JS) |
| `py-build` | venv with `requirements.txt` pinned by `docker/constraints.txt`; one ONNX Runtime (CPU, or CUDA with `VARIANT=cuda`); `opencv-contrib-python-headless` instead of the desktop OpenCV wheels; optional `openvino-genai` |
| `app` / `runtime` | `python:3.13-slim-trixie` + Debian ffmpeg 7.1 (libx264, NVENC, QSV, VAAPI; Mesa's software GL removed) + Node 24 binary + venv + sources + both builds |
| `test` | `docker build --target test .` runs the path-map tests (Python + Node) on Linux |

Not in the image: models (192 MB, licences differ per model: `vendor/models/NOTICE.md`), the music library (its
licence forbids redistributing the files on their own), whisper weights. They live in volumes and are fetched on
the first start (`REEL_FETCH_MODELS`, `REEL_FETCH_MUSIC`), or seeded from a checkout with `-SeedModels/-SeedMusic`.
Fonts the engine draws with are vendored in `vendor/fonts` (part of the image), plus the fallback fonts for every
script (Noto, OFL, licences next to each family), fetched at build time by `python -m studio.fonts setup` into
`/app/vendor/fonts/cache`: 35 files, 34.6 MB (Chinese / Japanese / Korean at weight 900 only; the other weights and
any catalogue family download on first use into the state volume, `REEL_STATE_DIR/fonts`). `libfribidi0` (~0.2 MB) is
installed so Pillow's bundled libraqm shapes Arabic, Hebrew, Indic and Thai text; the build fails if Pillow cannot
shape. `brotli` (~5 MB) reads WOFF2 user fonts. Image size change: about +40 MB (not measured on this machine:
no Docker build was run here). A local `vendor/fonts/cache` is excluded from the build context (.dockerignore).

Scenes (docs/SCENES.md): the image carries the scene kit and templates (`/app/scenes`, ~190 KB, read by the server
to assemble `build_scene` output, never served) and terser (~4.2 MB of `node_modules`): about +4.4 MB in all. Debian's
`chromium` is in the image for the **scene lint** only (`lint_scene` and the layout check at the end of `build_scene`:
headless, `--disable-gpu`, one process per check, no network; `REEL_CHROME=/usr/bin/chromium`): `/usr/lib/chromium` is
381 MB uncompressed; it runs with the Mesa libraries removed (checked in a trixie container: a 10 s 1080x1920 scene,
4 CPUs, 1.0 s layout only, 3.8 s with contrast). `REEL_WITH_CHROMIUM=0` (build arg) leaves it out and the lint answers
"no browser on this server". Scenes are still rendered on the client (`tools/scene-render`, its `node_modules` are
not copied); the planned server-side renderer goes in a separate worker image (cost measured in docs/SCENES.md
section 7). The idea vault lives in the `state` volume (`/home/reel/.reel-studio/vault`): back it up
with the rest of the state, never delete it with a project.

## Configuration (.env)

`.env.example` documents every value; the important ones:

| Variable | Default | Meaning |
|---|---|---|
| `REEL_PORT` / `REEL_BIND` | `5178` / `127.0.0.1` | host port and interface the editor is published on |
| `REEL_MEDIA_DIR` | `./media` | your videos folder, mounted read-write at `/media` |
| `REEL_EXTRA_DIR` | `./docker/empty` | an extra folder plans reference (B-roll), read-only at `/host/extra` |
| `REEL_PATH_MAP` | empty | stored path prefix -> container prefix, see below |
| `REEL_MODELS` / `REEL_MUSIC` | named volumes | or a host folder (bind mount) |
| `REEL_CPUS` / `REEL_MEMORY` | `8` / `10g` | container limits; `PYTHON_CPU_COUNT` follows `REEL_CPUS` so the engine sizes its pools to the limit |
| `REEL_TOKEN` | empty | the owner's token for REST / media / events / MCP. **Required for any call that does not come from the host itself** (through a proxy, from another machine): without it those calls get 401. The editor asks for it once (sign-in screen, then an httpOnly cookie) |
| `REEL_LOCAL_PEERS` | `gateway` | peers that count as the host itself besides loopback: IPs, CIDRs, or `gateway` (the container's default gateway = the host's published loopback port, e.g. an SSH tunnel). Calls a proxy forwards (`X-Forwarded-For`) never count |
| `REEL_LOCAL_OPEN` | empty | `1` = calls from the host itself (loopback, `REEL_LOCAL_PEERS`) need no token even with `REEL_TOKEN` set: a VPS keeps its SSH-tunnel MCP and its deploy checks token-free while everything through the proxy signs in |
| `REEL_TENANTS` | empty | clients of a shared server: `acme=<token>;beta=sha256:<hex of the token>`, own quotas after `\|`: `acme=<token>\|jobs=2,storage=10GB` (`docs/MULTITENANT.md`) |
| `REEL_TENANT_ROOT` | `<media>/tenants` | where each tenant's folder (uploads, projects, exports) lives |
| `REEL_QUOTAS` / `REEL_OWNER_QUOTAS` | defaults / none | quotas of every tenant / of the owner: `storage=50GB,upload=4GB,jobs=4,export_minutes=600,scene_builds=300` (`off` = no limit) |
| `REEL_SESSION_HOURS` | `168` | how long an editor sign-in lasts |
| `REEL_MCP_TOKENS` / `REEL_MCP_PROJECTS` | empty | MCP-only tokens bound to projects (`docs/MULTITENANT.md`) |
| `REEL_ALLOWED_ORIGINS` | empty | more browser origins allowed besides the page's own host (comma-separated); other origins are always refused |
| `REEL_ALLOWED_HOSTS` | `localhost,127.0.0.1,[::1]` | Host names `/mcp` accepts (DNS-rebinding protection); origin hosts are added |
| `REEL_PUBLIC_URL` | empty | public base URL (openapi.json); otherwise taken from `X-Forwarded-Proto/Host` |
| `REEL_WATCH_POLL` | `1000` | poll project files every N ms: Windows / macOS bind mounts raise no inotify events for edits made on the host (an AI editing `plan.json` from Windows) |
| `REEL_FX_THUMBS` | `1` | effect preview loops rendered in the background while idle |
| `REEL_AI_API_KEY` | empty | the key of the editor's AI chat (docs/AI.md "AI chat in the editor"); empty = the chat says it is not set up. It stays on the server: never sent to the browser or logged, and the engine's environment never inherits it. Put it in `.env` only (git-ignored) |
| `REEL_AI_PROVIDER` / `REEL_AI_MODEL` | `gemini` / `gemini-4-argon` | `gemini` = the Gemini API, `vertex` = Vertex AI express mode; the model |
| `REEL_AI_MAX_STEPS`, `REEL_AI_TURN_TOKENS`, `REEL_AI_MAX_OUTPUT_TOKENS`, `REEL_AI_TURNS_PER_HOUR`, `REEL_AI_HISTORY_TURNS`, `REEL_AI_THINKING` | `20`, `400000`, `16384`, `30`, `6`, empty (`low` for the default model) | the chat's limits: tool steps and tokens per turn, output tokens per step, turns per user per hour, turns kept per user and project, a Gemini thinking level |
| `REEL_AI_RESEARCH_MODEL`, `REEL_YTDLP` | `gemini-3.8-flash`, `yt-dlp` | the chat's web research model; the yt-dlp program for a video page the user linked and asked to use (not in the image: without it those links are refused with a message) |
| `UPLOAD_MAX` | `20GB` | largest upload |
| `REEL_WITH_OPENVINO` | `1` | build arg: `0` drops the OpenVINO transcription backend (~200 MB smaller) |
| `REEL_WITH_CHROMIUM` | `1` | build arg: `0` drops the headless Chromium of the scene lint (~380 MB uncompressed) |
| `REEL_SCENE_LINT` | `auto` | `off`: no layout check at the end of `build_scene` (`lint_scene` still works) |

## Existing projects: path mapping

Projects store absolute paths. On this machine they are Windows paths, written by the Windows app, the engine and
AI agents:

- `plan.json`, `versions/<id>.json`, `history/*.json`: clip params `words` (captions), `images` / `source` / `src`
  (B-roll, references, media clips: `a.mp4@9.0|@14.1|photo.png`), `lut`, `music.file`, JSON-in-a-param values
  (comment avatars) - for example `C:/Users/Jonathan Paredes/videos/laura_02.studio/words_out.json` and
  `C:/Users/Jonathan Paredes/reel-studio-stable/library/music/mixkit/452-playboi.mp3`
- `versions.json` (`final`), `analysis.json` (`video`), `sheets.json` (`C:\\Users\\...\\sheets\\sheet_1.png`),
  upload metadata, trash manifests, the server's project registry.

Inside the container the same folder is `/media`, the music library is `/app/library`, and a path like
`C:/Users/...` would even be a *relative* path on Linux. `REEL_PATH_MAP` fixes this at the I/O boundary of both the
server (`server/src/util/pathmap.ts`) and the engine (`studio/pathmap.py`), with the same rules and tests:

```
REEL_PATH_MAP=C:/Users/Jonathan Paredes/Videos=/media;C:/Users/Jonathan Paredes/reel-studio-stable/library=/app/library;C:/Users/*/reel-studio*/library=/app/library;C:/Users/Jonathan Paredes/Documents=/host/extra
```

- **Read** (every JSON read from disk, plans sent by clients, `open_project` / `add_asset` / preview paths): stored
  form -> local form. Windows prefixes match case-insensitively (`videos` = `Videos`) with `/` or `\`, on whole
  segments; `*` matches inside one folder name; the first matching entry wins. Media lists keep their `@time`
  suffixes; JSON text inside a param is mapped too.
- **Write** (every JSON the server or the engine writes): local form -> stored form, through the first entry
  without `*`. Files therefore keep Windows paths, and **the Windows app and the container can work on the same
  folder** (not at the same moment on the same project: each server keeps its own undo history in memory).
- **Ids**: a project id is a hash of its folder path; with a map the id is computed from the stored (Windows) form,
  so `laura_02` is `laura-02-4f6207ef` in both - editor links, MCP project scopes and the AI's notes stay valid.
- Paths nobody mounted (a B-roll in a folder that is not in the map) stay unresolved: the engine skips the missing
  reference as it would on Windows. Mount the folder (`REEL_EXTRA_DIR`, or another `volumes:` line) and add an entry.
- Caches are keyed by file size + mtime: a bind mount keeps mtimes, so the matting / tracking caches the Windows app
  built are reused by the container (verified: stills render from the existing `cut.studio` caches).

Optional one-time migration for a server that will never share the folder with Windows again (a VPS): rewrite the
stored paths into the local form for good, then drop `REEL_PATH_MAP`.

```sh
docker compose stop reel-studio
docker compose run --rm --entrypoint python reel-studio -m studio.pathmap rewrite /media --dry-run
docker compose run --rm --entrypoint python reel-studio -m studio.pathmap rewrite /media
python -m studio.pathmap show "C:/Users/Jonathan Paredes/videos/laura_02.studio/words_out.json"   # how one path maps
```

The reverse direction works as well: a Windows server with `REEL_PATH_MAP=/media=C:/Users/Jonathan Paredes/Videos`
reads projects written by a container that had no map.

## Data, volumes and backups

| Data | Location | Backup |
|---|---|---|
| Videos, projects (`<stem>.studio/`: plan, versions, history, caches), finals, `exports/` | `REEL_MEDIA_DIR` bind mount | **yes - this is your work** (any file backup: the folder is plain files) |
| Server state: project registry, trash index, uploads in progress, hardware profile, fx thumbnails, compiled kernels | volume `<project>_state` -> `/home/reel/.reel-studio` | `scripts/update` backs it up to `backups/state-*.tgz` (thumbnails excluded) |
| Models | volume `<project>_models` -> `/app/vendor/models` | not needed (re-downloaded and sha256-verified) |
| Music | volume `<project>_music` -> `/app/library/music` | only if you added your own tracks |
| Whisper weights (Hugging Face cache) | volume `<project>_cache` -> `/home/reel/.cache` | not needed |

Manual backup / restore of the state volume:

```sh
docker run --rm --user 0 -v reel-studio_state:/state:ro -v "$PWD/backups:/backup" reel-studio:latest \
  sh -c 'tar czf /backup/state-manual.tgz -C /state --exclude=./fx-thumbs .'
docker compose stop reel-studio
docker run --rm --user 0 -v reel-studio_state:/state -v "$PWD/backups:/backup" reel-studio:latest \
  sh -c 'tar xzf /backup/state-manual.tgz -C /state && chown -R 1000:1000 /state'
docker compose start reel-studio
```

`scripts/down -DeleteData` (`down.sh --delete-data`) is the only command that removes volumes, and it asks first.
Nothing removes or rewrites the media folder.

## Updating

`scripts/update.ps1` (`update.sh`): backs up the state volume, optionally `git pull --ff-only`, tags the running
image as `reel-studio:previous-<tag>`, rebuilds (`--pull` for fresh base images), recreates the container and waits
for `healthy`; if the new image does not become healthy within 5 minutes it re-tags the previous image and starts
it again. Media and volumes are never touched, so an update cannot lose projects. A code-only change rebuilds in
about 30 s (dependency layers are cached).

To change pinned Python versions: edit `docker/constraints.txt` (taken from a working venv: `pip freeze`), rebuild.

## GPU

The engine measures what really works (`python -m studio.hw`, cached per hostname in the state volume; the compose
file fixes the hostname so it survives re-creation). `docker exec <container> python -m studio.hw --force` measures
again (new driver, new limits).

**NVIDIA (a GPU PC, a GPU VPS)** - `scripts/up.ps1 -Gpu` / `scripts/up.sh --gpu` /
`docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d --build`:

- builds `reel-studio:cuda` (`VARIANT=cuda`): `onnxruntime-gpu` with its own `[cuda,cudnn]` pip wheels (CUDA 12,
  cuDNN 9), which faster-whisper's CTranslate2 shares through `LD_LIBRARY_PATH` (entrypoint) - no CUDA base image
  needed, the host driver comes in through the NVIDIA Container Toolkit
- requests every GPU with `compute,video,utility` capabilities: CUDA matting / transcription and NVENC encoding
  (`h264_nvenc` is compiled into Debian's ffmpeg)
- host requirements: NVIDIA driver (>= 525 for CUDA 12), NVIDIA Container Toolkit on Linux; on Windows Docker
  Desktop with WSL2 and a current driver is enough
- check: `docker exec <c> nvidia-smi`, `docker exec <c> python -c "import onnxruntime as o; print(o.get_available_providers())"`
  (expect `CUDAExecutionProvider`), then `python -m studio.hw --force` (expect `h264_nvenc` and a CUDA ONNX timing)
- verified here as far as possible without an NVIDIA GPU: the CUDA stage builds (16 min, mostly downloads), the
  venv is 4.2 GB (cuDNN 9.27, cuBLAS 12.9, cuFFT, cuRAND, NVRTC in `site-packages/nvidia/*/lib`, the folders the
  entrypoint adds to `LD_LIBRARY_PATH`), and ONNX Runtime 1.24.4 lists `CUDAExecutionProvider`. Expect an image of
  about 5.5 GB. Not yet run on a GPU: first thing to do on the GPU PC / VPS is `python -m studio.hw --force`.
- the CPU image also runs unchanged on a GPU machine (CPU only).

**Intel GPU in WSL2 (this laptop) - optional, not set up.** DirectML (what the Windows app uses here) does not
exist in Linux containers. WSL2 exposes the GPU as `/dev/dxg` with user-space libraries in `/usr/lib/wsl`; OpenVINO
can use it through Intel's compute runtime built with WSL (WDDM) support. An override would add:

```yaml
services:
  reel-studio:
    devices: ["/dev/dxg:/dev/dxg"]
    volumes: ["/usr/lib/wsl:/usr/lib/wsl:ro"]
    environment: { LD_LIBRARY_PATH: /usr/lib/wsl/lib }
```

plus `intel-opencl-icd` / `libze-intel-gpu1` from Intel's repository in the image. `openvino-genai` is already in the
image, so `hw.py` would then list `ov-gpu` for transcription. Matting would still run on the CPU (ONNX Runtime's
OpenVINO provider is a separate package). Worth it only if the laptop has to run the container full time.

**AMD** - not supported in the container (ROCm images are a separate project); CPU works.

## Moving to a VPS

1. On the VPS: Docker Engine + compose plugin, `git clone` the repo (or copy it), `cp .env.example .env`.
2. Copy the videos: `rsync -a --info=progress2 "/mnt/c/Users/Jonathan Paredes/Videos/" vps:/srv/reel/media/`
   (keeps mtimes, so the caches stay valid; `.studio` folders can be large, `*.studio/cut.studio/` is cache and can
   be skipped to save upload time - it is rebuilt).
3. `.env` on the VPS:
   - `REEL_MEDIA_DIR=/srv/reel/media`
   - keep the same `REEL_PATH_MAP` (the projects still contain `C:/Users/...` paths; `/media` is the same in both
     places), or run the one-time `studio.pathmap rewrite` and drop it
   - `REEL_UID` / `REEL_GID` = the owner of `/srv/reel/media` (`id -u`), so the container can write there
   - `REEL_CPUS` / `REEL_MEMORY` sized to the VPS; `REEL_FX_THUMBS=0` on small machines
   - `REEL_TOKEN=<long random>` (`openssl rand -hex 32`), also behind a proxy with basic auth: the app refuses calls
     it did not get from the host itself without one (the team signs in once in the editor)
4. `scripts/up.sh --seed-models=... ` is optional: without it the models download on the first start (192 MB).
5. Stop the Windows editor from writing the same projects while they are being moved.

### Deploying updates from a checkout

`scripts/deploy-vps.sh [--host=bidflow] [--dir=/opt/reel-studio/app]` deploys the committed HEAD (only tracked
files: `git archive`), never the working tree. On the server the code goes to `<dir>.new`, the server's own files
(`.env`, `docker-compose.vps.yml`, `backups/`; more with `--keep=a,b`) are copied in, the folders are swapped
(`<dir>` -> `<dir>.prev`) and `scripts/update.sh` runs there (state backup, rebuild, health wait, the previous image
back if the new one is not healthy within 5 min). If the update fails the previous code folder comes back as well.
Then it checks `/api/health` and the editor page from the server itself, and the editor in a real browser:
`scripts/smoke-editor.sh` (headless Chrome on the deploying machine, through its own SSH tunnel to the server's port)
uploads a 2-second synthetic clip as a throwaway project, opens it, waits for the timeline and the library tabs, opens
each tab (Effects, Styles, Templates, Transcript, Audio, Media, Brand, History) and fails on a blank page, a script,
style or page that did not load (or came sandboxed), an uncaught page error, or a tab still on its loading text after
10 s (it lists the requests still open). The project is deleted for good afterwards (trash purged), pass or fail.
A failed check rolls back like a failed health check: the previous code folder comes back and `scripts/rollback.sh`
starts the previous image (the new code stays in `<dir>.failed`). If the browser check cannot run (no Chrome or
node 22+ here, no tunnel) the deploy stays and the script exits 1 asking for a check by hand. Measured through the
team VPS tunnel: 5-11 s for the whole check. `--no-smoke` skips it; `--dry-run` only checks the target.
On its own: `scripts/smoke-editor.sh [--host=bidflow] [--dir=...]`, or `--url=http://127.0.0.1:5178` for a server
reachable from here (`CHROME` names the browser; `--project=<id>` opens an existing project instead).
Extra compose files the server needs (the VPS joins the shared Traefik network with `docker-compose.vps.yml`) are
listed in its `.env` as `REEL_COMPOSE_EXTRA=docker-compose.vps.yml`, so `up.sh` / `update.sh` / `logs.sh` use them.

## VPS behind Traefik

`docker-compose.traefik.yml` puts the service behind Traefik v3 (HTTPS + basic auth) and removes the host port:

```sh
# .env
REEL_DOMAIN=reel.example.com
REEL_BASIC_AUTH=team:$$2y$$05$$...          # htpasswd -nB team | sed -e 's/\$/\$\$/g'
TRAEFIK_NETWORK=traefik                     # the external network Traefik watches
TRAEFIK_CERTRESOLVER=letsencrypt
scripts/up.sh --traefik
```

What the app does behind the proxy:

- **Same origin for everything**: editor, API, media, events WebSocket (`wss://` when the page is `https://`; the
  editor builds the URL from `location`), MCP. No hard-coded host or port anywhere in the web app.
- **Origin check**: the override sets `REEL_ALLOWED_ORIGINS=https://$REEL_DOMAIN`. Browser requests to `/api`,
  `/media`, `/mcp` and the socket must come from the page's own host or a listed origin; a page on another site
  gets 403 even though the browser would send the cached basic-auth credentials. Requests without an `Origin`
  header (curl, MCP clients) are unaffected.
- **Downloads**: finals and exports are served from `/media/<id>/@final/<version>` and `/media/<id>/@exports/<file>`
  with `Accept-Ranges`, `ETag`, `206` partial responses, and `Content-Disposition: attachment` (real file name,
  UTF-8 safe) when `?download=1` - the editor's download buttons use it.
- **Uploads**: resumable, 8 MB `PATCH` chunks streamed to disk (no body buffering in the app, `UPLOAD_MAX` for the
  total); interrupted uploads resume.
- **Exports** run as jobs; progress arrives over the socket; the file is written to `<media>/exports/`.

Traefik settings that matter (static configuration of the entry point):

```yaml
entryPoints:
  websecure:
    address: ":443"
    transport:
      respondingTimeouts:
        readTimeout: 600s     # v3 default is 60 s: a slow uplink sending one 8 MB chunk can exceed it
        writeTimeout: 0s      # large downloads and long video streams
        idleTimeout: 300s
    http:
      aliasHeadersStrategy: delete   # Traefik 3.7 warns when unset (X_Forwarded_Host style header spoofing)
```

- Do **not** add the `buffering` middleware (it would hold whole chunks in memory; if you must, set
  `maxRequestBodyBytes` >= 70 MB, the server's chunk limit is 64 MB) or `compress` on `/media` (breaks ranges).
- WebSockets need nothing special in Traefik; the server pings every 25 s, below any idle timeout.
- Basic auth and `REEL_TOKEN` both live behind the proxy: the browser sends the basic auth (the override strips the
  header before the app) and the app's own sign-in rides in an httpOnly cookie (`POST /api/session`), so both work
  at once. Scripts and MCP clients behind basic auth send the app's token as `X-Reel-Token`. Set `REEL_TOKEN`: without
  it every call through the proxy is refused (401) - the app never trusts a proxy alone.
- An SSH tunnel to the host's loopback port reaches the container from its gateway: it counts as the host itself
  (`REEL_LOCAL_PEERS=gateway`, the default) and needs no token while `REEL_TOKEN` is unset; with `REEL_TOKEN` set
  every caller sends it, the tunnel too - unless `REEL_LOCAL_OPEN=1` (the team VPS: tunnel and deploy checks as
  before, the public URL signs in).
- MCP: `/mcp` is behind the same basic auth (MCP clients send `Authorization: Basic ...` as a custom header). For
  bearer-only MCP access with project-bound tokens, add a second router without basic auth and set
  `REEL_MCP_TOKENS` (never expose `/mcp` without one of the two):

```yaml
      traefik.http.routers.reel-mcp.rule: Host(`${REEL_DOMAIN}`) && Path(`/mcp`)
      traefik.http.routers.reel-mcp.entrypoints: websecure
      traefik.http.routers.reel-mcp.tls.certresolver: letsencrypt
      traefik.http.routers.reel-mcp.priority: "100"
      traefik.http.routers.reel-mcp.service: reel
```

## Multi-tenant readiness: engine workers

Today the engine runs inside the API container: the server spawns `python -m studio <cmd>` per job and keeps one
soundtrack worker. That is right for one user. For the SaaS plan (`docs/MULTITENANT.md` section 3.5 "Job system")
the same image becomes two roles without code forks:

```
                 +-------------------+        +----------------------+
 browser / MCP ->| api (this image)  |--jobs->| queue (Postgres /    |
                 | node main.js      |<-events| Redis streams)       |
                 +---------+---------+        +----------+-----------+
                           |                             |
                    object storage / NFS          +------+------+   N replicas, per-GPU or CPU pools,
                    (tenant-prefixed media)       | worker      |   one job per container, cgroup limits,
                                                  | (this image)|   no network except storage + queue
                                                  +-------------+
```

What is already in place for it:

- one image, engine invoked only through `python -m studio <cmd> <paths> --json` (JSON-lines progress/result): a
  worker only needs the same command line and a way to report events
- the engine reads and writes only the paths it is given plus `~/.reel-studio` caches; `REEL_PATH_MAP` lets a
  worker see storage at a different mount point than the API
- resource limits per container (`REEL_CPUS` -> `PYTHON_CPU_COUNT`, `REEL_MEMORY`), `spawn` pools, tini, hostname
  per machine profile (a GPU worker pool gets its own profile)
- the server's routes, MCP tools and scoped tokens (`REEL_MCP_TOKENS`) stay in the API role

Next steps (not implemented now): a `jobs` table / queue and a `studio worker` entry point that claims a job, runs
the same engine command and streams its JSON lines back; the API's `Engine.run` gains a "remote" mode; media moves
from a bind mount to tenant-prefixed storage (S3 or NFS) with the path checks of MULTITENANT.md section 1; one
compose service `worker` (`command: ["python", "-m", "studio", "worker"]`, `deploy.replicas`) next to `api`.

## Performance and measurements

Measured 2026-10-29 on the development laptop (14 threads, 32 GB, Intel GPU; Docker Desktop 29.7.2, WSL2 VM with 8
vCPUs / 16 GB) with the `laura_02` project (30 s vertical talking head, 30 clips, versions A/B/C) copied with its
timestamps to a temp folder. The host was ~80 % busy with other work the whole time, so compare the ratios.

| What | Container (CPU image) | Native Windows app | Note |
|---|---|---|---|
| Image size | 2.38 GB on disk, 587 MB compressed | - | venv 1.22 GB (OpenVINO 201 MB, OpenCV 171 MB, CTranslate2 146 MB, PyAV 127 MB, mediapipe 124 MB), ffmpeg + libs 258 MB, Node 126 MB, Debian 88 MB |
| Build, cold (no cache) | 751 s | - | pnpm + pip downloads dominate (pip layer 426 s) |
| Rebuild after a code change | 30 s | - | dependency layers cached |
| First start (models verified + machine measured) | 16.7 s to healthy | - | |
| Start / restart | 6.8 - 8.3 s to healthy | - | |
| `GET /api/projects` | 0.25 s | 0.07 s | bind-mounted Windows folder (9P) is slower to list |
| Editor open -> video playable (direct / through Traefik) | 13.2 s / 6.3 s | - | first open builds preview assets |
| Still frame (same command, plan and frame) | 23.8 s | 25.0 s | identical image except glyph anti-aliasing |
| Export reels-1080, 30 s, version C | 521 s (render 381 s on 2 workers) | 350 s (render 247 s on 4 workers) | per worker the container is as fast (41 vs 50 s per chunk); `hw.py` chose 2 workers on the busy 8-vCPU VM. Output: same frames, -10.1 LUFS both, PSNR 35.3 dB (matting runs on DirectML natively, on CPU here) |
| Second export of the same cut | 171 s | - | render chunks cached, encode only |
| Matting (ONNX, per frame) | 315 - 495 ms CPU | 52 ms DirectML / 153 ms CPU | DirectML does not exist in Linux; this is the main reason to use the GPU image on a GPU machine |
| Transcription, first time | 474 s | - | downloads whisper small (247 MB) + the OpenVINO model and measures the backends once |
| Transcription, CPU steady state | 34 s of speech in 18.4 s (1.9x real time) | - | |
| Upload 76 MB in 10 chunks through Traefik (HTTPS, basic auth) | 45 s first chunk, then 2 - 3 s per 8 MB | - | |
| Memory during export | 2.1 GB (limit 10 GB) | - | |

What to expect on a VPS: CPU-only rendering is bound by matting; a GPU VPS with the CUDA image removes most of the
gap. Re-measure after moving (`python -m studio.hw --force` on an idle machine).

## Troubleshooting

- `docker ps` shows `unhealthy`: `scripts/logs.ps1`; `docker exec <c> python -m studio doctor`.
- An edit made on Windows (AI editing `plan.json`) does not reach the open editor: check `REEL_WATCH_POLL` (> 0).
- `permission denied` writing projects on Linux: `REEL_UID` / `REEL_GID` must own the media folder; rebuild.
- A reference shows as missing: its folder is not mounted or not in `REEL_PATH_MAP`
  (`docker exec <c> python -m studio.pathmap show "<stored path>"`).
- Port in use: change `REEL_PORT` (the Windows editor uses 5178).
- Memory: the container is capped at `REEL_MEMORY`; Docker Desktop's VM keeps file cache it read - `wsl --shutdown`
  (with Docker stopped) gives it back to Windows.

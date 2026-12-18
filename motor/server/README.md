# Reel Studio server

Node + TypeScript (Fastify). REST API, job queue, media with HTTP Range, WebSocket events, file watcher,
MCP connector (stdio + Streamable HTTP), OpenAPI 3.1 and the `reel` CLI. The Python engine is only ever run as a
subprocess: `python -m studio <cmd> ... --json` from the repo root. See `docs/CONTRACT.md` for the formats.

## Run

```
cd server
pnpm install
pnpm dev                 # tsx watch, http://127.0.0.1:5178 (the web dev server proxies /api, /media, /mcp here)
pnpm build && pnpm start # production: dist/, serves web/dist at / when it exists
pnpm test                # vitest (no engine needed)
pnpm smoke [--full]      # end-to-end with the real engine on ~/videos/bruto.proxy.mp4 (writes only to a temp copy)
```

`reel` CLI: `pnpm reel <cmd>` in a checkout, or `pnpm link --global` once to get `reel` on the PATH
(works before a build through tsx). `reel serve` starts the server in the foreground.

### Environment

| var | default | meaning |
|---|---|---|
| `MEDIA_ROOTS` | `~/videos` | folders scanned for `<stem>.studio/` projects (`;`-separated) |
| `PORT` / `HOST` | `5178` / `127.0.0.1` | bind address |
| `REEL_TOKEN` | unset | when set, `Authorization: Bearer <token>` is required on `/api`, `/media`, `/mcp`, WS (`?token=` also accepted for `<video src>` and WebSocket) |
| `REEL_PYTHON` | `<repo>/.venv/Scripts/python.exe` | engine interpreter |
| `REEL_ROOT` | repo root | where `python -m studio` runs |
| `REEL_WEB_DIST` | `<repo>/web/dist` | built editor |
| `REEL_STATE_DIR` | `%LOCALAPPDATA%/reel-studio` | catalog cache, projects opened outside the media roots |
| `REEL_WATCH` | `1` | `0` disables the file watcher |
| `REEL_FX_THUMBS` | `1` | `0` turns off the background generation of effect loops (`<state dir>/fx-thumbs`) |
| `UPLOAD_ROOT` | `<first media root>/uploads` | where uploaded videos go (partials in `.partial/`) |
| `UPLOAD_MAX` | `20GB` | largest upload (`500MB`, `20GB`, bytes) |
| `UPLOAD_TTL_HOURS` | `24` | unfinished uploads without progress are deleted after this |
| `REEL_SCENE_LIMITS` | `build_scene=30,scene_brief=60,get_scene_guide=120,list_scene_templates=120` | calls per hour per token (MCP) / for the owner (REST) of the scene tools; past it: 429 |
| `REEL_URL` | `http://127.0.0.1:5178` | server the CLI talks to |

## Layout

```
src/config.ts            env -> config
src/engine/engine.ts     spawn the engine, JSON-lines events, flag/command capability detection, kill process trees
src/engine/catalog.ts    `catalog --json`, cached (memory + disk, keyed by engine sources); fallback from @effect(...) sources
src/services/plan.ts     plan validation/normalisation (ids, numeric times, lanes), render plan, diff summaries
src/services/history.ts  history/NNNNNN.json revisions + server-side undo/redo pointers (history/index.json)
src/services/projects.ts discovery, ids, reads, atomic writes, per-project write lock, external-change handling
src/services/jobs.ts     job queue: lanes per kind, coalescing, cut/render exclusivity, throttled progress events
src/services/studio.ts   the service layer used by REST, MCP and the CLI
src/services/export.ts   presets + ffmpeg fallback exporter
src/services/watcher.ts  chokidar watcher on plan.json / edl.json / words_out.json / cut.timeline.json
src/http/*               Fastify app, routes (JSON schemas), media (Range), OpenAPI generator
src/mcp/*                MCP server (tools + resources), /mcp transport, stdio (bridge or in-process)
src/cli/index.ts         reel CLI
```

## Behaviour notes

- **Effect loops** (`/api/fx-thumbs`): after start-up, and whenever the job queue has been idle for a few seconds,
  `python -m studio thumbs` renders the missing loops below normal priority (sample: the open project's cut, pinned once).
  Any user job (analysis, cut, preview, still, render, export) stops it at once; finished loops are kept and it resumes later.
- **Project ids**: `<slug>-<8 hex>` = slug of the stem + sha1 of the absolute folder path (lower-cased on Windows).
  Deterministic, so they survive restarts; unknown ids trigger one rescan.
- **Plan reads never write**. Clips without an `id` get a deterministic id on read; the first save stores real ids.
  Saves validate (400 with `details.errors[{path,msg}]`), keep unknown keys/params, write via temp file + rename,
  and record a revision. External edits of `plan.json` are recorded as revisions (`source: "file"`) so they can be undone.
- **Undo/redo** move a cursor over the append-only revisions; `revert` restores an old revision as a new one.
- **Clip keys** are kept exactly on save (`id`, `track`, `enabled`, `_label` and any other `_` UI key, params).
  Boolean params are written `"1"`/`"0"`; `enabled` may be `true/false` or `"1"/"0"`. `label` is an ordinary effect param.
- **Renders** use the saved plan minus disabled clips (`renders/.plan.<job>.json`); the engine strips `_` keys and
  orders the lanes. Previews render to a temp name
  and replace `renders/preview.mp4`; finals go to `<source folder>/<name>_editado_FINAL.mp4` (a `.proxy` stem renders
  to the name without it); exports to `<source folder>/exports/<name>_<preset>.<ext>`.
- **Jobs**: lanes `analyze 1, cut 1, preview 1, render+export 1 (sequential), still 2`. A new preview cancels the
  running/queued preview of that project; a new cut cancels older cuts and stale previews/stills; a queued final
  render absorbs repeats. Readers of a project's cut wait for a running/earlier cut. Cancel kills the whole engine
  process tree (`taskkill /T /F` on Windows, process group elsewhere). Jobs carry `project`, `created`, `progress`
  `{stage, done, total, fraction, msg}`, `state` `queued|running|done|error|cancelled` and `result.url` for outputs.
- **Waveform**: `GET /api/projects/:id/waveform` -> `{rate: 100, peaks: [0..1]}` (max |sample| per bin of mono 8 kHz
  PCM decoded by ffmpeg), cached as `waveform.json` in the project and recomputed when `cut.mp4` changes.
- **Music**: `GET /api/music` -> `[{file, name, bpm, score, ...}]` from `python -m studio music rank <folder>` for each
  folder of `library/music`, cached in the state dir until the library changes (unranked files get `bpm/score: null`).
- **Doctor**: `python -m studio doctor --json` -> `engine.doctor = {ok, checks:[{ok, what, hint}], checked}`.
- **Optimistic saves**: plan revision = history cursor (`rev` in `GET /api/projects/:id`, in every `{type:"project"}`
  event, and the `ETag` of `GET .../plan`); words/edl revisions = short content hashes (`revs.words`, `revs.edl`).
  `PUT .../plan|words|edl` (and the clip/settings/template routes) accept `If-Match: "<rev>"` or a `base_rev` body
  field (never written to disk). If the file changed since - including an AI write the watcher has not processed
  yet, which is recorded as a revision first - the answer is `409 {error, conflict: true, base_rev, rev, plan|words|edl}`.
  Without a base revision saves behave as before. MCP edit tools take an optional `base_rev` and report conflicts.
- **Versions** (`versions.json`, `versions/<id>.json`): `plan.json` is always the active version. Saves, undo/redo and
  external plan.json edits also write `versions/<active>.json`; history entries carry `version`, and undoing a
  switch switches back. A project without `versions.json` shows a virtual version `a` and is migrated on its first
  write (reads never write). Final renders go to `<name>_<VERSION>_FINAL.mp4` (e.g. `bruto_C_FINAL.mp4`) next to the project folder and are
  recorded in `versions.json`; previews and finals write `versions/<id>.jpg`. Versions without a render get a frame
  of the cut, cached in the state dir (`/media/:id/@thumb/<vid>`). Exports are named `exports/<name>_<VERSION>_<preset>.<ext>`.
- **Uploads**: `POST /api/uploads {name, size, type, purpose, project?, sha256?}` -> `{id, offset, chunk}`; `PATCH` raw
  bytes with `Content-Range: bytes a-b/total` (`a` must equal the offset, else 409 with the offset; chunks up to
  64 MB, 8 MB suggested); `HEAD` -> `Upload-Offset`; `DELETE` aborts. Bytes stream straight to disk; an interrupted
  chunk keeps what arrived. Names are reduced to a safe base name (no folders, reserved or control characters,
  unique in the target). `project` uploads move to `UPLOAD_ROOT` and start analyze + default cut;
  `asset` uploads go to `<project>/assets/` (listed by `GET /api/projects/:id/assets`).
- **Signed links** (`services/signed.ts`): `?use=upload|get&exp=&sig=` opens one upload (`/api/uploads/u_...`) or one
  final / export (`/media/:id/@final/:v`, `@exports/:file`) without the bearer token until it expires (also for a
  token that only opens /mcp). MCP `start_upload` and `list_downloads` / `GET /api/projects/:id/downloads` hand them
  out; the key is `<REEL_STATE_DIR>/signing.key`.
- **Engine compatibility**: `--json`/`--draft` are dropped automatically (once per command) when the engine rejects
  them (`--draft` falls back to `--width 540|960`); without `--json` stdout lines become job logs and `N/M jobs` lines
  become progress. Missing `catalog` falls back to a list parsed from the effect sources; missing `export` falls back
  to a final render + ffmpeg transcode/reframe.
- **Media**: `/media/:id/<file inside the project>`, `/media/:id/@final`, `@source`, `@exports/<file>`. Single-range
  `Range` requests (206/416), `If-Range`, ETag/304, HEAD, MIME by extension, no traversal outside those locations.
- **Caching**: a media URL whose `?v=` is the file's version (the URLs the API hands out: rounded mtime in ms) is
  `immutable` once the file is settled (2 s), anything else `no-cache` + ETag. Preview matte atlases are immutable under
  `&v=<X-Reel-Matte of the meta>` (changes with the cut and the tracking). Every JSON answer of a GET gets a weak ETag
  (304 when unchanged) unless the route sets its own.

## REST

```
GET    /api/health[?doctor=1]          GET /api/catalog[?refresh=1]       GET /api/export/presets
GET    /api/music                      GET /api/videos                    GET /api/openapi.json
GET    /api/fx-thumbs                  POST /api/fx-thumbs/want {keys}    GET /api/fx-thumbs/file/:sub/:name
GET    /api/projects                   POST /api/projects {source}        GET /api/projects/:id  (+ paths:{folder, words_out, cut})
GET    /api/projects/:id/plan          PUT  /api/projects/:id/plan        PATCH /api/projects/:id/settings
POST   /api/projects/:id/clips         PATCH/DELETE /api/projects/:id/clips/:clipId
POST   /api/projects/:id/clips/:clipId/move                               POST /api/projects/:id/template {name, at}
GET    /api/projects/:id/transcript    PUT  /api/projects/:id/words       PUT  /api/projects/:id/edl  (-> cut job)
GET    /api/projects/:id/history       GET  /api/projects/:id/history/:rev
POST   /api/projects/:id/revert {rev}  POST /api/projects/:id/undo        POST /api/projects/:id/redo
POST   /api/projects/:id/preview       POST /api/projects/:id/render      POST /api/projects/:id/still {t}
POST   /api/projects/:id/export {preset?, options?}
GET    /api/jobs[?project=&active=1]   GET  /api/jobs/:jobId[?wait=s]     DELETE /api/jobs/:jobId (also POST .../cancel)
GET    /api/projects/:id/waveform      POST /api/projects/:id/still {t, width?, async?}
GET    /api/projects/:id/versions      POST /api/projects/:id/versions {name?, from?}
PATCH  /api/projects/:id/versions/:vid {name}   POST .../versions/:vid/activate   DELETE .../versions/:vid
GET    /api/projects/:id/assets        POST /api/uploads   PATCH|HEAD|GET|DELETE /api/uploads/:uploadId
GET|POST /api/projects/:id/clips/:clipId/keyframes            POST /api/projects/:id/clips/duplicate
GET|POST /api/projects/:id/presets     DELETE .../presets/:presetId      GET /api/projects/:id/downloads[?job=&ttl=]
POST   /api/projects/:id/audio/beds    PATCH .../audio/voice   PATCH .../music   POST .../pieces/audio
POST   /api/projects/:id/framing       PATCH /api/projects/:id/words {changes}
GET    /media/:id/*                    WS   /api/events                   POST|GET|DELETE /mcp
```

WebSocket messages: `{type:"hello", version, jobs}`, `{type:"job", job}`,
`{type:"project", id, plan, source:"api"|"file", changed:"plan"|"edl"|"words"|"timeline"|"media"|"created"|"versions", rev, revs, version, versions?, edl?, words?}`.
Send `{type:"ping"}` for a `{type:"pong"}`.

## MCP

Tools: `list_projects, open_project, get_project, get_plan, set_plan, add_clip, update_clip, move_clip, remove_clip,
set_settings, list_effects, list_templates, apply_template, list_music, get_transcript, set_words, set_edl, preview,
render, still (image content), export, job_status, cancel_job, list_versions, create_version, activate_version,
rename_version, delete_version, history, revert, undo, redo` and the editing tools of docs/AI.md (92 tools in all;
`src/mcp/coverage.ts` registers the ones that close the gaps with the editor UI: uploads, keyframes, user presets,
sound, framing, words, duplicates, downloads - docs/COVERAGE.md). `reel tool <name> [json | k=v ...]` calls any of
them from the terminal.
Resources: `project://{id}/plan`, `project://{id}/transcript`, `catalog://effects`.
Job tools return a job id at once; pass `wait: true` to block until done with MCP progress notifications.

Client config (stdio): `{"command": "reel", "args": ["mcp"]}` - bridges to the running server's `/mcp`, or serves the
tools in-process when no server is running. Streamable HTTP: `http://127.0.0.1:5178/mcp` (plus the bearer header
when `REEL_TOKEN` is set). On a loopback bind, `/mcp` only accepts loopback `Host` headers (DNS-rebinding protection).

## Dependencies and licences

Runtime (all permissive):

| package | licence |
|---|---|
| fastify | MIT |
| @fastify/websocket (ws) | MIT |
| @modelcontextprotocol/sdk | MIT |
| zod | MIT |
| chokidar | MIT |
| terser (minifies built scenes; with acorn, commander, source-map-support: MIT, source-map: BSD-3-Clause) | BSD-2-Clause |

Their transitive runtime dependencies are MIT, ISC, BSD-2-Clause and BSD-3-Clause.

Development only (not shipped): typescript (Apache-2.0), tsx (MIT), vitest (MIT), ws (MIT), @types/node (MIT),
@types/ws (MIT). Note: vitest pulls `lightningcss` (MPL-2.0) through vite as a dev-only transitive dependency; it is
never bundled or run by the server.

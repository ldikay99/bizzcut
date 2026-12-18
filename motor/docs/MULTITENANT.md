# Reel Studio - multi-tenant readiness audit

Scope: `C:\Users\Jonathan Paredes\reel-studio` at commit `cd86bbc` (read-only review; nothing in the repo was changed).
Covers the Node server (`server/src`), the MCP server, the Python engine (`studio/`, `vendor/fx.py`) and the web client's auth handling.
Line numbers refer to that commit. Measurements were taken on the development machine while other agents were using it, so absolute times are noisy; the ratios and growth trends are what matter.

---

## 0. Summary

The service layer is clean and shared by REST, MCP and the CLI. That makes multi-tenancy feasible: almost every check can go in one place. Today, though, the server has **no idea who is calling**. Every request, socket and MCP session can see the whole `Studio` object. The design also assumes that **a file path is a valid way to reference media**. Absolute server paths come in through `open_project`, `add_asset.path`, plan params (`images`, `source`, `lut`, `music.file`, ...) and `/preview/file?path=`. They go back out in nearly every response (`dir`, `source`, `paths`, job `out`/`file`, `list_music`). Both assumptions have to go before a second person uses the server.

### Top 10 findings

| # | Severity | Finding | Where |
|---|---|---|---|
| 1 | Critical | **Arbitrary file read of any file on the server**: `GET /api/projects/:id/preview/file?path=<abs>` serves any path inside *any* media root, or inside any path-like string in the plan. Setting a clip param to `"C:/"` or `"/"` makes the whole disk readable: SSH keys, `.env`, the state dir, other tenants' videos. | `server/src/http/preview.ts:226-240`, `planPaths` `:125-140` |
| 2 | Critical | **Server file import and SSRF in `add_asset`** (REST + MCP): `path` copies any server file (video/image/audio/font/LUT/subtitle extension) into a project, where it can then be downloaded. `url` fetches any http(s) URL, follows redirects, and can reach internal services and cloud metadata (169.254.169.254). The whole response is buffered in memory. | `server/src/services/assist.ts:497-502, 504-526, 533`; `mcp/server.ts:675-691`; `http/routes.ts:530-542` |
| 3 | Critical | **`open_project` / `POST /api/projects` take any absolute server path.** Any video on the disk becomes a project. Its bytes are served at `/media/:id/@source`, the server writes a `<stem>.studio/` folder, finals and `exports/` next to it, and the path is recorded permanently in `stateDir/projects.json`. | `services/studio.ts:317-326`; `services/projects.ts:296-322, 222-227`; `http/media.ts:124-127`; `services/projects.ts:65-77` |
| 4 | Critical | **Plan media params are unrestricted server paths read by the engine.** `images`, `source`, `lut`, `music.file`, `"clip.mp4@t"` and folders (listed with `os.listdir`) can point anywhere. `set_plan`/`PUT /plan` and `set_settings` skip even the existence check that `edit_clips` does. `checkMedia` joins relative names without a containment check (`../../`) and acts as an existence oracle for any path. | `services/plan.ts:99-110` (keeps unknown params); `services/fxcheck.ts:265-313`; `studio/render.py:76-111` |
| 5 | Critical | **No authentication by default, and no Origin checks.** `REEL_TOKEN` is optional (`config.ts:141`). There is one shared token with no identity. It is accepted in `?token=` (`http/app.ts:176-179`, `web/src/api/http.ts:174-179`), so it lands in logs, history and Referer headers. The WebSocket `/api/events` has no Origin check, so with no token any web page the user opens can connect to `ws://127.0.0.1:5178` and read every project's full plan, EDL and words. The DNS-rebinding Host check covers only `/mcp`, not `/api` or `/media`. | `http/app.ts:208-242`; `mcp/http.ts:304-315` |
| 6 | High | **Every event goes to every socket and MCP session.** Project change events carry the full `plan`, `edl` and `words` of every project to every connected client, and job events carry every job. | `http/app.ts:227-228`; `services/projects.ts:519-542`; `services/jobs.ts:529-535` |
| 7 | High | **Jobs, trash and history are global.** `GET /api/jobs` and `job_status` list or show anyone's jobs (results include absolute paths, logs include engine stderr). `cancel_job` and `DELETE /api/jobs/:id` cancel anyone's job. `list_trash` shows every deleted project with its original absolute paths. `restore_project` and `purgeTrash` accept any id. | `services/jobs.ts:339-344`; `services/studio.ts:934-943`; `services/trash.ts:250-269`; `http/routes.ts:263-275, 766-820` |
| 8 | High | **`delete_project` with `delete_source` / `delete_finals` is reachable from MCP**: an AI can move the original upload and the finals to the trash, and `purgeTrash` then deletes them for good. | `mcp/server.ts:114-131`; `services/trash.ts:150-154, 157-181, 303-311` |
| 9 | High | **Cross-tenant leak through effect previews**: the fx-thumb loops are global, but they are rendered from a real user's cut (the "open project" hint, which any client can set, or the most recently edited project). Tenant A's face and footage would show up in every tenant's effects library, and `index().sample` exposes the path. | `services/studio.ts:124-135`; `services/fxthumbs.ts:155-157, 176-178, 236` |
| 10 | High (perf) | **The hot paths do not scale.** `GET /api/projects` walks the whole disk and stats about 15 files per project on every call: **9.1-9.6 s cold, 1.9-2.6 s warm for 300 projects**. Each plan save does 5 fsync'd atomic writes (26 ms each) plus full-file hashing (**0.35-1.6 s per save** here). Every engine job starts **two Python interpreters and 3.5-5.7 s of imports** before doing any work. All of this runs in one in-memory process with global single-slot lanes, so one tenant's render blocks everyone. | section 4 |

### Do now (cheap, prevents painting ourselves into a corner)

Status (Phase 7, 2026-10-30): all eight are done; each line names what was built and the attack test that proves it
(`server/test/attack.test.ts` unless another file is named; 39 attack tests, plus the MCP boundary tests of
`scope.test.ts`). Where the build differs from the original proposal, the line says how and why.

- [x] 1. **Close the file-read holes today, even for single-user use.** In `preview/file`, allow only the project folder plus the shared read-only library, with a realpath check (finding 1). Remove `path` from `add_asset` in both MCP and REST (finding 2). Make `open_project` accept only paths inside the media roots and remove it from MCP (finding 3).
  Done: `preview/file` (`http/preview.ts allowedBy`) serves, on the real path, the project folder, its own source and `library/`; for the owner's own projects also exactly the media files the plan names (or one directly inside a folder it names), never the state dir or a tenant's folder, only media / font / subtitle types - the media roots and "any path in the plan" are gone. `add_asset {path}` and `open_project` were kept but confined (decision of 2026-10-28): a tenant only inside its own folder, the owner never inside a tenant's, never the state dir, no `..` or link escapes. Tests: "preview/file: only the project, its source and the library...", "preview/file for the owner: a plan naming "/" or a folder no longer opens the disk (C1)", "media urls: .., encoded .., double encoding, backslashes, NUL, colons and links...", "opening a project by path: a tenant only inside its own folder...", `scope.test.ts` "path: inside the media roots is copied...".
- [x] 2. **Add one media-reference resolver**, `resolveMediaRef(project, ref)`, used by `fxcheck.checkMedia`, `checkPlan` (so `set_plan`/`set_settings` go through it too), `preview/file`, `addAsset`, music and the engine (`render.py media_items`). It accepts only `@t`, project-relative `assets/...`, and library ids. Paths are canonicalised with `realpath` and must stay inside the allowed roots, which also blocks symlinks and junctions. Plans should store **relative** refs, so moving storage to object storage later does not mean rewriting plans.
  Done as `scope.ts buildMediaScope` (realpath, `@t`, project files, its own source, `library/`), applied in the plan write funnel of `ProjectStore` (`savePlan` / `updatePlan`: every door, REST included) for every caller held to its project (a tenant, a model), and again when a tenant's render plan is written for the engine (a plan put in the folder by hand is refused before the engine starts). The owner's own plans keep the references the owner put there. Tests: "a tenant cannot point its plan at anything outside its project (REST and MCP), and the engine never gets such a plan", `scope.test.ts` "scope: media references stay inside the project". Plans still store real paths on disk; clients see and send root names (item 5).
- [x] 3. **Thread a `Principal` (tenant, user, scopes) through `Studio`.** Make `projects.resolve(id, principal)` the single ownership check. For now there is one principal ("owner"), but every call site takes it. Add `owner`/`tenant` fields to `JobInfo`, trash manifests and upload metas now, and filter `list` by them.
  Done with an `AsyncLocalStorage` principal (`services/principal.ts`): every REST handler (`http/auth.ts`), MCP tool and resource (`mcp/actorScope.ts`) and job (`services/jobs.ts`, as whoever queued it) runs as its `Actor`; `ProjectStore.resolve` refuses a project out of scope and `list` filters, `JobInfo.owner`, trash `owner`, upload `owner` filter jobs / trash / uploads. Tenants are real (`REEL_TENANTS`, `services/tenants.ts`: a project belongs to the tenant whose folder holds it). Tests: "every route that names a project answers "not found" for another tenant's project..." (every REST route with `:id`, 100+), "a tenant's session ... every tool that names a project refuses another tenant's" (every MCP tool with `id`, 90+), "lists: projects, jobs, trash, uploads, videos...", "trash: ...", "uploads: ...", "jobs, trash and uploads of another tenant are not found from MCP", "a tenant token opens MCP over HTTP as that tenant".
- [x] 4. **Make auth non-optional off loopback.** Refuse to start on a non-loopback host without a token. Apply the Host/Origin check to `/api`, `/media`, `/mcp` and the WebSocket, not just `/mcp`. Stop accepting `?token=`: use an httpOnly cookie for the editor and short-lived signed URLs for `<video src>`.
  Done per request instead of refusing to start (a container always binds every interface): a call that is not from this machine (loopback / `REEL_LOCAL_PEERS` peer, loopback or allowed Host, no proxy headers) needs a token, and is refused when none is configured. Origin check always on for `/api`, `/media`, `/mcp` and the socket. `?token=` is never accepted; the editor signs in once (`POST /api/session` -> httpOnly SameSite=Strict signed cookie, expiring, dead when its token is removed); downloads for others use the signed links. Refused WebSocket upgrades are answered and closed. Tests: the whole "attack: who may call" and "attack: replayed and forged credentials" blocks; web `test/session.test.ts`.
- [x] 5. **Stop returning absolute server paths.** Drop or replace `dir`, `source`, `paths.*`, job `out`/`file`, `list_music.file`, trash `from`, `health.engine.root/python/mediaRoots`. Clients get ids and URLs only.
  Done by replacing, at the boundary (`util/vpath.ts`): every server path in a REST JSON answer, error, `/media/:id/*.json` document, event, MCP result and job log is named by its root (`media:/clip.mp4`, `uploads:/...`, `tenants:/...`); requests map the names back, so the editor keeps placing its own source in a plan. Health lost python / root / media roots; trash entries list kind + file name. Tests: "REST: projects, details, plans, jobs, assets, health, music, uploads, errors (owner and tenant)", "MCP results: ...", "a path the client was given comes back as the server's own", `pathmap.test.ts` "the plan is served with local paths, each named by its root".
- [x] 6. **Scope events.** Clients subscribe to the project ids they have open, and the bus filters by subscription (later also by tenant). Change events should carry the revision number, not the full plan, EDL and words.
  Done (`http/events.ts`): a connection gets only events its caller may see (tenant and project scope); the editor subscribes to the project it has open (`{type:"subscribe"}` / `?projects=`) and only those changes carry plan, edl and words - every other change comes with `rev` / `revs` and `plan: null`. Tests: "a tenant gets the events of its own projects only; documents only for the project it has open", "without a credential from elsewhere the socket does not open", "a page of another site cannot ... open ... the events socket".
- [x] 7. **Render fx-thumbs from a fixed bundled sample clip**, never from a user's cut. Generate them at build or deploy time, not "while the queue is idle" (in a multi-tenant system the queue is never idle).
  Done: the loops are always made from the engine's own drawn sample (`--sample synthetic`, bundled code, no footage); a client's project hint is ignored; loops an older server made from footage are deleted on the next run. Still generated in the background on the server (a build-time step can come with the worker image). Test: "whatever project a client names, the loops are made from the engine's own scene; loops made from footage are purged".
- [x] 8. **Pass the engine an allowlisted environment** instead of `...process.env` (`engine/engine.ts:184`, `http/preview.ts:39`), so `REEL_TOKEN` and future DB or S3 secrets never reach Python or ffmpeg.
  Done (`config.ts cleanEnv` / `engineEnv`): names and prefixes the engine needs, never a name that looks like a credential; every `spawn` in the server passes an explicit environment (Python, ffmpeg, ffprobe, Chromium); the engine's working dir stays the app folder. Tests: "the engine environment is an allowlist...", "a real child started with that environment sees no secret", "every process the server starts gets an explicit environment".

Also built in Phase 7 (from sections 1 and 3.4): quotas per tenant (`services/quotas.ts`: storage, upload size,
concurrent jobs, export minutes and scene builds per month; 413 / 429; tests "attack: quota bypass"), MCP sessions
capped per token and closed when idle (H7), generic 500 answers with a reference for tenants (M1), `/api/videos`,
`?doctor=1` and `?refresh=1` for the owner only (M1, C5).

---

## 1. Security and isolation findings (most severe first)

Severity assumes the multi-tenant target: an untrusted tenant, or an AI connected through MCP with a tenant's token. "Today" notes what applies to the current single-user, loopback-only setup.

### C1. Arbitrary file read: `/api/projects/:id/preview/file?path=`
- `server/src/http/preview.ts:226-240`: the request is allowed when `path` is inside `ref.dir` **or any media root** (`:231`), or when it equals or is inside any path listed in the plan (`:233-236`).
- `planPaths` (`:125-140`) turns **any** clip param string containing `/` or `\` into an allowed root via `path.resolve`. JSON param values are walked too. A clip with `{"x": "C:/"}` (or `/` on Linux) therefore makes every file on the disk servable. There is no extension filter, and the MIME map serves `.html`/`.js`/`.svg` with executable types from the app's own origin (`http/media.ts:9-62`, `:155`), so it is also a stored-XSS vector.
- Even without editing the plan, "inside any media root" means other tenants' projects, sources and finals, since all tenants would share the roots.
- Today: reachable by anything that can call `/api` (no token by default, see C5).
- Fix: allow only `realpath(abs)` inside `realpath(ref.dir)` or the shared read-only library. Drop the media-roots clause and `planPaths` as an authorisation source. Better still, have the client send the **ref** as stored in the plan (`assets/x.png`) and resolve it on the server with `resolveMediaRef`.

### C2. `add_asset`: server-file import and SSRF
- `server/src/services/assist.ts:497-502`: `path` = `fs.copyFile` of any server file under 500 MB whose name ends in an `ASSET_EXT` extension (`services/formats.ts:23`: video, image, audio, `.cube`, `.ttf`, `.otf`, `.srt`, `.vtt`). The copy is then downloadable from `/media/:id/assets/...`. The error text (`:499`) is also an existence oracle for any path.
- `:504-526`: `url` = `fetch(u, { redirect: 'follow' })` to any host, including `localhost`, RFC1918 and link-local metadata. The size check relies on `content-length` (`:516`), but `arrayBuffer()` (`:517`) buffers the whole body regardless, so a chunked response without a length can exhaust memory.
- Reachable from MCP `add_asset` (`mcp/server.ts:675-691`) and `POST /api/projects/:id/assets` (`http/routes.ts:530-542`).
- Fix: remove `path` entirely (UI uploads cover that case). Keep `url`, but resolve the DNS name first and reject private, loopback and link-local addresses (re-checking on every redirect, or using `redirect: 'manual'` with re-validation), allow https only, stream to disk with a hard byte cap and a time cap, and sniff the content type against the extension. In multi-tenant, route these fetches through an egress proxy.

### C3. Projects from arbitrary server paths
- `POST /api/projects {source}` (`http/routes.ts:276-291`) and MCP `open_project` (`mcp/server.ts:98-112`) → `studio.openProject` (`services/studio.ts:317-326`) → `projects.locate` (`services/projects.ts:296-322`). Any absolute path to a source-extension file or a `*.studio` directory is accepted.
- Effects:
  - the bytes are served at `/media/:id/@source` (`http/media.ts:124-127`), and the engine analyses the file;
  - `fs.mkdir(<stem>.studio)` runs in that foreign folder (`studio.ts:323`);
  - final renders and exports are written next to the source (`projects.ts:65-77`, `studio.ts:791, 863-866`);
  - the folder is remembered forever in `stateDir/projects.json` (`projects.ts:222-227`).
- `refFor` also trusts `analysis.json.video` as the source path (`projects.ts:248-251`). Any future way to write `analysis.json` (import of a project folder, for example) becomes another path injection.
- Fix: in multi-tenant, sources exist only as uploads stored inside the tenant's own storage. Delete the "open a server path" feature from MCP and REST, or keep it as a CLI-only admin path restricted to the media roots. Write finals and exports **inside** the project's storage, never "next to the user's file".

### C4. Plan media params are unrestricted server paths
- `checkPlan` keeps every unknown clip param untouched (`services/plan.ts:59-63`). `music.file` is any string (`:99-110`), and `audio` is any object.
- Only `edit_clips` (`applyEdits` → `fxcheck.checkMedia`, `services/fxcheck.ts:265-313`) checks media params. Even there, absolute paths pass when they exist (`:275`), and relative names are `path.join`ed onto the project dir without containment (`:276-280`), so `../../other-tenant/...` works. `set_plan`, `PUT /plan`, `add_clip`, `update_clip`, `PATCH /clips`, `set_settings` and `apply_template` skip `checkMedia` entirely.
- The engine trusts the strings: `studio/render.py:76-87` (`media_stills`: folders are listed with `os.listdir`, files read with `read_still`, videos decoded with ffmpeg) and `:90-111` (`resolve_refs`). LUT, font and music paths are read the same way. A `still` render followed by `GET /media/:id/renders/still_*.png` then returns another tenant's frames, or any image on the disk.
- Fix: `resolveMediaRef` at write time (in `checkPlan`, so every write path goes through it) **and** at engine time (defence in depth: the engine gets a per-job allowlist of roots via an argument or env, and refuses anything outside them). Store refs relative to the project.

### C5. Authentication, CORS/Origin, DNS rebinding, token handling
- The token is optional (`config.ts:80-81, 141`), and when it is unset every route is open (`http/app.ts:209-210`). It is one shared secret with no user identity and no scopes.
- `?token=` is accepted (`http/app.ts:176-179`), and the web client appends it to media URLs and the WebSocket (`web/src/api/http.ts:174-179`). With `REEL_LOG=1` Fastify logs `req.url`, so the token ends up in logs, as well as in browser history, proxy logs and `Referer`.
- The token lives in `localStorage` (`web/src/api/http.ts:15-22`), where any XSS can read it (see C1: the server serves `.html`/`.svg` from the same origin).
- No CORS plugin is registered, so cross-origin reads of JSON responses are blocked by the browser. However:
  - the WebSocket `/api/events` (`app.ts:223-242`) has **no Origin check**. With no token set, any site the user visits can open `ws://127.0.0.1:5178/api/events` and receive every plan, EDL and words event (cross-site WebSocket hijacking). This applies **today**.
  - the DNS-rebinding Host check exists only for `/mcp` (`mcp/http.ts:304-315`), so a rebinding page can drive `/api` and `/media`, including the file read in C1. This applies **today**.
  - simple cross-site GETs still trigger work: `GET /api/health?doctor=1` (`routes.ts:89-100`) and `GET /api/catalog?refresh=1` (`:101-113`) spawn the engine.
- Static editor files are public by design (`app.ts:208`). That is fine.
- Fix (now): require a token whenever host is not loopback. Check Host and Origin on all of `/api`, `/media`, `/mcp` and the WebSocket. Replace `?token=` with a cookie for the editor and signed, expiring media URLs. Before customers: real sessions (see 3.2).

### C6. Events: global fan-out of full documents
- The WebSocket subscribes to the whole bus (`app.ts:227-228`). The hello message lists all active jobs.
- Project events carry `plan`, `edl`, `words` and `versions` (`services/projects.ts:519-542`), and job events carry every job (`services/jobs.ts:529-535`). The MCP progress listener uses the same bus (`jobs.ts:417-433`).
- Fix: per-connection subscriptions (`{type:'subscribe', projects:[...]}`) checked against the principal. Send revisions, not documents (the client refetches). In multi-tenant, use a pub/sub channel per project (Redis or Postgres `LISTEN`) so several API nodes can serve sockets.

### H1. Jobs are global and leak paths and logs
- `GET /api/jobs` (`routes.ts:766-777`), `GET /api/jobs/:jobId` with `wait` up to 600 s (`:778-798`), and `DELETE`/`POST cancel` (`:799-820`) → `jobs.list` (`services/jobs.ts:339-344`) and `studio.cancelJob` (`services/studio.ts:940-943`). There is no owner check.
- Job results contain absolute paths (`studio.ts:369, 384, 771, 801, 830, 874`), and job logs hold engine stderr (full paths, Python tracebacks), exposed via `publicJob` (`jobs.ts:557-559`) and MCP `job_status` (`mcp/server.ts:731-746`).
- Job ids are random (`util/ids.ts:311-313`, 48 bits), but `GET /api/jobs` lists them all anyway.
- Fix: `JobInfo.tenant/user/project`, filter everywhere, return 404 (not 403) for other tenants' jobs, and redact paths from results and logs before they leave the server.

### H2. Trash, history and versions scoping
- `list_trash` / `GET /api/trash` read every manifest in `stateDir/trash` (`services/trash.ts:250-258`), and manifests store absolute `from` paths (`:226`). `restore_project` accepts any trash id or project id (`services/studio.ts:292-300`). `DELETE /api/trash/:id` purges for good (`trash.ts:303-311`).
- History, versions and undo/redo are scoped only through `projects.resolve(id)`. They become safe once `resolve` checks ownership.
- History is never pruned (`services/history.ts:97-100`). In multi-tenant this is a storage-quota item, and also a GDPR item (deleted content lives on in revisions and trash).
- Fix: trash per tenant (DB rows plus an object-storage prefix), with restore and purge checked against the principal.

### H3. Destructive actions reachable from MCP
- `delete_project` with `delete_source`/`delete_finals` (`mcp/server.ts:114-131`, `services/trash.ts:150-154, 157-181`), `restore_project`, and `delete_version` (removes plan versions; finals are kept). Together with the REST `DELETE /api/trash/:id`, a caller with project rights can permanently delete the original upload.
- Fix: see section 2. Original sources are immutable from MCP. Project deletion is UI-only.

### H4. fx-thumbs render from a user's cut, global cache
- `sampleVideo` picks the hinted project's or the most recent project's `cut.mp4` (`services/studio.ts:129-134`). The hint is set by any client through `POST /api/fx-thumbs/want {project}` (`services/fxthumbs.ts:176-178`). The loops are stored in one global folder and served to everyone (`/api/fx-thumbs/file/...`, `routes.ts:153-163`), and `sample` (`:236`) reveals the path.
- The generator only runs "while no user job is queued anywhere" (`fxthumbs.ts:125-128`), which in multi-tenant means never.
- Fix: a fixed licensed sample clip shipped with the app, loops generated at build or deploy time and served from the CDN.

### H5. Upload limits and quotas
- `uploadMax` defaults to 20 GB per file (`config.ts:146`). There is no per-user or tenant byte quota, no limit on concurrent or open uploads, and partial files live in one shared `<uploadRoot>/.partial` (`services/uploads.ts:131-141`), so the disk can be filled with declared-but-never-finished uploads within the 24 h TTL.
- The type check is by extension only (`uploads.ts:162-176`). The file is never sniffed before ffmpeg and the engine parse it.
- Upload ids are random 96-bit and work as bearer capabilities (`:184`). There is no owner check on `PATCH`/`DELETE` (fine for now; add an owner check later).
- The JSON body limit is 50 MB for everything (`http/app.ts:188`), including base64 `add_asset` and huge `set_words` / `set_plan` documents.
- Fix: per-tenant quotas checked at `create` (bytes reserved), a cap on open uploads per user, a per-route body limit (for example 1 MB for plan/EDL/words, 15 MB for base64 assets), and magic-byte sniffing plus an `ffprobe` gate (inside the sandbox) before accepting a source.

### H6. ffmpeg and engine on untrusted media; resource bounds
- Media from uploads goes straight into ffmpeg and ffprobe in the server process (`services/thumbs.ts:29-37, 82-105`, `services/waveform.ts:20-57`, `services/export.ts:210-263`) and into the engine. ffmpeg demuxers have a long CVE history, and a file renamed to `.mp4` or `.avi` that is really a playlist or container with external references has historically been used for local file read or SSRF. Today there is no `-protocol_whitelist`.
- Arguments are always built as arrays with `spawn` and no shell, so I found **no shell injection**. Positional paths are always absolute, so a leading `-` cannot turn a path into an option. Filter strings use only typed numbers and enums (`export.ts:132-156`, REST schema `http/schemas.ts:137-152`, MCP zod schema).
- They are unbounded, though: `width`, `height` and `short_side` are any integer (`schemas.ts:140-142`), and EDL `fps` is any positive number (`services/projects.ts:167`). An export at 100000x100000 or a cut at fps=1000 is a CPU and memory DoS. `grab_frame` and `still` widths are bounded (good).
- Fix: run ffmpeg, ffprobe and the engine only in sandboxed workers (no network, read-only rootfs, cgroup CPU/mem/time limits, per-job scratch dir). Add `-protocol_whitelist file,pipe` to every ffmpeg/ffprobe call, clamp dimensions (for example to 4096) and fps (to 60), and cap job wall time.

### H7. MCP HTTP sessions are unbounded and unauthenticated per user
- `mcp/http.ts:322-344`: every `initialize` creates a full MCP server bound to the whole `Studio`. Sessions are kept in a map with no limit, no idle expiry and no identity.
- Fix: bind each session to the principal derived from its bearer token (see section 2), cap sessions per token, and expire idle ones.

### M1. Information disclosure in normal responses
- `GET /api/health` returns the Python path, repo root and media roots (`services/studio.ts:153-168`). It is open when no token is set.
- Project summaries and details return `source`, `dir` and `paths` (`services/projects.ts:349-352, 474-489`). `GET /api/videos` lists every video in every media root (`http/routes.ts:180-190, 933-956`). `list_music` returns absolute paths (`services/studio.ts:611`).
- 500 errors return the raw `err.message` (`http/app.ts:204-205`).
- Fix: strip these fields, remove `/api/videos` in multi-tenant, return a generic 500 with a request id, and keep details in logs.

### M2. Symlinks and junctions
- `isInside` is purely lexical (`util/fsx.ts:270-275`), and `sendFile` and the engine follow links. Tenants cannot create links today (uploads write regular files only), but any future import (zip, project folder, Drive sync) would let a junction inside a project escape. `sizeOf` (`services/trash.ts:50-57`) recurses with `stat`, so a link loop would hang it.
- Fix: realpath-based containment in `resolveMediaRef` and `resolveMediaPath`, `lstat` in walkers, and never extracting archives without rejecting links.

### M3. Request-path DoS amplifiers
- An unknown project id triggers a full disk rescan (throttled to one per 500 ms) (`services/projects.ts:284-293`).
- Long polls hold connections for up to 600 s (`routes.ts:786-797`, MCP `job_status` and `wait`).
- A synchronous `still` waits for an engine run (`routes.ts:741-745`).
- `fx-thumbs/want` accepts up to 2000 keys (`routes.ts:148`).
- Fix: rate limits per token/IP (`@fastify/rate-limit`), DB lookups instead of scans, and a concurrency cap on open waits.

### L1. Other notes
- `vendor/fx.py:2491` `exec`s `fx_private.py` if it exists next to it. That is fine while the repo dir is not writable by the app user. Make sure it never is in production (read-only image).
- No `eval`/`exec` on user input, `shell=True`, `pickle` of user data or `yaml.load` was found in the engine. `np.load` reads only engine-written `.npz` tracking caches (`studio/track.py:192, 287`, `studio/preview_assets.py:78`); keep `allow_pickle` off (it defaults to off).
- `innerHTML` with plan data exists only in the dev parity pages (`web/src/preview/parity/allfx.ts:98`, `parity.ts:220-223`). Do not ship those routes in production builds.
- Model licences: `rvm_mobilenetv3.onnx` is GPL-3.0 (`models.json`). Hosting without distribution is generally fine, but get a legal check before selling self-hosted or on-prem builds.
- Project ids are `slug + sha1(path)[:8]` (`util/ids.ts:294-305`). They are not secrets and not stable across storage moves. Use random UUIDs in the DB.

---

## 2. MCP boundary

### 2.1 Policy (the rule every tool must satisfy)

> An MCP call may only change **the edit of a project the caller's token is allowed to edit**: effects, clips and their params, the cut/EDL, audio/music settings, captions/words, versions, assets added to that project, and renders/exports of that project. It must never modify or delete an original source file, touch another user's project, the app, accounts or access, settings outside the project, or arbitrary server files. It must never receive or send a server filesystem path.

Concretely:

1. **Tokens**: an MCP token is `{id, tenant, user, scopes[], projects: '*' | [ids], expires, created_by}`. It is stored hashed (SHA-256 of a 32-byte random secret, shown once) and revocable from the UI. Scopes: `project:read`, `project:edit`, `project:render` (costs render minutes), `assets:write`. There is no `admin` scope for MCP at all.
2. **The principal comes from the token, never from tool arguments.** `createMcpServer(studio, principal)`. Every tool resolves its project through `projects.resolve(id, principal)` (ownership + project allowlist + scope).
3. **The allowlist is enforced server-side.** Tools outside the token's scopes are not registered for that session, so they cannot be called even if the client knows the name.
4. **Refs, not paths**: inputs accept `@t`, `assets/<name>`, `library:<id>`. Outputs return ids and signed URLs. A path-shaped string (`/`, `\`, a drive letter, `..`) in any media param is a validation error.
5. **Whole-document writes (`set_plan`, `set_edl`, `set_words`) go through the same validator as `edit_clips`** (catalog params, ranges, `resolveMediaRef`, size caps). They are rejected if invalid, not saved with warnings.
6. **Quotas and rate limits apply per token and per tenant** (calls/min, concurrent jobs, render minutes). Tool calls are audit-logged (token id, tool, project, rev, result) and the `origin` shown in history is `mcp:<token name>`.

### 2.2 Per-tool spec

Legend: **Keep** = allowed as is once ownership is checked. **Restrict** = keep with the stated changes. **Remove** = not available over MCP (UI-only, or deleted).

| Tool | Class today | Decision | Exactly how |
|---|---|---|---|
| `list_projects` | server-wide | Restrict | Only the projects of the token (tenant ∩ allowlist). No `dir`/`source` paths. Same for resources `project://{id}/plan` and `/transcript` (`mcp/server.ts:836-865`), whose `list` currently enumerates everything. |
| `open_project` | reads outside project, writes beside arbitrary files | **Remove** | Projects are created by uploading in the UI (or `POST /api/uploads` with a user session). Optionally offer `open_upload {upload_id}`, which only accepts a completed upload owned by the same user. |
| `delete_project` | destructive | **Remove** (UI-only) | Deleting a project, and above all `delete_source` (the original upload) and `delete_finals`, is a user action with confirmation in the UI. |
| `list_trash` | server-wide | **Remove** | UI-only, tenant-scoped. |
| `restore_project` | server-wide | **Remove** | UI-only. |
| `retry_project` | project | Restrict | Own project only. Counts against the analysis quota, and is refused while one is already queued. |
| `get_project` | project (leaks paths) | Restrict | Strip `source`, `dir`, `paths`, `versions[].final` paths. Media as signed URLs. |
| `get_plan` | project | Keep | Media refs stay relative. |
| `set_plan` | project, weakly validated | Restrict | Run the full `edit_clips` validator (catalog params, `checkMedia` via `resolveMediaRef`, time ranges). Cap at 1000 clips and 1 MB. No `force` from MCP. |
| `edit_clips`, `add_clip`, `update_clip`, `move_clip`, `remove_clip`, `swap_effect`, `apply_preset`, `apply_template` | project | Keep (+ref check) | Over MCP these already go through `applyEdits` (`one()`, `mcp/server.ts:226-230`). Changes: `checkMedia` must use `resolveMediaRef` (no absolute paths, no `..`), and `force` must never turn a media-ref error into a warning. The REST equivalents `POST/PATCH /api/projects/:id/clips` call `studio.addClip`/`updateClip` directly (`services/studio.ts:398-447`) and skip validation: route them through `applyEdits` too. |
| `get_clip`, `check_edit` | project read | Keep | |
| `set_settings` | project, any path in `music.file`, any `audio` keys | Restrict | `music.file` must be `library:<id>` or `assets/<name>` of this project. `audio` is validated against a schema of known keys and ranges. Unknown top-level keys are rejected. |
| `list_effects`, `describe_effect`, `list_presets`, `get_guide`, `list_templates` | global catalog, read-only | Keep | Harmless shared data. |
| `list_music` | global library, returns absolute paths | Restrict | Return `library:<id>`, name, bpm, score and a preview URL. No paths. |
| `get_transcript`, `find_phrase`, `get_timeline` | project read | Keep | |
| `set_words` | project, whole document | Restrict | Same validator as the UI: `0 <= s <= e <= duration`, max 50k words, max 200 chars per word, 2 MB. |
| `set_edl` | project, whole document, starts a cut job | Restrict | Validate segments within `[0, source duration]` (today only `start>=0`, `end>start`), max 2000 segments, `fps` in {24, 25, 30, 50, 60} or at most 60. Requires `project:render` (it spends compute) and counts against the concurrency quota. |
| `grab_frame`, `still` | project render (small) | Keep | Stills come from the stills lane with a per-tenant rate limit. Images are returned inline; drop `file` (absolute path) from the text part (`mcp/server.ts:643-645`). |
| `preview`, `render` | project render | Restrict | `project:render` scope; render minutes metered; the output stays inside the project's storage. |
| `export` | project render | Restrict | Same, plus clamps: width/height at most 4096, fps at most 60, presets preferred. The destination is always the project's `exports/` (never a caller-supplied path, as today). |
| `add_asset` | **server file read + SSRF** | Restrict | Remove `path`. `data` up to 15 MB. `url` only via the SSRF-guarded fetcher (public IPs, https, at most 200 MB streamed, content sniffed). Requires `assets:write`. Counts against storage quota. |
| `list_assets` | project | Restrict | Return `assets/<name>` refs and signed URLs, no absolute `path`. |
| `job_status` | server-wide | Restrict | Only jobs of the token's projects. Redact paths in result and log. Cap `wait` at about 60 s; clients poll or use progress notifications. |
| `cancel_job` | server-wide | Restrict | Only jobs of the token's projects (owner check in `studio.cancelJob`). |
| `list_versions`, `create_version`, `activate_version`, `rename_version` | project | Keep | Strip `final` paths. Cap versions per project (for example 50). |
| `delete_version` | project, destructive but recoverable through history | Keep | It removes a plan version only, and finals are kept (`services/projects.ts:781-829`). Keep it, record a history entry, and never delete finals. |
| `history`, `revert`, `undo`, `redo` | project | Keep | They may trigger a re-cut job (`studio.ts:718-722`), which counts against quota. |
| prompt `edit_video` | none | Keep | |

**Not exposed over MCP, and must stay that way:** health and doctor, catalog refresh, fx-thumbs, fonts, uploads, trash purge, `/api/videos`, server settings, users, tokens and billing. Token and account management live only in the authenticated UI. An MCP token can never create or modify tokens.

**REST must apply the same rules.** The MCP tools are thin wrappers over the same `Studio` methods, so putting the checks in `Studio`/`ProjectStore` (not in `mcp/server.ts`) protects REST, MCP and the CLI at once. REST-only server-wide routes need the same treatment: `GET /api/videos`, `GET /api/jobs`, `GET /api/trash`, `POST /api/fx-thumbs/want`, `GET /api/catalog?refresh=1`, `GET /api/health?doctor=1`.

---

## 3. Multi-tenant architecture roadmap

### 3.1 Data model (Postgres)

- `tenants(id, name, plan, created_at, storage_quota_bytes, render_minutes_quota, ...)`
- `users(id, email, name, auth_provider, ...)`; `memberships(tenant_id, user_id, role: owner|admin|editor|viewer)`
- `projects(id uuid, tenant_id, created_by, name, source_object, source_sha256, duration, width, height, state, active_version, plan_rev, created_at, updated_at, deleted_at)`. Project sharing goes through `project_members(project_id, user_id, role)` if needed.
- `versions(project_id, vid, name, plan_object_or_jsonb, final_object, thumb_object, ...)`
- `revisions(project_id, rev, version, summary, source/origin, actor, hash, plan jsonb (or compressed), files snapshot refs, created_at)`. This replaces `history/index.json`, so no file has to be rewritten on every save.
- `assets(id, project_id, name, kind, object_key, bytes, sha256)`
- `jobs(id, tenant_id, project_id, user_id, kind, state, priority, attempts, lease_until, worker_id, progress jsonb, result jsonb, error, created/started/finished, cpu_seconds, gpu_seconds)`
- `uploads(id, tenant_id, user_id, purpose, declared_size, received, object_key, state, expires_at)`
- `api_tokens(id, tenant_id, user_id, name, hash, scopes[], project_ids[], expires_at, last_used_at, revoked_at)`
- `usage_events(tenant_id, kind: render_seconds|storage_bytes|upload_bytes|mcp_calls, qty, job_id, at)`, consumed by billing.
- `audit_log(tenant_id, actor, via: ui|mcp|api|cli, action, target, at, ip)`

The plan stays JSON (jsonb, or an object per revision). The validators in `services/plan.ts` and `fxcheck.ts` stay as they are.

### 3.2 Auth

- Editor: OAuth (Google, plus email magic link), a server session in an httpOnly, Secure, SameSite=Lax cookie, and CSRF protection for state-changing requests (double-submit or Origin check). This replaces `localStorage` tokens.
- API and MCP: bearer tokens from section 2.1. MCP over HTTP should support the MCP authorization spec (OAuth 2.1 with PKCE), so MCP clients can connect without pasting secrets. Static tokens remain for CLI and agents.
- Media: short-lived signed URLs (HMAC of tenant, object, expiry), so `<video>` needs neither cookies nor query tokens. Serve them from a separate origin (`media.<domain>`) so a user file can never script the app.

### 3.3 Storage

- Today the source of truth is "folders on disk next to the user's videos". The target is object storage (S3, R2 or GCS) under `tenants/<tid>/projects/<pid>/{source,cut,renders,versions,assets,exports,cache}/`, with metadata in Postgres.
- Workers download inputs to local NVMe scratch, keep a per-source cache keyed by `sha256` (tracking, analysis, proxies), and upload outputs.
- Uploads go directly to storage with presigned multipart URLs, so the API server is no longer in the data path. Keep the current resumable protocol as a fallback for self-hosted installs.
- Abstract this now with a small `Storage` interface (`get`, `put`, `list`, `signedUrl`, `delete`) and implement `LocalStorage` first. The single-user install keeps working, and the hosted version swaps the implementation.

### 3.4 Quotas and rate limits

- Per tenant: storage bytes (sources, renders, history, trash), max upload size, render minutes per month, concurrent jobs (for example 1 render + 2 stills on the starter plan), max project duration, and number of tokens.
- Per token or user: API calls per minute, MCP calls per minute, stills per minute, uploads in flight.
- Enforce at submit time (reserve, then commit on completion) and report remaining quota in responses so the AI can plan around it.

### 3.5 Job system

Today: an in-process `JobQueue` (`services/jobs.ts`) with global lanes (`:296-304`, one render at a time for the whole server), state only in memory (lost on restart, hence "incomplete" projects), and one or two fresh Python processes per job.

Target:
- **A durable queue** (Postgres `SELECT ... FOR UPDATE SKIP LOCKED`, or Redis/BullMQ) in which the API only enqueues.
- **A worker pool** of separate processes or containers, with classes such as `cpu-render`, `gpu-matting/whisper` and `interactive-still`.
- **Priorities**: interactive stills and preview frames first, then previews, then renders and exports, then analysis, then background work (thumbs, proxies).
- **Fairness**: per-tenant concurrency caps, round-robin between tenants within a priority, and per-plan weights.
- **Cancellation**: the job row goes to `cancel_requested`. The worker gets it via heartbeat or LISTEN and kills the process group (the existing `killTree` logic moves into the worker).
- **Crash recovery**: leases with heartbeat. An expired lease means retry with a bounded number of attempts. Steps must be idempotent: outputs go to a temp key and are renamed on success, as the code already does for files.
- **Coalescing rules** (preview supersedes preview, cut cancels stills, and so on) move into the enqueue transaction, keyed by `project_id`.
- **Persistent engine workers** are the biggest performance win: a long-lived Python worker that has already imported `studio.render`/`fx` and loaded ONNX and whisper models receives jobs over a pipe or socket, instead of `python -m studio` → `subprocess.call(python -m studio.<cmd>)` (`studio/__main__.py:62`) per job. Measured cost avoided per job: about 1 s (dispatcher) + 3.5-5.7 s (imports) + model load (see 4.3).
- **Progress**: the worker writes `jobs.progress` (throttled, as `BROADCAST_MS` does today) and publishes on the project channel.

### 3.6 Media pipeline at scale

- At upload: probe in the sandbox, then make a browser proxy (H.264 720p/1080p, short GOP for scrubbing) plus a poster, frame strip and waveform **once**. Today these are made lazily on request (`services/thumbs.ts`, `services/waveform.ts`, `http/routes.ts:836-850`).
- Serve all media, loops, fonts and matte atlases from the CDN with signed URLs and immutable content-hashed keys (the `?v=mtime` pattern becomes content hashes).
- Previews: serve the live-preview assets (meta, matte atlases) from the cache prefix and generate them in the worker after analysis, not on request (`http/preview.ts:170-224` spawns Python per request today).
- Long renders: split by segment across workers and concat (the cut is already CFR with a timeline), so one 30-minute export does not hold a single worker.

### 3.7 What must move off the request path

- **Project listing** (disk walk + about 15 stats per project) becomes a single DB query.
- Thumbnails, frame strips and waveforms move to upload or after-cut jobs.
- `still` (synchronous) becomes always async with a push notification. The editor already supports `async: true`.
- Preview meta and matte generation move to worker jobs.
- `add_asset url` downloads become an async fetch job.
- Catalog and doctor `refresh` become admin-only and run at deploy time.
- The file watcher (`services/watcher.ts`) and the 30 s rescan exist only because files on disk are the source of truth. Drop both in hosted mode.

### 3.8 Observability

- Structured logs (pino, which Fastify already uses) with request ids, tenant and user ids, and **redaction** of `authorization`, `cookie`, `token` and signed-URL params.
- Metrics: request latency per route, queue depth and wait time per class and tenant, job run time per stage (the engine already emits stage and progress events), worker utilisation, CPU and GPU seconds per job, storage per tenant, and error rates.
- Traces (OpenTelemetry) from API to queue to worker, and error tracking (Sentry). Engine stderr goes to job logs that only operators see.

### 3.9 Billing hooks

- Emit `usage_events` from the worker on job completion (render seconds by class, output minutes), from storage accounting (daily byte totals) and from MCP calls.
- Use a Stripe metered subscription, with plan limits checked against `tenants` quotas at submit time. Return HTTP 402 with a clear message when over quota (the AI client can relay it).

### 3.10 Ordering

**Now** (single-user still; cheap; see the list in section 0): items 1-8 there. Add one more: a `Storage` interface and random project UUIDs for new projects (keep path-hash ids readable for old folders).

**Before the first external customer**
1. Postgres schema (3.1); projects, jobs, versions, revisions and trash moved from files and memory into the DB.
2. Auth: OAuth sessions, roles, hashed scoped MCP/API tokens, token UI, MCP OAuth.
3. The MCP spec in section 2 fully enforced in `Studio`; audit log.
4. Object storage with presigned uploads, signed media URLs and a separate media origin.
5. Durable queue with separate sandboxed workers (no network, cgroups, `-protocol_whitelist`, read-only image), per-tenant concurrency caps, priorities, leases and cancellation.
6. Quotas and rate limits; usage metering events.
7. Upload pipeline: sniff + probe, proxy, poster, strip and waveform made at upload time.
8. Observability (logs with redaction, metrics, error tracking), backups, and deletion/retention (purge source, derived files, revisions and trash on account deletion).
9. A pen-test pass over sections 1 and 2 (try every tool with another tenant's ids).

**Later**
- Persistent warm engine workers with models loaded, GPU pool, batched whisper, autoscaling on queue depth.
- Segment-parallel renders, per-source caches shared across versions (dedupe by sha256).
- Per-project sharing and comments, SSO/SAML, per-tenant encryption keys, data residency.
- Self-hosted "single tenant" build that uses `LocalStorage` and the in-process queue (keep that code path alive behind the same interfaces).

---

## 4. Performance findings relevant to scale

### 4.1 Project listing is a full disk walk per request (measured)
- `GET /api/projects` → `studio.listProjects` (`services/studio.ts:204-221`) → `projects.list()` → `scan()` (`services/projects.ts:257-281`, walks every media root to depth 4) → `summary()` per project (`:339-360`: timeline and analysis JSON reads plus 6 stats) → `versionsView()` (`:631-655`: versions.json, final, thumb and cut stats per version) → plus `status.json` per project (`studio.ts:209`). Everything is recomputed on every call. The same path backs MCP `list_projects`, the resources list, and `fxThumbs.sampleVideo` (`studio.ts:131`).
- Synthetic benchmark (300 projects in 10 folders, minimal files, run through the real `Studio`): `scan` 274-378 ms, **`listProjects` cold 9.1-9.6 s, warm 1.9-2.6 s**. It grows linearly with projects, and at multi-tenant scale with all tenants' projects.
- `resolve()` of an unknown id triggers a rescan (`projects.ts:287-290`).
- Fix now: keep an in-memory index updated on create, delete and restore, and fed by the watcher, with `list` reading from it. Later: one DB query.

### 4.2 Save path write amplification (measured)
- One plan save (`savePlan` → `commitPlan`, `services/projects.ts:588-615`) does:
  - `checkPlanBase` → `catchUp` (reads and parses plan.json, checks it, hashes it);
  - `readRawPlan` + `checkPlan` of the previous plan;
  - `ensureVersions` (reads versions.json);
  - writes `plan.json`, `versions/<v>.json`, `versions.json`, `history/NNNNNN.json` and `history/index.json`. That is **5 atomic writes, each with `fsync` + rename** (`util/fsx.ts:204-221`);
  - then `emit` → `revs()`, which reads and sha1-hashes the whole `words_out.json` and `edl.json` (`projects.ts:545-547`), plus `versionsView` (more stats).
- `history/index.json` holds every revision ever and is rewritten in full on each save (`services/history.ts:139-141`). Revisions are never pruned (`:97-100`), so it grows without bound.
- Measured with the real `Studio` on this (busy) machine: **0.4-0.6 s per save with 1 clip, 1.1 s with 100 clips, 1.6 s with 400 clips**. Each save broadcasts the full plan (about 31 KB at 400 clips) to every socket.
- One `writeFileAtomic` (fsync + rename) alone measured **26 ms**, so the 5 writes are at least about 130 ms of pure disk sync per save, before any parsing, hashing or stats.
- After about 560 saves, `history/index.json` was 114 KB (562 files in `history/`) and is rewritten in full on every save. A save at that point measured 348 ms. Load on the machine dropped during the run, so this number cannot be compared directly with the ones above. The trend that matters is that the rewrite grows linearly with the number of revisions.
- `getProject` (the editor's open call): 62 ms on a small project.
- The editor saves on every drag, so this sits directly on interaction latency.
- Fix now: cache the parsed current plan and revs per project in memory (invalidated by the watcher). Compute revs from the content just written, not by rereading files. Write versions.json only when it changes. Store the revision index as an append-only JSONL. Later: DB rows, one transaction per save.

### 4.3 Python start-up per job (measured)
- `Engine.run` spawns `python -m studio <cmd>` (`server/src/engine/engine.ts:182`), which **spawns a second interpreter** `python -m studio.<cmd>` (`studio/__main__.py:62`).
- Measured on this machine:

  | Step | Time |
  |---|---|
  | bare interpreter | 0.4-0.9 s |
  | dispatcher (`python -m studio --help`) | 0.7-1.0 s |
  | `python -m studio.render --help` (imports only) | 3.6-5.7 s |
  | `import onnxruntime` | 4.4 s |
  | `import faster_whisper` | 5.6 s |
  | `numpy + cv2 + PIL` | 2.1 s |

  This happens before any model load, tracking-cache read or frame decode.
- It is paid by every job: every `still` (the editor's player frame and every MCP `still`), every preview, cut, export and catalog request, and every `preview_assets` call (`http/preview.ts:34-61`: meta per look, matte per uncached chunk, fonts).
- Fix: persistent workers (3.5). The cheap step now is to call `python -m studio.<cmd>` directly from the server, skipping the dispatcher hop. The dispatcher exists for pickling worker pools, and calling the submodule directly keeps that working.

### 4.4 Global single-slot lanes and an in-memory queue
- `LANES` (`services/jobs.ts:296-304`): one analyze, one cut, one preview and one render/export **for the whole server**, and two stills. With many users, a single 30-minute export blocks every other tenant's renders. `canStart` and `pump` (`:446-467`) are O(jobs²) per event (fine at about 300 jobs, but jobs from all tenants share one list).
- State is in memory only, so a restart loses queued jobs and in-flight analyses (hence the "incomplete" state at `studio.ts:214`).
- Fix: section 3.5.

### 4.5 Per-project file watchers and periodic rescans
- One chokidar watcher per known project (`services/watcher.ts:44-76`) plus a full `scan()` every 30 s (`:33-35`). Thousands of projects means thousands of OS watch handles and a disk walk every 30 s. In hosted mode the DB is the source of truth, so drop the watcher (keep it for self-hosted and file-editing workflows).

### 4.6 Work done on GET requests
- `@thumb`, `@sheet` (ffmpeg, global limit of 2, `services/thumbs.ts:111-153`), waveform (ffmpeg decode of the whole cut on first request, `services/waveform.ts:63-82`), preview meta and matte (Python per request, `http/preview.ts:170-224`), fonts (Python on first use). A dashboard of 50 cards fires 50 sheet requests that queue behind 2 ffmpeg slots shared by all users. Move all of this to after-upload or after-cut jobs (3.6).

### 4.7 Smaller items
- Synchronous `existsSync`/`statSync` per media item in validation (`services/fxcheck.ts:275-308`) block the event loop on slow or network disks. Use async calls, or resolve through the asset index.
- `add_asset url` buffers up to 500 MB in memory (`services/assist.ts:517`). Base64 assets up to the 50 MB body limit are decoded in memory (`:493`).
- Job results and logs are kept for 300 finished jobs globally (`jobs.ts:321`). That is fine, but it moves to the DB.
- Media is streamed by Node (`http/media.ts:140-181`). That works locally, but hosted media should come from the CDN or object storage, with Node out of the byte path.
- `listMusic` walks the library and runs the engine when it changes (`services/studio.ts:557-630`). The library is global, so precompute it at deploy time.
- History words snapshots store full copies on every words edit (`services/history.ts:199-210`). A 30-minute video is about 5000 words (about 200 KB) per snapshot. Compress them or store deltas when this moves to the DB.

### 4.8 Measurement method (reproducible)
- Python: the venv interpreter with `PYTHONDONTWRITEBYTECODE=1`, run from `%TEMP%` (no writes into the repo), timing `subprocess.run` of `-c "import ..."` and `-m studio[.render] --help`. Scripts: `%TEMP%\rs_audit\py_t.py`, `py_t2.py`.
- Node: `%TEMP%\rs_audit\bench\bench.mts`, run with the repo's `tsx`. It imports `server/src` directly and builds a `Studio` on synthetic projects in `%TEMP%\rs_audit\bench\data` (catalog injected, so no engine is spawned). No server was started and no port was opened.
- The machine was shared with other agents during the runs (the bare interpreter varied from 0.4 to 2.4 s), so treat the times as order-of-magnitude.

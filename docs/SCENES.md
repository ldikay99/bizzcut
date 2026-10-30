# Scenes - code-animated clips (internal guide and plans)

Scenes are support takes, motion graphics and class screens made from HTML + GSAP, rendered frame by frame to a
video clip that is placed over a stretch of a project. This file is the **internal** guide: it is never served by the
server (the image is built without `docs/`), and its content is not sent over MCP or REST. Clients get only the short
public guide (`get_scene_guide`, `server/src/services/sceneGuide.ts`) and the results of the scene tools.

Contents: 1 how it works today, 2 the contract, 3 the kit and templates (authoring), 4 IP protection, 5 the idea
vault, 6 the server-side renderer (planned: the main path), 7 measured numbers, 8 the scene lint.

## 1. How it works today

The server renders no video. Its only browser is the scene lint's (section 8): a headless Chromium that lays out and
photographs a built scene to judge it, and returns results only. A connected AI (or a person) does:

1. `scene_brief {id, start, end}` - the facts of the stretch (server-side logic, results only): exact duration at the
   project's fps, the frame size, the words with **local** times, the project's caption chunks / style / band, a
   palette from the footage, `@t` frame refs.
2. `list_scene_templates` - names, purpose, when to use, duration range, beats, parameter schema. No source.
3. `build_scene {id, template, start, end, params, request?}` - the server assembles **one** self-contained HTML for
   that request and stores it in `<project>.studio/scenes/<name>.html`; the client gets a 15-minute download url
   (or the html inline), plus `lint`: the layout check of that file (section 8).
4. It fixes what the lint reports (params, palette, beats) and builds again; `lint_scene` adds contrast at the beats.
5. The client renders it on its machine with `tools/scene-render/render.mjs` (its own Chrome), reviews stills, then
   `import_asset` + `place_media` (docs/AI.md "Scenes" has the worked example).

Product direction: end users never see scene HTML. Today's client-side render is the bridge for connected AIs; the
platform's own path is the server-side renderer of section 6.

## 2. Contract (what every scene satisfies)

- Root `[data-composition-id]` with `data-width`, `data-height` (px, even, at most 4K), `data-duration` (s),
  `data-fps`; a **paused** GSAP timeline in `window.__timelines[<id>]`, time 0 = first frame.
- Children with `data-start` / `data-duration` are visible only inside their window.
- The renderer seeks `t = frame / fps + 0.1 ms` (GSAP does not apply the `set()` of the exact instant it is parked
  on), pauses CSS / Web Animations at `t` too, screenshots at exactly width x height, encodes.
- The page loads nothing outside its own folder (the CLI refuses and fails the render: exit code 4).
- Built scenes carry `data-reel-watermark`, `data-reel-project`, a `<meta name="reel-scene">`, a licence comment and
  `<meta name="reel-licence">` ("licensed for use in project <id> only").
- A second, lower-priority page contract exists for the CLI: `canvas#out`, global `DUR`, `window.renderAt(t)`,
  optional `window.ready` promise.

Encoding (CLI): H.264 High, level 4.0 up to 8192 macroblocks (1080x1920, 1920x1080), 5.1 above (4K), yuv420p,
BT.709 primaries / transfer / matrix tagged with `setparams` (Chrome's JPEG / PNG carry none and some players hang
on "unknown"), limited range, GOP 60, CRF 16, `+faststart`; checked with ffprobe after the join (codec, profile,
level, pixel format, colour tags, exact frame count: exit code 3 when it fails). `--alfa` adds a PNG-in-MOV RGBA
layer (MLT reads its alpha; ProRes 4444 alpha is read as black there). The engine cannot layer alpha video yet
(`studio/media_clip.py` decodes rgb24): follow-up.

## 3. Kit and templates (authoring guide)

Layout (server-side sources, read by `services/scenes.ts`, never served):

```
scenes/kit/runtime.js     SceneKit: template(spec, build), boot(cfg), background, drawn icons, captions, drawLine
scenes/kit/base.css       glass cards, chips, chat bubbles, phone, caption line; palette and fonts as CSS variables
scenes/kit/gsap.min.js    GSAP 3.14 (its licence header kept in every built scene)
scenes/templates/<name>/template.json   metadata + param schema (+ beats)
scenes/templates/<name>/scene.js        ONE arrow function: ({root, tl, el, icon, drawLine, rgba, esc, P, C, A, T, dur, W, H, gsap, $}) => {...}
scenes/templates/<name>/style.css       its own styles (palette variables only, no fixed brand colours)
```

`build_scene` wraps runtime + `SceneKit.template(spec, <scene.js>)` + `SceneKit.boot(cfg)` in one closure and runs
terser over it (compress, top-level mangle, no comments): no template or kit names survive. `cfg` holds the params,
the palette (`C`), the size, the duration and the baked captions. CSS is the palette variables + base + template,
comments and whitespace removed. Fonts: Inter (`KitSans`, the engine's caption font) and Playfair Display
(`KitDisplay`) from `vendor/fonts`, inlined as data urls in the stored / downloaded file, referenced as
`fonts/<file>` in the inline (MCP) variant.

Runtime API inside a template:

| name | what |
|---|---|
| `root` | the stage: a design-size box (e.g. 1080x1920) scaled to fit the output, centred; background and captions use the whole frame |
| `tl` | the paused timeline; add tweens at absolute times |
| `A(i, s)` | a moment written in the template's own seconds `s`, moved with beat `i` (`params.beats`); use for every tween time |
| `T(s)` | `s` scaled from the template's base duration to this scene's |
| `P` / `C` | params (defaults filled) / colours: `bg0..bg3, bubbleIn, accent, accentSoft, accentDeep, accent2, accent2Soft, ink, ok` |
| `el(tag, cls, html, parent)`, `esc(s)`, `icon(name, colour, stroke)`, `rgba(hex, a)`, `drawLine(tl, path, t, d)` | helpers; every client text goes through `esc` or `textContent` |
| `textOn(surface, need)`, `fill(c)`, `readable(c, grounds, need)`, `mix(a, b, k)`, `contrast(a, b)` | colour that reads (WCAG 2): `textOn` gives the text colour for a surface (a colour or a gradient's stops): white when it reaches `need` (4.5 text, 3 large text / glyphs), else the palette's dark ink, else black; `fill(c)` = that colour plus the gradient's far end leaning away from it; `readable` moves a colour used as text (an accent on a white chip, on a dark card) toward black or white until it reads on every ground given. `C.onAccent`, `C.accentEdge`, `C.onAccent2`, `C.accent2Edge`, `C.onOk` and the CSS variables `--on-accent`, `--accent-edge`, `--on-accent-2`, `--accent-2-edge`, `--on-ok`, `--ink-dark` are set from them at boot |
| `fit(node, min)`, `scaleText(node, k)` | text that must fit: `fit` shrinks a box's font (6 % steps, not below `min`) until its text fits, then an ellipsis; `scaleText` sets every font size inside a node to `k` times its first size (a stack of cards fitted to a height). Build time only |
| `emoji(name, {style, size, x, y, parent, cls, tint})`, `emojiIn(tl, node, t, anim, size)` | an item of our emoji library (docs/EMOJI.md) as inline SVG in a box (x / y = its centre, design px), and its entrance (pop, bounce, wiggle, float, spin-in: the `emoji` effect's curves). `build_scene` bundles only the items named in `emoji('<name>', ...)` literals or in params marked `"emoji": true` (with `"style"` / `"tint"`); `tint: 'accent'` recolours the item's main colour with the palette's |
| `S(event, t, opts?)` | a sound event at local time `t` (the same expression as the tween it marks); `opts`: `gain_db`, `pan`, `dur` (typing / riser), `serie`. In the browser it only records into `window.__sceneSounds[id]`; the server runs scene.js in a Node `vm` with a stub DOM (`services/sceneSounds.ts`, 500 ms limit) to get the list without a browser |

Rules that keep a render frame-exact (the gotchas):

- **Deterministic only.** Everything is a function of the timeline time: no `onUpdate` / `onComplete` side effects
  (they do not fire, or fire out of order, under `seek`), no `setTimeout`, no `Date`, no `Math.random` (use a
  formula of the index, like the voice wave `sin(i*1.7 + j*2.3)`), no `requestAnimationFrame` loops.
- **`immediateRender: false`** on every `fromTo` that starts later than another tween of the same property, and a
  `tl.set(x, {autoAlpha: 0}, 0)` for elements that must be hidden before their entrance; otherwise a later `fromTo`
  paints its start state at time 0 or overrides an earlier tween when seeking backwards.
- **Rotate around the right origin.** To spin bars around a disc, rotate an arm whose origin is the disc centre and
  put the bar on the arm (`voice-agent`); rotating the bar itself turns it in place. Set `transformOrigin` explicitly
  for scales from an edge (the strike line).
- **No `className` tweens** (GSAP 3 has none): set the colours.
- **Measure after fonts load.** `boot` builds only once the kit fonts are loaded; measure (`offsetWidth`, path
  lengths, the chat scroll) at build time, never during playback.
- **Counters and text changes** are `tl.set(el, {innerHTML})` per step, not tweens with callbacks.
- **Motion along a path**: keyframes sampled from `getPointAtLength` (omnichannel messages), not a callback.
- First 0.2 s and last 0.3 s calm (the cut into / out of the scene); every text must fit its box at the schema's
  `max` length (the schema limits are layout limits).

Captions (match the project): the engine's `captions` effect draws one chunk at a time, chunks of `max` words broken
on punctuation or a pause > 0.35 s, each shown from its first word - 0.06 s until the next chunk - 0.06 s (or its
last word + 0.45 s); Inter at weight 860, `size x width` px, centred at `y x height`, white with a dark outline
(`max(2, 0.045 S)`), soft shadow, the word being said in `accent`, a 0.14 s back-ease pop. `captionChunks()` in
`services/scenes.ts` is the same algorithm; the kit's `captions()` draws them. Project caption clips draw over
video rows (studio/render.py `LANE_ORDER`), so a scene over a captioned stretch leaves the band clear
(`captions: "auto"`) and never bakes them as well.

Palette from footage: 5 frames of the stretch at 64 px wide, k-means (k = 6, fixed start), the most vivid cluster
(saturation x closeness to mid lightness x share^0.25) becomes the accent (clamped to read on dark: S 0.55-0.85,
L 0.50-0.66), the next one at least 30 degrees of hue away the second accent, the darkest cluster's hue (if it has
any colour) the background at 5 % lightness. Fallback accent: the project's caption accent.

Timing: every param time is local; put a beat 0.1-0.2 s before the word it illustrates (scene_brief words). The scene
length is fixed by the brief (`frames = round((end - start) * fps)`) so the clip replaces exactly that stretch.

Sound: every template calls `S()` next to the tweens whose moment it marks (names: `studio/sound/events.json`). Sound
what the eye follows, leave hovers / drags / folding away / ambient loops silent, about 3 events per second at most
(two things landing 0.06 s apart are ONE sound), nothing in the last 1 s unless it is the payoff, no `impact` in a
support take. `build_scene` returns the list (`sounds`, local s) and stores `<name>.sounds.json`; `scene_sound` puts it
on the placed clip (`scene_sounds`) and the engine mixes it as that take's sfx with thinning (docs/CONTRACT.md "Sound
bank and sound events"). Today: voice-agent `call_ring` per call, `reveal`, `message_in`, `call_answer` + 2 `tick`;
lead-priority `message_in`, `scan`, `pop` per tag, 3 `tick` (serie), `card_land`, `success`; omnichannel-booking `pop`
per channel, `message_in` per row, `check`, `swish`, `message_out`, `typing` (dur), `message_in` x2, `pop`, `highlight`,
`tap`, `message_out`, `success`; node-graph `message_in`, `pop`, `strike`, `swoosh_up`, `pop` per row of modules,
`reveal` per group, `success`. Measured through the engine at the typical durations: 10-18 events, 2-6 thinning
changes (voice-agent: 6 rings 0.3 s apart -> 3 kept, the ring needs 0.45 s), -22.7 to -23.8 LUFS, short-term max -22.0
to -22.5 LUFS, true peak -7.4 to -9.6 dBTP, 100 % of the hits within a frame (max 2.6 ms off).

Review loop: stills at the beats and both ends (`--fotos ... --carpeta`), read `hoja.jpg`, fix params, build again.

Templates (generalised from four approved takes; all content-neutral, 1080x1920 design):

| template | what it shows | duration | beats |
|---|---|---|---|
| `node-graph` | a lonely chat crossed out, folds into a node graph: core + up to 8 modules in two groups, groups light up, everything flows to the core | 5-12 s | 5 |
| `omnichannel-booking` | channels feed one AI inbox that answers (24/7 ring), then a late-night phone chat ends in a booking | 8-14 s | 5 |
| `lead-priority` | a chat scanned, phrases highlighted, they become profile tags, priority fills, the lead lands in the hot column | 5-9 s | 4 |
| `voice-agent` | calls stack up ringing, fold away, a mic disc with a radial voice wave speaks, calls come back answered | 4.5-8 s | 3 |
| `mac-browser-task` | a Mac desktop (part `mac`): address typed, site loads, a field typed, button pressed, success, banner | 8-16 s | 4 |
| `mac-terminal-run` | Terminal or a code editor opened from the dock, a command typed or pasted, output streams, success line lit | 5.5-14 s | 4 |
| `mac-app-window` | a native Mac app: section picked, toolbar action, permission sheet allowed, rows done, banner | 6.5-14 s | 4 |
| `phone-chat-assistant` | an iPhone (part `phone`): the app opens from its icon, a request typed on the keyboard, typing dots, a reply with a card, a follow-up with a second card | 10.5-16 s | 5 |
| `phone-approval` | lock screen: a notification asks for approval, long press, the action tapped, approved state, Dynamic Island status | 5.5-10 s | 5 |
| `phone-notifications` | real-looking notifications stack up on the lock screen with a counter, then a success | 5-14 s | 4 |

Parts: reusable real devices and apps live in `scenes/kit/parts/<name>.js` + `.css`; a template lists them in
`template.json` `"parts"` and gets `ctx.parts.<name>` (bundled only into those templates; the sound stub runs them too;
`finish()` runs after the template). The macOS part is documented in `docs/parts/mac.md`, the iPhone part in `docs/parts/phone.md`. A template that lays itself
out for landscape frames adds `"design_wide": [1920, 1080]`: landscape projects get that canvas, portrait ones `design`.

Adding a template: a folder with the three files; param names must not shadow the common ones (`palette`, `beats`,
`captions`, `display_font`, `ui_font`, `name`: the server refuses to load it). Params named `app_name`, `site` or
`avatar` (string) are filled from the project's brand kit when a request leaves them out (name, initials). Check it with stills at its min, typical and max
duration and with the longest texts its schema allows.

Every template must pass `server/test/scene-templates-lint.test.ts` before it ships: the test builds each template at
its min, typical and max duration, 9:16 and (with `design_wide`) 16:9, with default params and with every text at its
schema maximum, with a light accent (#FFD60A), a dark one (#1E3A8A) and a brand kit (name, palette, a wider brand font),
on captioned projects, and runs the lint (geometry always, contrast at the beats when the machine has a Chrome); any
lint error fails it. The default run is a covering set (6 builds per format, 78 in all, about 2 min with Chrome);
`REEL_TEMPLATE_LINT=all` runs the whole cross product in full mode (312 builds), `REEL_TEMPLATE_LINT_ONLY=<name>` one
template, `REEL_TEMPLATE_LINT_REPORT=<file>` writes the reports (warnings and notes too) and `REEL_TEMPLATE_LINT_KEEP=<dir>`
keeps the built scenes for stills.

Rules the test enforces in practice:

- **No fixed white on a coloured surface.** Text and glyphs on the accent (buttons, bubbles, chips, avatars, app
  icons) take `C.onAccent` / `var(--on-accent)` (or `textOn` of their own surface), and a gradient under text runs
  from the colour to `C.accentEdge`, never to `accentDeep`: a light accent (the flat project's #FFD60A, a yellow from
  the footage or the brand) otherwise leaves white text at 1.3-1.8:1. An accent used as text goes through `readable`.
  The parts do the same: `mac.paint(node, colour)` for a coloured macOS button; the phone sets `--iph-on-tint` (text on
  the tint) and `--iph-ti` (the tint as text on a white or a black app), and its `palette` wallpaper is deepened where
  the white status bar and clock sit.
- **The schema's maxima fit.** A text at its `max` fits its box at the smallest of the formats: wrap it (two lines)
  or `fit` it; where the box cannot hold it, the schema says less (the limits are layout limits). An ellipsis is a
  lint warning, a cut glyph an error.
- **Stacked cards flow.** Cards below a text that can grow are placed after it (`offsetTop + offsetHeight`), and a
  stack that would reach the caption band (y 1300 of 1920) is shrunk with `scaleText`.
- **Scrolling content never stops half cut.** A chat scrolled to its newest message pushes a piece the top edge would
  cut through fully out (the newest stays whole).

Measured (2026-10-30, this Linux PC, Chrome headless, 3 lints at a time): covering set 78 builds in 112 s, 0 errors,
23 warnings; full cross product 312 builds in 806 s, 0 errors, 93 warnings (88 `text_density`, 3 ellipses with the
wide brand font, 2 pointer passes).

Accepted lint warnings: `text_density` on the
templates that draw a real screen (a terminal's output, a phone chat thread: 9-12 blocks, 48-52 words at the
defaults; the camera move and the highlight carry the focus, and a thinner screen would look fake) and on every
template with all texts at their maxima (the lint tells the client to shorten them); an ellipsis with a much wider
brand font at a text's maximum (the build already warns that brand fonts change text widths); a long pointer name tag
passing over a list row at the still of a beat (`mac-app-window`, 0.5 s, only with a name tag).

## 4. IP protection (what is disclosed, and why)

The goal: any AI connected over MCP can **use** scenes, nobody can copy the templates, the runtime or the guides
wholesale.

| disclosed | not disclosed |
|---|---|
| the public contract and per-step rules (`get_scene_guide`: 4.4 KB over 7 topics, 1.4 KB by default) | `scenes/kit/*` sources, `scenes/templates/*` sources, this file |
| template names, purpose, when to use, duration range, beat names, parameter schema | how a template animates (code, timings, layout) |
| results of server logic: brief (timing, words of that project, caption chunks / style / band, palette) | the chunking / palette / layout code |
| lint results: issue, moment, the text and its box in frame px, measured value, the param and beat, a hint | the probe script, the thresholds' code, the page's DOM or class names, the stills |
| one built HTML per request, minified and mangled into one closure, with that request's params baked in | a reusable runtime: the bundle is bound to one size, duration, palette and text set |

- **Watermark tracing.** Every build gets a random id `rs-<12 hex>` in the leading comment, `<meta name="reel-scene">`,
  `data-composition-id`, `data-reel-watermark`, the timeline key and the title; the project id in
  `data-reel-project` and the licence notice. The idea vault maps the id to the token, tenant, project, template,
  params and time, so a file found elsewhere is traced to the request that produced it.
- **Rate limits** per token and tool, sliding hour: `build_scene` 30, `scene_brief` 60, `get_scene_guide` 120,
  `list_scene_templates` 120 (`REEL_SCENE_LIMITS`). Past it: 429 with the seconds to wait; refusals are recorded.
  Params are capped at 16 KB, strings and lists by the schema, durations 0.5-120 s.
- **No source route.** No REST route or MCP tool reads `scenes/` or the vault as files; `/media` only serves inside a
  project; the web server only `web/dist`. Tests try the obvious urls and traversals (`scenes.test.ts`).
- **Download links** are 128-bit random, one build, 15 minutes, served as an attachment with `CSP: sandbox` (a
  browser never runs it as a page of the editor's origin).
- **Limits of this protection.** A determined client can still read the minified bundle of the scenes it built and
  imitate them. Minification, per-request baking and watermarks raise the cost and make copies traceable; they do
  not make copying impossible. The **strong protection is the server-side renderer**: the client gets only the
  finished video, never HTML. That is the main reason to build section 6.

## 5. The idea vault

The seed of a store of what clients ask for and what gets built, for the platform owner only:

- Where: `<state dir>/vault/` (`~/.reel-studio/vault`, in Docker the `state` volume): never inside a project folder,
  so deleting or trashing a project does not touch it; no route, tool or UI reads it.
- Since Phase 5 the vault records every AI call and friction signals, with pseudonyms instead of tenant, actor and
  project ids: docs/CONTRACT.md "Idea vault" is the reference. The scene records below keep their fields.
- What: `events-<YYYY-MM>.jsonl`, append-only, one line per `build_scene` / `scene_brief` call and per rate-limit
  refusal: time, tenant, actor and project (pseudonyms), tool, template, params (personal data stripped), params size, the client's `request` text
  (optional field of `build_scene`, stripped), the brief inputs (start, end, duration, fps, frames, size, word count,
  caption mode / coverage / style, suggested palette), the watermark id, the sha256 of the delivered file, ok / error.
  `sources/<watermark>.html.gz`: the built scene with fonts referenced (not inlined) and its params stripped.
- What not: no media, no transcripts (no words; baked caption chunks are removed from the vault copy), no tokens.
  Stripping covers e-mail addresses, phone and id numbers, urls, paths, handles, tokens and people's names in free
  text and params; `name` / `handle` / `cta` / `brand`-like params keep only their length.
- Kept without time limit. Monthly files keep each one small (a build line is ~0.7 KB, a source 35-37 KB gzipped).
- Later (multi-tenant): a separate store (object storage + an index), written by the API tier, readable by an owner
  role only, exported for analysis (which templates, which requests, which params work).

## 6. Server-side renderer (planned, design only; the main future path)

Goal: `render_scene {id, template, start, end, params}` returns a placed-ready video asset; no HTML leaves the server.

- **Workers, not the API process.** A scene job goes to a render worker (a separate container / process pool) over
  the job system of MULTITENANT.md 3.5. The API keeps the brief and the build; the worker gets the built HTML and
  returns the MP4 into the project's assets, then `place_media` as today.
- **Sandbox per job.** Chrome headless over a pipe (no debugging port), one throw-away profile per process, the page
  served from a fake origin (`https://scene.invalid`) by request interception with only that build's files; every
  other request aborted; a dead proxy (`--proxy-server=127.0.0.1:9 --proxy-bypass-list=<-loopback>`) and
  `--host-resolver-rules=MAP * ~NOTFOUND` behind it; a CSP on the page; downloads denied; popups closed. The worker
  container itself: no network, read-only root, only the job's scratch dir writable, cgroup CPU / memory / pids
  limits, a wall-time limit and a no-progress watchdog (90 s), SIGKILL of the process group on cancel.
- **Job lane.** Kind `scene`, its own lane (never in front of exports or cuts), concurrency per worker = GPU or CPU
  slots; a manifest `(build sha256 -> asset)` so an unchanged build is not rendered twice; progress per frame.
- **GPU / CPU.** Modes `vulkan` (ANGLE on Vulkan; the only stable GPU path on AMD cards where GL-EGL hangs),
  `swiftshader` (`--disable-gpu --enable-unsafe-swiftshader`: CPU raster with software WebGL, 2x faster than
  ANGLE-on-SwiftShader on blurred 2D scenes), `default`. The VPS has no GPU: CPU workers there, a GPU worker on
  demand (DOCKER.md "Multi-tenant readiness").
- **Image cost.** Chromium + fonts in a separate worker image: +193 MB measured on Debian trixie (section 7). The API
  image already carries Debian's `chromium` for the lint (section 8), which the worker can reuse; renders stay off the
  API process.
- **Multi-tenant limits.** Per tenant: concurrent scene renders (1-2), render minutes per month, max 120 s and 4K per
  scene, max N builds per hour (the same limiter keyed by tenant), outputs counted against the storage quota.

## 7. Measured (2026-10-29, Linux PC: Ryzen 5 1500X 4 cores / 8 threads, RX 560, load ~4)

| what | number |
|---|---|
| `build_scene` (brief + assemble + minify + store + vault) | 0.65-1.0 s per scene |
| built file (fonts inline) / inline MCP variant (fonts referenced) | 1.66 MB / 92-94 KB (GSAP 73 KB of it) |
| render `node-graph`, 8 s 1080x1920 (240 frames), Vulkan GPU, 2 Chrome | 12.9 s = 18.6 fps |
| same, 4 Chrome | 12.7 s = 19.0 fps (GPU bound: 2 is enough) |
| same, `swiftshader` (CPU raster), 2 Chrome | 36.6 s = 6.6 fps |
| ANGLE-on-SwiftShader (the older CPU flags), 2 Chrome, earlier run (load 9-15) | 2.6 fps (the CPU raster path: 4.9 fps in the same conditions) |
| GPU vs CPU output | PSNR 48.4 dB (visually identical) |
| `--alfa` (PNG capture + MOV), `voice-agent` 5.4 s | 4.3 fps, 237 MB MOV (lossless) |
| stills, 6 frames + contact sheet | 2.6 s |
| server image change | + ~4.4 MB (scenes/ 190 KB, terser and its dependencies ~4.2 MB); + Debian `chromium` for the lint (`/usr/lib/chromium` 381 MB uncompressed; the image itself not built on this machine; `REEL_WITH_CHROMIUM=0` leaves it out) |
| a worker image with Chromium (planned) | +193 MB: Chromium 156 + fonts-liberation2 on python:3.13-slim-trixie + ffmpeg, 213 -> 406 MB; it needs the Mesa GL libraries the current image removes |
| `lint_scene` geometry (inside `build_scene`), 1080x1920, 5.4-12 s, load 6-10 | 0.8-1.2 s (build_scene 1.9-3.4 s in all) |
| `lint_scene` full (layout + contrast at 3-5 beats), 1080x1920, load 6-7 | 1.9-3.7 s (10 s scenes 2.3-3.3 s); 464x832: 2.0-3.4 s |
| same in a Debian trixie container, Debian Chromium 156, 4 CPUs, no GPU, Mesa removed | 10 s scene: 1.0 s geometry, 3.7-3.9 s full; 8 s: 0.7-0.9 s / 2.0-2.3 s |
| one still of the lint: capture of the text region at half scale + PNG decode | ~250 ms + 30 ms per shot at 1080x1920 (two shots per still) |

## 8. The scene lint (services/sceneLint.ts, sceneLintProbe.ts, chromePipe.ts)

What it is for: catch what makes a take look broken before anyone renders it, and say which param to change.

- **Browser.** `chromePipe.ts` drives the system Chrome / Chromium (`REEL_CHROME`, else the usual paths) over the
  DevTools protocol on a pipe (no port, no dependency): `--headless=new --disable-gpu` (CPU raster, the same on the
  VPS), throw-away profile, the page served from `https://scene.invalid` by request interception with only the scene
  file, its own folder and `fonts/<file>` from `vendor/fonts`; everything else refused, a dead proxy and a resolver
  that resolves nothing behind it, downloads denied, 30 s wall limit (the process group is killed), one lint at a time
  per server (`REEL_LINT_CONCURRENCY`). `--no-sandbox` only inside Docker (`/.dockerenv`) or with
  `REEL_CHROME_NO_SANDBOX=1`.
- **Probe** (in the page, never sent): seeks the timeline exactly like the renderer and, per moment, reports text
  blocks (text nodes grouped by their nearest non-inline ancestor: glyph boxes from `Range.getClientRects`, the box
  that clips them, the part every clipping ancestor lets through, font size times the element's scale, colours,
  effective opacity, shown = not clipped away by any ancestor and on top at its middle, under a blur, inside a zoomed
  layer bigger than the frame), the outermost elements crossing the frame edge (not those whose own clipping box sits
  inside the frame: a chat scrolled inside a phone, a dock pushed past a desktop by a zoom), and a signature of the
  content (`.stage` of built scenes: rect, opacity, colours, text, stroke-dashoffset;
  blurred decor and the kit background excluded) for the motion check.
- **Geometry pass**: samples every 0.25 s (at most 160). A problem counts when it lasts 0.4 s (entrances and exits pass
  through); caption clash 0.3 s; density 0.75 s.
- **Pixels** (`full`): one still just after each beat settles (beat + 0.7 s, before the next beat, at most 8), only the
  region with text painted, at most 540 px wide, twice: as is and with every text made transparent (`color`,
  `-webkit-text-fill-color`, stroke, shadow). The text colour is the median of the most changed glyph pixels (overlays,
  blend modes and parent opacity are in it), the ground is the second shot; the ratio is the 10th percentile over the
  ground pixels. Thin type in a half-scale still never covers a whole pixel, so when the measured colour lies on the way
  from the ground to the text's own colour (style colour at its opacity) it is taken as that colour; anything else (an
  overlay, a blend mode) keeps the pixels. Too few glyph pixels (under 2 % of the box) = not really drawn there: not judged. Not judged either:
  texts under 1.8 % of the frame width, under 3 characters (keys, initials), blurred, below 85 % opacity.
- **Hints**: the param by matching the text against the template's own params (exact, the param contains it as typed so
  far, or the text contains it); the characters that fit = length x room / width; the beat to move from
  `<name>.scene.json`; a moment without captions near the clash; a colour for the palette key nearest to the text or
  the ground (`paletteColours` names) that reaches the ratio, toward white or black, whichever is the smaller change;
  no fixable key = a note.
- **Calibration** (all 10 templates at their typical length, defaults, on a 464x832 talking-head project with
  captions and a flat 1080x1920 one): layout pass 0-1 errors per template; what it found and is real: the
  `phone-chat-assistant` question overflows the input field while typed (0.5 s), the mac dock icon of
  `mac-terminal-run` sits in the caption band, and **white text on the accent fails contrast whenever the accent is
  light** (the flat project's fallback accent `#FFD60A`, a yellow from the footage): buttons, bubbles and chips of
  `lead-priority`, `mac-app-window`, `mac-browser-task`, `omnichannel-booking`, `phone-chat-assistant` at 1.3-1.8:1.
  Fixed (2026-10-30): the kit's `textOn` picks the text colour of every coloured surface, and every template passes
  `scene-templates-lint.test.ts` (section 3). Three lint false positives found on the way and fixed: text clipped away
  by an outer box (the terminal's dock during the camera zoom, "inside the caption band") counted as shown, a chat
  scrolled inside the phone counted as out of the frame, and thin type measured too pale at half scale.
  Noise removed while calibrating: off-screen and covered text (the mac menu bar under the zoomed window),
  blurred background notifications, keyboard keys and initials, line boxes taller than their glyphs, lists that
  arrive staggered (density counts what is on screen, not arrivals).
- **Safe zones** are data (`scenes/safe-zones.json`, 1080x1920 reference): TikTok, Reels, Shorts, from the published
  vertical-placement margins. Small labels under them are notes unless the caller names the app (`platforms`).


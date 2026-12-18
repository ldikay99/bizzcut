# Reel Studio - Build phases

Direction: [VISION.md](VISION.md). Status and measured results: [ROADMAP.md](ROADMAP.md) (Spanish). This file is the plan: what
each phase delivers, how we know it is done, and what it depends on. Written in English because AI agents read it.

Principles that apply to every phase:
- The platform has no built-in AI. Every capability must be usable by any AI the user connects (MCP, REST, CLI).
- Users see their project and their results only. Internal material (scene sources, templates, runtime, full skills) never
  reaches a client.
- Minimum disclosure: tools return results and task-scoped guidance, never our sources.
- Strict isolation: an AI only reads and changes its own user's data.
- Everything the AIs do is recorded as ideas (no media, no personal data) to improve the product.
- No credits to anyone in code, docs, UI or commits. Library licence notices required by law stay in THIRD_PARTY_NOTICES.md.
- Measure every delivery; write the numbers in ROADMAP.md.

## Phase 1 - Scene kit and scene tools (in progress, branch `scene-engine`)
Code-animated clips (support takes, motion graphics, class screens) built from our templates or written by the AI.
- Scene runtime (captions matching the project's caption style, drawn icons, deterministic animation helpers), base CSS,
  bundled animation library. Never served raw.
- MCP / REST:
  - `list_scene_templates` (name, purpose, parameters; no source);
  - `scene_brief` (for a stretch of the edit: exact duration, words with local times, caption chunks, palette from the
    footage, the caption band to keep clear);
  - `build_scene` (one minified, watermarked scene per request);
  - `get_scene_guide` (task-scoped rules).
- Seed templates: the four approved takes of the clinic video, generalised: connected operation, omnichannel agent to
  booking, conversation analysis to prioritised lead, calls answered by a voice agent.
- Local renderer CLI for internal use (stills, contact sheet, alpha, safe H.264 4.0 BT.709 encode with verification).
- Per-token rate limits and an audit log (the seed of the idea vault, phase 5).
- Done when: an AI client can go from `scene_brief` to a placed clip in a project using only MCP plus the local renderer;
  tests prove no template or runtime source is reachable.

## Phase 2 - Full platform control through MCP (coverage)
Status (branch `mcp-coverage`): [COVERAGE.md](COVERAGE.md) - 90 UI features, 86 ok, 4 partial (reachable in two
calls), 0 missing; recipes in server/test/recipes.test.ts pass.
Everything the editor UI can do, an AI can do, parameter by parameter.
- Inventory of every UI feature and every parameter (effects, presets, rows, keyframes on any numeric param, eases, opacity
  and fades, stage transforms, framing, media clips and their two ranges, cuts and gaps, audio beds, music, sfx, captions
  and words, templates, versions, export presets and downloads, uploads) against MCP / REST / CLI.
- Fill every gap, starting with:
  - large uploads through MCP (resumable, today 40 MB base64 only);
  - keyframe tools;
  - presets and styles management;
  - export download links.
- Each tool self-describing (purpose, when to use, errors that say how to fix).
- Recipe tests: real reel recipes executed only through MCP, end to end, against a scratch project.
- Done when: the coverage matrix has no UI-only feature and the recipe suite passes.

## Phase 3 - Skills, agents and recipes for any AI (English)
How to edit, packaged so any AI uses the platform well.
- Skills in `.claude/skills/` (for Claude Code users of this repo) and the same knowledge served task-scoped through MCP
  prompts / `get_guide`:
  - `support-takes`: support takes for a talking video - find the stretches, brief, palette from the footage, captions
    identical to the video, one scene per stretch, review with stills, render, place;
  - `reel-edit`: hook, cuts and transitions by intent, captions only where nothing else is on screen, graphics that fit
    what is said, audio targets;
  - `class-video`: a narrated class with its support screens and a script document;
  - `scene-design`: composition contract, motion values that work, review checklist, gotchas.
- Agents: `scene-animator` (builds one scene, reviews with stills, never renders), `visual-reviewer` (fresh-eyes review,
  prioritised fixes).
- A recipe library written by us: types of reels and support videos, their beats, pacing and effect choices.
- Done when: a fresh AI session, given only the MCP connection, produces a professional support take for a new video
  without extra instructions.

## Phase 4 - User-made effects and styles
Users (or their AI) create effects and styles; only they see and use them.
- Step 1, safe by construction: user presets and composite effects - a named combination of existing effects, params,
  keyframes and animations, with the params they want to expose. Stored per user, listed only to that user, usable by
  their AI through the same tools.
- Step 2: user scenes as effects, rendered server-side (needs phase 6).
- Done when: a user can save, reuse and share inside their own account an effect built through the UI or through MCP,
  and another user cannot list or use it.

## Phase 5 - Idea vault and friction signals
Status 2026-10-30: built and deployed (one vault, stripping, friction signals, `report_limitation`, `reel vault
report`). Left: legal review of the terms of use; the "done when" needs a report on real usage turned into roadmap items.
What the AIs do stays with us, as ideas, to improve the product.
- Append-only store, separate from user data, owner-only access, no time limit, never exposed through MCP / REST:
  - requests;
  - briefs;
  - scene sources;
  - template params;
  - edit-op sequences;
  - what was kept, undone or exported.
- Friction signals for every MCP tool:
  - failures and validation errors;
  - retries;
  - user undo right after an AI edit;
  - "cannot do" statements (an optional `report_limitation` tool);
  - calls to tools or params that do not exist.
- No media, no transcripts, personal data stripped from free text. Terms-of-use consent (legal review needed).
- A weekly / monthly report: most used templates, most repeated frictions, best new ideas. These feed phases 2-4.
- Done when: the report runs on real usage and its top items become roadmap entries.

## Phase 6 - Server-side scene rendering
Users never see scene HTML; the platform renders and returns the clip.
- Sandboxed render workers: no network, only the scene's own files, time and size limits, one profile per job.
- Job lane separate from exports.
- CPU (SwiftShader) and GPU modes.
- Docker image cost measured.
- Templates and runtime never leave the server; `build_scene` renders directly.
- Design first in `docs/SCENES.md`, then build.
- Done when: `build_scene` returns a rendered asset on the VPS within limits, and the security tests pass.

## Phase 7 - Isolation and security for external users
Prerequisite before opening to clients (ROADMAP 4.2, MULTITENANT.md):
- principal / tenant in the whole service layer;
- no absolute server paths in responses;
- events per open project;
- token required off localhost;
- signed URLs instead of `?token=`;
- a clean environment for the engine;
- bundled effect previews;
- quotas.

Done when: the MULTITENANT.md "do now" list is closed and covered by attack tests.

## Phase 8 - Sound (in progress, branch `sound-bank`)
- **Own bank, quality first.** Every event (message in/out, click, tap, pop, card land, whoosh, swish, success, error,
  tick, typing, notification, call ring / answer, toggle, stamp, scan, reveal, transitions) gets several variations
  synthesised from scratch so they sound polished, not robotic: layered transient + body + short tail, shaped filtered
  noise, modal / resonator synthesis for clicks and knocks, FM for bells, deterministic micro-variations, a short room,
  gentle saturation. CC0 recordings where they are better (typing). Regenerated from code; tuned by ear with an
  audition reel and a veto command.
- **The owner's sound engine** from the ai_challenge kit (his code) comes in: event presets with deliberate silences,
  thinning rules (spacing, fatigue, masking, at most 3 sounds per 300 ms), buses, fixed master gain, -1.5 dBTP
  ceiling, quality checks without listening (true peak, loudness, density, sync within one frame).
- **Scene events become sound:** scenes emit semantic events with exact times; the engine mixes them as the take's
  sfx track when the clip is placed; the existing animation / transition sfx use the same bank.
- **Private sound packs:** a user (or their AI) uploads their own sounds, assigns them to events, and only their
  projects use them (they win over the bank for the events they cover). Never listed or usable for another user,
  never copied into the shared bank or the idea vault. This is where the owner uses the sounds he made from his own
  purchased libraries.
- **Licence rule:** sounds made from commercial libraries never enter the shared bank or the product (their licences
  forbid libraries, redistribution and embedding in software, processed or not, and AI training).
- Done when: every scene template and engine effect has sound from the bank, the audition reel is approved by the owner,
  and private packs pass the isolation tests.
- Status (branch `sound-realism`, 2026-10-31): the whole bank rebuilt for realism after the owner heard it as robotic
  (physical / spectral models in `studio/sound/takes.py`, CC0 recordings for cards, pages and shutters), every sound
  measured against real sounds of its kind (`python -m studio sound audit`); before / after reel for the owner's ear.
  Numbers and the audit table: ROADMAP.md and docs/SOUND_AUDIT.md.

## Phase 9 - Any language, any script
Status (branch `any-script`, 2026-10-29): catalogue of 1,959 families selectable in the editor and by MCP, user fonts per
project, fallback per script (27 scripts) in engine, live preview and scenes, shaping and right-to-left, caption
chunks per script, `fit: wrap`, UTF-8 fixes, SRT / VTT; parity and transcription numbers in ROADMAP.md. Left: colour
emoji, shaping on Windows without FriBiDi, dictionary line breaks for Thai, per-user font store (phase 4).
The user's video comes out in the language they ask for (docs/VISION.md). Measured 2026-10-29 on the bundled fonts
(`vendor/fonts`):
- Inter, Montserrat, Playfair Display: Latin, Cyrillic, Greek, Vietnamese;
- Anton (big titles, stat punches): Latin, Greek, Vietnamese - no Cyrillic;
- Archivo Black: Latin, Greek;
- Instrument Serif, Permanent Marker: Latin only;
- Space Mono: Latin, Vietnamese;
- no bundled font covers Arabic, Hebrew, Devanagari, Chinese / Japanese / Korean or Thai.

Deliver:
- **Every available font (owner decision, 2026-10-29):** the whole free font catalogue (Google Fonts, about 1,700
  families under OFL / Apache) selectable in the editor and by any AI through MCP (search by name, category, script,
  weight), downloaded on first use and cached on the server (and in the browser), the same file used by the engine,
  the live preview and scenes so live = export. Plus private user fonts: a user uploads their own font files, only
  their projects list and use them (their licence is their responsibility; never shared, never in the idea vault).
- **UTF-8 end to end:** file and project names in any script, JSON, transcripts, words, captions, SRT / VTT exports,
  MCP and REST answers, CLI output (also on Windows consoles), engine logs; any user text, in any language and with any
  Unicode character (emoji included in user content), is stored, searched and rendered correctly. Tests with
  non-Latin names and texts through upload, edit, captions, export and MCP.
- **Fallback fonts per script** (OFL, e.g. the Noto families), bundled or fetched at setup. Every effect, caption style
  and scene falls back glyph by glyph to a font that has the character, in the engine (PIL), the live preview (canvas)
  and scenes (CSS font stacks), with the same metrics on all three so live = export.
- **Complex scripts:** shaping (Arabic, Devanagari: PIL needs libraqm) and right-to-left layout (Arabic, Hebrew) for
  text, captions, kinetic type and lower thirds; caption chunking by the script's own word / grapheme boundaries.
- **Transcription:** already language-detecting (multilingual model) - verify word timing quality on non-Latin scripts.
- **Tests:** one short video per script through captions, text effects and a scene, compared live vs export.
- Done when: a Russian, an Arabic and a Japanese video render captions and titles correctly in export and live.

## Phase 10 - Our own emoji and sticker library
Emojis and stickers made by us, never copied from a vendor set (Apple, Google, Microsoft, Twitter emoji designs are
protected): the common set (faces, hands, hearts, objects, symbols, arrows, checks, money, time, business and
clinic icons) in two styles - flat 2D, and soft volume (2.5D: gradients, light and shadow that read as 3D). SVG
sources, generated in code or drawn, with consistent grid, stroke and palette tokens so a brand can recolour them;
animated variants (pop, bounce, wiggle) for scenes and the `sticker` effect. Usable by any AI through MCP (catalogue
with names and keywords, a few per request) and in the editor. Users can add their own (private, Phase 4).

## Phase 11 - Market research, continuous
What creators and teams are using to make professional videos with AI (open-source projects, tools, skills, prompt
packs, workflows on GitHub, X, Instagram, Facebook, YouTube): any AI, any plan price. Findings go to
`docs/RESEARCH.md` (English) with what we already have, what we lack, and the next items to build; the useful ones
become roadmap entries right away.

## Phase 12 - Media sources with the user's own keys
From the market research (docs/RESEARCH.md, P1-P2): stock B-roll and photo search / import (the licence of each asset
stored with it), text-to-speech with word timings (local model first), generated clips through the user's own provider
key with a cost estimate shown before running. Never our keys, never a third party's terms broken.

## Phase 13 - Reference analysis and adaptation (owner decision, 2026-10-29)
Users will hand their AI a reference (a video file, a URL, an image or a screenshot) and ask for "this, but for my
brand". The platform gives the AI everything to understand any reference and adapt the idea - never to reuse the
reference's footage, music, characters or texts:
- `analyze_reference {asset | url | data}`: duration, aspect, fps; shots with their cut times and transitions; pacing
  (cuts per minute, average shot length); a contact sheet and keyframes per shot (the AI looks at them: layout, on-screen
  text, typography feel, characters, UI); transcript with language and word times; on-screen text timing when it can be
  read from frames; palette per shot; motion energy per shot; audio: voice / music / effects presence, loudness, beat
  grid, the times of sound hits; a suggested structure (hook, sections, close) with timestamps.
- `reference_frames {id, times}` for more frames on demand; images: palette, layout regions, text areas.
- Adaptation: a prompt and a recipe that map the reference's structure onto our recipes and scenes with the client's
  brand kit, language and market, plus a checklist of what must change (no copied assets, texts or characters).
- URLs: public direct media links are fetched with the existing safe downloader; for social platforms whose terms forbid
  downloading, the user uploads the file (the tool says so). Everything stays in the user's project; the idea vault keeps
  the structure, not the media.
- Done when: given the clinic insert and the "four bots" reference used on 2026-10-29, the tool returns a structure and a
  frame set from which an AI builds an adapted, brand-specific piece without manual analysis.
- Status (2026-10-29, branch `reference-analysis`): `analyze_reference`, `reference_frames`, the prompt `adapt_reference` and
  the recipe `adapt-a-reference` built (docs/AI.md "References"); on the clinic reel all 8 cuts of the owner's list are
  found within 1.1 frames. Left: OCR of on-screen text, animated motion-graphics changes as scene boundaries, an end-to-end
  adapted piece built by a client AI from the two references.

## Phase 14 - Real devices and apps kit (owner decision, 2026-10-29; first task after the daily usage resets)
Status 2026-10-30: steps 1-4 done for macOS and iPhone (parts `mac` and `phone`, six templates, recipes, tests;
`docs/parts/`). Left: Android, a bundled monospace font, drag and drop / Spotlight / Safari tabs, image and voice
bubbles, phone templates at 16:9, and step 5 beyond the templates (the visual-reviewer "real use" check).
Scenes must look like someone is really using the product: the owner wants "it looks real" to be a default, not a
one-off. Build a reusable kit of real-looking devices and apps for scenes (9:16 and 16:9), our own code and drawings:
1. Bring in the macOS pieces already proven in the ai_challenge kit (`kit/componentes/componentes.py`,
   `kit/estilos/base.css`): menu bar, desktop wallpaper, Safari 18 window (address bar, loading bar, downloads ring),
   Finder (sidebar, icons, list), VS Code, terminal with real output, open / new folder / trust dialogs, context
   menus, the cursor with click ripple. Rewrite them as scene components, in English, scaled for reels too.
2. A real iPhone: titanium frame, side buttons, Dynamic Island, status bar, lock screen with date and time,
   iOS notification with actions, home screen, chat app (bubbles, typing dots, cards inside replies), composer,
   keyboard; tap with ripple. A realistic Android phone later.
3. App shells for the common uses: chat assistant (web and app), mail compose, calendar, CRM board, booking
   form, desktop app window with sidebar, team / org chart, approval card.
4. Motion that sells the realism: cursor paths with ease and click squash, typing with caret, scroll inside a
   window, window open / close, notification drop, button press states, sound cues on each (clic, tic, ventana...).
5. Exposed to any AI through the scene tools (task-scoped: the AI gets parameters and results, not the source),
   one recipe per piece, and the visual-reviewer checklist gets "does it look like real use?".
First user: `estudio-promo/proyectos/08-asistentes-ia/personajes.html` (Safari on macOS, iPhone chat and lock screen,
desktop app window), which shows what is still hand-made.

## Next from the research (P1, build next)
1. Brand kit (`set_brand_kit` / `get_brand_kit`: palette, fonts, logo, banned defaults) read by every scene tool.
2. Scene lint (`lint_scene`: overflow, safe zones, caption clash, contrast, with fix hints).
3. One shared beat timeline (named beats from `scene_brief` used by scenes, sound and review).
4. Skills distribution for every AI client: done for this repo (AGENTS.md + CLAUDE.md) and over MCP (prompts
   `support_takes`, `make_promo`, `class_video`, task-scoped); left: a one-command install of the MCP connection for
   Claude Code, Codex, Gemini CLI and Cursor users.
5. One-call shorts (`find_highlights`, `make_short`).
6. Stock B-roll and TTS (Phase 12).

## Order
Phases 1, 3 and the catalogue are done; 2 and 8 are in progress. Then 9 (any script), 5 (it grows from the scene
vault), 7, 6, 4 step 2. Phase 4 step 1 can start after 2.

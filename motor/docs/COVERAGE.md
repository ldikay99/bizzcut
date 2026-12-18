# Reel Studio - UI vs MCP / REST / CLI coverage

Phase 2 of [PHASES.md](PHASES.md): everything the editor UI can do, any connected AI can do through MCP (the product
for AIs), REST and the `reel` CLI, parameter by parameter. This is the inventory of every user-facing feature of the
editor (web/src/components, web/src/state/actions.ts, web/src/model) and where each one is reachable. How the tools
work: [AI.md](AI.md). Formats: [CONTRACT.md](CONTRACT.md).

Status: **ok** = MCP and REST change every parameter the UI changes, one validated revision per call; **partial** =
reachable but only through a whole-document call, a multi-step workaround or with parameters missing; **missing** = no
MCP door. "before" is `main` on 2026-10-31 (120 MCP tools), "now" is branch `style-edit-coverage` (135 MCP tools).
Every row is also reachable value by value through `describe_item` / `set_params` (rows 94-95).

CLI: a dedicated command where there is one; every MCP tool is also reachable from the CLI with
`reel tool <name> [json | k=v ...]` (an MCP session with the running server), written `tool` below.

How the editor saves: every edit is a local commit and the debounced save sends `PUT /api/projects/:id/plan`,
`PUT .../edl` or `PUT .../words` (with `X-Reel-Version`, `If-Match`, `X-Reel-Summary`). So every UI edit is reachable
over REST through those whole-document routes; the matrix lists the specific routes / tools that change one thing.

## Matrix

| # | feature | UI location | MCP | REST | CLI | before | now | notes |
|---|---|---|---|---|---|---|---|---|
| **Projects and files** |
| 1 | list projects | home | `list_projects` | `GET /api/projects` | `ls` | ok | ok |  |
| 2 | open / create from a server video | project picker | `open_project` | `POST /api/projects` | `open` | ok | ok | media roots and uploads only for a model |
| 3 | upload a project video (any size, resumable) | home upload tile | `start_upload {purpose: "project"}` + signed url, or `upload_chunk` | `POST` / `PATCH` / `HEAD` / `DELETE /api/uploads` | `upload new <file>` | ok | ok | before: REST only; a session bound to projects cannot create one |
| 4 | upload an asset of any size (resumable) | media panel drop | `start_upload` -> signed url PATCH, `upload_chunk` (16 MB), `upload_status`, `cancel_upload` | `/api/uploads` (purpose asset) | `upload <id> <file>` | ok | ok | before: MCP only `add_asset` base64 <= 40 MB; the signed url works with a token that only opens /mcp |
| 5 | import an asset (base64, public url, server file) | media bin | `add_asset`, `import_asset` | `POST .../assets`, `.../assets/import` | `asset` | ok | ok | url: public http(s) only, 500 MB, 60 s |
| 6 | list assets with media state | media panel | `list_assets` | `GET .../assets` | `tool list_assets` | ok | ok |  |
| 7 | delete a project (trash) | home | `delete_project` | `DELETE /api/projects/:id` | `delete` | ok | ok | deleting the source / finals stays owner-only (by design) |
| 8 | trash: list, restore | home | `list_trash`, `restore_project` | `GET /api/trash`, `POST .../restore` | `trash`, `restore` | ok | ok | purge for good: owner-only (by design, not counted) |
| 9 | retry a failed analysis | home | `retry_project` | `POST .../retry` | `retry` | ok | ok |  |
| 10 | transcribe | transcript panel, adding captions | `transcribe` | `POST .../transcribe` | `tool transcribe` | ok | ok |  |
| **Effect clips** |
| 11 | add an effect (library, add menu, drop) | left panel, Ctrl+I | `add_clip`, `edit_clips` add | `POST .../clips`, `POST .../edits` | `add`, `edit` | ok | ok | transitions centred on `at`, `snap` |
| 12 | change any param (inspector field) | inspector | `update_clip`, `edit_clips` update | `PATCH .../clips/:clipId`, `.../edits` | `set` | ok | ok | ranges, enums, colours, media checked |
| 13 | custom params, per-clip `sfx` / `sfx_gain` | inspector "Other params" | `update_clip params` | same | `set` | ok | ok |  |
| 14 | clip name, enabled, row | inspector, E key | `update_clip` `_label` / `enabled` / `track` | same | `set` | ok | ok | `track: "new"` = a new row on top |
| 15 | move / trim times, nudge | timeline drag, Alt+arrows | `move_clip`, `update_clip` start / end | `.../clips/:clipId/move` | `mv`, `set` | ok | ok | time params move along |
| 16 | delete a clip | Del | `remove_clip` | `DELETE .../clips/:clipId` | `rm` | ok | ok |  |
| 17 | split a clip at the playhead | S, Ctrl+K, razor | `split_at {rows}` | `POST .../trim/split_at` | `tool split_at` | ok | ok | keys rebased like the editor |
| 18 | duplicate / copy + paste clips | Ctrl+D, Alt+drag, Ctrl+C/V | `duplicate_clips` | `POST .../clips/duplicate` | `tool duplicate_clips` | ok | ok | before: re-add by hand, and keyframes could not be sent over MCP |
| 19 | edit a param on several clips at once | multi-inspector | `edit_clips` (one op per clip) | `.../edits` | `edit` | ok | ok | one undo step |
| 20 | ripple delete clips (Shift+Del) | timeline | `ripple_delete_clips` | `POST .../clips/ripple-delete` | `tool ripple_delete_clips` | partial | ok | one call, one undo step; space another clip still covers stays |
| 21 | ripple / roll trim of effect clips (B, N), ripple trim to the playhead (Q / W) | timeline tools | `trim_clip {mode: trim / ripple / roll}` | `POST .../clips/trim` | `tool trim_clip` | partial | ok | the neighbours move like in the editor; errors give the allowed range |
| 22 | swap the effect | Styles "Swap ..." cards | `swap_effect`, `edit_clips` swap | `.../edits` | `edit` | ok | ok | editor swap rules |
| 23 | apply a catalog preset | Styles panel, multi "Style" | `apply_preset`, `list_presets` | `.../edits` preset op, `GET /api/catalog` | `edit` | ok | ok |  |
| 24 | save a clip's look as a preset | none yet (new) | `save_preset` | `POST .../presets` | `tool save_preset` | ok | ok | stored per project; per-user store and UI in Phase 4 |
| 25 | list / delete own presets, apply them | none yet | `list_user_presets`, `delete_preset`, `apply_preset "my-..."` | `GET` / `DELETE .../presets` | `tool` | ok | ok | apply works in every preset / swap op |
| 26 | insert a template | templates panel | `apply_template`, `list_templates` | `POST .../template` | `tool apply_template` | ok | ok |  |
| 27 | read a clip with every param | inspector | `get_clip` | `GET .../plan` | `plan --get` | ok | ok | value, default, unit, range |
| **Animation** |
| 28 | opacity | inspector Animation | `update_clip {opacity}` | `.../clips/:clipId` | `set` | ok | ok |  |
| 29 | fade in / fade out (also the handles on clips) | inspector, timeline | `update_clip {fade_in, fade_out}` | same | `set` | ok | ok |  |
| 30 | add / change a keyframe (diamond, lane) | inspector field diamond, keyframe lanes | `set_keyframe` | `POST .../clips/:clipId/keyframes` | `tool set_keyframe` | ok | ok | before: the MCP params schema refused the keyframes object; REST `/edits` took it whole and did not check values |
| 31 | ease of a key (linear, in, out, inout, hold) | key context menu | `set_keyframe {ease}` | same | `tool` | ok | ok |  |
| 32 | move a key | drag a diamond | `move_keyframe` | same (`op: move`) | `tool` | ok | ok |  |
| 33 | delete a key / a track / all | key menu, Del | `remove_keyframes` | same (`op: remove`) | `tool` | ok | ok |  |
| 34 | keys on any numeric param (zoom, size, layer_x/y/scale, frame_*, w, h, amount...) | keyframe lanes | `list_keyframes` (what can be keyed, ranges), `set_keyframes` (whole tracks) | `GET` / `POST .../keyframes` | `tool` | ok | ok | values checked against the catalog range, also in `edit_clips` |
| 35 | copy / paste keys of a row | key menu, Ctrl+C/V | `list_keyframes` + `set_keyframes` | same | `tool` | ok | ok |  |
| **Moving things on the player (stage)** |
| 36 | move / scale positioned effects (text, sticker, callout, tap, captions, lower-third, highlight-box...) | player drag, arrows | `update_clip` x / y / size / pos / anchor / target / side / w / h / angle | `.../clips/:clipId` | `set` | ok | ok | describe_effect `position` names the params |
| 37 | layer transform of face-anchored graphics | player drag | `update_clip` layer_x / layer_y / layer_scale | same | `set` | ok | ok |  |
| 38 | media clip box and crop handles | player drag | `update_clip` x / y / w / h / crop_* | same | `set` | ok | ok |  |
| 39 | push / split framing (pan, corners, divider) | player drag | `update_clip` frame_x / frame_y / frame_zoom / height / ratio | same | `set` | ok | ok | `check_edit` flags a cut-off face |
| 40 | reframe the whole video (plan.framing) | video piece inspector, background drag | `set_framing` | `POST .../framing` | `tool set_framing` | ok | ok | before: `set_settings` dropped `framing` (not in its schema); REST `PUT .../settings` took it unchecked |
| 41 | reset automatic framing of a layout | inspector "Reset to automatic" | `update_clip {frame_x: null, ...}` | same | `set k=` | ok | ok |  |
| **Rows** |
| 42 | add a row | "+ Row" | `add_row`, `edit_clips` add_row | `.../edits` | `edit` | ok | ok |  |
| 43 | rename / reorder a row | row menu, F2, Alt+arrows | `update_row {name, to}` | `.../edits` | `edit` | ok | ok |  |
| 44 | hide / lock / mute / solo a row | row header | `update_row` | `.../edits` | `edit` | ok | ok |  |
| 45 | delete a row with its clips | row menu | `remove_row {delete_clips}` | `.../edits` | `edit` | ok | ok |  |
| 46 | gain of an audio row | row header | `update_row {gain_db}` | `.../edits` | `edit` | ok | ok |  |
| 47 | mute / gain of the beds (Voice, Music, SFX) | bed lane headers | `set_audio_beds` | `POST .../audio/beds` | `tool set_audio_beds` | ok | ok | before: `update_row` refused "voice" / "music" / "sfx" |
| **Footage pieces (V1 / A1)** |
| 48 | split a piece | S on V1 | `split_at` | `.../trim/split_at` | `tool` | ok | ok |  |
| 49 | trim a piece edge (lift or ripple) | V / B tools, Q / W | `trim_piece` | `.../trim/trim_piece` | `tool` | ok | ok |  |
| 50 | lift / ripple delete pieces | Del, Shift+Del | `lift_pieces`, `ripple_delete_pieces`, `delete_range` | `.../trim/*` | `tool` | ok | ok |  |
| 51 | reorder / slide a piece into a gap | drag | `move_piece`, `set_piece` | `.../trim/*` | `tool` | ok | ok |  |
| 52 | place a piece by both ranges, slip (Y) | piece inspector, slip tool | `set_piece {in, out, start}` | `.../trim/set_piece` | `tool` | ok | ok |  |
| 53 | roll edit (N) | roll tool | `roll_pieces {piece, to / delta}` | `POST .../trim/roll_pieces` | `tool roll_pieces` | partial | ok | one call, one undo step (cut + plan + words) |
| 54 | close one gap / all gaps | gap menu, Del on a gap | `close_gaps {rows: ["footage"]}` | `.../trim/close_gaps` | `tool` | ok | ok |  |
| 55 | remove the suggested dead air | V1 header badge | `list_pieces` + `ripple_delete_pieces` | `GET .../pieces` + trim | `tool` | ok | ok |  |
| 56 | voice of a piece: gain, mute, offset | Voice piece inspector, unlinked drag | `set_piece_audio` | `POST .../pieces/audio` | `tool set_piece_audio` | ok | ok | before: only `set_edl` with every piece sent back |
| 57 | replace the whole cut | (edl save) | `set_edl` | `PUT .../edl` | `edl --set` | ok | ok |  |
| **Media clips (several videos, photos, sounds)** |
| 58 | place a file with a layout | media panel, drops | `place_media` | `POST .../media` | `tool place_media` | ok | ok |  |
| 59 | both ranges (timeline / file) | range fields | `set_media_range` | `POST .../media/range` | `tool` | ok | ok |  |
| 60 | sync by sound, nudge the offset | media panel | `sync_media`, `update_clip {offset}` | `POST .../media/sync` | `tool` | ok | ok |  |
| 61 | switch the main picture / main video in a corner | bin actions | `switch_source`, `place_media` (the source) | `POST .../media/switch` | `tool` | ok | ok |  |
| 62 | look and sound of a media clip | media inspector | `update_clip` radius / border / shadow / crop / fit / bg / volume / mute / match / speed | `.../clips/:clipId` | `set` | ok | ok |  |
| **Captions and words** |
| 63 | add captions | add menu, transcript panel | `add_clip {fx: "captions"}` | `.../clips` | `add` | ok | ok |  |
| 64 | caption style | inspector, Styles | `update_clip`, `apply_preset`, `save_preset` | `.../edits`, `.../presets` | `set` | ok | ok |  |
| 65 | caption position and size | player drag | `update_clip {y, size}` | same | `set` | ok | ok |  |
| 66 | correct a word (text, timing) | transcript panel | `edit_words` | `PATCH .../words` | `tool edit_words` | ok | ok | before: `set_words` with the whole list |
| 67 | words to a kinetic / text clip | transcript panel | `get_transcript` + `add_clip {text, times}` | same | `add` | ok | ok |  |
| 67b | caption file (SRT / VTT, any script) | - | `export_captions {id, format}` | `GET .../captions.srt` / `.vtt`, `POST .../captions` | `captions` | ok | ok | chunks like the captions effect (CJK / Thai words join without spaces) |
| **Fonts (any language)** |
| 91 | pick any catalogue font (search by name, category, script, weight) | inspector font field | `search_fonts` + `update_clip {font: "Family:700"}` | `GET /api/fonts`, `GET /api/fonts/file?ref=` | `fonts search` | ok | ok | 1,959 families; fallback per script is automatic |
| 92 | the project's own fonts (upload, list, remove, use) | font field, Your fonts | `add_project_font`, `list_project_fonts`, `remove_project_font` | `GET` / `POST` / `DELETE .../fonts` | `fonts add` / `fonts rm` | ok | ok | `user:<name>`; ttf / otf / woff / woff2 up to 20 MB, validated |
| 92a | emojis and stickers of our own library (search, both styles, recolour, entrance) | Effects tab > Emojis (drag to the timeline), inspector emoji field | `search_emojis`, `list_emojis` + `edit_clips` add `fx: "emoji"` | `GET /api/emojis`, `/api/emojis/search`, `/api/emoji-previews/:file` | `emojis`, `emojis search` | ok | ok | the editor also reads `/api/emojis/draw` (drawings for the live preview, 24 per request) |
| 93 | the project's brand kit (name, palette, fonts, logo, tone, banned defaults, caption style, CTA, language) | Brand tab | `get_brand_kit`, `set_brand_kit` (merge / `replace` / `clear`) | `GET` / `PATCH` / `PUT` / `DELETE .../brand` | `brand` | ok | ok | read by `scene_brief`, `build_scene`, caption / text add ops and `check_edit`; per project (a per-user default comes with accounts) |
| **Sound and look of the whole video** |
| 68 | colour grade | Grade section of the Media panel | `set_settings {grade}`, `set_params {settings.grade}` | `PUT .../settings` | `settings grade=` | ok | ok |  |
| 69 | loudness, ceiling | audio panel | `set_settings` | same | `settings` | ok | ok |  |
| 70 | automatic sound design on / off | audio panel | `set_settings {sfx}` | same | `settings sfx=` | ok | ok |  |
| 71 | choose the music | audio panel | `list_music`, `set_music {file}` (or `set_settings music`) | `GET /api/music`, `PATCH .../music` | `settings music=` | ok | ok |  |
| 72 | music arrangement (under_voice, duck, carve, hits, drops, ending; engine keys duck_*, build(s), stops, riser) | audio panel | `set_music` (key by key, checked), `set_params {music.* / audio.*}` | `PATCH .../music` | `tool set_music` | ok | ok | before: `set_settings music` replaced the whole object, nothing checked |
| 73 | voice processing (preset, denoise, de-reverb, de-ess, de-plosive, mud, compress, pauses, hpf, de-click, voice LUFS / ceiling) | audio panel | `set_voice_audio`, `set_params {music.* / audio.*}` | `PATCH .../audio/voice` | `tool set_voice_audio` | ok | ok | before: `set_settings audio` replaced the whole object, unchecked |
| 74 | voice looks (`voice_fx`), free sounds (`sounds`), rider, room tone, crossfade | none (engine only) | `set_voice_audio` | same | `tool` | ok | ok | more than the UI offers |
| **Versions and history** |
| 75 | list versions | version switcher | `list_versions` | `GET .../versions` | `versions` | ok | ok |  |
| 76 | duplicate a version | switcher | `create_version {from}` | `POST .../versions` | `versions new` | ok | ok |  |
| 77 | rename | switcher | `rename_version` | `PATCH .../versions/:v` | `versions rename` | ok | ok |  |
| 78 | set as default | switcher | `activate_version` | `POST .../activate` | `versions use` | ok | ok |  |
| 79 | delete | home | `delete_version` | `DELETE .../versions/:v` | `versions rm` | ok | ok |  |
| 80 | work on a version | switcher (per tab) | `version` arg on every tool | `?version=`, `X-Reel-Version` | `--version` | ok | ok |  |
| 81 | undo / redo | Ctrl+Z / Ctrl+Y | `undo`, `redo` | `POST .../undo`, `.../redo` | `undo`, `redo` | ok | ok |  |
| 82 | history list, restore a revision | history panel | `history`, `revert` | `GET .../history`, `POST .../revert` | `history`, `revert` | ok | ok |  |
| **Output** |
| 83 | exact frame | player, export menu | `still` | `POST .../still` | `still` | ok | ok |  |
| 84 | draft preview | export menu | `preview` | `POST .../preview` | `preview` | ok | ok |  |
| 85 | final render of a version | export dialog | `render` | `POST .../render` | `render` | ok | ok |  |
| 86 | export with a preset / custom options | export dialog | `export {preset, options}` | `POST .../export` | `export` | ok | ok |  |
| 87 | list export presets | export dialog | `list_export_presets` | `GET /api/export/presets` | `presets` | ok | ok | before: MCP only listed the names inside the `export` description |
| 88 | download finals and exports | export dialog, jobs popover, version cards | `list_downloads {job_id}` -> signed url | `GET .../downloads`, signed `/media/...` | `downloads`, `download` | ok | ok | before: relative urls that need the bearer token; a token that only opens /mcp could not download at all |
| 89 | job status, cancel | jobs popover | `job_status`, `cancel_job` | `GET` / `DELETE /api/jobs/:id` | `job`, `cancel` | ok | ok |  |
| 90 | list recent jobs | jobs popover | `list_jobs {id?, active?}` | `GET /api/jobs` | `tool list_jobs` | partial | ok | only the jobs of the caller's projects |

| **Control by path, suggested cuts, styles** |
| 94 | every editable value of an item with its range (the inspector, the audio panel, a row header, a piece, a word as a whole) | inspector, audio panel, row headers | `describe_item {item}` | `GET .../items?item=` | `tool describe_item` | partial | ok | before: `get_clip` for clips only; settings, rows, beds, music and voice spread over tools with no ranges |
| 95 | change values of several kinds at once in one undo step (clip params and keys, rows, beds, settings, framing, music, voice) | every panel | `set_params {set: {path: value}, ops?}` | `POST .../params` | `tool set_params` | partial | ok | before: one tool per kind, one undo step each |
| 96 | change a clip's start keeping its keyframes in time (inspector Start field) | inspector | `set_params {clips.<id>.start}`, `trim_clip` | `POST .../params`, `.../clips/trim` | `tool` | partial | ok | `update_clip start` keeps the keys relative (unchanged, documented) |
| 97 | suggested cuts of a raw take: retakes, false starts, fillers, talking to yourself, alternate hooks | Transcript tab > Suggested cuts (new) | `find_retakes`, `cut_retakes {ids, mode}` | `GET .../retakes`, `POST .../retakes/cut` | `tool` | missing | ok | new: nothing is cut until chosen ids are applied; the editor ticks, previews the joins and cuts through the REST doors |
| 98 | editing styles: measure from references, read from an edit, correct, teach rules, apply (or into a new version) | none yet | `measure_style`, `style_from_project`, `list_styles`, `get_style`, `update_style`, `delete_style`, `apply_style` | `/api/styles`, `.../styles/measure`, `.../styles/from-project`, `.../styles/apply` | `tool` | missing | ok | new: per user (tenant); no editor panel yet |
| 99 | best moments of a long video for shorts | none | `find_highlights` | `GET .../highlights` | `tool find_highlights` | missing | ok | new: a shortlist to judge; each short is its own project (see "Still open") |

Not counted (no user-facing edit, or kept off MCP on purpose):
- UI-local state: selection, snapping and the snap targets, timeline zoom / follow, loop in / out, playback, the voice
  link / unlink switch (relinking writes `audio_offset: 0`, item 56), the save badge.
- Player internals the AI does not need: live soundtrack manifest, preview meta / matte / clips, waveform, filmstrips,
  effect thumbnails (the AI looks with `still`, `grab_frame` and `preview`).
- Owner-only by design (VISION 4, AI.md "MCP security model"): deleting the source video or the finals, purging the
  trash, opening any server path, app settings.
- Not in the UI either: project rename, transcription language, segment `j_cut` / `l_cut` (the contract describes them,
  but `checkEdl` drops them on save today), markers.

Tools only an AI needs (no UI counterpart): `get_timeline`, `find_phrase`, `grab_frame`, `check_edit`, `list_effects`
search, `describe_effect`, `get_guide`, `list_pieces`, `cut_silences`, `cut_phrase`, `keep_only`.

## Counts

| | ok | partial | missing | total |
|---|---|---|---|---|
| before (main 2026-10-31, 120 tools) | 91 | 7 | 3 | 101 |
| now (style-edit-coverage, 135 tools) | 101 | 0 | 0 | 101 |
| earlier: main before phase 2 (71 tools) | 66 | 14 | 10 | 90 |

Nothing is partial or missing on MCP any more. What is still open, and why:
- Each short of a long video is its own project: a project is one cut of one video file, so `find_highlights` shortlists
  the moments and the user brings the video again for each short (then `keep_only`). A server-side "new project from the
  same video" is the next step.
- Hook variants (alternate hooks found by `find_retakes`) need a cut of their own for the same reason.
- The editor has no panel yet for styles (MCP, REST and CLI only); user presets are not shown in the
  Styles panel yet (Phase 4).
- `j_cut` / `l_cut` exist in the contract but are not editable anywhere.

## Scenes (no editor UI yet: MCP, REST and CLI only)

| feature | MCP | REST | CLI | notes |
|---|---|---|---|---|
| the scene guide by topic | `get_scene_guide` | `GET /api/scenes/guide?topics=` | `tool get_scene_guide` | topics: contract, workflow, render, review, lint, captions, timing, place |
| templates (descriptions, no source) | `list_scene_templates` | `GET /api/scenes/templates` | `tool list_scene_templates` | |
| facts of a stretch | `scene_brief` | `POST .../scenes/brief` | `tool scene_brief` | |
| build a scene (with its layout lint) | `build_scene` | `POST .../scenes/build` | `tool build_scene` | returns `lint` (geometry: errors and warnings) |
| lint a built scene | `lint_scene` | `POST .../scenes/lint` | `lint <id> <scene> [--geometry] [--platforms ...]` | layout at 4 samples / s + contrast at the beats; issues with the param to change; exit code 2 on errors |
| the scene's sounds on its placed clip | `scene_sound` | `POST .../scenes/sound` | `tool scene_sound` | |

## Usage recording and limitations (Phase 5; no editor UI, nothing readable by clients)

| feature | MCP | REST | CLI | notes |
|---|---|---|---|---|
| say what could not be done | `report_limitation {what, kind?, tool?}` | none | `tool report_limitation` | optional; answers `{recorded: true}`; stripped of personal data, at most 30 per hour per client |
| every call recorded (tool, timing, status, stripped params, friction signals) | all tools (sound-pack tools excepted) | all `/api` routes of AI clients (not the editor's, not `/api/events`, `/api/health`, `/api/openapi.json`) | through MCP / REST | docs/CONTRACT.md "Idea vault"; owner-only files, no route or tool reads them |
| the owner's report | none (by design) | none (by design) | `vault report [--since] [--format md\|json] [--dir]`, `scripts/vault-report.sh --host=` | local: reads the state dir |

## New in this phase (21 MCP tools, 13 REST routes, 5 CLI commands)

| area | MCP | REST | CLI |
|---|---|---|---|
| big uploads | `start_upload`, `upload_chunk`, `upload_status`, `cancel_upload` | signed `PATCH` / `HEAD` / `GET` / `DELETE /api/uploads/:id?use=upload&exp=&sig=` | `upload` |
| keyframes | `list_keyframes`, `set_keyframe`, `set_keyframes`, `move_keyframe`, `remove_keyframes` | `GET` / `POST /api/projects/:id/clips/:clipId/keyframes` | `tool` |
| user presets | `save_preset`, `list_user_presets`, `delete_preset` | `GET` / `POST /api/projects/:id/presets`, `DELETE .../presets/:presetId` | `tool` |
| sound | `set_audio_beds`, `set_voice_audio`, `set_music`, `set_piece_audio` | `POST .../audio/beds`, `PATCH .../audio/voice`, `PATCH .../music`, `POST .../pieces/audio` | `tool` |
| editing | `set_framing`, `edit_words`, `duplicate_clips` | `POST .../framing`, `PATCH .../words`, `POST .../clips/duplicate` | `tool` |
| output | `list_downloads`, `list_export_presets` | `GET .../downloads`, signed `GET /media/:id/@final/:v` / `@exports/:file` | `downloads`, `download` |
| any tool | | | `tools`, `tool <name>` |
| emojis and stickers | `list_emojis`, `search_emojis` | `GET /api/emojis`, `GET /api/emojis/search`, `GET /api/emoji-previews/:file`, `GET /api/emojis/draw` | `emojis` |
| fonts and captions (any script) | `search_fonts`, `list_project_fonts`, `add_project_font`, `remove_project_font`, `export_captions` | `GET /api/fonts`, `GET /api/fonts/file`, `GET` / `POST` / `DELETE .../fonts`, `GET .../fonts/file`, `GET .../captions.srt` / `.vtt`, `POST .../captions` | `fonts`, `captions` |

Brand kit (research P1 item 1): 2 MCP tools (`get_brand_kit`, `set_brand_kit`), 4 REST routes (`GET` / `PATCH` / `PUT` /
`DELETE /api/projects/:id/brand`), 1 CLI command (`brand`) and the editor's Brand tab (row 93; docs/AI.md "Brand kit").

Also: `edit_clips` / `add_clip` / `update_clip` params accept the `keyframes` object, and keyframe values are checked
against the param range everywhere (`edit_clips`, `/edits`, `set_plan`); `add_clip` / `update_clip` with
`track: "new"` return the clip (they returned null).

Recipe tests (server/test/recipes.test.ts, MCP only, no engine): a hook with a title, a crash zoom on the first cut and
a keyframed slow zoom (plus duplicating the crash zoom onto the next cut); captions restyled, moved, a word corrected,
the look saved and reused on a second row; B-roll uploaded in chunks, placed as a PiP with fades, a keyframed opacity
and a growing box; export, render and download links (with a token that only opens /mcp, the signed links open their
one file or upload and nothing else); sound and picture (beds, voice, music arrangement, framing, the voice of a piece).

## New on branch style-edit-coverage (15 MCP tools, 14 REST routes)

| area | MCP | REST | CLI |
|---|---|---|---|
| control by path | `describe_item`, `set_params` | `GET /api/projects/:id/items`, `POST .../params` | `tool` |
| timeline gestures and jobs | `ripple_delete_clips`, `trim_clip`, `roll_pieces`, `list_jobs` | `POST .../clips/ripple-delete`, `POST .../clips/trim`, `POST .../trim/roll_pieces` | `tool` |
| suggested cuts and shorts | `find_retakes`, `cut_retakes`, `find_highlights` | `GET .../retakes`, `POST .../retakes/cut`, `GET .../highlights` | `tool` |
| styles | `measure_style`, `style_from_project`, `list_styles`, `get_style`, `update_style`, `delete_style`, `apply_style` | `GET /api/styles`, `GET` / `PATCH` / `DELETE /api/styles/:style`, `POST .../styles/measure`, `.../styles/from-project`, `.../styles/apply` | `tool` |

Recipe tests added (server/test/recipes.test.ts, MCP only): a raw take cleaned of its retakes (find, judge, suggest, apply)
then captions, grade, voice, beds, framing and a row name set in one `set_params` call and taken back with one undo; a style
read from an edit and applied to a clean new version, with ripple delete, ripple trim and a roll of the footage. Attack
tests: another tenant never lists, reads, changes or applies a style; `set_params` refuses music and images from another
tenant, a server path or a url; `measure_style` refuses files outside the project; every new tool that names a project
refuses another tenant's (the MCP family sweep).

Listening (no UI counterpart: what a model cannot do by ear; docs/AI.md "Listening"): 7 MCP tools (`check_sound`,
`listen_timeline`, `listen_describe`, `listen_match`, `listen_find`, `listen_compare`, `get_sound_guide`), the prompt
`fix_sound`, 2 REST routes (`POST /api/projects/:id/listen/:cmd`, `GET /api/sound-guide`), the CLI through `tool`, and
the chat's `check_sound`; the engine's export adds the same check of the written file to its result (`sound`).

## Sound design and sound libraries (branch `sfx-placement`: 8 MCP tools, 7 REST routes, CLI through `tool`)

| area | MCP | REST | CLI |
|---|---|---|---|
| frame-exact sound design | `sfx_moments`, `sfx_place`, `sfx_verify`, `sfx_clear`, `get_sfx_guide` | `GET .../sfx/moments`, `POST .../sfx/place`, `GET .../sfx/verify`, `DELETE .../sfx` | `tool` |
| the user's sound library | `sound_library_import`, `sound_library_search` | `POST .../sound-libraries/:library`, `GET .../sound-libraries/:library/search` | `tool` |
| the CC0 interface set | `list_interface_sounds` | `GET /api/ui-sounds` | `tool` |

## Objects and depth (branch `objects-depth`: 6 MCP tools, 9 REST routes, CLI through `tool`)

| area | MCP | REST | CLI |
|---|---|---|---|
| cut out and follow an object from a point or a box | `track_object` | `POST /api/projects/:id/objects` | `tool` |
| the tracked objects (on screen at t, with boxes) | `list_objects` | `GET /api/projects/:id/objects[?t=]` | `tool` |
| a still with the objects outlined | `see_objects` | `GET /api/projects/:id/objects/see?t=` | `tool` |
| forget an object / whether find_space protects it | `remove_object {object, protect?}` | `DELETE` / `PATCH /api/projects/:id/objects/:object` | `tool` |
| depth at a moment (layers, person, objects, a still) | `depth_at` | `GET /api/projects/:id/depth?t=` | `tool` |
| the task guide (track, hide, behind, highlight, depth, photo) | `get_object_guide` | - | `tool` |
| the AI view's outlines (editor only) | - | `GET /api/projects/:id/objects/frames?from&to` | - |
| the live preview's masks and depth maps (editor only) | - | `GET .../objects/:object/atlas`, `GET .../depth/atlas?from&to`, `GET .../depth/still?path=` | - |

The effects that use them are ordinary clips (`add_clip`, `edit_clips`, `set_params`, keyframes): `object-hide`,
`object-spotlight`, `object-outline`, `object-sticker`, `object-front`, `depth-focus`, `depth-front`, `photo-depth`;
every parameter is in the catalog (`describe_effect`) and drawn live in the editor like in the export. The editor has no
tracking UI yet: the AI tracks, the user sees the outlines in the player's AI view (the person button) and the effects
in the timeline. Every route and tool that names a project refuses another tenant's (the REST and MCP family sweeps of
`server/test/attack.test.ts` include them); answers carry no server paths.

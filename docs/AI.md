# Driving Reel Studio from a connected model or a script

Any model or program can edit a video the way a person does in the editor: find out which effects exist and what
each one is for, read the video (cut points, transcript, frames), add / change / swap / remove clips with
validation, and look at the result. Three doors, one service layer:

| door | where | notes |
|---|---|---|
| MCP | Streamable HTTP at `/mcp` on the server, or stdio with `reel mcp` | tools below; `instructions`, the `guide://editing` resource and the `edit_video` prompt explain the workflow |
| REST + OpenAPI 3.1 | `GET /api/openapi.json` | every route below is in the spec (operationIds match the tool names) |
| `reel` CLI | `pnpm reel <command>` in `server/` | talks to the running server (`REEL_URL`, `REEL_TOKEN`) |
| AI chat in the editor | `POST /api/projects/:id/chat` (the editor's Chat tab) | the server runs a model with a curated set of the MCP tools for the signed-in user on one project - see "AI chat in the editor" |

**Connecting from another machine.** A server answers calls without a token only from its own machine. From
anywhere else send the token you were given: `Authorization: Bearer <token>` (MCP clients: the `headers` of the
server entry), or `X-Reel-Token: <token>` when a proxy's basic auth already uses the Authorization header. A token in
a URL (`?token=`) is refused. A tenant's token (a client of a shared server) reaches that tenant's projects only:
others answer "not found". Limits of your account: `GET /api/quota`; over a limit you get 413 (bytes: upload size,
storage) or 429 (jobs at once, export minutes, scene builds) with `quota`, `limit` and `used` in the answer.

**Paths.** No answer names a server folder: a file is shown as `<root>:/<path inside it>` (`media:/clip.mp4`,
`uploads:/talk.mp4`, `library:/music/song.mp3`, `tenants:/acme/uploads/x.studio/assets/logo.png`). Use these names
as they are - in plans, `media` params, `preview/file?path=`, `import_asset {path}` - the server maps them back. Files
of your project are best given by their name inside it (`assets/logo.png`).

Every edit goes through the same path as the editor (`ProjectStore.updatePlan`: project lock, validation, a history
revision, the active version's file, a live event to open editors). Nothing writes plan files directly, so undo,
redo, revert and versions work the same for edits made here.

## Time, values, positions

- **Edit time.** Every time is seconds on the timeline of the cut video (0 = its first frame): clip `start` / `end`,
  a transition's `at`, `times`, `ticks`, `"@t"` frame references. Only `set_edl` uses source time. Params the
  catalog marks `"relative": true` count from the clip start (today: `apple-toggles` `ticks`).
- **Values.** Params are strings or numbers. Booleans are `"1"` / `"0"` (true / false are accepted and stored as
  `"1"` / `"0"`). Lists and multi-line text use `|`; some items are `value::label`. A param set to `null` in an
  update is removed (back to its default).
- **Colours.** `#RRGGBB`, or `#RRGGBBAA` for a semi-transparent colour (`80` = about half). Also `#RGB`, `#RGBA`,
  `rgb()`, `rgba(r, g, b, 0.5)`, `white`, `black`, `transparent` (docs/CONTRACT.md "Colour values").
- **Media** (`images`, `source`, `file`): items separated by `|`: `@12.4` = this video's frame at 12.4 s (cards
  with `live=1` play from there), `C:/clips/b.mp4@3` = another clip from 3 s, an image file, or a folder. Files the
  user gives are added first with `add_asset` (or the resumable upload); relative names are looked up in the project's
  `assets/` folder and saved as absolute paths.
- **Position.** Every graphic can be placed; x / y are fractions of the frame (0,0 = top-left, 1,1 = bottom-right).
  Effects with a position of their own: `text` / `counter` `pos=custom` + `x`/`y` + `size`; `sticker` / `emoji`
  `anchor=custom` + `x`/`y` + `size` + `angle`; `callout` `target=point` + `x`/`y` + `size`; `media` `layout` unset +
  `x`/`y`/`w`/`h` + `angle` (degrees, counter-clockwise); `tap` `x`/`y`; `captions` `y` + `size`; `highlight-box` `x`/`y`/`w`/`h`. Every other graphic
  (kinetic, lower-third, headline-box, messages, comment-box, refs, todo, orbit, noise, lineup, led-sign, ...) is laid
  out automatically and then takes the layer transform `layer_x`, `layer_y` (fractions, + = right / down: `layer_y`
  -0.25 lifts it a quarter of the frame, off the face) and `layer_scale` (about the frame centre).
  `plan.framing {zoom, x, y}` (`set_framing`) reframes the whole base video. Every effect's `position` in the catalog says which model it uses.
- **Push / split layouts.** `frame_x` / `frame_y` / `frame_zoom` move the video in the space the layout leaves it.
  Pop-out: `pop_out: "1"` (+ optional `pop_height`, default 0.07 of the frame height) lifts the person so the top of
  the head rises over the panel edge, cut out of the room - on `split-screen` (layout top-bottom, me second),
  `split-headline`, `refs` mode=push and `media` layout top; ignored elsewhere. `split-screen` moves / zooms its
  reference with `ref_x` / `ref_y` (fractions of the frame) and `ref_zoom` (1 = fills the pane, below 1 the whole
  picture on `bg`). Look at a still after setting them.

## The self-describing catalog

`python -m studio catalog --json` (served as `GET /api/catalog`, `catalog://effects`) gives every effect with the
fields of docs/CONTRACT.md plus (studio/catalog_guide.py):

| field | meaning |
|---|---|
| `purpose` | one sentence: what the effect is for |
| `use_when` / `avoid_when` | when to pick it, when not to (the user's editorial rules included) |
| `status` | `recommended` / `ok` / `sparingly` / `rejected` (the user asked never to use it), with `instead` |
| `intents` | words a request may use for it (English and Spanish), used by the search |
| `depth` | where it draws relative to the person: `behind`, `front`, `mixed`, `full-frame`, `camera`, `cut` |
| `position` | `{model: cut / camera / full-frame / layer / params / auto, params, how}` |
| `duration` | `{min, typical, max}` seconds |
| `media` | params that take images or clips, what they accept, one item or a list, an example |
| `example` | a clip that works as is (`{fx, start, end, params}`) |
| param `help`, `unit`, `role` | a sentence (label, note, range or options, default), a unit (`fraction of the frame width`, `s (edit time)`, `px at 1080 wide`...), and `content` / `style` / `position` / `timing` / `media` |
| param `option_help` | what each option of an enum does (pos, anchor, target, mode, anim...) |

The catalog's top-level `guide` holds the rules above (time, values, colours, media, position, lanes, generic clip
keys) and the editorial rules. Presets (`presets: [{id, label, group, params}]`) restyle a clip.

## Workflow

1. **Read** - `get_timeline` (duration, cut points with the transition on each, shots with their text, sentences,
   the clips of every lane, stretches with no graphic); `get_transcript` / `find_phrase` for exact word times;
   `grab_frame` to look at the shots (where the face is, where the empty space is, which moments make good cards).
2. **Choose** - `list_effects {search: "<what to show>"}` ranks effects for the request (rejected ones hidden);
   `describe_effect` gives everything about one effect, including a working example and the effects it can be
   swapped to.
3. **Edit** - `edit_clips {ops: [...]}`: one batch = one revision = one undo step, all or nothing. Single-op
   shortcuts: `add_clip`, `update_clip`, `move_clip`, `remove_clip`, `swap_effect`, `apply_preset`.
   Rows: several rows per kind (`list_rows`); inside a group a higher row draws on top. To stack two graphics (or two
   camera moves, two caption styles) on purpose, put one on its own row: `track: "new"` on an add, or an `add_row` op
   with a `ref` used as `track` by later ops. `update_row` renames / restacks / hides, `remove_row` removes an added row
   (`delete_clips: true` when it has clips; undo brings them back). Row tools only change this project's edit.
4. **Verify** - `check_edit` (problems, warnings, cuts without a transition, missing basics), then `still` at the
   middle of each new clip and look at the image. `preview` renders the whole draft.

### Validation (edit_clips and every edit tool)
Errors stop the batch (nothing is saved) and each one says how to fix it:
- unknown effect or param -> `did you mean "amount"?` plus the effect's params;
- number out of range -> `amount = 9 is out of range: allowed 0.2 to 1.5, default 0.7`;
- enum -> the options with what each does; colour -> the accepted formats; boolean -> `"1"` / `"0"`;
- a row of another group (a sticker on a camera row) or an unknown row -> the rows there are; clip past the end of
  the video -> the duration;
- a transition off a cut -> `the nearest cut is at 6.8 s` and the closest cuts (`snap: true` moves a near miss onto
  the cut; a transition given only `params.at` is centred on it);
- times outside the clip (`at` must be inside it), `@t` outside the video, media files that do not exist
  (-> `add_asset`), bad keyframes, a clip id that does not exist (with the closest ids).
Warnings never block: two graphics at once (not for clips stacked on rows of their own), captions over text, two camera moves or transitions overlapping, a
rejected effect (with what to use instead), an unusual length. `force: true` turns unknown params, other lanes and
off-cut transitions into warnings. Problems already in a clip before an update (older params) are only warnings.
`dry_run: true` checks without saving. Without the engine catalog (fallback) only effect names are checked.

`move` (and `move_clip`, `POST .../clips/:clipId/move`) shifts the clip's absolute time params (`at`, `times`,
`ticks`) with it. `swap` (and `update_clip` with a new `fx`) follows the editor's swap rules (docs/CONTRACT.md):
id, timing, enabled, name, opacity / fades, sound keys and opacity keyframes stay; content (text, title, labels,
images, times) moves to the new effect's param of the same meaning, params whose name means something else there
(an app name, a big number) never carry over, content the new effect cannot use waits in the UI-only `_kept` and
comes back on a later swap; sample content, style params and unknown leftovers are dropped. Titles and overlays
trade rows (onto a row of the new kind about as high as the clip's row, unless the clip was placed on the other kind
on purpose or that row is locked); an effect of an unrelated kind takes its own row.

## Editorial rules (the user's)
- The hook (first ~6 s) is the strongest part: show examples of what is coming (`refs` mode push live 1 with `@t`
  clips of later shots, or `orbit` of `@t` cards), not just a headline.
- One graphic layer at a time; leave clean seconds between strong moments.
- Captions only where nothing else is on screen, never repeating text that is already shown.
- A transition on every cut, chosen by what the cut does: `zoom-in` (rush into a problem / example), `zoom-through`
  (into a cutaway or a new idea), `zoom-out` (reveal), `crash-zoom` (punch line), `shake-cut` (big number),
  `light-leak` / `blur-dissolve` (soft topic change), `flash` (reveal), `dip` black (chapter / time jump),
  `spin-zoom` at most once per video.
- Rejected, never used unless asked by name: `whip`, `push-transition`, `slide` (they leave a line across the
  frame), `the-bill`.
- Never cover the face. Small labels (callout, sticker text, tap) never sit behind the person: put them in the
  empty space you saw with `grab_frame`, then check with `still`.
- References go where the person leaves empty space; pushing the video down to make room (`refs` mode push,
  `split-headline`) works well. Graphics must fit what is said at that moment. Real numbers only when the user
  gives them.

## MCP tools

| tool | what it does |
|---|---|
| `list_projects`, `open_project`, `get_project`, `retry_project`, `delete_project`, `list_trash`, `restore_project` | projects |
| `get_plan`, `set_plan` | the whole plan (set_plan is checked like edit_clips, all or nothing; prefer edit_clips) |
| **`edit_clips`** | batch of add / update / move / remove / swap / preset / add_row / update_row / remove_row ops, validated, one undo step, `dry_run`, `force`, `snap` |
| `list_rows`, `add_row`, `update_row`, `remove_row` | the timeline's rows (several per kind, a higher row draws on top): list, add, rename / move / switch, remove |
| `add_clip`, `update_clip`, `move_clip`, `remove_clip` | one op each (same validation) |
| **`swap_effect`** | turn a clip into another effect in place, optional preset and params |
| **`apply_preset`** | restyle a clip with a preset of its effect |
| **`get_clip`** | one clip with every param: rendered value, set or default, unit, range, meaning |
| **`check_edit`** | the whole edit against the catalog and the rules, cuts without a transition, suggestions |
| `set_settings` | grade, sfx, loudness, ceiling, music, audio, framing |
| **`list_effects`** | the catalog one line per effect; `search` by intent, filters by category / lane / status |
| **`describe_effect`** | everything about one effect (see the catalog fields) + generic params, presets, swap targets |
| **`list_presets`** | presets of an effect, by group |
| **`get_guide`** | this guide (workflow, formats, rules, examples) and the catalog rules |
| `list_templates`, `apply_template`, `list_music` | templates and music |
| `get_transcript` | sentences and words with edit-time start / end |
| **`find_phrase`** | when a word or phrase is said (accents, case and near spellings tolerated) |
| **`get_timeline`** | cuts with their transition, shots, sentences, clips per row, the rows, free stretches |
| `set_words`, `set_edl` | correct caption words; replace the whole cut (source time, edit order, a job: send back each piece's `gap_before` / `audio_offset` / `gain_db` / `mute_audio` or they are lost; for a few pieces use the trim tools) |
| **`list_pieces`** | the footage pieces of the cut: index, edit and source start / end, suggested_remove, the words said in each |
| **`split_at`**, **`delete_range`**, **`ripple_delete_pieces`**, **`lift_pieces`**, **`trim_piece`**, **`set_piece`**, **`move_piece`**, **`keep_only`** | cut the video like an editor (edit time; ripple or lift; one undo step each; `dry_run`) - see "Trimming the cut" |
| **`cut_silences`**, **`cut_phrase`** | pauses between words / a phrase that is said: `mode: "suggest"` (default, writes nothing) or `"apply"` |
| `close_gaps` | pull the effect clips of rows together; `rows: ["footage"]` closes the gaps between the video pieces (ripple) |
| **`grab_frame`** | frames of the video without effects as images, with their `@t` refs |
| **`add_asset`**, **`list_assets`** | put an image / clip / LUT (base64, public url, or a file of the server's media folders) into the project, get the path for params; list_assets gives each video / photo / sound its kind, length, size, sound and state |
| **`import_asset`** | the same import, waiting until the file is probed (kind, length, size): ready for place_media |
| **`place_media`** | a video / photo / sound of the project on a video row with a layout (PiP corners, split, side by side, full) or a box, look, sound; `start` / `end` on the timeline, `in` / `out` of the file; `sync` lines a second recording up by sound |
| **`set_media_range`** | a media clip by its two ranges: `start` / `end` on the timeline, `in` / `out` of its file (speed kept: a new out changes the end) |
| **`sync_media`** | offset of a recording against the main video by sound (file time = source time + offset); applies it to a media clip |
| **`switch_source`** | another recording full frame for a section (synced, muted: the main voice goes on), or back to the main video |
| **`get_brand_kit`**, **`set_brand_kit`** | the project's brand, read FIRST: name, palette, display / UI fonts, logo files and placement, tone, banned defaults, caption style, handle, call to action, language; scenes, captions, text clips and check_edit read it - see "Brand kit" |
| **`scene_brief`** | the facts of a stretch for a support take: exact length at the project's fps, the words with LOCAL times, the project's caption chunks / style / band, the brand kit and a palette from it (else from the footage), `@t` refs |
| **`list_recipes`**, **`get_recipe`**, **`list_ideas`**, **`get_idea`**, `search_ideas` | the platform's catalogue, in English: browse titles and one-line summaries (recipes all at once, ideas by category a page at a time), open the ones that fit what the user asks for (any language: the client AI translates) - up to 3 recipes / 5 ideas at once to combine them - and adapt them to the video; `search_ideas` is an optional English keyword shortcut. Rate limited per token |
| **`list_scene_templates`**, **`build_scene`**, **`lint_scene`**, `get_scene_guide` | scene templates (purpose, when to use, duration, beats, param schema: no source); one built, watermarked HTML scene for a stretch (download url, or inline) to render on your machine, with its layout lint; the full lint (layout + contrast at the beats) with the param to change for each issue; the short guide by topic - see "Scenes" |
| **`analyze_reference`**, **`reference_frames`** | understand a reference video / image the user shows ("this, but for my brand"): shots and transitions, pacing, a contact sheet and keyframes as images, palettes, motion, faces, text areas, audio profile, transcript on demand, a heuristic structure; more exact frames - see "References" |
| `still` | the finished frame at t (every effect applied) as an image, with the clips active at t |
| `preview`, `render`, `export`, `job_status`, `cancel_job` | renders and jobs |
| `list_versions`, `create_version`, `activate_version`, `rename_version`, `delete_version` | versions |
| `history`, `revert`, `undo`, `redo` | revisions |
| **`start_upload`**, **`upload_chunk`**, `upload_status`, `cancel_upload` | files of any size into the project's assets (or a new project): a signed url the client PATCHes chunks to, or base64 chunks of 16 MB through the tool - see "Big files and downloads" |
| **`list_keyframes`**, **`set_keyframe`**, **`set_keyframes`**, `move_keyframe`, `remove_keyframes` | keyframes on any numeric param of a clip and on opacity, with eases, range-checked, one undo step per call - see "Keyframes" |
| **`save_preset`**, `list_user_presets`, `delete_preset` | save a clip's look as a named preset (`my-<name>`) and reuse it with `apply_preset`; stored per project for now |
| `set_audio_beds` | mute / gain of the Voice, Music and SFX beds |
| `set_voice_audio` | voice processing and mix settings (plan.audio), key by key, checked |
| `set_music` | the music and its arrangement (plan.music), key by key, checked; `remove: true` |
| `set_piece_audio` | gain / mute / offset of the voice of footage pieces (one edl revision + re-cut) |
| `set_framing` | reframe the whole video (plan.framing zoom / x / y), checked, warns when black would show |
| `edit_words` | correct single caption words by index (text and timing), without sending the whole list |
| `duplicate_clips` | copy clips (params, keyframes, name) right after them, at a time or by an offset |
| **`list_downloads`** | finals and exports of a project with signed download links; `job_id` gives the file of a finished render / export |
| `list_export_presets` | the export presets |
| **`list_emojis`**, **`search_emojis`** | our own emoji and sticker library (219 items, flat and soft 3D): categories and a page of names, or a few items by English keyword with signed preview links (and preview images on request); place one with the `emoji` effect - see "Emojis and stickers" |
| **`search_fonts`** | the free font catalogue (about 1,960 families) by name, category, script / language, weight: the ref to put in a font param - see "Fonts and any language" |
| `list_project_fonts`, **`add_project_font`**, `remove_project_font` | the user's own fonts of a project (base64 or an uploaded asset; private to the project), used as `user:<name>` |
| **`export_captions`** | the captions as SRT / WebVTT text (any language), or a signed download link |
| `report_limitation` | optional: say in a sentence what could not be done with these tools (a tool, param or effect missing, a wrong result, an unclear description); answers `{recorded: true}`, changes nothing - see "Usage recording" |

Every UI feature and where it is reachable (MCP / REST / CLI): [COVERAGE.md](COVERAGE.md).

Prompts: `edit_video {id, request?}`, `support_takes {id, stretches?, request?}`, `make_promo {request, id?}`, `class_video {topic, id?}`, `adapt_reference {id, ref?, brand?}` - short, task-scoped workflows; `support_takes`, `make_promo` and `adapt_reference` start with `get_brand_kit` (and ask the user once when it is empty).

Resources: `project://{id}/plan`, `project://{id}/transcript`, `catalog://effects`, `guide://editing`.
Prompt: `edit_video {id, request?}`.

## Fonts and any language

Any language and script works in every text, caption and scene: characters a font lacks are drawn with a font of their
script automatically (Arabic, Hebrew, Devanagari, Thai, Chinese / Japanese / Korean, emoji), shaped and right to left
where the script needs it. Keep texts in the language of the video.

- Pick a font: `search_fonts {script: "arabic"}` (or a language: `russian`, `hindi`, `japanese`, `ja`...), with
  `category` (sans, serif, display, handwriting, mono), `weight`, `q` (name). Put the result's `ref_example`
  (`"Noto Sans Arabic:700"`, `"Playfair Display:700i"`) in any font param: `update_clip {params: {font: ...}}`. The
  family is downloaded on first use; a typo is refused with the nearest names.
- The user's own font: `add_project_font {id, data_base64}` (TTF, OTF, WOFF, WOFF2, up to 20 MB), or `start_upload`
  the file into the assets and `add_project_font {id, asset}`; use its `ref` (`"user:<name>"`). Only that project sees
  it. `list_project_fonts`, `remove_project_font`.
- Sizes are fractions of the frame width: `size 0.1` = 108 px at 1080 wide. describe_effect and get_clip show
  `px_at_1080` and the range in px; write the fraction (px / 1080). Long titles: `fit: "wrap"` keeps the size and
  breaks into more lines; `shrink` (default) makes the text smaller to fit.
- Caption files: `export_captions {id, format: "srt" | "vtt"}` returns the text (UTF-8, chunked like the captions
  effect; Japanese / Chinese words joined without spaces); `link: true` saves it next to the exports and returns a
  signed download link.

## Emojis and stickers

Our own library (docs/EMOJI.md), never vendor emoji: 219 items in faces, hands, hearts, symbols, arrows, money, time,
communication, tech, media, clinic, food and nature, each in two styles (`volume` = soft 3D, `flat`).

1. Find it: `search_emojis {query: "money bag"}` (English keywords; translate the user's words) -> up to 8 items with
   `name`, `category`, `keywords`, `preview` (a signed PNG link, 1 h); `images: true` also returns the previews as
   images. Or browse: `list_emojis {category: "clinic"}` (categories with counts, pages of at most 40 names).
2. Place it: `edit_clips {ops: [{op: "add", fx: "emoji", start: 3.2, end: 5, params: {name: "calendar-check",
   style: "volume", anim: "pop", size: 0.2, anchor: "face-right"}}]}`.
   - `anim`: `pop` (scale up with a small overshoot), `bounce` (drops in), `wiggle`, `float` (rises softly), `spin-in`,
     `burst` (a stream of small ones floats up; `count`, `seed`), `none`; the same curves in the editor and the export.
   - `color`, `color2`, `color3` recolour the item's main, second and accent colours: use the brand kit palette
     (`get_brand_kit`) for objects and symbols, a skin tone for hands. Unset = the item's own colours.
   - `outline: "1"` = a white die-cut sticker rim; `shadow: "0"` removes the drop shadow; `behind: "1"` puts it behind
     the person.
   - An unknown `name` is refused by `edit_clips` with the nearest names.
3. Keep emojis off the face, one or two at a time, on the word they react to (find_phrase for its time).

REST: `GET /api/emojis?category=&page=&page_size=`, `GET /api/emojis/search?query=&style=&category=&limit=`,
`GET /api/emoji-previews/<name>.<volume|flat>.<64|128|256>.png`. CLI: `reel emojis [--category C]`,
`reel emojis search <words>`. Scenes: the kit's `emoji()` / `emojiIn()` (docs/SCENES.md is internal).

## Keyframes

`clip.keyframes = {"<param>|opacity": [[t, value, ease], ...]}` (docs/CONTRACT.md "Clip animation"): t in seconds from
the clip start, ease = how the curve LEAVES that key (`linear`, `in` = starts slow, `out` = ends slow, `inout`, `hold`
= keeps the value and jumps at the next key). Before the first key a param has the first key's value, after the last
the last one; with keys the keys win over the plain value. The tools mirror the editor's diamonds and lanes
(web/src/model/keyframes.ts):

| tool | params | what it does |
| --- | --- | --- |
| `list_keyframes` | `clipId` | the tracks (each key with `t`, `at` = edit time, `value`, `ease`) and `animatable`: every numeric param of the effect and opacity, with min / max / default / unit / current value |
| `set_keyframe` | `clipId`, `param`, `t`, `value?`, `ease?`, `time?` | add a key, or change the key at t (value and / or ease; without value only the ease) |
| `set_keyframes` | `clipId`, `tracks: {param: [{t, value, ease?} or [t, value, ease]]}` | replace whole tracks (`[]` removes one); other params keep their keys |
| `move_keyframe` | `clipId`, `param`, `from`, `to` | move a key (a key already at `to` is replaced) |
| `remove_keyframes` | `clipId`, `param?`, `t?` | the key at t, the whole track, every key at t, or every keyframe of the clip |

`time: "timeline"` takes edit-time seconds and converts them. Every call is ONE revision (one undo step) of the
version named by `version`; `dry_run` checks only. Errors save nothing and say how to fix: a value out of range
(`zoom = 9 is out of range: allowed 1 to 2, default 1.45`), a time outside the clip (`use 0 to 3.2 s from the clip
start`), a param that cannot be keyed (with "did you mean" and the animatable list), a key that is not there (with the
times of the keys that are). `edit_clips` / `update_clip` also take `params.keyframes` and check the values the same way.
REST: `GET /api/projects/:id/clips/:clipId/keyframes`, `POST` the same path with `{ops: [{op: "set" | "remove" | "move" |
"track", ...}], time?, dry_run?, base_rev?}`.

```json
{"tool": "set_keyframes", "arguments": {"id": "P", "clipId": "c_lean", "tracks": {"zoom": [{"t": 0, "value": 1, "ease": "inout"}, {"t": 2.5, "value": 1.3}]}}}
{"tool": "set_keyframe", "arguments": {"id": "P", "clipId": "c_title", "param": "opacity", "t": 0, "value": 0, "ease": "out"}}
{"tool": "set_keyframe", "arguments": {"id": "P", "clipId": "c_title", "param": "opacity", "t": 0.4, "value": 1}}
```

## Big files and downloads

- **Small files**: `add_asset` / `import_asset` with `data` (base64, up to 40 MB), `url` (public http(s), up to 500 MB,
  60 s) or `path` (a file of the server's media folders).
- **Any size**: `start_upload {id, name, size, type?, sha256?, purpose?}` reserves a resumable upload (the editor's
  `/api/uploads`, same checks: extension, size limit, a free name in the project's assets) and returns `upload_id`,
  `dest` (the path the file will have) and a **signed url** valid for 24 h. The client's own HTTP code sends the bytes in
  order: `PATCH <url>` with `Content-Range: bytes <first>-<last>/<size>` and the raw bytes (8 MB chunks suggested, 64 MB
  max); `HEAD <url>` answers `Upload-Offset` to resume; `DELETE <url>` aborts. The url needs no other auth, so it also
  works with a token that only opens /mcp. Clients that can only call tools send the same chunks as base64 with
  `upload_chunk {upload_id, offset, data}` (16 MB each; a wrong offset is refused with the one expected). The last
  chunk returns the asset path (for `place_media` and media params), or with `purpose: "project"` the new project id
  (sessions bound to projects cannot create projects). `upload_status` / `cancel_upload` reach only uploads of the
  session's projects. Measured locally: 20 MB in 0.13 s over the signed url (3 PATCH of 8 MB).
- **Downloads**: after `render` / `export` (wait for the job), `list_downloads {id, job_id?, ttl_minutes?}` lists the
  final of every version and every export with name, version, size and a signed `url` (default 1 h, max 7 days) that
  any HTTP client can GET without other auth (it saves under the file name). With `job_id` the file of that job comes
  first in `file`.
- **Signed links** (server/src/services/signed.ts): HMAC-SHA256 over the use (`upload` = HEAD / GET / PATCH / DELETE of
  one upload, `get` = GET / HEAD of one file), the exact path and the expiry, with a random key kept in the server state
  dir (mode 0600). A link opens only its own upload or file (`/api/uploads/u_...`, `/media/<id>/@final/<v>`,
  `/media/<id>/@exports/<file>`), only for its methods, until it expires; tampering, another path or another method
  answers 401.

## Trimming the cut (MCP tools and REST)

The footage of a project is a list of PIECES of the raw source (edl.json). The trim tools edit them like an NLE, in
EDIT time, and ripple everything else exactly like the editor: effect clips, their time params (`at`, `times`,
`ticks`) and the words after a change move with the footage; clips on locked rows keep their times; words that were
cut away are dropped; clips that sat entirely on removed footage stay at the cut point and are listed in `orphaned`
(`remove_orphans: true` deletes them instead).

- Every call is ONE revision: one `undo` restores plan + edl + words together. The re-cut job starts when the footage
  changed (`wait: true` waits for it).
- `dry_run: true` (and `mode: "suggest"` on cut_silences / cut_phrase, the default) returns what would change and
  writes nothing. Nothing is ever cut on its own: these are explicit commands.
- The source video is never modified, moved or re-encoded in place: only `edl.json`, `plan.json` and
  `words_out.json` of the project are written, then the cut is rendered from the source again.
- Errors are precise and save nothing: a piece index out of range gives the valid range, a time past the end gives the
  edit duration, start >= end, overlapping ranges, deleting every piece ("keep at least one piece"), a trim beyond the
  source or into footage another piece shows, a phrase said several times without `occurrence` / `all`.
- Clip speed (rate stretch) is not offered: the engine has no clip speed.
- Like every MCP tool they only reach the projects of the session (project-scoped actor).

| tool | params | what it does |
| --- | --- | --- |
| `list_pieces` | `words?` | pieces in edit order: `index`, `start` / `end` / `duration` (where on the TIMELINE, edit s), `in` / `out` (= `source_start` / `source_end`: which part of the FILE), `gap_before`, `gaps`, `suggested_remove`, `text` |
| `split_at` | `t`, `rows?` (`"all"` or `["footage", "<row id>", ...]`, default footage) | razor at t (frame-snapped): nothing moves |
| `delete_range` | `start`, `end`, `ripple?` (default true), `rows?` (lift only) | ripple: remove that footage and close up; `ripple: false` = lift: what is there on the rows goes (effect clips removed / trimmed / split; with `"footage"` / `"all"`, the default, the video too) and a gap stays - nothing moves |
| `ripple_delete_pieces` | `pieces` (indexes) | delete whole pieces (e.g. the `suggested_remove` ones) and close up |
| `lift_pieces` | `pieces` (indexes) | delete whole pieces and leave a gap (black, silence): nothing else moves |
| `trim_piece` | `piece`, `edge` (`start` / `end`), `delta` or `to`, `ripple?` (default true) | move an edge: `delta` seconds (+ = later), or `to` an edit time; `ripple: false` leaves a gap and moves nothing (an edge then only grows into a gap) |
| `set_piece` | `piece`, `in?`, `out?` (source s), `start?` (timeline s), `ripple?` (default false) | place a piece explicitly: which part of the file, where on the timeline; without ripple it must fit between its neighbours |
| `move_piece` | `from`, `to` | reorder pieces; clips and words on a piece travel with it |
| `keep_only` | `ranges: [{start, end}]` | keep only those ranges, remove the rest |
| `cut_silences` | `min_pause?` (0.6), `padding?` (0.12), `ends?` (true), `mode?` | the pauses between words (from the transcript) |
| `cut_phrase` | `text`, `occurrence?` or `all?`, `padding?` (0.05), `mode?` | where a word or phrase is said ("um", a retake), padded only into silence |
| `close_gaps` | `rows` (`"all"`, `"footage"` or row ids), `gap?`, `pieces?` | each clip of a row starts where the previous one ends (+ gap); transitions and captions only when named; `"footage"`: the gaps between the video pieces close (ripple; `pieces` = only the gaps before those) |

All of them also take `id`, `dry_run` (except the suggest / apply ones), `base_rev` (the edl revision you read;
a conflict error means the cut changed since), `remove_orphans` and `wait` where the footage changes.

REST: `GET /api/projects/:id/pieces?words=0|1` and `POST /api/projects/:id/trim/<tool>` with the same body as the tool
(`split_at`, `delete_range`, `ripple_delete_pieces`, `lift_pieces`, `trim_piece`, `set_piece`, `move_piece`, `close_gaps`, `keep_only`,
`cut_silences`, `cut_phrase`); 400 explains what is wrong, 409 is an edl conflict.

Examples:

```
cut_silences {id, min_pause: 0.5}                       -> the pauses it would cut (nothing written)
cut_silences {id, min_pause: 0.5, mode: "apply"}         -> cut them, one undo step
cut_phrase   {id, text: "um", all: true, mode: "apply"}  -> every "um" gone
cut_phrase   {id, text: "so the thing is", occurrence: 1, mode: "apply"}   -> drop the first (bad) take of a line
ripple_delete_pieces {id, pieces: [2, 5]}                -> after list_pieces shows them as suggested_remove
trim_piece   {id, piece: 0, edge: "start", to: 1.2}      -> start the video 1.2 s later
trim_piece   {id, piece: 3, edge: "start", delta: 0.8, ripple: false}   -> drop its first 0.8 s, leave a gap, move nothing
lift_pieces  {id, pieces: [4]}                           -> piece 4 goes, a gap of its length stays
close_gaps   {id, rows: ["footage"]}                      -> close every gap of the video (ripple)
set_piece    {id, piece: 2, in: 12.0, out: 15.5, start: 30.0}   -> show seconds 12.0-15.5 of the file at 30.0 s on the timeline
set_media_range {id, clipId: "c_broll", start: 30, in: 12, out: 15.5}   -> the same for a media clip (speed kept)
```

Gaps: like an editor's selection tool, a lift or a plain trim leaves empty timeline (black picture, silence in the
cut, the player and the export) and nothing else moves; the ripple ops close up. Every piece and media clip has two
ranges - where it is on the timeline and which part of its file it shows - and both can be set explicitly.


## Several videos in one project (media clips)

A project can hold many recordings, photos and sounds; each is a **media clip** on a video row (`video-2`, `video-3` -
a higher row draws on top; docs/CONTRACT.md "Media clips" has every param).

1. `list_assets` (or `import_asset {path | url | data}`) - the files, with kind, length, size and sound.
2. `place_media {asset, start, end, layout}` - `pip-br` (default: rounded, soft shadow), `full` (a cutaway), `top` /
   `bottom` (a split: the main video moves into the other half), `left` / `right`, or `custom` + `x`, `y`, `w`, `h`.
   Then `update_clip` for `crop_*`, `radius`, `border`, `shadow`, `volume`, `mute`, `in`, `speed`.
3. Two recordings of the same moment (face cam + screen recording): `place_media {asset, sync: true}` or
   `sync_media {clipId}` - the offset comes from the sound (confidence 0-1; under 0.25 it is not applied); the clip then
   follows the edit through every jump cut, its sound muted (the main video has the voice). Nudge by hand with
   `update_clip {params: {offset}}` (one frame = 1/30 s).
4. Switch the main picture: `switch_source {start, end, to: "screen.mp4"}` shows the other recording full frame there;
   `to: "main"` goes back. The main video itself can also be a media clip (the main camera in a corner over the screen).
5. `still` at the middle of each new clip and look at it.

```json
{"tool": "import_asset", "arguments": {"id": "P", "path": "D:/media/screen-recording.mp4"}}
{"tool": "place_media", "arguments": {"id": "P", "asset": "screen-recording.mp4", "layout": "full", "sync": true}}
{"tool": "place_media", "arguments": {"id": "P", "asset": "/abs/.../laura_02.mp4", "layout": "pip-br", "sync": true, "offset": 0, "row": "video-3"}}
{"tool": "switch_source", "arguments": {"id": "P", "start": 12.4, "end": 18, "to": "main"}}
```

## Scenes (support takes / motion clips rendered on your machine)

A scene is an animated clip made from HTML + GSAP (a node graph, an inbox answering every channel, a lead being
prioritised, calls answered by a voice agent ...) that replaces a stretch of the video. The server prepares it, you
render it with your own Chrome, the finished MP4 comes back as a media clip. The server renders no video and never
hands out the template library or the runtime: you get the brief, the template descriptions, one built file per
request and the lint of that file (docs/SCENES.md is the internal side).

| tool | params | returns |
|---|---|---|
| `get_scene_guide` | `topics?`: `contract`, `workflow`, `render`, `review`, `lint`, `captions`, `timing`, `place` | the short guide of those topics (default contract + workflow) |
| `list_scene_templates` | - | name, title, purpose, use_when / avoid_when, duration {min, typical, max}, beats [{what, at_typical}], params {type, default, min, max, item_max, help} |
| `scene_brief` | `id`, `start`, `end` (edit s) | fps, frames, duration, size, words [{w, s, e}] in LOCAL s, text, captions {mode_suggested, coverage, style, chunks, band}, palette {colours, suggested {bg, accent, accent2}, source: brand / footage}, brand {source, the kit, scene_defaults}, frames_refs |
| `build_scene` | `id`, `template`, `start`, `end`, `params?`, `inline?`, `request?` | watermark, file (`scenes/<name>.html` in the project), bytes, download (15 min), width, height, fps, frames, duration, palette, brand {source, used} (with a kit), beats, scene, sounds, warnings, lint {mode: "geometry", ok, counts, issues (errors and warnings), notes?, ms} (+ html with inline) |
| `lint_scene` | `id`, `scene` (the build's name), `mode?` (`full` / `geometry`), `platforms?` (`tiktok`, `reels`, `shorts`) | scene, template, mode, ok, duration, size, checked {geometry_samples, stills, checks}, counts {error, warn, info}, issues [{check, severity, t, until?, element, measured, value, param?, beat?, hint}], more?, ms {total, browser, geometry, pixels} |

Common params of every template: `palette` {bg, accent, accent2} (default: the brief's suggestion - the brand kit's
palette when there is one), `beats` (local seconds, one per beat), `captions` (`auto` = none, the project's captions draw
over the clip; `baked` = the brief's chunks in the project's caption style; `none`), `display_font` (`serif` / `sans` /
`brand`), `ui_font` (`kit` / `brand`; both default to `brand` when the kit has those fonts), `name` (file name). With a
brand kit, `app_name` / `site` default to the brand name and `avatar` (phone chat) to its initials; params always win. Limits: 30
builds, 60 briefs, 120 guide / template calls per hour per token (429 says how long to wait), params up to 16 KB,
texts up to each schema's `max`, scenes 0.5-120 s. Every build is watermarked and licensed for its project only.

Lint (`lint_scene`; a layout-only pass runs at the end of every `build_scene` and comes back as `lint`): the server
opens the built file in its own headless Chrome (CPU only, no network, the page only sees its own file and the kit
fonts), samples the layout 4 times a second and, in `full` mode, photographs the moment just after each beat
(twice: as is and with the text made transparent, so the pixels behind every text are known). Checks:

| check | what | severity |
|---|---|---|
| `text_outside_frame` | a text that runs past the frame edge for 0.4 s or more (passing through on an entrance does not count) | error; info inside a layer zoomed bigger than the frame (a camera move) |
| `text_overflow` | a text cut sideways by the box that clips it, cut with an ellipsis, cut vertically, or spilling over its box | error / warn |
| `edge_cut` | an element (outermost only) partly past the frame edge | warn when over 25 % is outside, else info |
| `safe_zone` | 9:16 only: a text under the TikTok / Reels / Shorts interface (zones are data: `scenes/safe-zones.json`) | warn for headline-size text over half covered, or for any text when `platforms` names the app; else info |
| `caption_clash` | a text inside the project's caption band while a caption chunk shows (the project captions the stretch and the scene does not bake them) | error (warn for 1-2 characters) |
| `low_contrast` | WCAG 2 ratio of the text against the pixels behind it (the worst tenth of them; 4.5:1, 3:1 for text at least 5 % of the frame width, or 4 % in bold); texts with the same colours on the same ground merged | error below two thirds of the need, else warn; info when no palette key can fix it |
| `static` | nothing in the content moves (position, size, opacity, colour, text, a line drawing itself) for over 2 s; 3 s at the very end | warn; info for the calm end |
| `text_density` | more than 8 readable text blocks and more than 40 words on screen at once | warn (one of the two: info) |

Every issue names the param whose text it is (`title`, `items[2]`), the beat, and a hint with numbers: about how many
characters fit, which beat to move and to when (a moment without captions, the end of a hold), the palette key and a
colour that reaches the ratio. Measured on this machine (Ryzen 5 1500X, load 6-7, CPU raster): 1080x1920 scenes of
5.4-12 s, layout only 0.8-1.2 s inside `build_scene`, `full` 1.9-3.7 s (10 s scenes 2.3-3.3 s); in a Debian trixie
container with 4 CPUs and no GPU, a 10 s scene 1.0 s / 3.7 s. `REEL_SCENE_LINT=off` turns the pass at the end of
`build_scene` off; without a Chromium on the server `build_scene` returns `lint: {skipped}` and `lint_scene` 503.

```json
{"tool": "lint_scene", "arguments": {"id": "P", "scene": "phone-chat-assistant_2.00-14.00"}}
  -> {"ok": false, "counts": {"error": 2, "warn": 1, "info": 10}, "issues": [
       {"check": "text_overflow", "severity": "error", "t": 4.05, "until": 4.55, "element": "text \"Book a table for two this Friday at 8 p.m.\" (x 293-726, y 783-810)",
        "measured": "73 px of the line cut by its box (369 px wide, the text 433 px)", "value": 73, "param": "question", "beat": "the question is typed and sent",
        "hint": "shorten question (42 characters) to about 33 so it fits its box"},
       {"check": "low_contrast", "severity": "error", "t": 8, "element": "text \"What else is on Friday?\" (x 475-767, y 675-708)",
        "measured": "contrast 1.53:1 on its worst tenth (median 1.53:1), needs 4.5:1", "value": 1.53, "param": "chips[0]",
        "hint": "set palette.accent to about #826f0f: the text (#fafaf0) sits on palette.accent-coloured ground (#edca1c)"}, ...]}
```

Worked example: a 7 s take over "we connect the whole operation, sales and operations" (11.2-18.2 s).

```json
{"tool": "scene_brief", "arguments": {"id": "P", "start": 11.2, "end": 18.2}}
  -> {"fps": 30, "frames": 210, "duration": 7, "size": {"width": 1080, "height": 1920},
      "words": [{"w": "we", "s": 0.12, "e": 0.3}, {"w": "connect", "s": 0.34, "e": 0.8}, ... {"w": "sales", "s": 3.9, ...}, {"w": "operations", "s": 4.9, ...}],
      "captions": {"mode_suggested": "project", "band": {"top": 1375, "bottom": 1543, "center": 1459}, ...},
      "palette": {"suggested": {"bg": "#0b1416", "accent": "#e8743b", "accent2": "#3bb7e8"}}, ...}
{"tool": "grab_frame", "arguments": {"id": "P", "times": [11.3, 14.7, 18.1]}}
{"tool": "list_scene_templates", "arguments": {}}
{"tool": "build_scene", "arguments": {"id": "P", "template": "node-graph", "start": 11.2, "end": 18.2,
  "request": "a take that shows everything connected, sales on one side, operations on the other",
  "params": {"core": "AI", "core_sub": "ACME", "left_label": "SALES", "right_label": "OPERATIONS",
             "nodes": ["wa:WhatsApp", "ig:Instagram", "cal:Calendar", "crm:CRM", "phone:Calls", "team:Team", "clock:Shifts", "chart:Dashboard"],
             "beats": [0.05, 0.3, 3.75, 4.75, 5.6]}}}
  -> {"watermark": "rs-3f9c0a1b2c4d", "file": "scenes/node-graph_11.20-18.20.html", "download": "http://host/api/scene-builds/<token>", "frames": 210,
      "scene": "node-graph_11.20-18.20", "lint": {"mode": "geometry", "ok": true, "counts": {"error": 0, "warn": 0, "info": 2}, "issues": [], ...}, ...}
{"tool": "lint_scene", "arguments": {"id": "P", "scene": "node-graph_11.20-18.20", "platforms": ["reels"]}}
  -> fix what it reports (params, palette, beats) and build again until no errors or warnings are left
```

Then, on your machine (one-time `cd tools/scene-render && npm install`):

```
curl -o take.html "http://host/api/scene-builds/<token>"
node tools/scene-render/render.mjs take.html --fotos 0.2,0.4,3.8,4.8,5.7,6.9 --carpeta take-stills   # look at take-stills/hoja.jpg
node tools/scene-render/render.mjs take.html take.mp4                                                # H.264, checked with ffprobe
```

```json
{"tool": "import_asset", "arguments": {"id": "P", "data": "<base64 of take.mp4>", "name": "scene-connected.mp4"}}
{"tool": "place_media", "arguments": {"id": "P", "asset": "scene-connected.mp4", "start": 11.2, "layout": "full"}}
{"tool": "still", "arguments": {"id": "P", "t": 14.7}}
```

The clip lands on a video row over exactly 11.2-18.2 s (its length is the brief's frames / fps); the project's
captions still draw over it, in the band the brief named. To change it, change params and build again (a new
watermark, a new file), render, `import_asset` the new file and `set_media_range` / `update_clip {params: {src}}`.

## Brand kit (read it first)

A client states the brand once per project; every design tool reads it so videos stop coming out in generic default
colours and fonts. Formats and the exact rules: docs/CONTRACT.md "Brand kit".

| tool | params | returns |
|---|---|---|
| `get_brand_kit` | `id` | scope, source (`project` / `user` / `none`), kit or null, warnings (contrast), scene_palette, next (empty: ask the user once) |
| `set_brand_kit` | `id`, any of `name`, `palette {primary, secondary, accent, background, text}`, `fonts {display, ui}`, `logo {asset, light, dark, placement}`, `tone`, `banned`, `captions {preset, font, accent}`, `handle`, `cta`, `keyword`, `language`; `replace?`, `clear?` | the same as get_brand_kit |

- Changes merge: a field replaces, `null` removes; palette / fonts / logo / captions merge key by key. Colours `#RRGGBB`;
  fonts as any font param (`search_fonts` ref, or `user:<name>` of the project); logo = image file names of the
  project's assets (`import_asset` first). Errors list every problem and save nothing; low contrast is a warning.
- Read by: `scene_brief` (brand + its scene palette), `build_scene` (palette, brand fonts, app name, avatar initials as
  defaults), `edit_clips` / `add_clip` add ops of captions and text clips (fonts and colours left unset; the answer
  lists them in `brand_defaults`), and `check_edit` (warnings for clips and scenes off the palette or fonts, never
  errors). Banned defaults are for the AI to respect: nothing enforces them.
- Isolation: a kit is reached only through its own project (another project's token gets a 404); its fonts and logo
  must be the project's own. Calls are kept in the idea vault without names, handles, texts or files.
- REST `GET` / `PATCH` / `PUT` / `DELETE /api/projects/:id/brand`; CLI `reel brand <id> [k=v ...]`; the editor's Brand
  tab reads and writes the same kit.

```json
{"tool": "get_brand_kit", "arguments": {"id": "P"}}
  -> {"source": "none", "kit": null, "next": "no brand kit yet: ask the user once for ..."}
{"tool": "set_brand_kit", "arguments": {"id": "P", "name": "Casa Lume", "palette": {"primary": "#1F6FEB", "accent": "#FFBB00", "background": "#0B1220", "text": "#FFFFFF"},
  "fonts": {"display": "Montserrat:800", "ui": "Inter:500"}, "logo": {"asset": "logo.png", "light": "logo-white.png", "placement": "top-right"},
  "tone": ["warm", "direct"], "banned": ["no purple gradients", "no neon"], "cta": "Comment GUIDE and we send it", "keyword": "GUIDE", "language": "es"}}
  -> {"source": "project", "kit": {...}, "warnings": [], "scene_palette": {"bg": "#0B1220", "accent": "#1F6FEB", "accent2": "#FFBB00"}}
```

## References ("this, but for my brand")

The user shows a reference - a reel, an ad, a motion piece, a screenshot, a photo - and wants the same idea for their
brand. The platform measures the reference and returns the facts; the client AI looks at the images, writes the beats
and rebuilds the idea with the client's own material. Nothing of the reference is reused (footage, music, logos,
characters, copy): the prompt `adapt_reference` and the recipe `adapt-a-reference` carry the checklist.

| tool | params | returns |
|---|---|---|
| `analyze_reference` | `id`; exactly one of `asset` (a file of the project), `url` (a public direct link to the file), `data` (base64 + `name`), `ref`; `transcribe?`; `wait?` | `ref` (r_ + 16 hex), kind, the analysis below; images: the contact sheet and up to 12 keyframes (evenly spread when there are more shots). Not cached and no `wait`: `{ref, state, jobId}` |
| `reference_frames` | `id`, `ref`, `times?` (up to 8, seconds of the reference) or `shot?` (start, middle, end), `width?` (160-1080, default 540) | exact frames as images + their urls |

What the analysis has (docs/CONTRACT.md "References" has every field):

- video: duration, size, fps, aspect, orientation; `shots` [{n, s, e, dur, transition_in, kind (talking head / person /
  no person, from faces), faces, motion {energy, level, camera}, palette (3 hex), text_boxes, keyframe url}];
  `transitions` [{t (first frame of the new shot), start, dur, type: cut | flash (a flash or a light leak) | dissolve |
  zoom | fade (via black / white / flat colour)}]; `pacing` (cuts, cuts per minute, mean / median / min / max shot,
  regularity, cuts per minute by third, transition types); `text` (frames with text, burned-in captions likely and their
  band, text changes per minute); contact sheet url and step.
- audio: integrated loudness and true peak, voice {present, ratio, segments} (VAD), music {present, confidence, score,
  tonal ratios, bed under the voice}, effects {present, hits outside speech}, beat {periodic, bpm, beats} when periodic,
  `hits` (strong onsets with strength and whether they fall in speech), `timeline` (silence / speech / tonal / other).
- `transcript` (with `transcribe: true`): language and words with times. `structure` (heuristic): a one-line
  `pattern`, `parts` (hook, sections, close: start, end, shots, cuts per minute, speech ratio, shot kinds, motion, text
  changes, sound hits, words per minute when transcribed) and `beats`.
- image: size, aspect, `palette` and `look`, `layout` {flat: [{box, share, fill, colour}], busy: [...]}, `text.boxes`,
  `people` (faces), a preview image.

Rules: the file is copied into the project with the same checks as `import_asset` (public http/https only, 500 MB, a
media type; base64 up to 40 MB, bigger files with `start_upload` then `asset`). Links to YouTube, Instagram, TikTok,
Facebook, X, Threads, LinkedIn, Vimeo, Pinterest, Snapchat, Twitch, Dailymotion, Reddit (and their media CDNs) are
refused with a message that asks for the file: their terms forbid downloading. The analysis is cached per file (sha256)
in `<project>.studio/references/<16 hex>/`; a second call, or the same bytes under another name, answers at once.
References of other projects are unknown (404). 30 analyses and 120 frame calls per hour per token. Up to 15 minutes
of video. The idea vault keeps the reference's structure only (shots, pacing, beats, palette, audio profile), never the
file, its name, the url, the transcript or on-screen text.

Heuristics and their limits: transitions are found from frame differences (a cut: a one-frame spike; a flash: the
picture much brighter than both shots around a cut; a dissolve: frames that are a straight blend of the two pictures,
rejected when an alignment or a coherent motion explains the change; a zoom: a fast scale change at a cut or a
reframe of the same picture). Animated motion-graphics changes (a morph, a slide-out, typing) are not cuts and are not
reported as shots: read them on the contact sheet. Text areas come from stroke patterns, no OCR: thin or low-contrast
type (script captions over a light wall) is missed, so look at the keyframes. Voice is a VAD (singing can count as
voice); music is sustained tonal energy plus periodic onsets (a held tone counts as music, a quiet bed under a loud
voice can be missed); hits inside speech may be plosives.

Worked example: the user sends a 98 s clinic reel and asks for the same for their bakery.

```json
{"tool": "import_asset", "arguments": {"id": "P", "path": "/media/uploads/clinic-reel.mp4"}}
{"tool": "analyze_reference", "arguments": {"id": "P", "asset": "clinic-reel.mp4", "wait": true}}
  -> {"ref": "r_4c85146b89931144", "kind": "video",
      "video": {"duration": 98.131, "width": 1080, "height": 1920, "fps": 29.97, "aspect": "9:16"},
      "pacing": {"cuts": 18, "cuts_per_min": 11.006, "shot_median": 3.937, "transition_types": {"flash": 10, "cut": 6, "zoom": 2}},
      "transitions": [{"t": 4.505, "start": 4.338, "dur": 0.2, "type": "flash"}, {"t": 12.379, "start": 12.246, "dur": 0.167, "type": "flash"}, ...],
      "shots": [{"n": 1, "s": 0, "e": 4.505, "kind": "talking head", "motion": {"level": "high", "camera": "pan / moving"}, ...},
                {"n": 2, "s": 4.505, "e": 12.379, "kind": "no person", ...}, ...],
      "audio": {"loudness_lufs": -21.05, "voice": {"present": true, "ratio": 0.99}, "music": {"present": false}, ...},
      "structure": {"heuristic": true, "pattern": "talking head 57 %, no person 43 %; a cut every 5.165 s on average (11.006 per minute); voice 99 %; no clear music",
                    "parts": [{"role": "hook", "start": 0, "end": 4.16}, {"role": "section 1", "start": 4.16, "end": 12.379}, ...]},
      "images": ["contact sheet (a tile every 3 s, a yellow bar where a shot starts)", "shot 1 at 2.29 s", ...]}
     + the contact sheet and 12 keyframes as images
{"tool": "reference_frames", "arguments": {"id": "P", "ref": "r_4c85146b89931144", "shot": 2}}
```

Then (prompt `adapt_reference`): a beat table (talking hook 0-4.5 s, light leak into a phone-chat insert 4.5-12.4 s,
speaker, insert ...), each beat mapped to a recipe (`kinetic-hook`, `phone-conversation`, `feature-list`,
`end-card-cta`), the bakery's colours, fonts, offer and market, the checklist, the plan shown to the user, then the
scenes built and placed. REST: `POST /api/projects/:id/references`, `GET .../references/:ref`,
`POST .../references/:ref/frames`; CLI: `reel reference <id> <file | url | asset | r_...> [--transcribe] [--wait]`.

## Sound (scene events, the bank, private packs)

Sound effects are EVENTS: you say what happens (`message_in`, `tap`, `card_land`, `success` ...) and when; the engine
picks the sound from the product's own bank, thins what would sound like a machine gun (spacing, fatigue, masking, at
most 3 one-shots per 300 ms), lands each hit on its exact sample and keeps the whole bus under -1.5 dBTP with a fixed
gain (docs/CONTRACT.md "Sound bank and sound events"; the names: `studio/sound/events.json`). Silence is part of the
design: hovers, drags, scrolls and spinners have no sound on purpose.

| tool | params | returns |
|---|---|---|
| `build_scene` | (as above) | also `scene` (its name), `sounds` [{t, event, gain_db?, pan?, dur?, serie?}] in LOCAL seconds (= seconds of the rendered file), stored as `scenes/<name>.sounds.json` |
| `scene_sound` | `id`, `clipId`, `scene?` (build_scene's name) or `sounds?` (your own list, file seconds, max 400), `gain_db?`, `off?` | the clip's `scene_sounds` written (one undo-able edit); the clip's start / in / speed place them, trimmed parts stay silent |
| `list_sound_packs` | `id` | `{packs: [{name, sounds: [{name, event, duration}]}], active}` |
| `sound_pack_add` | `id`, `pack`, `asset` (a sound already in the project: `import_asset` / upload), `name?`, `event?` | the sound added to the pack (wav/mp3/flac/ogg/m4a, at most 25 MB and 30 s) |
| `sound_pack_assign` | `id`, `pack`, `sound`, `event` (`""` = a free sound, placed as `pack:<sound>`) | the sound with its event |
| `sound_pack_remove` | `id`, `pack`, `sound?` | removes one sound, or the whole pack (the plan stops using it) |
| `set_sound_pack` | `id`, `pack` or `null` | the plan's `sound_pack` (one revision); its sounds win over the bank for the events they cover |

REST: `POST /api/projects/:id/scenes/sound`, `GET /api/projects/:id/sound-packs`,
`POST /api/projects/:id/sound-packs/:pack/sounds`, `PATCH .../sound-packs/:pack/sounds/:sound`,
`DELETE .../sound-packs/:pack[/sounds/:sound]`, `PUT /api/projects/:id/sound-pack`.

After placing a scene take: `scene_sound {id, clipId, scene: "<name from build_scene>"}`. That is all: the export, the
renders and the editor's soundtrack mix those events as that take's sound effects, and they follow the clip when it is
moved, trimmed or sped up. For a scene you wrote yourself, send `sounds` directly. Rules that keep it professional: one
event per thing the eye follows, a beat 0.1-0.2 s before the word, nothing in the last 1 s unless it is the payoff,
one `impact` per video at most, `counter_tick` with `serie: true` for a designed counter, `typing` once per run with
its `dur`. Free placements outside scenes: `plan.audio.sounds` entries `{"t": 3.2, "event": "notify"}`
(`set_settings` / `update_plan`). `"sfx_bank": true` (set_settings) makes the effects' automatic sounds use the bank
too.

Private packs belong to the project (later: to the user) and never leave it: another project cannot list, assign,
activate or play them, they are never copied into the shared bank and never written to the idea vault. Use them for
sounds the user owns; the shared bank never takes sounds from commercial libraries.

```json
{"tool": "import_asset", "arguments": {"id": "P", "data": "<base64 of my_pop.wav>", "name": "my_pop.wav"}}
{"tool": "sound_pack_add", "arguments": {"id": "P", "pack": "brand", "asset": "my_pop.wav", "event": "pop"}}
{"tool": "set_sound_pack", "arguments": {"id": "P", "pack": "brand"}}
{"tool": "scene_sound", "arguments": {"id": "P", "clipId": "c_91ab", "scene": "node-graph_11.20-18.20"}}
```

## Eyes: body, hands and free space

The model cannot see the video the way an editor does, so the platform tells it where the person is. Four tools
(and a `body` field per shot in the chat's `analyze_video`) answer from the body and hand landmarks of the edited
video, tracked on demand every 0.2 s for the range asked and cached next to the cut:

- `find_space {id, from, to, w, h, platform?}`: where a graphic of w x h stays clear of the head, the face, the chest
  and the hands for the whole range; up to 3 places, best first (the top band and room away from the person score
  higher), each with x, y (top-left), the size and where it is ("above the head", "left of the person"...).
  `fits: false` says how to fix it (smaller, shorter, behind the person or a split layout). `platform` (tiktok, reels,
  shorts) also keeps that app's interface clear (scenes/safe-zones.json).
- `body_at {id, t}`: people and hands in view, the protected regions as boxes (face, head, chest, hand with its side,
  person), key body points (nose, shoulders, elbows, wrists, hips) and gestures: `point` with a direction (up,
  up-left, left...), `open_palm`, `fist`, `raised`.
- `free_zones {id, from, to, platform?}`: the largest areas that stay free over the range, largest first.
- `check_cover {id, from?, to?}`: after placing graphics, which of them cover the head, face, chest or hands, when
  and by how much, on the finished frame (the engine draws stills at the start, middle and end of each graphic and
  records where each clip drew in front of the person; behind-the-person graphics never count). Each finding names
  the clip and the fix. 10-30 s; the first call on a video also prepares the person's cut-out.
- `see_body {id, t, w?, h?, platform?}`: a still with the skeleton (yellow), hands (cyan), protected regions (red),
  free space (green) and, with w and h, the best place for that graphic (white).

Positions are pixels of a reference frame 1080 wide (1080 x 1920 for 9:16, 1080 x 608 for 16:9), the same space as
the x / y params of the effects, and they are positions in the FINISHED frame of the active version: the plan's
framing and every camera move on the timeline (punch-in, zoom-point, slow-push, zoom transitions and the effects that
push in on the face) are applied, measured by running the engine's own camera code. After adding or changing a camera
move, ask again. The body is tracked fresh in every shot (nothing carries over a cut) and smoothed inside the shot (a
deformed detection is replaced by its neighbours). A gesture counts when it holds 0.4 s; an open hand low in front of the body (typing,
holding) is not a gesture. Typical use: `analyze_video` (or `free_zones`) to choose the layout, `find_space` for each
text, logo or card with its real size and times, `see_body` to check a tight layout, and gestures as moments for a
hit (a label where the person points). Models: the pose and hand landmarkers (Apache-2.0), CPU only.

## Listening (the AI cannot hear: check_sound, listen_timeline, listen_describe / match / find / compare)

A connected model cannot hear the edit, so the server listens for it and answers with evidence: measurements, the
moments they happen and the fix for each problem. Model-free (studio/listen.py, studio/sound/hear*.py: numpy and
ffmpeg, nothing loaded at project open, no cost until a tool is called). Every tool runs as a job in its own lane
(`listen`), rate limited per token like the scene tools, and reaches only the caller's project.

| tool | params | returns |
|---|---|---|
| **`check_sound`** | `id`, `source?` (default `{edit: true}`), `image?` (default true) | the sound check: `verdict` (ready / close / needs work), `score`, `rows` (metric, value, range, status, weight, why), `actions` (critical first, each with `tool` and `args` that make the fix), `loudness`, and the listening sheet as an image |
| **`listen_timeline`** | `id`, `source?` (default the edit; `start` / `end` zoom), `image?` | events (hits, swells: time, level over the bed, brightness), loudness (integrated, true peak, LRA, momentary curve), silent gaps, beat grid, every cut and the sound that answers it (`offset_ms`, OK / near / swell / none, `chance`), every placed sound and whether it landed, effects on words, music / effects against the voice, a transcript; the sheet |
| `listen_describe` | `id`, `source` (a file) | a sound or a stretch in words + measurements + the closest kinds of sound (nearest of the bank's types, with a confidence); long audio: speech / music / noise per second |
| `listen_match` | `id`, `source`, `query`, `alts?` | strong / plausible / weak / no match, score, the words that held, words not understood, a ranking against alts |
| `listen_find` | `id`, `source`, `query` or `like` (a file / trim), `top?` | the best trims of a long recording (start / end of that file, score, clean or head / tail cut) |
| `listen_compare` | `id`, `a`, `b`, `query?` | the measured differences in words, a profile distance, which fits the query |
| `get_sound_guide` | `topics?` (listen, check, fix, placement, levels, limits) | the task-scoped guide |

A `source` is exactly one of `edit: true` (the edit itself; check and timeline only), `asset` (a file of the
project), `export` (a file name from `list_downloads`), `final` (a version id) or `source: true` (the original video),
with `start` / `end` in seconds of that file. Paths outside the project, another project's files, `..` and folders
in an export name are refused with a message that says what to give instead.

**The edit is read as its parts.** For `edit: true` the server builds the mix with the export's own chain
(studio/soundtrack.py) and splits it exactly: voice = master - music bed - effects bus. So the check measures the
music under the voice while it talks, each effect against the voice when it lands on a word, each placed sound on
the effects bus alone (no syllable is mistaken for an effect), and clicks where the cut joins two pieces (on the voice
alone). An export or a final is read as one mix (those rows are not measured there, and sync is only flagged over two
frames).

**Rows of the check** (critical: loudness against the plan's target +-1 LU, true peak <= the ceiling (-1 dBTP; a
decoded AAC / MP3 may reach -0.5), clipping; major: silence over 0.5 s at the start or 1 s at the end, holes of 0.7 s
or more, music 6-20 LU under the voice, effects within 3 dB of the voice on a word, placed sounds off their moment by
more than a frame (swell peaks: 60 ms; each sound is judged against a render of itself alone, and two placed sounds
within 0.4 s are not judged), clicks at joins; minor: LRA <= 8 LU, the loudest 3 s at most 5 LU over the integrated
level, the placement rules below, effects about 3-10 dB over a music bed where the music plays on its own (while the
voice talks they must clear the voice instead), an abrupt music stop or a cut last word, L / R correlation >= 0.2, at
most 12 effects in 10 s). `get_sound_guide {topics: ["fix"]}` maps every row to its tool.

**Placement rules** (studio/sound/kit.py, measured medians on professional mixes, soft checks): the sync point is the
onset of a hit and the peak of a swell; taps lead the cut by ~60 ms, knocks ~40, clicks ~11; ticks and hits on it; a
pop ~4 ms after, a landing ~30 after, whoosh peaks ~37 after, a reverse swell peaks ~42 after, a riser peaks ~23
before; runs keep a gap (ticks 66 ms, keys 87, clicks 85, pops 114, taps 115); over music an effect rides 3-10 dB over
the bed; before a big hit the music steps down 6-12 dB for 0.3-0.5 s (set_music drops).

**After an export** the engine's export runs the same check on the written file against its edit and adds `sound`
(`verdict`, `score`, `summary`, the first 5 actions) to the export's result; it never fails an export
(`REEL_EXPORT_SOUND_CHECK=0` turns it off; files over 15 minutes are left to `check_sound`). **The editor's chat**
offers `check_sound` and its playbook runs it after changes to sound, transitions or music, and whenever the user
talks about the sound.

REST: `POST /api/projects/:id/listen/:cmd` (`check`, `timeline`, `describe`, `match`, `find`, `compare`; body:
`source`, `a`, `b`, `like`, `query`, `alts`, `top`, `image`), `GET /api/sound-guide?topics=fix,levels`.
CLI: `reel tool check_sound id=P`; engine: `python -m studio listen describe|match|find|compare|timeline|check ...`.

```json
{"tool": "check_sound", "arguments": {"id": "P"}}
{"tool": "listen_timeline", "arguments": {"id": "P", "source": {"edit": true, "start": 12, "end": 18}}}
{"tool": "listen_find", "arguments": {"id": "P", "source": {"asset": "claps.wav"}, "query": "a single short clap", "top": 3}}
{"tool": "listen_compare", "arguments": {"id": "P", "a": {"asset": "pop_a.wav"}, "b": {"asset": "pop_b.wav"}, "query": "a soft rounded pop"}}
```

Limits: the kind of a sound is the nearest of the product's own sound types by measured profile, the references being
the bank and 274 measured real sounds of those types (leave-one-out on the rebuilt bank's 196 sounds of 40 types: right
first 69.7 %, among the first three 90.3 %; real recordings read in their family 56 %; a sound unlike all of them still
gets its closest type, with a low confidence); content of long audio (speech / music / noise) is a heuristic per
second; taste, emotion and whether music fits a brand are not measured. No neural model is used (ROADMAP "Oídos
para la IA" says why).

### New sound types in the bank (studio/sound/designs.py)

`pop_soft` (event `pop_soft`, aliases `ui_pop`, `soft_pop`), `knock` (`knock`; `tock`, `wood_knock`), `cut_hit`
(`cut_hit`; `sub_hit`), `mallet` (event `note`; `mallet`, `bell`, `ding`), `chime` (`chime`; `chime_run`), `drip`
(`drip`; `water_drop` now plays a drop, `droplet`), `swell` (`swell`, the event is its PEAK; `reverse_cymbal`,
`reverse_swell`), `glitch` (`glitch`; `transition_glitch`), `whoosh_thump` (`whoosh_thump`; `big_whoosh`,
`transition_big`): 5 variations each, made in code, every one passing the bank's quality checks.

## What the AI can and cannot do with media (boundary; the full model: "MCP security model" below)

Every tool edits **one project's edit** - nothing else. The MCP server and the REST API have no tool or route that
changes the app itself: no code, no settings or configuration of the server, no other user's or other project's data,
no access to the editor's interface. In particular:
- Edits go through the same validated save path as the editor (`ProjectStore.updatePlan`: lock, checks, a history
  revision, the active version, live editors): every change can be undone, reverted or compared.
- Media clips only show files **of that project** (`<stem>.studio/assets/`, or its own source video). Every save -
  `edit_clips`, `place_media`, `set_plan`, the editor's own - refuses a clip whose file is elsewhere.
- Importing copies a file **into the project**: from base64 data, from a **public** http(s) url (no private, local or
  link-local addresses - checked when connecting and on every redirect - ports 80 / 443 / 8080 / 8443, size and time
  capped), or from a file of the **server's media folders** that belongs to no other project (never inside another
  `<stem>.studio`, never another project's source video, never anything outside MEDIA_ROOTS / the uploads folder).
- Originals are never modified or deleted by these tools: sync, trims, speed, crop and layout are clip params; the
  waveform, filmstrip and proxy are new files beside the copy in the project.
- What runs on the server is fixed: the engine's own commands (probe, waveform, filmstrip, proxy, sync, renders) on the
  project's files. Clients cannot pass commands, code or paths for it to run.
## MCP security model

A connected model edits projects; it never changes an original video, another project, the app, accounts, settings
outside the project or arbitrary server files. The rules live in `server/src/services/scope.ts` (and
`netguard.ts` for downloads) and apply to every tool:

- **Actor and scope.** Every MCP session runs as an actor: the owner's model, or a tenant's when the session was
  opened with that tenant's token (`REEL_TENANTS`, docs/MULTITENANT.md). Every tool runs as that actor, and the
  service layer checks it again (services/principal.ts): projects, jobs, uploads and trash entries of another tenant
  do not exist for it. Its scope is every project of its tenant (default), or a list of project ids:
  `REEL_MCP_PROJECTS=id1,id2`, a project-bound token `REEL_MCP_TOKENS="<token>=id1,id2;<token2>=*"` (tokens of 16+
  characters; such a token opens `/mcp` and nothing else - no REST, media or events), and `X-Reel-Project: id` on
  the initialize request or `reel mcp --project id`, which only narrow it. A session stays bound to the token that
  opened it. A project out of scope answers exactly like a missing one.
- **Projects, jobs, trash.** `list_projects`, resources, `list_trash` show only projects in scope; every tool with
  an `id` checks it; `job_status` / `cancel_job` only reach jobs of projects in scope (never server jobs);
  `restore_project` only entries of projects in scope.
- **open_project** takes a project id, or a video / `.studio` folder inside the media roots or the uploads folder
  (real path checked: no `..`, no symlink or junction leaving the roots, never the server state). Opening any other
  path is an editor / admin action. A session bound to some projects cannot create new ones.
- **delete_project** only moves the project's `.studio` folder to the trash (restorable for 14 days). The original
  video, finals and exports are never touched; `delete_source` / `delete_finals` exist only in the editor.
- **Media stays in the project.** `set_plan` is checked like `edit_clips` (catalog checks on every new or changed
  clip, all or nothing). In `set_plan`, `edit_clips`, `add_clip`, `update_clip`, `swap_effect`, `set_settings` and
  `set_edl`, a media value (`images`, `source`, `file`, a `words` file, `music.file`, any path-like value of an
  unknown key) may only be `@t`, `clip@t` / a file of the project's own folder (assets), the project's own source
  video, or the bundled library (`library/`, e.g. `list_music`). Urls, `..` and links escaping the project are
  refused. References the plan already had (put there by the owner) stay valid.
- **add_asset always copies** into `<project>/assets/`: `data` (base64, up to 40 MB); `path` only inside the media
  roots / uploads / the project (only the project for a session bound to projects), an asset type, never the server
  state; `url` only public http(s): every address the name resolves to is checked (loopback, private, CGNAT,
  link-local and cloud metadata, multicast, reserved, IPv4 inside IPv6), the connection is pinned to the checked
  address, each redirect is checked again (at most 5), up to 500 MB, a media content type, 60 s.
- **Big uploads and download links.** `start_upload` only for a project in scope (asset) or, for a session that may
  create projects, a new project; `upload_chunk` / `upload_status` / `cancel_upload` only reach uploads of the
  session's projects (other ids answer "not found"). The signed links it and `list_downloads` hand out open exactly
  one upload or one final / export of that project, for their methods, until they expire (services/signed.ts).
- **User presets** live in the project (`presets.json`) and are listed only to sessions that reach it.
- **Outputs.** Cuts, previews, stills and frames are written inside the project; finals next to it and exports in
  its `exports/` folder - never over a file that is a project's original video (also through a link).
- **No server paths out.** Results, errors and job logs name files by root (`media:/...`, see "Paths" at the top).
- **Limits.** At most 64 open MCP sessions per token; a session idle for 2 h is closed (open a new one). A tenant's
  quotas apply to every door (413 / 429 with `quota`).
- The editor UI, the REST API and the `reel` CLI run as their caller: the owner (`OWNER_ACTOR`: no media rule) or a
  tenant (`tenantActor`: the same media rule as a model); the same add_asset path / url limits and output guard.

## AI chat in the editor

The editor's right panel has two tabs, Inspector and Chat. In the chat the user writes what to change in plain
language (any language; the answer comes back in the language of the message) and a model on the server edits the
project through the platform's own tools. The edits land like any other edit: one history revision per edit call,
live in the timeline and the player of every open editor, undo / redo / History as usual. In the compact layout the
chat is a tab of the left panel. Picking a clip brings the inspector forward unless the user is writing in the chat
(its input has the focus or holds a draft).

**One source of truth.** The chat's tools are the MCP tools (server/src/chat/tools.ts): each turn opens an in-process
MCP session (`createMcpServer` over an in-memory transport) and calls the tools through it, so validation, the
actor's scope, path names, the version scope, undo history and the idea vault (records with `"via": "chat"`) are the
same code path as a connected model. The model is offered a curated subset: `get_project`, `get_clip`,
`grab_frame`, `list_effects`, `describe_effect` (several effects in one call: `names`), `list_presets`,
`search_emojis` (several words in one call: `queries`), `list_assets`, `edit_clips`, `remove_clip`, `set_keyframes`,
`edit_words`, `check_edit`, `still`, `undo`, `redo`, `report_limitation`, plus the chat's own tools (below):
`analyze_video`, `research`, `find_images`, `add_web_image`, `import_link`. Not declared, to keep every step small,
but still answered when called: the single-op shortcuts `add_clip`, `update_clip`, `move_clip`, `swap_effect`,
`apply_preset`, and the reads `analyze_video` already covers (`get_timeline`, `get_transcript`, `find_phrase`). With
Gemini every step must call a tool (function calling mode `ANY`) and the model answers through an `answer` tool
(chat/agent.ts `ANSWER_TOOL`), so it cannot end a turn with its plan in plain text; schema bounds Gemini refuses in
that mode (`maxItems` over 100, numbers past 1e9) are left out of the declarations. Their schemas come from the
registry with `id`, `version`, `base_rev`, `dry_run` removed and shorter descriptions where the MCP ones are long; `edit_clips`
shows only the six clip ops. The server fills the project id and the editor tab's version on every call, so an id the
model writes is replaced, and a tool outside the set is answered "unknown tool" without running.

**What the chat fixes before a call runs** (chat/tools.ts `normaliseArgs`): op aliases (`delete` -> `remove`,
`add_clip` -> `add`...), a clip id given as `id`, effect params written next to `op` instead of inside `params`,
stray whitespace in values, a one-line title over 18 characters broken in two lines, a text shorter than 1.2 s
lengthened, `get_transcript` without every word unless asked, `grab_frame` at most 4 frames of 240 px (360 at most) per
call (frames stay in the conversation for every later step). **Captions make room** (chat/captionRoom.ts): an
`edit_clips` batch that adds or moves a text / overlay clip gets the ops that trim, split (a copy with the same
params, never past the old end) or remove the captions clips under it, in the same batch (one undo step); captions
the batch adds skip the graphics already there. **Compact answers**: `describe_effect` without preset params, pixel
notes and duplicated help; `get_timeline` shots without their text; `get_project` without media urls, versions and
history; `list_effects` the first 12.

**The chat's own tools** (chat/tools.ts `LOCAL_TOOLS`, not MCP tools):
- `analyze_video` (chat/analysis.ts): the shots of the edited video with their cut times (the analysis shots merged
  with the edit's own cuts), per shot the framing (close-up / medium / wide from the height of the head), where the
  face, the eyes, the top of the head and the chin are and the free room around them (fractions of the frame, medians
  of the project's face track; a shot where the framing changes inside says so), the window inside the shot where a
  camera move fits (0.3 s from each cut), `cuts` (every change of picture) and `transition_cuts` (the cuts of the
  edit, where a transition can go), a placement hint (above the head when 20 % or more is free, else behind the
  person / split / low), the sentences with times, the clips already on the timeline, whether the person cut-out for
  behind-the-head effects is ready, and ONE contact sheet image (a frame from the middle of each shot, at most 12).
- `research`: one grounded call of the provider (`ChatProvider.ground`, Gemini: `googleSearch` + `urlContext` on
  `REEL_AI_RESEARCH_MODEL`, default `gemini-3.8-flash`; a YouTube link is watched as video input at low media
  resolution) answered in text with its sources. Function calling and the built-in tools are not combined in one call
  (the Gemini API only allows that through its Interactions API in preview), so research is a separate call whose
  findings feed the editing turn. Only links the user wrote in the conversation are read. Its tokens count in the turn.
- `find_images` / `add_web_image` (chat/webmedia.ts): openly licensed images from Openverse, filtered to CC0, Public
  Domain Mark and CC BY (never BY-SA, NC or ND, never mature), up to 6 results with ONE thumbnail sheet image;
  `add_web_image` copies only an image the search returned in this turn (the full file through the public-only fetch,
  else its preview) and records its title, source page, licence, author and, for CC BY, the credit line in
  `<project>.studio/asset-sources.json`; `list_assets` answers show it.
- `import_link`: a link the USER wrote and asked to use: a media file through the public-only fetch (netguard), or a
  video page of a platform (YouTube, Vimeo, TikTok... `socialPlatform`) with yt-dlp (`REEL_YTDLP` or `yt-dlp` on the
  PATH; mp4, at most 1080p and 500 MB, no playlist, no config files, 5 minutes) into the project's files, recorded as
  `user-link` with a note that the rights are the user's responsibility (the answer says so). Links the model found
  itself are refused. Without yt-dlp a platform link answers 501 and the user is asked for the file.

**Editing rules, applied to every `edit_clips` batch before it runs** (chat/rules.ts, from the same shots and cuts):
a camera move (catalog track `camera`, category `camera`) that crosses a cut, sits on one or comes closer than 0.3 s
is moved inside the shot it overlaps most (same length when it fits; a shot too short refuses the batch); a camera
move longer than 5 s ends at 5 s (ken-burns, pan, handheld, locked-on may last); a transition snaps onto the nearest
cut of the edit (between two pieces: the only places the editor takes one) within 0.6 s, one per cut, else the batch is
refused with the list of those cuts (a camera change recorded inside one piece is named as such); a batch that leaves two graphics (text / overlay
rows) on screen together for more than 0.3 s is refused (pairs the batch does not touch are not). What was moved comes
back as `rules_applied` and is kept with the card (`fixed`). A batch that adds clips before `analyze_video` ran in the
turn is refused ("look first"); a batch that adds 3 or more clips needs its `plan` (one line per item: time, shot and
framing, what and why, layout), which the panel shows folded under the change card and later turns read back.

**Who it acts as.** The signed-in user (phase 7 principal), narrowed: an `mcp` actor of the user's tenant, scoped to
this one project, strict media, never admin (`chatActor`, http/chatRoutes.ts). A user reaches only the chat of
projects in their own scope (others answer 404, like a missing project), and only their own conversation.

**System prompt.** The project's facts, then the playbook (chat/playbook.ts). How to work: read the request in the
context of the conversation (a message about what the user does not see or what is missing asks to ADD; remove only
on an explicit remove word; a truly ambiguous add-or-remove gets one short question and no change), list every part
and say plainly what cannot be done, look first (`analyze_video`, plus `list_assets` / `research` / `find_images` when
images or references are involved), plan, one batch, check (`check_edit` and 2-4 stills of the graphics placed), then
answer. Editing rules: camera moves inside one shot and chosen by framing (close-up: a slow push or none; medium:
punch-in / lean-in / zoom-point; wide: zoom-point toward the face), transitions only on the cuts that need one,
graphics never over the face or head (above the head when there is room, else behind the person: kinetic,
backdrop-word, spotlight; a split layout: split-screen, broll-split, split-headline; or a short cutaway), one graphic
at a time, no colour filters unless asked. Recipes by intent with values that look right. Answer: in the language of
the user's last message, one line per item with its time, then what was not done and why, then at most one question;
what was checked as a fact; no self-praise. The full guide, skills, catalog and templates are not sent: the model
reads an effect it does not know through `describe_effect`.

**Honest answers.** Every turn ends with an answer that matches what the tools did (chat/agent.ts): while nothing is
saved the model's text is held back; a reply that claims a change with no edit saved is never shown, the model is
asked once to make the change or say plainly that nothing changed; a model that stops silently is nudged once; when a
limit stops the turn, the pending calls are answered "not run" and the model writes its answer in one last step
without tools; if it still writes nothing, the server answers with the saved changes (the cards' summaries) and why it
stopped. The same read twice in a turn with no edit between is answered "already read above" without running. The
message sent to the model ends with "[Reply in the language of this message.]" (not stored). Graphics placed and
never looked at: before the model may answer it is asked once to look at them with stills (`LOOK_CHECK`). The answer
is the text of the model's last step (earlier steps' text is it thinking aloud between tools), and self-praise is
taken out on the server (`plainReply`: an opening "¡Listo!" / "Done!", sentences like "¡Quedó impecable!", "fluye
perfecto", "ready to post", the word "perfectamente" / "perfectly"), keeping the facts. A model step that streams for
more than 180 s is stopped as an error.

**Pictures and links in a message.** The panel attaches up to 4 pictures (button, paste or drop; scaled in the
browser to 1600 px), sent as `attachments`; the server saves each as a project file (`chat-<name>.<ext>`, the normal
asset path) before the turn, the model sees them (Gemini inline images) and reads their paths, and the kept turn lists
them (`attachments: [{name, path, url}]`) so the panel shows thumbnails. Links in a message are shown as links; the
model may read them (`research`) and import one only when asked (`import_link`).

**Context from the editor.** The panel sends the selected clip ids and the playhead with each message; the model
reads them as a line after the message (`[Editor: playhead at 4.50 s; selected on the timeline: c1 ...]`), so "this
clip" and "here" work. The kept conversation stores the message only.

### Endpoint

```
GET    /api/projects/:id/chat    {available, limits: {max_steps, max_message, turns_per_hour, history_turns}, turns: [...]}
DELETE /api/projects/:id/chat    forget this user's conversation on this project (the edits stay) -> {ok: true}
POST   /api/projects/:id/chat    body {message, selected?: [clip ids], playhead?: s, version?, attachments?: [{name, mime: image/png | jpeg | webp | gif, data: base64}] (at most 4, 8 MB each)} (or X-Reel-Version)
                                 -> 200 text/event-stream, one turn:
  event: start        {steps, attachments?: [{name, path, url}]}
  event: text         {delta}                                  the answer as it is written
  event: tool         {id, name, edit}                         a tool call starts
  event: tool_result  {id, name, ok, edit, summary, changes: [{action, fx, start, end, clipId}], rev, ms, plan?, fixed?}
  event: done         {reply, usage: {input, output, total, cached?}, steps, stopped?: max_steps | max_tokens | aborted | safety}
  event: error        {error, code: provider | server}        the turn ended on an error (edits made before it stay)
  refused before the stream: 400 empty / too long message, 404 project not in scope, 409 {code: "busy"} a turn of
  this user is already running on the project, 429 {code: "rate_limit", retry_after} too many turns this hour,
  503 {code: "no_key"} no key on the server, 501 a provider without an adapter yet
```

`: ping` comments keep the stream open through proxies every 15 s. Closing the request (the panel's stop button)
stops the turn after the tool call in progress. Each `tool_result` of an edit carries the plan revision it made: the
panel's undo button on that card steps the saved history back when it is still the project's last change (otherwise
it points to the History tab).

### Model, key and limits (server environment)

| variable | default | meaning |
|---|---|---|
| `REEL_AI_API_KEY` | empty | the key; empty = the chat answers "not set up" (503) and the panel says so. Never sent to the browser, never logged, never in the engine's environment (`cleanEnv` drops it) |
| `REEL_AI_PROVIDER` | `gemini` | `gemini` = the Gemini API (`generativelanguage.googleapis.com`), `vertex` = Vertex AI express mode (`aiplatform.googleapis.com`); `anthropic`, `openai`, `openrouter` answer 501 until their adapter exists (chat/provider.ts is the interface, chat/setup.ts picks it) |
| `REEL_AI_MODEL` | `gemini-4-argon` | the model (measured below) |
| `REEL_AI_MAX_STEPS` | `20` | tool steps per turn (model calls that asked for tools); past it the model answers once without tools and the turn ends `stopped: max_steps` |
| `REEL_AI_TURN_TOKENS` | `400000` | tokens per turn (input + output, every step summed): the cost cap; past it the model answers once without tools, `stopped: max_tokens` |
| `REEL_AI_MAX_OUTPUT_TOKENS` | `16384` | output tokens per model step (thinking included); a step cut by it before its call is complete is told once to send a smaller batch |
| `REEL_AI_TURNS_PER_HOUR` | `30` | turns per user per hour (429 past it) |
| `REEL_AI_HISTORY_TURNS` | `6` | turns kept per user and project, and sent back to the model |
| `REEL_AI_THINKING` | empty | a Gemini thinking level (`minimal`, `low`, `medium`, `high`); empty = `low` for the default model, else the model's default |
| `REEL_AI_RESEARCH_MODEL` | `gemini-3.8-flash` | the model of `research` (web search, url context, YouTube video) |
| `REEL_YTDLP` | `yt-dlp` | the yt-dlp program `import_link` uses for a platform video page; absent = those links are refused with a message |

Fixed: a message is at most 4000 characters, a tool answer sent to the model at most 12000 characters (a longer one
is cut and the model is told to ask for less), at most 10 tool calls per model step, at most 2 images per tool answer
(`still`), one turn at a time per user and project. The conversation is stored in the state folder, owner-only
(docs/CONTRACT.md "AI chat conversations").

Measured (2026-10-30, Gemini API, an 87 s vertical talking-head project with captions; docs/ROADMAP.md has the
table): the owner's five-message conversation (a full edit; camera by angle with nothing over the head and images from
the internet; camera moves that clash with cuts; "I don't see overlays or transitions"; transitions on the cuts that
need them). With `gemini-4-argon` at thinking `low` (the default; input 2.00 / cached 0.10 / output 10.00 USD per
million tokens until 2026-11-30, double after) every message was done and checked with stills: the full edit in 7
steps, 169 s, USD 0.164; the ambiguous message answered with one question (USD 0.038); the five messages USD 0.94 in
all. With its default thinking the full edit cost USD 0.247 (6 steps). `gemini-3.8-flash` (0.75 / 0.075 / 3.75) read
one thing per step, reached the token cap twice and saved nothing on one message (USD 0.15-0.19 each);
`gemini-3.5-flash-lite` (0.30 / 0.03 / 2.50) costs USD 0.025 per full edit but still read "I don't see overlays" as
"remove everything". Small requests with the default: USD 0.02-0.06, 14-42 s. `usage.cached` in the `done` event is
the cached part of the input when the provider reports it; `usage` includes the tokens of `research` calls.

## Usage recording

Anonymised usage of the tools is recorded to improve the product: which MCP tools (also those the editor's AI chat
calls, `"via": "chat"`) and REST routes are called, their
params with personal data removed, errors, retries and timings. No media, transcripts, caption texts, brand names,
handles or calls to action, and no ids or names of projects or people (they are replaced by keyed pseudonyms). The
editor's own calls are not recorded. Nothing of it is readable through MCP, REST or the editor. The MCP server
instructions carry a one-line notice of this.

`report_limitation {what, kind?, tool?}` is optional: when a request cannot be done with these tools, say what was
missing in one or two short sentences, without personal data (`kind`: missing_tool, missing_param, missing_effect,
wrong_result, unclear_docs, too_slow, other). It answers `{recorded: true}` and changes nothing; then tell the user
what you can do instead.

## REST routes added for editing clients

```
GET  /api/catalog/effects?search=&category=&track=&status=&include_rejected=1   ranked one-line effects
GET  /api/catalog/effects/:name                  one effect explained (404 with "did you mean")
GET  /api/catalog/guide                          {guide (markdown), rules}
POST /api/projects/:id/edits {ops, dry_run?, force?, snap?, summary?, base_rev?}   400 {error, details:{errors, warnings}}
GET  /api/projects/:id/check                     check_edit
GET  /api/projects/:id/timeline                  get_timeline
GET  /api/projects/:id/find?q=&max=              find_phrase
POST /api/projects/:id/frames {times, width?}    [{t, ref, url}] JPEG frames without effects
POST /api/projects/:id/assets {name?, data | url | path}   {name, path, url, kind, use}
POST /api/projects/:id/assets/import {name?, data | url | path}   the same, waiting until probed (+ media)
POST /api/projects/:id/media {asset, start?, end?, in?, out?, layout?, row?, sync?, offset?, params?}   place_media
POST /api/projects/:id/media/range {clipId, start?, end?, in?, out?}   set_media_range
POST /api/projects/:id/media/sync {clipId | asset, apply?}        sync_media
POST /api/projects/:id/media/switch {start, end, to}               switch_source
GET  /api/knowledge/ideas?q=&category=&format=&max_duration=&limit=  search_ideas
GET  /api/knowledge/recipes                                         list_recipes
GET  /api/knowledge/recipes/:name                                   get_recipe
GET  /api/knowledge/catalog?category=&page=&page_size=              list_ideas
GET  /api/knowledge/ideas/:ids                                      get_idea (comma-separated, up to 5)
GET  /api/scenes/guide?topics=render,place                          get_scene_guide
GET  /api/scenes/templates                                          list_scene_templates
POST /api/projects/:id/scenes/brief {start, end}                    scene_brief
POST /api/projects/:id/scenes/build {template, start, end, params?, inline?, request?}   build_scene
POST /api/projects/:id/scenes/lint {scene, mode?, platforms?}       lint_scene
GET  /api/scene-builds/:token                                       the built file (the token is the credential; 15 min)
GET  /api/projects/:id/clips/:clipId/keyframes                     list_keyframes
POST /api/projects/:id/clips/:clipId/keyframes {ops, time?, dry_run?}   set_keyframe / set_keyframes / move / remove
GET  /api/projects/:id/presets?fx=                                 list_user_presets
POST /api/projects/:id/presets {clipId, name, keys?, include_position?, exact?, replace?}   save_preset
DELETE /api/projects/:id/presets/:presetId                         delete_preset
POST /api/projects/:id/audio/beds {voice?, music?, sfx?}           set_audio_beds
PATCH /api/projects/:id/audio/voice {...}                          set_voice_audio
PATCH /api/projects/:id/music {..., remove?}                       set_music
POST /api/projects/:id/pieces/audio {piece | pieces, gain_db?, mute_audio?, audio_offset?}   set_piece_audio
POST /api/projects/:id/framing {zoom?, x?, y?, reset?}             set_framing
PATCH /api/projects/:id/words {changes: [{index, w?, s?, e?, remove?}]}   edit_words
POST /api/projects/:id/clips/duplicate {clipIds, at? | offset?, track?}   duplicate_clips
GET  /api/projects/:id/downloads?job=&ttl=                         list_downloads (signed links)
GET  /api/projects/:id/brand                                       get_brand_kit
PATCH /api/projects/:id/brand {...}  PUT (replace)  DELETE          set_brand_kit (merge / replace / clear)
```

## reel CLI

```
reel effects [category | words ...]       e.g. reel effects show comments
reel describe <fx>
reel timeline <id>      reel find <id> <phrase ...>      reel frame <id> <t ...>
reel add <id> <fx> <start> [end] [k=v ...] [--force] [--snap]      reel set <id> <clipId> k=v ...
reel edit <id> ops.json [--dry-run] [--force] [--snap]             reel check <id>
reel asset <id> <file | url> [--name N]
reel upload <id> <file> [--name N]      reel upload new <file>      (any size, 8 MB resumable chunks)
reel downloads <id>                     reel download <id> [file | final] [--out DIR] [--version V]
reel brand <id> [k=v ...] [--set kit.json [--replace]] [--clear]   e.g. reel brand P palette.primary=#1F6FEB fonts.display="Montserrat:800" tone=warm,direct
reel lint <id> <scene> [--geometry] [--platforms tiktok,reels,shorts] [--all]   (lint_scene; exit code 2 when it finds errors)
reel tools                              reel tool <name> ['{json}' | k=v ...]   (any MCP tool, e.g. reel tool set_keyframe id=P clipId=c_1 param=zoom t=0 value=1.2)
```

## Examples of common requests

**"Add a caption"** - captions read the corrected words, so only the time range is needed:
```json
{"tool": "find_phrase", "arguments": {"id": "P", "text": "the real problem"}}
{"tool": "edit_clips", "arguments": {"id": "P", "ops": [{"op": "add", "fx": "captions", "start": 1.2, "end": 6.4}]}}
```

**"Show these 5 comments"** - `messages` stacks them above the head (one per item, keep each short):
```json
{"tool": "edit_clips", "arguments": {"id": "P", "ops": [{"op": "add", "fx": "messages", "start": 8, "end": 11.5,
  "params": {"text": "how did you do this?|which app is it|send the template|need this|wow", "title": "Comments"}}]}}
```
One comment answered on screen: `comment-box` with `text` (the comment), `handle`, `reply`.

**"Put a zoom transition at every cut"** - read the cuts, choose the zoom by what each cut does:
```json
{"tool": "get_timeline", "arguments": {"id": "P"}}
{"tool": "edit_clips", "arguments": {"id": "P", "ops": [
  {"op": "add", "fx": "zoom-in", "params": {"at": 3.2}},
  {"op": "add", "fx": "zoom-through", "params": {"at": 6.8}},
  {"op": "add", "fx": "zoom-out", "params": {"at": 9.5}}]}}
```

**"Use frames of the video as cards"**:
```json
{"tool": "grab_frame", "arguments": {"id": "P", "times": [7.1, 8.4, 10.2]}}
{"tool": "edit_clips", "arguments": {"id": "P", "ops": [{"op": "add", "fx": "refs", "start": 0.3, "end": 3.0,
  "params": {"images": "@7.1|@8.4|@10.2", "labels": "Hook|Cuts|Captions", "mode": "push", "live": "1"}}]}}
```

**"Make the hook stronger"** - read the first 6 s (`get_timeline`, `get_transcript`), then in one batch: `refs`
(mode push, live 1) with `@t` of the best later moments, a `text` or `kinetic` title on the key line (times from
`find_phrase`), a `crash-zoom` on the first cut; `check_edit`; `still` at 1.5 s and 4 s and look.

**"Change the transition" / "another style"** - `swap_effect {clipId, fx: "zoom-through"}`;
`list_presets {fx: "text"}` then `apply_preset {clipId, preset: "looks-pop-sunset"}`.

**"Use this image"** - `add_asset {id, url: "https://.../photo.jpg"}` (or `data` base64, or `path`), then put the
returned `path` in `images` (cutaway, refs, split-screen) or `source` (bg-replace mode image).

## Scripted session (server/test/ai-session.test.ts)

The server tests run a session purely through MCP against a scratch project and check the resulting plan: read the
timeline, put a transition on every cut chosen by context, add captions where nothing else is on screen, show a
list of comments, use frames of the video as hook cards, restyle and swap, fix a refused edit from the error it
returned, undo a whole batch in one step, and finish with `check_edit` clean.

Recipes (server/test/recipes.test.ts) run real reel requests end to end through MCP only, without the engine (a
stand-in writes the renders): a hook with a title, a crash zoom on the first cut and a keyframed slow zoom; captions
restyled, moved, a word corrected and the look saved as a preset and reused; B-roll uploaded in chunks, placed as a PiP
with fades and keyframed opacity; export, render and the download links (also with a token that only opens /mcp);
the beds, voice, music arrangement, framing and the voice of a piece; a raw take cleaned of its retakes then restyled
with set_params in one undo step; a style read from an edit and applied to a new version, with the timeline gestures.

## Control by path (every value of the edit, one undo step)

Any value the inspector, the audio panel, the row headers or the piece inspector can change is reachable by path, so a
model never needs one tool per field:

| tool | params | what it does |
|---|---|---|
| `describe_item` | `id`, `item?` | no item / `"project"`: the index of every item (settings, framing, music, audio, beds, each row, each clip, pieces, words, export) and the path grammar. A clip id (or `clips.<id>`), `rows.<id>`, `settings`, `framing`, `music`, `audio`, `beds`, `pieces[.<n>]`, `words.<i>`, `export`: every editable value with `path`, `type`, `value`, `set` (else the default applies), `default`, `min` / `max` / `unit` / `options` / `option_help`; for clips `animatable` and the keys already there |
| `set_params` | `id`, `set: {path: value}` (or `[{path, value}]`), `ops?` (edit_clips ops), `dry_run?`, `force?`, `snap?`, `summary?`, `base_rev?` | changes them all; `null` = back to the default / removed |

Paths: `clips.<clipId>.<param>` (any effect param, `opacity`, `fade_in`, `fade_out`, `sfx`, `sfx_gain`; `start`, `end`,
`track`, `enabled`, `name`, `fx`), `clips.<clipId>.keyframes.<param>` (a whole track), `rows.<rowId>.<name | hidden | lock |
mute | solo | gain_db | order>`, `beds.<voice | music | sfx>.<mute | gain_db>`, `settings.<grade | sfx | sfx_bank | loudness
| ceiling>`, `framing.<zoom | x | y>` (`framing: null` resets), `music.<key>` (`music: null` removes it), `audio.<key>`,
`pieces.<n>.<gain_db | mute_audio | audio_offset>`, `words.<i>.<w | s | e>` (`words.<i>: null` removes the word). A clip id
alone works as the first part (`"c_12ab.size"`).

Every value is checked like the dedicated tools (catalog ranges, enums, colours, media inside the project, keyframes, music
and voice settings, rows); any error saves nothing and says how to fix it. Plan paths are ONE revision (one undo step);
pieces one cut revision (a re-cut job follows), words one words revision. A new `start` keeps the clip's keyframes where
they are in time, like the inspector's Start field (`update_clip start` does not). The answer carries `values`: every
changed path as saved.

```json
{"tool": "set_params", "arguments": {"id": "P", "set": {"c_41f5.size": 0.08, "c_41f5.y": 0.62, "clips.c_9a.keyframes.zoom": [[0, 1, "inout"], [2.5, 1.3]], "settings.grade": "natural", "audio.denoise": 0.6, "beds.music.gain_db": -6, "framing.zoom": 1.08, "rows.captions.name": "Words"}}}
```

Timeline gestures of the editor with no tool before: `ripple_delete_clips {clipIds}` (Shift+Del: the later clips of each
row close up), `trim_clip {clipId, edge, to, mode: trim | ripple | roll}` (plain trim, the B tool, the N tool; errors give
the allowed range), `roll_pieces {piece, to | delta}` (the N tool on the footage: the edit point between two pieces moves,
nothing else does), `list_jobs {id?, active?}` (the jobs popover). REST: `GET /api/projects/:id/items?item=`,
`POST .../params`, `POST .../clips/ripple-delete`, `POST .../clips/trim`, `POST .../trim/roll_pieces`; CLI: `reel tool <name>`.

## Retakes and suggested cuts

`find_retakes {id, kinds?, transcript?, keep_fillers?, extra_fillers?, extra_meta?, extra_hesitations?}` reads the words of
a raw take and lists every place a cut might go - nothing is cut:

- `retake`: a line said again within 40 s (the last good take usually wins; a long attempt counts only when its words come
  back); `false_start`: an opening repeated right away, or a short phrase that stops before a pause; `filler`: hesitation
  sounds (um, uh, eh, em... always, high confidence) and soft fillers (check them); `meta`: talking to yourself ("wait",
  "sorry", "let me start again"); `alt_hook`: takes of the opening line recorded after the body.
- Each candidate: `id`, `kind`, `text` (what goes), `start` / `end` (edit seconds, up to the start of what is kept),
  `said_again` / `keeper_at`, `confidence`, `why`. Plus `transcript`: the phrase lines with the pauses, to judge.
- Detection is language-neutral (word sequences and timing); fillers and "talking to myself" phrases of other languages
  come from the caller (`extra_fillers: ["o sea", "este"]`, `extra_meta: ["perdón", "otra vez"]`).

`cut_retakes {id, ids, mode?, remove_orphans?, ...the same extra_*}`: `suggest` (default) returns the merged ranges and how
every join reads (`"... before | after ..."`); `apply` cuts exactly those (keep_only of everything else: one undo step,
ripple, the source untouched). Ids change when the words change: find again after a cut. REST: `GET
/api/projects/:id/retakes`, `POST .../retakes/cut`.

`find_highlights {id, min?, max?, count?, context_openers?}`: for a long video, every run of whole sentences of the asked
length scored from the words (speech rate against the whole video, words in the first 3 s, numbers, a question in the
hook, loudness against the rest, ending on a sentence end, an opening that leans on earlier context) and the best that
never overlap. Judge them on the hook alone; nothing is cut. REST: `GET /api/projects/:id/highlights`.

## Styles ("edit mine like these")

A style is the measured way a set of videos is edited, kept per user (tenant) in the server state and listed to no one else:

| tool | what it does |
|---|---|
| `measure_style {id, name, assets? / refs? / urls?, replace?, wait?}` | 3-6 references of ONE format (files of the project, analysed references, public direct links; social platforms refused) are analysed by the engine once (with their words) and aggregated: `pace` (cuts per minute, also by third, median shot, words per minute, pauses left between phrases), `transitions.mix`, `zoom` (per minute, push or punch), `camera`, `captions` (band, size, words per caption), `text` cadence, `face`, `look.palette`, `sound` (music, sound hits, loudness, BPM), `hook` timings, `spread`, `warnings`. A reference of another format is left out with the reason |
| `style_from_project {id, name}` | the same numbers read exactly from one of the user's own edits |
| `list_styles`, `get_style {style}`, `delete_style {style}` | the user's styles |
| `update_style {style, name?, set?, transitions_mix?, add_rules?, remove_rules?}` | correct numbers (font, accent and case are never measured: set them after looking at the references) and add the user's rules ("captions smaller") |
| `apply_style {id, style, parts?, mode?, new_version?}` | captions with the measured place / size / words per caption, transitions on the free cuts in the measured mix (mapped to ours, never the rejected ones), camera moves on sentence starts at the measured rate, sound design on / off. `suggest` checks and changes nothing, `apply` is one undo step, `new_version` puts it in a new version. Also `suggestions` with the exact call for what is never done on its own (pauses, retakes, music, graphics cadence) and the style's `rules` |

Every number comes from a measurement and the heuristics are named in the style. REST: `GET /api/styles`, `GET` / `PATCH` /
`DELETE /api/styles/:style`, `POST /api/projects/:id/styles/measure`, `.../styles/from-project`, `.../styles/apply`.
Recipes: `edit-in-a-style`, `clean-a-raw-take`, `shorts-from-a-long-video`, `format-teardown`, `learn-the-users-taste`,
`product-video-from-a-site`.

the beds, voice, music arrangement, framing and the voice of a piece.

## Sound design of an edit (frame-exact) and the user's sound library

Sounds follow the moments the edit itself declares; nothing is guessed from the picture. Covered moments are never
doubled, every sound lands on the project's frame grid with the lead its kind needs, and the result is measured.

| tool | params | returns |
|---|---|---|
| `sfx_moments` | `id` | every transition, graphic / text in and out, beat (`at`, `ticks`, `times`), media clip in / out and jump cut: `t`, `frame`, `kind`, `clip`, `speech`, `covered` (`auto` = the effect's own sound, `scene` = a take's scene events, `placed` = plan.audio.sounds, null = a hole); `summary` |
| `sfx_place` | `id`, `density?` (minimal \| balanced \| rich), `library?`, `ui_family?`, `ui_source?` (bank \| set), `duck_db?`, `max_per_10s?`, `skip?`, `dry_run?` | `cues` saved in `plan.audio.sounds` (`by: "sfx"`, one revision; a new run replaces only its own), `report` (`decisions` with the reason of each moment, sources used, sounds under speech, busiest 10 s, longest gap, first sound) |
| `sfx_verify` | `id` | `sync` (designed hit vs measured hit, in frames: pass within one frame), `peaks` (true peak of the effects bus), `loudness` (LU under the voice), `pace`, `problems`, `fixes` |
| `sfx_clear` | `id` | removes the `by: "sfx"` sounds only |
| `sound_library_import` | `id`, `library`, `assets?` or `match?` (`"sfx/*"`) | up to 200 files per call (600 per library) of the project's assets into a private pack, each indexed: role, event, length, audible length, hit time, loudness of the file, words |
| `sound_library_search` | `id`, `library?`, `query?`, `role?`, `event?`, `min_dur?`, `max_dur?`, `target_dur?`, `limit?` | ranked sounds with `event` (`pack:<name>`), role, length, hit time, words, score and why |
| `list_interface_sounds` | `family?`, `category?` | the CC0 interface set: 12 families (what each sounds like) x 72 cues by category, names only |
| `get_sfx_guide` | `topic?` (workflow, sounds, timing, density, library, ui-set, verify, scenes) | short task rules (`sounds`: which bank event fits which moment) |

REST: `GET /api/projects/:id/sfx/moments`, `POST .../sfx/place`, `GET .../sfx/verify`, `DELETE .../sfx`,
`POST .../sound-libraries/:library`, `GET .../sound-libraries/:library/search`, `GET /api/ui-sounds`. CLI: `reel tool <name>`.
Engine: `python -m studio sound sfx moments|place|verify|library|uiset`.

- Sources, in order: the user's library (a sound assigned to the event, else one its index says plays it, taken in
  turn), the product bank, the CC0 interface set (`ui:<cue>` or `ui:<family>/<cue>` events: undo, copy, lock,
  purchase, level-up... that the bank has no type for). `plan.audio.sounds` accepts `{t, event}` with any of these names.
- Timing: taps / clicks / keys / ticks / toggles 12 ms before the frame; moves (whoosh, swish, zoom transitions) peak
  after the motion starts (40 % of the move, at most 0.12 s), 20 ms after a transition's cut; the rest on the frame.
- Silent on purpose: jump cuts, dips and fades, exits (below `rich`), clips with `sfx: "off"`. At most 4 / 7 / 10
  sounds per 10 s (minimal / balanced / rich), never two within 0.25 s; a sound in the first 2 s when a moment is there.
- Under speech (words_out.json) a sound drops `duck_db` (default 4, moves 2 more); the music keeps ducking under the
  voice on its own.
- A library is a private pack of ONE project (`<project>.studio/sounds/<library>/`, `index.json` next to `pack.json`):
  another project, a session bound to another project and another tenant cannot list, search, place or play it, and
  only files of the project's own assets can be imported (server/test/sfx.test.ts). Library tools are not recorded in
  the usage vault.
- Scene to After Effects is an internal, owner-only tool (`server/src/tools/sceneAe`, `.claude/skills/scene-to-ae`):
  not exposed over MCP or REST.

## Green / blue screen (chroma-key, analyze_key)

Footage shot on a green or blue screen is keyed by the `chroma-key` effect (camera row, `category: background`):
`describe_effect {names: ["chroma-key"]}` lists every param with its range and help, `edit_clips` / `set_params` change
them like any effect, and the editor draws it live with the same maths as the export (WebGL2 float targets; the
export is `studio/chroma.py`). Recipe: `get_recipe {names: ["green-screen-key"]}`.

| step | what it does | params |
|---|---|---|
| screen | the screen colour: auto = median of the strongest green / blue samples of the clip's first frame | `screen` auto / green / blue / color, `screen_color` |
| plate | what the empty screen looks like at each pixel (uneven light, creases): auto = built from the frame's own screen pixels; frame = an empty frame | `plate` auto / frame / none, `plate_at` |
| key | colour difference: 1 - d(pixel) / d(plate), d = screen channel minus the larger of the other two | `balance`, `softness`, `clip_black`, `clip_white` |
| person | the tracked person matte fills holes inside the person (green shirt, held object, keeps its colour) and drops faint bits far from them | `person` off / auto / on |
| edges | guided-filter refinement of the uncertain band at full resolution, then choke / expand and feather | `refine`, `choke`, `soft` |
| colour | the plate unmixed from soft edges, spill limited, the removed light given back in the new background's tone | `unmix`, `despill`, `despill_method`, `despill_balance`, `spill_tone`, `spill_color` |
| output | colour / image / video / blur behind, or `transparent`: the person is lifted over the Video rows (a full clip there becomes the background) | `mode`, `color`, `source`, `fit`, `blur`, `dof`, `bright`, `wrap` |
| check | `view` matte (white kept, black removed, grey see-through), spill, plate | `view` |

`analyze_key {id, clip?, from?, to?, samples?}` (REST `GET /api/projects/:id/key?clip=&from=&to=&samples=`) changes
nothing: it reports the screen (`color`, `kind`, `found`), the emptiest frame (`plate.emptiest_t`, `screen_share`; at
0.97 or more it is an empty screen: `plate: "frame"`, `plate_at`), how uneven the light is, and for a few frames of a
chroma-key clip's stretch, with that clip's params and the person matte off: the share of the frame that is screen,
removed, solid, see-through, `noise` left in the screen, `holes` in the subject and the `spill` taken out; `suggest`
gives params to change and `notes` why. The image is a contact sheet, one row per frame: the frame | the matte.

Workflow: `analyze_key {id}` -> add the clip (`edit_clips`, `start` 0, `end` = duration) -> `analyze_key {id, clip}`
and apply `suggest` -> `set_params {"<clip>.view": "matte"}` + `still` at hair, fast moves and the frame edges ->
`view: "final"`. Graphics after the key on Layers rows use the key's matte (`behind` effects go behind the person).

## Objects and depth (cut out and follow any object; how near every part of the picture is)

Two more perceptions next to the Eyes above, computed on demand only (nothing runs when a project opens) and cached
next to the cut. `get_object_guide {topic}` gives the rules of one task: track, hide, behind, highlight, depth, photo.

- `track_object {id, t, point | box, label?, object?, from?, to?, rate?}`: segments the object under the point (or
  inside the box; pixels of a 1080-wide frame) at t and follows it forward and backward through its shot. It stops at
  hard cuts, where the object has left the frame for 1 s, at from / to, or 15 s each way by default (60 s at most per
  call). Answer: `object` (the id), `label`, `from` / `to`, `frames`, `keys`, `visible` (share of the stretch the object
  is seen), `hidden_at`, `box_path` ({t, x, y, w, h} or {t, gone}) and a contact sheet (6 moments, the object tinted). `object`
  re-tracks an existing id (a better click, or after the edit changed). Cost on a CPU: about 1-4 s per key frame, 5 key
  frames per second of video by default (`rate` 1-15).
- `list_objects {id, t?}`: the tracked objects (with t: those on screen then, with their box); `stale` = tracked
  before the edit changed. `see_objects {id, t, object?}`: a still with every object tinted and outlined.
  `remove_object {id, object, protect?}`: forget it, or only say whether `find_space` keeps graphics off it.
- `find_space`, `free_zones` and the AI view's free zones treat every tracked object as protected (a held laptop is not
  free space), unless `protect: false`.
- `depth_at {id, t}`: a still (the frame and its depth, near = bright), the share of near / middle / far, the depth of
  the person and of each tracked object (0 = farthest, 1 = nearest). The first call on a stretch samples it every
  0.5 s (about 1-3 s per sample on a CPU), later calls are instant.

Effects that use them (ordinary clips, every parameter in `describe_effect`, keyframes allowed):
- `object-hide {object, mode: blur | pixelate | fill, amount, cell, color, grow}`: hide a screen, a logo, a plate.
- `object-outline {object, color, width, glow, tint}`, `object-spotlight {object, dim, blur, feather}`,
  `object-sticker {object, x, y, scale, rotate, border, border_color, shadow}`: point at it; the sticker is a live
  cut-out copy placed in free space.
- `object-front {object}`: graphics that go behind the person (text `behind: 1`, kinetic, backdrop-word) also go
  behind the object: a title BEHIND the object. `depth-front {plane, soft}` does it for everything nearer than a plane.
- `depth-focus {focus, range, amount, person}`: blur by distance from a focal plane; focus -1 = the person (one depth,
  the edges of the person matte); keyframe `focus` for a focus pull.
- `photo-depth {src, move, amount, zoom, focus}`: a still photo as a 2.5D camera move (near moves more than far).

Object and depth clips edit the picture itself, so they render first in the frame (before camera moves, transitions and
graphics), whatever their row. The live preview draws them from the same stored masks and depth maps the export uses.
The player's AI view (the person button) also shows the tracked objects as tinted outlines with their labels; it is
never exported. Models (fetched the first time they are needed, `models.json` groups `objects` and `depth`, not in the
image until used): the tiny video segmentation model 2.1 as four ONNX graphs at 512 px (168 MB) and the small relative
depth model as one ONNX graph (99 MB), both Apache-2.0, on the fastest ONNX Runtime provider whose answers match the
CPU's (a GPU driver that computes them wrong is skipped). Recipes: `title-behind-an-object`, `hide-an-object`,
`depth-focus-and-photo-moves`.

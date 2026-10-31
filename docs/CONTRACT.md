# Reel Studio - system contract

Three parts, one source of truth (the project file). Everything else is derived and cached.

```
web/      React + Vite + TypeScript editor (browser)           talks to server only (REST + WebSocket)
server/   Node + TypeScript (Fastify) API, jobs, media, CLI    runs the engine as subprocesses, never imports Python
studio/   Python engine (analysis, matting, effects, render)   CLI only: python -m studio <cmd> ... --json
```

The AI works from the terminal (edits project files and/or calls the `reel` CLI); the server watches project
files and pushes changes to every open editor, so AI edits and human edits meet in the same timeline.

## 1. Project = a `<stem>.studio/` folder next to the source video

| file | owner | meaning |
|---|---|---|
| `plan.json` | editor / AI | **the project document** (below). Saved by the server; AI may edit it directly. |
| `edl.json` | editor / AI | kept segments of the source in edit order: `{"segments":[{"start","end","gap_before"?}], "fps":30, "audio":"voice"}` |
| `cut.mp4`, `cut.timeline.json` | engine (`cut`) | edited base video (CFR 30, gaps black and silent) + map source->edit time per piece (`src_start/src_end/out_start/out_end/frames/gap_before`), `cuts` (edit-time cut points) |
| `analysis.json`, `words.json`, `sheets/` | engine (`analyze`) | transcript (source time), shots, silences, contact sheets |
| `words_out.json` | engine / AI | corrected words in **edit time** `[{w,s,e}]` - captions read this |
| `history/NNNNNN.json` | server | every saved revision of plan.json (server-side safety net; undo/redo itself is client-side) |
| `presets.json` | server | user presets of this project (looks saved with `save_preset`; see "Style presets") |
| `brand.json` | server | the project's brand kit (`set_brand_kit`; see "Brand kit") |
| `renders/preview_<version>.mp4`, `renders/still_<version>_<t>.png` | engine | draft preview video, still frames (one per version; `renders/preview.mp4` = older previews) |
| `cut.studio/` | engine | caches for the cut (tracking chunks, render chunk cache, refs) - never edit |
| final deliverable | engine | `<source folder>/<name>_editado_FINAL.mp4` (one file, overwritten) |

### plan.json
```jsonc
{
  "version": 2,
  "grade": "none",               // whole-video look: none (default, as shot) | creator | cinematic | natural
  "sfx": true,                    // automatic sound design
  "sfx_bank": false,              // the effects' sounds from the sound bank (see "Sound bank and sound events")
  "sound_pack": null,             // a private sound pack of this project that wins over the bank
  "loudness": "loud",             // loud | social | reference | number (LUFS)
  "ceiling": -1.0,
  "music": {"file": "...", "under_voice": 9, "duck": 4, "carve": 4},   // optional
  "effects": [
    {
      "id": "c_7f3a",             // stable id (server assigns if missing)
      "track": "overlay",         // the clip's row: overlay | overlay-2 | text | video-2 ... (see "Rows" below)
      "fx": "orbit",              // effect name from the catalog
      "start": 0.0, "end": 3.0,   // seconds, edit time
      "enabled": true,            // false = kept in the project but not rendered
      "_label": "Hook orbit",     // optional, UI only (keys starting with _ never reach the effect)
      "images": "@7.6|@12.4",     // effect params: any other key, values are strings or numbers
      "count": "6"
    }
  ]
}
```
Render order: by group (camera, grade, video rows, overlay/text/captions rows, transitions), inside a group by row
(higher rows draw on top), inside a row in plan order - see "Rows" below.
Keys starting with `_` are **UI-only** and never reach effects (`_label` = the clip's name in the timeline, `_color`,
`_locked`...). Every other key is an effect param. Params are strings or numbers; booleans are written `"1"`/`"0"`.
`enabled: false` (or "0") clips stay in the project but are not rendered.

### Clip animation, opacity, fades (every effect)
Generic clip keys, applied by the engine to ANY effect and mirrored by the editor's live preview:
- `opacity` 0-1 (default 1): the effect's result is mixed with the frame before it (`out = before + (after-before)*opacity`).
- `fade_in`, `fade_out` (seconds, default 0): opacity ramps at the clip's edges.
- `keyframes`: `{"<param or opacity>": [[t, value, ease], ...]}` - t in seconds RELATIVE to the clip start, ease =
  `linear|in|out|inout|hold` (how the curve leaves that key). Numeric params are interpolated every frame; text
  params switch at keys (hold). Example: `{"opacity": [[0,0,"out"],[0.4,1,"linear"]], "zoom": [[0,1,"inout"],[2,1.3,"hold"]]}`.
  Editing clients check every key value against the range of the param it animates (opacity 0-1) and refuse keys of
  params the effect does not have; the keyframe tools (docs/AI.md "Keyframes") also keep t inside the clip.
### Stage transforms (moving things on the player)
What a drag on the editor's player writes; the engine renders exactly the same (live preview: web/src/model/stageXf.ts).
- `plan.framing = {"zoom": 1.2, "x": 0.05, "y": -0.02}` (optional, whole video): the base video is scaled by `zoom`
  (0.1-8) about the frame centre, then moved by `x`/`y` fractions of the frame. Applied to every frame of the edited
  video before any effect (camera frames, transition sides, person matte and face track), so effects follow the
  reframed person. Outside the moved picture is black: the editor keeps `|x|, |y| <= (zoom - 1) / 2` when zoomed in,
  so edges only show when the video is shrunk below the frame on purpose. `null` removes it.
- Effects with a position of their own are moved through it: `text` / `counter` `pos=custom` + `x`/`y` (+ `size`),
  `sticker` / `emoji` `anchor=custom` + `x`/`y` (+ `size`, `angle`), `callout` `target=point` + `x`/`y` (+ `size`),
  `media` `layout` unset + `x`/`y`/`w`/`h`, `tap` `x`/`y`, `captions` `y` (+ `size`), `highlight-box` `x`/`y`/`w`/`h`,
  `progress-bar` `pos`, `pause-point` `label_x`.
- Layer transform, every other graphic (vendor/fx.py `LAYER_FX`, mirrored by web/src/model/stageXf.ts and checked equal
  by tests/test_stage_xf.py: `kinetic`, `headline-box`, `comment-box`, `messages`, `spotlight`, `reject-stamp`, `refs`,
  `todo`, `checklist`, `tier-list`, `countdown-flip`, `lineup`, `scribble`, `headline-wall`, `liquid-glass-graph`,
  `backdrop-word`, `noise`, `orbit`, `the-bill`, `carousel-spin`, `phone-fan`, `uninstall`, `glass-widgets`,
  `profile-wall`, `led-sign`, `lower-third`, `apple-toggles`): clip params `layer_scale` (default 1) and `layer_x`,
  `layer_y` (default 0) scale everything the effect composites about the frame centre, then move it by fractions of
  the frame (`p' = s * (p - centre) + centre + (x W, y H)`), after its automatic layout (face-anchored graphics keep
  following the face, shifted). Camera moves, dimmed rooms, glitches and full-frame looks the effect applies stay in
  place; glass panels are made from the frame where they land, at the size they are shown; the LED sign moves and
  scales its dots. Keyframes work on them like on any param.
- Nothing to place: transitions, grades, camera moves and the full-frame layouts `cutaway`, `swipe`, `dot-reveal`,
  `split-headline`, `cover-star`, `split-screen`, `broll-split`, `reel-frame`, `timeline`, `place-in-grid`,
  `pastel-word`, `red-collage`, `match-cut`, `shortcut-rain`, `check-pills`, `bg-replace` (push / split layouts still
  reframe their footage on the stage).
- Push / split layouts (`refs` mode=push, `split-headline`, `broll-split`, `split-screen`, `media` split layouts with
  `push`; studio/pushframe.py, same maths in web/src/model/pushFrame.ts and server/src/services/pushframe.ts): the video
  is framed on the person inside the area the layout leaves it. Automatic: it covers the area (shrinks over a blurred
  fill only when the head would not fit, never below 0.6 x cover), the face centred, the eye line at 36 % of the area,
  the head under the panel and the chin inside (the chin wins), from the clip's whole stretch of the shot (median face,
  10 % highest head top, 90 % lowest chin: steady, no jitter). On top: `frame_x` / `frame_y` (fractions of the frame,
  -0.5..0.5, + = right / down) and `frame_zoom` (x, 0.5..2.5); the video always keeps covering the area (or stays
  inside it when smaller). The panel size is `height` (refs, split-headline, broll-split: fraction of the frame at the
  top) or `ratio` (split-screen: the reference's share). Stage: drag inside the area = frame_x / frame_y, its corners =
  frame_zoom, the handle on the divider = height / ratio. Render warnings (`kind: "framing"`) and `check_edit` flag a
  layout whose face ends up cut off (the chin within 2 % of the bottom of the area), with its centre below 85 % of the
  frame height, or with the eyes under the panel. `split-headline` `push` and `split-screen` `zoom` are replaced by
  these (an older `zoom` still reads as `frame_zoom = zoom / 1.15`).
- Pop-out (`pop_out` = "1", `pop_height` = 0.07 by default, 0.02..0.2, fraction of the frame height): on layouts whose
  area is a full-width band under a panel (`split-screen` top-bottom with `me` second, `split-headline`, `refs`
  mode=push, `media` layout `top` with `push`) the framing lifts the person so the top of the head sits `pop_height`
  over the panel edge (the eyes stay inside the area, the chin still wins; it may zoom in up to 1.3x so the bottom stays
  covered), and after the panel is drawn the person, cut out by the matte (edge tightened to 0.3..0.7, only within
  1.15..1.6 face widths of the face centre), is drawn over the panel rows above the edge (plus 8 px at 1080 for the
  divider / accent line). Other layouts ignore it. Off by default.
- `split-screen` reference: `ref_x` / `ref_y` (fractions of the frame, -0.5..0.5) move it in its pane and `ref_zoom`
  (0.3..3, 1 = cover) scales it; it keeps covering the pane, or, smaller than it, stays inside on the `bg` colour.
  Default 0 / 0 / 1 = the cover crop at 35 % of the spare height. Stage: drag the reference pane = ref_x / ref_y, its
  corners (after pressing in it) = ref_zoom.
### Rows (tracks): several rows per kind, stacking order
The timeline is a multi-track editor: every clip sits on a **row** (`clip.track` = the row id) and a project can have
as many rows of a kind as it needs. Rows, their names, order and switches live in `plan.tracks` (a map keyed by row id):
```jsonc
"tracks": {
  "overlay":   {"hidden": false},                                  // an original row: kind = its id, order 0
  "overlay-2": {"kind": "overlay", "name": "Overlay 2", "order": 1}, // an added row
  "video-2":   {"kind": "video", "name": "V2", "order": 0, "lock": true},
  "audio-2":   {"kind": "audio", "name": "A2", "mute": true, "gain_db": -3},
  "voice": {"mute": false, "gain_db": 0}, "music": {"mute": false, "gain_db": 0}, "sfx": {"mute": false, "gain_db": 0}
}
```
Row entry keys (all optional): `kind`, `name` (shown in the row header), `order` (number, see stacking), `hidden`,
`lock` (UI only: no edits, no ripple), `mute`, `solo`, `gain_db` (audio rows). `voice`, `music`, `sfx` are the audio
beds (mute / gain only), not rows.

| kind | original row | added rows (id / default name) | group (timeline, top to bottom) | notes |
|---|---|---|---|---|
| `camera` | `camera` | `camera-2` / "Camera 2" | Camera | moves on different rows at once compose (lower row first) |
| `overlay` | `overlay` | `overlay-2` / "Overlay 2" | Layers | graphics, cards, stickers, B-roll effects |
| `text` | `text` | `text-2` / "Text 2" | Layers | titles; text and overlay effects may sit on either kind |
| `captions` | `captions` | `captions-2` / "Captions 2" | Layers | e.g. a second language at another `y` |
| `transitions` | `transitions` | - (one row) | Transitions | a cut has one transition: no added rows |
| `grade` | `grade` | `grade-2` / "Grade 2" | Grade | filters stack: lower row first |
| `video` | - (V1 = the footage, `edl.json`) | `video-2` / "V2", `video-3` / "V3" | Video, right above the footage lane | media clips (extra videos / images: PiP, split, B-roll) |
| `audio` | `audio` | `audio-2` / "A2", `audio-3` / "A3" | Audio, under the Voice lane (A1) | sounds, music, extra voice clips; never drawn |

- Row ids: an original id, or `<kind>-<n>` (n >= 2: `overlay-2`, `video-3`). **The id decides the kind**; `kind` repeats
  it (a `kind` that contradicts the id is dropped with a warning). A clip on an undeclared `<kind>-<n>` row is on that
  row anyway (default name, order 0); `track: "video"` means the lowest video row (`video-2` when there is none). The
  editor puts a clip on an unknown row on its effect's default row; the server keeps it and warns. Editing tools refuse
  a row of another group than the effect's (a sticker on a camera row). `plan.tracks` may also be written as a list
  `[{"id": "overlay-2", "kind": "overlay", ...}]` (first = top when no `order` is given); it is saved as the map.
- Which effects a row kind takes: camera rows camera effects; Layers rows (overlay / text / captions) any overlay,
  text, social, data, cards or captions effect (a text effect may sit on an overlay row and the other way round);
  grade rows grade effects; transitions transitions; video rows media clips; audio rows audio clips.
- Original rows always exist (they can be renamed, hidden, reordered, but not deleted); added rows can be deleted, which
  deletes their clips. Old plans (no `kind` / `order` anywhere) are exactly the original single rows: nothing changes.
- **Stacking**: groups render in a fixed order - camera, grade, video rows, Layers rows, transitions. Inside a group a row
  with a higher `order` is shown higher and **draws on top** of the rows below it; inside a row, clips draw in plan
  (`effects` array) order. Rows with the same `order` share one layer: their clips mix in plan order (this is how the
  original Overlay, Text and Captions rows of older plans behave, all at order 0; they are shown in that kind order).
  Rows added in the editor go on top of their group (`order` = highest + 1); reordering rows in the editor renumbers
  the group so every row has its own `order`. The engine, the live preview and the on-stage editor (topmost first)
  follow this one order, so preview == export.
- Clips on one row: camera, captions and transitions rows do not overlap clips; other rows may (the timeline stacks them
  inside the row). Overlapping clips on different rows always render together (two camera moves compose, two captions
  rows show both). A transition belongs to a cut, so there is one transitions row. The editor adds a new clip whose
  row is busy at that time to the nearest free row of its kind above, else to a new row on top of the group (adding,
  pasting, templates, library drops); dropping on the top band of a group or on the strip under the last lane always
  makes a new row; dragging a clip up / down moves it between rows of its group (onto the top band: a new row).
- Editor: "+ Row" (corner over the headers) adds a row of a kind; a row's menu / right-click renames, moves, adds or
  deletes it; dragging a header reorders rows inside the group; keys on a focused header: F2 rename, Alt+Up / Down move,
  Delete delete. Each of these is one undo step (deleting a row with clips asks first and takes them with it).
- Editing tools: `list_rows`, `add_row {kind, name?, position?}`, `update_row {row, name?, to?, hidden?, lock?, mute?,
  solo?, gain_db?}`, `remove_row {row, delete_clips?}` and the same as `edit_clips` ops (`add_row` takes a `ref` later
  ops use as `track`); clip ops take `track: "new"` (a new row of the effect's kind on top). Clips stacked on rows with
  their own order (an added row, a reordered group) do not raise "two graphics at once". Each call is one revision.
- Engine: clips on a muted, hidden (or, while any row is soloed, not soloed) row are not rendered; audio rows and the
  beds apply mute / gain in the mix. `lock` is UI-only.
- Live soundtrack (the player, `studio/soundtrack.py`, `POST /api/projects/:id/soundtrack`): the same rules - the beds'
  mute / gain (Voice included, also in the export), clips of muted / hidden / not-soloed rows silent, `sfx: "off"` per
  clip. The stem is the export's music + sound design + media sound with the master's gains; the player adds the cut's
  voice with the export's voice gain curve, so what plays while editing is the exported audio.
### Media clips (several videos, photos and sounds in one project)
A media clip is the `media` effect on a video row (`video-2`, `video-3` ...; catalog row kind `video`; `track: "video"` =
the lowest video row). It shows a file of the project (`src`: a file in `<stem>.studio/assets/`, or the project's own
source video) - engine: studio/media_clip.py, live preview: web/src/preview/fx/media.ts with the same geometry
(web/src/model/mediaClip.ts). Params (all optional but `src`):
- timing: `start` / `end` = where it is on the TIMELINE (edit seconds); `in` (file time at the clip start, s) and
  `speed` (0.25-4) = which part of the FILE it shows: its out (derived, never stored) = `in + (end - start) * speed`.
  Setting an out changes the clip's end and keeps the speed (`end = start + (out - in) / speed`); a new `in` keeps the
  start and the out (the end follows); a new start moves the clip keeping its length (MCP `set_media_range`, the
  inspector's "On the timeline" / "From the file" fields). Example: seconds 12.0-15.5 of the file at 30.0 s ->
  `start: 30, end: 33.5, in: 12`. Or `sync: "1"` + `offset`: the clip follows the edit
  like a second camera of the same moment - file time = source time of the edit (cut.timeline.json) + `offset`, so jump
  cuts stay in sync. Trimming the clip's head or splitting it moves `in` (the same moment stays where it was).
- box: `layout` = `full` | `pip-br` | `pip-bl` | `pip-tr` | `pip-tl` | `top` | `bottom` | `left` | `right` | `custom`.
  Layouts compute the box from the picture's shape (PiP: 36% of the width on vertical frames, 26% on wide ones, height
  from the aspect, capped at 42% of the frame height, 4.5% margin, vertical frames keep 8% at the top and 20% at the
  bottom clear); `custom` uses `x`, `y` (centre) and `w`, `h`, fractions of the frame. Box edges round half up to px.
- picture: `crop_l`, `crop_t`, `crop_r`, `crop_b` (fractions of the file cut first; opposite sides together <= 0.95),
  `fit` = `cover` (fills the box, the overflow cut evenly) | `contain` (the whole picture centred in the box).
- look: `radius` (fraction of the short side), `border` (px at 1080 wide, inside the shape) + `border_color`, `shadow`
  (0-1: black, 0.6 x shadow strength, blur 3% of the width, 1.2% down), `bg` (colour behind a contained picture; with a
  bg the box gets the corners / border / shadow, without it the picture), generic `opacity`, `fade_in`, `fade_out`.
- `angle`: degrees, counter-clockwise (like stickers), wrapped to -180..180: the whole shape (picture, corners,
  border) turns about the box centre, the shadow still falls straight down; the picture's edges are smoothed. Stage:
  the round handle turns it, corners scale it keeping its shape (no crop bars while it is turned).
- splits (`top` / `bottom` / `left` / `right`) with `push` (default "1"): the main picture moves (whole px) into the
  other half, centred on the face; `top` takes `pop_out` / `pop_height` (the top of the head over the clip).
- person matte: a shape with square corners that hides what is under it clears the matte where it covers the frame
  (`full`: all of it; a half: that band); a picture in picture or a turned clip leaves it alone.
- sound: heard unless `mute`; `match` (default "1") levels the clip to the voice's loudness, then `volume` (dB) and its
  row's `gain_db`; fades follow `fade_in` / `fade_out`; it joins the effects bus, the master brings the whole mix to the
  target (-10 LUFS by default) under the true-peak ceiling.
- frames: the frame shown at file time t is the last one whose timestamp is <= t (+0.5 ms) - what a browser shows at
  that `currentTime` - display rotation and image EXIF orientation applied.

Project media (server): every video / photo / sound added to a project (upload, `add_asset`, `import_asset`) is
prepared in the background with `python -m studio.media prepare <file> <out>`: `meta.json` at once (kind, duration,
size, fps, sound, `web` = a browser plays it), then `peaks.json` (100 / s), `strip.jpg` (timeline filmstrip, one decode,
keyframes only past 2 min) and - only when a browser cannot play the file - `proxy.mp4` (540p H.264 with the encoder
the hardware profile measured fastest). They live in `<stem>.studio/assets/.media/<file name>/`; `GET .../assets` gives
each file `media: {state: pending|probed|proxy|ready|failed, kind, duration, w, h, fps, has_audio, web, play, proxy,
strip, peaks, progress}` and every step is pushed as `{type: "assets", id, name, path, media}`. No transcription or
analysis runs for added files. An asset upload answers `dest` (the path the file will have) when it starts, so the
editor places the clip and plays the browser's own copy of the file at once while it uploads.
`python -m studio.media sync <reference> <other>`: offset by sound (GCC-PHAT on 4 kHz mono, speech band, sub-sample
peak): other time = reference time + offset, with a confidence 0-1.

### Base video and audio as editable pieces
EDL segments are the "Video" and "Voice" clips of the timeline (V1 / A1): trimming/moving/splitting/deleting them edits
`edl.json` and re-cuts. Every piece has BOTH ranges:
- which part of the source FILE it shows: `start` / `end` of the segment (source seconds; "in" / "out"),
- where it is on the TIMELINE: it starts `gap_before` seconds (default 0: empty edit time - black picture and silence)
  after the end of the piece before it (or after 0), and lasts `end - start`. The order of the segments is the order
  of the edit. Layout on whole frames of the edit's fps, half-up rounding, the same in the editor
  (web/src/model/edl.ts layoutEdl), the server (services/trim.ts) and the cut (studio/cut.py build_timeline).
- Example: show seconds 12.0-15.5 of the file at 30.0 s on the timeline, after a piece that ends at 26.0 s:
  `{"start": 12.0, "end": 15.5, "gap_before": 4.0}` (MCP: `set_piece {piece, in: 12, out: 15.5, start: 30}`).
An edl.json without `gap_before` plays back to back, as before.

Edits like an NLE (Premiere):
- razor / split (C, Ctrl+K, S): nothing moves - both halves show exactly the same frames at the same times.
- a plain trim (the selection tool V dragging an edge; `trim_piece ripple: false`): only the trimmed footage goes and a
  gap stays where it was; every other piece and every effect clip keeps its time. An edge only grows into an adjacent
  gap (the last piece's end into the rest of the source).
- lift (Delete; `lift_pieces`, `delete_range ripple: false`): the pieces go, a gap of their length stays, nothing
  moves (no gap is kept at the very end: the edit just ends earlier).
- ripple (only when asked): the ripple tool (B) dragging an edge, Q / W, Shift+Delete (ripple delete), selecting a gap
  and pressing Delete (or "Close gap" / "Close all gaps"; `close_gaps rows: ["footage"]`), the AI's ripple ops
  (`ripple_delete_pieces`, `delete_range`, `trim_piece` default, `keep_only`, `cut_silences`, `cut_phrase`,
  "Remove suggested"): the pieces after close up and the effects / words after move with their footage (locked rows
  keep their times).
- dropping a piece in its own place slides it in time into the gap next to it; past a neighbour it reorders (a gap
  before a moved piece stays where it was). The rolling edit needs touching pieces.
- words of removed footage are dropped; effect clips on a lifted or trimmed stretch stay where they are (over the gap).
Optional per segment also: `audio_offset` (s, +later), `gain_db`, `mute_audio` - the voice can be unlinked from the
picture to fix sync. Effect times are in EDIT time.
Gaps everywhere: the cut renders a gap as black frames (the stream's size and format) and digital silence (each side
of a gap fades over 5 ms instead of crossfading), so cut.mp4, the soundtrack, renders and exports carry them; the live
player plays the source through the pieces while the re-cut runs and shows black and silence there too (the clock
runs across a gap, the video waits on the next piece's first frame).

### plan.audio (voice processing, applied when it differs from the cut's settings)
`{"denoise": 0.8, "dereverb": 0, "voice_preset": "broadcast"|"natural"|"warm"|"bright"|"flat", "deess": 0.5,
  "deplosive": 0.5, "mud": 0.5, "compress": 0.5, "pauses": 12, "hpf": 80, "declick": false, "voice_lufs": -14,
  "voice_ceiling": -1.5}` - all optional, values 0-1 unless noted; `pauses` = how far pauses are lowered, 0-20 dB.

Mix-stage keys (also in `plan.audio`; they never change the cut's voice stem, so no re-processing):
- `rider` 0-1 (default 0.7): voice rider strength (evens out loud and soft passages).
- `room_tone`: `"auto"` (default) | `"off"` | dB relative to the measured pause floor. Fills holes (cut dips,
  digital silence) with the recording's own room tone; never adds anything where someone is talking.
- `crossfade_ms` (default 20, 2-200): equal-power crossfade centred on every audio edit point of the cut (read by
  `cut`). EDL segments may add `j_cut` (s: this piece's sound starts that much before its picture) and `l_cut`
  (s: its sound runs on under the next picture).
- `voice_fx`: `[{"preset", "start"?, "end"?, "mix"?: 0-1, "fade"?: 0.06, "amount"?, "size"?}]`, or a single preset
  name for the whole voice. Presets: `warm | bright | presence | deess | room | telephone | radio | megaphone |
  voiceover` (faceless content: close, warm, compressed). No start/end = the whole voice. Looks blend in and out
  over `fade` and are level-matched; `room` is a send (amount = wet level, default 0.18; size 1 = small room).
- `sounds`: free sound placements `[{"t": 3.2, "sound": "shutter", "gain_db": -6, "align": "moment"|"start",
  ...synth params}]`. `align: "moment"` (default) puts the sound's key moment (swell peak, pass, hit) on `t`.

Sounds (synthesized, `python -m studio sfx --preview <dir>` writes one WAV per sound): whoosh, swish, sweep, riser,
pop, bubble, tick, ding, thump, impact, zoom_in, zoom_out, zoom_through, crash_zoom, spin_zoom, swoosh_up,
swoosh_down, sub_drop, reverse_cymbal, glitch, tape_stop, typing, click, notify, shutter, paper. Every sound takes
`peak` and `seed`; repeats cycle through seeded variations (`"vary": "0"` keeps one exact sound).
Per clip (any effect): `"sfx": "off"` silences it, `"sfx": "<sound>"` uses that sound instead of the automatic one
(at `at`, else the clip start), `"sfx_gain"`: dB on that clip's sounds.

### Sound bank and sound events (studio/sound)
Semantic EVENTS (what happens on screen) become sounds of the product's own bank, never third-party library files.
- Vocabulary: `studio/sound/events.json` (`python -m studio sound events`), shared with the scene templates and the
  recipes (knowledge/recipes/README.md "Sound events"): `message_in`, `message_out`, `typing` (with `dur`), `click`,
  `tap`, `card_land`, `pop`, `whoosh`, `swoosh_up`, `swoosh_down`, `tick`, `success`, `notify`, `call_ring`,
  `call_answer`, `impact`, `sub_drop`, `riser` (the event is the END of the rise), `shutter`, `paper`, `swish`, `whip`,
  `double_click`, `right_click`, `key`, `enter`, `shortcut`, `toggle_on`, `toggle_off`, `counter_tick` (a designed
  series), `check`, `pick_up`, `drop`, `stamp`, `scan`, `reveal`, `error`, `highlight`, `strike`, `camera_push`,
  `transition_zoom|whoosh|flash|blur`; silent by design: `transition_cut`, `hover`, `drag`, `scroll`, `spinner`,
  `menu`, `select`, `close`. Aliases (`notification` -> `notify`, `page_turn` -> `paper`, ...) are accepted.
- An event: `{"t": s, "event": name, "gain_db"?: dB, "pan"?: -1..1, "dur"?: s (typing, riser), "serie"?: true}`.
  The sound's anchor (where it first comes within 1.5 dB of its loudest point: the hit) lands exactly on `t`.
- Where events come from: (1) a media clip's `scene_sounds` - the events of the scene its file shows (a compact JSON
  string or a list; `t` = seconds of the FILE): edit time = `start + (t - in) / speed`, events in trimmed parts are
  skipped, `dur` scales with the speed, the clip's `sfx: "off"` / `sfx_gain` apply; MCP `scene_sound` writes it;
  (2) `plan.audio.sounds` entries with `event` instead of `sound` (`{"t": 3.2, "event": "message_in"}`);
  (3) with the top-level plan key `"sfx_bank": true`, the effects' automatic sounds that the bank has (click, pop,
  bubble -> message_in, tick, ding / notify -> notify, whoosh, swish, sweep / swoosh_*, typing, paper, shutter, impact,
  sub_drop, riser, thump -> card_land) come from the bank too, placed on their key moment (default off: exports stay as
  they were until the owner approves the bank by ear).
- Engine (the owner's kit engine, generalised): presets (an event -> one sound, a gesture of several, or a deliberate
  silence), THINNING over all bank events of the edit (minimum spacing per type, fatigue -1 dB per repeat up to -4,
  masking -6 dB by priority within 90 ms, movement flicks dropped within 150 ms of a more important event, at most
  3 one-shots per 300 ms, typing runs closer than 0.12 s merged; `serie` events are never thinned), placement on buses
  with per-instance micro-variation (pitch +-0.1-0.2 semitone by band-limited resampling, +-0.4-0.8 dB, pan), never the
  same variation twice in a row, then a master: high-pass 35 Hz, 2:1 compression, FIXED gain +20 dB (the same click
  sounds the same in every video), true-peak ceiling -1.5 dBTP. The result joins the effects bus (same render_track
  WAV as the synthesised sounds), so exports, renders and the live soundtrack hear the same thing.
- Bank: `studio/sound/bank/<type>_<n>.wav` (48 kHz mono 16-bit, regenerated byte for byte by
  `python -m studio sound build`; `verify` checks it), `ORIGIN.json` (what made each file: `synth:<type> vN r2` or
  `cc0:<file>`), `VETOED.json` (variations taken out by ear: `python -m studio sound veto pop_3`, `unveto`).
  The designs are in `studio/sound/takes.py` (physical / spectral models, toolkit `studio/sound/foley.py`);
  `studio/sound/cc0/` holds the only recorded sources (keys, typing, cards, pages, camera shutters) with an internal
  licence record (source page, licence, sha256 per take); nothing made from a commercial library ever enters the bank.
  Quality: `python -m studio sound check` (dry, one hit, lows, >15 kHz, fades, DC, a pass-by's approach <= its limit,
  whistle = a narrow peak over its half octave, true peak); `python -m studio sound audit [--folder]` = each file read
  against measured real sounds of every type (`studio/sound/real_refs.json`, numbers only);
  `python -m studio sound reel <out>` = audition reel + index; `... reel <out> --before <dir>` = before / after reel.
- Private sound packs (a user's own sounds, that project only): `<stem>.studio/sounds/<pack>/pack.json` + one WAV per
  sound (decoded with ffmpeg, silence trimmed, levelled like the bank, at most 30 s and 200 sounds; the source file is
  copied, never moved). Each sound has an `event` (or `""`: a free sound, placed as the event `pack:<name>`). The
  top-level plan key `"sound_pack": "<name>"` turns one on: its sounds win over the bank for the events they are
  assigned to (or the bank type of a preset), the bank plays the rest. Never listed or usable for another project, never
  copied to the bank, never written to the idea vault. Engine: `python -m studio sound pack add|list|assign|remove
  --project <stem>.studio ...`; server: the MCP tools / REST routes in docs/AI.md "Sound".

`plan.music` keys besides `file, under_voice, duck, carve, hits, drops, ending`:
- `duck_mode`: `"speech"` (default: keyed on speech activity, the dip starts before the first word, holds through
  short gaps) | `"compressor"` (the previous sidechain compressor, ratio = `duck`).
  `duck_db` (default 1.5 x duck = 6 dB), `duck_attack` (ms, 120), `duck_hold` (ms, 300), `duck_release` (ms, 500).
- `build` (bool): high-pass build (+2.5 dB) over the 2 bars before each drop; `builds`: explicit `[[t0, t1]]`.
- `stops`: tape stops `[t | [t, resume]]` - the music slows to a halt over `stop_len` (0.6 s) and comes back at
  `resume` (default one bar later).
- `riser` (bool): reverse cymbal ending on each hit + a sub drop on it.
Beat grid for snapping transitions: `python -m studio music beats <cut.mp4> <plan.json> [--json]` -> `tempo`,
`beats`, `downbeats` (edit time) and, per transition, the nearest beat within 0.12 s (`snap`).

### Versions (several edits of the same video)
A project can hold many versions (A, B, "short cut", "client v2"...). Same source, same cut, different plans.
```
<stem>.studio/versions.json        {"active": "b", "items": [{"id": "a", "name": "Version A - urban", "created", "updated",
                                     "final": "<abs path of its last final render or null>", "thumb": "versions/a.jpg"}]}
<stem>.studio/versions/<id>.json   the full plan of each version
<stem>.studio/plan.json            ALWAYS the default version's plan (kept for the engine and for AI file edits)
```
`active` in versions.json is the project's DEFAULT version: what opens when no version is named (home page cards,
links without `?version=`, API calls without a version). It is not "what everybody edits":
- Every client names the version it works on. REST: `?version=<id>` or the `X-Reel-Version` header (or a string
  `version` in a JSON body) on any `/api/projects/:id/...` call; MCP: the optional `version` argument of every tool
  that takes a project id; CLI: `--version <id>`. Without one: the default version.
- The editor keeps its version per tab (its URL `?version=` and the switcher): opening or switching a version in
  one tab never changes what another tab, person or the AI edits.
- Plan reads / saves (`PUT /plan`, clip and settings edits, `edits`), undo / redo / revert / history, stills,
  previews, renders, exports and the live soundtrack all work on the named version. A render or export fixes its
  version when it is queued: render of B = `<name>_B_FINAL.mp4`, export = `exports/<name>_B_<preset>.<ext>`, whatever
  anyone opens meanwhile.
- `POST /versions/:vid/activate` = "set as default": plan.json becomes its plan; no history entry; nobody's open
  version changes.

Server rules: saving version X writes `versions/<X>.json` (and `plan.json` too when X is the default). History:
revision numbers are shared, but each version has its own undo / redo (`history/index.json` `lanes`; the top-level
cursor/undo/redo mirror the default version's lane for older servers; a history from before lanes is split per
version on first use). Undo / redo restore edl.json / words_out.json only for revisions that changed them (the cut
and the words are shared by every version). Events `{type:"project"}` carry `version` (whose plan and rev they are)
and `default`; an editor on another version takes only what all versions share (edl, words, cut, media).
A file edit of plan.json is an edit of the default version (other versions' files are not watched).
Duplicate = copy a version under a new id (nobody is switched to it).
Final renders: `<name>_<VERSION ID UPPERCASE>_FINAL.mp4` next to the source (e.g. bruto_C_FINAL.mp4); exports
`<name>_<ID>_<preset>.<ext>` in the exports folder.
A project without versions.json is migrated on first read: plan.json becomes version "a".
Deleting: any version can be deleted, broken ones included (missing or invalid plan file). The default one: the first
other readable version becomes the default; an editor open on a deleted version opens the default one. The only one: the project starts over with an empty plan under a new id (cut,
transcript and history stay). Deleted ids go to `retired` in versions.json and are never handed out again; finals stay.

### Uploads (works locally and on a VPS - never ask users to type paths)
Resumable chunked upload: `POST /api/uploads {name, size, type, purpose: "project"|"asset", project?}` -> `{id, offset}`;
`PATCH /api/uploads/:id` with `Content-Range: bytes a-b/total` (chunks of 8 MB; `HEAD` returns the current offset so an
interrupted upload resumes); when complete the server verifies size (+ optional sha256), moves the file to
`UPLOAD_ROOT` (default `<first MEDIA_ROOT>/uploads`) and, for `purpose: project`, creates the project and starts
the import as a job of about a second: the file is probed (`analyze --probe-only`), the whole video becomes the first
piece and the plan is empty - the editor opens and plays the source through the pieces. In the background, never in
the way of editing: a `scan` job reads the video (a browser-playable source_web.mp4 first when the browser needs one,
then silences, shots, motion; its cut lines, `suggested: "remove"`, replace the first piece while edl.json is still
the first cut nobody touched - edl.first.json), then a `cut` job encodes cut.mp4 (a render, draft or exact frame asked
for earlier starts it). Transcription is never automatic: `POST /api/projects/:id/transcribe` (MCP `transcribe`, the
editor's Transcribe / adding captions) starts a `transcribe` job; the words fill in as pieces arrive (project events
changed:"words", origin:"transcribe", no history entries) and then the cut lines follow the pauses between words, with
the same first-cut rule. Nothing is ever removed. `purpose: asset` stores into `<stem>.studio/assets/` (B-roll, images, music, LUTs)
and returns a path usable in params (`images`, `source`, `file`). `DELETE /api/uploads/:id` aborts.
Signed links (server/src/services/signed.ts): `<path>?use=upload|get&exp=<unix s>&sig=<base64url HMAC-SHA256 of
"use\npath\nexp">` opens that one path without the bearer token until `exp` - `use=upload`: HEAD / GET / PATCH /
DELETE of `/api/uploads/u_<24 hex>` (MCP `start_upload`, 24 h); `use=get`: GET / HEAD of `/media/<id>/@final/<v>` or
`/media/<id>/@exports/<file>` (`GET /api/projects/:id/downloads`, MCP `list_downloads`, 1 h by default, 7 days max).
The key is `<REEL_STATE_DIR>/signing.key` (32 random bytes, hex, mode 0600), made on first use.
The editor offers drag & drop anywhere + an "Open file" button; typing a server path stays only as an
advanced option for local use.
Formats (`GET /api/formats`; one list in server/src/services/formats.ts, mirrored by web/src/lib/formats.ts): every
container ffmpeg reads (MP4, MOV incl. HEVC / ProRes / HDR, MKV, WebM, AVI, MTS/M2TS, 3GP, FLV, WMV, MPEG-TS, GIF ...).
An audio file (MP3, WAV, M4A, AAC, FLAC, OGG, Opus ...) becomes a voice-over project on a generated 1080x1920 background.
The analysis turns HDR into SDR, applies rotation once (ffmpeg's autorotate), makes VFR constant, and writes
`source_web.mp4` (540p H.264 + AAC, source timestamps) when a browser cannot play the source; `media.source` is the
original, that copy, or null - never a file the browser cannot decode.

### Scenes (code-animated clips: HTML + GSAP, rendered on the client today)
A scene is a self-contained HTML page that a renderer seeks frame by frame and encodes (docs/SCENES.md is the
internal guide; docs/AI.md "Scenes" the tools). Page contract:
- a root `[data-composition-id]` with `data-width`, `data-height` (even px, at most 3840 a side / 3840x2160 pixels),
  `data-duration` (s, 0.5 to 120), `data-fps` (the project's; default 30);
- a paused GSAP timeline in `window.__timelines[<composition id>]`, time 0 = the first frame; the renderer seeks
  `t = frame / fps + 0.0001` and also pauses CSS / Web Animations at t; children with `data-start` /
  `data-duration` are visible only inside that window;
- nothing outside the page's own folder is loaded (no network, no `file:`); deterministic: no timers, callbacks or
  randomness that depend on wall time.
Storage: `<stem>.studio/scenes/<name>.html` - written by `build_scene` only (clients never write paths or files
there): one file per build, fonts inlined, with `data-reel-watermark` / `data-reel-project`, `<meta name="reel-scene">`
and a licence comment for that project. Texts in other scripts get fallback faces: inline WOFF2 subsets of the Noto
font of each script (only the characters Inter / Playfair lack, about 3 KB per script and weight; none for Latin text),
stacked after the kit faces in `--font-ui`, `--font-caption` and `--font-display`. The rendered clip is an ordinary asset (`import_asset` into
`assets/`, `place_media` on a video row). Delivery format of the client renderer (`tools/scene-render/render.mjs`):
H.264 High, level 4.0 (5.1 above 8192 macroblocks), yuv420p, BT.709 tags, limited range, `+faststart`, exact frame
count, ffprobe-checked; `--alfa` adds a PNG-in-MOV RGBA layer (not layerable by the engine yet). The template library
(`scenes/templates`), the kit (`scenes/kit`) and the idea vault (`<REEL_STATE_DIR>/vault`) are server-side only: no
route or tool serves them.
Next to each build, also written by `build_scene` only: `<name>.sounds.json` (`{scene, watermark, template, duration,
sounds}`) and `<name>.scene.json`, what the lint needs to judge the build and point at a param:
```jsonc
{"scene": "phone-chat-assistant_2.00-14.00", "watermark": "rs-...", "template": "phone-chat-assistant",
 "start": 2, "end": 14, "duration": 12, "fps": 30, "width": 1080, "height": 1920,   // edit seconds; frame px
 "captions": "none" | "baked", "palette": {"bg", "accent", "accent2"},              // as built (the brief's when not given)
 "beats": [0.3, 2.1, ...], "beat_names": ["...", ...],                               // local seconds, the template's beat names
 "params": {...}}                                                                    // the template's own params (texts), defaults filled
```
A scene without it (built before the lint) is judged with the template and length of its `sounds.json` and the
template's default beats; its texts are not traced back to params.

Scene lint report (`lint_scene`; `build_scene` returns the `geometry` pass as `lint`, errors and warnings only):
```jsonc
{"scene": "...", "template": "..." | null, "mode": "full" | "geometry", "ok": true,           // ok = no errors
 "duration": 12, "size": {"width": 1080, "height": 1920},
 "checked": {"geometry_samples": 48, "stills": [0.7, 2.25, ...], "checks": ["text_outside_frame", ...]},
 "counts": {"error": 1, "warn": 2, "info": 10},
 "issues": [{"check": "text_outside_frame" | "text_overflow" | "edge_cut" | "safe_zone" | "caption_clash"
                      | "low_contrast" | "static" | "text_density",
             "severity": "error" | "warn" | "info", "t": 4.05, "until": 4.55,            // local seconds
             "element": "text \"...\" (x 293-726, y 783-810)", "measured": "...", "value": 73,
             "param": "question" | "items[2]", "beat": "<beat name>", "hint": "..."}],   // at most 40, errors first
 "more": 3, "ms": {"total", "browser", "geometry", "pixels"}, "page_errors": ["..."]}
```
Platform interface zones for the `safe_zone` check: `scenes/safe-zones.json` (`reference` [1080, 1920], `aspect`
{min, max} of the frames it applies to, `platforms.<key>` {label, zones [{name, x0, y0, x1, y1}]} in reference px);
editing the file changes the check, no code change. Keys today: `tiktok`, `reels`, `shorts`.

### References (analyze_reference, reference_frames)
A reference is a file of the project (`assets/`, copied in by `analyze_reference` or `import_asset`) analysed by
`python -m studio reference`; docs/AI.md "References" has the tools and the rules. Storage, per file content:
`<stem>.studio/references/<first 16 hex of the sha256>/` - written by the server and the engine only:
- `meta.json` `{file (relative to the project folder), sha256, source: asset | url | data, created}` (the first file
  with those bytes);
- `reference.json` (the engine's; `version` 1; a different version or sha256 is analysed again):
```jsonc
{"version": 1, "sha256": "...", "kind": "video" | "image" | "audio", "file": {"name", "bytes"}, "heuristics": "...",
 "video": {"duration", "width", "height", "fps", "aspect": "9:16", "orientation", "has_audio", "frames"},
 "shots": [{"n", "s", "e", "dur", "transition_in": null | {"type", "start", "dur", "strength", ...},
            "keyframe": "shots/shot_001.jpg", "keyframe_t", "palette": [{"hex", "share"}],
            "motion": {"energy": 0-255 grey diff per frame at 30 fps, "level": "still|low|medium|high",
                       "camera": "static|push in|pull out|pan / moving|handheld / subject motion"},
            "faces": {"count", "x", "y", "h", "boxes"} | null, "kind": "talking head|person|no person|unknown",
            "text_boxes": [[x, y, w, h]]}],                        // fractions of the frame
 "transitions": [{"t", "start", "dur", "type": "cut|flash|dissolve|zoom|fade", "strength",
                  "direction"?, "rate"?, "cut"?, "via"?: "black|white|flat colour", "side"?}],
 "pacing": {"cuts", "cuts_per_min", "shot_mean", "shot_median", "shot_min", "shot_max", "regularity_cv",
            "cuts_per_min_by_third": [3], "transition_types": {"cut": n, ...}},
 "palette": {"overall": [{"hex", "share"}], "look": {"brightness", "luminance", "saturation", "colourful", "contrast"}},
 "text": {"frames_with_text", "captions_likely", "caption_band_y", "changes_per_min", "changes": [t], "note"},
 "audio": {"present", "loudness_lufs", "true_peak_db", "voice": {"present", "ratio", "segments": [[s, e]], "vad"},
           "music": {"present", "confidence", "score", "tonal_ratio", "tonal_outside_speech", "bed_under_voice"},
           "effects": {"present", "hits_outside_speech"}, "beat": {"periodic", "bpm", "strength", "first", "period", "beats"},
           "hits": [{"t", "strength", "jump_db", "in_speech"}], "timeline": [{"label": "silence|speech|tonal|other", "s", "e"}]},
 "transcript": null | {"language", "prob", "model", "words": [{"w", "s", "e"}]},
 "structure": {"heuristic": true, "basis", "pattern", "beats": [t], "parts": [{"role": "hook|section N|close|whole", "start",
               "end", "dur", "shots", "cuts", "cuts_per_min", "speech_ratio", "shot_kinds", "motion", "text_changes",
               "sound_hits", "words"?, "words_per_min"?, "colour"?}]},
 "contact_sheet": "contact.jpg", "contact_step": s, "sample_rate": fps, "timings": {"decode", "transitions", "shots", "text",
 "sheet", "audio", "total", "transcript"?}}
// image: "image": {"width", "height", "aspect", "orientation"}, "palette", "layout": {"grid", "flat": [{"box", "share",
// "fill", "colour"}], "busy": [{"box", "share", "fill"}], "flat_share", "busy_share"}, "text": {"boxes"}, "people",
// "preview": "preview.jpg"; audio-only: "audio_only": {"duration"} + "audio" + "structure"
```
- `contact.jpg` (tiles at a regular step, time and a yellow bar where a shot starts), `shots/shot_NNN.jpg` (640 px on
  the long side), `preview.jpg` (images, 1024 px), `frames/f_<t>_w<width>.jpg` (reference_frames). Served as project
  media (`/media/<id>/references/...`). Times are seconds of the reference (0 = its first frame); a transition's `t` is
  the first frame of the new shot, `start` where the transition begins (a light leak builds up before the cut).
### Fonts and any script
Font params (`type: "font"`: text, kinetic, counter, captions, backdrop-word, spotlight...) take one of:
- a bundled kind (`bold serif mono hand ui uim uib anton mont monts montb didone didoneb didonei`) or one of the
  param's `options` (its quick picks, e.g. `inter`, `archivo`);
- a family of the free catalogue (`vendor/fonts/catalog.json`, about 1,960 Google Fonts families under OFL / Apache):
  `Family[:weight][i][:w<width>]`, e.g. `Roboto`, `Roboto:700`, `Playfair Display:700i`, `Noto Sans:900:w62.5`. The
  family matches without case; validation stores the canonical spelling with the style the family really has
  (`roboto:650` -> `Roboto:600`, `Lobster:700` -> `Lobster:400`). Downloaded on first use into the font cache
  (`REEL_FONT_CACHE`, default `<REEL_STATE_DIR>/fonts`; read-only setup cache `vendor/fonts/cache`), with its licence;
  offline, the bundled kind of the same category is drawn instead (the substitute);
- `user:<name>`: a font the user added to this project (below). Another project's name is an error.
Characters a font lacks fall back, glyph by glyph, to a font of their script (Noto: Arabic, Hebrew, Devanagari, Thai,
CJK, emoji...) in the engine, the live preview and scenes; Arabic and Devanagari are shaped, Arabic and Hebrew run right
to left. A wrong value is refused with the fix (`"Robotto" ... did you mean "Roboto"?`, search_fonts).

User fonts (private to the project): `<stem>.studio/fonts/<name>.ttf|.otf` plus `fonts.json`
`[{name, family, style, weight, italic, build, scripts, bytes, file, added}]`. Added as TTF, OTF, WOFF or WOFF2 (stored as
TTF / OTF), at most `REEL_FONT_MAX` (default 20 MB), checked by the engine (`studio.fonts validate`). `name`: letters
of any script, digits, `_ - .`, up to 80, not starting with `.`; default: the family (and style), `-2`, `-3` when taken.
Only that project lists, validates and serves them; they never go to the shared font cache, the catalogue, the idea
vault or logs (the user answers for their licence). A change emits `{type: "fonts", id, fonts}` on `/api/events`.

```
GET    /api/fonts?q=&category=&script=&weight=&italic=&limit=&offset=
        -> {total, offset, families: [{family, category, scripts, styles, weights, italics, axes, popularity, ref_example}]}
        category: sans | serif | display | handwriting | mono; script: a subset (cyrillic, arabic, japanese, devanagari...)
        or a language (russian, persian, hindi, chinese, ja, ko...); name matches rank exact > prefix > word > substring,
        then popularity; limit default 30, max 200
GET    /api/fonts/file?ref=<catalogue ref | bundled kind>      the TTF the engine draws with
GET    /api/projects/:id/fonts                                 {fonts: [...fonts.json entries + ref "user:<name>"]}
POST   /api/projects/:id/fonts?name=                           raw body (font/ttf | font/otf | font/woff | font/woff2 |
                                                               application/octet-stream), or JSON {asset} (a file of the
                                                               project's assets, e.g. a resumable upload) / {data_base64}
DELETE /api/projects/:id/fonts/:name
GET    /api/projects/:id/fonts/file?ref=user:<name>            the user font's file
```
Font file headers: `X-Reel-Font-Ref` (canonical ref; percent-encoded UTF-8 when not ASCII), `X-Reel-Font-Weight`,
`X-Reel-Font-Italic` (`0`|`1`), `X-Reel-Font-Build` (`sans`|`serif`|`mono`|`cond`: picks the fallback fonts). A
catalogue font: `Cache-Control: public, max-age=31536000, immutable` + ETag. A substitute (offline): the static
instance of the bundled kind, `X-Reel-Font-Substitute: <kind>`, `Cache-Control: no-store` (asked again a minute later).
A bundled kind: its static preview instance, `max-age=86400`. A user font: `private, max-age=86400` + ETag. Unknown ref:
404 saying how to find the family. Only files of `vendor/fonts`, the font caches and the preview instances are served.

Sizes: `size` of text-like effects and every param whose help says `x frame width` (spec `unit: "w"`) is a fraction of
the frame WIDTH: `size 0.1` = 108 px on a 1080-wide frame (0.095 = 103 px). describe_effect / get_clip add
`px_at_1080`, `px_range_at_1080` and `px_note`; the stored value stays the fraction. `fit` (text and captions):
`shrink` (default, old projects render the same: the text shrinks until its longest line fits 0.86 x the width) |
`wrap` (more lines at word boundaries, or between clusters for scripts without spaces, keeping the size; it shrinks
only when one word alone does not fit; captions break between words). The editor writes `fit: "wrap"` on new clips.
Size maxima: text 0.5, captions 0.2, counter 0.6 (fractions of the width).

Caption files: `GET /api/projects/:id/captions.srt` | `.vtt` (`?max=` words per chunk, default the captions clip's,
else 3; `?download=1`), `POST /api/projects/:id/captions {format, max?}` saves `<name>_<VERSION>_captions.<fmt>` next
to the exports and returns its signed link. From the edited words (words_out.json, edit time), chunked like the
captions effect: a chunk ends when its weight reaches `max` (a word counts 1; a word of a script written without spaces
- CJK, kana, Thai, Lao, Khmer, Myanmar - counts graphemes / 3, at least 1/3), after a word ending in `.,?!:;`,
`。、！？，：；`, `،؛؟` or `।॥`, or before a pause over 0.35 s. Words join with a space, without one between two no-space
words. Cue = first word start to last word end + 0.45 s, capped at the next cue's start - 0.06 s. UTF-8 without BOM,
`\n` line ends; SRT `HH:MM:SS,mmm`, WebVTT `WEBVTT` header and `HH:MM:SS.mmm`.

UTF-8 everywhere: file and project names in any script, JSON (real characters, no `\u` escapes), MCP and REST answers,
CLI output (UTF-8 into pipes and files; Windows consoles print it through the wide-character API), engine output
(decoded as a stream, so a character split between two reads stays whole). Project ids keep letters and digits of
every script (NFKC, lower case: `Привет мир` -> `привет-мир-<hash>`, `こんにちは-<hash>`; emoji and symbols become
separators, nothing left -> `project-<hash>`); Latin names keep their old ids (`Ñandú Día 1` -> `nandu-dia-1-<hash>`), and
the ids non-Latin names had before still resolve. URLs carry ids percent-encoded (encodeURIComponent), headers too
(`X-Reel-Project`).

### Brand kit (set_brand_kit, get_brand_kit)
The brand a client states once per project; scenes, captions and text clips added through the API, and `check_edit`
read it (docs/AI.md "Brand kit"). Stored in `<stem>.studio/brand.json` (shared by every version of the project), written
only by the server (`services/brand.ts`, behind a `BrandStore`: per project today; Phase 4 accounts add the owner's
default kit, used when a project has none of its own - `source: "user"`). A project's kit is reachable only through that
project: another project's token gets the same 404 as a missing project, and its fonts and logo files must be the
project's own.
```jsonc
{
 "version": 1,
 "name": "Casa Lume",                                   // up to 80; app / site names in scenes, avatar initials ("CL")
 "palette": {"primary": "#1F6FEB", "secondary": "#0B1F3A", "accent": "#FFBB00", "background": "#0B1220", "text": "#FFFFFF"},
                                                        // opaque #RRGGBB (#RGB accepted, stored upper case); any subset
 "fonts": {"display": "Montserrat:800", "ui": "user:House"},   // any font param value: catalogue ref (canonical
                                                        // spelling), bundled kind, or a font of THIS project
 "logo": {"asset": "logo.png", "light": "logo-white.png", "dark": "logo-ink.png", "placement": "top-right"},
                                                        // image file names of the project's assets/ (no paths); light =
                                                        // for dark backgrounds, dark = for light ones; placement: top-left |
                                                        // top-right | top-center | bottom-left | bottom-right | bottom-center | end-card | none
 "tone": ["warm", "direct"],                            // up to 12 words of 40
 "banned": ["no purple gradients", "no neon"],          // up to 20 of 120: defaults the brand never wants
 "captions": {"preset": "styles-punchy", "font": "Montserrat:800", "accent": "#FFBB00"},
                                                        // a captions preset id (catalog or "my-..."), font, highlight colour
 "handle": "@casalume", "cta": "Comment GUIDE and we send it", "keyword": "GUIDE",   // up to 60 / 160 / 40
 "language": "es",                                      // BCP 47 style code: es, pt-BR, zh-Hant
 "updated": "2026-10-30T10:00:00.000Z"
}
```
Changes merge: a field replaces, `null` (or `""`) removes it; `palette`, `fonts`, `logo` and `captions` merge key by key
(`null` removes a key); `replace` starts from an empty kit; `clear` deletes the file. Every problem is listed at once
(unknown fields and keys with "did you mean", colours, fonts, files, the preset, the language) and nothing is saved.
Readability comes back as `warnings` (never an error): text on background under 4.5:1, primary / accent on background
under 3:1, a scene accent under 3:1 on the scene's dark background, a very dark caption highlight.

What reads it:
- `scene_brief`: `brand` (the kit without `updated`, plus `scene_defaults`) and `palette.suggested` from the kit when it
  has a primary or accent (`palette.source: "brand"`, else `"footage"`). Scene palette: accent = primary (else accent),
  accent2 = accent (else secondary, else the primary's hue turned 40 deg), bg = the brand background when it is dark
  (lightness <= 0.3), else a deep shade of the primary (scenes are drawn dark).
- `build_scene`: when the request does not pass them, `palette` (the brief's), `display_font: "brand"` and
  `ui_font: "brand"` (the kit's fonts, inlined as `BrandDisplay` / `BrandUI` @font-face in the downloaded file only,
  at most 3 MB each; never in the vault's copy or the compact `inline` html), and the template params `app_name` /
  `site` (the name, cut to the param's max) and `avatar` (the initials). The result says `brand: {source, used: [...]}`.
  `scenes/<name>.sounds.json` also keeps `palette`, `display_font` and `ui_font`.
- `edit_clips` / `add_clip` add ops (MCP, `POST .../edits`, `POST .../clips`, the CLI): params the op leaves unset -
  `text`, `kinetic`, `counter`: font = display, accent = accent (else primary), color = text when it is light
  (luminance >= 0.4: these draw over footage); `captions`: the kit's caption preset params, font = captions.font (else
  ui), accent = captions.accent (else accent, else primary); `lower-third`: accent; `backdrop-word`, `spotlight`: font
  = display. Only params the effect has; a user font removed since is skipped. The answer lists them in
  `brand_defaults: [{op, fx, params}]`.
- `check_edit` (`GET .../check`): warnings only, for enabled clips of the text, captions, cards, data, motion and social
  categories whose colour params (set or default) are off the palette (RGB distance over 60 from every brand colour;
  white, black and greys pass) or whose font params are not a brand font, and for built scenes whose accent / accent2
  are off the palette; plus `brand: {source, warnings}`.
- The idea vault keeps each call: which fields are set, palette, catalogue fonts (a user font as `"user"`), caption
  style, tone and banned words, language, the number of logo files and the placement - never the name, handle, CTA,
  keyword, file names or font files. A refused change keeps its error with the given values blanked.

```
GET    /api/projects/:id/brand            {scope: "project", source: "project"|"user"|"none", kit | null, warnings,
                                           scene_palette: {bg, accent, accent2} | null, next}
PATCH  /api/projects/:id/brand            body: the fields to change (merge as above) -> the same answer; 400 lists problems
PUT    /api/projects/:id/brand            body: the whole kit (replace)
DELETE /api/projects/:id/brand            removes it
```
A change emits `{type: "brand", id, brand}` on `/api/events` (the editor's Brand panel reloads).

### Idea vault (`<REEL_STATE_DIR>/vault`, owner only)
What connected AIs do, kept as ideas and friction signals to improve the product (services/vault.ts, vaultStrip.ts,
vaultReport.ts; MCP side mcp/vaultTools.ts, REST side http/vaultHook.ts). Never inside a project, never served by a
route or a tool (test/vault.test.ts sweeps every GET route, path tricks and every MCP tool), append-only, never
deleted automatically.

Files (directory 0700, files 0600; `reel vault report` reads them):
- `events-<YYYY-MM>.jsonl`, then `events-<YYYY-MM>.<n>.jsonl` past 64 MiB: one JSON record per line, by month.
- `sources/<watermark>.html.gz`: the scenes `build_scene` delivered, params stripped, fonts referenced, unminified
  when stripping changed a param.
- `.key`: the 32-byte secret of the pseudonyms. Back it up with the vault: without it the same project gets another
  pseudonym. Lines written before it (raw tenant / actor / project) stay readable.

Every record: `time`, `tenant` (`t-` + 16 hex), `actor` (`a-` + 16 hex; never a token or its hash), `kind` (mcp |
owner: REST and CLI clients act as the owner), `tool`, `project` (`p-` + 16 hex, or null), `ok`. Kinds:

```jsonc
// type "call": every MCP tool call, every tool call of the editor's AI chat ("via": "chat", same tools, kind mcp)
// and every REST call of an AI client (not the editor's own calls)
{"type": "call", "via": "mcp", "tool": "edit_clips", "ms": 12.4, "ok": false, "status": 400, "edit": true,
 "error_class": "validation", "error": "1 problem, nothing was saved: ... did you mean \"top\"?",
 "friction": ["validation", "retry"], "attempt": 2, "suggest": ["\"top\""], "bad_params": ["ops[n].params.pos"],
 "params": {"ops": [{"op": "add", "fx": "text", "start": 1, "params": {"text": "[text:28]", "pos": "topp"}}]}}
// REST: "tool" is "<METHOD> <route pattern>" ("POST /api/projects/:id/edits"); an unknown route keeps the words of
// its path that are route words or a typo of one, the rest as ":x"
// type "friction": the user undid / reverted in the editor within 120 s of an AI edit of the same project
{"type": "friction", "via": "editor", "tool": "undo", "friction": ["user_undo"], "after": {"tool": "edit_clips", "s": 14.2}}
// type "limitation": report_limitation (at most 30 per hour per client)
{"type": "limitation", "via": "mcp", "tool": "report_limitation", "text": "no 3D globe effect for [name]", "category": "missing_effect", "about": "list_effects"}
// no type: the detail records of build_scene, scene_brief, search_ideas / get_idea / get_recipe, analyze_reference,
// get_brand_kit / set_brand_kit, rate-limit refusals (docs/SCENES.md 5)
```

- `error_class`: invalid_args (the tool's schema), validation (400 / 422), unknown_tool, unknown_route, not_found,
  conflict, rate_limit, timeout, forbidden, too_large, server_error, error (anything else).
- `friction`: the error class plus `unknown_param` (a param the tool does not take: the schema drops it silently;
  `unknown_params` and the closest real one in `suggest`), `retry` (the same failed call or edit again within 60 s;
  `attempt`), `reattempt` (the same tool with other params after a failure), `ai_undo` (the AI's own undo / revert
  within 120 s of its edit; `after`), `user_undo` (friction records).
- `params`: numbers, booleans and one-word values (effects, fonts, colours, enums, clip ids) as sent; free text is
  the user's content and only its length is kept (`[text:N]`), except in searches (`list_effects`, `search_fonts`,
  ...) where it is kept without personal data; `name`, `handle`, `cta`, `brand`, `url`, `email`, `phone`... are
  `[text:N]`; secrets `[secret]`; media data `[data:N]`; `user:<font>` / `pack:<sound>` become `user:[name]` /
  `pack:[name]`; more than 40 items or 12 KB becomes a summary (keys and counts of op / fx / template names). The
  project id is never a param. Calls whose values are content, media or a detail record keep only `keys`
  (build_scene, search_ideas, get_idea, get_recipe, analyze_reference, the brand, set_words, edit_words,
  find_phrase, add_asset, upload_chunk, add_project_font; REST brand / references / fonts / words / transcript /
  captions / assets / uploads); their errors lose quoted values and the values sent. Private sound packs are never
  recorded (tools and routes).
- Stripping of free text (requests, searches, limitation texts, error messages): e-mails, phone and id numbers (8+
  digits), urls (host kept), paths and file names (extension kept), @handles, tokens (24+ random characters), people's
  names (after a title or "me llamo / my name is", runs of capitalised words, a capitalised word inside a sentence
  that is not a known platform / tool word). Heuristic: it removes too much rather than too little; all-caps words
  are kept.
- Writes are queued on the request path and flushed every 250 ms (at once past 256 records) off it: the MCP wrapper
  adds about 3 us a call (median; p95 7 us), the flush about 25 us a record, a record is about 330 bytes
  (`server/scripts/vault-bench.ts`).
- Report: `reel vault report [--since 7d|30d|DATE] [--format md|json] [--dir DIR]` on the machine that has the state
  dir; `scripts/vault-report.sh --host=bidflow` runs it in the VPS container and prints the Markdown.

### AI chat conversations (`<REEL_STATE_DIR>/chat`, owner only)
The editor's AI chat (docs/AI.md "AI chat in the editor") keeps each user's conversation per project, small: the
last `REEL_AI_HISTORY_TURNS` turns (default 6). Never inside the project folder (not part of the edit, versions or
exports), never readable by another user: `GET /api/projects/:id/chat` answers the caller's own turns only.

- `<REEL_STATE_DIR>/chat/<hash of tenant + user>/<hash of project id>.json` (sha256, 32 hex each: no tenant, user or
  project id in a path); directories 0700, files 0600, written atomically (temp file + rename).
- `{"project": "<id>", "turns": [{"at": ISO, "user": "<message>", "attachments"?: [{"name", "path", "url"}],
  "reply": "<answer, at most 4000 chars>",
  "actions": [{"tool": "add_clip", "ok": true, "summary": "added text 0.00-3.00 s", "edit": true, "rev": 3,
  "plan"?: "<the plan the model wrote for the edit>", "fixed"?: ["<what the editing rules moved>"]}],
  "usage": {"input", "output", "total"}, "stopped"?: "max_steps|max_tokens|aborted|safety|error", "error"?}]}`
- Pictures attached to a message are project files (`<project>.studio/assets/chat-<name>.<ext>`, like an upload);
  the turn keeps only their names and paths.
- Where an outside file of a project came from: `<project>.studio/asset-sources.json`
  `{"files": [{"file": "<asset name>", "origin": "open-licence | user-link", "library"?: "wikimedia commons | flickr | ...", "at": ISO, "title"?, "url"?,
  "source_page"?, "license"?, "license_url"?, "creator"?, "attribution"?: "<credit a CC BY licence asks for>" | null,
  "note"?}]}` (the last 500; written atomically).
- `DELETE /api/projects/:id/chat` removes the file. Deleting a project does not (a restored project keeps its
  conversation).

### Deleting projects, trash, failed analyses
`DELETE /api/projects/:id {deleteSource?, deleteFinals?}` cancels the project's jobs and moves `<stem>.studio/` to
`<REEL_STATE_DIR>/trash/<trashId>/` (purged after 14 days). `deleteSource` only applies to a source inside the uploads
folder (never a user's own file); `deleteFinals` adds the finals and exports. All or nothing: a file in use answers
409 and nothing moves. `GET /api/projects/:id/delete-preview`, `GET /api/trash`, `POST /api/trash/:trashId/restore`
(trash id or project id), `DELETE /api/trash/:trashId`. A failed analysis / first cut writes `<stem>.studio/status.json`
`{state:"failed", stage, error (plain words), detail}`; `GET /api/projects` gives each project
`state: ready|processing|failed|incomplete` and `error`; `POST /api/projects/:id/retry` runs it again.

## 2. Engine CLI (Python) - all commands accept `--json`

With `--json` the command prints **one JSON object per line** on stdout and nothing else:
```
{"event":"stage","stage":"track","msg":"..."}
{"event":"progress","stage":"render","done":5,"total":11}
{"event":"log","msg":"free text"}
{"event":"result","ok":true, ...command-specific fields...}
{"event":"error","msg":"...","detail":"traceback"}
```
| command | result fields |
|---|---|
| `python -m studio catalog --json` | `effects: [EffectSpec]`, `templates: [Template]` |
| `python -m studio analyze <video> [--probe-only] [--transcript now\|later\|only] --json` | `analysis: <path>`, `duration`, `language`, `transcript` (`none` after `later` / `--probe-only`, else `done`); `--probe-only` writes a placeholder analysis (`scan_state: pending`); a `proxy` event when source_web.mp4 is ready; with `only`: progress events `stage:"transcribe"` (`done`/`total` = seconds of audio decoded) and `{"event":"words","analysis","done","total","words"}` each time analysis.json was rewritten with more words |
| `python -m studio cut <video> <edl.json> <out.mp4> --json` | `out`, `timeline`, `duration` |
| `python -m studio render <cut> <plan> <out.mp4> [--draft] --json` | `out`, `seconds`, `cached_chunks`, `rendered_chunks`, `stages` (wall seconds per step) |
| `python -m studio export <cut> <plan> <out> --preset <name> [--workers N] --json` | `out`, `seconds`, `bytes`, `cached_chunks`, `rendered_chunks`, `segments`, `cached_segments`, `stages`, `warnings` (stage events `render`, `audio`, `mux`; progress `stage:"render"` per segment) |
| `python -m studio render <cut> <plan> <out.png> --still 12.5 --json` | `stills: [paths]` |
| `python -m studio master <video> <out> --json` | `lufs`, `true_peak` |
| `python -m studio thumbs [--sample <cut>] [--keys k,...|@file] [--all] --json` | `out`, `index`, `rendered`, `cached`, `failed`, `seconds`, `bytes`; progress events `stage:"thumbs"` with `key` |
| `python -m studio.media prepare <file> <out_dir> [--proxy auto|never|always] --json` | `meta` (stages `probe`, `proxy`, `peaks`, `strip`; progress events `stage:"proxy"`) |
| `python -m studio.media sync <reference> <other> [--max-offset 600] --json` | `offset`, `confidence`, `seconds` |
| `python -m studio reference <file> <out_dir> [--transcribe] [--model small] [--lang xx] [--sha HEX] [--force] --json` | `cached`, `kind`, `out` (reference.json), `seconds`; progress events `stage:"reference"` (`done` / `total` = percent) |
| `python -m studio reference <file> <out_dir> --frames t1,t2 [--width 540] --json` | `frames: [{t, file}]` (up to 12, exact seek) |

`--draft`: 540-px short side, fast encoder, simple audio mix (no master) - for the editor's preview.
Rendering is cached per fixed 60-frame chunk: changing one clip re-renders only the chunks it touches. Exports are
cached per 4 s segment (two chunks of the same grid, `<cut>.studio/export_cache/<W>x<H>_<codec>/`), keyed by the
keys of their chunks + the export settings: exporting the same edit again only joins files. Cache folders keep the
files of their last few runs (`recent.json`), so versions and presets do not evict each other.

`thumbs`: a short muted loop (216x384, 15 fps, about 2 s, H.264 faststart) of every effect, and of the presets asked for
(keys `fx` or `fx__presetId`), drawn by the render path on a small pinned sample (cut from `--sample`, else a generated
scene with an exact matte). Cache: `<out>/v<n>-<settings hash>/<key>.mp4` + `index.json` (`entries: {key: {file, hash}}`,
`failed`); an entry is re-rendered only when its clip, its effect's code, the sample or the settings change. Runs below
normal priority, in parallel only when the hardware profile has more than one worker; resumable.

### EffectSpec (catalog)
```jsonc
{
  "name": "orbit", "label": "Orbit", "category": "motion",    // motion|text|cards|camera|grade|transition|social|data|captions|background
  "track": "overlay",                                          // default lane
  "desc": "your reels circle your head...",
  "default_duration": 3.0,
  "params": [
    {"key": "count", "type": "int", "default": 6, "min": 1, "max": 12, "label": "Cards"},
    {"key": "images", "type": "media", "default": "", "slots": "count",  // pictures shown: a number or the count param
     "help": "@t frames of this video, clip.mp4@t, image / video files, or a folder"},
    {"key": "color", "type": "color", "default": "#FFD60A", "alpha": true},   // any colour may carry alpha (below)
    {"key": "text", "type": "text", "default": "", "multiline": true, "help": "lines separated by |"},
    {"key": "dir", "type": "enum", "options": ["left","right","up","down"], "default": "left"},
    {"key": "at", "type": "time", "default": null}            // absolute edit time (transitions/taps)
  ]
}
```
param types: `int | float | text | color | enum | font | bool | time | media | words | comments | emoji` (`font`: see "Fonts and any
script"; its `options` are quick picks, not a closed list; `emoji`: a name of the emoji library, docs/EMOJI.md, checked
by the server with suggestions).
`media`: pictures in order, separated by `|`. `@12.5` = the frame of this video at edit time 12.5 s, `clip.mp4@3` = the
frame of another clip at 3 s (live cards / B-roll play from there), an image file (photo, screenshot; uploaded assets are
absolute paths in `<project>/assets/`), a video file (its frame at 1 s), or a folder (every image in it, by name). Lists
may mix all of them; empty = frames of this video picked by the effect. Optional spec keys: `slots` (how many pictures
the effect shows: a number, or the key of its count param) and `slot_labels` (key of a `|` lines param whose line i
captions picture i: refs `labels`, place-in-grid `views`).
`comments` (comment-box, messages): people's comments as they wrote them. A JSON list of
`{"name", "handle", "avatar", "text", "image"}` (all optional strings; `avatar` = the person's photo as a media item,
else their initials on a colour from the name; `image` = a screenshot of the real comment, drawn as the card instead of
text), or plain lines separated by `|` / new lines: `text`, `Name::text` or `Name::text::avatar`. Items with neither text
nor image are ignored; when the list is empty the effect plays its default animation.
Colours: `#RRGGBB`, or `#RRGGBBAA` for a semi-transparent colour (also read: `#RGB`, `#RGBA`, `rgb()`, `rgba()`).
Editors write `#RRGGBB` while the colour is opaque.

#### Style presets (`presets`, optional)
Named looks of an effect, shown in the editor's Styles panel as live thumbnails and usable by any client:
```jsonc
"presets": [
  {"id": "looks-pop-sunset", "label": "Pop / Sunset", "group": "Looks",
   "params": {"anim": "pop", "out": "pop", "bg": "box", "font": "montb", "color": "#FFFFFF", "accent": "#FF7A3D"}},
  {"id": "colours-original", "label": "Original", "group": "Colours", "params": {"color": null}}
]
```
Applying a preset sets exactly its `params` on the clip (`null` removes the key: back to the effect default) and
drops keyframe tracks of those keys; the clip keeps its id, lane, timing and content (text, words, media, times).
Presets never set content params. User presets (MCP `save_preset`, `POST /api/projects/:id/presets`) live in
`<stem>.studio/presets.json` `{"version": 1, "items": [{id: "my-<slug>", label, group: "Mine", fx, params, created,
updated, scope: "project"}]}`: a clip's style params (and `opacity`; `include_position` adds the position ones), the ones
at their default as `null` unless `exact: false`; they apply like catalog presets in every preset / swap op of that
project (a per-user store replaces the file in Phase 4). Groups (sections): `Looks` (everything at once), `Animations`, `Styles`,
`Colours`, `Fonts`, plus `Drawings`, `Shapes`, `Directions`, `Layout`, `Sizes`, `Labels` where they apply, so a
client can mix them (an animation, then a palette). Swapping a clip to another effect of its lane (e.g. a
transition for another; titles and overlays can also turn into each other) keeps id, timing, `enabled`, `_` keys,
`opacity`/`fade_in`/`fade_out`, `sfx` keys, opacity keyframes and the content (words, media, times) the new effect has
a param of the same meaning for (`at`, `text`, `title`, `labels`, `images`...); content it cannot use is kept aside in
the UI-only `_kept` (a JSON object) and comes back on a later swap to an effect that uses it. Sample content (a value
equal to the old effect's default), the old style params and unknown params are dropped. A title or overlay on a row
of its effect's own kind moves to a row of the new effect's kind (Text <-> Overlay): the free one whose stacking order
is nearest its row's, else the nearest (a locked row keeps the clip where it is); elsewhere the row is kept.

#### Colour values (every `color` param, RGBA)
Every `color` param has `"alpha": true` in the catalog: it may be semi-transparent. Accepted values (case-insensitive):

| form | example | alpha |
|---|---|---|
| `#RGB`, `#RRGGBB` | `#FD0`, `#FFD60A` | opaque |
| `#RGBA`, `#RRGGBBAA` | `#FD08`, `#FFD60A80` | hex digit(s), `FF` = opaque, `80` = about half |
| `rgb(r, g, b)` | `rgb(255, 214, 10)` | opaque |
| `rgba(r, g, b, a)` | `rgba(255, 214, 10, 0.5)` | see below |
| CSS space syntax | `rgb(255 214 10 / 50%)` | see below |
| list / tuple of 3 or 4 | `[255, 214, 10, 0.5]` | see below |
| names | `white`, `black`, `transparent` | `transparent` = alpha 0 |

- Channels r, g, b are 0-255 (or `N%`). The `#` may be omitted (`FFD60A`); `rgb()` and `rgba()` both take 3 or 4 values.
- Alpha outside hex: **a number <= 1 is a fraction** (`0.5` = half, `1` = opaque), **above 1 it is 0-255** (`128` = half),
  `N%` is a percentage. Hex alpha is always `00`-`FF`. No alpha = opaque. Write `#RRGGBBAA` when in doubt.
- An empty or unparseable value falls back to the param's default (a bad colour never fails a render).
- What alpha does: drawn things (text fill and outline, boxes, pills, bars, strokes, stickers, callouts, accents,
  panels, dividers) composite over what is under them at that alpha; a see-through text fill shows the shot inside
  the letters, not its outline, and its shadow is lightened to match. For colours that act on the picture (grade tints:
  `split-tone` shadows/highlights, `black-white` tone, `vignette` colour; `dip` colour; `flare` streak; LED sign;
  sparkle gold), alpha is the strength of that colour (`#00000080` dips half way to black).
  Opacity params that already exist multiply with it (`bg_opacity`, `track_opacity`, clip `opacity`).
- Engine API (`vendor/fx.py`): `rgba(v, default) -> (r, g, b, a 0-255)`, `alpha(v) -> 0..1`, `rgb(v, default)` -> an
  (r, g, b) tuple that keeps the alpha as `.a`. Alpha 255 renders exactly as a plain `#RRGGBB`.

### Template
A named, reusable group of clips with relative times: `{"name","label","desc","clips":[{fx,start,end,params}]}`.
Inserting a template at time T offsets every clip by T.

## 3. Server API (Node, default http://127.0.0.1:5178)

```
GET    /api/health                         {ok, version, engine:{doctor, catalog}, jobs}; without a credential from
                                            elsewhere only {ok, version, auth:"required"}
GET    /api/session                        {signedIn, kind?, tenant?, auth:"none"|"token"} (who this caller is)
POST   /api/session {token}                sign the editor in: an httpOnly SameSite=Strict cookie (REEL_SESSION_HOURS)
DELETE /api/session                        sign out
GET    /api/quota                          the caller's usage and limits (storage, upload, jobs, export minutes, scenes)
GET    /api/catalog                        cached `catalog --json`
GET    /api/projects                       [{id, name, source, duration, updated}]   (scans MEDIA_ROOTS)
POST   /api/projects {source}              create project for a video (import in seconds) -> job; scan + first cut follow
POST   /api/projects/:id/transcribe        transcribe the voice on demand -> {job, state: running|done}
GET    /api/projects/:id                   {id, plan, edl, timeline, words, analysis(summary), media:{cut, preview, final},
                                            paths:{folder, words_out, cut}}   editor link: /?project=<id>
PUT    /api/projects/:id/plan              body: plan -> validates, assigns ids, writes plan.json + history revision
PUT    /api/projects/:id/edl               body: edl -> writes, re-runs cut (job)
PUT    /api/projects/:id/words             body: words_out -> writes
GET    /api/projects/:id/history           [{rev, at, summary}]     GET /api/projects/:id/history/:rev -> plan
POST   /api/projects/:id/preview           draft render -> job        POST /api/projects/:id/render -> final render job
POST   /api/projects/:id/still {t}         -> {url}
GET    /api/jobs/:jobId                    {id, kind, project, created, state: queued|running|done|error|cancelled,
                                            progress: {done, total, stage}, result: {..., url}, error}
DELETE /api/jobs/:jobId                    cancel
GET    /api/projects/:id/waveform          {rate, peaks: [0..1]} (computed once with ffmpeg, cached)
GET    /api/music                          [{file, name, bpm, score}]
GET    /api/fx-thumbs                      effect loops {ready, running, pending, entries:{key:{url}}, failed:[key]}
POST   /api/fx-thumbs/want {keys, project?} keys the editor can't draw live (made next, in the background)
GET    /api/fx-thumbs/file/:sub/:name      one loop (MP4, Range)
GET    /media/:id/<file>                   files inside the project folder + the final video, with HTTP Range support
POST   /api/projects/:id/assets/import {path|url|data, name?}   copy a file into the project's assets (path: the server's
                                            media folders only; url: public addresses only) -> asset + media
POST   /api/projects/:id/media {asset, start?, end?, layout?, row?, sync?, offset?, params?}  place a media clip (one edit)
POST   /api/projects/:id/media/sync {clipId | asset, apply?}  offset by sound against the main video (applies to the clip)
POST   /api/projects/:id/media/switch {start, end, to: <file> | "main"}  the main picture for a section (one edit)
POST   /api/projects/:id/references {asset|url|data|ref, name?, transcribe?, wait?}  analyse a reference (analyze_reference):
                                            the analysis (cached) or 202 {ref, state, job}; social-platform links refused (400)
GET    /api/projects/:id/references/:ref   a finished analysis        POST .../references/:ref/frames {times|shot, width?} -> [{t, url}]
GET    /api/fonts, /api/fonts/file         font catalogue and font files (see "Fonts and any script"); user fonts:
                                            /api/projects/:id/fonts[/file]; captions: /api/projects/:id/captions.srt|.vtt
GET    /api/projects/:id/brand             the brand kit; PATCH (merge) / PUT (replace) / DELETE (see "Brand kit")
WS     /api/events[?projects=a,b]          server -> client: {type:"job", job} | {type:"project", id, plan, source:"file"|"api",
                                            origin?, client?} | {type:"trash", action, id, trashId, name} | {type:"fonts", id, fonts}
                                            | {type:"brand", id, brand}; client -> server {type:"subscribe", projects:[ids]}
                                            (the projects open in this tab) -> {type:"subscribed", projects}
```
Events (server/src/http/events.ts): a connection gets only the events of projects its caller may reach (another
tenant's project, job or trash entry never shows up). A change of a project the connection has open (`subscribe` /
`?projects=`) carries the documents (`plan`, `edl`, `words`); a change of any other project in scope comes with
`plan: null` and no `edl` / `words` - `rev` / `revs` / `changed` say what changed and the tab reloads what it needs.
Paths in responses (server/src/util/vpath.ts): no response names a server folder. A file of a known folder is shown
as `<root>:/<path inside it>` - `media:/clip.mp4`, `media2:/...` (more media roots), `uploads:/a.mp4`,
`tenants:/acme/...`, `library:/music/x.mp3`, `state:/...`, `app:/...`, `tmp:/...`, `home:/...`, a REEL_PATH_MAP
target by its folder name, and the folder of a project opened elsewhere as `<folder>-<4 hex>:/`. Clients send these
names back as they got them (plans, `preview/file?path=`, `POST /api/projects {source}`): the server turns them into
its own paths before anything reads them (REST bodies and queries, MCP arguments). Files on disk keep real paths.
`/media/:id/<doc>.json` documents are sent the same way. Unexpected errors: `{error: "internal error", ref}` (the
owner gets the message; the details are in the server log).
`:id` = id of the project folder: a slug of its name (letters of any script) + a short hash of its path; in URLs
percent-encoded.
Jobs: one queue; renders of the same project coalesce (a new preview request cancels the running preview).
File watcher: an external write to plan.json/words_out.json/edl.json broadcasts `{type:"project"}`.
Saves may send `X-Reel-Source` (editor, cli, ...) and `X-Reel-Client` (one id per editor tab); the change event
carries them back as `origin` / `client`, so a tab ignores the echo of its own save and shows only outside changes.
`X-Reel-Version` (or `?version=`) names the version a call works on (see Versions); the event's `version` says
whose plan it carries.
Transfer (server/src/http/compress.ts, media.ts): a client that sends `Accept-Encoding: br` / `gzip` gets the API's
JSON answers (>= 1 KB), the editor's scripts and styles, TTF / OTF fonts and other text files compressed
(`Content-Encoding`, `Vary: Accept-Encoding`; a static file is compressed once and kept in memory, its ETag gets
`-br` / `-gzip`, and a copy cached plain still revalidates with 304). Byte ranges, video, audio, images, WOFF2 and the
gzip matte atlases are always the identity bytes. A `<video>` / `<audio>` element's range request (`Sec-Fetch-Dest:
video|audio`) is answered with at most 512 KB (a shorter 206; the player asks for the next part), so a stream never
queues megabytes ahead of the editor's other answers on a link that carries every connection in one TCP stream (an
SSH tunnel). Downloads, `fetch()` and other clients get the range they ask for.

### `reel` CLI (server package bin) - for the AI and power users
```
reel ls                                    list projects
reel open <video|project>                  create/open, print id + editor URL
reel plan <id> [--get | --set plan.json]   read/replace the plan (goes through the server = UI updates live)
reel add <id> <fx> <start> <end> [k=v ...] add a clip;  reel mv <id> <clipId> <start> [end];  reel rm <id> <clipId>
reel set <id> <clipId> k=v ...             change params
reel preview <id> | reel render <id> | reel still <id> <t>
reel reference <id> <file|url|asset|r_...> [--transcribe] [--wait]   analyse a reference: transitions, structure, sheet url
reel brand <id> [k=v ...] [--set kit.json [--replace]] [--clear]     the brand kit: read, change (palette.primary=#1F6FEB,
                                           fonts.display="Montserrat:800", tone=warm,direct; k= removes), replace, delete
```

## 4. AI connectors - provider-agnostic (MCP + OpenAPI)
Any AI or program must be able to do everything a person can do in the editor.
- **MCP server** (`server/src/mcp/`, Model Context Protocol, official TypeScript SDK): transports **stdio**
  (`reel mcp`) and **Streamable HTTP** (`/mcp` on the same server). Tools call the same service layer as the REST
  API, so edits made through MCP appear live in open editors. Tools (JSON-schema'd, small, composable):
  `list_projects, open_project(source), get_project(id), get_plan(id), set_plan(id, plan), add_clip, update_clip,
  move_clip, remove_clip, list_effects(category?), list_templates, apply_template(id, name, at), get_transcript(id),
  set_words(id, words), set_edl(id, segments), set_settings(id, grade/sfx/loudness/music...), list_music,
  preview(id) -> job, still(id, t) -> image content, export(id, preset|options) -> job, job_status(jobId),
  history(id), revert(id, rev), undo(id), redo(id)`. Resources: `project://{id}/plan`, `project://{id}/transcript`,
  `catalog://effects`. Long jobs return a job id; `job_status` polls (also pushed as MCP progress notifications).
  For editing clients (docs/AI.md): `edit_clips` (validated batch, one undo step), `swap_effect`, `apply_preset`,
  `get_clip`, `check_edit`, `describe_effect`, `list_effects(search)`, `list_presets`, `get_guide`, `find_phrase`,
  `get_timeline`, `grab_frame`, `add_asset`, `list_assets`, rows: `list_rows`, `add_row`, `update_row`, `remove_row` (and
  the `add_row` / `update_row` / `remove_row` ops of `edit_clips`, see "Rows"), scenes: `scene_brief`, `list_scene_templates`,
  `build_scene`, `get_scene_guide` (see "Scenes"); resource `guide://editing`, prompt `edit_video`. The
  catalog explains every effect (purpose, use_when, avoid_when, status, depth, position, duration, media, example;
  param unit, role, option_help) - studio/catalog_guide.py.
  Coverage of every editor feature (docs/COVERAGE.md): big uploads (`start_upload`, `upload_chunk`, `upload_status`,
  `cancel_upload`), keyframes (`list_keyframes`, `set_keyframe`, `set_keyframes`, `move_keyframe`, `remove_keyframes`),
  user presets (`save_preset`, `list_user_presets`, `delete_preset`), sound (`set_audio_beds`, `set_voice_audio`,
  `set_music`, `set_piece_audio`), `set_framing`, `edit_words`, `duplicate_clips`, `list_downloads` (signed links),
  `list_export_presets`.
- **OpenAPI 3.1** at `GET /api/openapi.json` describing every REST route (generated from the route schemas), so
  any provider with function calling or any HTTP client can drive it without MCP.
- Auth (server/src/http/auth.ts; docs/MULTITENANT.md): a call from this machine (loopback peer or REEL_LOCAL_PEERS,
  loopback / allowed Host, no proxy headers) needs nothing while `REEL_TOKEN` is unset; any other call needs a
  credential: `Authorization: Bearer <token>`, `X-Reel-Token: <token>` (behind a proxy whose basic auth takes the
  Authorization header), the editor's session cookie (`POST /api/session`), or a signed link. `REEL_TOKEN` = the
  owner; `REEL_TENANTS` tokens = that tenant; `REEL_MCP_TOKENS` = `/mcp` only. A token in a URL (`?token=`) is never
  accepted. Browser calls from another origin are refused on `/api`, `/media`, `/mcp` and the events socket
  (the page's own host, a page of this machine for a local call, and `REEL_ALLOWED_ORIGINS` pass). 10 wrong
  sign-ins from one address in 5 minutes -> 429.
- Server-side undo/redo for API/MCP clients: `POST /api/projects/:id/undo|redo` walk the revision history
  (the web editor keeps its own fast in-memory stack and saves revisions).

### MCP security model
MCP tools change only the edit of a project (clips and params, cut, audio and music, words, versions, its assets,
its renders and exports), never an original video, another project, the app, accounts, settings outside the
project or arbitrary server files (`server/src/services/scope.ts`, `netguard.ts`; details in docs/AI.md):
- every session runs as an `Actor` {kind, owner, projects: "*" | ids, admin, strictMedia}: the owner's, or a
  tenant's when its token opened the session (REEL_TENANTS). Scope: `REEL_MCP_PROJECTS` (owner), project-bound
  `REEL_MCP_TOKENS="<token>=ids;..."` (MCP-only tokens), narrowed by `X-Reel-Project` / `reel mcp --project`. Out of
  scope = not found. Every tool runs as that actor (services/principal.ts), so the service layer checks it too.
  At most 64 open sessions per token; a session idle for 2 h is closed.
- projects, resources, jobs (`job_status`, `cancel_job`) and trash entries outside the scope are invisible;
- `open_project`: a project id or a video inside the media roots / uploads (real path, no `..` or link escapes);
- `delete_project`: only the `.studio` folder to the trash (restorable); never the source, finals or exports;
- `set_plan` validated like `edit_clips`; media values in plan / settings / edl only `@t`, project files, the
  project's own source, the bundled `library/`; existing references of the plan stay valid;
- `add_asset` copies into `assets/`: base64 <= 40 MB; server paths only inside the media roots / uploads /
  project; urls only public http(s) (resolved addresses checked and pinned, redirects re-checked, 500 MB, media
  content type, 60 s);
- outputs only inside the project, next to it (finals) or in its `exports/`, never over a project's original video;
- scene tools: results only (brief, template descriptions, one watermarked build per request); no template, kit or
  guide source; per-token hourly limits (`REEL_SCENE_LIMITS`; the actor's `key` is a hash of its token); every
  tool call recorded in the idea vault (`<REEL_STATE_DIR>/vault`, owner-only, pseudonymised: "Idea vault" above).
The editor, REST and CLI run as their caller: the owner (`OWNER_ACTOR`) or a tenant (`tenantActor`, strict media like
a model); the add_asset limits and the output guard apply to all of them.

### Tenants, isolation and quotas (Phase 7)
- A tenant (`REEL_TENANTS="acme=<token>;beta=sha256:<hex>|jobs=2,storage=10GB"`) keeps its files in
  `<REEL_TENANT_ROOT>/<id>/` (default `<first media root>/tenants/<id>/`); its uploads land in `<id>/uploads/`. A
  project belongs to the tenant whose folder holds it, anything else to the owner. The owner's editor never lists or
  opens a tenant's project and the other way round.
- One check in the service layer (services/principal.ts + scope.ts): every request handler, MCP tool and job runs as
  its caller; `ProjectStore.resolve` answers "not found" for a project out of scope, `list` lists only those in
  scope; jobs (`owner`), trash entries (`owner` in the manifest) and uploads (`owner` in the meta) are filtered the
  same way; plan writes of a tenant or a model keep media inside the project (also for REST), and a tenant's render
  refuses a plan naming anything else. `GET /api/videos`, `?doctor=1` and `?refresh=1` are the owner's only.
- Live preview files (`/api/projects/:id/preview/file`): the project folder, its source and the bundled library on
  the real path (links resolved); for the owner's own projects also the media files the plan names (that file, or
  one directly inside a folder it names) - never the state dir or a tenant's folder.
- Quotas (services/quotas.ts) per tenant, defaults `REEL_QUOTAS` (storage 50 GB, upload 4 GB, jobs 4, export
  minutes 600 / month, scene builds 300 / month), the owner `REEL_OWNER_QUOTAS` (none by default): an upload over
  the size or over the storage left -> 413 before any byte is sent (bytes of running uploads are held); one more job
  than allowed -> 429; an export / final render past the month's minutes -> 429; a scene build past the month's
  builds -> 429. Errors carry `quota`, `limit` and (where it helps) `used` / `retry_after`.
- Engine and ffmpeg processes get an allowlisted environment (services `cleanEnv`, config.ts): no token, tenant or
  MCP token, cloud key, database URL, `NODE_OPTIONS` or `LD_PRELOAD`; their working dir is the app folder.
- Effect loops (`/api/fx-thumbs`) are always made from the engine's own drawn sample (`--sample synthetic`): never
  from a project; loops made from footage by older servers are deleted on the next run.

## 5. Export
`POST /api/projects/:id/export {preset | options}` -> job -> file in `<source folder>/exports/`.
Presets (`GET /api/export/presets`): `reels-1080` (9:16 1080x1920 H.264 high, AAC 256k, -10 LUFS),
`reels-4k` (2160x3840), `youtube-1080` (16:9; vertical sources get a blurred-fill or face-tracked crop),
`youtube-4k`, `square-1080` (1:1), `master-prores` (ProRes 422 HQ, PCM 48k), `web-small` (720p, small file),
`audio-wav` / `audio-mp3`. Options: `width, height, fps, codec (h264|hevc|prores|vp9|av1), quality (crf or bitrate),
reframe (fit|fill-blur|face-crop), audio_codec, audio_bitrate, loudness`. Hardware encoders are used when the
machine profile says they work. Engine: `python -m studio export <render.mp4|cut+plan> <out> --preset ... --json`.
H.264 / HEVC / ProRes: the frames of each segment go from the effects straight into the preset's reframe + encoder
(one lossy encode, 4 s between keyframes), segments joined with a stream copy; VP9 / AV1 encode the rendered chunks
once. The sound mix runs next to the frames; the mastered AAC is copied when the preset asks for AAC 256k.

## 6. Filters
- Image filters are effects with `category: "grade"` (whole frame or a time range): exposure, contrast, saturation,
  temperature/tint, curves, LUT (.cube), vignette, sharpen, grain, blur, black & white, film looks. They stack in
  the `grade` row in order (several grade rows stack, lower row first).
- Audio filters are plan settings under `"audio": {...}` (voice: denoise strength, de-reverb, EQ preset, de-ess,
  compression; music/sfx levels) plus clip-level `track: "audio"` items (e.g. mute, duck, sound effect at t).

## 7. Rules
- No AI/tool attribution anywhere (commits, code comments, UI, docs). Third-party license notices live only in
  `THIRD_PARTY_NOTICES.md` (legal requirement for bundled MIT/OFL/Apache components).
- Prefer permissively licensed models/libraries (MIT, Apache-2.0, BSD). Flag anything GPL/non-commercial.
- Large binaries (models, music, videos) are not committed; `setup_env.py` / scripts download them.
- Clean folders: scratch in the OS temp dir, removed after use.

// How to edit with Reel Studio, for any connected model or script: the MCP `instructions`, the `guide://editing`
// resource, the `get_guide` tool and the `edit_video` prompt all read this text (docs/AI.md is the long form).

export const INSTRUCTIONS =
  'Reel Studio edits talking-head videos (vertical reels and long videos). Every time is seconds in EDIT time (the cut video, 0 = its first frame); only set_edl uses source time. ' +
  'Workflow: 1) list_projects / open_project, then get_brand_kit (the brand: palette, fonts, logo, tone, banned defaults; empty = ask the user once and set_brand_kit); 2) read: get_timeline (cut points, shots, free space), get_transcript or find_phrase (word times), grab_frame (look at the video); ' +
  '3) choose effects: list_effects {search: "<what you want to show>"} then describe_effect (purpose, when to use, every param with unit, range, default, position model, an example); ' +
  '4) edit: edit_clips with a batch of ops (add / update / move / remove / swap / preset) - validated against the catalog, saved as ONE undo step, nothing is saved when an op has an error (the error says how to fix it; dry_run: true checks only); ' +
  '5) verify: check_edit (rules, overlaps, cuts without transition) and still at the middle of each new clip to SEE the result (faces not covered, text readable, labels not behind the person). ' +
  'Editorial rules: strong hook with examples in the first 6 s; one graphic at a time; captions only where nothing else is on screen; a transition on every cut chosen by context (zoom-in, zoom-through, zoom-out, crash-zoom...); ' +
  'never use whip, push-transition, slide or the-bill unless asked by name; never cover the face. ' +
  'To cut the video itself (pauses, filler words, retakes, ranges, pieces): list_pieces, then split_at / delete_range / ripple_delete_pieces / trim_piece / move_piece / keep_only / cut_silences / cut_phrase (suggest first, then apply) - one undo step each, the source is never modified. Animated support takes (motion graphics made in HTML + GSAP, rendered on your machine): scene_brief -> list_scene_templates -> build_scene -> render locally -> import_asset + place_media -> scene_sound (get_scene_guide). Own sounds of the user: import_asset, sound_pack_add, set_sound_pack. get_guide has the full guide with examples. ' +
  'Any value of the edit, exactly as the inspector shows it: describe_item {id, item} lists every editable value with its range and path, set_params {id, set: {path: value}} changes any number of them in one undo step. ' +
  'A raw take: find_retakes (suggested cuts: retakes, false starts, fillers), then cut_retakes with the ones you choose. "Edit it like these videos": measure_style, then apply_style (list_styles has the styles of the user; corrections become rules with update_style). Shorts from a long video: find_highlights. ' +
  'Usage note: anonymised usage of these tools (which tools and params, errors, timings; no media, transcripts or personal data) is recorded to improve the product; if something cannot be done, report_limitation says so in a sentence.';

export const GUIDE = `# Editing with Reel Studio (connected models, scripts, the reel CLI)

Reel Studio turns a raw talking video into an edited reel. The project document is the PLAN: a list of effect clips
{id, fx, track, start, end, ...params} plus settings (grade, music, loudness). Every tool edits it through the same
path as the editor: each change is a saved revision (undo / redo / revert) and shows up live in the editors open on
that version.

## Versions
A project can have several versions (same video and cut, different plans: a, b, c...). Every tool that takes a
project id also takes \`version\`: the version that call reads, edits, undoes, renders or exports. Without it the
call works on the project's default version (list_versions). Always pass \`version\` when you work on a version
other than the default one: the default can change while you work, and nothing anyone opens in the editor changes
which version your calls edit. Pieces of the cut (edl) and the transcript are shared by every version.

## Time and values
- All times are seconds in EDIT time (the cut video). Clip start/end, \`at\`, \`times\`, \`ticks\`, "@t" frame references.
  Params marked "relative" in describe_effect count from the clip start instead (apple-toggles ticks).
- Params are strings or numbers; booleans "1" / "0"; multi-line text and lists use "|" ("Line one|Line two").
- Colours "#RRGGBB" or "#RRGGBBAA" (alpha: 80 = half, FF = opaque); rgba(r,g,b,0.5) also works.
- Media params (images, source, file): items separated by "|": "@12.4" = this video's frame at 12.4 s (live cards
  play from there), "<asset path>@3" = a clip of the project from 3 s, an image or a folder of the project's assets.
  Media must be in the project: add_asset copies a file in first (paths outside the project, urls and ".." are refused).
- Position: x / y are fractions of the frame (0,0 top-left, 1,1 bottom-right). text and counter: pos=custom + x/y;
  sticker: anchor=custom + x/y; callout: target=point + x/y; captions: y; face-anchored graphics: layer_x / layer_y
  (fractions, + = right/down) and layer_scale. set_framing {zoom, x, y} reframes the base video of the whole edit.
- Sizes (size of text, captions, counter...) are fractions of the frame WIDTH: size 0.1 = 108 px on a 1080-wide
  frame. describe_effect and get_clip show the pixel equivalent at 1080 wide ("px_at_1080"); store the fraction.
- Fonts: any font param takes a bundled quick pick (its options), any family of the free catalogue ("Roboto",
  "Roboto:700", "Playfair Display:700i"; search_fonts finds them by name, category, script or language) or a font the
  user added to the project ("user:<name>"; list_project_fonts, add_project_font). Any language and script works:
  characters a font lacks fall back to a font of their script (Arabic, Hebrew, Devanagari, Thai, CJK, emoji), with
  shaping and right-to-left. Texts stay in the language of the video. export_captions gives SRT / WebVTT files.

## Animation (keyframes, opacity, fades)
- Every clip takes opacity (0-1), fade_in / fade_out (s) through update_clip params.
- Any numeric param of a clip (zoom, amount, size, x, y, w, h, layer_x / layer_y / layer_scale, frame_zoom...) and
  opacity can be animated: list_keyframes {clipId} shows what can be keyed with its range; set_keyframe {clipId,
  param, t, value, ease} adds or changes one key, set_keyframes {clipId, tracks: {param: [{t, value, ease}]}} sets
  whole tracks, move_keyframe / remove_keyframes edit them. t counts from the clip start (time: "timeline" takes edit
  time). ease = how the curve leaves the key: linear, in, out, inout, hold. Values are checked against the range;
  each call is one undo step.

## Files in and out
- Small files: add_asset / import_asset (base64 up to 40 MB, a public url up to 500 MB). Any size: start_upload
  {id, name, size} -> a signed url your HTTP client PATCHes chunks to (Content-Range, 8 MB, resumable: HEAD gives the
  offset; no other auth), or upload_chunk {upload_id, offset, data: base64} (16 MB per call) if you can only call
  tools. purpose: "project" makes a new project from a video.
- Results: render (final of a version) / export {preset} (list_export_presets), wait for the job, then
  list_downloads {id, job_id} -> a signed url (1 h by default) any HTTP client can GET.

## Looks you can reuse
- Catalog presets: list_presets {fx}, apply_preset. A look you built: save_preset {clipId, name} -> "my-<name>",
  then apply_preset on any clip of that effect in the project; list_user_presets, delete_preset.

## Sound
- set_audio_beds {voice | music | sfx: {mute, gain_db}}; set_voice_audio (denoise, voice_preset, deess, ... key by
  key); set_music {file, under_voice, duck, carve, hits, drops, ending, ...} merges into the music; set_piece_audio
  {piece, gain_db, mute_audio, audio_offset} for the voice of one footage piece. Per clip: sfx ("off" or a sound name),
  sfx_gain (dB).

## Rows (several per kind) and stacking
- Every clip sits on a row (\`track\`): the original rows camera, overlay, text, captions, transitions, grade, audio,
  plus added ones (overlay-2, text-2, camera-2, captions-2, grade-2, video-2 = V2, audio-2 = A2). list_rows shows them
  top to bottom. Groups render in a fixed order: camera, grade, video rows, layers (overlay / text / captions rows),
  transitions; inside a group a HIGHER row draws ON TOP. Transitions have one row (one transition per cut).
- To combine effects on purpose (a sticker over a card, two camera moves, a second caption style) put the second clip
  on its own row: \`track: "new"\` in an add op, or {op: "add_row", kind, ref: "r"} then \`track: "r"\`. Stacked rows
  silence the "two graphics at once" warning. update_row {row, to: "top"} restacks, remove_row {row, delete_clips}
  removes a row (one undo step). Rows only change this project's edit.

## Workflow
1. Read: get_timeline (duration, cut points with their transition, shots, sentences, what each lane is busy with,
   rows, free stretches for graphics); find_phrase "<words>" for the exact time a phrase is said; grab_frame t=... to see
   the shot (where is the face, where is empty space).
2. Choose: list_effects {search: "show comments"} ranks effects for an intent; describe_effect <name> tells what it
   is for, when not to use it, every param (unit, range, default, options with meaning), where it sits relative to the
   person (behind / front / full-frame) and gives a working example.
3. Edit: edit_clips {ops: [...]} - one batch = one undo step, validated (unknown effect or param -> "did you mean",
   out of range -> the allowed range, wrong lane, a transition off a cut -> the nearest cut; snap: true moves it
   there). Errors save nothing; warnings (overlaps, rejected effects, unusual durations) come back with the result.
   add_clip / update_clip / move_clip / remove_clip / swap_effect / apply_preset are single-op shortcuts;
   duplicate_clips copies clips (params, keyframes) to another time.
4. Verify: check_edit lists problems, cuts without a transition and missing basics; still t=<middle of a clip>
   returns the finished frame as an image - look at it. Fix and repeat. preview renders the whole draft.

## Trimming the cut
The footage is a list of pieces of the raw source. list_pieces shows them (index, edit and source times, suggested
dead air, what is said). split_at, delete_range (ripple, or lift for effect clips only), ripple_delete_pieces,
trim_piece (delta or to), move_piece, keep_only, cut_silences and cut_phrase (mode suggest = list only, the default;
apply = cut) edit them in EDIT time; clips, time params and words after the change follow the footage like in the
editor. Each call is one undo step for plan + edl + words, dry_run writes nothing, the source video is never
modified. To remove filler words or a retake: find_phrase / cut_phrase {text, mode: "suggest"}, check the matches,
then cut_phrase with occurrence (or all) and mode "apply". There is no clip speed.

## Editorial rules (the user's)
- Hook (first ~6 s) is the strongest part: show examples of what is coming (refs mode=push live=1 with "@t" clips of
  later shots, or orbit of "@t" cards), not just a headline.
- One graphic layer at a time; leave clean seconds between strong moments.
- Captions only where nothing else is on screen; never repeat text already shown.
- A transition on every cut, chosen by what the cut does: zoom-in (rush into a problem/example), zoom-through (into a
  cutaway or a new idea), zoom-out (reveal), crash-zoom (punch line), shake-cut (big number), light-leak or
  blur-dissolve (soft topic change), flash (reveal), dip black (chapter / time jump), spin-zoom at most once.
- Rejected, never use unless asked by name: whip, push-transition, slide (lines across the frame), the-bill.
- Never cover the face. Small labels (callout, sticker text, tap) never behind the person: put them in empty space.
- References in the empty space the person leaves (above the head, beside them); pushing the video down to make room
  (refs mode=push, split-headline) works well. Graphics must fit what is said at that moment.
- Real numbers only when the user gives them.

## Examples
Add a caption line over a sentence (captions read the corrected words; edit_words fixes single words, set_words replaces all):
  find_phrase {id, text: "the real problem"} -> start 12.40, end 13.85
  edit_clips {id, ops: [{op: "add", fx: "captions", start: 12.4, end: 18.0}]}

A sticker stacked over a card on purpose (its own row, drawn on top):
  edit_clips {id, ops: [{op: "add", fx: "refs", start: 2, end: 6},
                        {op: "add", fx: "sticker", start: 3, end: 5, track: "new"}]}

A title on a key word:
  edit_clips {id, ops: [{op: "add", fx: "text", start: 3.1, end: 5.2, params: {text: "ZERO APPS", anim: "pop", pos: "above-head"}}]}

Show these 5 comments (messages stack above the head, or one comment-box per comment):
  edit_clips {id, ops: [{op: "add", fx: "messages", start: 8.0, end: 11.5,
    params: {text: "how did you do this?|which app is it|send the template|need this|wow", title: "Comments"}}]}

A zoom transition at every cut (get_timeline lists cuts; choose zoom-in / zoom-through / zoom-out by context):
  get_timeline {id} -> cuts [{t: 3.57}, {t: 8.3}, {t: 13.7}]
  edit_clips {id, ops: [{op: "add", fx: "zoom-in", start: 3.37, end: 3.77, params: {at: 3.57}},
                        {op: "add", fx: "zoom-through", start: 8.07, end: 8.53, params: {at: 8.3}},
                        {op: "add", fx: "zoom-out", start: 13.5, end: 13.9, params: {at: 13.7}}]}
  (or give only at: the clip is centred on it; snap: true puts a near miss exactly on the cut)

Another recording or photo of the project on the timeline (media clips on video rows; higher rows draw on top):
  list_assets {id} -> files with kind, length, size, sound   (import_asset {id, path | url | data} adds one)
  place_media {id, asset: "screen.mp4", layout: "pip-br"}    layouts: full, pip-br/bl/tr/tl, top, bottom, left, right
  face cam + screen recording of the same moment: place_media {id, asset, layout: "full", sync: true} (offset by sound,
  follows every cut, muted), then switch_source {id, start, end, to: "main"} where the face should show full frame.
  Clips only use files of this project; nothing outside the project can be read, changed or deleted.

Sound of a scene take and the user's own sounds:
  build_scene -> {scene, sounds}; after place_media: scene_sound {id, clipId, scene} (or sounds: [{t, event}] in
  seconds of the clip's file; gain_db; off: true). A sound the user gives: import_asset, then
  sound_pack_add {id, pack, asset, event?} (event = the sound it replaces, none = a free sound "pack:<name>"),
  sound_pack_assign / sound_pack_remove, list_sound_packs, set_sound_pack {id, pack | null} to use it. Packs are
  private to their project.

Use frames of the video as cards (orbit / refs / noise / phone-fan take "@t" frames of this video):
  grab_frame {id, times: [9.5, 14.2, 21.0]} -> look, pick the best moments
  edit_clips {id, ops: [{op: "add", fx: "refs", start: 0.4, end: 3.2, params: {images: "@9.5|@14.2|@21", labels: "Before|Plans|Result", mode: "push", live: "1"}}]}

Use an image the user gives: add_asset {id, url | path | data(base64), name: "logo.png"} -> path
  edit_clips {id, ops: [{op: "add", fx: "cutaway", start: 6, end: 8, params: {images: "<path>"}}]}

Make the hook stronger: get_timeline + get_transcript for the first 6 s, add refs (mode push, live 1) with "@t" of the
best later moments, a kinetic or text title on the key line, a crash-zoom on the first cut; check_edit, then still at
1.5 s and 4 s and look.

Swap or restyle: swap_effect {id, clipId, fx: "zoom-through"} keeps the timing and content; list_presets {fx: "text"}
then apply_preset {id, clipId, preset: "looks-pop-sunset"}.

Undo a whole batch: undo {id, version}. Try something without losing the edit: create_version {id}, then edit the new
version with version: "<its id>" in every call; activate_version only makes a version the default one.
`;

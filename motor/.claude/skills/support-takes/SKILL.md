---
name: support-takes
description: Make professional support takes (motion-graphics B-roll) that replace or cover stretches of a talking video in a Reel Studio project - find the stretches, read what is said, match the video's palette and captions, design one scene per stretch, review with stills, render, and place them on the timeline. Use when the user asks to "replace these parts", "make support videos / B-roll / graphics for this video", "cover these seconds with something professional", or gives timecodes of bad inserts.
---

# Support takes for a talking video

A support take is a short animated clip that plays full screen (or as a layer) while the person keeps talking. It shows
what they are explaining - the product working, the idea, the steps - never a transcript of their words.
The end user only sees the result in their project or their export.

## 1. Understand the video first
- `get_brand_kit {id}` first: its palette, fonts, logo, tone, banned defaults and call to action rule every take
  (scene_brief and build_scene already use them as defaults). Empty: ask the user once and `set_brand_kit`.
- `get_project`, `get_timeline` (cuts, shots, sentences, existing clips), `get_transcript {words: true}`.
- Look at it: `grab_frame` at several times (her / his shots, the existing inserts, the captions). Note:
  - **palette:** walls, wood, brand colours, clothes;
  - **caption style:** font feel, size, colour, position, how words appear, keyword treatment;
  - **brand marks** visible in the footage;
  - **country / market cues:** currency, phone formats, language variant.
- Write down what the product or service is in one sentence. Every take must sell that, in the market of the video
  (for example Colombian numbers `+57 3xx`, `11:04 p. m.`; never another country's numbers or prices).

## 2. The stretches
- If the user gives timecodes, read them as **seconds,frames** when they look like `4,10` or `1:02,27` (editor
  timecode: `39,27` = 39 s + 27 frames at the project fps), not as decimals. Confirm against the video: the cuts of an
  existing insert, `find_phrase` for the words said there.
- **Check the edges frame by frame** with `grab_frame` at 1/fps steps before and after each stretch. An old insert often
  has an in / out transition (light leak, flash, dissolve) of a few frames that outlasts the given time. The new take
  must cover up to the first clean frame of the person, or the old graphic flashes through.
- Exact durations: a take lasts exactly its stretch at the project fps. A take rendered at 30 fps into a 29.97 project
  loses a frame at the end: hold its last frame 1-2 frames longer instead of fading out.

## 3. The brief for each stretch
`scene_brief {id, start, end}` gives the exact duration, the words with local times, the caption chunks in the project's
caption style, the brand kit and a palette from it (or, without a kit, from that stretch of footage) and the caption
band to keep clear. From it, write one line per
beat: "0-2.6 s: <what is said> -> <what is shown>". Each visual beat lands on its words (within 0.1 s).

## 4. Design
- Pick a template that fits (`list_scene_templates`) and fill its params with `build_scene`, or write a new scene
  (skill `scene-design`). One scene per stretch.
- **Captions:** if the video has burned-in captions, the take must carry the same captions for its stretch (same look,
  same position, the words actually said - fix the original editor's typos), or the viewer sees them vanish.
- **Never cover the message with decoration:** a recognisable product moment beats an abstract orb. Show the real flow
  (a chat that ends in a booking, a lead card that moves to the sales column, calls answered).
- **No stock people, no generic "AI" globes, no emojis, no invented prices or claims.** Real numbers only when the user
  gives them.
- Keep the caption band clear (graphics in the upper ~70 % of a 9:16 frame).

## 5. Review before rendering
Stills at the start, at every beat and at the end (skill `scene-design`, "Review"). Run the checklist. Fix and repeat.
Use the `visual-reviewer` agent for a fresh look when the take is important.

## 6. Render, place, verify
- Render the take (server render when available; otherwise the local renderer: H.264 High 4.0, yuv420p, BT.709, verified
  with ffprobe), then bring it into the project: `import_asset`, then `place_media {asset, start, end, layout: "full"}`
  (or the layout the user wants). Audio of the take: none - the person's voice and the existing sound stay.
- Edges: no fade-out over an old insert; a short fade-in (0.08 s) is fine.
- Verify in the project: `still` / `grab_frame` at each edge (1 frame before, at, 1 frame after) and in the middle of
  every take. Then `check_edit`.

## 7. Variants
When the user asks for more versions, **vary the design, not only the colours**: a different composition, a different
motion language and a palette taken from the video (for example the real location blurred as the background; the brand
colour as an editorial field; the warm materials of the place with depth). A recolour of the same layout is not a variant.
Never put a dark gradient band behind the captions; choose backgrounds where white captions read on their own.

## 8. Deliver
Only what the user asked for: usually the edited video (and, only if asked, the takes on their own). Clean up test
stills, temporary renders and rejected versions.

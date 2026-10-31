# Depth focus and photo moves

Use how near things are: a cinematic focus pull from the person to what is behind them (or back), a soft background
behind a talking head, and still photos that move like a camera in 3D instead of sliding flat.

## Intent
- "focus pull", "rack focus", "blur the background", "cinematic depth of field", "make the photo 3D", "parallax photo",
  "2.5D photo", "move the photo"

## Use when / avoid
- Focus: a reveal of something behind the person, a serious line, a cinematic hook. Avoid on screen recordings and on
  fast handheld shots.
- Photo move: photos with a clear near subject and a far background. Avoid on screenshots, charts and flat graphics
  (use ken-burns).

## Duration
Focus pull 0.6-1.2 s, hold as long as the line; photo move 3-5 s per photo.

## Beats
1. `get_object_guide {topic: "depth"}`; `depth_at {t}` at the moment: the person's depth, each object's, the layers.
2. Background soft: `depth-focus` with focus -1 (the person), range 0.15, amount 14-20 over the stretch.
3. Focus pull: `depth-focus` with keyframes on focus, e.g. [[0, 0.85, "inout"], [0.9, 0.2]] to land on the room
   behind the person as the reveal word is said; back the other way to return.
4. Photo: add the photo to the project (add_asset, or start_upload for a big file), `add_clip {fx: "photo-depth", src, move: "in", amount: 0.6}`.
5. `still` at the start and end of each clip.

## Layout
- Focus pulls keep the frame as it is; titles stay sharp (they are drawn after the blur).
- Photo moves fill the frame like a cutaway; captions keep their place.

## Motion
- Focus keyframes ease in-out; never two pulls within 3 s.
- Photo: one move per photo (in for a subject, left / right for a landscape), amount 0.4-0.8, zoom 1.08-1.15.

## Palette
- Unchanged; depth-focus does not grade.

## Typography
- A title on a soft background reads best in a heavy face with no box.

## Sound events
- A low swell or soft whoosh under a focus pull (riser ending on the landing frame); photo moves: a light air tone.

## Variations
1. Interview look: steady soft background (focus -1, range 0.2, amount 14) for a whole section.
2. Reveal: focus pull to the background on the word that names what is there, hold 1.5 s, pull back.
3. Photo story: three photos, each with a different move (in, left, out), 3.5 s each, a whoosh on each change.

## Common mistakes
- A shallow range with a high amount on a moving person: the edge of the person shimmers; keep amount <= 20.
- Focus on a depth with nothing in it (depth_at shows where things are).
- photo-depth on a screenshot: the flat picture warps instead of moving in depth.

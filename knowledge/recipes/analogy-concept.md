# Analogy concept

A hard idea explained through one everyday object. The concept sits on one side, the analogy on the other, mapping
lines join their matching parts, and at the end the analogy morphs into the concept so the viewer keeps the picture.

## Intent
- en: "explain it with an analogy", "make it simple", "it's like...", "concept in one minute", "explain for beginners"
- es: "explícalo con una analogía", "hazlo simple", "es como...", "el concepto en un minuto", "para principiantes"

## Use when / avoid
- Use in classes and educational reels when the speaker says "it's like..." (block 3 of skill `class-video`): an API
  is a waiter, a database is a filing cabinet, a cache is the fridge next to the stove.
- One analogy only, with 2-4 parts that really map (waiter: takes the order, goes to the kitchen, brings the dish).
- Avoid when the speaker does not use an analogy (do not invent one over their words); avoid mixed analogies; avoid
  an analogy that needs its own explanation.

## Duration
8-20 s; about 3-4 s per mapped part plus 2-3 s for the morph.

## Beats (14 s, three mapped parts)
- 0-1.5 s: the analogy object builds on the left, drawn in line (waiter, tray, kitchen door), on "it's like a...".
- 1.5-3.0 s: the concept builds on the right in the same line style (app, request, server), its title on the word.
- 3.0-9.5 s: three mappings, one per spoken pair: the analogy part lights, a dashed line draws across to its match,
  the match lights, a 2-3 word label sits on the line ("the order = the request").
- 9.5-12.0 s: the morph: analogy parts slide and reshape into their concept counterparts along the mapping lines, the
  lines retract, the left side empties.
- 12.0-14.0 s: the concept alone, now centred, with the three labels kept small; calm hold.

## Layout
### 9:16 (1080 x 1920)
- Top/bottom stack reads better than side by side at this width: analogy y 180-640, concept y 820-1280, mapping lines
  vertical between them; labels on the right of each line, x 600-900.
- Objects drawn at 320-420 px; parts 80-140 px; one row per mapped pair so lines never cross.
- Caption band free; after the morph the concept moves to y 500-1100.
### 16:9 (1920 x 1080)
- Analogy on the left (x 160-760), concept on the right (x 1160-1760), lines horizontal across the gap; labels on the
  lines. The presenter, if shown, in a corner inset.

## Motion
- Line art draws on: stroke draw 0.6-0.8 s `power2.inOut` per object, parts 0.1 s apart; fills fade in 0.3 s after.
- Mapping: source part pulses 1 -> 1.08 -> 1 (0.3 s), the dashed line draws 0.4 s `power2.out` from edge to edge, the
  target pulses on arrival; label rises 20 px, 0.3 s.
- Morph: each part travels its own mapping line (path sampled into 12 keyframes) while its shape interpolates between
  two outlines with the same point count, 1.6-2.0 s `power2.inOut`, staggered 0.15 s.
- Camera: 1.03 push during the mappings; recentre 0.6 s after the morph.

## Palette
- Light paper from the footage's lightest tone or a cream board; ink at 85 % for line art.
- Analogy side in a warm hue, concept side in the brand accent; mapping lines and labels in the ink; after the morph
  only the accent remains.

## Typography
- Titles 48-60 px sans weight 700; labels 28-32 px; the equals sign or arrow in the accent.
- Labels use the speaker's words for both sides of each pair.

## Sound events
`pop` per object part (first three), `tick` per mapping line, `whoosh` on the morph, `success` when the concept stands
alone.

## Variations
1. **Material table:** the analogy as real-looking cream objects on a wood table in 3D (tilted 10 deg), the concept
   as a printed card beside them; the morph is the card flipping to reveal the same parts.
2. **Zoom inside:** the analogy object fills the frame, the camera zooms into one part and finds the concept inside it
   (see `infinite-zoom-loop` for the scale curve), one part at a time.
3. **Chalkboard:** a dark slate field, chalk-like white strokes with a 2 px rough edge, the presenter's words
   written as labels; the morph is an erase and redraw.

## Common mistakes
- Two analogies in one take, or parts that do not really match.
- Line art in two different styles on the two sides; one style, one stroke width.
- The morph started before all pairs were said.
- Crossing mapping lines; order the parts so each pair sits on its own row.
- Text that repeats the narration sentence; labels only.

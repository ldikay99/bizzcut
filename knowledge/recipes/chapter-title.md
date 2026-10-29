# Chapter title

A section break in a long video or a class: the chapter number and a short title, with a small indicator of where the
viewer is ("2 of 5"). Every chapter uses the same card, so the structure becomes visible and the viewer knows how far
they have come.

## Intent
- en: "chapter titles", "section breaks", "divide the class into parts", "part one, part two", "topic card"
- es: "títulos de capítulo", "separadores", "dividir la clase en partes", "parte uno", "cortinilla de sección"

## Use when / avoid
- Use in videos over 3 minutes and in classes (skill `class-video`: one card at the start of each block after the
  hook), when the speaker announces a new part or the topic clearly changes.
- Titles are 2-5 words taken from the script or the speaker's own words ("Connect the calendar").
- Avoid in reels under 60 s (a chapter card there is a pause, not a guide); avoid more than 8 chapters; avoid a card on
  the hook block (the hook is its own scene).

## Duration
1.5-3 s per card; 2 s is the default. All cards in one video have the same duration and timing.

## Beats (2.2 s)
- 0-0.4 s: the cut enters with a `dip` to the chapter field, or a wipe of the field across the person (0.35 s).
- 0.3-0.8 s: the number lands: "02" rises through a clip line, 0.4 s.
- 0.6-1.1 s: the title rises below it, 0.45 s, stagger 0.04 s per word.
- 0.9-1.3 s: the progress indicator fills: 5 segments, the first 2 lit, the current one drawing in 0.3 s.
- 1.3-1.8 s: still hold.
- 1.8-2.2 s: exit: the card lifts 40 px and fades, 0.35 s `power2.in`, or the same `dip` out to the person.

## Layout
### 9:16 (1080 x 1920)
- Number at x 100, y 560-800 (left aligned), 200-260 px; title at y 860-1060, 72-96 px, up to 2 lines, max width
  820 px.
- Progress indicator at y 1180: 5 segments 120 x 8 px with 16 px gaps, from x 100; label "2 / 5" at 26 px beside it.
- Nothing in the caption band (the card replaces captions for its duration).
### 16:9 (1920 x 1080)
- Number on the left (x 160, 240-300 px), title beside it from x 560 on the same baseline, progress line along the
  bottom at y 900 across x 160-1760. Or keep the person in the right third and put the card in the left two thirds.

## Motion
- Number: clip-line rise 100 % of its height, 0.4 s `power3.out`; a 2 px hairline draws under it, 0.5 s
  `power2.inOut`.
- Title: words rise 40 px + fade, 0.45 s `power3.out`, stagger 0.04 s.
- Progress: past segments are already lit at frame 0 of the card; only the current one draws (scaleX 0 -> 1 from the
  left, 0.3 s `power2.out`).
- Camera: a 1.03 push across the card, the same on every chapter.
- Consistency check: stills of every card at the same local time must differ only in number, title and segments.

## Palette
- One chapter field for the whole video: the brand colour flat, or near-black tinted toward it. Number in the accent,
  title in white, unlit segments at 20 % white.
- Optional: each chapter keeps the field but shifts the accent along a 3-5 step ramp of the brand hue.

## Typography
- Number: an oversized thin serif or a condensed display, weight 200-300 (thin) or 800 (condensed), tabular figures,
  always two digits ("01").
- Title: the video's sans, weight 700, 72-96 px, tracking -1 %. Label "2 / 5" in tabular sans 26 px at 60 %.

## Sound events
`whoosh` or `swoosh_down` on the entrance, `tick` when the current segment lights. The same pair on every chapter.

## Variations
1. **Index page:** the whole chapter list stays visible as an index; the camera slides down to the current line,
   which grows to 1.4x while the others dim to 30 %.
2. **Material tabs:** cream folder tabs on a wooden set, tilted 10 deg in 3D; the current tab pulls up 60 px and
   its label is the title.
3. **Over the person:** no field; the person stays on screen blurred 20 px, the number and title sit on the empty side
   seen in `grab_frame`, the progress line runs along the top at y 160.

## Common mistakes
- A different design, length or sound on each chapter: the structure disappears.
- Titles that are full sentences; 2-5 words.
- A progress indicator that counts wrong or changes total mid-video. Count the chapters first.
- Starting the chapter card in the middle of a sentence; it goes in the pause before the new part.
- Captions running under the card at the same time.

# Icon explainer

A concept told with 3-5 drawn icons joined by arrows, in one flow from left to right or top to bottom. One icon set,
one stroke width, one idea per icon, each drawn on its spoken word. No faces, no photos: the drawing is the explanation.

## Intent
- en: "explain with icons", "simple diagram", "how it works with drawings", "flow chart", "explainer graphic"
- es: "explicar con íconos", "diagrama simple", "cómo funciona con dibujos", "diagrama de flujo", "gráfico explicativo"

## Use when / avoid
- Use when the speaker describes a flow or a cause and effect in 3-5 parts: "the client writes, the agent answers, the
  calendar books, you get a notification".
- Use for classes, services and processes that have no product screen to show.
- Avoid over 5 icons (split into two takes or use `feature-list`); avoid when a real product moment exists (show it
  instead); avoid figure icons with faces; a person, if needed, is a simple head-and-shoulders outline.
- Prefer `process-three-steps` when the parts are numbered steps the viewer must do.

## Duration
5-14 s; 1.2-2.5 s per icon.

## Beats (9 s, four icons)
- 0-0.3 s: the flow guide (a faint 1 px dotted rail) is already in frame.
- On word 1 (0.3 s): icon 1 draws (0.6 s), its label rises.
- 1.6-2.0 s: the arrow from icon 1 to icon 2 draws; icon 1 dims to 60 %.
- On word 2: icon 2 draws, label rises. Same rhythm for icons 3 and 4.
- On the last word: icon 4 fills with the accent, a ring closes around it.
- 7.5-9.0 s: all icons return to 100 %, the camera pulls back 1.06 -> 1.0 to show the whole flow; calm hold.

## Layout
### 9:16 (1080 x 1920)
- Top to bottom: icons centred on x 540 at y 260, 560, 860, 1160 (four) or y 260, 500, 740, 980, 1220 (five); icon
  box 160-200 px; labels to the right (x 680-940) or below each icon, 30-36 px.
- Or a zigzag: icons alternate x 300 / 780 to give arrows a diagonal and fit longer labels.
- Arrows 3 px with a 14 px open head, ending 24 px before the icon box; caption band free.
### 16:9 (1920 x 1080)
- Left to right: four icons at x 300, 740, 1180, 1620 on y 460, boxes 180 px; labels below at y 620, 30-34 px.

## Motion
- Icon draw: each path's stroke draws 0.5-0.7 s `power2.inOut`, inner details 0.1 s after the outline; optional fill
  at 15 % accent fades in 0.3 s after the stroke.
- Labels: rise 24 px + fade, 0.4 s `power3.out`, 0.2 s after the icon starts.
- Arrows: stroke draw 0.35 s `power2.out` from the source edge; the head pops at the end, `back.out(2)`, 0.2 s.
- Emphasis: the final icon scales 1 -> 1.1 -> 1.04, 0.5 s; a ring draws around it 0.6 s.
- Camera: tracks down (9:16) or across (16:9) to keep the current icon in the upper-middle; moves 0.2 s before each word.

## Palette
- Light: paper from the footage's lightest tone, ink at 85 % for strokes, accent for the final icon and the arrows.
- Field: near-black tinted toward the brand, white strokes, accent for the final icon.
- One accent; the icons themselves are monochrome.

## Typography
- Labels in the video's sans, weight 600, 30-36 px, 1-3 words, sentence case.
- An optional title at y 160 in 44-52 px only if the speaker names the concept.

## Sound events
`pop` per icon (first three, then thinned), `tick` on each arrow head, `success` on the final icon.

## Variations
1. **Editorial circle:** the icons on a large circle (radius 340 px), arrows as arcs between them, the result in the
   centre; the brand colour as a flat field with white hairline icons.
2. **Material cards:** each icon printed on a cream card that lands on a wooden set (tilted 8 deg, long shadow), the
   arrows as drawn pencil lines between cards.
3. **One icon, many states:** a single large icon that changes state per beat (an envelope closes, gets a stamp, flies,
   opens) instead of a row of icons; for linear stories about one object.

## Common mistakes
- Mixed icon sets or stroke widths (2 px here, 4 px there); one set at 2.5-3 px for 160-200 px icons.
- Faces or stock figures; outline people only when the flow needs one, without features.
- Arrows touching the icons or crossing labels.
- All icons appearing at once; each on its word.
- Labels that copy the whole sentence; 1-3 words.

# Keyword callouts

Short labels with thin leader lines appear beside a talking head on its key words, or point at a product the person
holds. One or two at a time, in the empty space of the frame, each on its word, each gone before the next idea.

## Intent
- en: "callouts", "labels next to me", "point at the product", "highlight key words on the side", "annotations"
- es: "etiquetas", "palabras clave al lado", "señala el producto", "anotaciones", "flechitas con texto"

## Use when / avoid
- Use when the speaker names parts, benefits or ingredients one by one, or holds a product and points at its parts.
- Use when the shot is steady (tripod, person still) so a label stays near what it names.
- Avoid tracking a moving subject: if the hand or product moves more than 30 px in the window, pin the label to the
  frame and drop the leader line, or use `split-screen`.
- Avoid when captions already show the same word big; a callout adds a word the captions do not stress.

## Duration
1.5-3 s per callout; a run of 3-5 callouts over 6-12 s. Max 2 on screen at once.

## Beats (8 s, four callouts)
- 0.0-0.2 s before word 1: the anchor dot pops at the point (the product's cap, the person's side).
- On word 1: the leader line draws from the dot to the label position (0.3 s); the label rises at the line's end.
- +1.8 s: callout 1 dims to 50 %; on word 2, callout 2 builds on the other side.
- On word 3: callout 1 leaves (0.3 s, line retracts into the dot); callout 3 builds.
- On word 4: callout 2 leaves, callout 4 builds; hold 1 s; all leave 0.3 s.

## Layout
### 9:16 (1080 x 1920)
- Read the empty space with `grab_frame` at each callout time: label boxes go where there is wall or background,
  inside y 180-1300 and x 72-940.
- Labels 28-40 px text, 1-3 words, padding 14 x 22 px, radius 12-16 px. Leader lines 2-3 px, 120-280 px long, with one
  bend at most (a 30-45 deg elbow).
- Anchor dots 14-18 px with a 2 px ring; on a product, on its edge, never on the label printed on it.
- Keep 60 px from the face outline; alternate sides so the eye moves.
### 16:9 (1920 x 1080)
- Labels in the empty two thirds beside the person, x 120-1800, stacked down a column with 40 px gaps.

## Motion
- Dot: scale 0 -> 1, `back.out(2)`, 0.25 s, 0.1-0.2 s before its word.
- Line: stroke draw from the dot outward, 0.3 s `power2.out`; elbows as two segments, the second starting when the
  first ends.
- Label: rise 20 px + fade, 0.3 s `power3.out`, starting 0.2 s into the line.
- Exit: label fades 0.2 s, line retracts into the dot 0.25 s `power2.in`, dot shrinks 0.15 s.
- Pinned to a still subject: positions measured from one `grab_frame` per callout; no per-frame tracking.

## Palette
- Labels as frosted chips (the footage behind blurred 12 px, white at 70 %, ink text) or solid white with ink text;
  dot and line in the brand accent.
- A keyword inside a label may take the accent; one accent word per label at most.

## Typography
- The video's caption or UI sans, weight 700, 28-40 px; numbers in tabular figures.
- Sentence case, no full stops; the words the speaker says (or the product's real part names).

## Sound events
`pop` per dot (thinned after the third), nothing for lines or exits.

## Variations
1. **Handwritten:** labels as hand-drawn strokes and a loose arrow, drawn on over 0.5 s, as if on glass in front of the
   person; ink white, 3 px.
2. **Spec sheet:** for a product in hand, thin technical lines with a small numbered circle at each part and a legend
   that builds in a column on the empty side.
3. **Magnifier:** one callout is a circular inset (220 px) that magnifies a detail of the product 2x from the same
   frame, with its label beside it.

## Common mistakes
- Labels over the face, the eyes or the caption band.
- Three or more callouts at once: the frame becomes a diagram and the person disappears.
- A label floating far from what it names after the subject moved; check every callout with `still`.
- Leader lines that start on the label text or end inside the product label; dot on the edge, line to the box edge.
- Words the speaker did not say or claims about the product the user did not give.

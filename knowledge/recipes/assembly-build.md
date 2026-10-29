# Assembly build

The parts of something go in one at a time, each with its label and quantity, until the finished thing appears. It
makes a product or a package feel made with care: you see what is inside before you see the result.

## Intent
- en: "what's inside", "ingredients", "how it's made", "what the package includes", "step by step build", "recipe"
- es: "qué tiene", "ingredientes", "cómo se hace", "qué incluye el paquete", "armado paso a paso", "la receta"

## Use when / avoid
- Use for food and drinks (ingredients into a bowl, a glass, a box), cosmetics (actives into a bottle), a treatment
  (the steps of a session), a service package (deliverables into a folder), a hardware kit (parts into a case).
- The user gives the real parts and quantities; the speaker names them or the take follows the order they say.
- Avoid invented ingredients, percentages or "secret formula" claims; avoid health or results claims beside the parts.
- Avoid when the parts are more than 7; group them ("4 spices") or use `feature-list.md`.

## Duration
1-1.5 s per part: 6-10 s for 4-6 parts plus a 1.5-2.5 s finish.

## Beats (8 s, five parts)
- 0-0.2 s: first frame: the empty container (bowl, bottle, box, folder) centred, with the product name above, so the
  cover reads.
- 0.2-0.8 s: the container settles; a faint guide ring or outline shows where the parts will go.
- 0.8-5.6 s: the parts drop in on their spoken words, about 1 s apart: each enters from above or the side, hangs at
  its label position for 0.25 s while its label and quantity pop beside it ("2 tazas de harina", "30 ml"), then falls
  into the container. The container reacts: a 0.96 squash, a ripple, a level that rises.
- 5.6-6.2 s: the labels gather into a short list at the side (or fade), the container shakes once or closes.
- 6.2-7.4 s: the finished thing replaces the container: a real photo of the product, or the drawn finished item, with
  a light sweep across it and its name.
- 7.4-8.0 s: hold on the finished thing.

## Layout
### 9:16 (1080 x 1920)
- Container centred at x 540, y 860, 420-520 px wide. Product name at y 220-300, 56-72 px.
- Parts enter from y 140-300 and hang at y 440-620 before falling; labels to the right of the hanging part (x 640-940)
  or left when it hangs on the right: name 32-36 px, quantity 28 px at 70 %.
- Finished product photo up to 700 x 800 px centred at y 760, ending above y 1260.
### 16:9 (1920 x 1080)
- Container at x 760, y 600; labels accumulate as a list on the right (x 1180-1700), one row per part, so the viewer
  keeps the full recipe visible at the end.

## Motion
- Part entry: y -300 -> hang position, 0.4 s `power3.out`, slight rotation -8 -> 0 deg; hang 0.25 s; fall into the
  container 0.3 s `power2.in`, scale 1 -> 0.7 as it goes in.
- Label pop: scale 0.8 -> 1 `back.out(1.8)` 0.3 s; it leaves with its part or moves to the list (0.4 s `power2.inOut`).
- Container reaction: scaleY 0.96 / scaleX 1.03 for 0.08 s, back with `back.out(2)`; for liquids, a level line rising
  in 0.3 s per part and a ripple ellipse scaling 0.6 -> 1.2 while fading.
- Finish: the container blurs 0 -> 12 px and fades while the finished product scales 0.9 -> 1 and sharpens, 0.6 s;
  light sweep 0.7 s across it.
- Camera: push 1.03 -> 1.07 across the take; a 0.3 s 1.04 bump on the finish.

## Palette
- Material look by default: a real surface of the place (counter, marble, wood, linen) taken from the footage; parts
  in their own colours (real photos cut out, or drawn in a flat style). Labels in ink on small cream tags.
- The finish gets the brand accent as a glow or an underline under the name.

## Typography
- Product name in the video's display face, weight 800. Labels: name in a sans 32-36 px weight 700, quantity in
  tabular figures 28 px. Units in the market's system (`g`, `ml`, `tazas`).

## Sound events
`pop` per label (thinned after the third), `card_land` as each part lands in the container (soft), `whoosh` on the
finish, `success` on the finished product when it is the payoff.

## Variations
1. **Reverse exploded view:** start from the finished product, which separates into its parts floating apart in 3D
   with labels on leader lines, then the parts come back together in 0.8 s for the final.
2. **Editorial flat lay:** a top-down view on the brand field; parts slide into a neat grid around the container like
   a flat-lay photo, each with a numbered caption, then the grid collapses into the product.
3. **Service package:** a folder or box for a non-physical package; each deliverable is a card that files into it
   ("1 diagnóstico", "4 sesiones", "1 informe"), the folder closes and its label prints.

## Common mistakes
- Parts or quantities the user did not give.
- All parts falling at the same rhythm, off the speaker's words.
- Labels that disappear before they can be read (they need 0.6 s at least).
- A finished thing that is not the real product; use the user's photo when it exists.
- Containers that do not react; without the squash or level rise the parts seem to vanish.

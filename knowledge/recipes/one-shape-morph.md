# One shape morph

One interface element, for example a pill button, becomes every state of the product in a single continuous take: it
grows into a card, shrinks into a toggle, stretches into a tab bar, turns into a success badge and finally returns to
the pill it started as. No cuts; the shape itself is the edit.

## Intent
- en: "one continuous shot", "everything morphs", "fluid UI animation", "no cuts", "smooth product animation", "loop"
- es: "todo en una sola toma", "que todo se transforme", "animación fluida de interfaz", "sin cortes", "en bucle"

## Use when / avoid
- Use for an app, a feature launch or a brand reel where the product has 8-12 small states that can each be said in
  2-4 words: "book", "pick a time", "pay", "done", "remind me".
- Use over music or a short voice-over with a steady rhythm; the beat grid is the pacing.
- Avoid when each state needs real explanation (use `app-demo-recreated`), or for a talking head support take whose
  words do not fall on a steady rhythm (the grid will fight the voice).

## Duration
5-8 s: 8-12 states on a 0.5 s grid, plus 0.5 s to return to the first state. Loops as a reel.

## Beats (6 s, 11 states on a 0.5 s grid)
- 0 s: the pill (360 x 112, radius 56) centred, label "Book now", cursor resting 80 px below-right.
- 0.5 s: click; the pill grows into a card (720 x 520, radius 40) with a week strip inside.
- 1.0 s: a day is tapped; the card narrows into a column of 3 time slots (480 x 640, radius 32).
- 1.5 s: a slot is chosen; it becomes a 2-tab bar (640 x 96, radius 48) "Card / Transfer".
- 2.0 s: the cursor drags the tab indicator from the left tab to the right one (the one drag of the take).
- 2.5 s: a pay button (520 x 120, radius 60); 3.0 s: a 0.4 s progress ring inside a 160 px circle.
- 3.5 s: a success badge (200 px circle, check); 4.0 s: a confirmation card (680 x 300) with the real date and time.
- 4.5 s: a reminder toggle (220 x 120, radius 60) switches on; 5.0 s: a notification chip (600 x 100, radius 50).
- 5.5-6 s: the chip shrinks and recolours back into the pill "Book now"; frame 6.0 equals frame 0.

## Layout
### 9:16 (1080 x 1920)
- The shape always centred at x 540, its centre between y 620 and 780; the largest state fits x 180-900, y 360-1040.
- One optional label per state above it at y 260 (36-44 px), the same words the voice says; caption band empty.
### 16:9 (1920 x 1080)
- Shape centred at x 960, y 500; labels on the left at x 160-640 when there is narration.

## Motion
- Container: width, height, radius and colour each ride a spring (damping ratio about 0.7, settle 0.35 s, overshoot
  4-6 %). Springs are a closed-form damped curve sampled into keyframes at 60 per second, never a physics callback.
- Content: leaves 0.05-0.1 s before the next morph (fade + blur 0 -> 12 px + scale 0.96 over 0.15 s) and enters 0.08 s
  after its container starts moving (blur 10 -> 0 px over 0.15 s). Content never morphs; only the container does.
- Camera: its own slower spring (settle 0.6 s, no overshoot) scales so each state fills about 62 % of the frame width;
  the camera lags the shape, which gives the move its weight.
- Tab indicator: its left edge and right edge ride separate springs (leading edge settle 0.25 s, trailing edge 0.4 s),
  so during the drag it stretches up to 1.6x and snaps back.
- Cursor: hops 0.35-0.45 s `power2.inOut`, click 0.08 s before the grid line, press scale 0.92 for 0.1 s.
- Loop: the last 0.5 s reverses into the exact first state (same size, colour, label, cursor position); check frame 0
  against the last frame (difference under 1 %).

## Palette
- One field colour for the whole take (brand dark or a pale neutral); the shape in the brand accent for actions, white
  for content cards, the success colour for done and paid. Colour moves with the container spring.

## Typography
- One UI sans, 28-40 px inside the shape (the shape is shown large); labels above 36-44 px weight 700.
- Times and dates in the market's format (`jue. 14 nov.`, `3:30 p. m.`).

## Sound events
`click` on each click (thinned after the third), `whoosh` once on the largest morph, `tick` on the drag snap, `pop`
for the badge, `success` on the confirmation. No sound on the return to the first state, or the loop seam is heard.

## Variations
1. **Glass field:** Field look; the shape in frosted glass at 8 % white over a slow drifting glow, the camera adds a
   2 deg roll on the drag.
2. **Paper cut-out:** Material look; the shape is a cream paper card with a 6 px edge and a long shadow, morphs fold
   and unfold (scaleY through 0.2 at the midpoint) instead of springing.
3. **Split grid:** Editorial look; the beat grid shown as thin white hairlines and 01-11 tracked numerals along the
   bottom, a hairline progress marker stepping each 0.5 s.

## Common mistakes
- Content morphing with its container (text stretches). Swap it under blur instead.
- Every property on the same spring: it moves like a slideshow. Container, camera and indicator edges each differ.
- States off the grid: one late state breaks the rhythm of all the others.
- A hard cut anywhere, or a last frame that does not equal the first.
- Too much bounce (overshoot over 8 %): it reads as a toy, not a product.

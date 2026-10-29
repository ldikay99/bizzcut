# With vs without

The same job raced twice on one screen: the slow way on top, the product's way below. Both start at the same moment;
the gap between them is the argument.

## Intent
- en: "with vs without", "with AI vs without AI", "the old way vs the new way", "race", "who finishes first", "show the time it saves"
- es: "con vs sin", "con IA vs sin IA", "antes lo hacías así", "carrera", "quién termina primero", "muestra cuánto tiempo ahorra"

## Use when / avoid
- Use when the product saves time, steps or effort on a task the audience already does, and the task can be listed as
  4-6 concrete items (emails, a proposal, a sales report).
- Use when the speaker says a contrast: "same work, same day", "while you are still...", "in minutes".
- Avoid when there is no real saving to show, when the user cannot confirm the times, or when the "without" side would
  mock a competitor by name.

## Duration
15-30 s as a standalone reel; 6-12 s as a support take (compress the race, keep the result).

## Beats (24 s standalone)
- 0-2.5 s: setup on black, two short lines: the shared condition ("same work, same day") then the question in the
  accent serif ("who finishes first?").
- 2.5-3.2 s: the frame splits; both task lists rise in, identical, all items "pending"; both clocks read the same start.
- 3.2-12 s: the race. Bottom side ticks items in 1-2 s each (`tick` per item, "2 min" chip); top side crawls: one item
  fills a red progress bar, its clock jumps hours, a coffee counter climbs (x1, x2, x3).
- 12-14 s: bottom hits 6/6 and a pill lands: "+3 h 32 min free" (real number from the user or computed from the times
  they gave). Top is still on item 3.
- 14-17 s: the top clock keeps running; its panel darkens to 60 % and slides out.
- 17-20 s: result card: the slow total struck through, the fast total huge, one line "same result".
- 20-24 s: what to do with the free time (3-4 chips with drawn icons), then the call to action card; last 1 s calm.

## Layout
### 9:16 (1080 x 1920)
- Top panel y 0-880 (the slow way, light neutral paper), bottom panel y 900-1920 (the product, brand field). A 6-8 px
  accent seam at y 890 with a round "VS" badge, 96 px, centred.
- Each panel: a tag pill ("WITHOUT" / "WITH"), a monospace clock 96-110 px, "n/6 tasks" 24 px, six rows 64 px high,
  24 px text, status chip on the right.
- When the video has captions, the bottom panel ends its list by y 1300 and the result chip sits above the caption band.
### 16:9 (1920 x 1080)
- Side by side: left half slow, right half fast, the seam vertical at x 960. Rows 56 px, clocks 88 px.

## Motion
- Rows enter staggered 0.06 s, rise 24 px, 0.35 s `power3.out`.
- Fast side: each tick is a 0.18 s stroke draw of the check, the row tints to success at 12 % and its chip pops
  `back.out(2)`.
- Slow side: progress bars fill linearly over 1.5-2.5 s per item, clock digits change by sets (no tween on numbers),
  jumps of 30-90 min every 0.4 s so the time visibly runs away.
- Sparks on the fast side when it finishes: 10-16 short strokes, pseudo-random angles, 0.5 s, then gone.
- Camera: no push during the race (the eye compares two panels); a 1.04 push only on the result card.

## Palette
- Slow side: a neutral paper from the footage's lightest wall, ink at 85 %, a warning red for running time.
- Fast side: the brand colour as a deep field (indigo, navy, plum), a lime or mint success colour with 7:1 contrast.
- The VS seam uses the success colour so the eye already links it to the product.

## Typography
- Clocks in a monospace or tabular-figure grotesque, 96-110 px, weight 700. Rows in a clean sans 24-26 px.
- Setup lines: sans 72-84 px weight 800; the question in an italic serif 64-72 px in the accent.
- Result number 180-240 px, tight tracking (-2 %).

## Sound events
`whoosh` at the split, `tick` per fast item (thinned after the third), `pop` for each "2 min" chip, `notify` for the
coffee counter (twice at most), `success` when the fast side finishes, `impact` on the result number, `click` on the CTA.

## Variations
1. **Race on paper:** both lists on one sheet of paper, two drawn pen strokes ticking items; a ruler along the edge
   shows elapsed time.
2. **Two phones:** two phones side by side, one with a growing pile of unread chats, one with each chat answered.
3. **Clock tower:** a single big clock in the middle, the slow side's hours spinning, the fast side's minute hand barely
   moving; tasks orbit the clock and drop into a "done" tray.

## Common mistakes
- Invented times or savings. Use the user's numbers or compute them from what they say, and show the units.
- Both sides moving at the same visual speed: the slow side must look stuck, the fast side must look effortless.
- Clocks tweened as numbers (interpolated digits look broken). Set each value.
- The result chip placed in the caption band.
- Shaming the viewer ("you are slow"). The slow side is the task, not the person.

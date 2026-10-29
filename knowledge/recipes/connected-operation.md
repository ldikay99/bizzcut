# Connected operation

The business shown as one connected system: the tools it runs on (agenda, CRM, payments, messages, invoices) sit as
cards on a grid, lines draw between them from edge to edge, pulses of data travel along the lines into a hub, and the
whole thing resolves into a single outcome card.

## Intent
- en: "everything connected", "automation", "integrations", "the whole operation in one system", "it all talks"
- es: "todo conectado", "automatización", "integraciones", "toda la operación en un sistema", "todo se habla"

## Use when / avoid
- Use when the product links tools or automates a process across them, and the speaker lists the parts or says
  "connected", "integrated", "automatic", "one system".
- Use the tools the business really uses (5-7), named by role ("Agenda", "Payments") or by channel when it is a
  channel the audience knows; drawn icons only.
- Avoid when the product does one thing (show that thing instead), or with more than 7 cards (it becomes a diagram
  nobody reads at phone size; group them).

## Duration
6-12 s as a support take; up to 15 s standalone.

## Beats (9 s)
- 0-0.5 s: the hub already in the centre (the business's mark or the product's name on a round card).
- 0.5-2.2 s: the tool cards pop in around it as the speaker names them, 0.15-0.3 s apart (on each word when listed).
- 2.2-3.4 s: the lines draw from each card's edge to the hub's edge, 0.5 s each, staggered 0.1 s.
- 3.4-6.0 s: the flow: pulses (12 px dots with a 24 px glow) travel the lines into the hub, 0.7 s per trip, two rounds;
  each arrival makes the hub pulse 1.06; one or two tool cards show a small state change (a "paid" chip, a "sent" tick).
- 6.0-6.6 s: on the result word: the lines brighten together, the cards dim to 50 % and pull back 0.94.
- 6.6-9 s: the outcome card rises from the hub: one real result ("Order paid, invoiced and confirmed"); calm.

## Layout
### 9:16 (1080 x 1920)
- Hub 220 px circle at x 540, y 720. Six cards 260 x 150, radius 28, on a 2 x 3 frame around it: left column x 96,
  right column x 680, rows at y 220, 640, 1060; or 5 cards on an arc of radius 400 above and beside the hub.
- Lines as gentle curves (one control point toward the hub), 2-3 px, ending 8 px outside each edge.
- Outcome card 840 x 260 at y 1000. Caption band free.
### 16:9 (1920 x 1080)
- Hub at x 960, y 470; cards on a ring of radius 380 x 300 (an ellipse), at most 7; outcome card under the hub.

## Motion
- Cards: `back.out(1.7)` from scale 0.8 and y +30, 0.45 s; a slow idle float of 4 px with pseudo-random phases.
- Lines: path drawn with a stroke-dash, 0.5 s `power2.out`, from the card to the hub; endpoints computed from the
  measured card rectangles (`getBoundingClientRect()`), never from their centres.
- Pulses: the path sampled into 16 keyframes with an ease-in toward the hub (`(k/15)^1.5`); opacity 0 -> 1 in the first
  2 keyframes and 1 -> 0 on arrival.
- Hub: scale 1 -> 1.06 -> 1, 0.25 s, on each arrival (max 3 per second).
- Camera: 1.03 push across the take, a 1.06 push to the outcome card.

## Palette
- Field look: deep base from the footage, cards in glass at 6 % white with a 1 px rim at 12 %, lines at 30 % white,
  pulses in the accent, the outcome edge in the success colour.
- Each tool card keeps one muted hue on its icon tile only, so the grid does not turn into a rainbow.

## Typography
- Card titles: UI sans 28-32 px weight 700, a 22-24 px status line under it; the hub name 30-34 px; outcome 40-48 px.

## Sound events
`pop` per card (first three, then thinned), `whoosh` as the lines draw (once), `tick` per pulse arrival (thinned),
`card_land` for the outcome, `success` on its last word.

## Variations
1. **Pipeline left to right:** Editorial look; the tools in one row on the brand field, white hairlines connecting them
   in order, a single pulse travelling left to right and ticking each step, the outcome at the far right.
2. **Physical board:** Material look; cream cards pinned on a cork board, red string between pins (edge to edge), a
   paper order slip travelling along the string.
3. **Inside the place:** Place look; the real shop or office blurred 24 px, frosted cards floating near where each job
   happens (the counter, the desk, the till), lines linking them across the space to a phone in the centre.

## Common mistakes
- Lines from centre to centre that cross the icons. Measure the edges.
- More than 7 tools, or tools the business does not use.
- Pulses moving at constant speed in a loop with no destination: they must arrive somewhere and change something.
- Ending on the network: the payoff is the outcome card.
- A generic glowing globe or brain as the hub. The hub is the business or the product.

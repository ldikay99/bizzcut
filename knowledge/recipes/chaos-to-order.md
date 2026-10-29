# Chaos to order

Twenty to forty items (notes, files, messages, receipts) float scattered and slowly drifting, at odd angles. On the
turning word they fly into a clean grid sorted by category, labels appear, and the take ends on one card that names
the system.

## Intent
- en: "from chaos to order", "organise everything", "get organised", "all in one place", "from mess to system"
- es: "del caos al orden", "organizar todo", "ponerse en orden", "todo en un solo lugar", "de desorden a sistema"

## Use when / avoid
- Use when the speaker describes a mess the product or method fixes (orders on paper, chats everywhere, scattered
  files) and then the turn ("with X, everything is in its place").
- Use items that belong to the business: real kinds of documents, message types, product categories.
- Avoid when the product does not actually organise anything; avoid unreadable item text that pretends to be real
  data; avoid flashy chaos (no shaking, no spinning) that would look like an error.

## Duration
5-10 s as a support take; at least 1.5 s of chaos and 2 s of order.

## Beats (8 s support take, 30 items, 3 categories)
- 0-2.2 s: chaos: items already scattered on frame 0, each drifting slowly on its own sine path; 2-3 items briefly
  overlap others; the speaker describes the mess.
- 2.0 s: preparation: drift slows; a 1.02 camera pull-back.
- On the turning word (about 2.3 s): items fly to their grid slots, staggered 0.03 s by category then index, 0.7 s
  each, rotations straightening to 0.
- 3.4-4.2 s: category labels rise above each group (3 groups of 10, the speaker's category words or the business's own).
- 4.2-5.6 s: the groups compact (gaps shrink 30 %) and slide up.
- On the payoff word (about 5.8 s): a "one system" card rises below the grid with the product name or the speaker's
  phrase; `success`.
- 6.6-8 s: calm hold.

## Layout
### 9:16 (1080 x 1920)
- Chaos area x 72-940, y 140-1300: items 120-180 px wide (small cards, document icons, message chips), rotation
  -25 to +25 deg.
- Grid: three blocks of 10 at x 120-324, 420-624, 720-924 (5 rows x 2 tiles each, 96 px tiles, 12 px gaps), y 360-888;
  labels 30 px caps at y 300.
- Final card x 140-940, y 1060-1260, 36 px radius, 44-52 px text.
### 16:9 (1920 x 1080)
- Chaos across x 120-1800; grid as three blocks of 10 (2 rows x 5 tiles, 88 px tiles, 12 px gaps) at x 148-636,
  716-1204 and 1284-1772, y 380-568, labels at y 330; card at y 720-840.

## Motion
- Deterministic scatter: for item i, x0 = cx + rx * sin(i * 1.7 + 0.4), y0 = cy + ry * sin(i * 2.3 + 1.1), rotation
  r0 = 25 * sin(i * 3.1); cx, cy the area centre, rx, ry 90 % of its half width and height. Spread is good enough
  with these primes; check a still and nudge one constant if two items stack fully.
- Drift: x = x0 + 14 * sin(t * 0.6 + i), y = y0 + 10 * sin(t * 0.5 + i * 1.3), rotation r0 + 3 * sin(t * 0.4 + i);
  sampled as keyframes every 0.25 s (no callbacks).
- Sort: each item tweens from its drift position at the turn time to its slot, 0.7 s `power3.inOut`, stagger 0.03 s in
  category order; rotation to 0 with `back.out(1.4)` so it settles with a small overshoot.
- Slot order: category first, then index within category, so each group fills left to right, top to bottom.
- Labels: rise 30 px + fade 0.4 s, staggered 0.12 s. Final card: rise 50 px + fade 0.5 s `power3.out`.

## Palette
- Chaos: items in 3 tints of the base and ink at 70 %, slightly desaturated; one warning tone on 3-4 items.
- Order: each category gets a clean tag colour (accent, success, a neutral); saturation rises 20 % on the sort.

## Typography
- Item text 24 px minimum or none (icons only); category labels 30 px tracked caps; final card sans 44-52 px weight 800.

## Sound events
`riser` 0.7 s before the turn, `whoosh` on the sort, `card_land` as the groups compact, `success` on the final card.
No sound for individual items.

## Variations
1. **Desk sweep:** a Material look: paper receipts and notes on a real desk texture, scattered with long shadows; on the
   turn they slide into three trays, each tray's label card flipping up.
2. **Inbox stream:** chaos as message chips from several channels raining in at different speeds; on the turn they
   snap into three columns (new, answered, booked) and counters above each set to the real number.
3. **Editorial tiles:** 36 thin outlined squares on a flat brand field, rotated and scattered; they align into a 6 x 6
   grid and the grid becomes a single filled block that reads as the product's mark.

## Common mistakes
- `Math.random` for positions: every render is different and frames tear. Use the fixed sine formulas.
- Everything flying at once with no stagger: it reads as a glitch, not as sorting.
- Fake readable data on the items (real-looking names, amounts, phone numbers from another market).
- The grid sorted by nothing: categories must be visible (colour and label), or the "order" is just a layout.
- Chaos that is too fast; the drift is 10-14 px, a calm mess, so the sort feels like a relief.

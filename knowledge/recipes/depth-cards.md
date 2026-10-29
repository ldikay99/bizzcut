# Depth cards

Three to five cards float at different depths in one 3D space. The camera dollies slowly through them, the front card
is sharp and the ones behind are soft, and focus pulls from card to card on the speaker's words. Flat information gets
a sense of place and order.

## Intent
- en: "3D cards", "floating cards", "depth", "parallax", "cinematic cards", "cards in space"
- es: "tarjetas en 3D", "tarjetas flotando", "profundidad", "paralaje", "tarjetas cinematográficas"

## Use when / avoid
- Use for 3-5 related items the speaker names in order (services, features, steps, screens of an app), when a flat
  list would feel static; good as the second half of a hook or as a services overview.
- Each card carries one item: a title of 1-4 words, an icon or a real screenshot or photo of the user's.
- Avoid when the items must be compared side by side (use `comparison-table`); avoid more than 5 cards (the back ones
  become noise); avoid text-heavy cards (blur makes them unreadable until focused, so keep the text short).

## Duration
6-14 s; about 2-3 s of focus per card.

## Beats (10 s, four cards)
- 0-0.4 s: all four cards in frame from frame 0, card 1 sharp at the front, cards 2-4 behind, blurred.
- 0.4-2.6 s: card 1 holds focus; its title rises on its word; the camera dollies forward 80 px in z.
- 2.6-3.0 s (0.3 s before word 2): focus pull: card 1 blurs 0 -> 10 px and drifts aside, card 2 sharpens 12 -> 0 px.
- On word 2: card 2's title rises; same pattern for cards 3 and 4.
- 8.4-10.0 s: the camera pulls back to show all cards, all at 4 px blur except the one the speaker ends on; calm hold.

## Layout
### 9:16 (1080 x 1920)
- Stage centred at x 540, y 720; perspective 1400-2000 px (1600 default), origin at the stage centre.
- Cards 620-760 px wide, 400-520 px tall, radius 28 px, at z 0, -400, -800, -1200; offset in x by +-120-200 px
  alternating, in y by 80-140 px stepping upward, so each card shows its top edge behind the previous one.
- Rotate each card 6-12 deg in Y toward the centre; nothing below y 1300 (caption band free).
### 16:9 (1920 x 1080)
- Cards stepping from the lower left (front) to the upper right (back), x 360-1500, z 0 to -1400; the person, if
  present, in the right third and the stack in the left two thirds.

## Motion
- Dolly: the camera z travels 0 -> 1200 over the whole take, linear with a 0.6 s ease at each end, so the speed
  between cards is constant.
- Parallax: three layers move at 0.3 (background field and far cards), 0.6 (middle cards) and 1.0 (front card and
  labels) of the camera move; the camera also drifts 30-60 px in x across the take.
- Focus: the focused card at 0 px blur, others 8-14 px by distance; each pull 0.4-0.5 s `power2.inOut`, starting
  0.2-0.3 s before the word.
- Titles: rise 30 px + fade, 0.4 s `power3.out`, only on the focused card.
- Card idle: a 4-6 s float of +-6 px in y with phases `i * 1.3`; no rotation drift over 2 deg.

## Palette
- Field: near-black tinted from the footage (navy, plum, forest), a soft glow behind the focused card at 20 %.
- Cards: glass at 6-8 % white with a 1 px 14 % white edge, or flat white cards with ink text for the light look.
- Accent only on the focused card's title or icon.

## Typography
- Card titles in the video's sans, 48-64 px, weight 800; a small tracked caps label above (24-26 px, 60 %).
- Number badges (01-05) in tabular figures, 28 px.

## Sound events
`whoosh` on the first dolly move, `swoosh_up` (soft) on each focus pull after the first (thinned), `card_land` when the
final card settles, `success` only if the last card is the payoff.

## Variations
1. **Place set:** the real location blurred 24 px as the far layer, frosted cards floating in it with the business's
   photos; the camera dollies as if walking into the place.
2. **Editorial stack:** the brand colour flat, white cards stacked straight on top of each other with 24 px y offsets
   (no rotation), each one flying off to the upper right to reveal the next.
3. **Material desk:** cream paper cards on a wooden surface seen from 50 deg above, depth by distance on the desk; the
   camera tilts and the focus slides along the desk from card to card.

## Common mistakes
- Perspective under 1000 px (cards look distorted) or over 2500 px (no depth).
- All cards sharp: the depth disappears; or all blurred: nothing to read.
- Focus pulls landing on the word instead of 0.2-0.3 s before it.
- Back cards higher than y 140 or front cards in the caption band.
- Blur on many large layers at once without checking a still; check render time and banding in the stills.

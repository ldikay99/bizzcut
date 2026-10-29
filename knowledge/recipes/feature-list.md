# Feature list

Four to six features build up one by one as a stack of cards or rows, each with one drawn icon and one short line.
The newest item is bright, the ones before it dim, so the eye always knows which feature is being said.

## Intent
- en: "list the features", "what it includes", "everything it does", "the benefits", "show the features one by one"
- es: "lista de funciones", "qué incluye", "todo lo que hace", "los beneficios", "muestra las funciones una por una"

## Use when / avoid
- Use when the speaker names 4-6 things the product does or includes, each in a few words, within 5-15 s.
- Use for services, plans, app features, what a course covers.
- Avoid for a sequence (use `process-three-steps.md`), for items with a done / not done state (use `checklist.md`),
  for more than 6 items (split into two takes or pick the six the speaker stresses), and for items the product does
  not really have.

## Duration
5-14 s as a support take; about 1.2-2 s per item, never under 0.9 s.

## Beats (9 s support take, 5 features)
- 0-0.5 s: a small header rises at the top: the product name or what the speaker calls the list ("what you get").
- On each feature word (about 0.8, 2.4, 4.0, 5.6, 7.0 s): its card rises into the next slot; icon pops 0.1 s later;
  the previous card dims to 50 % and shrinks to 0.96.
- 7.0-8.2 s: after the last item, all cards come back to 100 % together (one 0.4 s fade), a thin accent bracket draws
  along their left edge: the full set reads as one offer.
- 8.2-9 s: calm hold.

## Layout
### 9:16 (1080 x 1920)
- Header at y 180-250, 30 px tracked caps. Rows x 100-940, 150 px tall, 24 px gaps, from y 300 down to at most y 1290
  (six rows fit: 6 x 150 + 5 x 24 = 1020 px, so start at y 280 and reduce to 140 px rows if needed).
- Each row: icon tile 96 px at the left, line 36-42 px weight 700 to the right, 28 px radius card.
- Grid version (4 items): 2 x 2 cards 400 x 400 at x 100 and x 540, y 380 and y 820; icon 120 px, line 34 px.
### 16:9 (1920 x 1080)
- Talking head on the left third; rows x 760-1760, 110 px tall; or a 3 x 2 grid of 320 x 300 cards on x 700-1780.

## Motion
- Row entrance: rise 50 px + fade 0.45 s `power3.out`, starting 0.1 s before its word.
- Icon: scale 0.6 -> 1 `back.out(1.8)` 0.35 s, then a stroke draw of its inner detail 0.3 s.
- Dim of earlier rows: opacity 1 -> 0.5 and scale 0.96 in 0.3 s `power2.out`, starting with the new row.
- Grid fill: each card from scale 0.9 and 8 px blur to sharp, 0.4 s; the grid fills reading order.
- Camera: a slow drift up 1.02 -> 1.05 over the take; for six rows the stack scrolls up 120 px by sets, never inside
  a beat.

## Palette
- Field look by default: dark tinted base, cards at 6 % white, the accent on icon tiles only.
- The active card gets a 2 px accent border; dimmed cards keep no border.

## Typography
- Feature lines in sans 36-42 px weight 700, 2-5 words, the speaker's wording; header 28-30 px tracked caps at 70 %.
- No body text inside cards; if the speaker explains a feature, the explanation stays in the captions.

## Sound events
`card_land` per row (light, thinned after the third), `pop` for the first two icons, `swoosh_up` if the stack scrolls,
`success` only if the list ends on a payoff line.

## Variations
1. **Editorial grid:** the brand colour flat, a 3 x 2 grid drawn with white 1.5 px hairlines first, then each cell fills
   with a big thin serif numeral and a tracked caps label; the active cell inverts to white.
2. **Material deck:** physical cream cards dealt onto a stone surface, each tilted -6 to +6 deg (fixed per card) and
   landing on top of the last with a long shadow; the previous card stays visible as an edge.
3. **Place carousel:** the business's own space blurred 24 px, one frosted card centred at a time; the previous card
   slides left and shrinks to 0.8 at 40 %, forming a trail of the features already said.

## Common mistakes
- More than 6 items, or lines with full sentences: nobody reads them on a phone.
- All rows at full brightness: the viewer cannot tell which one is being said.
- Generic icons that could mean anything (a star, a lightning bolt) for every row; each icon should depict its feature.
- Features the product does not have, or the speaker did not say.
- The last rows sliding into the caption band; plan the slot height before the first row.

# Rating proof

A real rating builds into a trust card: the stars fill to the exact value, the review count rolls up, two or three
short real review snippets slide in, and a source label says where the numbers come from.

## Intent
- en: "show our rating", "our reviews", "4.9 stars", "rated by clients", "trust", "what people say online"
- es: "muestra la calificación", "nuestras reseñas", "4,9 estrellas", "calificado por clientes", "confianza",
  "lo que dice la gente"

## Use when / avoid
- Use when the user gives a real rating, the number of reviews and where they are published (a map listing, a
  marketplace, a booking site), ideally with a screenshot or a link they checked.
- Use when the speaker says the rating or "hundreds of reviews"; the numbers on screen must be the real ones.
- Avoid when the rating is rounded up, old, or from a source the user cannot name; avoid inventing snippets or
  reviewer names. For a single quote with a person, use `testimonial-card.md`.

## Duration
4-8 s as a support take; the rating needs 1.5 s alone before the snippets come.

## Beats (6 s support take)
- 0-0.4 s: the card rises with the source label at the top ("Reviews on <source the user names>").
- 0.4-1.4 s: on the rating word: the number lands (for example 4.9, or `4,9` in Spanish markets); five star outlines
  appear and fill left to right to the exact value (the fifth star 90 % for 4.9).
- 1.0-2.0 s: the review count rolls from 0 to the real value in 0.8 s ("from <N> reviews", N from the source).
- On the next words (about 2.4, 3.4, 4.2 s): 2-3 snippets of 3-10 words slide in under the rating as small cards,
  each with a first name and initial or "verified client" only if the source shows it.
- 4.8-6 s: calm hold; the snippets stop moving; the source label stays.

## Layout
### 9:16 (1080 x 1920)
- Card x 90-940, y 240-1260, 40 px radius. Source label 26 px tracked caps at y 300.
- Rating number 200-240 px at y 380-620, left aligned at x 150; stars 72 px each with 12 px gaps at y 660; count
  32 px at y 760.
- Snippet cards x 150-880, 120 px tall, 20 px gaps from y 840; snippet text 30-34 px, name 24 px at 65 %.
### 16:9 (1920 x 1080)
- Rating block on the left (x 160-760): number 260 px, stars, count; snippets stacked on the right (x 860-1760).

## Motion
- Rating number: scale 1.3 -> 1 `power3.out` 0.35 s on its word, or a counter in steps of 0.1 (`4.0 ... 4.9`), set
  values only.
- Stars: each star is an outline plus a fill clipped by width; fill width tweens 0.15 s per star, staggered 0.08 s;
  the partial star stops at its exact fraction.
- Count: 20-26 set steps with ease-out timing, tabular figures, the market's thousands separator.
- Snippets: x 60 -> 0 + fade 0.4 s `power3.out`; each previous snippet dims to 70 %.
- Camera: 1.02 -> 1.05 push over the take.

## Palette
- Card in white or 7 % glass on the base from the footage; stars in a warm gold that passes 3:1 against the card;
  empty star parts at 20 % ink.
- The rating number in ink or white, not gold (gold digits lose contrast); snippets on a 4 % ink tint.

## Typography
- Rating number in a heavy grotesque with tabular figures; decimal separator in the market's format.
- Snippet text in a serif italic 30-34 px (they are quotes); source and count in sans weight 600.

## Sound events
`tick` every 4-5 count steps (thinned), `pop` when the stars finish, `card_land` per snippet (first two), `success`
only if the rating is the payoff of the video.

## Variations
1. **Ring gauge:** the rating as a ring that closes to 4.9/5 of a circle around the number in 1.1 s `power2.inOut`,
   the count below, snippets orbiting slowly and stopping on their words.
2. **Material plaque:** the rating engraved on a brass or wood plaque in 3D tilt with a light sweep across it;
   snippets as paper tags hung below with fixed small swings.
3. **Review stream:** a vertical column of real snippets scrolls upward slowly behind a frosted panel holding the
   rating; on the rating word the stream blurs 12 px and the number lands in front.

## Common mistakes
- A rating rounded up (4.7 shown as 5 full stars) or a partial star filled to whole.
- Invented snippets, names or counts; no source label.
- A pixel copy of a review platform's star icon, colours or layout.
- The count tweened through decimals; set whole values.
- The wrong decimal separator for the market (`4.9` in a Spanish-language video that writes `4,9`).

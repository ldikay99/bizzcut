# Testimonial card

One real client quote, 12-25 words, set as a card with big quote marks, the client's name and context, and one phrase
highlighted. Its strength is that it is true: real words, a real person, a real photo or none at all.

## Intent
- en: "testimonial", "client review", "what my clients say", "social proof", "a happy customer", "put the quote"
- es: "testimonio", "reseña de un cliente", "lo que dicen mis clientes", "prueba social", "cliente feliz",
  "pon la frase"

## Use when / avoid
- Use when the user gives a real quote (a message, a review, a recorded sentence) with the client's name or initials,
  and the client agreed to be shown.
- Use 1-3 testimonials per video, each 4-7 s; chain them with the same look.
- Avoid inventing, polishing or merging quotes; avoid stock faces or generated portraits; avoid stars unless the
  quote comes with a real rating. For health, results or money, keep the quote as said and add no promise around it.
  For a numeric rating with review counts use `rating-proof.md`.

## Duration
4-7 s per card; reading time is about 0.25 s per word plus 1.5 s, so a 20-word quote needs 6.5 s.

## Beats (6 s card, 18-word quote)
- 0-0.4 s: the opening quote mark draws in large at the top left of the card area.
- 0.3-0.8 s: the card rises under it.
- 0.8-2.6 s: the quote appears line by line (3-4 lines, 0.25 s apart), or word by word on the speaker's voice if the
  speaker reads it.
- 2.8 s: one phrase of 2-5 words gets a highlighter sweep (the phrase the user or the speaker stresses).
- 3.3 s: the attribution rises: photo or monogram, name, role or city; a rating row only if real.
- 4.0-6 s: hold to read; a 1.03 push; the closing quote mark settles at the end of the text.

## Layout
### 9:16 (1080 x 1920)
- Quote mark 220 px tall at x 100, y 200, in the accent at 80 %.
- Card x 90-940, y 360-1240, 40 px radius, 72 px padding; quote text 46-54 px, line height 1.25, left aligned, 4-6
  lines.
- Attribution at the card bottom (y 1080-1190): a 104 px circle (real photo, or monogram of initials 40 px), name
  32 px weight 700, role or city 26 px at 70 %.
### 16:9 (1920 x 1080)
- Card x 180-1300, y 140-860 with text 44 px; the photo or monogram large on the right (x 1420-1740) when supplied.

## Motion
- Quote mark: stroke or scale 0.6 -> 1 with 12 px blur to sharp, 0.5 s `power3.out`.
- Card: rise 50 px + fade 0.5 s `power3.out`.
- Lines: each line rises 24 px through a clip line, 0.4 s `power3.out`, 0.25 s apart.
- Highlight: an accent band at 35 % grows behind the phrase, 0.35 s `power2.out`.
- Attribution: photo or monogram scales 0.85 -> 1 `back.out(1.6)` 0.4 s; name and role rise staggered 0.08 s.
- Stars (only with a real rating): each fills left to right in 0.12 s, staggered 0.08 s.

## Palette
- Editorial or Material: a warm paper or the brand field; the card in white with ink at 90 %; the accent for quote
  marks and highlighter; the monogram on a 20 % tint of the accent.
- A real photo keeps its colour; place it on a 6 px white ring so it does not fight the card.

## Typography
- Quote in a serif 46-54 px regular or italic (it reads as speech); highlighted phrase in the same face, weight 600.
- Name in sans 32 px weight 700; context in sans 26 px weight 500; curly quote marks in the serif, never straight.

## Sound events
`card_land` when the card settles, `paper` for a second card in a chain, `pop` for the monogram or photo. No
`success`: the quote is the payoff, and a chime under it sounds staged.

## Variations
1. **Material letter:** the quote printed on a cream card resting on the business's real surface (wood, linen), tilted
   10 deg in 3D with a long shadow; the camera drifts across the text as if reading.
2. **Message screenshot rebuilt:** the quote as the chat bubble it came in, rebuilt in a neutral chat layout in the
   brand's style, name reduced to first name, the date in the market's format; the bubble enlarges into the card.
3. **Wall of three:** three short real quotes as small cards on a grid; each one enlarges to the centre in turn while
   the others dim to 40 %, then they return to the grid.

## Common mistakes
- Invented, edited or "cleaned" quotes, or a name the client did not agree to show.
- Stock faces or generated portraits instead of a real photo or a monogram.
- Five stars drawn without a real rating behind them.
- Quotes longer than 25 words: cut to what the user approves, never rewrite.
- Text that disappears before it can be read; give 0.25 s per word plus 1.5 s.

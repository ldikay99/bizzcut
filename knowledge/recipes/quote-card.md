# Quote card

One short line, 8-20 words, set as a typographic card: the speaker's own best sentence, or a real author quoted
correctly, with the attribution always on the card. A serif, generous space and one highlighted word make it worth
a screenshot.

## Intent
- en: "quote", "make that line a card", "put the phrase on screen", "famous quote", "the sentence that sums it up"
- es: "frase", "cita", "pon la frase en pantalla", "una frase célebre", "la frase que lo resume", "tarjeta con la frase"

## Use when / avoid
- Use for the line the speaker says that sums up the video (find it with `find_phrase`), or a quote the user gives
  with its real author and, when they have it, the work or year.
- Use as a 3-5 s support take, as a pause between sections, or as the cover frame.
- Avoid quotes the user cannot attribute, quotes "attributed to" someone without a source, and lines over 20 words
  (cut to the core with the user's approval, never paraphrase inside quotation marks).
- Avoid the speaker's line on a card while the speaker says it on camera with captions; replace the shot or skip.

## Duration
3-6 s. Reading time: about 0.3 s per word plus 1 s, so 12 words need 4.6 s.

## Beats (5 s, a 12-word line)
- 0-0.4 s: the field settles; a large opening quotation mark fades in at 20 % opacity.
- 0.3-2.4 s: the line appears in 2-4 phrase groups, each on its spoken time (speaker) or 0.5 s apart (author).
- 2.4-3.0 s: the highlighted word gets its mark: the accent colour, an underline drawing beneath it, or italic.
- 3.0-3.5 s: the attribution rises: a 40 px dash then "Name, role" or "Name, work (year)".
- 3.5-5.0 s: hold with a slow 1.02 push; exit by fade 0.3 s, or cut.

## Layout
### 9:16 (1080 x 1920)
- Text block x 100-940 (left aligned or centred), y 480-1120; 3-5 lines; line height 1.12.
- Opening mark at x 90, y 340, 240-300 px tall. Attribution at y 1180-1240, 30-34 px.
- Over the speaker's shot: the card takes the upper 60 % of the frame on a frosted panel, face visible below it,
  caption band empty (the card replaces captions).
### 16:9 (1920 x 1080)
- Block x 200-1400, y 260-760, 2-3 lines; attribution at y 820. Person, if present, in the right third.

## Motion
- Phrase groups: fade + rise 24 px + blur 6 -> 0 px, 0.5 s `power3.out`; no letter-by-letter typing (it reads as a
  terminal, not a voice).
- Highlight: underline drawn left to right 0.45 s `power2.inOut`, 6-8 px thick, 0.15 em below the baseline; or a
  colour change 0.3 s.
- Attribution: dash draws 0.3 s, then the name rises 20 px, 0.4 s.
- Camera: 1.00 -> 1.02 push across the card; nothing else moves during the hold.

## Palette
- Editorial: the brand colour flat, text in white, the highlight in a warm second tone or underlined in white.
- Light: the footage's lightest wall colour as paper, ink at 90 %, highlight in the brand accent.
- Quotation mark in the accent at 20 % so it decorates without competing.

## Typography
- Quote in a serif with real italics, 64-84 px in 9:16 (56-72 px for 18-20 words), weight 400-500, tracking -1 %.
- Highlighted word in the italic of the same serif or the same weight in the accent; only one word or short phrase.
- Attribution in a sans, 30-34 px, weight 600 for the name, 400 at 70 % for the role or work.
- Typographic quotation marks and apostrophes, never straight ones.

## Sound events
`paper` as the card settles, `pop` on the highlight (soft), nothing on the attribution.

## Variations
1. **Book page:** the line set on a drawn open-book page on a wooden table, the highlight as a pencil underline,
   the camera dollying slowly along the line.
2. **Word by weight:** every word in a thin serif except the highlighted one, which is set 1.6x and heavy, breaking
   the block.
3. **Speaker frame:** the quote beside the speaker's paused frame (a still from `grab_frame`), cropped as a portrait in
   the left third, the line on the right; the still is the speaker's own footage, never a stock face.

## Common mistakes
- No attribution, or the wrong one. Every card says who said it.
- Changing the words inside quotation marks.
- Two or three highlighted words: the highlight stops meaning anything.
- Too little reading time: count the words and hold.
- A quote card in another language than the video without a translation the user approves.

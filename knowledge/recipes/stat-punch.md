# Stat punch

One real number, said by the speaker, lands huge on its word, then one short line says what it means. The fastest way to
make a claim feel solid.

## Intent
- en: "show the number", "big stat", "make the number pop", "the 80 %", "highlight the figure"
- es: "muestra el número", "dato grande", "que resalte la cifra", "el 80 %", "destaca el dato"

## Use when / avoid
- Use when the speaker says a figure the user can stand behind: clients served, years, hours saved, a percentage from a
  source they name.
- Avoid when the number is invented, approximate without saying so, or not said in the audio (a silent number on
  screen reads as a claim nobody made).
- Avoid more than two stat punches in a reel; the third one has no weight.

## Duration
2-5 s as an overlay or support take; the number itself needs at least 1.2 s on screen to be read.

## Beats (4 s)
- 0-0.3 s: preparation: the background dims or blurs (focus pull 0 -> 10 px), a thin underline starts drawing.
- 0.3 s (on the first syllable of the number): the number lands. Counter style: it rolls from 0 to the value in
  0.6-0.9 s with the last 20 % slowing; slam style: it appears at 1.35x and settles to 1x in 0.35 s.
- 1.2-2.6 s: the meaning line rises below (5-8 words), the unit or source as a small label above.
- 2.6-3.4 s: one accent detail: a ring closes, a bar fills to the percentage, or the old number appears struck out.
- 3.4-4 s: hold, then exit up 40 px and fade 0.3 s, or hand off to the next beat.

## Layout
### 9:16 (1080 x 1920)
- Number centred at y 560-760, 220-320 px tall; meaning line at y 860-940, 40-48 px; source label at y 440, 22-24 px
  tracked caps. All clear of the caption band.
- Over a talking head: put the number in the empty side of the frame seen in `grab_frame`, 160-200 px, never over the
  face.
### 16:9 (1920 x 1080)
- Number on the left two thirds (x 160-1100), 260-340 px; meaning line under it; the person stays on the right third.

## Motion
- Counter: values set in steps on frames (no interpolated decimals); 18-28 steps; ease-out on the step timing, so the
  last digits change slowly. Tabular figures so the width does not jump.
- Slam: scale 1.35 -> 1 `power3.out` 0.35 s, a 0.08 s 4 px shake on landing only if the edit uses `shake-cut` there.
- Meaning line: rise 30 px + fade, 0.45 s `power3.out`, 0.15 s after the number settles.
- The background push-in continues 1.03 -> 1.06 underneath.

## Palette
- The number in the brand accent or in pure white on a dark field; the meaning line in white at 90 %; the source label
  at 60 %.
- For a "bad" number (losses, missed calls) a warning red, then the "good" number in the success colour.

## Typography
- A heavy grotesque or condensed display (weight 800-900) with tabular figures; percent sign and units at 50-60 % of
  the number height, baseline aligned.
- Meaning line in the video's caption family, weight 600.

## Sound events
`riser` 0.6 s before the number (only for the main stat), `tick` every 3-4 counter steps (thinned), `impact` on landing
(one per video), `pop` for the label.

## Variations
1. **Ring:** the percentage as a ring that closes around the number, 1.1 s `power2.inOut`.
2. **Then vs now:** the old figure small and struck through, the new one rising from below it.
3. **Unit wall:** the number shown as a grid of small units (dots, boxes, calls, messages; never stock people)
   filling to the value, with the figure on top.

## Common mistakes
- Numbers the user did not give or the speaker did not say.
- Interpolated digits ("37.4821") during a count; always step whole values in the final format.
- The number covering the face or sitting in the caption band.
- Landing late: the number must hit on its word, not after the sentence.
- Local format ignored: decimal comma and thousands point in Spanish markets (`1.200`, `4,5 %`).

# Countdown

Days, hours and minutes to a launch, an event or the end of an offer, as flip digits or rolling numbers, ending on a
card with the deadline in the local date and time format. The tension is the units falling, the payoff is the date.

## Intent
- en: "countdown", "days left", "launching in", "only until", "last chance", "time left"
- es: "cuenta regresiva", "faltan días", "lanzamos en", "solo hasta", "última oportunidad", "quedan pocas horas"

## Use when / avoid
- Use when the speaker names a real deadline: a launch date, an event start, the last day of an offer or enrolment.
- The render is a fixed moment: a video has no clock, and it will be watched days after it is made. So the digits show
  a stated value ("3 days") and the take always ends on the target date written out. Never present the digits as live.
- Pick the values the speaker says ("in three days") or compute them from the publishing date the user gives; if the
  video may be posted later, show only the date card, or count down a fixed "7 days" that the voice also says.
- Avoid fake urgency: no deadline the user did not set, no "only 2 spots left" unless the user states it.

## Duration
3-6 s as a support take; 6-8 s standalone with the date card.

## Beats (5 s)
- 0-0.2 s: first frame: the digits already showing their starting value with unit labels, so the cover reads.
- 0.2-2.6 s: the seconds or minutes column flips 6-8 times at an accelerating pace (0.45 s, then 0.35, then 0.25 s per
  flip); the higher units flip once each when they roll over. This is a stylised count, not real time.
- 2.6-3.0 s: the flips stop on the stated value (the "3 days" the speaker says), landing on that word.
- 3.0-3.4 s: the digits shrink to 0.7 and move up; the date card rises below them.
- 3.4-4.4 s: the date card: what ends or starts, the date and the time in the local format ("vie 14 de nov, 11:59
  p. m."), one line of how to act.
- 4.4-5.0 s: hold; no flips in the last second.

## Layout
### 9:16 (1080 x 1920)
- Flip units in one row centred at y 620: three or four cells, 200-220 px wide and 260-300 px tall, 20 px gaps, unit
  labels below each at 24-26 px tracked caps ("DÍAS", "HORAS", "MIN").
- When the speaker says only days, one big cell 420 x 520 px with "DÍAS" under it is stronger than four cells.
- Date card x 120-960, y 960-1240: label 24 px caps ("CIERRA" / "ABRE"), date 56-64 px, time 40 px, action line 28 px.
### 16:9 (1920 x 1080)
- Cells in a row at x 240-1200, y 280-620; the date card below or on the right third, the person on the other third.

## Motion
- Flip: each cell is two halves; the top half folds down around the centre line (rotateX 0 -> -90 deg, 0.12-0.2 s
  `power2.in`), the new bottom half unfolds (90 -> 0 deg, 0.12-0.2 s `power2.out`). A 2 px dark seam on the hinge; a
  shadow darkens the lower half by 20 % during the fold.
- Rolling numbers instead: the digit strip moves up one digit height per step, 0.25 s `power3.out`, clipped by the
  cell; each value is a fixed step, never interpolated text.
- Digits are set as values at fixed times (a series of sets), with no clock or date read by the scene.
- Date card: rise 40 px + fade, 0.5 s `power3.out`. Camera: push 1.03 -> 1.06; a 0.1 s 1.02 pulse on the final flip.

## Palette
- Cells in near-black with a 6 % lighter top half, digits in cream or white; or cream cells with ink digits for the
  light look. The date in the brand accent. A warning red only for the very last hours, if said.

## Typography
- Digits: a condensed grotesque or a monospace with tabular figures, weight 700-800, 180-240 px in a cell, two digits
  always ("03", "07"). Labels small caps 24-26 px, tracked 8 %.
- Date and time in the video's language and format: `sáb 14 de nov`, `11:59 p. m.`, 24-hour only if the market uses it.

## Sound events
`tick` per flip (thinned after the third, so the end is quiet), `riser` 0.8 s before the final value only when it is
the main deadline, `card_land` for the date card. No `impact` unless the launch itself is the payoff.

## Variations
1. **Material:** a real-looking desk flip clock tilted 12 deg in 3D with a long shadow, on wood or stone, the camera
   circling 8 deg while the cards fall; the date on a paper tag tied to it.
2. **Editorial:** no cells; the number of days as one oversized thin serif numeral on the brand field, struck through
   and replaced by the next lower number three times, then the date in small caps under a hairline.
3. **Calendar:** a month calendar on screen; days cross out one by one up to today's square, the target day circled
   in the accent and the camera zooming 1.6x into it as it becomes the date card.

## Common mistakes
- Treating the render as a live timer; the digits will be wrong the day it is watched. State the date.
- Deadlines or scarcity the user did not set.
- Digits that change width or interpolate between values; use two digits, tabular figures, fixed steps.
- Flips continuing into the last second; end calm on the date.
- The date in another country's order (11/14 vs 14/11) or in the wrong time format.

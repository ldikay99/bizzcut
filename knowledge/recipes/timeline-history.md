# Timeline history

The story of a business, a product or a topic as dates on a line. The camera travels along the line from year to
year; each stop shows the year as a huge numeral and one event card, with a real photo when the user has one.

## Intent
- en: "our history", "timeline", "how it started", "year by year", "the story so far", "milestones"
- es: "nuestra historia", "línea de tiempo", "cómo empezó", "año por año", "la historia hasta hoy", "hitos"

## Use when / avoid
- Use when the speaker tells 3-6 dated moments: the founding, a first client, a new branch, a turning point, today.
- Use in classes for the history of an idea or a tool (the dates must be correct and checkable).
- Avoid when the dates are unknown or vague ("a while ago"); use `process-three-steps.md` for an undated sequence.
- Avoid more than 6 stops in one take; split into chapters instead.

## Duration
2-3 s per stop: 8-14 s for 4-5 stops. Standalone up to 20 s.

## Beats (10 s, four stops)
- 0-0.2 s: first frame: the first year already large and the line starting from it, so the cover reads.
- 0.2-0.8 s: the line draws ahead to the first stop marker; the marker pops.
- 0.8-2.4 s: stop 1, on the word that names the year: the numeral settles, the event card rises beside it (one line,
  5-8 words, photo if supplied).
- 2.4-3.0 s: travel: the card dims to 40 %, the camera glides along the line to the next marker (0.6 s), the line draws
  ahead of the camera.
- 3.0-4.6 s, 5.2-6.8 s: stops 2 and 3, same pattern, each landing on its year as spoken.
- 7.4-9.2 s: stop 4 (today or the latest): the card takes the accent, the camera pulls back 0.85 to show the whole
  line with every year visible at once.
- 9.2-10.0 s: hold on the full line.

## Layout
### 9:16 (1080 x 1920)
- Vertical line at x 220, running from y 140 down to y 1300; the camera travels down, each stop centred at y 520.
  Or a diagonal line from bottom-left to top-right at -30 deg, the camera travelling up it (more motion, less text).
- Year numerals 200-260 px at x 300, card below the numeral: x 300-940, 240-420 px tall, photo 640 x 360 px with
  8 px radius, line of text 32-36 px.
- Markers 28 px circles on the line; the line 4 px, the drawn part in the accent, the future part at 15 % ink.
### 16:9 (1920 x 1080)
- Horizontal line at y 620, the camera travelling right; year numerals above the line (y 260-480, 220-280 px), cards
  below (y 660-860). With a talking head, the line sits in the left two thirds.

## Motion
- Line: dash offset draw, 0.6 s per segment `power2.inOut`, always 120-200 px ahead of the camera.
- Camera travel: 0.55-0.7 s `power3.inOut` per hop, started 0.2 s before the next year is said, so it arrives on the
  word. Parallax: numerals at 1.0, line at 0.9, background texture at 0.6.
- Numerals: rise 60 px through a clip line, 0.4 s `power3.out`; as the camera leaves, they fall back to 30 % opacity.
- Cards: rise 40 px + fade, 0.45 s `power3.out`, photo slides in 0.1 s after the text with a 1.04 -> 1 settle.
- Final pull-back: scale 1 -> 0.85 (or to the scale that fits all stops), 0.9 s `power2.inOut`.

## Palette
- Field look by default: a dark tint of the footage, numerals in white, the line's past in the accent, its future dim.
- Photos keep their own colour; older ones may be warmed 5-8 % so the decades read as one family, never colourised.

## Typography
- Years in an oversized display: a thin serif (weight 200-300) or a condensed grotesque (weight 800), tabular figures,
  tight tracking (-3 %). Cards in the video's sans, 32-36 px; month names in the video's language.

## Sound events
`whoosh` per camera hop (thinned after the third), `pop` per marker, `card_land` per event card, `shutter` when a photo
appears, `success` on the last stop only if it is the payoff.

## Variations
1. **Editorial:** the brand colour as a flat field, the line as a white hairline (1.5 px), years as huge outlined
   serif numerals that fill with white as the camera arrives, no photos, one tracked-caps label per stop.
2. **Material:** a long strip of paper on a wooden table, prints and notes pinned along it, the camera dollying over
   the table in 3D at a 20 deg tilt; years written as stamped dates.
3. **Rolling year:** the camera stays still; one big year counter rolls (flip digits) from stop to stop while the
   cards replace each other in place, a thin progress line at the top showing where in the story we are.

## Common mistakes
- Wrong or invented dates; every year comes from the user or a checkable source.
- The camera arriving after the year is said; start the hop 0.2 s early.
- Long paragraphs on cards; one line per stop, the voice tells the rest.
- Stock photos of "the past"; only the user's real photos, or none.
- The line passing through the caption band in 9:16; it ends at y 1300.

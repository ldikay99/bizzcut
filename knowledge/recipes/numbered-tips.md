# Numbered tips

"3 mistakes", "5 tips": the speaker keeps talking on screen while a big numeral in a corner anchors which item we are
on. Each item gets a short title, a progress indicator shows how many are left, and the speaker's own timing paces it.

## Intent
- en: "3 tips", "5 mistakes", "top 5", "the list", "number them", "tip number one"
- es: "3 consejos", "5 errores", "top 5", "la lista", "numéralos", "consejo número uno"

## Use when / avoid
- Use over a talking head when the video is built as a list and the speaker says the number ("first", "number two",
  "the last one") at the start of each item.
- Use on long videos too: the anchor makes a 60-120 s list feel short because the viewer sees the progress.
- Avoid when the items are not announced (the numeral would change on nothing), when there are more than 7, or when
  the list is only said once in passing (use `feature-list.md`).

## Duration
The whole list: as long as the speaker takes. Per item: the numeral and title stay 2.5-4 s, then the title leaves and
the numeral stays small until the next item.

## Beats (one item of a 5-item list)
- 0.2 s before "number two" / "second": the previous numeral exits (up 40 px + fade, 0.3 s).
- On the word: the new numeral lands, 1.3x -> 1x in 0.35 s; the progress dots update to 2/5 (dot 2 fills).
- 0.3 s later: the title rises beside or below the numeral (3-6 words, taken from what the speaker says next).
- On the key word of the tip: one word of the title gets an accent underline that draws in 0.3 s.
- 3.0-3.5 s after the item starts: the title fades out (0.35 s); the numeral shrinks to 0.55 into its corner and
  stays as the anchor until the next item.
- Last item: the dots read 5/5 and, on the closing line, the anchor flips to a check.

## Layout
### 9:16 (1080 x 1920)
- Find the empty side with `grab_frame`. Numeral in the top left (x 80-360, y 160-480), 260-320 px tall; anchored size
  140-170 px at x 80, y 160.
- Title under the numeral at x 80-760, y 500-700, 56-68 px, 2 lines max; never across the face or eyes.
- Progress dots at y 1280, centred, 18 px dots 14 px apart, or a "2/5" label 28 px beside the anchor numeral.
### 16:9 (1920 x 1080)
- The speaker on the right half; numeral at x 140-480, y 120-460; title at x 140-900, y 500-660; dots at y 820.

## Motion
- Numeral land: scale 1.3 -> 1 `power3.out` 0.35 s from 0 opacity; a 0.08 s 6 px blur at the start for weight.
- Numeral to anchor: scale 1 -> 0.55 and move to its corner in 0.5 s `power2.inOut`.
- Title: mask rise through a clip line, 0.4 s `power3.out`, words staggered 0.05 s.
- Dots: the filled dot pops `back.out(2)` 0.3 s; past dots stay filled at 70 %.
- Background: the talking head pushes 1.03 -> 1.06 across each item and resets on the numeral change (on the cut if
  the edit has one there).

## Palette
- The numeral in the brand accent, or white with a 2 px accent outline when the footage is busy.
- Title in white at 95 % with a soft 18 px shadow at 30 % black for legibility over footage; no dark boxes.
- For "mistakes": the numeral in a warning tone and the check at the end in the success colour.

## Typography
- Numeral: a heavy condensed display or a thin oversized serif, tabular, no "#" sign; "01" style only in the Editorial
  variation.
- Title: sans 56-68 px weight 800, sentence case, the speaker's words, no full stop.

## Sound events
`whoosh` on each numeral change (thinned after the third), `pop` on the progress dot, `success` on the final check.
No `impact` per item; save it for the video's main moment.

## Variations
1. **Editorial panel:** the person shrinks into the right 60 % of the frame; a flat brand panel on the left holds a
   huge thin serif "02" at 420 px, the title in tracked caps under it, a hairline progress ruler with five ticks.
2. **Stacked cards:** each tip is a small card that slides in from the left edge and stays; past cards collapse to a
   48 px tab showing only their number, so a column of tabs grows along the left side.
3. **Counter wheel:** the numeral sits in a vertical wheel (like a combination lock) that rolls to the next number;
   the title appears on a ribbon that unrolls from the wheel.

## Common mistakes
- Numbers changing on a timer instead of on "number two", "the next one".
- The numeral covering the face or sitting on the side where the speaker gestures.
- Titles that summarise in other words; take the speaker's phrase.
- Five numerals but the speaker gives four tips: count the items in the transcript first.
- The title staying the whole item: it becomes a static caption; let it go after 3-3.5 s.

# Comparison table

Two or three options side by side, compared one row at a time with checks and crosses. The rows reveal on the speaker's
words and, at the end, the winning column lifts and lights up. It compares ways of doing things, never attacks a rival.

## Intent
- en: "compare", "comparison table", "us vs the usual way", "which plan", "side by side", "pros and cons"
- es: "comparar", "tabla comparativa", "nosotros vs lo de siempre", "qué plan", "lado a lado", "pros y contras"

## Use when / avoid
- Use when the speaker contrasts the product with "the usual way" (a spreadsheet, doing it by hand, a generic tool) on
  3-6 concrete criteria, or presents the plans of the product (without prices unless the user gives them).
- Use 2 columns for product vs usual way, 3 for plans; 3-6 rows.
- Avoid naming competitors in a negative column; the other column is a way of working, not a company. Avoid when the
  criteria are opinions the user cannot back, or when there is a single difference (use `with-vs-without.md` or
  `before-after.md`).

## Duration
6-14 s as a support take; 1-1.6 s per row; the winner beat needs 1.2 s.

## Beats (10 s support take, 2 columns, 5 rows)
- 0-0.8 s: the table frame draws: two column headers rise ("The usual way" / the product name), hairlines between rows
  draw left to right, all cells empty.
- On each criterion word (about 1.2, 2.6, 4.0, 5.4, 6.8 s): the row label slides in on the left; 0.15 s later the
  usual-way cell shows its mark, 0.15 s after that the product cell; the row then dims to 70 % when the next arrives.
- 7.8 s, on the summary word ("that's why", "only one"): all rows back to 100 %; the product column lifts (y -16, scale
  1.04), gets an accent background at 14 % and a "best fit" chip on its header; the other column drops to 55 %.
- 8.8-10 s: calm hold.

## Layout
### 9:16 (1080 x 1920)
- Table x 72-940 (the right 140 px stay free), y 220-1280. Label column x 72-440 (labels 34-38 px, 1-3 words), two
  value columns x 460-680 and x 700-920, headers 30 px at y 260, row height 150 px from y 380.
- Marks: checks and crosses 64 px, centred in their cells; a short value ("2 min", "by hand") may replace a mark,
  26-30 px.
- Three-column plans: labels on top of each row (full-width 30 px line) and three cells beneath, row height 180 px.
### 16:9 (1920 x 1080)
- Table x 160-1760, y 110-860; label column 600 px wide; rows 120 px; the person off screen or in a 360 px corner
  circle at the bottom left, outside the table.

## Motion
- Frame: hairlines stroke-draw 0.4 s `power2.out` staggered 0.05 s; headers rise 30 px + fade 0.4 s.
- Row label: x -40 -> 0 + fade 0.35 s `power3.out`, 0.1 s before its word.
- Marks: checks draw 0.18 s; crosses draw as two strokes 0.1 s each; both from scale 0.8 `back.out(1.8)` 0.3 s.
- Winner: column lift 0.5 s `power3.out`; the accent fill wipes from top to bottom 0.4 s; the chip pops `back.out(2)`.
- Camera: none during rows; a 1.03 push toward the winning column (origin on its centre) during the last beat.

## Palette
- Table on the base from the footage; the usual-way column in a neutral grey at 60 %, crosses in a muted warning red at
  80 % (not a loud red: it is a way of working, not a disaster).
- The product column in the brand accent; checks in the success colour.

## Typography
- Headers 30-34 px weight 800 tracked caps; row labels sans 34-38 px weight 600; values tabular figures.
- No paragraph text in cells; a cell holds a mark or 1-3 words.

## Sound events
`tick` per product check (thinned after the third), `pop` for the winner chip, `swoosh_up` on the column lift,
`success` only if the speaker closes on a payoff. No sound for crosses.

## Variations
1. **Editorial cards:** no grid; two tall flat cards side by side in the Editorial look, each row a tracked caps line
   that appears in both cards at once; the winning card flips to white with brand ink while the other stays outline.
2. **Scale balance:** each criterion is a weight that drops onto a drawn balance, the product side going down row by
   row; the final tilt reveals the winner name on the low pan.
3. **Swipe rows:** one row at a time fills the frame as a split card (left the usual way, right the product); each new
   row pushes the previous one up into a compact stack, and the stack becomes the full table at the end.

## Common mistakes
- A named competitor in the "worse" column, or criteria that mock the viewer's current way of working.
- Invented specs, times or prices; use only what the user gives.
- Every cell revealed at once; the row must land on its word.
- More than 6 rows or cells with sentences: unreadable on a phone.
- The winner beat without a change of state; it needs the lift and the dim of the other column.

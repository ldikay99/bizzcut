# Chart builds

A bar, line or donut chart that draws itself while the speaker explains it: axis first, then the marks one by one,
each value label setting when its mark settles. The one mark the speaker talks about stays lit; the rest step back.

## Intent
- en: "show it as a chart", "bar chart", "graph that grows", "line going up", "pie chart", "show the trend"
- es: "muéstralo en una gráfica", "gráfico de barras", "que crezcan las barras", "la línea que sube",
  "gráfico de torta", "muestra la tendencia"

## Use when / avoid
- Use when the speaker compares 3-7 real values (months, channels, branches, before and after) or describes a trend,
  and the user gives the numbers or a source they can stand behind.
- Use a bar chart for comparing categories, a line for change over time (5-12 points), a donut for parts of one whole
  (2-5 segments that add up to 100 %).
- Avoid when there is only one number (use `stat-punch.md`), when the values are guessed, or when the speaker gives no
  figures at all; a chart with made-up bars is an invented claim.

## Duration
4-9 s as a support take; 8-14 s standalone or in a class. Each mark needs at least 0.4 s of growth to be followed.

## Beats (7 s, five bars)
- 0-0.2 s: first frame shows the chart title (what is measured, the unit, the period) so the cover reads.
- 0.2-0.9 s: the baseline draws left to right (0.5 s), the faint gridlines fade in after it, 0.06 s apart.
- 0.9-3.4 s: the bars grow from the baseline, 0.35 s stagger, each 0.6 s; its value label sets as the bar settles.
  When the speaker reads the values aloud, each bar grows on its own word instead of the fixed stagger.
- 3.4-4.2 s: on the word that names the key bar (the month, the branch), the other bars drop to 40 % opacity in 0.3 s
  and the key bar takes the accent colour; its label scales 1 -> 1.25.
- 4.2-6.0 s: one accent detail on the key bar: a delta chip ("+18 %", only if said or given), a bracket comparing it
  with the first bar, or a dashed target line.
- 6.0-7.0 s: calm hold; slow push continues; no new elements.

## Layout
### 9:16 (1080 x 1920)
- Title at y 180-260 (44-52 px), unit and period below it at 24 px tracked caps.
- Plot area x 120-940, y 380-1180: baseline at y 1180, gridlines every 160-200 px, 1.5 px at 12 % ink. Bars 90-120 px
  wide with 40-60 px gaps, top corners 10-14 px radius; category labels under the baseline at y 1210-1240, 26 px.
- Value labels 34-40 px, 18 px above each bar top. Nothing under y 1300; the caption band stays clear.
- Donut: centred at y 720, outer diameter 640 px, ring 96-120 px thick; total or key value in the hole, 90-120 px.
### 16:9 (1920 x 1080)
- Chart on the left two thirds (x 160-1240, y 160-820), the person on the right third; or the chart centred with a
  side column of 2-3 short labels when the video is screen-only.

## Motion
- Axis: stroke draw by dash offset, 0.5 s `power2.inOut`. Gridlines fade 0 -> 1 in 0.3 s, no movement.
- Bars: `scaleY` 0 -> 1 from the baseline, 0.6 s `power3.out`; never grow from the centre.
- Line: the path's dash offset from full length to 0 over 1.2-2.0 s `power1.inOut`; a 14 px dot rides its tip (sample
  the path into 20-30 keyframes); point markers pop `back.out(1.8)` as the tip passes each one.
- Donut: each segment sweeps its arc by dash offset, 0.5-0.7 s `power2.out`, starting at 12 o'clock, clockwise, each
  starting where the previous one ended; a 2-3 px gap between segments.
- Value labels: counter in 12-18 whole steps over the growth, last step on the settle; tabular figures.
- Camera: push 1.03 -> 1.06 across the take; on the highlight, a 0.4 s nudge of 1.03 toward the key mark.

## Palette
- Marks in one neutral at 70 % ink; the key mark in the brand accent; a "bad" value only in a warning red when the
  speaker calls it bad. Gridlines and axis at 12-20 % ink.
- Field look by default: dark tint of the footage, so white captions read; Editorial look for light charts.

## Typography
- Title in the video's display family, weight 700, 44-52 px. Labels and values in a sans with tabular figures, weight
  600-700. The local format: `1.250`, `4,5 %`, `$ 2.400.000` only if given; month names in the video's language.

## Sound events
`tick` per bar settle (thinned after the third), `pop` for the delta chip, `card_land` when the title card lands,
`success` only when the key bar is the payoff of the sentence.

## Variations
1. **Editorial:** the brand colour as a flat field, white hairline axis (1.5 px), bars as thin outlined columns that
   fill from the bottom like a liquid, oversized thin serif value on the key bar only.
2. **Material:** bars as stacked physical blocks (wood or paper) dropping one block at a time onto a desk, the
   chart tilted 10 deg in 3D with long soft shadows, labels on small cream tags.
3. **Line race:** one line draws while the camera tracks its tip at 1.4x zoom, pulling back to the full chart only
   at the end so the trend lands as a reveal.

## Common mistakes
- Values the user did not give, or a scale that does not start at zero for bars (it exaggerates the difference).
- All marks animating at once; the eye cannot follow. Stagger, or grow each one on its spoken word.
- Labels that interpolate decimals while counting; step whole values in the final format.
- A donut whose segments do not add up to 100 %, or more than 5 segments.
- Gridlines and axis as heavy as the marks; they are scaffolding, keep them under 20 % ink.

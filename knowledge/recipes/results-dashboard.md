# Results dashboard

A report card for one period: a dated header, three or four KPI tiles that count up to their real values, one
sparkline, and one metric lifted above the rest because it is the point of the sentence.

## Intent
- en: "weekly results", "monthly report", "show the numbers of the week", "dashboard", "how we did this month", "KPIs"
- es: "resultados de la semana", "reporte del mes", "muestra los números", "tablero", "cómo nos fue este mes",
  "indicadores"

## Use when / avoid
- Use when the speaker reports a period with 3-4 real figures (appointments, orders, replies, new clients, hours
  saved) that the user gives or that come from their own system.
- Use for agencies and coaches showing a client's period, for businesses posting a monthly recap, for classes that
  explain what a report should look like (then label the numbers as an example).
- Avoid when the figures are estimates nobody stated, when there is only one figure (`stat-punch.md`) or when the
  numbers belong to another client the user cannot show.

## Duration
5-10 s as a support take; up to 14 s standalone with a second page of tiles.

## Beats (8 s, four tiles)
- 0-0.2 s: first frame: the card already in place with its header ("Semana del 12 al 18 de oct", in the local format)
  so the cover reads.
- 0.2-0.8 s: the card rises 40 px into place and its hairline divider draws under the header.
- 0.8-3.2 s: four tiles pop in 2 x 2, 0.12 s stagger; each counter rolls from 0 to its value in 0.8 s, timed so each
  tile lands on the word that names it when the speaker lists them.
- 3.2-4.4 s: the sparkline draws across the bottom strip (the trend of the main metric over the period's days).
- 4.4-5.6 s: on the key word, the highlighted tile lifts (scale 1 -> 1.06, shadow grows), takes the accent, and the
  other three drop to 55 % opacity.
- 5.6-7.0 s: a small comparison chip on that tile ("vs semana anterior", value only if given) pops in.
- 7.0-8.0 s: calm hold, push continues.

## Layout
### 9:16 (1080 x 1920)
- Card x 90-990, y 200-1260, radius 32 px, padding 48 px. Header: business name 26 px tracked caps, period 44-52 px.
- Tiles in a 2 x 2 grid, each about 390 x 300 px with 24 px gaps, starting at y 420: label 24-26 px at top, value
  96-120 px, unit 32-40 px baseline aligned.
- Sparkline strip y 1060-1200, full card width, 4 px line, end dot 16 px; first and last day labels at 22-24 px.
- Caption band clear; the card ends at y 1260.
### 16:9 (1920 x 1080)
- Card x 140-1240: four tiles in one row (250 x 260 px), sparkline below; the person on the right third. Screen-only:
  card centred, tiles 1 x 4 at 320 px wide.

## Motion
- Card: rise 40 px + fade, 0.5 s `power3.out`. Tiles: scale 0.9 -> 1 and fade, 0.45 s `back.out(1.6)`.
- Counters: 16-24 whole steps per tile, step timing eased out so the last digits slow down; tabular figures.
- Sparkline: dash offset draw 1.0-1.2 s `power1.inOut`, the end dot pops `back.out(2)` when the line arrives.
- Highlight: lift 0.35 s `power2.out`; dimming of the others 0.3 s. Comparison chip slides up 20 px, 0.3 s.
- Camera: push 1.03 -> 1.05 over the take; a 0.4 s drift of 30 px toward the highlighted tile.

## Palette
- Field look: dark tint of the footage as background, the card at 6-8 % white glass, values in white, labels at 60 %.
- Key tile in the brand accent; growth chips in the success colour; a decline in red only when the speaker says so.

## Typography
- Values: a heavy grotesque with tabular figures, weight 800, 96-120 px. Labels: sans 24-26 px weight 600.
- Dates in the local format and language (`12-18 oct`, `sáb 14 de nov`); thousands separators of the market
  (`1.240` in Colombia), currency only when given (`$ 3.200.000`).

## Sound events
`card_land` when the card settles, `tick` per counter (thinned after the third tile), `pop` for the comparison chip,
`success` on the highlighted tile when it is the payoff.

## Variations
1. **Editorial:** the brand colour as a flat field, no card; four numbers as oversized thin serif numerals stacked in
   rows with hairline rules between them, labels in small tracked caps on the left.
2. **Material:** a printed report sheet on a wooden desk tilted 12 deg, numbers stamped one by one, the sparkline
   drawn by a pen, the key figure circled by hand.
3. **Phone widget:** the dashboard as a phone app screen held in frame; tiles are swiped in one by one, the key metric
   opens full screen with its sparkline.

## Common mistakes
- Invented or rounded-up numbers; every value comes from the user.
- A period without a date, or a date in another country's format.
- Six or more tiles: at phone size it becomes a spreadsheet. Four at most per page.
- All counters rolling at once; nobody reads four moving numbers.
- Highlighting nothing: the dashboard needs one metric the sentence is about.

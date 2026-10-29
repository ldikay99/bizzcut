# Lead pipeline

A conversation is read and its key lines light up (what they want, the budget, how soon); each highlight flies out as a
chip into a lead card, a score ring fills, and the card travels across the sales columns until it lands in "won" and a
"notify sales" banner drops.

## Intent
- en: "qualify leads", "sales pipeline", "CRM", "the lead goes to sales", "score the leads", "follow up every client"
- es: "calificar prospectos", "embudo de ventas", "CRM", "el lead pasa a ventas", "puntuar los leads", "seguimiento"

## Use when / avoid
- Use when the product reads conversations and sorts leads, or when a sales team works a pipeline: agencies, real
  estate, education, B2B services, high-ticket coaching.
- Use the real stages the business uses (ask; default: new, qualified, priority, won) and a real kind of request.
- Avoid when there is no sales step (a shop that just takes orders: use `phone-conversation`) or when the score is a
  number the product does not really compute (then drop the ring and keep the columns).

## Duration
6-12 s as a support take; up to 16 s standalone.

## Beats (10 s)
- 0-0.6 s: a short conversation (3-4 lines) already on a card: the lead's first name and their real kind of request.
- 0.6-2.6 s: the highlights, on the speaker's words: "intent" (what they want) marks in the accent, "budget" (a range
  only if the user gives one, otherwise "budget: confirmed"), "urgency" ("this month"); each underline sweeps 0.3 s,
  0.5 s apart.
- 2.6-3.6 s: three chips lift off the highlights and fly in an arc into an empty lead card on the right, 0.12 s apart.
- 3.6-4.6 s: the score ring fills around the lead's initial to its value (only a real or product-defined score),
  digits stepping; the conversation card slides out left and dims.
- 4.6-7.6 s: the kanban: four columns slide in; the lead card drops into "new", then moves to "qualified" and
  "priority" (0.7 s per move), its column header counting up by one each time.
- 7.6-8.6 s: on "won" (or "closed", "sold"): the card lands in the last column, its border turns success green.
- 8.6-10 s: the "notify sales" banner drops from the top with the assignee role ("Sales: new priority lead"); calm.

## Layout
### 9:16 (1080 x 1920)
- Conversation card x 72-600, y 200-760, lines 28 px. Lead card 300 x 440 at x 630, y 260 (in the first half), so it
  ends by x 940.
- Kanban (second half): 4 columns as horizontal rows stacked at y 320, 560, 800, 1040 (each x 72-940, 200 px high),
  because four vertical columns at phone size give 200 px each; the card moves down row by row.
- Banner x 72-940, 120 px high, at y 150. Everything above y 1300.
### 16:9 (1920 x 1080)
- Conversation on the left third, kanban as 4 real vertical columns (x 700-1800, each 260 px wide), card moving right.

## Motion
- Highlight: a rectangle behind the words grows from 0 to full width, 0.3 s `power2.out`, at 30 % accent.
- Chips: copy the highlight's position, then fly to their slot in the lead card along a 3-point arc sampled into
  12 keyframes, 0.55 s `power2.inOut`, landing with `back.out(1.8)`.
- Score ring: stroke-dashoffset to the value, 1.0 s `power2.inOut`; the number steps by sets (16-20 steps).
- Card moves: lift 12 px and scale 1.04 for 0.15 s, travel 0.45 s `power3.inOut`, settle 0.15 s; a faint 6 px
  motion trail at 20 %.
- Banner: y -140 -> 150, 0.45 s `back.out(1.4)`.

## Palette
- Field or Editorial look; columns as cards at 6 % white (or flat white on the brand field), the accent for highlights
  and chips, an amber for "priority", the success green only for "won".

## Typography
- Conversation in the UI sans 28 px; chip text 24-26 px weight 600 with a 20 px tracked-caps tag ("INTENT").
- Column headers 24 px tracked caps with a count in tabular figures; the score 56-64 px.

## Sound events
`message_in` for the conversation, `tick` per highlight, `pop` per chip landing (first three), `whoosh` for the first
card move, `tick` for later moves, `success` on "won", `notify` for the banner (unless in the last 1 s).

## Variations
1. **Board on a wall:** Material look; a cork or felt board with paper index cards and pins, the lead card is moved
   by its pin; chips are paper tags tied with string.
2. **Funnel:** the four stages as a vertical funnel narrowing from 900 to 420 px; the lead drops through it and each
   stage lights as it passes; good for one-line explanations.
3. **Many leads, one chosen:** Field look; 12 small cards drift in the "new" row, the analysis lights one of them, it
   grows and travels alone while the others stay grey.

## Common mistakes
- Budgets, scores or stages the user did not give. A range, a score or a stage name must be real.
- Four vertical columns squeezed into 9:16: re-compose as rows.
- Chips that appear in the card without flying from the words: the link between reading and sorting is lost.
- Moving the card to "won" with no word for it in the audio.
- Real client names or phone numbers in the conversation; first names and a kind of request only.

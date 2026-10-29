# Process in three steps

How it works, told as three numbered nodes on one path. Each step lands on the word that names it with a drawn icon and
a 2-4 word label, a progress line grows from node to node, and the path ends on the result, not on step three.

## Intent
- en: "how it works", "three steps", "step by step", "the process", "it's this simple", "1, 2, 3"
- es: "cómo funciona", "tres pasos", "paso a paso", "el proceso", "así de fácil", "1, 2, 3"

## Use when / avoid
- Use when the speaker lists a sequence the client goes through: "you write, we schedule, you get your reminder".
- Use when the steps are said in order within 3-12 s; two or four steps fit too (four is the maximum on one path).
- Avoid when the steps are not really sequential (use `feature-list.md`), when the speaker gives more than four, or
  when each step needs a whole screen of explanation (then one support take per step, chained).

## Duration
5-10 s as a support take; 8-14 s standalone with a title beat. Each step needs at least 1.4 s on screen alone.

## Beats (8 s support take)
- 0-0.5 s: the empty path draws in as a 3 px track at 25 % opacity, three ghost nodes (outlined circles) on it.
- On the word of step 1 (about 0.6 s): node 1 fills with the accent and pops; its icon draws (stroke, 0.4 s); the
  label rises beside it. The progress line starts at node 1's edge.
- 0.6-2.6 s: idle on step 1: the icon does one small action (a pen writes a line, a message sends).
- 0.1 s before the word of step 2 (about 2.6 s): the progress line runs to node 2 (0.5 s); node 2 fills on its word;
  node 1 dims to 60 % and its number turns into a check.
- 4.6 s: the same for step 3.
- On the result word (about 6.4 s): the line runs past node 3 into a result card (the outcome, said by the speaker:
  "appointment confirmed", "order on its way"); `success`.
- 7.2-8 s: calm; the card holds, a 1.04 camera push finishes.

## Layout
### 9:16 (1080 x 1920)
- Vertical path at x 220 from y 240 to y 1040; nodes 112 px at y 300, 620, 940, numerals 52 px inside; labels at
  x 320, 44-52 px weight 800, a 26-28 px secondary line under each only if the speaker says it.
- Icons 88 px, on the right of the label (x 760-880), never past x 940.
- Result card x 120-940, y 1100-1290, 32 px radius; above the caption band.
### 16:9 (1920 x 1080)
- Horizontal path at y 420 from x 260 to x 1500; nodes 120 px; icons above the nodes (y 220-320), labels below
  (y 500-580); result card on the right end at x 1560-1800 or below the path at y 680-840.

## Motion
- Ghost path: stroke-dashoffset 0.5 s `power2.out`; ghost nodes scale 0.9 -> 1, staggered 0.08 s.
- Node fill: scale 0.8 -> 1 `back.out(1.8)` 0.4 s; a ring pulses once from 1 to 1.5 and fades, 0.5 s.
- Progress line: length grows 0.45-0.55 s `power2.inOut`, starting 0.1-0.3 s before the step word so the fill
  lands on it.
- Icons: stroke draw 0.4 s `power1.inOut`, then one 0.6-0.9 s idle action; no icon loops.
- Labels: rise 40 px + fade 0.45 s `power3.out`, 0.08 s after the node fills.
- Number to check: the numeral scales to 0 in 0.15 s, the check draws in 0.18 s.

## Palette
- Field or Editorial base from the footage; the accent fills nodes and the progress line; dimmed steps at 60 %.
- The result card in the success colour or white with a success check; the track at 25 % of the ink.

## Typography
- Numerals in a heavy grotesque with tabular figures; labels in sans weight 800, sentence case, no full stop.
- Secondary lines 26-28 px weight 500 at 75 % opacity.

## Sound events
`pop` per node fill, `tick` per number turning into a check (second and third only), `whoosh` once when the line runs
into the result, `success` on the result card.

## Variations
1. **Editorial:** the brand colour as a flat field, oversized thin serif numerals "01 02 03" at 260 px stacked down the
   left, white hairline path, tracked caps labels; each numeral slides in from the left as the previous one fades.
2. **Material:** three cream paper cards on a wooden desk, tilted 10 deg in 3D, laid one by one along a drawn pencil
   line; each card lands with a long soft shadow; the result is a stamped ticket.
3. **Single object:** no path; one object changes through the three steps (a form fills, becomes a calendar slot,
   becomes a confirmation), with a three-dot step indicator at the top filling per step.

## Common mistakes
- All three steps visible from the start: the viewer reads ahead and stops listening. Ghost nodes only.
- Labels longer than four words or rewritten in words the speaker did not use.
- Ending on step three instead of the result.
- The progress line arriving after the word; it must start before so the node lands on it.
- Lines drawn from node centre to node centre, crossing the numerals; they end at the node edges.

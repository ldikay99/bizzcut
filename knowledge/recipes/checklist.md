# Checklist

A list of rows with empty checkboxes; each one is ticked on the word that says it, a progress bar fills underneath, and
the list ends with an "all done" stamp. The satisfaction of ticking things off, timed to the voice.

## Intent
- en: "checklist", "tick them off", "before you launch", "what you need", "requirements", "all done"
- es: "checklist", "lista de chequeo", "márcalos", "antes de lanzar", "lo que necesitas", "requisitos", "listo todo"

## Use when / avoid
- Use when the speaker lists things to have, do or check (documents for an appointment, a pre-launch list, what the
  product handles for you) and each item is said as done or as needed.
- Use 3-7 rows; the payoff is that everything is covered.
- Avoid when items are features without a done state (use `feature-list.md`), steps in order (use
  `process-three-steps.md`), or when ticking would claim something the product does not do.

## Duration
4-12 s as a support take; 0.9-1.8 s per row; the stamp needs 0.8 s before the take ends.

## Beats (8 s support take, 5 rows)
- 0-0.6 s: a card rises with a title (the speaker's words: "before your appointment"), 5 rows with empty boxes and
  their labels at 55 % opacity, a progress bar at 0 % under the title.
- On each item word (about 1.0, 2.2, 3.4, 4.6, 5.8 s): its box fills, the check stroke draws in 0.18 s, the label goes
  to 100 %; optionally a strike-through draws across the label (for "to do" lists); the bar steps to n/5.
- 6.4 s: the last tick fills the bar to 100 %; the bar turns success colour.
- On the closing word (about 6.6 s): an "all done" stamp lands across the card at -8 deg.
- 7.2-8 s: calm hold.

## Layout
### 9:16 (1080 x 1920)
- Card x 90-990, y 220-1260, 36 px radius, 64 px padding. Title 52-60 px at y 290; progress bar 12 px tall at y 400,
  with a "3/5" label 28 px at its right end, x 900 max.
- Rows 132 px apart from y 480 for up to 5 rows, 110 px apart for 6-7; checkbox 64 px with 14 px radius; labels
  38-44 px, one line.
- Stamp 520 x 200 centred at y 900, over the rows, never over the title.
### 16:9 (1920 x 1080)
- Card on the right 55 % (x 820-1780, y 110-850), the person on the left; rows 108 px apart, labels 34 px.

## Motion
- Card: rise 60 px + fade 0.5 s `power3.out`; rows staggered 0.06 s inside it.
- Tick: box scales 0.9 -> 1 and fills 0.12 s; check stroke draws 0.18 s `power2.out` starting with the fill; the row
  tints to success at 10 %.
- Strike-through: a 4 px line draws left to right in 0.25 s, 0.05 s after the check; the label drops to 60 %.
- Progress bar: width steps by sets on each tick with a 0.25 s `power2.out` tween per step; the label number is set.
- Stamp: scale 1.6 -> 1 with rotation -14 -> -8 deg, 0.3 s `power4.out`, a 0.1 s 1.04 bounce of the card under it.
- Camera: still during ticks (the eye scans rows); a 1.04 push on the stamp only.

## Palette
- Card in white or paper from the footage with ink at 88 %; the success colour for checks, bar and stamp; empty boxes
  as a 3 px outline at 35 % ink.
- Over a dark Field base, the card at 7 % white glass and checks in the success colour at 7:1 contrast.

## Typography
- Title sans 52-60 px weight 800; labels sans 38-44 px weight 600, the speaker's words, 1-4 words.
- Stamp in condensed caps 84-110 px with 6 % tracking inside a 6 px rounded border; the text in the video's language
  ("ALL DONE", "DONE", or its translation).

## Sound events
`tick` per check (the same event, spaced at least 0.12 s, thinned after the third), `success` on the full bar,
`card_land` for the stamp. No sound on the strike-through.

## Variations
1. **Paper clipboard:** a Material look: a cream sheet on a clipboard tilted 8 deg in 3D, checks drawn as hand-feel pen
   strokes with slight overshoot, the stamp an ink stamp with a rough edge texture.
2. **Phone app:** the list lives in a phone UI in the brand's style; each tick is a finger tap with a ripple, the
   rows slide to a "completed" section at the bottom, a top banner says the final state.
3. **Sweep line:** no boxes; a vertical accent line sweeps down the list, each label lights up as the line passes it on
   its word, and a check sprouts at the right edge; the line ends in a round "done" badge.

## Common mistakes
- Ticks at a steady rhythm instead of on each word.
- Boxes ticked that the product does not actually do for the user.
- The stamp covering the title or landing in the caption band.
- Check strokes that pop in instead of drawing; the 0.18 s draw is the whole pleasure.
- Labels as sentences; more than one line per row at phone size.

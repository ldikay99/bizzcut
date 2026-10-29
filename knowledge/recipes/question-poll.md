# Question poll

A question card with two or three options asks the viewer to answer in the comments ("comment A or B"). It ends the
video with an open loop that people want to close, and points to where they can do it without covering the
platform's own buttons.

## Intent
- en: "ask the audience", "poll", "which one would you choose", "comment A or B", "tell me in the comments"
- es: "pregúntale a la audiencia", "encuesta", "cuál escogerías", "comenta A o B", "dime en los comentarios"

## Use when / avoid
- Use when the speaker asks a choice question with 2-3 clear options, usually in the last 3-6 s of a reel.
- Use when the options are said aloud; each one lands on its word.
- Avoid showing vote percentages unless they come from a real poll the user ran (then show them with the poll's date
  and size). Avoid more than three options, and options that are traps ("A: buy now, B: also buy now").

## Duration
3-6 s; each option at least 0.8 s alone; the comment cue needs 1 s at the end.

## Beats (5 s at the end of a reel)
- 0-0.5 s: the question card rises (the speaker's question, 4-10 words).
- On the word of option A (about 0.9 s): bar A slides in with its letter tile "A" and its label (1-4 words).
- On option B (about 1.8 s): bar B; on option C if any (about 2.6 s).
- On "comment", "tell me" (about 3.2 s): both letter tiles pulse 1.12 once; a cue (an arrow or a speech-bubble icon
  with "comment A or B") draws toward the lower centre-left, stopping above the bottom 300 px.
- 4.2-5 s: calm hold; the cue breathes (scale 1 -> 1.04 -> 1 over 1.2 s, set as keyframes).

## Layout
### 9:16 (1080 x 1920)
- Question card x 90-940, y 260-560, text 56-64 px, 2 lines max.
- Option bars x 90-940, 140 px tall, 28 px gaps from y 640; letter tile 96 px at the left of each bar, label 40-46 px.
- Cue at x 240-700, y 1180-1300 (above the caption band and far from the right-side buttons), arrow pointing down-left
  toward where the comment field usually appears, ending at y 1300.
- If there are captions under the question, the cue sits at y 1180-1280 so the band stays free.
### 16:9 (1920 x 1080)
- Question on the left (x 140-1000), bars stacked below it; the person on the right; cue at x 140-800, y 760-850.

## Motion
- Question card: rise 50 px + fade 0.5 s `power3.out`.
- Bars: x -80 -> 0 + fade 0.4 s `power3.out`; tile pops 0.1 s later `back.out(1.8)`.
- Pulse: tiles 1 -> 1.12 -> 1 in 0.4 s, staggered 0.1 s.
- Cue: the arrow path stroke-draws 0.45 s `power2.out`, the head pops at the end; the label rises 20 px + fade 0.3 s.
- Real poll results (only if given): bars fill to their real percentages in 0.8 s `power2.out`, values set in steps.
- Camera: none, the card must stay still and readable to the last frame.

## Palette
- Card and bars in white or 7 % glass on the base from the footage; letter tiles in two clearly different tones (the
  accent and a neutral, or two accents only because this recipe contrasts two options).
- The cue in the accent at 100 %.

## Typography
- Question in sans 56-64 px weight 800 with a question mark (opening mark in Spanish); option labels 40-46 px
  weight 700; letters in a heavy display 52 px.
- The cue line 30-34 px weight 700, in the video's language.

## Sound events
`pop` per option tile, `whoosh` on the cue, no `success` (the poll is open, not done). Silence in the last 1 s.

## Variations
1. **Split choice:** the frame splits in two halves with a real photo or drawn object for each option (from the
   user's material), a big "A" and "B" on each half and a seam in the middle; the cue sits on the seam.
2. **Editorial:** the question as huge tracked caps on a flat brand field; options as two thin outline boxes with
   oversized serif letters; the cue is a hairline arrow with a tracked caps label.
3. **Material cards:** two physical cards held up on a wooden table, tilted 8 deg in opposite directions with long
   shadows; on "comment" they tilt toward the viewer and the cue is a paper tag between them.

## Common mistakes
- Fake vote percentages or "most people chose B" without a real poll.
- The cue placed in the right 140 px or the bottom 300 px, under the platform's buttons and description.
- A copy of a platform's native poll sticker.
- Options on screen before they are said.
- More than three options, or options longer than four words.

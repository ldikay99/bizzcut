# Kinetic hook

The first 2-4 seconds: the most important line of the video becomes moving type, word by word, on the speaker's own
timing, so the viewer stops scrolling before they decide to.

## Intent
- en: "hook", "grab attention", "first seconds", "make the opening strong", "title at the start", "stop the scroll"
- es: "gancho", "que enganche", "primeros segundos", "un inicio fuerte", "título al inicio", "que no deslicen"

## Use when / avoid
- Use on the line that states a pain, a surprise or a promise ("You are losing patients at 11 at night").
- Use full screen for 1.5-3 s before the person appears, or as a layer over their first shot.
- Avoid over a line with no tension (greetings, "hi, I'm..."); find a stronger line with `find_phrase` and move it to
  the front, or open with a `refs` preview of a later moment instead.

## Duration
1.5-4 s. Never more than 6 words on screen at once.

## Beats (3 s, a 6-word line in two chunks)
- 0-0.1 s: first frame already shows the first word (the cover must read).
- 0-1.2 s: chunk 1 (2-3 words), each word entering on its spoken time from `get_transcript`, 0.1 s early.
- 1.2-1.4 s: transition between chunks: the new line is revealed through the shapes of the leaving letters (a wipe inside the type)
  or slides up out of a clip line.
- 1.4-2.6 s: chunk 2 with the keyword: bigger, in the accent, or in a contrasting italic serif.
- 2.6-3 s: the type compresses toward the top (scale 0.6, y -400) and the person's shot or the next scene takes over.

## Layout
### 9:16 (1080 x 1920)
- Type block centred at y 620-1060, left and right margins 80 px; 2-3 lines; line height 0.95.
- Over a talking head: the block sits above the face (y 180-520) or on the empty side; never across the eyes.
- If the video has burned-in captions, the hook replaces them for its duration (do not show both).
### 16:9 (1920 x 1080)
- Type on the left 60 % (x 140-1150), 2 lines, the person on the right third.

## Motion
- Mask rise: each word rises 100 % of its height through a clip line, 0.32-0.4 s `power3.out`; letters stagger
  0.015-0.025 s inside long words.
- Keyword: slam from 1.3x to 1x in 0.3 s, or a 6-10 px tracking expansion over 0.5 s.
- Chunk change in 0.2-0.28 s; nothing fades slowly (no fades over 0.3 s in a hook).
- Camera: a 1.06 push across the whole hook; a 0.15 s crash-zoom into the person on the cut after it.
- Sync: every word within 0.08 s of its spoken start; measure from the word list, never by ear.

## Palette
- Light hook: the footage's lightest tone as background, ink near black, accent from the brand.
- Dark hook: near-black tinted 6-10 % toward the brand hue, white type, accent keyword.
- Keyword accent must pass 4.5:1 against the background.

## Typography
- One heavy sans for the base (weight 800-900, 120-170 px in 9:16), one contrast face for the keyword (italic serif or
  extra-condensed) at 1.1-1.3x the base size.
- Tight tracking (-2 to -4 %); no full stop after the last word.

## Sound events
`whoosh` on the chunk change, `impact` on the keyword only if it is the main hook of the video, `swoosh_up` when the
type compresses away. Words themselves make no sound (the voice carries them).

## Variations
1. **Question:** the line set as a question, the question mark arriving last and alone, 1.5x size.
2. **Strike:** a first statement appears, gets struck through on the word "but", the true line replaces it.
3. **Object hook:** one drawn object tied to the line (a phone ringing unanswered, a clock at 11:04 p. m.) with the
   type wrapped around it.

## Common mistakes
- A hook that starts on a blank frame or a fade from black: the first frame must already read.
- Too many words: more than 6 at a time and nobody reads them before swiping.
- Words appearing on a fixed rhythm instead of the speaker's timing.
- Decorative motion that does not serve the line (spinning shapes, particles around the type).
- Repeating the hook text again as captions underneath it.

# Logo reveal

The brand mark builds itself from its own parts: strokes draw, shapes fold or slide into place, the wordmark follows,
and a soft light settles on the finished logo. It signs the video in 2-4 s without saying anything new.

## Intent
- en: "logo reveal", "logo animation", "animate my logo", "brand intro", "logo at the start", "logo sting"
- es: "revelado de logo", "animar el logo", "intro con el logo", "que aparezca la marca", "logo al inicio", "cortinilla"

## Use when / avoid
- Use as a brand intro (first 2-3 s of a standalone ad), as the bridge before `end-card-cta`, or once inside a long
  video after the hook.
- Use only the real logo file the user gives (SVG first, a transparent PNG second). Split it into its own parts
  (paths, groups, letters); never redraw, re-letter, recolour or "improve" it.
- Avoid on a talking-head reel where the brand already shows in the footage and the opening seconds belong to the hook;
  avoid when there is only a low-resolution JPG (ask for the file, or use a plain fade and scale instead of assembly).

## Duration
2-4 s. Intro 2-2.5 s; outro 3-4 s, with the last 0.8-1 s held still for the trim.

## Beats (3 s)
- 0-0.1 s: first frame is the clean field with the first stroke already started (a few pixels drawn, not empty).
- 0-1.0 s: the symbol assembles: its outline strokes draw (if the mark is line-based) or its 2-5 shapes slide in from
  60-120 px away, each on its own axis, staggered 0.1 s.
- 1.0-1.3 s: the fills arrive inside the drawn outlines (opacity 0 -> 1 in 0.25 s) and the outlines fade to the fill.
- 1.3-2.0 s: the wordmark appears letter by letter through a clip line (stagger 0.03 s) or as one block rising 30 px.
- 2.0-2.6 s: the light settles: a soft radial glow behind the mark grows from 0 to 35 % opacity, or a single
  `light-sweep-reveal` pass crosses it once.
- 2.6-3.0 s: hold, fully still. An optional tagline (only if the user gave one) at 60 % under the wordmark.

## Layout
### 9:16 (1080 x 1920)
- Mark centred on x 540, optical centre at y 760 (slightly above the frame centre, clear of the caption band).
- Logo width 420-560 px for a horizontal lockup, 300-380 px for a square symbol.
- Clear space: an empty margin around the mark at least the height of its main letter (or the brand guide's value);
  nothing else inside it, no glow brighter than the mark.
### 16:9 (1920 x 1080)
- Centred at x 960, y 500; lockup width 560-720 px. As an outro, the mark may shift to x 640 so the CTA owns the right.

## Motion
- Stroke draw: dash offset from full length to 0, 0.6-0.9 s `power2.inOut`; strokes start 0.08-0.12 s apart following
  the reading order of the mark (top-left first).
- Shapes: slide 60-120 px or fold from rotateY 90 deg (perspective 1200 px) to 0, 0.5 s `power3.out`; at most one
  shape overshoots, with `back.out(1.6)`.
- Wordmark: each letter rises 100 % of its height through a clip line, 0.35 s `power3.out`.
- Whole logo: scale 0.96 -> 1.0 across the reveal; no spin, no bounce on the finished mark.
- Glow: a blurred copy of the symbol (24-40 px blur) behind it, opacity 0 -> 0.35 in 0.6 s `sine.out`.

## Palette
- The logo keeps its official colours, untouched. The field is the brand's own background colour or a near-black
  tinted 6-8 % toward the brand hue; for a dark logo, the brand's light neutral.
- The glow is the logo's lightest colour or white, never a new colour.

## Typography
- None added beyond the logo. A tagline, if given, in the brand's text face, 32-40 px, tracked caps +8 %, 60 % ink.

## Sound events
`whoosh` as the shapes arrive (one, not per shape), `pop` on the last piece locking in, `success` or nothing on the
settle. No `impact` unless this is the one big moment of the video.

## Variations
1. **Editorial line:** the brand colour as a flat field, a 2 px white hairline draws across the frame, the mark rises
   out of the line as if from behind it, the wordmark appears in the same motion.
2. **Material stamp:** the logo printed on a cream paper card tilted 12 deg in 3D; the card lands with a long soft
   shadow and straightens; the ink "presses in" (scale 1.04 -> 1 with a darker 0.2 s flash).
3. **Place sign:** the real location blurred 24 px as the set; the mark builds on a frosted glass panel, like a sign
   on the wall of the business, and a slow 1.04 push carries it.

## Common mistakes
- Redrawing or re-lettering the logo, changing its proportions, colours or spacing.
- Breaking the clear space with a tagline, a URL or a glow that crowds the mark.
- Too long: past 4 s the viewer swipes. The brand is the signature, not the content.
- Motion that fights the mark's character (a bouncy reveal on a serious law firm's logo).
- Ending on a moving frame; the last 0.8 s must be still so the outro can be trimmed.

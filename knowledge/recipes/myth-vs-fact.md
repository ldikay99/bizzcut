# Myth vs fact

A common belief appears on a card tagged "MYTH", a line strikes through it, and the card flips to show the fact. The
reveal only works if the fact is true and backed: the user gives the source, the scene shows it.

## Intent
- en: "myth vs fact", "myth vs reality", "people think...", "that's a lie", "debunk", "the truth is"
- es: "mito vs realidad", "mito o verdad", "la gente cree que...", "eso es mentira", "desmentir", "la verdad es"

## Use when / avoid
- Use when the speaker states a belief and then corrects it: "everyone says you need X; actually...".
- Use for educational content: coaches, clinics, accountants, teachers; 1-3 myths per video.
- Avoid when the user cannot back the fact (a study, an official guideline, their own records). Health, nutrition,
  money and legal facts need a source the user names; if there is none, ask or drop the take. Never present a
  personal opinion or a treatment result as a general fact; never promise a cure.
- Avoid ridiculing people who hold the myth.

## Duration
4-9 s as a support take; the myth must be readable for 1.2 s before the strike.

## Beats (7 s support take)
- 0-0.5 s: the myth card rises with a "MYTH" tag; the myth text (the speaker's words, 4-10 words) in quotes.
- 0.5-2.0 s: the card holds with a slow 1.02 drift; the tag pulses once at 1.8 s.
- On the correcting word ("but", "actually", "false"): the strike line draws through the text in 0.3 s; the text drops
  to 50 %.
- 0.2 s later: the card flips on its vertical axis (0.6 s); the back side shows the "FACT" tag in the success colour.
- On the fact's first key word: the fact text rises (6-14 words); a source line fades in under it (22-24 px, "Source:
  <what the user gave>").
- 5.8-7 s: calm hold on the fact; the source stays visible to the end.

## Layout
### 9:16 (1080 x 1920)
- Card x 110-970, y 360-1100, 40 px radius, 72 px padding. Tag pill at the top left inside the card, 30 px caps,
  120 x 52 px. Text 54-64 px, 3-4 lines, left aligned.
- Source line inside the card at its bottom (y 1030), 24 px at 65 %.
- Over a talking head: the card shrinks to x 90-720, y 200-760 on the empty side.
### 16:9 (1920 x 1080)
- Card x 760-1700, y 160-860; the person on the left; text 52 px.

## Motion
- Card entrance: rise 50 px + fade 0.5 s `power3.out`; tag pops 0.1 s later `back.out(1.8)`.
- Strike: a 6 px line drawn left to right with a slight -2 deg slant, 0.3 s `power2.inOut`, per text line, staggered
  0.08 s.
- Flip: rotationY 0 -> 180 deg, 0.6 s `power3.inOut`, perspective 1400 px; at 90 deg the front hides and the back
  shows (two faces, backface hidden); a 1.06 scale peak at mid-flip.
- Fact text: words rise 24 px staggered 0.04 s, 0.35 s `power3.out`.
- Camera: a 1.03 push across the take; no shake on the strike.

## Palette
- Myth side: a muted neutral card (paper or 6 % white glass), the "MYTH" tag in a warning tone at 85 %.
- Fact side: white or the brand colour, the "FACT" tag and a 4 px left rule in the success colour.

## Typography
- Myth text in an italic serif 54-60 px (it reads as a quote); fact text in sans 56-64 px weight 700.
- Tags in condensed caps 28-30 px with 8 % tracking; translated into the video's language.

## Sound events
`swoosh_down` on the strike, `whoosh` on the flip, `pop` on the "FACT" tag. Use `success` only once per video, on the
main fact.

## Variations
1. **Stamp:** no flip; a "MYTH" stamp lands over the card at -10 deg, then the card slides away to the left revealing
   the fact card beneath it, already in place.
2. **Split scale:** the myth on the top half, faded; the fact grows from the bottom half and pushes the myth out of
   the frame upward on the correcting word.
3. **Editorial page:** the myth set in a big italic serif across a flat brand field; the strike becomes a thick
   marker swipe in the warning tone; the fact types in below in tracked caps with the source as a footnote.

## Common mistakes
- A fact without a source the user gave, or a source invented to look solid.
- Health claims stated as guarantees ("cures", "always works"); keep the user's exact, sourced wording.
- The strike landing before the speaker says it is false.
- Myth and fact both on screen at full strength: the viewer cannot tell which one to believe.
- Mocking the audience ("only fools think...").

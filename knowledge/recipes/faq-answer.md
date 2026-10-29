# FAQ answer

A question appears the way people really ask it (typed into a search bar or sent as a chat), then an answer panel opens
like an accordion with up to three short points, the keyword highlighted.

## Intent
- en: "frequently asked questions", "FAQ", "people always ask me", "a question I get a lot", "answer this question"
- es: "preguntas frecuentes", "FAQ", "siempre me preguntan", "una pregunta que me hacen mucho", "responde esta pregunta"

## Use when / avoid
- Use when the speaker reads or paraphrases a question and answers it in 1-3 points (prices policy, schedules, how
  long, whether it hurts, whether it works for my case).
- Use one question per take; a video with several questions chains several takes with the same look.
- Avoid when the question comes from a specific viewer's comment (use `comment-answered.md`), when the answer is a
  long story, or when the answer would need numbers or promises the user has not confirmed.

## Duration
5-10 s as a support take; the question needs 1.5 s alone before the answer opens.

## Beats (7.5 s support take)
- 0-0.4 s: an empty search bar rises with a placeholder ("Ask a question") and a blinking caret.
- 0.4-1.6 s: the question types in, on the speaker's words when they read it; otherwise at 0.03 s per character.
- 1.6-2.1 s: a tap on the search icon; the bar slides up 160 px and becomes the header of an accordion row with a
  chevron.
- On the first answer word (about 2.3 s): the chevron rotates 180 deg; the panel opens downward; point 1 rises.
- On each next point's word (about 3.8, 5.2 s): point 2, point 3; one keyword per point gets a highlighter sweep.
- 6.4-7.5 s: calm hold, the full answer readable.

## Layout
### 9:16 (1080 x 1920)
- Search bar x 90-990, y 520-640 (120 px tall, 60 px radius), question 36-40 px, a 40 px search icon on the right at
  x 900; after it moves up, the bar sits at y 300-420.
- Answer panel x 90-990 from y 440, opening to at most y 1260; points 40-44 px, one or two lines each, a 16 px bullet
  dot in the accent, 56 px between points.
- Chat version: the question as a received bubble at y 400, the answer as the accordion card attached below it.
### 16:9 (1920 x 1080)
- Bar x 660-1760 at y 160; panel below to y 860; the person on the left third.

## Motion
- Bar: rise 40 px + fade 0.45 s `power3.out`; caret blinks 0.5 s on / 0.5 s off by sets.
- Typing: characters set one by one; the caret moves with them; long questions over 60 characters paste in at once.
- Bar to header: y -160 in 0.45 s `power2.inOut`; the background behind it dims 20 % to focus.
- Accordion: panel height grows from 0 by a clip reveal (not a squash of the text), 0.45 s `power3.out`; chevron
  rotates 0.3 s.
- Points: rise 24 px + fade 0.35 s `power3.out`; highlighter: a 60 % opacity accent band grows left to right behind
  the keyword, 0.3 s `power2.out`, 0.2 s after the point lands.

## Palette
- Bar and panel in white or 7 % white glass on a Field base from the footage; ink at 90 %; the accent for bullets
  and the highlighter.
- The highlighter band must keep the keyword's contrast at 4.5:1; use a light tint of the accent behind dark ink.

## Typography
- Question in sans 36-40 px weight 600, sentence case with the question mark (and the opening mark in Spanish).
- Points in sans 40-44 px weight 700, 3-8 words each, taken from the answer the speaker gives.

## Sound events
`typing` once for the question (with its duration), `tap` on the search icon, `swoosh_down` as the panel opens, `pop`
on the first point only.

## Variations
1. **Index card:** a Material look: a cream index card with the question handwritten-style on its front; it flips up
   like a notebook page to reveal the answer written underneath, points ticked with pencil strokes.
2. **Stacked accordion:** three questions visible as closed rows; the one being answered opens while the others stay
   closed at 50 %, so the viewer sees "this is one of several" and what comes next.
3. **Big question:** the question set huge (90-110 px) on a flat brand field, then it shrinks into a small header and
   the three points slide up as large type lines, one per beat, no UI chrome.

## Common mistakes
- More than three points, or points as full sentences.
- A search bar or chat that copies a real platform's interface or logo.
- The answer opening before the question is readable.
- Highlighting more than one word per point.
- Promising things in the answer the user has not confirmed (prices, durations, results).

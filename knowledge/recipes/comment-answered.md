# Comment answered

A real viewer comment is pinned on screen in a generic comment card, and the video answers it: a "replying to" chip
ties the speaker to the comment, then the answer's key point lands under it. It turns a question from the audience
into the reason for the video.

## Intent
- en: "reply to this comment", "answering your comments", "someone asked", "a follower asked me", "you asked"
- es: "respondo este comentario", "respondiendo sus comentarios", "alguien preguntó", "un seguidor me preguntó",
  "me preguntaron"

## Use when / avoid
- Use when the video opens with or is built around a comment the user really received, and the user has permission
  to show it (or it is public and the handle is reduced).
- Use as the hook: the comment card in the first 0.3 s, so the first frame already says what the video answers.
- Avoid inventing comments, editing a comment's meaning, or showing a full handle or profile photo. Avoid when the
  question is general (use `faq-answer.md`). Avoid hostile comments unless the user wants to answer one calmly.

## Duration
3-6 s for the pinned card at the start; an optional 2-4 s answer card later on the key sentence.

## Beats (5 s at the start of a reel)
- 0 s: the card is already on screen (first frame readable): avatar disc, reduced handle, the comment text.
- 0-0.6 s: a soft 1.04 -> 1 settle of the card and a 0.3 s highlight sweep over the comment text.
- 0.6-1.2 s: a "replying to <initial>." chip pops above the card.
- On the speaker's first answer word (about 1.4 s): the card shrinks to 0.7 and moves to the top corner; it stays as
  a reminder while the speaker talks.
- On the answer's key sentence (about 3.5 s): a reply line draws from the card down to a small answer card with 3-7
  words in the speaker's wording.
- 4.4-5 s: the answer card holds; both cards leave together (up 40 px + fade 0.35 s) or stay pinned for the take.

## Layout
### 9:16 (1080 x 1920)
- Full card x 90-940, y 260-620, 32 px radius: avatar disc 72 px at x 130 (an initial letter, never the real photo),
  handle 26 px weight 700, a time label "2 d" 22 px at 60 %, comment text 36-40 px, up to 3 lines.
- Chip 300 x 56 px at x 90, y 190, 24 px.
- Pinned state: card scale 0.7 at x 80-675, y 160-410, clear of the face (check with `grab_frame`).
- Answer card x 120-900 at y 980-1200, 40-48 px; above the caption band.
### 16:9 (1920 x 1080)
- Card at x 140-940, y 120-420 with the person on the right half; pinned at 0.6 in the top left.

## Motion
- Highlight sweep: a 30 % white band moves across the text in 0.3 s `power2.inOut`.
- Chip: scale 0.8 -> 1 `back.out(1.8)` 0.3 s.
- Pin: scale 1 -> 0.7 and move 0.5 s `power2.inOut`, a shadow tightening from 40 px to 20 px blur.
- Reply line: an L-shaped 3 px line draws from the card's bottom edge 0.4 s `power2.out`; the answer card rises 40 px
  + fade 0.45 s `power3.out` at its end.
- Camera: the talking head pushes 1.03 -> 1.06 underneath.

## Palette
- Card in white with ink at 90 % on dark footage, or 8 % white glass with white text on light footage; the avatar disc
  in a neutral tint from the footage; the chip in the brand accent.
- The handle reduced: first letter plus a dot ("M."), or the handle blurred 8-12 px; never a readable full handle.

## Typography
- A neutral sans for the whole card (not a platform's typeface); handle weight 700, comment weight 500, 36-40 px.
- Answer card in the video's caption family, weight 800.

## Sound events
`notify` on the first frame only if the take starts after other footage (none on frame 0 of a reel), `pop` for the
chip, `swoosh_up` on the pin, `card_land` for the answer card.

## Variations
1. **Sticky note:** a Material look: the comment written on a paper note taped to a cork board behind the speaker; the
   answer is a second note pinned over its corner.
2. **Editorial quote:** the comment set large in an italic serif on a flat brand field with oversized quote marks and
   a small tracked caps credit ("a viewer"); the speaker appears in a circle cut-out that slides in beside it.
3. **Thread:** the comment and two or three real related comments stack as a short thread; the one being answered
   lights up while the others dim to 40 %, then a reply bubble from the business closes the thread.

## Common mistakes
- Invented or "improved" comments; use the exact text the user gives, with permission.
- A readable full handle or a real profile photo.
- A pixel copy of a platform's comment UI (its icons, colours, typeface).
- The card covering the face or staying full size the whole video.
- Answer text that is not what the speaker says.

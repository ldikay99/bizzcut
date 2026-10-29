# End card CTA

The last 3-5 seconds: the brand, ONE action the viewer can take now, and where to take it. A button pulses once or
twice on the spoken call to action, and everything sits clear of the platform's own buttons.

## Intent
- en: "call to action", "end card", "ending", "tell them to comment", "book now at the end", "closing screen"
- es: "llamado a la acción", "cierre", "pantalla final", "que comenten", "agenda al final", "cómo contactarnos"

## Use when / avoid
- Use at the end of every ad and most reels, when the speaker says the action ("comment PLAN", "book at...",
  "write to us on WhatsApp") or when the user asks for a closing screen.
- One action only. If the speaker says two, show the one the user wants measured; the other goes in the description.
- Avoid repeating a CTA already given in the middle of the video with a different action; avoid a CTA over the
  speaker's last sentence when that sentence is the punch line (let it land, then the card).

## Duration
3-5 s; the action must be readable for at least 2 s; the last 1 s calm.

## Beats (4 s)
- 0-0.5 s: the person's shot blurs 0 -> 18 px and dims 30 %, or a `dip` to the brand field.
- 0.4-1.0 s: brand mark (small, from `logo-reveal` if it played before) settles at the top of the card.
- 1.0-1.6 s: the action line rises, on its spoken word: "Comment PLAN", "Book your appointment".
- 1.6-2.2 s: the button or keyword chip pops in; the "where" line below it: the handle, a short link or a phone in
  the local format (`+57 3xx xxx xxxx`, written as the user gives it).
- 2.2-3.0 s: the button pulses (1 -> 1.06 -> 1, 0.5 s), once on the keyword, a second time 0.8 s later at most.
- 3.0-4.0 s: still hold. A thin progress line may run under the button as a quiet timer.

## Layout
### 9:16 (1080 x 1920)
- Card column x 120-900 (the right 140 px stays free for platform buttons), content y 420-1220.
- Brand mark at y 460, 220-300 px wide; action line at y 700-840, 64-84 px; button at y 940, 560 x 120 px, radius
  60 px; "where" line at y 1110, 34-40 px.
- Bottom 300 px and the caption band stay empty: the platform description sits there. If captions run under the card,
  the card ends by y 1260.
### 16:9 (1920 x 1080)
- Card on the left 60 % (x 160-1100), the person on the right third still visible and unblurred; or full-frame card
  for a YouTube end screen, leaving x 1200-1800, y 200-800 free if the platform overlays end-screen tiles there.

## Motion
- Card elements: rise 40 px + fade, 0.45 s `power3.out`, stagger 0.12 s, in reading order.
- Button: pop from 0.85 with `back.out(1.8)`, 0.4 s; pulses as scale keyframes 1 -> 1.06 -> 1, `sine.inOut`; a ring
  expands from the button edge 0 -> 24 px and fades, 0.6 s, with each pulse.
- Keyword ("PLAN"): set inside the button in tracked caps; it may type in at 0.08 s per character if it is short.
- No exit: the video ends on this card.

## Palette
- Brand field or the blurred last shot of the person; card at 6-8 % white (dark looks) or flat white (light looks).
- The button in the brand accent with the text at 4.5:1 or better; the "where" line in white at 85 %.

## Typography
- Action line: the video's display face, weight 800, 64-84 px, tight tracking (-2 %).
- Button text: sans 40-48 px weight 700, caps tracked +6 % for a keyword.
- Handle, link or phone: tabular figures, 34-40 px, weight 600.

## Sound events
`pop` on the button, `click` on the first pulse, `success` only if the action is a payoff ("booked"). Nothing in the
last 1 s.

## Variations
1. **Comment keyword:** a drawn comment field with the keyword typed into it and a send arrow; the keyword fills the
   frame for 0.6 s, then shrinks into the field.
2. **Phone in hand:** a drawn phone with the chat open at the business's number, the first message prefilled; the
   send button pulses instead of a card button.
3. **Editorial stack:** the brand colour flat, three short lines in tracked caps stacked by hairlines (WHAT, WHERE,
   WHEN), the action in an oversized thin serif.

## Common mistakes
- Two or three actions ("follow, comment, share, visit"): none gets done.
- The handle, link or button under the platform buttons on the right or the description at the bottom.
- A phone or link the user did not give, or written in another country's format.
- A pulse that never stops; one or two pulses, then still.
- The card arriving before the speaker says the action; it lands on the word.

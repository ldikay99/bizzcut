# Offer card

An offer shown without prices: what is included, under what condition, until when, and what to do. The value is in
the items, not in a big number, and the urgency is only the deadline the business really set.

## Intent
- en: "promo", "special offer", "what's included", "this month only", "first visit offer", "package"
- es: "promoción", "oferta especial", "qué incluye", "solo este mes", "primera visita", "paquete"

## Use when / avoid
- Use when the speaker describes a package, a welcome offer, a seasonal promotion or a bundle, and the user gives the
  items, the condition and the deadline.
- Use when the user prefers not to show prices on social media (common for clinics and professional services), or
  when the price varies per client.
- Avoid fake scarcity ("only 3 left", "ends tonight") that the user did not state, struck-through "before" prices that
  never existed, and words like "free" unless the user confirms it.

## Duration
4-8 s as a support take; up to 10 s standalone.

## Beats (7 s, four items)
- 0-0.2 s: first frame: the offer title on its card ("Paquete primera visita"), so the cover reads.
- 0.2-0.8 s: the card settles; a small condition tag pops on its top edge ("PRIMERA VISITA" / "ESTE MES").
- 0.8-3.6 s: the items enter as rows, one per spoken item, each with a check that draws as the row lands; 0.4-0.7 s
  between rows, following the speaker.
- 3.6-4.6 s: the deadline strip slides in under the items ("Hasta el 30 de nov").
- 4.6-6.0 s: the CTA button rises below the card ("Agenda tu cita", with the user's real channel), one soft glow
  pulse.
- 6.0-7.0 s: fine print fades in at the bottom of the card if the user gave it; hold.

## Layout
### 9:16 (1080 x 1920)
- Card x 100-980, y 220-1120, radius 32 px, padding 56 px. Condition tag 40-48 px tall, centred on the top edge.
- Title 56-72 px, two lines max. Item rows 84-96 px apart: check 40 px, item text 32-36 px, 3-5 rows.
- Deadline strip full card width, 72 px tall, 28-30 px text, inside the card bottom. Fine print 22-24 px at 60 %,
  max two lines, under the strip.
- CTA button x 220-860, y 1160-1270, radius 56 px, 34 px text. Nothing in the caption band.
### 16:9 (1920 x 1080)
- Card on the left two thirds (x 160-1100), items in one column; CTA under the card or on the right third beside the
  person.

## Motion
- Card: rise 50 px + fade, 0.5 s `power3.out`; tag pop 0.35 s `back.out(2)`.
- Rows: x -30 -> 0 + fade, 0.4 s `power2.out`; the check strokes in by dash offset 0.2 s, 0.1 s after the row.
- Deadline strip: wipe in from the left, `clip-path` 0 -> 100 %, 0.4 s `power2.out`.
- CTA: rise 30 px 0.45 s `power3.out`; glow 0 -> 24 px -> 12 px over 0.8 s, once (no endless pulsing).
- Camera: push 1.03 -> 1.05; a 20 px drift down toward the CTA when it appears.

## Palette
- Card in cream or white on a field tinted from the footage, ink text; checks and CTA in the brand accent; the
  deadline strip in a darker tint of the accent with white text. No red "sale" styling unless it is the brand's own.

## Typography
- Title in the video's display face, weight 800. Items in a sans 32-36 px weight 600. Fine print in the same sans
  22-24 px, regular. Dates in the local format ("hasta el 30 de nov"), the channel and phone in the market format.

## Sound events
`card_land` for the card, `pop` for the condition tag, `tick` per check (thinned after the third), `pop` for the
deadline strip, `tap` on the CTA only if a finger or cursor presses it.

## Variations
1. **Unboxing:** a box opens and the included items rise out of it one by one as drawn icons with labels, then settle
   in a row; the condition and deadline printed on the lid.
2. **Editorial:** the brand colour as a flat field, the items as a large numbered list in thin serif numerals ("01" to
   "04"), hairline rules, the deadline set in tracked caps at the foot like a poster's date.
3. **Place:** the business's own space blurred 24 px as the set, a frosted card, each item pointing to where it happens
   in the space (the chair, the treatment room) with a short leader line.

## Common mistakes
- Scarcity, prices or "free" that the user did not state.
- More than 5 items; the card becomes small print at phone size.
- A deadline without a date ("for a few days"), or a date in another market's format.
- The CTA under the platform buttons (right 140 px, bottom 300 px) or in the caption band.
- Fine print invented to look official; show it only when the user gives it, verbatim.

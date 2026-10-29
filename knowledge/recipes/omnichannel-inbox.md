# Omnichannel inbox

Messages from every channel the business uses travel into one inbox and each one gets answered, at any hour. The take
ends on a real outcome (an appointment, an order), not on the inbox.

## Intent
- en: "omnichannel", "all channels in one place", "answers WhatsApp and Instagram", "24/7 agent", "never miss a message"
- es: "omnicanal", "todos los canales en un solo lugar", "responde WhatsApp e Instagram", "agente 24/7",
  "no se pierde ningún mensaje", "atiende de noche"

## Use when / avoid
- Use when the speaker names channels or says the business answers at all hours, for clinics, shops, coaches, agencies.
- Use the channels the business really has (ask or read them from the footage); 3-5 channels.
- Avoid when the video is about one channel only (use `phone-conversation`) or when the product does not answer by
  itself (then show a shared inbox with a person replying, without "agent" claims).

## Duration
6-14 s as a support take; up to 20 s standalone.

## Beats (10.7 s support take, two halves)
- 0-0.6 s: the channel icons pop in on a row, 0.12 s apart.
- 0.6-1.4 s: one inbox card rises below them; header "AI agent - <business>", status "online, replies instantly".
- 1.4-2.0 s: dotted lines draw from each icon down into the inbox (0.6 s, staggered 0.08 s).
- 2.0-3.5 s: a coloured dot travels each line into the inbox, twice; a row appears per message (first name + a real
  kind of question), then its "answered" chip.
- 3.5-4.4 s: a ring sweeps around a "24/7" badge on the word "24/7"; the badge pulses 1.12.
- 4.4-4.9 s: the whole first half leaves upward (0.45 s `power2.in`).
- 4.9-10.7 s: second half, a phone: the night time stamp ("11:04 p. m."), the question bubble, typing dots, the
  answer, two time-slot chips, the patient's choice, and the confirmation card "appointment booked" on the last word.
  Hold the confirmation 0.8 s.

## Layout
### 9:16 (1080 x 1920)
- Channel row at y 300, icons 132 px with 40 px radius, labels 25 px below them; inbox card x 90-990 from y 640, rows
  70-80 px high, 24 px text.
- Phone 680 x 1150 at x 200, y 150; bubbles 27 px text, 84 % max width; confirmation card overlaps the phone's lower
  edge by 40 px so it reads as "outside the chat".
- Caption band free; the keyword ("omnichannel", "24/7") may go big at y 1450-1550 in the brand colour, as the video does.
### 16:9 (1920 x 1080)
- First half: icons in a column at x 280, inbox at x 620-1300; second half: phone on the right third, the time stamp and
  the confirmation on the left.

## Motion
- Icons: `back.out(1.7)` from scale 0.8 and y +40, 0.5 s.
- Travelling dots: the path sampled into 16 keyframes with an ease-in (`(k/15)^1.6`) so they accelerate into the inbox;
  0.75 s per trip.
- Rows: x -30 to 0, 0.4 s `power2.out`, every 0.35 s; chips 0.3 s `back.out(2)`, 0.35 s after their row.
- Bubbles: rise 20 px and scale from 0.96, 0.3 s; typing dots for 0.5-0.8 s before each agent reply; the chat scrolls
  up by setting its offset when the newest bubble would pass y 1050.
- Camera: a 1.03 push over the phone half.

## Palette
- Field look: a dark tint of the footage's dominant colour (plum for a pink clinic), cards at 5 % white, the brand pink
  as accent, a calm green for "answered" and "booked".
- Channel icons keep their recognisable hue on a rounded tile; everything else follows the brand.

## Typography
- UI: a neutral sans, 24-28 px, weight 500-700; names bold, message text regular.
- The time stamp: tabular figures 44-56 px; the local format (`11:04 p. m.`).
- Keyword under the caption line: the video's display face, 110-140 px.

## Sound events
`pop` per channel icon (first three), `message_in` per row, `tick` per answered chip (thinned), `typing` before each
reply, `message_out` per agent bubble, `tap` on the chosen slot, `success` on the confirmation.

## Variations
1. **Editorial:** the brand pink as a flat field, a big thin "01", channels as a numbered list with "connected" tags,
   a 24-hour ruler with tick marks instead of the ring, the night time as a huge serif numeral on a lilac panel.
2. **Material:** wooden slats as the set, cream physical cards for the inbox and channels with 3D tilt and long
   shadows, a flip clock rolling from day to night, the phone tilted 10 deg in depth.
3. **Place:** the clinic's own reception blurred 24 px, frosted white cards, a day-to-night slider on the inbox with a
   message counter climbing, the phone floating to one side.

## Common mistakes
- Channels the business does not use, or third-party logos drawn in detail instead of simple recognisable tiles.
- Ending on the inbox: the payoff is the outcome (booked, ordered), on the last word.
- Message text in another country's style (names, times, currency). Match the market of the video.
- Lines that end at the centre of an icon instead of its edge.
- More than 3 rows: the inbox becomes a wall of text at phone size.

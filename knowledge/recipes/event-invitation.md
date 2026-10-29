# Event invitation

An invitation in four answers: what it is, when, where and how to sign up. The date is the big type, the details sit
on a ticket-shaped card with a perforation line, a small drawn map shows the place, and the take ends on the sign-up.

## Intent
- en: "invite people", "event", "workshop", "you are invited", "save the date", "sign up", "join us"
- es: "invitar", "evento", "taller", "estás invitado", "reserva la fecha", "inscríbete", "te esperamos"

## Use when / avoid
- Use for workshops, open days, launches, talks, classes, tastings, community meetings, live sessions online.
- The user gives the event name, date, time, place (or link type for online), and how to sign up; the take shows only
  those facts. A price only when the user gives it.
- Avoid inventing a speaker list, a capacity ("only 20 seats") or a dress code; avoid stock crowd photos.

## Duration
5-9 s as a support take; 8-12 s standalone.

## Beats (8 s)
- 0-0.2 s: first frame: the event name already set as a headline, so the cover reads.
- 0.2-1.6 s: what: the headline settles and a one-line description rises below it (5-8 words, the speaker's words).
- 1.6-3.2 s: when: on the word that names the day, the date slams in huge ("14 NOV" or "SÁB 14"), the time in a smaller
  line beneath it.
- 3.2-3.8 s: the date shrinks into the left stub of the ticket card, which slides up to hold it.
- 3.8-5.4 s: where: the ticket's main part shows the place name and address; a mini map in the corner draws two
  streets and drops a pin on the word that names the place.
- 5.4-7.0 s: how: the stub tears along the perforation (moves 30 px and rotates 4 deg) and an RSVP button appears under
  the ticket ("Inscríbete en el link de la bio", or the user's channel), tapped once on the word.
- 7.0-8.0 s: hold on the ticket and button.

## Layout
### 9:16 (1080 x 1920)
- Headline at y 220-420, 84-110 px, two lines max. Big date centred at y 640-860, 220-280 px.
- Ticket x 90-990, y 560-1060, radius 28 px, with two half-circle notches (40 px) on the top and bottom edges at
  x 360, and a dashed perforation line (8 px dashes, 8 px gaps, 3 px) joining them. Stub x 90-360 holds the date
  (day 120 px, month 40 px caps); main part x 380-960 holds place 40 px, address 28 px, time 28 px.
- Mini map 220 x 220 px in the ticket's lower right corner, radius 16 px. RSVP button y 1120-1240, 560 px wide.
### 16:9 (1920 x 1080)
- Ticket horizontal, x 180-1260, y 340-740; the big date on the left before it docks; RSVP button on the right third
  or under the ticket; the person on the right third if present.

## Motion
- Headline: words rise through a clip line, 0.35 s `power3.out`, 0.06 s stagger.
- Date slam: scale 1.3 -> 1, 0.35 s `power3.out`; then into the stub: a 0.6 s `power3.inOut` move and scale to 0.45.
- Ticket: rise 60 px + rotation -3 -> 0 deg, 0.55 s `back.out(1.4)`.
- Mini map: streets draw by dash offset 0.4 s; pin drops 60 px with `back.out(2)`, 0.35 s.
- Stub tear: x +30 px, rotate 4 deg, 0.3 s `power2.out`; just before it, the perforation dashes brighten in sequence
  (0.02 s apart).
- Button: pop `back.out(1.8)` 0.4 s; tap: scale 0.94 for 0.1 s and back. Camera: push 1.03 -> 1.06.

## Palette
- Ticket in cream or white on the brand field, ink text; the stub in the brand accent with cream type. Or the Place
  look: the venue blurred as background if the footage shows it.

## Typography
- Headline and date in the video's display face, weight 800, tight tracking; the date in tabular figures.
- Details in a sans 28-40 px. Date, time and address in the local format (`sáb 14 de nov`, `4:00 p. m.`).

## Sound events
`impact` on the date only if it is the main moment of the video (otherwise `pop`), `card_land` for the ticket, `pop`
for the pin, `paper` on the stub tear, `tap` on the RSVP button.

## Variations
1. **Editorial poster:** the brand colour as a flat field, the event set as a typographic poster (huge date, hairline
   rules, small caps details), the poster rising like a printed sheet, no ticket.
2. **Material:** a physical invitation card on a table pulled out of an envelope, embossed date, the map a folded
   paper insert that opens; long soft shadows, 10 deg tilt.
3. **Phone calendar:** an "add to calendar" moment on a drawn phone: the event card fills in field by field, the day
   lights up in a month view, the reminder banner slides down.

## Common mistakes
- Missing one of the four answers (usually where or how to sign up).
- Date or time in another market's format, or a weekday that does not match the date.
- Invented scarcity, speakers or prices.
- The mini map at a size where the streets cannot be read; two streets and a pin are enough.
- The RSVP placed in the caption band or under the platform buttons.

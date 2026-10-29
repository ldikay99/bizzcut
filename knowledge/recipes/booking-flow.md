# Booking flow

From a request to a confirmed appointment: the question arrives, a week calendar draws itself, the free slots glow, one
is chosen, and a confirmation card lands with its reminder. The take always ends on the success, never on the calendar.

## Intent
- en: "show the booking", "schedule appointments", "the agenda fills itself", "book a slot", "online booking"
- es: "muestra cómo se agenda", "agendar citas", "la agenda se llena sola", "reservar un turno", "reservas en línea"

## Use when / avoid
- Use when the business books time: clinics, salons, consultants, gyms, restaurants, classes; and the speaker says
  "book", "schedule", "appointment", "agenda".
- Use the business's real hours and real kinds of service (ask or read them from the footage or the website).
- Avoid when the business sells without appointments (use `lead-pipeline` or `phone-conversation`), or when the user
  wants to show a specific calendar product's screens (rebuild it with `app-demo-recreated`).

## Duration
5-10 s as a support take; 12 s standalone with the request shown as a chat.

## Beats (8 s)
- 0-0.6 s: the request card already on screen: a short bubble or card with a first name and the real service
  ("Laura: do you have a cleaning on Thursday?").
- 0.6-1.8 s: the week calendar draws: the 7 day columns rise staggered 0.06 s, the hour lines draw left to right 0.5 s,
  busy blocks fill in grey (from the business's typical load, no names).
- 1.8-2.8 s: on "free" or "available": 3-4 free slots glow in the accent, each pulsing once (scale 1 -> 1.05 -> 1)
  0.12 s apart.
- 2.8-3.8 s: the choice: a tap ring on one slot (on the speaker's word for the time), the slot fills solid, the other
  glows fade.
- 3.8-5.6 s: the confirmation card rises over the calendar: service, day, date, time, place; a check draws 0.3 s.
- 5.6-7 s: a reminder chip slides from the card ("Reminder: the day before, 9:00 a. m.") and a small bell rings once.
- 7-8 s: hold the confirmation; the calendar behind at 60 % and blurred 8 px; calm.

## Layout
### 9:16 (1080 x 1920)
- Request card at y 160-300, x 90-990. Calendar card x 72-1008, y 340-1240: header with month and week (30 px), day
  columns 120 px wide, hour rows 72 px (08:00-18:00 in the visible window, scrolled by offset if the day is longer).
- Confirmation card 820 x 420 centred at y 780, overlapping the calendar; reminder chip 640 x 88 at y 1120.
### 16:9 (1920 x 1080)
- Calendar on the right 60 % (x 760-1800), request and confirmation stacked on the left (x 160-680).

## Motion
- Columns: rise 30 px + fade, 0.4 s `power3.out`, stagger 0.06 s; hour lines draw with a 0.5 s stroke.
- Busy blocks: scaleY from 0 at their top, 0.25 s, stagger 0.03 s; they are grey, never named.
- Free slots: glow = a 12 px outer shadow in the accent at 45 %, plus a 1 px accent border; pulse once each.
- Tap: a ring 0 -> 80 px over 0.35 s; the slot fills 0.15 s after.
- Confirmation: rise 60 px from below the calendar, 0.5 s `back.out(1.6)`; the calendar blurs 0 -> 8 px meanwhile.
- Camera: 1.03 push across the take; a 1.08 push to the confirmation in its last 2 s.

## Palette
- Calendar on a white or pale card with ink at 85 %, busy blocks at 12 % ink, free slots in the brand accent, the
  confirmation check and card edge in the success colour. Background: the Field or Place look of the video.

## Typography
- UI sans, 24-28 px for hours and days, 30-36 px for the confirmation lines, the time in tabular figures 44-56 px.
- Local formats: day names and dates in the market's language and order (`jue. 14 nov.`), the time in its format
  (`3:30 p. m.` or `15:30`, whichever the market uses), the address as the business gives it.

## Sound events
`message_in` for the request, `tick` for the first column lines (thinned), `pop` per glowing slot (first three),
`tap` on the choice, `card_land` for the confirmation, `success` on its check, `notify` once for the reminder chip
unless it falls in the last 1 s.

## Variations
1. **Paper agenda:** Material look; a ring-bound paper planner open on a desk, the week drawn in ink, a pen circles
   the slot and writes the name, a cream confirmation card slides out from under the planner.
2. **Day dial:** a round 12-hour dial instead of a grid; busy arcs in grey, free arcs glowing; the choice is a hand
   that sweeps to the slot; the confirmation card appears in the dial's centre.
3. **Chat-first:** the request and the choice happen in a chat (see `phone-conversation`); the calendar is a slim
   strip of 7 days above the phone where the slot lights up as it is chosen.

## Common mistakes
- Ending on the calendar: the payoff is the confirmation card.
- Another country's date and time formats, or hours the business does not open.
- Client names or medical details in the busy blocks. Grey blocks only.
- A month view at phone size (unreadable). One week, or one day.
- All slots glowing at once with no choice: the viewer never sees a booking happen.

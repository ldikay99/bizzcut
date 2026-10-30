# Notifications pouring into a phone

Sales, leads or payments arriving on a real-looking iPhone lock screen one after another, each with its icon and sound,
the newest on top and the older ones folding into a stack, while a counter widget under the time climbs. Template
`phone-notifications` (kit part `phone`).

## Intent
- "my phone does not stop", "orders coming in", "leads arriving all day", "payments while I sleep", "results of the
  campaign", "notifications of sales"

## Use when / avoid
- Use when the speaker describes results arriving (orders, leads, bookings, payments, messages) because of the product.
- Avoid when the notifications are the problem (too many, chaos: `notification-storm`), for one conversation
  (`phone-chat-assistant`) or one decision (`phone-approval`).

## Duration
5-14 s; 8 s typical; 3-8 notifications.

## Beats (8 s, 6 notifications)
- 0-0.7 s: the lock screen in frame from the first frame with the counter widget under the time (icon, value, label).
- 0.7-5.6 s: the notifications arrive, the gaps shrinking slightly (power 0.85): 1.25 s, 1.0 s, 0.9 s, 0.9 s, 0.85 s;
  each one springs in on top, the others move down, the counter steps +1 with a pop 0.12 s after each arrival.
- From the fifth (at 580 px wide), the oldest fold into a stack under the last full card: 2 visible edges, 9 pt apart.
- 6.5 s: the counter widget pulses (scale 1.1, brighter glass) on the payoff; calm to the end.

## Layout
### 9:16 (1080 x 1920)
- Phone 580 px wide at x 250, y 104 (to y 1313); the stack from device y 322 down to 132 pt above the bottom, so the
  flashlight and camera buttons stay clear.
- Each notification: app icon 38 pt, app name 650, a bold title line and one text line (3 at most), "now" on the right.
### 16:9 (1920 x 1080)
- The template draws 9:16 only (in a 16:9 project its design is scaled to the frame height); for a real wide layout,
  build the scene from the kit part. A phone 470 px wide on the right third; a big running total or the speaker on the left.

## Motion
- Arrivals `back.out(1.5)` 0.5 s from 24 px above and scale 0.92; the stack `power3.out` 0.45 s; the stacked cards at
  scale 0.95 / 0.90 and 82 % / 64 % opacity; counter steps as sets with a `back.out(2)` pop from 1.18.

## Palette
- Wallpaper from the palette (default) or one of the gradients; frosted light cards; our icons per kind (cart orange,
  user grey, dollar green, calendar red, mail blue).

## Typography
- System-like sans (the kit's Inter): app name and title 650, text 450, the widget value 700 at 30 pt with tabular
  figures.
- Order numbers, amounts and names only as the user gives them, in the market's format.

## Sound events
`notify` per arrival (the first three at full level, the rest -5 to -10 dB so the counter carries the rhythm),
`success` on the counter pulse. The counter steps are silent (the notification already marks them).

## Variations
1. **Unlock to the dashboard:** after the last arrival a swipe up unlocks the phone (`unlock`) into an app screen with
   the day's total.
2. **Banners over an app:** the same items as banners dropping over a `screen` view the person is using (each one held
   1.2 s), for "while you work".
3. **Night to morning:** the clock param at 11:58 p.m. for the first build and 7:00 a.m. for a second one with the
   counter much higher, cut together.

## Common mistakes
- Invented amounts or order numbers; another market's currency.
- Arrivals faster than 0.45 s apart: the sounds thin out and the eye cannot read a single card.
- More than 8 items: the stack hides them anyway; raise `counter_from` instead.

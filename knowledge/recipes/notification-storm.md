# Notification storm

Banners pile in from the top of a phone faster and faster, a badge counter climbs, the phone shivers; then one action
(a toggle, an agent switching on) collapses the whole pile into a single calm summary card. Overload, then control.

## Intent
- en: "too many messages", "notifications everywhere", "overwhelmed", "can't keep up", "the phone never stops"
- es: "demasiados mensajes", "notificaciones por todos lados", "colapsado", "no doy abasto", "el celular no para"

## Use when / avoid
- Use when the speaker describes the pain of volume (messages, orders, calls, emails) before the product handles it;
  as the agitate beat of an ad (see `problem-to-promise-ad`) or as a support take.
- Use the business's real channels and the real kinds of message (questions, orders, reminders), first names only.
- Avoid as an ending: the storm must resolve. Avoid real unread counts the user did not give (show the climb, not a
  claimed total, or use the number they say).

## Duration
4-8 s as a support take: 2.5-4 s of storm, 0.6 s of action, 1.5-2.5 s of calm.

## Beats (6.5 s)
- 0-0.3 s: the phone in frame, lock screen with the local time, one banner already there.
- 0.3-3.4 s: the storm: banners arrive from the top, the first ones 0.3 s apart, the gap shrinking to 0.1 s by the
  end (14-18 banners); each pushes the stack down; older banners compress to 0.92 and fade behind; the app badge climbs
  by one per banner; from 2.0 s the phone jitters 2-3 px.
- 3.4-3.9 s: the action on the speaker's word ("until", "now", "switch on"): a toggle slides on, or a card "Agent on"
  taps on; everything freezes for 0.1 s.
- 3.9-4.6 s: the collapse: all banners fly into one point under the toggle (0.5 s `power3.in`), the badge drops to
  0 in one set, the jitter stops.
- 4.6-6.5 s: the summary card opens from that point: "18 messages answered, 3 bookings, 2 to review" (only figures
  the user gives; otherwise "All answered" with three real kinds of outcome); calm.

## Layout
### 9:16 (1080 x 1920)
- Phone 680 x 1150 at x 200, y 150. Banners 600 x 120 inside the screen, radius 28, starting at y 210; the stack shows
  at most 6 full banners, the rest compressed into a 3-layer pile at the bottom of the screen (by y 1200).
- App badge: 52 px circle on the app icon at the phone's top-right, or a large counter beside the phone at y 220.
- Summary card 820 x 380 centred at y 720, wider than the phone so it reads as a new layer.
### 16:9 (1920 x 1080)
- Phone on the left third, a big badge counter on the right that climbs, the summary card centred over both.

## Motion
- Banners: y -140 -> slot, 0.3 s `power3.out` at the start, 0.18 s by the end; each push of the stack 0.2 s.
- Arrival times from a fixed formula, gaps `0.3 * 0.93^i` down to a floor of 0.1 s (16 banners in about 2.9 s); never
  random.
- Jitter: x and y offsets from `sin(t * 47) * 2.5` and `sin(t * 53 + 1.3) * 2`, amplitude ramping 0 -> 3 px.
- Badge: values by sets; a 1.15 pop per step (thinned visually after 10, just the number changes).
- Collapse: each banner's path sampled into 8 keyframes toward the toggle point, staggered 0.02 s, scaling to 0.2.
- Summary card: from scale 0.6 at the collapse point to 1.0, 0.5 s `back.out(1.6)`; the phone blurs 10 px behind it.

## Palette
- Storm: the footage's base desaturated to 50 %, banners in white at 92 % with grey text, the badge in warning red.
- After the action: the brand field returns at full saturation, the toggle and the summary edge in the success colour.

## Typography
- Banners: app name 22-24 px tracked caps, sender 26 px weight 700, message 24 px; time in the local format.
- Summary: title 40-44 px weight 800, rows 28-30 px with tabular figures.

## Sound events
`notify` for the first banners (the thinning rules keep it to 3 per second), `riser` under the last 1 s of the storm,
`click` on the toggle, `whoosh` on the collapse, `card_land` for the summary, `success` on its first row.

## Variations
1. **Desk pile:** Material look; paper notes and order slips drop onto a wooden desk around a phone until it is
   buried; the action is a hand-drawn switch; the slips slide into one folder that closes.
2. **Wall of screens:** Field look; banners fill the whole frame as a rising grid of 3 columns behind the phone; on
   the action they turn to green ticks row by row, top to bottom, 0.04 s apart, then fade.
3. **Clock storm:** the time on the lock screen races (8:00 to 22:00) while banners pile; the action freezes the clock
   and the summary card reads the hour the storm ended.

## Common mistakes
- A storm on a steady rhythm: it must accelerate, or it reads as a list.
- Ending in the storm, or a summary that just repeats the banners. The payoff is one calm card.
- Random jitter or arrival times (the render differs from the preview). Fixed formulas only.
- Invented totals in the summary.
- Banners readable one by one at full size: at 0.1 s nobody reads them, so keep them short and similar.

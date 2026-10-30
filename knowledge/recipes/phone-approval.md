# Approval on the phone

An agent asks before acting and the person approves from the lock screen: a real-looking iPhone, the notification
arrives, a long press opens it with its actions, a tap on approve, the notification turns into a green confirmation and
the Dynamic Island shows the action running. Template `phone-approval` (kit part `phone`).

## Intent
- "it asks me before sending", "I approve it from my phone", "human in the loop", "it needs my OK", "approve with one
  tap", "it does not act without permission"

## Use when / avoid
- Use when the speaker says the agent or automation prepares something (a campaign, a payment, a post, a booking, a
  reply) and waits for the owner's approval; the trust moment of an AI product.
- Avoid when the story is a conversation (`phone-chat-assistant`) or many incoming items (`phone-notifications`).

## Duration
5.5-10 s; 7 s typical.

## Beats (7 s)
- 0-0.8 s: the lock screen in frame from the first frame (carrier, date, big time, one earlier notification), the phone
  settling 46 px with a 1.2 deg turn, a light along the band.
- 0.8 s: the assistant's notification arrives on top (spring from 24 px, scale 0.92): app name, bold title, the question.
- 2.0-2.4 s: a long press: the touch holds 0.42 s, the card sinks to 0.97.
- 2.4 s: the card grows into the expanded view (the rest dims and blurs), the action list drops in under it.
- 3.6 s: the touch lands on approve, the row lights for 0.2 s, the view closes.
- 4.3 s: the question becomes a green line with a spinning check ("Approved - sending to 240 contacts"); the older
  notification moves up to close the gap.
- 4.6-7 s: the island widens with the action running ("Sending..."); calm.

## Layout
### 9:16 (1080 x 1920)
- Phone 580 px wide at x 250, y 104 (to y 1313). The notification sits under the time (device y 252), the expanded view
  at device y 250 with the actions under it, everything in y 330-760 of the frame.
- Notification text 16 pt (22 px) on the lock screen, 17 pt (23 px) expanded; up to 3 lines (6 expanded), never cut
  mid-letter (the schema limits keep it inside).
### 16:9 (1920 x 1080)
- The template draws 9:16 only (in a 16:9 project its design is scaled to the frame height); for a real wide layout,
  build the scene from the kit part. A phone 470 px wide on the right third; the left two thirds for the speaker or for what is being approved (the
  campaign, the invoice) as a large card.

## Motion
- Arrivals `back.out(1.5)` 0.5 s; the stack moves `power3.out` 0.45 s; expand `back.out(1.2)` 0.5 s with the actions
  `back.out(1.6)` 0.16 s later; close `power2.inOut` 0.32 s.
- The island widens `back.out(1.4)` 0.5 s; the status bar items fade while it is wide, as the system does.

## Palette
- Wallpaper from the palette (default) or `aurora`, `dusk`, `ocean`, `graphite`; frosted light notifications; the
  assistant's icon in the accent gradient; approve neutral, decline red, the confirmation green.

## Typography
- System-like sans (the kit's Inter): title 650, text 450, the clock 700 at 100 pt with tight tracking.
- The date, the clock and the carrier in the market's format; the action labels short (2-3 words).

## Sound events
`notify` on arrival, `tap` (-6 dB) on the long press, `pop` (-5 dB) when it opens, `tap` on approve, `success` on the
confirmation. The island and the dimming are silent.

## Variations
1. **Banner over an app:** the person is in another app (a `screen` view) and the approval drops in as a banner from
   the top; the tap on it opens the assistant.
2. **Decline path:** the same beats ending on "Not now" and a calm grey line ("Saved as a draft"), for "you stay in
   control".
3. **Two approvals in a row:** two notifications, the second one approved without opening (a tap on the banner), for
   "approve in seconds".

## Common mistakes
- A question with no concrete object ("Approve?"): say what, to whom, how many.
- A long press shorter than 0.35 s: it reads as a tap and the menu seems to open by itself.
- Brand logos as app icons; real people's full names or numbers in the notification.

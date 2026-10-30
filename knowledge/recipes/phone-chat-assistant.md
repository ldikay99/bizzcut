# Phone chat with an assistant

Real use of an assistant on a phone that looks like a screen recording of a real iPhone: the app opens from the home
screen, the user taps the field, the keyboard slides up and the question is typed key by key, the assistant types and
answers with a card, a suggestion is tapped and a second card answers it, a check lands in the Dynamic Island. Template
`phone-chat-assistant` (kit part `phone`).

## Intent
- "show the assistant answering on a phone", "a chatbot that books for you", "ask the AI and it does it", "show it on
  the phone like someone using it", "real use of the app"

## Use when / avoid
- Use when the speaker says what you ask the assistant and what it does (books, buys, plans, reminds, reports), and the
  product lives in a chat: an assistant app, a business chatbot, a personal agent.
- Use the words of the video for the question (a real request, 6-14 words) and the outcome on the card (what got done,
  when, for whom).
- Avoid when the point is the number of channels (`omnichannel-inbox`), an approval before acting (`phone-approval`) or
  the volume of incoming items (`phone-notifications`).

## Duration
10.5-16 s; 12 s typical. Under 10.5 s use `start: "chat"` and one card (drop the follow-up), or another recipe.

## Beats (12 s)
- 0-1.0 s: the phone already in frame on the home screen (the first frame is a clean cover), settling 46 px with a 1.2
  deg turn, a light sweeping the titanium band.
- 1.0-1.6 s: a tap on the app's icon (named after the product) and the app grows out of the icon.
- 1.55-4.6 s: tap on the field, the keyboard slides up (0.42 s), the question typed with keys lighting and the
  suggestion bar following; send at the end; the keyboard goes down.
- 4.9-6.05 s: typing dots in the assistant's bubble.
- 6.05-6.9 s: the answer, its card 0.32 s later (green check spins in), camera pushes to 1.1 on it.
- 6.9-7.7 s: two suggestions under the answer; one is tapped and goes out as the user's message.
- 8.1-9.0 s: typing dots; 9.0 s the second answer with a list (rows) or progress (bars filling) card, camera push 1.1.
- 10.2-12 s: back to the whole phone; the island widens with a check and a short status ("Added to your calendar");
  calm until the end.

## Layout
### 9:16 (1080 x 1920)
- Phone 580 px wide at x 250, y 104 (1209 px tall, ending at y 1313): the caption band stays free.
- Inside, in device points (screen 393 x 852, scale 1.37): bubbles 20 pt (27 px), cards 16-17 pt (22-23 px, read
  during the 1.1 push), header 17 pt; bubbles at most 80 % wide (84 % with a card); the newest message always fully
  above the composer: the chat scrolls by measured offsets at every change (message, typing on/off, keyboard).
### 16:9 (1920 x 1080)
- The template draws 9:16 only (in a 16:9 project its design is scaled to the frame height); for a real wide layout,
  build the scene from the kit part. The part sizes by width: a phone 470 px wide (978 tall) on the right third (x 1250, y 50) beside the speaker or a big
  keyword; the same script.

## Motion
- Bubbles: from y 18, scale 0.9 at their tail corner, `back.out(1.5)` 0.42 s. Cards 0.32 s after their bubble,
  `back.out(1.8)`; list rows stagger 0.12 s; progress bars fill 0.9 s `power2.out`, staggered 0.22 s.
- Typing: a human rhythm (seeded jitter, longer after spaces and punctuation) scaled to the run (0.8-2.2 s); the field
  shows the end of the line; the key pressed lights and its balloon pops above it.
- Taps: the touch comes down 0.16 s before (1.35 -> 0.86), the target presses to 0.955, a ring ripples out on the lift.
- Scroll: `power3.out` up to 0.45 s, never overlapping the next change. Camera: focus pushes 1.1 over 0.9 s, back 0.5-0.7 s.

## Palette
- The user's bubbles and buttons in the palette accent (`tint: "accent"`) or the system blue; the assistant's bubbles in
  the light grey of the system (or the dark one with `theme: "dark"`).
- Wallpaper from the palette (default) or one of our gradients; the frame in natural, black, white or blue titanium.
- Around the phone: the kit's dark field with a soft accent glow behind the phone.

## Typography
- The kit sans (Inter) as the system font: 650 for names and titles, 400-450 for text; tabular figures for times.
- Times and dates in the market's format; app labels, placeholder and the keyboard's space / return in the video's
  language (`home_apps`, `placeholder`, `keys`).

## Sound events
`tap` on the icon, `tap` (-6 dB) on the field, one `typing` run with its duration, `message_out` when sent,
`message_in` per answer and `card_land` (-3 dB) per card, `tap` (-3 dB) on the suggestion then `message_out`, `success`
on the island. The keyboard, the scroll and the typing dots are silent.

## Variations
1. **Dark night chat:** `theme: "dark"`, black titanium, the `graphite` wallpaper; the same script at 11 p.m. in the
   status bar for "it answers at any hour".
2. **Straight into the chat:** `start: "chat"`, the camera already pushed 1.1 on the phone's lower half, a progress card
   for "how am I doing" stories (goals, sales, a project).
3. **Two phones:** two builds side by side in an edit (or a 16:9 layout): the user's phone asking, the business's phone
   receiving the booking as a notification (`phone-notifications` with one item).

## Common mistakes
- The narration pasted into the bubbles: the question is what a user types (short, informal), not the speaker's line.
- Texts at the schema's maximum in every field: the chat gets crowded and the camera has to work; keep answers to 1-2
  lines and cards to 3 rows.
- English app labels or keyboard keys in a Spanish video.
- Invented outcomes: the card shows what the product really does; names and times that fit the market.

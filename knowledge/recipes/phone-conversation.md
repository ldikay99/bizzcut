# Phone conversation

A chat on a phone, one bubble at a time, each bubble arriving on the words that describe it: the client's question, the
typing dots, the reply, the read ticks, the outcome. It shows the conversation the speaker talks about, not a transcript
of the speaker.

## Intent
- en: "show the chat", "a WhatsApp conversation", "how it replies", "the messages", "show the client asking"
- es: "muestra el chat", "una conversación de WhatsApp", "cómo responde", "los mensajes", "el cliente preguntando"

## Use when / avoid
- Use when the speaker describes an exchange with a client ("she writes at night asking for a price, and it answers
  with the options") for any business that sells by chat.
- Use a channel the business really uses; the chat as a recognisable layout in the brand's style, the channel shown by
  its drawn icon in the header.
- Avoid when the point is many channels (use `omnichannel-inbox`) or the volume of messages (use `notification-storm`).

## Duration
4-12 s as a support take; 4-6 bubbles. Up to 18 s standalone.

## Beats (9 s, 5 bubbles)
- 0-0.5 s: the phone in frame with the chat header (business name, "online") and a local time stamp (`11:04 p. m.`).
- 0.5-1.0 s: bubble 1 (client) arrives on the speaker's word for the question: a real kind of question, 4-10 words.
- 1.0-1.7 s: typing dots in the reply side for 0.6 s.
- 1.7-2.3 s: bubble 2 (reply) arrives; the client's bubble gets its read ticks 0.2 s later.
- 2.3-4.6 s: bubbles 3-4: the reply's options (two chips, or a short list) and the client's choice, each on its word,
  typing dots 0.5-0.8 s before each reply.
- 4.6-7.4 s: bubble 5, the outcome: a confirmation inside the chat ("Done, see you Thursday 3:30 p. m.") with a small
  card attached (booking, order, address pin).
- 7.4-9 s: hold the outcome; the camera settles; calm.

## Layout
### 9:16 (1080 x 1920)
- Phone 680 x 1150 at x 200, y 150 (screen 620 x 1080), radius 64; header 120 px; bubbles 27-30 px text, max width
  84 % of the screen, 16 px between bubbles, 28 px between turns.
- Client bubbles on the left, the business on the right (or as the channel does); the newest bubble never below
  y 1150 on screen: when it would pass, the whole chat scrolls up by offset.
- Optional label outside the phone (y 1200-1290) for the outcome only. Caption band free.
### 16:9 (1920 x 1080)
- Phone on the right third (x 1240-1640, scaled to 0.85), the person or a big keyword on the left.

## Motion
- Bubbles: rise 20 px and scale from 0.96 at their tail corner, 0.3 s `power3.out`; client bubbles slide 12 px from the
  left, replies from the right.
- Typing dots: 3 dots 12 px, each a 0.45 s up-and-down loop phased 0.15 s apart, shown 0.5-0.8 s before a reply and
  removed in the same frame the reply appears.
- Scroll: the chat column's y set by offset, tweened 0.35 s `power2.out` when a new bubble needs room; never a scroll
  bar, never a jump.
- Read ticks: grey to the accent 0.2 s after the reply; chips in a bubble pop `back.out(1.8)` 0.1 s apart.
- Camera: 1.03 push on the phone; for long chats, a slow 1.0 -> 1.15 zoom that follows the newest bubble.

## Palette
- The chat in light or dark mode matching the video; bubbles: client in a neutral at 92 % (light) or 14 % (dark),
  business in a soft tint of the brand accent; ticks in the accent; the outcome card edge in the success colour.
- Around the phone: the Field, Material or Place look of the video.

## Typography
- UI sans 27-30 px for bubbles, 22-24 px for time stamps inside them, the header name 30 px weight 700.
- Times and prices in the market's format; prices only when the user gives them.

## Sound events
`message_in` per client bubble, `typing` before each reply (with its duration), `message_out` per reply, `tap` on a
chosen chip, `success` on the outcome bubble. Thin after the third bubble.

## Variations
1. **Floating bubbles:** no phone; the bubbles float in 3D depth over the Place look, older bubbles receding 120 px and
   blurring 6 px as new ones arrive.
2. **Split chat:** the phone on the right, and on the left a slim timeline of the hour (`11:04 p. m.` to `11:06 p. m.`)
   showing that the whole exchange took two minutes, on a real timestamp the user gives.
3. **Printed transcript:** Editorial look; the conversation as large typeset lines on the brand field (serif for the
   client, sans for the business), each line set in on its word, the outcome underlined.

## Common mistakes
- Pasting the narration into the bubbles. The bubbles are the client's and the business's words, not the speaker's.
- Bubbles on a fixed rhythm instead of on the words; replies with no typing dots before them.
- Tiny text: under 27 px bubbles are unreadable on a phone.
- Names, phone numbers or prices from another market; real clients' full names.
- A chat that scrolls by jumping or that grows into the caption band.

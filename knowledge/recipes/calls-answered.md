# Calls answered

A phone rings and, instead of going to voicemail, a voice agent picks up: a radial waveform pulses while it talks, a
call log fills with "answered" on every row, the missed-calls counter stays at 0, and the call ends in a booking or a
summary card.

## Intent
- en: "voice agent", "answers the phone", "never miss a call", "AI receptionist", "calls answered 24/7", "phone bot"
- es: "agente de voz", "contesta el teléfono", "no perder ninguna llamada", "recepcionista virtual", "atiende llamadas"

## Use when / avoid
- Use when the product answers calls (a voice agent, a call service) and the speaker says "calls", "phone", "answer",
  "missed": clinics, workshops, restaurants, real estate, home services.
- Use the market's phone format (`+57 3xx xxx xxxx` for Colombia) with masked digits, and the business's real hours.
- Avoid when calls are answered by people only (show the log and the counter, drop the agent and the waveform), or when
  the product works by chat (use `phone-conversation` or `omnichannel-inbox`).

## Duration
6-12 s as a support take; up to 16 s standalone with two calls.

## Beats (10 s)
- 0-0.5 s: a phone or a call card in frame showing an incoming call: masked number, "incoming call", the local time.
- 0.5-1.6 s: it rings: 3 concentric rings expand from the call icon, 0.35 s apart; the phone jitters 2 px for 0.4 s.
- 1.6-2.0 s: answered on the speaker's word ("answers", "picks up"): the green answer button presses, the rings stop,
  the card becomes the agent's call screen with a running timer (`00:01`, `00:02` by sets).
- 2.0-4.6 s: the agent talks: a radial waveform around a 220 px disc, 48 bars; one transcript line types under it
  (the real kind of question and answer, 6-10 words, e.g. "Can I come Saturday morning?").
- 4.6-6.6 s: the call log slides in below: 3-4 rows (masked number, time, duration), each row's chip reads "answered"
  in green, 0.35 s apart; above it, "missed calls" with a 0 that stays at 0 (it flickers once to show it is live).
- 6.6-8.6 s: the outcome card rises: "Appointment booked" with day and time, or a call summary (who, what, next step).
- 8.6-10 s: hold the outcome; the waveform settles to a still ring; calm.

## Layout
### 9:16 (1080 x 1920)
- Call screen or phone 680 x 760 at x 200, y 150; the disc centred at x 540, y 460; transcript at y 760-840, 30 px.
- Call log card x 90-940, y 880-1240, rows 72 px, 24-26 px text; the "missed calls: 0" counter at its top right.
- Outcome card 760 x 300 at y 940 over the log (the log dims to 50 %).
### 16:9 (1920 x 1080)
- Call screen and waveform on the left (x 160-760), log and counter on the right (x 900-1760), outcome centred.

## Motion
- Rings: stroke circles from 220 to 520 px diameter, opacity 0.6 -> 0, 1.0 s `power1.out`, 0.35 s apart, three per
  ring burst.
- Radial waveform: one arm per bar, each arm rotated from the disc centre by i * 7.5 deg; the bar inside the arm starts
  at the disc edge (radius 110) and grows outward 6-46 px. Heights come from a fixed formula per frame, for example
  `0.5 + 0.5 * sin(t * 9 + i * 0.7) * sin(t * 3.1 + i * 1.3)`, gated by the agent's talking windows. Never translate
  and then rotate each bar around its own top.
- Timer and counter: values by sets, one per second.
- Log rows: x 40 -> 0 + fade, 0.35 s `power3.out`; chips pop `back.out(2)` 0.2 s after their row.
- Outcome card: rise 60 px, 0.5 s `back.out(1.6)`; camera 1.03 push across the take, 1.06 on the outcome.

## Palette
- Field look (a dark tint of the footage) or Place look (the reception blurred 24 px). The waveform bars in the
  accent with a 10 px glow at 30 %; answered chips and the 0 in the success green; the incoming call in white.

## Typography
- Timer and counter in tabular figures (48-64 px for the 0); UI sans 24-28 px for rows; the transcript line in an
  italic of the caption family, 30 px, in quotes.
- Local time format (`7:42 a. m.`), durations as `2 min 14 s` or `02:14`.

## Sound events
`call_ring` for the ring (once), `call_answer` on the answer, `typing` for the transcript line, `tick` per answered
chip (thinned), `card_land` for the outcome, `success` on "booked" or "done".

## Variations
1. **Desk phone:** Material look; a cream desk phone drawn on a wooden counter, the handset lifts by itself in 3D
   (12 deg tilt), the log printed on a paper slip that feeds out of a small printer.
2. **Night shift:** a clock in the corner jumps from 7 p. m. to 2 a. m. while three calls are answered in a row; each
   one stacks a card; the counter stays at 0 all night.
3. **Editorial counter:** the brand field with a huge thin serif "0" for missed calls in the centre, the answered calls
   as a line of small hairline tick marks under it, no phone at all.

## Common mistakes
- Bars of the radial waveform piled in one spot (rotated around their own top) or growing inward over the disc.
- A missed-calls counter that counts down to 0 from an invented number. It stays at 0.
- Unmasked or foreign phone numbers.
- A waveform that moves while nobody talks. Gate it by the agent's speech windows.
- Ending on the log instead of the outcome card.

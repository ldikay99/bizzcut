# Problem to promise ad

A full short ad built by chaining other recipes: the pain, the pain made worse, the turn with the product's name, how it
works, proof if it is real, the offer and one call to action. One line per beat; every beat earns the next.

## Intent
- en: "make an ad", "a full ad", "sales video", "promo reel", "commercial for my business", "an ad that sells"
- es: "hazme un anuncio", "un comercial", "video de ventas", "reel promocional", "un anuncio que venda"

## Use when / avoid
- Use when the user wants one standalone piece that sells a product or service in 20-45 s, with or without a talking
  head, and can say who it is for, the pain it solves and what they offer.
- Use the person's own lines when there is footage: `find_phrase` for the pain, the name and the offer, then build the
  graphics around those words.
- Avoid when there is no clear pain (a brand mood film: use `logo-reveal` and `services-carousel`), or when the user
  cannot back the proof (then skip the proof beat; never fill it).

## Duration
20-45 s. 30 s is the reference; under 20 s drop "agitate" and "proof", over 40 s add a second "how it works" step.

## Beats (30 s)
- Before building: write one line per beat and propose 2-3 headline options for each beat to the user (pain, turn,
  offer, CTA at least). Build only after they choose. Options vary the angle (a question, a number they gave, a scene
  of the pain), not only the wording.
- Confirm the facts the ad will show: the offer's condition and deadline, any number, any client quote, the contact.

| Time | Beat | Recipe | What is on screen |
|---|---|---|---|
| 0-3 s | Pain | `kinetic-hook` | The pain line in moving type, first word on frame 0, 6 words max |
| 3-7 s | Agitate | `notification-storm`, `stat-punch` | What the pain costs: messages piling up, or one real number |
| 7-9.5 s | Turn and name | `light-sweep-reveal`, `logo-reveal` | "Until..." then the product's name and what it is |
| 9.5-17 s | How it works | `process-three-steps`, `app-demo-recreated` | Three steps, 2.5 s each, or 3 app states |
| 17-21 s | Proof, if real | `stat-punch`, `testimonial-card` | One real figure or one real client quote with its name |
| 21-26 s | Offer | `offer-card` | What is included, the condition, the deadline; no invented price |
| 26-30 s | CTA | `end-card-cta` | Brand, one action, where to do it; the last 1 s calm |

- Transitions: a `whoosh` cut between pain and agitate; the turn is the one big change of the ad (a flash to the brand
  field, or the storm collapsing into the name); the rest are 0.3-0.4 s pushes or slides in one direction.
- Without proof: "how it works" grows to 9.5-21 s (a fourth state or a short `booking-flow`), the offer starts at 21 s.

## Layout
### 9:16 (1080 x 1920)
- Each chained recipe keeps its own layout; across the ad the focal element stays in one column (x 140-940) and the
  headline line always sits at the same height (y 260-420) so the eye does not hunt between beats.
- The talking head, if any, appears in 2-3 short windows (pain, turn, CTA), full screen or as a 420 x 560 window at
  y 180, never under the caption band.
### 16:9 (1920 x 1080)
- Headline on the left 60 % (x 140-1150), the graphic or the person on the right; the CTA centred.

## Motion
- One motion language for the whole ad: the same entrance (rise 40 px, 0.45 s `power3.out`), the same exit (up 40 px,
  0.35 s `power2.in`), the same direction of travel between beats (left to right, or bottom to top).
- Pacing: something changes every 0.6-1.2 s in pain and agitate, every 1-1.5 s in how it works, slower in the offer
  (1.5 s holds are allowed there), calm in the CTA.
- Camera: a continuous 1.03-1.06 push inside each beat, reset on each cut; one crash-zoom at the turn (0.15 s).

## Palette
- Pain and agitate in a desaturated version of the base (the footage's neutral, 40-60 % saturation) with a warning red;
  from the turn on, the brand field and accent, a success green on proof and offer. The shift of colour is the story.

## Typography
- One headline face for every beat (heavy sans 90-140 px), one contrast face for keywords (italic serif), the caption
  family for one-line explanations (40-48 px). Never a third family.

## Sound events
`whoosh` between beats (at most one per cut), `notify` in the agitate storm (thinned), `riser` 0.8 s into the turn,
`impact` on the product's name (the one per video), `tick` per step, `card_land` for the offer card, `click` on the CTA.

## Variations
1. **Founder-led:** the person talks in all seven beats; each recipe becomes a layer beside them (`split-screen`
   layout), the graphics in the free two thirds; the turn is the person looking into the lens.
2. **No faces, object story:** Material look; one object carries the whole ad (a ringing phone on a desk): it rings
   unanswered, a pile of notes grows, the product's name lands on a card beside it, the phone shows a booking.
3. **Before / after ad:** pain as the "before" state of the user's own photo, the turn as the wipe (`before-after`),
   how it works as three labelled moments of the process, the offer on a card over the after.

## Common mistakes
- Building before the user has chosen the lines: the ad rests on its words, not on its graphics.
- Invented proof (a review, "500 clients", a star rating) to fill the beat. Drop it.
- A price or a discount the user did not give, or a deadline with no date.
- Every beat in a different style: it reads as seven ads. One palette arc, one type system, one motion language.
- A CTA with two actions ("call us or visit or follow"). One action, one place.

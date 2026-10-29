# Services carousel

The services of a business pass as a row of cards on a slight 3D curve. One card is active and full size at the
centre; its neighbours wait smaller and dimmer at the sides. Each time the speaker names the next service, the row
glides one card over.

## Intent
- en: "our services", "what we offer", "show the services", "carousel", "menu of services", "we also do"
- es: "nuestros servicios", "lo que ofrecemos", "muestra los servicios", "carrusel", "menú de servicios",
  "también hacemos"

## Use when / avoid
- Use when the speaker lists 3-6 services or products by name, one after the other, with one short phrase each.
- Use a real photo per service when the user has one (the treatment room, the dish, the finished job); otherwise a
  drawn icon in the brand style.
- Avoid when the speaker explains each service at length (use `feature-list.md` or one take per service), or when the
  services are not named in the audio.

## Duration
1.2-2.5 s per service: 6-12 s for 4-5 services.

## Beats (8 s, four services)
- 0-0.2 s: first frame: card 1 active at the centre, card 2 visible on the right as a neighbour, so the cover reads.
- 0.2-0.8 s: card 1's content settles: photo or icon, then name, then its one line.
- On each service name (about 2.0 s, 3.9 s, 5.8 s): the row glides one card to the left in 0.5-0.6 s, starting 0.15 s
  before the word so the new card is centred on it; its name and line rise in as it arrives.
- 6.4-7.2 s: after the last service, the row pulls back (scale 0.8) to show all cards at once, or the last card stays
  and a small "y más" chip pops below it if the speaker says so.
- 7.2-8.0 s: hold.

## Layout
### 9:16 (1080 x 1920)
- Active card about 760 x 1000 px, centred at x 540, y 720 (top y 220, bottom y 1220), radius 36 px.
- Neighbours at x 540 +- 700 centre to centre, so 110-140 px of each shows at the screen edges; scale 0.86, opacity
  60 %, rotateY +-18 deg toward the centre (perspective 1800 px) for the curve.
- Card content: photo 760 x 560 px at the top (or a 240 px drawn icon on a tinted panel), name 52-60 px, one line
  30-34 px, optional small index "02 / 05" 22 px at the top right inside the card.
- Pagination dots at y 1270, 12 px, active 32 px wide; nothing below y 1300.
### 16:9 (1920 x 1080)
- Active card 560 x 760 px at the centre, two neighbours visible on each side (scale 0.86 and 0.74, opacity 60 % and
  35 %); with a talking head, the carousel lives in the left two thirds with one neighbour per side.

## Motion
- Glide: the whole row's x by one card step, 0.5-0.6 s `power3.inOut`; each card's scale, opacity and rotateY follow
  its distance from the centre (distance 0: 1, 100 %, 0 deg; distance 1: 0.86, 60 %, 18 deg).
- Arriving card content: name rises 30 px + fades 0.35 s `power3.out` 0.25 s into the glide; line 0.1 s after.
- Leaving card content dims to 60 % with its card; text stays (no reflow).
- A slow 1.02 push on the active card's photo while it is active.
- Optional motion blur feel: a 4-6 px horizontal blur on the moving row during the middle 0.2 s of each glide.
- Final pull-back: scale 1 -> 0.8, rotateY to 0 for all, 0.8 s `power2.inOut`.

## Palette
- Cards in cream or white on a field tinted from the footage; or glass cards at 8 % white on the Field look. Icons and
  the active pagination dot in the brand accent. Neighbours dim by opacity, never by a grey overlay.

## Typography
- Service names in the video's display face, weight 800, 52-60 px, one or two lines. The line in a sans 30-34 px,
  weight 500, the speaker's own words shortened.

## Sound events
`whoosh` on each glide (thinned after the third), `card_land` on the first card, `swoosh_down` on the final pull-back,
`pop` for the "y más" chip.

## Variations
1. **Stack deck:** the cards sit as a stacked deck; on each name the top card flies off to the left with a 12 deg
   rotation and the next one is revealed underneath, the deck getting thinner.
2. **Material:** physical cards standing on a wooden shelf or counter in 3D, the camera dollying along the shelf from
   card to card instead of the cards moving; long soft shadows.
3. **Wheel:** the services on a vertical drum like a menu dial; each name rolls into a central window with a
   highlight frame, the others above and below at 40 %.

## Common mistakes
- Gliding on a fixed rhythm instead of on each service name.
- Long text on cards; one name and one line.
- Neighbours so big they compete with the active card, or so small the row loses its sense of more to come.
- Stock photos of smiling clients; use the business's own photos or drawn icons.
- Cards reaching into the caption band; the bottom stays above y 1300.

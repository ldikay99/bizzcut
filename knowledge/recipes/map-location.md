# Map location

Where to find the business, drawn: a simplified map in the brand palette, a pin that drops on the spot, a route that
draws from a known landmark, and an address card with the hours. The viewer should be able to picture the walk there.

## Intent
- en: "show where we are", "location", "map", "how to get here", "our address", "find us", "new branch"
- es: "muestra dónde estamos", "ubicación", "mapa", "cómo llegar", "nuestra dirección", "encuéntranos", "nueva sede"

## Use when / avoid
- Use when the speaker says the address, the neighbourhood, a landmark ("in front of the park") or opens a new branch.
- Use the real street layout of the area, simplified by hand: the 4-8 streets around the place, the main avenue, the
  landmark the speaker names. The user confirms the address and hours.
- Avoid copying map tiles or a map provider's style, colours or icons; draw the streets in the brand's own look.
- Avoid when the business does not want its address public, or for online-only services.

## Duration
4-8 s as a support take; 8-12 s standalone, ending on the address card.

## Beats (7 s)
- 0-0.2 s: first frame: the map already drawn at low contrast, the area name as a small label, so the cover reads.
- 0.2-1.4 s: the main streets brighten in order of size (avenue first), 0.1 s stagger; blocks fill at 8 % ink.
- 1.4-2.2 s: the landmark the speaker names appears as a drawn icon with its label (park, church, station, mall).
- 2.2-2.8 s: on the word that names the place, the pin drops from y -220 px above its spot, lands with a small bounce,
  and a ring pulses out once from its foot (scale 0.4 -> 1.6, fade out, 0.7 s).
- 2.8-4.4 s: the route draws from the landmark to the pin along the streets (dashed or solid, 6-8 px).
- 4.4-6.2 s: the camera eases in 1.25 on the pin and the address card slides up beside it: name, street address,
  hours, one landmark line ("frente al parque principal").
- 6.2-7.0 s: hold; nothing new.

## Layout
### 9:16 (1080 x 1920)
- Map area x 0-1080, y 140-1300, faded to the background over its last 120 px so the caption band stays calm.
- Pin at about x 540, y 640 after the camera move; pin 72-90 px tall, a drop shadow ellipse 40 x 12 px.
- Address card x 120-900, y 940-1240, radius 28 px: business name 40-44 px, address 30-32 px, hours 26-28 px, landmark
  line 24 px at 70 %.
### 16:9 (1920 x 1080)
- The wide frame suits a map best: map across the whole frame, pin in the left-centre (x 760), the card on the right
  (x 1180-1720, y 300-760). With a talking head, the map occupies the left two thirds behind a soft edge.

## Motion
- Street reveal: stroke draw by dash offset, 0.4-0.6 s per street `power2.out`; minor streets 2-3 px, avenue 10-14 px.
- Pin drop: y -220 -> 0 in 0.45 s `power2.in`, then a squash (scaleY 0.85, scaleX 1.1) for 0.08 s and `back.out(2.2)`
  back to 1, a 14 px rebound.
- Route: dash offset from full length to 0 over 1.2-1.6 s `power1.inOut`; a 16 px dot travels the tip, the path
  sampled into 20-30 keyframes. Arrow head appears on arrival.
- Camera: scale 1 -> 1.25 centred on the pin, 1.2 s `power2.inOut`, starting 0.2 s before the card. Background map
  parallax: labels move 0.9x of the streets.
- Card: rise 40 px + fade, 0.5 s `power3.out`; its lines stagger 0.1 s.

## Palette
- Map base in the brand's dark or light neutral; streets one step lighter or darker; parks in a muted green at 20 %;
  water in a muted blue at 20 %. The pin and the route in the brand accent. One accent only.
- Keep the map under 35 % luminance where it fades toward the caption band.

## Typography
- Street names 20-24 px, tracked caps at 60 %, only for the 2-3 streets that matter. Card in the video's sans.
- Address in the local format (Colombia: "Cra. <n> # <n>-<n>, <city>", the user's real address only); hours in the
  local format (`8:00 a. m. - 6:00 p. m.`, `lun a sáb`); phone in the market format when given.

## Sound events
`pop` for the landmark icon, `card_land` when the pin lands, `whoosh` under the camera move, `card_land` for the
address card (second one, lighter), `success` only when the route arriving is the last word.

## Variations
1. **Editorial:** a flat brand-colour field with the streets as white hairlines (1.5 px), no fills, the pin as a
   small solid circle with a long thin leader line to a huge serif street number.
2. **Material:** a paper map on a table tilted 14 deg in 3D, the route drawn with a marker, the pin a real push pin
   with a long shadow, the card a printed business card placed beside it.
3. **Approach:** start zoomed out on the city outline (drawn), dive in three steps (city, neighbourhood, block) with
   1.4 s exponential zooms, ending on the shop front from the footage via a cut.

## Common mistakes
- Map tiles or a map provider's look pasted in; it is a copy and it clashes with the brand.
- Streets drawn from memory that do not match the real place; check the layout against what the user confirms.
- Too many street names; only the ones a visitor would use.
- The pin landing at a different moment from the word that names the place.
- Address, hours or phone in another country's format.

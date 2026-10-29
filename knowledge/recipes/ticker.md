# Ticker

A band of items moving across the frame at a constant speed: services, cities, sectors of clients, keywords. Two bands
in opposite directions, tilted slightly, make a frame feel busy and alive without asking the viewer to read much.

## Intent
- en: "ticker", "marquee", "moving text band", "scrolling list", "the cities we work in", "all our services moving"
- es: "cinta de texto", "texto en movimiento", "banda que corre", "las ciudades donde estamos", "todos los servicios
  pasando"

## Use when / avoid
- Use when the speaker lists many things quickly ("we work with clinics, gyms, shops, schools...") or says "and many
  more", for openers, section breaks and backgrounds behind a title or a talking head.
- Use only items the user confirms: their real services, the cities they really serve, sectors (not client names)
  unless they have permission to show them.
- Avoid as the only graphic for a key message; a ticker is texture, the eye does not settle on it.
- Avoid inside the caption band, and avoid more than two bands at once.

## Duration
3-8 s as a layer or support take; it can run under a whole section as a background band.

## Beats (5 s)
- 0-0.2 s: first frame: both bands already filled edge to edge and moving (no empty start), so the cover reads.
- 0-5 s: constant motion: band A right to left at 150 px/s, band B left to right at 130 px/s.
- When the speaker names an item that is in the band (within 0.1 s): that item lights up in the accent for 0.6 s; the
  band does not stop (a ticker that brakes looks broken).
- Optional 1.5-3.5 s: a title or card sits on top of the bands at the centre, the bands at 50 % behind it.
- 4.2-5.0 s: hold the motion; exit by sliding both bands out vertically (0.4 s) or cut.

## Layout
### 9:16 (1080 x 1920)
- Band A centred at y 520, band B at y 860, each 140-180 px tall, rotated -4 deg (band B +4 deg, or both -4 deg and
  parallel); width 1400 px so the tilted ends never show inside the frame.
- Item text 64-88 px, uppercase or title case; items separated by a dot (16-20 px circle) with 48-64 px of space on
  each side. Bands stay between y 300 and 1200, out of the caption band.
- Over a talking head: one band only, at y 200-340 above the head, or behind the person when there is a cut-out.
### 16:9 (1920 x 1080)
- Bands at y 300 and 640, 120-150 px tall, width 2400 px for the tilt; item text 56-72 px.

## Motion
- Speed: constant 120-180 px/s, linear (`none` ease); never eased, never accelerating.
- Seamless loop: build the item sequence once, measure its width W (text plus dots plus spaces), repeat it so the band
  is at least 2W + the frame width, and move x from 0 to -W over W / speed seconds, repeated; at the wrap the frame is
  identical, so there is no jump. Snap W to whole pixels.
- Opposite directions: band B moves from -W to 0 at a different speed (10-20 % slower) so the two do not pulse in sync.
- Highlight: colour change 0.15 s in, 0.3 s out; scale 1.06 on the item only, the band line unchanged.
- Camera: a 1.03 push or none; parallax is already in the bands.

## Palette
- Band A: brand accent field with ink or white text; band B: ink field with the accent text, so they read as a pair.
  Or outline-only text (2 px stroke) on one band for contrast. Dots in the band's text colour at 60 %.

## Typography
- A heavy grotesque or condensed display (weight 800-900), tight tracking (-1 %), uppercase works best. One family for
  both bands. Words in the video's language; city names spelled locally.

## Sound events
Usually none: a ticker is texture. `whoosh` only when the bands enter or leave, `pop` on a highlighted item at most
twice in the take.

## Variations
1. **Editorial:** one wide band of thin serif italic words on a flat brand field, no tilt, separated by hairline
   slashes, moving at 90 px/s under a big centred title; luxurious instead of loud.
2. **Material:** the band is a printed paper strip or ribbon curving in 3D around a product or a column, with soft
   shadows, moving like a belt; items printed on it.
3. **Cross:** two bands crossing in an X at +-12 deg, the crossing point behind a logo or a key word; each band carries
   a different list (services on one, cities on the other).

## Common mistakes
- A visible seam or jump at the loop point; measure the width and loop by exactly W.
- Eased motion, or bands that stop for the highlight.
- Bands in the caption band or under the platform buttons.
- Client names or logos without permission; use sectors instead.
- Items so small or so fast they cannot be read at all: at 180 px/s a 6-letter word at 72 px is on screen for about
  6 s across 1080 px, which is plenty; above 250 px/s it blurs.

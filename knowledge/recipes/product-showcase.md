# Product showcase

A physical product presented from its own cut-out photos: it turns on a surface in faked 2.5D, a light passes over it,
two or three details are called out with leader lines, and it settles on its hero angle with its name and one line.

## Intent
- en: "show the product", "product video", "make my product look premium", "turn it around", "show the details"
- es: "muestra el producto", "video de producto", "que se vea premium", "que gire", "muestra los detalles"

## Use when / avoid
- Use when the user gives 2-5 photos of the real product on a plain background (front, three-quarter, side, a detail)
  or photos that can be cut out cleanly: bottles, jars, shoes, bags, devices, packaging, food in its box.
- Use when the speaker names the product or its features; callouts only show what is said or what the user confirms.
- Avoid when there is a single low-resolution photo (under 1200 px on the long side): show it flat as a print instead
  (`photo-documentary`). Avoid generated product renders and specs nobody gave (sizes, materials, battery hours).

## Duration
5-10 s as a support take; 12-18 s standalone with three callouts.

## Beats (8 s)
- 0-0.3 s: the product already in frame at its three-quarter angle, on the surface plane, contact shadow under it.
- 0.3-2.6 s: the turntable: the photos cross-dissolve angle to angle (front -> three-quarter -> side) over 0.5 s each,
  while parallax layers (base shadow, product, rim highlight) shift 12-30 px so it feels like rotation, not a slideshow.
- 2.6-3.4 s: a light sweep: a soft band 220 px wide, 18 deg, crosses the product left to right in 0.8 s.
- 3.4-6.2 s: callouts on their words: a dot lands on the detail, the leader line draws 0.3 s, the label rises; each
  callout 0.9 s, the camera nudges 1.04 toward the detail 0.2 s before.
- 6.2-8 s: the hero angle held; callouts leave (0.3 s), the name and one line rise below the product; last 1 s calm.

## Layout
### 9:16 (1080 x 1920)
- Product centred at x 540, its base on the surface line at y 1040, height 640-760 px; the surface plane from y 980 to
  1300, a 3-6 % lighter tone than the wall, its far edge blurred 8 px.
- Callouts alternate sides, labels at x 96-380 or x 660-940, 28-32 px; leader lines 2 px with an elbow, a 12 px dot on
  the product; never more than 2 on screen at once.
- Name at y 1120-1200 (64-80 px) and one line at y 1230 (32-36 px), clear of the caption band.
### 16:9 (1920 x 1080)
- Product at x 1200 (right half), base at y 820, height 560 px; callouts to its left; name and line at x 160-760.

## Motion
- Fake rotation: each angle photo is its own layer; during a change the outgoing one scales 1 -> 0.98 and slides 16 px
  against the turn, the incoming one from 1.02 and 16 px with it, 0.5 s `power2.inOut`, overlapping 0.25 s.
- Contact shadow: a dark ellipse at 35-45 % opacity, blur 18-24 px, stretched 1.1x during the turn; a second wide
  shadow at 12 % for ambient. It never leaves the product's base.
- Light sweep: a white gradient band at 35 % in `screen` or `overlay` blend, clipped to the product's cut-out.
- Callouts: dot `back.out(2)` 0.25 s; leader draw 0.3 s `power2.out`; label rise 24 px 0.35 s `power3.out`.
- Camera: 1.00 -> 1.05 push over the take, a slow orbit offset of 20 px left to right on the background only.

## Palette
- Background from the product's packaging or the brand: a mid tone at 30-40 % luminance for light products, a pale
  warm neutral for dark ones. The surface 3-6 % lighter than the wall.
- Labels in white or ink at 90 %; the accent only on the callout dots and the name's underline.

## Typography
- Name: a display face matching the packaging (serif for cosmetics and food, grotesque for devices), 64-80 px.
- Callout labels: sans 28-32 px weight 600, an optional 22 px tracked caps line above ("MATERIAL", "SIZE").

## Sound events
`whoosh` on each angle change (first two), `pop` per callout dot, `tick` as each leader finishes (thinned), `card_land`
when the product settles on its hero angle, `success` only when it is the payoff of the video.

## Variations
1. **Material plinth:** the product on a stone or wood block (Material look), tilted camera 8 deg, a long shadow from
   one side, callouts as small cream cards pinned with hairlines instead of leader lines.
2. **Exploded detail:** Editorial look on the brand field; the product holds still and the camera cuts to three
   circular detail crops (380 px) arranged around it, each one a punch-in on the same photo, with thin serif numerals.
3. **In its place:** the product placed into the user's footage (a counter, a shelf) blurred 20 px, a real-looking
   contact shadow matched to the scene light, a frosted name card floating beside it.

## Common mistakes
- Specs, materials or claims the user did not give. A callout without a confirmed fact is decoration; drop it.
- A product that floats: no contact shadow, or a shadow that slides away from the base during the turn.
- The rotation as a plain slideshow (hard cuts between angles). Overlap the photos and move the layers.
- Cut-outs with halos from the old background. Check edges in a still at 200 %.
- Leaving the product mid-turn at the end: hold the hero angle for at least 1.2 s.

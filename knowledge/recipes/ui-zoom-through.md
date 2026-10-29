# UI zoom-through

The camera starts on a whole dashboard, dives into one card, then into a button or a figure inside it, then into one
detail, and pulls back out to the whole. Each dive lands on a word; everything outside the target goes soft, so the
viewer always knows where to look.

## Intent
- en: "zoom into the dashboard", "dive into the interface", "go inside the app", "show the detail", "zoom in on it"
- es: "acercarse al panel", "entrar en la interfaz", "meterse dentro de la app", "mostrar el detalle", "hacer zoom ahí"

## Use when / avoid
- Use when the product has one screen with depth (a dashboard, an admin panel, a report) and the speaker names 2-3
  things on it in order: "here you see the sales... this card... and this button sends it".
- Use with a rebuilt interface (`app-demo-recreated`) or a clean, high-resolution still of the real one (2x or more).
- Avoid more than 3 dives (the viewer loses the map), low-resolution screenshots (text breaks up past 1.6x), and
  screens with private data that cannot be replaced.

## Duration
5-12 s: 2-3 dives of 1.8-3 s each, plus 1 s establishing and 1 s pull-back.

## Beats (9 s, 3 dives)
- 0-1.0 s: the whole dashboard at 1.0, readable as a layout; a slow 1.00 -> 1.02 drift.
- 0.8-1.0 s: preparation: the target card's border brightens, the rest starts to blur.
- 1.0-3.4 s: dive 1 on its word: the camera goes to 1.8 on the card in 0.7 s; the card stays sharp, the rest blurs to
  8 px and dims to 70 %; a label attached to the card rises ("Sales this week").
- 3.4-5.6 s: dive 2: from inside the card to a button or a figure, total scale 3.2, 0.6 s; the label hands over to the
  new target; the button's hover state shows.
- 5.6-7.6 s: dive 3: to the detail (a status chip, a date, a line of the chart), total scale 4.5-5; the detail does
  its one action (the chip turns green, the line draws its last point).
- 7.6-8.4 s: pull-back to 1.0 in 0.8 s `power2.inOut`; blur releases 0.2 s before the camera arrives.
- 8.4-9 s: the whole dashboard again with the changed detail visible; calm.

## Layout
### 9:16 (1080 x 1920)
- The dashboard rebuilt as a portrait layout (1000 x 1160 at x 40, y 140) or a desktop screen 1000 x 640 at y 320;
  each target is brought to the frame centre (x 540, y 720) by the camera.
- Labels sit beside the target at 30-36 px, 24 px from its edge, inside y 160-1280; never in the caption band.
### 16:9 (1920 x 1080)
- The dashboard full frame; targets brought to x 900, y 480; labels on the right of the target.

## Motion
- Camera: scale and position in one transform on the whole interface layer, exponential scale between dives
  (`from * (to/from)^p`, p eased `power2.inOut`), so speed reads constant; each dive 0.6-0.8 s.
- Focus: non-target areas blur 6-10 px and dim to 65-75 % during a dive; the target stays at 0 px. Blur is applied to
  a copy layer masked out at the target, not to the target itself.
- Labels: attached to the target's anchor point (they move with the camera); in 0.3 s `power3.out` after the camera
  settles, out 0.2 s before the next dive.
- Hold each dive 1.0-1.8 s with one small change inside (a hover, a number step, a line draw).

## Palette
- The interface's own tokens; the focus ring 2 px in the accent with a 12 px outer glow at 30 %; labels on a dark pill
  at 80 % or a white card, whichever contrasts with the target.

## Typography
- The interface's font. Labels: the caption family weight 700, 30-36 px, one line, the speaker's word for the thing.

## Sound events
`whoosh` per dive (first two, then thinned), `pop` for each label, `click` if a button is pressed, `tick` for a number
step, `swoosh_down` on the pull-back.

## Variations
1. **Layer peel:** Field look; instead of scaling, the dashboard separates into depth planes and the camera travels
   through them on z, each plane fading as it passes.
2. **Magnifier:** Editorial look; the camera stays at 1.0, a 420 px round lens with a 2 px white rim moves over the
   dashboard and shows the target at 2.5x inside it.
3. **Printed report:** Material look; the dashboard printed on paper on a desk, the camera dives like a physical macro
   lens with a shallow depth of field (blur grows with distance from the target).

## Common mistakes
- Linear zoom: it brakes visually. Use exponential scale.
- Labels placed in screen space that drift off their target during the move.
- Blur on everything including the target, or no blur at all (the eye does not know where to go).
- A fourth and fifth dive: three is the maximum.
- Pixelated text at 3x and beyond: rebuild the interface or stop at a lower scale.

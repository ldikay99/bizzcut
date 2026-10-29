# Location as set

The real place from the footage becomes the backdrop for the graphics: a clean frame of the location, blurred, shifted
in brightness and matched in white balance, with frosted cards floating in it. The graphics feel like they live in the
business, not on a generic background. This is the Place look, generalised for any recipe.

## Intent
- en: "use our space as the background", "keep the place", "graphics in the clinic", "blur the background", "same set"
- es: "usa el local de fondo", "que se vea el lugar", "gráficos en el consultorio", "fondo desenfocado", "el mismo set"

## Use when / avoid
- Use when the footage shows a place worth seeing (reception, shop, workshop, kitchen, office) and the take should feel
  continuous with the shots around it. It pairs with almost any recipe: `omnichannel-inbox.md`, `offer-card.md`,
  `results-dashboard.md`, `services-carousel.md`.
- Use for variants: a Place version of a design next to its Field and Editorial versions.
- Avoid when the location is cluttered, dark or private (patients, screens with client data, other people's faces in
  frame); avoid when the speaker is in a neutral studio (nothing to show).
- Get a clean plate first: a frame of the place without the person, found with `grab_frame` before they walk in or
  after they leave, or a B-roll shot of the room. If none exists, use the edge of a frame away from the person, scaled
  1.3-1.6x so they are out of it (upscale at most 1.6x; the blur hides the softness).
- If the person must stay in the plate, blur 30 px or more and darken 20 % so they read as shape, not as a face.

## Duration
Any length; it is a set, not a beat. Works best in takes of 4-15 s.

## Beats (6 s support take)
- 0-0.2 s: first frame: the blurred place with the first card already on it, so the cover reads and matches the cut.
- 0-0.4 s: when the take follows a shot of the person, the set fades in from the sharp frame: blur 0 -> 24 px and
  brightness 1 -> 0.85 over 0.4 s, so the viewer sees the place soften rather than a new background.
- 0.4-5.2 s: the recipe's own beats play on top of the set (cards, phone, list), with the set drifting slowly.
- 5.2-6.0 s: calm; if the next shot is the person again, the blur returns to 0 over the last 0.3 s.

## Layout
### 9:16 (1080 x 1920)
- Plate fills the frame plus a 4 % margin for the parallax. Cards follow the recipe's layout in y 140-1300.
- The caption band sits on the plate: check its luminance there; darken a soft ellipse behind it if it is above 35 %,
  never a hard band.
### 16:9 (1920 x 1080)
- Plate from a wide shot; the person's side of the frame can stay sharp while the graphic side is blurred, with a
  200-300 px soft transition, for a split-in-one-place look.

## Motion
- Blur 18-30 px (Gaussian); brightness shifted 10-20 % (down for dark-on-light graphics with white text, up for a
  light airy look with ink text); saturation 85-95 %.
- Parallax: the plate scales 1.02 -> 1.05 over the take and drifts 20-40 px opposite to the cards' movement; the cards
  stay on their own 1.03 push, so the set and the cards separate in depth.
- Frosted cards: 10-16 % white fill, a backdrop blur of 20-30 px on top of the plate, a 1.5 px white border at 30 %,
  radius 28-36 px, a soft shadow (blur 40 px, 20 % black). Text on them in white or ink, 4.5:1 checked on a still.
- No camera cuts inside the set; it is one continuous space.

## Palette
- Match the footage's white balance: sample the plate's neutral (a white wall, a grey floor) and tint the cards and
  any flat colour 3-6 % toward it, so a warm room gets warm-white cards, a cool clinic cool-white ones.
- Accent from the brand, as in the footage (signage, uniforms); one accent only. Shadows tinted from the plate's
  darkest tone, not pure black.

## Typography
- The video's caption family for card text, 28-40 px weight 600-700; headlines in its display face. Same captions as
  the video, same height, readable on the plate without a band.

## Sound events
None of its own; the recipe on top emits its events. Keep the room tone of the original audio under the take when the
take replaces a stretch of the person in the same place.

## Variations
1. **Through the glass:** the plate stays sharp but seen through a frosted pane occupying 70 % of the frame; the
   graphics sit on the pane, a 6 px clear strip at its edge shows the room crisp.
2. **Depth layers:** the plate split into two depths (the far wall blurred 30 px, a near object such as a counter
   edge blurred 12 px in front of the cards), so the cards sit inside the room with parallax on both sides.
3. **Day to night:** the same plate graded from its daytime look to an evening one (brightness down 35 %, a warm
   lamp glow added), for stories about after-hours service, with the cards staying constant.

## Common mistakes
- A plate with the person's face only lightly blurred; they look like a ghost behind the cards.
- A blur under 18 px; the room competes with the cards.
- Cards in pure cold white on a warm room; match the white balance.
- Caption band too bright on a light plate; check a still and soften it locally.
- A different room or a stock interior instead of the business's own place.

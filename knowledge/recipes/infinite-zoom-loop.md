# Infinite zoom loop

A chain of scenes where each one holds the next inside a "portal" (a phone screen, a card, a photo, a window). The camera
dives into the portal and the new scene is already there. The last scene holds the first, so the final frame is the
first frame and the reel loops forever.

## Intent
- en: "infinite zoom", "endless loop", "zoom into the screen", "it keeps going", "story that loops"
- es: "zoom infinito", "bucle", "loop perfecto", "entrar en la pantalla", "una historia que se repite"

## Use when / avoid
- Use for a small story of 3-5 moments that live inside each other: idea at night -> phone note -> plan -> launch ->
  someone else having the same idea. Good for app launches, creators, courses, brand stories.
- Use when the reel will be replayed (loops raise watch time).
- Avoid for talking-head support takes (the person's voice does not loop) and for content with many words per scene.

## Duration
14-22 s: 3-5 scenes, each 3-4.5 s of life plus 1.4-1.6 s of dive.

## Beats (4 scenes, about 18 s)
- Scene A 0-3.4 s: a quiet moment with one caption card ("3:07 a.m. Another idea that won't let you sleep."). The
  portal (a phone in hand) is already in frame from frame 0.
- Dive 3.4-4.8 s: the camera flies into the phone screen.
- Scene B 4.8-8.4 s: the app inside the phone: a note types, a reply arrives, a button "open plan". The portal is the
  plan card at the bottom.
- Dive 8.4-9.8 s.
- Scene C 9.8-12.8 s: the plan as sticky notes on a board; the portal is a pinned photo.
- Dive 12.8-14.2 s.
- Scene D 14.2-18.4 s: the photo becomes a street at night, a lit building; one window is the portal back to scene A.
- Final dive lands exactly on scene A's frame 0.

## Layout
### 9:16 (1080 x 1920)
- Every portal sits away from the caption band (portal centres between y 860 and 1440 work, then the dive pulls them
  to the centre). Portals tilted -0.07 to +0.07 rad; the camera straightens the tilt while diving.
- Caption cards on top (y 60-260) so the dive never crosses them on the way in.
### 16:9 (1920 x 1080)
- Same story, portals moved into the right half (x 1060-1440) so the caption card can sit on the left.

## Motion
- Each portal has a scale factor Z (how much smaller the next scene is): 5-12. Inside the dive, the camera scale goes
  from 1 to Z with an exponential curve (`Z^p`, p eased with `power2.inOut`) so the speed feels constant to the eye;
  a linear scale feels like it brakes.
- The next scene is drawn inside the portal at all times, live (its own idle motion running), so there is no pop when
  the camera arrives.
- Portal corners: radius scales with Z; the portal's rim fades out over the last 30 % of the dive.
- Within scenes: one slow idle move (stars twinkle with pseudo-random phases, a screen glow breathes 4-6 s period).
- Loop check: render frame 0 and the last frame and compare them pixel for pixel (difference under 1 %).

## Palette
- One night-to-dawn arc across the loop: deep navy, a warm amber window light, a cream board, then back to navy.
- Each scene gets one accent; consecutive scenes share at least one colour so the dive reads as continuous.

## Typography
- Caption cards: sans 46-56 px weight 800 for the first line, italic serif 46-56 px in amber for the second.
- In-app text 24-30 px; sticky notes in a hand-feel serif 36-44 px.

## Sound events
`riser` under each dive (0.8 s ending on arrival), `whoosh` on arrival, `typing` in the note, `message_in` for the
reply, `card_land` per sticky note, `success` on the launch moment. No sound on the final dive into scene A, or the loop
seam becomes audible.

## Variations
1. **Product portals:** a laptop screen -> a dashboard card -> a printed report -> the office window -> the laptop.
2. **Map portals:** a city map -> a pin -> the shop front -> a product on the shelf -> its label shows the city map.
3. **Paper portals:** a notebook page -> a drawing on it -> a framed print on a wall -> a window in the print -> the
   notebook on a desk by that window.

## Common mistakes
- The next scene appears only at the end of the dive: it must be inside the portal from the first frame.
- Linear zoom (it decelerates visually). Use an exponential scale.
- Last frame not identical to the first: the loop jumps. Compare the two frames.
- Text inside portals that is unreadable before the dive and too big after; keep in-portal text to labels.
- More than 5 scenes: the viewer loses the thread before the loop closes.

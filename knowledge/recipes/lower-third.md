# Lower third

The name and role of the person on screen, set in the empty space of the frame for 3-5 s: a line draws, the name and
role rise from it, then everything leaves the way it came. It introduces without covering the face or the captions.

## Intent
- en: "lower third", "name tag", "put my name and title", "who is speaking", "name and role on screen"
- es: "rótulo", "cintillo con el nombre", "poner mi nombre y cargo", "quién habla", "nombre y profesión en pantalla"

## Use when / avoid
- Use the first time a person speaks on camera (usually 2-6 s into the video, after the hook), and once for each new
  person in an interview or panel.
- Use the exact name and role the user gives: their spelling, their accents, their title prefix (Dr., Ing., Lic.).
- Avoid in a 15 s reel where the hook needs the space; avoid repeating it for the same person in the same video;
  avoid during a sentence with a keyword already on screen.

## Duration
3-5 s on screen: 0.6 s in, 2-3.5 s hold, 0.5 s out.

## Beats (4 s)
- 0-0.5 s: a 3-4 px accent line draws from the anchor side, 0 -> 360-480 px.
- 0.3-0.8 s: the name rises out of the line through a clip edge.
- 0.5-1.0 s: the role rises below it, 0.1 s later.
- 1.0-3.4 s: hold; the only motion is a 1.00 -> 1.01 drift of the block (not of the footage).
- 3.4-4.0 s: exit in reverse: role down through its clip, then name, then the line retracts to the anchor.

## Layout
### 9:16 (1080 x 1920)
- Above the caption band on the empty side seen in `grab_frame`: block at y 1100-1300, x 80-760 (left anchored)
  or x 320-940 (right anchored, still clear of the right 140 px).
- If the person's shoulders or hands fill y 1100-1300, use the top instead: y 180-360, left anchored at x 80.
- Name 44-56 px at the top of the block, role 28-32 px under it, 12-16 px gap; line under the role or at its side.
- Never across the chin or mouth; leave 60 px between the block and the face outline.
### 16:9 (1920 x 1080)
- Classic lower-left: x 120-760, y 760-860, above the caption band (y 880-1010); or opposite the person's eyeline
  in their empty third.

## Motion
- Line: scaleX 0 -> 1 from the anchor side, 0.45 s `power3.out`.
- Name and role: each inside a clip box; text rises 100 % of its height, 0.4 s `power3.out`; role 0.1-0.15 s after
  the name.
- Optional backing: a panel at 55-70 % of the field colour, or a 12 px blur of the footage behind the block,
  revealed with the line (scaleX), radius 8-12 px.
- Exit: the same moves reversed, 0.3-0.4 s `power2.in`, total 0.5-0.6 s.
- Footage keeps its own push; the lower third is fixed to the frame, not tracked to the person.

## Palette
- Line in the brand accent; name in white (dark footage) or ink at 90 % (light footage); role at 75 %.
- With busy footage behind the block, use the panel or the local blur; never a full-width dark band.

## Typography
- Name in the video's sans or caption family, weight 700, 44-56 px, tracking -1 %.
- Role in the same family, weight 400-500, 28-32 px; caps tracked +6 % for a short role, sentence case for a long one.
- Two lines at most for the role; shorten with the user rather than shrinking below 28 px.

## Sound events
`swoosh_up` on the entrance (soft), nothing on the exit. Often none: let the voice introduce.

## Variations
1. **Editorial hairline:** no panel, a 1.5 px white hairline the full width of the margin, the name in an oversized
   thin serif 64 px and the role in tracked caps; the hairline stays a beat after the text leaves.
2. **Material tag:** a cream paper tag tilted -6 deg in 3D, pinned by a small shadow, sliding in 80 px from the
   side and settling with `back.out(1.6)`; text printed on it.
3. **Chip stack:** name and role as two rounded chips that pop one after the other, plus a third chip with the place
   or business (if given), stacked at the top of the frame.

## Common mistakes
- Over the face, the chin or the caption band.
- Misspelled names or roles the user did not give.
- Exit that just cuts: reverse the entrance.
- Staying too long (over 5 s it becomes clutter) or appearing on every cut.
- A lower third with the same text the captions are showing at that moment.

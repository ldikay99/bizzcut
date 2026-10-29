# Before / after

One result shown as two states of the same thing: the "before" photo, then the "after" revealed by a wipe with a visible
handle, a flip card or a hard cut with labels. The framing is identical in both, so the only thing that changes is the
result.

## Intent
- en: "before and after", "show the result", "slider", "the transformation", "how it looked vs how it looks now"
- es: "antes y después", "muestra el resultado", "el deslizador", "la transformación", "cómo estaba y cómo quedó"

## Use when / avoid
- Use when the user has two real photos (or two frames of their footage) of the same subject from the same angle: a
  renovated room, a cleaned facade, a garden, a redesigned shop window, a website before and after, a haircut.
- Use when the speaker says the contrast in words ("this is how it arrived", "and this is how we delivered it").
- For clinics and aesthetics: only with the patient's written consent (ask the user to confirm), no retouching beyond
  what both photos already have, no promises of results ("you will look 10 years younger"), and the dates or session
  count when the user gives them ("session 1 / session 4", "March / June").
- Avoid when the two photos differ in angle, lens, light or distance by much: the eye reads the difference as a trick.
  Ask for a matching pair or use a hold-and-cut with labels instead of a wipe.
- Avoid stock or generated "after" images. User's real photos only.

## Duration
3-6 s as a support take; one pair per take. A sequence of 3 pairs runs 10-15 s standalone.

## Beats (5 s, drag-wipe)
- 0-0.4 s: the "before" photo fills its frame, already readable; label "BEFORE" (or the date) pops in top-left.
- 0.4-1.6 s: a slow push 1.00 -> 1.03 on the photo while the speaker describes the problem; the handle waits at the
  left edge (x 0 %) with a soft pulse (scale 1 -> 1.08, 0.6 s period).
- 1.6-1.9 s: preparation 0.2-0.3 s before the word "after": the handle nudges right 2 %, the before label dims to 60 %.
- On "after" (within 0.1 s): the handle travels 0 -> 100 % in 1.1-1.4 s `power2.inOut`; the "after" photo is revealed
  under it; the "AFTER" label pops at the top-right as the handle passes 70 %.
- 3.2-3.8 s: the handle comes back to 50 % (0.5 s `power3.out`) so both halves read side by side.
- 3.8-5 s: hold the 50 % split with a 1.03 push continuing; optional one-line caption of what changed (from the words).

## Layout
### 9:16 (1080 x 1920)
- Photo frame x 72-1008, y 200-1260 (936 x 1060), radius 24-32 px, or full bleed y 0-1300 when the photo is vertical.
- Handle: a 4 px white vertical line the full frame height with a 88 px round knob at the frame's mid-height (y 730),
  two small chevrons inside; a 16 px soft shadow so it reads on light photos.
- Labels: tracked caps 24-28 px in pills 56 px high, 24 px inside the frame corners; date line 22 px under each label.
- Caption band free: the frame ends by y 1300.
### 16:9 (1920 x 1080)
- Photo frame x 160-1240 (left two thirds) with the person on the right third, or both photos side by side
  (x 120-940 and 980-1800) for the hold-and-cut version.

## Motion
- Both photos are aligned once (scale and offset so a fixed feature, a window frame or a door, sits on the same pixel)
  and then never move relative to each other. The push applies to the pair, not to one photo.
- Wipe: a clip rectangle on the "after" layer, its right edge tied to the handle x; sample the handle path into
  keyframes, no callbacks.
- Labels: `back.out(1.7)` from scale 0.8, 0.3 s. The before label fades to 60 % as the handle crosses it.
- No blur, glow or sharpening added to only one side.

## Palette
- The photos carry the colour. UI in white and the footage's darkest neutral at 70 % for pills; the brand accent only on
  the knob ring (3 px) and the "AFTER" pill.
- Under the frame, a field tinted from the photo's dominant colour at 20-30 % luminance so white captions read.

## Typography
- Labels: a grotesque in tracked caps (+8 to +12 %), weight 700, 24-28 px. Dates in tabular figures, 22 px, local
  format (`12 mar. 2026`).
- Optional result line: the caption family, weight 600, 40-48 px, 5-8 words.

## Sound events
`shutter` when the before photo appears, `whoosh` under the handle travel (one per pair), `pop` per label (first two),
`paper` for the flip variant, `success` only when the after is the payoff of the whole video.

## Variations
1. **Flip card:** the photo is a physical card (Material look) on a linen surface, tilted 10 deg; on "after" it flips
   on its vertical axis in 0.7 s `power3.inOut` with a 40 px lift and a long shadow that shortens as it lands.
2. **Hold and cut with labels:** Editorial look; the brand colour as a field, the two photos stacked as flat prints
   (y 160-700 and y 740-1280), the before shown first, the after cut in on its word with a 2 px white hairline frame
   and big thin serif dates beside each one.
3. **Vertical reveal in place:** Place look; the real space from the footage blurred 24 px behind a frosted frame; a
   horizontal handle travels top to bottom so the after "fills" like paint, good for walls, floors and facades.

## Common mistakes
- Photos with different framing or light: the change looks fake even when it is real. Align them or switch to labels.
- The wipe moving before the speaker says "after", or a handle that is invisible (a wipe without a handle reads as a
  glitch).
- Retouching, filters or sharpening on the after photo only. Both photos get the same treatment, or none.
- Medical or aesthetic promises, or a patient's photo without confirmed consent.
- Ending on 100 % after: the 50 % split is where the viewer compares; hold it.

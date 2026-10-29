# Screen capture polish

A real screen recording made watchable: it floats in a rounded window on a brand background, the camera zooms ahead of
the cursor, clicks ripple, the thing that matters gets a highlight, private data is blurred and waits are sped up or
cut. The recording stays true; only the viewing changes.

## Intent
- en: "polish my screen recording", "make the tutorial look professional", "zoom where I click", "screen demo"
- es: "mejora mi grabación de pantalla", "que el tutorial se vea profesional", "zoom donde hago clic", "demo de
  pantalla"

## Use when / avoid
- Use when the user has a real recording of their product, a tutorial step or a setup flow, at 1080p or more, and
  wants it shown as it is (not rebuilt).
- Use for class videos and tutorials where the viewer must trust the screen is real.
- Avoid when the recording is under 1080p and the text matters (rebuild it: `app-demo-recreated`), or when it is full of
  private data on every frame.

## Duration
As long as the steps need, compressed: dead time trimmed, waits sped up. Typical 8-40 s per task.

## Beats (20 s, one task, 4 clicks)
- Before building, watch the recording with `grab_frame` every 0.5 s; list the clicks (time and screen position),
  typing runs, waits (spinners, uploads) and every frame with private data (emails, phones, tokens, keys, client
  names, balances).
- Then the cut list: remove pauses over 0.6 s where nothing moves; speed up waits over 2 s by 4-8x.
- 0-0.6 s: the window is in place at 1.0 over the background; the first screen readable.
- 0.6-2.4 s: the camera zooms to 1.3 on the first area, starting 0.25 s before the cursor gets there; click 1 with a
  ripple.
- 2.4-6 s: typing a field: zoom 1.6 on the field; the real typing, trimmed between words if it stalls.
- 6-9 s: a wait (upload, generation) shown at x4 with a small "x4" chip in the window's corner; the camera holds.
- 9-14 s: clicks 2 and 3: camera pans at 1.3-1.5 between them, never a full zoom out between two nearby clicks.
- 14-17 s: the result: a highlight box draws around it, zoom 1.5; one label from the speaker's words.
- 17-20 s: the camera pulls back to 1.0 over 0.8 s; the whole screen with the result; calm.

## Layout
### 9:16 (1080 x 1920)
- A desktop recording in a window 1000 x 562 at x 40, y 420, shown zoomed 1.3-1.7 most of the time so UI text reaches
  24 px; at 1.0 only for the first and last views.
- Mobile recordings: a phone frame 560 x 1150 at x 260, y 140 (ends by y 1300), zoomed 1.2-1.4 on small text.
### 16:9 (1920 x 1080)
- Window 1600 x 900 centred, 24-32 px radius; a webcam bubble 220 px at bottom-left if the person speaks.

## Motion
- Window: 24-32 px radius, a 2 px light rim at 10 %, shadow 60 px blur at 30 % plus a 12 px tight shadow at 20 %.
- Camera: zoom 1.3 for an area, 1.5 for a button or dialog, 1.6-1.7 for small text; moves 0.6-0.8 s `power2.inOut`,
  starting 0.2-0.3 s before the cursor arrives; between clicks under 400 px apart it pans, it does not zoom out.
- Cursor: replace the recorded cursor with a drawn one 1.3x size; smooth its path (sample the real positions, keep the
  click points exact, ease between them 0.4-0.7 s); hide it when still for over 1.5 s.
- Click ripple: a ring from 20 to 72 px, 3 px stroke, fading over 0.4 s; the cursor presses to 0.9 for 0.08 s.
- Highlight box: a 3 px accent rectangle with 12 px radius drawn around the target in 0.35 s, the rest dimmed to 75 %.
- Private data: a 14-18 px blur rectangle with 8 px radius tracked to the field (keyframes per frame range), from the
  first frame it is visible to the last. Never a solid black bar.
- Speed-ups: 4x for short waits, 8x for long ones; the chip ("x4", 24 px, pill 72 x 40) fades in 0.2 s, out 0.2 s.

## Palette
- Background: the brand colour as a soft field or a two-stop gradient within 10 % lightness of each other; a 2 % noise
  so it does not band. The accent on ripples, highlights and the chip; never on the recording itself.

## Typography
- Labels: the caption family weight 700, 30-36 px, on a dark pill at 85 %. The speed chip in tabular figures.

## Sound events
`click` per click (thinned after the third), `typing` per typing run with its duration, `whoosh` on a large pan,
`tick` when the speed chip appears, `success` on the result.

## Variations
1. **Desk scene:** Material look; the window on a laptop drawn on a wooden desk at a 12 deg tilt, the camera zooms
   into the laptop screen first, then the usual zooms happen inside.
2. **Split with the person:** the recording on the top two thirds, the person's shot cropped below (y 1300-1920 is
   then caption plus face); zooms happen only in the recording.
3. **Step chapters:** Editorial look; between steps a 0.8 s card "02 / Connect your calendar" on the brand field, the
   recording returning with the camera already at its first zoom.

## Common mistakes
- Zooming after the click: the camera must lead the cursor by 0.2-0.3 s.
- Zooming out between nearby clicks (the screen pumps). Pan at the same scale.
- A blur that starts one frame late or ends one frame early: a phone number flashes. Check every edge frame.
- Speeding up without a chip (the viewer thinks the product is that fast) or cutting a wait that is part of the claim.
- Smoothing the cursor so much that it misses the real click point.

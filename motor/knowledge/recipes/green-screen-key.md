# Green screen key

Footage shot in front of a green or blue screen, keyed with the `chroma-key` effect: the screen goes, hair and motion
blur keep their soft edges, the green reflected on the person is removed, and a colour, an image, a video, a blur or a
clip on a Video row goes behind them. The editor shows the key live exactly as the export renders it.

## Intent
- "remove the green screen", "key out the green", "chroma key this", "put me in front of this image / video",
  "replace the green background", "blue screen", "make the green transparent", "put me over the B-roll"

## Use when / avoid
- Use when the person stands in front of an evenly coloured green or blue screen that fills the frame behind them.
- Avoid on footage without a screen (an office, a jobsite): use `bg-replace`, which cuts the person out with the person
  matte instead of the colour.
- A screen that covers only part of the frame (the room shows around it): key with `person: "on"`, which keeps only
  what is near the person, or crop the footage first.

## Duration
One clip over the whole stretch shot on the screen (often the whole video): `start` 0, `end` = the video's duration.
Rendering costs about 0.35-0.55 s per 1080 x 1920 frame on a laptop CPU (about 1 s when the machine is busy); the
editor draws it live on the GPU.

## Beats (workflow)
1. **Look.** `analyze_key {id}` (changes nothing): is there a screen, green or blue, its colour, how uneven its light
   is, and the emptiest frame (`plate.emptiest_t`; `screen_share` 0.97 or more = nobody in it). `grab_frame` at the
   start, middle and end: does the person wear or hold something of the screen colour, is there hair or fast motion?
2. **Add.** `edit_clips {id, ops: [{op: "add", fx: "chroma-key", start: 0, end: <duration>, params: {mode: "color",
   color: "#1A1A22"}}]}` (it goes on the camera row). Leave `screen`, `plate` and `person` on `auto` first; with an
   empty frame use `plate: "frame"`, `plate_at: <emptiest_t>`. Then `analyze_key {id, clip: "<clip id>"}`: per frame
   `noise` (left in the screen), `holes` (see-through inside the subject), `spill`, and `suggest` = params to change;
   the image shows each frame next to its matte.
3. **Background.** `mode`:
   - `color` + `color`: a brand colour; `image` + `source` (an uploaded photo, or `"@12.5"` = a frame of this video);
     `video` + `source` (a clip of the project, plays from its start or `clip.mp4@3`); `blur` (the original blurred);
   - `transparent`: the person is lifted over the Video rows. Place the background clip with
     `place_media {layout: "full"}` on a Video row for the same stretch: it shows behind the person. Black where no
     clip is.
   - `dof` (0.5-1.5) softens an image / video background like a shallow lens; `bright` (-0.3..0.3) matches its light.
4. **Check the matte.** `set_params {id, set: {"<clip>.view": "matte"}}`, then `still` at 3-4 times: the first frame,
   a fast hand move, a hair close-up, a frame where the person is near the screen edge. White = kept, black = removed,
   grey = see-through. Then `"<clip>.view": "spill"` (white = where green was taken out of the person) and back to
   `"final"`. Fix with the table below, one or two params at a time, and look again.
5. **Final look.** `still` on the same times with `view: "final"`: edges should not glow green, hair should look soft
   and thin, not cut into a hard outline.

## Typical values
- Clean studio plate: defaults (`clip_black` 0.1, `clip_white` 0.9, `softness` 0.5, `refine` 1, `despill` 1 limit).
- Phone footage, compressed, blocky edges: `softness` 1-2.
- Uneven light, creases, a shadow on the screen: `plate: "auto"` (default). If a frame of the empty screen exists (the
  person walks in later), `plate: "frame"` + `plate_at` = that edit time: it also fixes fine creases.
- Heavy green on skin or hair: `despill_method: "average"`; skin turns magenta-grey: back to `"limit"` or `despill` 0.7.
- Light wrap 0.2-0.4 on a bright background, 0-0.15 on a dark one.

## What fails and how to fix it
- Grey noise or patches in the screen area (matte view): raise `clip_black` (0.15-0.25); dark corners: `plate: "auto"`.
- See-through spots in the person (grey in the matte): lower `clip_white` (0.75-0.85); a green shirt / logo / held
  object keyed out: `person: "auto"` fills the inside of the person (and keeps its colour); `"on"` also drops anything
  away from the person. The person matte comes from a segmentation model that can itself miss a large object of the
  screen colour; if it stays keyed, lower `clip_white` (0.7) and tell the user (next time: no screen-coloured clothes).
- A green or bright rim around the person: `choke` 0.5-1.5 (px at 1080) and `despill` 1; a dark rim: `unmix` 0.5-0.7
  or `choke` -0.5.
- Hair cut hard or lost: lower `clip_black` (0.03-0.06) and keep `refine` 1; on brown / dark hair try `balance` 0.3.
- The wrong screen colour (a green prop dominates the first frame): `screen: "color"` + `screen_color` picked from a
  clear part of the screen (`grab_frame`), or `screen: "green"` / `"blue"`.
- Edges flicker frame to frame: `softness` 1-1.5; `soft` 0.5 feathers the final edge a little.
- Shadows on the floor keyed as semi-transparent dark patches: `person: "on"`, or raise `clip_black`.

## Common mistakes
- Judging the key on the final view only: always look at `view: "matte"` on a few frames first.
- Forgetting to set `view` back to `"final"` before exporting.
- Raising `clip_black` / `choke` until the matte looks clean on one still and losing the hair everywhere else.
- Putting a text or a sticker on the camera row expecting it behind the person: graphics on Layers rows after the key
  use the key's matte, so `behind` effects go behind the keyed person.
- Using `bg-replace` on green screen footage (the colour key is cleaner) or `chroma-key` without a screen.

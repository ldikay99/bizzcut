# Hide an object

Blur, pixelate or cover something in the user's own footage that must not be seen - a screen with private data, a
client's logo, a number plate, a document - for as long as it is on screen, following it as it moves.

## Intent
- "blur the screen", "hide the logo", "pixelate the plate", "censor this", "cover the document", "remove the brand from
  view", "privacy blur"

## Use when / avoid
- Use on the user's footage when something private or not cleared is visible.
- Avoid as a way to remove watermarks, credits or logos from other people's work: refuse that request.
- Avoid on things that cover most of the frame (a full-screen monitor): cut away or use a split layout instead.

## Duration
As long as the object is on screen in the stretch (list_objects gives from / to).

## Beats
1. `grab_frame` to find the object; `track_object {id, t, box}` - a box is safer than a point for screens and papers.
2. Read `visible` and `hidden_at`; open the contact sheet: the tint must cover the whole object on every tile.
3. `add_clip {fx: "object-hide", object, start: from, end: to, mode, grow}`.
4. `still` at the first and last frame, and at the fastest move: nothing readable may show at the edge.
5. If the object leaves and comes back in another shot, track it again in that shot (a new object id).

## Layout
- The cover follows the object; nothing else changes.

## Motion
- None of its own; fade 0 (a fade-in would show the first frames).

## Palette
- blur: none. fill: the frame's dark neutral (#111 at 100 %) or the brand's background colour.

## Typography
- None. If the user wants a label ("private"), place it in free space with find_space, not on the cover.

## Sound events
- None.

## Variations
1. Soft privacy: mode blur, amount 24-32, grow 8.
2. Retro censor: mode pixelate, cell 24-40, grow 12.
3. Clean cover: mode fill with the frame's dark neutral, grow 16, for documents and plates.

## Common mistakes
- grow 0 on small text: motion blur at the edge stays readable.
- A clip shorter than the object's stretch: the first or last frames show it.
- Tracking at a frame where the object is half out of view: the mask learns only that half.

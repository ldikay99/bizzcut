# Title behind an object

A big word sits between the room and something the person holds or works at (a laptop, a product, a helmet, a car):
the object stays in front of the title, so the title looks placed inside the shot instead of pasted over it.

## Intent
- "text behind the laptop", "put the title behind the product", "word behind the object", "3D text", "text in the
  scene", "make the title part of the shot", "depth text"

## Use when / avoid
- Use on a steady stretch (2-5 s) where the object is clearly in front of an empty wall or sky and covers part of the
  frame: a held product, a laptop on a desk, a tool, a car.
- Avoid when the object moves fast, is thin or see-through (glass, cables, hair), or when the title would sit over the
  face or the chest (find_space protects them).

## Duration
2-5 s per title; one per video section at most.

## Beats
1. `grab_frame` across the stretch; choose the moment where the object is whole and still.
2. `get_object_guide {topic: "track"}`, then `track_object {id, t, point | box, label}`. Check the contact sheet.
3. `find_space {from, to, w, h}` with the title's size: the place must be free of the person, NOT of the object (lift
   it for this call with `remove_object {object, protect: false}`, set it back after).
4. Two clips over the same stretch: `object-front {object}` and `text {text, behind: 1, pos: "custom", x, y, size}`
   (or `kinetic` / `backdrop-word`, which go behind on their own). The object should cover 20-40 % of the title.
5. Without a tracked object: `depth_at {t}`, then `depth-front {plane}` between the wall and the desk / person.
6. `still` at the start, the middle and the end of the title: the word must read, the object edge must be clean.

## Layout
- 9:16: title across the middle third, 0.16-0.24 of the frame width per letter height, centred on the object's top
  edge so the object bites the bottom of the letters.
- 16:9: title beside the person, the object (a laptop on the desk) covering the lower part of the word.

## Motion
- The title slides up from behind the object (pop or slide, 0.3-0.4 s), holds, fades out 0.2 s. No camera move
  during it: the edge of the object must stay steady.

## Palette
- Brand primary or white at 90-100 % opacity, a light shadow; never the object's own colour.

## Typography
- Heavy display face, 1-3 words, all caps or title case; tracking 0 to +2 %.

## Sound events
- A soft whoosh as the title rises (lead 40 ms), nothing on the hold.

## Variations
1. Product reveal: the word rises from behind a held product, the product gets `object-outline` for 0.6 s after.
2. Desk scene: the word sits behind the laptop and the person (depth-front plane 0.5), a slow focus pull
   (`depth-focus`, focus 0.85 -> 0.6) on the hold.
3. Outdoor: the word behind a car or a building edge (`object-front` on the car), white with a long soft shadow.

## Common mistakes
- A title so long that the object hides half of it: 1-3 words.
- Tracking the object at a moment where a hand covers it: the mask misses that part for the whole stretch.
- Forgetting `behind: 1` on `text`: the title then covers the object.
- A camera move (punch-in, shake) during the title: the object edge wobbles against the word.

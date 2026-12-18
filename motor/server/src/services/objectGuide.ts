// The public guide for objects and depth, by task (get_object_guide). Short on purpose: the rules a connected model
// needs for the task it is doing, never the engine's internals.

export const OBJECT_GUIDE_TOPICS = ['track', 'hide', 'behind', 'highlight', 'depth', 'photo'] as const;
export type ObjectGuideTopic = (typeof OBJECT_GUIDE_TOPICS)[number];

const T: Record<ObjectGuideTopic, string> = {
  track: `# Track an object
1. Look first: grab_frame at a moment where the object is clear, whole and not covered by a hand.
2. track_object {id, t, point: [x, y]} with the point in the middle of the object (pixels of a 1080-wide frame).
   A box [x0, y0, x1, y1] around the whole object works better for thin, hollow or multi-part things (a bike, glasses,
   a logo with letters apart) and when a click could mean a part (the screen) or the whole (the laptop).
3. Read the answer: from / to (the stretch it covers), visible (share of it the object is seen), hidden_at, box_path.
   Look at the contact sheet: the tint must cover the object and nothing else on every tile.
4. Wrong part or leaking into the background: track again with the same object id and a box, or a point nearer the
   middle. Lost too early: track again from a moment later in the shot (the track stops at cuts and where the object
   leaves the frame for 1 s).
5. One object per call. Slow on a CPU (about 1-4 s per key frame, 5 key frames per second of video): keep from / to to
   the stretch you need. The result is cached; effects read it at once.
6. The edit changed? list_objects marks old tracks stale: track them again with object = their id.
Tracked objects are protected by find_space (a held product is not free space); remove_object {protect: false} lifts it.`,
  hide: `# Hide something (a logo, a screen, a plate, a document)
- add_clip {fx: "object-hide", object, start, end} over the stretch the object is on screen (list_objects gives from / to).
- mode: blur (default; amount 24 px), pixelate (cell 28 px), fill (color, with alpha).
- grow 8-16 px covers motion blur and soft edges; more for small text that must not be read.
- Check with still at the first and the last frame of the clip and at a fast move: the cover must stay on the object.
- Use it on the user's own footage for privacy and clean frames. Never to remove watermarks or credits from other
  people's work: refuse that.`,
  behind: `# A title BEHIND an object (or behind things at a depth)
- Behind an object: track it, then two clips over the same stretch: object-front {object} and the title with
  behind = 1 (text) or an effect that already goes behind the person (kinetic, backdrop-word). The title is hidden where
  the object (and the person) are, so the object stands in front of it.
- Behind everything nearer than a plane (the desk, the person, a shelf): depth-front {plane} instead of object-front.
  depth_at gives the depth of the person and of each object: put the plane between the wall and what should cover the
  title (e.g. person 0.8, desk 0.7, wall 0.2: plane 0.5).
- Big words, short: the object cuts the title, so 1-3 words that read when partly covered. Place the title so the
  object covers 20-40 % of it, never the first letter.
- Check with still: the title must read, the object edge must be clean (no halo).`,
  highlight: `# Point at an object
- object-outline: a glowing outline in the brand accent; width 6-10 px; for "this one", a product reveal, a part.
- object-spotlight: the rest goes darker (dim 0.5-0.7), optionally soft (blur 1-2); for "look at this" moments of
  2-4 s. Not during fast camera moves.
- object-sticker: a cut-out copy, bigger (scale 1.3-2), white border, shadow, placed in free space (find_space with
  its size): the product next to the person.
- One highlight at a time; pair it with a short label in free space and a sound on its first frame.`,
  depth: `# Depth: focus and layers
- depth_at {id, t} first: the still (bright = near) and the depths: the person, each tracked object, the share of
  near / middle / far. The first call on a stretch samples it (about 1-3 s per 0.5 s of video on a CPU), then cached.
- depth-focus: focus -1 = the person (default; the person keeps the edges of their matte), or a depth 0-1. range 0.1-0.2
  is a shallow lens; amount 12-24 px. A focus pull: keyframes on focus (e.g. 0.85 -> 0.2 over 1 s) on a reveal.
- depth-front {plane}: graphics that go behind the person also go behind everything nearer than the plane.
- Both read the depth sampled every 0.5 s: on fast motion of things other than the person, keep clips short.`,
  photo: `# A photo with depth (2.5D move)
- add_clip {fx: "photo-depth", src: <an image of the project>, move: in | out | left | right | up | down, start, end}.
- amount 0.4-0.8 is natural; above 1 edges stretch. zoom 1.08-1.15. focus = the depth that stays still (0.3: the
  background drifts less than the subject).
- Photos with a clear near subject and a far background work best; flat screenshots and graphics do not (use ken-burns).
- 3-5 s; one move per photo; the photo fills the frame (it is a cutaway).`,
};

export function objectGuide(topic: ObjectGuideTopic = 'track'): string {
  return T[topic] ?? T.track;
}

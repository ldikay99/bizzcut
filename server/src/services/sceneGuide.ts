// The public part of the scene guide, by topic (get_scene_guide). Short on purpose: the contract a client needs to
// render, review and place a scene it got from build_scene. The template library, the runtime and the internal
// authoring guide (docs/SCENES.md) stay on the server and are never sent.

export const SCENE_GUIDE_TOPICS = ['contract', 'workflow', 'render', 'review', 'lint', 'captions', 'timing', 'place'] as const;
export type SceneGuideTopic = (typeof SCENE_GUIDE_TOPICS)[number];

const T: Record<SceneGuideTopic, string> = {
  contract: `# Scene contract (what build_scene returns)
- One self-contained HTML file: a root element [data-composition-id] with data-width, data-height (pixels), data-duration (s),
  data-fps; a paused GSAP timeline registered in window.__timelines[<composition id>] (time 0 = first frame);
  children with data-start / data-duration are visible only inside their window.
- A renderer seeks the timeline frame by frame (t = frame / fps, plus 0.1 ms), screenshots the page at exactly
  data-width x data-height and encodes the frames. The page never plays on its own and needs no network.
- The file carries a watermark id and a licence notice: it may only be used in the project it was built for.
- build_scene also returns "scene" (its name) and "sounds": [{t, event, gain_db?, pan?, dur?, serie?}], the moments the
  scene marks as sound, t = seconds of the rendered file. The page itself never plays a sound.`,
  workflow: `# Workflow
1. scene_brief {id, start, end} - exact length at the project's fps, the words said there (local times), the project's
   caption style and band, a palette from the footage, frame refs. Look at the frames with grab_frame.
2. list_scene_templates - pick the template whose purpose matches what is said; read its parameter schema.
3. build_scene {id, template, start, end, params} - texts from the words, beats on the key words (local seconds).
   It returns the scene's download url (and the html itself with inline: true) and "lint": the layout problems found.
4. Fix every lint error / warning (topic "lint") and build again; lint_scene {id, scene} adds the contrast check.
5. Render it locally (topic "render"), review stills (topic "review"), fix params and build again.
6. Bring the video back (topic "place").`,
  render: `# Rendering on your machine
node tools/scene-render/render.mjs scene.html out.mp4 [--gpu auto|vulkan|swiftshader|default] [--workers N]
  --fotos 0.5,2,4 --carpeta dir   only stills of those seconds (PNG) + hoja.jpg contact sheet, no video
  --alfa                          also a transparent layer (PNG in MOV, RGBA)
  --fonts dir                     where fonts/<file> comes from when the html does not inline it (default: the repo's vendor/fonts)
(cd tools/scene-render && npm install once: puppeteer-core; it uses the Chrome installed on the machine.)
Output: H.264 High (level 4.0 up to 1080p, 5.1 for 4K), yuv420p, BT.709 tags, +faststart, data-fps, checked with
ffprobe after the render (codec, level, pixel format, colour tags, exact frame count): a failed check exits with code 3.
GPU: vulkan (ANGLE on Vulkan; the stable path on AMD cards where GL hangs), swiftshader (CPU, servers without GPU),
default (Chrome decides). The page may only load its own folder: any other request fails the render.`,
  review: `# Review loop
- Render stills first (--fotos at the beats and the ends, --carpeta dir) and look at hoja.jpg before the video.
- Check: every text inside the frame and readable at phone size; nothing in the caption band (scene_brief
  captions.band) when the project's captions draw over the clip; the beats land on the words they illustrate;
  the first and last frames are clean (no half-built element); colours sit well next to the footage frames.
- Fix by changing params (texts shorter, beats moved, palette) and build_scene again; each build is a new file.`,
  lint: `# Lint (fix before you render or place)
- build_scene returns "lint" (a quick layout check: no pixels); lint_scene {id, scene} runs it again with the
  contrast of every text against the pixels behind it at each beat (mode "geometry" skips that).
- Each issue: check, severity, t / until (local s), element (its text and where, px of the frame), measured,
  param (whose text it is), beat, hint. Errors and warnings are to fix; info is a note.
- text_outside_frame / text_overflow: shorten the param (the hint says to about how many characters) or use fewer
  list items. edge_cut: an element past the frame edge; fewer items / shorter texts, unless the bleed is intended.
- caption_clash: a text under the project's captions while a chunk shows: shorten it, move that beat to a moment
  without captions (the hint names one), or bake the captions into the scene instead.
- safe_zone (9:16): text under TikTok / Reels / Shorts buttons and bars; pass platforms to lint_scene when you know
  where the take goes (then it is a warning, else small text there is only a note).
- low_contrast: the hint names the palette key and a colour that reaches the WCAG ratio (4.5:1, 3:1 for big text).
- static: nothing moves for over 2 s: move the next beat earlier (the hint gives a time) or shorten the stretch.
- text_density: more than 6 text blocks or 40 words at once: fewer items, shorter texts or beats further apart.`,
  captions: `# Captions
- The project's caption clips draw ABOVE video rows: if scene_brief says captions.mode_suggested = "project", the
  project captions will show over the scene - keep captions "auto"/"none" and leave captions.band clear.
- captions: "baked" draws the chunks of scene_brief inside the scene in the project's caption style (same font,
  size, height, accent on the word being said, one chunk at a time): only for a stretch the project does not caption.
- Never both: two caption layers repeat the same words.`,
  timing: `# Timing
- All times in params are LOCAL seconds (0 = the first frame of the scene). scene_brief gives every word with local
  s / e: put each beat 0.1-0.2 s before the word it illustrates lands.
- The scene's length is fixed by start / end at the project's fps (frames = round((end - start) * fps)): the clip
  replaces exactly that stretch.
- Leave the first 0.2 s and the last 0.3 s calm: the cut into and out of the scene reads better.`,
  place: `# Bringing the clip back
1. import_asset {id, data: <base64 of out.mp4>, name: "scene-<what>.mp4"} (or the resumable upload for big files).
2. place_media {id, asset: "scene-<what>.mp4", start: <brief start>, layout: "full"} - on a video row above the
   footage, exactly over the stretch of the brief (end follows from the file length).
3. still {id, t} in the middle of the clip: the captions of the project (if any) over the scene, nothing covered.
4. scene_sound {id, clipId, scene: <build_scene "scene">} - the take's sound events, mixed on its moments (they follow
   the clip's start, in and speed; gain_db for all of them, off: true removes them).
A transparent layer (--alfa) cannot be layered by the engine yet: use the MP4.`,
};

/** The text of one or more topics (default: contract + workflow). Unknown topics -> null. */
export function sceneGuide(topics: string[] | undefined): string | null {
  const list = topics?.length ? topics : ['contract', 'workflow'];
  if (list.some((t) => !(SCENE_GUIDE_TOPICS as readonly string[]).includes(t))) return null;
  return list.map((t) => T[t as SceneGuideTopic]).join('\n\n');
}

---
name: scene-design
description: Design and build a code-animated scene (HTML + GSAP composition) for Reel Studio - the composition contract, layout zones for 9:16 and 16:9, motion values that work, caption matching, the renderer gotchas and the review checklist. Use whenever writing or fixing a scene, a support take, a motion-graphics clip or a class screen.
---

# Scene design

## Contract
- One HTML file per scene. Root element `<div id="root" data-composition-id="<id>" data-start="0"
  data-duration="<exact seconds>" data-width="1080" data-height="1920">` (16:9: 1920 x 1080).
- One paused GSAP timeline registered as `window.__timelines["<id>"]`, time 0 = first frame. Elements with
  `data-start` / `data-duration` are only visible in their window.
- Build after fonts are loaded (`document.fonts.load(...)` then build), so measured text is right.
- Everything deterministic: no `Math.random`, no `Date`, no network. Use fixed pseudo-random formulas
  (`Math.sin(i * 1.7 + j * 2.3)`).

## Renderer gotchas (each one cost a re-render)
- The renderer seeks the timeline with events suppressed: `onUpdate`, `onComplete` and other callbacks never run.
  Animate only with tweens, keyframes (`tl.to(el, {keyframes: [...]})`) and `tl.set`. A counter is a series of
  `tl.set(el, {innerHTML: "3"}, t)`. Motion along a path: sample points into keyframes.
- After an initial `tl.set` of an element, later `fromTo` tweens on it need `immediateRender: false`.
- A tween that is still running when a later `set` hides the element wins over the set: end tweens before the hide
  (`duration: Math.min(0.32, hideAt - start - 0.02)`).
- SVG presentation attributes do not accept `var()`: use `style="stroke: var(--x)"`.
- Rotate around the right origin. A radial waveform: one arm per bar, the arm rotated from the centre, the bar inside
  it grows outward from the disc's edge. Translating then rotating a bar around its own top piles every bar in one spot.
- Lines between nodes end at the edges of the cards, not at their centres, or they draw over the icons.
- Rendering converts nothing: if the project is 29.97 fps and the scene is 30 fps, the clip ends one frame early. Hold
  the last frame.

## Layout (9:16, 1080 x 1920)
- Graphics in y 140-1300. The caption band (about y 1350-1610) stays free of busy graphics.
- Text sizes for a phone: UI text 24 px minimum, important text 28-40 px, headlines 60-150 px.
- Cards: generous padding, 24-32 px radius, one clear focal element per beat.
- Backgrounds where white captions read without help. Never a dark gradient band at the bottom.
- Text on a coloured surface is never a fixed white: a light accent (a yellow from the footage, the brand's) leaves it
  unreadable. In the kit, use `C.onAccent` / `var(--on-accent)` or `textOn(surface)`, gradients under text to
  `C.accentEdge`, and `readable(colour, grounds)` for an accent used as text (docs/SCENES.md section 3).

## Captions (when the video has burned-in captions)
- Same font feel, size (about 70 px at 1080 wide), colour and height as the video's.
- Chunks of 1-3 words; each word appears when said (enter 0.1 s early, rise ~26 px while brightening, 0.24 s).
- One keyword per take may go big below the line in the brand colour, as the video does.
- The words actually said (fix typos of the original captions).

## Motion values that work
- Entrances: rise 30-60 px + fade, 0.4-0.6 s, `power3.out`; lists stagger 0.1-0.15 s; pop-ins `back.out(1.6-2)`.
- One beat every 0.5-1.5 s while something happens; no static hold longer than ~1.5 s inside a beat.
- Visual beat on its word (within 0.1 s). Prepare it 0.1-0.3 s before (camera / focus moves first).
- Camera moves: push-in 1.03-1.08 over the whole take, focus pulls with blur 6-14 px, parallax layers at different speeds.
- Cursor (screen scenes): moves 0.6-0.9 s `power2.inOut` (short hops 0.4-0.5 s), click 0.1-0.2 s after arriving, the UI
  reacts 0.05 s after the click; the camera starts its zoom 0.2-0.3 s before the cursor; zoom 1.3 for an area, 1.5 for a
  button or dialog, 1.6-1.7 for small text; the cursor leaves when done.
- Typing 0.028-0.034 s per character for long text, 0.08-0.1 for short commands; long commands are pasted at once.
- Measure before animating: read positions with `getBoundingClientRect()` after layout, never guess coordinates.
- A scene starts and ends clean (2-4 s of calm at the end of class screens, so editors can trim).

## Review (stills, never a video player)
Before the stills: fix every error and warning of the `lint` that `build_scene` returns, then `lint_scene {id, scene}`
(contrast at the beats; `platforms` when you know where the take goes) until none are left.
Stills at the start, at every beat, at the end, plus a contact sheet. Check:
- [ ] Each beat shows what is said at that moment; the message reads at a glance.
- [ ] Nothing clipped, overlapping or too small at phone size; captions readable over the background.
- [ ] No placeholder text, no foreign-market details (numbers, currency, date format), no invented claims.
- [ ] Brand-consistent colours taken from the video; no stock people, globes, emojis.
- [ ] Clean first and last frame; edges checked against the video (no old graphic flashing through).
- [ ] The rendered file: H.264 High 4.0, yuv420p, BT.709 tags, exact frame count.

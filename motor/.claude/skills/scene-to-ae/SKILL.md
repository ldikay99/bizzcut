---
name: scene-to-ae
description: Internal, owner-only - turn a built Reel Studio scene (HTML + GSAP, docs/SCENES.md) into an editable After Effects project script (build.jsx + assets) with compositions, precomps for timed parts, shape layers, live text, pictures, track mattes and keyframes, and check it frame by frame against the scene. Use when the owner or a pro editor of the team asks to "open this scene in After Effects", "hand off the motion graphic", or wants an .aep / editable version of a scene. Never for clients: it is not exposed over MCP or REST.
---

# Scene to After Effects (internal tool)

## Run
```
cd server
pnpm exec tsx src/tools/sceneAe/cli.ts <project>.studio/scenes/<name>.html --out <folder> [--fps 30] [--frames 8]
```
Writes `<folder>/build.jsx`, `<folder>/assets/`, `scene_ae.json` (the sampled data), `report.json` and
`check/compare.png` (the scene on the left, the rebuilt layers on the right). Needs Chrome and ffmpeg; After Effects is
not needed to export or to check.

## In After Effects
Empty project, then File > Scripts > Run Script File... > `build.jsx` (the `assets/` folder next to it). It makes a
folder "<name> (scene)" with the scene's composition, one precomp per timed part and the pictures. Fonts: the scene's
family when installed for all users, else a common stand-in (the layer comment names the original). Install the fonts
of `vendor/fonts` for all users first when the text must match exactly.

## What becomes what
- Rectangles with a flat fill, uniform rounded corners, a border and one outer shadow: shape layers (size, corners,
  colours keyed), Drop Shadow effect.
- Gradients, backdrop blur, several shadows, svg icons, filters: painted once by Chrome into a PNG and placed as
  footage (still moves, scales, rotates and fades with keys).
- Text: live text layers. Counters: a Count slider + expression; typing: a Text Animator; a few strings: trimmed
  layers. No per-frame Source Text keys (they slow every later scripted edit of a project).
- `overflow: hidden` / clip-path parents: an alpha track matte.
- Keys are reduced to what shapes each curve (0.25 px, 0.15 %, 0.05 deg, 0.4 % opacity).

## Check before handing it over
- `report.json` > `check`: mean and lowest SSIM per moment (0.99+ on simple scenes; lower where blurred pictures
  overlap or a stand-in font is used), layers, keys, Source Text keys (must be 0). Look at `check/compare.png`.
- The check runs build.jsx against a stand-in of the After Effects scripting DOM and draws it in Chrome: it proves the
  data and the script; After Effects' own renderer (fonts, blur, shadows) is checked by eye after running it there.
- What stays approximate: 3D transforms (flattened), CSS filters other than in painted pictures, shadow softness,
  centred text of several lines with a stand-in font.

## Rules
- Owner-only: never send build.jsx, scene_ae.json or the assets to a client, never expose it over MCP / REST.
- The export holds the geometry, colours and texts of one scene (no template source, no runtime).

# Reel Studio - web editor

React + Vite + TypeScript (strict). Talks only to the server (`docs/CONTRACT.md`, section 3).

```
pnpm install
pnpm dev:mock     # editor on http://localhost:5173 with the in-browser mock API (no server needed)
pnpm dev          # editor against the real server; /api, /api/events (WS), /media, /mcp are proxied to :5178
REEL_API=http://127.0.0.1:5278 pnpm dev --port 5273   # e.g. a second instance against another server
pnpm build        # type-check (tsc) + production bundle in dist/
pnpm test         # unit tests (vitest): timeline maths, history, merge, templates
```

Environment:

| variable | where | meaning |
|---|---|---|
| `VITE_MOCK=1` | `.env.mock` (`--mode mock`) | use the mock API in `src/mock/` |
| `MOCK_MEDIA_DIR` | `.env.mock` or shell | folder with the mock project's `cut.mp4` (default `../../videos/bruto.proxy.studio`) |
| `REEL_API` | shell | server for the dev proxy (default `http://127.0.0.1:5178`) |
| `VITE_API_BASE` | shell | prefix for API calls when the editor is hosted elsewhere |

An optional bearer token (`REEL_TOKEN` on the server) is read from `localStorage["reel.token"]`.

Open a project directly with `/?project=<id>` (the link the server and `reel open` print; old `#/project/<id>` links still work).

## Projects, versions, uploads
- Dashboard (`/`): drop videos anywhere or use "Open file"; each file uploads in 8 MB chunks (`/api/uploads`,
  resumable: pause / resume / cancel, automatic retry when the connection drops, resume after a reload - the
  upload state is in localStorage and, where the browser allows, the file handle in IndexedDB; otherwise the card
  asks to select the same file again). Then the analysis job runs and the project opens. Importing a path that is
  already on the server is only an "Advanced" option.
- Every project lists its versions (thumbnail, name, updated, active / final rendered, open, download final,
  duplicate, rename, delete). `/?project=<id>&version=<vid>` opens a specific version.
- Editor top bar: version switcher + "Duplicate as new version"; undo history is kept per version while the
  editor is open (if the other version changed meanwhile, its history restarts and a notice says so).
- Assets: drop images, B-roll, music or LUTs anywhere in the editor (they upload into the project and appear
  under Media > Assets); drop a file - or drag an asset from Media - onto a field (images, source, file, music
  track) to use it there. The UI shows file names only, never server paths.
- Resilience: each panel has its own error boundary; when the API is unreachable a "Reconnecting…" banner (or
  screen, if a page could not load) retries with backoff and the editor saves pending edits once it is back.

## Timeline (NLE)
- Lane headers: eye (hide), lock, M (mute), S (solo, picture lanes; solo is global like the engine) on effect
  lanes, saved in `plan.tracks`; audio lanes (Voice, Music, SFX) have M and a gain slider.
- Video / Voice lanes are the pieces of `edl.json`: trim, split, delete, reorder; effects, time params and
  words ripple with the footage (locked lanes stay put). Alt+click a voice piece unlinks it so it can slide
  against its picture (`audio_offset`); per-piece gain and mute are in the inspector. Every change re-cuts.
- Clips: opacity, fade in / fade out (draggable handles on the clip), keyframes on opacity and numeric params
  (diamond in the inspector or on the keyframe rows; eases linear / in / out / in-out / hold, copy / paste).
- "+ Add" (or A) adds any effect at the playhead. Export menu: exact frame render, draft render, export.
  The player draws the live preview (`src/preview/`) and only asks the server for an exact still when paused on
  a frame the live preview cannot draw.

## Fonts
`font` params (text, kinetic, captions, backdrop word, spotlight, counter...) use the font picker
(`src/components/fields/FontPicker.tsx`): the effect's bundled quick picks ("In this set": Geometric, Condensed, UI Sans,
Serif...), "Your fonts" (fonts uploaded to the project: upload button or drop .ttf / .otf / .woff / .woff2 up to 20 MB,
delete with confirm; only that project can use them) and "All fonts" (the free catalogue, `GET /api/fonts`, searched
with a debounce and filtered by category and script / language, paged and virtualised; each family is drawn in its own
font, loaded lazily with the FontFace API for the rows in view, three at a time; large CJK families only when
highlighted). The value written is a ref: a bundled kind (`montb`), a catalogue family (`Roboto`, `Roboto:700`,
`Playfair Display:700i`) or `user:<name>`; a catalogue family gets a weight / italic control limited to its styles.
Characters a font lacks fall back to a font of their script (engine and live preview), so any font works in any
language. Ref helpers and search rules: `src/api/fontRef.ts`; faces, project fonts and the search: `src/state/fonts.ts`.
Mock mode has a 40-family sample catalogue (`src/mock/fixtures/fonts.ts`); its catalogue files are not served, so names
show in the UI font there (uploaded fonts do render).

Sizes measured in fractions of the frame width (catalog `unit: 'w'`, or help "x frame width") are shown and typed as
whole px at 1080 wide (0.095 reads 103 px) and stored as the same fraction (`src/model/units.ts`). New text-like clips
get `fit: "wrap"` when their effect has that param.

## History
Every save sends `X-Reel-Source: editor` and `X-Reel-Summary` (what changed), so the server's revision list
reads like an edit log. The History panel shows this session's steps and the saved history (who, when, what,
restore). Undo past the session undoes on the server (across reloads, including edl / transcript changes).
Unsaved edits are kept in IndexedDB and restored after a crash or reload.

## Mock mode
Fixtures in `src/mock/fixtures/` are copies of a real project (`plan.json`, `cut.timeline.json`,
`words_out.json`, `edl.json`); the effect catalog fixture is derived from the engine's effect registry
(`vendor/fx.py`, `studio/effects_pro.py`). A second synthetic project (`long-demo`, 30 min, ~500 clips,
~5000 words) exercises the timeline at scale. Edits persist in `localStorage`. In the browser console:

- `__reelMock.externalEdit()` - simulate an AI edit written to plan.json (arrives as a `{type:"project"}` event)
- `__reelMock.reset()` - restore the fixtures

## Layout
```
src/api/          Api interface, HTTP + WebSocket client, types from the contract
src/mock/         mock Api + fixtures (separate chunk, only loaded when VITE_MOCK=1)
src/model/        pure logic (tested): time, snapping, clip ops + collisions, history, merge, lane layout
src/state/        zustand store, commands (actions), autosave + live sync, playback clock (outside React)
src/components/   top bar, left panel tabs, player, inspector, timeline, export dialog
src/brand/        brand marks (React) and empty-state illustrations
public/brand/     brand sources: isotype, logotype (+ ink version), imagotype, maskable icon, rendered PNG icons
```

Brand: the isotype is a yellow tile with a vertical reel frame, a play mark and a caption line
(`public/brand/isotype.svg`); `public/favicon.svg` is a slightly bolder cut for 16-32 px. `favicon.ico` (16/32/48),
the Apple touch icon and the PWA icons (`manifest.webmanifest`, incl. maskable) are rendered from those SVGs.
The wordmark is set in the UI font stack (Inter / Segoe UI); outline it if it must not depend on fonts.

Design notes:
- The document (plan + words) lives in an undo history of immutable snapshots; every edit is one entry, and
  gestures (drags, sliders, typing) coalesce into one. External changes are 3-way merged with unsaved local
  edits and become a single "External change" entry, so local undo still works.
- Autosave: `PUT /plan` and `PUT /words`, debounced; echoes of our own saves are recognised and ignored.
- Layout (`src/state/layout.ts`): side panels shrink before the player (min 360 px wide); below 1180 px wide
  the inspector becomes a tab of the side panel; the timeline height is capped so the player keeps its
  minimum; transport and toolbars drop secondary controls through container queries instead of overlapping.
  Minimum page size 960 x 560 (scrolls below that).
- Player compare: A/B toggle or hold the backslash key to see the original cut (no effects); split mode shows
  original | edited with a draggable divider. When a preview render exists, the original plays in a second
  muted video kept on the same clock (time, play/pause, rate).
- The playhead, time readout, ruler and waveform update outside React (requestAnimationFrame, transforms,
  canvases); lanes only render clips in the visible window.

## Shortcuts
Space play/pause · F fullscreen (Esc exits) · M mute (volume slider on the speaker icon) · hold \ original · J/K/L shuttle · ←/→ frame · Shift+←/→ 1 s · Home/End · I/O loop in/out · R loop ·
S or Ctrl+B split · E enable/disable · Del delete · Ctrl+C/X/V/D · Ctrl+A · Ctrl+Z, Ctrl+Y / Ctrl+Shift+Z ·
N snapping · +/- zoom (also Ctrl+wheel) · Alt+drag duplicates · Ctrl while dragging bypasses snapping ·
A add effect · Del / Ctrl+C / Ctrl+V act on the selected keyframe first.

# Reel Studio - web editor

React + Vite + TypeScript (strict). Talks only to the server (`docs/CONTRACT.md`, section 3).

```
pnpm install
pnpm dev:mock     # editor on http://localhost:5173 with the in-browser mock API (no server needed)
pnpm dev          # editor against the real server; /api, /api/events (WS), /media, /mcp are proxied to :5178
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
N snapping · +/- zoom (also Ctrl+wheel) · Alt+drag duplicates · Ctrl while dragging bypasses snapping.

# The `mac` scene part

A real-looking macOS desktop for scenes, so a scene reads as a screen recording of someone really using a Mac: menu
bar, windows (browser, a native app with a sidebar, Finder, a code editor, Terminal), dialogs and sheets, menus,
notification banners, a dock, and the motion of real use (a pointer that travels and clicks, typing with a caret,
scrolling, windows opening and closing, presses), each action with its sound event. Internal guide: like every file in
`docs/`, never served.

Files: `scenes/kit/parts/mac.js` (API documented in its header comment) and `scenes/kit/parts/mac.css` (all classes
prefixed `mk-`). A template uses it by listing `"parts": ["mac"]` in `template.json`; it gets `ctx.parts.mac`.

## What is ours and what is not

Everything is drawn by us: the window chrome and traffic-light colours, the layout and spacing follow macOS (that is
what makes it believable), but there is no Apple logo (the menu bar starts with a plain round glyph, or nothing with
`glyph: false`), no Apple wallpaper (four gradients of our own), no app icons or brand marks (app icons are rounded
squares with the runtime's drawn glyphs or two letters), and no product names except as text from params. The code
editor is our drawing of the common layout (activity bar, explorer, tabs, panel) with generic glyphs.

## Units and sizes

A desktop is a box in design px holding a screen drawn in macOS points, scaled by `scale` (px per point). Every
position the API takes or returns (windows, menus, the pointer, `d.pt`) is in screen points. Values that work:

| frame | desktop box (design px) | scale | screen (points) | notes |
|---|---|---|---|---|
| 9:16 1080x1920 | x 40, y 150, 1000 x 1130 | 1.6-1.7 | 625 x 706 / 588 x 665 | system text 13 pt = 21-22 px; page text 15+ pt for 24 px |
| 9:16 with the dock | x 40, y 150, 1000 x 1080 | 1.6 | 625 x 675 | the dock ends at y ~1212: clear of the Reels / Shorts bottom bars (y 1248+) and the caption band (`mac-terminal-run`) |
| 16:9 1920x1080 | x 150, y 50, 1620 x 810 | 1.2-1.35 | 1350 x 675 / 1200 x 600 | leaves the caption band (y 880-1010) free |

Templates that lay out for both formats add `"design_wide": [1920, 1080]` to `template.json`: landscape projects get
that canvas (`W > H` in the template), portrait ones the normal `design`. This is a server feature
(`services/scenes.ts`), usable by any template.

## API (summary; the header of `mac.js` has the full signatures)

Building:
- `desktop({x, y, w, h, scale, dark, wallpaper, frame, app, menus, clock, glyph, menubar})` -> `d` with `pt(node)`,
  `zoom(t, s, x, y, dur)`, `unzoom(t)`, `setApp(t, name, menus)`.
- `window`, `safari` (address field with placeholder, typing, Enter and load bar through `go(t, text)`, start page
  tiles, `load(t)`), `appWindow` (sidebar with headers and rows, `select(i, t)`, toolbar, body), `finder` (icons or
  list view), `vscode` (explorer, tab, highlighted code, integrated terminal), `terminal` (Terminal app with last
  login line and zsh prompt).
- Terminal API (`terminal()` and `vscode().term`): `prompt(t)`, `run(cmd, t)` (typed, or pasted when long; returns the
  time of Enter), `print(lines, t, {gap})` (colours by line start; wraps at the columns; scrolls by whole lines),
  `highlight(row, t)`, `scrolled()`.
- `dialog` (centred alert or a sheet clipped under a window's toolbar; `show`, `hide`), `menu` (`open`, `hover`,
  `pick` with the macOS blink), `notify` (banner from the top right, `show(t, hold)`), `dock` (`bounce(i, t)` with
  the running dot), `icon(glyph, colour, size)`, `paint(node, colour)` (a button filled with a colour, an accent: its
  gradient and a text colour that reads on it).
- Colours that read: app icons, the pointer's name tag and painted buttons take their glyph / text colour from the
  runtime's `textOn` (white, or a dark ink on a light colour); a template never sets white text on an accent itself.
- Texts that fit: the menu bar keeps only the menu titles that fit next to the app name (measured, like macOS), the
  app name stops at a third of the bar; sidebar labels, the banner's title and text, the favourites' labels, the
  address placeholder and the loaded domain shrink a little (`fit`, the runtime's) before an ellipsis; Terminal's
  prompt shortens like a themed zsh prompt (the folder only, then without the host) when it would leave less than a
  third of the row for the command; the pointer's name tag flips to the left / above near the screen's edges.

Motion:
- `cursor(d, {x, y, name, color, size})`: `clickAt(node, t, {shape, ax, ay})` lands ~0.15 s before `t` and clicks at
  `t` (squash 0.82 + ripple + `click`), `moveTo`, `hoverTo`, `shape('arrow'|'hand'|'ibeam')`, `show`, `hide`; an
  optional name tag follows it.
- `type(node, text, t, {speed, focus, until, paste})`: caret, human rhythm, one `typing` event; fields keep their end
  in view as the text grows; the pointer hides while typing (macOS does) and comes back on its next move.
- `scroll`, `open` (zoom-in like macOS, soft `reveal`), `close`, `press`, `select`, `fit` (shrinks a text box's font
  until its text fits), `blink`.
- Positions come from layout offsets (`d.pt`), not from `getBoundingClientRect`, so a window still zooming in or a
  camera move does not shift a click target.

Renderer and sound rules kept by the part: only tweens and sets on the scene's timeline, no callbacks, no timers, no
randomness (the typing rhythm is a sine formula); no sound time depends on a measured value, so the server computes
the same sound list without a browser. `sceneSounds` now runs the declared parts in its Node vm too (the template gets
`parts` there as well), and the runtime calls a part's `finish()` after the template (the last prompt's caret).

## Templates using it

| template | what it shows | duration | beats |
|---|---|---|---|
| `mac-browser-task` | browser start page, address typed, site loads, a field typed, the button pressed, success, banner | 8-16 s | 4 |
| `mac-terminal-run` | Terminal (or the code editor) opened from the dock, a command typed or pasted, output streams, success line lit, camera leans in | 5.5-14 s | 4 |
| `mac-app-window` | a native app: section picked, list appears, toolbar action, permission sheet allowed, rows done one by one, banner | 6.5-14 s | 4 |

All three have 9:16 and 16:9 layouts (`design_wide`), English defaults, every text param limited to what fits its box
(long values shrink with `fit` or keep their end in view), and recipes in `knowledge/recipes/` (`mac-browser-task`,
`mac-terminal-run`, `mac-app-window`).

## Measured (2026-10-29, this Linux PC)

- `build_scene` of each template: 0.43-0.84 s (first build of a process ~0.7-0.85 s); built file 1.71 MB with fonts
  inline (the part adds ~20 KB minified JS + CSS to the templates that declare it, nothing to the others).
- Sound events per build, typical durations: browser 8, terminal 6-8, app window 12-13; all computed without a
  browser.
- Stills: 9 frames + contact sheet in ~3-4 s per scene.

## Still missing or weak

- A bundled monospace font: the terminal and the editor use Menlo / DejaVu Sans Mono / Liberation Mono from the
  renderer's machine (same metrics, so wrapping holds); a vendored OFL or Bitstream-licence mono would make every
  machine identical.
- Context menus, Finder, the plain window, `scroll` and `hoverTo` are built and documented but no template uses them
  yet (a "file dragged into an app" or "right click, reveal in Finder" template would).
- No drag and drop helper, no window resize or minimise, no Mission Control or app switcher, no Spotlight.
- The code editor's syntax colouring is a small tokenizer (keywords, strings, numbers, comments, calls, types), good
  for JS / TS / Python / shell; other languages colour less.
- In 9:16 the code editor shows ~46 columns: longer code lines are cut at the edge (like a real editor).
- The address bar has no autocomplete dropdown; Safari has no tabs bar (the "separate" layout only).

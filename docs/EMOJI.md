# Emoji and sticker library

Our own emojis and stickers, drawn in code: never copied or traced from a vendor set. Every item exists in two styles:

- **flat**: solid colours, one flat shade tone per body (a crescent on round bodies, a band on panels), a small shine;
- **volume** (soft 3D): gradient bodies lit from the top left, a darker rim, a specular highlight, a visible thickness
  under panels, glints on eyes, a darker copy under bold line symbols.

219 items in 13 categories: faces 24, hands 15, hearts 15, symbols 23, arrows 14, money 14, time 9, communication 15,
tech 29, media 13, clinic 16, food 18, nature 14.

## Files

| path | what |
|---|---|
| `tools/emoji/kit.py` | the grid, the shape helpers, the parts, the two styles, the drawing format and the SVG writer |
| `tools/emoji/set_<category>.py` | the items of one category |
| `tools/emoji/build.py` | validates and writes the library; `--sheet out.png` draws a contact sheet without writing anything |
| `library/emoji/catalog.json` | name, category, keywords (English) and default colours of every item |
| `library/emoji/draw.json` | the drawing of every item in both styles (what the engine, the preview and scenes draw) |
| `library/emoji/svg/<style>/<name>.svg` | the same drawings as standalone SVG files with the default colours |
| `studio/emoji.py` | catalogue, rasteriser, `python -m studio emoji png | sheet | previews` |
| `studio/emoji_fx.py` | the `emoji` effect |
| `web/src/preview/emoji.ts`, `web/src/preview/fx/emoji.ts` | the same drawings and effect in the live preview |
| `server/src/services/emoji.ts` | catalogue, search, previews, drawings for the editor, SVG for scenes |

Generated files are committed; run the build after changing a set:
`.venv/bin/python tools/emoji/build.py` (then `--check` in CI, or `python -m pytest tests/test_emoji.py`).

## Grid and drawing format

A 128 x 128 grid; items fill about 8 to 120 and are centred. A drawing is a list of nodes:

```
{"d": "M64 8C...Z", "f": paint}               even-odd fill of a path (absolute M / L / C / Z only)
{"d": "...", "s": "k", "w": 6}                stroke, round caps and joins
optional "o": 0.5 (opacity), "c": i (clip to node i's path, even-odd); a node with neither f nor s is a clip only
paint = token | {"t": "l", "x": [x1, y1, x2, y2], "s": [[offset, token, alpha], ...]}     linear gradient
              | {"t": "r", "x": [cx, cy, rx, ry], "s": [...]}                             radial, axis-aligned ellipse
```

Gradient stops that change alpha keep the same colour, so every renderer interpolates them the same way.

## Colour tokens

`p`, `s`, `a` = the item's primary, secondary and accent colours (its defaults in `catalog.json`; recoloured by the
effect's `color`, `color2`, `color3` or a scene's `tint`), `k` = ink `#2B2320`, `w` = white, or a fixed `#RRGGBB`.
A suffix `+n` mixes n % toward white, `-n` n % toward black: `c + (255 - c) * n / 100` or `c * (1 - n / 100)`, rounded
half up. The engine, the preview, the server and the SVG writer use this exact arithmetic.

Palette the items pick their defaults from (`kit.PAL`): yellow `#FFC83D`, gold `#F7B731`, orange `#FF8A3D`, red
`#F2464B`, pink `#FF6FA0`, rose `#FF9DB5`, purple `#8B6CF2`, violet `#B07CFF`, blue `#3B8CFF`, sky `#6CC6FF`, teal
`#1FC2B0`, mint `#5EDBA8`, green `#35C36B`, lime `#A5D93A`, brown `#B4784A`, tan `#E3B07A`, cream `#FFF1D6`, grey
`#AEB7C6`, slate `#5B6577`, navy `#2E3A59`, skin `#F6C18F`, white `#F4F6FA`, silver `#C9D1DD`, black `#3A3540`.
Brand kits recolour through `p` (a brand's primary on a medical cross, a rocket, a chart); hands take a skin tone
through `p`.

## Parts (kit.py)

- `body(path, mat, form)`: a volume. `form` = `sphere` (round: faces, hearts, coins, fruit), `plate` (a panel: phones,
  cards, calendars; the volume style adds a visible thickness, `depth=`), `cyl` (a vertical cylinder: cups, pills,
  handles), `flat` (no shading). Options: `shine=False`, `light=(x, y)`, `clip=Path`.
- `fill(path, mat)`: a flat region drawn the same in both styles; `glint=True` adds an eye glint in volume.
- `stroke(path, mat, w)`: a line with round caps; `glyph(path, mat, w)`: a bold line symbol with depth in volume.
- `only('flat' | 'volume', *parts)`: style-specific details.
- Shapes: `circle`, `ellipse`, `rect`, `rrect`, `poly`, `rpoly` (rounded corners), `blob` / `curve` (smooth through
  points), `arc`, `sector`, `ring`, `capsule`, `star`, `heart`, `drop`, `cloud`, `puff`, `flame`, `band` (a thick
  polyline), `arrow_shape`; paths `+` (even-odd), `.move`, `.scale`, `.rot`, `.flip`.

## Adding an item

1. Add it to the right `tools/emoji/set_<category>.py`:
   `item('name', CAT, 'english, keywords, at least two', [parts...], p='red', s='gold', a='blue')`.
   Names are lower-case English words joined by `-`; keywords are what a user would say (the AI translates).
2. Look at it in both styles, on light and dark, at 64 px:
   `.venv/bin/python tools/emoji/build.py --sets <category> --sheet /tmp/x.png --cols 6 --size 128 [--bg dark]`.
   Check it is our own drawing, not close to a vendor emoji.
3. Build the library, run `tests/test_emoji.py`, commit the set and the generated files.

## The effect and the tools

- Effect `emoji` (docs/AI.md "Emojis and stickers"): `name` (param type `emoji`), `style` volume | flat, `anim` pop |
  bounce | wiggle | float | spin-in | burst | none, `size`, `angle`, `anchor` / `x` / `y`, `color` / `color2` / `color3`,
  `outline` (white die-cut rim), `shadow`, `behind`, `count` / `seed` (burst). The curves are the `sticker` effect's
  (pop, bounce, wiggle) plus spin-in and float, identical in the engine and the live preview.
- MCP / REST / CLI: `list_emojis` (categories with counts, a page of at most 40 names), `search_emojis` (at most 8 per
  request, preview links signed for 1 h, optional preview images), `reel emojis [search ...]`. The drawings are served
  only to the editor (`GET /api/emojis/draw`, 24 per request) and to built scenes (the SVG of the items they use).
- Scenes: `emoji(name, {style, size, x, y, parent, tint})` and `emojiIn(tl, node, t, anim)` in the kit runtime;
  `build_scene` bundles only the items named in `emoji('<name>' ...)` literals or in params marked `"emoji": true`.
- Previews: `GET /api/emoji-previews/<name>.<style>.<64|128|256>.png`, drawn by the engine on first use and cached in
  `<state>/cache/emoji/`.

## Parity (live preview = export)

`node web/src/preview/parity/emoji.mjs [--sizes 96,192] [--only a,b] [--color #hex]` draws every item with the
preview's own code in headless Chrome (SwiftShader unless `--gpu`; it starts and stops its own dev server and browser)
and `tools/emoji/parity.py` compares each drawing with the engine's. Measured 2026-10-30 on this Linux PC, all 219
items x 2 styles, MAD 0-255 over the item's pixels: 96 px flat 1.79 / volume 1.89 (worst 7.8, thin strokes and tiny
confetti), 192 px flat 0.97 / volume 1.03 (worst 4.7); recoloured (`--color #7A3CFF`, 6 items, 192 px) 0.75 / 0.79.
The effect's entrance curves are the same functions on both sides (tests/test_emoji.py, web/test/emoji.test.ts); the
placement, rim and shadow are the `sticker` effect's.

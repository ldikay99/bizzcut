# Idea library

703 video and scene ideas written for Reel Studio, one JSON object per line in `ideas.jsonl`. Internal product
knowledge: never served raw to clients. AIs reach it only through search tools that return a few matching ideas per
request (minimum disclosure, see docs/VISION.md section 5).

## Fields
| field | meaning |
|---|---|
| `id` | `idea-0001` ... `idea-0703` |
| `title` | short name |
| `category` | hook, product, explainer, data, social-proof, process, transition, overlay, background, end-card, class-screen, loop, typography, 3d-depth |
| `intents` | short English phrases of what a user may ask for (the client AI translates any language) |
| `formats` | `9:16`, `16:9`, `1:1` |
| `duration` | `[min, max]` seconds |
| `brief` | what to build: timed beats, 9:16 layout keeping the caption band clear, motion, palette from the user's footage / brand, captions |
| `uses` | platform pieces it relies on (scene, effects, transitions, place_media layouts) |
| `sound_events` | events the scene emits for the sound engine |
| `tags` | techniques (svg, canvas, particles, 3d-css, typography, ui-mock, chart, map ...) |

## Counts by category
product 180, explainer 131, hook 100, background 42, process 40, transition 36, loop 34, data 29, social-proof 26,
class-screen 23, 3d-depth 20, overlay 18, typography 15, end-card 9.

## Rules
- Every idea is adapted to the user's video: palette from the footage, captions identical to the video's, beats on the
  words, the market of the video (language, currency, phone formats). Real numbers only when the user gives them.
- Ideas describe designs. Code lives in the server-side scene templates and is never part of this library.
- New ideas from real usage (the idea vault, docs/PHASES.md phase 5) are reviewed and added here.

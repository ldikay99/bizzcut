---
name: reel-edit
description: Edit a talking-head reel or long video in Reel Studio to a professional standard through MCP - read the video, cut it, build the hook, choose transitions by intent, place graphics and captions without clutter, set sound, check and export. Use when the user asks to edit, improve, recut, make a hook, add effects, or "make it look professional".
---

# Professional reel edit

## Read before touching anything
1. `get_guide` once per session (formats, positions, lanes).
2. `get_timeline` (cuts with their transition, shots, sentences, clips per row, free stretches), `get_transcript`,
   `list_pieces`.
3. `grab_frame` across the video: where the face is, where the empty space is, which moments make good cards.
4. Ask only what you cannot see: the goal of the video, the audience, real numbers to show (never invent them).

## Cut
- `cut_silences {mode: "suggest"}`, `cut_phrase {text, mode: "suggest"}` for false starts and fillers; apply only what
  helps the pace. Nothing is cut without an explicit call.
- Plain trims and lifts leave gaps; close them on purpose (`close_gaps rows: ["footage"]`). One call = one undo step.

## Hook (first ~6 s, the strongest part)
Show what is coming, not only a headline:
- `refs` push with live `@t` clips of later moments;
- a `text` / `kinetic` title on the key line (times from `find_phrase`);
- a `crash-zoom` on the first cut.

## Transitions by what the cut does
| Cut | Transition |
|---|---|
| rush into a problem or an example | `zoom-in` |
| into a cutaway or a new idea | `zoom-through` |
| reveal | `zoom-out` |
| punch line | `crash-zoom` |
| big number | `shake-cut` |
| soft topic change | `light-leak` / `blur-dissolve` |
| reveal flash | `flash` |
| chapter or time jump | `dip` black |

Every cut gets one. `spin-zoom` at most once per video. Rejected unless asked by name: `whip`, `push-transition`,
`slide`, `the-bill`.

## Graphics and captions
- One graphic layer at a time; clean seconds between strong moments. Graphics must fit what is said at that moment.
- Never cover the face; small labels sit in the empty space you saw in `grab_frame`, then check with `still`.
- Captions only where nothing else is on screen, never repeating text already shown.
- Support takes for whole stretches: skill `support-takes`.

## Sound
- Voice strong and even, peaks never above 0 dB; master -10 LUFS, true peak <= -1 dBTP.
- Music under the voice (ducking), sfx on animations and transitions; `sfx: off` on clips where a sound would distract.

## Check and deliver
- `check_edit` (problems, warnings, cuts without a transition).
- `still` at the middle of every new clip and look at it.
- `export` with the preset the user needs (reels-1080 for vertical social). Give the user the result, not the process.
- Another version = a new version (`create_version`), never overwrite the user's.

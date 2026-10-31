# Edit in a measured style

The user shows a few videos edited the way they like ("edit mine like these") or points at one of their own finished
edits ("like I did this one"). The platform measures how those videos are edited - cut speed, transitions, camera moves,
captions, text cadence, sound, hook timings - and keeps it as a named style of that user. Every new video can then be
edited in it, and the style learns the user's corrections as rules.

## Intent
- "edit my video like these", "same style as these reels", "make it look like this creator's videos", "use my usual style",
  "edit it like the last one", "keep this as my style", "apply my style"

## Use when / avoid
- Use when the user gives 3 to 6 videos of ONE format (same kind of shot, same captions, similar pace), as files or public
  direct links; or names one of their finished edits.
- One or two references still work but the numbers are weak: say so and suggest adding more.
- Social links (YouTube, Instagram, TikTok, ...) are refused: ask the user for the files.
- Avoid mixing formats in one style (a podcast clip and a talking-head reel): measure_style leaves the odd one out and says
  why; make two styles instead.
- Never reuse the references' footage, music, texts or graphics: a style is numbers only.

## Duration
Measuring: each reference is analysed once (about half its length on a CPU, with its words), then cached. Applying: seconds.

## Beats (workflow)
1. Bring the references into the project: `import_asset` (or `start_upload` for big files).
2. `measure_style {id, name, assets: [...], wait: true}` - or `style_from_project {id, name}` for one of the user's edits.
3. Read the result: `format` (one line), `pace`, `transitions.mix`, `zoom`, `captions`, `sound`, `hook`, `warnings`
   (left-out references, numbers that vary a lot). Look at two or three keyframes of the references
   (`reference_frames`) for what is never measured: caption font, accent colour, case.
4. `update_style {style, set: {"captions.font": "...", "captions.accent": "#...", "captions.case": "upper"}}` with what you
   saw. Tell the user the style in two lines (pace, captions, transitions, music).
5. On the user's project: clean the take first if it is raw (recipe `clean-a-raw-take`).
6. `apply_style {id, style}` (suggest): read `done`, `check` (problems), `suggestions` and the style's `rules`.
7. `apply_style {id, style, mode: "apply"}` - or `new_version: "<name>"` to keep the current edit as it is.
8. Follow each suggestion with the user: pauses (`cut_silences` suggest at the style's pause), music (`list_music`), graphics
   at the measured cadence that fit what is said.
9. `check_edit`, then `still` at the middle of new clips: faces clear, captions readable.
10. Every correction the user makes ("captions smaller", "fewer zooms") becomes a rule: `update_style {add_rules: [...]}`.

## Common mistakes
- Applying a style measured from references of different formats without reading its warnings.
- Copying the references' palette into the client's graphics: the brand kit decides colours, the style only the rhythm.
- Following the references' hard cuts when the user's editorial rules want a transition on every cut: ask which way.
- Forgetting the rules a style carries: they are the user's taste, apply them on every video.
- Treating heuristic numbers as exact: captions band and size, camera moves and music come from image and sound
  heuristics - confirm the ones that matter by looking.

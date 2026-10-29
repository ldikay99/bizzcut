# Terminal moment

A terminal window on screen: a command is typed, its output streams line by line, and one result line lights up. For
tech videos and classes, it turns "I ran this" into something the viewer sees happen.

## Intent
- en: "terminal", "show the command", "command line", "run the script on screen", "code moment", "console output"
- es: "terminal", "muestra el comando", "línea de comandos", "correr el script en pantalla", "consola"

## Use when / avoid
- Use in classes (skill `class-video`) and developer content when the speaker runs a command and the result matters:
  an install that succeeds, a test that passes, a deploy URL that appears.
- Rebuild the moment from the real command and real output the user gives (or a real capture); keep it short.
- Avoid when a real screen capture already shows it clearly (`screen-capture-polish`); avoid long logs; avoid reading
  the command aloud as narration (commands go in the video description).

## Duration
4-12 s; one command per take, two at most.

## Beats (8 s)
- 0-0.4 s: the window is already on screen at frame 0 with its title bar and an empty prompt; the cursor blinks.
- 0.4-1.6 s: a short command types at 0.08-0.1 s per character (12 characters = 1.2 s); a long one (over 30
  characters) is pasted at once.
- 1.6-1.9 s: a 0.25 s pause, then Enter: the line commits, the cursor drops a line.
- 1.9-5.0 s: output streams line by line, 0.04-0.08 s per line, in bursts with 0.3 s pauses where real work happens;
  the window scrolls by sets when the text passes its bottom.
- On the speaker's word ("and it works"): the result line highlights (accent bar, bold), the rest dims to 45 %.
- 5.6-8.0 s: camera pushes 1.0 -> 1.25 on the result line; hold; the cursor keeps blinking on the new prompt.

## Layout
### 9:16 (1080 x 1920)
- Window x 72-940, y 260-1260 (868 x 1000), radius 20 px; title bar 64 px with three small dots and the window title
  in 24 px; inner padding 32 px.
- Monospace 26-30 px, line height 1.4: about 36-44 characters per line; wrap long lines, never shrink below 26 px.
- Caption band free; captions only if the speaker is not shown and the video uses them.
### 16:9 (1920 x 1080)
- Window x 160-1360, y 120-860, monospace 24-28 px; the presenter in the right third or a corner inset.

## Motion
- Typing: one set per character (no tween on text); the cursor sits after the last character.
- Cursor blink at 1 Hz: 0.5 s on, 0.5 s off, done with sets across the whole take; solid while typing.
- Output: each line set visible on its time (no fade), with an 8 px rise 0.12 s for the first line of a burst only.
- Highlight: an accent bar scales in from the left behind the line, 0.3 s `power3.out`; dimming of the rest 0.3 s.
- Window entrance (if not on screen from frame 0): rise 40 px + fade, 0.45 s `power3.out`, no overshoot.
- Camera push on the result: 0.6 s `power2.inOut`, starting 0.2 s before the word.

## Palette
- Window: near-black tinted 6 % toward the brand (not pure black), title bar 4 % lighter; text off-white at 88 %.
- Prompt in the accent; output in neutral grey at 70 %; errors in a warm red; the success line in the success colour.
- Background around the window: the brand field or the footage blurred 24 px.

## Typography
- One monospace face with clear 0/O and 1/l; weight 400, prompt and result weight 700.
- Window title in the UI sans 24 px at 60 %.

## Sound events
`typing` once for the typed run (with its duration), `click` on Enter, `tick` for the first output bursts (thinned),
`success` on the highlighted result.

## Variations
1. **Split with the result:** the terminal on top (9:16 y 140-760), and below it the effect of the command appearing
   (the site loading, the file created) when the result line lights.
2. **Editorial print:** no window chrome; the command set huge in monospace 64 px on the brand colour field, the output
   as a small tracked column beside it, the result line in a white box.
3. **Floating in depth:** the window tilted 10 deg in 3D (perspective 1600 px) over the footage blurred 24 px, with a
   second window behind it at 50 % and 10 px blur showing the editor (see `depth-cards`).

## Common mistakes
- Secrets on screen: API keys, tokens, passwords, emails, full home paths, server addresses. Replace with
  `[key hidden]`, `~/project`, or hide the line.
- Typing a 60-character command letter by letter; paste long commands.
- Output appearing all at once or fading slowly; stream it by lines.
- An invented output that the real command does not produce.
- Text under 26 px on a phone.

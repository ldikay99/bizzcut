# Mac terminal run

A command run for real on a Mac: the pointer opens Terminal (or a code editor) from the dock, the command is typed at
the zsh prompt, the output streams and scrolls, the success line lights up as the camera leans in. Template
`mac-terminal-run`; it is the real-desktop version of `terminal-moment`.

## Intent
- "run the command on a Mac", "show the install", "tests passing", "deploy from the terminal", "open VS Code and run
  it", "the script works", "class: run this in your terminal"

## Use when / avoid
- Use in classes and developer content when the moment is that a real command works: an install, tests, a build, a
  deploy, an agent started from the command line.
- Use the real command and its real output (from the user or a capture); trim long logs to the lines that matter.
- `app: "code"` when the code itself is part of the story (the file that was just written, then the tests).
- Avoid long logs, secrets on screen, and commands read aloud as narration.

## Duration
5.5-14 s (template range); 7.5 s typical.

## Beats (7.5 s)
- 0-0.45 s: the desktop with the dock, the pointer heads to the app's icon; click at 0.45 s, the icon bounces and gets
  its running dot, the window zooms open (0.34 s) and the menu bar switches to the app.
- 1.05 s: (editor: a click into its terminal panel) the command is typed so that Enter lands on beat 2: short commands
  at 0.03-0.075 s per character, over 46 characters pasted at once (a shortcut sound), like a real user.
- 2.8 s: Enter; 0.25 s later the output streams line by line (up to 0.24 s apart), wrapping at the terminal's columns
  and scrolling by whole lines when it reaches the bottom.
- 5.0 s: the success line prints bold with a green bar growing behind it; the camera leans in (1.28-1.3, 0.8 s) on it;
  a new prompt blinks. Optional banner (`notify_title`) 1.3 s later.

## Layout
### 9:16 (1080 x 1920)
- Desktop card x 40-1040, y 150-1280 at 1.6 px per point; Terminal window 597 x 470 points with 15.5-point type
  (about 25 px, 64 columns); the editor 604 points wide with 14-point code (keep code lines under ~46 characters).
### 16:9 (1920 x 1080)
- Desktop card x 150-1770, y 50-860 at 1.25 px per point; Terminal 720 points wide (13-point type), the editor 860.

## Motion
- Terminal rows appear as sets (no fades); the screen jumps a whole line when it scrolls; the block caret blinks at
  0.53 s and is solid while typing.
- The pointer hides while typing (macOS does) and never covers the output.
- The camera moves once, on the result; never zoom twice in a 7 s take.

## Palette
- Terminal dark (`#1c1c1e`, text 90 % white) or light (`theme: "light"`); prompt in blue, checks and "ok" green,
  warnings amber, errors red, "$" / ">" lines grey. The success bar is the success green.
- Wallpaper `dusk` by default for dark terminals, `dawn` or `ocean` for light ones.

## Typography
- The system monospace (Menlo where the renderer has it, DejaVu Sans Mono or Liberation Mono otherwise: the same
  metrics); UI chrome in the kit sans.

## Sound events
`click` on the dock icon, `reveal` (soft) as the window opens, `click` into the editor's terminal, `typing` for the
command (or `shortcut` when pasted), `enter`, one quiet `tick` as the output starts, `success` on the result line,
`notify` for the optional banner.

## Variations
1. **Editor and tests:** `app: "code"` with the file that matters open; the tests run in the integrated terminal.
2. **Install for a class:** a long install command pasted, real installer lines with a `warn:` line, a banner
   "Install finished" (`notify_title`), then the speaker continues on the new prompt.
3. **Light and calm:** `theme: "light"`, `wallpaper: "dawn"`, a single short command (`git push`) and three lines of
   output, for non-technical audiences.

## Common mistakes
- API keys, tokens, emails, server addresses or real home paths on screen (use `~/project`, `[key hidden]`).
- An output the real command does not print, or a fake version number.
- Typing a long command letter by letter; it reads as slow and fake.
- Code lines too long for the editor at 9:16 (they are cut at the edge, like a real editor).
- A success line that says more than the speaker does.

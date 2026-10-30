# Mac app window

A desktop app used for real on a Mac: the pointer picks a section in the sidebar, its list appears, the toolbar action
is pressed, a permission sheet slides down and is allowed, every row is marked done one after another, and a
notification confirms it. Template `mac-app-window`.

## Intent
- "the app does it for me", "it asks before acting", "send them all at once", "approve and it's done", "desktop app
  demo", "an assistant on your computer", "automation with permission"

## Use when / avoid
- Use when a desktop app or an assistant acts on several items for the user (reminders, invoices, approvals,
  messages, syncs) and consent matters ("it asks first").
- The rows are the user's real kind of items with made-up, local-looking names (never real customers' data).
- Avoid for web pages (`mac-browser-task`), commands (`mac-terminal-run`), phone apps, or a single item (the sheet and
  the per-row ticks need 2-5 rows).

## Duration
6.5-14 s (template range); 8 s typical.

## Beats (8 s)
- 0-0.9 s: the window on the desktop from frame 0, an empty first section; the pointer travels to the sidebar.
- 0.9 s: click on the section: the selection jumps (instant, like macOS), the title switches, the rows rise in
  (0.06 s apart, 8 points, 0.28 s).
- 2.2 s: the pointer goes to the toolbar action; click at 2.5 s, press; 0.12 s later the permission sheet slides down
  from under the toolbar (0.32 s) and the list dims to 55 %.
- 4.0 s: click on Allow at 4.2 s; the sheet slides back up; each row's pill turns from pending to done 0.12-0.32 s
  apart (pop `back.out(2.4)`); the pointer moves off the list.
- 6.0 s: success; 0.35 s later the banner slides in from the top right. Calm to the end.

## Layout
### 9:16 (1080 x 1920)
- Desktop card x 40-1040, y 150-1280 at 1.7 px per point (system text 13 points = 22 px); the window 564 x 560
  points with a 158-point sidebar; rows 58 points tall, names 14.5 points.
### 16:9 (1920 x 1080)
- Desktop card x 150-1770, y 50-860 at 1.25 px per point with a dock (the app's icon running); the window 880 points
  wide, sidebar 200.

## Motion
- Pointer: 0.4-0.95 s moves with a slight arc, click 0.15 s after arriving, squash and ripple; the UI answers in
  0.02-0.12 s.
- The sheet belongs to the window: it slides from under the toolbar and is clipped there, never floats.
- Rows tick in order, top to bottom; nothing else moves while they do.

## Palette
- The palette's accent is the app's colour: its icon, sidebar glyphs, toolbar button and Allow button. Done pills in
  the success green; pending pills neutral grey.
- Light by default with the `ocean` wallpaper; `theme: "dark"` with `dusk` for night stories.

## Typography
- The kit sans at system sizes (13-15 points), weights 500-700; the sheet title 14 points bold, its text 12.5.

## Sound events
`click` on the section (with a silent `select`), `click` on the action, `pop` as the sheet appears, `click` on Allow
(the sheet closing is silent), `check` on the first row and soft `tick`s on the next ones (the engine thins them),
`success`, `notify`.

## Variations
1. **Approvals:** sections "Inbox / Approvals / Paid", rows of invoices, the action "Approve all", done "Approved".
2. **Assistant with a name:** `cursor_name` with the assistant's name; the sheet asks permission in its own words; the
   banner reports what it did.
3. **Night run:** `theme: "dark"`, `wallpaper: "dusk"`, clock at a late hour, done label "Scheduled".

## Common mistakes
- Real people's names, phone numbers or amounts in the rows.
- A permission text that promises what the product does not do; keep it to what is said.
- More than five rows (the ticks get too fast to read) or rows whose detail repeats the name.
- Sidebar labels over ~18 characters: they are cut with an ellipsis, like macOS does.

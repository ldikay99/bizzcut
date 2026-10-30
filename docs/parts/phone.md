# Kit part: phone

A real-looking iPhone-style device and the apps people use on it, for scenes that must look like someone is really
using a phone (Phase 14). Our own code and drawings: no Apple logo, wallpapers or app icons, no brand artwork; the
device shape, the Dynamic Island, the iOS-like layouts and the frosted materials are drawn with CSS and our glyphs, the
type is the kit sans (Inter). Internal document: like the rest of `docs/`, never served.

Files: `scenes/kit/parts/phone.js` (the API, documented in its header) and `phone.css` (every class starts with
`iph-`). A template gets it by declaring `"parts": ["phone"]` in its `template.json`; it is then `ctx.parts.phone`
inside `scene.js`. Templates that do not declare it never carry it.

## How it works
- The device is drawn in device points (screen 393 x 852, frame 15 pt) and scaled with one transform to the width the
  template asks for (`create({width})`): 580 px wide in a 1080 x 1920 design is a 1209 px tall phone, 1.37 px per point.
- Everything is a pure function of the timeline time: sets and tweens only, `fromTo` with `immediateRender: false`
  whenever a property is animated more than once (start values are explicit, so a renderer that seeks in chunks gives
  the same frame), seeded jitter for typing, no callbacks.
- Layout is measured once, at build time, in `commit()`, in three steps: every view measures (the chat lays itself out
  in the state of every moment where something changes - a message, typing dots on / off, the keyboard - and keeps the
  scroll offset that puts the newest line just above the composer; the lock screen measures its cards), then the
  deferred work runs (tap positions in the layout and scroll of their moment, camera focus targets, key positions),
  then the views write their tweens. Nothing touches inline styles after a `tl.set` was scheduled on them.
- Chat items take room only while they are on screen (`display: none` before their time, typing dots removed when the
  answer arrives), so the layout and the scroll stay right.
- Sounds are marked with `S()` by the helpers (each takes `{sound: false}`); the server's browserless run of a template
  (`services/sceneSounds.ts`) now also runs the declared parts, so these sounds reach `build_scene` and `scene_sound`.
  Sound times never depend on measured layout.

## API (summary; the header of phone.js is the reference)
| call | what |
|---|---|
| `create({x, y, width, finish, time, carrier, battery, tint, wallpaper})` | the device: titanium band (natural, black, white, blue) with its reflection, buttons, antenna lines, bezel, Dynamic Island, status bar (carrier on the lock screen, time elsewhere; signal, wifi, battery), home indicator, screen glare. `wrap` (move the phone), `cam` (focus zooms), `screenEl` |
| `lock({date, time, widget, wallpaper})` | lock screen: wallpaper, lock glyph, date, big time, optional counter widget, flashlight and camera buttons. `push(n, t)` a notification (newest on top, older ones pushed down, the overflow folded into a stack), `count(values, times)`, `expand(card, t, actions)` -> `{rows, close(t)}`, `confirm(card, text, t)` (the stack re-flows) |
| `home({apps, dock, search})` | home screen: 4-column grid of our icons with labels, search pill, frosted dock, badges; `icon(name)` |
| `chat({name, status, avatar, dark, placeholder, keys, right})` | chat app: header, bubbles with tails, typing dots, suggestions, receipts, composer, keyboard with the QuickType bar. `sep`, `user`, `reply(text, t, {cards})`, `typing(t0, t1)`, `chips`, `receipt`, `keyboard(t0, t1)`, `type(text, t, {dur})`, `send(t)`, `ask(text, t)`. The composer grows a line at a time as the typed text wraps (up to 5 lines, then its text scrolls) and the thread scrolls by as much; a scroll never stops with a message half cut by the top edge (the newest stays whole) |
| cards | `confirm` (green check, title, detail), `list` (icon rows with values), `progress` (bars that fill), `buttons` |
| `screen({title, subtitle, back, groups, button, dark, plain})` | generic app screen: nav bar, large title, grouped rows (icon, title, detail, value, chevron), primary button; `scrollTo(dy, t)` |
| `show`, `unlock(t, view)`, `open(view, t, fromIcon)`, `notify(n, t)`, `banner(n, t)` | moving between views: cut / fade, Face ID unlock with the swipe, app launch growing from its icon, a notification into the lock stack or as a banner over any app |
| `tap(target, t, {hold})`, `swipe(...)`, `type(el, text, t)`, `island(t, {glyph, text, hold})`, `sheen(t)`, `focus(target, t, {zoom})` | the touch (comes down, presses the target, ring on the lift; `hold` for a long press), plain typing, Dynamic Island live activity (status items fade while it is wide), the band reflection, a camera push toward a target |
| `commit()` | last call of the template |

## Colours and texts that read
- The tint (the accent, or iOS blue) is used three ways, each picked to read (runtime `textOn` / `readable`, WCAG 4.5:1):
  `--iph-tint` fills (sent bubbles, buttons, send), `--iph-on-tint` is the text and glyphs on it (white, or a dark
  ink on a light tint), `--iph-ti` is the tint as text on the app (chips, links, header glyphs): deepened on a white
  app, lifted on a black one. App icons and the chat avatar pick their glyph colour from their own gradient; the
  island's glyph from its colour.
- The `palette` wallpaper deepens the accent where white text sits (status bar, date, clock) and the confirmation green
  of a lock-screen notification is dark enough for a frosted card over any wallpaper.
- Notification titles, subtitles and texts shrink a little before iOS's ellipsis / line limit (4 lines on the lock
  screen, 6 expanded); a home-screen label that does not fit shows its first word (an app's short display name);
  the island's text shrinks to fit the widest pill.

## Templates
| template | what it shows | duration | sounds (typical) |
|---|---|---|---|
| `phone-chat-assistant` | home screen, the app opens, the question typed on the keyboard and sent, a reply with a confirmation card, a suggestion tapped, a second reply with a list or progress card, a check in the island | 10.5-16 s (12) | tap, tap, typing, message_out, message_in, card_land, tap, message_out, message_in, card_land, success (11) |
| `phone-approval` | lock screen, the approval notification, long press opens its actions, approve tapped, green confirmation, the island shows the action running | 5.5-10 s (7) | notify, tap, pop, tap, success (5) |
| `phone-notifications` | lock screen with a counter widget, 3-8 notifications arriving (orders, leads, payments), the stack folding, the counter climbing and pulsing | 5-14 s (8) | notify x n (quieter after the third), success |

Recipes: `knowledge/recipes/phone-chat-assistant.md`, `phone-approval.md`, `phone-notifications.md`.

Brand kit (docs/CONTRACT.md "Brand kit"): the phone takes its accent and wallpaper from the scene palette, which is the
brand's by default; with a kit, `app_name` defaults to the brand name and `phone-chat-assistant`'s `avatar` (a glyph name,
or 1-3 letters drawn in the chat header) to its initials. Params win.

## Measured
- Part source 54 KB JS + 26 KB CSS; a built phone scene is about 51 KB larger than a template without parts
  (1.713 MB vs 1.662 MB, the inlined fonts dominate both).
- Reviewed with stills at 1080 x 1920 (12 + 8 + 8 frames, plus a Spanish dark-theme build with every text at its schema
  maximum at the shortest duration): text wraps inside bubbles and cards, nothing clipped, the newest message fully
  above the composer at every still, taps on their buttons.

## Still missing
- An Android phone (frame, status bar, gesture bar, Material-style apps).
- No landscape device and no 16:9 phone template (the part sizes to any width; the templates are 9:16 designs).
- No photo / image bubbles, voice notes, reactions or read receipts with avatars; the keyboard has letters only (no
  numbers layer, no accented key menu: characters without a key just appear).
- Home screen pages, widgets on the home screen, Control Center, app switcher.
- Not exposed yet as task-scoped scene tools beyond the three templates (the plan of Phase 14, step 5).

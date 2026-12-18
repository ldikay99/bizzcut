# Mac browser task

Someone really uses a web app on a Mac: the browser's address is typed, the site loads, a field is filled, the main
button is pressed and the page answers with a success state and a notification. It reads as a screen recording, and
it is built from drawings (template `mac-browser-task`), never from a capture of a real product.

## Intent
- "show it being used on a computer", "screen recording of the web app", "demo on a Mac", "someone signs up / books /
  creates it in the browser", "it takes ten seconds", "use it from your laptop"

## Use when / avoid
- Use when the product lives in the browser (SaaS, booking site, store back office, an assistant's web app) and the
  speaker says how fast or simple a task is.
- Use the real task of the user's product: its name, its field labels, the value a customer would type, its own
  confirmation words. Ask for them when the brief does not have them.
- Avoid for phone apps (a phone scene), command lines (`mac-terminal-run`), desktop apps with a sidebar
  (`mac-app-window`), and when a real capture of the product exists and is clean (`screen-capture-polish`).

## Duration
8-16 s (template range); 10 s typical. Under 8 s the address step feels rushed: start on the loaded page instead
(variation 1).

## Beats (10 s)
- 0-0.5 s: the desktop is on screen at frame 0: menu bar, the browser on its start page (favourites), the pointer
  resting.
- 0.5 s: click on the address field (I-beam), the address is typed (0.05-0.075 s per character, max ~0.8 s), Enter
  0.2 s after the last key; the load bar runs 0.9 s; the page fades in over the start page.
- 3.3 s: the camera leans in (1.2 on 9:16, 1.22 on 16:9, 0.75 s) on the form; 0.4 s later the field is clicked (focus
  ring), the value is typed; the pointer hides while typing, like macOS does.
- 5.6 s: the pointer (now a hand) clicks the main button: press 0.15 s, the label turns into a spinner and "Creating...".
- 7.0 s: the camera comes back, the form gives way to the success state (check pops with `back.out(2)`), the pointer
  drifts off the result; 0.9 s later a notification banner slides in from the top right. Calm to the end.
- Put beat 1 on the word that names the action and beat 3 on the result word (`beats` param, scene_brief times).

## Layout
### 9:16 (1080 x 1920)
- The desktop is a rounded card x 40-1040, y 150-1280, drawn at 1.6 px per macOS point; the browser window leaves
  16 points of wallpaper on each side; the caption band stays free.
- Page text: 15-17 points (24-27 px) at least, the heading 25 points; one card, one field typed, one button.
### 16:9 (1920 x 1080)
- The card x 150-1770, y 50-860 at 1.2 px per point with a dock; the window centred, 950 points wide.

## Motion
- Pointer: moves 0.4-0.95 s by distance, x and y on different eases (a slight arc), arrives 0.15 s before the click;
  click = squash to 0.82 for 0.06 s + a soft ripple; arrow on chrome, I-beam on fields, hand on buttons.
- Typing: one set per character with a human rhythm (0.72-1.28 x the speed, a little longer after spaces); the field
  keeps its end in view as the text grows, like a real input.
- The page reacts 0.05-0.1 s after the click; spinners turn as tweens, never as timers.

## Palette
- The page uses the brand accent for its logo, avatar, button and focus ring (palette param or the footage's accent);
  everything else is the neutral web-app greys. Desktop: our own gradient wallpapers (dawn, dusk, ocean, graphite).
- Dark appearance (`theme: "dark"`) for night or tech brands; keep the page readable at 4.5:1.

## Typography
- System-like sans (the kit's Inter) for the desktop, the browser and the page; weights 500-750; no display serif.

## Sound events
`click` on the address field, `typing` (with its length) for the address, `enter`, `click` on the field, `typing`
for the value, `click` on the button, `success` on the result, `notify` on the banner. The pointer's moves, the
camera and the load bar are silent.

## Variations
1. **Straight to the page:** skip the address beat (start on the loaded site: set beat 1 near 0.4 s), for 8 s takes
   or when the speaker starts with the action.
2. **Assistant at the wheel:** `cursor_name` set to the assistant's name (a tag follows the pointer), the banner says
   what it did; for "it does it for you" stories.
3. **Night shift:** `theme: "dark"`, `wallpaper: "dusk"`, clock at a late hour (`11:48 p. m.`), the success text
   about a booking that arrived while the business was closed.

## Common mistakes
- A real company's logo, colours or exact interface in the page: only the user's own product, drawn in our style.
- A URL or name that does not exist for the user; invented numbers in the success text.
- Text under 24 px on a phone (keep page text at 15 points or more at 1.6 px per point).
- The pointer covering what is being typed or the result (the template hides it while typing and moves it off).
- Two things moving at once: the camera moves first, then the pointer, then the page answers.

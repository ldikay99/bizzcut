# App demo recreated

An app or SaaS demo where the interface is rebuilt as a scene in the brand's own tokens, driven by a cursor through 3-5
states with the user's real data. It reads as their product by its layout and style, without a single real screenshot.

## Intent
- en: "demo of my app", "show the software", "how the platform works", "SaaS demo", "product walkthrough"
- es: "demo de mi app", "muestra el software", "cómo funciona la plataforma", "demo del SaaS", "recorrido del producto"

## Use when / avoid
- Use when the user gives screens of their product (screenshots, a screen recording, their website) and the real data
  to show (their own clients' first names, their services, their units). The screens give the tokens, not the pixels.
- Use when a screen recording would be too slow, too busy or would leak private data, or when the product is not
  finished and the flow is real but the screens are not.
- Avoid when the user wants their real recording shown (use `screen-capture-polish`), or when they gave no screens at
  all: ask for them; do not invent an interface and call it theirs.

## Duration
6-15 s as a support take (3 states); 15-30 s standalone (5 states).

## Beats (10 s, 3 states)
- Before building, from the screens, write the tokens: font family (or the closest free one), 3-5 colours, corner
  radius, spacing unit, icon style (line or filled), the layout skeleton (sidebar, top bar, cards, table).
- Then choose the flow: 3-5 states that each show one result ("a new lead", "the reply sent", "the report ready").
- 0-0.5 s: the app window is already on screen at 1.0, the first state readable (a list with real rows).
- 0.5-1.4 s: the cursor enters from the bottom right; the camera starts a 1.3 zoom on the area 0.25 s before the
  cursor arrives.
- 1.4-3.6 s: state 1 -> 2: click on a row or a button (on the speaker's word); the panel opens; the camera goes to 1.5
  on the dialog; a field types the user's real value.
- 3.6-6.6 s: state 2 -> 3: click "send" or "generate"; a progress line 0.6 s; the result appears; the camera goes to
  1.6 on the small text that matters (a status, a total).
- 6.6-8.8 s: the camera pulls back to 1.0 in 0.8 s `power2.inOut`; the result is visible in context (the row updated).
- 8.8-10 s: the cursor leaves; one success chip settles; calm.

## Layout
### 9:16 (1080 x 1920)
- A phone-shaped app (760 x 1300 at x 160, y 140) for mobile products; for desktop products a window 1000 x 700 at
  x 40, y 260, shown at a 1.3-1.6 zoom most of the time so the text reaches 24 px on the phone.
- Labels outside the app (y 1000-1260) only when the speaker's words need them; caption band free.
### 16:9 (1920 x 1080)
- Desktop window 1500 x 900 centred, or the window on the left 65 % and the talking head on the right third.

## Motion
- Cursor: moves 0.6-0.9 s `power2.inOut`, short hops 0.4-0.5 s; click 0.1-0.2 s after arriving; the press is a 0.92
  scale for 0.1 s; the UI reacts 0.05 s after the click.
- Camera zooms: 1.3 for an area, 1.5 for a button or dialog, 1.6 for small text; each move 0.6-0.8 s `power2.inOut`,
  starting 0.2-0.3 s before the cursor. Never zoom and pan in opposite directions.
- UI changes use the product's own motion if visible in the recording; otherwise 0.25-0.35 s `power3.out` panels and
  `back.out(1.6)` badges. Typing 0.03 s per character; long text pasted at once.
- Numbers in the UI step by sets; lists insert a row by pushing the others down 0.3 s.

## Palette
- Exactly the product's tokens. Behind the window, a field from the brand's darkest colour or a 24 px blur of the
  product's own background; a 40-60 px soft shadow at 25 % under the window.

## Typography
- The product's font (or a close free match) at its own weights; nothing under 24 px at final zoom on a phone.
- External labels in the video's caption family, 36-44 px.

## Sound events
`click` per click (thinned after the third), `typing` per typed field, `pop` for badges, `whoosh` on a large pan,
`success` on the final result.

## Variations
1. **Floating layers:** the app's panels separate into 3 depth layers (sidebar, list, detail) tilted 10 deg in 3D;
   the active one comes forward 80 px when used; Field look.
2. **Phone in place:** Place look; the mobile app on a phone floating over the user's footage blurred 24 px; a finger
   tap ring instead of a cursor; the camera follows the phone, not the screen.
3. **One feature, three times:** Editorial look; the same action done three times with three real cases, each state
   framed as a flat card on the brand field with a big thin numeral "01 / 02 / 03" beside it.

## Common mistakes
- Lorem ipsum, "John Doe", fake companies or another market's data. Use the user's real (or confirmed) data.
- A pixel copy of a screenshot: it goes stale and blurs at zoom. Rebuild the layout in tokens.
- Zooming after the cursor has already clicked: the camera leads, the cursor follows.
- Tiny UI at 1.0 for most of the take. Live at 1.3-1.6; pull back only to show context.
- More than 5 states: the viewer loses the thread. One result per state.

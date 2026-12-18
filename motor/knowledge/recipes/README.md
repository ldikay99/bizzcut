# Recipe library

A recipe is a way of editing: the design of one kind of video or scene - its beats, pacing, layout, motion, palette,
type and sound - written so any AI can build it for a new user's video. A recipe is not a file to fill in and not a code
template. Templates (`list_scene_templates`, `build_scene`) and the scene contract (skill `scene-design`) are how a scene
gets built; a recipe is what to build and why it works.

## How to use a recipe

0. **Read the brand first.** `get_brand_kit {id}` before anything else (see "Brand kit" below). If it is empty, ask the
   user once - brand name, colours, fonts, logo file, tone, what to avoid, the call to action - and `set_brand_kit`.
1. **Pick by intent.** Match what the user asked for (their words, in any language) against the "Intent" lines of the
   index below. If two fit, pick the one whose "Use when" matches the footage. One recipe per stretch or per clip; a full
   ad may chain several (see `problem-to-promise-ad.md`).
2. **Read the video before the recipe.** `get_timeline`, `get_transcript {words: true}`, `grab_frame` across the video.
   Write the product or service in one sentence. Every beat sells that, nothing else.
3. **Adapt the beats to the words.** The timings in a recipe are a shape for a typical length. Stretch or compress them
   to the real stretch: `scene_brief` gives the exact duration and every word with its local time. Each visual beat lands
   on its word (within 0.1 s) and is prepared 0.1-0.3 s before (camera or focus moves first). If the words do not carry
   a beat the recipe needs, drop the beat; never add text the person did not say just to fill it.
4. **Palette from the brand, else the footage.** `scene_brief` returns `palette.suggested` from the brand kit when there
   is one (`palette.source: "brand"`), else from the footage; then follow "Palette" below and in the recipe.
5. **Build, review with stills, then render** (skill `scene-design`, "Review"). A recipe's "Common mistakes" is part of
   the review checklist.
6. **Variants vary the design.** Each recipe lists three genuinely different versions: a different composition, motion
   language and material. A recolour is not a variant.

## Recipe template (every file follows it)

`# Name` and a one-line summary, then: **Intent** (short English phrases of what a user may ask for; the client AI translates any language) - **Use when / avoid** -
**Duration** - **Beats** (timed) - **Layout** (9:16 first, 16:9 when useful) - **Motion** - **Palette** - **Typography**
- **Sound events** - **Variations** (three) - **Common mistakes**. Concrete numbers, not adjectives.

## Rules shared by every recipe

### Brand kit
- **One brand per project, stated once.** `get_brand_kit` gives the name, palette (primary, secondary, accent,
  background, text), display and UI fonts, logo files and placement, tone words, banned defaults, caption style, handle,
  call to action and comment keyword, and language. Every recipe below is adapted to it.
- **What reads it on its own:** `scene_brief` (the brand in the brief, its scene palette), `build_scene` (palette, brand
  fonts, the brand name as the app or site name, its initials as the avatar; your params win), captions and text clips
  added with `edit_clips` / `add_clip` (fonts and colours left unset), and `check_edit` (warnings for clips and scenes off
  the palette or fonts). Pass a param only when the design needs something else on purpose.
- **Banned means banned.** Never use what the kit lists in `banned`, even when a recipe or a variant suggests it.
- **Tone and language:** write every on-screen text in the kit's language and tone; the call to action uses its `cta`
  and `keyword` word for word.
- **Logo:** use the kit's file (the `light` version over dark scenes, `dark` over light ones) at its `placement`; never
  redraw or recolour it. No logo in the kit: none on screen.
- **Contrast:** the kit's warnings say when a colour fades into the background; scenes draw on a dark field, so a dark
  brand primary needs a lighter accent. Check with a still.

### Format and layout
- **Vertical 1080 x 1920 first.** Add the 16:9 1920 x 1080 variant when the video also lives on YouTube, a website, a
  class or a presentation. One design, two layouts: re-compose for the wide frame, never letterbox the vertical one.
- **Zones (9:16):** graphics in y 140-1300; caption band about y 1350-1610 kept free of busy graphics; side margins
  72 px minimum; keep the right 140 px and the bottom 300 px free of key content (platform buttons and descriptions
  cover them).
- **Zones (16:9):** graphics in x 120-1800, y 90-860; caption band about y 880-1010; a talking head usually owns one
  third, the graphic the other two.
- **Phone sizes:** UI text 24 px minimum, important text 28-40 px, headlines 60-150 px, one focal element per beat.
- **Captions:** when the video has burned-in captions, the scene carries the same captions (same look, size, colour,
  height; the words actually said). Captions only where nothing else on screen already says it.
- **Clean edges:** first frame readable on its own (it may become the cover); last 0.5-1.5 s calm so editors can trim;
  a take that covers an old insert must reach the first clean frame of the person.

### Motion
- **Deterministic.** What you see at second t depends only on t: no `Math.random`, no clock, no network, no callbacks
  (the renderer seeks with events suppressed). Pseudo-random values from fixed formulas, for example
  `sin(i * 1.7 + j * 2.3)`. Counters are a series of sets, paths are sampled into keyframes.
- **House values:** entrances rise 30-60 px + fade, 0.4-0.6 s, `power3.out`; exits 0.3-0.45 s `power2.in`, moving up or
  shrinking to 0.92-0.96; staggers 0.08-0.15 s; pop-ins `back.out(1.6-2)`; camera push 1.03-1.08 over a take; focus
  pulls 6-14 px blur. Something changes every 0.5-1.5 s; no static hold over 1.5 s inside a beat.
- **One idea per beat, one graphic layer at a time.** Never animate everything at once; the eye follows one thing.

### Palette
- Take the base from the footage (walls, wood, uniform, signage, the product itself), the accent from the brand kit
  (`get_brand_kit`; without one, the logo, packaging or website colour the user gives). One base, one accent, one ink, one success colour, two neutrals. A second
  accent only when the recipe contrasts two states (bad / good).
- White captions must read on the background without a dark band: keep the caption band area at 35 % luminance or
  less, or use the light look with the video's own caption stroke. Check with a still, not by eye on the code.
- The four looks that already worked (use them as a starting set for variants):
  - **Field:** a dark field tinted from the footage (plum, navy, forest), glass cards at 5-8 % white, soft glow behind
    the focal element.
  - **Editorial:** the brand colour as a flat full field, white hairlines (1.5-2 px), oversized thin serif numerals,
    small tracked caps labels, flat white cards.
  - **Material:** a real material of the place (wood, stone, paper, linen) with depth: cream objects tilted 8-14 deg in
    3D, long soft shadows, flip clocks, physical cards.
  - **Place:** the real location from the footage blurred 18-30 px as the set, frosted cards and a phone floating in it.

### Content
- **No stock people, no generic AI globes or brains, no emojis, no invented claims, numbers, prices, reviews or
  testimonials.** Real numbers, quotes and names only when the user gives them; otherwise show the flow without a
  figure, or ask.
- **The market of the video:** language variant, currency, phone format (`+57 3xx xxx xxxx` for Colombia), time format
  (`11:04 p. m.`), date format, names that fit the audience. Never another country's numbers or prices.
- **Third-party products:** channels and apps appear as the runtime's drawn icons and recognisable layouts in the
  brand's style; never a pixel copy of another company's interface or logo artwork.
- **Recognisable product moments beat decoration:** a chat that ends in a booking, a card that moves to "won", a call
  answered. Abstract shapes only when the idea itself is abstract.

### Sound events
Scenes emit semantic events; the engine maps them to its own sound bank (studio/sound: synthesised one-shots, CC0
typing recordings) with thinning rules. Use these names (the full list with aliases: `studio/sound/events.json`;
`python -m studio sound events`):

| Event | Use for | Engine sound |
|---|---|---|
| `message_in` / `message_out` | a bubble arrives / is sent | bubble, send |
| `typing` | text being typed (one event per run, with its duration) | typing (CC0 recording) |
| `click` / `tap` | cursor click / finger tap | click, tap |
| `card_land` | a card, tile or photo settles | card |
| `pop` | a small element pops in (badge, chip, icon) | pop |
| `whoosh` / `swoosh_up` / `swoosh_down` | a fast move or scene change | whoosh, swoosh_up, swoosh_down |
| `tick` | a checkbox, a counter step, a clock digit | tick |
| `success` | the payoff: booked, done, won | success |
| `notify` | a notification banner | notify |
| `call_ring` / `call_answer` | a phone rings (one event per ring) / is answered | ring, answer |
| `impact` / `sub_drop` | a big number or title lands (one per video) | impact, sub_drop |
| `riser` | tension before a reveal (0.6-1.2 s; the event is the end of the rise) | riser |
| `shutter` / `paper` | a photo appears / a page turns | shutter, paper |
| `swish` / `whip` | a short airy move (a panel slides) / a very short one (app switch, big zoom) | swish, whip |
| `double_click` / `right_click` | a double / secondary click | click |
| `key` / `enter` / `shortcut` | one key, the Enter key, a two-key shortcut | key (CC0 recording) |
| `toggle_on` / `toggle_off` | a switch turns on / off | toggle_on, toggle_off |
| `counter_tick` | a counter climbing (a designed series, never thinned) | tick |
| `check` | an item ticked in a list | tick |
| `pick_up` / `drop` | an item is picked up / lands in its slot (the drag between is silent) | pick, drop |
| `stamp` | a stamp or seal lands | stamp |
| `scan` | a scan line passes, text is analysed | scan |
| `reveal` | a soft reveal or a light-up (no hit) | reveal |
| `error` | something goes wrong (soft, never an alarm) | error |
| `highlight` / `strike` | a phrase highlighted / a line struck out | swish |
| `camera_push` | a camera push or a slow zoom (barely there) | whoosh, low |
| `transition_zoom` / `transition_whoosh` / `transition_flash` / `transition_blur` | transitions | whip, whoosh, reveal, swish |
| `transition_cut` / `hover` / `drag` / `scroll` / `spinner` / `menu` / `select` / `close` | silent by design: the click or what arrives next carries it | silence |

- At most 3 events per second; the same event at least 0.12 s apart; after the third repeat of an event the rest are
  thinned. One `impact` per video. Sound effects sit 8-12 dB under the voice.
- No event in the last 1 s of a support take unless it is the payoff on the final word.

## Index

| Recipe | For |
|---|---|
| [kinetic-hook](kinetic-hook.md) | First 2-4 s: the key line as moving type that stops the scroll |
| [stat-punch](stat-punch.md) | One real number lands big and is explained in one line |
| [with-vs-without](with-vs-without.md) | Same task raced twice on a split screen: the slow way vs with the product |
| [before-after](before-after.md) | A result shown as a wipe, slider or flip between two states |
| [problem-to-promise-ad](problem-to-promise-ad.md) | A full short ad: pain, turn, how it works, proof, offer, call to action |
| [product-showcase](product-showcase.md) | A physical product turned, detailed and named, from its own photos |
| [app-demo-recreated](app-demo-recreated.md) | An app or SaaS demo with the interface rebuilt in the brand's style, no real screens |
| [one-shape-morph](one-shape-morph.md) | One element morphs through the product's states in a single continuous take |
| [ui-zoom-through](ui-zoom-through.md) | The camera dives into an interface, element by element |
| [screen-capture-polish](screen-capture-polish.md) | A real screen recording made watchable: zooms, cursor, highlights |
| [process-three-steps](process-three-steps.md) | How it works in three numbered steps |
| [feature-list](feature-list.md) | Four to six features as a built-up stack of cards or rows |
| [numbered-tips](numbered-tips.md) | "3 mistakes", "5 tips": a numbered list paced by the speaker |
| [checklist](checklist.md) | Items ticked one by one, ending in "all done" |
| [comparison-table](comparison-table.md) | Options compared row by row, the winner highlighted |
| [myth-vs-fact](myth-vs-fact.md) | A common belief struck out and replaced by the fact |
| [faq-answer](faq-answer.md) | A question card that opens into a short answer |
| [comment-answered](comment-answered.md) | A viewer's comment pinned on screen and answered by the video |
| [testimonial-card](testimonial-card.md) | A real client quote with name and context, no stock faces |
| [rating-proof](rating-proof.md) | Real rating and review count build into a trust card |
| [booking-flow](booking-flow.md) | From request to confirmed appointment in a calendar |
| [lead-pipeline](lead-pipeline.md) | A conversation is analysed and its lead card moves through the sales columns |
| [calls-answered](calls-answered.md) | Calls ring and get answered by a voice agent, nothing missed |
| [omnichannel-inbox](omnichannel-inbox.md) | Messages from every channel flow into one inbox, answered at any hour |
| [connected-operation](connected-operation.md) | The business as a connected system: tools linked, data flowing to one result |
| [phone-conversation](phone-conversation.md) | A chat on a phone, bubble by bubble, timed to the words |
| [phone-chat-assistant](phone-chat-assistant.md) | Real use of an assistant on a real-looking iPhone: typed question, answers with cards |
| [phone-approval](phone-approval.md) | An agent asks for approval on the lock screen; one tap and it confirms |
| [phone-notifications](phone-notifications.md) | Orders, leads or payments arriving on a lock screen, a counter climbing |
| [notification-storm](notification-storm.md) | Too many notifications pile up, then one action calms them |
| [chaos-to-order](chaos-to-order.md) | Scattered items fly into a clean grid: mess to system |
| [chart-builds](chart-builds.md) | A bar, line or donut chart that draws itself on the words |
| [results-dashboard](results-dashboard.md) | A weekly or monthly report card with a few real metrics |
| [map-location](map-location.md) | Where to find the business: a drawn map, a pin, the route |
| [timeline-history](timeline-history.md) | Dates on a line, the camera travelling year to year |
| [photo-documentary](photo-documentary.md) | Archive or real photos as documents on a table, with slow camera and labels |
| [countdown](countdown.md) | Days or seconds to a launch, an event or the end of an offer |
| [event-invitation](event-invitation.md) | An invitation: what, when, where, how to sign up |
| [offer-card](offer-card.md) | An offer without prices: what is included, the condition, the deadline |
| [services-carousel](services-carousel.md) | The services of a business passing as a carousel of cards |
| [logo-reveal](logo-reveal.md) | The brand mark assembles and settles, 2-4 s |
| [end-card-cta](end-card-cta.md) | The last 3-5 s: brand, one action, where to do it |
| [chapter-title](chapter-title.md) | A section break in a long video or class |
| [quote-card](quote-card.md) | A short line of the speaker or an author set as a typographic card |
| [lower-third](lower-third.md) | Name and role of the person on screen |
| [keyword-callouts](keyword-callouts.md) | Short labels and arrows beside a talking head on key words |
| [network-overlay](network-overlay.md) | A glowing node network over or beside a talking head, for systems and AI topics |
| [split-screen](split-screen.md) | The person on one side, the thing they explain on the other |
| [ticker](ticker.md) | A moving band of items: services, cities, clients, keywords |
| [infinite-zoom-loop](infinite-zoom-loop.md) | Each scene lives inside the previous one; the last frame equals the first |
| [analogy-concept](analogy-concept.md) | A hard idea explained through one everyday analogy |
| [icon-explainer](icon-explainer.md) | A concept told with drawn icons and arrows, no faces |
| [terminal-moment](terminal-moment.md) | A command typed and its result, for tech and class videos |
| [mac-terminal-run](mac-terminal-run.md) | A command run on a real-looking Mac: Terminal or a code editor opened from the dock, output streams, success lights up |
| [mac-browser-task](mac-browser-task.md) | A task done in a web app on a real-looking Mac: address typed, field filled, button pressed, success and a banner |
| [mac-app-window](mac-app-window.md) | A desktop app on a Mac: a section picked, an action, a permission sheet allowed, every row done |
| [depth-cards](depth-cards.md) | Cards floating in 3D depth with parallax and focus pulls |
| [light-sweep-reveal](light-sweep-reveal.md) | A band of light passes over a title, product or logo to reveal it |
| [location-as-set](location-as-set.md) | The real place from the footage, blurred, as the backdrop for the graphics |
| [question-poll](question-poll.md) | A question with two or three options that invites comments |
| [assembly-build](assembly-build.md) | Parts or ingredients go in one by one until the finished thing appears |
| [adapt-a-reference](adapt-a-reference.md) | "This, but for my brand": a reference's structure and pacing rebuilt with the client's own material |
| [title-behind-an-object](title-behind-an-object.md) | A big word sits behind a held or placed object (or behind everything nearer than a depth) |
| [hide-an-object](hide-an-object.md) | Blur, pixelate or cover a screen, logo, plate or document as it moves |
| [depth-focus-and-photo-moves](depth-focus-and-photo-moves.md) | Focus pulls by depth, a soft background, and photos that move in 2.5D |

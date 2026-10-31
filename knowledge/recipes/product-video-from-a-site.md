# Product video from a site

A launch or demo video for a product the user owns: the real product carries every beat (its pages, its screens, its
flows), ordered as the journey a new user takes, cut to music with sound on each action. Nothing is invented: on-screen
words come from the product or the user.

## Intent
- "make a launch video for my site", "product video of my app", "show what my product does", "demo video from my website"

## Use when / avoid
- Use when the user owns the product (or has permission) and can record its screens.
- The platform does not browse or record websites from the server. The user records the screens (a screen recording per
  flow, a few seconds each) and uploads them, or gives screenshots; scenes rebuild what cannot be recorded cleanly.
- Never press anything in a product that creates, deletes, pays, publishes or invites; blur personal data (names, emails,
  account details) in recordings before using them.

## Duration
About 40 s for five use cases, scaled with the count; never longer than what the recordings support smoothly.

## Beats
1. Ask first: what the video must cover (3 to 6 things the product does), for whom, the call to action.
2. Order the use cases as a journey: discover and learn first, make something of one's own later, end on the result.
3. One beat per use case, 4-8 s: the real screen (`place_media` full frame or a device mock from the scene templates:
   `mac-browser-task`, `mac-app-window`, phone templates), the key words on screen from the product itself.
4. Hook 0-3 s: the strongest result first; close 3 s: the call to action with the product's own wording.
5. Music from `list_music` at an even energy; sound events on clicks, typing and cards (`scene_sound`).
6. Each beat starts where the last ended (cursor, scroll, screen); zooms in log space about the action, one easing.

## Common mistakes
- Invented numbers or copy; a stat shown as a big number on a plain card instead of inside the page that publishes it.
- Recordings that stutter: record the states sharply and animate between them with a scene instead.
- Personal data left visible; anything outside the frame's safe area.

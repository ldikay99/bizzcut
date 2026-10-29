# Split screen

The person stays on screen in one part of the frame while the thing they explain plays in the other: a screen, a
product, a graphic, a second take. The viewer keeps the face and gets the proof at the same time.

## Intent
- en: "split screen", "me and the screen at the same time", "show what I'm explaining next to me", "half and half"
- es: "pantalla dividida", "yo y la pantalla a la vez", "mostrar lo que explico al lado", "mitad y mitad"

## Use when / avoid
- Use for tutorials, demos and reactions where the face carries trust and the other half carries the content: a screen
  recording, a chart, a product close-up, a support take.
- Use when the stretch is longer than 4 s; for shorter moments a full-screen cutaway reads faster.
- Avoid when the face crop would cut the person awkwardly (wide shot with lots of moving hands); avoid when the content
  needs the full frame to be readable (a dense interface; use `screen-capture-polish` full screen).

## Duration
4-30 s per split; enter and leave on sentence boundaries.

## Beats (8 s)
- 0-0.5 s: on the speaker's lead-in word, the frame divides: the person's shot slides to its part (0.45 s) while the
  content panel enters from the opposite edge.
- 0.5-7.0 s: the content plays its own beats on the words (cursor, chart, product turn); the person half stays still
  except for the footage itself.
- On the key word: the content panel gets a 1.04 push or a highlight; never both halves move at once.
- 7.0-7.5 s: the panel leaves the way it came and the person returns to full frame.
- 7.5-8.0 s: full-frame person, calm.

## Layout
### 9:16 (1080 x 1920)
- Top/bottom: content on top, y 0-900 (1080 x 900); person below, y 900-1920, with the captions over the person in the
  usual band (y 1350-1610).
- Person crop: face centred horizontally in the lower panel, eyes at about y 1180 (one third into the panel); scale the
  footage 1.1-1.3 so the head and shoulders fill it; re-centre with `grab_frame` at the start and middle.
- Seam: a 4-6 px line in the accent at y 900, or no seam with a 40 px feathered blend; one or the other per video.
- Content panel safe area: x 72-940 (right 140 px free), y 140-860.
### 16:9 (1920 x 1080)
- Left/right thirds: person in one third (640 x 1080), content in two thirds (1280 x 1080); face centred in its third,
  eyes at y 380; the person faces toward the content.
- Captions under the person's third or across the bottom band y 880-1010, never over the content's key area.

## Motion
- Split in: the person panel scales and slides to its crop, 0.45 s `power3.inOut`; content enters with a 60 px slide +
  fade, 0.45 s `power3.out`, 0.05 s later.
- Seam: draws from the centre outward, 0.3 s, as the panels settle.
- Inside the content panel, house motion (rises, pops, cursor values from skill `scene-design`).
- Split out: reverse, 0.4 s `power2.inOut`. No idle motion on the seam.

## Palette
- Content panel background: the footage's base tone or the brand field, so the two halves feel like one frame.
- Seam in the brand accent or the success colour; with no seam, match the edge luminance of both halves within 15 %.

## Typography
- Content panel text 28-40 px for labels, 60-110 px for a headline; captions unchanged in the person's half.

## Sound events
`whoosh` on the split in and `swoosh_down` on the split out (soft); the content's own events inside the panel.

## Variations
1. **Picture in picture:** content full frame, the person as a rounded inset (380 x 480 px, radius 32 px) in the
   upper left at y 160, never over the bottom-right platform zone.
2. **Diagonal seam:** the frame cut on a 12-18 deg diagonal, person on one side, content on the other, the seam
   sweeping into place over 0.5 s.
3. **Three-way:** for a comparison, the person on the bottom third (9:16) and two content panels side by side above,
   each 540 x 640; each lights on its word.

## Common mistakes
- The face off-centre or the forehead cut by the seam; check the crop at several times.
- Captions over the content panel instead of over the person.
- Both halves moving at once; the eye has one place to go.
- Letterboxing the 16:9 content inside the 9:16 top panel at tiny size; crop or rebuild the content for the panel.
- Splitting mid-sentence; enter and leave on pauses.

# Photo documentary

Real photos and documents laid out as physical prints on a dark table. The camera moves slowly over them, focus
shifts from one to the next, small typed labels give the place and the year, and a marker sweeps across the one line
of a document that matters. The look of evidence, not of decoration.

## Intent
- en: "documentary style", "old photos", "archive", "show the documents", "like a history video", "evidence"
- es: "estilo documental", "fotos antiguas", "archivo", "muestra los documentos", "como un video de historia",
  "pruebas"

## Use when / avoid
- Use when the user has real photos, scans, letters, receipts, newspaper cuttings, permits or public-domain archive
  images, and the speaker tells a story or makes a point that those documents support.
- Use for brand origin stories, history classes, investigations, case studies with real paperwork.
- Avoid when there are no real images: never generate fake archive photos or documents, and never "age" a modern stock
  photo to pass it as historical.
- Record the licence or permission of every photo as the user states it (own photo, family archive, public domain with
  its source, licensed); if the user cannot say, ask before using it.

## Duration
4-6 s per photo; 10-20 s for 3-4 photos as a support take or a section of a class.

## Beats (14 s, three prints and one document)
- 0-0.2 s: first frame: print 1 already on the table, in focus, with its label, so the cover reads.
- 0-4.0 s: print 1: slow push 1.04 -> 1.10 with a 20-40 px drift; its label (place, year) types in at 0.6 s.
- 3.6-4.4 s: focus pull: print 1 blurs 0 -> 10 px as print 2 slides in from the edge and settles with a slight rotation,
  timed so it lands on the word that refers to it.
- 4.4-8.4 s: print 2, same slow push in a different direction (if print 1 drifted right, drift up).
- 8.0-9.0 s: the camera lifts (scale down 0.9) to show both prints and a document sheet beside them.
- 9.0-12.6 s: the document: the camera settles on one paragraph at 1.5x; on the key words, a marker highlight sweeps
  across that line, left to right, 0.6-0.9 s.
- 12.6-14.0 s: hold on the highlighted line; the push continues at 1.02 over the hold.

## Layout
### 9:16 (1080 x 1920)
- Prints 640-820 px wide, white border 18-28 px (wider at the bottom for old instant prints), rotated 2-6 deg,
  alternating sign. Focal print centred at y 640; up to 3 prints visible, overlapping by 10-20 %.
- Labels on small tape strips or typed directly on the table next to the print: 22-26 px monospace, tracked 4 %,
  for example "MEDELLÍN - 1987". Labels stay above y 1300.
- Document sheet 760 x 1000 px; the highlighted line between y 700 and 1100 after the zoom.
### 16:9 (1920 x 1080)
- Prints spread across the table, focal print at x 760; labels to the right of each print; a talking head is better
  cut away than shared here (the table is the whole frame).

## Motion
- Push: 1.04 -> 1.10 over 4-6 s, `sine.inOut`; drift 20-40 px. No fast moves; the fastest thing is a print sliding in.
- Prints in: slide 200-300 px from outside the frame, 0.7 s `power3.out`, rotation settling from 8 deg to its final
  2-6 deg; a soft shadow (blur 30-40 px, offset 16-24 px, 35 % black) that tightens as the print lands.
- Focus pulls: 0 -> 10 px blur on the outgoing print, 14 -> 0 px on the incoming one, 0.5-0.7 s, overlapped 0.2 s.
- Label typing: 0.05 s per character, no cursor.
- Marker: a 60-70 % opacity accent band, the height of the line plus 8 px, `scaleX` 0 -> 1 from the left, 0.6-0.9 s
  `power1.inOut`, multiply blend so the ink stays visible.
- Grain: a fixed noise texture at 4-6 % with a pseudo-random offset per frame from a formula, never random.

## Palette
- Table: near-black with a warm tint (dark walnut, slate) at 8-14 % luminance; a soft pool of light 1.4x brighter
  behind the focal print. Photos keep their own colours, unretouched.
- Marker in the brand accent if it is a warm, readable tone; otherwise a classic yellow-green at 65 %.

## Typography
- Labels in a monospace, 22-26 px, uppercase, cream at 80 %. No headlines; the voice and the documents carry it.
- When a quote is needed, a serif 40-48 px on a small paper card, only with the user's exact words.

## Sound events
`card_land` per print landing (soft), `paper` when the document appears, `shutter` for the first print only,
`typing` for each label (short), no `impact`, no `success`: the tone is quiet.

## Variations
1. **Light table:** negatives and slides on a backlit white surface, a loupe that moves over them and magnifies the
   detail 2x, labels in black monospace.
2. **Wall of evidence:** prints pinned on a cork or plaster wall, red thread drawing between them as the speaker links
   facts, the camera panning across the wall instead of pushing.
3. **Archive box:** the camera looks down into a box; folders lift out one by one and open, each holding one print or
   document; the last one is today's photo from the footage.

## Common mistakes
- Invented or generated "archive" images, or real photos without the user's stated licence.
- Rotations above 6 deg or all prints at the same angle; it reads as a collage, not a table.
- Fast moves; the style depends on 4-6 s of slow push per print.
- The marker sweeping on a line that is not said; it must land on the words the speaker reads or paraphrases.
- Labels with guessed places or years.

# Adapt a reference

"This, but for my brand": the user shows a reel, an ad, a motion piece or a screenshot, and the new piece keeps its
structure, pacing and kind of layout while every frame, sound and word is the client's own. What is adapted is the idea
(the order of the beats, their lengths, the transition types, the density of text, the sound profile); nothing of the
reference's material is used.

## Intent
- "make one like this", "this but for my brand", "copy this style", "same format as this reel", "recreate this ad for us",
  "use this video as a reference", "do something like this screenshot"

## Use when / avoid
- Use when the user gives a reference file (video, image, screenshot) or a direct link to the file, and says what the new
  piece is for (the client, the offer, the audience).
- Social links (YouTube, Instagram, TikTok, Facebook, X, Vimeo...) are refused by `analyze_reference`: their terms forbid
  downloading. Ask the user for the file (their copy, or a screen recording they make) and continue with it.
- Avoid when the user wants the reference itself edited or re-uploaded ("put my logo on this video"): that is reuse of
  someone else's material. Say so and offer the adaptation instead.
- Avoid copying a famous campaign's signature line, mascot or jingle even with new footage: the idea may stay, the
  identifying assets never.

## Duration
The reference's length scaled to the client's format: a 30-60 s reel stays 30-60 s; a 15 s cut keeps the hook, the two
strongest sections and the close. Keep the shot-length shape (fast hook, slower middle, held close) rather than the
absolute seconds.

## Beats (workflow, then the piece)
1. Analyse: `analyze_reference {id, asset | data | url, wait: true}`; `transcribe: true` when the words carry the idea.
   Read the contact sheet and every keyframe; `reference_frames {shot}` for text, type and transitions up close.
2. Write the reference as a beat table: range, what is seen (shot kind: talking head / person / no person; layout; text on
   screen), what is heard (voice, music, hits), the transition into the next beat, and the job of the beat (hook, problem,
   proof, how it works, offer, call to action). The `structure` is a heuristic from cuts, pauses and colour changes: correct
   it with what you see (a motion-graphics piece often changes scene with an animated move, not a cut).
3. One line for the pattern: cuts per minute, mean shot, transition types, speech ratio, music or not, beat BPM, captions.
4. Map each beat to the catalogue: `search_ideas` / `list_recipes` per beat (`kinetic-hook`, `stat-punch`, `phone-conversation`,
   `feature-list`, `comparison-table`, `end-card-cta`...), `list_scene_templates` for what can be built today.
5. Re-time to the client's words: `scene_brief` for exact durations; beats land on the client's own lines.
6. The piece, typical 30 s from a talking-head-with-inserts reference:
   - 0-3 s hook: the client's strongest line, a cut or a light leak into the first insert at 2.5-3.5 s.
   - 3-12 s problem: talking head 4-6 s, one insert 2-3 s (the client's real screen, product or place).
   - 12-22 s how it works: 2-3 inserts of 2-4 s alternating with the speaker, cut every 3-4 s like the reference.
   - 22-27 s proof or offer: one card, real numbers only.
   - 27-30 s close: the call to action held 2-3 s, last 0.5 s calm.

## Layout
- Same aspect as the client's channel (9:16 1080 x 1920 first). Keep the reference's composition logic (speaker centred and
  inserts full frame, or a split, or a phone mock in the middle) but rebuild it with our scenes and the client's footage.
- Caption band where the client's captions live (about y 1350-1610 in 9:16), whatever band the reference used.

## Motion
- Use the reference's transition types mapped to ours: cut on the beat; flash / light leak -> `light-leak` or `flash`;
  dissolve -> `blur-dissolve`; zoom -> zoom in / out / through / crash. Never whip, push or slide transitions.
- Keep its pacing: the same cuts per minute within 20 %, the same rhythm of shot lengths (regular vs varied).
- House motion values (README) inside every scene; no tracing of the reference's animation frame by frame.

## Palette
- The client's brand colours, never the reference's palette. `palette.suggested_scene_palette` only tells the mood
  (dark field, vivid accent, light editorial): reproduce the mood with the brand's hues.
- If the client has no brand kit, ask once; otherwise take it from the client's footage (`scene_brief`).

## Typography
- Match the feel (a thin serif headline, a heavy grotesque, handwritten captions) with a free font of the same family
  type, never the reference's exact custom typeface or lettering. Sizes from the README zones.

## Sound events
- Voice: the client's own (recorded, or text-to-speech the user approves). Music: from our library (`list_music`) at the
  reference's energy (BPM within 10 %, bed under voice or not); never the reference's track or a sound-alike.
- Hits: our sound bank on the same kind of moments (`analyze_reference` `audio.hits` shows where the reference hits).

## Variations
1. **Faithful structure:** the reference's beat order and pacing, the client's footage and scenes, our transitions mapped
   one to one.
2. **Compressed:** the hook, the best two sections and the close, 50-60 % of the length, same cut rate.
3. **Re-styled:** the same beats in a different look of the README set (Field, Editorial, Material, Place) that suits the
   client better than the reference's look.

## Common mistakes
- Any frame, still, screenshot, clip, logo, mascot, character, face, voice, music or sound of the reference in the output,
  even blurred, cropped, in a phone mock or as a "background".
- Copying or translating the reference's sentences, slogans, captions or on-screen texts. Write the client's own copy.
- Keeping the reference's colours or its exact custom typeface instead of the client's brand.
- Trusting the heuristic structure without looking at the keyframes; inventing beats the client's words do not carry.
- Another market's details from the reference (currency, phone format, prices, names): use the client's market.
- Skipping the checklist: before building, confirm each of the above is false and tell the user what was adapted.

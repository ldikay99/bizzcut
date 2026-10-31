# Format teardown

"What makes these videos work?" The user brings several videos of one creator or one format and wants the pattern they
can film and edit from: the beats with their timings, the pace, the look and the sound - in numbers, with what to keep and
what not to copy.

## Intent
- "break down these videos", "what is this creator's format", "analyse these reels", "why do these work", "teardown"

## Use when / avoid
- Use with the video files (3 to 8; their best and a couple of average ones, so the format is not confused with luck).
- Social profile links are refused: ask for the files.
- Avoid claims about why a video did well without its real numbers (views, saves) from the user.

## Duration
Analysis about half the length of each video, once; the write-up is yours.

## Beats (workflow)
1. `measure_style {id, name, assets, wait: true}`: one call gives the per-reference numbers (`per_reference`), the
   aggregate and the warnings (a video of another format is left out with the reason).
2. For each video `analyze_reference {id, ref}` (cached): read `structure.parts`, the contact sheet and the keyframes; write a
   beat table per video: range, what is seen, what is said (words per minute from the transcript), the transition in.
3. The pattern in numbers: hook length and what carries it, first cut, cuts per minute by third, captions band and words per
   caption, text changes per minute, music or not, sound hits per minute.
4. If the user gives view counts: compare their best videos with the average ones and name only differences present in
   every best one; say how many videos that rests on.
5. Write: the format in one line; the beats someone can film; what to keep; what never to copy (lines, characters,
   footage, music, the creator's own phrases).
6. Offer to keep it as a style (it is already saved by measure_style) and to apply it to the user's next video.

## Common mistakes
- Averaging two formats into one: read the warnings.
- Calling a difference proven from three videos.
- Quoting or translating the creator's lines into the user's script.

# Shorts from a long video

A long talk, class or podcast holds a few moments that work alone as shorts: a hook that needs no earlier context, a
point a stranger can follow, a payoff. The platform measures every run of whole sentences of the asked length; you judge
the shortlist; the user picks.

## Intent
- "clip this video", "make shorts from my podcast", "find the best moments", "cut this into reels", "repurpose this long
  video", "what parts would work as TikToks"

## Use when / avoid
- Use on a transcribed video longer than about 3 minutes, the user's own or one they have the rights to.
- Avoid on a short reel: edit it instead.

## Duration
20-40 s per short by default (`min` / `max`); 40-60 s for explainers; 60-90 s for stories.

## Beats (workflow)
1. Ask once: how many shorts (3 is a good default) and how long.
2. `find_highlights {id, min, max, count: 8}`; in another language add `context_openers` (openings that need earlier context,
   in that language).
3. Judge each candidate on: the hook works alone; a stranger can follow it; it pays off; there is a concrete claim, number or
   story. Drop ad reads, intros, sign-offs and dated claims whatever the score.
4. Show the user the picks: time range, the hook line, why. Wait for the choice.
5. Each short is its own edit of the video: today that is a project per short (the user uploads the video again under the
   short's name, or opens a copy), then `keep_only {ranges: [{start, end}]}` on it, then the usual edit (captions,
   reframe for 9:16, a style with `apply_style`).
6. Check each short's first 3 s with `still`: the hook must land without the rest of the talk.

## Common mistakes
- Trusting the score over the content: the score measures pace and density, not meaning.
- A hook that starts with "so", "and", "as I said" or points at something said before.
- Cutting mid-word or mid-sentence: candidates are whole sentences; keep them whole.

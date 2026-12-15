# Clean a raw take

A raw talking take holds retakes (a line said again until it came out right), false starts, hesitation sounds, talking
to yourself ("wait, sorry, again") and sometimes extra takes of the opening recorded at the end. Code finds every place a
cut might go; you decide with the transcript in front of you; the user sees what goes before anything is cut.

## Intent
- "cut my mistakes", "remove the retakes", "clean up this take", "cut the false starts", "remove the ums", "tighten it",
  "it has repeated lines", "I said it twice"

## Use when / avoid
- Use on a raw take of one person talking, transcribed (`transcribe {id, wait: true}`).
- Avoid on an edit that is already clean: it finds only repetitions said on purpose; skip them.
- Pauses are a separate step (`cut_silences`), never a retake.

## Duration
Finding: well under a second for a 10-minute take. Cutting: one call, one undo step.

## Beats (workflow)
1. `find_retakes {id}` - in a language other than English add `extra_fillers` and `extra_meta` in that language (you
   translate: the fillers and "talking to myself" phrases of the user's language).
2. Read `transcript` (phrase lines, `(+1.4s)` = a pause before the phrase) around every candidate. Decide each one:
   - retake: the LAST good take wins; when the last one is itself broken, keep the best complete one;
   - repetition said twice on purpose, cleanly both times: keep both;
   - false start: cut the abandoned attempt, keep the one the speaker carried on from;
   - soft filler: cut it where it sounds like hesitation, keep it where it carries the rhythm (never machine-gun delivery);
   - meta ("wait", "sorry", "let me start again"): cut;
   - alt_hook: extra takes of the opening recorded after the call to action: cut them from the main edit, the opening
     stays first; tell the user they exist (hook variants).
   - confidence `low` means look twice; `high` is usually right but still yours to judge.
3. `cut_retakes {id, ids}` (suggest): read every `joins[].reads` ("... before | after ...") as the viewer will hear it;
   drop a candidate whose join reads wrong.
4. Show the user the list (time, what goes, why) and the seconds saved; then `cut_retakes {id, ids, mode: "apply"}`.
5. `find_retakes` again if more is needed (ids change after every cut), then `cut_silences {mode: "suggest"}` for pauses.

## Common mistakes
- Cutting the good take because it came last: read whether the last attempt finished the sentence.
- Cutting deliberate repetition, or an improvised line that is not in a script.
- Over-cutting fillers into a breathless delivery.
- Keeping the start of one take and the end of another when the join does not read as one sentence.
- Treating numbers written two ways ("fifty", "50") as different words.

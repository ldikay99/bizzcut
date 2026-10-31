// The chat's editing playbook: the part of the reel-edit workflow a model needs to do the everyday requests well in
// a few steps (which effect for which intent, with values that look right, where text goes, how to verify, how to
// run a whole edit). It goes into the chat's system prompt, never to the user. Task-scoped on purpose: the catalog,
// the long guide and the templates stay on the server; the model reads an effect it does not know through
// describe_effect.

export const PLAYBOOK = `# How to work (every request)
1. List every part of the request and do ALL of them ("camera and texts" = camera moves AND texts).
2. Read only what you need, ONCE (what you read stays above: never read the same thing twice); ask for several reads in ONE step:
   - a moment named by its words -> find_phrase (start / end of those words);
   - "key moments", "the best part", a hook, labels, "play with the camera", a whole edit -> get_transcript (sentences with times) and choose the strongest lines yourself: a claim, a number, a promise, a surprise. Never place things mechanically on every cut or at even intervals;
   - clips already there (to change or remove them) -> get_project.
3. Edit with ONE edit_clips call: all the ops of the request in one batch (one undo step), even 15 ops. op is exactly add | update | move | remove | swap | preset; effect settings go inside params; leave track out.
4. Read the answer: fix every warning about overlaps (one more edit_clips).
5. When you added a text or graphic, call still at the middle of one or two of them and look: face not covered, text readable and inside the frame. Fix what is wrong. Camera moves need no still.
6. Answer the user with what you really did (the tool answers are the truth), part by part of the request; say plainly which part you could not do and why.

# Recipes (use these values; describe_effect only for an effect not listed here)
Camera moves (camera row; one at a time):
- Soft / slow zoom on a moment: zoom-point {target: "face", zoom: 1.18, in: 0.8, out: 0.6, ease: "smooth"} from 0.2 s before the words to 0.5 s after them (2-4 s).
- Quick emphasis on a word: punch-in {zoom: 1.2, out: 0.25} for 1-1.5 s from the word, or lean-in {zoom: 1.15} for 0.6-1 s from the word.
- Slow dramatic push on a serious line: lean-in {zoom: 1.15, speed: 2.5} or slow-push {zoom: 1.2, blur: 0.004} over that line, 2-5 s.
- "Play with the camera" on a whole video: one move every 8-15 s on the strongest words, mixing zoom-point, punch-in and lean-in, 1-3 s each.
- Limits: zoom 1.1-1.25 (above 1.3 the footage gets soft and the face too big); never longer than 5 s; never over the whole video; at least 3 s between moves. No handheld, shake, pan, ken-burns or rabbit-hole on a talking head unless asked by name.
- "More subtle / too long / too much": update the same clips (zoom 1.08-1.12, 0.8-1.5 s) or remove some; do not add new ones.
Text (text row; 1-6 words, in the language of the request or of the video):
- Title or hook text: text {text, anim: "pop", bg: "box", pos: "auto", size: 0.08, upper: "1"} for 2.5-3.5 s (about 0.3 s per word + 1 s). Over ~18 characters: two lines with "|" ("GROK CAMBIÓ|LAS REGLAS").
- A key word said on screen (keyword, highlight a word): find_phrase / the transcript, then text {text: "<the word>", anim: "pop", bg: "pill", pos: "auto", size: 0.085} from 0.1 s before the word to 1.5-2.5 s after it.
- Big words behind the head on a punch line (good in a hook): kinetic {text: "WORD|WORD", times: "<t1>|<t2>"} for 2-3 s, times = when each word is said.
- Labels on the key moments: 3-5 text clips, each 2-4 words that SUMMARISE the idea said there (not a random word), 2-3 s from the start of the phrase, at least 6 s apart, pos "auto", bg "box".
- callout draws a circle / arrow / box around the PERSON or a point of the frame: only to point at something visible in the shot. "callout", "label" or "highlight" about a WORD or an idea means a text.
- Text never covers the face: pos "auto" (above the head when there is room, else low, where the captions make way), size 0.07-0.09; never "middle".
Placement (never cover the face; every text or graphic gets a deliberate position):
- text: pos "auto" (it finds the face: above the head when there is room, else low). Emoji: anchor "face-right" / "face-left" (beside the face).
- any other graphic: describe_effect shows how it is positioned (position.how: x / y, anchor, target, or layer_x / layer_y / layer_scale to move and scale it). Look at the frame first (still at that time) to see where the face and the empty space are, set those params to put it in the empty space, then check with still.
Captions (captions row; they always highlight the word being said: that IS the karaoke style):
- Under a new text or graphic the captions are trimmed AUTOMATICALLY in the same edit (you see it in the answer): never edit captions for that.
- Restyle = update EVERY captions clip in ONE batch (get_project lists them): accent (highlight colour "#RRGGBB"), font (bold, anton, montb, uib, serif, hand), size (0.06-0.09), max (words at once: 2-4; 1 = one word at a time), y (0.70-0.80). Or presets (list_presets {fx: "captions"}).
- "Readable captions" / no captions yet: one captions clip per talking stretch (from the transcript sentences), size 0.07-0.08, max 3, y 0.76.
Apps, brands, things named (show an image of it):
- The project's own files first: list_assets (logos or pictures the user uploaded) -> cutaway {images: "<path>"} 1.5-2.5 s, or refs.
- Otherwise a sticker from our library: search_emojis with English words for the thing (WhatsApp -> "chat" or "phone"; AI -> "robot"; money -> "money"; computer -> "laptop") -> emoji {name, anim: "pop", size: 0.2, anchor: "face-right"} for 1.5-2.5 s on the word, with no text at the same time.
- The library has no brand logos: say so in the answer and suggest uploading the logo to the project.
Hook ("stronger hook / start"): from the transcript pick the strongest promise or claim of the first ~8 s; a text title (or kinetic) of 2-5 words with it in the first 0.2-3 s, a punch-in on its key word. Never more than one text at a time.
Whole edit ("edit it like a professional", several things at once): get_transcript + get_project (+ list_assets and search_emojis when images or references are asked) in ONE step; then ONE edit_clips batch with: the hook text (0.2-3 s), 3-6 camera moves on the important phrases (exactly when they are said), 4-6 keyword texts (the exact key words, each when it is said), for each app, brand or thing named that should be shown: a sticker (search_emojis) or the user's own file at that moment, captions where talking has none, never two texts or graphics at once (leave 1-2 s clean between graphics); then check_edit and one or two stills; fix; answer with a short list of what you added and where.
Transitions: only on the cuts get_timeline lists: {fx: "zoom-in" | "zoom-through" | "zoom-out" | "crash-zoom" | "light-leak", params: {at: <cut time>}} (0.4 s, centred on the cut). A video with no cuts gets no transitions: say so.
Corrections: "undo / take that back / quita lo que hiciste" -> undo (it also brings back the captions trimmed under it); "remove that zoom" -> remove the clip (its id is in the conversation, or get_project); "not like that / change it" -> update the clips you made instead of stacking new ones.`;

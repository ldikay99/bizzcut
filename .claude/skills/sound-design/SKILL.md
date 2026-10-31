---
name: sound-design
description: Give a Reel Studio edit or scene frame-exact sound effects through MCP - read the moments (cuts, transitions, graphics in / out, text, taps, scene events), voice the holes from the user's own library first, then the product bank, then the CC0 interface set, keep the voice and the music in front, and check sync, peaks and loudness by measurement. Also brings a user's own sound library in (import, index, search by description). Use when the user asks for sound effects, SFX, "sound design", whooshes, clicks, UI sounds, "make it sound professional", or uploads their own sounds.
---

# Sound design of an edit

The edit's own plan says what happens and when; sounds follow it. You cannot hear: decide from the moments and the
numbers, and tell the user which 2-3 moments to listen to.

## Order of work
1. Finish the picture first (cuts, transitions, graphics, scene takes placed with `scene_sound`).
2. `get_sfx_guide` (topic `workflow`; `timing`, `density`, `library`, `ui-set`, `verify`, `scenes` as needed).
3. `sfx_moments {id}`: every moment with its frame, whether someone talks there, and `covered`
   (`auto` = the effect's own sound, `scene` = the take's events, `placed` = by hand, null = a hole).
4. `sfx_place {id, density, library?, ui_family?, ui_source?, dry_run: true}` first; read `decisions`
   (placed / covered / silent / skipped, each with why). Then the same call without `dry_run` (one undo step).
5. `sfx_verify {id}`: sync in frames (pass: every isolated sound within one frame of its designed hit), true peak of the
   effects bus (<= -1 dBTP), the effects 6-20 LU under the voice, sounds per 10 s, longest silence, first sound.
   Fix what `problems` lists, run `sfx_place` again (it replaces only its own sounds), verify again.
6. Report: what was placed and from where (library / bank / interface set), the numbers, and the moments to listen to
   (the hook, the loudest, one under speech).

## Choosing
- density: `minimal` for a talking video where the voice carries everything; `balanced` (default) for reels;
  `rich` only for motion pieces with little speech.
- Never voice jump cuts of a talking head, dips, hovers, drags, scrolls; exits only at `rich`.
- One impact per video at most; one interface family per edit (`list_interface_sounds` says what each sounds like).
- A device or app demo (phone, desktop scene): `ui_source: "set"` with a family that fits the product's tone.
- Under speech sounds drop `duck_db` (default 4; moves 2 more); keep big accents in pauses (move a cue's `t` into the
  pause, on a frame: `n / fps` plus the lead).
- Leads (already applied): taps and clicks 12 ms early, moves peak after the motion starts (up to 0.12 s), cuts 20 ms
  after the cut, landings and results on the frame, a riser ends on the frame before the reveal.

## Which sound for which moment (the bank)
Pick the event by what happens on screen; every bank sound is what its name says (measured against real recordings of
its kind) and has five takes the engine rotates. `get_sfx_guide {topic: "sounds"}` has the full list.
- Press / click: `click` (a real switch, press + release); phone touch: `tap` (fingertip on glass); counters and
  checkboxes: `tick`; switches: `toggle_on` / `toggle_off`; text: `typing` with `dur`, single keys `key`.
- Appears: `pop_soft` (chips, rows, list items: the default), `pop` (livelier, organic), `reveal` (a light-up with no
  hit), `shutter` (a photo).
- Chat and calls: `message_in`, `message_out`, `notify`, `call_ring`, `call_answer`.
- Objects: `card_land`, `drop` (lands in its slot with a snap), `pick_up` (a soft lift; the drag is silent), `stamp`,
  `knock`, `paper`.
- Results: `success` (the payoff), `error` (soft, never an alarm), `check`, `note` / `chime`, `scan`, `glitch`.
- Movement: `whip` < `swish` < `whoosh` by size and length; `swoosh_up` / `swoosh_down` add a gliding tone;
  `whoosh_thump` lands on a hit. The peak is the moment; the approach comes before it.
- Cinema (one per video): `impact`, `cut_hit`, `sub_drop`, `riser` (1.8-3 s, ends the frame before the reveal),
  `swell` (a reverse cymbal peaking just after a cut).
- One sound per moment. A sound that does not say what happens (a whoosh for a tap, a chime for a card) reads as
  decoration: leave the moment silent instead.

## The user's own library
1. Upload the files into the project (`import_asset` small, `start_upload` big).
2. `sound_library_import {id, library, match: "sfx/*"}` (or `assets: [...]`; 200 per call, 600 per library).
   Each sound is indexed: what it is, the event it plays, length, hit time, loudness, plain words.
3. `sound_library_search {id, library, query: "short airy whoosh", target_dur: 0.5}`.
4. `sfx_place {id, library}`: the library is used first for every event it can play, in turn so repeats vary.
   `sound_pack_assign` pins one sound to an event. A single sound by hand: `plan.audio.sounds {t, event: "pack:<name>"}`.
Only sounds the user owns or may use. A library belongs to one project and is never shown to anyone else.

## Do not
- Place sounds before the picture is final, or on every cut.
- Raise everything to be heard: fix the one sound, or the density.
- Say it "sounds good": say what was measured and what to listen to.

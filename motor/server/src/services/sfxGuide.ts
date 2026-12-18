// The public sound-design guide, by topic (get_sfx_guide). Short on purpose: the rules a connected model needs for the
// task it is doing, never the engine's tables or code.

export const SFX_GUIDE_TOPICS = ['workflow', 'sounds', 'timing', 'density', 'library', 'ui-set', 'verify', 'scenes'] as const;
export type SfxGuideTopic = (typeof SFX_GUIDE_TOPICS)[number];

const T: Record<SfxGuideTopic, string> = {
  workflow: `# Sound design of an edit
1. Finish the picture first (cuts, transitions, graphics, scenes placed): sounds follow moments.
2. sfx_moments {id}: every moment with its frame and what already sounds there (covered: auto | scene | placed | null).
3. sfx_place {id, density?, library?, ui_family?} voices the holes in one undo-able revision; dry_run: true to preview.
   Which event fits which moment: get_sfx_guide {topic: "sounds"}.
   Read "decisions": every moment says placed / covered / silent / skipped and why.
4. sfx_verify {id}: sync (frames), true peak, loudness under the voice, pace. Fix what "problems" lists.
5. Changed the edit? Run sfx_place again: it replaces only its own sounds (by: "sfx"). sfx_clear removes them.
Sounds are EVENTS (what happens), not files: the engine picks the take, varies repeats and thins machine guns.`,
  sounds: `# Which sound fits which moment (bank events)
Every bank sound is what its name says (checked against real recordings of each kind); pick by what HAPPENS:
- A cursor clicks / a button is pressed: click (a real switch: press + softer release). A finger on a phone: tap (a
  fingertip on glass). A checkbox, a counter step, a clock digit: tick (a small mechanical tick). A switch: toggle_on /
  toggle_off. Typing: typing with dur (a real keyboard), one key: key.
- Something appears: pop_soft for chips, rows, bubbles in a list (the most used); pop for a livelier, organic pop
  (cork, mouth, bubble wrap); reveal for a soft light-up with no hit (glass notes over air); shutter for a photo.
- A chat: message_in (a water bloop), message_out (a quick air swipe), notify (two mallet notes), call_ring /
  call_answer.
- Objects: card_land (a real card slapped down), drop (an item landing in its slot with a snap), pick_up (the rustle of
  lifting it; the drag in between is silent), stamp (rubber on paper on a desk), knock (wood), paper (a real page).
- Results: success (a rising mallet arpeggio: the payoff), error (two low muted notes: never an alarm), check (tick),
  note / chime (single mallet notes and runs), scan (an electronic beam passing), glitch (digital, hits first).
- Movement: whip (very short: an app switch, a big zoom), swish (a short move: a panel slides), whoosh (a full pass:
  a fast move or a scene change), swoosh_up / swoosh_down (a pass with a gliding tone into / away from something),
  whoosh_thump (a big pass landing on a hit: a section change). Their PEAK is the moment, the approach comes before.
- Cinema, one per video: impact (a big number or title lands), cut_hit (a hard cut), sub_drop (a low drop under a
  reveal), riser (1.8-3 s build; the event is its END, the frame before the reveal), swell (a reverse cymbal; the event
  is its peak, just after a cut).
- Five takes of every sound (different objects, sizes, speeds): the engine rotates them, so repeats never sound
  identical. Do not stack two sounds for one moment; choose the one that says what happens.`,
  timing: `# Timing (frame-exact)
- Every moment is snapped to the project's frame grid; the sound's hit (its first point within 1.5 dB of its loudest)
  lands on frame + lead.
- Taps, clicks, keys, ticks, toggles: lead by 12 ms (contact is heard a hair before it is seen).
- Moves (whoosh, swish, whip, zoom transitions): the peak comes AFTER the motion starts (40 % of the move, at most
  0.12 s); on a transition 20 ms after the cut.
- Pops, landings, notifications, results: on the frame.
- riser: the event is the END of the rise; put it on the frame before the reveal, never under the reveal itself.
- To move one sound: edit its t in plan.audio.sounds (keep it on a frame: n / fps + lead).`,
  density: `# How much sound
- minimal: only big moments (transitions, full cutaways, beats), at most 4 sounds per 10 s.
- balanced (default): entrances, transitions, beats, at most 7 per 10 s.
- rich: exits too, at most 10 per 10 s.
- Never two sounds within 0.25 s; a sound in the first 2 s when the edit has a moment there (the hook).
- Silent on purpose: jump cuts in a talking video, dips and fades, exits (below rich), hovers, drags, scrolls.
- A talking video: the voice leads. Under speech sounds drop duck_db (moves 2 dB more); keep big accents in pauses.
- One impact per video at most; one interface family per edit.`,
  library: `# The user's own sound library
1. Upload the files into the project (import_asset for small files, start_upload for big ones).
2. sound_library_import {id, library, assets | match}: up to 200 files per call, 600 per library, each indexed
   (what it is, the event it plays, length, hit time, loudness, words). Re-import replaces a file.
3. sound_library_search {id, library, query: "short airy whoosh", target_dur: 0.5}: ranked with reasons.
4. sfx_place {id, library}: the library wins over the bank for every event it can play, takes in turn so repeats
   vary; it turns the library on (sound_pack). A single sound: plan.audio.sounds {t, event: "pack:<name>"}.
5. sound_pack_assign pins a sound to an event (it then plays that event everywhere in this project).
A library belongs to ONE project: never copied, never shown to anyone else. Only sounds the user owns or may use.`,
  'ui-set': `# The CC0 interface set
- 12 families x 72 cues (list_interface_sounds): press, release, toggle-on/off, check, select, open/close, expand,
  send/receive, notification, success, error, warning, undo, copy, paste, lock/unlock, purchase, add-to-cart,
  level-up, achievement, badge, play/pause, seek...
- Event names: "ui:<cue>" (the edit's family) or "ui:<family>/<cue>". Public domain: free to use in any video.
- Order of sources: the user's library, then the product bank, then this set. ui_source: "set" puts the set first for
  taps, ticks, pops and results; use it when an interface (an app demo, a device scene) should sound like one product.
- One family per edit; pick it by the product's tone (list_interface_sounds says what each sounds like).`,
  verify: `# Checking without listening
- sync: where each placed sound's hit lands against its designed time; pass = every isolated sound within one frame.
  from_moment_ms shows the designed lead (taps -12 ms, moves up to +120 ms).
- peaks: the effects bus at -1 dBTP or lower.
- loudness: the effects 6-20 LU under the voice (fewer LU: they compete with the words; more: nobody hears them).
- pace: sounds per 10 s (over 12 is a machine gun), the longest silence, the first sound (the hook).
- "dropped": sounds the engine thinned because a more important one was within its spacing.
Numbers do not replace ears: tell the user which 2-3 moments to listen to (the hook, the loudest, one under speech).`,
  scenes: `# Scenes and device takes
- A built scene marks its own moments (taps, messages, clicks, typing) with exact times: scene_sound {id, clipId,
  scene} puts them on the placed take; sfx_moments then lists the take as covered ("scene") and nothing doubles.
- A device scene (phone, desktop app) sounds best with one interface family: sfx_place {ui_source: "set", ui_family}.
- A scene you wrote yourself: send its events as scene_sound {sounds: [{t, event}]} in the take's own seconds.`,
};

export function sfxGuide(topic?: SfxGuideTopic): string {
  return T[topic ?? 'workflow'] ?? T.workflow;
}

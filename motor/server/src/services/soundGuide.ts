// The listening guide for connected models, by topic (get_sound_guide): how to hear an edit they cannot hear, what the
// numbers mean, and which tool fixes what. Task-scoped on purpose (docs/VISION.md 5): the steps and the rules of the
// step being done, never the engine, the bank or its sources.

export const SOUND_GUIDE_TOPICS = ['listen', 'check', 'fix', 'placement', 'levels', 'limits'] as const;
export type SoundGuideTopic = (typeof SOUND_GUIDE_TOPICS)[number];

const T: Record<SoundGuideTopic, string> = {
  listen: `# Listening without ears (which tool answers which question)
You cannot hear. Never say how audio sounds without a reading behind it, and quote the number ("-10.1 LUFS",
"the whoosh lands +12 ms after the cut", "most like a soft rounded pop, 78 %").
- check_sound {id}: the sound check of the edit (or of an export / final: source). Start and end here.
- listen_timeline {id, start?, end?}: what sounds when - hits, swells, loudness, beat grid, every cut and how a sound
  answers it, every placed sound and whether it landed, effects on top of words - plus the listening sheet image.
  Zoom with start / end (seconds of the edit) on a stretch the check pointed at.
- listen_describe {id, source}: one sound or a stretch of a file in words + measurements + the closest kinds of sound.
- listen_match {id, source, query, alts?}: does it fit "a soft wooden knock"? strong / plausible / weak / no match.
- listen_find {id, source, query | like}: the best moments of a long recording (a take of claps, a typing session),
  as clean trims you can place with place_media {in, out}.
- listen_compare {id, a, b, query?}: A / B two sounds or two trims, the differences in words.
A source is exactly one of: edit: true (timeline and check only), asset (a file of the project), export (a file name
from list_downloads), final (a version id) or source: true (the original video). start / end narrow it.`,
  check: `# The sound check loop (after every sound change, and before every export)
1. check_sound {id} - read "verdict" (ready / close / needs work) and "actions" (critical first). Look at the sheet.
2. Fix the critical and major actions, one change per action (each names its tool and arguments).
3. check_sound again; compare the numbers. Repeat until no critical or major action is left.
4. Export, then check_sound {id, source: {export: "<file>"}} once on the exported file (codec, loudness of the file).
Rows: loudness, true_peak, clipping (critical); start, dead_end, gaps, music_level, over_words, sound_sync,
join_clicks (major); consistency, peak_moment, placement, over_bed, ending, mono, busy (minor). On the edit the check
reads the exact parts of the mix (voice, music, effects), so music_level, over_words and join_clicks are only
measured there; an export is read as one mix.`,
  fix: `# Which tool fixes what
- loudness / true_peak / clipping: the export masters to the plan's target; set_settings {loudness, ceiling: -1};
  a single effect sticking out: lower that clip (update_clip params {sfx_gain: -6}).
- music_level (music too close to the voice): set_music {under_voice: 12-16} or {duck: 6-8}; music inaudible:
  set_music {under_voice: 8-10}; no music wanted: set_music {remove: true}.
- over_words (an effect on a word): move the clip so its sound lands in the pause before / after the word
  (get_transcript gives word times), or update_clip {sfx_gain: -6}, or {sfx: "off"}.
- sound_sync (a sound late / early): move_clip by the offset the action gives; scene takes: scene_sound again.
- join_clicks (a click where two pieces join): set_voice_audio {crossfade_ms: 40-60}, or trim_piece the join into a
  pause.
- start / dead_end / gaps: delete_range / trim_piece / close_gaps; or keep a bed (music) under a deliberate pause.
- consistency: set_voice_audio {rider: 1, compress: 0.6}.
- placement / over_bed: move the clip by the ms the action gives; sfx_gain by the dB it gives.
- busy: turn the least important effects off (update_clip {sfx: "off"}); keep sound for moments that matter.
- ending: set_music {ending: "fade"}; leave 0.2-0.4 s after the last word (trim_piece).`,
  placement: `# Where a sound sits against the picture (rules of thumb, measured on professional mixes)
- Sync point = the onset of a hit, the PEAK of a whoosh, riser or swell.
- Taps lead the cut by ~60 ms, knocks ~40 ms, clicks ~11 ms; ticks and hits land on it; a pop ~4 ms after;
  a card / thump landing ~30 ms after; whoosh peaks ~37 ms after; a reverse swell peaks ~42 ms after; a riser
  peaks ~23 ms before (then falls across the cut); notes and chimes lead by ~20 ms.
- Runs keep a gap: ticks >= 66 ms, keys >= 87 ms, clicks >= 85 ms, pops >= 114 ms, taps >= 115 ms, landings >= 159 ms.
  The engine thins the rest (at most 3 one-shots in 300 ms, fatigue on repeats).
- One gesture at a time. Big hits (impact, cut_hit, sub_drop, whoosh_thump, swell): at most one per video section;
  the music steps down 6-12 dB for 0.3-0.5 s before one (set_music drops [[t - 0.4, t]]) instead of ducking under
  every effect.
- In a talking video put effects in the pauses between words, never on the key word.
- To place a free sound on a cut by these rules: plan.audio.sounds {t: <cut time + the offset above>, event};
  check_sound's "placement" row says how far each sound on a cut sits from its rule.`,
  levels: `# Levels a talking video should measure
- Master: the plan's loudness target (loud -10, social -12, reference -14 LUFS integrated), true peak <= -1 dBTP;
  a decoded AAC / MP3 export may read up to -0.5 dBTP.
- Music under the voice while it talks: 6-20 LU (the default arrangement sits ~9 LU under, ducked 4 dB more).
- Effects: under the voice on words (at least 3 dB under); over music playing on its own they read at 3-10 dB over
  the bed (ticks and light taps ~3, pops and knocks ~8, whooshes ~9).
- Loudness range (LRA) <= 8 LU; the loudest 3 s at most 5 LU over the integrated level.
- No silence over 0.5 s at the start, 1 s at the end or 0.7 s inside unless it is a deliberate stop-down.`,
  limits: `# What listening can and cannot tell
Trustworthy: loudness, true peak, clipping, silences, timing of hits and of swell peaks (swell peaks to ~60 ms),
whether a placed sound is heard, the level of music and effects against the voice on the edit's parts.
Hints only: the kind of a sound (the nearest of the product's own sound types by measured profile, against the bank
and measured real sounds of each type: a sound unlike
all of them still gets its closest type, with a low confidence), the content of long audio (speech / music / noise,
per second, heuristic), descriptions with words it does not know (it says which). It cannot judge taste, emotion,
whether music fits a brand, or speech content. Say these limits when they matter; the user decides on taste.`,
};

export function soundGuide(topics?: string[]): string | null {
  const list = topics?.length ? topics : ['listen', 'check'];
  if (list.some((t) => !(SOUND_GUIDE_TOPICS as readonly string[]).includes(t))) return null;
  return list.map((t) => T[t as SoundGuideTopic]).join('\n\n');
}

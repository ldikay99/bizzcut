// Sound settings the editor's Audio panel, the bed lanes and the Voice piece inspector change, one validated call
// each (docs/CONTRACT.md "plan.audio", "plan.music", "Rows" beds, "Base video and audio as editable pieces"):
// - the beds (voice / music / sfx: mute and gain, plan.tracks.<bed>),
// - the voice processing and the mix (plan.audio, merged key by key),
// - the music and its arrangement (plan.music, merged key by key),
// - the voice of one or more footage pieces (edl segments: gain_db, mute_audio, audio_offset; a re-cut follows).
// Plan changes are one revision each (ProjectStore.updatePlan); a piece change is one edl revision (undo restores it).
import type { Plan } from '../types.js';
import { HttpError } from '../types.js';
import { didYouMean, num, type Problem } from './fxcheck.js';
import { BEDS, setRowFlags } from './rows.js';
import type { Studio } from './studio.js';

const fail = (errors: Problem[]) =>
  new HttpError(400, `${errors.length} problem${errors.length === 1 ? '' : 's'}, nothing was saved:\n${errors.map((e) => `${e.path}: ${e.msg}${e.hint ? ` -> ${e.hint}` : ''}`).join('\n')}`, { errors });
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const r3 = (n: number) => Math.round(n * 1000) / 1000;

export type Range = { min: number; max: number; help: string };
const numIn = (errors: Problem[], where: string, v: unknown, r: Range): number | undefined => {
  const n = num(v);
  if (n === undefined) errors.push({ path: where, msg: `${where} must be a number (${r.help})` });
  else if (n < r.min || n > r.max) errors.push({ path: where, msg: `${where} = ${n} is out of range: allowed ${r.min} to ${r.max} (${r.help})` });
  else return n;
  return undefined;
};
const boolOf = (errors: Problem[], where: string, v: unknown): boolean | undefined => {
  if (typeof v === 'boolean') return v;
  if (v === 1 || v === '1' || v === 'true') return true;
  if (v === 0 || v === '0' || v === 'false') return false;
  errors.push({ path: where, msg: `${where} must be true or false` });
  return undefined;
};

// ---------------------------------------------------------------------------------------------------------------
// beds
// ---------------------------------------------------------------------------------------------------------------

export const BED_GAIN: Range = { min: -60, max: 24, help: 'dB; the editor slider goes -24 to +12, 0 = as mixed' };
export type BedPatch = { mute?: boolean; gain_db?: number };

/** Mute / gain of the audio beds (Voice = the main recording, Music, SFX = the automatic sound design). */
export async function setBeds(studio: Studio, id: string, beds: Record<string, BedPatch | undefined>, baseRev?: number | null) {
  const errors: Problem[] = [];
  const patches: [string, BedPatch][] = [];
  for (const [bed, patch] of Object.entries(beds)) {
    if (patch === undefined) continue;
    if (!BEDS.includes(bed)) {
      errors.push({ path: bed, msg: `"${bed}" is not an audio bed${(() => { const m = didYouMean(bed, BEDS); return m.length ? ` - did you mean ${m.join(' or ')}?` : ''; })()}`, hint: `beds: ${BEDS.join(', ')}; audio rows (audio, audio-2...) use update_row` });
      continue;
    }
    if (!isObj(patch)) {
      errors.push({ path: bed, msg: `${bed} must be {mute?, gain_db?}` });
      continue;
    }
    const out: BedPatch = {};
    if (patch.mute !== undefined) out.mute = boolOf(errors, `${bed}.mute`, patch.mute);
    if (patch.gain_db !== undefined) out.gain_db = numIn(errors, `${bed}.gain_db`, patch.gain_db, BED_GAIN);
    for (const k of Object.keys(patch)) if (k !== 'mute' && k !== 'gain_db') errors.push({ path: `${bed}.${k}`, msg: `a bed takes mute and gain_db, not "${k}"` });
    patches.push([bed, out]);
  }
  if (!patches.length && !errors.length) errors.push({ path: '', msg: 'give at least one bed: voice, music or sfx, e.g. {music: {gain_db: -3}}' });
  if (errors.length) throw fail(errors);
  const ref = await studio.projects.resolve(id);
  const summary = `Audio beds: ${patches.map(([b, p]) => `${b} ${Object.entries(p).map(([k, v]) => `${k} ${v}`).join(', ')}`).join('; ')}`;
  const saved = await studio.projects.updatePlan(
    ref,
    (plan) => {
      let next: Plan = plan;
      for (const [bed, p] of patches) next = setRowFlags(next, bed, p as Record<string, boolean | number>);
      return next;
    },
    summary,
    baseRev,
  );
  return { rev: saved.rev, beds: bedsView(saved.plan) };
}

export function bedsView(plan: Plan) {
  const t = isObj(plan.tracks) ? (plan.tracks as Record<string, Record<string, unknown>>) : {};
  return Object.fromEntries(BEDS.map((b) => [b, { mute: t[b]?.mute === true, gain_db: Number(t[b]?.gain_db ?? 0) || 0 }]));
}

// ---------------------------------------------------------------------------------------------------------------
// plan.audio (voice processing and mix)
// ---------------------------------------------------------------------------------------------------------------

export const VOICE_PRESETS = ['broadcast', 'natural', 'warm', 'bright', 'flat'];
export const VOICE_FX = ['warm', 'bright', 'presence', 'deess', 'room', 'telephone', 'radio', 'megaphone', 'voiceover'];
export const AUDIO_NUM: Record<string, Range> = {
  denoise: { min: 0, max: 1, help: '0 off, 0.5 natural, 0.8 strong (default), 1 studio' },
  dereverb: { min: 0, max: 1, help: 'extra room-tail suppression, default 0' },
  deess: { min: 0, max: 1, help: 'default 0.5' },
  deplosive: { min: 0, max: 1, help: 'default 0.5' },
  mud: { min: 0, max: 1, help: 'dynamic low-mid cut, default 0.5' },
  compress: { min: 0, max: 1, help: 'leveler + compressor, default 0.5' },
  pauses: { min: 0, max: 20, help: 'dB the room noise between words is lowered by; unset = automatic' },
  hpf: { min: 20, max: 200, help: 'high-pass Hz; unset = the preset value' },
  voice_lufs: { min: -24, max: -8, help: 'voice stem loudness LUFS, default -14' },
  voice_ceiling: { min: -6, max: 0, help: 'voice stem ceiling dBTP, default -1.5' },
  rider: { min: 0, max: 1, help: 'voice rider strength, default 0.7' },
  crossfade_ms: { min: 2, max: 200, help: 'crossfade on every audio edit point, ms, default 20' },
};
const SOUND_ALIGN = ['moment', 'start'];

/** Check a plan.audio patch (null removes a key = back to its default). */
export function checkAudioPatch(patch: Record<string, unknown>): { patch: Record<string, unknown>; errors: Problem[] } {
  const errors: Problem[] = [];
  const out: Record<string, unknown> = {};
  const known = [...Object.keys(AUDIO_NUM), 'voice_preset', 'declick', 'room_tone', 'voice_fx', 'sounds'];
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (v === null) {
      out[k] = null;
      continue;
    }
    if (k in AUDIO_NUM) {
      const n = numIn(errors, k, v, AUDIO_NUM[k]!);
      if (n !== undefined) out[k] = n;
    } else if (k === 'voice_preset') {
      if (!VOICE_PRESETS.includes(String(v))) errors.push({ path: k, msg: `voice_preset "${v}" is not one of ${VOICE_PRESETS.join(', ')}` });
      else out[k] = String(v);
    } else if (k === 'declick') {
      const b = boolOf(errors, k, v);
      if (b !== undefined) out[k] = b;
    } else if (k === 'room_tone') {
      if (v === 'auto' || v === 'off') out[k] = v;
      else {
        const n = numIn(errors, k, v, { min: -30, max: 12, help: '"auto" (default), "off", or dB relative to the measured pause floor' });
        if (n !== undefined) out[k] = n;
      }
    } else if (k === 'voice_fx') {
      if (typeof v === 'string') {
        if (!VOICE_FX.includes(v)) errors.push({ path: k, msg: `voice_fx "${v}" is not one of ${VOICE_FX.join(', ')}` });
        else out[k] = v;
      } else if (Array.isArray(v)) {
        const list: Record<string, unknown>[] = [];
        v.forEach((fx, i) => {
          const at = `voice_fx[${i}]`;
          if (!isObj(fx) || !VOICE_FX.includes(String(fx.preset))) {
            errors.push({ path: at, msg: `each voice look is {preset, start?, end?, mix?, fade?, amount?, size?} with preset one of ${VOICE_FX.join(', ')}` });
            return;
          }
          const e: Record<string, unknown> = { preset: fx.preset };
          for (const key of ['start', 'end'] as const) if (fx[key] !== undefined) e[key] = numIn(errors, `${at}.${key}`, fx[key], { min: 0, max: 36000, help: 's, edit time' });
          if (fx.mix !== undefined) e.mix = numIn(errors, `${at}.mix`, fx.mix, { min: 0, max: 1, help: 'wet mix' });
          if (fx.fade !== undefined) e.fade = numIn(errors, `${at}.fade`, fx.fade, { min: 0, max: 5, help: 's of blend in / out, default 0.06' });
          if (fx.amount !== undefined) e.amount = numIn(errors, `${at}.amount`, fx.amount, { min: 0, max: 1, help: 'room send level, default 0.18' });
          if (fx.size !== undefined) e.size = numIn(errors, `${at}.size`, fx.size, { min: 0, max: 4, help: 'room size, 1 = small room' });
          if (typeof e.start === 'number' && typeof e.end === 'number' && e.end <= e.start) errors.push({ path: at, msg: 'end must be after start' });
          list.push(e);
        });
        out[k] = list;
      } else errors.push({ path: k, msg: 'voice_fx is a preset name or a list of {preset, start?, end?, mix?, fade?}' });
    } else if (k === 'sounds') {
      if (!Array.isArray(v)) {
        errors.push({ path: k, msg: 'sounds is a list of {t, sound, gain_db?, align?}' });
        continue;
      }
      const list: Record<string, unknown>[] = [];
      v.forEach((s, i) => {
        const at = `sounds[${i}]`;
        // {t, sound} = a synthesised sound; {t, event} = a sound event (bank, "pack:<sound>", "ui:<cue>"; sfx_place writes these)
        if (!isObj(s) || ((typeof s.sound !== 'string' || !s.sound) && (typeof s.event !== 'string' || !s.event))) {
          errors.push({ path: at, msg: 'a sound is {t, sound, gain_db?, align?} (sound = a name like "whoosh", "pop", "ding") or {t, event, gain_db?} (a sound event)' });
          return;
        }
        const e: Record<string, unknown> = { ...s };
        e.t = numIn(errors, `${at}.t`, s.t, { min: 0, max: 36000, help: 's, edit time' });
        if (s.gain_db !== undefined) e.gain_db = numIn(errors, `${at}.gain_db`, s.gain_db, { min: -60, max: 24, help: 'dB' });
        if (s.align !== undefined && !SOUND_ALIGN.includes(String(s.align))) errors.push({ path: `${at}.align`, msg: `align is ${SOUND_ALIGN.join(' or ')}` });
        list.push(e);
      });
      out[k] = list;
    } else {
      const m = didYouMean(k, known);
      errors.push({ path: k, msg: `unknown audio setting "${k}"${m.length ? ` - did you mean ${m.join(' or ')}?` : ''}`, hint: `settings: ${known.join(', ')}` });
    }
  }
  return { patch: out, errors };
}

/** Merge a patch into plan.audio (only the given keys change; null = back to the default). */
export async function setVoiceAudio(studio: Studio, id: string, patch: Record<string, unknown>, baseRev?: number | null) {
  const { patch: p, errors } = checkAudioPatch(patch);
  if (!Object.keys(p).length && !errors.length) errors.push({ path: '', msg: 'give at least one setting, e.g. {denoise: 0.6, voice_preset: "warm"}' });
  if (errors.length) throw fail(errors);
  const ref = await studio.projects.resolve(id);
  const saved = await studio.projects.updatePlan(
    ref,
    (plan) => {
      const cur = isObj(plan.audio) ? { ...(plan.audio as Record<string, unknown>) } : {};
      for (const [k, v] of Object.entries(p)) {
        if (v === null) delete cur[k];
        else cur[k] = v;
      }
      if (Object.keys(cur).length) plan.audio = cur;
      else delete plan.audio;
    },
    `Voice audio: ${Object.entries(p).map(([k, v]) => `${k} ${v === null ? 'default' : typeof v === 'object' ? 'set' : v}`).join(', ')}`.slice(0, 300),
    baseRev,
  );
  // a project kept its original sound (no voice processing asked for yet): asking for it re-cuts with the voice chain
  const edl = await studio.projects.readEdl(ref);
  if (edl && edl.audio === 'none' && Object.values(p).some((v) => v !== null)) await studio.setEdl(id, { ...edl, audio: 'voice' }, undefined, { summary: 'voice processing on' });
  return { rev: saved.rev, audio: saved.plan.audio ?? {} };
}

// ---------------------------------------------------------------------------------------------------------------
// plan.music
// ---------------------------------------------------------------------------------------------------------------

export const MUSIC_NUM: Record<string, Range> = {
  under_voice: { min: 0, max: 24, help: 'LU the music sits under the voice, default 9' },
  duck: { min: 0, max: 12, help: 'dB the music dips while someone talks, default 4' },
  carve: { min: 0, max: 12, help: 'dB EQ dip where the voice lives, default 4' },
  duck_db: { min: 0, max: 30, help: 'speech ducking depth, default 1.5 x duck' },
  duck_attack: { min: 1, max: 2000, help: 'ms, default 120' },
  duck_hold: { min: 0, max: 5000, help: 'ms, default 300' },
  duck_release: { min: 1, max: 5000, help: 'ms, default 500' },
  stop_len: { min: 0.1, max: 5, help: 's a tape stop takes, default 0.6' },
};

const times = (errors: Problem[], where: string, v: unknown): number[] | undefined => {
  if (!Array.isArray(v) || !v.every((x) => num(x) !== undefined && num(x)! >= 0)) {
    errors.push({ path: where, msg: `${where} is a list of edit-time seconds, e.g. [3.2, 9.5]` });
    return undefined;
  }
  return v.map((x) => r3(num(x)!)).sort((a, b) => a - b);
};
const ranges = (errors: Problem[], where: string, v: unknown): number[][] | undefined => {
  if (!Array.isArray(v) || !v.every((x) => Array.isArray(x) && x.length === 2 && num(x[0]) !== undefined && num(x[1]) !== undefined && num(x[1])! >= num(x[0])!)) {
    errors.push({ path: where, msg: `${where} is a list of [from, to] edit-time seconds (to >= from), e.g. [[5.45, 6.0]]` });
    return undefined;
  }
  return (v as unknown[][]).map((x) => [r3(num(x[0])!), r3(num(x[1])!)]);
};

/** Check a plan.music patch (null removes a key). `file` is checked by the media rule of the caller. */
export function checkMusicPatch(patch: Record<string, unknown>): { patch: Record<string, unknown>; errors: Problem[] } {
  const errors: Problem[] = [];
  const out: Record<string, unknown> = {};
  const known = ['file', ...Object.keys(MUSIC_NUM), 'hits', 'drops', 'ending', 'duck_mode', 'build', 'builds', 'stops', 'riser'];
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (v === null) {
      if (k === 'file') errors.push({ path: k, msg: 'file cannot be removed alone: set_music {remove: true} removes the music' });
      else out[k] = null;
      continue;
    }
    if (k in MUSIC_NUM) {
      const n = numIn(errors, k, v, MUSIC_NUM[k]!);
      if (n !== undefined) out[k] = n;
    } else if (k === 'file') {
      if (typeof v !== 'string' || !v.trim()) errors.push({ path: k, msg: 'file is the path of a track (list_music) or of an audio file of the project (list_assets)' });
      else out[k] = v.trim();
    } else if (k === 'hits') {
      const t = times(errors, k, v);
      if (t) out[k] = t;
    } else if (k === 'drops' || k === 'builds') {
      const r = ranges(errors, k, v);
      if (r) out[k] = r;
    } else if (k === 'stops') {
      if (!Array.isArray(v) || !v.every((x) => num(x) !== undefined || (Array.isArray(x) && x.length === 2 && num(x[0]) !== undefined && num(x[1]) !== undefined))) {
        errors.push({ path: k, msg: 'stops is a list of t or [t, resume] (edit-time seconds)' });
      } else out[k] = v.map((x) => (Array.isArray(x) ? [r3(num(x[0])!), r3(num(x[1])!)] : r3(num(x)!)));
    } else if (k === 'ending') {
      if (v !== 'fade' && v !== 'cut') errors.push({ path: k, msg: 'ending is "fade" (default) or "cut"' });
      else out[k] = v;
    } else if (k === 'duck_mode') {
      if (v !== 'speech' && v !== 'compressor') errors.push({ path: k, msg: 'duck_mode is "speech" (default) or "compressor"' });
      else out[k] = v;
    } else if (k === 'build' || k === 'riser') {
      const b = boolOf(errors, k, v);
      if (b !== undefined) out[k] = b;
    } else {
      const m = didYouMean(k, known);
      errors.push({ path: k, msg: `unknown music setting "${k}"${m.length ? ` - did you mean ${m.join(' or ')}?` : ''}`, hint: `settings: ${known.join(', ')}` });
    }
  }
  return { patch: out, errors };
}

/** Merge a patch into plan.music, or remove the music. The file is checked by `inProject` (the caller's media rule). */
export async function setMusic(studio: Studio, id: string, patch: Record<string, unknown>, opts: { remove?: boolean; base_rev?: number | null; inProject?: (music: unknown) => Promise<void> } = {}) {
  const ref = await studio.projects.resolve(id);
  if (opts.remove) {
    const saved = await studio.projects.updatePlan(ref, (plan) => void delete plan.music, 'Music removed', opts.base_rev);
    return { rev: saved.rev, music: null };
  }
  const { patch: p, errors } = checkMusicPatch(patch);
  if (!Object.keys(p).length && !errors.length) errors.push({ path: '', msg: 'give at least one setting, e.g. {file: "<list_music file>"} or {under_voice: 12}; remove: true removes the music' });
  const cur = await studio.projects.readPlan(ref);
  if (!isObj(cur.music) && !p.file && !errors.length) errors.push({ path: 'file', msg: 'this project has no music yet: give file (list_music, or an audio file of the project)' });
  if (errors.length) throw fail(errors);
  if (p.file) await opts.inProject?.({ music: { file: p.file } });
  const saved = await studio.projects.updatePlan(
    ref,
    (plan) => {
      const m = isObj(plan.music) ? { ...(plan.music as Record<string, unknown>) } : {};
      for (const [k, v] of Object.entries(p)) {
        if (v === null) delete m[k];
        else m[k] = v;
      }
      plan.music = m as Plan['music'];
    },
    `Music: ${Object.keys(p).join(', ')}`,
    opts.base_rev,
  );
  return { rev: saved.rev, music: saved.plan.music ?? null };
}

// ---------------------------------------------------------------------------------------------------------------
// the voice of footage pieces (edl segments)
// ---------------------------------------------------------------------------------------------------------------

export interface PieceAudioPatch {
  /** dB on this piece's voice (-60..24; the inspector offers -24..12), 0 = as recorded */
  gain_db?: number | null;
  mute_audio?: boolean | null;
  /** s, + = the voice later than the picture (within +-10) */
  audio_offset?: number | null;
}

/** Gain / mute / offset of the voice of footage pieces (list_pieces indexes). One edl revision; a re-cut follows. */
export async function setPieceAudio(studio: Studio, id: string, pieces: number[], patch: PieceAudioPatch, opts: { base_rev?: string | null } = {}) {
  const errors: Problem[] = [];
  const ref = await studio.projects.resolve(id);
  const edl = await studio.projects.readEdl(ref);
  if (!edl?.segments?.length) throw new HttpError(409, 'this project has no cut yet (open_project / the first cut job makes one)');
  const n = edl.segments.length;
  if (!Array.isArray(pieces) || !pieces.length) errors.push({ path: 'pieces', msg: 'give piece (an index) or pieces (indexes) from list_pieces' });
  for (const i of pieces ?? []) if (!Number.isInteger(i) || i < 0 || i >= n) errors.push({ path: 'pieces', msg: `piece ${i} does not exist: valid indexes are 0 to ${n - 1} (list_pieces)` });
  const set: Record<string, unknown> = {};
  if (patch.gain_db !== undefined) set.gain_db = patch.gain_db === null ? 0 : numIn(errors, 'gain_db', patch.gain_db, { min: -60, max: 24, help: 'dB on the voice of the piece, 0 = as recorded' });
  if (patch.mute_audio !== undefined) set.mute_audio = patch.mute_audio === null ? false : boolOf(errors, 'mute_audio', patch.mute_audio);
  if (patch.audio_offset !== undefined) set.audio_offset = patch.audio_offset === null ? 0 : numIn(errors, 'audio_offset', patch.audio_offset, { min: -10, max: 10, help: 's, + = the voice later than the picture' });
  if (!Object.keys(set).length && !errors.length) errors.push({ path: '', msg: 'give gain_db, mute_audio and / or audio_offset' });
  if (errors.length) throw fail(errors);
  const segments = edl.segments.map((s, i) => (pieces.includes(i) ? { ...s, ...set } : s));
  const r = await studio.setEdl(id, { ...edl, segments }, opts.base_rev, { summary: `Voice of piece${pieces.length === 1 ? '' : 's'} ${pieces.join(', ')}: ${Object.entries(set).map(([k, v]) => `${k} ${v}`).join(', ')}`, source: 'ai' });
  return {
    pieces: pieces.map((i) => ({ index: i, gain_db: r.edl.segments[i]?.gain_db ?? 0, mute_audio: r.edl.segments[i]?.mute_audio === true, audio_offset: r.edl.segments[i]?.audio_offset ?? 0 })),
    job: r.job,
  };
}

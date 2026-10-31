// Generic control of everything an edit holds, by path (docs/AI.md "Control by path", docs/COVERAGE.md): one model of
// the project's editable items - clips, rows, the audio beds, whole-video settings, framing, music, voice processing,
// footage pieces and caption words - that a connected model can read (describe_item: every editable value with its
// type, range, options, default and current value) and change (set_params: any number of paths in one call).
//
// Every write goes through the same checks as the dedicated tools: clip values through the catalog (runOps /
// checkClip: ranges, enums, colours, media inside the project, keyframes), music and voice settings through
// checkMusicPatch / checkAudioPatch, rows through the update_row op. Plan paths are ONE plan revision (one undo step);
// footage pieces are one cut revision (a re-cut follows); words are one words revision. All or nothing per document:
// an error saves nothing and says how to fix it (did you mean, the allowed range, the options).
import type { Clip, Edl, Plan } from '../types.js';
import { HttpError } from '../types.js';
import { checkContext, runOps, type EditOp, type EditOptions } from './assist.js';
import { AUDIO_NUM, checkAudioPatch, checkMusicPatch, MUSIC_NUM, VOICE_FX, VOICE_PRESETS } from './audioEdits.js';
import { editWords, type WordChange } from './extraEdits.js';
import { didYouMean, findSpec, GENERIC_PARAMS, num, presetsOf, pxFields, type Problem } from './fxcheck.js';
import { keyframeable, keysOf, tracksView } from './keyframes.js';
import { CLIP_KEYS, GRADES, isUiKey, LOUDNESS } from './plan.js';
import { BEDS, entriesOf, groupRows, KINDS, kindOf, planRows, rowById } from './rows.js';
import { layoutEdl, rebaseKeys } from './trim.js';
import type { Studio } from './studio.js';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const r4 = (n: number) => Math.round(n * 10000) / 10000;
const fail = (errors: Problem[]) =>
  new HttpError(400, `${errors.length} problem${errors.length === 1 ? '' : 's'}, nothing was saved:\n${errors.map((e) => `${e.path}: ${e.msg}${e.hint ? ` -> ${e.hint}` : ''}`).join('\n')}`, { errors });
const near = (w: string, list: Iterable<string>) => {
  const m = didYouMean(w, list);
  return m.length ? ` - did you mean ${m.map((x) => `"${x}"`).join(' or ')}?` : '';
};

/** The areas of a project a path can start with. */
export const AREAS = ['clips', 'rows', 'beds', 'settings', 'framing', 'music', 'audio', 'pieces', 'words'] as const;
export type Area = (typeof AREAS)[number];

export const PATH_HELP =
  'Paths (dot separated): clips.<clipId>.<param> (any effect param, opacity, fade_in, fade_out, sfx, sfx_gain; start, end, track, enabled, name), ' +
  'clips.<clipId>.keyframes.<param> (a whole track: [[t, value, ease], ...], [] or null removes it), rows.<rowId>.<name|hidden|lock|mute|solo|gain_db|order>, ' +
  'beds.<voice|music|sfx>.<mute|gain_db>, settings.<grade|sfx|sfx_bank|loudness|ceiling>, framing.<zoom|x|y> (framing = null resets), ' +
  'music.<file|under_voice|duck|carve|...> (music = null removes the music), audio.<denoise|voice_preset|...>, pieces.<n>.<gain_db|mute_audio|audio_offset>, ' +
  'words.<i>.<w|s|e> (words.<i> = null removes the word). A clip id alone also works as the first part ("c_12ab.size"). null = back to the default.';

/** Settings of the whole video: what describe_item shows and set_params checks. */
const SETTINGS: Record<string, { type: string; help: string; options?: string[]; min?: number; max?: number; default?: unknown }> = {
  grade: { type: 'enum', options: GRADES, default: 'creator', help: 'colour grade of the camera (creator = punchy, cinematic, natural, none)' },
  sfx: { type: 'bool', default: true, help: 'automatic sound design on transitions and pop-ups' },
  sfx_bank: { type: 'bool', default: false, help: "the effects' automatic sounds from the sound bank (the events scenes use) instead of the plain synthesised ones" },
  loudness: { type: 'enum|number', options: LOUDNESS, min: -30, max: -5, default: 'loud', help: 'final loudness: loud = -10 LUFS, social = -12, reference = -14, or a LUFS number' },
  ceiling: { type: 'float', min: -6, max: 0, default: -1, help: 'true-peak ceiling of the export, dBTP' },
};
const FRAMING = { zoom: { min: 0.1, max: 8, default: 1, help: 'scale of the whole base video (1 = as shot, 1.15 = 15 % closer)' }, x: { min: -2, max: 2, default: 0, help: 'move right (+) / left, fraction of the frame' }, y: { min: -2, max: 2, default: 0, help: 'move down (+) / up, fraction of the frame' } };
const ROW_FIELDS = ['name', 'hidden', 'lock', 'mute', 'solo', 'gain_db', 'order'] as const;
const PIECE_FIELDS = { gain_db: { min: -60, max: 24, default: 0, help: 'dB on the voice of the piece (0 = as recorded)' }, mute_audio: { default: false, help: 'silence the voice of this piece' }, audio_offset: { min: -10, max: 10, default: 0, help: 's, + = the voice later than the picture' } };
const CLIP_FIELDS = ['start', 'end', 'track', 'enabled', 'name', '_label', 'fx'];

export interface Field {
  path: string;
  type: string;
  value: unknown;
  default?: unknown;
  /** the value is set on the item (false: the default applies) */
  set?: boolean;
  min?: number;
  max?: number;
  unit?: string;
  options?: unknown;
  option_help?: unknown;
  role?: string;
  help?: string;
  /** numeric params: keys can animate it (clips.<id>.keyframes.<param>) */
  animatable?: boolean;
  keyframes?: unknown;
  /** read-only here: the tool that changes it */
  set_with?: string;
  [k: string]: unknown;
}

interface Parsed {
  raw: string;
  area: Area;
  /** clip id, row id, bed, piece / word index */
  item?: string;
  key?: string;
  /** keyframes.<param> */
  sub?: string;
}

/** Split a path into its area, item and key; a clip id as the first part means clips.<id>. */
export function parsePath(raw: string, plan?: Plan, opts: { item?: boolean } = {}): { parsed?: Parsed; problem?: Problem } {
  if (typeof raw !== 'string' || !raw.trim()) return { problem: { path: String(raw), msg: 'a path is a non-empty string', hint: PATH_HELP } };
  const parts = raw.trim().split('.');
  let area = parts[0]!;
  if (!(AREAS as readonly string[]).includes(area)) {
    if (plan?.effects.some((c) => c.id === area)) {
      parts.unshift('clips');
      area = 'clips';
    } else {
      const ids = plan?.effects.map((c) => c.id) ?? [];
      return { problem: { path: raw, msg: `unknown path start "${area}"${near(area, [...AREAS, ...ids])}`, hint: `a path starts with ${AREAS.join(', ')} or a clip id (describe_item {item: "project"} lists the items)` } };
    }
  }
  const a = area as Area;
  const p: Parsed = { raw, area: a };
  switch (a) {
    case 'clips':
    case 'rows':
    case 'beds':
    case 'pieces':
    case 'words':
      p.item = parts[1];
      p.key = parts[2];
      if (a === 'clips' && parts[2] === 'keyframes') p.sub = parts.slice(3).join('.') || undefined;
      if (!p.item && !opts.item) return { problem: { path: raw, msg: `${a} paths name the item: ${a}.<${a === 'clips' ? 'clipId' : a === 'rows' ? 'rowId' : a === 'beds' ? 'voice|music|sfx' : 'index'}>${a === 'words' ? '[.w|.s|.e]' : '.<key>'}`, hint: PATH_HELP } };
      if (a !== 'words' && !p.key && !opts.item) return { problem: { path: raw, msg: `${raw}: name the value to change (${raw}.<key>); describe_item {item: "${a}.${p.item}"} lists them` } };
      if (parts.length > (a === 'clips' && p.key === 'keyframes' ? 4 : 3)) return { problem: { path: raw, msg: `${raw}: too many parts`, hint: PATH_HELP } };
      break;
    default:
      p.key = parts[1];
      if (parts.length > 2) return { problem: { path: raw, msg: `${raw}: too many parts (${a}.<key>)`, hint: PATH_HELP } };
  }
  return { parsed: p };
}

// ---------------------------------------------------------------------------------------------------------------
// describe
// ---------------------------------------------------------------------------------------------------------------

function paramField(prefix: string, p: Record<string, unknown>, value: unknown, set: boolean): Field {
  const { key, label: _l, ...rest } = p as { key: string; label?: string } & Record<string, unknown>;
  const f: Field = { path: `${prefix}.${key}`, type: String(rest.type), value: set ? value : (rest.default ?? null), set };
  for (const k of ['default', 'min', 'max', 'step', 'unit', 'options', 'option_help', 'role', 'help', 'multiline', 'relative'] as const) if (rest[k] !== undefined) (f as Record<string, unknown>)[k] = rest[k];
  Object.assign(f, pxFields(p as never, set ? value : undefined));
  return f;
}

function clipFields(clip: Clip, plan: Plan, cat: Awaited<ReturnType<Studio['catalog']['get']>> | null) {
  const { spec } = findSpec(cat, clip.fx);
  const prefix = `clips.${clip.id}`;
  const animatable = new Set(keyframeable(spec).map((p) => p.key));
  const kf = tracksView(clip);
  const row = String(clip.track ?? '');
  const kind = kindOf(row);
  const rows = kind ? planRows(plan).filter((r) => r.kind === kind).map((r) => r.id) : [];
  const fields: Field[] = [
    { path: `${prefix}.start`, type: 'time', value: clip.start, help: 'edit-time seconds; keyframes stay where they are in time (like the inspector)' },
    { path: `${prefix}.end`, type: 'time', value: clip.end, help: 'edit-time seconds' },
    { path: `${prefix}.track`, type: 'row', value: row || null, options: [...rows, ...(kind && KINDS[kind].multi ? ['new'] : [])], help: 'the row (list_rows); "new" = a new row of its kind on top' },
    { path: `${prefix}.enabled`, type: 'bool', value: clip.enabled !== false && String(clip.enabled) !== '0', default: true, help: 'false keeps the clip but does not render it' },
    { path: `${prefix}.name`, type: 'text', value: clip._label ?? null, help: 'name shown on the timeline (UI only)' },
    { path: `${prefix}.fx`, type: 'effect', value: clip.fx, help: 'another effect swaps it in place (swap rules: content kept, style reset); describe_effect "swap_to" lists the targets' },
  ];
  for (const p of spec?.params ?? []) {
    const f = paramField(prefix, p as Record<string, unknown>, clip[p.key], clip[p.key] !== undefined);
    if (animatable.has(p.key)) {
      f.animatable = true;
      const keys = keysOf(clip, p.key);
      if (keys.length) f.keyframes = keys;
    }
    fields.push(f);
  }
  for (const g of ['opacity', 'fade_in', 'fade_out', 'sfx', 'sfx_gain']) {
    const f = paramField(prefix, GENERIC_PARAMS[g] as unknown as Record<string, unknown>, clip[g], clip[g] !== undefined);
    if (g === 'opacity') {
      f.animatable = true;
      const keys = keysOf(clip, 'opacity');
      if (keys.length) f.keyframes = keys;
    }
    fields.push(f);
  }
  const known = new Set([...(spec?.params ?? []).map((p) => p.key), ...Object.keys(GENERIC_PARAMS)]);
  const other = Object.keys(clip).filter((k) => !CLIP_KEYS.has(k) && !isUiKey(k) && !known.has(k));
  for (const k of other) fields.push({ path: `${prefix}.${k}`, type: 'unknown', value: clip[k], set: true, help: 'not a param of this effect (a custom or older param): kept as is; null removes it' });
  return {
    item: prefix,
    kind: 'clip',
    fx: clip.fx,
    effect: spec ? { name: spec.name, label: spec.label, purpose: spec.purpose ?? spec.desc, position: spec.position ?? null, presets: presetsOf(spec).map((p) => p.id) } : null,
    keyframes: kf.length ? kf : undefined,
    animatable: [...animatable, 'opacity'],
    fields,
    how: `set_params {set: {"${prefix}.<param>": value}}; keys: set_params {set: {"${prefix}.keyframes.<param>": [[t, value, ease], ...]}} (t from the clip start) or set_keyframe; a style: apply_preset`,
  };
}

function rowFields(plan: Plan, id: string) {
  const r = rowById(plan, id)!;
  const e = entriesOf(plan)[id] ?? {};
  const group = groupRows(plan, r.group);
  const prefix = `rows.${id}`;
  const fields: Field[] = [
    { path: `${prefix}.name`, type: 'text', value: r.name, help: 'shown in the row header ("" = the default name)' },
    { path: `${prefix}.hidden`, type: 'bool', value: e.hidden === true, default: false, help: 'not drawn, not rendered' },
    { path: `${prefix}.lock`, type: 'bool', value: e.lock === true, default: false, help: 'no edits in the editor, its clips keep their times on ripples' },
    { path: `${prefix}.mute`, type: 'bool', value: e.mute === true, default: false, help: 'not rendered (audio rows: silent)' },
    { path: `${prefix}.solo`, type: 'bool', value: e.solo === true, default: false, help: 'only soloed rows render' },
    { path: `${prefix}.order`, type: 'int', value: group.findIndex((x) => x.id === id), min: 0, max: group.length - 1, help: `position in its group, 0 = top (draws over the others): ${group.map((x) => x.id).join(', ')}` },
  ];
  if (r.kind === 'audio' || r.kind === 'video') fields.push({ path: `${prefix}.gain_db`, type: 'float', value: Number(e.gain_db ?? 0) || 0, min: -60, max: 24, default: 0, unit: 'dB', help: 'gain of the sound of the row' });
  return { item: prefix, kind: 'row', row: { id, kind: r.kind, group: r.group, original: r.base, clips: plan.effects.filter((c) => c.track === id).length }, fields, how: `set_params {set: {"${prefix}.hidden": true}}; remove_row deletes an added row` };
}

function settingsFields(plan: Plan) {
  const fields: Field[] = Object.entries(SETTINGS).map(([k, d]) => ({ path: `settings.${k}`, type: d.type, value: plan[k] ?? d.default ?? null, set: plan[k] !== undefined, default: d.default, ...(d.options ? { options: d.options } : {}), ...(d.min !== undefined ? { min: d.min, max: d.max } : {}), help: d.help }));
  fields.push({ path: 'settings.sound_pack', type: 'pack', value: plan.sound_pack ?? null, set_with: 'set_sound_pack', help: "the project's private sound pack whose sounds win over the bank (list_sound_packs)" });
  return { item: 'settings', kind: 'settings', fields, how: 'set_params {set: {"settings.grade": "cinematic", "settings.loudness": -12}}' };
}

function framingFields(plan: Plan) {
  const f = isObj(plan.framing) ? plan.framing : {};
  const fields: Field[] = (Object.keys(FRAMING) as (keyof typeof FRAMING)[]).map((k) => ({ path: `framing.${k}`, type: 'float', value: num(f[k]) ?? FRAMING[k].default, set: f[k] !== undefined, ...FRAMING[k] }));
  return { item: 'framing', kind: 'framing', fields, how: 'set_params {set: {"framing.zoom": 1.15, "framing.y": -0.05}}; {"framing": null} resets. Keep |x|, |y| <= (zoom - 1) / 2 or black shows at the edge.' };
}

function musicFields(plan: Plan) {
  const m = isObj(plan.music) ? plan.music : null;
  const fields: Field[] = [{ path: 'music.file', type: 'media', value: m?.file ?? null, help: 'a track from list_music or an audio file of the project (list_assets); music = null removes the music' }];
  for (const [k, r] of Object.entries(MUSIC_NUM)) fields.push({ path: `music.${k}`, type: 'float', value: m?.[k] ?? null, set: m?.[k] !== undefined, min: r.min, max: r.max, help: r.help });
  fields.push(
    { path: 'music.hits', type: 'times', value: m?.hits ?? null, help: 'edit-time seconds the music hits on (a beat lands there)' },
    { path: 'music.drops', type: 'ranges', value: m?.drops ?? null, help: '[[from, to], ...] edit-time stretches the music drops out' },
    { path: 'music.builds', type: 'ranges', value: m?.builds ?? null, help: '[[from, to], ...] stretches the music builds up to' },
    { path: 'music.stops', type: 'times', value: m?.stops ?? null, help: 'tape stops: t or [t, resume]' },
    { path: 'music.ending', type: 'enum', options: ['fade', 'cut'], value: m?.ending ?? 'fade', help: 'how the music ends' },
    { path: 'music.duck_mode', type: 'enum', options: ['speech', 'compressor'], value: m?.duck_mode ?? 'speech', help: 'what makes the music dip' },
    { path: 'music.build', type: 'bool', value: m?.build ?? false, help: 'a build into the first hit' },
    { path: 'music.riser', type: 'bool', value: m?.riser ?? false, help: 'a riser before the first hit' },
  );
  return { item: 'music', kind: 'music', present: !!m, fields, how: 'set_params {set: {"music.file": "<list_music file>", "music.under_voice": 12}}; {"music": null} removes it' };
}

function audioFields(plan: Plan) {
  const a = isObj(plan.audio) ? plan.audio : {};
  const fields: Field[] = [{ path: 'audio.voice_preset', type: 'enum', options: VOICE_PRESETS, value: a.voice_preset ?? 'broadcast', set: a.voice_preset !== undefined, help: 'the voice chain' }];
  for (const [k, r] of Object.entries(AUDIO_NUM)) fields.push({ path: `audio.${k}`, type: 'float', value: a[k] ?? null, set: a[k] !== undefined, min: r.min, max: r.max, help: r.help });
  fields.push(
    { path: 'audio.declick', type: 'bool', value: a.declick ?? false, help: 'remove mouth clicks' },
    { path: 'audio.room_tone', type: 'enum|number', options: ['auto', 'off'], min: -30, max: 12, value: a.room_tone ?? 'auto', help: 'room tone under the cuts: auto, off, or dB against the measured floor' },
    { path: 'audio.voice_fx', type: 'list', value: a.voice_fx ?? null, options: VOICE_FX, help: 'a voice look (a preset name) or [{preset, start?, end?, mix?, fade?, amount?, size?}]' },
    { path: 'audio.sounds', type: 'list', value: a.sounds ?? null, help: 'free sounds [{t, sound, gain_db?, align?}] or sound events [{t, event}]' },
  );
  return { item: 'audio', kind: 'voice processing', fields, how: 'set_params {set: {"audio.denoise": 0.6, "audio.voice_preset": "warm"}}' };
}

function bedFields(plan: Plan) {
  const t = isObj(plan.tracks) ? (plan.tracks as Record<string, Record<string, unknown>>) : {};
  const fields: Field[] = [];
  for (const b of BEDS) {
    fields.push({ path: `beds.${b}.mute`, type: 'bool', value: t[b]?.mute === true, default: false, help: `silence the ${b} bed` });
    fields.push({ path: `beds.${b}.gain_db`, type: 'float', value: Number(t[b]?.gain_db ?? 0) || 0, min: -60, max: 24, default: 0, unit: 'dB', help: `gain of the ${b} bed (the editor slider: -24 to +12)` });
  }
  return { item: 'beds', kind: 'audio beds', fields, how: 'set_params {set: {"beds.music.gain_db": -4}}' };
}

/** What describe_item answers: every editable value of one item with its type, range and current value. */
export async function describeItem(studio: Studio, id: string, item?: string | null) {
  const ref = await studio.projects.resolve(id);
  const plan = await studio.projects.readPlan(ref);
  const cat = await studio.catalog.get().catch(() => null);
  const want = (item ?? '').trim() || 'project';
  if (want === 'project') {
    const edl = await studio.projects.readEdl(ref);
    const { words } = await studio.projects.readWords(ref);
    return {
      item: 'project',
      items: [
        { item: 'settings', what: 'grade, automatic sound design, loudness, ceiling' },
        { item: 'framing', what: 'the whole base video scaled / moved', set: plan.framing !== undefined },
        { item: 'music', what: 'the music and its arrangement', set: plan.music !== undefined },
        { item: 'audio', what: 'voice processing and the mix' },
        { item: 'beds', what: 'mute / gain of the Voice, Music and SFX beds' },
        ...planRows(plan).map((r) => ({ item: `rows.${r.id}`, what: `${r.name} row (${plan.effects.filter((c) => c.track === r.id).length} clips)` })),
        ...plan.effects.map((c) => ({ item: `clips.${c.id}`, what: `${c.fx} ${c.start}-${c.end} s on ${c.track ?? 'its row'}${c._label ? ` "${c._label}"` : ''}` })),
        ...(edl?.segments?.length ? [{ item: 'pieces', what: `${edl.segments.length} footage pieces (pieces.<n>)` }] : []),
        ...(words.length ? [{ item: 'words', what: `${words.length} caption words (words.<i>)` }] : []),
        { item: 'export', what: 'export presets and options' },
      ],
      paths: PATH_HELP,
      how: 'describe_item {item} for the editable values of one item; set_params {set: {path: value}} changes any of them (one undo step)',
    };
  }
  if (want === 'export') {
    return {
      item: 'export',
      kind: 'export options',
      presets: await studio.exportPresets(),
      fields: [
        { path: 'export.preset', type: 'enum', help: 'a preset name above (export {preset})' },
        { path: 'export.options.width', type: 'int', min: 64, max: 7680, help: 'pixels' },
        { path: 'export.options.height', type: 'int', min: 64, max: 7680, help: 'pixels' },
        { path: 'export.options.fps', type: 'float', min: 1, max: 120 },
        { path: 'export.options.codec', type: 'enum', options: ['h264', 'hevc', 'prores', 'vp9', 'av1'] },
        { path: 'export.options.quality', type: 'number|string', help: 'CRF number or a bitrate like "12M"' },
        { path: 'export.options.reframe', type: 'enum', options: ['fit', 'fill-blur', 'face-crop'], help: 'how another aspect is filled' },
        { path: 'export.options.audio_codec', type: 'enum', options: ['aac', 'pcm', 'mp3', 'opus', 'none'] },
        { path: 'export.options.audio_bitrate', type: 'string', help: 'e.g. "192k"' },
        { path: 'export.options.loudness', type: 'float|null', min: -30, max: -5, help: 'LUFS; null keeps the plan loudness' },
      ],
      how: 'export {id, preset, options, version?} (a job); list_downloads gives the signed link of the file',
    };
  }
  const { parsed, problem } = parsePath(want.includes('.') || (AREAS as readonly string[]).includes(want) ? want : `clips.${want}`, plan, { item: true });
  if (!parsed) throw new HttpError(400, `${problem!.msg}${problem!.hint ? ` (${problem!.hint})` : ''}`);
  switch (parsed.area) {
    case 'clips': {
      const clip = plan.effects.find((c) => c.id === parsed.item);
      if (!clip) throw new HttpError(404, `clip ${parsed.item} not found${near(parsed.item!, plan.effects.map((c) => c.id))} (describe_item {item: "project"} lists the clips)`);
      return clipFields(clip, plan, cat);
    }
    case 'rows': {
      if (!parsed.item) return { item: 'rows', rows: planRows(plan).map((r) => r.id) };
      if (!rowById(plan, parsed.item)) throw new HttpError(404, `row ${parsed.item} not found${near(parsed.item, planRows(plan).map((r) => r.id))} (list_rows)`);
      return rowFields(plan, parsed.item);
    }
    case 'settings':
      return settingsFields(plan);
    case 'framing':
      return framingFields(plan);
    case 'music':
      return musicFields(plan);
    case 'audio':
      return audioFields(plan);
    case 'beds':
      return bedFields(plan);
    case 'pieces': {
      const edl = await studio.projects.readEdl(ref);
      if (!edl?.segments?.length) throw new HttpError(409, 'this project has no cut yet');
      const pieces = layoutEdl(edl, Number(edl.fps) || 30);
      const list = parsed.item === undefined ? pieces : pieces.filter((p) => String(p.index) === parsed.item);
      if (!list.length) throw new HttpError(404, `piece ${parsed.item} does not exist: 0 to ${pieces.length - 1} (list_pieces)`);
      return {
        item: parsed.item === undefined ? 'pieces' : `pieces.${parsed.item}`,
        kind: 'footage pieces',
        pieces: list.map((p) => {
          const s = edl.segments[p.index]!;
          return {
            index: p.index,
            start: p.outStart,
            end: p.outEnd,
            in: p.srcStart,
            out: p.srcEnd,
            ...(p.gapBefore ? { gap_before: p.gapBefore } : {}),
            fields: [
              ...(Object.keys(PIECE_FIELDS) as (keyof typeof PIECE_FIELDS)[]).map((k) => ({ path: `pieces.${p.index}.${k}`, type: k === 'mute_audio' ? 'bool' : 'float', value: s[k] ?? PIECE_FIELDS[k].default, ...PIECE_FIELDS[k] })),
              { path: `pieces.${p.index}.in`, type: 'time', value: p.srcStart, set_with: 'set_piece / trim_piece / roll_pieces', help: 'source seconds the piece starts at' },
              { path: `pieces.${p.index}.out`, type: 'time', value: p.srcEnd, set_with: 'set_piece / trim_piece / roll_pieces', help: 'source seconds the piece ends at' },
            ],
          };
        }),
        how: 'set_params {set: {"pieces.2.gain_db": 3}} (one cut revision, a re-cut follows); the timing of a piece: set_piece, trim_piece, roll_pieces, move_piece',
      };
    }
    case 'words': {
      const { words } = await studio.projects.readWords(ref);
      if (parsed.item === undefined) return { item: 'words', count: words.length, how: 'words.<i> (get_transcript / find_phrase give the index): set_params {set: {"words.12.w": "Reel"}}' };
      const i = Number(parsed.item);
      const w = words[i];
      if (!Number.isInteger(i) || !w) throw new HttpError(404, `word ${parsed.item} does not exist: 0 to ${words.length - 1}`);
      return { item: `words.${i}`, kind: 'word', fields: [{ path: `words.${i}.w`, type: 'text', value: w.w }, { path: `words.${i}.s`, type: 'time', value: w.s }, { path: `words.${i}.e`, type: 'time', value: w.e }], how: `set_params {set: {"words.${i}.w": "..."}}; {"words.${i}": null} removes it` };
    }
  }
  throw new HttpError(400, `unknown item ${want}`);
}

// ---------------------------------------------------------------------------------------------------------------
// set
// ---------------------------------------------------------------------------------------------------------------

export interface SetRequest {
  /** path -> value (null = back to the default / removed) */
  set: Record<string, unknown> | { path: string; value: unknown }[];
  /** edit_clips ops run in the same plan revision, after the paths */
  ops?: EditOp[];
  dry_run?: boolean;
  force?: boolean;
  snap?: boolean;
  summary?: string;
  base_rev?: number | null;
  /** the caller's media rule (a connected model stays inside its project) */
  media?: EditOptions['media'];
  /** checks a music file against the caller's media rule */
  inProject?: (obj: unknown) => Promise<void>;
}

const boolOf = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : v === 1 || v === '1' || v === 'true' ? true : v === 0 || v === '0' || v === 'false' ? false : undefined);

/** Change any number of values by path: plan paths as ONE revision, pieces as one cut revision, words as one words revision. */
export async function setParams(studio: Studio, id: string, req: SetRequest) {
  const ref = await studio.projects.resolve(id);
  const plan0 = await studio.projects.readPlan(ref);
  const entries: [string, unknown][] = Array.isArray(req.set) ? req.set.map((x) => [x?.path, x?.value] as [string, unknown]) : isObj(req.set) ? Object.entries(req.set) : [];
  if (!entries.length && !req.ops?.length) throw new HttpError(400, `give set: {path: value, ...} (or ops); ${PATH_HELP}`);
  if (entries.length > 1000) throw new HttpError(400, 'at most 1000 paths per call');
  const errors: Problem[] = [];
  const settings: Record<string, unknown> = {};
  let framing: { zoom?: number; x?: number; y?: number; reset?: boolean } | null = null;
  let music: Record<string, unknown> | null = null;
  let musicRemove = false;
  let audio: Record<string, unknown> | null = null;
  const beds: Record<string, { mute?: boolean; gain_db?: number }> = {};
  const rows: Record<string, Record<string, unknown>> = {};
  const clips = new Map<string, { fields: Record<string, unknown>; params: Record<string, unknown>; tracks: Record<string, unknown> }>();
  const pieces = new Map<number, Record<string, unknown>>();
  const words: WordChange[] = [];
  const wordIdx = new Map<number, WordChange>();
  const changed: string[] = [];

  for (const [rawPath, value] of entries) {
    const { parsed: p, problem } = parsePath(rawPath, plan0);
    if (!p) {
      errors.push(problem!);
      continue;
    }
    const at = p.raw;
    changed.push(at);
    switch (p.area) {
      case 'settings': {
        const k = p.key;
        if (!k || !(k in SETTINGS)) {
          errors.push({ path: at, msg: k === 'sound_pack' ? 'the sound pack is set with set_sound_pack (it checks the pack exists)' : `unknown setting "${k ?? ''}"${near(k ?? '', Object.keys(SETTINGS))}`, hint: `settings: ${Object.keys(SETTINGS).join(', ')}` });
          break;
        }
        if (value === null) settings[k] = null;
        else if (k === 'grade') {
          if (!GRADES.includes(String(value))) errors.push({ path: at, msg: `grade "${value}" is not one of ${GRADES.join(', ')}` });
          else settings[k] = String(value);
        } else if (k === 'sfx' || k === 'sfx_bank') {
          const b = boolOf(value);
          if (b === undefined) errors.push({ path: at, msg: `${k} must be true or false` });
          else settings[k] = b;
        } else if (k === 'loudness') {
          const n = num(value);
          if (typeof value === 'string' && LOUDNESS.includes(value)) settings[k] = value;
          else if (n !== undefined && n >= -30 && n <= -5) settings[k] = n;
          else errors.push({ path: at, msg: `loudness must be ${LOUDNESS.join(' | ')} or a LUFS number from -30 to -5 (got ${JSON.stringify(value)})` });
        } else if (k === 'ceiling') {
          const n = num(value);
          if (n === undefined || n < -6 || n > 0) errors.push({ path: at, msg: `ceiling = ${JSON.stringify(value)} is out of range: allowed -6 to 0 dBTP` });
          else settings[k] = n;
        }
        break;
      }
      case 'framing': {
        if (!p.key) {
          if (value === null) framing = { reset: true };
          else errors.push({ path: at, msg: 'framing alone takes null (reset); set framing.zoom / framing.x / framing.y' });
          break;
        }
        if (!(p.key in FRAMING)) {
          errors.push({ path: at, msg: `framing has zoom, x and y, not "${p.key}"${near(p.key, Object.keys(FRAMING))}` });
          break;
        }
        const k = p.key as keyof typeof FRAMING;
        framing = { ...((framing as { reset?: boolean } | null)?.reset ? {} : (framing ?? {})) };
        const n = value === null ? FRAMING[k].default : num(value);
        if (n === undefined || n < FRAMING[k].min || n > FRAMING[k].max) errors.push({ path: at, msg: `${at} = ${JSON.stringify(value)} is out of range: allowed ${FRAMING[k].min} to ${FRAMING[k].max} (${FRAMING[k].help})` });
        else framing[k] = n;
        break;
      }
      case 'music': {
        if (!p.key) {
          if (value === null) musicRemove = true;
          else errors.push({ path: at, msg: 'music alone takes null (removes the music); set music.<key>' });
          break;
        }
        music = { ...(music ?? {}), [p.key]: value };
        break;
      }
      case 'audio': {
        if (!p.key) {
          errors.push({ path: at, msg: 'name the setting: audio.<key> (describe_item {item: "audio"})' });
          break;
        }
        audio = { ...(audio ?? {}), [p.key]: value };
        break;
      }
      case 'beds': {
        if (!BEDS.includes(p.item!)) {
          errors.push({ path: at, msg: `"${p.item}" is not an audio bed${near(p.item!, BEDS)}`, hint: `beds: ${BEDS.join(', ')}; audio rows use rows.<id>.gain_db` });
          break;
        }
        const b = (beds[p.item!] ??= {});
        if (p.key === 'mute') {
          const v = value === null ? false : boolOf(value);
          if (v === undefined) errors.push({ path: at, msg: 'mute must be true or false' });
          else b.mute = v;
        } else if (p.key === 'gain_db') {
          const n = value === null ? 0 : num(value);
          if (n === undefined || n < -60 || n > 24) errors.push({ path: at, msg: `${at} = ${JSON.stringify(value)} is out of range: allowed -60 to 24 dB` });
          else b.gain_db = n;
        } else errors.push({ path: at, msg: `a bed takes mute and gain_db, not "${p.key}"` });
        break;
      }
      case 'rows': {
        if (!rowById(plan0, p.item!)) {
          errors.push({ path: at, msg: `row ${p.item} not found${near(p.item!, planRows(plan0).map((r) => r.id))}`, hint: 'list_rows; add_row adds one' });
          break;
        }
        if (!(ROW_FIELDS as readonly string[]).includes(p.key!)) {
          errors.push({ path: at, msg: `a row has ${ROW_FIELDS.join(', ')}, not "${p.key}"${near(p.key!, ROW_FIELDS)}` });
          break;
        }
        const r = (rows[p.item!] ??= {});
        if (p.key === 'name') r.name = value === null ? '' : value;
        else if (p.key === 'order') r.to = value;
        else if (p.key === 'gain_db') r.gain_db = value === null ? 0 : value;
        else {
          const b = value === null ? false : boolOf(value);
          if (b === undefined) errors.push({ path: at, msg: `${p.key} must be true or false` });
          else r[p.key!] = b;
        }
        break;
      }
      case 'clips': {
        const clip = plan0.effects.find((c) => c.id === p.item);
        if (!clip) {
          errors.push({ path: at, msg: `clip ${p.item} not found${near(p.item!, plan0.effects.map((c) => c.id))}`, hint: 'describe_item {item: "project"} lists the clips' });
          break;
        }
        const e = clips.get(clip.id) ?? { fields: {}, params: {}, tracks: {} };
        clips.set(clip.id, e);
        const k = p.key!;
        if (k === 'keyframes') {
          if (p.sub) e.tracks[p.sub] = value;
          else if (value === null) e.params.keyframes = null;
          else if (isObj(value)) Object.assign(e.tracks, value);
          else errors.push({ path: at, msg: 'keyframes is {param: [[t, value, ease], ...]} (or null removes every key); one track: clips.<id>.keyframes.<param>' });
        } else if (k === 'name' || k === '_label') e.fields._label = value === '' ? null : value;
        else if (CLIP_FIELDS.includes(k)) {
          if ((k === 'start' || k === 'end') && num(value) === undefined) errors.push({ path: at, msg: `${k} must be a number of edit-time seconds` });
          else if (k === 'enabled') {
            const b = value === null ? true : boolOf(value);
            if (b === undefined) errors.push({ path: at, msg: 'enabled must be true or false' });
            else e.fields.enabled = b;
          } else e.fields[k] = k === 'start' || k === 'end' ? num(value) : value;
        } else if (k === 'id') errors.push({ path: at, msg: 'a clip id cannot change' });
        else e.params[k] = value;
        break;
      }
      case 'pieces': {
        const i = Number(p.item);
        if (!Number.isInteger(i) || i < 0) {
          errors.push({ path: at, msg: `pieces.<n>: n is a piece index (list_pieces), got "${p.item}"` });
          break;
        }
        if (!(p.key! in PIECE_FIELDS)) {
          errors.push({
            path: at,
            msg: ['in', 'out', 'start', 'end'].includes(p.key!) ? `the timing of a piece changes with set_piece / trim_piece / roll_pieces (they ripple the clips and words)` : `a piece takes ${Object.keys(PIECE_FIELDS).join(', ')}, not "${p.key}"${near(p.key!, Object.keys(PIECE_FIELDS))}`,
          });
          break;
        }
        const k = p.key as keyof typeof PIECE_FIELDS;
        const patch = pieces.get(i) ?? {};
        pieces.set(i, patch);
        if (k === 'mute_audio') {
          const b = value === null ? false : boolOf(value);
          if (b === undefined) errors.push({ path: at, msg: 'mute_audio must be true or false' });
          else patch[k] = b;
        } else {
          const r = PIECE_FIELDS[k];
          const n = value === null ? 0 : num(value);
          if (n === undefined || n < r.min || n > r.max) errors.push({ path: at, msg: `${at} = ${JSON.stringify(value)} is out of range: allowed ${r.min} to ${r.max} (${r.help})` });
          else patch[k] = n;
        }
        break;
      }
      case 'words': {
        const i = Number(p.item);
        if (!Number.isInteger(i) || i < 0) {
          errors.push({ path: at, msg: `words.<i>: i is a word index (get_transcript), got "${p.item}"` });
          break;
        }
        const c = wordIdx.get(i) ?? { index: i };
        if (!wordIdx.has(i)) {
          wordIdx.set(i, c);
          words.push(c);
        }
        if (!p.key) {
          if (value === null) c.remove = true;
          else errors.push({ path: at, msg: `words.${i} alone takes null (removes the word); set words.${i}.w / .s / .e` });
        } else if (p.key === 'w') c.w = String(value ?? '');
        else if (p.key === 's' || p.key === 'e') {
          const n = num(value);
          if (n === undefined) errors.push({ path: at, msg: `${p.key} must be edit-time seconds` });
          else c[p.key] = n;
        } else errors.push({ path: at, msg: `a word has w, s and e, not "${p.key}"` });
        break;
      }
    }
  }

  // values checked by the dedicated validators
  let musicPatch: Record<string, unknown> | null = null;
  if (music) {
    const m = checkMusicPatch(music);
    errors.push(...m.errors.map((e) => ({ ...e, path: `music.${e.path}` })));
    musicPatch = m.patch;
    if (!isObj(plan0.music) && !musicPatch.file && !m.errors.length) errors.push({ path: 'music.file', msg: 'this project has no music yet: set music.file first (list_music, or an audio file of the project)' });
  }
  if (musicRemove && music) errors.push({ path: 'music', msg: 'music = null removes the music: do not set music.<key> in the same call' });
  let audioPatch: Record<string, unknown> | null = null;
  if (audio) {
    const a = checkAudioPatch(audio);
    errors.push(...a.errors.map((e) => ({ ...e, path: `audio.${e.path}` })));
    audioPatch = a.patch;
  }
  if (errors.length) throw fail(errors);
  if (musicPatch?.file && req.inProject) await req.inProject({ music: { file: musicPatch.file } });

  const planWork = Object.keys(settings).length || framing || musicPatch || musicRemove || audioPatch || Object.keys(beds).length || Object.keys(rows).length || clips.size || req.ops?.length;
  const ctx = planWork ? await checkContext(studio, ref) : null;

  /** apply the plan paths to a plan; returns the plan and the problems of the clip / row checks */
  const build = (base: Plan) => {
    const plan: Plan = { ...base, effects: base.effects.map((c) => ({ ...c })) };
    for (const [k, v] of Object.entries(settings)) {
      if (v === null) delete plan[k];
      else plan[k] = v;
    }
    if (framing) {
      const cur = isObj(plan.framing) ? plan.framing : {};
      const z = framing.reset ? 1 : (framing.zoom ?? num(cur.zoom) ?? 1);
      const x = framing.reset ? 0 : (framing.x ?? num(cur.x) ?? 0);
      const y = framing.reset ? 0 : (framing.y ?? num(cur.y) ?? 0);
      if (Math.abs(z - 1) < 1e-6 && Math.abs(x) < 1e-6 && Math.abs(y) < 1e-6) delete plan.framing;
      else plan.framing = { zoom: r4(z), x: r4(x), y: r4(y) };
    }
    if (musicRemove) delete plan.music;
    if (musicPatch) {
      const m: Record<string, unknown> = isObj(plan.music) ? { ...plan.music } : {};
      for (const [k, v] of Object.entries(musicPatch)) {
        if (v === null) delete m[k];
        else m[k] = v;
      }
      plan.music = m as Plan['music'];
    }
    if (audioPatch) {
      const a: Record<string, unknown> = isObj(plan.audio) ? { ...plan.audio } : {};
      for (const [k, v] of Object.entries(audioPatch)) {
        if (v === null) delete a[k];
        else a[k] = v;
      }
      if (Object.keys(a).length) plan.audio = a;
      else delete plan.audio;
    }
    const ops: EditOp[] = [];
    for (const [bed, b] of Object.entries(beds)) {
      // beds are lane switches of plan.tracks (setRowFlags drops false / 0)
      const all = { ...(isObj(plan.tracks) ? (plan.tracks as Record<string, Record<string, unknown>>) : {}) };
      const cur = { ...(all[bed] ?? {}), ...b } as Record<string, unknown>;
      for (const k of ['mute', 'gain_db']) if (cur[k] === false || cur[k] === undefined || (k === 'gain_db' && !cur[k])) delete cur[k];
      if (Object.keys(cur).length) all[bed] = cur;
      else delete all[bed];
      if (Object.keys(all).length) plan.tracks = all as Plan['tracks'];
      else delete plan.tracks;
    }
    for (const [row, r] of Object.entries(rows)) ops.push({ op: 'update_row', row, ...(r as object) } as EditOp);
    for (const [cid, e] of clips) {
      const cur = plan.effects.find((c) => c.id === cid)!;
      const op: Record<string, unknown> = { op: 'update', clipId: cid };
      const params: Record<string, unknown> = { ...e.params };
      // a new start keeps the keys where they are in time (the inspector's trim): rebase them first
      const start = num(e.fields.start);
      let keyed: Clip = cur;
      if (start !== undefined && Math.abs(start - Number(cur.start)) > 1e-9 && cur.keyframes) {
        keyed = rebaseKeys({ ...cur, start }, start - Number(cur.start));
        params.keyframes = keyed.keyframes ?? null;
      }
      if (Object.keys(e.tracks).length) {
        const kf: Record<string, unknown> = { ...(isObj(params.keyframes) ? params.keyframes : isObj(keyed.keyframes) ? keyed.keyframes : {}) };
        for (const [prop, track] of Object.entries(e.tracks)) {
          if (track === null || (Array.isArray(track) && !track.length)) delete kf[prop];
          else kf[prop] = Array.isArray(track) ? track.map((k) => (isObj(k) ? [k.t, k.value, ...(k.ease ? [k.ease] : [])] : k)) : track;
        }
        params.keyframes = Object.keys(kf).length ? kf : null;
      }
      for (const f of ['start', 'end', 'track', 'enabled', '_label', 'fx']) if (e.fields[f] !== undefined) op[f] = e.fields[f];
      if (Object.keys(params).length) op.params = params;
      ops.push(op as EditOp);
    }
    ops.push(...(req.ops ?? []));
    const r = ops.length ? runOps(plan, ops, ctx!, { force: req.force, snap: req.snap }) : { plan, results: [], errors: [], warnings: [], touched: [] as string[] };
    if (req.media && ops.length) for (const p of req.media(r.plan, r.touched)) r.errors.push({ op: -1, ...p });
    return r;
  };

  const out: Record<string, unknown> = { ok: true, changed };
  if (planWork) {
    const summary = req.summary || `Set ${changed.length ? changed.slice(0, 6).join(', ') + (changed.length > 6 ? ` and ${changed.length - 6} more` : '') : `${req.ops?.length} ops`}`.slice(0, 300);
    if (req.dry_run) {
      const r = build(plan0);
      out.plan = { dry_run: true, ok: !r.errors.length, results: r.results, errors: r.errors, warnings: r.warnings };
      if (r.errors.length) out.ok = false;
    } else {
      let res: ReturnType<typeof build> | null = null;
      const saved = await studio.projects.updatePlan(
        ref,
        (plan) => {
          res = build(plan);
          if (res.errors.length) {
            const errs = res.errors.map((p) => ({ ...p, path: p.clipId && !p.path.startsWith('clips.') ? `clips.${p.clipId}.${p.path.replace(/^params\./, '')}` : p.path }));
            throw fail(errs);
          }
          return res.plan;
        },
        summary,
        req.base_rev,
      );
      const r = res as unknown as ReturnType<typeof build>;
      out.plan = { rev: saved.rev, results: r.results, warnings: [...r.warnings, ...saved.warnings] };
      out.values = readBack(saved.plan, changed.filter((p) => !p.startsWith('pieces.') && !p.startsWith('words.')));
      // voice processing asked for on a project that kept its original sound: re-cut with the voice chain
      if (audioPatch && Object.values(audioPatch).some((v) => v !== null)) {
        const edl = await studio.projects.readEdl(ref);
        if (edl && edl.audio === 'none') await studio.setEdl(id, { ...edl, audio: 'voice' }, undefined, { summary: 'voice processing on' });
      }
    }
  }
  if (pieces.size) {
    const edl = await studio.projects.readEdl(ref);
    if (!edl?.segments?.length) throw new HttpError(409, 'this project has no cut yet: pieces cannot be set');
    const bad = [...pieces.keys()].filter((i) => i >= edl.segments.length);
    if (bad.length) throw fail(bad.map((i) => ({ path: `pieces.${i}`, msg: `piece ${i} does not exist: valid indexes are 0 to ${edl.segments.length - 1} (list_pieces)` })));
    if (req.dry_run) out.cut = { dry_run: true, pieces: [...pieces.keys()] };
    else {
      const segments = edl.segments.map((s, i) => (pieces.has(i) ? { ...s, ...pieces.get(i) } : s));
      const r = await studio.setEdl(id, { ...edl, segments } as Edl, undefined, { summary: `Voice of piece${pieces.size === 1 ? '' : 's'} ${[...pieces.keys()].join(', ')}`, source: 'ai' });
      out.cut = { job: { jobId: r.job.id, state: r.job.state }, pieces: [...pieces.keys()].map((i) => ({ index: i, ...Object.fromEntries((Object.keys(PIECE_FIELDS) as (keyof typeof PIECE_FIELDS)[]).map((k) => [k, r.edl.segments[i]?.[k] ?? PIECE_FIELDS[k].default])) })) };
    }
  }
  if (words.length) {
    if (req.dry_run) out.words = { dry_run: true, changes: words.length };
    else out.words = await editWords(studio, id, words);
  }
  return out;
}

/** The value of each changed plan path after the save (what the editor now shows). */
function readBack(plan: Plan, paths: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const raw of paths) {
    const { parsed: p } = parsePath(raw, plan);
    if (!p) continue;
    let v: unknown;
    switch (p.area) {
      case 'clips': {
        const c = plan.effects.find((x) => x.id === p.item);
        if (!c) v = null;
        else if (p.key === 'keyframes') v = p.sub ? keysOf(c, p.sub) : (c.keyframes ?? null);
        else if (p.key === 'name') v = c._label ?? null;
        else v = c[p.key!] ?? null;
        break;
      }
      case 'rows': {
        const e = entriesOf(plan)[p.item!] ?? {};
        if (p.key === 'name') v = rowById(plan, p.item!)?.name ?? null;
        else if (p.key === 'order') {
          const r = rowById(plan, p.item!);
          v = r ? groupRows(plan, r.group).findIndex((x) => x.id === r.id) : null;
        } else v = e[p.key!] ?? (p.key === 'gain_db' ? 0 : false);
        break;
      }
      case 'beds': {
        const t = isObj(plan.tracks) ? (plan.tracks as Record<string, Record<string, unknown>>) : {};
        v = t[p.item!]?.[p.key!] ?? (p.key === 'gain_db' ? 0 : false);
        break;
      }
      case 'settings':
        v = plan[p.key!] ?? null;
        break;
      default: {
        const obj = plan[p.area];
        v = p.key ? (isObj(obj) ? (obj[p.key] ?? null) : null) : (obj ?? null);
      }
    }
    out[raw] = v;
  }
  return out;
}

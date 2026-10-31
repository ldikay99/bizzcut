import { derivedClipId, newClipId } from '../util/ids.js';
import { pathMap } from '../util/pathmap.js';
import type { Catalog, Clip, EffectSpec, Plan } from '../types.js';
import { BEDS, defaultRow, isKind, kindOf, normalizeTracks, resolveTrack } from './rows.js';

export interface Issue {
  path: string;
  msg: string;
}

/** "invalid plan" with what is wrong (the first few problems), for an error a person or a model can act on. */
export function invalidPlanMessage(errors: Issue[]): string {
  if (!errors.length) return 'invalid plan';
  const shown = errors.slice(0, 4).map((e) => `${e.path}: ${e.msg}`).join('; ');
  return `invalid plan: ${shown}${errors.length > 4 ? ` (+${errors.length - 4} more)` : ''}`;
}

export interface PlanCheck {
  ok: boolean;
  plan: Plan | null;
  errors: Issue[];
  warnings: Issue[];
  /** ids that were assigned during normalisation */
  assigned: string[];
}

export const GRADES = ['creator', 'cinematic', 'natural', 'none'];
export const LOUDNESS = ['loud', 'social', 'reference'];
export const PLAN_VERSION = 2;
/** Keys of a clip that are not effect params (plus every key starting with `_`, which is UI-only). */
export const CLIP_KEYS = new Set(['id', 'fx', 'start', 'end', 'track', 'enabled']);
export const isUiKey = (k: string) => k.startsWith('_');

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return undefined;
}

function bool(v: unknown): boolean | undefined {
  if (typeof v === 'boolean') return v;
  if (v === 'true' || v === '1' || v === 1) return true;
  if (v === 'false' || v === '0' || v === 0) return false;
  return undefined;
}

/** Round to the millisecond: edit times are seconds, and float noise from UIs should not churn the history. */
export const roundTime = (t: number) => Math.round(t * 1000) / 1000;

export function catalogIndex(catalog?: Catalog | null): Map<string, EffectSpec> {
  const m = new Map<string, EffectSpec>();
  for (const e of catalog?.effects ?? []) m.set(e.name, e);
  return m;
}

export interface NormalizeOptions {
  catalog?: Catalog | null;
  /**
   * 'random' assigns fresh random ids to clips without one (saves);
   * 'derived' assigns deterministic ids (read-only views, so repeated reads agree).
   */
  ids?: 'random' | 'derived';
}

/**
 * Validate a plan and return its normalised form: ids on every clip, numeric times, `version`, a default
 * `track` from the catalog. Unknown top-level keys and unknown clip params are kept untouched.
 */
export function checkPlan(input: unknown, opts: NormalizeOptions = {}): PlanCheck {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const assigned: string[] = [];
  const fail = (): PlanCheck => ({ ok: false, plan: null, errors, warnings, assigned });
  // paths written on another machine (REEL_PATH_MAP: a Windows plan read in a container) in this machine's form
  input = pathMap().toLocal(input);

  // a bare array is accepted as the effect list (the engine accepts it too)
  const src: Record<string, unknown> | null = Array.isArray(input) ? { effects: input } : isObj(input) ? input : null;
  if (!src) {
    errors.push({ path: '', msg: 'plan must be a JSON object with an "effects" array' });
    return fail();
  }
  const plan: Plan = { ...(src as Record<string, unknown>), effects: [] } as Plan;
  if (plan.version === undefined) plan.version = PLAN_VERSION;
  else if (num(plan.version) === undefined) errors.push({ path: 'version', msg: 'version must be a number' });

  if (src.grade !== undefined && src.grade !== null) {
    if (typeof src.grade !== 'string') errors.push({ path: 'grade', msg: 'grade must be a string' });
    else if (!GRADES.includes(src.grade)) warnings.push({ path: 'grade', msg: `grade "${src.grade}" is not one of ${GRADES.join(', ')}` });
  }
  if (src.sfx !== undefined) {
    const b = bool(src.sfx);
    if (b === undefined) errors.push({ path: 'sfx', msg: 'sfx must be true or false' });
    else plan.sfx = b;
  }
  if (src.loudness !== undefined && src.loudness !== null) {
    const l = src.loudness;
    if (typeof l === 'string' && LOUDNESS.includes(l)) plan.loudness = l;
    else if (num(l) !== undefined && num(l)! < 0) plan.loudness = num(l)!;
    else errors.push({ path: 'loudness', msg: `loudness must be ${LOUDNESS.join(' | ')} or a negative LUFS number` });
  }
  if (src.ceiling !== undefined && src.ceiling !== null) {
    const c = num(src.ceiling);
    if (c === undefined || c > 0) errors.push({ path: 'ceiling', msg: 'ceiling must be a number of dBTP <= 0' });
    else plan.ceiling = c;
  }
  if (src.music === null) delete plan.music;
  else if (src.music !== undefined) {
    const m = src.music;
    if (typeof m === 'string') {
      if (!m) delete plan.music;
    } else if (isObj(m)) {
      if (typeof m.file !== 'string' || !m.file) errors.push({ path: 'music.file', msg: 'music.file must be a path to an audio file' });
      for (const k of ['under_voice', 'duck', 'carve'] as const) {
        if (m[k] !== undefined && num(m[k]) === undefined) errors.push({ path: `music.${k}`, msg: `music.${k} must be a number (dB)` });
      }
    } else errors.push({ path: 'music', msg: 'music must be an object {file, under_voice, duck, carve}, a path, or null' });
  }
  if (src.audio !== undefined && src.audio !== null && !isObj(src.audio)) errors.push({ path: 'audio', msg: 'audio must be an object' });
  // the private sound pack the engine uses for this plan: a name of a pack of this project (never a path)
  if (src.sound_pack === null || src.sound_pack === '') delete plan.sound_pack;
  else if (src.sound_pack !== undefined && (typeof src.sound_pack !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,39}$/.test(src.sound_pack))) {
    errors.push({ path: 'sound_pack', msg: 'sound_pack must be the name of a sound pack of this project (list_sound_packs) or null' });
  }
  // framing: the base video scaled about the frame centre by zoom, then moved by x / y fractions of the frame
  if (src.framing === null) delete plan.framing;
  else if (src.framing !== undefined) {
    const f = src.framing;
    if (!isObj(f)) errors.push({ path: 'framing', msg: 'framing must be an object {zoom, x, y} or null' });
    else {
      const z = f.zoom === undefined ? 1 : num(f.zoom);
      if (z === undefined || z < 0.1 || z > 8) errors.push({ path: 'framing.zoom', msg: 'framing.zoom must be a number from 0.1 to 8' });
      for (const k of ['x', 'y'] as const) {
        if (f[k] !== undefined && num(f[k]) === undefined) errors.push({ path: `framing.${k}`, msg: `framing.${k} must be a number (fraction of the frame)` });
      }
    }
  }

  // rows and lane switches (CONTRACT "Rows"): a map {row id: entry}; a list [{id, ...}] is read as the map
  if (src.tracks === null) delete plan.tracks;
  else if (src.tracks !== undefined) {
    if (typeof src.tracks !== 'object') errors.push({ path: 'tracks', msg: 'tracks must be an object {"<row id>": {kind, name, order, hidden, lock, mute, solo}} or a list of rows' });
    else {
      const rawList = Array.isArray(src.tracks) ? (src.tracks as unknown[]) : Object.entries(src.tracks as Record<string, unknown>).map(([id, e]) => (isObj(e) ? { ...e, id } : e));
      const t = normalizeTracks(src.tracks) ?? {};
      for (const r of rawList) {
        const id = isObj(r) ? r.id : undefined;
        const path = `tracks.${typeof id === 'string' ? id : '?'}`;
        if (!isObj(r) || typeof id !== 'string' || !id) {
          errors.push({ path, msg: 'every row needs an id and must be an object' });
          continue;
        }
        if (!kindOf(id) && !BEDS.includes(id)) warnings.push({ path, msg: `unknown row "${id}": rows are camera, overlay, text, captions, transitions, grade, audio or <kind>-<n> (overlay-2, video-2, audio-2); voice, music, sfx are the audio beds` });
        if (r.kind !== undefined && r.kind !== kindOf(id)) warnings.push({ path: `${path}.kind`, msg: `kind "${String(r.kind)}" does not match the row id (the id decides: ${kindOf(id) ?? 'not a row'}); dropped` });
        if (r.name !== undefined && typeof r.name !== 'string') errors.push({ path: `${path}.name`, msg: 'name must be a string' });
        if (r.order !== undefined && num(r.order) === undefined) errors.push({ path: `${path}.order`, msg: 'order must be a number (higher = shown higher, draws on top)' });
      }
      plan.tracks = t;
    }
  }
  const rowsPlan = { effects: [], ...(plan.tracks ? { tracks: plan.tracks } : {}) } as Plan;

  const effects = src.effects;
  if (effects === undefined) {
    // a settings-only plan is valid: no clips yet
  } else if (!Array.isArray(effects)) {
    errors.push({ path: 'effects', msg: 'effects must be an array of clips' });
    return fail();
  }

  const specs = catalogIndex(opts.catalog);
  const taken = new Set<string>();
  const occurrences = new Map<string, number>();
  const pending: Clip[] = [];
  (effects ?? []).forEach((raw: unknown, i: number) => {
    const p = `effects[${i}]`;
    if (!isObj(raw)) {
      errors.push({ path: p, msg: 'clip must be an object' });
      return;
    }
    const clip = { ...raw } as Clip;
    if (typeof raw.fx !== 'string' || !raw.fx.trim()) {
      errors.push({ path: `${p}.fx`, msg: 'fx (effect name) is required' });
      return;
    }
    clip.fx = raw.fx.trim();
    const start = num(raw.start);
    const end = num(raw.end);
    if (start === undefined) errors.push({ path: `${p}.start`, msg: 'start must be a number (seconds, edit time)' });
    if (end === undefined) errors.push({ path: `${p}.end`, msg: 'end must be a number (seconds, edit time)' });
    if (start !== undefined && end !== undefined) {
      if (start < 0) errors.push({ path: `${p}.start`, msg: 'start must be >= 0' });
      if (end <= start) errors.push({ path: `${p}.end`, msg: `end (${end}) must be greater than start (${start})` });
      clip.start = roundTime(start);
      clip.end = roundTime(end);
    }
    // enabled is kept exactly as written (true/false or "1"/"0"); it only has to be one of those
    if (raw.enabled !== undefined && bool(raw.enabled) === undefined) errors.push({ path: `${p}.enabled`, msg: 'enabled must be true/false or "1"/"0"' });
    if (raw._label !== undefined && raw._label !== null && typeof raw._label !== 'string') {
      errors.push({ path: `${p}._label`, msg: '_label must be a string' });
    }
    const spec = specs.get(clip.fx);
    if (raw.track === undefined || raw.track === null || raw.track === '') {
      const kind = spec?.track ?? guessTrack(clip.fx);
      clip.track = isKind(kind) ? defaultRow(rowsPlan, kind) : kind;
    } else if (typeof raw.track !== 'string') {
      errors.push({ path: `${p}.track`, msg: 'track must be a string' });
    } else {
      const row = resolveTrack(rowsPlan, raw.track);
      if (row) clip.track = row;
      else warnings.push({ path: `${p}.track`, msg: `unknown row "${raw.track}" (rows: camera, overlay, text, captions, transitions, grade, audio, or an added one like overlay-2, video-2)` });
    }
    if (specs.size && !spec) warnings.push({ path: `${p}.fx`, msg: `effect "${clip.fx}" is not in the catalog` });
    for (const [k, v] of Object.entries(raw)) {
      if (CLIP_KEYS.has(k) || isUiKey(k)) continue;
      // params are strings or numbers; booleans are written "1"/"0"
      if (typeof v === 'boolean') clip[k] = v ? '1' : '0';
      // keyframes is the one object-valued key every clip may carry (CONTRACT "Clip animation")
      else if (v !== null && typeof v === 'object' && k !== 'keyframes') warnings.push({ path: `${p}.${k}`, msg: 'effect params are normally strings or numbers' });
    }
    if (raw.id !== undefined) {
      if (typeof raw.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(raw.id)) {
        errors.push({ path: `${p}.id`, msg: 'id must be a short url-safe string' });
      } else if (taken.has(raw.id)) {
        warnings.push({ path: `${p}.id`, msg: `duplicate id "${raw.id}" replaced` });
        delete (clip as Partial<Clip>).id;
      } else {
        taken.add(raw.id);
      }
    } else {
      delete (clip as Partial<Clip>).id;
    }
    pending.push(clip);
  });

  for (const clip of pending) {
    if (clip.id) continue;
    let id: string;
    if (opts.ids === 'derived') {
      const key = `${clip.fx}|${clip.start}|${clip.end}`;
      let n = occurrences.get(key) ?? 0;
      do id = derivedClipId(clip.fx, clip.start, clip.end, n++);
      while (taken.has(id));
      occurrences.set(key, n);
    } else {
      id = newClipId(taken);
    }
    taken.add(id);
    clip.id = id;
    assigned.push(id);
  }
  // keep `id` first in every clip: nicer for humans and the AI reading plan.json
  plan.effects = pending.map(({ id, ...rest }) => ({ id, ...rest }) as Clip);

  if (errors.length) return fail();
  return { ok: true, plan, errors, warnings, assigned };
}

const CAMERA = new Set(['lean-in', 'slow-push', 'locked-on', 'over-the-shoulder-zoom', 'rabbit-hole', 'reel-frame', 'pause-point']);
const TRANSITIONS = new Set(['whip', 'zoom-blur', 'flash', 'swipe', 'match-cut', 'uninstall']);
const TEXT = new Set(['kinetic', 'split-headline', 'headline-box', 'backdrop-word', 'led-sign', 'pastel-word', 'red-collage', 'reject-stamp', 'countdown-flip']);
const GRADE_FX = new Set(['moody']);

/** Default UI lane for an effect the catalog does not describe. */
export function guessTrack(fx: string): string {
  if (fx === 'captions') return 'captions';
  if (CAMERA.has(fx)) return 'camera';
  if (TRANSITIONS.has(fx)) return 'transitions';
  if (TEXT.has(fx)) return 'text';
  if (GRADE_FX.has(fx)) return 'grade';
  return 'overlay';
}

export const isEnabled = (c: Clip) => bool(c.enabled) !== false;

/**
 * The plan the engine renders: the saved plan with disabled clips dropped. Everything else (ids, lanes,
 * `_` UI keys, plan order) is passed through; the engine strips `_` keys and orders the lanes itself.
 */
export function renderPlan(plan: Plan): Plan {
  return { ...plan, effects: plan.effects.filter(isEnabled) };
}

/** One-line description of what changed between two plans (history summaries). */
export function diffSummary(prev: Plan | null | undefined, next: Plan): string {
  if (!prev) return `${next.effects.length} clips`;
  const before = new Map(prev.effects.map((c) => [c.id, c]));
  const after = new Map(next.effects.map((c) => [c.id, c]));
  const added = next.effects.filter((c) => !before.has(c.id));
  const removed = prev.effects.filter((c) => !after.has(c.id));
  let moved = 0;
  let changed = 0;
  for (const c of next.effects) {
    const o = before.get(c.id);
    if (!o) continue;
    if (o.start !== c.start || o.end !== c.end) moved++;
    const strip = (x: Clip) => JSON.stringify({ ...x, start: 0, end: 0 });
    if (strip(o) !== strip(c)) changed++;
  }
  const settings = Object.keys({ ...prev, ...next }).filter(
    (k) => k !== 'effects' && JSON.stringify(prev[k]) !== JSON.stringify(next[k]),
  );
  const parts: string[] = [];
  if (added.length) parts.push(`+${added.length} ${added.length === 1 ? added[0]!.fx : 'clips'}`);
  if (removed.length) parts.push(`-${removed.length} ${removed.length === 1 ? removed[0]!.fx : 'clips'}`);
  if (moved) parts.push(`moved ${moved}`);
  if (changed) parts.push(`edited ${changed}`);
  if (settings.length) parts.push(`settings: ${settings.join(', ')}`);
  return parts.join(', ') || 'no changes';
}

/** Stable text form for change detection (key order of clips preserved, whitespace ignored). */
export function planKey(plan: Plan): string {
  return JSON.stringify(plan);
}

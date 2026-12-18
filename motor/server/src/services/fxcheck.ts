// Effect-aware checks for editing clients (MCP, REST /edits, the reel CLI): a clip is compared with its catalog spec and
// every problem comes back as a sentence that says how to fix it (did you mean, the allowed range, the nearest cut...).
// Also the catalog search by intent, style presets and effect swaps (same rules as the editor, web/src/model/presets.ts).
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import type { Catalog, Clip, EffectSpec, ParamSpec, Plan } from '../types.js';
import { isInside } from '../util/fsx.js';
import { CLIP_KEYS, isEnabled, isUiKey, roundTime } from './plan.js';
import { defaultRow, isKind, kindOf, planRows, resolveTrack, rowForKind, rowOrder } from './rows.js';
import { checkTrack, keyframeable } from './keyframes.js';
import { checkFontValue } from './fonts.js';
import { checkEmojiName } from './emoji.js';

export interface Problem {
  /** where: "params.amount", "start", "fx", ... */
  path: string;
  msg: string;
  /** what to do about it */
  hint?: string;
}

export interface CheckContext {
  catalog: Catalog | null;
  /** length of the edited video (s), when known */
  duration: number | null;
  /** edit-time cut points */
  cuts: number[];
  /** the plan the clip is (or will be) part of, for overlap checks */
  plan?: Plan;
  /** project folder: relative media paths are looked up in its assets/ */
  dir?: string;
  /** the project's source video (a media clip may show it: the main camera in a corner over another recording) */
  source?: string | null;
}

export interface CheckOptions {
  /** keep unknown params, off-cut transitions and other lanes (they become warnings) */
  force?: boolean;
  /** move a transition onto the nearest cut */
  snap?: boolean;
}

export interface ClipCheck {
  errors: Problem[];
  warnings: Problem[];
  /** the clip with values normalised (booleans "1"/"0", numbers from numeric strings, relative assets made absolute, snapped transitions) */
  clip: Clip;
}

/** Keys every clip may carry whatever its effect (docs/CONTRACT.md "Clip animation", sound design). */
export const GENERIC_PARAMS: Record<string, ParamSpec> = {
  opacity: { key: 'opacity', type: 'float', min: 0, max: 1, default: 1, help: 'mix of the effect over the frame (0-1)' },
  fade_in: { key: 'fade_in', type: 'float', min: 0, max: 30, default: 0, help: 'opacity ramp at the start (s)' },
  fade_out: { key: 'fade_out', type: 'float', min: 0, max: 30, default: 0, help: 'opacity ramp at the end (s)' },
  keyframes: { key: 'keyframes', type: 'keyframes', help: '{"param": [[t_rel, value, ease], ...]}' },
  sfx: { key: 'sfx', type: 'text', help: '"off" or a sound name' },
  sfx_gain: { key: 'sfx_gain', type: 'float', min: -60, max: 24, default: 0, help: 'dB on this clip\'s sounds' },
  label: { key: 'label', type: 'text', help: 'legacy clip name' },
};
/** Keys a media clip may carry besides its effect's params. */
export const MEDIA_CLIP_PARAMS: Record<string, ParamSpec> = {
  scene_sounds: { key: 'scene_sounds', type: 'text', help: 'sound events of a scene take as compact JSON [{t, event, gain_db?, pan?, dur?, serie?}] (t = seconds of the file); written by scene_sound' },
};
const EASES = ['linear', 'in', 'out', 'inout', 'hold'];
const GRAPHIC_LANES = new Set(['overlay', 'text', 'captions']);
/** a transition this far from a cut is not on it */
export const CUT_TOLERANCE = 0.12;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return undefined;
}

// ---------------------------------------------------------------------------------------------------------------
// names
// ---------------------------------------------------------------------------------------------------------------

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n]!;
}

/** The closest names to `word` (typos, other separators, a prefix), best first. */
export function didYouMean(word: string, candidates: Iterable<string>, max = 3): string[] {
  const w = word.toLowerCase().replace(/[\s_]+/g, '-');
  const scored: { c: string; d: number }[] = [];
  for (const c of candidates) {
    const cl = c.toLowerCase();
    let d = editDistance(w, cl);
    if (cl.startsWith(w) || w.startsWith(cl)) d = Math.min(d, 1);
    else if (cl.includes(w) || w.includes(cl)) d = Math.min(d, 2);
    if (d <= Math.max(2, Math.floor(Math.max(w.length, cl.length) / 3))) scored.push({ c, d });
  }
  return scored.sort((a, b) => a.d - b.d || a.c.localeCompare(b.c)).slice(0, max).map((s) => s.c);
}

const mean = (list: string[]) => (list.length ? ` - did you mean ${list.map((s) => `"${s}"`).join(' or ')}?` : '');

export function specIndex(cat: Catalog | null | undefined): Map<string, EffectSpec> {
  return new Map((cat?.effects ?? []).map((e) => [e.name, e]));
}

/** The spec of an effect, or a 404-style problem naming the closest effects. */
export function findSpec(cat: Catalog | null, fx: string): { spec?: EffectSpec; problem?: Problem } {
  const idx = specIndex(cat);
  const spec = idx.get(fx) ?? idx.get(fx.trim().toLowerCase());
  if (spec) return { spec };
  const byLabel = cat?.effects.find((e) => e.label.toLowerCase() === fx.trim().toLowerCase());
  if (byLabel) return { spec: byLabel };
  const near = didYouMean(fx, idx.keys());
  return { problem: { path: 'fx', msg: `unknown effect "${fx}"${mean(near)}`, hint: 'list_effects (search by what you want to show) gives every effect name' } };
}

const isTransitionSpec = (s: EffectSpec | undefined) => !!s && (s.category === 'transition' || s.track === 'transitions');

// ---------------------------------------------------------------------------------------------------------------
// value checks
// ---------------------------------------------------------------------------------------------------------------

/** "#RRGGBB" / "#RRGGBBAA" / #RGB(A) / rgb() / rgba() / names, as docs/CONTRACT.md "Colour values" (null = not a colour). */
export function parseColor(v: unknown): [number, number, number, number] | null {
  if (Array.isArray(v) && (v.length === 3 || v.length === 4) && v.every((x) => typeof x === 'number')) {
    const a = v.length === 4 ? (v[3]! <= 1 ? v[3]! * 255 : v[3]!) : 255;
    return [v[0]!, v[1]!, v[2]!, a];
  }
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  if (s === 'white') return [255, 255, 255, 255];
  if (s === 'black') return [0, 0, 0, 255];
  if (s === 'transparent') return [0, 0, 0, 0];
  const hex = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
  if (hex) {
    let h = hex[1]!;
    if (h.length <= 4) h = [...h].map((c) => c + c).join('');
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) : 255];
  }
  const fn = /^rgba?\(\s*([^)]*)\)$/.exec(s);
  if (!fn) return null;
  const parts = fn[1]!.split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || parts.length > 4) return null;
  const ch = (p: string) => (p.endsWith('%') ? (Number(p.slice(0, -1)) * 255) / 100 : Number(p));
  const rgb = parts.slice(0, 3).map(ch);
  let a = 255;
  if (parts[3] !== undefined) {
    const p = parts[3];
    a = p.endsWith('%') ? (Number(p.slice(0, -1)) * 255) / 100 : Number(p) <= 1 ? Number(p) * 255 : Number(p);
  }
  if ([...rgb, a].some((x) => !Number.isFinite(x) || x < 0 || x > 255)) return null;
  return [rgb[0]!, rgb[1]!, rgb[2]!, a];
}

/** words for an option that a request may use instead of its name */
const SYNONYMS: Record<string, string[]> = {
  center: ['middle', 'centre'], centre: ['center', 'middle'], middle: ['center', 'centre'], centered: ['center', 'middle'],
  up: ['top', 'above', 'above-head'], above: ['above-head', 'top'], down: ['bottom', 'below'], below: ['bottom'],
  clockwise: ['cw'], counterclockwise: ['ccw'], anticlockwise: ['ccw'], black: ['dark'], none: ['', 'off'],
};
const BOOL_ON = new Set(['1', 'true', 'yes', 'on']);
const BOOL_OFF = new Set(['0', 'false', 'no', 'off', '']);

function nearestCut(t: number, cuts: number[]): number | null {
  let best: number | null = null;
  for (const c of cuts) if (best === null || Math.abs(c - t) < Math.abs(best - t)) best = c;
  return best;
}

const fmt = (n: number) => String(r3(n));

/** Check one param value; returns the normalised value (undefined = drop it) and the problems. */
function checkValue(
  p: ParamSpec,
  value: unknown,
  where: string,
  clip: Clip,
  ctx: CheckContext,
  out: { errors: Problem[]; warnings: Problem[] },
): unknown {
  const err = (msg: string, hint?: string) => out.errors.push({ path: where, msg, ...(hint ? { hint } : {}) });
  const warn = (msg: string, hint?: string) => out.warnings.push({ path: where, msg, ...(hint ? { hint } : {}) });
  const range = () => {
    const lo = typeof p.min === 'number' ? p.min : undefined;
    const hi = typeof p.max === 'number' ? p.max : undefined;
    return lo !== undefined && hi !== undefined ? `${lo} to ${hi}` : lo !== undefined ? `>= ${lo}` : hi !== undefined ? `<= ${hi}` : '';
  };
  const unit = typeof p.unit === 'string' && p.unit && p.unit !== 'number' ? ` (${p.unit})` : '';
  const dflt = p.default === undefined || p.default === null || p.default === '' ? '' : `, default ${JSON.stringify(p.default)}`;
  switch (p.type) {
    case 'int':
    case 'float': {
      const n = num(value);
      if (n === undefined) {
        err(`${p.key} must be a number${unit}, got ${JSON.stringify(value)}`, `allowed ${range() || 'any number'}${dflt}`);
        return value;
      }
      if (p.type === 'int' && !Number.isInteger(n)) {
        err(`${p.key} must be a whole number, got ${n}`, `allowed ${range()}${dflt}`);
        return value;
      }
      if ((typeof p.min === 'number' && n < p.min) || (typeof p.max === 'number' && n > p.max)) {
        err(`${p.key} = ${n} is out of range: allowed ${range()}${unit}${dflt}`);
      }
      return typeof value === 'string' ? value : n;
    }
    case 'bool': {
      const s = String(value).trim().toLowerCase();
      if (value === true || value === 1 || BOOL_ON.has(s)) return '1';
      if (value === false || value === 0 || BOOL_OFF.has(s)) return '0';
      err(`${p.key} must be "1" (on) or "0" (off), got ${JSON.stringify(value)}`);
      return value;
    }
    case 'enum': {
      const opts = (Array.isArray(p.options) ? p.options : []).map(String);
      const s = String(value);
      if (opts.length && !opts.includes(s)) {
        const lower = opts.find((o) => o.toLowerCase() === s.trim().toLowerCase());
        if (lower !== undefined) return lower;
        const help = isObj(p.option_help) ? `; ${opts.filter((o) => (p.option_help as Record<string, string>)[o]).map((o) => `${o || '""'} = ${(p.option_help as Record<string, string>)[o]}`).join('; ')}` : '';
        const same = (SYNONYMS[s.trim().toLowerCase()] ?? []).filter((o) => opts.includes(o));
        err(`${p.key} = "${s}" is not an option${mean(same.length ? same : didYouMean(s, opts.filter(Boolean)))}`, `options: ${opts.map((o) => `"${o}"`).join(', ')}${dflt}${help}`);
      }
      return s;
    }
    case 'font': {
      // a bundled quick pick (the options), any catalogue family (canonical spelling) or user:<name> of this project
      const r = checkFontValue(value, (Array.isArray(p.options) ? p.options : []).map(String), ctx.dir);
      if (r.error) {
        err(`${p.key}: ${r.error}`, r.hint);
        return value;
      }
      return r.value;
    }
    case 'emoji': {
      // a name of our emoji library (services/emoji.ts): unknown names are refused with the nearest ones
      const r = checkEmojiName(undefined, value);
      if (r.error) {
        err(`${p.key}: ${r.error}`, r.hint);
        return value;
      }
      return r.value;
    }
    case 'color': {
      if (value === '' || value === null) return value;
      const c = parseColor(value);
      if (!c) err(`${p.key} = ${JSON.stringify(value)} is not a colour`, 'write "#RRGGBB", or "#RRGGBBAA" for a semi-transparent colour (e.g. "#FFD60A80" = half), or rgba(255, 214, 10, 0.5)');
      return value;
    }
    case 'time': {
      const multiple = !!p.multiple;
      const parts = multiple ? String(value).split('|').map((x) => x.trim()).filter(Boolean) : [value];
      const nums: number[] = [];
      for (const part of parts) {
        const n = num(part);
        if (n === undefined) {
          err(`${p.key} must be ${multiple ? 'edit-time seconds separated by |' : 'a time in seconds (edit time)'}, got ${JSON.stringify(value)}`);
          return value;
        }
        nums.push(n);
      }
      for (const n of nums) {
        if (n < 0 || (ctx.duration !== null && n > ctx.duration + 0.05)) err(`${p.key} = ${n} s is outside the video (0 to ${fmt(ctx.duration ?? 0)} s, edit time)`);
        else if (n < clip.start - 0.001 || n > clip.end + 0.001) {
          const msg = `${p.key} = ${n} s is outside the clip (${fmt(clip.start)} to ${fmt(clip.end)} s); times are absolute edit time, not seconds into the clip`;
          if (p.key === 'at') err(msg, 'move the clip so it spans the time, or change the time');
          else warn(msg);
        }
      }
      return value;
    }
    case 'media':
      return checkMedia(p, value, where, ctx, out);
    case 'text':
    case 'words':
    default:
      if (typeof value === 'number') return String(value);
      if (typeof value !== 'string') err(`${p.key} must be text, got ${JSON.stringify(value)}`);
      return value;
  }
}

/** Media items: "@t" (this video at t), "file@t", a file or a folder; relative names are looked up in the project's assets/. */
function checkMedia(p: ParamSpec, value: unknown, where: string, ctx: CheckContext, out: { errors: Problem[]; warnings: Problem[] }): unknown {
  if (value === '' || value === null || value === undefined) return value;
  if (typeof value !== 'string') {
    out.errors.push({ path: where, msg: `${p.key} must be a string of media items separated by |` });
    return value;
  }
  const accept = Array.isArray(p.accept) ? (p.accept as string[]).map((x) => x.toLowerCase()) : null;
  const items = value.split('|').map((x) => x.trim()).filter(Boolean);
  const fixed: string[] = [];
  const resolve = (f: string): string | null => {
    if (path.isAbsolute(f)) return existsSync(f) ? f : null;
    if (ctx.dir) {
      for (const base of [path.join(ctx.dir, 'assets'), ctx.dir]) {
        const full = path.join(base, f);
        if (existsSync(full)) return full.replace(/\\/g, '/');
      }
    }
    return null;
  };
  for (const item of items) {
    const at = item.lastIndexOf('@');
    const file = at >= 0 ? item.slice(0, at) : item;
    const t = at >= 0 ? item.slice(at + 1) : '';
    if (at >= 0 && num(t) === undefined && !existsSync(item)) {
      out.errors.push({ path: where, msg: `"${item}": the part after @ must be a time in seconds`, hint: '"@12.4" = the frame of this video at 12.4 s (edit time); "C:/clips/b.mp4@3" = that clip from 3 s' });
      fixed.push(item);
      continue;
    }
    if (at >= 0 && !file) {
      const n = num(t)!;
      if (n < 0 || (ctx.duration !== null && n > ctx.duration + 0.05)) {
        out.errors.push({ path: where, msg: `"${item}" is outside the video (0 to ${fmt(ctx.duration ?? 0)} s, edit time)` });
      }
      fixed.push(item);
      continue;
    }
    const target = at >= 0 && !existsSync(item) ? file : item;
    const found = resolve(target);
    if (!found) {
      out.errors.push({ path: where, msg: `"${target}" was not found`, hint: 'upload it with add_asset (or POST /api/uploads purpose=asset) and use the path it returns, or use "@t" frames of this video' });
      fixed.push(item);
      continue;
    }
    if (accept && !statSync(found).isDirectory() && !accept.includes(path.extname(found).toLowerCase())) {
      out.errors.push({ path: where, msg: `"${target}" is not a ${accept.join(' / ')} file` });
    }
    if (p.inside === 'project' && ctx.dir && !isInside(ctx.dir, found) && !(ctx.source && path.resolve(ctx.source).toLowerCase() === path.resolve(found).toLowerCase())) {
      out.errors.push({ path: where, msg: `"${target}" is not a file of this project`, hint: 'import it first (import_asset / add_asset, or the upload) and use the path it returns' });
    }
    fixed.push(at >= 0 && target === file ? `${found.replace(/\\/g, '/')}@${t}` : found.replace(/\\/g, '/'));
  }
  return fixed.join('|');
}

function checkKeyframes(spec: EffectSpec, value: unknown, out: { errors: Problem[]; warnings: Problem[] }) {
  if (!isObj(value)) {
    out.errors.push({ path: 'params.keyframes', msg: 'keyframes must be an object {"param": [[t, value, ease], ...]}', hint: 't is seconds from the clip start; ease = linear|in|out|inout|hold' });
    return;
  }
  const keys = new Set([...spec.params.map((p) => p.key), 'opacity']);
  for (const [k, track] of Object.entries(value)) {
    if (!keys.has(k)) out.errors.push({ path: `params.keyframes.${k}`, msg: `keyframes for unknown param "${k}"${mean(didYouMean(k, keys))}`, hint: `animatable params of ${spec.name}: ${keyframeable(spec).map((p) => p.key).join(', ')}` });
    if (!Array.isArray(track) || !track.every((kf) => Array.isArray(kf) && kf.length >= 2 && num(kf[0]) !== undefined && (kf[2] === undefined || EASES.includes(String(kf[2]))))) {
      out.errors.push({ path: `params.keyframes.${k}`, msg: `keyframes.${k} must be [[t, value, ease], ...] with t in seconds from the clip start and ease one of ${EASES.join(', ')}` });
      continue;
    }
    // values inside the range of the param they animate (keyframes.ts)
    if (keys.has(k)) out.errors.push(...checkTrack(k === 'opacity' ? GENERIC_PARAMS.opacity : spec.params.find((x) => x.key === k), k, track, null).errors);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// clip check
// ---------------------------------------------------------------------------------------------------------------

/** Effect params of a clip (every key that is not a clip field or a `_` UI key). */
export function paramsOf(c: Clip): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(c)) if (!CLIP_KEYS.has(k) && !isUiKey(k)) out[k] = v;
  return out;
}

/**
 * Check a clip against its effect spec. The catalog from the engine is strict (params, ranges, options, lanes, cuts);
 * the fallback catalog (no engine) only knows effect names, so only those are checked.
 */
export function checkClip(input: Clip, ctx: CheckContext, opts: CheckOptions = {}): ClipCheck {
  const out = { errors: [] as Problem[], warnings: [] as Problem[] };
  const clip: Clip = { ...input };
  const strict = ctx.catalog?.source === 'engine';
  const soft = (p: Problem) => (opts.force ? out.warnings : out.errors).push(opts.force ? { ...p, msg: `${p.msg} (kept: force)` } : p);
  const found = ctx.catalog?.effects.length ? findSpec(ctx.catalog, clip.fx) : {};
  if (found.problem) {
    out.errors.push(found.problem);
    return { ...out, clip };
  }
  const spec = found.spec;
  if (spec && spec.name !== clip.fx) clip.fx = spec.name;

  // times
  const start = num(clip.start);
  const end = num(clip.end);
  if (start === undefined || end === undefined) {
    out.errors.push({ path: start === undefined ? 'start' : 'end', msg: 'start and end must be numbers (seconds, edit time)' });
    return { ...out, clip };
  }
  clip.start = roundTime(start);
  clip.end = roundTime(end);
  if (start < 0) out.errors.push({ path: 'start', msg: `start = ${start} must be >= 0` });
  if (end <= start) out.errors.push({ path: 'end', msg: `end (${end}) must be after start (${start})` });
  if (ctx.duration !== null && ctx.duration > 0) {
    if (start >= ctx.duration) out.errors.push({ path: 'start', msg: `start = ${start} s is after the end of the video (${fmt(ctx.duration)} s)` });
    else if (end > ctx.duration + 0.05) out.errors.push({ path: 'end', msg: `end = ${end} s is after the end of the video (${fmt(ctx.duration)} s)`, hint: `end it at ${fmt(ctx.duration)} or earlier` });
  }

  if (!spec) return { ...out, clip };

  // row (CONTRACT "Rows"): an original row (= its kind) or an added one (overlay-2); "video" = the lowest video row
  const rowsPlan = ctx.plan ?? ({ effects: [] } as unknown as Plan);
  if (clip.track !== undefined && clip.track !== null && clip.track !== '') {
    const row = resolveTrack(rowsPlan, clip.track);
    const kind = kindOf(row);
    if (!row || !kind) {
      const known = planRows(rowsPlan).map((r) => r.id);
      out.errors.push({
        path: 'track',
        msg: `unknown row "${clip.track}"${mean(didYouMean(String(clip.track), known))}`,
        hint: `rows: ${known.join(', ')} (add_row makes another, "new" puts the clip on a new row); leave it out to use the effect's row (${spec.track})`,
      });
    } else {
      clip.track = row;
      if (strict && kind !== spec.track && (SWAP_LANES[kind] ?? []).includes(spec.track)) {
        out.warnings.push({ path: 'track', msg: `${spec.name} sits on the ${kind} row "${row}" (its own kind is ${spec.track})` });
      } else if (strict && kind !== spec.track) {
        soft({ path: 'track', msg: `${spec.name} belongs on the "${spec.track}" row or another ${spec.track} row, not "${row}" (${kind})`, hint: 'leave track out (the effect row is used), or give a row of its kind (list_rows)' });
      }
    }
  } else clip.track = isKind(spec.track) ? defaultRow(rowsPlan, spec.track) : spec.track;

  // params
  if (strict) {
    const known = new Map(spec.params.map((p) => [p.key, p]));
    for (const [k, v] of Object.entries(paramsOf(clip))) {
      const where = `params.${k}`;
      if (k === 'keyframes') {
        checkKeyframes(spec, v, out);
        continue;
      }
      const p = known.get(k) ?? GENERIC_PARAMS[k] ?? (spec.name === 'media' ? MEDIA_CLIP_PARAMS[k] : undefined);
      if (!p) {
        const near = didYouMean(k, [...known.keys(), ...Object.keys(GENERIC_PARAMS)]);
        soft({ path: where, msg: `${spec.name} has no param "${k}"${mean(near)}`, hint: `its params: ${[...known.keys()].join(', ')} (describe_effect ${spec.name} explains each)` });
        continue;
      }
      if (v === null || v === undefined) {
        delete clip[k];
        continue;
      }
      const nv = checkValue(p, v, where, clip, ctx, out);
      if (nv === undefined) delete clip[k];
      else clip[k] = nv;
    }
  }

  // editorial rules
  if (spec.status === 'rejected') {
    const alt = Array.isArray(spec.instead) ? (spec.instead as string[]) : [];
    out.warnings.push({ path: 'fx', msg: `${spec.name} was rejected by the user (${spec.avoid_when || 'do not use it'})`, hint: alt.length ? `use ${alt.join(' or ')} instead, unless the user asked for ${spec.name} by name` : undefined });
  }
  const dur = isObj(spec.duration) ? (spec.duration as { min?: number; max?: number; typical?: number }) : null;
  const len = clip.end - clip.start;
  if (dur && typeof dur.min === 'number' && typeof dur.max === 'number' && len > 0 && (len < dur.min * 0.6 || len > dur.max * 1.25)) {
    out.warnings.push({ path: 'end', msg: `${spec.name} usually lasts ${dur.min} to ${dur.max} s (typical ${dur.typical} s); this clip is ${fmt(len)} s` });
  }

  // transitions sit on a cut
  // without the engine catalog (no ranges, no lanes) the cut rule is advice only
  if (isTransitionSpec(spec)) transitionOnCut(clip, spec, ctx, opts, out, strict ? soft : (p) => out.warnings.push(p));
  return { ...out, clip };
}

function transitionOnCut(clip: Clip, spec: EffectSpec, ctx: CheckContext, opts: CheckOptions, out: { errors: Problem[]; warnings: Problem[] }, soft: (p: Problem) => void) {
  const at = num(clip.at) ?? (clip.start + clip.end) / 2;
  if (!ctx.cuts.length) {
    out.warnings.push({ path: 'params.at', msg: 'this video has no cut points yet, so the transition joins nothing', hint: 'cut the video first (set_edl) or use a camera move' });
    return;
  }
  const near = nearestCut(at, ctx.cuts)!;
  if (Math.abs(near - at) <= CUT_TOLERANCE) {
    // a near miss lands exactly on the cut; a clip centred on its `at` moves the same few ms so it stays centred
    const d = near - at;
    if (Math.abs(d) > 0.001 && Math.abs((clip.start + clip.end) / 2 - at) < 0.02) {
      clip.start = roundTime(Math.max(0, clip.start + d));
      clip.end = roundTime(clip.end + d);
    }
    clip.at = r3(near);
    return;
  }
  if (opts.snap) {
    const len = clip.end - clip.start;
    clip.start = roundTime(Math.max(0, near - len / 2));
    clip.end = roundTime(clip.start + len);
    clip.at = r3(near);
    out.warnings.push({ path: 'params.at', msg: `moved onto the nearest cut at ${fmt(near)} s (snap)` });
    return;
  }
  const close = [...ctx.cuts].sort((a, b) => Math.abs(a - at) - Math.abs(b - at)).slice(0, 3).map(fmt);
  soft({ path: 'params.at', msg: `${spec.name} at ${fmt(at)} s is not on a cut: the nearest cut is at ${fmt(near)} s`, hint: `closest cuts: ${close.join(', ')} s; set at to one of them (and centre the clip on it), or pass snap: true` });
}

/**
 * Overlap and stacking warnings of one clip against the rest of the plan (rule: one graphic layer at a time). Clips
 * stacked on purpose - on different rows with their own stacking order (a row added for it, or rows put in order) -
 * are not warned about: the higher row draws on top.
 */
export function overlapWarnings(clip: Clip, plan: Plan, cat: Catalog | null): Problem[] {
  const out: Problem[] = [];
  if (!isEnabled(clip)) return out;
  const idx = specIndex(cat);
  const spec = idx.get(clip.fx);
  const rowOf = (c: Clip) => String(c.track ?? idx.get(c.fx)?.track ?? '');
  const laneOf = (c: Clip) => kindOf(rowOf(c)) ?? rowOf(c);
  const lane = laneOf(clip);
  const stacked = (o: Clip) => rowOf(o) !== rowOf(clip) && rowOrder(plan, rowOf(o)) !== rowOrder(plan, rowOf(clip));
  const others = plan.effects.filter((c) => c.id !== clip.id && isEnabled(c) && Math.min(c.end, clip.end) - Math.max(c.start, clip.start) > 0.15 && !stacked(c));
  const deep = (s: EffectSpec | undefined) => (s?.depth === 'full-frame' ? 'full-frame' : '');
  if (GRAPHIC_LANES.has(lane)) {
    for (const o of others) {
      const ol = laneOf(o);
      if (!GRAPHIC_LANES.has(ol)) continue;
      const span = `${fmt(Math.max(o.start, clip.start))}-${fmt(Math.min(o.end, clip.end))} s`;
      if (lane === 'captions' || ol === 'captions') {
        out.push({ path: 'start', msg: lane === 'captions' ? `captions overlap ${o.fx} (${o.id}) at ${span}` : `overlaps captions (${o.id}) at ${span}`, hint: 'captions only where nothing else is on screen: trim one of them' });
      } else if (!(deep(spec) && deep(idx.get(o.fx)))) {
        out.push({ path: 'start', msg: `overlaps ${o.fx} (${o.id}) at ${span}: two graphics at once`, hint: 'one graphic layer at a time - move or trim one; to stack them on purpose put one on its own row (track: "new", or add_row) - the higher row draws on top' });
      }
    }
  } else if (lane === 'camera' && !isTransitionSpec(spec)) {
    for (const o of others) {
      const os = idx.get(o.fx);
      if (laneOf(o) === 'camera' && !isTransitionSpec(os)) out.push({ path: 'start', msg: `two camera moves at once: overlaps ${o.fx} (${o.id})`, hint: 'camera moves fight each other: trim one, or put one on a camera row of its own (track: "new") to combine them on purpose' });
    }
  } else if (lane === 'transitions') {
    for (const o of others) {
      if (laneOf(o) === 'transitions') out.push({ path: 'start', msg: `two transitions overlap: ${o.fx} (${o.id})`, hint: 'one transition per cut' });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// moves, presets, swaps
// ---------------------------------------------------------------------------------------------------------------

/** Absolute-time params of an effect (they move with the clip; "relative" ones count from the clip start). */
export function timeKeys(spec: EffectSpec | undefined): string[] {
  return spec ? spec.params.filter((p) => p.type === 'time' && !p.relative).map((p) => p.key) : ['at'];
}

export function shiftTimeValue(v: unknown, delta: number): unknown {
  if (v === undefined || v === null || v === '' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return r3(v + delta);
  return String(v)
    .split('|')
    .map((p) => (p.trim() !== '' && Number.isFinite(Number(p.trim())) ? String(r3(Number(p.trim()) + delta)) : p))
    .join('|');
}

/** The clip moved to `start` (and `end`, else same length), its absolute time params shifted with it. */
export function moveClipTo(c: Clip, start: number, end: number | undefined, spec: EffectSpec | undefined): Clip {
  const s = roundTime(Math.max(0, start));
  const delta = s - c.start;
  const out: Clip = { ...c, start: s, end: roundTime(end !== undefined ? end : c.end + delta) };
  if (delta) for (const k of timeKeys(spec)) if (k in out) out[k] = shiftTimeValue(out[k], delta);
  return out;
}

export interface Preset {
  id: string;
  label: string;
  group: string;
  params: Record<string, unknown>;
}

export function presetsOf(spec: EffectSpec | undefined): Preset[] {
  const raw = (spec as { presets?: unknown } | undefined)?.presets;
  return Array.isArray(raw) ? (raw.filter((p) => isObj(p) && typeof p.id === 'string' && isObj(p.params)) as Preset[]) : [];
}

const CONTENT_TYPES = new Set(['text', 'words', 'media', 'time']);
const CONTENT_OK = new Set(['messages:title']);
const KEEP_ON_SWAP = new Set(['opacity', 'fade_in', 'fade_out', 'sfx', 'sfx_gain']);

/** Preset applied: its keys set (null = back to the default), keyframes of those keys dropped; content never touched. */
export function applyPreset(clip: Clip, preset: Preset, spec: EffectSpec | undefined): Clip {
  const next: Clip = { ...clip };
  const kf = isObj(clip.keyframes) ? { ...clip.keyframes } : null;
  for (const [k, v] of Object.entries(preset.params)) {
    if (CLIP_KEYS.has(k) || isUiKey(k) || k === 'keyframes') continue;
    const p = spec?.params.find((x) => x.key === k);
    if (p && CONTENT_TYPES.has(p.type) && !CONTENT_OK.has(`${clip.fx}:${k}`)) continue;
    if (v === null) delete next[k];
    else next[k] = v;
    if (kf) delete kf[k];
  }
  if (kf) {
    if (Object.keys(kf).length) next.keyframes = kf;
    else delete next.keyframes;
  }
  return next;
}

/** lanes whose effects a clip can be swapped between in the editor (titles and overlays trade places) */
const SWAP_LANES: Record<string, string[]> = { overlay: ['overlay', 'text'], text: ['overlay', 'text'] };
/** UI-only key holding content of earlier effects of a swapped clip that its current effect has no param for (JSON) */
export const KEPT_KEY = '_kept';
/** params named like a common one but meaning something only that effect understands: they never carry over */
const OWN_MEANING = new Set([
  'glass-widgets:text', 'glass-widgets:title', 'glass-widgets:label', 'glass-widgets:sub', 'shortcut-rain:text', 'reel-frame:text',
  'lineup:text', 'lower-third:title', 'messages:title', 'profile-wall:label', 'headline-wall:label',
]);

/** what a content param means across effects: the same key and type, unless the param is the effect's own */
function contentRole(fx: string, p: ParamSpec): string {
  if (OWN_MEANING.has(`${fx}:${p.key}`)) return `${fx}:${p.key}`;
  return p.type === 'text' ? p.key : `${p.key}/${p.type}`;
}

function readKept(v: unknown): Record<string, string | number> {
  if (typeof v !== 'string' || !v) return {};
  try {
    const o = JSON.parse(v) as unknown;
    if (!isObj(o)) return {};
    const out: Record<string, string | number> = {};
    for (const [k, x] of Object.entries(o)) if (typeof x === 'string' || typeof x === 'number') out[k] = x;
    return out;
  } catch {
    return {};
  }
}

const truthy = (v: unknown) => (typeof v === 'boolean' ? v : !['0', '', 'false', 'no', 'off', 'none', 'null'].includes(String(v ?? '').trim().toLowerCase()));

/** two param values the effect reads the same way (web/src/model/presets.ts sameValue) */
function sameValue(a: unknown, b: unknown, type?: string): boolean {
  const unset = (v: unknown) => v === null || v === undefined || v === '';
  if (unset(a) || unset(b)) return unset(a) && unset(b);
  if (type === 'bool' || typeof a === 'boolean' || typeof b === 'boolean') return truthy(a) === truthy(b);
  const na = Number(a);
  const nb = Number(b);
  if ((type === 'int' || type === 'float' || typeof a === 'number' || typeof b === 'number') && Number.isFinite(na) && Number.isFinite(nb)) return Math.abs(na - nb) < 1e-6;
  if (type === 'color') return String(a).replace(/^#/, '').toLowerCase() === String(b).replace(/^#/, '').toLowerCase();
  return String(a) === String(b);
}

/** "row::meta" lines read as plain rows by effects that have no meta column */
function adaptContent(v: string | number, from: ParamSpec | undefined, to: ParamSpec): string | number {
  if (typeof v !== 'string' || !from?.help?.includes('::') || to.help?.includes('::')) return v;
  return v
    .split('|')
    .map((line) => line.split('::')[0]!.trim())
    .join('|');
}

/** lane after a swap: the new effect's own lane when the clip sat in the old effect's own lane (titles <-> overlays, as
 *  the editor), unless that lane is locked; an effect of an unrelated lane (only possible here, not in the editor)
 *  takes its own lane */
function swapLane(clip: Clip, from: EffectSpec | undefined, to: EffectSpec, plan?: Plan): string {
  const cur = String(clip.track ?? from?.track ?? to.track);
  const kind = kindOf(cur) ?? cur;
  if (to.track === kind) return cur;
  const pair = SWAP_LANES[kind];
  const targetKind = !pair || !pair.includes(to.track) ? to.track : !from || from.track === kind ? to.track : kind;
  if (targetKind === kind) return cur;
  // a row of the new kind about as high as the clip's row (a free one when there is one)
  const target = plan && isKind(targetKind) ? rowForKind(plan, targetKind, clip.start, clip.end, rowOrder(plan, cur), new Set([clip.id])) : targetKind;
  const tracks = isObj(plan?.tracks) ? (plan!.tracks as Record<string, unknown>) : {};
  const flags = tracks[target];
  return isObj(flags) && truthy(flags.lock) ? cur : target;
}

/**
 * The clip turned into effect `to`, with the editor's rules (docs/CONTRACT.md, web/src/model/presets.ts swapEffect):
 * id, timing, enabled, `_` keys, opacity / fades, sfx keys and opacity keyframes are kept; content (words, media, times)
 * moves to the new effect's param of the same meaning, params whose name means something else there never carry over,
 * content it has no param for waits in `_kept` for a later swap; sample content (the old default), style params and
 * unknown leftovers are dropped. Lane: see swapLane.
 */
export function swapEffect(clip: Clip, from: EffectSpec | undefined, to: EffectSpec, plan?: Plan): Clip {
  const next: Clip = { id: clip.id, track: swapLane(clip, from, to, plan), fx: to.name, start: clip.start, end: clip.end } as Clip;
  if (clip.enabled !== undefined) next.enabled = clip.enabled;
  const pool = readKept(clip[KEPT_KEY]);
  const origin = new Map<string, ParamSpec>();
  const param = (spec: EffectSpec | undefined, k: string) => spec?.params.find((x) => x.key === k);
  for (const [k, v] of Object.entries(clip)) {
    if (k in next || k === KEPT_KEY || v === undefined) continue;
    if (isUiKey(k) || KEEP_ON_SWAP.has(k)) next[k] = v;
    else if (k === 'keyframes' && isObj(v)) {
      if (Array.isArray(v.opacity)) next.keyframes = { opacity: v.opacity };
    } else if (v !== null && typeof v !== 'object' && v !== '') {
      const old = param(from, k);
      if (from && (!old || !CONTENT_TYPES.has(old.type))) continue; // a style param, or a leftover the old effect does not read
      if (old && sameValue(v, old.default ?? null, old.type)) continue; // its sample content
      const p = old ?? param(to, k);
      if (!p || !CONTENT_TYPES.has(p.type)) continue;
      const role = contentRole(from?.name ?? clip.fx, p);
      pool[role] = typeof v === 'boolean' ? (v ? '1' : '0') : (v as string | number);
      origin.set(role, p);
    }
  }
  for (const p of to.params) {
    if (!CONTENT_TYPES.has(p.type)) continue;
    const role = contentRole(to.name, p);
    if (!(role in pool)) continue;
    next[p.key] = adaptContent(pool[role]!, origin.get(role), p);
    delete pool[role];
  }
  if (Object.keys(pool).length) next[KEPT_KEY] = JSON.stringify(pool);
  return next;
}

/** Effects a clip can be swapped to in place (its lane; titles and overlays both ways), best ones first. */
export function swapTargets(spec: EffectSpec, cat: Catalog | null): string[] {
  const rank = (s: EffectSpec) => ({ recommended: 0, ok: 1, sparingly: 2, rejected: 3 })[String(s.status ?? 'ok')] ?? 1;
  return (cat?.effects ?? [])
    .filter((e) => (SWAP_LANES[spec.track] ?? [spec.track]).includes(e.track) && e.name !== spec.name)
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
    .map((e) => e.name);
}

// ---------------------------------------------------------------------------------------------------------------
// catalog search and views
// ---------------------------------------------------------------------------------------------------------------

/** Lower-case words with accents folded ("subtítulos" -> "subtitulos"). */
export function words(text: string): string[] {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

const STOP = new Set(['a', 'an', 'the', 'to', 'of', 'on', 'in', 'at', 'and', 'or', 'for', 'with', 'my', 'me', 'it', 'is', 'that', 'this', 'add', 'put', 'make', 'show', 'some', 'every', 'each', 'all',
  'el', 'la', 'los', 'las', 'un', 'una', 'de', 'del', 'en', 'y', 'o', 'con', 'que', 'por', 'para', 'pon', 'poner', 'agrega', 'agregar', 'mostrar', 'muestra', 'cada', 'todos', 'todas']);

const sameWord = (a: string, b: string) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));

/** How well an effect matches a request (0 = not at all). */
export function intentScore(e: EffectSpec, query: string): number {
  const q = words(query).filter((w) => !STOP.has(w));
  if (!q.length) return 0;
  const name = e.name.toLowerCase();
  if (q.join('-') === name || query.trim().toLowerCase() === name) return 1000;
  const intents = (Array.isArray(e.intents) ? (e.intents as string[]) : []).map((i) => words(i));
  const nameW = words(e.name);
  const labelW = words(e.label);
  const textW = words(`${e.purpose ?? ''} ${e.use_when ?? ''} ${e.desc}`);
  let score = 0;
  for (const w of q) {
    if (nameW.some((x) => sameWord(x, w))) score += 20;
    if (labelW.some((x) => sameWord(x, w))) score += 10;
    if (intents.some((i) => i.some((x) => sameWord(x, w)))) score += 12;
    if (textW.some((x) => sameWord(x, w))) score += 3;
  }
  // whole intent phrases ("zoom in", "lower third") count more
  const ql = ` ${q.join(' ')} `;
  for (const i of intents) if (i.length > 1 && ql.includes(` ${i.join(' ')} `)) score += 15;
  const st = String(e.status ?? 'ok');
  if (st === 'recommended') score *= 1.25;
  if (st === 'sparingly') score *= 0.85;
  if (st === 'rejected') score *= 0.3;
  return Math.round(score * 10) / 10;
}

export interface EffectQuery {
  search?: string;
  category?: string;
  track?: string;
  status?: string;
  include_rejected?: boolean;
}

/** One line of facts per effect (what list_effects returns). */
export function effectSummary(e: EffectSpec) {
  return {
    name: e.name,
    label: e.label,
    category: e.category,
    track: e.track,
    purpose: (e.purpose as string | undefined) ?? e.desc,
    ...(e.use_when ? { use_when: e.use_when } : {}),
    ...(e.avoid_when ? { avoid_when: e.avoid_when } : {}),
    status: (e.status as string | undefined) ?? 'ok',
    ...(Array.isArray(e.instead) ? { instead: e.instead } : {}),
    default_duration: e.default_duration,
    params: e.params.map((p) => p.key),
    ...(presetsOf(e).length ? { presets: presetsOf(e).length } : {}),
  };
}

export function searchEffects(cat: Catalog, q: EffectQuery) {
  let list = cat.effects.filter((e) => (!q.category || e.category === q.category || e.track === q.category) && (!q.track || e.track === q.track) && (!q.status || e.status === q.status));
  const named = q.search ? words(q.search) : [];
  if (!q.include_rejected && q.status !== 'rejected') list = list.filter((e) => e.status !== 'rejected' || named.includes(e.name) || named.join('-') === e.name);
  if (!q.search) return list.map((e) => effectSummary(e));
  return list
    .map((e) => ({ e, score: intentScore(e, q.search!) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.e.name.localeCompare(b.e.name))
    .slice(0, 15)
    .map(({ e, score }) => ({ ...effectSummary(e), score }));
}

/** the frame width sizes and positions are measured against when shown as pixels */
export const PX_WIDTH = 1080;
const WIDTH_UNIT = /x frame width|fraction of (the )?(frame )?width/i;

/** Is this param a fraction of the frame width (sizes: text 0.095 = 103 px at 1080 wide)? */
export function isWidthFraction(p: ParamSpec): boolean {
  if (p.type !== 'float' && p.type !== 'int') return false;
  return p.unit === 'w' || [p.unit, p.help, p.label].some((x) => typeof x === 'string' && WIDTH_UNIT.test(x));
}

const toPx = (v: unknown): number | null => {
  const n = num(v);
  return n === undefined ? null : Math.round(n * PX_WIDTH);
};

/**
 * Pixel equivalents at 1080 wide of a width-fraction param (the value, or the default, and the range), so a model or a
 * person reasons in pixels; the stored value stays the fraction. {} for any other param.
 */
export function pxFields(p: ParamSpec, value?: unknown): Record<string, unknown> {
  if (!isWidthFraction(p)) return {};
  const v = toPx(value !== undefined ? value : p.default);
  const lo = toPx(p.min);
  const hi = toPx(p.max);
  const shown = value !== undefined ? value : p.default;
  return {
    ...(v !== null ? { px_at_1080: v } : {}),
    ...(lo !== null && hi !== null ? { px_range_at_1080: [lo, hi] } : {}),
    px_note: `${v !== null ? `${v} px at ${PX_WIDTH} wide (stored as ${shown}, a fraction of the frame width)` : 'a fraction of the frame width'}${lo !== null && hi !== null ? `; allowed ${lo} to ${hi} px` : ''}; px / ${PX_WIDTH} = the value`,
  };
}

/** Everything about one effect: spec, guidance, presets, where it can be swapped to, a working add_clip example. */
export function describeEffect(cat: Catalog, name: string) {
  const { spec, problem } = findSpec(cat, name);
  if (!spec) return { problem: problem!, effect: null };
  const { presets: _p, ...rest } = spec as EffectSpec & { presets?: unknown };
  const presets = presetsOf(spec);
  const groups = [...new Set(presets.map((p) => p.group))];
  return {
    problem: null,
    effect: {
      ...rest,
      params: spec.params.map((p) => ({ ...p, ...pxFields(p) })),
      generic_params: Object.values(GENERIC_PARAMS).filter((p) => p.key !== 'label').map((p) => ({ key: p.key, type: p.type, help: p.help })),
      presets: presets.map((p) => ({ id: p.id, label: p.label, group: p.group, params: p.params })),
      preset_groups: groups,
      swap_to: swapTargets(spec, cat).slice(0, 25),
    },
  };
}

// Keyframes of a clip (docs/CONTRACT.md "Clip animation, opacity, fades"): `clip.keyframes = {"<param>|opacity":
// [[t, value, ease], ...]}`, t in seconds from the clip start, ease = how the curve LEAVES that key. Numeric params
// interpolate every frame (engine render.py, live preview web/src/model/keyframes.ts - this file mirrors its key
// maths: setKey / removeKey / moveKey / setEase). Editing tools build the new keyframes here and save them through
// the validated batch edit (assist.ts applyEdits): one revision, one undo step, the caller's version.
import type { Clip, EffectSpec, ParamSpec } from '../types.js';
import type { Problem } from './fxcheck.js';

export const EASES = ['linear', 'in', 'out', 'inout', 'hold'] as const;
export type Ease = (typeof EASES)[number];
export type Key = [number, number | string, Ease?];
export type Keyframes = Record<string, Key[]>;

/** keys this close in time are the same key (the editor's SAME_T) */
export const SAME_T = 1e-3;
const OPACITY: ParamSpec = { key: 'opacity', type: 'float', min: 0, max: 1, default: 1, help: 'mix of the effect over the frame (0-1)' };
const NUMERIC = new Set(['float', 'int', 'number']);

const r4 = (n: number) => Math.round(n * 10000) / 10000;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const numOf = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined;

/** Params of an effect that can be animated with keyframes: every numeric param, and opacity. */
export function keyframeable(spec: EffectSpec | undefined): ParamSpec[] {
  const own = (spec?.params ?? []).filter((p) => NUMERIC.has(p.type) && p.key !== 'opacity');
  return [...own, OPACITY];
}

export function keyframesOf(c: Clip): Keyframes {
  const k = c.keyframes;
  return isObj(k) ? (k as Keyframes) : {};
}

const sorted = (keys: Key[]) => keys.slice().sort((a, b) => a[0] - b[0]);

export function keysOf(c: Clip, prop: string): Key[] {
  const keys = keyframesOf(c)[prop];
  return Array.isArray(keys) ? sorted(keys.filter((k) => Array.isArray(k) && Number.isFinite(Number(k[0]))).map((k) => [Number(k[0]), k[1], k[2]] as Key)) : [];
}

/** The keyframes object with `prop` replaced (no keys: the track goes; no tracks: null = remove clip.keyframes). */
export function withTrack(c: Clip, prop: string, keys: Key[]): Keyframes | null {
  const all: Keyframes = { ...keyframesOf(c) };
  if (keys.length) all[prop] = sorted(keys);
  else delete all[prop];
  return Object.keys(all).length ? all : null;
}

/** Add a key, or change the key at the same time (value and / or ease; an ease not given keeps the key's own). */
export function putKey(keys: Key[], t: number, value: number | string | undefined, ease?: Ease): Key[] {
  const tt = r4(Math.max(0, t));
  const out = keys.slice();
  const i = out.findIndex((k) => Math.abs(k[0] - tt) < SAME_T);
  if (i >= 0) out[i] = [out[i]![0], value ?? out[i]![1], ease ?? out[i]![2] ?? 'linear'];
  else out.push([tt, value as number | string, ease ?? 'linear']);
  return sorted(out);
}

/** Value of a keyed property at clip-local time lt (numbers interpolate with the ease, anything else holds). */
export function keyValue(keys: Key[], lt: number): number | string {
  const k = sorted(keys);
  if (!k.length) return NaN;
  if (lt <= k[0]![0]) return k[0]![1];
  for (let i = 0; i < k.length - 1; i++) {
    const [t0, v0, e0] = k[i]!;
    const [t1, v1] = k[i + 1]!;
    if (t0 <= lt && lt < t1) {
      const a = numOf(v0);
      const b = numOf(v1);
      if (a === undefined || b === undefined) return v0;
      const x = (lt - t0) / Math.max(t1 - t0, 1e-6);
      const f = e0 === 'in' ? x * x : e0 === 'out' ? 1 - (1 - x) ** 2 : e0 === 'inout' ? x * x * (3 - 2 * x) : e0 === 'hold' ? 0 : x;
      return a + (b - a) * f;
    }
  }
  return k[k.length - 1]![1];
}

const fmt = (n: unknown) => (typeof n === 'number' ? String(Math.round(n * 1000) / 1000) : String(n));

/**
 * Check one keyframe track against the param it animates: t a number >= 0 (and inside the clip when its length is
 * known), the value a number inside the param's range (ints rounded), the ease one of EASES. Returns the normalised
 * track and the problems (each says how to fix it).
 */
export function checkTrack(p: ParamSpec | undefined, prop: string, track: unknown, clipLen: number | null, where = `params.keyframes.${prop}`): { keys: Key[]; errors: Problem[] } {
  const errors: Problem[] = [];
  const keys: Key[] = [];
  if (!Array.isArray(track)) {
    errors.push({ path: where, msg: `keyframes.${prop} must be a list of keys [[t, value, ease], ...]`, hint: `t = seconds from the clip start; ease = ${EASES.join(' | ')}` });
    return { keys, errors };
  }
  track.forEach((raw, i) => {
    const at = `${where}[${i}]`;
    const kf = Array.isArray(raw) ? raw : isObj(raw) ? [raw.t, raw.value, raw.ease] : null;
    if (!kf || kf.length < 2) {
      errors.push({ path: at, msg: 'a key is [t, value, ease] (or {t, value, ease})', hint: 't = seconds from the clip start' });
      return;
    }
    const t = numOf(kf[0]);
    const ease = kf[2] === undefined || kf[2] === null ? undefined : String(kf[2]);
    if (t === undefined || t < 0) {
      errors.push({ path: at, msg: `t must be seconds >= 0 from the clip start, got ${JSON.stringify(kf[0])}` });
      return;
    }
    if (clipLen !== null && t > clipLen + SAME_T) {
      errors.push({ path: at, msg: `t = ${fmt(t)} s is after the end of the clip (it lasts ${fmt(clipLen)} s; t counts from the clip start)`, hint: `use 0 to ${fmt(clipLen)}, or lengthen the clip first` });
      return;
    }
    if (ease !== undefined && !(EASES as readonly string[]).includes(ease)) {
      errors.push({ path: at, msg: `ease "${ease}" is not one of ${EASES.join(', ')}`, hint: 'linear = constant speed, in = starts slow, out = ends slow, inout = slow at both ends, hold = jumps at the next key' });
      return;
    }
    let value: number | string = kf[1] as number | string;
    if (p && (NUMERIC.has(p.type) || p.key === 'opacity')) {
      const n = numOf(kf[1]);
      if (n === undefined) {
        errors.push({ path: at, msg: `${prop} keys take numbers, got ${JSON.stringify(kf[1])}` });
        return;
      }
      const min = numOf(p.min);
      const max = numOf(p.max);
      if ((min !== undefined && n < min) || (max !== undefined && n > max)) {
        errors.push({ path: at, msg: `${prop} = ${fmt(n)} is out of range: allowed ${fmt(min ?? '-inf')} to ${fmt(max ?? 'inf')}${p.default !== undefined ? `, default ${fmt(p.default)}` : ''}` });
        return;
      }
      value = p.type === 'int' ? Math.round(n) : n;
    } else if (typeof value !== 'number' && typeof value !== 'string') {
      errors.push({ path: at, msg: `a key value is a number or a string, got ${JSON.stringify(kf[1])}` });
      return;
    }
    keys.push([r4(t), value, (ease as Ease | undefined) ?? 'linear']);
  });
  const ts = keys.map((k) => k[0]).sort((a, b) => a - b);
  for (let i = 1; i < ts.length; i++) {
    if (ts[i]! - ts[i - 1]! < SAME_T) errors.push({ path: where, msg: `two keys at t = ${fmt(ts[i])} s: a track has one key per time` });
  }
  return { keys: sorted(keys), errors };
}

/** Readable view of a clip's tracks: each key with its clip time and its timeline time. */
export function tracksView(c: Clip) {
  const out: Record<string, { t: number; at: number; value: number | string; ease: string }[]> = {};
  for (const prop of Object.keys(keyframesOf(c))) {
    out[prop] = keysOf(c, prop).map((k) => ({ t: k[0], at: r4(Number(c.start) + k[0]), value: k[1], ease: k[2] ?? 'linear' }));
  }
  return out;
}

// Clip animation (CONTRACT "Clip animation, opacity, fades"): `keyframes: {"<param>|opacity": [[t, value, ease], ...]}`
// with t relative to the clip start; ease shapes the segment that LEAVES the key. Mirrors the engine (render.py).
import type { Clip } from '../api/types';
import { r4 } from './time';
import { rebaseMedia } from './mediaClip';

export const EASES = ['linear', 'in', 'out', 'inout', 'hold'] as const;
export type Ease = (typeof EASES)[number];
export type KeyValue = number | string;
export type Key = [number, KeyValue, Ease?];
export type Keyframes = Record<string, Key[]>;

const EASE_FN: Record<Ease, (x: number) => number> = {
  linear: (x) => x,
  in: (x) => x * x,
  out: (x) => 1 - (1 - x) ** 2,
  inout: (x) => x * x * (3 - 2 * x),
  hold: () => 0,
};

export function easeFn(e: string | undefined): (x: number) => number {
  return EASE_FN[(e as Ease) ?? 'linear'] ?? EASE_FN.linear;
}

const sorted = (keys: Key[]) => keys.slice().sort((a, b) => a[0] - b[0]);

/** Value of keyed property at clip-local time lt (numbers interpolate, anything else switches at keys). */
export function keyValue(keys: Key[], lt: number): KeyValue {
  const k = sorted(keys);
  if (lt <= k[0][0]) return k[0][1];
  for (let i = 0; i < k.length - 1; i++) {
    const [t0, v0, e0] = k[i];
    const [t1, v1] = k[i + 1];
    if (t0 <= lt && lt < t1) {
      const a = typeof v0 === 'number' ? v0 : Number(v0);
      const b = typeof v1 === 'number' ? v1 : Number(v1);
      if (!Number.isFinite(a) || !Number.isFinite(b) || (typeof v0 === 'string' && v0.trim() === '')) return v0;
      const x = (lt - t0) / Math.max(t1 - t0, 1e-6);
      return a + (b - a) * easeFn(e0)(x);
    }
  }
  return k[k.length - 1][1];
}

export function getKeyframes(c: Clip): Keyframes {
  const k = c.keyframes;
  return k && typeof k === 'object' && !Array.isArray(k) ? (k as Keyframes) : {};
}

export function getKeys(c: Clip, prop: string): Key[] {
  const keys = getKeyframes(c)[prop];
  return Array.isArray(keys) ? sorted(keys.filter((k) => Array.isArray(k) && Number.isFinite(Number(k[0]))).map((k) => [Number(k[0]), k[1], k[2]] as Key)) : [];
}

function withKeys(c: Clip, prop: string, keys: Key[]): Clip {
  const all = { ...getKeyframes(c) };
  if (keys.length) all[prop] = sorted(keys);
  else delete all[prop];
  const next: Clip = { ...c };
  if (Object.keys(all).length) next.keyframes = all;
  else delete next.keyframes;
  return next;
}

const SAME_T = 1e-3;

/** Add a key, or replace the value of the key at the same time (keeps its ease). */
export function setKey(c: Clip, prop: string, t: number, value: KeyValue, ease?: Ease): Clip {
  const tt = r4(Math.max(0, t));
  const keys = getKeys(c, prop);
  const i = keys.findIndex((k) => Math.abs(k[0] - tt) < SAME_T);
  if (i >= 0) keys[i] = [keys[i][0], value, ease ?? keys[i][2] ?? 'linear'];
  else keys.push([tt, value, ease ?? 'linear']);
  return withKeys(c, prop, keys);
}

export function removeKey(c: Clip, prop: string, t: number): Clip {
  return withKeys(c, prop, getKeys(c, prop).filter((k) => Math.abs(k[0] - t) >= SAME_T));
}

/** Move the key at time `from` to `to` (a key already at `to` is replaced). */
export function moveKey(c: Clip, prop: string, from: number, to: number): Clip {
  const keys = getKeys(c, prop);
  const k = keys.find((x) => Math.abs(x[0] - from) < SAME_T);
  if (!k) return c;
  const tt = r4(Math.max(0, to));
  const rest = keys.filter((x) => x !== k && Math.abs(x[0] - tt) >= SAME_T);
  return withKeys(c, prop, [...rest, [tt, k[1], k[2]]]);
}

export function setEase(c: Clip, prop: string, t: number, ease: Ease): Clip {
  return withKeys(c, prop, getKeys(c, prop).map((k) => (Math.abs(k[0] - t) < SAME_T ? [k[0], k[1], ease] : k)));
}

/**
 * Keep keys anchored in absolute time when the clip start moves by `delta` (trim start, split): every key time
 * shifts by -delta. Keys that fall before the new start are dropped, except the last one before it, which is kept
 * at 0 so the value at the new start stays what it was.
 */
export function rebaseKeys(c: Clip, delta: number): Clip {
  c = rebaseMedia(c, delta); // a media clip keeps showing the same moment of its file
  const kf = getKeyframes(c);
  if (!delta || !Object.keys(kf).length) return c;
  let next = c;
  for (const prop of Object.keys(kf)) {
    const keys = getKeys(c, prop);
    if (!keys.length) continue;
    const valueAtNewStart = keyValue(keys, delta);
    const moved: Key[] = keys.map((k) => [r4(k[0] - delta), k[1], k[2]] as Key).filter((k) => k[0] >= 0);
    if (!moved.length || moved[0][0] > 0) moved.unshift([0, valueAtNewStart, keys.filter((k) => k[0] <= delta).pop()?.[2] ?? 'linear']);
    next = withKeys(next, prop, moved);
  }
  return next;
}

/** All keys of the given props in [t0, t1] (clip-local), for copy. */
export function copyKeys(c: Clip, props: string[], t0 = 0, t1 = Infinity): { prop: string; keys: Key[] }[] {
  return props.map((prop) => ({ prop, keys: getKeys(c, prop).filter((k) => k[0] >= t0 - SAME_T && k[0] <= t1 + SAME_T) })).filter((x) => x.keys.length);
}

/** Paste copied keys so the earliest lands at clip-local time `at`. */
export function pasteKeys(c: Clip, copied: { prop: string; keys: Key[] }[], at: number): Clip {
  const first = Math.min(...copied.flatMap((x) => x.keys.map((k) => k[0])));
  let next = c;
  for (const { prop, keys } of copied) for (const k of keys) next = setKey(next, prop, at + (k[0] - first), k[1], k[2]);
  return next;
}

/** Effective opacity at clip-local time lt: opacity (or its keys) x fade in x fade out - like the engine. */
export function clipOpacity(c: Clip, lt: number): number {
  const keys = getKeys(c, 'opacity');
  const base = Number(c.opacity ?? 1);
  let a = keys.length ? Number(keyValue(keys, lt)) : Number.isFinite(base) ? base : 1;
  const fi = Number(c.fade_in ?? 0) || 0;
  const fo = Number(c.fade_out ?? 0) || 0;
  const d = c.end - c.start;
  if (fi > 0) a *= Math.min(1, lt / fi);
  if (fo > 0) a *= Math.min(1, (d - lt) / fo);
  return Math.max(0, Math.min(1, a));
}

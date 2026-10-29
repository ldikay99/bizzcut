// Pure maths of the live soundtrack (no WebAudio here, unit-tested in web/test/soundtrack.test.ts): edit time <->
// AudioContext time, which stem chunks and sound effects to start for a playhead, the voice gain curve as ramp points,
// drift, and what the beds (Voice / Music / SFX mute and volume) change relative to the stem being played.
import type { Plan } from '../../api/types';
import type { SoundEvent } from './events';
import { planTracks } from './events';

export interface StemChunk {
  file: string;
  /** edit time (s) of its first sample */
  start: number;
  frames: number;
}

/** The engine's stem manifest (studio/soundtrack.py build()). */
export interface StemManifest {
  format: number;
  duration: number;
  sr: number;
  chunk: number;
  chunks: StemChunk[];
  lufs: number;
  true_peak: number;
  target: number;
  ceiling: number;
  voice_gain_db: number | null;
  voice_muted: boolean;
  curve_rate: number;
  /** dB, voice part of the export / cut audio, every 1 / curve_rate s */
  voice_curve: number[];
  /** dB, glue x level gain the whole mix got, every 1 / curve_rate s */
  bus_curve: number[];
  has_music: boolean;
  has_sfx: boolean;
  has_media: boolean;
  events: SoundEvent[];
  sfx_bus_db: number;
  /** bed volumes baked into the stem, dB (null = muted) */
  beds?: { voice: number | null; music: number | null; sfx: number | null };
  timings?: Record<string, number>;
}

/** Where the stem is on the AudioContext clock: edit time `t` sounds at context time `ctx`, advancing at `rate`. */
export interface Anchor {
  ctx: number;
  t: number;
  rate: number;
}

export const ctxTimeOf = (editT: number, a: Anchor) => a.ctx + (editT - a.t) / a.rate;
export const editTimeOf = (ctxT: number, a: Anchor) => a.t + (ctxT - a.ctx) * a.rate;
/** + = the sound is ahead of the picture */
export const driftOf = (a: Anchor, ctxNow: number, playheadT: number) => editTimeOf(ctxNow, a) - playheadT;

/** index of the chunk holding edit time t (-1 before the first / past the end) */
export function chunkAt(chunks: StemChunk[], sr: number, t: number): number {
  let lo = 0;
  let hi = chunks.length - 1;
  if (hi < 0 || t < chunks[0]!.start) return -1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (chunks[mid]!.start <= t + 1e-9) lo = mid;
    else hi = mid - 1;
  }
  const c = chunks[lo]!;
  return t < c.start + c.frames / sr ? lo : -1;
}

export interface ChunkStart {
  index: number;
  /** context time to start at */
  when: number;
  /** seconds into the chunk */
  offset: number;
}

/**
 * Chunk starts for playing from edit time `t` (anchor `a`) up to edit time `until`: the chunk under the playhead from
 * its offset, then each next one exactly where the previous ends (gapless: start times come from sample counts).
 */
export function chunkStarts(chunks: StemChunk[], sr: number, a: Anchor, t: number, until: number): ChunkStart[] {
  const out: ChunkStart[] = [];
  let i = chunkAt(chunks, sr, t);
  if (i < 0) {
    i = chunks.findIndex((c) => c.start > t);
    if (i < 0) return out;
  }
  for (; i < chunks.length; i++) {
    const c = chunks[i]!;
    if (c.start > until) break;
    const offset = Math.max(0, t - c.start);
    if (offset >= c.frames / sr) continue;
    out.push({ index: i, when: ctxTimeOf(c.start + offset, a), offset });
  }
  return out;
}

/** Sound effects to start for edit times [t0, t1): each with its context time and how far into it (already sounding). */
export function effectStarts(events: SoundEvent[], lengthOf: (e: SoundEvent) => number, a: Anchor, t0: number, t1: number) {
  const out: { event: SoundEvent; when: number; offset: number }[] = [];
  for (const e of events) {
    const start = e[0];
    const len = lengthOf(e);
    if (start >= t1 || start + len <= t0) continue;
    const offset = Math.max(0, t0 - start);
    out.push({ event: e, when: ctxTimeOf(start + offset, a), offset });
  }
  return out;
}

/** Ramp points [context time, linear gain] of a dB curve (values at the centres of 1 / rate windows) for edit [t0, t1]. */
export function curvePoints(curve: number[], rate: number, a: Anchor, t0: number, t1: number): [number, number][] {
  if (!curve.length) return [];
  const out: [number, number][] = [];
  const i0 = Math.max(0, Math.floor(t0 * rate - 0.5));
  const i1 = Math.min(curve.length - 1, Math.ceil(t1 * rate - 0.5));
  for (let i = i0; i <= i1; i++) out.push([ctxTimeOf((i + 0.5) / rate, a), 10 ** (curve[i]! / 20)]);
  return out;
}

/** dB value of a curve at edit time t (linear between window centres, like the ramps) */
export function curveAt(curve: number[], rate: number, t: number): number {
  if (!curve.length) return 0;
  const x = t * rate - 0.5;
  const i = Math.floor(x);
  if (i < 0) return curve[0]!;
  if (i >= curve.length - 1) return curve[curve.length - 1]!;
  const f = x - i;
  return curve[i]! * (1 - f) + curve[i + 1]! * f;
}

const on = (v: unknown) => v === true || ['1', 'true', 'yes'].includes(String(v).toLowerCase());

/** dB of an audio bed in a plan (null = muted) - the engine's bed_db */
export function bedDb(plan: Plan, bed: 'voice' | 'music' | 'sfx'): number | null {
  const e = planTracks(plan)[bed] ?? {};
  if (on(e.mute)) return null;
  const g = Number(e.gain_db ?? 0);
  return Number.isFinite(g) ? g : 0;
}

/**
 * Live gains (linear) on top of a stem for the plan as it is now, so a bed's mute / volume is heard at once:
 * the stem has its own bed volumes baked in (manifest.beds), the difference is applied live until the new stem.
 * A bed the stem does not have (music muted when it was made) cannot be brought back live: 0 until the new stem.
 */
export function bedGains(plan: Plan, man: Pick<StemManifest, 'beds' | 'voice_muted' | 'has_music'> | null): { voice: number; bed: number; fx: number } {
  const beds = man?.beds ?? { voice: 0, music: 0, sfx: 0 };
  /** now vs baked in: muted now -> 0; not in the stem (it was muted) -> 1 (nothing to scale) */
  const rel = (now: number | null, then: number | null) => (now === null ? 0 : then === null ? 1 : 10 ** ((now - then) / 20));
  const voice = rel(bedDb(plan, 'voice'), man?.voice_muted ? null : beds.voice);
  const bed = rel(bedDb(plan, 'music'), beds.music);
  const fx = rel(bedDb(plan, 'sfx'), beds.sfx);
  return { voice, bed, fx };
}

/** Bounded LRU of decoded / fetched items by byte size. */
export class ByteLru<V> {
  private map = new Map<string, { v: V; bytes: number }>();
  private total = 0;
  constructor(private max: number) {}
  get(k: string): V | undefined {
    const e = this.map.get(k);
    if (!e) return undefined;
    this.map.delete(k);
    this.map.set(k, e);
    return e.v;
  }
  set(k: string, v: V, bytes: number, keep?: (k: string) => boolean) {
    const old = this.map.get(k);
    if (old) this.total -= old.bytes;
    this.map.delete(k);
    this.map.set(k, { v, bytes });
    this.total += bytes;
    for (const [key, e] of this.map) {
      if (this.total <= this.max) break;
      if (key === k || keep?.(key)) continue;
      this.map.delete(key);
      this.total -= e.bytes;
    }
  }
  has(k: string) {
    return this.map.has(k);
  }
  get bytes() {
    return this.total;
  }
  get size() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
    this.total = 0;
  }
}

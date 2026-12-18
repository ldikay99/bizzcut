import type { Clip, Word } from '../api/types';
import { lowerBound } from './time';

export type SnapKind = 'playhead' | 'clip' | 'cut' | 'word' | 'loop' | 'zero';

export interface SnapTargets {
  /** sorted ascending */
  times: Float64Array;
  kinds: SnapKind[];
}

export interface SnapSources {
  playhead?: number | null;
  clips?: Clip[];
  /** clip ids that are being dragged: their edges are not targets */
  exclude?: Set<string>;
  cuts?: number[];
  words?: Word[];
  loop?: { in: number; out: number } | null;
  includeZero?: boolean;
  /** which kinds to use; default all */
  kinds?: Partial<Record<SnapKind, boolean>>;
}

const PRIORITY: Record<SnapKind, number> = { playhead: 0, cut: 1, clip: 2, loop: 3, zero: 4, word: 5 };

/** Collect every snap point once per gesture (O(n log n)); queries are then O(log n). */
export function buildSnapTargets(src: SnapSources): SnapTargets {
  const on = (k: SnapKind) => src.kinds?.[k] !== false;
  const pts: { t: number; k: SnapKind }[] = [];
  if (on('playhead') && src.playhead != null) pts.push({ t: src.playhead, k: 'playhead' });
  if (on('zero') && src.includeZero !== false) pts.push({ t: 0, k: 'zero' });
  if (on('cut')) for (const t of src.cuts ?? []) pts.push({ t, k: 'cut' });
  if (on('loop') && src.loop) pts.push({ t: src.loop.in, k: 'loop' }, { t: src.loop.out, k: 'loop' });
  if (on('clip'))
    for (const c of src.clips ?? []) {
      if (src.exclude?.has(c.id)) continue;
      pts.push({ t: c.start, k: 'clip' }, { t: c.end, k: 'clip' });
    }
  if (on('word'))
    for (const w of src.words ?? []) {
      pts.push({ t: w.s, k: 'word' }, { t: w.e, k: 'word' });
    }
  pts.sort((a, b) => a.t - b.t || PRIORITY[a.k] - PRIORITY[b.k]);
  return { times: Float64Array.from(pts, (p) => p.t), kinds: pts.map((p) => p.k) };
}

export interface SnapHit {
  t: number;
  kind: SnapKind;
  dist: number;
}

/** Nearest target within `threshold` seconds; ties go to the higher priority kind (playhead > cut > clip...). */
export function nearestTarget(targets: SnapTargets, t: number, threshold: number): SnapHit | null {
  const { times, kinds } = targets;
  if (!times.length || threshold <= 0) return null;
  let i = lowerBound(times, t - threshold);
  let best: SnapHit | null = null;
  for (; i < times.length && times[i] <= t + threshold; i++) {
    const dist = Math.abs(times[i] - t);
    const k = kinds[i];
    if (
      !best ||
      dist < best.dist - 1e-9 ||
      (Math.abs(dist - best.dist) <= 1e-9 && PRIORITY[k] < PRIORITY[best.kind])
    )
      best = { t: times[i], kind: k, dist };
  }
  return best;
}

/** Snap a single time (playhead scrub, trim edge, marker). */
export function snapTime(targets: SnapTargets | null, t: number, threshold: number): { t: number; hit: SnapHit | null } {
  if (!targets) return { t, hit: null };
  const hit = nearestTarget(targets, t, threshold);
  return hit ? { t: hit.t, hit } : { t, hit: null };
}

/**
 * Snap a moving range [start, end] shifted by delta: either edge may snap; the closer one wins.
 * Returns the adjusted delta.
 */
export function snapMoveDelta(
  targets: SnapTargets | null,
  start: number,
  end: number,
  delta: number,
  threshold: number,
): { delta: number; hit: SnapHit | null; edge: 'start' | 'end' | null } {
  if (!targets) return { delta, hit: null, edge: null };
  const a = nearestTarget(targets, start + delta, threshold);
  const b = nearestTarget(targets, end + delta, threshold);
  if (a && (!b || a.dist <= b.dist)) return { delta: a.t - start, hit: a, edge: 'start' };
  if (b) return { delta: b.t - end, hit: b, edge: 'end' };
  return { delta, hit: null, edge: null };
}

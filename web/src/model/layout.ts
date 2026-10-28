import type { Clip, TrackId } from '../api/types';
import { TRACKS } from './tracks';

export interface LaneLayout {
  track: TrackId;
  clips: Clip[];
  /** row of each clip id (overlapping clips stack) */
  rows: Map<string, number>;
  rowCount: number;
}

/** Greedy interval packing: each clip goes into the first row whose last clip ends before it starts. */
export function packRows(clips: Clip[]): { rows: Map<string, number>; rowCount: number } {
  const sorted = clips.slice().sort((a, b) => a.start - b.start || a.end - b.end || (a.id < b.id ? -1 : 1));
  const ends: number[] = [];
  const rows = new Map<string, number>();
  for (const c of sorted) {
    let r = ends.findIndex((e) => e <= c.start + 1e-6);
    if (r < 0) {
      r = ends.length;
      ends.push(c.end);
    } else ends[r] = c.end;
    rows.set(c.id, r);
  }
  return { rows, rowCount: Math.max(1, ends.length) };
}

export function layoutLanes(effects: Clip[]): LaneLayout[] {
  const by = new Map<TrackId, Clip[]>(TRACKS.map((t) => [t.id, []]));
  for (const c of effects) (by.get(c.track) ?? by.get('overlay')!).push(c);
  return TRACKS.map((t) => {
    const clips = by.get(t.id)!.sort((a, b) => a.start - b.start);
    const { rows, rowCount } = packRows(clips);
    return { track: t.id, clips, rows, rowCount };
  });
}

/** Index of clips sorted by start with a running max of ends, for O(log n + k) range queries. */
export interface RangeIndex {
  clips: Clip[];
  starts: Float64Array;
  maxEnd: Float64Array;
}

export function buildRangeIndex(clips: Clip[]): RangeIndex {
  const sorted = clips.slice().sort((a, b) => a.start - b.start);
  const starts = new Float64Array(sorted.length);
  const maxEnd = new Float64Array(sorted.length);
  let m = -Infinity;
  sorted.forEach((c, i) => {
    starts[i] = c.start;
    m = Math.max(m, c.end);
    maxEnd[i] = m;
  });
  return { clips: sorted, starts, maxEnd };
}

/** Clips intersecting [t0, t1). */
export function queryRange(ix: RangeIndex, t0: number, t1: number): Clip[] {
  const out: Clip[] = [];
  const n = ix.clips.length;
  // first index whose running max end exceeds t0 (maxEnd is non-decreasing)
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ix.maxEnd[mid] <= t0) lo = mid + 1;
    else hi = mid;
  }
  for (let i = lo; i < n && ix.starts[i] < t1; i++) {
    const c = ix.clips[i];
    if (c.end > t0) out.push(c);
  }
  return out;
}

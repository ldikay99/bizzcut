// "Fill from the video": good, distinct frames of the cut for card effects (refs, orbit, carousel...), picked without
// any manual work. Candidates come from the shots of the edit - the jump cuts of the cut (timeline.cuts) and the
// camera shots of the analysis (analysis.shots, source time, mapped through the kept segments) - one frame per shot
// (two more inside long shots), longest shots first, frames inside the effect's own clip last (the viewer is already
// looking at those). Near-duplicates (a talking head across jump cuts) are then dropped by comparing small grey
// signatures of the frames.
import type { TimelineSegment } from '../api/types';

export interface Candidate {
  t: number;
  /** higher = tried first (length of its shot) */
  weight: number;
}

export interface CandidateInput {
  duration: number;
  /** edit-time jump cuts of the cut */
  cuts?: number[];
  /** kept segments (source -> edit time) */
  segments?: TimelineSegment[];
  /** analysis shots, source time */
  shots?: { s: number; e: number }[];
  /** the effect's own clip [start, end] (edit time): its frames are used last */
  avoid?: [number, number] | null;
  fps?: number;
}

/** source time -> edit time through the kept segments (null when that moment was cut out) */
export function srcToEdit(segments: TimelineSegment[], s: number): number | null {
  for (const g of segments) if (s >= g.src_start - 1e-6 && s < g.src_end) return g.out_start + (s - g.src_start);
  return null;
}

export function frameCandidates({ duration, cuts = [], segments = [], shots = [], avoid = null, fps = 30 }: CandidateInput): Candidate[] {
  if (!(duration > 0)) return [];
  const marks = [0, duration, ...cuts];
  for (const sh of shots) for (const s of [sh.s, sh.e]) {
    const t = segments.length ? srcToEdit(segments, s) : s;
    if (t !== null) marks.push(t);
  }
  const b = marks.filter((t) => t >= 0 && t <= duration).sort((x, y) => x - y);
  const edges: number[] = [];
  for (const t of b) if (!edges.length || t - edges[edges.length - 1] >= 0.25) edges.push(t);
  if (duration - edges[edges.length - 1] > 1e-6) edges.push(duration);
  const snap = (t: number) => Math.round(((Math.floor(t * fps) + 0.5) / fps) * 100) / 100;
  const out: Candidate[] = [];
  for (let i = 0; i + 1 < edges.length; i++) {
    const a = edges[i];
    const len = edges[i + 1] - a;
    if (len < 0.4) continue;
    out.push({ t: snap(a + len * 0.5), weight: len });
    if (len > 4) out.push({ t: snap(a + len * 0.2), weight: len * 0.6 }, { t: snap(a + len * 0.8), weight: len * 0.6 });
  }
  const inside = (t: number) => !!avoid && t >= avoid[0] - 0.2 && t <= avoid[1] + 0.2;
  return out.map((c) => (inside(c.t) ? { ...c, weight: c.weight * 0.01 } : c)).sort((x, y) => y.weight - x.weight || x.t - y.t);
}

/** mean absolute difference of two frame signatures (0-255) */
export function sigDistance(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.min(a.length, b.length);
  if (!n) return 0;
  let s = 0;
  for (let i = 0; i < n; i++) s += Math.abs(a[i] - b[i]);
  return s / n;
}

/**
 * Up to n distinct candidates, in time order: greedy by weight, a frame is kept when it differs enough from every kept
 * one (signature distance >= minDist); when that leaves too few, the bar is halved, then any unused frame fills up.
 * `sigs[i]` is the signature of candidates[i] (null = not available: never counted as a duplicate).
 */
export function pickDistinct(cands: Candidate[], sigs: (ArrayLike<number> | null)[], n: number, minDist = 16): number[] {
  const chosen: number[] = [];
  for (const bar of [minDist, minDist / 2, -1]) {
    for (let i = 0; i < cands.length && chosen.length < n; i++) {
      if (chosen.includes(i)) continue;
      const s = sigs[i];
      if (bar >= 0 && s && chosen.some((j) => sigs[j] && sigDistance(s, sigs[j]!) < bar)) continue;
      if (chosen.some((j) => Math.abs(cands[j].t - cands[i].t) < 0.05)) continue;
      chosen.push(i);
    }
    if (chosen.length >= n) break;
  }
  return chosen.map((i) => cands[i].t).sort((a, b) => a - b);
}

/** how many pictures an effect shows: the spec's `slots` (a number, or the key of its count param read from the clip) */
export function slotCount(slots: unknown, clip: Record<string, unknown>, fallback = 6): number {
  if (typeof slots === 'number' && slots > 0) return Math.round(slots);
  if (typeof slots === 'string') {
    const v = Number(clip[slots]);
    if (Number.isFinite(v) && v > 0) return Math.min(24, Math.round(v));
  }
  return fallback;
}

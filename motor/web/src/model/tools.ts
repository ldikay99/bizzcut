// Pure editing operations behind the timeline tools and the editor shortcuts (CONTRACT "Base video and audio as
// editable pieces" for the footage; effect clips live in plan.effects). Every function returns new objects and never
// mutates its input; the state layer turns each result into ONE undo step.
import type { Clip, Edl, EffectSpec, Plan, TrackId } from '../api/types';
import type { EdlChange, Piece } from './edl';
import { layoutEdl } from './edl';
import { shiftClip } from './plan';
import { trimClip } from './ops';
import type { OpsContext } from './ops';
import { DEFAULT_FPS, clamp, r4 } from './time';

const EPS = 1e-6;

type Span = [number, number];

/** Union of intervals (sorted, merged). */
export function unionSpans(spans: Span[]): Span[] {
  const s = spans.filter(([a, b]) => b > a + EPS).sort((x, y) => x[0] - y[0]);
  const out: Span[] = [];
  for (const [a, b] of s) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + EPS) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** `a` minus `b` (both unions). */
export function subtractSpans(a: Span[], b: Span[]): Span[] {
  const out: Span[] = [];
  for (const [s0, e0] of a) {
    let cur = s0;
    for (const [s1, e1] of b) {
      if (e1 <= cur + EPS || s1 >= e0 - EPS) continue;
      if (s1 > cur + EPS) out.push([cur, s1]);
      cur = Math.max(cur, e1);
    }
    if (e0 > cur + EPS) out.push([cur, e0]);
  }
  return out;
}

/** How much of `spans` lies before time t. */
function lengthBefore(spans: Span[], t: number): number {
  let n = 0;
  for (const [a, b] of spans) {
    if (a >= t - EPS) break;
    n += Math.min(b, t) - a;
  }
  return n;
}

/**
 * Ripple delete: remove the clips and pull the later clips of each of their rows in by the empty space the removal
 * left (space still covered by another clip of the row is not closed, so nothing ever overlaps).
 */
export function rippleDeleteClips(plan: Plan, ids: string[], catalog?: Map<string, EffectSpec>): Plan {
  const del = new Set(ids);
  const gone = plan.effects.filter((c) => del.has(c.id));
  if (!gone.length) return plan;
  const keep = plan.effects.filter((c) => !del.has(c.id));
  const freed = new Map<TrackId, Span[]>();
  for (const row of new Set(gone.map((c) => c.track))) {
    const removed = unionSpans(gone.filter((c) => c.track === row).map((c) => [c.start, c.end]));
    const covered = unionSpans(keep.filter((c) => c.track === row).map((c) => [c.start, c.end]));
    freed.set(row, subtractSpans(removed, covered));
  }
  const effects = keep.map((c) => {
    const f = freed.get(c.track);
    if (!f?.length) return c;
    const d = lengthBefore(f, c.start + EPS);
    return d > EPS ? shiftClip(c, -r4(d), catalog?.get(c.fx)) : c;
  });
  return { ...plan, effects };
}

/**
 * Ripple trim of an effect clip: the edge goes to `t` (same limits as a plain trim) and the clips that start at or
 * after the clip's old end on its row move by the same amount (an end edge) - they follow the edit like an NLE.
 */
export function rippleTrimClip(plan: Plan, id: string, edge: 'start' | 'end', t: number, ctx: OpsContext): Plan {
  const c = plan.effects.find((x) => x.id === id);
  if (!c) return plan;
  // the clips after it must not stop the trim: take them out, trim, then shift them
  const after = plan.effects.filter((o) => o.id !== id && o.track === c.track && o.start >= c.end - EPS);
  const afterIds = new Set(after.map((o) => o.id));
  const bare: Plan = { ...plan, effects: plan.effects.filter((o) => !afterIds.has(o.id)) };
  const trimmed = trimClip(bare, id, edge, t, { ...ctx, duration: Math.max(ctx.duration, ...plan.effects.map((o) => o.end)) });
  const nc = trimmed.effects.find((x) => x.id === id)!;
  // a start edge keeps the clip's end in place in an NLE ripple: the clip and everything after slide back
  let delta: number;
  let shiftSelf = 0;
  if (edge === 'end') delta = nc.end - c.end;
  else {
    delta = -(nc.start - c.start);
    shiftSelf = c.start - nc.start;
  }
  delta = r4(delta);
  const hi = ctx.duration;
  const maxEnd = Math.max(0, ...after.map((o) => o.end));
  if (delta > 0 && after.length && maxEnd + delta > hi) delta = r4(Math.max(0, hi - maxEnd));
  const effects: Clip[] = [];
  for (const o of plan.effects) {
    if (o.id === id) {
      const self = trimmed.effects.find((x) => x.id === id)!;
      effects.push(shiftSelf ? shiftClip(self, r4(shiftSelf), ctx.catalog?.get(self.fx)) : self);
    } else if (afterIds.has(o.id)) {
      effects.push(delta ? shiftClip(o, delta, ctx.catalog?.get(o.fx)) : o);
    } else effects.push(o);
  }
  return { ...plan, effects };
}

/** The clip on the same row whose edge touches `id`'s `edge` (within one frame), for a rolling edit. */
export function rollNeighbour(plan: Plan, id: string, edge: 'start' | 'end', fps = DEFAULT_FPS): Clip | null {
  const c = plan.effects.find((x) => x.id === id);
  if (!c) return null;
  const tol = 1 / fps + EPS;
  const at = edge === 'end' ? c.end : c.start;
  const cands = plan.effects.filter((o) => o.id !== id && o.track === c.track && Math.abs((edge === 'end' ? o.start : o.end) - at) <= tol);
  return cands.sort((a, b) => Math.abs((edge === 'end' ? a.start : a.end) - at) - Math.abs((edge === 'end' ? b.start : b.end) - at))[0] ?? null;
}

/**
 * Rolling edit between two clips: the edit point between `id` and its touching neighbour moves to `t`; one clip gets
 * longer, the other shorter, nothing else moves. Without a neighbour it is a plain trim.
 */
export function rollClips(plan: Plan, id: string, edge: 'start' | 'end', t: number, ctx: OpsContext): Plan {
  const c = plan.effects.find((x) => x.id === id);
  if (!c) return plan;
  const n = rollNeighbour(plan, id, edge, ctx.fps);
  if (!n) return trimClip(plan, id, edge, t, ctx);
  const min = 1 / (ctx.fps ?? DEFAULT_FPS);
  const [left, right] = edge === 'end' ? [c, n] : [n, c];
  const at = r4(clamp(Math.round(t * (ctx.fps ?? DEFAULT_FPS)) / (ctx.fps ?? DEFAULT_FPS), left.start + min, right.end - min));
  // free both edges from each other first (exclusive rows stop a trim at the neighbour)
  let p = plan;
  const leftFirst = at > left.end;
  if (leftFirst) {
    p = trimClip(p, right.id, 'start', at, ctx);
    p = trimClip(p, left.id, 'end', at, ctx);
  } else {
    p = trimClip(p, left.id, 'end', at, ctx);
    p = trimClip(p, right.id, 'start', at, ctx);
  }
  return p;
}

/** Track select forward: what lies at or after `t` on one row, or on every row (and the footage pieces). */
export function selectForward(plan: Plan, pieces: Piece[], t: number, row: TrackId | 'pieces' | null): string[] {
  const clips = plan.effects.filter((c) => c.end > t + EPS && (row === null || c.track === row)).map((c) => c.id);
  const ps = row === null || row === 'pieces' ? pieces.filter((p) => p.outEnd > t + EPS).map((p) => `piece:${p.index}`) : [];
  return row === 'pieces' ? ps : [...clips, ...ps];
}

/** Every edit point: piece boundaries, clip edges, 0 and the end (sorted, unique to the millisecond). */
export function editPoints(plan: Plan, pieces: Piece[], end: number): number[] {
  const pts = [0, end];
  for (const p of pieces) pts.push(p.outStart, p.outEnd);
  for (const c of plan.effects) pts.push(c.start, c.end);
  return [...new Set(pts.filter((x) => x >= 0 && x <= end + EPS).map((x) => Math.round(x * 1000) / 1000))].sort((a, b) => a - b);
}

export function nextEditPoint(points: number[], t: number, dir: 1 | -1): number | null {
  if (dir > 0) return points.find((p) => p > t + 1e-3) ?? null;
  for (let i = points.length - 1; i >= 0; i--) if (points[i] < t - 1e-3) return points[i];
  return null;
}

/** Shift+click range on a row: every clip of the row between the anchor and the clicked one (by time). */
export function rowRange(plan: Plan, anchorId: string, id: string): string[] {
  const a = plan.effects.find((c) => c.id === anchorId);
  const b = plan.effects.find((c) => c.id === id);
  if (!a || !b || a.track !== b.track) return b ? [b.id] : [];
  const lo = Math.min(a.start, b.start);
  const hi = Math.max(a.start, b.start);
  return plan.effects.filter((c) => c.track === b.track && c.start >= lo - EPS && c.start <= hi + EPS).map((c) => c.id);
}

const identity = (edl: Edl) => edl.segments.map((_, i) => i);
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Rolling edit between Video pieces i and i+1 (`edge` of piece i: 'end'; of piece i+1: 'start'): the edit moves by
 * `delta` seconds; piece i ends later in the source, piece i+1 starts later, the total length stays the same and
 * everything else keeps its place.
 */
export function rollPieces(edl: Edl, i: number, edge: 'start' | 'end', delta: number, sourceDuration: number, fps = edl.fps ?? DEFAULT_FPS): EdlChange {
  const left = edge === 'end' ? i : i - 1;
  const right = left + 1;
  const a = edl.segments[left];
  const b = edl.segments[right];
  // a gap between them: they do not touch, there is no edit point to roll
  if (!a || !b || Number(b.gap_before ?? 0) > 0) return { edl, lineage: identity(edl) };
  const min = 1 / fps;
  const lo =Math.max(-(a.end - a.start - min), -b.start);
  const hi = Math.min(b.end - b.start - min, Math.max(0, sourceDuration - a.end));
  const d = Math.round(clamp(delta, lo, hi) * fps) / fps;
  if (Math.abs(d) < EPS) return { edl, lineage: identity(edl) };
  const segments = edl.segments.slice();
  segments[left] = { ...a, end: r3(a.end + d) };
  segments[right] = { ...b, start: r3(b.start + d) };
  return { edl: { ...edl, segments }, lineage: identity(edl) };
}

/** Slip a Video piece: same slot and length in the edit, another part of the source (`delta` > 0 = later). */
export function slipPiece(edl: Edl, i: number, delta: number, sourceDuration: number, fps = edl.fps ?? DEFAULT_FPS): EdlChange {
  const s = edl.segments[i];
  if (!s) return { edl, lineage: identity(edl) };
  const len = s.end - s.start;
  const d = Math.round(clamp(delta, -s.start, Math.max(0, sourceDuration - s.end)) * fps) / fps;
  if (Math.abs(d) < EPS || len <= 0) return { edl, lineage: identity(edl) };
  const segments = edl.segments.slice();
  segments[i] = { ...s, start: r3(s.start + d), end: r3(s.end + d) };
  return { edl: { ...edl, segments }, lineage: identity(edl) };
}

/** The piece under edit time t (a boundary belongs to the piece that starts there). */
export function pieceAt(pieces: Piece[], t: number): Piece | null {
  return pieces.find((p) => p.outStart <= t + EPS && t < p.outEnd - EPS) ?? null;
}

export { layoutEdl };

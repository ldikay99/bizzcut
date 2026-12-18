// Pure clip operations on a plan. Every function returns a new plan (unchanged clips keep their identity, so
// memoised views only re-render what moved) and never mutates its input.
import type { Clip, EffectSpec, ParamValue, Plan, Template, TrackId, TrackKind } from '../api/types';
import { canMoveToTrack, trackDef, trackForFx } from './tracks';
import { addRow, defaultRow, roomyRow } from './rows';
import { newClipId, shiftClip } from './plan';
import { rebaseKeys } from './keyframes';
import { DEFAULT_FPS, clamp, quantize, r4 } from './time';

export interface OpsContext {
  catalog?: Map<string, EffectSpec>;
  /** timeline length in seconds (clips are kept inside [0, duration]) */
  duration: number;
  fps?: number;
}

const EPS = 1e-6;

export function minDuration(ctx: OpsContext): number {
  return 1 / (ctx.fps ?? DEFAULT_FPS);
}

function idSet(plan: Plan): Set<string> {
  return new Set(plan.effects.map((c) => c.id));
}

/** Clips of one lane, excluding some ids, sorted by start. */
export function laneClips(plan: Plan, track: TrackId, exclude?: Set<string>): Clip[] {
  return plan.effects.filter((c) => c.track === track && !exclude?.has(c.id)).sort((a, b) => a.start - b.start);
}

/** Merge occupied intervals of sorted clips. */
function occupied(others: Clip[]): [number, number][] {
  const out: [number, number][] = [];
  for (const c of others) {
    const last = out[out.length - 1];
    if (last && c.start <= last[1] + EPS) last[1] = Math.max(last[1], c.end);
    else out.push([c.start, c.end]);
  }
  return out;
}

/** Free gaps of a lane inside [lo, hi]. */
export function freeGaps(others: Clip[], lo: number, hi: number): [number, number][] {
  const gaps: [number, number][] = [];
  let cur = lo;
  for (const [a, b] of occupied(others)) {
    if (b <= lo) continue;
    if (a >= hi) break;
    if (a > cur + EPS) gaps.push([cur, Math.min(a, hi)]);
    cur = Math.max(cur, b);
  }
  if (hi > cur + EPS) gaps.push([cur, hi]);
  return gaps;
}

/**
 * Where a clip of length `dur` wanting to start at `start` can go in an exclusive lane: the nearest position
 * inside a gap wide enough for it, or null when no gap fits.
 */
export function fitInLane(others: Clip[], start: number, dur: number, lo: number, hi: number): number | null {
  let best: number | null = null;
  for (const [g0, g1] of freeGaps(others, lo, hi)) {
    if (g1 - g0 + EPS < dur) continue;
    const s = clamp(start, g0, g1 - dur);
    if (best === null || Math.abs(s - start) < Math.abs(best - start)) best = s;
  }
  return best;
}

function overlapsAny(others: Clip[], s: number, e: number): boolean {
  return others.some((o) => o.start < e - EPS && o.end > s + EPS);
}

export interface MoveResult {
  plan: Plan;
  delta: number;
  track: TrackId | null;
  ok: boolean;
}

/**
 * Move clips by `delta` seconds, optionally into another (compatible) lane.
 * - The group stays inside [0, duration].
 * - Exclusive lanes (camera, captions, transitions) never get overlaps: a single clip jumps to the nearest gap
 *   that fits it; a group is stopped against its neighbours.
 */
export function moveClips(
  plan: Plan,
  ids: string[],
  delta: number,
  ctx: OpsContext,
  opts: { targetTrack?: TrackId | null; quantize?: boolean } = {},
): MoveResult {
  const sel = new Set(ids);
  const moving = plan.effects.filter((c) => sel.has(c.id));
  if (!moving.length) return { plan, delta: 0, track: null, ok: false };
  let target: TrackId | null = null;
  if (opts.targetTrack && moving.every((c) => c.track === moving[0].track) && moving[0].track !== opts.targetTrack) {
    if (moving.every((c) => canMoveToTrack(c.track, opts.targetTrack!))) target = opts.targetTrack;
  }
  const minStart = Math.min(...moving.map((c) => c.start));
  const maxEnd = Math.max(...moving.map((c) => c.end));
  const hi = Math.max(ctx.duration, maxEnd);
  let d = clamp(delta, -minStart, hi - maxEnd);
  // whole-frame steps: off-grid clips (and their time params, e.g. `at` on a cut) keep their alignment
  if (opts.quantize !== false) {
    const fps = ctx.fps ?? DEFAULT_FPS;
    d = clamp(Math.round(d * fps) / fps, -minStart, hi - maxEnd);
  }

  const trackOf = (c: Clip): TrackId => target ?? c.track;
  const resolve = (tgt: TrackId | null): number | null => {
    const lanes = new Set(moving.map((c) => tgt ?? c.track));
    let dd = d;
    for (const lane of lanes) {
      if (!trackDef(lane).exclusive) continue;
      const others = laneClips(plan, lane, sel);
      const mine = moving.filter((c) => (tgt ?? c.track) === lane);
      if (moving.length === 1) {
        const c = mine[0];
        const s = fitInLane(others, c.start + dd, c.end - c.start, 0, hi);
        if (s === null) return null;
        dd = s - c.start;
      } else {
        // group: allowed delta range keeps every clip inside the gap it currently sits in
        let lo = -Infinity;
        let up = Infinity;
        for (const c of mine) {
          if (tgt === null && overlapsAny(others, c.start, c.end)) continue; // already overlapping in the data
          const gaps = freeGaps(others, 0, hi);
          const gap = gaps.find(([a, b]) => a <= c.start + EPS && b >= c.end - EPS);
          if (!gap) return null;
          lo = Math.max(lo, gap[0] - c.start);
          up = Math.min(up, gap[1] - c.end);
        }
        dd = clamp(dd, lo, up);
        if (mine.some((c) => overlapsAny(others, c.start + dd, c.end + dd)) && tgt !== null) return null;
      }
    }
    return dd;
  };

  let applied = resolve(target);
  if (applied === null && target) {
    target = null; // the other lane has no room: keep the lane, move in time only
    applied = resolve(null);
  }
  if (applied === null) return { plan, delta: 0, track: null, ok: false };
  const dd = r4(applied);
  const effects = plan.effects.map((c) => {
    if (!sel.has(c.id)) return c;
    const moved = shiftClip(c, dd, ctx.catalog?.get(c.fx));
    const tr = trackOf(c);
    return tr === moved.track ? moved : { ...moved, track: tr };
  });
  return { plan: { ...plan, effects }, delta: dd, track: target, ok: true };
}

export type Edge = 'start' | 'end';

/** Drag one edge of a clip to time t. Keeps a minimum length and, in exclusive lanes, stops at neighbours. */
export function trimClip(plan: Plan, id: string, edge: Edge, t: number, ctx: OpsContext): Plan {
  const c = plan.effects.find((x) => x.id === id);
  if (!c) return plan;
  const minD = minDuration(ctx);
  const hiLimit = Math.max(ctx.duration, c.end);
  let lo = 0;
  let hi = hiLimit;
  if (trackDef(c.track).exclusive) {
    for (const o of laneClips(plan, c.track, new Set([id]))) {
      if (o.end <= c.start + EPS) lo = Math.max(lo, o.end);
      if (o.start >= c.end - EPS) hi = Math.min(hi, o.start);
    }
  }
  let start = c.start;
  let end = c.end;
  const q = quantize(t, ctx.fps);
  if (edge === 'start') start = clamp(q, lo, end - minD);
  else end = clamp(q, start + minD, hi);
  start = r4(start);
  end = r4(end);
  if (start === c.start && end === c.end) return plan;
  // keyframes are clip-relative: keep them where they were in absolute time
  return replaceClip(plan, rebaseKeys({ ...c, start, end }, start - c.start));
}

/** Set start/end directly (inspector); same constraints as trimming. */
export function setClipTimes(plan: Plan, id: string, start: number, end: number, ctx: OpsContext): Plan {
  let p = plan;
  const c = p.effects.find((x) => x.id === id);
  if (!c) return plan;
  if (start !== c.start) p = trimClip(p, id, 'start', start, ctx);
  if (end !== c.end) p = trimClip(p, id, 'end', end, ctx);
  return p;
}

export function replaceClip(plan: Plan, clip: Clip): Plan {
  return { ...plan, effects: plan.effects.map((c) => (c.id === clip.id ? clip : c)) };
}

/** Patch a clip: `undefined` values remove the key. */
export function updateClip(plan: Plan, id: string, patch: Record<string, ParamValue | undefined>): Plan {
  const c = plan.effects.find((x) => x.id === id);
  if (!c) return plan;
  const next: Clip = { ...c };
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'id') continue;
    if (v === undefined) delete next[k];
    else next[k] = v;
  }
  return replaceClip(plan, next);
}

export function deleteClips(plan: Plan, ids: string[]): Plan {
  const sel = new Set(ids);
  if (!plan.effects.some((c) => sel.has(c.id))) return plan;
  return { ...plan, effects: plan.effects.filter((c) => !sel.has(c.id)) };
}

export function setEnabled(plan: Plan, ids: string[], enabled: boolean): Plan {
  const sel = new Set(ids);
  return { ...plan, effects: plan.effects.map((c) => (sel.has(c.id) && c.enabled !== enabled ? { ...c, enabled } : c)) };
}

/** Split clips that contain t. The left part keeps the id; returns the ids of the new right parts. */
export function splitClips(plan: Plan, ids: string[], t: number, ctx: OpsContext): { plan: Plan; ids: string[] } {
  const sel = new Set(ids);
  const minD = minDuration(ctx);
  const taken = idSet(plan);
  const at = quantize(t, ctx.fps);
  const created: string[] = [];
  const effects: Clip[] = [];
  for (const c of plan.effects) {
    if (sel.has(c.id) && at > c.start + minD - EPS && at < c.end - minD + EPS) {
      const id = newClipId(taken);
      effects.push({ ...c, end: at }, rebaseKeys({ ...c, id, start: at }, at - c.start));
      created.push(id);
    } else effects.push(c);
  }
  return created.length ? { plan: { ...plan, effects }, ids: created } : { plan, ids: [] };
}

/** Copies with fresh ids, inserted right after their originals. */
export function duplicateClips(plan: Plan, ids: string[]): { plan: Plan; ids: string[]; map: Map<string, string> } {
  const sel = new Set(ids);
  const taken = idSet(plan);
  const map = new Map<string, string>();
  const effects: Clip[] = [];
  for (const c of plan.effects) {
    effects.push(c);
    if (sel.has(c.id)) {
      const id = newClipId(taken);
      map.set(c.id, id);
      effects.push({ ...c, id });
    }
  }
  return { plan: { ...plan, effects }, ids: [...map.values()], map };
}

export interface Clipboard {
  clips: Clip[];
  origin: number;
}

export function copyClips(plan: Plan, ids: string[]): Clipboard | null {
  const sel = new Set(ids);
  const clips = plan.effects.filter((c) => sel.has(c.id)).map((c) => ({ ...c }));
  if (!clips.length) return null;
  return { clips, origin: Math.min(...clips.map((c) => c.start)) };
}

/**
 * Place clips (relative to their earliest start) at time `at`. A clip whose row is busy there goes to the nearest
 * free row of its kind above, else onto a new row on top of the group (like an NLE); a transition (one row) looks
 * for room in time instead.
 */
function placeClips(
  plan: Plan,
  incoming: Clip[],
  ctx: OpsContext,
): { plan: Plan; ids: string[]; skipped: number; rows: TrackId[] } {
  const taken = idSet(plan);
  let cur = plan;
  const ids: string[] = [];
  const rows: TrackId[] = [];
  let skipped = 0;
  const hi = ctx.duration;
  for (const raw of incoming) {
    let c = raw;
    if (c.start >= hi - EPS) {
      skipped++;
      continue;
    }
    if (c.end > hi) c = { ...c, end: r4(hi) };
    const room = roomyRow(cur, c.track, c.start, c.end);
    if (room.id !== c.track) {
      cur = room.plan;
      c = { ...c, track: room.id };
      if (room.created) rows.push(room.id);
    } else if (trackDef(c.track).exclusive) {
      const others = cur.effects.filter((o) => o.track === c.track).sort((a, b) => a.start - b.start);
      const s = fitInLane(others, c.start, c.end - c.start, 0, hi);
      if (s === null) {
        skipped++;
        continue;
      }
      if (Math.abs(s - c.start) > EPS) c = shiftClip(c, r4(s - c.start), ctx.catalog?.get(c.fx));
    }
    const id = newClipId(taken);
    cur = { ...cur, effects: [...cur.effects, { ...c, id }] };
    ids.push(id);
  }
  return { plan: cur, ids, skipped, rows };
}

export function pasteClips(plan: Plan, cb: Clipboard, at: number, ctx: OpsContext) {
  const delta = r4(quantize(at, ctx.fps) - cb.origin);
  const clips = cb.clips.map((c) => shiftClip(c, delta, ctx.catalog?.get(c.fx)));
  return placeClips(plan, clips, ctx);
}

/** Template clips have relative times: inserting at T offsets every clip and its time params by T. */
export function templateClips(tpl: Template, at: number, catalog?: Map<string, EffectSpec>, plan?: Plan): Clip[] {
  const T = r4(at);
  return tpl.clips.map((tc, i) => {
    const spec = catalog?.get(tc.fx);
    const base: Clip = {
      id: `tpl_${i}`,
      track: tc.track ?? (plan ? defaultRow(plan, trackForFx(tc.fx, catalog)) : trackForFx(tc.fx, catalog)),
      fx: tc.fx,
      start: r4(tc.start),
      end: r4(tc.end),
      enabled: true,
      _label: tc.label ?? tpl.label,
      ...(tc.params ?? {}),
    };
    return shiftClip(base, T, spec);
  });
}

export function insertTemplate(plan: Plan, tpl: Template, at: number, ctx: OpsContext) {
  return placeClips(plan, templateClips(tpl, at, ctx.catalog, plan), ctx);
}

/** A new clip of an effect at `start` with its default duration. */
export function addClip(
  plan: Plan,
  fx: string,
  start: number,
  ctx: OpsContext,
  extra: { params?: Record<string, ParamValue>; duration?: number; track?: TrackId; label?: string; end?: number } = {},
): { plan: Plan; id: string | null; track: TrackId | null; rows: TrackId[] } {
  const spec = ctx.catalog?.get(fx);
  const track = extra.track ?? defaultRow(plan, trackForFx(fx, ctx.catalog));
  const dur = Math.max(minDuration(ctx), extra.end !== undefined ? extra.end - start : extra.duration ?? spec?.default_duration ?? 3);
  const s = clamp(quantize(start, ctx.fps), 0, Math.max(0, ctx.duration - minDuration(ctx)));
  const clip: Clip = {
    id: 'new',
    track,
    fx,
    start: s,
    end: r4(Math.min(ctx.duration, s + dur)),
    enabled: true,
    ...(extra.label ? { _label: extra.label } : {}),
    ...(extra.params ?? {}),
  };
  const r = placeClips(plan, [clip], ctx);
  const id = r.ids[0] ?? null;
  return { plan: r.plan, id, track: id ? r.plan.effects.find((c) => c.id === id)!.track : null, rows: r.rows };
}

/** Move clips (all of one group) onto a new row of `kind` on top of its group: one edit. */
export function moveToNewRow(plan: Plan, ids: string[], kind: TrackKind): { plan: Plan; track: TrackId | null } {
  const sel = new Set(ids);
  const moving = plan.effects.filter((c) => sel.has(c.id));
  if (!moving.length) return { plan, track: null };
  const r = addRow(plan, kind);
  if (!moving.every((c) => canMoveToTrack(c.track, r.id))) return { plan, track: null };
  return { plan: { ...r.plan, effects: r.plan.effects.map((c) => (sel.has(c.id) ? { ...c, track: r.id } : c)) }, track: r.id };
}

/** Clips intersecting [t0, t1] (for marquee selection and virtualised drawing). */
export function clipsInRange(clips: Clip[], t0: number, t1: number): Clip[] {
  return clips.filter((c) => c.end > t0 && c.start < t1);
}

/**
 * Apply the clips a gesture changed (computed from the snapshot taken when it started) onto the current plan,
 * leaving everything else as it is now. An external change that lands mid-drag is therefore kept; a clip the
 * gesture created (alt-drag duplicate) is added; a clip deleted meanwhile is not brought back.
 */
export function applyClips(current: Plan, result: Plan, ids: string[], created: string[] = []): Plan {
  const want = new Map(result.effects.filter((c) => ids.includes(c.id)).map((c) => [c.id, c]));
  if (!want.size) return current;
  let changed = false;
  const effects = current.effects.map((c) => {
    const n = want.get(c.id);
    if (!n || n === c) return c;
    changed = true;
    return n;
  });
  const have = new Set(current.effects.map((c) => c.id));
  for (const id of created) {
    const n = want.get(id);
    if (n && !have.has(id)) {
      effects.push(n);
      changed = true;
    }
  }
  return changed ? { ...current, effects } : current;
}

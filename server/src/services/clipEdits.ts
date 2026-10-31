// Timeline edits of effect clips the editor's tools make in one gesture (docs/COVERAGE.md rows 20, 21): ripple delete
// (Shift+Del: the later clips of each row close up), ripple trim (B: the later clips of the row follow the edge) and
// roll (N: the edit point between two touching clips moves, one gets longer, the other shorter). Same rules as the
// editor (web/src/model/tools.ts): times snap to frames, exclusive rows (camera, captions, transitions) never overlap,
// keyframes stay where they are in time, a clip's absolute time params (a transition's `at`) move with it, locked rows
// are left alone. Each call is ONE validated revision (edit_clips ops): one undo step.
import type { Clip, Plan } from '../types.js';
import { HttpError } from '../types.js';
import { applyEdits, type EditOp, type EditOptions } from './assist.js';
import { didYouMean, type Problem } from './fxcheck.js';
import { entriesOf, kindOf } from './rows.js';
import { rebaseKeys } from './trim.js';
import type { Studio } from './studio.js';

const EPS = 1e-4;
const r4 = (n: number) => Math.round(n * 10000) / 10000;
/** rows whose clips may not overlap (web/src/model/tracks.ts `exclusive`) */
const EXCLUSIVE = new Set(['camera', 'captions', 'transitions']);
const fail = (errors: Problem[]) => new HttpError(400, `${errors.length} problem${errors.length === 1 ? '' : 's'}, nothing was saved:\n${errors.map((e) => `${e.path}: ${e.msg}${e.hint ? ` -> ${e.hint}` : ''}`).join('\n')}`, { errors });

type Span = [number, number];
function union(spans: Span[]): Span[] {
  const s = spans.filter(([a, b]) => b > a + EPS).sort((x, y) => x[0] - y[0]);
  const out: Span[] = [];
  for (const [a, b] of s) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + EPS) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
function subtract(a: Span[], b: Span[]): Span[] {
  let out = a.map((x) => [...x] as Span);
  for (const [c, d] of b) {
    const next: Span[] = [];
    for (const [x, y] of out) {
      if (d <= x + EPS || c >= y - EPS) next.push([x, y]);
      else {
        if (c > x + EPS) next.push([x, c]);
        if (d < y - EPS) next.push([d, y]);
      }
    }
    out = next;
  }
  return out;
}
const lengthBefore = (spans: Span[], t: number) => spans.reduce((acc, [a, b]) => acc + Math.max(0, Math.min(b, t) - a), 0);

async function context(studio: Studio, id: string) {
  const ref = await studio.projects.resolve(id);
  const plan = await studio.projects.readPlan(ref);
  const tl = await studio.projects.readTimeline(ref);
  const fps = Number(tl?.fps) > 0 ? Number(tl!.fps) : 30;
  const duration = Number(tl?.duration) > 0 ? Number(tl!.duration) : Math.max(0, ...plan.effects.map((c) => c.end));
  return { plan, fps, duration };
}

function clipOf(plan: Plan, cid: string, path = 'clipId'): Clip {
  const c = plan.effects.find((x) => x.id === cid);
  if (!c) {
    const near = didYouMean(cid, plan.effects.map((x) => x.id));
    throw fail([{ path, msg: `clip ${cid} not found${near.length ? ` - did you mean ${near.join(' or ')}?` : ''}`, hint: 'get_plan / describe_item {item: "project"} list the clip ids' }]);
  }
  return c;
}

const locked = (plan: Plan, row: unknown) => entriesOf(plan)[String(row ?? '')]?.lock === true;
const lockedHint = (row: unknown) => ({ hint: `unlock it first: set_params {set: {"rows.${row}.lock": false}}` });

/** Ripple delete: remove clips and pull the later clips of their rows in by the empty space left (space still covered by another clip of the row is not closed). */
export async function rippleDeleteClips(studio: Studio, id: string, clipIds: string[], opts: Pick<EditOptions, 'dry_run' | 'base_rev' | 'media'> = {}) {
  const { plan } = await context(studio, id);
  if (!Array.isArray(clipIds) || !clipIds.length) throw new HttpError(400, 'clipIds: the clips to delete (get_plan ids)');
  const gone = clipIds.map((c) => clipOf(plan, c, 'clipIds'));
  const lockedRows = [...new Set(gone.filter((c) => locked(plan, c.track)).map((c) => String(c.track)))];
  if (lockedRows.length) throw fail(lockedRows.map((r) => ({ path: 'clipIds', msg: `row ${r} is locked: its clips are not edited`, ...lockedHint(r) })));
  const del = new Set(gone.map((c) => c.id));
  const keep = plan.effects.filter((c) => !del.has(c.id));
  const freed = new Map<string, Span[]>();
  for (const row of new Set(gone.map((c) => String(c.track)))) {
    const removed = union(gone.filter((c) => String(c.track) === row).map((c) => [c.start, c.end]));
    const covered = union(keep.filter((c) => String(c.track) === row).map((c) => [c.start, c.end]));
    freed.set(row, subtract(removed, covered));
  }
  const ops: EditOp[] = gone.map((c) => ({ op: 'remove', clipId: c.id }));
  const moved: { clipId: string; by: number }[] = [];
  for (const c of keep) {
    const f = freed.get(String(c.track));
    if (!f?.length) continue;
    const d = r4(lengthBefore(f, c.start + EPS));
    if (d > EPS) {
      ops.push({ op: 'move', clipId: c.id, start: r4(c.start - d) });
      moved.push({ clipId: c.id, by: -d });
    }
  }
  const r = await applyEdits(studio, id, ops, { ...opts, summary: `Ripple deleted ${gone.length} clip${gone.length === 1 ? '' : 's'}${moved.length ? `, ${moved.length} moved up` : ''}` });
  return { ...r, removed: [...del], moved };
}

export type TrimMode = 'trim' | 'ripple' | 'roll';

/** Trim one edge of a clip to `to` (edit seconds): a plain trim, a ripple trim (later clips of its row follow) or a roll with the touching neighbour. */
export async function trimClip(studio: Studio, id: string, req: { clipId: string; edge: 'start' | 'end'; to: number; mode?: TrimMode }, opts: Pick<EditOptions, 'dry_run' | 'base_rev' | 'media'> = {}) {
  const { plan, fps, duration } = await context(studio, id);
  const c = clipOf(plan, req.clipId);
  const mode = req.mode ?? 'trim';
  if (req.edge !== 'start' && req.edge !== 'end') throw fail([{ path: 'edge', msg: 'edge is "start" or "end"' }]);
  if (!['trim', 'ripple', 'roll'].includes(mode)) throw fail([{ path: 'mode', msg: 'mode is "trim" (only this clip), "ripple" (the later clips of its row follow) or "roll" (the touching neighbour gives / takes the time)' }]);
  if (!Number.isFinite(req.to)) throw fail([{ path: 'to', msg: 'to is the edit time (s) the edge goes to' }]);
  if (locked(plan, c.track)) throw fail([{ path: 'clipId', msg: `row ${c.track} is locked`, ...lockedHint(c.track) }]);
  const min = 1 / fps;
  const q = (t: number) => r4(Math.round(t * fps) / fps);
  const to = q(req.to);
  const row = String(c.track ?? '');
  const exclusive = EXCLUSIVE.has(kindOf(row) ?? '');
  const sameRow = plan.effects.filter((o) => o.id !== c.id && String(o.track ?? '') === row);
  const ops: EditOp[] = [];
  const keyed = (clip: Clip, start: number) => {
    const next = rebaseKeys({ ...clip, start }, start - clip.start);
    return next.keyframes !== clip.keyframes ? { keyframes: next.keyframes ?? null } : undefined;
  };
  const update = (clip: Clip, start: number, end: number) => {
    const params = start !== clip.start ? keyed(clip, start) : undefined;
    ops.push({ op: 'update', clipId: clip.id, start, end, ...(params ? { params } : {}) });
  };
  let neighbour: Clip | null = null;
  const moved: { clipId: string; by: number }[] = [];

  if (mode === 'roll') {
    const at = req.edge === 'end' ? c.end : c.start;
    neighbour =
      sameRow
        .filter((o) => Math.abs((req.edge === 'end' ? o.start : o.end) - at) <= min + EPS)
        .sort((a, b) => Math.abs((req.edge === 'end' ? a.start : a.end) - at) - Math.abs((req.edge === 'end' ? b.start : b.end) - at))[0] ?? null;
    if (!neighbour) throw fail([{ path: 'edge', msg: `no clip of row ${row} touches the ${req.edge} of ${c.id} (at ${at} s): a roll moves the edit point between two touching clips`, hint: 'use mode "trim" or "ripple", or move the clips together first' }]);
    if (locked(plan, neighbour.track)) throw fail([{ path: 'edge', msg: `the neighbour ${neighbour.id} is on a locked row` }]);
    const [left, right] = req.edge === 'end' ? [c, neighbour] : [neighbour, c];
    const lo = left.start + min;
    const hi = right.end - min;
    if (to < lo - EPS || to > hi + EPS) throw fail([{ path: 'to', msg: `the edit point between ${left.id} and ${right.id} can roll from ${r4(lo)} to ${r4(hi)} s (each clip keeps at least one frame); asked for ${to} s` }]);
    update(left, left.start, to);
    update(right, to, right.end);
  } else if (mode === 'trim') {
    let lo = 0;
    let hi = Math.max(duration, c.end);
    if (exclusive) {
      for (const o of sameRow) {
        if (o.end <= c.start + EPS) lo = Math.max(lo, o.end);
        if (o.start >= c.end - EPS) hi = Math.min(hi, o.start);
      }
    }
    const start = req.edge === 'start' ? to : c.start;
    const end = req.edge === 'end' ? to : c.end;
    if (req.edge === 'start' && (to < lo - EPS || to > c.end - min + EPS)) throw fail([{ path: 'to', msg: `the start of ${c.id} can go from ${r4(lo)} to ${r4(c.end - min)} s${exclusive && lo > 0 ? ` (row ${row} does not let clips overlap: the clip before ends at ${r4(lo)} s)` : ''}; asked for ${to} s` }]);
    if (req.edge === 'end' && (to > hi + EPS || to < c.start + min - EPS)) throw fail([{ path: 'to', msg: `the end of ${c.id} can go from ${r4(c.start + min)} to ${r4(hi)} s${exclusive && hi < duration ? ` (row ${row} does not let clips overlap: the next clip starts at ${r4(hi)} s)` : ' (the end of the video)'}; asked for ${to} s` }]);
    update(c, start, end);
  } else {
    // ripple: the clips that start at or after the clip's old end on its row follow the edit
    const after = sameRow.filter((o) => o.start >= c.end - EPS);
    let delta: number;
    let start = c.start;
    let end = c.end;
    if (req.edge === 'end') {
      if (to < c.start + min - EPS) throw fail([{ path: 'to', msg: `the end of ${c.id} must stay after ${r4(c.start + min)} s; asked for ${to} s` }]);
      delta = r4(to - c.end);
      end = to;
    } else {
      // an NLE ripple of the start: the clip keeps its place, its content starts later / earlier, the rest follows
      if (to > c.end - min + EPS || to < 0) throw fail([{ path: 'to', msg: `the start of ${c.id} can go from 0 to ${r4(c.end - min)} s; asked for ${to} s` }]);
      const cut = r4(to - c.start);
      delta = -cut;
      end = r4(c.end - cut);
      // keys follow the content: rebase as if the clip started at `to`, then the clip stays at its start
      const rebased = rebaseKeys({ ...c, start: to }, cut);
      ops.push({ op: 'update', clipId: c.id, start, end, ...(rebased.keyframes !== c.keyframes ? { params: { keyframes: rebased.keyframes ?? null } } : {}) });
    }
    if (req.edge === 'end') update(c, start, end);
    const maxEnd = Math.max(0, ...after.map((o) => o.end));
    if (delta > 0 && after.length && maxEnd + delta > duration + EPS) throw fail([{ path: 'to', msg: `the clips after ${c.id} on row ${row} would run past the end of the video (${duration} s): at most ${r4(duration - maxEnd)} s more` }]);
    for (const o of after) {
      if (Math.abs(delta) < EPS) break;
      ops.push({ op: 'move', clipId: o.id, start: r4(o.start + delta) });
      moved.push({ clipId: o.id, by: delta });
    }
  }
  const what = mode === 'roll' ? `Rolled the edit between ${c.id} and ${neighbour!.id} to ${to} s` : `${mode === 'ripple' ? 'Ripple trimmed' : 'Trimmed'} the ${req.edge} of ${c.id} to ${to} s`;
  const r = await applyEdits(studio, id, ops, { ...opts, summary: what });
  return { ...r, mode, ...(neighbour ? { neighbour: neighbour.id } : {}), moved };
}

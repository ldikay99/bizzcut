// Cutting the video like an editor (the trim tools of MCP and REST): split, ripple delete, lift, trim, move and
// reorder pieces, keep only some ranges, cut pauses and phrases, close gaps between clips.
// edl.json pieces are SOURCE seconds; plan clips and words are EDIT seconds. Every footage edit maps old edit time to
// new edit time through the pieces - the same frame-exact layout and ripple as the web editor (web/src/model/edl.ts):
// a moment keeps its place in the source and follows its piece - and saves plan + edl + words as ONE revision (one
// undo step). The source video is never written: only the project's edl.json, plan.json and words_out.json, then the
// usual re-cut job.
import { HttpError } from '../types.js';
import type { Clip, Edl, EffectSpec, JobInfo, Plan, Segment, Word } from '../types.js';
import { newClipId } from '../util/ids.js';
import { findPhrase } from './assist.js';
import { moveClipTo, specIndex, timeKeys } from './fxcheck.js';
import type { CutDoc } from './projects.js';
import { entriesOf, kindOf, planRows } from './rows.js';
import type { Studio } from './studio.js';

export const DEFAULT_FPS = 30;
const EPS = 1e-6;
const r4 = (t: number) => Math.round(t * 10000) / 10000;
/** edl.json stores milliseconds */
const r3 = (t: number) => Math.round(t * 1000) / 1000;
const r2 = (t: number) => Math.round(t * 100) / 100;
const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
const on = (v: unknown) => v === true || v === 1 || ['1', 'true', 'yes'].includes(String(v).toLowerCase());

// ---------------------------------------------------------------------------------------------------------------
// pure EDL operations (ported from web/src/model/edl.ts, same semantics)
// ---------------------------------------------------------------------------------------------------------------

export interface Piece {
  index: number;
  srcStart: number;
  srcEnd: number;
  outStart: number;
  outEnd: number;
  suggested: boolean;
  note: string;
}

export interface EdlChange {
  edl: Edl;
  /** for each new segment: the index of the segment it came from, or -1 for new material */
  lineage: number[];
}

export interface Range {
  start: number;
  end: number;
}

/** Frame-exact layout of the segments in edit time (as the cut will be: whole frames, like the engine). */
export function layoutEdl(edl: Edl, fps = edl.fps ?? DEFAULT_FPS): Piece[] {
  let t = 0;
  return edl.segments.map((s, index) => {
    const k = Math.round(s.start * fps);
    const n = Math.max(1, Math.round(s.end * fps) - k);
    const p: Piece = {
      index,
      srcStart: r4(k / fps),
      srcEnd: r4((k + n) / fps),
      outStart: r4(t / fps),
      outEnd: r4((t + n) / fps),
      suggested: s.suggested === 'remove',
      note: typeof s.note === 'string' ? s.note : '',
    };
    t += n;
    return p;
  });
}

export function edlDuration(edl: Edl, fps?: number): number {
  const p = layoutEdl(edl, fps);
  return p.length ? p[p.length - 1]!.outEnd : 0;
}

const seg = (s: Segment, patch: Partial<Segment>): Segment => {
  const out: Segment = { ...s, ...patch };
  out.start = r3(out.start);
  out.end = r3(out.end);
  for (const k of ['audio_offset', 'gain_db'] as const) if (!out[k]) delete out[k];
  if (!out.mute_audio) delete out.mute_audio;
  return out;
};

const identity = (edl: Edl) => edl.segments.map((_, i) => i);

/** Drag an edge of piece i by `delta` seconds of edit time (= source time inside the piece). */
export function trimPiece(edl: Edl, i: number, edge: 'start' | 'end', delta: number, sourceDuration: number, fps = edl.fps ?? DEFAULT_FPS): EdlChange {
  const s = edl.segments[i];
  if (!s) return { edl, lineage: identity(edl) };
  const min = 1 / fps;
  const segments = edl.segments.slice();
  if (edge === 'start') segments[i] = seg(s, { start: clamp(s.start + delta, 0, s.end - min) });
  else segments[i] = seg(s, { end: clamp(s.end + delta, s.start + min, Math.max(s.end, sourceDuration)) });
  return { edl: { ...edl, segments }, lineage: identity(edl) };
}

/** Split piece i at edit time t (both halves keep their audio settings). */
export function splitPiece(edl: Edl, i: number, t: number, fps = edl.fps ?? DEFAULT_FPS): EdlChange {
  const p = layoutEdl(edl, fps)[i];
  const s = edl.segments[i];
  if (!p || !s) return { edl, lineage: identity(edl) };
  const at = r3(Math.round((p.srcStart + (t - p.outStart)) * fps) / fps);
  if (at <= p.srcStart + 1e-6 || at >= p.srcEnd - 1e-6) return { edl, lineage: identity(edl) };
  const segments = [...edl.segments.slice(0, i), seg(s, { end: at }), seg(s, { start: at }), ...edl.segments.slice(i + 1)];
  const lineage = [...identity(edl).slice(0, i), i, i, ...identity(edl).slice(i + 1)];
  return { edl: { ...edl, segments }, lineage };
}

export function deletePieces(edl: Edl, idx: number[]): EdlChange {
  const del = new Set(idx);
  const keep = edl.segments.map((s, i) => ({ s, i })).filter((x) => !del.has(x.i));
  if (!keep.length || keep.length === edl.segments.length) return { edl, lineage: identity(edl) };
  return { edl: { ...edl, segments: keep.map((x) => x.s) }, lineage: keep.map((x) => x.i) };
}

/** Move piece `from` so it ends up at position `to` (0-based, in the new order). */
export function movePiece(edl: Edl, from: number, to: number): EdlChange {
  const n = edl.segments.length;
  if (from < 0 || from >= n) return { edl, lineage: identity(edl) };
  const t = clamp(to, 0, n - 1);
  if (t === from) return { edl, lineage: identity(edl) };
  const order = identity(edl);
  order.splice(from, 1);
  order.splice(t, 0, from);
  return { edl: { ...edl, segments: order.map((i) => edl.segments[i]!) }, lineage: order };
}

/** Sorted, merged copy of edit-time ranges. */
export function mergeRanges(ranges: Range[]): Range[] {
  const out: Range[] = [];
  for (const r of [...ranges].sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end + EPS) last.end = Math.max(last.end, r.end);
    else out.push({ start: r.start, end: r.end });
  }
  return out;
}

/**
 * Remove edit-time ranges from the footage: the pieces they cross are cut at the range edges (on whole frames of the
 * source) and the parts inside are dropped. The parts of one piece keep its lineage, so the ripple finds every moment.
 */
export function removeRanges(edl: Edl, ranges: Range[], fps = edl.fps ?? DEFAULT_FPS): EdlChange {
  const cuts = mergeRanges(ranges);
  const snap = (x: number) => r3(Math.round(x * fps) / fps);
  const segments: Segment[] = [];
  const lineage: number[] = [];
  layoutEdl(edl, fps).forEach((p, i) => {
    const s = edl.segments[i]!;
    let parts: [number, number][] = [[p.outStart, p.outEnd]];
    for (const r of cuts) {
      if (r.end <= p.outStart + EPS || r.start >= p.outEnd - EPS) continue;
      parts = parts.flatMap(([a, b]): [number, number][] => {
        const out: [number, number][] = [];
        if (r.start > a + EPS) out.push([a, Math.min(b, r.start)]);
        if (r.end < b - EPS) out.push([Math.max(a, r.end), b]);
        return out;
      });
    }
    if (parts.length === 1 && parts[0]![0] === p.outStart && parts[0]![1] === p.outEnd) {
      segments.push(s);
      lineage.push(i);
      return;
    }
    for (const [a, b] of parts) {
      const start = a <= p.outStart + EPS ? s.start : snap(p.srcStart + (a - p.outStart));
      const end = b >= p.outEnd - EPS ? s.end : snap(p.srcStart + (b - p.outStart));
      if (end - start < 1 / fps - 1e-4) continue;
      segments.push(seg(s, { start, end }));
      lineage.push(i);
    }
  });
  return { edl: { ...edl, segments }, lineage };
}

/** The edit-time map of a change: old edit time -> new edit time (removed: that moment was cut away). */
export function timeMap(oldEdl: Edl, change: EdlChange, fps = oldEdl.fps ?? DEFAULT_FPS) {
  const oldP = layoutEdl(oldEdl, fps);
  const newP = layoutEdl(change.edl, fps);
  const oldEnd = oldP.length ? oldP[oldP.length - 1]!.outEnd : 0;
  const newEnd = newP.length ? newP[newP.length - 1]!.outEnd : 0;
  // where an old piece "was" in the new timeline when it is gone: the start of the next surviving piece
  const anchorFor = (k: number): number => {
    for (let j = 0; j < newP.length; j++) if (change.lineage[j]! > k) return newP[j]!.outStart;
    return newEnd;
  };
  /** `atEnd`: t is the END of an interval (belongs to the piece on its left at a boundary) */
  return (t: number, atEnd = false): { t: number; removed: boolean } => {
    if (!oldP.length) return { t, removed: false };
    const tt = clamp(t, 0, oldEnd);
    let k = oldP.findIndex((p) => (atEnd ? p.outStart < tt && tt <= p.outEnd : p.outStart <= tt && tt < p.outEnd));
    if (k < 0) k = atEnd ? 0 : oldP.length - 1;
    const p = oldP[k]!;
    const s = p.srcStart + (tt - p.outStart);
    const cands = newP.filter((_, j) => change.lineage[j] === k);
    for (const q of cands) {
      const inside = atEnd ? q.srcStart < s - 1e-6 && s <= q.srcEnd + 1e-6 : q.srcStart - 1e-6 <= s && s < q.srcEnd - 1e-6;
      if (inside) return { t: r4(q.outStart + (s - q.srcStart)), removed: false };
    }
    if (cands.length) {
      // trimmed away: snap to the nearest remaining edge of the same piece
      const first = cands.reduce((a, b) => (b.srcStart < a.srcStart ? b : a));
      const last = cands.reduce((a, b) => (b.srcEnd > a.srcEnd ? b : a));
      if (s < first.srcStart) return { t: first.outStart, removed: true };
      if (s >= last.srcEnd) return { t: last.outEnd, removed: true };
      return { t: first.outStart, removed: true };
    }
    return { t: anchorFor(k), removed: true };
  };
}

export interface RippleResult {
  plan: Plan;
  words: Word[];
  /** effects that sat entirely on removed footage (kept, moved to the cut point) */
  orphaned: string[];
}

/**
 * Ripple effects and words through an EDL change. Clips on locked rows (or with `_locked`) keep their times.
 * Absolute time params (at / times / ...) follow the same map. Keyframes are clip-relative and need nothing.
 */
export function rippleThrough(
  plan: Plan,
  words: Word[],
  oldEdl: Edl,
  change: EdlChange,
  opts: { specs?: Map<string, EffectSpec>; locked?: Set<string>; fps?: number } = {},
): RippleResult {
  const fps = opts.fps ?? oldEdl.fps ?? DEFAULT_FPS;
  const map = timeMap(oldEdl, change, fps);
  const newEnd = edlDuration(change.edl, fps);
  const orphaned: string[] = [];
  const min = 1 / fps;
  const effects = plan.effects.map((c): Clip => {
    if (opts.locked?.has(String(c.track)) || on(c._locked)) return c;
    const a = map(c.start);
    const b = map(c.end, true);
    let start = a.t;
    let end = b.t;
    if (end - start < min) {
      if (a.removed && b.removed) orphaned.push(c.id);
      end = Math.min(newEnd, start + (c.end - c.start));
      start = Math.max(0, Math.min(start, end - min));
    }
    if (start === c.start && end === c.end) return c;
    const next: Clip = { ...c, start: r4(start), end: r4(end) };
    for (const k of timeKeys(opts.specs?.get(c.fx))) {
      const v = next[k];
      if (v === undefined || v === null || v === '' || typeof v === 'boolean' || typeof v === 'object') continue;
      next[k] = typeof v === 'number' ? map(v).t : String(v).split('|').map((x) => (x.trim() !== '' && Number.isFinite(Number(x)) ? String(map(Number(x)).t) : x)).join('|');
    }
    return next;
  });
  const outWords: Word[] = [];
  for (const w of words) {
    const a = map(w.s);
    const b = map(w.e, true);
    if (a.removed && b.removed && b.t - a.t < 1e-3) continue; // the word was cut away
    outWords.push({ ...w, s: a.t, e: Math.max(a.t, b.t) });
  }
  return { plan: { ...plan, effects }, words: outWords, orphaned };
}

// keyframes are clip-relative: a clip whose start moves later (split, lift) keeps them anchored in absolute time
type Key = [number, unknown, unknown?];
function keyValue(keys: Key[], lt: number): unknown {
  if (lt <= keys[0]![0]) return keys[0]![1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, v0, e0] = keys[i]!;
    const [t1, v1] = keys[i + 1]!;
    if (t0 <= lt && lt < t1) {
      const a = Number(v0);
      const b = Number(v1);
      if (!Number.isFinite(a) || !Number.isFinite(b) || (typeof v0 === 'string' && v0.trim() === '')) return v0;
      const x = (lt - t0) / Math.max(t1 - t0, 1e-6);
      const f = e0 === 'in' ? x * x : e0 === 'out' ? 1 - (1 - x) ** 2 : e0 === 'inout' ? x * x * (3 - 2 * x) : e0 === 'hold' ? 0 : x;
      return a + (b - a) * f;
    }
  }
  return keys[keys.length - 1]![1];
}

/** Port of web/src/model/keyframes.ts rebaseKeys: every key shifts by -delta, the value at the new start is kept. */
export function rebaseKeys(c: Clip, delta: number): Clip {
  const kf = c.keyframes;
  if (!delta || !kf || typeof kf !== 'object' || Array.isArray(kf)) return c;
  const all: Record<string, Key[]> = {};
  for (const [prop, raw] of Object.entries(kf as Record<string, unknown>)) {
    const keys = (Array.isArray(raw) ? raw : [])
      .filter((k): k is unknown[] => Array.isArray(k) && Number.isFinite(Number(k[0])))
      .map((k) => [Number(k[0]), k[1], k[2]] as Key)
      .sort((a, b) => a[0] - b[0]);
    if (!keys.length) continue;
    const moved: Key[] = keys.map((k) => [r4(k[0] - delta), k[1], k[2]] as Key).filter((k) => k[0] >= 0);
    if (!moved.length || moved[0]![0] > 0) moved.unshift([0, keyValue(keys, delta), keys.filter((k) => k[0] <= delta).pop()?.[2] ?? 'linear']);
    all[prop] = moved;
  }
  const next: Clip = { ...c };
  if (Object.keys(all).length) next.keyframes = all;
  else delete next.keyframes;
  return next;
}

// ---------------------------------------------------------------------------------------------------------------
// the trim commands
// ---------------------------------------------------------------------------------------------------------------

export const TRIM_OPS = ['split_at', 'delete_range', 'ripple_delete_pieces', 'trim_piece', 'move_piece', 'close_gaps', 'keep_only', 'cut_silences', 'cut_phrase'] as const;
export type TrimOpName = (typeof TRIM_OPS)[number];

export interface TrimRequest {
  op: TrimOpName;
  /** split_at */
  t?: number;
  /** split_at: what to split ("footage", row ids, "all"); delete_range lift / close_gaps: the rows */
  rows?: string[] | 'all';
  /** delete_range */
  start?: number;
  end?: number;
  ripple?: boolean;
  /** ripple_delete_pieces */
  pieces?: number[];
  /** trim_piece */
  piece?: number;
  edge?: 'start' | 'end';
  delta?: number;
  to?: number;
  /** move_piece (also uses `to`) */
  from?: number;
  /** close_gaps: seconds left between clips */
  gap?: number;
  /** keep_only */
  ranges?: Range[];
  /** cut_silences */
  min_pause?: number;
  padding?: number;
  ends?: boolean;
  /** cut_phrase */
  text?: string;
  occurrence?: number;
  all?: boolean;
  /** cut_silences / cut_phrase: suggest (default, changes nothing) or apply */
  mode?: 'suggest' | 'apply';
  /** every op: compute and report, write nothing */
  dry_run?: boolean;
  /** ripple ops: delete the clips that sat entirely on removed footage (default: keep them at the cut) */
  remove_orphans?: boolean;
  /** optional edl revision read (get_project revs.edl): a conflict error when it changed since */
  base_rev?: string | null;
}

interface Ctx {
  fps: number;
  specs: Map<string, EffectSpec>;
  /** rows whose lock switch is on: their clips keep their times */
  locked: Set<string>;
  sourceDuration: number;
  duration: number;
  pieces: Piece[];
  /** cut_phrase: the matches found before taking the lock, and the words they were found in */
  found?: { matches: PhraseMatch[]; words: string };
}

interface PhraseMatch {
  start: number;
  end: number;
  text: string;
  context: string;
  score: number;
}

interface Outcome {
  plan: Plan;
  edl: Edl;
  words: Word[];
  summary: string;
  /** edit-time ranges removed from the footage (before the change) */
  removed: Range[];
  orphaned: string[];
  notes: string[];
  extra?: Record<string, unknown>;
}

const bad = (msg: string, details?: unknown) => new HttpError(400, msg, details);
const fmt = (r: Range) => `${r.start.toFixed(2)}-${r.end.toFixed(2)} s`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

const FOOTAGE = new Set(['footage', 'video', 'v1', 'base']);

function num(v: unknown, name: string): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (!Number.isFinite(n)) throw bad(`${name} must be a number`);
  return n;
}

/** An edit time inside the video (a hair past the end is the end). */
function editTime(v: unknown, name: string, ctx: Ctx): number {
  const t = num(v, name);
  if (t < 0) throw bad(`${name} = ${t}: times are seconds of edit time from 0 (the edit is ${ctx.duration} s long)`);
  if (t > ctx.duration + 1e-3) throw bad(`${name} = ${t} s is past the end of the edit (the edit is ${ctx.duration} s long)`);
  return Math.min(t, ctx.duration);
}

function editRange(start: unknown, end: unknown, ctx: Ctx, what = 'range'): Range {
  const a = editTime(start, `${what} start`, ctx);
  const b = editTime(end, `${what} end`, ctx);
  if (a >= b) throw bad(`${what}: start (${a}) must be before end (${b})`);
  return { start: a, end: b };
}

function pieceIndex(v: unknown, name: string, ctx: Ctx): number {
  const n = ctx.pieces.length;
  const i = typeof v === 'number' ? v : Number(v);
  if (!Number.isInteger(i)) throw bad(`${name} must be a piece index (an integer 0..${n - 1}; list_pieces shows them)`);
  if (i < 0 || i >= n) throw bad(`${name} = ${i}: there is no such piece; valid indexes are 0..${n - 1} (${plural(n, 'piece')}, list_pieces shows them)`);
  return i;
}

interface RowSel {
  footage: boolean;
  rows: Set<string> | 'all';
}

/** "footage" (alias "video", "V1") = the base pieces; row ids from list_rows; "all" = the footage and every row. */
function rowSelection(input: unknown, plan: Plan): RowSel {
  if (input === 'all') return { footage: true, rows: 'all' };
  const list = Array.isArray(input) ? input : typeof input === 'string' ? [input] : null;
  if (!list || !list.length) throw bad('rows must be "all" or a list of row ids (list_rows), "footage" for the base video pieces');
  const known = new Set([...planRows(plan).map((r) => r.id), ...plan.effects.map((c) => String(c.track))]);
  const sel: RowSel = { footage: false, rows: new Set() };
  for (const raw of list) {
    const r = String(raw).trim();
    if (r.toLowerCase() === 'all') return { footage: true, rows: 'all' };
    if (FOOTAGE.has(r.toLowerCase())) sel.footage = true;
    else if (known.has(r)) (sel.rows as Set<string>).add(r);
    else throw bad(`unknown row "${r}": rows are ${[...known].join(', ')} ("footage" = the base video pieces, "all" = everything)`);
  }
  return sel;
}

const inRows = (sel: RowSel, c: Clip) => sel.rows === 'all' || sel.rows.has(String(c.track));
const isLockedClip = (c: Clip, ctx: Ctx) => ctx.locked.has(String(c.track)) || on(c._locked);

function unchanged(doc: CutDoc, notes: string[], summary = 'no change'): Outcome {
  return { plan: doc.plan, edl: doc.edl, words: doc.words, summary, removed: [], orphaned: [], notes };
}

/** Ripple a footage change through the clips and words. */
function rippled(doc: CutDoc, change: EdlChange, ctx: Ctx, removeOrphans: boolean) {
  const r = rippleThrough(doc.plan, doc.words, doc.edl, change, { specs: ctx.specs, locked: ctx.locked, fps: ctx.fps });
  let plan = r.plan;
  if (removeOrphans && r.orphaned.length) {
    const gone = new Set(r.orphaned);
    plan = { ...plan, effects: plan.effects.filter((c) => !gone.has(c.id)) };
  }
  return { plan, words: r.words, orphaned: r.orphaned };
}

/** Remove edit-time ranges of footage with ripple (delete_range, keep_only, cut_silences, cut_phrase). */
function removeOutcome(doc: CutDoc, ctx: Ctx, ranges: Range[], removeOrphans: boolean, summary: (secs: number) => string): Outcome & { removedSeconds: number } {
  const cuts = mergeRanges(ranges.map((r) => ({ start: clamp(r.start, 0, ctx.duration), end: clamp(r.end, 0, ctx.duration) })).filter((r) => r.end > r.start));
  const change = removeRanges(doc.edl, cuts, ctx.fps);
  if (!change.edl.segments.length) throw bad(`keep at least one piece: this would remove the whole video (${ctx.duration} s)`);
  const secs = r3(ctx.duration - edlDuration(change.edl, ctx.fps));
  if (secs < 1 / ctx.fps / 2) return { ...unchanged(doc, [`nothing to remove: the ranges are shorter than one frame (1/${ctx.fps} s)`]), removedSeconds: 0 };
  const r = rippled(doc, change, ctx, removeOrphans);
  return { plan: r.plan, edl: change.edl, words: r.words, summary: summary(secs), removed: cuts, orphaned: r.orphaned, notes: [], removedSeconds: secs };
}

function splitAt(req: TrimRequest, doc: CutDoc, ctx: Ctx): Outcome {
  const t = editTime(req.t, 't', ctx);
  if (t <= 0 || t >= ctx.duration) throw bad(`t must be inside the edit (0 < t < ${ctx.duration} s)`);
  const fps = ctx.fps;
  const at = r4(Math.round(t * fps) / fps);
  const sel = req.rows === undefined ? { footage: true, rows: new Set<string>() } : rowSelection(req.rows, doc.plan);
  const notes: string[] = [];
  let edl = doc.edl;
  let splitIndex = -1;
  if (sel.footage) {
    const p = ctx.pieces.find((q) => q.outStart < at - EPS && q.outEnd > at + EPS);
    if (!p) {
      const b = ctx.pieces.findIndex((q) => Math.abs(q.outEnd - at) < 0.5 / fps);
      notes.push(b >= 0 && b < ctx.pieces.length - 1 ? `${at} s is already the cut between piece ${b} and piece ${b + 1}` : `no piece crosses ${at} s`);
    } else {
      const ch = splitPiece(edl, p.index, at, fps);
      if (ch.edl === edl) notes.push(`piece ${p.index} cannot be split at ${at} s (less than a frame on one side)`);
      else {
        edl = ch.edl;
        splitIndex = p.index;
      }
    }
  }
  const min = 1 / fps;
  const taken = new Set(doc.plan.effects.map((c) => c.id));
  const created: string[] = [];
  const lockedSkipped: string[] = [];
  const effects: Clip[] = [];
  for (const c of doc.plan.effects) {
    const crosses = at > c.start + min - EPS && at < c.end - min + EPS;
    if (!inRows(sel, c) || !crosses) {
      effects.push(c);
      continue;
    }
    if (isLockedClip(c, ctx)) {
      lockedSkipped.push(c.id);
      effects.push(c);
      continue;
    }
    const id = newClipId(taken);
    taken.add(id);
    effects.push({ ...c, end: at }, rebaseKeys({ ...c, id, start: at }, at - c.start));
    created.push(id);
  }
  if (lockedSkipped.length) notes.push(`locked, not split: ${lockedSkipped.join(', ')}`);
  if (splitIndex < 0 && !created.length) throw bad(`nothing to split at ${at} s: ${notes.join('; ') || 'no clip on those rows crosses that time'}`);
  const parts = [splitIndex >= 0 ? `Split Video piece ${splitIndex + 1} at ${at.toFixed(2)} s` : '', created.length ? `split ${plural(created.length, 'clip')} at ${at.toFixed(2)} s` : ''].filter(Boolean);
  return {
    plan: { ...doc.plan, effects },
    edl,
    words: doc.words,
    summary: parts.join(', ').replace(/^s/, 'S'),
    removed: [],
    orphaned: [],
    notes,
    extra: { at, split_piece: splitIndex >= 0 ? splitIndex : null, new_clips: created },
  };
}

function deleteRange(req: TrimRequest, doc: CutDoc, ctx: Ctx): Outcome {
  const r = editRange(req.start, req.end, ctx);
  if (req.ripple !== false) {
    if (req.rows !== undefined) {
      throw bad('rows only applies to a lift (ripple: false). A ripple delete removes the footage in that range and moves every clip and word after it left (locked rows keep their times).');
    }
    const o = removeOutcome(doc, ctx, [r], !!req.remove_orphans, (secs) => `Ripple-deleted ${fmt(r)} (${secs.toFixed(2)} s)`);
    if (!o.removedSeconds) throw bad(`nothing to remove: ${fmt(r)} is shorter than one frame (1/${ctx.fps} s)`);
    return o;
  }
  // lift: only effect clips leave the range; the footage stays (it cannot have a hole)
  const sel = rowSelection(req.rows ?? 'all', doc.plan);
  if (sel.footage && sel.rows !== 'all') {
    throw bad('the footage cannot have a gap: a lift (ripple: false) only removes effect clips in the range. To remove the footage there, use ripple: true (everything after moves left).');
  }
  const min = 1 / ctx.fps;
  const taken = new Set(doc.plan.effects.map((c) => c.id));
  const removed: string[] = [];
  const trimmed: string[] = [];
  const created: string[] = [];
  const effects: Clip[] = [];
  for (const c of doc.plan.effects) {
    if (!inRows(sel, c) || isLockedClip(c, ctx) || c.end <= r.start + EPS || c.start >= r.end - EPS) {
      effects.push(c);
      continue;
    }
    const left = c.start < r.start - min + EPS ? { ...c, end: r4(r.start) } : null;
    const right = c.end > r.end + min - EPS ? rebaseKeys({ ...c, start: r4(r.end) }, r.end - c.start) : null;
    if (left) effects.push(left);
    if (right) {
      if (left) {
        const id = newClipId(taken);
        taken.add(id);
        created.push(id);
        effects.push({ ...right, id });
      } else effects.push(right);
    }
    if (!left && !right) removed.push(c.id);
    else trimmed.push(c.id);
  }
  const notes = sel.rows === 'all' ? ['the footage stays: a lift never leaves a gap in the video (ripple: true removes it)'] : [];
  if (!removed.length && !trimmed.length) return unchanged(doc, [...notes, `no unlocked effect clip on those rows overlaps ${fmt(r)}`]);
  return {
    plan: { ...doc.plan, effects },
    edl: doc.edl,
    words: doc.words,
    summary: `Lifted clips from ${fmt(r)} (${removed.length} removed, ${trimmed.length} trimmed)`,
    removed: [],
    orphaned: [],
    notes,
    extra: { lifted: { removed, trimmed, new_clips: created } },
  };
}

function rippleDeletePieces(req: TrimRequest, doc: CutDoc, ctx: Ctx): Outcome {
  if (!Array.isArray(req.pieces) || !req.pieces.length) throw bad('pieces must be a non-empty list of piece indexes (list_pieces shows them)');
  const idx = [...new Set(req.pieces.map((v, k) => pieceIndex(v, `pieces[${k}]`, ctx)))].sort((a, b) => a - b);
  if (idx.length >= ctx.pieces.length) throw bad(`keep at least one piece: these are all ${ctx.pieces.length} pieces of the video`);
  const change = deletePieces(doc.edl, idx);
  const r = rippled(doc, change, ctx, !!req.remove_orphans);
  const removed = idx.map((i) => ({ start: ctx.pieces[i]!.outStart, end: ctx.pieces[i]!.outEnd }));
  const what = idx.length > 1 ? `Deleted ${idx.length} video pieces (${idx.map((i) => i + 1).join(', ')})` : `Deleted Video piece ${idx[0]! + 1}`;
  return { plan: r.plan, edl: change.edl, words: r.words, summary: `${what} (ripple)`, removed: mergeRanges(removed), orphaned: r.orphaned, notes: [] };
}

function trimPieceOp(req: TrimRequest, doc: CutDoc, ctx: Ctx): Outcome {
  const i = pieceIndex(req.piece, 'piece', ctx);
  if (req.edge !== 'start' && req.edge !== 'end') throw bad('edge must be "start" or "end"');
  if ((req.delta === undefined || req.delta === null) === (req.to === undefined || req.to === null)) {
    throw bad('give either delta (seconds the edge moves: start +0.5 drops the first half second, end -0.5 drops the last; start -x / end +x bring footage back) or to (the edit time the edge goes to)');
  }
  const p = ctx.pieces[i]!;
  const s = doc.edl.segments[i]!;
  const fps = ctx.fps;
  const min = 1 / fps;
  const edgeAt = req.edge === 'start' ? p.outStart : p.outEnd;
  const delta = req.delta !== undefined && req.delta !== null ? num(req.delta, 'delta') : num(req.to, 'to') - edgeAt;
  const snap = (x: number) => r3(Math.round(x * fps) / fps);
  const len = p.srcEnd - p.srcStart;
  const others = doc.edl.segments.filter((_, j) => j !== i);
  let next: Segment;
  if (req.edge === 'start') {
    const start = snap(s.start + delta);
    if (start < -1e-6) throw bad(`piece ${i} starts at ${s.start} s of the source: its start can move at most ${s.start} s earlier (the source starts at 0)`);
    if (start > s.end - min + 1e-6) throw bad(`piece ${i} is ${r3(len)} s long: trimming its start by ${r3(delta)} s leaves nothing (at most ${r3(len - min)} s; ripple_delete_pieces removes the whole piece)`);
    const limit = Math.max(0, ...others.filter((o) => o.end <= s.start + 0.0025).map((o) => o.end));
    if (start < limit - 0.0025) throw bad(`piece ${i} would reuse source ${r3(start)}-${r3(limit)} s that another piece already shows: its start can move at most ${r3(s.start - limit)} s earlier`);
    next = seg(s, { start: Math.max(0, start) });
  } else {
    const end = snap(s.end + delta);
    if (end > ctx.sourceDuration + 1e-3) throw bad(`the source ends at ${ctx.sourceDuration} s: piece ${i} can end at most ${r3(ctx.sourceDuration - s.end)} s later`);
    if (end < s.start + min - 1e-6) throw bad(`piece ${i} is ${r3(len)} s long: trimming its end by ${r3(-delta)} s leaves nothing (at most ${r3(len - min)} s; ripple_delete_pieces removes the whole piece)`);
    const limit = Math.min(ctx.sourceDuration, ...others.filter((o) => o.start >= s.end - 0.0025).map((o) => o.start));
    if (end > limit + 0.0025) throw bad(`piece ${i} would reuse source ${r3(limit)}-${r3(end)} s that another piece already shows: its end can move at most ${r3(limit - s.end)} s later`);
    next = seg(s, { end });
  }
  const moved = req.edge === 'start' ? next.start - s.start : next.end - s.end;
  if (Math.abs(moved) < min / 2) throw bad(`nothing to trim: ${r3(delta)} s is less than one frame (1/${fps} s)`);
  const segments = doc.edl.segments.slice();
  segments[i] = next;
  const change: EdlChange = { edl: { ...doc.edl, segments }, lineage: identity(doc.edl) };
  const r = rippled(doc, change, ctx, !!req.remove_orphans);
  const shorter = req.edge === 'start' ? moved > 0 : moved < 0;
  const removed = shorter ? [req.edge === 'start' ? { start: p.outStart, end: r4(p.outStart + moved) } : { start: r4(p.outEnd + moved), end: p.outEnd }] : [];
  return {
    plan: r.plan,
    edl: change.edl,
    words: r.words,
    summary: `Trimmed Video piece ${i + 1} ${req.edge} by ${moved >= 0 ? '+' : ''}${moved.toFixed(2)} s (ripple)`,
    removed,
    orphaned: r.orphaned,
    notes: shorter ? [] : [`brought back ${r3(Math.abs(moved))} s of source footage`],
    extra: { piece: i, edge: req.edge, moved: r3(moved), source: { start: next.start, end: next.end } },
  };
}

function movePieceOp(req: TrimRequest, doc: CutDoc, ctx: Ctx): Outcome {
  const from = pieceIndex(req.from, 'from', ctx);
  const to = pieceIndex(req.to, 'to', ctx);
  if (from === to) throw bad(`piece ${from} is already at position ${to}`);
  const change = movePiece(doc.edl, from, to);
  const r = rippled(doc, change, ctx, false);
  return { plan: r.plan, edl: change.edl, words: r.words, summary: `Moved Video piece ${from + 1} to position ${to + 1}`, removed: [], orphaned: r.orphaned, notes: [] };
}

/**
 * Close the empty space between the clips of each row: every clip moves left to where the clip before it on its row
 * ends (+ gap), its time params with it. The first clip of a row stays; the footage never has gaps. Transitions (on
 * cuts) and captions (on the words) only move when named; locked rows never.
 */
function closeGaps(req: TrimRequest, doc: CutDoc, ctx: Ctx): Outcome {
  if (req.rows === undefined) throw bad('rows is required: the row ids whose gaps to close (list_rows), or "all" (every unlocked row except transitions and captions)');
  const sel = rowSelection(req.rows, doc.plan);
  if (sel.footage && sel.rows !== 'all') throw bad('the footage never has gaps (its pieces always play back to back); to remove footage use delete_range or ripple_delete_pieces');
  const gap = req.gap === undefined ? 0 : num(req.gap, 'gap');
  if (gap < 0 || gap > 30) throw bad('gap must be 0..30 seconds');
  const kind = (id: string) => kindOf(id) ?? id;
  let rows: string[];
  if (sel.rows === 'all') {
    rows = [...new Set(doc.plan.effects.map((c) => String(c.track)))].filter((id) => !['transitions', 'captions'].includes(kind(id)) && !ctx.locked.has(id));
  } else {
    rows = [...sel.rows];
    for (const id of rows) {
      if (kind(id) === 'transitions') throw bad(`row ${id}: transitions sit on the cuts; closing their gaps would move them off the cuts`);
      if (ctx.locked.has(id)) throw bad(`row ${id} is locked: unlock it first (update_row lock: false)`);
    }
  }
  const moved = new Map<string, Clip>();
  for (const row of rows) {
    const clips = doc.plan.effects.filter((c) => String(c.track) === row).sort((a, b) => a.start - b.start);
    let cursor = -Infinity;
    for (const c of clips) {
      if (cursor > -Infinity && !on(c._locked) && c.start > cursor + gap + 1e-3) {
        const m = moveClipTo(c, cursor + gap, undefined, ctx.specs.get(c.fx));
        moved.set(c.id, m);
        cursor = Math.max(cursor, m.end);
      } else cursor = Math.max(cursor, c.end);
    }
  }
  if (!moved.size) return unchanged(doc, [`no gaps to close on ${rows.length ? rows.join(', ') : 'any row'}`]);
  const effects = doc.plan.effects.map((c) => moved.get(c.id) ?? c);
  return {
    plan: { ...doc.plan, effects },
    edl: doc.edl,
    words: doc.words,
    summary: `Closed the gaps on ${rows.join(', ')} (${plural(moved.size, 'clip')} moved)`,
    removed: [],
    orphaned: [],
    notes: [],
    extra: { rows },
  };
}

function keepOnly(req: TrimRequest, doc: CutDoc, ctx: Ctx): Outcome {
  if (!Array.isArray(req.ranges) || !req.ranges.length) throw bad('ranges must be a non-empty list of {start, end} edit-time ranges to keep');
  const keep = req.ranges.map((r, k) => editRange(r?.start, r?.end, ctx, `ranges[${k}]`)).sort((a, b) => a.start - b.start);
  for (let k = 1; k < keep.length; k++) {
    if (keep[k]!.start < keep[k - 1]!.end - EPS) throw bad(`ranges overlap: ${fmt(keep[k - 1]!)} and ${fmt(keep[k]!)} (merge them into one range)`);
  }
  const cuts: Range[] = [];
  let t = 0;
  for (const r of keep) {
    if (r.start > t + EPS) cuts.push({ start: t, end: r.start });
    t = Math.max(t, r.end);
  }
  if (ctx.duration > t + EPS) cuts.push({ start: t, end: ctx.duration });
  if (!cuts.length) return unchanged(doc, ['these ranges keep the whole video: nothing to remove']);
  const o = removeOutcome(doc, ctx, cuts, !!req.remove_orphans, (secs) => `Kept only ${plural(keep.length, 'range')} (removed ${secs.toFixed(2)} s)`);
  return { ...o, extra: { kept: keep } };
}

function cutSilences(req: TrimRequest, doc: CutDoc, ctx: Ctx): Outcome {
  const minPause = req.min_pause === undefined ? 0.6 : num(req.min_pause, 'min_pause');
  if (minPause < 0.1 || minPause > 30) throw bad('min_pause must be 0.1..30 seconds (the shortest pause between words that is cut)');
  const pad = req.padding === undefined ? 0.12 : num(req.padding, 'padding');
  if (pad < 0 || pad > 2) throw bad('padding must be 0..2 seconds (silence kept on each side of the words)');
  const ends = req.ends !== false;
  const words = doc.words.filter((w) => w.w.trim() !== '').slice().sort((a, b) => a.s - b.s);
  if (!words.length) throw bad('no words: the transcript is empty - transcribe the project first, then cut the pauses (cut_silences works from the word times)');
  const min = 1 / ctx.fps;
  const pauses: (Range & { pause: number; after: string | null; before: string | null })[] = [];
  const add = (start: number, end: number, pause: number, after: string | null, before: string | null) => {
    const a = clamp(start, 0, ctx.duration);
    const b = clamp(end, 0, ctx.duration);
    if (b - a >= min) pauses.push({ start: r3(a), end: r3(b), pause: r3(pause), after, before });
  };
  if (ends && words[0]!.s >= minPause) add(0, words[0]!.s - pad, words[0]!.s, null, words[0]!.w);
  let lastEnd = words[0]!.e;
  let lastWord = words[0]!.w;
  for (let k = 1; k < words.length; k++) {
    const w = words[k]!;
    const gapLen = w.s - lastEnd;
    if (gapLen >= minPause) add(lastEnd + pad, w.s - pad, gapLen, lastWord, w.w);
    if (w.e >= lastEnd) {
      lastEnd = w.e;
      lastWord = w.w;
    }
  }
  if (ends && ctx.duration - lastEnd >= minPause) add(lastEnd + pad, ctx.duration, ctx.duration - lastEnd, lastWord, null);
  const extra = { min_pause: minPause, padding: pad, pauses };
  if (!pauses.length) return { ...unchanged(doc, [`no pause of ${minPause} s or more between words`]), extra };
  const o = removeOutcome(doc, ctx, pauses, !!req.remove_orphans, (secs) => `Cut ${plural(pauses.length, 'pause')} of ${minPause} s or more (removed ${secs.toFixed(2)} s)`);
  return { ...o, extra };
}

function cutPhrase(req: TrimRequest, doc: CutDoc, ctx: Ctx, apply: boolean): Outcome {
  const text = String(req.text ?? '').trim();
  const found = ctx.found!;
  if (JSON.stringify(doc.words) !== found.words) throw new HttpError(409, 'the transcript changed while searching: call cut_phrase again');
  const pad = req.padding === undefined ? 0.05 : num(req.padding, 'padding');
  if (pad < 0 || pad > 2) throw bad('padding must be 0..2 seconds (cut this much more on each side, never into the next word)');
  const words = doc.words;
  const all = found.matches.map((m, k) => {
    // padding stops at the neighbouring words: only silence around the phrase goes with it
    const i = words.findIndex((w) => Math.abs(w.s - m.start) < 1e-6);
    let j = i;
    while (j >= 0 && j < words.length - 1 && Math.abs(words[j]!.e - m.end) > 1e-6) j++;
    const prevEnd = i > 0 ? Math.max(...words.slice(0, i).map((w) => w.e).filter((e) => e <= m.start + 1e-6), 0) : 0;
    const nextStart = j >= 0 && j < words.length - 1 ? Math.min(...words.slice(j + 1).map((w) => w.s).filter((s) => s >= m.end - 1e-6), ctx.duration) : ctx.duration;
    return { occurrence: k + 1, text: m.text, context: m.context, score: m.score, start: r3(Math.max(prevEnd, m.start - pad)), end: r3(Math.min(nextStart, m.end + pad)) };
  });
  if (!all.length) {
    if (apply) throw bad(`"${text}" is not said in the transcript (find_phrase / get_transcript show what is said)`);
    return { ...unchanged(doc, [`"${text}" is not said in the transcript`]), extra: { matches: [] } };
  }
  let pick: typeof all;
  if (req.all) pick = all;
  else if (req.occurrence !== undefined && req.occurrence !== null) {
    const n = num(req.occurrence, 'occurrence');
    if (!Number.isInteger(n) || n < 1 || n > all.length) throw bad(`occurrence = ${n}: "${text}" is said ${plural(all.length, 'time')}; occurrence is 1..${all.length} (in time order)`);
    pick = [all[n - 1]!];
  } else if (all.length === 1) pick = all;
  else if (apply) {
    throw bad(`"${text}" is said ${all.length} times: pass occurrence (1..${all.length}) or all: true. ${all.map((m) => `${m.occurrence}) ${fmt(m)} "${m.context}"`).join('; ')}`);
  } else pick = all;
  const matches = all.map((m) => ({ ...m, cut: pick.includes(m) }));
  const o = removeOutcome(doc, ctx, pick, !!req.remove_orphans, (secs) => `Cut "${text}"${pick.length > 1 ? ` x${pick.length}` : ''} (removed ${secs.toFixed(2)} s)`);
  const notes = !apply && pick.length > 1 && !req.all && req.occurrence === undefined ? [`said ${all.length} times: applying needs occurrence (1..${all.length}) or all: true`] : [];
  return { ...o, notes: [...o.notes, ...notes], extra: { matches } };
}

// ---------------------------------------------------------------------------------------------------------------
// service entry points
// ---------------------------------------------------------------------------------------------------------------

function sourceDurationOf(analysis: Record<string, unknown> | null): number {
  const probe = (analysis?.probe ?? {}) as Record<string, unknown>;
  const d = Number(probe.dur ?? analysis?.duration ?? 0);
  return Number.isFinite(d) && d > 0 ? d : 1e9;
}

function lockedRows(plan: Plan): Set<string> {
  return new Set(Object.entries(entriesOf(plan)).filter(([, e]) => e && on((e as { lock?: unknown }).lock)).map(([k]) => k));
}

const piecesView = (edl: Edl, fps: number) =>
  layoutEdl(edl, fps).map((p) => ({ index: p.index, start: p.outStart, end: p.outEnd, source_start: p.srcStart, source_end: p.srcEnd }));

function clipChanges(before: Plan, after: Plan) {
  const old = new Map(before.effects.map((c) => [c.id, c]));
  const now = new Map(after.effects.map((c) => [c.id, c]));
  const moved: { id: string; fx: string; track: string; from: [number, number]; to: [number, number] }[] = [];
  const added: { id: string; fx: string; track: string; start: number; end: number }[] = [];
  const removed: { id: string; fx: string }[] = [];
  for (const c of after.effects) {
    const o = old.get(c.id);
    if (!o) added.push({ id: c.id, fx: c.fx, track: String(c.track), start: c.start, end: c.end });
    else if (Math.abs(o.start - c.start) > 5e-4 || Math.abs(o.end - c.end) > 5e-4) moved.push({ id: c.id, fx: c.fx, track: String(c.track), from: [o.start, o.end], to: [c.start, c.end] });
  }
  for (const c of before.effects) if (!now.has(c.id)) removed.push({ id: c.id, fx: c.fx });
  return { moved, added, removed };
}

/**
 * Run one trim command. Preview (dry_run, or mode "suggest" of cut_silences / cut_phrase) computes and reports
 * without writing; otherwise plan + edl + words are saved as ONE revision and, when the footage changed, the cut job
 * re-cuts the video from the source (which is only read).
 */
export async function trimEdit(studio: Studio, id: string, req: TrimRequest, meta: { source?: string; client?: string } = {}) {
  if (!req || !TRIM_OPS.includes(req.op)) throw bad(`op must be one of ${TRIM_OPS.join(', ')}`);
  const ref = await studio.projects.resolve(id);
  const suggestible = req.op === 'cut_silences' || req.op === 'cut_phrase';
  if (req.mode !== undefined && !['suggest', 'apply'].includes(req.mode)) throw bad('mode must be "suggest" (report only) or "apply"');
  const preview = !!req.dry_run || (suggestible && (req.mode ?? 'suggest') === 'suggest');
  const cat = await studio.catalog.get().catch(() => null);
  const specs = specIndex(cat);
  let found: Ctx['found'];
  if (req.op === 'cut_phrase') {
    const text = String(req.text ?? '').trim();
    if (!text) throw bad('text is required: the word or phrase to cut (e.g. "um", or the first take of a repeated line)');
    const [f, t] = await Promise.all([findPhrase(studio, id, text, 10000), studio.getTranscript(id)]);
    found = { matches: f.matches, words: JSON.stringify(t.words) };
  }
  let outcome: Outcome | null = null;
  let ctxUsed: Ctx | null = null;
  const saved = await studio.projects.updateCut(
    ref,
    (doc) => {
      const fps = Number(doc.edl.fps) > 0 ? Number(doc.edl.fps) : DEFAULT_FPS;
      const pieces = layoutEdl(doc.edl, fps);
      const ctx: Ctx = { fps, specs, locked: lockedRows(doc.plan), sourceDuration: sourceDurationOf(doc.analysis), duration: pieces.length ? pieces[pieces.length - 1]!.outEnd : 0, pieces, found };
      ctxUsed = ctx;
      const o = runOp(req, doc, ctx, !preview);
      outcome = o;
      return { plan: o.plan, edl: o.edl, words: o.words, summary: o.summary };
    },
    { source: meta.source ?? 'api', client: meta.client, baseRev: req.base_rev, dryRun: preview },
  );
  const o = outcome as unknown as Outcome;
  const ctx = ctxUsed as unknown as Ctx;
  const job: JobInfo | null = saved.saved && saved.changed.edl ? studio.recut(ref) : null;
  const after = edlDuration(saved.edl, ctx.fps);
  const clips = clipChanges(saved.before.plan, saved.plan);
  const notes = [...o.notes];
  if (o.orphaned.length) {
    notes.push(
      req.remove_orphans
        ? `${plural(o.orphaned.length, 'clip')} sat entirely on removed footage and were deleted`
        : `${plural(o.orphaned.length, 'clip')} sat entirely on removed footage: kept at the cut point (remove_orphans: true deletes them) - check them`,
    );
  }
  if (ctx.locked.size && (saved.changed.edl || o.removed.length)) notes.push(`locked rows keep their times: ${[...ctx.locked].join(', ')}`);
  if (preview) notes.push(suggestible && !req.dry_run ? 'suggestion only: nothing was changed (mode: "apply" applies it)' : 'dry run: nothing was changed');
  return {
    ok: true,
    op: req.op,
    applied: saved.saved,
    ...(preview ? { dry_run: true } : {}),
    summary: o.summary,
    changed: saved.changed,
    rev: saved.saved ? saved.rev : undefined,
    duration: { before: ctx.duration, after },
    removed: o.removed.map((r) => ({ start: r3(r.start), end: r3(r.end) })),
    removed_seconds: r3(Math.max(0, ctx.duration - after)),
    ...(o.extra ?? {}),
    clips,
    orphaned: o.orphaned,
    words: { before: saved.before.words.length, after: saved.words.length },
    pieces: piecesView(saved.edl, ctx.fps),
    job,
    notes,
    warnings: saved.warnings,
  };
}

function runOp(req: TrimRequest, doc: CutDoc, ctx: Ctx, apply: boolean): Outcome {
  switch (req.op) {
    case 'split_at':
      return splitAt(req, doc, ctx);
    case 'delete_range':
      return deleteRange(req, doc, ctx);
    case 'ripple_delete_pieces':
      return rippleDeletePieces(req, doc, ctx);
    case 'trim_piece':
      return trimPieceOp(req, doc, ctx);
    case 'move_piece':
      return movePieceOp(req, doc, ctx);
    case 'close_gaps':
      return closeGaps(req, doc, ctx);
    case 'keep_only':
      return keepOnly(req, doc, ctx);
    case 'cut_silences':
      return cutSilences(req, doc, ctx);
    case 'cut_phrase':
      return cutPhrase(req, doc, ctx, apply);
  }
}

/** The footage pieces in edit order: index, edit and source times, the cut suggestion, what is said in each. */
export async function listPieces(studio: Studio, id: string, opts: { words?: boolean } = {}) {
  const ref = await studio.projects.resolve(id);
  const [edl, w, analysis] = await Promise.all([studio.projects.readEdl(ref), studio.projects.readWords(ref), studio.projects.readAnalysis(ref)]);
  if (!edl?.segments?.length) throw new HttpError(409, 'this project has no cut yet (edl.json is missing): open the video first, or set_edl');
  const fps = Number(edl.fps) > 0 ? Number(edl.fps) : DEFAULT_FPS;
  const pieces = layoutEdl(edl, fps);
  const src = sourceDurationOf(analysis);
  const out = pieces.map((p) => {
    const s = edl.segments[p.index]!;
    const said = w.words.filter((x) => (x.s + x.e) / 2 >= p.outStart - EPS && (x.s + x.e) / 2 < p.outEnd - EPS);
    return {
      index: p.index,
      start: p.outStart,
      end: p.outEnd,
      duration: r4(p.outEnd - p.outStart),
      source_start: p.srcStart,
      source_end: p.srcEnd,
      suggested_remove: p.suggested,
      ...(p.note ? { note: p.note } : {}),
      ...(s.audio_offset ? { audio_offset: s.audio_offset } : {}),
      ...(s.gain_db ? { gain_db: s.gain_db } : {}),
      ...(s.mute_audio ? { mute_audio: true } : {}),
      ...(opts.words === false ? { words: said.length } : { words: said.length, text: said.map((x) => x.w.trim()).join(' ') }),
    };
  });
  const dur = pieces.length ? pieces[pieces.length - 1]!.outEnd : 0;
  return {
    fps,
    duration: dur,
    source_duration: src < 1e9 ? src : null,
    count: pieces.length,
    suggested_remove: out.filter((p) => p.suggested_remove).map((p) => p.index),
    words_source: w.source,
    pieces: out,
    note:
      'start / end are EDIT seconds (the cut video), source_start / source_end are seconds of the raw source; index is 0-based (the editor shows piece numbers from 1). ' +
      'suggested_remove marks dead air the analysis proposes cutting: nothing is removed until ripple_delete_pieces (or another trim) does it.',
  };
}

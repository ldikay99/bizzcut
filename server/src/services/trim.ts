// Cutting the video like an editor (the trim tools of MCP and REST): split, ripple delete, lift, trim, move and
// reorder pieces, keep only some ranges, cut pauses and phrases, close gaps between clips.
// edl.json pieces are SOURCE seconds; plan clips and words are EDIT seconds. Every footage edit maps old edit time to
// new edit time through the pieces - the same frame-exact layout and ripple as the web editor (web/src/model/edl.ts):
// a moment keeps its place in the source and follows its piece - and saves plan + edl + words as ONE revision (one
// undo step). Like an NLE, a lift or a plain trim (ripple: false) leaves a gap in the footage (`gap_before` of the
// next piece: black picture, silence) and nothing else moves; the ripple ops close up. The source video is never written: only the project's edl.json, plan.json and words_out.json, then the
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
  /** empty edit time (s, whole frames) before the piece */
  gapBefore: number;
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
    const g = gapFrames(s, fps);
    t += g;
    const p: Piece = {
      index,
      gapBefore: r4(g / fps),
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

/** whole frames of empty edit time before a segment */
export function gapFrames(s: Segment | undefined, fps: number): number {
  const g = Number(s?.gap_before ?? 0);
  return Number.isFinite(g) && g > 0 ? Math.round(g * fps) : 0;
}

/** whole frames a segment lasts in the edit */
const pieceFrames = (s: Segment, fps: number) => Math.max(1, Math.round(s.end * fps) - Math.round(s.start * fps));

const seg = (s: Segment, patch: Partial<Segment>): Segment => {
  const out: Segment = { ...s, ...patch };
  out.start = r3(out.start);
  out.end = r3(out.end);
  for (const k of ['audio_offset', 'gain_db', 'gap_before'] as const) if (!out[k]) delete out[k];
  if (out.gap_before !== undefined) out.gap_before = r3(Number(out.gap_before));
  if (!out.mute_audio) delete out.mute_audio;
  return out;
};

const withGap = (s: Segment, frames: number, fps: number): Segment => seg(s, { gap_before: frames > 0 ? frames / fps : 0 });

const identity = (edl: Edl) => edl.segments.map((_, i) => i);

/**
 * Drag an edge of piece i by `delta` seconds of edit time (= source time inside the piece). `ripple` (default): the
 * pieces after follow the edge. `ripple: false`: the trimmed frames become a gap and nothing else moves (an edge only
 * extends into a gap next to it, or the last piece's end into the rest of the source).
 */
export function trimPiece(edl: Edl, i: number, edge: 'start' | 'end', delta: number, sourceDuration: number, fps = edl.fps ?? DEFAULT_FPS, opts: { ripple?: boolean } = {}): EdlChange {
  const s = edl.segments[i];
  if (!s) return { edl, lineage: identity(edl) };
  const min = 1 / fps;
  const segments = edl.segments.slice();
  const srcEnd = Math.max(s.end, sourceDuration);
  if (opts.ripple ?? true) {
    if (edge === 'start') segments[i] = seg(s, { start: clamp(s.start + delta, 0, s.end - min) });
    else segments[i] = seg(s, { end: clamp(s.end + delta, s.start + min, srcEnd) });
    return { edl: { ...edl, segments }, lineage: identity(edl) };
  }
  const n0 = pieceFrames(s, fps);
  if (edge === 'start') {
    const gap = gapFrames(s, fps);
    const next = seg(s, { start: clamp(s.start + delta, Math.max(0, s.start - gap / fps), s.end - min) });
    segments[i] = withGap(next, Math.max(0, gap + n0 - pieceFrames(next, fps)), fps);
  } else {
    const after = edl.segments[i + 1];
    const room = after ? gapFrames(after, fps) / fps : Infinity;
    const next = seg(s, { end: clamp(s.end + delta, s.start + min, Math.max(s.end, Math.min(srcEnd, s.end + room))) });
    segments[i] = next;
    if (after) segments[i + 1] = withGap(after, Math.max(0, gapFrames(after, fps) + n0 - pieceFrames(next, fps)), fps);
  }
  return { edl: { ...edl, segments }, lineage: identity(edl) };
}

/** Split piece i at edit time t (both halves keep their audio settings). */
export function splitPiece(edl: Edl, i: number, t: number, fps = edl.fps ?? DEFAULT_FPS): EdlChange {
  const p = layoutEdl(edl, fps)[i];
  const s = edl.segments[i];
  if (!p || !s) return { edl, lineage: identity(edl) };
  const at = r3(Math.round((p.srcStart + (t - p.outStart)) * fps) / fps);
  if (at <= p.srcStart + 1e-6 || at >= p.srcEnd - 1e-6) return { edl, lineage: identity(edl) };
  const segments = [...edl.segments.slice(0, i), seg(s, { end: at }), seg(s, { start: at, gap_before: 0 }), ...edl.segments.slice(i + 1)];
  const lineage = [...identity(edl).slice(0, i), i, i, ...identity(edl).slice(i + 1)];
  return { edl: { ...edl, segments }, lineage };
}

/**
 * Remove pieces. Ripple (default): the pieces after close up by the removed footage (a gap before a removed piece
 * stays). Lift (`ripple: false`): a gap of the same length stays and nothing else moves (none at the very end).
 */
export function deletePieces(edl: Edl, idx: number[], opts: { ripple?: boolean; fps?: number } = {}): EdlChange {
  const fps = opts.fps ?? edl.fps ?? DEFAULT_FPS;
  const lift = opts.ripple === false;
  const del = new Set(idx);
  if (!edl.segments.some((_, i) => !del.has(i)) || !edl.segments.some((_, i) => del.has(i))) return { edl, lineage: identity(edl) };
  const segments: Segment[] = [];
  const lineage: number[] = [];
  let carry = 0;
  edl.segments.forEach((s, i) => {
    if (del.has(i)) {
      carry += gapFrames(s, fps) + (lift ? pieceFrames(s, fps) : 0);
      return;
    }
    segments.push(carry ? withGap(s, gapFrames(s, fps) + carry, fps) : s);
    lineage.push(i);
    carry = 0;
  });
  return { edl: { ...edl, segments }, lineage };
}

/** Delete the gaps before pieces `idx` (or every gap): the pieces after move left (ripple). */
export function closePieceGaps(edl: Edl, idx: number[] | 'all'): EdlChange {
  const want = idx === 'all' ? null : new Set(idx);
  let changed = false;
  const segments = edl.segments.map((s, i) => {
    if ((want && !want.has(i)) || !s.gap_before) return s;
    changed = true;
    return seg(s, { gap_before: 0 });
  });
  return changed ? { edl: { ...edl, segments }, lineage: identity(edl) } : { edl, lineage: identity(edl) };
}

/** Move piece `from` to position `to`: a gap before it stays where it was (on the piece that followed it). */
export function movePiece(edl: Edl, from: number, to: number, fps = edl.fps ?? DEFAULT_FPS): EdlChange {
  const n = edl.segments.length;
  if (from < 0 || from >= n) return { edl, lineage: identity(edl) };
  const t = clamp(to, 0, n - 1);
  if (t === from) return { edl, lineage: identity(edl) };
  const src = edl.segments.slice();
  const g = gapFrames(src[from], fps);
  if (g) {
    src[from] = seg(src[from]!, { gap_before: 0 });
    if (src[from + 1]) src[from + 1] = withGap(src[from + 1]!, gapFrames(src[from + 1], fps) + g, fps);
  }
  const order = identity(edl);
  order.splice(from, 1);
  order.splice(t, 0, from);
  return { edl: { ...edl, segments: order.map((i) => src[i]!) }, lineage: order };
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
export function removeRanges(edl: Edl, ranges: Range[], fps = edl.fps ?? DEFAULT_FPS, opts: { ripple?: boolean } = {}): EdlChange {
  const cuts = mergeRanges(ranges);
  const snap = (x: number) => r3(Math.round(x * fps) / fps);
  const segments: Segment[] = [];
  const lineage: number[] = [];
  const pieces = layoutEdl(edl, fps);
  pieces.forEach((p, i) => {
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
      segments.push(seg(s, { start, end, ...(start !== s.start ? { gap_before: 0 } : {}) }));
      lineage.push(i);
    }
  });
  if (opts.ripple !== false) return { edl: { ...edl, segments }, lineage };
  // lift: every kept piece stays where it was in the edit - the removed stretches become gaps
  const lifted: Segment[] = [];
  let t = 0;
  segments.forEach((s, k) => {
    const old = pieces[lineage[k]!]!;
    const at = Math.round((old.outStart + (Math.round(s.start * fps) - Math.round(old.srcStart * fps)) / fps) * fps);
    lifted.push(withGap(s, Math.max(0, at - t), fps));
    t = Math.max(t, at) + pieceFrames(s, fps);
  });
  return { edl: { ...edl, segments: lifted }, lineage };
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
  const map = (t: number, atEnd = false): { t: number; removed: boolean } => {
    if (!oldP.length) return { t, removed: false };
    const tt = clamp(t, 0, oldEnd);
    let k = oldP.findIndex((p) => (atEnd ? p.outStart < tt && tt <= p.outEnd : p.outStart <= tt && tt < p.outEnd));
    if (k < 0 && tt < oldEnd - 1e-9) {
      // inside a gap: the empty time keeps its distance to the piece after it (never before the piece in front of it)
      const j = oldP.findIndex((p) => (atEnd ? p.outStart >= tt - 1e-9 : p.outStart > tt + 1e-9));
      if (j >= 0 && !(atEnd && tt <= 1e-9)) {
        const next = map(oldP[j]!.outStart);
        const floor = j > 0 ? map(oldP[j - 1]!.outEnd, true).t : 0;
        const at = next.t - (oldP[j]!.outStart - tt);
        return { t: r4(Math.max(floor, at)), removed: at < floor - 1e-6 };
      }
    }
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
  return map;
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

export const TRIM_OPS = ['split_at', 'delete_range', 'ripple_delete_pieces', 'lift_pieces', 'trim_piece', 'set_piece', 'move_piece', 'close_gaps', 'keep_only', 'cut_silences', 'cut_phrase', 'roll_pieces'] as const;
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
  /** ripple_delete_pieces / lift_pieces; close_gaps: the pieces whose gap (before them) to close */
  pieces?: number[];
  /** trim_piece / set_piece */
  piece?: number;
  /** set_piece: the part of the source file the piece shows (source seconds) */
  in?: number;
  out?: number;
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

/** A footage change that moved nothing in the edit (a lift, a plain trim): the clips stay, the words of removed footage go. */
function lifted(doc: CutDoc, change: EdlChange, ctx: Ctx) {
  const r = rippleThrough(doc.plan, doc.words, doc.edl, change, { specs: ctx.specs, locked: ctx.locked, fps: ctx.fps });
  return { plan: doc.plan, words: r.words, orphaned: [] as string[] };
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
  // lift: what is in the range on those rows goes and a gap stays (footage: black and silence); nothing else moves
  const sel = rowSelection(req.rows ?? 'all', doc.plan);
  let edl = doc.edl;
  let words = doc.words;
  let footageGone = 0;
  if (sel.footage) {
    const change = removeRanges(doc.edl, [r], ctx.fps, { ripple: false });
    if (!change.edl.segments.length) throw bad(`keep at least one piece: this would lift the whole video (${ctx.duration} s)`);
    const before = ctx.pieces.reduce((a, p) => a + p.outEnd - p.outStart, 0);
    footageGone = r3(before - layoutEdl(change.edl, ctx.fps).reduce((a, p) => a + p.outEnd - p.outStart, 0));
    if (footageGone >= 1 / ctx.fps / 2) {
      edl = change.edl;
      words = lifted(doc, change, ctx).words;
    }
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
  const notes = footageGone ? [`the footage there is a gap now (${footageGone.toFixed(2)} s of black and silence; close_gaps with rows ["footage"] closes it)`] : [];
  if (!removed.length && !trimmed.length && !footageGone) return unchanged(doc, [...notes, `nothing on those rows overlaps ${fmt(r)}`]);
  const what = [footageGone ? `${footageGone.toFixed(2)} s of footage` : '', removed.length || trimmed.length ? `clips (${removed.length} removed, ${trimmed.length} trimmed)` : ''].filter(Boolean).join(' and ');
  return {
    plan: { ...doc.plan, effects },
    edl,
    words,
    summary: `Lifted ${what} from ${fmt(r)} (gap left)`,
    removed: [],
    orphaned: [],
    notes,
    extra: { lifted: { removed, trimmed, new_clips: created, footage_seconds: footageGone } },
  };
}

function rippleDeletePieces(req: TrimRequest, doc: CutDoc, ctx: Ctx): Outcome {
  if (!Array.isArray(req.pieces) || !req.pieces.length) throw bad('pieces must be a non-empty list of piece indexes (list_pieces shows them)');
  const idx = [...new Set(req.pieces.map((v, k) => pieceIndex(v, `pieces[${k}]`, ctx)))].sort((a, b) => a - b);
  if (idx.length >= ctx.pieces.length) throw bad(`keep at least one piece: these are all ${ctx.pieces.length} pieces of the video`);
  const change = deletePieces(doc.edl, idx, { fps: ctx.fps });
  const r = rippled(doc, change, ctx, !!req.remove_orphans);
  const removed = idx.map((i) => ({ start: ctx.pieces[i]!.outStart, end: ctx.pieces[i]!.outEnd }));
  const what = idx.length > 1 ? `Deleted ${idx.length} video pieces (${idx.map((i) => i + 1).join(', ')})` : `Deleted Video piece ${idx[0]! + 1}`;
  return { plan: r.plan, edl: change.edl, words: r.words, summary: `${what} (ripple)`, removed: mergeRanges(removed), orphaned: r.orphaned, notes: [] };
}

/** Lift pieces: they go and a gap of their length stays (black, silence); nothing else moves. */
function liftPiecesOp(req: TrimRequest, doc: CutDoc, ctx: Ctx): Outcome {
  if (!Array.isArray(req.pieces) || !req.pieces.length) throw bad('pieces must be a non-empty list of piece indexes (list_pieces shows them)');
  const idx = [...new Set(req.pieces.map((v, k) => pieceIndex(v, `pieces[${k}]`, ctx)))].sort((a, b) => a - b);
  if (idx.length >= ctx.pieces.length) throw bad(`keep at least one piece: these are all ${ctx.pieces.length} pieces of the video`);
  const change = deletePieces(doc.edl, idx, { ripple: false, fps: ctx.fps });
  const r = lifted(doc, change, ctx);
  const what = idx.length > 1 ? `Lifted ${idx.length} video pieces (${idx.map((i) => i + 1).join(', ')})` : `Lifted Video piece ${idx[0]! + 1}`;
  const last = idx.includes(ctx.pieces.length - 1);
  return {
    plan: r.plan,
    edl: change.edl,
    words: r.words,
    summary: `${what} (gap left)`,
    removed: [],
    orphaned: [],
    notes: [last ? 'the last piece left no gap at the end: the edit just ends earlier' : 'a gap (black, silence) stays where they were; close_gaps with rows ["footage"] closes it'],
  };
}

/**
 * Place a piece explicitly: `in` / `out` = the part of the source file it shows (source seconds), `start` = where it
 * starts on the timeline (edit seconds). Without ripple nothing else moves: the piece must fit between its neighbours
 * (the gaps around it). With `ripple: true` the pieces after it move with its end.
 */
function setPieceOp(req: TrimRequest, doc: CutDoc, ctx: Ctx): Outcome {
  const i = pieceIndex(req.piece, 'piece', ctx);
  const has = (v: unknown) => v !== undefined && v !== null && v !== '';
  if (!has(req.in) && !has(req.out) && !has(req.start)) throw bad('give in and/or out (source seconds the piece shows) and/or start (edit seconds where it starts on the timeline)');
  const fps = ctx.fps;
  const min = 1 / fps;
  const snap = (x: number) => r3(Math.round(x * fps) / fps);
  const p = ctx.pieces[i]!;
  const s = doc.edl.segments[i]!;
  const src = ctx.sourceDuration < 1e9 ? ctx.sourceDuration : Infinity;
  const inn = has(req.in) ? snap(num(req.in, 'in')) : s.start;
  const out = has(req.out) ? snap(num(req.out, 'out')) : s.end;
  const srcText = Number.isFinite(src) ? `the file is ${r3(src)} s long` : 'source seconds from 0';
  if (inn < 0) throw bad(`in = ${inn} s: the file starts at 0 (${srcText})`);
  if (out > src + 1e-3) throw bad(`out = ${out} s is past the end of the file (${srcText}; in and out are source seconds)`);
  if (out < inn + min - 1e-6) throw bad(`in (${inn} s) must be before out (${out} s), at least one frame (1/${fps} s) apart`);
  for (const [j, o] of doc.edl.segments.entries()) {
    if (j !== i && o.start < out - 0.0025 && o.end > inn + 0.0025) throw bad(`source ${inn}-${out} s overlaps piece ${j} (source ${o.start}-${o.end} s): one moment of the file can only be used once; trim piece ${j} first`);
  }
  const prevEnd = i > 0 ? ctx.pieces[i - 1]!.outEnd : 0;
  const next = ctx.pieces[i + 1];
  const start = has(req.start) ? r4(Math.round(num(req.start, 'start') * fps) / fps) : p.outStart;
  const len = r4((Math.round(out * fps) - Math.round(inn * fps)) / fps);
  if (start < prevEnd - 1e-6) throw bad(`start = ${start} s: piece ${i} cannot start before the end of piece ${i - 1} (${prevEnd} s); move_piece reorders pieces`);
  const ripple = !!req.ripple;
  if (!ripple && next && start + len > next.outStart + 1e-6) {
    throw bad(`piece ${i} would run to ${r4(start + len)} s, over piece ${i + 1} (which starts at ${next.outStart} s): it fits ${r4(next.outStart - start)} s from ${start} s; shorten in/out, start it earlier (not before ${prevEnd} s), or pass ripple: true to push the pieces after it`);
  }
  if (Math.abs(start - p.outStart) > 1e-3 && !ripple && start > p.outStart && !next && false) throw bad('unreachable');
  const segments = doc.edl.segments.slice();
  const gap = Math.max(0, Math.round((start - prevEnd) * fps));
  segments[i] = withGap(seg(s, { start: inn, end: out }), gap, fps);
  if (next && !ripple) {
    const nextGap = Math.max(0, Math.round((next.outStart - start - len) * fps));
    segments[i + 1] = withGap(doc.edl.segments[i + 1]!, nextGap, fps);
  }
  const change: EdlChange = { edl: { ...doc.edl, segments }, lineage: identity(doc.edl) };
  if (JSON.stringify(change.edl.segments) === JSON.stringify(doc.edl.segments)) return unchanged(doc, [`piece ${i} already shows source ${inn}-${out} s from ${start} s`]);
  const r = ripple ? rippled(doc, change, ctx, !!req.remove_orphans) : lifted(doc, change, ctx);
  const q = layoutEdl(change.edl, fps)[i]!;
  return {
    plan: r.plan,
    edl: change.edl,
    words: r.words,
    summary: `Video piece ${i + 1}: source ${q.srcStart.toFixed(2)}-${q.srcEnd.toFixed(2)} s at ${q.outStart.toFixed(2)}-${q.outEnd.toFixed(2)} s on the timeline${ripple ? ' (ripple)' : ''}`,
    removed: [],
    orphaned: r.orphaned,
    notes: ripple ? [] : ['nothing else moved: the space around the piece is gap (black, silence)'],
    extra: { piece: i, timeline: { start: q.outStart, end: q.outEnd }, source: { in: q.srcStart, out: q.srcEnd } },
  };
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
  const ripple = req.ripple !== false;
  let change: EdlChange;
  if (ripple) {
    const segments = doc.edl.segments.slice();
    segments[i] = next;
    change = { edl: { ...doc.edl, segments }, lineage: identity(doc.edl) };
  } else {
    // a plain trim: the frames trimmed off become a gap, nothing else moves; an edge only grows into a gap
    const room = req.edge === 'start' ? p.gapBefore : i + 1 < ctx.pieces.length ? ctx.pieces[i + 1]!.gapBefore : Infinity;
    const grow = req.edge === 'start' ? -moved : moved;
    if (grow > room + 1e-3) {
      throw bad(`piece ${i} can grow its ${req.edge} by at most ${r3(room)} s without moving anything (the gap ${req.edge === 'start' ? 'before' : 'after'} it); pass ripple: true to push the pieces after it`);
    }
    change = trimPiece(doc.edl, i, req.edge, moved, ctx.sourceDuration, fps, { ripple: false });
  }
  const r = ripple ? rippled(doc, change, ctx, !!req.remove_orphans) : lifted(doc, change, ctx);
  const shorter = req.edge === 'start' ? moved > 0 : moved < 0;
  const removed = shorter ? [req.edge === 'start' ? { start: p.outStart, end: r4(p.outStart + moved) } : { start: r4(p.outEnd + moved), end: p.outEnd }] : [];
  return {
    plan: r.plan,
    edl: change.edl,
    words: r.words,
    summary: `Trimmed Video piece ${i + 1} ${req.edge} by ${moved >= 0 ? '+' : ''}${moved.toFixed(2)} s ${ripple ? '(ripple)' : '(gap left, nothing moved)'}`,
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
  const change = movePiece(doc.edl, from, to, ctx.fps);
  const r = rippled(doc, change, ctx, false);
  return { plan: r.plan, edl: change.edl, words: r.words, summary: `Moved Video piece ${from + 1} to position ${to + 1}`, removed: [], orphaned: r.orphaned, notes: [] };
}

/**
 * Close the empty space between the clips of each row: every clip moves left to where the clip before it on its row
 * ends (+ gap), its time params with it. The first clip of a row stays; the footage never has gaps. Transitions (on
 * cuts) and captions (on the words) only move when named; locked rows never.
 */
function closeGaps(req: TrimRequest, doc0: CutDoc, ctx: Ctx): Outcome {
  if (req.rows === undefined) throw bad('rows is required: the row ids whose gaps to close (list_rows), "footage" (the gaps between the video pieces: a ripple), or "all" (the footage and every unlocked row except transitions and captions)');
  const sel = rowSelection(req.rows, doc0.plan);
  let doc = doc0;
  let footageNote = '';
  let footageOrphans: string[] = [];
  if (sel.footage) {
    const idx = req.pieces === undefined ? 'all' : (req.pieces as unknown[]).map((v, k) => pieceIndex(v, `pieces[${k}]`, ctx));
    const change = closePieceGaps(doc.edl, idx);
    if (change.edl !== doc.edl) {
      const secs = r3(ctx.pieces.filter((p) => idx === 'all' || idx.includes(p.index)).reduce((a, p) => a + p.gapBefore, 0));
      const r = rippled(doc, change, ctx, !!req.remove_orphans);
      doc = { ...doc, plan: r.plan, edl: change.edl, words: r.words };
      footageOrphans = r.orphaned;
      footageNote = `closed the gaps of the footage (${secs.toFixed(2)} s; the pieces and clips after them moved left)`;
    }
    if (sel.rows !== 'all' && !(sel.rows as Set<string>).size) {
      if (!footageNote) return unchanged(doc0, ['the footage has no gaps']);
      return { plan: doc.plan, edl: doc.edl, words: doc.words, summary: `Closed the gaps of the footage`, removed: [], orphaned: footageOrphans, notes: [footageNote] };
    }
  }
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
  if (!moved.size) {
    if (footageNote) return { plan: doc.plan, edl: doc.edl, words: doc.words, summary: 'Closed the gaps of the footage', removed: [], orphaned: footageOrphans, notes: [footageNote, `no gaps between clips on ${rows.length ? rows.join(', ') : 'any row'}`] };
    return unchanged(doc, [`no gaps to close on ${rows.length ? rows.join(', ') : 'any row'}`]);
  }
  const effects = doc.plan.effects.map((c) => moved.get(c.id) ?? c);
  return {
    plan: { ...doc.plan, effects },
    edl: doc.edl,
    words: doc.words,
    summary: `Closed the gaps on ${footageNote ? 'the footage and ' : ''}${rows.join(', ')} (${plural(moved.size, 'clip')} moved)`,
    removed: [],
    orphaned: footageOrphans,
    notes: footageNote ? [footageNote] : [],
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
  layoutEdl(edl, fps).map((p) => ({
    index: p.index,
    start: p.outStart,
    end: p.outEnd,
    in: p.srcStart,
    out: p.srcEnd,
    source_start: p.srcStart,
    source_end: p.srcEnd,
    ...(p.gapBefore ? { gap_before: p.gapBefore } : {}),
  }));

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
    case 'lift_pieces':
      return liftPiecesOp(req, doc, ctx);
    case 'trim_piece':
      return trimPieceOp(req, doc, ctx);
    case 'set_piece':
      return setPieceOp(req, doc, ctx);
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
    case 'roll_pieces':
      return rollPiecesOp(req, doc, ctx);
  }
}

/**
 * Rolling edit (the editor's N tool) between Video piece `piece` and the next one: the edit point moves to `to` (edit
 * time) or by `delta`; the left piece ends later / earlier in the source, the right one starts later / earlier, the
 * length of the edit stays and nothing else moves.
 */
function rollPiecesOp(req: TrimRequest, doc: CutDoc, ctx: Ctx): Outcome {
  const i = pieceIndex(req.piece, 'piece', ctx);
  if (i + 1 >= ctx.pieces.length) throw bad(`piece ${i} is the last piece: a roll moves the edit point between a piece and the next one (give the left piece)`);
  if ((req.delta === undefined || req.delta === null) === (req.to === undefined || req.to === null)) throw bad('give either to (the edit time the edit point goes to) or delta (seconds it moves, + = later)');
  const p = ctx.pieces[i]!;
  const q = ctx.pieces[i + 1]!;
  if (q.gapBefore > 0) throw bad(`there is a ${r3(q.gapBefore)} s gap between piece ${i} and piece ${i + 1}: they do not touch, so there is no edit point to roll (close_gaps with rows ["footage"] first, or trim_piece)`);
  const fps = ctx.fps;
  const min = 1 / fps;
  const a = doc.edl.segments[i]!;
  const b = doc.edl.segments[i + 1]!;
  const delta = req.delta !== undefined && req.delta !== null ? num(req.delta, 'delta') : num(req.to, 'to') - p.outEnd;
  const others = doc.edl.segments.filter((_, j) => j !== i && j !== i + 1);
  // the left piece may not run into footage another piece shows, nor past the file; the right one likewise backwards
  const aLimit = Math.min(ctx.sourceDuration, ...others.filter((o) => o.start >= a.end - 0.0025).map((o) => o.start));
  const bLimit = Math.max(0, ...others.filter((o) => o.end <= b.start + 0.0025).map((o) => o.end));
  const lo = Math.max(-(a.end - a.start - min), -(b.start - bLimit));
  const hi = Math.min(b.end - b.start - min, aLimit - a.end);
  const d = Math.round(delta * fps) / fps;
  if (d < lo - 1e-6 || d > hi + 1e-6) {
    throw bad(`the edit point between piece ${i} and piece ${i + 1} (at ${r4(p.outEnd)} s) can roll from ${r4(p.outEnd + lo)} s to ${r4(p.outEnd + hi)} s (each piece keeps at least one frame, no footage is used twice, the source has an end); asked for ${r4(p.outEnd + d)} s`);
  }
  if (Math.abs(d) < min / 2) return unchanged(doc, [`the edit point is already at ${r4(p.outEnd)} s`]);
  const segments = doc.edl.segments.slice();
  segments[i] = seg(a, { end: r3(a.end + d) });
  segments[i + 1] = seg(b, { start: r3(b.start + d) });
  const change: EdlChange = { edl: { ...doc.edl, segments }, lineage: identity(doc.edl) };
  const r = lifted(doc, change, ctx);
  return {
    plan: r.plan,
    edl: change.edl,
    words: r.words,
    summary: `Rolled the edit between Video pieces ${i + 1} and ${i + 2} by ${d >= 0 ? '+' : ''}${d.toFixed(2)} s`,
    removed: [],
    orphaned: [],
    notes: ['a roll keeps the length of the edit: nothing else moved'],
    extra: { piece: i, edit_point: { before: r4(p.outEnd), after: r4(p.outEnd + d) }, left: { in: segments[i]!.start, out: segments[i]!.end }, right: { in: segments[i + 1]!.start, out: segments[i + 1]!.end } },
  };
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
      in: p.srcStart,
      out: p.srcEnd,
      source_start: p.srcStart,
      source_end: p.srcEnd,
      ...(p.gapBefore ? { gap_before: p.gapBefore } : {}),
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
    gaps: pieces.filter((p) => p.gapBefore > 0).map((p) => ({ before_piece: p.index, start: r4(p.outStart - p.gapBefore), end: p.outStart })),
    note:
      'start / end = where the piece is on the timeline (EDIT seconds of the cut video); in / out (= source_start / source_end) = the part of the raw source file it shows; index is 0-based (the editor shows piece numbers from 1). ' +
      'gap_before / gaps: empty timeline before a piece (black, silence) left by a lift or a plain trim; close_gaps with rows ["footage"] closes them. ' +
      'suggested_remove marks dead air the analysis proposes cutting: nothing is removed until ripple_delete_pieces (or another trim) does it.',
  };
}

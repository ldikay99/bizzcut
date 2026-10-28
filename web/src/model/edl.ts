// Base video and audio as editable pieces (CONTRACT "Base video and audio as editable pieces").
// edl.json segments are the Video / Voice clips. Layout mirrors the engine's build_timeline (whole frames), so edit
// times match the re-cut exactly. Every operation also returns the lineage of the new segments, from which effect
// and word times are remapped (ripple): a moment keeps its place in the SOURCE and follows its piece.
import type { Clip, Edl, EdlSegment, EffectSpec, Plan, Word } from '../api/types';
import { paramValue, timeParamKeys } from './plan';
import { DEFAULT_FPS, clamp, r4 } from './time';

export interface Piece {
  index: number;
  srcStart: number;
  srcEnd: number;
  outStart: number;
  outEnd: number;
  audioOffset: number;
  gainDb: number;
  muteAudio: boolean;
  /** the analysis proposes removing this piece (nothing is removed until someone deletes it) */
  suggested: boolean;
  note: string;
}

export interface EdlChange {
  edl: Edl;
  /** for each new segment: the index of the segment it came from, or -1 for new material */
  lineage: number[];
}

/** Frame-exact layout of the segments in edit time (as the cut will be). */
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
      audioOffset: Number(s.audio_offset ?? 0) || 0,
      gainDb: Number(s.gain_db ?? 0) || 0,
      muteAudio: !!s.mute_audio,
      suggested: s.suggested === 'remove',
      note: typeof s.note === 'string' ? s.note : '',
    };
    t += n;
    return p;
  });
}

export function edlDuration(edl: Edl, fps?: number): number {
  const p = layoutEdl(edl, fps);
  return p.length ? p[p.length - 1].outEnd : 0;
}

/** edl.json stores milliseconds (like the server), so a saved edl reads back identical */
const r3 = (x: number) => Math.round(x * 1000) / 1000;

const seg = (s: EdlSegment, patch: Partial<EdlSegment>): EdlSegment => {
  const out: EdlSegment = { ...s, ...patch };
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
  return { edl: { ...edl, segments: order.map((i) => edl.segments[i]) }, lineage: order };
}

export function setPieceAudio(edl: Edl, i: number, patch: { audio_offset?: number; gain_db?: number; mute_audio?: boolean }): EdlChange {
  const s = edl.segments[i];
  if (!s) return { edl, lineage: identity(edl) };
  const segments = edl.segments.slice();
  const p: Partial<EdlSegment> = { ...patch };
  if (p.audio_offset !== undefined) p.audio_offset = r3(clamp(p.audio_offset, -5, 5));
  if (p.gain_db !== undefined) p.gain_db = Math.round(clamp(p.gain_db, -60, 24) * 10) / 10;
  segments[i] = seg(s, p);
  return { edl: { ...edl, segments }, lineage: identity(edl) };
}

/** The edit-time map of a change: old edit time -> new edit time (removed: that moment was cut away). */
export function timeMap(oldEdl: Edl, change: EdlChange, fps = oldEdl.fps ?? DEFAULT_FPS) {
  const oldP = layoutEdl(oldEdl, fps);
  const newP = layoutEdl(change.edl, fps);
  const oldEnd = oldP.length ? oldP[oldP.length - 1].outEnd : 0;
  const newEnd = newP.length ? newP[newP.length - 1].outEnd : 0;
  // where an old piece "was" in the new timeline when it is gone: the start of the next surviving piece
  const anchorFor = (k: number): number => {
    for (let j = 0; j < newP.length; j++) if (change.lineage[j] > k) return newP[j].outStart;
    return newEnd;
  };
  /** `atEnd`: t is the END of an interval (belongs to the piece on its left at a boundary) */
  return (t: number, atEnd = false): { t: number; removed: boolean } => {
    if (!oldP.length) return { t, removed: false };
    const tt = clamp(t, 0, oldEnd);
    let k = oldP.findIndex((p) => (atEnd ? p.outStart < tt && tt <= p.outEnd : p.outStart <= tt && tt < p.outEnd));
    if (k < 0) k = atEnd ? 0 : oldP.length - 1;
    const p = oldP[k];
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
 * Ripple effects and words through an EDL change. Clips on locked lanes (or with `_locked`) keep their times.
 * Time params (at / times / ticks) follow the same map. Keyframes are clip-relative and need nothing.
 */
export function rippleThrough(
  plan: Plan,
  words: Word[],
  oldEdl: Edl,
  change: EdlChange,
  opts: { catalog?: Map<string, EffectSpec>; lockedLanes?: Set<string>; fps?: number } = {},
): RippleResult {
  const fps = opts.fps ?? oldEdl.fps ?? DEFAULT_FPS;
  const map = timeMap(oldEdl, change, fps);
  const newEnd = edlDuration(change.edl, fps);
  const orphaned: string[] = [];
  const min = 1 / fps;
  const effects = plan.effects.map((c): Clip => {
    if (opts.lockedLanes?.has(c.track) || c._locked) return c;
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
    for (const k of timeParamKeys(opts.catalog?.get(c.fx))) {
      const v = paramValue(next[k]);
      if (v === undefined || v === null || v === '' || typeof v === 'boolean') continue;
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

// Base video and audio as editable pieces (CONTRACT "Base video and audio as editable pieces").
// edl.json segments are the Video / Voice clips. Layout mirrors the engine's build_timeline (whole frames), so edit
// times match the re-cut exactly. A piece may have `gap_before` (seconds of empty edit time - black picture, silence -
// before it): a lift or a plain trim leaves a gap where the footage was and nothing else moves, like an NLE; only the
// ripple operations (ripple delete, ripple trim, Q / W, deleting a gap) close up. Every operation also returns the
// lineage of the new segments, from which effect and word times are remapped: a moment keeps its place in the SOURCE
// and follows its piece.
import type { Clip, Edl, EdlSegment, EffectSpec, Plan, Word } from '../api/types';
import { paramValue, timeParamKeys } from './plan';
import { DEFAULT_FPS, clamp, r4 } from './time';

export interface Piece {
  index: number;
  /** empty edit time (s, whole frames) between the previous piece (or 0) and this one */
  gapBefore: number;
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
    const g = gapFrames(s, fps);
    t += g;
    const p: Piece = {
      index,
      gapBefore: r4(g / fps),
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

/** whole frames of empty edit time before a segment */
export function gapFrames(s: EdlSegment | undefined, fps: number): number {
  const g = Number(s?.gap_before ?? 0);
  return Number.isFinite(g) && g > 0 ? Math.round(g * fps) : 0;
}

/** whole frames a segment lasts in the edit (as layoutEdl / the engine count them) */
const pieceFrames = (s: EdlSegment, fps: number) => Math.max(1, Math.round(s.end * fps) - Math.round(s.start * fps));

const seg = (s: EdlSegment, patch: Partial<EdlSegment>): EdlSegment => {
  const out: EdlSegment = { ...s, ...patch };
  out.start = r3(out.start);
  out.end = r3(out.end);
  for (const k of ['audio_offset', 'gain_db', 'gap_before'] as const) if (!out[k]) delete out[k];
  if (out.gap_before !== undefined) out.gap_before = r3(Number(out.gap_before));
  if (!out.mute_audio) delete out.mute_audio;
  return out;
};

/** the segment with `frames` of gap before it */
const withGap = (s: EdlSegment, frames: number, fps: number): EdlSegment => seg(s, { gap_before: frames > 0 ? frames / fps : 0 });

const identity = (edl: Edl) => edl.segments.map((_, i) => i);

export interface TrimOpts {
  /**
   * true (ripple trim: Q / W, the B tool): the pieces after follow the edge. false (a plain trim, the V tool): only the
   * trimmed footage goes, a gap stays where it was and nothing else moves; an edge only extends into a gap (or, the
   * last piece's end, into the rest of the source).
   */
  ripple?: boolean;
}

/** Drag an edge of piece i by `delta` seconds of edit time (= source time inside the piece). */
export function trimPiece(edl: Edl, i: number, edge: 'start' | 'end', delta: number, sourceDuration: number, fps = edl.fps ?? DEFAULT_FPS, opts: TrimOpts = {}): EdlChange {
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
    // the piece's end stays where it is: the frames trimmed off its head become gap (an extension eats the gap)
    const gap = gapFrames(s, fps);
    const next = seg(s, { start: clamp(s.start + delta, Math.max(0, s.start - gap / fps), s.end - min) });
    segments[i] = withGap(next, Math.max(0, gap + n0 - pieceFrames(next, fps)), fps);
  } else {
    // the next piece stays where it is: the frames trimmed off this tail become its gap
    const after = edl.segments[i + 1];
    const room = after ? gapFrames(after, fps) / fps : Infinity;
    const next = seg(s, { end: clamp(s.end + delta, s.start + min, Math.max(s.end, Math.min(srcEnd, s.end + room))) });
    segments[i] = next;
    if (after) segments[i + 1] = withGap(after, Math.max(0, gapFrames(after, fps) + n0 - pieceFrames(next, fps)), fps);
  }
  return { edl: { ...edl, segments }, lineage: identity(edl) };
}

export interface PiecePlace {
  /** edit seconds where the piece starts on the timeline */
  start?: number;
  /** source seconds of the file it starts / stops showing */
  in?: number;
  out?: number;
}

/**
 * Place piece i explicitly: which part of the file it shows (in / out, source seconds) and where it starts on the
 * timeline (start, edit seconds). Nothing else moves: the piece stays between the end of the piece before it and the
 * start of the piece after it (the space around it is gap), and a part of the file another piece shows is never used
 * twice. Changing in or out keeps the timeline start (the end follows the length); moving start keeps the length.
 * Values out of range are clamped (snapped to frames).
 */
export function placePiece(edl: Edl, i: number, want: PiecePlace, sourceDuration: number, fps = edl.fps ?? DEFAULT_FPS): EdlChange {
  const P = layoutEdl(edl, fps);
  const p = P[i];
  const s = edl.segments[i];
  if (!p || !s) return { edl, lineage: identity(edl) };
  const min = 1 / fps;
  const snap = (x: number) => r3(Math.round(x * fps) / fps);
  const prevEnd = i > 0 ? P[i - 1].outEnd : 0;
  const next = P[i + 1];
  // the file around this piece that no other piece shows
  let lo = 0;
  let hi = Math.max(s.end, sourceDuration);
  edl.segments.forEach((o, j) => {
    if (j === i) return;
    if (o.end <= s.start + 0.0025) lo = Math.max(lo, o.end);
    else if (o.start >= s.end - 0.0025) hi = Math.min(hi, o.start);
  });
  let inn = clamp(snap(want.in ?? s.start), lo, hi - min);
  let out = clamp(snap(want.out ?? s.end), inn + min, hi);
  let start = Math.round(clamp(want.start ?? p.outStart, prevEnd, next ? next.outStart - min : Infinity) * fps) / fps;
  const frames = () => Math.max(1, Math.round(out * fps) - Math.round(inn * fps));
  if (next && start + frames() / fps > next.outStart + 1e-6) {
    if (want.start !== undefined && want.in === undefined && want.out === undefined) start = Math.max(prevEnd, next.outStart - frames() / fps);
    else {
      // a longer piece that does not fit: it stops where the next piece starts
      const room = Math.round((next.outStart - start) * fps);
      if (want.in !== undefined && want.out === undefined) inn = r3((Math.round(out * fps) - room) / fps);
      else out = r3((Math.round(inn * fps) + room) / fps);
    }
  }
  const segments = edl.segments.slice();
  segments[i] = withGap(seg(s, { start: inn, end: out }), Math.max(0, Math.round((start - prevEnd) * fps)), fps);
  if (next) segments[i + 1] = withGap(edl.segments[i + 1], Math.max(0, Math.round((next.outStart - start) * fps) - frames()), fps);
  // the same frames (only a rounding of the stored seconds changed): no edit
  const Q = layoutEdl({ ...edl, segments }, fps);
  const same = Q.every((q, k) => q.srcStart === P[k].srcStart && q.srcEnd === P[k].srcEnd && q.outStart === P[k].outStart);
  return same ? { edl, lineage: identity(edl) } : { edl: { ...edl, segments }, lineage: identity(edl) };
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
 * Remove pieces. Ripple (the default: Shift+Delete, the AI's ripple delete): the pieces after close up by the removed
 * footage (a gap before a removed piece stays). Lift (`ripple: false`, Delete): a gap of the same length stays where
 * the pieces were and nothing else moves (a gap at the very end is dropped: the edit just ends earlier).
 */
export function deletePieces(edl: Edl, idx: number[], opts: { ripple?: boolean; fps?: number } = {}): EdlChange {
  const fps = opts.fps ?? edl.fps ?? DEFAULT_FPS;
  const lift = opts.ripple === false;
  const del = new Set(idx);
  if (!edl.segments.some((_, i) => !del.has(i)) || !edl.segments.some((_, i) => del.has(i))) return { edl, lineage: identity(edl) };
  const segments: EdlSegment[] = [];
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

/** Lift pieces: remove them and leave a gap of their length (nothing else moves). */
export function liftPieces(edl: Edl, idx: number[], fps = edl.fps ?? DEFAULT_FPS): EdlChange {
  return deletePieces(edl, idx, { ripple: false, fps });
}

/** Delete the gaps before pieces `idx` (or every gap): a ripple, the pieces after move left by the gap. */
export function closeGaps(edl: Edl, idx: number[] | 'all'): EdlChange {
  const want = idx === 'all' ? null : new Set(idx);
  let changed = false;
  const segments = edl.segments.map((s, i) => {
    if ((want && !want.has(i)) || !s.gap_before) return s;
    changed = true;
    return seg(s, { gap_before: 0 });
  });
  return changed ? { edl: { ...edl, segments }, lineage: identity(edl) } : { edl, lineage: identity(edl) };
}

export interface Gap {
  /** the piece after the gap (the gap is its gap_before) */
  index: number;
  start: number;
  end: number;
}

/** Edit-time ranges of the gaps between pieces. */
export function gapsOf(pieces: Piece[]): Gap[] {
  return pieces.filter((p) => p.gapBefore > 0).map((p) => ({ index: p.index, start: r4(p.outStart - p.gapBefore), end: p.outStart }));
}

/**
 * Move piece `from` so it ends up at position `to` (0-based, in the new order). A gap before the moved piece stays
 * where it was (it goes to the piece that followed it); the piece arrives without one.
 */
export function movePiece(edl: Edl, from: number, to: number, fps = edl.fps ?? DEFAULT_FPS): EdlChange {
  const n = edl.segments.length;
  if (from < 0 || from >= n) return { edl, lineage: identity(edl) };
  const t = clamp(to, 0, n - 1);
  if (t === from) return { edl, lineage: identity(edl) };
  const src = edl.segments.slice();
  const g = gapFrames(src[from], fps);
  if (g) {
    src[from] = seg(src[from], { gap_before: 0 });
    if (src[from + 1]) src[from + 1] = withGap(src[from + 1], gapFrames(src[from + 1], fps) + g, fps);
  }
  const order = identity(edl);
  order.splice(from, 1);
  order.splice(t, 0, from);
  return { edl: { ...edl, segments: order.map((i) => src[i]) }, lineage: order };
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
  const map = (t: number, atEnd = false): { t: number; removed: boolean } => {
    if (!oldP.length) return { t, removed: false };
    const tt = clamp(t, 0, oldEnd);
    let k = oldP.findIndex((p) => (atEnd ? p.outStart < tt && tt <= p.outEnd : p.outStart <= tt && tt < p.outEnd));
    if (k < 0 && tt < oldEnd - 1e-9) {
      // inside a gap: the empty time keeps its distance to the piece after it (never before the piece in front of it)
      const j = oldP.findIndex((p) => (atEnd ? p.outStart >= tt - 1e-9 : p.outStart > tt + 1e-9));
      if (j >= 0 && !(atEnd && tt <= 1e-9)) {
        const next = map(oldP[j].outStart);
        const floor = j > 0 ? map(oldP[j - 1].outEnd, true).t : 0;
        const at = next.t - (oldP[j].outStart - tt);
        return { t: r4(Math.max(floor, at)), removed: at < floor - 1e-6 };
      }
    }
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
  return map;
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

// Edit time <-> source time through the pieces of the EDL being edited, for playing the SOURCE live while the
// server rebuilds cut.mp4 after a Video-piece edit (delete, reorder, trim, split): the player shows the new cut at
// once instead of the old file. The current cut's timeline (cut.timeline.json) maps source time back to the cut,
// so the compositor keeps using the cut's face track, shots and matte for the same moments.
import type { CutTimeline, Edl } from '../api/types';
import type { Piece } from './edl';
import { layoutEdl } from './edl';

export interface EdlMap {
  /** pieces of the edited EDL in edit time */
  pieces: Piece[];
  /** edit-time length of the edited EDL */
  duration: number;
  fps: number;
  /** piece holding edit time t (clamped to the first / last); in a gap: the piece after it */
  pieceAt(t: number): number;
  /** edit time t is in a gap of the footage (black picture, silence) */
  gapAt(t: number): boolean;
  /** source time shown at edit time t (in a gap: the first frame of the piece after it, where the video waits) */
  toMedia(t: number): number;
  /** edit time of source time m, read inside piece k */
  toEdit(m: number, k: number): number;
  /** time in the CURRENT cut.mp4 that shows source time src (the nearest moment it has when it lacks it) */
  srcToCut(src: number): number;
}

interface Run {
  srcStart: number;
  srcEnd: number;
  outStart: number;
  outEnd: number;
}

/** contiguous pieces (a split, or pieces the cut joined) compared as one run */
function runs(list: Run[], tol: number): Run[] {
  const out: Run[] = [];
  for (const r of list) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.srcEnd - r.srcStart) <= tol && Math.abs(last.outEnd - r.outStart) <= tol) {
      last.srcEnd = r.srcEnd;
      last.outEnd = r.outEnd;
    } else out.push({ ...r });
  }
  return out;
}

/** true when cut.mp4 (its timeline) already is this EDL: nothing to play from the source */
export function cutIsCurrent(edl: Edl | null | undefined, tl: CutTimeline | null | undefined, fps: number): boolean {
  if (!edl?.segments?.length || !tl?.segments?.length) return true;
  const tol = 1.5 / fps;
  const a = runs(layoutEdl(edl, fps), tol);
  const b = runs(tl.segments.map((s) => ({ srcStart: s.src_start, srcEnd: s.src_end, outStart: s.out_start, outEnd: s.out_end })), tol);
  if (a.length !== b.length) return false;
  return a.every((r, i) => Math.abs(r.srcStart - b[i].srcStart) <= tol && Math.abs(r.srcEnd - b[i].srcEnd) <= tol && Math.abs(r.outStart - b[i].outStart) <= tol);
}

export function buildEdlMap(edl: Edl, fps: number, tl: CutTimeline | null | undefined): EdlMap {
  const pieces = layoutEdl(edl, fps);
  const duration = pieces.length ? pieces[pieces.length - 1].outEnd : 0;
  const segs = tl?.segments ?? [];
  const last = (t: number) => {
    let lo = 0;
    let hi = pieces.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (pieces[mid].outStart <= t + 1e-6) lo = mid;
      else hi = mid - 1;
    }
    return Math.max(0, lo);
  };
  // a piece ends at outEnd: past it (before the next piece starts) is the gap of the next piece
  const pieceAt = (t: number) => {
    const k = last(t);
    const p = pieces[k];
    if (p && t < p.outStart - 1e-6) return k; // before the first piece: its gap
    return p && t >= p.outEnd - 1e-6 && k + 1 < pieces.length ? k + 1 : k;
  };
  const gapAt = (t: number) => {
    const p = pieces[pieceAt(t)];
    return !!p && t < duration - 1e-6 && t < p.outStart - 1e-6;
  };
  return {
    pieces,
    duration,
    fps,
    pieceAt,
    gapAt,
    toMedia(t) {
      const p = pieces[pieceAt(t)];
      if (!p) return t;
      return p.srcStart + Math.max(0, Math.min(t - p.outStart, p.srcEnd - p.srcStart - 0.25 / fps));
    },
    toEdit(m, k) {
      const p = pieces[Math.max(0, Math.min(pieces.length - 1, k))];
      if (!p) return m;
      return p.outStart + Math.max(0, Math.min(m - p.srcStart, p.outEnd - p.outStart));
    },
    srcToCut(src) {
      if (!segs.length) return src;
      let best = 0;
      let bestD = Infinity;
      for (const s of segs) {
        if (src >= s.src_start && src < s.src_end) return s.out_start + (src - s.src_start);
        const d = src < s.src_start ? s.src_start - src : src - s.src_end;
        if (d < bestD) {
          bestD = d;
          best = src < s.src_start ? s.out_start : Math.max(s.out_start, s.out_end - 1 / fps);
        }
      }
      return best;
    },
  };
}

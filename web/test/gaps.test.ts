// Footage edits like an NLE: a cut moves nothing, a plain trim or a lift removes only that footage and leaves a gap
// (black picture, silence) - every other frame of the edit keeps showing the same moment of the source at the same
// time. Only the ripple edits (Shift+Delete, the ripple tool, Q / W, deleting a gap) close up.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Edl, Plan } from '../src/api/types';
import { closeGaps, deletePieces, gapsOf, layoutEdl, liftPieces, movePiece, splitPiece, timeMap, trimPiece } from '../src/model/edl';
import { buildEdlMap } from '../src/model/edlMap';
import { rollPieces } from '../src/model/tools';
import { createHistory } from '../src/model/history';
import { playback } from '../src/state/playback';
import { closeGapsAt, trimPieceFrom } from '../src/state/pieces';
import { deleteSelection, deselect } from '../src/state/selection';
import { getDoc, useEditor } from '../src/state/store';
import { catalog, clip, get, plan } from './helpers';

vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined, dispatchEvent: () => true });

const FPS = 30;

/** the source frame shown at edit frame f, or null in a gap / after the end */
function shown(e: Edl, f: number): number | null {
  for (const p of layoutEdl(e, FPS)) {
    const a = Math.round(p.outStart * FPS);
    const b = Math.round(p.outEnd * FPS);
    if (f >= a && f < b) return Math.round(p.srcStart * FPS) + (f - a);
  }
  return null;
}
const frames = (e: Edl) => Math.round((layoutEdl(e, FPS).at(-1)?.outEnd ?? 0) * FPS);

/** every edit frame outside [lo, hi) shows the same source frame before and after */
function onlyChanged(before: Edl, after: Edl, lo: number, hi: number) {
  const n = Math.max(frames(before), frames(after));
  const moved: number[] = [];
  for (let f = 0; f < n; f++) {
    if (f >= lo && f < hi) continue;
    const a = shown(before, f);
    const b = shown(after, f);
    // after the end of the shorter one only the trimmed tail may be missing
    if (a !== b && !(b === null && f >= frames(after) && f >= lo)) moved.push(f);
  }
  expect(moved).toEqual([]);
}

// the class project's edit: reordered pieces, odd millisecond ends
const cls: Edl = {
  fps: 30,
  segments: [
    { start: 287.65, end: 292.05 },
    { start: 295.85, end: 311.45 },
    { start: 44.45, end: 54.15 },
    { start: 72.05, end: 80.35 },
    { start: 86.65, end: 105.35 },
  ],
};

describe('layout with gaps', () => {
  it('a gap_before pushes the piece (whole frames) and everything after it', () => {
    const e: Edl = { fps: FPS, segments: [{ start: 0, end: 2 }, { start: 5, end: 8, gap_before: 1.5 }, { start: 10, end: 11 }] };
    const p = layoutEdl(e, FPS);
    expect(p.map((x) => [x.outStart, x.outEnd, x.gapBefore])).toEqual([[0, 2, 0], [3.5, 6.5, 1.5], [6.5, 7.5, 0]]);
    expect(gapsOf(p)).toEqual([{ index: 1, start: 2, end: 3.5 }]);
  });
});

describe('a razor cut moves nothing', () => {
  it('splitting any piece keeps every frame', () => {
    for (const [i, t] of [[0, 2.1], [1, 10], [2, 22.37], [4, 40]] as const) {
      const ch = splitPiece(cls, i, t, FPS);
      expect(ch.edl.segments).toHaveLength(cls.segments.length + 1);
      onlyChanged(cls, ch.edl, 0, 0);
    }
  });
  it('a split of a piece that has a gap keeps the gap before the first half only', () => {
    const e: Edl = { fps: FPS, segments: [{ start: 0, end: 2 }, { start: 5, end: 8, gap_before: 1 }] };
    const ch = splitPiece(e, 1, 4, FPS);
    expect(ch.edl.segments.map((s) => s.gap_before)).toEqual([undefined, 1, undefined]);
    onlyChanged(e, ch.edl, 0, 0);
  });
});

describe('plain trim (selection tool): only the trimmed footage goes', () => {
  it('head trim: the piece end and everything after stay, a gap replaces the trimmed frames', () => {
    const p0 = layoutEdl(cls, FPS)[2];
    const ch = trimPiece(cls, 2, 'start', 1.5, 700, FPS, { ripple: false });
    const p1 = layoutEdl(ch.edl, FPS)[2];
    expect(p1.outEnd).toBe(p0.outEnd);
    expect(p1.gapBefore).toBe(1.5);
    expect(p1.srcStart).toBeCloseTo(p0.srcStart + 1.5, 4);
    const lo = Math.round(p0.outStart * FPS);
    onlyChanged(cls, ch.edl, lo, lo + 45);
    for (let f = lo; f < lo + 45; f++) expect(shown(ch.edl, f)).toBeNull();
  });

  it('tail trim: the next piece stays where it is', () => {
    const p0 = layoutEdl(cls, FPS)[1];
    const ch = trimPiece(cls, 1, 'end', -2, 700, FPS, { ripple: false });
    expect(layoutEdl(ch.edl, FPS)[2].outStart).toBe(layoutEdl(cls, FPS)[2].outStart);
    const hi = Math.round(p0.outEnd * FPS);
    onlyChanged(cls, ch.edl, hi - 60, hi);
  });

  it('tail trim of the last piece just ends the edit earlier', () => {
    const ch = trimPiece(cls, 4, 'end', -1, 700, FPS, { ripple: false });
    expect(frames(ch.edl)).toBe(frames(cls) - 30);
    onlyChanged(cls, ch.edl, frames(cls) - 30, frames(cls));
  });

  it('an edge extends only into the gap next to it (nothing is pushed)', () => {
    const t = trimPiece(cls, 2, 'start', 1, 700, FPS, { ripple: false }).edl;
    // back by 3 s: only the 1 s gap is there
    const back = trimPiece(t, 2, 'start', -3, 700, FPS, { ripple: false }).edl;
    expect(back.segments[2]).toEqual(cls.segments[2]);
    onlyChanged(cls, back, 0, 0);
    // no gap: the head cannot grow
    expect(trimPiece(cls, 3, 'start', -1, 700, FPS, { ripple: false }).edl.segments[3]).toEqual(cls.segments[3]);
    // the tail of a piece with a gap after it grows into the gap
    const t2 = trimPiece(cls, 1, 'end', -2, 700, FPS, { ripple: false }).edl;
    const grown = trimPiece(t2, 1, 'end', 5, 700, FPS, { ripple: false }).edl;
    expect(grown.segments[1].end).toBe(cls.segments[1].end);
    expect(grown.segments[2].gap_before).toBeUndefined();
  });

  it('ripple trim (the B tool, Q / W) still closes up', () => {
    const ch = trimPiece(cls, 2, 'start', 1.5, 700, FPS, { ripple: true });
    expect(frames(ch.edl)).toBe(frames(cls) - 45);
    expect(ch.edl.segments[2].gap_before).toBeUndefined();
  });
});

describe('lift and ripple delete', () => {
  it('lift leaves a gap of the same length, nothing moves', () => {
    const ch = liftPieces(cls, [1], FPS);
    const p = layoutEdl(cls, FPS)[1];
    expect(ch.edl.segments).toHaveLength(4);
    expect(frames(ch.edl)).toBe(frames(cls));
    onlyChanged(cls, ch.edl, Math.round(p.outStart * FPS), Math.round(p.outEnd * FPS));
  });
  it('lifting the last piece ends the edit earlier (no gap at the end)', () => {
    const ch = liftPieces(cls, [4], FPS);
    expect(ch.edl.segments.at(-1)).toEqual(cls.segments[3]);
  });
  it('ripple delete keeps a gap that was before the removed piece', () => {
    const lifted = liftPieces(cls, [1], FPS).edl;
    const r = deletePieces(lifted, [1], { ripple: true, fps: FPS }).edl;
    // piece 2 (old 3) now follows the gap that held old pieces 1 and 2
    expect(r.segments[1].gap_before).toBeCloseTo(15.6, 3);
  });
  it('closing a gap is the ripple', () => {
    const lifted = liftPieces(cls, [1], FPS).edl;
    expect(closeGaps(lifted, [1]).edl.segments).toEqual(deletePieces(cls, [1]).edl.segments);
    expect(closeGaps(cls, 'all').edl).toBe(cls);
  });
  it('a moved piece leaves its gap where it was', () => {
    const lifted = liftPieces(cls, [1], FPS).edl; // gap before (new) piece 1
    const m = movePiece(lifted, 1, 3, FPS).edl;
    expect(m.segments[3].gap_before).toBeUndefined();
    expect(m.segments[1].gap_before).toBeCloseTo(15.6, 3);
  });
  it('the rolling edit needs touching pieces', () => {
    const lifted = liftPieces(cls, [1], FPS).edl;
    expect(rollPieces(lifted, 0, 'end', 0.5, 700, FPS).edl).toBe(lifted);
  });
});

describe('time map through gaps', () => {
  it('moments in a gap keep their distance to the piece after it on a ripple', () => {
    const lifted = liftPieces(cls, [1], FPS).edl;
    const p = layoutEdl(lifted, FPS);
    const map = timeMap(lifted, closeGaps(lifted, [1]), FPS);
    // 1 s before the piece after the gap: 1 s before where that piece is now (clamped to the end of the piece before)
    expect(map(p[1].outStart - 1).t).toBeCloseTo(p[0].outEnd, 3);
    expect(map(p[1].outStart + 1).t).toBeCloseTo(p[0].outEnd + 1, 3);
    // a non-ripple change maps every kept moment to itself
    const m2 = timeMap(cls, liftPieces(cls, [1], FPS), FPS);
    expect(m2(25).t).toBeCloseTo(25, 4);
    expect(m2(6).removed).toBe(true);
  });
});

describe('live playback map', () => {
  it('knows the gaps: black there, the video waits on the next piece', () => {
    const lifted = liftPieces(cls, [1], FPS).edl;
    const m = buildEdlMap(lifted, FPS, null);
    const p = m.pieces;
    const mid = (p[0].outEnd + p[1].outStart) / 2;
    expect(m.gapAt(mid)).toBe(true);
    expect(m.pieceAt(mid)).toBe(1);
    expect(m.toMedia(mid)).toBeCloseTo(p[1].srcStart, 4);
    expect(m.gapAt(p[1].outStart + 0.1)).toBe(false);
    expect(m.toMedia(p[1].outStart + 0.1)).toBeCloseTo(p[1].srcStart + 0.1, 4);
    expect(m.gapAt(p[0].outStart + 0.1)).toBe(false);
    expect(m.gapAt(m.duration + 1)).toBe(false);
  });
});

describe('editor commands', () => {
  const start: Plan = plan(clip('z', 'camera', 25, 27), clip('o', 'overlay', 6, 8));
  const words = [{ w: 'a', s: 1, e: 1.4 }, { w: 'b', s: 6, e: 6.3 }, { w: 'c', s: 25, e: 25.4 }];
  beforeEach(() => {
    useEditor.setState({ catalog, duration: 60, fps: FPS, history: createHistory({ plan: start, words, edl: cls }), selection: [] });
    deselect();
    playback.setDuration(60);
  });

  it('Delete on a piece lifts: effect clips keep their times, words of the lifted footage go', () => {
    useEditor.setState({ selection: ['piece:1'] });
    expect(deleteSelection()).toBe(true);
    const d = getDoc();
    expect(d.plan).toBe(start);
    expect(d.words.map((w) => [w.w, w.s])).toEqual([['a', 1], ['c', 25]]);
    expect(frames(d.edl!)).toBe(frames(cls));
  });

  it('a plain trim drag keeps the plan; the ripple tool moves the clips after it', () => {
    const origin = getDoc();
    trimPieceFrom(origin, 1, 'start', 2, 'g1', false);
    expect(getDoc().plan).toBe(start);
    expect(get(getDoc().plan, 'z').start).toBe(25);
    trimPieceFrom(origin, 1, 'start', 2, 'g2', true);
    expect(get(getDoc().plan, 'z').start).toBeCloseTo(23, 3);
  });

  it('selecting a gap and pressing Delete closes it (ripple)', () => {
    useEditor.setState({ selection: ['piece:1'] });
    deleteSelection();
    useEditor.setState({ selection: ['gap:1'] });
    expect(deleteSelection()).toBe(true);
    const d = getDoc();
    expect(d.edl!.segments.some((s) => s.gap_before)).toBe(false);
    expect(get(d.plan, 'z').start).toBeCloseTo(25 - 15.6, 3);
    expect(closeGapsAt('all')).toBe(false);
  });
});

describe('explicit ranges: where on the timeline, which part of the file', () => {
  it('placePiece shows a part of the file at a timeline time, nothing else moves', async () => {
    const { placePiece } = await import('../src/model/edl');
    const lifted = liftPieces(cls, [3], FPS).edl; // a gap where old piece 3 was (8.3 s long)
    const p = layoutEdl(lifted, FPS);
    const gapStart = p[2].outEnd;
    // the last piece (old 4) starts 2 s into the gap, keeping its length
    const want = gapStart + 2;
    const ch = placePiece(lifted, 3, { start: want }, 700, FPS);
    const q = layoutEdl(ch.edl, FPS);
    expect(q[3].outStart).toBeCloseTo(want, 4);
    expect(q[3].srcStart).toBe(p[3].srcStart);
    expect(q[3].outEnd).toBeCloseTo(p[3].outEnd - 8.3 + 2, 4);
    for (let k = 0; k < 3; k++) expect(q[k]).toEqual(p[k]);
    // in / out: show 90.0 - 92.5 s of the file in the gap at its start
    const c2 = placePiece(lifted, 3, { start: gapStart, in: 90, out: 92.5 }, 700, FPS);
    const r = layoutEdl(c2.edl, FPS)[3];
    expect([r.outStart, r.outEnd, r.srcStart, r.srcEnd]).toEqual([gapStart, gapStart + 2.5, 90, 92.5]);
    // a part of the file another piece shows is never reused: clamped to the free file around it
    const e: Edl = { fps: FPS, segments: [{ start: 0, end: 2 }, { start: 5, end: 8, gap_before: 3 }] };
    const c3 = placePiece(e, 1, { in: 1 }, 700, FPS);
    expect(c3.edl.segments[1]).toEqual({ start: 2, end: 8, gap_before: 3 });
    // a longer piece between touching neighbours does not fit: it keeps its length
    expect(placePiece(cls, 1, { in: 293 }, 700, FPS).edl).toBe(cls);
    // no room for a longer piece between touching neighbours: it is clamped, nothing moves
    const c4 = placePiece(cls, 2, { out: 60 }, 700, FPS);
    expect(c4.edl).toBe(cls);
  });

  it('media clips: out = in + length x speed; a new out changes the end, keeping the speed', async () => {
    const { mediaOut, mediaRangePatch } = await import('../src/model/mediaClip');
    const m = clip('m', 'video-2', 10, 14, { fx: 'media', in: 2, speed: 2 } as never);
    expect(mediaOut(m)).toBe(10);
    expect(mediaRangePatch(m, { out: 12 }, 30)).toEqual({ start: 10, end: 15, in: 2 });
    expect(mediaRangePatch(m, { in: 4 }, 30)).toEqual({ start: 10, end: 13, in: 4 });
    expect(mediaRangePatch(m, { start: 20 }, 30)).toEqual({ start: 20, end: 24, in: 2 });
    expect(mediaRangePatch(m, { end: 12 }, 30)).toEqual({ start: 10, end: 12, in: 2 });
    // never past the end of the file
    expect(mediaRangePatch(m, { out: 99 }, 30, 11)).toEqual({ start: 10, end: 14.5, in: 2 });
  });
});

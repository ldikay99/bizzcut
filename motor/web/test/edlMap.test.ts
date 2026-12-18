import { describe, expect, it } from 'vitest';
import type { CutTimeline, Edl } from '../src/api/types';
import { deletePieces, movePiece } from '../src/model/edl';
import { buildEdlMap, cutIsCurrent } from '../src/model/edlMap';

const edl: Edl = { fps: 30, segments: [{ start: 0, end: 3.58 }, { start: 4.89, end: 9.62 }, { start: 10.17, end: 15.66 }] };
// what the engine's cut of that EDL looks like (whole frames)
const tl: CutTimeline = {
  fps: 30,
  duration: 13.8,
  cuts: [],
  segments: [
    { src_start: 0, src_end: 3.5667, out_start: 0, out_end: 3.5667 },
    { src_start: 4.9, src_end: 9.6333, out_start: 3.5667, out_end: 8.3 },
    { src_start: 10.1667, src_end: 15.6667, out_start: 8.3, out_end: 13.8 },
  ],
};

describe('edited Video pieces played from the source', () => {
  it('knows when the cut already is the EDL', () => {
    expect(cutIsCurrent(edl, tl, 30)).toBe(true);
    expect(cutIsCurrent(deletePieces(edl, [1]).edl, tl, 30)).toBe(false);
    expect(cutIsCurrent(movePiece(edl, 0, 2).edl, tl, 30)).toBe(false);
    // a split piece is still the same cut
    const split: Edl = { ...edl, segments: [{ start: 0, end: 2 }, { start: 2, end: 3.58 }, ...edl.segments.slice(1)] };
    expect(cutIsCurrent(split, tl, 30)).toBe(true);
    expect(cutIsCurrent(edl, null, 30)).toBe(true);
  });

  it('maps edit time to source time through the edited pieces, and source time back to the old cut', () => {
    const m = buildEdlMap(deletePieces(edl, [1]).edl, 30, tl);
    expect(m.pieces).toHaveLength(2);
    expect(m.duration).toBeCloseTo(3.5667 + 5.5, 3);
    expect(m.toMedia(1)).toBeCloseTo(1, 3);
    // 0.5 s into the second piece = 0.5 s after the third segment's start in the source
    const t = m.pieces[1].outStart + 0.5;
    expect(m.toMedia(t)).toBeCloseTo(m.pieces[1].srcStart + 0.5, 3);
    expect(m.pieceAt(t)).toBe(1);
    expect(m.toEdit(m.pieces[1].srcStart + 0.5, 1)).toBeCloseTo(t, 3);
    // that source moment is at 8.3 + 0.5 in the old cut
    expect(m.srcToCut(m.toMedia(t))).toBeCloseTo(8.3 + 0.5 + (m.pieces[1].srcStart - 10.1667), 2);
    // footage the old cut lacks maps to its nearest moment
    expect(m.srcToCut(4.2)).toBeGreaterThanOrEqual(3.5);
  });
});

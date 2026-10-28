import { describe, expect, it } from 'vitest';
import { frameCandidates, pickDistinct, sigDistance, slotCount, srcToEdit } from '../src/model/autofill';

const segs = [
  { src_start: 0, src_end: 4, out_start: 0, out_end: 4 },
  { src_start: 6, src_end: 12, out_start: 4, out_end: 10 },
];

describe('fill from the video', () => {
  it('maps source time through the kept segments', () => {
    expect(srcToEdit(segs, 2)).toBe(2);
    expect(srcToEdit(segs, 7)).toBe(5);
    expect(srcToEdit(segs, 5)).toBeNull();
  });

  it('one frame per shot, more inside long shots, longest first, the clip itself last', () => {
    const c = frameCandidates({ duration: 10, cuts: [4], segments: segs, shots: [{ s: 0, e: 2 }, { s: 2, e: 12 }], avoid: [0, 1.9], fps: 30 });
    // spans: [0,2] [2,4] [4,10]: the 6 s shot gives 3 frames, the clip's own span goes last
    expect(c.map((x) => x.t)).toEqual([7.02, 5.22, 8.82, 3.02, 1.02]);
    expect(c[c.length - 1].t).toBeLessThan(2);
    expect(frameCandidates({ duration: 0 })).toEqual([]);
    // tiny spans (jump cuts 0.1 s apart) are skipped
    expect(frameCandidates({ duration: 2, cuts: [1, 1.1, 1.2] }).length).toBeGreaterThan(0);
  });

  it('picks distinct frames, relaxing the bar only when it has to', () => {
    const cands = [0, 1, 2, 3].map((t) => ({ t, weight: 10 - t }));
    const a = [10, 10, 10];
    const sigs = [a, [11, 10, 10], [80, 80, 80], [10, 12, 10]];
    expect(sigDistance(a, [13, 10, 10])).toBe(1);
    expect(pickDistinct(cands, sigs, 2)).toEqual([0, 2]);
    expect(pickDistinct(cands, sigs, 4)).toEqual([0, 1, 2, 3]);
    expect(pickDistinct(cands, [null, null, null, null], 3)).toEqual([0, 1, 2]);
  });

  it('slot count from the spec', () => {
    expect(slotCount(3, {})).toBe(3);
    expect(slotCount('count', { count: 9 })).toBe(9);
    expect(slotCount('count', {}, 6)).toBe(6);
    expect(slotCount(undefined, {}, 5)).toBe(5);
  });
});

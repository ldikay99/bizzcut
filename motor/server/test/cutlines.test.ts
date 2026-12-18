import { describe, expect, it } from 'vitest';
import { checkEdl } from '../src/services/projects.js';
import { splitAtCutLines } from '../src/services/studio.js';

describe('new projects keep the whole video', () => {
  const keep = [{ s: 0, e: 1.934 }, { s: 1.934, e: 4.568 }, { s: 4.567, e: 9.967 }, { s: 12.067, e: 21.4 }, { s: 60.148, e: 62.182 }];
  const dead = [{ s: 9.97, e: 12.07, kind: 'jump_cut' }, { s: 21.4, e: 60.148, kind: 'dead_air' }];
  const segs = splitAtCutLines(62.182, keep, dead);

  it('covers the source end to end with no gap', () => {
    expect(segs[0]!.start).toBe(0);
    expect(segs.at(-1)!.end).toBe(62.182);
    for (let i = 1; i < segs.length; i++) expect(segs[i]!.start).toBe(segs[i - 1]!.end);
  });

  it('marks what the analysis would drop instead of dropping it', () => {
    const marked = segs.filter((s) => s.suggested === 'remove');
    expect(marked.map((s) => [s.start, s.end])).toEqual([[9.967, 12.067], [21.4, 60.148]]);
    expect(marked[0]!.note).toMatch(/jump cut/);
  });

  it('is a valid edl (millisecond overlaps from frame snapping are tolerated)', () => {
    expect(checkEdl({ segments: segs }).errors).toEqual([]);
    const r = checkEdl({ segments: [{ start: 0, end: 4.568 }, { start: 4.567, end: 6 }] });
    expect(r.errors).toEqual([]);
    expect(r.edl!.segments[1]!.start).toBe(4.568);
    expect(checkEdl({ segments: [{ start: 0, end: 5 }, { start: 4, end: 6 }] }).errors.length).toBe(1);
  });
});

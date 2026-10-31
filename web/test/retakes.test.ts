import { describe, expect, it } from 'vitest';
import type { RetakeCandidate } from '../src/api/api';
import { chosenSeconds, struckWords } from '../src/model/retakes';

const c = (id: string, start: number, end: number): RetakeCandidate => ({ id, kind: 'retake', text: '', start, end, check: true, confidence: 'high', why: '' });
const words = [0, 1, 2, 3, 4].map((i) => ({ w: `w${i}`, s: i, e: i + 0.8 }));

describe('suggested cuts', () => {
  it('strikes the words of the ticked suggestions only', () => {
    const cands = [c('r1', 0.9, 2.95), c('r2', 3.9, 5)];
    expect([...struckWords(words, cands, new Set(['r1']))]).toEqual([1, 2]);
    expect([...struckWords(words, cands, new Set())]).toEqual([]);
  });
  it('counts overlapping seconds once', () => {
    expect(chosenSeconds([c('a', 1, 3), c('b', 2, 4), c('x', 9, 10)], new Set(['a', 'b']))).toBe(3);
  });
});

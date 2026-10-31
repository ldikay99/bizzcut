// Suggested cuts in the transcript: which words a ticked suggestion would remove, and how many seconds the ticked ones
// take out (overlaps counted once).
import type { RetakeCandidate } from '../api/api';
import type { Word } from '../api/types';

/** word indexes whose middle falls inside a chosen candidate */
export function struckWords(words: Word[], cands: RetakeCandidate[], chosen: Set<string>): Set<number> {
  const out = new Set<number>();
  const on = cands.filter((c) => chosen.has(c.id));
  words.forEach((w, i) => {
    const mid = (w.s + w.e) / 2;
    if (on.some((c) => mid >= c.start && mid <= c.end)) out.add(i);
  });
  return out;
}

/** seconds the chosen candidates remove, overlaps counted once */
export function chosenSeconds(cands: RetakeCandidate[], chosen: Set<string>): number {
  const r = cands
    .filter((c) => chosen.has(c.id))
    .map((c) => [c.start, c.end] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let end = -Infinity;
  for (const [a, b] of r) {
    total += Math.max(0, b - Math.max(a, end));
    end = Math.max(end, b);
  }
  return total;
}

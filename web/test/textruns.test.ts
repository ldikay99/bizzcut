// The preview's text layout against the engine's (vendor/textlayout.py): the vectors tests/test_textlayout.py writes.
import { describe, expect, it } from 'vitest';
import type { Build, Dir } from '../src/preview/textruns';
import vectors from './fixtures/textruns.json';
import { breakUnits, wordLines, chars, chunkWords, clusters, wrapLine, direction, fallbackRefs, hanFamily, noSpace, paraDir, resolveDirs, visualOrder, wordLayout } from '../src/preview/textruns';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const V = vectors as any;

/** engine indices are code points; the preview's clusters are over chars() (code points too) */
describe('text layout matches the engine', () => {
  it('clusters', () => {
    for (const [s, want] of Object.entries(V.clusters)) expect(clusters(chars(s))).toEqual(want);
  });
  it('directions, paragraph direction, no-space scripts', () => {
    for (const [s, want] of Object.entries(V.direction)) {
      const cs = chars(s);
      expect(clusters(cs).map(([a]) => direction(cs[a]))).toEqual(want);
    }
    for (const [s, want] of Object.entries(V.paraDir)) expect(paraDir(s)).toBe(want);
    for (const [s, want] of Object.entries(V.noSpace)) expect(noSpace(s)).toBe(want);
  });
  it('Han family', () => {
    for (const [s, lang, want] of V.hanFamily) expect(hanFamily(s, lang)).toBe(want);
  });
  it('visual order', () => {
    for (const [d, p, want] of V.visualOrder) expect(visualOrder(resolveDirs([...d] as Dir[], p), p)).toEqual(want);
  });
  it('word layout', () => {
    for (const [ws, widths, sp, want] of V.wordLayout) expect(wordLayout(ws, widths, sp)).toEqual(want);
  });
  it('caption chunks', () => {
    for (const [t, want] of V.chunks) {
      const got = chunkWords(t, 3).map(([a, b, ch]) => [Math.round(a * 1e4) / 1e4, Math.round(b * 1e4) / 1e4, ch.map((w) => w.w)]);
      expect(got).toEqual(want);
    }
  });
  it('line breaking (fit: wrap)', () => {
    for (const [s, want] of Object.entries(V.breakUnits)) expect(breakUnits(s)).toEqual(want);
    // the engine measures len(text) * 10 (code points)
    for (const [s, w, want] of V.wrap) expect(wrapLine(s, (t) => 10 * chars(t).length, w)).toEqual(want);
  });
  it('caption lines (fit: wrap)', () => {
    for (const [ws, widths, sp, m, want] of V.wordLines) expect(wordLines(ws, widths, sp, m, true)).toEqual(want);
  });
  it('fallback refs', () => {
    for (const [w, it_, b, cp, han, want] of V.fallbackRefs) expect(fallbackRefs(w, it_, b as Build, cp, han)).toEqual(want);
  });
});

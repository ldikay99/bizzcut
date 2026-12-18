import { describe, expect, it } from 'vitest';
import { buildSnapTargets, nearestTarget, snapMoveDelta, snapTime } from '../src/model/snapping';
import { clip } from './helpers';

describe('snapping', () => {
  const clips = [clip('a', 'overlay', 2, 4), clip('b', 'overlay', 10, 12), clip('m', 'overlay', 5, 6)];
  const targets = buildSnapTargets({
    playhead: 7,
    clips,
    exclude: new Set(['m']),
    cuts: [6.8, 11.5667],
    words: [{ w: 'hi', s: 8.1, e: 8.4 }],
  });

  it('snaps to the nearest target within the threshold', () => {
    expect(snapTime(targets, 3.95, 0.1).t).toBe(4);
    expect(snapTime(targets, 3.8, 0.1).t).toBe(3.8);
    expect(snapTime(targets, 8.35, 0.1).hit?.kind).toBe('word');
  });

  it('does not snap to the edges of clips being moved', () => {
    expect(snapTime(targets, 5.02, 0.05).hit).toBeNull();
  });

  it('prefers the playhead on ties, cuts over clip edges', () => {
    const t = buildSnapTargets({ playhead: 3, clips: [clip('x', 'text', 3, 5)], cuts: [5] });
    expect(nearestTarget(t, 3, 0.1)?.kind).toBe('playhead');
    expect(nearestTarget(t, 5, 0.1)?.kind).toBe('cut');
  });

  it('snaps either edge of a moving range, the closer one wins', () => {
    // clip m [5,6] moved by +0.75 -> [5.75, 6.75]; end is 0.05 from cut 6.8, start 0.75 from anything
    const r = snapMoveDelta(targets, 5, 6, 0.75, 0.1);
    expect(r.edge).toBe('end');
    expect(r.delta).toBeCloseTo(0.8, 6);
    // start near playhead 7
    const r2 = snapMoveDelta(targets, 5, 6, 1.97, 0.1);
    expect(r2.edge).toBe('start');
    expect(r2.delta).toBeCloseTo(2, 6);
  });

  it('respects disabled kinds', () => {
    const t = buildSnapTargets({ playhead: 1, cuts: [2], kinds: { cut: false } });
    expect(snapTime(t, 2.01, 0.1).hit).toBeNull();
    expect(snapTime(t, 1.01, 0.1).hit?.kind).toBe('playhead');
  });

  it('handles thousands of targets (30 min of words)', () => {
    const words = Array.from({ length: 6000 }, (_, i) => ({ w: 'x', s: i * 0.3, e: i * 0.3 + 0.2 }));
    const big = buildSnapTargets({ words });
    const t0 = performance.now();
    for (let i = 0; i < 10000; i++) nearestTarget(big, (i * 0.17) % 1800, 0.05);
    expect(performance.now() - t0).toBeLessThan(200);
  });
});

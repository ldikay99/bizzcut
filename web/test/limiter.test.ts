import { describe, expect, it } from 'vitest';
import { LIMITER_CEILING_DB, LimiterCore } from '../src/preview/audio/limiter';

const SR = 48000;
function run(x: Float32Array, block = 128) {
  const c = new LimiterCore(SR);
  const y = new Float32Array(x.length);
  const tmp = new Float32Array(block);
  for (let i = 0; i < x.length; i += block) {
    const a = x.subarray(i, i + block);
    const o = y.subarray(i, i + block);
    c.process(a, a, o, tmp.subarray(0, a.length));
  }
  return { y, delay: c.delay };
}

describe('live limiter (look-ahead brick wall, the engine design)', () => {
  it('passes a quiet signal untouched, delayed by its look-ahead', () => {
    const x = new Float32Array(SR / 10).map((_, i) => 0.3 * Math.sin(i / 7));
    const { y, delay } = run(x);
    expect(delay).toBe(192);
    for (let i = delay; i < x.length; i++) expect(y[i]).toBeCloseTo(x[i - delay]!, 6);
  });

  it('never lets a sample over the ceiling, whatever comes in (steps, clicks, a loud tone)', () => {
    const n = SR;
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = (i === 100 || i === 30000 ? 3.0 : 0) + (i > SR / 2 ? 1.6 : 0.4) * Math.sin(i / 5.3);
    const { y } = run(x);
    const ceil = 10 ** (LIMITER_CEILING_DB / 20);
    let max = 0;
    for (const v of y) max = Math.max(max, Math.abs(v));
    expect(max).toBeLessThanOrEqual(ceil + 1e-6);
    // and recovers after a click (40 dB/s release): the quiet part is not held down
    let early = 0;
    for (let i = 18000; i < 23000; i++) early = Math.max(early, Math.abs(y[i]!));
    expect(early).toBeGreaterThan(0.39);
  });
});

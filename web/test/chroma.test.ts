import { describe, expect, it } from 'vitest';
import { gaussRadius, gridFactor, others, pickPoints, pickScreen, weights } from '../src/preview/fx/chroma';

/** the samples of the engine reference (studio.chroma.pick_from on the same bytes) */
function samples(swapBlue = false): Uint8Array {
  const n = 300;
  const px = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    let [r, g, b] = [(i * 37) % 256, (i * 91 + 40) % 256, (i * 53 + 7) % 256];
    if (i % 3 === 0) [r, g, b] = [40 + (i % 17), 150 + (i % 60), 60 + (i % 23)];
    if (swapBlue) [g, b] = [b, g];
    px.set([r, g, b, 255], i * 4);
  }
  return px;
}

describe('chroma key (studio/chroma.py, live)', () => {
  it('picks the screen colour like the engine', () => {
    const [S, k] = pickScreen(samples());
    expect(k).toBe(1);
    [0.18823529411764706, 0.7647058823529411, 0.27254901960784317].forEach((v, i) => expect(S[i]).toBeCloseTo(v, 12));
    const [Sb, kb] = pickScreen(samples(true));
    expect(kb).toBe(2);
    [0.18823529411764706, 0.27254901960784317, 0.7647058823529411].forEach((v, i) => expect(Sb[i]).toBeCloseTo(v, 12));
    const [Sf, kf] = pickScreen(samples(), 'blue');
    expect(kf).toBe(2);
    [0.23921568627450981, 0.3019607843137255, 0.8588235294117647].forEach((v, i) => expect(Sf[i]).toBeCloseTo(v, 12));
  });

  it('falls back to a default screen when the frame has none', () => {
    const grey = new Uint8Array(64 * 4).fill(128);
    expect(pickScreen(grey)).toEqual([[0.16, 0.69, 0.27], 1]);
  });

  it('samples, grids and kernels like the engine', () => {
    const { xs, ys } = pickPoints(1080, 1920);
    expect(xs.slice(0, 5)).toEqual([8, 25, 42, 59, 75]);
    expect(ys.slice(-3)).toEqual([1877, 1894, 1911]);
    expect(ys.length).toBe(114);
    expect([gridFactor(1080, 1920), gridFactor(608, 1080), gridFactor(2160, 3840), gridFactor(1920, 1080), gridFactor(800, 1422)]).toEqual([2, 1, 4, 2, 1]);
    expect([gaussRadius(0.2), gaussRadius(0.5), gaussRadius(2), gaussRadius(24.3)]).toEqual([0, 2, 8, 64]);
    expect(others(1)).toEqual([0, 2]);
    expect(others(2)).toEqual([0, 1]);
    expect(weights(0.5)).toEqual([1, 1]);
    expect(weights(0)).toEqual([1, 0]);
    expect(weights(0.75)).toEqual([0.5, 1]);
  });
});

import { describe, expect, it } from 'vitest';
import { fbm } from '../src/preview/fx/cine';
import { NpRandom } from '../src/preview/pyrandom';

describe('film-burn noise fields', () => {
  it('draws numpy float32 randoms (two per 64-bit output)', () => {
    const r = new NpRandom(7);
    expect(Array.from({ length: 5 }, () => r.random32())).toEqual([0.9449049234390259, 0.6250954270362854, 0.6841799020767212, 0.8972137570381165, 0.5782924294471741]);
  });
  it('matches effects_cine._fbm (blurred, normalised float32 fields)', () => {
    const a = fbm(40, 30, 7);
    const want: [number, number][] = [[0, 0.7263115644454956], [5 * 30 + 7, 0.5839919447898865], [39 * 30 + 29, 0.19508181512355804], [20 * 30 + 11, 0.5728764533996582]];
    for (const [i, v] of want) expect(a[i]).toBeCloseTo(v, 4);
    const b = fbm(240, 135, 8, [0.08, 0.04]);
    for (const [i, v] of [[0, 0.49723824858665466], [100 * 135 + 60, 0.4551560878753662], [239 * 135 + 134, 0.5892051458358765]] as [number, number][]) expect(b[i]).toBeCloseTo(v, 4);
  });
});

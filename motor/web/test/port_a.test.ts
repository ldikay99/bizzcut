import { describe, expect, it } from 'vitest';
import type { Fx } from '../src/preview/anim';
import type { Frame } from '../src/preview/frame';
import { EFFECTS } from '../src/preview/frame';
import { npRandom } from '../src/preview/fx/port_a';
import { NpRandom } from '../src/preview/pyrandom';

interface Call {
  prog: string;
  u: Record<string, unknown>;
}

// a Frame stand-in that records the GL passes an effect asks for
function frame(lt: number, i = 30): { C: Frame; calls: Call[] } {
  const calls: Call[] = [];
  const gl = {
    W: 1080,
    H: 1920,
    fx: (name: string, body: string) => ({ name, body }),
    target: (w: number, h: number) => ({ w, h, tex: { w, h } }),
    bindTarget() {},
    draw: (p: { name: string }, u: Record<string, unknown>) => calls.push({ prog: p.name, u }),
    release() {},
    texFromPixels: () => ({ thr: true }),
  };
  const C = {
    W: 1080,
    H: 1920,
    rw: 540,
    rh: 960,
    i,
    t: i / 30,
    fps: 30,
    lt,
    fx: 540,
    fy: 700,
    fw: 260,
    gl,
    materialize: () => ({ tex: {}, w: 540, h: 960 }),
    filter: (p: { name: string }, u: Record<string, unknown>) => calls.push({ prog: p.name, u }),
    release() {},
    texFromPixels: () => ({ thr: true }),
  };
  return { C: C as unknown as Frame, calls };
}

const fx = (name: string, o: Record<string, unknown> = {}, d = 2): Fx => ({ id: 'x', name, start: 1, end: 1 + d, d, o });

function draw(name: string, o: Record<string, unknown>, lt: number, i = 30) {
  const impl = EFFECTS.get(name);
  expect(impl).toBeDefined();
  const { C, calls } = frame(lt, i);
  impl!.draw(C, fx(name, o), new Map());
  return calls;
}

describe('group A ports', () => {
  it('moody: mixes in over 0.35 s, every grade kind', () => {
    expect(draw('moody', {}, 0)).toHaveLength(0);
    const c = draw('moody', {}, 1);
    expect(c[0].prog).toBe('moody');
    expect(c[0].u.u_k).toBe(1);
    expect(c[0].u.u_vig).toBeCloseTo(0.4);
    expect(draw('moody', {}, 0.175)[0].u.u_k).toBeCloseTo(0.5);
    for (const [g, k] of [['moody', 0], ['bw', 1], ['warm', 2], ['cool', 3], ['pop', 4], ['nope', 0]] as const)
      expect(draw('moody', { grade: g }, 1)[0].u.i_kind).toBe(k);
  });

  it('glitch: one pass with its slices, quiet frames drawn at 18 %, spikes on `at`', () => {
    const c = draw('glitch', {}, 0.3);
    expect(c).toHaveLength(1);
    expect(c[0].prog).toBe('glitch');
    const n = c[0].u.i_n as number;
    expect(n).toBeGreaterThanOrEqual(1);
    for (let j = 0; j < n; j++) expect((c[0].u[`u_b${j}`] as number[]).length).toBe(4);
    expect(draw('glitch', { blocks: 30, amount: 1 }, 0.3)[0].u.i_n).toBeLessThanOrEqual(32);
    expect(draw('glitch', { scanlines: false }, 0.3)[0].u.u_scan).toBe(0);
    // far from the spike: nothing
    expect(draw('glitch', { at: 1.0 }, 1.9)).toHaveLength(0);
    expect(draw('glitch', { at: 2.0 }, 1.0)[0].u.u_s).toBe(Math.trunc(14 * 0.7));
    expect(draw('glitch', { amount: 0 }, 0.3)).toHaveLength(0);
  });

  it('dot-reveal: cell means then dots; gone once the picture is back', () => {
    const c = draw('dot-reveal', {}, 0.6);
    expect(c.map((x) => x.prog)).toEqual(['dotcells', 'dots']);
    const cell = Math.max(6, Math.trunc(1080 * 0.017));
    expect(c[0].u.u_grid).toEqual([Math.trunc(1080 / cell) + 1, Math.trunc(1920 / cell) + 1]);
    expect(c[1].u.u_aCol).toBe(1);
    expect(draw('dot-reveal', {}, 2)).toHaveLength(0);
    const t = draw('dot-reveal', { color: '#FF805080', bg: '#14141600', cell: 0.05 }, 1.0);
    expect(t[1].u.u_aCol).toBeCloseTo(128 / 255);
    expect(t[1].u.u_aBg).toBe(0);
    expect(t[1].u.u_cell).toBe(54);
  });
});

describe('numpy default_rng port', () => {
  it('matches np.random.default_rng(5).random(4)', () => {
    expect(Array.from(npRandom(5, 4))).toEqual([0.8050029237453802, 0.8079407897364937, 0.515325561042142, 0.2858013800881416]);
  });
  it('matches random() then uniform() draws of one generator', () => {
    const r = new NpRandom(3117);
    expect([r.random(), r.uniform(0, 1920), r.uniform(6, 70), r.uniform(6, 70), r.uniform(6, 70)]).toEqual([0.10570639314847408, 716.1863821800338, 52.32664400452018, 39.15010181664226, 33.17691798564155]);
    const s = new NpRandom(3);
    expect(Array.from({ length: 6 }, () => s.uniform(0.55, 1.6))).toEqual([0.6399316255008056, 0.7986510319259048, 1.3913381884667169, 1.1612701378675863, 0.6488350743524192, 1.0047832872482976]);
  });
});

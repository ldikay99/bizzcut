import { describe, expect, it } from 'vitest';
import type { Fx } from '../src/preview/anim';
import type { Frame } from '../src/preview/frame';
import { EFFECTS } from '../src/preview/frame';
import '../src/preview/fx/port_a';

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

});

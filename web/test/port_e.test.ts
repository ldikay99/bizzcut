import { beforeAll, describe, expect, it } from 'vitest';
import type { Fx } from '../src/preview/anim';
import type { Frame, State } from '../src/preview/frame';

// group E of the live ports (widgets and lists). Node has no canvas: a recording 2D context and a fake Frame let the
// ports run their whole draw path (layout, caching, every option branch) without a GPU.
class Ctx2D {
  [k: string]: unknown;
  constructor(readonly canvas: { width: number; height: number }) {
    return new Proxy(this, {
      get(t, p) {
        if (p in t) return (t as Record<string | symbol, unknown>)[p];
        if (p === 'measureText')
          return (s: string) => ({ width: s.length * 500, actualBoundingBoxLeft: 0, actualBoundingBoxRight: s.length * 500, actualBoundingBoxAscent: 700, actualBoundingBoxDescent: 200, fontBoundingBoxAscent: 900, fontBoundingBoxDescent: 220 });
        if (p === 'createLinearGradient' || p === 'createRadialGradient' || p === 'createPattern') return () => ({ addColorStop() {} });
        if (p === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
        return () => {};
      },
      set(t, p, v) {
        (t as Record<string | symbol, unknown>)[p] = v;
        return true;
      },
    });
  }
}
class FakeCanvas {
  constructor(public width: number, public height: number) {}
  getContext() {
    return new Ctx2D(this);
  }
}

interface Call {
  op: string;
  args: unknown[];
}

function frame(lt: number, calls: Call[]): Frame {
  const W = 1080;
  const H = 1920;
  const tex = (w = 8, h = 8) => ({ tex: {} as WebGLTexture, w, h, fbo: {} as WebGLFramebuffer });
  const rec = (op: string) => (...args: unknown[]) => {
    calls.push({ op, args });
  };
  const gl = {
    W, H,
    fx: () => ({}) as WebGLProgram,
    target: (w: number, h: number) => tex(w, h),
    bindTarget() {},
    draw: rec('gl.draw'),
    release() {},
    p: {},
  };
  return {
    W, H, rw: 540, rh: 960, i: Math.round(lt * 30), t: lt, fps: 30, lt,
    fx: 540, fy: 700, fw: 220,
    gl,
    S: {
      meta: { fps: 30, W, H, n: 300, face: new Float32Array(900).fill(0.4) },
      texOf: (im: { w: number; h: number }) => tex(im.w, im.h),
      pending() {},
      cutFrame: () => null,
      matteMean: () => null,
      matteLoading: () => false,
      words: [],
    },
    hasMatte: false,
    matte: { M: [1, 0, 0, 0, 1, 0], rect: [0, 0, W, H], gain: 1, wrap: [0, 0] },
    materialize: () => tex(540, 960),
    place: rec('place'),
    comp: rec('comp'),
    quad: rec('quad'),
    fill: rec('fill'),
    camera: rec('camera'),
    faceCam: rec('faceCam'),
    zoomAt: rec('zoomAt'),
    warp: rec('warp'),
    shift: rec('shift'),
    filter: rec('filter'),
    blurred: () => tex(135, 240),
    snapshot: () => tex(540, 960),
    release() {},
  } as unknown as Frame;
}

let EFFECTS: Map<string, { draw(C: Frame, e: Fx, st: State): void; supports?(o: Record<string, unknown>): boolean }>;
beforeAll(async () => {
  (globalThis as Record<string, unknown>).OffscreenCanvas = FakeCanvas;
  await import('../src/preview/fx');
  EFFECTS = (await import('../src/preview/frame')).EFFECTS;
}, 120000);

/** run an effect over its whole duration; returns the calls of the last frame and the clip cache */
function run(name: string, o: Record<string, unknown> = {}, d = 3.5) {
  const fx = EFFECTS.get(name)!;
  expect(fx, name).toBeTruthy();
  const st: State = new Map();
  const e: Fx = { id: 'c1', name, start: 2, end: 2 + d, d, o };
  let calls: Call[] = [];
  for (let lt = 0; lt < d; lt += 1 / 15) {
    calls = [];
    fx.draw(frame(lt, calls), e, st);
  }
  calls = [];
  fx.draw(frame(d * 0.6, calls), e, st);
  return { calls, st };
}

describe('live ports: widgets and lists', () => {
  it('todo: default card, custom items and tick times', () => {
    const a = run('todo');
    expect(a.calls.filter((c) => c.op === 'place').length).toBe(1);
    expect(a.st.size).toBeLessThanOrEqual(2);
    const b = run('todo', { text: 'one|two|three|four', title: 'today', ticks: '2.5|3|3.5|4' });
    expect(b.calls.some((c) => c.op === 'place')).toBe(true);
  });
});

describe('live ports: toggles and tiers', () => {
  it('apple-toggles: above (zoom + behind), below, ticks, colours', () => {
    const a = run('apple-toggles', {}, 3);
    expect(a.calls.some((c) => c.op === 'faceCam')).toBe(true);
    expect(a.calls.filter((c) => c.op === 'place').length).toBe(1);
    const b = run('apple-toggles', { pos: 'below', ticks: '0.2|0.5', color: '#FF000080', text: 'a|b|c|d' }, 3);
    expect(b.calls.some((c) => c.op === 'faceCam')).toBe(false);
  });
  it('tier-list: title, board and the flying pick', () => {
    const a = run('tier-list', {}, 3);
    expect(a.calls.filter((c) => c.op === 'place').length).toBe(3);
    run('tier-list', { title: 'x', item: 'Mine', others: 'a|b' }, 3);
  });
});

describe('live ports: glass lists', () => {
  it('checklist: glass panel, rows, spinners and ticks', () => {
    const a = run('checklist', {}, 4);
    expect(a.calls.some((c) => c.op === 'gl.draw')).toBe(true);
    expect(a.calls.filter((c) => c.op === 'comp').length).toBeGreaterThanOrEqual(2);
    run('checklist', { text: 'one|two::meta|three', title: 'T' }, 1);
  });
});

describe('live ports: glass graph', () => {
  it('liquid-glass-graph: glass card, curve and counter; bento drawn too (port_f)', () => {
    const g = EFFECTS.get('liquid-glass-graph')!;
    expect(g.supports?.({}) ?? true).toBe(true);
    expect(g.supports?.({ look: 'bento' }) ?? true).toBe(true);
    const a = run('liquid-glass-graph', {}, 3);
    expect(a.calls.some((c) => c.op === 'gl.draw')).toBe(true);
    expect(a.calls.filter((c) => c.op === 'comp').length).toBe(4);
    run('liquid-glass-graph', { from: '1,200', to: '4.85K', color: '#FF00FF', text: 'views' }, 2);
  });
});

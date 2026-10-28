import { beforeAll, describe, expect, it } from 'vitest';
import type { Fx } from '../src/preview/anim';
import type { Frame, State } from '../src/preview/frame';

// group F of the live ports (grid and glass widgets). Node has no canvas: a recording 2D context and a fake Frame let the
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
    clear() {},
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
      bitmap: () => ({ width: 720, height: 1280 }),
      cutUrl: 'cut.mp4',
      mediaUrl: (p: string) => p,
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

describe('live ports: place-in-grid', () => {
  it('frosted room, 8 tiles popping in, the shot shrinking into the centre tile', () => {
    const g = EFFECTS.get('place-in-grid')!;
    expect(g.supports!({})).toBe(true);
    const a = run('place-in-grid', {}, 2.5);
    expect(a.calls.filter((c) => c.op === 'place').length).toBe(8);
    expect(a.calls.filter((c) => c.op === 'quad').length).toBe(2);
    expect(a.calls.filter((c) => c.op === 'gl.draw').length).toBe(3);
    const b = run('place-in-grid', { views: '1|2|3', images: '@1.5|@3' }, 1.2);
    expect(b.calls.some((c) => c.op === 'place')).toBe(true);
    // first frame: only the frosted room under the full-size shot
    const calls: Call[] = [];
    g.draw(frame(0, calls), { id: 'c', name: 'place-in-grid', start: 0, end: 2.5, d: 2.5, o: {} }, new Map());
    expect(calls.filter((c) => c.op === 'place').length).toBe(0);
  });
});

describe('live ports: glass bento', () => {
  it('liquid-glass-graph look=bento: glass graph behind you and three glass tiles', () => {
    const g = EFFECTS.get('liquid-glass-graph')!;
    expect(g.supports?.({ look: 'bento' }) ?? true).toBe(true);
    const a = run('liquid-glass-graph', { look: 'bento' }, 3);
    // graph layer + 3 x (shadow + tile)
    expect(a.calls.filter((c) => c.op === 'place').length).toBe(7);
    expect(a.calls.filter((c) => c.op === 'gl.draw').length).toBe(4);
    run('liquid-glass-graph', { look: 'bento', from: '10', to: '4.5K', color: '#FF00FF80', donut: '80%::x', kpi: '1.2M::y', bars: '1|2|3::z' }, 2);
    const flat = run('liquid-glass-graph', {}, 3);
    expect(flat.calls.filter((c) => c.op === 'comp').length).toBe(4);
  });
});

describe('live ports: glass widgets', () => {
  it('glass-widgets: grade, seven glass widgets behind you and the pill in front; look=simple too', () => {
    const g = EFFECTS.get('glass-widgets')!;
    expect(g.supports?.({ look: 'simple' }) ?? true).toBe(true);
    const a = run('glass-widgets', {}, 4);
    expect(a.calls.filter((c) => c.op === 'place').length).toBe(9);
    expect(a.calls.filter((c) => c.op === 'quad').length).toBe(7);
    expect(a.calls.some((c) => c.op === 'filter')).toBe(true);
    const b = run('glass-widgets', { grade: 'none', dark: 0.6, title: 'T', text: '12', sub: 'a|b|c', name: 'N', handle: '@h', song: 's', day: 'MON', date: '1', event: 'x' }, 2);
    expect(b.calls.some((c) => c.op === 'filter')).toBe(false);
    const s = run('glass-widgets', { look: 'simple' }, 4);
    expect(s.calls.filter((c) => c.op === 'place').length).toBe(5);
    expect(s.calls.filter((c) => c.op === 'quad').length).toBe(3);
    run('glass-widgets', { look: 'simple', pill: 'Made in one go', label: 'x', grade: 'moody' }, 1.5);
  });
});

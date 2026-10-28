import { beforeAll, describe, expect, it } from 'vitest';
import type { Fx } from '../src/preview/anim';
import type { Frame, State } from '../src/preview/frame';

// group G of the live ports (timeline, counter, noise). Node has no canvas: a recording 2D context and a fake Frame let the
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
      cutUrl: 'cut.mp4',
      bitmap: () => ({ width: 1080, height: 1920 }) as unknown as ImageBitmap,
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

describe('live ports: timeline', () => {
  it('timeline: red grade with matte, title, REC timecode, panel and playhead', () => {
    const a = run('timeline', {}, 3);
    const f = a.calls.filter((c) => c.op === 'filter');
    expect(f.length).toBe(2);
    expect(f[0].args[2]).toBe(true);
    expect(a.calls.filter((c) => c.op === 'comp').length).toBe(8);
    // one panel raster kept at a time, REC text kept for the current second only
    expect(a.st.size).toBeLessThanOrEqual(8);
    run('timeline', { look: 'red', color: '#00FF0080', tc: 'LIVE', text: 'X', sub: 'y' }, 6);
  });
});

describe('live ports: counter', () => {
  it('parse_num / _fmt like the engine', async () => {
    const { parseNum, fmtNum } = await import('../src/preview/fx/port_g');
    expect(parseNum('$250K')).toEqual(['$', 250, 'K', 0]);
    expect(parseNum('4.8x')).toEqual(['', 4.8, 'x', 1]);
    expect(parseNum('-12%')).toEqual(['', -12, '%', 0]);
    expect(parseNum('1,200')).toEqual(['', 1200, '', 0]);
    expect(fmtNum(12345.6, '', 0, true, '$')).toBe('$12,346');
    expect(fmtNum(12345, 'K', 0, true, '')).toBe('12345K');
    expect(fmtNum(4.85, '', 2, true, '')).toBe('4.85');
  });
  it('counter big: number behind the head, caption, punch', () => {
    const a = run('counter', {}, 3);
    const pl = a.calls.filter((c) => c.op === 'place');
    expect(pl.length).toBe(1);
    expect(pl[0].args[6]).toBe(true);
    const b = run('counter', { caption: 'views', to: '$1.2M', behind: false, ease: 'linear', pos: 'top' }, 3);
    expect(b.calls.filter((c) => c.op === 'place').length).toBe(2);
    run('counter', { from: '100', to: '-12%', ease: 'inout', count_for: 2, delay: 0, size: 0.3, font: 'serif', pos: 'custom', x: 0.3, y: 0.4 }, 3);
  });
  it('counter pill: pill raster cached, number per value', () => {
    const a = run('counter', { style: 'pill', caption: 'followers', to: '250K' }, 3);
    expect(a.calls.filter((c) => c.op === 'place').length).toBe(1);
    expect(a.calls[0].args[6]).toBe(false);
    run('counter', { style: 'pill', accent: '#202020', to: '97%' }, 3);
  });
  it('counter roll: panel, digit strip crops and caption', () => {
    const a = run('counter', { style: 'roll', to: '$12,500', caption: 'saved' }, 3);
    const comps = a.calls.filter((c) => c.op === 'comp');
    expect(comps.length).toBe(7);
    expect(comps.some((c) => Array.isArray(c.args[6]))).toBe(true);
    expect(a.calls.filter((c) => c.op === 'place').length).toBe(2);
    run('counter', { style: 'roll', panel: false, to: '4.8', behind: true }, 3);
  });
});

describe('live ports: noise', () => {
  it('noise: cards from frames of the cut pile up behind the head', () => {
    const g = EFFECTS.get('noise')!;
    expect(g.supports!({})).toBe(true);
    expect(g.supports!({ images: '@1.5|@3' })).toBe(true);
    expect(g.supports!({ images: 'refs/folder' })).toBe(false);
    const a = run('noise', {}, 3);
    const pl = a.calls.filter((c) => c.op === 'place');
    expect(pl.length).toBe(Math.min(16, Math.ceil((3 * 0.6) / 0.22 + 1e-9)));
    expect(pl.every((c) => c.args[6] === true)).toBe(true);
    const b = run('noise', { size: 0.5, images: '@1.5|@3' }, 4);
    expect(b.calls.some((c) => c.op === 'place')).toBe(true);
  });
});

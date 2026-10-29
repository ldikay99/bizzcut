// Live-preview ports of the text / title graphics (fx/port_c.ts): every effect draws without throwing for its
// default params and its main options, over a range of clip times, against a recording stand-in for Frame.
import { beforeAll, describe, expect, it } from 'vitest';

class Ctx2D {
  font = '10px sans-serif';
  canvas: unknown;
  constructor(c: unknown) {
    this.canvas = c;
  }
  measureText(s: string) {
    const px = Number(/(\d+(?:\.\d+)?)px/.exec(this.font)?.[1] ?? 10);
    const w = s.length * px * 0.55;
    return {
      width: w,
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: w,
      actualBoundingBoxAscent: px * 0.72,
      actualBoundingBoxDescent: px * 0.2,
      fontBoundingBoxAscent: px * 0.9,
      fontBoundingBoxDescent: px * 0.22,
    };
  }
  createImageData(w: number, h: number) {
    return { data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h };
  }
  getImageData(_x: number, _y: number, w: number, h: number) {
    return { data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h };
  }
}
const ctxProxy = (c: unknown) =>
  new Proxy(new Ctx2D(c), {
    get(t, k) {
      if (k in t) return (t as unknown as Record<string | symbol, unknown>)[k];
      return () => {};
    },
    set(t, k, v) {
      (t as unknown as Record<string | symbol, unknown>)[k] = v;
      return true;
    },
  });

class FakeCanvas {
  constructor(
    public width: number,
    public height: number,
  ) {}
  getContext() {
    return ctxProxy(this);
  }
}

type Call = [string, ...unknown[]];

function frame(lt: number, calls: Call[]) {
  const W = 1080;
  const H = 1920;
  const rec =
    (n: string) =>
    (...a: unknown[]) => {
      calls.push([n, ...a]);
    };
  return {
    W,
    H,
    i: Math.round(lt * 30),
    t: lt,
    fps: 30,
    lt,
    fx: 540,
    fy: 760,
    fw: 220,
    hasMatte: true,
    S: { cutFrame: () => null, meta: { fps: 30 }, texOf: (im: { w: number; h: number }) => ({ tex: null, w: im.w, h: im.h }), pending: () => {}, matteMean: () => 0.2, matteLoading: () => false },
    rw: W,
    rh: H,
    gl: { fx: () => ({}), release: () => {}, target: () => ({ tex: null, w: W, h: H }), bindTarget: () => {}, draw: () => {} },
    comp: rec('comp'),
    place: rec('place'),
    quad: rec('quad'),
    fill: rec('fill'),
    faceCam: rec('faceCam'),
    camera: rec('camera'),
    shift: rec('shift'),
    warp: rec('warp'),
    filter: rec('filter'),
    release: () => {},
    materialize: () => ({ tex: null, w: W, h: H }),
    blurred: () => ({ tex: null, w: W / 4, h: H / 4 }),
  };
}

let EFFECTS: Map<string, { draw: (C: never, e: never, st: Map<string, unknown>) => void; supports?: (o: Record<string, unknown>) => boolean }>;

beforeAll(async () => {
  (globalThis as unknown as Record<string, unknown>).OffscreenCanvas = FakeCanvas;
  (globalThis as unknown as Record<string, unknown>).fetch = () => Promise.reject(new Error('offline'));
  await import('../src/preview/fx/port_c');
  EFFECTS = (await import('../src/preview/frame')).EFFECTS as never;
});

function run(name: string, o: Record<string, unknown> = {}, d = 3): Call[] {
  const impl = EFFECTS.get(name);
  expect(impl, name).toBeTruthy();
  const st = new Map<string, unknown>();
  const all: Call[] = [];
  for (const lt of [0, 0.05, 0.2, 0.4, 0.8, d * 0.5, d - 0.1]) {
    const e = { id: 'x', name, start: 1, end: 1 + d, d, o };
    impl!.draw(frame(lt, all) as never, e as never, st);
  }
  return all;
}

describe('port_c', () => {
  it('headline-box', () => {
    const c = run('headline-box');
    expect(c.some((x) => x[0] === 'faceCam')).toBe(true);
    expect(c.filter((x) => x[0] === 'place').length).toBeGreaterThan(4);
    run('headline-box', { text: 'one|two|three', zoom: 1.5 });
    run('headline-box', { text: 'single' });
  });

  it('split-headline', () => {
    const c = run('split-headline');
    // push framing: the footage moves (and scales) into the space under the card, framed on the face
    const w = c.filter((x) => x[0] === 'warp');
    expect(w.length).toBeGreaterThan(3);
    const last = w[w.length - 2][1] as number[];
    expect(last[0]).toBeGreaterThanOrEqual(1 - 1e-9);
    expect(last[5]).toBeGreaterThan(0);
    expect(c.filter((x) => x[0] === 'fill').length).toBeGreaterThan(4);
    run('split-headline', { text: 'Big.|words here', hl: 'words', color: '#3366ff80', height: 0.5, push: 0.2, pill: 'go' });
  });

  it('reject-stamp', () => {
    const c = run('reject-stamp', {}, 1.5);
    expect(c.some((x) => x[0] === 'warp')).toBe(true);
    expect(c.some((x) => x[0] === 'place')).toBe(true);
    run('reject-stamp', { text: 'nope', color: '#00ff00', angle: -8, y: 0.3 }, 1.5);
  });

  it('backdrop-word', () => {
    const c = run('backdrop-word', {}, 2.5);
    expect(c.filter((x) => x[0] === 'place' && x[7] === true).length).toBeGreaterThan(3);
    run('backdrop-word', { text: 'HELLO', font: 'serif', color: '#ff0000' }, 2.5);
    expect(EFFECTS.get('backdrop-word')!.supports!({ font: 'nope' })).toBe(false);
  });

  it('countdown-flip', () => {
    const c = run('countdown-flip');
    expect(c.filter((x) => x[0] === 'quad').length).toBeGreaterThan(10);
    run('countdown-flip', { from: 9 }, 4);
    run('countdown-flip', { from: 1 }, 1);
  });

  it('cover-star', () => {
    const c = run('cover-star');
    expect(c.some((x) => x[0] === 'filter')).toBe(true);
    expect(c.filter((x) => x[0] === 'comp').length).toBeGreaterThan(5);
    run('cover-star', { text: 'WOW', color: '#00aaff', issue: 'X', lines: 'a|b' });
    const ed = run('cover-star', { look: 'editorial' });
    expect(ed.some((x) => x[0] === 'filter')).toBe(true);
    run('cover-star', { look: 'editorial', text: 'long title here', lines_y: 0.4, right: 'x' });
  });

  it('red-collage', () => {
    const c = run('red-collage');
    expect(c.some((x) => x[0] === 'filter' && x[3] === true)).toBe(true);
    expect(c.filter((x) => x[0] === 'place').length).toBeGreaterThan(8);
    run('red-collage', { text: 'go', lines: 'a|b|c|d', color: '#2244ff', tag: 'REC' });
  });

  it('led-sign', () => {
    const c = run('led-sign');
    expect(c.some((x) => x[0] === 'faceCam')).toBe(true);
    expect(c.filter((x) => x[0] === 'filter').length).toBe(7);
    run('led-sign', { text: 'open|late', color: '#00ff88', push: 1.2 });
  });

  it('pastel-word', () => {
    const c = run('pastel-word');
    expect(c.some((x) => x[0] === 'filter' && x[3] === true)).toBe(true);
    expect(c.filter((x) => x[0] === 'place').length).toBeGreaterThan(10);
    run('pastel-word', { text: 'hi', name: 'A', handle: '@a ', role: 'dev' }, 2);
  });

  it('headline-wall', () => {
    const c = run('headline-wall', {}, 3);
    expect(c.filter((x) => x[0] === 'place' && x[7] === true).length).toBeGreaterThan(10);
    run('headline-wall', { text: 'one::1 view|two', count: 4, gap: 0.2, total: '9', label: 'x' }, 2);
  });
});

// Group B ports (camera / frame motion): each effect draws without throwing on a stub GL + stub canvas, for the
// default params and the key options, across its whole duration.
import { describe, expect, it } from 'vitest';

// ---- stub canvas (node has no OffscreenCanvas): every 2-D call is a no-op, text measures as fixed boxes ----
const noop = () => {};
function ctx(w: number, h: number): unknown {
  const store: Record<string | symbol, unknown> = {};
  return new Proxy(store, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'measureText')
        return (s: string) => ({ width: s.length * 10, actualBoundingBoxLeft: 0, actualBoundingBoxRight: s.length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, fontBoundingBoxAscent: 9, fontBoundingBoxDescent: 3 });
      if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop: noop });
      return noop;
    },
    set(t, k, v) {
      t[k] = v;
      return true;
    },
  });
}
class FakeCanvas {
  constructor(
    public width: number,
    public height: number,
  ) {}
  getContext() {
    return ctx(this.width, this.height);
  }
}
(globalThis as Record<string, unknown>).OffscreenCanvas = FakeCanvas;

const { EFFECTS, Frame } = await import('../src/preview/frame');
await import('../src/preview/fx/port_b');

// ---- stub GL: targets and programs are plain objects ----
const W = 1080;
const H = 1920;
const calls: string[] = [];
const glNoop = new Proxy({}, { get: () => () => ({}) });
const gl = {
  W,
  H,
  gl: glNoop,
  p: new Proxy({}, { get: (_t, k) => ({ prog: String(k) }) }),
  target: (w: number, h: number) => ({ tex: {}, w, h }),
  bindTarget: noop,
  draw: (prog: unknown) => calls.push(String((prog as { prog?: string }).prog ?? 'fx')),
  release: noop,
  fx: (name: string) => ({ prog: name }),
  upload: () => ({}),
};
const tex = (w: number, h: number) => ({ tex: {}, w, h });
const S = {
  meta: { fps: 30 },
  texOf: (im: { w: number; h: number }) => tex(im.w, im.h),
  cutFrame: () => ({ tex: {}, w: W / 2, h: H / 2 }),
  video: () => null,
  graded: () => tex(W, H),
  image: () => null,
  bitmap: () => null,
  mediaUrl: () => null,
  cutUrl: null,
  matteMean: () => 0.2,
  matteLoading: () => false,
  pending: noop,
  words: [],
};

function run(name: string, o: Record<string, unknown> = {}, d = 2.5) {
  const impl = EFFECTS.get(name);
  expect(impl, name).toBeTruthy();
  const st = new Map<string, unknown>();
  const e = { id: 'x', name, start: 1, end: 1 + d, d, o };
  if (impl!.supports) expect(impl!.supports(o)).toBe(true);
  for (const lt of [0, 0.05, 0.2, d * 0.3, d * 0.5, d * 0.7, d * 0.9, d - 0.02]) {
    const i = Math.round((1 + lt) * 30);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const C = new Frame(gl as any, S as any, W / 2, H / 2, i, [W * 0.5, H * 0.4, W * 0.18], tex(W / 2, H / 2) as any, () => ({}) as WebGLTexture);
    C.lt = lt;
    impl!.draw(C, e, st);
    expect(Number.isFinite(C.fx) && Number.isFinite(C.fy) && Number.isFinite(C.fw)).toBe(true);
  }
}

describe('group B ports draw without throwing', () => {
  it('slow-push', () => {
    run('slow-push', {}, 4);
    run('slow-push', { zoom: 2, blur: 0.02 }, 4);
    run('slow-push', { zoom: 1, blur: 0 }, 4);
  });
  it('locked-on', () => {
    run('locked-on', {}, 2);
    run('locked-on', { text: 'target', zoom: 2 }, 2);
    run('locked-on', { zoom: 1, text: '' }, 0.3);
  });
  it('swipe', () => {
    for (const grade of ['moody', 'bw', 'warm', 'cool', 'pop', 'nope']) run('swipe', { grade }, 3);
  });
  it('pause-point', () => {
    run('pause-point', {}, 2);
    run('pause-point', { text: 'this one', color: '#FF3B30', label_x: 0.2 }, 2);
  });
  it('match-cut', () => {
    run('match-cut', {}, 2);
    run('match-cut', { text: 'Reel', color: '#0A84FF' }, 2.5);
  });
  it('rabbit-hole', () => {
    run('rabbit-hole', {}, 2.5);
    run('rabbit-hole', { ratio: 0.85, speed: 3, spin: -45 }, 2.5);
    run('rabbit-hole', { ratio: 0.4, speed: 0, spin: 0 }, 1);
  });
  it('reel-frame', () => {
    run('reel-frame', {}, 2.5);
    run('reel-frame', { text: '@studio' }, 0.5);
  });
  it('uninstall', () => {
    run('uninstall', {}, 2);
    run('uninstall', { text: 'Deleting CapCut...' }, 4);
  });
  it('over-the-shoulder-zoom', () => {
    run('over-the-shoulder-zoom', {}, 5);
    run('over-the-shoulder-zoom', { zoom: 1.5, text: 'Saves|Shares', to: '1.2M|82%' }, 5);
    run('over-the-shoulder-zoom', { text: 'only one', to: '' }, 5);
  });
});

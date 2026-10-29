import { describe, expect, it } from 'vitest';
import type { Area, Face } from '../src/model/pushFrame';
import { CHIN, EYES, EYE_AT, LOW, TOP, check, clipFraming, dividerAt, fit, frameParams, needsFill, panelParam, percentile, pushArea, rebase, stats, windowFaces, xfAt } from '../src/model/pushFrame';
import { dividerHandle, dividerPatch, panPatch, pushHit, resetFramingPatch, zoomPatch } from '../src/model/stagePush';

const W = 1080;
const H = 1920;
const near = (a: number, b: number, d = 1e-3) => expect(Math.abs(a - b)).toBeLessThan(d);
const one = (f: Face) => stats([f]);
const SHOTS: Record<string, [number, number]> = { wide: [0.4, 0.1], medium: [0.36, 0.2], 'close-up': [0.48, 0.37], 'tight close-up': [0.5, 0.55], 'extreme close-up': [0.52, 0.8] };
const AREAS: Record<string, Area> = {
  'refs push': [0, 0.4 * H, W, H],
  'split-headline': [0, 0.36 * H, W, H],
  'broll-split': [0, 0.5 * H, W, H],
  'split-screen top': [0, 0, W, 0.5 * H],
};

describe('push framing maths (same numbers as studio/pushframe.py)', () => {
  it('matches the engine', () => {
    // values printed by studio.pushframe.fit for the same inputs
    const cases: [Area, Face, number, number, number, [number, number, number]][] = [
      [[0, 768, W, H], [540, 922, 400], 0, 0, 1, [1.0, 0.0, 308.72]],
      [[0, 960, W, H], [540, 998, 864], 0, 0, 1, [0.6, 216.0, 899.952]],
      [[540, 0, W, H], [460, 700, 220], 0.02, -0.03, 1.2, [1.2, 279.6, -174.72]],
      [[0, 0, W, 960], [540, 922, 400], 0, 0, 0.7, [0.7, 162.0, -266.2]],
    ];
    for (const [a, f, x, y, z, want] of cases) {
      const got = fit(W, H, a, one(f), x, y, z);
      near(got[0], want[0]);
      near(got[1], want[1]);
      near(got[2], want[2]);
    }
  });

  it('percentile like numpy (linear)', () => {
    expect(percentile([3, 1, 2], 50)).toBe(2);
    near(percentile([1, 2, 3, 4], 10), 1.3);
    near(percentile([1, 2, 3, 4], 90), 3.7);
  });

  it('frames the face inside the area at every shot size', () => {
    for (const [, [fy, fw]] of Object.entries(SHOTS))
      for (const [, a] of Object.entries(AREAS)) {
        const f: Face = [W / 2, fy * H, fw * W];
        const xf = fit(W, H, a, one(f));
        const [s, , ty] = xf;
        const chin = s * (f[1] + CHIN * f[2]) + ty;
        const eyes = s * (f[1] - EYES * f[2]) + ty;
        expect(chin).toBeLessThanOrEqual(a[3]);
        expect(eyes).toBeGreaterThanOrEqual(a[1]);
        expect(s * f[1] + ty).toBeLessThan(LOW * H);
        expect(check(W, H, a, xf, f)).toBeNull();
      }
  });

  it('eye line on the upper third of the space when nothing else limits it', () => {
    const a = AREAS['refs push'];
    const f: Face = [540, 922, 400];
    const [s, , ty] = fit(W, H, a, one(f));
    near(s * (f[1] - EYES * f[2]) + ty, a[1] + EYE_AT * (a[3] - a[1]), 1);
  });

  it('a head too big for the space shrinks the footage (blurred fill) instead of cutting it', () => {
    const a = AREAS['broll-split'];
    const f: Face = [540, 998, 864];
    const xf = fit(W, H, a, one(f));
    expect(needsFill(W, H, a, xf[0])).toBe(true);
    expect(xf[0] * (f[1] - TOP * f[2]) + xf[2]).toBeGreaterThanOrEqual(a[1] - 1);
  });

  it('user offsets move / scale it, and it never leaves an empty edge', () => {
    const a = AREAS['refs push'];
    const st = one([540, 700, 220]);
    const [, , ty0] = fit(W, H, a, st);
    near(fit(W, H, a, st, 0, 0.05)[2] - ty0, 0.05 * H, 1);
    const [s, tx, ty] = fit(W, H, a, st, 0.9, -0.9);
    near(tx, 0);
    near(ty, a[3] - s * H);
    expect(xfAt([1.2, 10, 20], 0.5)).toEqual([1.1, 5, 10]);
  });

  it('flags the old push of the close-up project (one odd frame sized the slide) and not the new framing', () => {
    const f0: Face = [540, 0.245 * H, 0.384 * W];
    const f: Face = [540, 0.473 * H, 0.366 * W];
    const a: Area = [0, 0.3 * H, W, H];
    const need = 0.3 * H + H * 0.02 - (f0[1] - f0[2] * 1.35);
    expect(check(W, H, a, [1, 0, Math.min(need, H * 0.82 - f0[1])], f)?.issue).toBe('cut');
    expect(check(W, H, a, fit(W, H, a, stats([f0, ...Array(114).fill(f)])), f)).toBeNull();
  });

  it('steady: one transform for the clip from its stretch of the shot; rebased after a camera move', () => {
    const track: Face[] = Array.from({ length: 100 }, (_, i) => [500 + (i % 3), 900, 300]);
    const shot = (j: number) => (j < 50 ? 0 : 1);
    const fs = windowFaces((j) => track[j], shot, 100, 45, 40 / 30, 60 / 30, 30);
    expect(fs.length).toBe(10);
    const r = rebase(one([500, 800, 300]), [500, 800, 300], [600, 900, 600])!;
    near(r[0], 600);
    near(r[1], 900 - EYES * 600);
    const fr = clipFraming('split-headline', {}, { start: 0, end: 2 }, W, H, 30, 100, 10, (j) => track[j], shot);
    expect(fr?.area).toEqual([0, 0.36 * H, W, H]);
    expect(fr?.problem).toBeNull();
  });

  it('areas and panels of every push layout', () => {
    expect(pushArea('refs', { mode: 'space' }, W, H)).toBeNull();
    expect(pushArea('refs', { mode: 'auto' }, W, H)).toBeNull();
    expect(pushArea('refs', { mode: 'auto' }, W, H, true)).toEqual([0, 0.4 * H, W, H]);
    expect(pushArea('broll-split', { height: 0.3 }, W, H)).toEqual([0, 0.3 * H, W, H]);
    expect(pushArea('split-screen', { layout: 'left-right', me: 'first', ratio: 0.4 }, W, H)).toEqual([0, 0, W - Math.trunc(W * 0.4), H]);
    expect(pushArea('media', { layout: 'bottom' }, W, H)).toEqual([0, 0, W, H / 2]);
    expect(panelParam('split-screen', { me: 'first' })?.sign).toBe(-1);
    near(dividerAt('split-headline', { height: 0.3 }, W, H)!, 0.3);
    near(dividerAt('split-screen', { me: 'first', ratio: 0.3 }, W, H)!, 1 - Math.trunc(H * 0.3) / H);
    expect(frameParams({ zoom: 1.38 }, 'split-screen')[2]).toBeCloseTo(1.2);
    expect(frameParams({ zoom: 1.38 }, 'refs')[2]).toBe(1);
  });
});

describe('stage gestures on push layouts', () => {
  const area = { x0: 0, y0: 0.36, x1: 1, y1: 1 };
  it('drag pans the footage, back at 0 the param is removed', () => {
    expect(panPatch('split-headline', {}, 0.02, -0.05)).toEqual({ frame_x: 0.02, frame_y: -0.05 });
    expect(panPatch('split-headline', { frame_y: 0.05 }, 0, -0.05)).toEqual({ frame_x: undefined, frame_y: undefined });
    expect(panPatch('refs', {}, 0, 0.9).frame_y).toBe(0.5);
  });
  it('corner handles zoom about the area centre', () => {
    const cx = 0.5;
    const cy = 0.68;
    const p = zoomPatch('split-headline', {}, area, [cx + 0.2, cy + 0.2], [cx + 0.3, cy + 0.3], 9 / 16);
    near(Number(p.frame_zoom), 1.5);
    expect(zoomPatch('split-headline', { frame_zoom: 2 }, area, [cx + 0.2, cy], [cx + 0.6, cy], 1).frame_zoom).toBe(2.5);
    expect(zoomPatch('split-screen', { zoom: 1.3 }, area, [0.9, 0.9], [0.95, 0.95], 1)).toHaveProperty('zoom', undefined);
  });
  it('the divider resizes the panel along its axis, within its range', () => {
    expect(dividerPatch('split-headline', {}, 0.3, 0.04)).toEqual({ height: 0.4 });
    expect(dividerPatch('broll-split', {}, 0, 0.9)).toEqual({ height: 0.8 });
    expect(dividerPatch('split-screen', { layout: 'left-right' }, 0.1, 0.3)).toEqual({ ratio: 0.6 });
    expect(dividerPatch('split-screen', { me: 'first' }, 0, 0.1)).toEqual({ ratio: 0.4 });
    expect(dividerPatch('media', { layout: 'top' }, 0, 0.1)).toEqual({});
  });
  it('a press on the divider handle or inside the area', () => {
    const d = dividerHandle('split-headline', {}, area, W, H)!;
    near(d.y, 0.36);
    expect(pushHit('split-headline', {}, area, W, H, 0.5, 0.362, [0.01, 0.006])).toBe('divider');
    expect(pushHit('split-headline', {}, area, W, H, 0.2, 0.8, [0.01, 0.006])).toBe('pan');
    expect(pushHit('split-headline', {}, area, W, H, 0.2, 0.1, [0.01, 0.006])).toBeNull();
    expect(resetFramingPatch('split-screen', { zoom: 1.2 })).toEqual({ frame_x: undefined, frame_y: undefined, frame_zoom: undefined, zoom: undefined });
  });
});

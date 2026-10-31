// Pop-out (the head over the panel), the split-screen reference moved / zoomed in its pane and turned media clips:
// the same numbers as the engine (studio/pushframe.py, studio/motion.py ref_place, studio/media_clip.py).
import { describe, expect, it } from 'vitest';
import type { Clip } from '../src/api/types';
import { POP_HEIGHT, TOP, check, fit, popRise, stats } from '../src/model/pushFrame';
import { refDefault, refParams, refPlace } from '../src/model/splitRef';
import { refPanPatch, refZoomPatch, resetRefPatch } from '../src/model/stagePush';
import { angleOf, geometry, shapeMatrix } from '../src/model/mediaClip';
import type { StageCtx } from '../src/model/stageMap';
import { IDENTITY, positionUI, stageCaps, writeGesture } from '../src/model/stageMap';

const W = 1080;
const H = 1920;
const near = (a: number, b: number, d = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(d);

describe('pop-out framing', () => {
  const st = stats([[540, 700, 380]]);
  it('rises pop_height only under a full-width panel', () => {
    expect(popRise({ pop_out: '1' }, [0, 691.2, W, H], W, H)).toBeCloseTo(POP_HEIGHT * H);
    expect(popRise({ pop_out: true, pop_height: 0.1 }, [0, 960, W, H], W, H)).toBeCloseTo(0.1 * H);
    expect(popRise({}, [0, 960, W, H], W, H)).toBe(0);
    expect(popRise({ pop_out: '1' }, [0, 0, W, 960], W, H)).toBe(0); // you first: nothing above you
    expect(popRise({ pop_out: '1' }, [540, 0, W, H], W, H)).toBe(0); // side by side
  });
  it('puts the top of the head pop_height over the edge (the engine numbers)', () => {
    for (const [area, ty] of [
      [[0, 691.2, W, H], 236.8],
      [[0, 960, W, H], 505.6],
    ] as [[number, number, number, number], number][]) {
      const pop = popRise({ pop_out: '1' }, area, W, H);
      const xf = fit(W, H, area, st, 0, 0, 1, pop);
      near(xf[0], 1);
      near(xf[2], ty, 1e-6);
      near(xf[0] * (700 - TOP * 380) + xf[2], area[1] - pop, 1e-6);
      expect(check(W, H, area, xf, [540, 700, 380], pop)).toBeNull();
    }
  });
});

describe('split-screen reference in its pane', () => {
  it('matches motion.ref_place', () => {
    const [s, x0, y0] = refPlace(1920, 1080, 1080, 960, W, H, 0.1, -0.05, 0.6);
    near(s, 0.5333333333333333);
    near(x0, 56);
    near(y0, 38.4, 1e-6);
    const b = refPlace(1920, 1080, 1080, 960, W, H, 0.3, 0, 1.2);
    near(b[0], 1.0666666666666667);
    near(b[1], -160);
    near(b[2], -67.2, 1e-6);
  });
  it('drags and zooms write ref_x / ref_y / ref_zoom', () => {
    expect(refDefault({})).toBe(true);
    expect(refDefault({ ref_zoom: 0.8 })).toBe(false);
    expect(refPanPatch({ ref_x: 0.1 }, 0.05, -0.02)).toEqual({ ref_x: 0.15, ref_y: -0.02 });
    expect(refPanPatch({ ref_x: 0.45 }, 0.2, 0)).toEqual({ ref_x: 0.5, ref_y: undefined });
    const pane = { x0: 0, y0: 0, x1: 1, y1: 0.5 };
    const p = refZoomPatch({}, pane, [1, 0.5], [0.75, 0.375], 9 / 16);
    expect(p.ref_zoom).toBeCloseTo(0.5, 3);
    expect(refParams({ ref_zoom: 9 })[2]).toBe(4);
    expect(resetRefPatch()).toEqual({ ref_x: undefined, ref_y: undefined, ref_zoom: undefined });
    expect(positionUI({ fx: 'split-screen' } as Clip)?.keys).toEqual(['ref_x', 'ref_y', 'ref_zoom']);
  });
});

describe('turned media clips', () => {
  it('angle wraps and the shape turns about the box centre', () => {
    expect(angleOf({ angle: 370 })).toBe(10);
    expect(angleOf({ angle: '-190' })).toBe(170);
    expect(angleOf({ angle: 0.0001 })).toBe(0);
    const g = geometry({ x: 0.5, y: 0.5, w: 0.5, h: 0.1, angle: 90 }, W, H, 200, 100);
    expect(g.c).toEqual([540, 960]);
    const M = shapeMatrix(g);
    const at = (u: number, v: number) => [M[0] * u + M[1] * v + M[2], M[3] * u + M[4] * v + M[5]];
    // a quarter turn counter-clockwise: the top-left corner goes to the bottom-left
    const [x, y] = at(0, 0);
    near(x, 540 - 96, 1e-6);
    near(y, 960 + 270, 1e-6);
    const [cx, cy] = at(0.5, 0.5);
    near(cx, 540, 1e-6);
    near(cy, 960, 1e-6);
  });
  it('the stage turns it with the handle and keeps its own size', () => {
    const c = { id: 'm', fx: 'media', track: 'video-2', start: 0, end: 3, enabled: true, src: 'a.png', x: 0.5, y: 0.5, w: 0.5, h: 0.1 } as unknown as Clip;
    expect(stageCaps(c).rotate).toBe(true);
    const ctx: StageCtx = { W, H, face: [0.5, 0.36, 0.2], lt: 0 };
    const quad: [number, number][] = [
      [0.25, 0.45],
      [0.75, 0.45],
      [0.75, 0.55],
      [0.25, 0.55],
    ];
    const box = { x0: 0.25, y0: 0.45, x1: 0.75, y1: 0.55, quad };
    const p = writeGesture(c, { ...IDENTITY, rot: 30, pivot: [0.5, 0.5] }, ctx, box);
    expect(p.angle).toBe(-30); // a clockwise turn on screen lowers the (counter-clockwise) angle
    expect(p.w).toBeCloseTo(0.5, 4);
    expect(p.h).toBeCloseTo(0.1, 4);
    expect(p.x).toBeCloseTo(0.5, 4);
    expect(positionUI(c)?.keys).toContain('angle');
  });
});

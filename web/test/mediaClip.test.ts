// Media clips in the editor (model/mediaClip.ts): the same geometry as the engine (studio/media_clip.py - the expected
// values are the engine tests' own, tests/test_media_clip.py), timing, the split that makes room, the person matte,
// trims and splits that keep the same moment of the file, layout buttons, and the stage's move / scale / crop.
import { describe, expect, it } from 'vitest';
import type { Clip } from '../src/api/types';
import {
  cropOf, customBox, fileTime, geometry, layoutBox, layoutPatch, matteClip, newMediaParams, pushShift, rebaseMedia, shapeOpaque, sourceAt,
} from '../src/model/mediaClip';
import { splitClips, trimClip } from '../src/model/ops';
import { IDENTITY, stageCaps, writeCrop, writeGesture } from '../src/model/stageMap';
import { ctx, get, plan } from './helpers';

const W = 432;
const H = 768;
const media = (id: string, start: number, end: number, extra: Record<string, unknown> = {}): Clip =>
  ({ id, track: 'video-2', fx: 'media', start, end, enabled: true, src: 'C:/p/clip.studio/assets/screen.mp4', ...extra }) as Clip;

describe('geometry (same numbers as the engine)', () => {
  it('layouts', () => {
    expect(layoutBox('full', W, H, 1280, 720)).toEqual([0.5, 0.5, 1, 1]);
    expect(layoutBox('top', W, H, 1280, 720)).toEqual([0.5, 0.25, 1, 0.5]);
    expect(layoutBox('right', W, H, 1280, 720)).toEqual([0.75, 0.5, 0.5, 1]);
    const [cx, cy, w, h] = layoutBox('pip-br', W, H, 720, 1280);
    expect(w).toBeCloseTo(0.36);
    expect((h * H) / (w * W)).toBeCloseTo(1280 / 720, 6);
    expect((cy + h / 2) * H).toBeCloseTo(0.8 * H);
    expect((cx + w / 2) * W).toBeCloseTo(W - 0.045 * W);
    const tl = layoutBox('pip-tl', 1920, 1080, 720, 1280);
    expect(tl[3]).toBeCloseTo(0.42);
    expect((tl[0] - tl[2] / 2) * 1920).toBeCloseTo(0.045 * 1080);
  });

  it('crop is normalised', () => {
    expect(cropOf({ crop_l: 0.6, crop_r: 0.6 })).toEqual([0.475, 0, 0.475, 0]);
    expect(cropOf({ crop_t: -1, crop_b: 'x' })).toEqual([0, 0, 0, 0]);
  });

  it('cover and contain', () => {
    let g = geometry({ x: 0.5, y: 0.5, w: 0.5, h: 0.25 }, W, H, 1280, 720);
    expect(g.box).toEqual([108, 288, 324, 480]);
    expect(g.rect).toEqual(g.box);
    expect((g.win[2] - g.win[0]) / (g.win[3] - g.win[1])).toBeCloseTo(216 / 192);
    expect(g.win[3] - g.win[1]).toBeCloseTo(720);
    g = geometry({ x: 0.5, y: 0.5, w: 0.5, h: 0.25, fit: 'contain' }, W, H, 1280, 720);
    expect([g.rect[0], g.rect[2]]).toEqual([108, 324]);
    expect(g.rect[3] - g.rect[1]).toBe(Math.round((216 * 720) / 1280));
    expect(g.win).toEqual([0, 0, 1280, 720]);
    expect(g.R).toEqual(g.rect);
    expect(geometry({ w: 0.5, h: 0.25, fit: 'contain' }, W, H, 1280, 720, 255).R).toEqual(g.box);
    g = geometry({ layout: 'full', crop_l: 0.25, crop_r: 0.25 }, W, H, 1280, 720);
    expect(g.win[0]).toBeGreaterThanOrEqual(320 - 1e-6);
    expect(g.win[2]).toBeLessThanOrEqual(960 + 1e-6);
    expect(geometry({ border: 10, radius: 0.2, w: 0.5, h: 0.25 }, W, H, 1280, 720).bw).toBeCloseTo((10 * W) / 1080);
  });

  it('a split moves the main picture into the other half, centred on the face', () => {
    expect(pushShift({ layout: 'top' }, W, H, W / 2, H * 0.3)).toEqual([0, Math.floor(H * 0.75 - H * 0.3 + 0.5)]);
    expect(pushShift({ layout: 'top', push: '0' }, W, H, W / 2, H * 0.3)).toEqual([0, 0]);
    expect(pushShift({ layout: 'pip-br' }, W, H, W / 2, H * 0.3)).toEqual([0, 0]);
    const [dx] = pushShift({ layout: 'left' }, 1920, 1080, 960, 540);
    expect(dx).toBe(480);
  });

  it('the person matte: cleared under a full frame or a band, kept under a picture in picture', () => {
    expect(matteClip([0, 0, W, H], W, H, true)).toBe('all');
    expect(matteClip([0, 0, W, H / 2], W, H, true)).toEqual(['y', H / 2, H]);
    expect(matteClip([W / 2, 0, W, H], W, H, true)).toEqual(['x', 0, W / 2]);
    expect(matteClip([100, 100, 200, 200], W, H, true)).toBeNull();
    expect(matteClip([0, 0, W, H], W, H, false)).toBeNull();
    const g = geometry({ layout: 'full', radius: 0.1 }, W, H, 1280, 720);
    expect(shapeOpaque(g, 255, true)).toBe(false); // rounded corners show what is under them
    expect(shapeOpaque(geometry({ layout: 'full' }, W, H, 1280, 720), 255, true)).toBe(true);
  });
});

describe('timing', () => {
  const tl = {
    segments: [
      { src_start: 1, src_end: 4, out_start: 0, out_end: 3 },
      { src_start: 10, src_end: 12, out_start: 3, out_end: 5 },
    ],
  } as never;
  it('in + speed, or the edit through the cut when synced', () => {
    expect(fileTime({ in: 3, speed: 2 }, 1.5, 9, (t) => t)).toBeCloseTo(6);
    const at = (t: number) => sourceAt(tl, t);
    expect(fileTime({ sync: '1', offset: 2.5 }, 0, 0.5, at)).toBeCloseTo(4);
    expect(fileTime({ sync: '1', offset: 2.5 }, 0, 3.5, at)).toBeCloseTo(13); // after a jump cut: still in sync
  });

  it('a trimmed head or the second half of a split keeps showing the same moment of the file', () => {
    const p = plan(media('m', 2, 8, { in: 1, speed: 2 }));
    expect(get(trimClip(p, 'm', 'start', 3, ctx), 'm').in).toBeCloseTo(3);
    const s = splitClips(p, ['m'], 5, ctx);
    expect(get(s.plan, 'm').in).toBe(1);
    expect(get(s.plan, s.ids[0]).in).toBeCloseTo(7);
    const synced = plan(media('s', 2, 8, { sync: '1', offset: 0.6 }));
    expect(get(trimClip(synced, 's', 'start', 3, ctx), 's').in).toBeUndefined(); // it follows the edit already
    expect(rebaseMedia(media('x', 0, 1, { fx: 'text' } as never), 2)).toMatchObject({ fx: 'text' });
  });
});

describe('edits', () => {
  it('new clips and layout buttons', () => {
    expect(newMediaParams('a/face.mp4')).toEqual({ src: 'a/face.mp4', layout: 'pip-br', radius: 0.12, shadow: 0.5 });
    expect(newMediaParams('a/song.mp3')).toEqual({ src: 'a/song.mp3' });
    expect(newMediaParams('a/face.mp4', { layout: 'full', sync: { offset: 0.61234 } })).toEqual({ src: 'a/face.mp4', layout: 'full', sync: '1', offset: 0.612, mute: '1' });
    const c = media('m', 0, 4, { layout: 'pip-br', radius: 0.12, shadow: 0.5, x: 0.2 });
    expect(layoutPatch(c, 'full')).toMatchObject({ layout: 'full', radius: undefined, shadow: undefined, x: undefined });
    expect(layoutPatch(media('n', 0, 4), 'pip-tl')).toMatchObject({ layout: 'pip-tl', radius: 0.12, shadow: 0.5 });
    expect(customBox(media('k', 0, 4, { layout: 'top' }), W, H, 1280, 720)).toEqual({ layout: undefined, x: 0.5, y: 0.25, w: 1, h: 0.5 });
  });

  it('on the stage: move / scale give a custom box, edge handles crop', () => {
    const c = media('m', 0, 4, { layout: 'pip-br' });
    const caps = stageCaps(c);
    expect(caps).toMatchObject({ move: true, scale: true, freeAspect: true, crop: true });
    const box = { x0: 0.6, y0: 0.6, x1: 0.9, y1: 0.8 };
    const sctx = { W, H, face: [0.5, 0.3, 0.2] as [number, number, number], lt: 0 };
    expect(writeGesture(c, { ...IDENTITY, dx: -0.1, dy: 0 }, sctx, box)).toMatchObject({ layout: undefined, x: 0.65, y: 0.7, w: 0.3, h: 0.2 });
    const half = writeGesture(c, { ...IDENTITY, s: 0.5, pivot: [0.6, 0.6] }, sctx, box);
    expect(half).toMatchObject({ x: 0.675, y: 0.65, w: 0.15, h: 0.1 });
    // crop a third of the box away from the left: the box loses its left third, the file a third of what it showed
    const p = writeCrop(c, 0, 0.1, box, [1, 1]);
    expect(p).toMatchObject({ crop_l: 0.3333, x: 0.8, w: 0.2, h: 0.2 });
    // dragging back out never uncrops past the file
    expect(writeCrop(media('m2', 0, 4, { crop_l: 0.1 }), 0, -0.3, box, [0.9, 1]).crop_l).toBeUndefined();
  });
});

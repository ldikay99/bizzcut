import { describe, expect, it } from 'vitest';
import type { Clip } from '../src/api/types';
import type { Gesture, StageCtx } from '../src/model/stageMap';
import { IDENTITY, anchorOf, estimateBox, gestureMatrix, limitGesture, mapBox, mapPoint, moveGesture, positionUI, stageCaps, writeGesture, writePositionParam } from '../src/model/stageMap';
import { clampFraming, framingOf, layerMatrix, normFraming } from '../src/model/stageXf';
import { applyAffine } from '../src/model/stageXf';

const ctx: StageCtx = { W: 1080, H: 1920, face: [0.5, 0.36, 0.2], lt: 0.5 };
const mk = (fx: string, track: Clip['track'], extra: Record<string, unknown> = {}): Clip =>
  ({ id: 'c1', fx, track, start: 0, end: 3, enabled: true, ...extra }) as Clip;
const box = { x0: 0.3, y0: 0.2, x1: 0.7, y1: 0.3 };
const near = (a: number, b: number, d = 1e-3) => expect(Math.abs(a - b)).toBeLessThan(d);

describe('gestures', () => {
  it('moves, scales about the pivot and turns clockwise on screen', () => {
    const g: Gesture = { dx: 0.1, dy: -0.05, s: 2, rot: 0, pivot: [0.5, 0.5] };
    const [x, y] = mapPoint(g, 0.6, 0.5);
    near(x, 0.5 + 0.2 + 0.1);
    near(y, 0.45);
    const r = mapPoint({ ...IDENTITY, rot: 90, pivot: [0.5, 0.5] }, 0.6, 0.5);
    // a point right of the pivot goes below it (y down) when turned clockwise
    near(r[0], 0.5);
    near(r[1], 0.6);
    const b = mapBox({ ...IDENTITY, s: 0.5, pivot: [0.3, 0.2] }, box);
    expect(b).toEqual({ x0: 0.3, y0: 0.2, x1: 0.5, y1: 0.25 });
    const M = gestureMatrix(g, 1080, 1920);
    const p = applyAffine(M, 0.6 * 1080, 0.5 * 1920);
    near(p[0] / 1080, 0.8);
  });
});

describe('caps', () => {
  it('knows what each effect can do', () => {
    expect(stageCaps(mk('text', 'text'))).toMatchObject({ move: true, scale: true, rotate: false });
    expect(stageCaps(mk('sticker', 'overlay'))).toMatchObject({ move: true, scale: true, rotate: true });
    expect(stageCaps(mk('captions', 'captions'))).toMatchObject({ move: true, moveX: false, moveY: true });
    expect(stageCaps(mk('highlight-box', 'overlay'))).toMatchObject({ freeAspect: true });
    expect(stageCaps(mk('comment-box', 'overlay'))).toMatchObject({ move: true, scale: true });
    expect(stageCaps(mk('headline', 'text'))).toMatchObject({ move: true }); // alias of headline-box
    const t = stageCaps(mk('whip', 'transitions'));
    expect(t.move).toBe(false);
    expect(t.why).toMatch(/whole frame/);
    expect(stageCaps(mk('adjust', 'grade')).why).toMatch(/whole frame/);
    expect(stageCaps(mk('punch-in', 'camera')).why).toMatch(/Camera/);
    expect(stageCaps(mk('cutaway', 'overlay')).move).toBe(false);
    expect(stageCaps(mk('bg-replace', 'camera')).why).toMatch(/whole frame/);
  });
  it('every graphic can be moved and scaled: no effect is refused for placing itself around the person', () => {
    const graphics = ['callout', 'emoji', 'kinetic', 'lower-third', 'backdrop-word', 'noise', 'orbit', 'the-bill', 'carousel-spin', 'phone-fan',
      'uninstall', 'glass-widgets', 'profile-wall', 'led-sign', 'apple-toggles', 'headline-box', 'refs', 'media', 'sticker', 'text'];
    for (const fx of graphics) expect(stageCaps(mk(fx, 'overlay')), fx).toMatchObject({ move: true, scale: true });
    const why = stageCaps(mk('some-new-effect', 'overlay')).why ?? '';
    expect(why).not.toMatch(/around the person/);
  });
});

describe('text', () => {
  it('reads a custom position and an automatic one', () => {
    expect(anchorOf(mk('text', 'text', { pos: 'custom', x: 0.3, y: 0.4 }), ctx, box)).toEqual([0.3, 0.4]);
    const a = anchorOf(mk('text', 'text', { pos: 'top' }), ctx, box)!;
    near(a[0], 0.5);
    near(a[1], 0.06 * 1.6 + 0.05);
    expect(anchorOf(mk('text', 'text', { pos: 'middle' }), ctx, box)).toEqual([0.5, 0.5]);
  });
  it('a long custom text near an edge is kept inside the frame (motion.keep_inside)', () => {
    // box 0.4 wide, 0.1 high: the centre can go from 0.22 to 0.78 across, 0.07 to 0.93 down
    const [x, y] = anchorOf(mk('text', 'text', { pos: 'custom', x: 0.95, y: 0.99 }), ctx, box)!;
    near(x, 0.78);
    near(y, 0.93);
    near(anchorOf(mk('text', 'text', { pos: 'custom', x: 0.01, y: 0.4 }), ctx, box)![0], 0.22);
    // wider than the frame: centred
    expect(anchorOf(mk('text', 'text', { pos: 'custom', x: 0.9, y: 0.4 }), ctx, { x0: 0, y0: 0.3, x1: 1, y1: 0.4 })![0]).toBe(0.5);
  });
  it('moving an automatic text switches it to custom x / y', () => {
    const p = writeGesture(mk('text', 'text', { pos: 'middle' }), moveGesture(0.1, -0.2), ctx, box);
    expect(p).toEqual({ pos: 'custom', x: 0.6, y: 0.3, size: 0.095 });
  });
  it('scaling from a corner scales the size and moves the centre', () => {
    const c = mk('text', 'text', { pos: 'custom', x: 0.5, y: 0.25, size: 0.1 });
    const p = writeGesture(c, { ...IDENTITY, s: 1.5, pivot: [0.3, 0.2] }, ctx, box);
    expect(p.size).toBe(0.15);
    near(p.x as number, 0.3 + 1.5 * 0.2);
    near(p.y as number, 0.2 + 1.5 * 0.05);
  });
  it('sizes stay inside the catalog range', () => {
    expect(writeGesture(mk('text', 'text', { size: 0.2 }), { ...IDENTITY, s: 5 }, ctx, box).size).toBe(0.3);
  });
  it('keyframed positions move as a whole', () => {
    const c = mk('text', 'text', { pos: 'custom', x: 0.5, y: 0.5, keyframes: { x: [[0, 0.2, 'linear'], [1, 0.8]] } });
    // at lt 0.5 x is 0.5: moving by 0.1 offsets every key
    const p = writeGesture(c, moveGesture(0.1, 0), ctx, box);
    expect(p.x).toBeUndefined();
    expect((p.keyframes as unknown as Record<string, unknown[]>).x).toEqual([[0, 0.3, 'linear'], [1, 0.9]]);
  });
});

describe('sticker', () => {
  it('moves from a face anchor to custom, scales and turns the angle', () => {
    const c = mk('sticker', 'overlay', { anchor: 'center', size: 0.2, angle: -6 });
    expect(anchorOf(c, ctx, box)).toEqual([0.5, 0.5]);
    const p = writeGesture(c, { dx: 0.1, dy: 0.1, s: 2, rot: 10, pivot: [0.5, 0.5] }, ctx, box);
    expect(p).toEqual({ anchor: 'custom', x: 0.6, y: 0.6, size: 0.4, angle: -16 });
  });
  it('a gesture stops at the angle and size ranges of the sticker', () => {
    const c = mk('sticker', 'overlay', { anchor: 'custom', x: 0.2, y: 0.2, angle: 10, size: 0.3 });
    const g = limitGesture(c, { ...IDENTITY, rot: -80, s: 5 }, ctx);
    expect(g.rot).toBe(-35);
    expect(g.s).toBe(2);
    expect(writeGesture(c, g, ctx, box)).toMatchObject({ angle: 45, size: 0.6 });
  });
  it('a move keeps the angle it had (left out, not removed)', () => {
    const p = writeGesture(mk('sticker', 'overlay', { anchor: 'custom', x: 0.2, y: 0.2, angle: 0 }), moveGesture(0.1, 0), ctx, box);
    expect(p).not.toHaveProperty('angle');
  });
  it('face-right follows the face', () => {
    const a = anchorOf(mk('sticker', 'overlay'), ctx, box)!;
    near(a[0], 0.5 + 0.2 * 1.55);
    near(a[1], 0.36 - 0.2 * 0.55 * (1080 / 1920));
  });
});

describe('other native positions', () => {
  it('callout: moving off the face turns it into a point of the same size', () => {
    const p = writeGesture(mk('callout', 'overlay', { size: 1 }), moveGesture(0.1, 0), ctx, box);
    expect(p.target).toBe('point');
    near(p.x as number, 0.6);
    near(p.size as number, (0.98 * 0.2) / 0.09);
  });
  it('captions move only up and down', () => {
    const p = writeGesture(mk('captions', 'captions', { y: 0.76, size: 0.09 }), moveGesture(0.3, -0.1), ctx, box);
    expect(p).toEqual({ y: 0.66 });
  });
  it('lower third: moved and scaled freely as a layer (its y / side layout stays)', () => {
    const c = mk('lower-third', 'text', { y: 0.8, side: 'left' });
    expect(stageCaps(c)).toMatchObject({ move: true, moveX: true, moveY: true, scale: true });
    expect(writeGesture(c, moveGesture(0.3, -0.05), ctx, { x0: 0.05, y0: 0.75, x1: 0.5, y1: 0.85 })).toEqual({ layer_x: 0.3, layer_y: -0.05 });
  });
  it('emoji: from a face anchor to custom, scaled and turned like a sticker (angle 0 by default)', () => {
    const c = mk('emoji', 'overlay', { anchor: 'center', size: 0.2 });
    expect(stageCaps(c)).toMatchObject({ move: true, scale: true, rotate: true });
    expect(anchorOf(c, ctx, box)).toEqual([0.5, 0.5]);
    expect(writeGesture(c, { dx: 0.1, dy: -0.1, s: 1.5, rot: 10, pivot: [0.5, 0.5] }, ctx, box)).toEqual({ anchor: 'custom', x: 0.6, y: 0.4, size: 0.3, angle: -10 });
    expect(limitGesture(c, { ...IDENTITY, s: 10 }, ctx).s).toBe(4);
  });
  it('tap: x / y', () => {
    expect(writeGesture(mk('tap', 'overlay', { x: 0.5, y: 0.5 }), moveGesture(0.1, 0.2), ctx, box)).toEqual({ x: 0.6, y: 0.7 });
  });
  it('highlight box: the rect itself, free aspect', () => {
    const c = mk('highlight-box', 'overlay', { x: 0.1, y: 0.4, w: 0.8, h: 0.1 });
    expect(writeGesture(c, moveGesture(0.05, -0.1), ctx, box)).toEqual({ x: 0.15, y: 0.3, w: 0.8, h: 0.1 });
    const p = writeGesture(c, { ...IDENTITY, s: 1, sx: 0.5, sy: 2, pivot: [0.1, 0.4] }, ctx, box);
    expect(p).toEqual({ x: 0.1, y: 0.4, w: 0.4, h: 0.2 });
  });
  it('pause & point: the label moves sideways', () => {
    expect(writeGesture(mk('pause-point', 'overlay', { label_x: 0.72 }), moveGesture(-0.2, 0.3), ctx, box)).toEqual({ label_x: 0.52 });
  });
  it('settings toggles: the card moves freely (the zoom it does stays)', () => {
    expect(writeGesture(mk('apple-toggles', 'overlay'), moveGesture(0.1, 0.4), ctx, box)).toEqual({ layer_x: 0.1, layer_y: 0.4 });
  });
  it('progress bar snaps to the top or the bottom', () => {
    expect(writeGesture(mk('progress-bar', 'overlay'), moveGesture(0, -0.8), ctx, box)).toEqual({ pos: 'top' });
  });
  it('counter: custom position and its style default size', () => {
    const p = writeGesture(mk('counter', 'text', { style: 'pill' }), { ...IDENTITY, s: 2, pivot: [0.5, 0.5] }, ctx, box);
    expect(p.size).toBe(0.26);
    expect(p.pos).toBe('custom');
    expect(estimateBox(mk('counter', 'text', { pos: 'custom', x: 0.5, y: 0.5 }), ctx)).not.toBeNull();
  });
});

describe('layer transform', () => {
  it('moves and scales the layer of effects without a position', () => {
    const c = mk('comment-box', 'overlay');
    expect(writeGesture(c, moveGesture(0.1, -0.05), ctx, box)).toEqual({ layer_x: 0.1, layer_y: -0.05 });
    for (const fx of ['todo', 'checklist', 'tier-list', 'countdown-flip', 'lineup', 'scribble', 'headline-wall', 'liquid-glass-graph', 'orbit', 'led-sign', 'profile-wall'])
      expect(writeGesture(mk(fx, 'overlay'), moveGesture(0, 0.1), ctx, box)).toEqual({ layer_x: 0, layer_y: 0.1 });
    // scaling about the frame centre is the layer scale itself
    expect(writeGesture(c, { ...IDENTITY, s: 2, pivot: [0.5, 0.5] }, ctx, box)).toEqual({ layer_x: 0, layer_y: 0, layer_scale: 2 });
  });
  it('composes with the current transform, and the matrix agrees with the engine formula', () => {
    const c = mk('kinetic', 'text', { layer_x: 0.1, layer_y: 0, layer_scale: 2 });
    const g: Gesture = { ...IDENTITY, s: 0.5, pivot: [0.3, 0.3] };
    const p = writeGesture(c, g, ctx, box);
    const before = layerMatrix('kinetic', c, 1, 1)!;
    const after = layerMatrix('kinetic', { ...c, ...p }, 1, 1);
    // a point drawn by the old layer, then moved by the gesture, lands where the new layer draws it
    const q = applyAffine(before, 0.4, 0.6);
    const want = mapPoint(g, q[0], q[1]);
    const got = after ? applyAffine(after, 0.4, 0.6) : [0.4, 0.6];
    near(got[0], want[0]);
    near(got[1], want[1]);
    expect(layerMatrix('cover-star', { layer_x: 0.2 }, 1, 1)).toBeNull();
    expect(layerMatrix('orbit', { layer_x: 0.2 }, 1, 1)).not.toBeNull();
  });
  it('reject stamp: layer move plus its own angle', () => {
    const p = writeGesture(mk('reject-stamp', 'text', { angle: 12 }), { dx: 0, dy: 0.1, s: 1, rot: -8, pivot: [0.5, 0.5] }, ctx, box);
    expect(p).toEqual({ layer_x: 0, layer_y: 0.1, angle: 20 });
  });
  it('a transition cannot be moved', () => {
    expect(writeGesture(mk('whip', 'transitions'), moveGesture(0.1, 0), ctx, box)).toEqual({});
  });
});

describe('inspector position', () => {
  it('every movable graphic has position params to type', () => {
    expect(positionUI(mk('kinetic', 'text'))?.keys).toEqual(['layer_x', 'layer_y', 'layer_scale']);
    expect(positionUI(mk('lower-third', 'text'))?.keys).toEqual(['layer_x', 'layer_y', 'layer_scale']);
    expect(positionUI(mk('text', 'text'))?.keys).toEqual(['pos', 'x', 'y', 'size']);
    expect(positionUI(mk('emoji', 'overlay'))?.keys).toContain('angle');
    expect(positionUI(mk('whip', 'transitions'))).toBeNull();
    expect(positionUI(mk('cutaway', 'overlay'))).toBeNull();
  });
  it('typing X on an automatic text makes it custom where it is drawn (Y and size kept)', () => {
    const c = mk('text', 'text', { pos: 'top', size: 0.1 });
    const p = writePositionParam(c, 'x', 0.3, ctx, { x0: 0.2, y0: 0.1, x1: 0.8, y1: 0.2 });
    expect(p).toEqual({ pos: 'custom', x: 0.3, y: 0.146, size: 0.1 }); // motion.text_anchor of pos=top
    // already custom: only the param
    expect(writePositionParam(mk('text', 'text', { pos: 'custom', x: 0.5, y: 0.5 }), 'y', 0.2, ctx, null)).toEqual({ y: 0.2 });
    // a size counts in every layout
    expect(writePositionParam(c, 'size', 0.2, ctx, null)).toEqual({ size: 0.2 });
  });
  it('typing X on a callout around the face turns it into a point of the same size', () => {
    const p = writePositionParam(mk('callout', 'overlay', { size: 1 }), 'x', 0.7, ctx, box);
    expect(p.target).toBe('point');
    expect(p.x).toBe(0.7);
    near(p.size as number, (0.98 * 0.2) / 0.09);
  });
  it('layer effects write the layer param as typed', () => {
    expect(writePositionParam(mk('orbit', 'overlay'), 'layer_y', -0.2, ctx, box)).toEqual({ layer_y: -0.2 });
  });
});

describe('framing', () => {
  it('reads plan.framing and drops the identity', () => {
    expect(framingOf({ version: 2, effects: [], framing: { zoom: 1.2, x: 0.05 } })).toEqual({ zoom: 1.2, x: 0.05, y: 0 });
    expect(framingOf({ version: 2, effects: [] })).toBeNull();
    expect(normFraming({ zoom: 1, x: 0, y: 0 })).toBeNull();
  });
  it('keeps the frame covered when zoomed in', () => {
    expect(clampFraming({ zoom: 1.2, x: 0.5, y: -0.5 })).toEqual({ zoom: 1.2, x: 0.1, y: -0.1 });
    expect(clampFraming({ zoom: 1, x: 0.3, y: 0 })).toEqual({ zoom: 1, x: 0, y: 0 });
    // shrunk on purpose: it may move, its centre stays in the frame
    expect(clampFraming({ zoom: 0.5, x: 0.4, y: 0.9 })).toEqual({ zoom: 0.5, x: 0.4, y: 0.5 });
  });
});

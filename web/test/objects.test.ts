// Objects and depth in the live preview (src/preview/fx/objects.ts, depth.ts) and the AI view (ObjectsView.tsx): the
// same key / sample choice as the engine (studio/objects.py blend_at, studio/depth.py blend_at), the wire formats the
// server sends, the render order (object and depth clips first, render.OBJECT_FIRST) and the outline drawing helpers.
import { describe, expect, it } from 'vitest';
import type { Clip, Plan } from '../src/api/types';
import { FIRST_FX, renderList } from '../src/preview/anim';
import { blendAt, boxAt, parseAtlas } from '../src/preview/fx/objects';
import { depthBlend, parseDepth } from '../src/preview/fx/depth';
import { nearestKey, tint } from '../src/components/player/ObjectsView';

function atlas(keys: number[], boxes: number[][], sw = 4, sh = 6): ArrayBuffer {
  const k = keys.length;
  const buf = new ArrayBuffer(16 + 4 * k + 16 * k + k * sw * sh);
  const dv = new DataView(buf);
  dv.setUint32(0, 0x314f5352, true);
  dv.setUint32(4, k, true);
  dv.setUint32(8, sw, true);
  dv.setUint32(12, sh, true);
  keys.forEach((v, j) => dv.setInt32(16 + 4 * j, v, true));
  boxes.flat().forEach((v, j) => dv.setFloat32(16 + 4 * k + 4 * j, v, true));
  new Uint8Array(buf, 16 + 20 * k).fill(200);
  return buf;
}

describe('object masks', () => {
  it('parses the atlas and picks the keys of a frame like the engine', () => {
    const a = parseAtlas(atlas([0, 10, 20], [[0.1, 0.1, 0.2, 0.2], [0.3, 0.1, 0.4, 0.2], [-1, -1, -1, -1]]));
    expect(Array.from(a.keys)).toEqual([0, 10, 20]);
    expect(a.sw).toBe(4);
    expect(a.masks.length).toBe(3 * 4 * 6);
    expect(blendAt(a.keys, a.boxes, 0)).toEqual([0, 0, 0, 0, 0]);
    const [ka, kb, w, dx, dy] = blendAt(a.keys, a.boxes, 5)!;
    expect([ka, kb]).toEqual([0, 1]);
    expect(w).toBeCloseTo(0.5);
    expect(dx).toBeCloseTo(0.2);
    expect(dy).toBeCloseTo(0);
    expect(blendAt(a.keys, a.boxes, 15)!.slice(3)).toEqual([0, 0]); // a key without the object: no move
    expect(blendAt(a.keys, a.boxes, 21)).toBeNull();
    const t = { ...a, state: 'ready' as const, at: 0, tex: new Map(), gl: null };
    const b = boxAt(t, 5)!;
    expect(b[0]).toBeCloseTo(0.2);
    expect(boxAt(t, 20)).toBeNull();
    expect(() => parseAtlas(new ArrayBuffer(16))).toThrow(/bad object atlas/);
  });
});

describe('depth maps', () => {
  function depthAtlas(ids: [number, number][], step = 0.5, sw = 3, sh = 5): ArrayBuffer {
    const k = ids.length;
    const buf = new ArrayBuffer(20 + 20 * k + k * sw * sh);
    const dv = new DataView(buf);
    dv.setUint32(0, 0x31445352, true);
    dv.setUint32(4, k, true);
    dv.setUint32(8, sw, true);
    dv.setUint32(12, sh, true);
    dv.setFloat32(16, step, true);
    ids.forEach(([i, shot], j) => {
      const o = 20 + 20 * j;
      dv.setInt32(o, i, true);
      dv.setInt32(o + 4, shot, true);
      dv.setFloat32(o + 8, 1, true);
      dv.setFloat32(o + 12, 0, true);
      dv.setFloat32(o + 16, j === 0 ? 0.8 : -1, true);
    });
    return buf;
  }

  it('parses the atlas and mixes two samples of the same shot only', () => {
    const d = parseDepth(depthAtlas([[0, 0], [1, 0], [2, 1]]));
    expect(d.step).toBeCloseTo(0.5);
    expect(d.samples.map((s) => s.i)).toEqual([0, 1, 2]);
    expect(d.samples[0]!.person).toBeCloseTo(0.8);
    const w = { state: 'ready' as const, at: 0, step: d.step, sw: d.sw, sh: d.sh, samples: new Map(d.samples.map((s) => [s.i, s])), gl: null };
    const mid = depthBlend(w, 7, 30, 0)!; // 0.233 s: between samples 0 and 1
    expect([mid[0].i, mid[1].i]).toEqual([0, 1]);
    expect(mid[2]).toBeCloseTo(0.4667, 3);
    const across = depthBlend(w, 22, 30, 1)!; // 0.733 s in shot 1: only sample 2 belongs to it
    expect([across[0].i, across[1].i, across[2]]).toEqual([2, 2, 0]);
    expect(depthBlend(w, 7, 30, 3)).toBeNull();
  });
});

describe('render order', () => {
  it('object and depth clips run first, whatever their row (as render.OBJECT_FIRST)', () => {
    const mk = (fx: string, track: string, i: number): Clip => ({ id: `c${i}`, fx, track, start: 0, end: 2, enabled: true }) as Clip;
    const plan = { version: 2, effects: [mk('punch-in', 'camera', 1), mk('text', 'text', 2), mk('object-front', 'overlay-2', 3), mk('depth-focus', 'overlay', 4)] } as unknown as Plan;
    const names = renderList(plan).map((c) => c.fx);
    expect(names.slice(0, 2).sort()).toEqual(['depth-focus', 'object-front']);
    expect(names.indexOf('punch-in')).toBeLessThan(names.indexOf('text'));
    for (const n of ['object-hide', 'object-spotlight', 'object-outline', 'object-sticker', 'object-front', 'depth-focus', 'depth-front']) expect(FIRST_FX.has(n)).toBe(true);
    expect(FIRST_FX.has('photo-depth')).toBe(false);
  });
});

describe('AI view outlines', () => {
  it('draws the key nearest to the playhead and only where the object was seen', () => {
    const keys = [
      { t: 1, b: [0.1, 0.1, 0.2, 0.2] as [number, number, number, number], poly: [] },
      { t: 1.2, b: [-1, -1, -1, -1] as [number, number, number, number], poly: [] },
    ];
    expect(nearestKey(keys, 1.05)!.t).toBe(1);
    expect(nearestKey(keys, 1.19)).toBeNull();
    expect(nearestKey(keys, 3)).toBeNull();
    expect(tint('#22d3ee', 0.5)).toBe('rgba(34, 211, 238, 0.5)');
    expect(tint('nonsense', 1)).toBe('rgba(34, 211, 238, 1)');
  });
});

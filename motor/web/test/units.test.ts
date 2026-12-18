// Sizes in fractions of the frame width are edited as whole px at 1080 wide (stored as the same fraction); new
// text-like clips wrap long lines; stage gestures follow the catalog ranges.
import { describe, expect, it } from 'vitest';
import type { Clip, EffectSpec, ParamSpec } from '../src/api/types';
import { REF_W, fromPx, isWidthUnit, numberView, pxHelp, toPx } from '../src/model/units';
import { withNewClipDefaults } from '../src/model/newClip';
import { IDENTITY, limitGesture, specRange, writeGesture } from '../src/model/stageMap';
import { keyRows } from '../src/components/timeline/KeyframeLanes';
import { effects } from '../src/mock/fixtures/catalog';

const size: ParamSpec = { key: 'size', type: 'float', default: 0.095, min: 0.03, max: 0.5, step: 0.005, label: 'Size', help: 'x frame width' };

describe('px at 1080 wide', () => {
  it('knows which params are measured in frame widths', () => {
    expect(isWidthUnit(size)).toBe(true);
    expect(isWidthUnit({ help: 'moves the video sideways (fraction of the frame width; 0 = face centred)' })).toBe(true);
    expect(isWidthUnit({ help: 'whatever', unit: 'w' })).toBe(true);
    expect(isWidthUnit({ help: 'x face width' })).toBe(false);
    expect(isWidthUnit({ help: undefined })).toBe(false);
  });

  it('shows whole px and stores the same fraction', () => {
    expect(toPx(0.095)).toBe(103);
    expect(fromPx(103)).toBe(0.09537);
    expect(fromPx(540)).toBe(0.5);
    // round trip: what is stored shows as the px typed
    for (let px = 1; px <= 2 * REF_W; px += 7) expect(toPx(fromPx(px))).toBe(px);
    // a stored fraction survives a show / store with no edit within 1 px
    for (const f of [0.074, 0.095, 0.24, 0.13, 0.3337]) expect(Math.abs(fromPx(toPx(f)) - f)).toBeLessThan(0.5 / REF_W + 1e-9);
  });

  it('converts the range and step of the field', () => {
    const v = numberView(size);
    expect(v).toMatchObject({ px: true, min: 32, max: 540, step: 1, int: true });
    expect(v.show(0.095)).toBe(103);
    expect(v.store(200)).toBe(0.18519);
    const plain = numberView({ key: 'zoom', type: 'float', min: 1, max: 1.6, step: 0.01, help: 'x face width' } as ParamSpec);
    expect(plain).toMatchObject({ px: false, min: 1, max: 1.6, step: 0.01, int: false });
    expect(plain.store(1.25)).toBe(1.25);
  });

  it('writes the help in px', () => {
    expect(pxHelp('x frame width')).toBe('px at 1080 wide');
    expect(pxHelp('x frame width (default 0.24 big, 0.13 pill/roll)')).toBe('px at 1080 wide (default 259 px big, 140 px pill/roll)');
    expect(pxHelp(undefined)).toBe('px at 1080 wide');
  });

  it('keyframe rows of width params read in px', () => {
    const spec: EffectSpec = { name: 'text', label: 'Text', category: 'text', track: 'text', params: [size, { key: 'zoom', type: 'float', default: 1.2, min: 1, max: 1.6 }] };
    const c = { id: 'c1', fx: 'text', start: 0, end: 3, track: 'text', enabled: true, size: 0.2, keyframes: { size: [[0, 0.1], [1, 0.3]] } } as unknown as Clip;
    const rows = keyRows(c, spec);
    expect(rows.find((r) => r.prop === 'size')).toMatchObject({ px: true, base: 0.2 });
    expect(rows.find((r) => r.prop === 'zoom')?.px).toBe(false);
    // a key typed as 324 px is stored as the fraction the engine reads
    expect(numberView(size).store(324)).toBe(0.3);
  });

  it('the mock catalog uses the raised maxima and marks the unit', () => {
    const p = (fx: string, key: string) => effects.find((e) => e.name === fx)?.params.find((x) => x.key === key);
    expect(p('text', 'size')).toMatchObject({ max: 0.5, unit: 'w' });
    expect(p('captions', 'size')).toMatchObject({ max: 0.2, unit: 'w' });
    expect(p('counter', 'size')).toMatchObject({ max: 0.6, unit: 'w' });
    for (const fx of ['text', 'captions']) expect(p(fx, 'fit')).toMatchObject({ type: 'enum', options: ['shrink', 'wrap'], default: 'shrink' });
  });
});

describe('new text clips wrap', () => {
  const spec = (fx: string) => effects.find((e) => e.name === fx);
  const clip = (fx: string, extra: Record<string, unknown> = {}) => ({ id: 'n', fx, start: 0, end: 3, track: 'text', enabled: true, ...extra }) as unknown as Clip;

  it('writes fit: wrap where the effect has the param', () => {
    expect(withNewClipDefaults(clip('text'), spec('text')).fit).toBe('wrap');
    expect(withNewClipDefaults(clip('kinetic'), spec('kinetic')).fit).toBeUndefined();
    expect(withNewClipDefaults(clip('captions'), spec('captions')).fit).toBe('wrap');
  });

  it('leaves other effects and values already set alone', () => {
    expect(withNewClipDefaults(clip('spotlight'), spec('spotlight')).fit).toBeUndefined();
    expect(withNewClipDefaults(clip('text', { fit: 'shrink' }), spec('text')).fit).toBe('shrink');
    // media clips have a fit of their own (cover | contain)
    const media: EffectSpec = { name: 'media', label: 'Media', category: 'media', track: 'overlay', params: [{ key: 'fit', type: 'enum', options: ['cover', 'contain'], default: 'cover' }] };
    expect(withNewClipDefaults(clip('media'), media).fit).toBeUndefined();
    expect(withNewClipDefaults(clip('text'), undefined).fit).toBeUndefined();
  });
});

describe('stage gestures follow the catalog ranges', () => {
  const ctx = { W: 1080, H: 1920, face: [0.5, 0.4, 0.25] as [number, number, number], lt: 0 };
  const text = effects.find((e) => e.name === 'text')!;
  const box = { x0: 0.3, y0: 0.4, x1: 0.7, y1: 0.5 };
  const c = { id: 'c', fx: 'text', start: 0, end: 3, track: 'text', enabled: true, size: 0.2 } as unknown as Clip;

  it('reads min / max from the spec, else the fallback', () => {
    expect(specRange(text, 'size', 0.03, 0.3)).toEqual([0.03, 0.5]);
    expect(specRange(undefined, 'size', 0.03, 0.3)).toEqual([0.03, 0.3]);
    expect(specRange(text, 'nope', 0.1, 0.2)).toEqual([0.1, 0.2]);
  });

  it('scales text up to the spec maximum', () => {
    expect(writeGesture(c, { ...IDENTITY, s: 5 }, ctx, box, text).size).toBe(0.5);
    expect(writeGesture(c, { ...IDENTITY, s: 5 }, ctx, box).size).toBe(0.3);
    expect(limitGesture(c, { ...IDENTITY, s: 5 }, ctx, text).s).toBeCloseTo(2.5);
  });
});

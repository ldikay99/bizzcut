// The emoji library in the live preview: colour tokens resolve like the engine (studio/emoji.py), the entrance curves
// are the engine's (studio/emoji_fx.py motion), unknown names fall back.
import { describe, expect, it } from 'vitest';
import { addEmojiDrawings, emojiDrawing, resolve } from '../src/preview/emoji';
import { emojiMotion } from '../src/preview/fx/emoji';
import { NotReady } from '../src/preview/fonts';

describe('emoji colour tokens', () => {
  const cols = { p: [200, 100, 50] as const };
  it('match the engine', () => {
    expect(resolve('p', cols)).toEqual([200, 100, 50]);
    expect(resolve('p+20', cols)).toEqual([211, 131, 91]);
    expect(resolve('p-50', cols)).toEqual([100, 50, 25]);
    expect(resolve('k', cols)).toEqual([0x2b, 0x23, 0x20]);
    expect(resolve('#FF0000-10', cols)).toEqual([230, 0, 0]);
    expect(resolve('nonsense', cols)).toEqual([0x2b, 0x23, 0x20]);
  });
});

describe('emoji entrance curves (engine values)', () => {
  it('pop overshoots, then settles at 1', () => {
    expect(emojiMotion('pop', 0, 100, 1920, 0)[0]).toBeCloseTo(0.2);
    expect(emojiMotion('pop', 0.25, 100, 1920, 0)[0]).toBeGreaterThan(1);
    expect(emojiMotion('pop', 1, 100, 1920, 0)[0]).toBeCloseTo(1);
  });
  it('spin-in turns a full circle; bounce drops from above', () => {
    expect(emojiMotion('spin-in', 0, 100, 1920, 0)[1]).toBeCloseTo(-360);
    expect(emojiMotion('bounce', 0, 100, 1920, 0)[2]).toBeCloseTo(-1920 * 0.12);
    // studio/emoji_fx.motion('wiggle', 0.4, ...) rotation
    expect(emojiMotion('wiggle', 0.4, 100, 1920, 0)[1]).toBeCloseTo(8 * Math.sin(12) * Math.exp(-0.15 * 1.5), 6);
  });
});

describe('emoji drawings', () => {
  it('a name that is not loaded yet is NotReady; a loaded one is returned', () => {
    expect(() => emojiDrawing('rocket-test')).toThrow(NotReady);
    addEmojiDrawings([{ name: 'rocket-test', colors: { p: '#FFFFFF', s: '#FF0000', a: '#FF8800' }, flat: [{ d: 'M0 0L1 0Z', f: 'p' }], volume: [] }]);
    expect(emojiDrawing('rocket-test').name).toBe('rocket-test');
  });
});

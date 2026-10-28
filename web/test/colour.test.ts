import { describe, expect, it } from 'vitest';
import { formatColour, parseColour } from '../src/model/colour';
import { rgb } from '../src/preview/anim';

describe('colour params with alpha', () => {
  it('parses every accepted form', () => {
    expect(parseColour('#FFD60A')).toEqual({ r: 255, g: 214, b: 10, a: 255 });
    expect(parseColour('ffd60a80')).toEqual({ r: 255, g: 214, b: 10, a: 128 });
    expect(parseColour('#f0a')).toEqual({ r: 255, g: 0, b: 170, a: 255 });
    expect(parseColour('#f0a8')).toEqual({ r: 255, g: 0, b: 170, a: 136 });
    expect(parseColour('rgb(10, 20, 30)')).toEqual({ r: 10, g: 20, b: 30, a: 255 });
    expect(parseColour('rgba(10,20,30,0.5)')).toEqual({ r: 10, g: 20, b: 30, a: 128 });
    expect(parseColour('rgba(10 20 30 / 50%)')).toEqual({ r: 10, g: 20, b: 30, a: 128 });
    expect(parseColour('nope')).toBeNull();
    expect(parseColour('#12345')).toBeNull();
  });

  it('writes #RRGGBB when opaque, #RRGGBBAA otherwise', () => {
    expect(formatColour({ r: 255, g: 214, b: 10, a: 255 })).toBe('#FFD60A');
    expect(formatColour({ r: 255, g: 214, b: 10, a: 128 })).toBe('#FFD60A80');
  });

  it('the preview reads alpha as a 4th channel and keeps opaque colours as RGB', () => {
    expect(rgb('#FFD60A', [0, 0, 0])).toEqual([255, 214, 10]);
    expect(rgb('#FFD60A80', [0, 0, 0])).toEqual([255, 214, 10, 128]);
    expect(rgb('rgba(1,2,3,0)', [0, 0, 0])).toEqual([1, 2, 3, 0]);
    expect(rgb('nope', [9, 9, 9])).toEqual([9, 9, 9]);
  });
});

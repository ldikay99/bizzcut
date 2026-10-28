import { describe, expect, it } from 'vitest';
import { formatTime, frameAt, lowerBound, parseTime, quantize, seekTimeForFrame } from '../src/model/time';

describe('time', () => {
  it('formats mm:ss.ff', () => {
    expect(formatTime(0)).toBe('00:00.00');
    expect(formatTime(11.5667)).toBe('00:11.17');
    expect(formatTime(61.5)).toBe('01:01.15');
    expect(formatTime(36.2333)).toBe('00:36.07');
    expect(formatTime(1800)).toBe('30:00.00');
  });

  it('parses back what it formats', () => {
    for (const t of [0, 1 / 30, 6.8, 11.5667, 75.1, 1799.9667]) {
      expect(parseTime(formatTime(t))).toBeCloseTo(quantize(t), 3);
    }
    expect(parseTime('12.5')).toBe(12.5);
    expect(parseTime('12.5s')).toBe(12.5);
    expect(parseTime('1:00:00.00')).toBe(3600);
    expect(parseTime('00:61.00')).toBeNull();
    expect(parseTime('nope')).toBeNull();
  });

  it('frame maths is stable at frame boundaries', () => {
    expect(frameAt(11.5667)).toBe(347);
    expect(frameAt(seekTimeForFrame(347))).toBe(347);
    expect(quantize(16.73)).toBe(16.7333);
    expect(quantize(5.9)).toBe(5.9);
  });

  it('lowerBound', () => {
    const a = [1, 2, 2, 5];
    expect(lowerBound(a, 0)).toBe(0);
    expect(lowerBound(a, 2)).toBe(1);
    expect(lowerBound(a, 3)).toBe(3);
    expect(lowerBound(a, 9)).toBe(4);
  });
});

import { describe, expect, it } from 'vitest';
import { BREAKPOINT_COMPACT, PLAYER_MIN_H, PLAYER_MIN_W, SPLIT, TOPBAR_H, computeLayout } from '../src/state/layout';
import { revealRowsScroll } from '../src/components/timeline/viewport';

const sizes = [
  [1024, 768],
  [1280, 720],
  [1440, 900],
  [1920, 1080],
  [2560, 1440],
];

describe('responsive layout', () => {
  for (const [width, height] of sizes) {
    it(`${width}x${height}: columns fit and the player keeps its minimum`, () => {
      const r = computeLayout({ width, height, leftW: 560, rightW: 600, timelineH: 900 });
      expect(r.compact).toBe(width < BREAKPOINT_COMPACT);
      const used = r.compact ? r.leftW + SPLIT : r.leftW + r.rightW + 2 * SPLIT;
      expect(width - used).toBeGreaterThanOrEqual(PLAYER_MIN_W);
      expect(height - TOPBAR_H - SPLIT - r.timelineH).toBeGreaterThanOrEqual(PLAYER_MIN_H);
    });
  }

  it('keeps the user sizes when there is room', () => {
    const r = computeLayout({ width: 1920, height: 1080, leftW: 300, rightW: 320, timelineH: 300 });
    expect(r).toMatchObject({ leftW: 300, rightW: 320, timelineH: 300 });
  });
});

describe('revealRowsScroll', () => {
  it('leaves the scroll alone when the rows already show', () => {
    expect(revealRowsScroll(0, 300, 40, 200)).toBeNull();
    expect(revealRowsScroll(100, 300, 150, 380)).toBeNull();
  });
  it('scrolls the least that brings the rows into view', () => {
    expect(revealRowsScroll(0, 300, 350, 430)).toBe(130);
  });
  it('keeps the top row in view when the rows are taller than the view', () => {
    expect(revealRowsScroll(0, 200, 300, 600)).toBe(270);
  });
  it('scrolls back up when the rows are above the view', () => {
    expect(revealRowsScroll(400, 300, 100, 180)).toBe(0);
  });
});

describe('inspector column', () => {
  for (const [width, height] of sizes) {
    it(`${width}x${height}: with the inspector open the columns still fit and the player keeps its minimum`, () => {
      const r = computeLayout({ width, height, leftW: 560, rightW: 600, timelineH: 300, inspW: 520, inspector: true });
      if (r.compact) return expect(r.inspW).toBe(0);
      expect(r.inspW).toBeGreaterThanOrEqual(240);
      expect(width - (r.leftW + r.rightW + r.inspW + 3 * SPLIT)).toBeGreaterThanOrEqual(PLAYER_MIN_W);
    });
  }
  it('takes no room while nothing is selected', () => {
    const r = computeLayout({ width: 1920, height: 1080, leftW: 300, rightW: 360, timelineH: 300, inspW: 300 });
    expect(r).toMatchObject({ leftW: 300, rightW: 360, inspW: 0 });
  });
});

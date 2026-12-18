// Where the Styles grid scrolls when its sections change under the user (a swap, an undo): the card just clicked
// stays under the pointer.
import { describe, expect, it } from 'vitest';
import { keepPlace, settle } from '../src/components/left/gridPlace';

describe('keepPlace / settle (Styles grid scroll when its sections change)', () => {
  const placed = (secs: [string, number, number][], y = 100) => ({ tops: new Map(secs.map(([id, t]) => [id, t])), ends: new Map(secs.map(([id, , e]) => [id, e])), y });
  const carousel = placed([['swap:overlay', 0, 2000], ['swap:text', 2000, 2600]]);
  // Sticker: two style sections above the swap cards, and the section chips above the grid (it starts 40 px lower)
  const sticker = placed([['Animations', 0, 500], ['Drawings', 500, 1400], ['swap:overlay', 1400, 3400], ['swap:text', 3400, 4000]], 140);

  it('a swap into an effect with styles keeps the swap cards under the pointer, and back', () => {
    expect(keepPlace(carousel, sticker, 300, 700, 'swap:overlay')).toEqual({ top: 300 + 1400 + 40, clicked: true });
    expect(keepPlace(sticker, carousel, 1740, 700, 'swap:overlay')).toEqual({ top: 300, clicked: true });
  });

  it('when what was above the clicked cards on screen is gone, the grid starts lower instead of moving them', () => {
    // Sticker scrolled so its last styles show above the swap cards; Orbit has no styles
    const k = keepPlace(sticker, carousel, 1100, 700, 'swap:overlay')!;
    expect(k.top).toBe(1100 - 1400 - 40);
    expect(settle(k.top, 0, k.clicked)).toEqual({ scroll: 0, lead: 340 });
    // the next swap that brings styles back scrolls instead, and the lead goes
    expect(settle(1600, 340, true)).toEqual({ scroll: 1260, lead: 0 });
    expect(settle(200, 340, true)).toEqual({ scroll: 0, lead: 140 });
    // not after a click (an undo): just the top
    expect(settle(-50, 0, false)).toEqual({ scroll: 0, lead: 0 });
  });

  it('without a click it keeps the section at the top of the view; nothing to keep -> null', () => {
    const before = placed([['Looks', 0, 400], ['swap:overlay', 400, 2400]]);
    const after = placed([['Looks', 0, 800], ['swap:overlay', 800, 2800]]);
    expect(keepPlace(before, after, 600, 700, null)).toEqual({ top: 1000, clicked: false });
    expect(keepPlace(before, after, 100, 700, null)).toBeNull();
    expect(keepPlace(before, placed([['Other', 0, 900]]), 100, 700, null)).toBeNull();
    // a section clicked long ago and scrolled away is not the anchor
    expect(keepPlace(before, after, 100, 200, 'swap:overlay')).toBeNull();
  });
});

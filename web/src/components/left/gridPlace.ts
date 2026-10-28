// Where a thumbnail grid scrolls to when its sections change under the user (a swapped clip gets other style
// sections, an undo, a resize): the section being worked in stays where it was on screen.

export interface Placed {
  /** section id -> top / bottom in the grid (px) */
  tops: Map<string, number>;
  ends: Map<string, number>;
  /** the scroller's top on screen (a bar of section chips appearing above it moves it) */
  y: number;
}

/**
 * The scroll offset that keeps the anchor section on screen where it was (may be negative: what was above it on
 * screen is gone), or null to leave the scroll alone. The anchor is the section of the card clicked last when it
 * was on screen (`clicked: true` in the result), else the section at the top of the view.
 */
export function keepPlace(prev: Placed, next: Placed, scrollTop: number, viewH: number, clicked: string | null): { top: number; clicked: boolean } | null {
  const shown = (id: string) => (prev.tops.get(id) ?? Infinity) < scrollTop + viewH && (prev.ends.get(id) ?? -Infinity) > scrollTop;
  const byClick = !!clicked && shown(clicked);
  const id = byClick ? clicked : [...prev.tops.keys()].find((k) => prev.tops.get(k)! <= scrollTop && (prev.ends.get(k) ?? -Infinity) > scrollTop);
  const was = id ? prev.tops.get(id) : undefined;
  const now = id ? next.tops.get(id) : undefined;
  if (was === undefined || now === undefined) return null;
  const d = now - was + next.y - prev.y;
  return Math.abs(d) > 0.5 ? { top: scrollTop + d, clicked: byClick } : null;
}

/**
 * Scroll offset and blank lead space above the first section for a wanted offset. A card the user just clicked
 * stays under the pointer even when everything above it went (Sticker -> Orbit: the Sticker styles above the swap
 * cards are gone): the grid starts lower by the missing height. The lead goes again as soon as a scroll can stand in.
 */
export function settle(top: number, lead: number, keepClicked: boolean): { scroll: number; lead: number } {
  if (top < 0) return keepClicked ? { scroll: 0, lead: lead - top } : { scroll: 0, lead };
  const cut = Math.min(lead, top);
  return { scroll: top - cut, lead: lead - cut };
}

// Responsive layout maths: panel sizes are clamped to the viewport so columns never overlap and the player
// and timeline always keep usable space.
import { useEffect, useState } from 'react';

export const BREAKPOINT_COMPACT = 1180; // below: two columns, the inspector becomes a tab of the side panel
export const MIN_W = 960; // below: the page scrolls horizontally instead of squeezing panels together
export const MIN_H = 560;
export const TOPBAR_H = 44;
export const SPLIT = 5; // resizer thickness
export const PLAYER_MIN_W = 360;
export const PLAYER_MIN_H = 240;
export const TIMELINE_MIN_H = 160;

export interface LayoutInput {
  width: number;
  height: number;
  leftW: number;
  rightW: number;
  timelineH: number;
  /** the inspector's own column (it opens between the player and the chat while a clip is selected) */
  inspW?: number;
  inspector?: boolean;
}

export interface LayoutResult {
  compact: boolean;
  leftW: number;
  rightW: number;
  timelineH: number;
  leftMax: number;
  rightMax: number;
  timelineMax: number;
  /** the inspector column (0 when it is closed or in the compact layout, where it is a tab of the side panel) */
  inspW: number;
  inspMax: number;
}

export const INSP_MIN_W = 240;

export function computeLayout({ width, height, leftW, rightW, timelineH, inspW = 300, inspector = false }: LayoutInput): LayoutResult {
  const W = Math.max(MIN_W, width);
  const H = Math.max(MIN_H, height);
  const compact = W < BREAKPOINT_COMPACT;
  const timelineMax = Math.max(TIMELINE_MIN_H, H - TOPBAR_H - SPLIT - PLAYER_MIN_H);
  const tl = Math.min(Math.max(timelineH, TIMELINE_MIN_H), timelineMax);
  if (compact) {
    const leftMax = Math.max(260, Math.min(420, W - SPLIT - PLAYER_MIN_W));
    return { compact, leftW: Math.min(Math.max(leftW, 260), leftMax), rightW: 0, timelineH: tl, leftMax, rightMax: 0, timelineMax, inspW: 0, inspMax: 0 };
  }
  // three columns (four while the inspector is open): shrink the side panels (proportionally, down to their
  // minimums) before the player
  const minL = 220;
  const minR = 260;
  const cols = [
    { v: Math.max(minL, leftW), min: minL },
    { v: Math.max(minR, rightW), min: minR },
    { v: inspector ? Math.max(INSP_MIN_W, inspW) : 0, min: inspector ? INSP_MIN_W : 0 },
  ];
  const avail = W - (inspector ? 3 : 2) * SPLIT - PLAYER_MIN_W;
  const sum = () => cols.reduce((a, c) => a + c.v, 0);
  if (sum() > avail) {
    const extra = sum() - avail;
    const flex = cols.reduce((a, c) => a + c.v - c.min, 0) || 1;
    for (const c of cols) c.v = Math.max(c.min, c.v - (extra * (c.v - c.min)) / flex);
  }
  // whole pixels, rounded down so the player never loses the one pixel the rounding would take
  const [l, r, i] = cols.map((c) => Math.floor(c.v)) as [number, number, number];
  const leftMax = Math.max(minL, Math.min(560, avail - r - i));
  const rightMax = Math.max(minR, Math.min(600, avail - l - i));
  const inspMax = inspector ? Math.max(INSP_MIN_W, Math.min(520, avail - l - r)) : 0;
  return { compact, leftW: l, rightW: r, timelineH: Math.round(tl), leftMax, rightMax, timelineMax, inspW: i, inspMax };
}

export function useViewportSize() {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  useEffect(() => {
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setSize({ width: window.innerWidth, height: window.innerHeight }));
    };
    window.addEventListener('resize', on);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', on);
    };
  }, []);
  return size;
}

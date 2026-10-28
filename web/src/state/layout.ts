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
}

export interface LayoutResult {
  compact: boolean;
  leftW: number;
  rightW: number;
  timelineH: number;
  leftMax: number;
  rightMax: number;
  timelineMax: number;
}

export function computeLayout({ width, height, leftW, rightW, timelineH }: LayoutInput): LayoutResult {
  const W = Math.max(MIN_W, width);
  const H = Math.max(MIN_H, height);
  const compact = W < BREAKPOINT_COMPACT;
  const timelineMax = Math.max(TIMELINE_MIN_H, H - TOPBAR_H - SPLIT - PLAYER_MIN_H);
  const tl = Math.min(Math.max(timelineH, TIMELINE_MIN_H), timelineMax);
  if (compact) {
    const leftMax = Math.max(260, Math.min(420, W - SPLIT - PLAYER_MIN_W));
    return { compact, leftW: Math.min(Math.max(leftW, 260), leftMax), rightW: 0, timelineH: tl, leftMax, rightMax: 0, timelineMax };
  }
  // three columns: shrink the side panels (proportionally, down to their minimums) before the player
  const minL = 220;
  const minR = 260;
  let l = Math.max(minL, leftW);
  let r = Math.max(minR, rightW);
  const avail = W - 2 * SPLIT - PLAYER_MIN_W;
  if (l + r > avail) {
    const extra = l + r - avail;
    const flexL = l - minL;
    const flexR = r - minR;
    const flex = flexL + flexR || 1;
    l = Math.max(minL, l - (extra * flexL) / flex);
    r = Math.max(minR, r - (extra * flexR) / flex);
  }
  const leftMax = Math.max(minL, Math.min(560, avail - r));
  const rightMax = Math.max(minR, Math.min(600, avail - l));
  return { compact, leftW: Math.round(l), rightW: Math.round(r), timelineH: Math.round(tl), leftMax, rightMax, timelineMax };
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

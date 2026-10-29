// Horizontal viewport of the timeline, shared by the canvases and the playhead without React renders.
export const HEADER_W = 200;
export const RULER_H = 30;
export const ROW_H = 26;
export const LANE_PAD = 4;
export const WAVE_H = 64;

export interface ViewportState {
  scrollLeft: number;
  scrollTop: number;
  width: number;
  height: number;
  pps: number;
}

export class Viewport {
  st: ViewportState = { scrollLeft: 0, scrollTop: 0, width: 800, height: 300, pps: 60 };
  private subs = new Set<(s: ViewportState) => void>();
  private raf = 0;

  set(p: Partial<ViewportState>) {
    let changed = false;
    for (const k of Object.keys(p) as (keyof ViewportState)[]) {
      if (p[k] !== undefined && p[k] !== this.st[k]) changed = true;
    }
    if (!changed) return;
    this.st = { ...this.st, ...p };
    if (!this.raf)
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        this.subs.forEach((f) => f(this.st));
      });
  }

  subscribe(fn: (s: ViewportState) => void) {
    this.subs.add(fn);
    fn(this.st);
    return () => void this.subs.delete(fn);
  }

  /** visible time range of the clip area */
  range(): [number, number] {
    const { scrollLeft, width, pps } = this.st;
    return [scrollLeft / pps, (scrollLeft + Math.max(0, width - HEADER_W)) / pps];
  }
}

/**
 * Vertical scroll that brings the video rows (V2... down to V1) into view: null when they already show, else the least
 * scroll that fits them (the ruler stays pinned on top); when they are taller than the view, the top row wins.
 */
export function revealRowsScroll(cur: number, viewH: number, top: number, bottom: number): number | null {
  if (top >= cur + RULER_H && bottom <= cur + viewH) return null;
  const next = Math.max(0, Math.min(bottom - viewH, top - RULER_H));
  return next === cur ? null : next;
}

/** Ruler tick spacing for a zoom level: major and minor steps in seconds. */
export function tickSteps(pps: number, fps = 30): { major: number; minor: number; frames: boolean } {
  const steps = [1 / fps, 2 / fps, 5 / fps, 10 / fps, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  const minPx = 70;
  const major = steps.find((s) => s * pps >= minPx) ?? 600;
  const idx = steps.indexOf(major);
  const minor = idx > 0 ? steps[Math.max(0, idx - (major >= 1 ? 2 : 1))] : major / 2;
  return { major, minor: Math.min(minor, major / 2), frames: major < 1 };
}

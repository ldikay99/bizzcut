// Time helpers. All plan times are seconds in edit time; the cut is CFR (30 fps by default).

export const DEFAULT_FPS = 30;

/** Round to 4 decimals (the precision the engine writes, e.g. 11.5667). */
export function r4(t: number): number {
  return Math.round(t * 10000) / 10000;
}

export function toFrame(t: number, fps = DEFAULT_FPS): number {
  return Math.round(t * fps);
}

/** Snap a time onto the frame grid. */
export function quantize(t: number, fps = DEFAULT_FPS): number {
  return r4(Math.round(t * fps) / fps);
}

/** The frame shown at time t (frames are [f/fps, (f+1)/fps)); tolerant to 4-decimal rounding (36.2333 = f 1087). */
export function frameAt(t: number, fps = DEFAULT_FPS): number {
  return Math.floor(t * fps + 0.002);
}

/** Seek target for a frame: a quarter frame in, so every browser lands inside the frame. */
export function seekTimeForFrame(frame: number, fps = DEFAULT_FPS): number {
  return (frame + 0.25) / fps;
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

/** mm:ss.ff (ff = frame within the second). Hours roll into minutes (e.g. 75:02.10). */
export function formatTime(t: number, fps = DEFAULT_FPS): string {
  if (!Number.isFinite(t)) return '--:--.--';
  const neg = t < 0;
  const f = frameAt(Math.abs(t), fps);
  const fr = f % Math.round(fps);
  const secs = Math.floor(f / Math.round(fps));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${neg ? '-' : ''}${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(fr).padStart(2, '0')}`;
}

/** Short label for rulers: 0:05, 1:30, 12:00 */
export function formatRuler(t: number, withFrames = false, fps = DEFAULT_FPS): string {
  const total = Math.max(0, t);
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  const base = `${m}:${String(s).padStart(2, '0')}`;
  if (!withFrames) return base;
  const fr = frameAt(total, fps) % Math.round(fps);
  return fr ? `${base}.${String(fr).padStart(2, '0')}` : base;
}

/**
 * Parse "mm:ss.ff", "ss.ff" (frames), "h:mm:ss.ff", or plain seconds "12.5s"/"12.5".
 * A value with ':' uses frames after the dot; a bare number is seconds.
 */
export function parseTime(text: string, fps = DEFAULT_FPS): number | null {
  const s = text.trim().replace(',', '.');
  if (!s) return null;
  if (/^-?\d+(\.\d+)?s?$/.test(s)) return Number(s.replace(/s$/, ''));
  const m = /^(?:(\d+):)?(\d+):(\d{1,2})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const h = m[1] ? Number(m[1]) : 0;
  const min = Number(m[2]);
  const sec = Number(m[3]);
  const fr = m[4] ? Number(m[4]) : 0;
  if (sec >= 60 || fr >= fps) return null;
  return r4(h * 3600 + min * 60 + sec + fr / fps);
}

/** Lower bound: first index i with arr[i] >= x (arr sorted ascending). */
export function lowerBound(arr: ArrayLike<number>, x: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

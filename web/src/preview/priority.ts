// The player's frame comes first: while the live preview is still waiting for what its frame needs (the project just
// opened, a seek onto a B-roll), the library's live style thumbnails (thumbs.ts) hold their drawing, so the main
// thread and the GPU go to the program monitor. A hold always ends on its own: MAX_HOLD_MS after it began at most,
// and after one that ran that long the thumbnails draw for at least COOLDOWN_MS before another one (a frame that never
// completes does not freeze them).
export const MAX_HOLD_MS = 4000;
export const COOLDOWN_MS = 2000;
let until = 0;
let since = 0;
/** the last hold reached MAX_HOLD_MS: no new one before this time (unless a complete frame released it) */
let calmUntil = 0;

/** the player needs the main thread for `ms` more (extends the running hold, never past MAX_HOLD_MS from its start) */
export function holdThumbs(ms: number, now = performance.now()): void {
  if (until <= now) {
    if (until && until - since >= MAX_HOLD_MS) {
      calmUntil = until + COOLDOWN_MS;
      until = 0;
    }
    if (now < calmUntil) return;
    since = now;
  }
  until = Math.min(since + MAX_HOLD_MS, Math.max(until, now + ms));
}

/** the player drew a complete frame: the thumbnails go on */
export function releaseThumbs(): void {
  until = 0;
  calmUntil = 0;
}

/** ms the thumbnails should still wait (0: draw) */
export function thumbsHeld(now = performance.now()): number {
  return Math.max(0, until - now);
}

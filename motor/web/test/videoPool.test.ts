import { describe, expect, it } from 'vitest';
import type { Slot } from '../src/preview/media';
import { VideoPool, engineFrameTime } from '../src/preview/media';

/** a <video> stand-in: seeks take `cost` seconds of the test clock, playing advances at playbackRate */
class FakeVideo {
  duration = 85.4;
  readyState = 4;
  seeking = false;
  paused = true;
  playbackRate = 1;
  seeks: number[] = [];
  private t = 0;
  private seekLeft = 0;
  constructor(private pool: VideoPool, public slot: () => Slot, public cost = 0.4) {}
  get currentTime() {
    return this.t;
  }
  set currentTime(v: number) {
    this.t = v;
    this.seeking = true;
    this.seekLeft = this.cost;
    this.seeks.push(v);
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  /** the test clock moves dt seconds */
  tick(dt: number) {
    if (this.seeking) {
      this.seekLeft -= dt;
      if (this.seekLeft <= 0) {
        this.seeking = false;
        this.pool.seeked(this.slot());
      }
      return;
    }
    if (!this.paused) this.t += dt * this.playbackRate;
  }
}

/** performance.now() follows the test clock */
let clock = 0;
const realNow = performance.now.bind(performance);
function useClock() {
  clock = 1000;
  (performance as { now: () => number }).now = () => clock;
  return () => ((performance as { now: () => number }).now = realNow);
}

function setup(cost = 0.4) {
  const pool = new VideoPool(8, () => {}, () => {});
  let slot!: Slot;
  const v = new FakeVideo(pool, () => slot, cost);
  slot = VideoPool.slot('cutaway:b1', 'x.mp4', v as unknown as HTMLVideoElement);
  return { pool, v, slot };
}

const FPS = 30;
const step = 1 / FPS;

describe('helper videos (VideoPool): no seek storms', () => {
  it('scrubbing paused: one seek at a time, the latest target wins, a frame lands along the way', () => {
    const undo = useClock();
    try {
      const { pool, v, slot } = setup(0.2);
      const landed = new Set<number>();
      // the playhead moves a frame every 33 ms (dragging), the element needs 200 ms per seek
      for (let i = 0; i < 60; i++) {
        const t = 9 + i * step * 1.6;
        // the compositor shows the frame that landed, then syncs
        if (!v.seeking && v.seeks.length) landed.add(v.currentTime);
        pool.sync(slot, t, false, 1, FPS);
        clock += 33;
        v.tick(0.033);
      }
      // ~2 s of drag at 200 ms a seek: about 10 seeks, never one per redraw (60), each after the previous one ended
      expect(v.seeks.length).toBeLessThanOrEqual(12);
      expect(v.seeks.length).toBeGreaterThanOrEqual(5);
      // frames landed while dragging (before, every redraw restarted the seek: none until the drag stopped)
      expect(landed.size).toBeGreaterThanOrEqual(3);
      // stop: it lands exactly on the last frame asked for
      const last = 9 + 59 * step * 1.6;
      for (let i = 0; i < 20 && !pool.sync(slot, last, false, 1, FPS); i++) {
        clock += 33;
        v.tick(0.033);
      }
      expect(pool.sync(slot, last, false, 1, FPS)).toBe(true);
      expect(v.currentTime).toBeCloseTo(engineFrameTime(last, FPS), 6);
    } finally {
      undo();
    }
  });

  it('a paused frame already there needs no seek; asking again for it issues none', () => {
    const undo = useClock();
    try {
      const { pool, v, slot } = setup(0.1);
      pool.sync(slot, 9.0, false, 1, FPS);
      for (let i = 0; i < 10; i++) {
        clock += 33;
        v.tick(0.033);
      }
      expect(pool.sync(slot, 9.0, false, 1, FPS)).toBe(true);
      const n = v.seeks.length;
      for (let i = 0; i < 30; i++) pool.sync(slot, 9.0, false, 1, FPS);
      expect(v.seeks.length).toBe(n);
    } finally {
      undo();
    }
  });

  it('playing a 1.6x B-roll: the element runs at 1.6x and stays in sync without seeking', () => {
    const undo2 = useClock();
    try {
      const { pool, v, slot } = setup(0.15);
      // warmed up ahead of the clip (what warm() does): paused on its first frame
      pool.sync(slot, 9.0, false, 1, FPS);
      for (let i = 0; i < 10; i++) {
        clock += 33;
        v.tick(0.033);
      }
      const before = v.seeks.length;
      let ok = 0;
      let maxDrift = 0;
      // 2.4 s of the clip at 1.6x, a draw per frame
      for (let i = 0; i < 72; i++) {
        const t = 9.0 + i * step * 1.6;
        if (pool.sync(slot, t, true, 1.6, FPS)) ok++;
        if (i > 3) maxDrift = Math.max(maxDrift, Math.abs(v.currentTime - t));
        clock += 1000 * step;
        v.tick(step);
      }
      expect(v.seeks.length - before).toBe(0);
      expect(v.playbackRate).toBeGreaterThan(1.4);
      expect(maxDrift).toBeLessThan(0.1);
      expect(ok).toBeGreaterThan(65);
    } finally {
      undo2();
    }
  });

  it('playing far off on a slow link: one jump, landing ahead by the seek time, never a jump during a seek', () => {
    const undo = useClock();
    try {
      // a seek takes 1.2 s (big file over a slow link); the element starts at 0, the clip wants 9.0 + 1.6 * lt
      const { pool, v, slot } = setup(1.2);
      slot.seekCost = 1.2;
      let seekingSyncs = 0;
      let seeksDuring = 0;
      let firstOk = -1;
      for (let i = 0; i < 150; i++) {
        const t = 9.0 + i * step * 1.6;
        const wasSeeking = v.seeking;
        const n = v.seeks.length;
        const ok = pool.sync(slot, t, true, 1.6, FPS);
        if (wasSeeking) {
          seekingSyncs++;
          if (v.seeks.length > n) seeksDuring++;
        }
        if (ok && firstOk < 0) firstOk = i;
        clock += 1000 * step;
        v.tick(step);
      }
      expect(seeksDuring).toBe(0);
      expect(seekingSyncs).toBeGreaterThan(20);
      // the old logic re-seeked every 0.3 s of drift (every ~6 frames at 1.6x) and never caught up; now 1-3 jumps
      expect(v.seeks.length).toBeLessThanOrEqual(3);
      expect(firstOk).toBeGreaterThanOrEqual(0);
      // in sync within ~1.5 seek times of the start
      expect(firstOk * step).toBeLessThan(2.5);
    } finally {
      undo();
    }
  });

  it('the player stalls (its video buffers): the B-roll waits for the playhead instead of seeking back', () => {
    const undo = useClock();
    try {
      const { pool, v, slot } = setup(0.3);
      pool.sync(slot, 9.0, false, 1, FPS);
      for (let i = 0; i < 20; i++) {
        clock += 33;
        v.tick(0.033);
      }
      const before = v.seeks.length;
      let t = 9.0;
      let maxDrift = 0;
      for (let i = 0; i < 120; i++) {
        // frames 30-60: the playhead stands still (the base video waits for data)
        if (i < 30 || i >= 60) t += step * 1.6;
        pool.sync(slot, t, true, 1.6, FPS);
        if (i > 75) maxDrift = Math.max(maxDrift, Math.abs(v.currentTime - t));
        clock += 1000 * step;
        v.tick(step);
      }
      expect(v.seeks.length - before).toBe(0);
      // back in sync once the playhead moves again
      expect(maxDrift).toBeLessThan(0.12);
    } finally {
      undo();
    }
  });

  it('a seek back while playing goes there at once (it does not wait for the playhead)', () => {
    const undo = useClock();
    try {
      const { pool, v, slot } = setup(0.1);
      pool.sync(slot, 12.0, false, 1, FPS);
      for (let i = 0; i < 10; i++) {
        clock += 33;
        v.tick(0.033);
      }
      for (let i = 0; i < 10; i++) {
        pool.sync(slot, 12.0 + i * step, true, 1, FPS);
        clock += 1000 * step;
        v.tick(step);
      }
      const n = v.seeks.length;
      pool.sync(slot, 11.0, true, 1, FPS);
      expect(v.seeks.length).toBe(n + 1);
      expect(v.paused).toBe(false);
    } finally {
      undo();
    }
  });

  it('metadata arriving late: the element goes straight to the frame asked for meanwhile', () => {
    const undo = useClock();
    try {
      const { pool, v, slot } = setup(0.1);
      v.readyState = 0;
      expect(pool.sync(slot, 24.0, false, 1, FPS)).toBe(false);
      expect(v.seeks.length).toBe(0);
      v.readyState = 4;
      pool.started(slot);
      expect(v.seeks).toEqual([engineFrameTime(24.0, FPS)]);
    } finally {
      undo();
    }
  });

  it('engine frame time: Python rounding (halves to even), a quarter frame in', () => {
    expect(engineFrameTime(1.0, 30)).toBeCloseTo(30.25 / 30, 9);
    expect(engineFrameTime(0.5 / 30, 30)).toBeCloseTo(0.25 / 30, 9);
    expect(engineFrameTime(1.5 / 30, 30)).toBeCloseTo(2.25 / 30, 9);
  });
});

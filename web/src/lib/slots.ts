// A small limiter for bulk downloads (fonts, ...): at most `size` run at once, the ones something on screen waits for
// ("now") before background ones ("later"), and a background one can be promoted when something starts waiting for
// it. Why: on HTTP/1.1 (a remote server through an SSH tunnel, a plain-HTTP LAN) the browser opens 6 connections per
// host; a burst of large files takes all of them and the project's own small requests (its brand, sound, clips) queue
// behind megabytes for as long as the link needs to carry them.

export type SlotLane = 'now' | 'later';

interface Waiter {
  key: string;
  go: () => void;
}

export class Slots {
  private active = 0;
  private now: Waiter[] = [];
  private later: Waiter[] = [];

  constructor(readonly size: number) {}

  /** running / queued (for tests and stats) */
  get counts() {
    return { active: this.active, now: this.now.length, later: this.later.length };
  }

  /** run `fn` when a slot is free; the slot is held until its promise settles (read the whole body inside it) */
  async run<T>(key: string, lane: SlotLane, fn: () => Promise<T>): Promise<T> {
    await this.acquire(key, lane);
    try {
      return await fn();
    } finally {
      this.release();
    }
  }

  /** something needs `key` now: a queued background request for it moves to the front lane */
  promote(key: string): void {
    const i = this.later.findIndex((w) => w.key === key);
    if (i >= 0) this.now.push(...this.later.splice(i, 1));
  }

  private acquire(key: string, lane: SlotLane): Promise<void> {
    if (this.active < this.size) {
      this.active++;
      return Promise.resolve();
    }
    return new Promise((go) => (lane === 'now' ? this.now : this.later).push({ key, go }));
  }

  private release() {
    // the slot passes straight to the next waiter (the count stays), or frees up
    const next = this.now.shift() ?? this.later.shift();
    if (next) next.go();
    else this.active--;
  }
}

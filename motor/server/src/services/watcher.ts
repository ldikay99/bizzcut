import { realpathSync } from 'node:fs';
import path from 'node:path';
import { watch, type FSWatcher } from 'chokidar';
import { normPath } from '../util/ids.js';
import type { ProjectRef } from '../types.js';
import { WATCHED } from './projects.js';
import type { Studio } from './studio.js';

const DEBOUNCE_MS = 120;
const NAMES = new Set(WATCHED.map((n) => n.toLowerCase()));

/**
 * Watches plan.json, edl.json, words_out.json and cut.timeline.json of every known project. External edits
 * (the AI editing files from a terminal) are pushed to every open editor; the server's own writes are recognised
 * by content and ignored.
 */
export class ProjectWatcher {
  private watchers = new Map<string, { w: FSWatcher; ready: Promise<void> }>();
  private timers = new Map<string, NodeJS.Timeout>();
  private interval: NodeJS.Timeout | null = null;
  private off: (() => void) | null = null;
  private offRemoval: (() => void) | null = null;

  constructor(private studio: Studio) {}

  start(): void {
    this.sync();
    // a project moving to the trash: let go of its folder first (Windows cannot move a watched folder)
    this.offRemoval = this.studio.onProjectRemoval((dir) => this.remove(dir));
    this.off = this.studio.bus.on((e) => {
      if (e.type === 'project' && e.changed === 'created') this.sync();
    });
    this.interval = setInterval(() => {
      void this.studio.projects.scan().then(() => this.sync()).catch(() => undefined);
    }, 30_000);
    this.interval.unref();
  }

  /** Start watching projects discovered since the last call. */
  sync(): void {
    for (const ref of this.studio.projects.knownRefs()) this.add(ref);
  }

  add(ref: ProjectRef): void {
    const key = normPath(ref.dir);
    if (this.watchers.has(key)) return;
    // watch the long, real path: libuv on Windows aborts on 8.3 short names (C:\Users\JONATH~1\...)
    let dir: string;
    try {
      dir = realpathSync.native(ref.dir);
    } catch {
      return; // folder not created yet; picked up on the next sync
    }
    const poll = this.studio.cfg.watchPoll ?? 0;
    const w = watch(dir, {
      depth: 0,
      ignoreInitial: true,
      ...(poll ? { usePolling: true, interval: poll, binaryInterval: poll } : {}),
      ignored: (p: string) => {
        const rel = path.relative(dir, p);
        return rel !== '' && !NAMES.has(rel.toLowerCase());
      },
    });
    const onFile = (changed: string) => {
      const file = path.join(ref.dir, path.basename(changed));
      const k = normPath(file);
      clearTimeout(this.timers.get(k));
      this.timers.set(
        k,
        setTimeout(() => {
          this.timers.delete(k);
          void this.studio.projects.externalChange(ref, file).catch(() => undefined);
        }, DEBOUNCE_MS),
      );
    };
    w.on('add', onFile).on('change', onFile).on('error', () => undefined);
    this.watchers.set(key, { w, ready: new Promise<void>((r) => w.once('ready', () => r())) });
  }

  async remove(dir: string): Promise<void> {
    const key = normPath(dir);
    const x = this.watchers.get(key);
    if (!x) return;
    this.watchers.delete(key);
    await x.w.close().catch(() => undefined);
  }

  async ready(): Promise<void> {
    await Promise.all([...this.watchers.values()].map((x) => x.ready));
  }

  async close(): Promise<void> {
    this.off?.();
    this.offRemoval?.();
    if (this.interval) clearInterval(this.interval);
    this.timers.forEach((t) => clearTimeout(t));
    await Promise.all([...this.watchers.values()].map((x) => x.w.close()));
    this.watchers.clear();
  }
}

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Engine, EngineEvent } from '../engine/engine.js';
import { EngineCanceled, EngineCommandMissing } from '../engine/engine.js';
import { HttpError } from '../types.js';
import { readJson, writeJsonAtomic } from '../util/fsx.js';
import type { EventBus } from './events.js';
import type { JobQueue } from './jobs.js';

/**
 * Looping effect previews (`python -m studio thumbs`) for the editor's Effects library and Styles panel: the effects
 * and presets the browser preview can't draw. Generated in the background, below normal priority, only while no
 * user job (render, cut, analysis, preview, still, export) is queued or running: the moment one starts the
 * generator is stopped, and it resumes (the engine keeps every finished loop) after the queue has been idle a while.
 */

export interface FxThumbEntry {
  url: string;
}

export interface FxThumbIndex {
  /** the cache has an index (some loops exist) */
  ready: boolean;
  /** the generator is rendering right now */
  running: boolean;
  /** loops still to make (wanted keys without a loop and not failed) */
  pending: number;
  progress: { done: number; total: number } | null;
  w: number | null;
  h: number | null;
  fps: number | null;
  sample: string | null;
  entries: Record<string, FxThumbEntry>;
  /** keys the engine could not render (the editor shows its plain card) */
  failed: string[];
  error: string | null;
}

interface EngineIndex {
  w?: number;
  h?: number;
  fps?: number;
  sample?: string;
  entries?: Record<string, { file: string; hash: string; bytes?: number }>;
  failed?: Record<string, { hash: string; error: string }>;
}

export interface FxThumbDeps {
  engine: Engine;
  jobs: JobQueue;
  bus: EventBus;
  /** effect names of the catalog (every effect gets a loop) */
  effects: () => Promise<string[]>;
  /** what the loops are made from: "synthetic" (the scene the engine draws, bundled with the app) */
  sampleVideo: (projectHint: string | null) => Promise<string | null>;
}

const KEY_RE = /^[a-z0-9][a-z0-9-]*(__[a-z0-9][a-z0-9-]*)?$/i;
const FILE_RE = /^[A-Za-z0-9_-]+\.mp4$/;
const MAX_WANT = 2000;

export class FxThumbs {
  /** wait this long after start-up, and after the last user job, before generating */
  idleMs = 6000;
  private want: string[] = [];
  private loaded = false;
  private enabled = false;
  private timer: NodeJS.Timeout | null = null;
  private ctl: AbortController | null = null;
  private running = false;
  /** there is work the last run did not finish (new wants, or it was paused for a user job) */
  private needed = true;
  private progress: { done: number; total: number } | null = null;
  private error: string | null = null;
  private missing = false;
  private offBus: (() => void) | null = null;
  private runDone: Promise<void> | null = null;

  constructor(
    readonly dir: string,
    private deps: FxThumbDeps,
  ) {}

  private get wantFile() {
    return path.join(this.dir, 'want.json');
  }

  private async load() {
    if (this.loaded) return;
    this.loaded = true;
    const w = await readJson<string[]>(this.wantFile).catch(() => undefined);
    if (Array.isArray(w)) this.want = w.filter((k) => typeof k === 'string' && KEY_RE.test(k)).slice(0, MAX_WANT);
  }

  /** start the background generator (server start-up) */
  start(): void {
    if (this.enabled) return;
    this.enabled = true;
    this.offBus = this.deps.bus.on((e) => {
      if (e.type !== 'job') return;
      if (this.busy()) {
        // a user job: get out of its way at once (finished loops are kept; this one is redone later)
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
        if (this.running && this.ctl && !this.ctl.signal.aborted) {
          this.needed = true;
          this.ctl.abort();
        }
      } else if (this.needed) this.schedule();
    });
    this.schedule();
  }

  async stop(): Promise<void> {
    this.enabled = false;
    this.offBus?.();
    this.offBus = null;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.ctl?.abort();
    await this.runDone?.catch(() => undefined);
  }

  /** any user job queued or running */
  private busy(): boolean {
    return this.deps.jobs.list({ active: true }).length > 0;
  }

  private schedule(ms = this.idleMs): void {
    if (!this.enabled || this.running || this.missing) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.enabled || this.running) return;
      if (this.busy()) return; // the job events reschedule when the queue is idle again
      this.runDone = this.run();
    }, ms);
    this.timer.unref?.();
  }

  private async run(): Promise<void> {
    this.running = true;
    this.needed = false;
    this.error = null;
    const ctl = (this.ctl = new AbortController());
    try {
      await this.load();
      const effects = await this.deps.effects().catch(() => [] as string[]);
      const keys = [...new Set([...this.want, ...effects])];
      if (!keys.length) return;
      await fs.mkdir(this.dir, { recursive: true });
      const keysFile = path.join(this.dir, 'keys.json');
      await writeJsonAtomic(keysFile, keys);
      const sample = (await this.deps.sampleVideo(null).catch(() => null)) ?? 'synthetic';
      // loops made from someone's footage (servers before the bundled sample): gone for good, made again from it
      const pinned = await readJson<{ kind?: string }>(path.join(this.dir, 'sample', 'sample.json')).catch(() => undefined);
      if (pinned?.kind === 'video' && sample === 'synthetic') {
        for (const n of await fs.readdir(this.dir).catch(() => [] as string[])) if (n !== 'keys.json' && n !== 'want.json') await fs.rm(path.join(this.dir, n), { recursive: true, force: true });
      }
      this.progress = { done: 0, total: 0 };
      const r = await this.deps.engine.run('thumbs', ['--out', this.dir, '--keys', `@${keysFile}`, '--sample', sample], {
        signal: ctl.signal,
        onEvent: (e: EngineEvent) => {
          if (e.event === 'progress' && e.stage === 'thumbs') this.progress = { done: Number(e.done) || 0, total: Number(e.total) || 0 };
        },
      });
      if (!r.ok) this.error = r.error ?? 'thumbnail generation failed';
    } catch (err) {
      if (err instanceof EngineCommandMissing) this.missing = true;
      else if (!(err instanceof EngineCanceled)) this.error = err instanceof Error ? err.message : String(err);
    } finally {
      this.running = false;
      this.ctl = null;
      this.progress = null;
      if (this.needed && !this.busy()) this.schedule();
    }
  }

  /** keys the editor can't draw live (effects and presets): rendered first, remembered across restarts */
  async addWant(keys: unknown, project?: unknown): Promise<FxThumbIndex> {
    await this.load();
    // `project` is accepted and ignored: the loops never come from a project (bundled sample)
    void project;
    const list = Array.isArray(keys) ? keys.filter((k): k is string => typeof k === 'string' && KEY_RE.test(k)) : [];
    const before = new Set(this.want);
    const added = list.filter((k) => !before.has(k));
    if (added.length) {
      // newest wants first: what the editor shows now is rendered before older wishes
      this.want = [...new Set([...list, ...this.want])].slice(0, MAX_WANT);
      await writeJsonAtomic(this.wantFile, this.want).catch(() => undefined);
    }
    const idx = await this.index();
    if (list.some((k) => !idx.entries[k] && !idx.failed.includes(k))) {
      this.needed = true;
      if (!this.running && !this.busy()) this.schedule(added.length ? 1500 : this.idleMs);
    }
    return idx;
  }

  /** the current loop folder (v<n>-<settings hash>): the newest one with an index */
  private async current(): Promise<{ sub: string; idx: EngineIndex } | null> {
    let names: string[];
    try {
      names = await fs.readdir(this.dir);
    } catch {
      return null;
    }
    let best: { sub: string; idx: EngineIndex; m: number } | null = null;
    for (const n of names) {
      if (!/^v\d+-[0-9a-f]+$/.test(n)) continue;
      const f = path.join(this.dir, n, 'index.json');
      const st = await fs.stat(f).catch(() => null);
      if (!st || (best && best.m >= st.mtimeMs)) continue;
      const idx = await readJson<EngineIndex>(f).catch(() => undefined);
      if (idx) best = { sub: n, idx, m: st.mtimeMs };
    }
    return best;
  }

  async index(): Promise<FxThumbIndex> {
    await this.load();
    const cur = await this.current();
    const entries: Record<string, FxThumbEntry> = {};
    const failed: string[] = [];
    if (cur) {
      for (const [k, e] of Object.entries(cur.idx.entries ?? {})) {
        if (e && typeof e.file === 'string' && FILE_RE.test(e.file)) entries[k] = { url: `/api/fx-thumbs/file/${cur.sub}/${e.file}?v=${encodeURIComponent(e.hash)}` };
      }
      for (const k of Object.keys(cur.idx.failed ?? {})) if (!entries[k]) failed.push(k);
    }
    const effects = this.missing ? [] : await this.deps.effects().catch(() => [] as string[]);
    const pending = new Set([...this.want, ...effects].filter((k) => !entries[k] && !failed.includes(k))).size;
    return {
      ready: !!cur,
      running: this.running,
      pending: this.missing ? 0 : pending,
      progress: this.progress,
      w: cur?.idx.w ?? null,
      h: cur?.idx.h ?? null,
      fps: cur?.idx.fps ?? null,
      sample: cur?.idx.sample ? 'bundled' : null,
      entries,
      failed,
      error: this.missing ? 'this engine has no thumbs command' : this.error,
    };
  }

  /** absolute path of a loop file (sub folder + file name, both validated) */
  file(sub: string, name: string): string {
    if (!/^v\d+-[0-9a-f]+$/.test(sub) || !FILE_RE.test(name)) throw new HttpError(400, 'bad thumbnail name');
    return path.join(this.dir, sub, name);
  }
}

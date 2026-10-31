import { AsyncLocalStorage } from 'node:async_hooks';
import { newJobId } from '../util/ids.js';
import type { JobInfo, JobKind, JobProgress } from '../types.js';
import { HttpError } from '../types.js';
import type { EngineEvent } from '../engine/engine.js';
import { EngineCanceled } from '../engine/engine.js';
import type { EventBus } from './events.js';
import { withVersion } from './versionScope.js';
import { currentActor, runAs } from './principal.js';
import { DEFAULT_OWNER, inScope, projectOwner, type Actor } from './scope.js';

/** set while a job runs: the jobs it queues (the scan after an import, the cut after a scan) are part of it */
const inJob = new AsyncLocalStorage<boolean>();

export interface JobContext {
  signal: AbortSignal;
  job: Readonly<JobInfo>;
  progress(p: JobProgress): void;
  log(msg: string): void;
  /** feed an engine JSON-lines event into the job's progress/log */
  engineEvent(e: EngineEvent): void;
}

export interface JobSpec {
  kind: JobKind;
  project: string | null;
  /** extra identity for coalescing (e.g. the still time) */
  key?: string;
  /** a newer job of the same project and group cancels this one (the editor's player only wants its latest frame) */
  supersede?: string;
  /** the version the job works on (renders, previews, stills, exports): it runs in that version's scope */
  version?: string;
  run: (ctx: JobContext) => Promise<unknown>;
}

/** Concurrency per kind. Renders and exports share one sequential lane: each already uses every core. */
export const LANES: Record<JobKind, { lane: string; concurrency: number }> = {
  analyze: { lane: 'analyze', concurrency: 1 },
  // reading (playable copy, silences, shots, motion) and the words of a project that is already editable: neither a
  // writer nor a reader of the cut, so edits and re-cuts of that project go on while they run
  scan: { lane: 'scan', concurrency: 1 },
  transcribe: { lane: 'transcribe', concurrency: 1 },
  cut: { lane: 'cut', concurrency: 1 },
  preview: { lane: 'preview', concurrency: 1 },
  render: { lane: 'render', concurrency: 1 },
  export: { lane: 'render', concurrency: 1 },
  still: { lane: 'still', concurrency: 2 },
  catalog: { lane: 'catalog', concurrency: 1 },
  // reading a reference (studio/reference.py): its own lane, never in front of cuts or exports
  reference: { lane: 'reference', concurrency: 1 },
  // listening to the edit or a file of the project (studio/listen.py): its own lane, model-free, seconds
  listen: { lane: 'listen', concurrency: 1 },
};

/** Jobs that write the cut (cut.mp4 / analysis) and jobs that read it must not overlap on one project. */
const WRITERS = new Set<JobKind>(['analyze', 'cut']);
const READERS = new Set<JobKind>(['preview', 'render', 'still', 'export', 'listen']);

interface Entry {
  info: JobInfo;
  spec: JobSpec;
  ctl: AbortController;
  waiters: Array<(j: JobInfo) => void>;
  /** who queued it: the job runs as that actor (null: the server's own work) */
  actor: Actor | null;
  lastBroadcast: number;
  timer: NodeJS.Timeout | null;
  seq: number;
  cancelRequested: boolean;
}

const KEEP_FINISHED = 300;
const LOG_LINES = 200;
const BROADCAST_MS = 150;

export const isFinished = (j: JobInfo) => j.state === 'done' || j.state === 'error' || j.state === 'cancelled';

/** May the current caller see this job? Jobs of projects in its scope; jobs of no project: its tenant's, if admin. */
export function jobVisible(j: Pick<JobInfo, 'project' | 'owner'>, actor: Actor | null = currentActor()): boolean {
  if (!actor) return true;
  if (j.project) return inScope(actor, j.project);
  return actor.admin && (j.owner ?? DEFAULT_OWNER) === actor.owner;
}

export class JobQueue {
  private jobs = new Map<string, Entry>();
  private order: string[] = [];
  private seq = 0;
  /** most jobs a tenant may have queued or running at once (services/quotas.ts); null = no limit */
  jobLimit: (owner: string) => number | null = () => null;

  constructor(private bus: EventBus) {}

  /** A job the current caller may see (another tenant's job is simply not found). */
  get(id: string): JobInfo | undefined {
    const e = this.jobs.get(id);
    return e && jobVisible(e.info) ? { ...e.info, log: [...e.info.log] } : undefined;
  }

  /** Jobs the current caller may see. */
  list(filter: { project?: string; active?: boolean } = {}): JobInfo[] {
    return this.order
      .map((id) => this.jobs.get(id)!.info)
      .filter((j) => (!filter.project || j.project === filter.project) && (!filter.active || !isFinished(j)) && jobVisible(j))
      .map((j) => publicJob(j));
  }

  /** Jobs a tenant has queued or running (cancelled ones on their way out do not count). */
  activeOf(owner: string): number {
    let n = 0;
    for (const e of this.jobs.values()) if (!isFinished(e.info) && !e.cancelRequested && e.info.kind !== 'catalog' && (e.info.owner ?? DEFAULT_OWNER) === owner) n++;
    return n;
  }

  /**
   * Queue a job. Coalescing rules (same project):
   *  - preview: a new request cancels queued and running previews
   *  - cut: a new request cancels older cuts, and previews/stills of the old cut
   *  - render: joins a render that is still queued (it reads the latest plan when it starts)
   *  - analyze, scan, transcribe, still (same t), reference (same file): joins the queued/running one
   */
  submit(spec: JobSpec): JobInfo {
    const same = (k: JobKind, states: JobInfo['state'][]) =>
      [...this.jobs.values()].filter(
        (e) => e.info.kind === k && e.info.project === spec.project && states.includes(e.info.state) && (spec.key === undefined || e.spec.key === spec.key),
      );
    if (spec.project) {
      if (spec.supersede) {
        for (const e of this.jobs.values()) {
          if (e.info.project === spec.project && e.spec.supersede === spec.supersede && !isFinished(e.info)) this.cancel(e.info.id);
        }
      }
      if (spec.kind === 'preview') same('preview', ['queued', 'running']).forEach((e) => this.cancel(e.info.id));
      if (spec.kind === 'cut') {
        same('cut', ['queued', 'running']).forEach((e) => this.cancel(e.info.id));
        for (const e of this.jobs.values()) {
          if (e.info.project === spec.project && (e.info.kind === 'preview' || e.info.kind === 'still') && !isFinished(e.info)) this.cancel(e.info.id);
        }
      }
      if (spec.kind === 'render') {
        const q = same('render', ['queued'])[0];
        if (q) return publicJob(q.info);
      }
      if (spec.kind === 'analyze' || spec.kind === 'scan' || spec.kind === 'transcribe' || spec.kind === 'reference' || (spec.kind === 'still' && !spec.supersede)) {
        const q = same(spec.kind, ['queued', 'running'])[0];
        if (q) return publicJob(q.info);
      }
    }
    const actor = currentActor();
    const owner = spec.project ? projectOwner(spec.project) : (actor?.owner ?? DEFAULT_OWNER);
    // a tenant's concurrent jobs (a call's own; what a running job queues as its next step is part of that job)
    const limit = actor && !inJob.getStore() ? this.jobLimit(owner) : null;
    if (limit !== null && this.activeOf(owner) >= limit) {
      throw new HttpError(429, `too many jobs at once: ${limit} queued or running is the limit of this account; wait for one to finish (job_status) or cancel one`, undefined, { retry_after: 10, quota: 'jobs', limit });
    }
    const info: JobInfo = {
      id: newJobId(),
      kind: spec.kind,
      project: spec.project,
      state: 'queued',
      progress: {},
      result: null,
      error: null,
      created: new Date().toISOString(),
      started: null,
      finished: null,
      log: [],
      ...(spec.version ? { version: spec.version } : {}),
      ...(owner !== DEFAULT_OWNER ? { owner } : {}),
    };
    const entry: Entry = { info, spec, ctl: new AbortController(), waiters: [], lastBroadcast: 0, timer: null, seq: ++this.seq, cancelRequested: false, actor };
    this.jobs.set(info.id, entry);
    this.order.push(info.id);
    this.prune();
    this.broadcast(entry, true);
    queueMicrotask(() => this.pump());
    return publicJob(info);
  }

  /** Cancel a queued or running job (kills the engine process tree). */
  cancel(id: string): boolean {
    const e = this.jobs.get(id);
    if (!e || isFinished(e.info)) return false;
    e.cancelRequested = true;
    if (e.info.state === 'queued') {
      this.finish(e, 'cancelled', null, null);
      queueMicrotask(() => this.pump());
    } else {
      e.ctl.abort();
    }
    return true;
  }

  /** Resolve when the job finishes. */
  wait(id: string, onUpdate?: (j: JobInfo) => void): Promise<JobInfo> {
    const e = this.jobs.get(id);
    if (!e) return Promise.reject(new Error(`unknown job ${id}`));
    if (isFinished(e.info)) return Promise.resolve(publicJob(e.info));
    let off: (() => void) | null = null;
    if (onUpdate) {
      off = this.bus.on((ev) => {
        if (ev.type === 'job' && ev.job.id === id) onUpdate({ ...ev.job, log: [] });
      });
    }
    return new Promise((resolve) => {
      e.waiters.push((j) => {
        off?.();
        resolve(j);
      });
    });
  }

  /** Cancel everything (shutdown). */
  cancelAll(): void {
    for (const e of this.jobs.values()) if (!isFinished(e.info)) this.cancel(e.info.id);
  }

  private running(lane: string): number {
    let n = 0;
    for (const e of this.jobs.values()) if (e.info.state === 'running' && LANES[e.info.kind].lane === lane) n++;
    return n;
  }

  private canStart(e: Entry): boolean {
    const { kind, project: projectId } = e.info;
    const lane = LANES[kind];
    if (this.running(lane.lane) >= lane.concurrency) return false;
    if (!projectId) return true;
    for (const o of this.jobs.values()) {
      if (o === e || o.info.project !== projectId || isFinished(o.info)) continue;
      if (READERS.has(kind) && WRITERS.has(o.info.kind)) {
        // wait for a running writer, or a writer queued before us (the cut we need)
        if (o.info.state === 'running' || o.seq < e.seq) return false;
      }
      if (WRITERS.has(kind) && o.info.state === 'running' && (READERS.has(o.info.kind) || WRITERS.has(o.info.kind))) return false;
    }
    return true;
  }

  private pump(): void {
    for (const id of this.order) {
      const e = this.jobs.get(id);
      if (e && e.info.state === 'queued' && this.canStart(e)) this.start(e);
    }
  }

  private start(e: Entry): void {
    e.info.state = 'running';
    e.info.started = new Date().toISOString();
    this.broadcast(e, true);
    const ctx: JobContext = {
      signal: e.ctl.signal,
      job: e.info,
      progress: (p) => {
        e.info.progress = { ...e.info.progress, ...p };
        if (p.done !== undefined && p.total) e.info.progress.fraction = Math.max(0, Math.min(1, p.done / p.total));
        this.broadcast(e);
      },
      log: (msg) => {
        e.info.log.push(msg);
        if (e.info.log.length > LOG_LINES) e.info.log.splice(0, e.info.log.length - LOG_LINES);
      },
      engineEvent: (ev) => {
        if (ev.event === 'progress') {
          ctx.progress({
            stage: typeof ev.stage === 'string' ? ev.stage : e.info.progress.stage,
            done: Number(ev.done),
            total: Number(ev.total),
            msg: typeof ev.msg === 'string' ? ev.msg : e.info.progress.msg,
          });
        } else if (ev.event === 'stage') {
          ctx.progress({ stage: String(ev.stage ?? ''), msg: typeof ev.msg === 'string' ? ev.msg : undefined, done: undefined, total: undefined, fraction: undefined });
          ctx.log(`[${ev.stage}] ${ev.msg ?? ''}`.trim());
        } else if (ev.event === 'log') {
          const msg = String(ev.msg ?? '');
          ctx.log(msg);
          if (ev.stream !== 'stderr') ctx.progress({ msg });
        } else if (ev.event === 'error') {
          ctx.log(`error: ${ev.msg ?? ''}`);
        }
      },
    };
    Promise.resolve()
      // the job's own version scope and actor, never the ones of whatever request happened to start the queue
      .then(() => runAs(e.actor, () => inJob.run(true, () => withVersion(e.spec.version, () => e.spec.run(ctx)))))
      .then(
        (result) => this.finish(e, 'done', result ?? null, null),
        (err: unknown) => {
          const cancelled = e.cancelRequested || err instanceof EngineCanceled;
          if (cancelled) this.finish(e, 'cancelled', null, null);
          else this.finish(e, 'error', null, err instanceof Error ? err.message : String(err));
        },
      )
      .finally(() => this.pump());
  }

  private finish(e: Entry, state: 'done' | 'error' | 'cancelled', result: unknown, error: string | null): void {
    e.info.state = state;
    e.info.result = result;
    e.info.error = error;
    e.info.finished = new Date().toISOString();
    if (state === 'done') e.info.progress = { ...e.info.progress, fraction: 1 };
    this.broadcast(e, true);
    const j = publicJob(e.info);
    e.waiters.splice(0).forEach((w) => w(j));
  }

  private broadcast(e: Entry, now = false): void {
    const send = () => {
      e.timer = null;
      e.lastBroadcast = Date.now();
      const { log: _log, ...job } = e.info;
      this.bus.emit({ type: 'job', job: { ...job, progress: { ...job.progress } } });
    };
    if (now) {
      if (e.timer) clearTimeout(e.timer);
      send();
      return;
    }
    if (e.timer) return;
    const wait = BROADCAST_MS - (Date.now() - e.lastBroadcast);
    if (wait <= 0) send();
    else e.timer = setTimeout(send, wait);
  }

  private prune(): void {
    const finished = this.order.filter((id) => isFinished(this.jobs.get(id)!.info));
    const drop = finished.slice(0, Math.max(0, finished.length - KEEP_FINISHED));
    if (!drop.length) return;
    const set = new Set(drop);
    drop.forEach((id) => this.jobs.delete(id));
    this.order = this.order.filter((id) => !set.has(id));
  }
}

export function publicJob(j: JobInfo): JobInfo {
  return { ...j, progress: { ...j.progress }, log: j.log.slice(-20) };
}

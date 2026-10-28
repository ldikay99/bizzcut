import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Engine, RunOptions, RunResult } from '../src/engine/engine.js';
import { EngineCanceled } from '../src/engine/engine.js';
import { EventBus } from '../src/services/events.js';
import { FxThumbs } from '../src/services/fxthumbs.js';
import { JobQueue } from '../src/services/jobs.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 2000) {
  const t = Date.now();
  while (!cond()) {
    if (Date.now() - t > ms) throw new Error('timed out');
    await sleep(5);
  }
}

/** An engine whose `thumbs` run lasts until it finishes on its own (finish()) or is aborted. */
function fakeEngine() {
  const calls: Array<{ args: string[]; aborted: boolean; finish: () => void }> = [];
  const engine = {
    run(cmd: string, args: string[], opts: RunOptions = {}): Promise<RunResult> {
      expect(cmd).toBe('thumbs');
      return new Promise((resolve, reject) => {
        const call = {
          args,
          aborted: false,
          finish: () => resolve({ ok: true, code: 0, result: {}, error: null, detail: null, jsonMode: true, canceled: false, tail: [] }),
        };
        calls.push(call);
        opts.signal?.addEventListener('abort', () => {
          call.aborted = true;
          reject(new EngineCanceled());
        });
      });
    },
  } as unknown as Engine;
  return { engine, calls };
}

describe('FxThumbs background generator', () => {
  let dir = '';
  let svc: FxThumbs | null = null;
  afterEach(async () => {
    await svc?.stop();
    svc = null;
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  function setup() {
    dir = mkdtempSync(path.join(os.tmpdir(), 'rs-fxthumbs-'));
    const bus = new EventBus();
    const jobs = new JobQueue(bus);
    const { engine, calls } = fakeEngine();
    svc = new FxThumbs(dir, { engine, jobs, bus, effects: async () => ['orbit', 'whip'], sampleVideo: async () => null });
    svc.idleMs = 30;
    return { jobs, calls, svc };
  }

  it('starts when idle, stops at once for a user job and resumes after the queue is idle again', async () => {
    const { jobs, calls, svc } = setup();
    svc.start();
    await until(() => calls.length === 1);
    expect(calls[0]!.args).toContain('--keys');
    let release!: () => void;
    const job = jobs.submit({ kind: 'still', project: 'p', run: () => new Promise<void>((r) => (release = r)) });
    await until(() => calls[0]!.aborted);
    // nothing starts while the user job runs
    await sleep(120);
    expect(calls).toHaveLength(1);
    release();
    await jobs.wait(job.id);
    await until(() => calls.length === 2);
    expect(calls[1]!.aborted).toBe(false);
    calls[1]!.finish();
    await sleep(100);
    expect(calls).toHaveLength(2); // finished: no new run without new work
  });

  it('never starts while a job is queued or running', async () => {
    const { jobs, calls, svc } = setup();
    let release!: () => void;
    const job = jobs.submit({ kind: 'render', project: 'p', run: () => new Promise<void>((r) => (release = r)) });
    svc.start();
    await sleep(150);
    expect(calls).toHaveLength(0);
    release();
    await jobs.wait(job.id);
    await until(() => calls.length === 1);
  });

  it('serves the engine index with versioned urls and remembers wanted keys', async () => {
    const { svc } = setup();
    const sub = path.join(dir, 'v1-abc123');
    mkdirSync(sub, { recursive: true });
    writeFileSync(
      path.join(sub, 'index.json'),
      JSON.stringify({ w: 216, h: 384, fps: 15, entries: { orbit: { file: 'orbit.mp4', hash: 'h1' } }, failed: { whip: { hash: 'h2', error: 'x' } } }),
    );
    const idx = await svc.addWant(['film-burn__styles-red', '../bad', 'orbit']);
    expect(idx.entries.orbit!.url).toBe('/api/fx-thumbs/file/v1-abc123/orbit.mp4?v=h1');
    expect(idx.failed).toEqual(['whip']);
    expect(idx.pending).toBe(1); // film-burn__styles-red (orbit is made, whip failed, the bad key is dropped)
    expect(svc.file('v1-abc123', 'orbit.mp4')).toBe(path.join(sub, 'orbit.mp4'));
    expect(() => svc.file('..', 'orbit.mp4')).toThrow();
    expect(() => svc.file('v1-abc123', '../x.mp4')).toThrow();
  });
});

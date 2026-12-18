import { describe, expect, it } from 'vitest';
import { parseLine, textProgress } from '../src/engine/engine.js';
import { EventBus } from '../src/services/events.js';
import { JobQueue, type JobContext } from '../src/services/jobs.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A job body that runs until done or canceled. */
function body(ms: number, log: string[], name: string) {
  return (ctx: JobContext) =>
    new Promise((resolve, reject) => {
      log.push(`start ${name}`);
      const t = setTimeout(() => {
        log.push(`end ${name}`);
        resolve({ name });
      }, ms);
      ctx.signal.addEventListener('abort', () => {
        clearTimeout(t);
        log.push(`kill ${name}`);
        reject(new Error('canceled'));
      });
    });
}

describe('JobQueue', () => {
  it('a new preview cancels the running and queued previews of the same project', async () => {
    const q = new JobQueue(new EventBus());
    const log: string[] = [];
    const a = q.submit({ kind: 'preview', project: 'p', run: body(200, log, 'a') });
    await sleep(20);
    const b = q.submit({ kind: 'preview', project: 'p', run: body(30, log, 'b') });
    const other = q.submit({ kind: 'preview', project: 'q', run: body(30, log, 'other') });
    const done = await q.wait(b.id);
    expect(done.state).toBe('done');
    const ja = q.get(a.id)!;
    expect(ja.state).toBe('cancelled');
    expect(log).toContain('kill a');
    expect((await q.wait(other.id)).state).toBe('done');
  });

  it('renders are sequential and a queued render coalesces', async () => {
    const q = new JobQueue(new EventBus());
    const log: string[] = [];
    const r1 = q.submit({ kind: 'render', project: 'p', run: body(60, log, 'r1') });
    // while r1 is still queued a second request joins it
    expect(q.submit({ kind: 'render', project: 'p', run: body(60, log, 'dup') }).id).toBe(r1.id);
    await sleep(10);
    const e1 = q.submit({ kind: 'export', project: 'q', run: body(10, log, 'e1') });
    const r2 = q.submit({ kind: 'render', project: 'p', run: body(10, log, 'r2') });
    const r3 = q.submit({ kind: 'render', project: 'p', run: body(10, log, 'r3') });
    expect(r3.id).toBe(r2.id);
    await q.wait(r2.id);
    await q.wait(e1.id);
    expect(log).toEqual(['start r1', 'end r1', 'start e1', 'end e1', 'start r2', 'end r2']);
    expect(q.get(r1.id)!.state).toBe('done');
  });

  it('readers of a project wait for an earlier cut; a new cut cancels stale previews', async () => {
    const q = new JobQueue(new EventBus());
    const log: string[] = [];
    const p0 = q.submit({ kind: 'preview', project: 'p', run: body(500, log, 'p0') });
    await sleep(20);
    const cut = q.submit({ kind: 'cut', project: 'p', run: body(50, log, 'cut') });
    const p1 = q.submit({ kind: 'preview', project: 'p', run: body(10, log, 'p1') });
    await q.wait(p1.id);
    expect(q.get(p0.id)!.state).toBe('cancelled');
    expect(q.get(cut.id)!.state).toBe('done');
    expect(log.indexOf('end cut')).toBeLessThan(log.indexOf('start p1'));
  });

  it("a player still replaces the player's earlier unfinished one; other stills are left alone", async () => {
    const q = new JobQueue(new EventBus());
    const log: string[] = [];
    const agent = q.submit({ kind: 'still', project: 'p', key: 'a', run: body(80, log, 'agent') });
    const s1 = q.submit({ kind: 'still', project: 'p', key: 'f1', supersede: 'player', run: body(300, log, 's1') });
    await sleep(10);
    // same frame after an edit: a fresh job, not the stale running one
    const s2 = q.submit({ kind: 'still', project: 'p', key: 'f1', supersede: 'player', run: body(10, log, 's2') });
    expect(s2.id).not.toBe(s1.id);
    await q.wait(s2.id);
    expect(q.get(s1.id)!.state).toBe('cancelled');
    expect((await q.wait(agent.id)).state).toBe('done');
  });

  it('cancels queued jobs and reports progress from engine events', async () => {
    const bus = new EventBus();
    const q = new JobQueue(bus);
    const seen: number[] = [];
    bus.on((e) => e.type === 'job' && e.job.progress.fraction !== undefined && seen.push(e.job.progress.fraction));
    const j = q.submit({
      kind: 'still',
      project: 'p',
      key: '1',
      run: async (ctx) => {
        ctx.engineEvent({ event: 'stage', stage: 'render', msg: 'go' });
        ctx.engineEvent({ event: 'progress', stage: 'render', done: 1, total: 4 });
        await sleep(200);
        ctx.engineEvent({ event: 'progress', stage: 'render', done: 4, total: 4 });
        return { ok: true };
      },
    });
    const done = await q.wait(j.id);
    expect(done.state).toBe('done');
    expect(seen).toContain(0.25);
    expect(done.progress.fraction).toBe(1);
    const blocked = q.submit({ kind: 'cut', project: 'z', run: body(100, [], 'x') });
    const queued = q.submit({ kind: 'cut', project: 'y', run: body(100, [], 'y') });
    expect(q.cancel(queued.id)).toBe(true);
    expect(q.get(queued.id)!.state).toBe('cancelled');
    await q.wait(blocked.id);
  });
});

describe('engine output parsing', () => {
  it('parses JSON events and falls back to log lines', () => {
    expect(parseLine('{"event":"progress","stage":"render","done":5,"total":11}', true)).toEqual([{ event: 'progress', stage: 'render', done: 5, total: 11 }]);
    expect(parseLine('plain text', true)).toEqual([{ event: 'log', msg: 'plain text' }]);
    expect(parseLine('{"not":"an event"}', true)[0]!.event).toBe('log');
    expect(parseLine('   ', true)).toEqual([]);
  });

  it('reads progress from the text output of older engines', () => {
    expect(textProgress('  12/40 jobs  3.1s')).toEqual({ event: 'progress', stage: 'render', done: 12, total: 40 });
    expect(parseLine('  12/40 jobs  3.1s', false)[0]!.event).toBe('progress');
    expect(textProgress('pass 2 (render)   3.0s')).toMatchObject({ event: 'stage', stage: 'render' });
  });
});

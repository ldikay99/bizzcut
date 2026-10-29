import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { edlTimeline, wordsToEdit } from '../src/services/projects.js';
import { cutLines, sameSegments, scanPending, Studio, wordsPending } from '../src/services/studio.js';
import { makeFixture, type Fixture } from './helpers.js';
import { JobQueue } from '../src/services/jobs.js';
import { EventBus } from '../src/services/events.js';

describe('words that arrive after the project opened', () => {
  it('knows when an analysis still waits for its words', () => {
    expect(wordsPending({ transcript_state: 'pending' })).toBe(true);
    expect(wordsPending({ transcript_state: 'running' })).toBe(true);
    expect(wordsPending({ transcript_state: 'done' })).toBe(false);
    expect(wordsPending({})).toBe(false); // analyses made before the words could come later
    expect(wordsPending(null)).toBe(false);
    expect(scanPending({ scan_state: 'pending' })).toBe(true);
    expect(scanPending({ scan_state: 'done' })).toBe(false);
    expect(scanPending({ shots: [] })).toBe(false); // analyses made before the import was split
  });

  it('maps words to edit time before the first cut exists, through the timeline its edl will have', () => {
    const tl = edlTimeline({ segments: [{ start: 4, end: 10, suggested: 'remove' }, { start: 0, end: 4 }], fps: 30 });
    expect(tl.duration).toBe(10);
    // in EDIT order, like the cut (a piece moved first in the editor plays first)
    expect(tl.segments.map((s) => [s.src_start, s.out_start])).toEqual([[4, 0], [0, 6]]);
    expect(wordsToEdit([{ w: 'hola', s: 5.2, e: 5.6 }], tl)).toEqual([{ w: 'hola', s: 1.2, e: 1.6 }]);
    // a gap before a piece moves it later on whole frames
    const g = edlTimeline({ segments: [{ start: 0, end: 2 }, { start: 5, end: 6, gap_before: 0.5 }], fps: 30 });
    expect(g.segments.map((s) => [s.out_start, s.out_end])).toEqual([[0, 2], [2.5, 3.5]]);
    expect(g.duration).toBe(3.5);
  });

  it('compares pieces to the millisecond, suggestions included', () => {
    const a = [{ start: 0, end: 1.2344 }, { start: 1.2344, end: 3, suggested: 'remove' as const }];
    expect(sameSegments(a, [{ start: 0, end: 1.2341 }, { start: 1.2341, end: 3, suggested: 'remove' }])).toBe(true);
    expect(sameSegments(a, [{ start: 0, end: 1.2344 }, { start: 1.2344, end: 3 }])).toBe(false);
    expect(sameSegments(a, a.slice(0, 1))).toBe(false);
  });

  it('builds the first cut from an analysis without dropping anything', () => {
    const segs = cutLines({ duration: 20, suggested_keep: [{ s: 0, e: 8 }, { s: 11, e: 20 }], dead_air: [{ s: 8, e: 11, kind: 'dead air' }] });
    expect(segs[0]!.start).toBe(0);
    expect(segs.at(-1)!.end).toBe(20);
    expect(segs.filter((s) => s.suggested).map((s) => [s.start, s.end])).toEqual([[8, 11]]);
  });
});

describe('transcribe jobs', () => {
  it('never hold up cuts or renders of the same project, and join a running one', async () => {
    const q = new JobQueue(new EventBus());
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const words = q.submit({ kind: 'transcribe', project: 'p', run: () => gate });
    expect(q.submit({ kind: 'transcribe', project: 'p', run: async () => 1 }).id).toBe(words.id);
    const cut = q.submit({ kind: 'cut', project: 'p', run: async () => 'cut' });
    const render = q.submit({ kind: 'render', project: 'p', run: async () => 'render' });
    expect((await q.wait(cut.id)).state).toBe('done');
    expect((await q.wait(render.id)).state).toBe('done');
    expect(q.get(words.id)!.state).toBe('running');
    release();
    expect((await q.wait(words.id)).state).toBe('done');
  });
});

describe('transcription on demand', () => {
  let fx: Fixture;
  let studio: Studio;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let id: string;
  beforeEach(async () => {
    fx = await makeFixture();
    studio = new Studio(fx.cfg);
    id = (await studio.projects.scan())[0]!.id;
    ({ app, close } = await buildApp(studio));
  });
  afterEach(async () => {
    await close();
    await studio.close();
    await fx.cleanup();
  });
  const analysis = (extra: Record<string, unknown>) =>
    fs.writeFile(path.join(fx.dir, 'analysis.json'), JSON.stringify({ duration: 12.4, probe: { w: 540, h: 960, fps: 30, has_audio: true }, words: [], ...extra }));

  it('is not started by opening a project, and a transcript already made is kept', async () => {
    await analysis({ transcript_state: 'none', scan_state: 'done' });
    await app.inject({ url: `/api/projects/${id}` });
    expect(studio.jobs.list({ project: id }).filter((j) => j.kind === 'transcribe')).toEqual([]);
    await analysis({ transcript_state: 'done', words: [{ w: 'hola', s: 0, e: 0.4 }] });
    const r = await app.inject({ method: 'POST', url: `/api/projects/${id}/transcribe` });
    expect(r.statusCode).toBe(202);
    expect(r.json()).toMatchObject({ state: 'done', job: null });
  });

  it('is project-scoped: a path in the request is ignored, the engine gets only the project source', async () => {
    await analysis({ transcript_state: 'none', scan_state: 'done' });
    const engine = (studio as unknown as { engine: { run: (...a: unknown[]) => Promise<unknown> } }).engine;
    const run = vi.spyOn(engine, 'run').mockResolvedValue({ ok: true, code: 0, result: {}, error: null, detail: null });
    const r = await app.inject({ method: 'POST', url: `/api/projects/${id}/transcribe`, payload: { source: 'C:/somewhere/else.mp4', path: '/etc/x' } });
    await studio.jobs.wait(r.json().job.id);
    const args = run.mock.calls.map((c) => c[1] as string[]);
    expect(args).toEqual([[fx.video, '--transcript', 'only']]);
  });

  it('starts a transcribe job when asked; a silent video says so', async () => {
    await analysis({ transcript_state: 'none', scan_state: 'done' });
    const a = (await app.inject({ method: 'POST', url: `/api/projects/${id}/transcribe` })).json();
    expect(a).toMatchObject({ state: 'running', job: { kind: 'transcribe' } });
    await studio.jobs.wait(a.job.id);
    await analysis({ probe: { has_audio: false } });
    const r = await app.inject({ method: 'POST', url: `/api/projects/${id}/transcribe` });
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toMatch(/no sound/);
  });
});

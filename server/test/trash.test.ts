import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { createMcpServer } from '../src/mcp/server.js';
import type { ServerEvent } from '../src/services/events.js';
import { Studio } from '../src/services/studio.js';
import { TRASH_DAYS } from '../src/services/trash.js';
import { makeFixture, type Fixture } from './helpers.js';

const exists = (p: string) => fs.stat(p).then(() => true, () => false);

describe('delete projects to a recoverable trash', () => {
  let fx: Fixture;
  let studio: Studio;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let id: string;
  const events: ServerEvent[] = [];

  beforeEach(async () => {
    fx = await makeFixture();
    studio = new Studio(fx.cfg);
    id = (await studio.projects.scan())[0]!.id;
    studio.bus.on((e) => events.push(e));
    ({ app, close } = await buildApp(studio));
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await close();
    await studio.close();
    await fx.cleanup();
  });

  /** move the fixture project into the uploads folder (a video that was uploaded to the server) */
  async function asUpload(): Promise<string> {
    const up = fx.cfg.uploadRoot;
    await fs.mkdir(up, { recursive: true });
    await fs.rename(fx.video, path.join(up, 'clip.mp4'));
    await fs.rename(fx.dir, path.join(up, 'clip.studio'));
    const refs = await studio.projects.scan();
    return refs.find((r) => r.dir.startsWith(up))!.id;
  }

  it('the preview says what goes and never offers to delete a file of the user', async () => {
    await fs.writeFile(path.join(fx.root, 'clip_A_FINAL.mp4'), 'final');
    const r = (await app.inject({ url: `/api/projects/${id}/delete-preview` })).json();
    expect(r.project.folder).toBe('clip.studio');
    expect(r.project.size).toBeGreaterThan(1000);
    expect(r.source).toMatchObject({ name: 'clip.mp4', deletable: false });
    expect(r.finals).toEqual([expect.objectContaining({ name: 'clip_A_FINAL.mp4', kind: 'final' })]);
    const list = (await app.inject({ url: '/api/projects' })).json();
    expect(list[0]).toMatchObject({ id, state: 'ready', sourceDeletable: false, error: null });
  });

  it('delete moves the folder to the trash; the source outside uploads and the finals stay; restore puts it back', async () => {
    await fs.writeFile(path.join(fx.root, 'clip_A_FINAL.mp4'), 'final');
    const plan = await fs.readFile(path.join(fx.dir, 'plan.json'), 'utf8');
    const r = await app.inject({ method: 'DELETE', url: `/api/projects/${id}`, payload: { deleteSource: true } });
    expect(r.statusCode).toBe(200);
    const del = r.json();
    expect(del).toMatchObject({ deleted: id, name: 'clip', items: [{ kind: 'project', name: 'clip.studio' }] });
    expect(await exists(fx.dir)).toBe(false);
    expect(await exists(fx.video)).toBe(true); // the user's own file: never touched
    expect(await exists(path.join(fx.root, 'clip_A_FINAL.mp4'))).toBe(true);
    expect(await exists(path.join(fx.cfg.stateDir, 'trash', del.trashId, 'project', 'clip.studio', 'plan.json'))).toBe(true);
    expect((await app.inject({ url: '/api/projects' })).json()).toEqual([]);
    expect((await app.inject({ url: `/api/projects/${id}` })).statusCode).toBe(404);
    expect(events.some((e) => e.type === 'trash' && e.action === 'deleted' && e.id === id)).toBe(true);

    const trash = (await app.inject({ url: '/api/trash' })).json();
    expect(trash).toHaveLength(1);
    expect(trash[0]).toMatchObject({ trashId: del.trashId, projectId: id, name: 'clip', complete: true });
    expect(Date.parse(trash[0].expiresAt) - Date.parse(trash[0].deletedAt)).toBe(TRASH_DAYS * 86400_000);

    const back = await app.inject({ method: 'POST', url: `/api/trash/${del.trashId}/restore` });
    expect(back.statusCode).toBe(200);
    expect(back.json()).toMatchObject({ id, name: 'clip' });
    expect(await fs.readFile(path.join(fx.dir, 'plan.json'), 'utf8')).toBe(plan);
    expect((await app.inject({ url: `/api/projects/${id}` })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/trash' })).json()).toEqual([]);
  });

  it('an uploaded source and the finals go too when asked, and come back with the project', async () => {
    const uid = await asUpload();
    const up = fx.cfg.uploadRoot;
    await fs.writeFile(path.join(up, 'clip_A_FINAL.mp4'), 'final');
    await fs.mkdir(path.join(up, 'exports'), { recursive: true });
    await fs.writeFile(path.join(up, 'exports', 'clip_A_reels-1080.mp4'), 'export');
    await fs.writeFile(path.join(up, 'exports', 'clipper_A_reels-1080.mp4'), 'another project');
    const pre = (await app.inject({ url: `/api/projects/${uid}/delete-preview` })).json();
    expect(pre.source.deletable).toBe(true);
    expect(pre.finals.map((f: { name: string }) => f.name).sort()).toEqual(['clip_A_FINAL.mp4', 'clip_A_reels-1080.mp4']);
    const del = (await app.inject({ method: 'DELETE', url: `/api/projects/${uid}?deleteSource=1&deleteFinals=1` })).json();
    expect(del.items.map((i: { kind: string }) => i.kind).sort()).toEqual(['export', 'final', 'project', 'source']);
    expect(await exists(path.join(up, 'clip.mp4'))).toBe(false);
    expect(await exists(path.join(up, 'clip_A_FINAL.mp4'))).toBe(false);
    expect(await exists(path.join(up, 'exports', 'clipper_A_reels-1080.mp4'))).toBe(true); // a name that only starts the same
    await app.inject({ method: 'POST', url: `/api/trash/${uid}/restore` }); // by project id: its newest entry
    for (const f of ['clip.mp4', 'clip.studio', 'clip_A_FINAL.mp4', 'exports/clip_A_reels-1080.mp4']) expect(await exists(path.join(up, f)), f).toBe(true);
  });

  it('all or nothing: a file in use stops the delete and everything already moved goes back', async () => {
    const uid = await asUpload();
    const up = fx.cfg.uploadRoot;
    await fs.writeFile(path.join(up, 'clip_A_FINAL.mp4'), 'final');
    const real = fs.rename.bind(fs);
    vi.spyOn(fs, 'rename').mockImplementation(async (from, to) => {
      if (String(from).endsWith('clip_A_FINAL.mp4')) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
      return real(from, to);
    });
    const r = await app.inject({ method: 'DELETE', url: `/api/projects/${uid}`, payload: { deleteSource: true, deleteFinals: true } });
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toMatch(/clip_A_FINAL\.mp4 is open in another program.*Nothing was deleted/);
    for (const f of ['clip.mp4', 'clip.studio/plan.json', 'clip_A_FINAL.mp4']) expect(await exists(path.join(up, f)), f).toBe(true);
    expect((await app.inject({ url: '/api/trash' })).json()).toEqual([]);
    expect((await app.inject({ url: `/api/projects/${uid}` })).statusCode).toBe(200);
  }, 20_000);

  it('running jobs of the project are cancelled first', async () => {
    const ref = await studio.projects.resolve(id);
    const job = studio.jobs.submit({
      kind: 'render',
      project: ref.id,
      run: (ctx) => new Promise((_, reject) => ctx.signal.addEventListener('abort', () => reject(new Error('stopped')))),
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(studio.job(job.id).state).toBe('running');
    const del = (await app.inject({ method: 'DELETE', url: `/api/projects/${id}` })).json();
    expect(del.cancelledJobs).toBe(1);
    expect(studio.job(job.id).state).toBe('cancelled');
  });

  it('restore refuses when something new sits in the old place, and purge / expiry remove entries for good', async () => {
    const del = (await app.inject({ method: 'DELETE', url: `/api/projects/${id}` })).json();
    await fs.mkdir(fx.dir);
    const r = await app.inject({ method: 'POST', url: `/api/trash/${del.trashId}/restore` });
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toMatch(/exists again.*Nothing was restored/);
    await fs.rm(fx.dir, { recursive: true });
    expect((await app.inject({ method: 'POST', url: '/api/trash/t-nothing-000000/restore' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/api/trash/..%2F..%2Fx/restore' })).statusCode).toBe(404);

    expect(await studio.trash.sweep(Date.now() + (TRASH_DAYS - 1) * 86400_000)).toBe(0);
    expect(await studio.trash.sweep(Date.now() + (TRASH_DAYS + 1) * 86400_000)).toBe(1);
    expect((await app.inject({ url: '/api/trash' })).json()).toEqual([]);

    await studio.projects.scan();
    expect((await app.inject({ url: '/api/projects' })).json()).toEqual([]);
  });

  it('purge deletes one entry at once', async () => {
    await fs.mkdir(path.join(fx.root, 'other.studio'));
    await fs.writeFile(path.join(fx.root, 'other.mp4'), 'x');
    const del = (await app.inject({ method: 'DELETE', url: `/api/projects/${id}` })).json();
    const p = await app.inject({ method: 'DELETE', url: `/api/trash/${del.trashId}` });
    expect(p.json()).toEqual({ purged: del.trashId });
    expect(await exists(path.join(fx.cfg.stateDir, 'trash', del.trashId))).toBe(false);
  });

  it('MCP: delete_project, list_trash, restore_project', async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer(studio).connect(a);
    const client = new Client({ name: 't', version: '1' });
    await client.connect(b);
    const call = async (name: string, args: Record<string, unknown>) => {
      const r = await client.callTool({ name, arguments: args });
      expect(r.isError, name).toBeFalsy();
      return JSON.parse((r.content as { text: string }[])[0]!.text);
    };
    const del = await call('delete_project', { id, delete_source: true });
    expect(del.items).toEqual([{ kind: 'project', name: 'clip.studio' }]);
    expect((await call('list_trash', {}))[0].trashId).toBe(del.trashId);
    expect((await call('restore_project', { trash_id: del.trashId })).id).toBe(id);
    await client.close();
  });
});

describe('failed analysis: a clear state, a human reason, Retry', () => {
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

  it('a recorded failure shows on the list; retry rebuilds a refused edl and re-runs; the failure reads as a sentence', async () => {
    await fs.writeFile(
      path.join(fx.dir, 'status.json'),
      JSON.stringify({ state: 'failed', stage: 'cut', error: 'The automatic cut could not be built from the analysis.', detail: 'invalid edl', at: new Date().toISOString() }),
    );
    let p = (await app.inject({ url: '/api/projects' })).json()[0];
    expect(p).toMatchObject({ state: 'failed', failedStage: 'cut', error: 'The automatic cut could not be built from the analysis.' });

    // the old bug: overlapping pieces the server refuses
    await fs.writeFile(path.join(fx.dir, 'edl.json'), JSON.stringify({ segments: [{ start: 0, end: 5 }, { start: 3, end: 8 }] }));
    const r = await app.inject({ method: 'POST', url: `/api/projects/${id}/retry` });
    expect(r.statusCode).toBe(202);
    expect(await exists(path.join(fx.dir, 'edl.json'))).toBe(false);
    const done = await studio.jobs.wait(r.json().job.id);
    // no engine in unit tests: the retry fails again - with words people understand, not a stack or "invalid edl"
    expect(done.state).toBe('error');
    expect(done.error).toMatch(/video engine is not installed correctly/);
    p = (await app.inject({ url: '/api/projects' })).json()[0];
    expect(p).toMatchObject({ state: 'failed', failedStage: 'analyze' });
    expect(p.error).toBe(done.error);
    const st = JSON.parse(await fs.readFile(path.join(fx.dir, 'status.json'), 'utf8'));
    expect(st.detail).toMatch(/could not start the engine/);
  });

  it('a project folder with no pieces, no cut, no job and no failure is "incomplete"', async () => {
    await fs.rm(path.join(fx.dir, 'cut.mp4'));
    // pieces without a cut can be edited: the editor plays the source through them until the cut is made
    expect((await app.inject({ url: '/api/projects' })).json()[0]).toMatchObject({ state: 'ready' });
    await fs.rm(path.join(fx.dir, 'edl.json'));
    expect((await app.inject({ url: '/api/projects' })).json()[0]).toMatchObject({ state: 'incomplete', error: expect.stringMatching(/did not finish/) });
  });

  it('retry without the source says so', async () => {
    await fs.rm(fx.video);
    await studio.projects.scan();
    const r = await app.inject({ method: 'POST', url: `/api/projects/${id}/retry` });
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toMatch(/moved or deleted/);
  });
});

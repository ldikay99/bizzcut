import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import WebSocket from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import type { ServerEvent } from '../src/services/events.js';
import { Studio } from '../src/services/studio.js';
import { ProjectWatcher } from '../src/services/watcher.js';
import { makeFixture, type Fixture } from './helpers.js';

describe('REST API + WebSocket + file watcher', () => {
  let fx: Fixture;
  let studio: Studio;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let watcher: ProjectWatcher;
  let id: string;
  let base: string;

  beforeAll(async () => {
    fx = await makeFixture();
    studio = new Studio(fx.cfg);
    id = (await studio.projects.scan())[0]!.id;
    watcher = new ProjectWatcher(studio);
    watcher.start();
    await watcher.ready();
    ({ app, close } = await buildApp(studio));
    await app.listen({ host: '127.0.0.1', port: 0 });
    base = `127.0.0.1:${(app.server.address() as { port: number }).port}`;
  });
  afterAll(async () => {
    await watcher.close();
    await close();
    await fx.cleanup();
  });

  it('lists and reads projects', async () => {
    const list = (await app.inject({ url: '/api/projects' })).json();
    expect(list[0]).toMatchObject({ id, name: 'clip', duration: 12 });
    const p = (await app.inject({ url: `/api/projects/${id}` })).json();
    expect(p.plan.effects).toHaveLength(4);
    expect(p.timeline.cuts).toEqual([6.8]);
    expect(p.words).toHaveLength(2);
    expect(p.analysis.motion).toBeUndefined();
    expect(p.media.cut).toMatch(new RegExp(`^/media/${id}/cut\\.mp4\\?v=`));
    expect(p.media.preview).toBeNull();
    expect(p.paths.words_out).toMatch(/clip\.studio\/words_out\.json$/);
    expect(p.paths.cut).toMatch(/clip\.studio\/cut\.mp4$/);
    expect(p.paths.folder).not.toContain('\\');
  });

  it('PUT plan validates and returns 400 details', async () => {
    const bad = await app.inject({ method: 'PUT', url: `/api/projects/${id}/plan`, payload: { effects: [{ fx: 'orbit', start: 2, end: 1 }] } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().details.errors[0].path).toBe('effects[0].end');
    const ok = await app.inject({ method: 'PUT', url: `/api/projects/${id}/plan`, payload: { grade: 'natural', effects: [{ fx: 'orbit', start: 0, end: 1, count: '4' }] } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().plan.effects[0]).toMatchObject({ fx: 'orbit', count: '4' });
    expect(ok.json().plan.effects[0].id).toMatch(/^c_/);
  });

  it('clip routes, undo/redo and history', async () => {
    const add = (await app.inject({ method: 'POST', url: `/api/projects/${id}/clips`, payload: { fx: 'whip', start: 6.7, end: 6.9, params: { dir: 'left' } } })).json();
    const cid = add.clip.id as string;
    const patch = await app.inject({ method: 'PATCH', url: `/api/projects/${id}/clips/${cid}`, payload: { params: { dir: 'right', strength: '0.7', flip: true }, _label: 'Whip' } });
    expect(patch.json().clip).toMatchObject({ dir: 'right', strength: '0.7', flip: '1', _label: 'Whip' });
    const mv = await app.inject({ method: 'POST', url: `/api/projects/${id}/clips/${cid}/move`, payload: { start: 8 } });
    expect(mv.json().clip).toMatchObject({ start: 8, end: 8.2 });
    const rm = await app.inject({ method: 'DELETE', url: `/api/projects/${id}/clips/${cid}` });
    expect(rm.statusCode).toBe(200);
    const undo = (await app.inject({ method: 'POST', url: `/api/projects/${id}/undo` })).json();
    expect(undo.plan.effects.some((c: { id: string }) => c.id === cid)).toBe(true);
    const redo = (await app.inject({ method: 'POST', url: `/api/projects/${id}/redo` })).json();
    expect(redo.plan.effects.some((c: { id: string }) => c.id === cid)).toBe(false);
    const hist = (await app.inject({ url: `/api/projects/${id}/history` })).json();
    expect(Array.isArray(hist)).toBe(true);
    expect(hist[0]).toMatchObject({ rev: 1, summary: 'initial' });
    const rev1 = (await app.inject({ url: `/api/projects/${id}/history/1` })).json();
    expect(rev1.effects).toHaveLength(4);
    const settings = (await app.inject({ method: 'PATCH', url: `/api/projects/${id}/settings`, payload: { grade: 'cinematic', music: null } })).json();
    expect(settings.settings.grade).toBe('cinematic');
    expect(settings.settings.music).toBeUndefined();
  });

  it('words and transcript', async () => {
    const put = await app.inject({ method: 'PUT', url: `/api/projects/${id}/words`, payload: [{ w: 'Hi', s: 0, e: 0.3 }, { w: 'there.', s: 0.3, e: 0.8 }] });
    expect(put.statusCode).toBe(200);
    const t = (await app.inject({ url: `/api/projects/${id}/transcript` })).json();
    expect(t.sentences).toEqual([{ s: 0, e: 0.8, text: 'Hi there.' }]);
    const bad = await app.inject({ method: 'PUT', url: `/api/projects/${id}/words`, payload: [{ w: 'x', s: 2, e: 1 }] });
    expect(bad.statusCode).toBe(400);
  });

  it('presets, catalog, openapi', async () => {
    const presets = (await app.inject({ url: '/api/export/presets' })).json();
    expect(presets.map((p: { name: string }) => p.name)).toEqual(expect.arrayContaining(['reels-1080', 'youtube-1080', 'master-prores', 'audio-mp3']));
    const music = (await app.inject({ url: '/api/music' })).json();
    expect(music.length).toBeGreaterThan(0);
    expect(music[0]).toEqual(expect.objectContaining({ file: expect.any(String), name: expect.any(String), bpm: null, score: null }));
    const cat = (await app.inject({ url: '/api/catalog' })).json();
    expect(cat.source).toBe('fallback');
    expect(cat.effects.find((e: { name: string }) => e.name === 'orbit')).toBeTruthy();
    const spec = (await app.inject({ url: '/api/openapi.json' })).json();
    expect(spec.openapi).toBe('3.1.0');
    for (const p of ['/api/projects', '/api/projects/{id}/plan', '/api/projects/{id}/undo', '/api/projects/{id}/export', '/api/export/presets', '/api/jobs/{jobId}', '/api/projects/{id}/still', '/media/{id}/{path}']) {
      expect(spec.paths[p], p).toBeTruthy();
    }
    expect(spec.paths['/api/projects/{id}/plan'].put.requestBody.content['application/json'].schema.properties.effects).toBeTruthy();
    expect(spec.paths['/api/projects/{id}/plan'].put.parameters[0]).toMatchObject({ name: 'id', in: 'path', required: true });
    const ops = Object.values(spec.paths).flatMap((m) => Object.values(m as Record<string, { operationId: string }>).map((o) => o.operationId));
    expect(new Set(ops).size).toBe(ops.length);
  });

  it('unknown jobs answer 404', async () => {
    expect((await app.inject({ url: '/api/jobs/j_nope' })).statusCode).toBe(404);
  });

  it('DELETE /api/jobs/:id cancels; jobs carry project, created, cancelled state', async () => {
    const job = studio.jobs.submit({ kind: 'cut', project: id, run: (ctx) => new Promise((_r, rej) => ctx.signal.addEventListener('abort', () => rej(new Error('x')))) });
    await new Promise((r) => setTimeout(r, 20));
    const del = await app.inject({ method: 'DELETE', url: `/api/jobs/${job.id}` });
    expect(del.json().cancelled).toBe(true);
    await studio.jobs.wait(job.id);
    const j = (await app.inject({ url: `/api/jobs/${job.id}` })).json();
    expect(j).toMatchObject({ id: job.id, kind: 'cut', project: id, state: 'cancelled' });
    expect(typeof j.created).toBe('string');
  });

  it('pushes API edits and external file edits over the WebSocket, ignoring own writes', async () => {
    // the project is open in this "tab": its events carry the documents (http/events.ts)
    const ws = new WebSocket(`ws://${base}/api/events?projects=${encodeURIComponent(id)}`);
    const msgs: (ServerEvent | { type: 'hello' })[] = [];
    ws.on('message', (d) => msgs.push(JSON.parse(String(d))));
    await new Promise((r) => ws.once('open', r));
    const waitFor = async (pred: (m: (typeof msgs)[number]) => boolean, ms = 4000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        const m = msgs.find(pred);
        if (m) return m;
        await new Promise((r) => setTimeout(r, 25));
      }
      throw new Error('timeout waiting for event; got ' + JSON.stringify(msgs.map((m) => [m.type, (m as { source?: string }).source])));
    };
    await waitFor((m) => m.type === 'hello');

    await app.inject({ method: 'POST', url: `/api/projects/${id}/clips`, payload: { fx: 'flash', start: 3, end: 3.2 } });
    await waitFor((m) => m.type === 'project' && m.source === 'api');
    // give the watcher time to see (and ignore) the server's own write
    await new Promise((r) => setTimeout(r, 600));
    expect(msgs.filter((m) => m.type === 'project' && m.source === 'file')).toHaveLength(0);

    // the AI edits plan.json directly
    const file = path.join(fx.dir, 'plan.json');
    const plan = JSON.parse(await fs.readFile(file, 'utf8'));
    plan.effects.push({ fx: 'tap', start: 10, end: 11, at: '10.5' });
    await fs.writeFile(file, JSON.stringify(plan, null, 2));
    const ev = (await waitFor((m) => m.type === 'project' && m.source === 'file')) as Extract<ServerEvent, { type: 'project' }>;
    expect(ev.id).toBe(id);
    expect(ev.plan!.effects.some((c) => c.fx === 'tap' && typeof c.id === 'string')).toBe(true);
    // the external edit is in the history and can be undone
    const hist = (await app.inject({ url: `/api/projects/${id}/history` })).json();
    expect(hist.at(-1).source).toBe('file');
    const undo = (await app.inject({ method: 'POST', url: `/api/projects/${id}/undo` })).json();
    expect(undo.plan.effects.some((c: { fx: string }) => c.fx === 'tap')).toBe(false);

    await fs.writeFile(path.join(fx.dir, 'words_out.json'), JSON.stringify([{ w: 'edited', s: 0, e: 1 }]));
    const wev = (await waitFor((m) => m.type === 'project' && m.changed === 'words' && m.source === 'file')) as Extract<ServerEvent, { type: 'project' }>;
    expect(wev.words![0]!.w).toBe('edited');
    ws.close();
  });

  it('bearer token guards the API when REEL_TOKEN is set', async () => {
    const s2 = new Studio({ ...fx.cfg, token: 'sekret' });
    const b = await buildApp(s2);
    try {
      expect((await b.app.inject({ url: '/api/projects' })).statusCode).toBe(401);
      expect((await b.app.inject({ url: '/api/projects', headers: { authorization: 'Bearer sekret' } })).statusCode).toBe(200);
      // a token in a URL is not accepted (logs, history, Referer); the editor's session cookie is
      expect((await b.app.inject({ url: `/media/${id}/cut.mp4?token=sekret`, headers: { range: 'bytes=0-1' } })).statusCode).toBe(401);
      const login = await b.app.inject({ method: 'POST', url: '/api/session', payload: { token: 'sekret' } });
      const cookie = String(login.headers['set-cookie']).split(';')[0]!;
      expect((await b.app.inject({ url: `/media/${id}/cut.mp4`, headers: { range: 'bytes=0-1', cookie } })).statusCode).toBe(206);
      const h = (await b.app.inject({ url: '/api/health' })).json();
      expect(h).toEqual({ ok: true, version: expect.any(String), auth: 'required' });
      expect((await b.app.inject({ method: 'POST', url: '/mcp', payload: {} })).statusCode).toBe(401);
    } finally {
      await b.close();
    }
  });
});

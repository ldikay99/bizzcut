import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { createMcpServer } from '../src/mcp/server.js';
import type { ProjectEvent } from '../src/services/events.js';
import { Studio } from '../src/services/studio.js';
import { makeFixture, type Fixture } from './helpers.js';

describe('optimistic concurrency (base revisions)', () => {
  let fx: Fixture;
  let studio: Studio;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let id: string;
  const events: ProjectEvent[] = [];
  const planFile = () => path.join(fx.dir, 'plan.json');

  beforeAll(async () => {
    fx = await makeFixture();
    studio = new Studio(fx.cfg);
    id = (await studio.projects.scan())[0]!.id;
    studio.bus.on((e) => e.type === 'project' && events.push(e));
    ({ app, close } = await buildApp(studio));
  });
  afterAll(async () => {
    await close();
    await fx.cleanup();
  });

  const project = async () => (await app.inject({ url: `/api/projects/${id}` })).json();

  it('exposes rev and revs (plan rev null before the first save)', async () => {
    const p = await project();
    expect(p.rev).toBeNull();
    expect(p.revs).toEqual({ plan: null, words: expect.stringMatching(/^[0-9a-f]{12}$/), edl: expect.stringMatching(/^[0-9a-f]{12}$/) });
  });

  it('saves without a base revision as before; with the current one; refuses a stale one with the current plan', async () => {
    const p = await project();
    const first = await app.inject({ method: 'PUT', url: `/api/projects/${id}/plan`, payload: { ...p.plan, grade: 'natural' } });
    expect(first.statusCode).toBe(200);
    const rev = first.json().rev as number;
    expect(rev).toBe(2); // 1 = the plan as it was, 2 = this save

    const ok = await app.inject({ method: 'PUT', url: `/api/projects/${id}/plan`, headers: { 'if-match': `"${rev}"` }, payload: { ...first.json().plan, grade: 'cinematic' } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().rev).toBe(3);

    const stale = await app.inject({ method: 'PUT', url: `/api/projects/${id}/plan`, headers: { 'if-match': `"${rev}"` }, payload: { ...first.json().plan, grade: 'none' } });
    expect(stale.statusCode).toBe(409);
    const body = stale.json();
    expect(body).toMatchObject({ conflict: true, base_rev: 2, rev: 3 });
    expect(body.plan.grade).toBe('cinematic');
    expect(JSON.parse(await fs.readFile(planFile(), 'utf8')).grade).toBe('cinematic');

    // base_rev in the body works too and is never written into plan.json
    const viaBody = await app.inject({ method: 'PUT', url: `/api/projects/${id}/plan`, payload: { ...body.plan, grade: 'creator', base_rev: 3 } });
    expect(viaBody.statusCode).toBe(200);
    expect(JSON.parse(await fs.readFile(planFile(), 'utf8'))).not.toHaveProperty('base_rev');
    const etag = (await app.inject({ url: `/api/projects/${id}/plan` })).headers.etag;
    expect(etag).toBe('"4"');
  });

  it('catches an external plan.json write the watcher has not seen yet', async () => {
    const p = await project();
    const rev = p.rev as number;
    // the AI writes plan.json directly (no watcher in this test)
    const disk = JSON.parse(await fs.readFile(planFile(), 'utf8'));
    disk.effects.push({ fx: 'tap', start: 10, end: 11 });
    await fs.writeFile(planFile(), JSON.stringify(disk, null, 2));
    // the editor saves what it had
    const r = await app.inject({ method: 'PUT', url: `/api/projects/${id}/plan`, headers: { 'if-match': String(rev) }, payload: { ...p.plan, grade: 'none' } });
    expect(r.statusCode).toBe(409);
    expect(r.json().rev).toBe(rev + 1);
    expect(r.json().plan.effects.some((c: { fx: string }) => c.fx === 'tap')).toBe(true);
    const hist = (await app.inject({ url: `/api/projects/${id}/history` })).json();
    expect(hist.at(-1)).toMatchObject({ rev: rev + 1, source: 'file' });
    // the AI's clip survived; nothing of the stale save was written
    expect(JSON.parse(await fs.readFile(planFile(), 'utf8')).effects.some((c: { fx: string }) => c.fx === 'tap')).toBe(true);
    // clip routes honour If-Match too
    const add = await app.inject({ method: 'POST', url: `/api/projects/${id}/clips`, headers: { 'if-match': String(rev) }, payload: { fx: 'flash', start: 1 } });
    expect(add.statusCode).toBe(409);
    const add2 = await app.inject({ method: 'POST', url: `/api/projects/${id}/clips`, headers: { 'if-match': String(rev + 1) }, payload: { fx: 'flash', start: 1 } });
    expect(add2.statusCode).toBe(200);
  });

  it('words and edl use content revisions', async () => {
    const p = await project();
    const w1 = await app.inject({ method: 'PUT', url: `/api/projects/${id}/words`, payload: { words: [{ w: 'A', s: 0, e: 1 }], base_rev: p.revs.words } });
    expect(w1.statusCode).toBe(200);
    const newRev = w1.json().rev as string;
    expect(newRev).not.toBe(p.revs.words);
    const w2 = await app.inject({ method: 'PUT', url: `/api/projects/${id}/words`, headers: { 'if-match': `"${p.revs.words}"` }, payload: [{ w: 'B', s: 0, e: 1 }] });
    expect(w2.statusCode).toBe(409);
    expect(w2.json()).toMatchObject({ conflict: true, rev: newRev, words: [{ w: 'A', s: 0, e: 1 }] });

    const e1 = await app.inject({ method: 'PUT', url: `/api/projects/${id}/edl`, headers: { 'if-match': '"000000000000"' }, payload: { segments: [{ start: 0, end: 5 }] } });
    expect(e1.statusCode).toBe(409);
    expect(e1.json().edl.segments).toHaveLength(2);
    expect(JSON.parse(await fs.readFile(path.join(fx.dir, 'edl.json'), 'utf8')).segments).toHaveLength(2);
  });

  it('every project event carries rev and revs', () => {
    expect(events.length).toBeGreaterThan(3);
    for (const e of events) {
      expect(e).toHaveProperty('rev');
      expect(e.revs).toEqual(expect.objectContaining({ plan: expect.anything() }));
    }
    const wordsEvent = events.find((e) => e.changed === 'words')!;
    expect(wordsEvent.words![0]!.w).toBe('A');
  });

  it('MCP tools accept base_rev and report conflicts clearly', async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer(studio).connect(a);
    const client = new Client({ name: 't', version: '1' });
    await client.connect(b);
    const info = JSON.parse(((await client.callTool({ name: 'get_project', arguments: { id } })).content as { text: string }[])[0]!.text);
    expect(typeof info.rev).toBe('number');
    const bad = await client.callTool({ name: 'set_settings', arguments: { id, grade: 'none', base_rev: info.rev - 1 } });
    expect(bad.isError).toBe(true);
    const text = (bad.content as { text: string }[])[0]!.text;
    expect(text).toMatch(/conflict: the plan changed since rev/);
    expect(text).toContain(`"rev":${info.rev}`);
    const good = await client.callTool({ name: 'set_settings', arguments: { id, grade: 'none', base_rev: info.rev } });
    expect(good.isError).toBeFalsy();
    expect(JSON.parse(await fs.readFile(planFile(), 'utf8'))).not.toHaveProperty('base_rev');
    await client.close();
  });
});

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
import { nextVersionId, versionFinalName } from '../src/services/versions.js';
import { hasFfmpeg, makeFixture, makeVideo, type Fixture } from './helpers.js';

const readJ = async (f: string) => JSON.parse(await fs.readFile(f, 'utf8'));

describe('version helpers', () => {
  it('ids and final names', () => {
    expect(nextVersionId([{ id: 'a' }, { id: 'c' }])).toBe('b');
    expect(nextVersionId(Array.from({ length: 26 }, (_, i) => ({ id: String.fromCharCode(97 + i) })))).toBe('v27');
    expect(versionFinalName('bruto.proxy', 'c')).toBe('bruto_C_FINAL.mp4');
    expect(versionFinalName('clip', 'v27')).toBe('clip_V27_FINAL.mp4');
  });
});

describe('versions', () => {
  let fx: Fixture;
  let studio: Studio;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let id: string;
  const events: ProjectEvent[] = [];
  const f = (rel: string) => path.join(fx.dir, rel);

  beforeAll(async () => {
    fx = await makeFixture();
    if (hasFfmpeg) makeVideo(f('cut.mp4'));
    studio = new Studio(fx.cfg);
    id = (await studio.projects.scan())[0]!.id;
    studio.bus.on((e) => e.type === 'project' && events.push(e));
    ({ app, close } = await buildApp(studio));
  });
  afterAll(async () => {
    await close();
    await fx.cleanup();
  });

  it('a project without versions.json shows a virtual version "a" and reading writes nothing', async () => {
    const p = (await app.inject({ url: `/api/projects/${id}` })).json();
    expect(p.active).toBe('a');
    expect(p.versions).toHaveLength(1);
    expect(p.versions[0]).toMatchObject({ id: 'a', name: 'Version A', final: null, thumb_url: `/media/${id}/@thumb/a` });
    const list = (await app.inject({ url: '/api/projects' })).json();
    expect(list[0]).toMatchObject({ active: 'a', versions: [expect.objectContaining({ id: 'a' })] });
    await expect(fs.stat(f('versions.json'))).rejects.toThrow();
  });

  it('the first save migrates: plan.json becomes version a; saves write plan.json and versions/<active>.json', async () => {
    const before = await readJ(f('plan.json'));
    await app.inject({ method: 'POST', url: `/api/projects/${id}/clips`, payload: { fx: 'flash', start: 1, end: 1.2 } });
    const v = await readJ(f('versions.json'));
    expect(v).toMatchObject({ active: 'a', items: [expect.objectContaining({ id: 'a', name: 'Version A' })] });
    const plan = await readJ(f('plan.json'));
    expect(await readJ(f('versions/a.json'))).toEqual(plan);
    expect(plan.effects).toHaveLength(before.effects.length + 1);
    const hist = (await app.inject({ url: `/api/projects/${id}/history` })).json();
    expect(hist.at(-1).version).toBe('a');
  });

  it('duplicate, edit one, set the default; undo is per version', async () => {
    const created = await app.inject({ method: 'POST', url: `/api/projects/${id}/versions`, payload: { name: 'Short cut' } });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ id: 'b', name: 'Short cut', final: null });
    expect(await readJ(f('versions/b.json'))).toEqual(await readJ(f('plan.json')));
    expect((await readJ(f('versions.json'))).active).toBe('a');
    expect(events.some((e) => e.changed === 'versions' && e.versions!.items.length === 2)).toBe(true);

    // edit a: b stays as it was
    await app.inject({ method: 'PATCH', url: `/api/projects/${id}/settings`, payload: { grade: 'cinematic' } });
    expect((await readJ(f('versions/a.json'))).grade).toBe('cinematic');
    expect((await readJ(f('versions/b.json'))).grade).toBe('creator');

    // b becomes the default: plan.json is its plan now; no plan changed, so no history entry
    const act = (await app.inject({ method: 'POST', url: `/api/projects/${id}/versions/b/activate` })).json();
    expect(act).toMatchObject({ active: 'b', default: 'b' });
    expect((await readJ(f('plan.json'))).grade).toBe('creator');
    expect((await readJ(f('versions.json'))).active).toBe('b');
    expect((await readJ(f('versions/a.json'))).grade).toBe('cinematic');
    const histA = (await app.inject({ url: `/api/projects/${id}/history?version=a` })).json();
    expect(histA.every((r: { version?: string; source: string }) => r.version !== 'b' && r.source !== 'version')).toBe(true);
    const ev = events.at(-1)!;
    expect(ev).toMatchObject({ changed: 'versions', version: 'b', default: 'b' });

    // edit b (the default now), undo it: b goes back, a is not touched
    await app.inject({ method: 'PATCH', url: `/api/projects/${id}/settings`, payload: { grade: 'natural' } });
    expect((await readJ(f('versions/b.json'))).grade).toBe('natural');
    const u1 = (await app.inject({ method: 'POST', url: `/api/projects/${id}/undo` })).json();
    expect(u1).toMatchObject({ ok: true, version: 'b' });
    expect((await readJ(f('plan.json'))).grade).toBe('creator');
    expect((await readJ(f('versions/a.json'))).grade).toBe('cinematic');
    // undo in a (named): its own last edit, the default's plan.json stays
    const u2 = (await app.inject({ method: 'POST', url: `/api/projects/${id}/undo?version=a` })).json();
    expect(u2).toMatchObject({ ok: true, version: 'a' });
    expect((await readJ(f('versions/a.json'))).grade).toBe('creator');
    expect((await readJ(f('plan.json'))).grade).toBe('creator');
    expect((await readJ(f('versions.json'))).active).toBe('b');
    await app.inject({ method: 'POST', url: `/api/projects/${id}/redo?version=a` });
    expect((await readJ(f('versions/a.json'))).grade).toBe('cinematic');
    // back to a as the default for the next tests
    await app.inject({ method: 'POST', url: `/api/projects/${id}/versions/a/activate` });
    expect((await readJ(f('plan.json'))).grade).toBe('cinematic');
  });

  it('external plan.json edits are mirrored into the active version', async () => {
    const plan = await readJ(f('plan.json'));
    plan.loudness = 'social';
    await fs.writeFile(f('plan.json'), JSON.stringify(plan, null, 2));
    await studio.projects.externalChange(await studio.projects.resolve(id), f('plan.json'));
    expect((await readJ(f('versions/a.json'))).loudness).toBe('social');
  });

  it('rename, delete (switching away from an active one), ids never reused', async () => {
    const r = await app.inject({ method: 'PATCH', url: `/api/projects/${id}/versions/b`, payload: { name: '  Client v2  ' } });
    expect(r.json().name).toBe('Client v2');
    expect((await app.inject({ method: 'PATCH', url: `/api/projects/${id}/versions/zz`, payload: { name: 'x' } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/api/projects/${id}/versions`, payload: { from: 'nope' } })).statusCode).toBe(404);
    const c = (await app.inject({ method: 'POST', url: `/api/projects/${id}/versions`, payload: { from: 'b' } })).json();
    expect(c).toMatchObject({ id: 'c', name: 'Version C' });
    await app.inject({ method: 'POST', url: `/api/projects/${id}/versions/c/activate` });
    const del = (await app.inject({ method: 'DELETE', url: `/api/projects/${id}/versions/c` })).json();
    expect(del.active).toBe('a');
    expect(del.versions.map((v: { id: string }) => v.id)).toEqual(['a', 'b']);
    await expect(fs.stat(f('versions/c.json'))).rejects.toThrow();
    await app.inject({ method: 'DELETE', url: `/api/projects/${id}/versions/b` });
    // a deleted id is never handed out again (its final video may still sit next to the project)
    const d = (await app.inject({ method: 'POST', url: `/api/projects/${id}/versions`, payload: {} })).json();
    expect(d.id).toBe('d');
    expect((await readJ(f('versions.json'))).retired).toEqual(expect.arrayContaining(['b', 'c']));
    await app.inject({ method: 'DELETE', url: `/api/projects/${id}/versions/d` });
  });

  it('serves each version\'s final and a thumbnail', async () => {
    await fs.writeFile(path.join(fx.root, 'clip_A_FINAL.mp4'), 'final-a');
    const p = (await app.inject({ url: `/api/projects/${id}` })).json();
    expect(p.versions[0].final_url).toMatch(new RegExp(`^/media/${id}/@final/a\\?v=`));
    expect((await app.inject({ url: `/media/${id}/@final/a` })).body).toBe('final-a');
    expect((await app.inject({ url: `/media/${id}/@final` })).body).toBe('final-a');
    expect(p.media.final).toContain(`/media/${id}/@final/a?v=`);
    expect((await app.inject({ url: `/media/${id}/@final/zz` })).statusCode).toBe(404);
    expect([400, 403]).toContain((await app.inject({ url: `/media/${id}/@final/..%2F..` })).statusCode);
    expect((await app.inject({ url: `/media/${id}/@final/A%20B` })).statusCode).toBe(400);
    if (hasFfmpeg) {
      const t = await app.inject({ url: `/media/${id}/@thumb/a` });
      expect(t.statusCode).toBe(200);
      expect(t.headers['content-type']).toBe('image/jpeg');
      // the cut thumbnail lives in the server state dir, not in the project
      await expect(fs.stat(f('versions/a.jpg'))).rejects.toThrow();
    }
  });

  it('MCP version tools', async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer(studio).connect(a);
    const client = new Client({ name: 't', version: '1' });
    await client.connect(b);
    const call = async (name: string, args: Record<string, unknown>) => {
      const r = await client.callTool({ name, arguments: args });
      expect(r.isError, name).toBeFalsy();
      return JSON.parse((r.content as { text: string }[])[0]!.text);
    };
    expect((await call('list_versions', { id })).active).toBe('a');
    const v = await call('create_version', { id, name: 'AI try' });
    expect((await call('activate_version', { id, version: v.id })).active).toBe(v.id);
    expect((await call('rename_version', { id, version: v.id, name: 'AI try 2' })).name).toBe('AI try 2');
    expect((await call('get_project', { id })).default_version).toBe(v.id);
    expect((await call('delete_version', { id, version: v.id })).active).toBe('a');
    await client.close();
  });
});

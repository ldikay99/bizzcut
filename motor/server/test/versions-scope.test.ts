// Each client works on the version it names (X-Reel-Version / ?version= / MCP `version`): opening or editing one
// version never changes what another client edits, renders or exports (the 2026-10-28 incident: a tab reloading
// with ?version=a switched the shared active version and an AI's edits of D landed in A).
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { createMcpServer } from '../src/mcp/server.js';
import type { ProjectEvent } from '../src/services/events.js';
import { History } from '../src/services/history.js';
import { Studio } from '../src/services/studio.js';
import { withVersion } from '../src/services/versionScope.js';
import type { Plan } from '../src/types.js';
import { makeFixture, serverPath, type Fixture } from './helpers.js';

const readJ = async (f: string) => JSON.parse(await fs.readFile(serverPath(fx.cfg, f), 'utf8'));
const labels = (p: { effects: unknown[] }) => (p.effects as { _label?: string }[]).map((c) => c._label).filter(Boolean);

let fx: Fixture;
let studio: Studio;
let app: FastifyInstance;
let close: () => Promise<void>;
let id: string;
const events: ProjectEvent[] = [];
const f = (rel: string) => path.join(fx.dir, rel);
const V = (v: string) => ({ 'x-reel-version': v });

/** The engine stand-in: the "video" it writes is the plan it was given, so a test can see which plan was rendered. */
function fakeEngine(s: Studio) {
  const runs: { cmd: string; plan: Plan; out: string }[] = [];
  (s.engine as unknown as { run: unknown }).run = async (cmd: string, args: string[]) => {
    if (args[0] === '--presets') return { ok: false, code: 1, result: {}, error: 'no presets', detail: null, jsonMode: true, canceled: false };
    const plan = JSON.parse(await fs.readFile(args[1]!, 'utf8')) as Plan;
    runs.push({ cmd, plan, out: args[2]! });
    await fs.mkdir(path.dirname(args[2]!), { recursive: true });
    await fs.writeFile(args[2]!, JSON.stringify(plan));
    return { ok: true, code: 0, result: {}, error: null, detail: null, jsonMode: true, canceled: false };
  };
  return runs;
}

beforeEach(async () => {
  fx = await makeFixture();
  studio = new Studio(fx.cfg);
  id = (await studio.projects.scan())[0]!.id;
  events.length = 0;
  studio.bus.on((e) => e.type === 'project' && events.push(e));
  ({ app, close } = await buildApp(studio));
  // a second version b (a stays the default)
  expect((await app.inject({ method: 'POST', url: `/api/projects/${id}/versions`, payload: { name: 'Laura B' } })).json().id).toBe('b');
});
afterEach(async () => {
  await close();
  await studio.close();
  await fx.cleanup();
});

describe('versions per client', () => {
  it('two clients on different versions saving at the same time never cross', async () => {
    const add = (v: string, i: number) =>
      app.inject({ method: 'POST', url: `/api/projects/${id}/clips`, headers: V(v), payload: { fx: 'flash', start: 1 + i * 0.5, end: 1.2 + i * 0.5, _label: `${v.toUpperCase()}${i}` } });
    const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => [add('a', i), add('b', i)]).flat());
    expect(rs.every((r) => r.statusCode === 200)).toBe(true);
    const a = await readJ(f('versions/a.json'));
    const b = await readJ(f('versions/b.json'));
    expect(labels(a).sort()).toEqual(Array.from({ length: 8 }, (_, i) => `A${i}`).sort());
    expect(labels(b).sort()).toEqual(Array.from({ length: 8 }, (_, i) => `B${i}`).sort());
    // plan.json is the default version's plan
    expect(await readJ(f('plan.json'))).toEqual(a);
    expect((await readJ(f('versions.json'))).active).toBe('a');
    // every event names the version whose plan it carries
    for (const e of events.filter((x) => x.changed === 'plan')) expect(labels(e.plan!).every((l) => l!.startsWith(e.version.toUpperCase()))).toBe(true);
  });

  it('whole-plan saves with base revisions: each version has its own revision (no false conflicts, real ones caught)', async () => {
    const get = async (v: string) => {
      const r = await app.inject({ url: `/api/projects/${id}/plan?version=${v}` });
      return { plan: r.json() as Plan, rev: String(r.headers.etag).replace(/"/g, '') };
    };
    const put = (v: string, plan: Plan, rev: string) =>
      app.inject({ method: 'PUT', url: `/api/projects/${id}/plan`, headers: { ...V(v), 'if-match': `"${rev}"`, 'x-reel-source': 'editor' }, payload: plan });
    const a0 = await get('a');
    const b0 = await get('b');
    // A saves twice; B's save based on what B read is still fine
    expect((await put('a', { ...a0.plan, grade: 'cinematic' }, a0.rev)).statusCode).toBe(200);
    const a1 = await get('a');
    expect((await put('a', { ...a1.plan, grade: 'natural' }, a1.rev)).statusCode).toBe(200);
    const rb = await put('b', { ...b0.plan, loudness: 'social' }, b0.rev);
    expect(rb.statusCode).toBe(200);
    expect(rb.json().version).toBe('b');
    expect((await readJ(f('versions/b.json'))).loudness).toBe('social');
    expect((await readJ(f('versions/b.json'))).grade).toBe('creator');
    expect((await readJ(f('versions/a.json'))).grade).toBe('natural');
    // a second B tab still on the old revision of B: a real conflict, with B's plan
    const stale = await put('b', { ...b0.plan, grade: 'none' }, b0.rev);
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ conflict: true, version: 'b', plan: expect.objectContaining({ loudness: 'social' }) });
  });

  it('opening ?version=b in one tab does not change what another tab saves', async () => {
    // tab 1 opens version b
    const p = (await app.inject({ url: `/api/projects/${id}?version=b` })).json();
    expect(p).toMatchObject({ version: 'b', default: 'a', active: 'a' });
    expect((await readJ(f('versions.json'))).active).toBe('a');
    // tab 2 (on a, or naming no version) saves: it lands in a
    await app.inject({ method: 'PATCH', url: `/api/projects/${id}/settings`, headers: V('a'), payload: { grade: 'cinematic' } });
    await app.inject({ method: 'PATCH', url: `/api/projects/${id}/settings`, payload: { loudness: 'social' } });
    expect(await readJ(f('versions/a.json'))).toMatchObject({ grade: 'cinematic', loudness: 'social' });
    expect(await readJ(f('versions/b.json'))).toMatchObject({ grade: 'creator', loudness: 'loud' });
    // tab 1 saves b: a untouched
    await app.inject({ method: 'PATCH', url: `/api/projects/${id}/settings`, headers: V('b'), payload: { grade: 'none' } });
    expect((await readJ(f('versions/a.json'))).grade).toBe('cinematic');
    expect((await readJ(f('plan.json'))).grade).toBe('cinematic');
    expect(events.at(-1)).toMatchObject({ changed: 'plan', version: 'b', default: 'a' });
    // the project detail of each version is its own
    expect((await app.inject({ url: `/api/projects/${id}`, headers: V('b') })).json().plan.grade).toBe('none');
    expect((await app.inject({ url: `/api/projects/${id}` })).json().plan.grade).toBe('cinematic');
    // an unknown or malformed version is refused, nothing written
    expect((await app.inject({ method: 'PATCH', url: `/api/projects/${id}/settings`, headers: V('zz'), payload: { grade: 'none' } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'PATCH', url: `/api/projects/${id}/settings?version=..%2F`, payload: { grade: 'none' } })).statusCode).toBe(400);
    expect((await readJ(f('versions/a.json'))).grade).toBe('cinematic');
    // documented on every project route
    const doc = (await app.inject({ url: '/api/openapi.json' })).json();
    for (const [p, m] of [['/api/projects/{id}/plan', 'put'], ['/api/projects/{id}/export', 'post'], ['/api/projects/{id}/undo', 'post']] as const) {
      expect(doc.paths[p][m].parameters.some((x: { name: string; in: string }) => x.name === 'version' && x.in === 'query'), p).toBe(true);
    }
  });

  it('setting the default changes what opens without a version, not what a named client edits', async () => {
    await app.inject({ method: 'POST', url: `/api/projects/${id}/versions/b/activate` });
    expect((await readJ(f('versions.json'))).active).toBe('b');
    expect(await readJ(f('plan.json'))).toEqual(await readJ(f('versions/b.json')));
    // the client on a keeps editing a
    await app.inject({ method: 'PATCH', url: `/api/projects/${id}/settings`, headers: V('a'), payload: { grade: 'cinematic' } });
    expect((await readJ(f('versions/a.json'))).grade).toBe('cinematic');
    expect((await readJ(f('plan.json'))).grade).toBe('creator');
    const list = (await app.inject({ url: `/api/projects` })).json();
    expect(list[0]).toMatchObject({ active: 'b', default: 'b' });
  });

  it('history, undo and redo are per version', async () => {
    const set = (v: string, grade: string) => app.inject({ method: 'PATCH', url: `/api/projects/${id}/settings`, headers: V(v), payload: { grade } });
    await set('a', 'cinematic');
    await set('b', 'natural');
    await set('a', 'none');
    await set('b', 'cinematic');
    const ha = (await app.inject({ url: `/api/projects/${id}/history`, headers: V('a') })).json();
    const hb = (await app.inject({ url: `/api/projects/${id}/history?version=b` })).json();
    expect(ha.every((r: { version: string }) => r.version === 'a')).toBe(true);
    expect(hb.every((r: { version: string }) => r.version === 'b')).toBe(true);
    // undo in a: a goes back one step (none -> cinematic); b keeps its last edit
    const u = (await app.inject({ method: 'POST', url: `/api/projects/${id}/undo`, headers: V('a') })).json();
    expect(u).toMatchObject({ ok: true, version: 'a' });
    expect((await readJ(f('versions/a.json'))).grade).toBe('cinematic');
    expect((await readJ(f('versions/b.json'))).grade).toBe('cinematic');
    // undo in b twice: back to what b was copied from
    await app.inject({ method: 'POST', url: `/api/projects/${id}/undo`, headers: V('b') });
    expect((await readJ(f('versions/b.json'))).grade).toBe('natural');
    await app.inject({ method: 'POST', url: `/api/projects/${id}/undo`, headers: V('b') });
    expect((await readJ(f('versions/b.json'))).grade).toBe('creator');
    expect((await readJ(f('versions/a.json'))).grade).toBe('cinematic');
    // redo in a
    await app.inject({ method: 'POST', url: `/api/projects/${id}/redo`, headers: V('a') });
    expect((await readJ(f('versions/a.json'))).grade).toBe('none');
    expect((await readJ(f('plan.json'))).grade).toBe('none');
    // the history state of the detail is the version's own
    const pb = (await app.inject({ url: `/api/projects/${id}`, headers: V('b') })).json();
    expect(pb.history).toMatchObject({ canRedo: true });
    expect(pb.rev).not.toBe((await app.inject({ url: `/api/projects/${id}` })).json().rev);
  });

  it('undoing a plan edit of one version does not roll back a cut edit made since in another', async () => {
    await app.inject({ method: 'PATCH', url: `/api/projects/${id}/settings`, headers: V('a'), payload: { grade: 'cinematic' } });
    const edl = { segments: [{ start: 0, end: 5 }], fps: 30, audio: 'voice' };
    const r = await app.inject({ method: 'PUT', url: `/api/projects/${id}/edl`, headers: V('b'), payload: edl });
    expect(r.statusCode).toBe(202);
    await app.inject({ method: 'POST', url: `/api/projects/${id}/undo`, headers: V('a') });
    expect((await readJ(f('versions/a.json'))).grade).toBe('creator');
    expect((await readJ(f('edl.json'))).segments).toEqual([{ start: 0, end: 5 }]);
    // undoing the cut edit in b brings the old pieces back
    await app.inject({ method: 'POST', url: `/api/projects/${id}/undo`, headers: V('b') });
    expect((await readJ(f('edl.json'))).segments).toHaveLength(2);
  });

  it('MCP: a tool call with version edits, reads and undoes that version only', async () => {
    const [ta, tb] = InMemoryTransport.createLinkedPair();
    await createMcpServer(studio).connect(ta);
    const client = new Client({ name: 't', version: '1' });
    await client.connect(tb);
    const call = async (name: string, args: Record<string, unknown>) => {
      const r = await client.callTool({ name, arguments: args });
      return { error: !!r.isError, text: (r.content as { text: string }[])[0]!.text };
    };
    const tools = (await client.listTools()).tools;
    const ec = tools.find((t) => t.name === 'edit_clips')!;
    expect((ec.inputSchema.properties as Record<string, { description?: string }>).version?.description).toMatch(/version this call works on/);
    expect((tools.find((t) => t.name === 'render')!.inputSchema.properties as Record<string, unknown>).version).toBeDefined();
    expect((tools.find((t) => t.name === 'list_pieces')!.inputSchema.properties as Record<string, unknown>).version).toBeDefined();

    const r = await call('edit_clips', { id, version: 'b', ops: [{ op: 'add', fx: 'flash', start: 2, end: 2.2, _label: 'from the AI' }] });
    expect(r.error, r.text).toBe(false);
    expect(labels(await readJ(f('versions/b.json')))).toEqual(['from the AI']);
    expect(labels(await readJ(f('versions/a.json')))).toEqual([]);
    expect(labels(await readJ(f('plan.json')))).toEqual([]);
    // meanwhile a tab opens version a (the old bug: that switched what the AI edited)
    await app.inject({ url: `/api/projects/${id}?version=a` });
    await call('set_settings', { id, version: 'b', grade: 'natural' });
    expect((await readJ(f('versions/b.json'))).grade).toBe('natural');
    expect((await readJ(f('versions/a.json'))).grade).toBe('creator');
    expect(labels(JSON.parse((await call('get_plan', { id, version: 'b' })).text))).toEqual(['from the AI']);
    expect(JSON.parse((await call('get_project', { id, version: 'b' })).text)).toMatchObject({ version: 'b', default_version: 'a' });
    await call('undo', { id, version: 'b' });
    expect((await readJ(f('versions/b.json'))).grade).toBe('creator');
    // without version: the default
    await call('set_settings', { id, loudness: 'social' });
    expect((await readJ(f('versions/a.json'))).loudness).toBe('social');
    expect((await readJ(f('versions/b.json'))).loudness).toBe('loud');
    const bad = await call('set_settings', { id, version: 'q', grade: 'none' });
    expect(bad.error).toBe(true);
    expect(bad.text).toMatch(/version q not found/);
    await client.close();
  });

  it('render and export of b while a is the default write b (its plan, its file names)', async () => {
    const runs = fakeEngine(studio);
    await app.inject({ method: 'PATCH', url: `/api/projects/${id}/settings`, headers: V('b'), payload: { grade: 'natural' } });
    await app.inject({ method: 'PATCH', url: `/api/projects/${id}/settings`, headers: V('a'), payload: { grade: 'cinematic' } });
    const rj = (await app.inject({ method: 'POST', url: `/api/projects/${id}/render`, headers: V('b') })).json();
    expect(rj.version).toBe('b');
    // a render of a queued right after is its own job (not joined to b's)
    const ra = (await app.inject({ method: 'POST', url: `/api/projects/${id}/render?version=a` })).json();
    expect(ra.id).not.toBe(rj.id);
    // someone makes b the default while the renders wait: each still renders the version it was queued for
    await app.inject({ method: 'POST', url: `/api/projects/${id}/versions/b/activate` });
    expect((await readJ(f('versions.json'))).active).toBe('b');
    const done = await studio.jobs.wait(rj.id);
    expect(done.state, done.error ?? '').toBe('done');
    expect(done.result).toMatchObject({ version: 'b' });
    const finalB = path.join(fx.root, 'clip_B_FINAL.mp4');
    expect((await readJ(finalB)).grade).toBe('natural');
    expect((await studio.jobs.wait(ra.id)).state).toBe('done');
    expect((await readJ(path.join(fx.root, 'clip_A_FINAL.mp4'))).grade).toBe('cinematic');
    expect((await readJ(f('versions.json'))).items.find((i: { id: string }) => i.id === 'b').final).toMatch(/clip_B_FINAL\.mp4$/);
    // export of b
    const ej = (await app.inject({ method: 'POST', url: `/api/projects/${id}/export`, headers: V('b'), payload: { preset: 'reels-1080' } })).json();
    const ed = await studio.jobs.wait(ej.id);
    expect(ed.state, ed.error ?? '').toBe('done');
    const out = path.join(fx.root, 'exports', 'clip_B_reels-1080.mp4');
    expect((await readJ(out)).grade).toBe('natural');
    expect(runs.map((x) => x.plan.grade)).toEqual(['natural', 'cinematic', 'natural']);
    // the detail of b points at b's final
    expect((await app.inject({ url: `/api/projects/${id}`, headers: V('b') })).json().media.final).toContain(`/@final/b?v=`);
  });

  it('stills and previews are per version', async () => {
    const runs = fakeEngine(studio);
    await app.inject({ method: 'PATCH', url: `/api/projects/${id}/settings`, headers: V('b'), payload: { grade: 'natural' } });
    const [sa, sb] = await Promise.all([
      app.inject({ method: 'POST', url: `/api/projects/${id}/still`, headers: V('a'), payload: { t: 1 } }),
      app.inject({ method: 'POST', url: `/api/projects/${id}/still`, headers: V('b'), payload: { t: 1 } }),
    ]);
    expect(sa.json().url).not.toBe(sb.json().url);
    expect((await readJ(sb.json().file)).grade).toBe('natural');
    expect((await readJ(sa.json().file)).grade).toBe('creator');
    // a preview of b does not cancel the preview of a
    const pa = (await app.inject({ method: 'POST', url: `/api/projects/${id}/preview`, headers: V('a') })).json();
    const pb = (await app.inject({ method: 'POST', url: `/api/projects/${id}/preview`, headers: V('b') })).json();
    expect((await studio.jobs.wait(pa.id)).state).toBe('done');
    expect((await studio.jobs.wait(pb.id)).state).toBe('done');
    expect((await readJ(f('renders/preview_b.mp4'))).grade).toBe('natural');
    expect((await app.inject({ url: `/api/projects/${id}`, headers: V('b') })).json().media.preview).toContain('preview_b.mp4');
    expect(runs.length).toBe(4);
  });

  it('a job keeps its own version scope, never the one of the request that woke the queue', async () => {
    const seen: (string | undefined)[] = [];
    const { scopedVersion } = await import('../src/services/versionScope.js');
    const j1 = withVersion('b', () => studio.jobs.submit({ kind: 'still', project: 'p', key: '1', version: 'b', run: async () => void seen.push(scopedVersion()) }));
    const j2 = withVersion('b', () => studio.jobs.submit({ kind: 'still', project: 'p', key: '2', run: async () => void seen.push(scopedVersion()) }));
    await studio.jobs.wait(j1.id);
    await studio.jobs.wait(j2.id);
    expect(seen.sort()).toEqual(['b', undefined].sort());
  });
});

describe('History lanes', () => {
  const plan = (grade: string): Plan => ({ version: 2, grade, effects: [] });

  it('an old single-lane history is split per version on first use', async () => {
    // written the old way: one lane for every version (a, a, switch to b, b, b)
    const h = new History(fx.dir);
    const tags = ['a', 'a', 'b', 'b', 'b'];
    for (const [i, g] of ['a1', 'a2', 'b0', 'b1', 'b2'].entries()) await h.record(plan(g), { summary: g, source: i === 2 ? 'version' : 'api' });
    const file = path.join(fx.dir, 'history', 'index.json');
    const old = await readJ(file);
    old.revs.forEach((r: { version?: string }, i: number) => (r.version = tags[i]));
    expect(old.lanes).toBeUndefined();
    await fs.writeFile(file, JSON.stringify(old));
    const h2 = new History(fx.dir);
    const lb = { version: 'b', def: 'b' };
    const la = { version: 'a', def: 'b' };
    expect((await h2.state(lb)).cursor).toBe(5);
    expect((await h2.state(la)).cursor).toBe(2);
    expect((await h2.undo(lb))!.plan.grade).toBe('b1');
    // the "switch" entry was not an edit of b: undo goes past it... to nothing older in b
    expect(await h2.undo(lb)).toBeNull();
    expect((await h2.undo(la))!.plan.grade).toBe('a1');
    expect((await h2.redo(lb))!.plan.grade).toBe('b2');
    // persisted: top-level pointers follow the default version's lane (what older servers read)
    const idx = await readJ(path.join(fx.dir, 'history', 'index.json'));
    expect(idx.cursor).toBe(5);
    expect(Object.keys(idx.lanes).sort()).toEqual(['a', 'b']);
  });
});

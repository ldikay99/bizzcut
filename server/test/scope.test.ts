// MCP security model (services/scope.ts, services/netguard.ts): a connected model only edits its project - never an
// original video, another project, the server's files or its network.
import { mkdtempSync, promises as fs } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { createMcpServer } from '../src/mcp/server.js';
import { addAsset } from '../src/services/assist.js';
import { checkUrl, fetchPublic, isBlockedAddress } from '../src/services/netguard.js';
import { assertSafeOutput, buildMediaScope, mcpActor, mcpActorFor, OWNER_ACTOR, parseScope, type Actor } from '../src/services/scope.js';
import { Studio } from '../src/services/studio.js';
import { parseMcpTokens } from '../src/config.js';
import { CATALOG, PNG, TIMELINE, WORDS } from './ai-helpers.js';
import { makeFixture, SAMPLE_TIMELINE, serverPath, type Fixture } from './helpers.js';

interface Res {
  isError?: boolean;
  text: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
}

async function connect(studio: Studio, actor?: Actor) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createMcpServer(studio, actor).connect(a);
  const client = new Client({ name: 'scope-test', version: '1' });
  await client.connect(b);
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<Res> => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { type: string; text?: string }[] };
    const text = r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
    let data: unknown = null;
    try {
      data = JSON.parse(r.content.find((c) => c.type === 'text')?.text ?? 'null');
    } catch {
      /* an error message */
    }
    return { isError: r.isError, text, data };
  };
  return { client, call };
}

/** a second project `<name>.studio` next to `<name>.mp4` in `dir` (cut, timeline, plan) */
async function addProject(dir: string, name: string) {
  await fs.mkdir(path.join(dir, `${name}.studio`, 'renders'), { recursive: true });
  await fs.writeFile(path.join(dir, `${name}.mp4`), 'source bytes');
  await fs.writeFile(path.join(dir, `${name}.studio`, 'cut.mp4'), 'cut');
  await fs.writeFile(path.join(dir, `${name}.studio`, 'cut.timeline.json'), JSON.stringify(SAMPLE_TIMELINE));
  await fs.writeFile(path.join(dir, `${name}.studio`, 'analysis.json'), JSON.stringify({ duration: 12.4, probe: { w: 540, h: 960, fps: 30 }, words: [] }));
  await fs.writeFile(path.join(dir, `${name}.studio`, 'plan.json'), JSON.stringify({ effects: [] }));
  return path.join(dir, `${name}.studio`);
}

const link = (target: string, at: string) => fs.symlink(target, at, process.platform === 'win32' ? 'junction' : 'dir');

describe('scope: parsing, actors, tokens', () => {
  it('parses scopes and MCP tokens', () => {
    expect(parseScope('')).toBe('*');
    expect(parseScope('*')).toBe('*');
    expect([...(parseScope('a-1, b-2;../x') as Set<string>)]).toEqual(['a-1', 'b-2']);
    const toks = parseMcpTokens('short=a;0123456789abcdef0123=p-1,p-2;fedcba9876543210fedc');
    expect([...toks.keys()]).toEqual(['0123456789abcdef0123', 'fedcba9876543210fedc']);
    expect(toks.get('fedcba9876543210fedc')).toBe('*');
    const cfg = { mcpProjects: 'p-1,p-3', mcpTokens: toks };
    expect([...(mcpActorFor(cfg).projects as Set<string>)]).toEqual(['p-1', 'p-3']);
    expect([...(mcpActorFor(cfg, { token: '0123456789abcdef0123' }).projects as Set<string>)]).toEqual(['p-1', 'p-2']);
    // a header narrows, never widens
    expect([...(mcpActorFor(cfg, { token: '0123456789abcdef0123', header: 'p-2,p-9' }).projects as Set<string>)]).toEqual(['p-2']);
    expect(mcpActorFor({}).admin).toBe(false);
    expect(mcpActorFor({}).strictMedia).toBe(true);
  });
});

describe('scope: open_project only opens projects in scope or videos in the media folders', () => {
  let fx: Fixture;
  let studio: Studio;
  let outside: string;
  let id: string;

  beforeEach(async () => {
    fx = await makeFixture();
    outside = mkdtempSync(path.join(os.tmpdir(), 'reel-outside-'));
    await fs.writeFile(path.join(outside, 'secret.mp4'), 'private video');
    studio = new Studio(fx.cfg);
    id = (await studio.projects.scan())[0]!.id;
  });
  afterEach(async () => {
    await studio.close();
    await fx.cleanup();
    await fs.rm(outside, { recursive: true, force: true });
  });

  it('by id, or a video inside the media roots', async () => {
    const { call, client } = await connect(studio);
    expect((await call('open_project', { source: id })).data).toMatchObject({ id, created: false });
    expect((await call('open_project', { source: fx.video })).data).toMatchObject({ id, created: false });
    await client.close();
  });

  it('refuses .., absolute paths outside the roots and junction / symlink escapes', async () => {
    const { call, client } = await connect(studio);
    const dots = await call('open_project', { source: `${fx.root}/../${path.basename(outside)}/secret.mp4` });
    expect(dots.isError).toBe(true);
    expect(dots.text).toContain('..');
    const abs = await call('open_project', { source: path.join(outside, 'secret.mp4') });
    expect(abs.isError).toBe(true);
    expect(abs.text).toContain('only videos inside the media folders');
    await link(outside, path.join(fx.root, 'escape'));
    const esc = await call('open_project', { source: path.join(fx.root, 'escape', 'secret.mp4') });
    expect(esc.isError).toBe(true);
    expect(esc.text).toContain('only videos inside the media folders');
    const rel = await call('open_project', { source: 'secret.mp4' });
    expect(rel.isError).toBe(true);
    // nothing was created next to the outside video, the registry of outside projects is untouched
    expect(await fs.readdir(outside)).toEqual(['secret.mp4']);
    expect(await fs.stat(path.join(fx.cfg.stateDir, 'projects.json')).catch(() => null)).toBeNull();
    await client.close();
  });

  it('a session bound to another project cannot open or reach this one', async () => {
    const { call, client } = await connect(studio, mcpActor({ projects: new Set(['other-00000000']) }));
    expect((await call('list_projects')).data).toEqual([]);
    for (const [tool, args] of [
      ['open_project', { source: fx.video }],
      ['open_project', { source: id }],
      ['get_plan', { id }],
      ['set_plan', { id, plan: { effects: [] } }],
      ['delete_project', { id }],
    ] as const) {
      const r = await call(tool, args);
      expect(r.isError, tool).toBe(true);
      expect(r.text, tool).toContain('not found');
    }
    await expect(client.readResource({ uri: `project://${id}/plan` })).rejects.toThrow();
    expect((await client.listResources()).resources.filter((r) => r.uri.startsWith('project://'))).toEqual([]);
    await client.close();
  });

  it('the owner (editor, CLI) still opens any path', async () => {
    const { call, client } = await connect(studio, OWNER_ACTOR);
    const r = await call('open_project', { source: path.join(outside, 'secret.mp4') });
    // created (the engine is missing in tests, the job fails later) - the point is that the owner is not refused
    expect(r.isError).toBeFalsy();
    expect(r.data.created).toBe(true);
    await studio.jobs.wait(r.data.job.jobId);
    await client.close();
  });
});

describe('scope: add_asset copies only allowed files, downloads only public servers', () => {
  let fx: Fixture;
  let studio: Studio;
  let outside: string;
  let id: string;

  beforeEach(async () => {
    fx = await makeFixture();
    outside = mkdtempSync(path.join(os.tmpdir(), 'reel-outside-'));
    await fs.writeFile(path.join(outside, 'secret.png'), Buffer.from(PNG, 'base64'));
    studio = new Studio(fx.cfg);
    id = (await studio.projects.scan())[0]!.id;
  });
  afterEach(async () => {
    await studio.close();
    await fx.cleanup();
    await fs.rm(outside, { recursive: true, force: true });
  });

  it('path: inside the media roots is copied (the original stays as it is); outside, .., junctions, state and non-media are refused', async () => {
    const { call, client } = await connect(studio);
    const mine = path.join(fx.root, 'logo.png');
    await fs.writeFile(mine, Buffer.from(PNG, 'base64'));
    const ok = (await call('add_asset', { id, path: mine })).data;
    expect(serverPath(fx.cfg, ok.path)).toBe(path.join(fx.dir, 'assets', 'logo.png').replace(/\\/g, '/'));
    expect(ok.path).toBe('media:/clip.studio/assets/logo.png');
    expect(await fs.readFile(mine)).toEqual(Buffer.from(PNG, 'base64'));
    // a copy, not a link to the original
    await fs.writeFile(serverPath(fx.cfg, ok.path), 'changed');
    expect(await fs.readFile(mine)).toEqual(Buffer.from(PNG, 'base64'));

    const abs = await call('add_asset', { id, path: path.join(outside, 'secret.png') });
    expect(abs.isError).toBe(true);
    expect(abs.text).toContain('outside the media folders');
    const dots = await call('add_asset', { id, path: `${fx.root}/../${path.basename(outside)}/secret.png` });
    expect(dots.isError).toBe(true);
    expect(dots.text).toContain('..');
    await link(outside, path.join(fx.root, 'escape'));
    const esc = await call('add_asset', { id, path: path.join(fx.root, 'escape', 'secret.png') });
    expect(esc.isError).toBe(true);
    expect(esc.text).toContain('outside the media folders');
    await fs.mkdir(fx.cfg.stateDir, { recursive: true });
    await fs.writeFile(path.join(fx.cfg.stateDir, 'state.png'), 'x');
    const state = await call('add_asset', { id, path: path.join(fx.cfg.stateDir, 'state.png') });
    expect(state.isError).toBe(true);
    // a name cannot turn another file type into an image
    await fs.writeFile(path.join(fx.root, 'notes.txt'), 'private notes');
    const txt = await call('add_asset', { id, path: path.join(fx.root, 'notes.txt'), name: 'notes.png' });
    expect(txt.isError).toBe(true);
    expect(txt.text).toContain('cannot be added');
    expect((await fs.readdir(path.join(fx.dir, 'assets'))).filter((n) => !n.startsWith('.')).sort()).toEqual(['logo.png']);
    await client.close();
  });

  it('path: a session bound to one project copies only from that project', async () => {
    const { call, client } = await connect(studio, mcpActor({ projects: new Set([id]) }));
    await fs.writeFile(path.join(fx.root, 'logo.png'), Buffer.from(PNG, 'base64'));
    expect((await call('add_asset', { id, path: path.join(fx.root, 'logo.png') })).isError).toBe(true);
    await fs.writeFile(path.join(fx.dir, 'own.png'), Buffer.from(PNG, 'base64'));
    expect((await call('add_asset', { id, path: path.join(fx.dir, 'own.png') })).isError).toBeFalsy();
    await client.close();
  });

  it('data: base64 still works, with a size limit', async () => {
    const { call, client } = await connect(studio);
    expect((await call('add_asset', { id, data: PNG, name: 'a.png' })).data.kind).toBe('image');
    const big = await call('add_asset', { id, data: 'A'.repeat(60 * 1024 * 1024), name: 'big.png' });
    expect(big.isError).toBe(true);
    expect(big.text).toContain('too large');
    await client.close();
  });

  it('url: loopback, private, link-local / metadata, IPv6 loopback, local names and other schemes are refused before connecting', async () => {
    const { call, client } = await connect(studio);
    for (const url of [
      'http://127.0.0.1/x.png',
      'http://127.1/x.png',
      'http://2130706433/x.png',
      'http://169.254.169.254/latest/meta-data/',
      'http://10.0.0.8/x.png',
      'http://172.16.3.4/x.png',
      'http://192.168.1.1/x.png',
      'http://100.64.0.1/x.png',
      'http://0.0.0.0/x.png',
      'http://[::1]/x.png',
      'http://[::ffff:127.0.0.1]/x.png',
      'http://[::ffff:a9fe:a9fe]/x.png',
      'http://[fd00::1]/x.png',
      'http://[fe80::1]/x.png',
      'http://localhost/x.png',
      'http://metadata.google.internal/computeMetadata/v1/',
      'file:///etc/passwd',
      'ftp://example.com/x.png',
      'http://user:pw@example.com/x.png',
    ]) {
      const r = await call('add_asset', { id, url, name: 'x.png' });
      expect(r.isError, url).toBe(true);
      expect(r.text, url).toMatch(/refused|only http|user name|not a url/);
    }
    expect(await fs.stat(path.join(fx.dir, 'assets')).catch(() => null)).toBeNull();
    await client.close();
  });

  it('url: a name that resolves to a private address is refused (every address is checked)', async () => {
    const lookup = async (h: string) =>
      h === 'evil.test' ? [{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.5', family: 4 }] : h === 'six.test' ? [{ address: '::1', family: 6 }] : [];
    await expect(addAsset(studio, id, { url: 'http://evil.test/x.png' }, { actor: mcpActor(), fetch: { maxBytes: 1e6, lookup } })).rejects.toThrow(/10\.0\.0\.5/);
    await expect(addAsset(studio, id, { url: 'http://six.test/x.png' }, { actor: mcpActor(), fetch: { maxBytes: 1e6, lookup } })).rejects.toThrow(/::1/);
  });
});

describe('netguard: redirects, types and sizes', () => {
  let server: http.Server;
  let port: number;
  // the test server is on loopback: only its exact address is let through, everything else follows the real policy
  const blocked = (ip: string) => ip !== '127.0.0.1' && isBlockedAddress(ip);
  const lookup = async (h: string) => (h === 'public.test' ? [{ address: '127.0.0.1', family: 4 }] : h === 'inner.test' ? [{ address: '192.168.7.7', family: 4 }] : []);
  const get = (p: string, maxBytes = 1e6) => fetchPublic(`http://public.test:${port}${p}`, { maxBytes, lookup, blocked, timeoutMs: 5000 });

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const u = req.url ?? '/';
      if (u === '/ok.png') return res.writeHead(200, { 'content-type': 'image/png' }).end(Buffer.from(PNG, 'base64'));
      if (u === '/page') return res.writeHead(200, { 'content-type': 'text/html' }).end('<html>');
      if (u === '/big') return res.writeHead(200, { 'content-type': 'video/mp4' }).end(Buffer.alloc(4096));
      if (u === '/to-meta') return res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' }).end();
      if (u === '/to-inner') return res.writeHead(301, { location: 'http://inner.test/x.png' }).end();
      if (u === '/to-v6') return res.writeHead(307, { location: `http://[::1]:${port}/ok.png` }).end();
      if (u === '/to-file') return res.writeHead(302, { location: 'file:///etc/passwd' }).end();
      if (u === '/to-ok') return res.writeHead(302, { location: '/ok.png' }).end();
      if (u === '/loop') return res.writeHead(302, { location: '/loop' }).end();
      res.writeHead(404).end();
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as { port: number }).port;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it('address policy', () => {
    for (const ip of ['127.0.0.1', '10.1.1.1', '169.254.169.254', '172.31.0.1', '192.168.0.1', '100.100.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::', '::1', 'fe80::1', 'fc00::1', '::ffff:10.0.0.1', '64:ff9b::a00:1', '2002:7f00:1::', 'not-an-ip']) {
      expect(isBlockedAddress(ip), ip).toBe(true);
    }
    for (const ip of ['93.184.216.34', '8.8.8.8', '2606:4700:4700::1111']) expect(isBlockedAddress(ip), ip).toBe(false);
    expect(() => checkUrl('http://[::1]/')).toThrow(/refused/);
    expect(checkUrl('https://example.com/a.png').hostname).toBe('example.com');
  });

  it('follows a redirect to a public file, refuses one to a private address', async () => {
    expect((await get('/to-ok')).bytes).toEqual(Buffer.from(PNG, 'base64'));
    await expect(get('/to-meta')).rejects.toThrow(/169\.254\.169\.254/);
    await expect(get('/to-inner')).rejects.toThrow(/192\.168\.7\.7/);
    await expect(get('/to-v6')).rejects.toThrow(/refused/);
    await expect(get('/to-file')).rejects.toThrow(/only http/);
    await expect(get('/loop')).rejects.toThrow(/too many redirects/);
  });

  it('refuses pages and files over the limit', async () => {
    await expect(get('/page')).rejects.toThrow(/text\/html/);
    await expect(get('/big', 1000)).rejects.toThrow(/too large/);
  });
});

describe('scope: delete_project never touches the original video, finals or exports', () => {
  let fx: Fixture;
  let studio: Studio;

  beforeEach(async () => {
    fx = await makeFixture();
    studio = new Studio(fx.cfg);
  });
  afterEach(async () => {
    await studio.close();
    await fx.cleanup();
  });

  it('only the .studio folder goes to the trash (restorable), even when delete_source / delete_finals are sent', async () => {
    const up = await addProject(fx.cfg.uploadRoot, 'up');
    const source = path.join(fx.cfg.uploadRoot, 'up.mp4');
    const final = path.join(fx.cfg.uploadRoot, 'up_A_FINAL.mp4');
    await fs.writeFile(final, 'final');
    await fs.mkdir(path.join(fx.cfg.uploadRoot, 'exports'));
    await fs.writeFile(path.join(fx.cfg.uploadRoot, 'exports', 'up_A_reels-1080.mp4'), 'export');
    const refs = await studio.projects.scan();
    const id = refs.find((r) => r.dir === up)!.id;
    const { call, client } = await connect(studio);
    const del = await call('delete_project', { id, delete_source: true, delete_finals: true });
    expect(del.isError).toBeFalsy();
    expect(del.data.items).toEqual([{ kind: 'project', name: 'up.studio' }]);
    expect(await fs.readFile(source, 'utf8')).toBe('source bytes');
    expect(await fs.readFile(final, 'utf8')).toBe('final');
    expect(await fs.readFile(path.join(fx.cfg.uploadRoot, 'exports', 'up_A_reels-1080.mp4'), 'utf8')).toBe('export');
    expect(await fs.stat(up).catch(() => null)).toBeNull();
    expect((await call('restore_project', { trash_id: del.data.trashId })).data.id).toBe(id);
    expect((await fs.stat(up)).isDirectory()).toBe(true);
    await client.close();
  });
});

describe('scope: jobs, trash and projects of other projects are invisible', () => {
  let fx: Fixture;
  let studio: Studio;
  let a: string;
  let b: string;

  beforeEach(async () => {
    fx = await makeFixture();
    await addProject(fx.root, 'other');
    studio = new Studio(fx.cfg);
    const refs = await studio.projects.scan();
    a = refs.find((r) => r.stem === 'clip')!.id;
    b = refs.find((r) => r.stem === 'other')!.id;
  });
  afterEach(async () => {
    await studio.close();
    await fx.cleanup();
  });

  const hold = (studio: Studio, project: string, key: string) =>
    studio.jobs.submit({ kind: 'still', project, key, run: (ctx) => new Promise((res) => ctx.signal.addEventListener('abort', () => res(null))) });

  it('job_status / cancel_job only for projects in scope', async () => {
    const ja = hold(studio, a, 'a');
    const jb = hold(studio, b, 'b');
    const jserver = studio.jobs.submit({ kind: 'catalog', project: null, run: (ctx) => new Promise((res) => ctx.signal.addEventListener('abort', () => res(null))) });
    const { call, client } = await connect(studio, mcpActor({ projects: new Set([a]) }));
    expect((await call('list_projects')).data.map((p: { id: string }) => p.id)).toEqual([a]);
    expect((await call('job_status', { jobId: ja.id })).data.jobId).toBe(ja.id);
    for (const j of [jb, jserver]) {
      const st = await call('job_status', { jobId: j.id });
      expect(st.isError).toBe(true);
      expect(st.text).toContain('not found');
      const c = await call('cancel_job', { jobId: j.id });
      expect(c.isError).toBe(true);
      expect(studio.jobs.get(j.id)!.state).not.toBe('cancelled');
    }
    expect((await call('cancel_job', { jobId: ja.id })).data.cancelled).toBe(true);
    // the owner (REST) still sees and cancels everything
    const { app, close } = await buildApp(studio);
    const list = (await app.inject({ url: '/api/jobs?active=1' })).json() as { id: string }[];
    expect(list.map((j) => j.id).sort()).toEqual([jb.id, jserver.id].sort());
    expect((await app.inject({ method: 'POST', url: `/api/jobs/${jb.id}/cancel` })).json().cancelled).toBe(true);
    await close();
    studio.jobs.cancel(jserver.id);
    await client.close();
  });

  it('list_trash / restore_project only for projects in scope', async () => {
    const delB = await studio.deleteProject(b);
    const { call, client } = await connect(studio, mcpActor({ projects: new Set([a]) }));
    expect((await call('list_trash')).data).toEqual([]);
    for (const trash_id of [delB.trashId, b]) {
      const r = await call('restore_project', { trash_id });
      expect(r.isError).toBe(true);
      expect(r.text).toContain('not found');
    }
    expect((await studio.listTrash()).map((m) => m.trashId)).toEqual([delB.trashId]);
    await client.close();
  });
});

describe('scope: media references stay inside the project', () => {
  let fx: Fixture;
  let studio: Studio;
  let outside: string;
  let id: string;
  let call: (name: string, args?: Record<string, unknown>) => Promise<Res>;
  let client: Client;
  const music = { file: 'C:/music/track.mp3', under_voice: 9 };

  beforeEach(async () => {
    fx = await makeFixture({ plan: { effects: [{ fx: 'cutaway', start: 1, end: 2, images: '@3' }], music } });
    await fs.writeFile(path.join(fx.dir, 'cut.timeline.json'), JSON.stringify(TIMELINE));
    await fs.writeFile(path.join(fx.dir, 'words_out.json'), JSON.stringify(WORDS));
    outside = mkdtempSync(path.join(os.tmpdir(), 'reel-outside-'));
    await fs.writeFile(path.join(outside, 'secret.png'), Buffer.from(PNG, 'base64'));
    studio = new Studio(fx.cfg);
    studio.catalog.use(CATALOG);
    id = (await studio.projects.scan())[0]!.id;
    ({ call, client } = await connect(studio));
  });
  afterEach(async () => {
    await client.close();
    await studio.close();
    await fx.cleanup();
    await fs.rm(outside, { recursive: true, force: true });
  });

  const secret = () => path.join(outside, 'secret.png').replace(/\\/g, '/');

  it('set_plan: an outside file, .., a url or a junction escape is refused; "@t", assets, the own video and the library pass', async () => {
    const asset = (await call('add_asset', { id, data: PNG, name: 'logo.png' })).data.path as string;
    const plan = (images: string, extra: Record<string, unknown> = {}) => ({ id, plan: { effects: [{ fx: 'cutaway', start: 1, end: 2, images }], music, ...extra } });
    await link(outside, path.join(fx.dir, 'assets', 'escape'));
    for (const bad of [secret(), `${secret()}@1`, `@2|${secret()}`, '../../secret.png', 'http://169.254.169.254/x.png', 'escape/secret.png', path.join(fx.dir, 'assets', 'escape', 'secret.png')]) {
      const r = await call('set_plan', plan(bad));
      expect(r.isError, bad).toBe(true);
      expect(r.text, bad).toMatch(/outside this project|not found|"\.\."|urls are not media/);
    }
    for (const good of ['@4.5', asset, 'logo.png', `${fx.video.replace(/\\/g, '/')}@2`]) {
      const r = await call('set_plan', plan(good));
      expect(r.isError, `${good}: ${r.text}`).toBeFalsy();
    }
    const lib = path.join(fx.cfg.repoRoot, 'library', 'music', 'mixkit', 'any.mp3').replace(/\\/g, '/');
    expect((await call('set_plan', { id, plan: { effects: [], music: { file: lib } } })).isError).toBeFalsy();
    const outMusic = await call('set_plan', { id, plan: { effects: [], music: { file: path.join(outside, 'song.mp3') } } });
    expect(outMusic.isError).toBe(true);
    expect(outMusic.text).toContain('music.file');
    const unknownKey = await call('set_plan', { id, plan: { effects: [{ fx: 'cutaway', start: 1, end: 2, images: '@3', backdrop: secret() }] }, force: true });
    expect(unknownKey.isError).toBe(true);
    // nothing outside was ever written into plan.json
    expect(await fs.readFile(path.join(fx.dir, 'plan.json'), 'utf8')).not.toContain(path.basename(outside));
  });

  it('set_plan: references the plan already had (put there by the owner) stay valid', async () => {
    const current = (await call('get_plan', { id })).data;
    expect(current.music.file).toBe('C:/music/track.mp3');
    const r = await call('set_plan', { id, plan: current });
    expect(r.isError, r.text).toBeFalsy();
  });

  it('set_plan: checked like edit_clips (catalog errors on new clips save nothing)', async () => {
    const r = await call('set_plan', { id, plan: { effects: [{ fx: 'cutaway', start: 1, end: 2, images: '@3' }, { fx: 'zoom-in', start: 3, end: 4, amount: 'lots' }] } });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('nothing was saved');
  });

  it('edit_clips / add_clip / update_clip refuse outside media', async () => {
    const add = await call('add_clip', { id, fx: 'cutaway', start: 3, end: 4, params: { images: secret() } });
    expect(add.isError).toBe(true);
    expect(add.text).toContain('outside this project');
    const batch = await call('edit_clips', { id, ops: [{ op: 'add', fx: 'cutaway', start: 3, end: 4, params: { images: '@3' } }, { op: 'add', fx: 'cutaway', start: 5, end: 6, params: { images: secret() } }] });
    expect(batch.isError).toBe(true);
    const dry = await call('edit_clips', { id, dry_run: true, ops: [{ op: 'add', fx: 'cutaway', start: 3, end: 4, params: { images: secret() } }] });
    expect(dry.data.ok).toBe(false);
    const clipId = (await call('get_plan', { id })).data.effects[0].id;
    const upd = await call('update_clip', { id, clipId, params: { images: `@3|${secret()}` } });
    expect(upd.isError).toBe(true);
    expect((await call('update_clip', { id, clipId, params: { images: '@3|@5' } })).isError).toBeFalsy();
    expect((await call('get_plan', { id })).data.effects.map((c: { images?: string }) => c.images)).toEqual(['@3|@5']);
  });

  it('set_settings refuses outside music; the edl check covers media keys', async () => {
    const r = await call('set_settings', { id, music: { file: path.join(outside, 'song.mp3') } });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('outside this project');
    const ref = await studio.projects.resolve(id);
    const m = buildMediaScope(studio.cfg, ref, CATALOG, await studio.projects.readPlan(ref));
    expect(m.object({ segments: [{ start: 0, end: 1, source: secret() }] }, 'edl')).toHaveLength(1);
    expect(m.object({ segments: [{ start: 0, end: 1, note: 'C: drive is full' }] }, 'edl')).toHaveLength(0);
  });

  it('the owner (editor) is not held to the project media rule', async () => {
    const owner = await connect(studio, OWNER_ACTOR);
    const r = await owner.call('set_plan', { id, plan: { effects: [{ fx: 'cutaway', start: 1, end: 2, images: secret() }] } });
    expect(r.isError, r.text).toBeFalsy();
    await owner.client.close();
  });
});

describe('scope: renders and exports never overwrite an original video', () => {
  let fx: Fixture;
  let studio: Studio;

  beforeEach(async () => {
    fx = await makeFixture();
    studio = new Studio(fx.cfg);
    await studio.projects.scan();
  });
  afterEach(async () => {
    await studio.close();
    await fx.cleanup();
  });

  it('refuses the source, another project\'s source (also through a junction) and paths outside the project', async () => {
    const ref = (await studio.projects.scan())[0]!;
    expect(() => assertSafeOutput(studio, ref, path.join(fx.root, 'clip_A_FINAL.mp4'))).not.toThrow();
    expect(() => assertSafeOutput(studio, ref, path.join(fx.root, 'exports', 'clip_A_reels-1080.mp4'))).not.toThrow();
    expect(() => assertSafeOutput(studio, ref, fx.video)).toThrow(/original video/);
    // a video named like a final of this project, that is itself a project's original
    await addProject(fx.root, 'clip_A_FINAL');
    await studio.projects.scan();
    expect(() => assertSafeOutput(studio, ref, path.join(fx.root, 'clip_A_FINAL.mp4'))).toThrow(/original video/);
    await link(fx.root, path.join(fx.dir, 'up'));
    expect(() => assertSafeOutput(studio, ref, path.join(fx.dir, 'up', 'clip.mp4'))).toThrow(/original video/);
    expect(() => assertSafeOutput(studio, ref, path.join(os.tmpdir(), 'x.mp4'))).toThrow(/outside the project/);
  });

  it('a final render over a source is refused before the engine runs', async () => {
    await addProject(fx.root, 'clip_A_FINAL');
    await studio.projects.scan();
    const ref = (await studio.projects.scan()).find((r) => r.stem === 'clip')!;
    const job = await studio.render(ref.id);
    const done = await studio.jobs.wait(job.id);
    expect(done.state).toBe('error');
    expect(done.error).toContain('original video');
    expect(await fs.readFile(path.join(fx.root, 'clip_A_FINAL.mp4'), 'utf8')).toBe('source bytes');
  });
});

describe('scope: MCP tokens bound to a project (HTTP)', () => {
  let fx: Fixture;
  let studio: Studio;
  let url: string;
  let close: () => Promise<void>;
  let a: string;
  const OWNER = 'owner-token-0123456789';
  const BOUND = 'mcp-token-for-one-project-01';

  beforeAll(async () => {
    fx = await makeFixture();
    await addProject(fx.root, 'other');
    studio = new Studio({ ...fx.cfg, token: OWNER });
    const refs = await studio.projects.scan();
    a = refs.find((r) => r.stem === 'clip')!.id;
    studio.cfg.mcpTokens = new Map([[BOUND, a]]);
    const built = await buildApp(studio);
    close = built.close;
    await built.app.listen({ host: '127.0.0.1', port: 0 });
    url = `http://127.0.0.1:${(built.app.server.address() as { port: number }).port}`;
  });
  afterAll(async () => {
    await close();
    await studio.close();
    await fx.cleanup();
  });

  const session = async (token: string, project?: string) => {
    const transport = new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}`, ...(project ? { 'x-reel-project': project } : {}) } } });
    const client = new Client({ name: 'tok', version: '1' });
    await client.connect(transport);
    const list = async () => JSON.parse((((await client.callTool({ name: 'list_projects', arguments: {} })) as { content: { text: string }[] }).content[0]!.text)) as { id: string }[];
    return { client, transport, list };
  };

  it('the bound token sees one project and opens nothing but /mcp', async () => {
    const s = await session(BOUND);
    expect((await s.list()).map((p) => p.id)).toEqual([a]);
    const sid = s.transport.sessionId!;
    for (const p of ['/api/projects', `/api/projects/${a}/plan`, `/media/${a}/cut.mp4`]) {
      const r = await fetch(url + p, { headers: { authorization: `Bearer ${BOUND}` } });
      expect(r.status, p).toBe(403);
    }
    // the session cannot be used with another token
    const hijack = await fetch(`${url}/mcp`, {
      method: 'POST',
      headers: { authorization: `Bearer ${OWNER}`, 'mcp-session-id': sid, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/list' }),
    });
    expect(hijack.status).toBe(404);
    await s.client.close();
  });

  it('the owner token sees every project; X-Reel-Project narrows a session', async () => {
    const s = await session(OWNER);
    expect((await s.list()).length).toBe(2);
    await s.client.close();
    const n = await session(OWNER, a);
    expect((await n.list()).map((p) => p.id)).toEqual([a]);
    await n.client.close();
    expect((await fetch(`${url}/api/projects`)).status).toBe(401);
  });
});

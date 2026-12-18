// Phase 7 attack tests (docs/MULTITENANT.md "Do now"): a shared server with the owner and two tenants. Each block
// tries one way in - another tenant's projects through every REST route family and MCP tool family, path traversal
// and encoded tricks, event leakage, replayed / expired credentials, secrets leaking into the engine, quota bypass -
// and checks the door stays shut.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { cleanEnv, engineEnv, type Config } from '../src/config.js';
import { buildApp } from '../src/http/app.js';
import { isLocalPeer, makeSession, readSession } from '../src/http/auth.js';
import type { RouteDoc } from '../src/http/openapi.js';
import { createMcpServer } from '../src/mcp/server.js';
import { runAs } from '../src/services/principal.js';
import { mcpActorFor, tenantActor } from '../src/services/scope.js';
import { signPath, verifySigned } from '../src/services/signed.js';
import { aggregate, styleStore } from '../src/services/styles.js';
import { Studio } from '../src/services/studio.js';
import { parseQuotas, parseTenants, sha256 } from '../src/services/tenants.js';
import { makeFixture, SAMPLE_TIMELINE, type Fixture } from './helpers.js';

const OWNER_TOKEN = 'owner-token-0123456789abcdef';
const TA = 'acme-token-0123456789abcdef';
const TB = 'beta-token-0123456789abcdef';
const TA2 = 'acme-second-token-0123456789';
const MCP_ONLY = 'mcp-only-token-0123456789abcdef';
const REMOTE = '203.0.113.7';
const bearer = (t: string) => ({ authorization: `Bearer ${t}` });

/** a project `<name>.studio` next to `<name>.mp4` in `dir`, ready to edit (cut, timeline, words, plan) */
async function addProject(dir: string, name: string, plan: unknown = { effects: [] }) {
  const d = path.join(dir, `${name}.studio`);
  await fs.mkdir(path.join(d, 'renders'), { recursive: true });
  await fs.writeFile(path.join(dir, `${name}.mp4`), `source bytes of ${name}`);
  await fs.writeFile(path.join(d, 'cut.mp4'), `cut of ${name}`);
  await fs.writeFile(path.join(d, 'cut.timeline.json'), JSON.stringify(SAMPLE_TIMELINE));
  await fs.writeFile(path.join(d, 'edl.json'), JSON.stringify({ segments: [{ start: 0, end: 6.8 }, { start: 7.2, end: 12.4 }], fps: 30, audio: 'voice' }));
  await fs.writeFile(path.join(d, 'words_out.json'), JSON.stringify([{ w: `secret-${name}`, s: 0, e: 0.4 }]));
  await fs.writeFile(path.join(d, 'analysis.json'), JSON.stringify({ duration: 12.4, language: 'en', probe: { w: 540, h: 960, fps: 30 }, words: [] }));
  await fs.writeFile(path.join(d, 'plan.json'), JSON.stringify(plan));
  return d;
}

/** every absolute folder of the server a response must never name */
function serverFolders(cfg: Config): string[] {
  const out = [cfg.mediaRoots[0]!, cfg.stateDir, cfg.repoRoot, cfg.uploadRoot, cfg.tenantRoot!, os.homedir()];
  return [...new Set(out.flatMap((d) => [d, d.replace(/\\/g, '/')]))].filter((d) => d.length > 3);
}

function leaks(cfg: Config, body: string): string[] {
  return serverFolders(cfg).filter((d) => body.includes(d));
}

interface World {
  fx: Fixture;
  cfg: Config;
  studio: Studio;
  app: FastifyInstance;
  routes: RouteDoc[];
  close: () => Promise<void>;
  owner: string;
  a: string;
  b: string;
  aDir: string;
  bDir: string;
}

async function world(extra: Partial<Config> = {}): Promise<World> {
  const fx = await makeFixture();
  const tenantRoot = path.join(fx.root, 'tenants');
  const aDir = await addProject(path.join(tenantRoot, 'acme', 'uploads'), 'acme-talk');
  const bDir = await addProject(path.join(tenantRoot, 'beta', 'uploads'), 'beta-talk', { effects: [{ fx: 'captions', start: 0, end: 2, words: 'words_out.json' }] });
  await fs.mkdir(path.join(bDir, 'assets'), { recursive: true });
  await fs.writeFile(path.join(bDir, 'assets', 'beta-logo.png'), 'beta logo');
  const cfg: Config = {
    ...fx.cfg,
    tenantRoot,
    tenants: parseTenants(`acme=${TA},${TA2};beta=sha256:${sha256(TB)}`, parseQuotas('')),
    mcpTokens: new Map([[MCP_ONLY, '*']]),
    ...extra,
  };
  const studio = new Studio(cfg);
  const refs = await studio.projects.scan();
  const { app, close, routes } = await buildApp(studio);
  return {
    fx,
    cfg,
    studio,
    app,
    routes,
    close: async () => {
      await close();
      await studio.close();
      await fx.cleanup();
    },
    owner: refs.find((r) => r.stem === 'clip')!.id,
    a: refs.find((r) => r.stem === 'acme-talk')!.id,
    b: refs.find((r) => r.stem === 'beta-talk')!.id,
    aDir,
    bDir,
  };
}

async function mcp(studio: Studio, owner?: string) {
  const [x, y] = InMemoryTransport.createLinkedPair();
  await createMcpServer(studio, mcpActorFor(studio.cfg, { owner })).connect(x);
  const client = new Client({ name: 'attack', version: '1' });
  await client.connect(y);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { type: string; text?: string }[] };
    const text = r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
    let data: unknown = null;
    try {
      data = JSON.parse(r.content.find((c) => c.type === 'text')?.text ?? 'null');
    } catch {
      /* an error message */
    }
    return { isError: !!r.isError, text, data: data as Record<string, unknown> & unknown[] };
  };
  return { client, call };
}

// ---------------------------------------------------------------------------------------------------------------

describe('attack: who may call (token off localhost, rebinding, origins, ?token=)', () => {
  let w: World;
  beforeAll(async () => {
    w = await world();
  });
  afterAll(() => w.close());

  it('a remote caller without a token is refused on /api, /media and /mcp; health says only that it is alive', async () => {
    for (const url of ['/api/projects', `/api/projects/${w.owner}`, `/media/${w.owner}/cut.mp4`, '/api/jobs', '/api/trash']) {
      expect((await w.app.inject({ url, remoteAddress: REMOTE })).statusCode, url).toBe(401);
    }
    expect((await w.app.inject({ method: 'POST', url: '/mcp', remoteAddress: REMOTE, payload: {} })).statusCode).toBe(401);
    expect((await w.app.inject({ url: '/api/health', remoteAddress: REMOTE })).json()).toEqual({ ok: true, version: expect.any(String), auth: 'required' });
    // the editor's own files stay public (the sign-in screen is part of them)
    expect((await w.app.inject({ url: '/', remoteAddress: REMOTE })).statusCode).not.toBe(401);
  });

  it('this machine needs no token while REEL_TOKEN is unset (local single-user use)', async () => {
    const r = await w.app.inject({ url: '/api/projects' });
    expect(r.statusCode).toBe(200);
    expect(r.json().map((p: { id: string }) => p.id)).toEqual([w.owner]);
    expect((await w.app.inject({ url: '/api/session' })).json()).toMatchObject({ signedIn: true, kind: 'owner', auth: 'none' });
  });

  it('DNS rebinding: a loopback peer with a foreign Host is not "this machine"', async () => {
    expect((await w.app.inject({ url: '/api/projects', headers: { host: 'evil.example:5178' } })).statusCode).toBe(401);
    expect((await w.app.inject({ url: '/api/projects', headers: { host: 'localhost:5178' } })).statusCode).toBe(200);
  });

  it('a proxy on this machine forwards remote callers: forwarded requests need a token', async () => {
    for (const h of [{ 'x-forwarded-for': REMOTE }, { 'x-real-ip': REMOTE }, { forwarded: `for=${REMOTE}` }, { 'x-forwarded-host': 'reel.example.com' }]) {
      expect((await w.app.inject({ url: '/api/projects', headers: h })).statusCode, JSON.stringify(h)).toBe(401);
    }
  });

  it('a page of another site cannot call the API, open media or the events socket (Origin), whatever the token', async () => {
    const evil = { origin: 'https://evil.example' };
    expect((await w.app.inject({ url: '/api/projects', headers: evil })).statusCode).toBe(403);
    expect((await w.app.inject({ url: `/media/${w.owner}/cut.mp4`, headers: evil })).statusCode).toBe(403);
    expect((await w.app.inject({ method: 'POST', url: '/api/session', headers: evil, payload: { token: TA } })).statusCode).toBe(403);
    expect((await w.app.inject({ url: '/api/projects', headers: { ...evil, ...bearer(TA) }, remoteAddress: REMOTE })).statusCode).toBe(403);
    // the editor's dev server on this machine (another port) passes; a page of this machine served to a remote caller does not
    expect((await w.app.inject({ url: '/api/projects', headers: { origin: 'http://localhost:5173' } })).statusCode).toBe(200);
    expect((await w.app.inject({ url: '/api/projects', headers: { origin: 'http://localhost:5173', ...bearer(TA) }, remoteAddress: REMOTE })).statusCode).toBe(403);
    await w.app.listen({ host: '127.0.0.1', port: 0 });
    const port = (w.app.server.address() as { port: number }).port;
    const code = await new Promise<number>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/api/events`, { headers: { origin: 'https://evil.example' } });
      ws.on('unexpected-response', (req, res) => {
        resolve(res.statusCode ?? 0);
        req.destroy();
      });
      ws.on('open', () => {
        ws.close();
        resolve(101);
      });
      ws.on('error', () => resolve(-1));
    });
    expect(code).toBe(403);
  });

  it('a token in the URL (?token=) is never accepted; a wrong token is a 401; an MCP-only token opens nothing but /mcp', async () => {
    const s = new Studio({ ...w.cfg, token: OWNER_TOKEN });
    const b = await buildApp(s);
    try {
      expect((await b.app.inject({ url: `/api/projects?token=${OWNER_TOKEN}` })).statusCode).toBe(401);
      expect((await b.app.inject({ url: `/media/${w.owner}/cut.mp4?token=${OWNER_TOKEN}` })).statusCode).toBe(401);
      expect((await b.app.inject({ url: '/api/projects', headers: bearer(OWNER_TOKEN) })).statusCode).toBe(200);
      expect((await b.app.inject({ url: '/api/projects', headers: { 'x-reel-token': OWNER_TOKEN }, remoteAddress: REMOTE })).statusCode).toBe(200);
      expect((await b.app.inject({ url: '/api/projects', headers: bearer('wrong-token-0123456789') })).statusCode).toBe(401);
      expect((await b.app.inject({ url: '/api/projects', headers: bearer(MCP_ONLY) })).statusCode).toBe(403);
      expect((await b.app.inject({ url: `/media/${w.owner}/cut.mp4`, headers: bearer(MCP_ONLY) })).statusCode).toBe(403);
      expect((await b.app.inject({ method: 'POST', url: '/api/session', payload: { token: MCP_ONLY } })).statusCode).toBe(403);
    } finally {
      await b.close();
      await s.close();
    }
  });

  it('REEL_TOKEN set: every caller sends it; REEL_LOCAL_OPEN=1 keeps this machine (an SSH tunnel) token-free, never a remote caller', async () => {
    for (const localOpen of [false, true]) {
      const s = new Studio({ ...w.cfg, token: OWNER_TOKEN, localOpen });
      const b = await buildApp(s);
      try {
        expect((await b.app.inject({ url: '/api/projects' })).statusCode).toBe(localOpen ? 200 : 401);
        expect((await b.app.inject({ url: '/api/projects', remoteAddress: REMOTE })).statusCode).toBe(401);
        expect((await b.app.inject({ url: '/api/projects', headers: { 'x-forwarded-for': REMOTE } })).statusCode).toBe(401);
        expect((await b.app.inject({ url: '/api/projects', headers: { host: 'evil.example' } })).statusCode).toBe(401);
      } finally {
        await b.close();
        await s.close();
      }
    }
  });

  it('peers that count as this machine: loopback, REEL_LOCAL_PEERS (IPs, CIDRs), nothing else', () => {
    expect(isLocalPeer('127.0.0.1')).toBe(true);
    expect(isLocalPeer('::ffff:127.0.0.1')).toBe(true);
    expect(isLocalPeer('::1')).toBe(true);
    expect(isLocalPeer('172.18.0.1')).toBe(false);
    expect(isLocalPeer('172.18.0.1', ['172.18.0.1'])).toBe(true);
    expect(isLocalPeer('172.18.0.2', ['172.18.0.1'])).toBe(false);
    expect(isLocalPeer('10.1.2.3', ['10.0.0.0/8'])).toBe(true);
    expect(isLocalPeer('11.1.2.3', ['10.0.0.0/8'])).toBe(false);
    expect(isLocalPeer(REMOTE, ['gateway'])).toBe(false);
  });
});

describe('attack: the signing-in proxy (REEL_PROXY_SECRET)', () => {
  const SECRET = 'p'.repeat(40);
  let w: World;
  beforeAll(async () => {
    w = await world({ token: 't'.repeat(40), localOpen: true, proxySecret: SECRET });
  });
  afterAll(() => w.close());

  it('a call the proxy let through (its secret header) is the owner; a wrong, short or missing header is not', async () => {
    const fwd = { 'x-forwarded-for': REMOTE, 'x-forwarded-host': 'reel.example.com' };
    const ok = await w.app.inject({ url: '/api/projects', headers: { ...fwd, 'x-reel-proxy': SECRET }, remoteAddress: REMOTE });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().map((p: { id: string }) => p.id)).toEqual([w.owner]);
    for (const v of [undefined, 'p'.repeat(39) + 'q', 'p'.repeat(39), '']) {
      const headers = v === undefined ? fwd : { ...fwd, 'x-reel-proxy': v };
      expect((await w.app.inject({ url: '/api/projects', headers, remoteAddress: REMOTE })).statusCode, String(v)).toBe(401);
    }
    // the header never widens a tenant: a tenant token stays a tenant
    const t = await w.app.inject({ url: '/api/projects', headers: { ...fwd, 'x-reel-proxy': SECRET, ...bearer(TA) }, remoteAddress: REMOTE });
    expect(t.json().map((p: { id: string }) => p.id)).not.toContain(w.owner);
  });
});

describe('attack: replayed and forged credentials (sessions, signed links)', () => {
  let w: World;
  beforeAll(async () => {
    w = await world({ token: OWNER_TOKEN });
  });
  afterAll(() => w.close());

  it('signing in gives an httpOnly, SameSite=Strict cookie that works for media and the API, and only for that tenant', async () => {
    const r = await w.app.inject({ method: 'POST', url: '/api/session', remoteAddress: REMOTE, payload: { token: TA } });
    expect(r.statusCode).toBe(200);
    const set = String(r.headers['set-cookie']);
    expect(set).toMatch(/^reel_session=v1\./);
    expect(set).toContain('HttpOnly');
    expect(set).toContain('SameSite=Strict');
    const cookie = set.split(';')[0]!;
    expect((await w.app.inject({ url: `/media/${w.a}/cut.mp4`, headers: { cookie }, remoteAddress: REMOTE })).statusCode).toBe(200);
    expect((await w.app.inject({ url: `/media/${w.b}/cut.mp4`, headers: { cookie }, remoteAddress: REMOTE })).statusCode).toBe(404);
    expect((await w.app.inject({ url: '/api/projects', headers: { cookie }, remoteAddress: REMOTE })).json().map((p: { id: string }) => p.id)).toEqual([w.a]);
    // signing out clears it
    expect(String((await w.app.inject({ method: 'DELETE', url: '/api/session', headers: { cookie } })).headers['set-cookie'])).toContain('Max-Age=0');
  });

  it('an expired session, a forged one, a tampered one, or one whose token was removed is refused (token replay)', async () => {
    const cfg = w.cfg;
    const old = makeSession(cfg, 'acme', TA, Date.now() - 8 * 24 * 3600 * 1000);
    expect(readSession(cfg, old.value)).toBeNull();
    expect((await w.app.inject({ url: '/api/projects', headers: { cookie: `reel_session=${old.value}` }, remoteAddress: REMOTE })).statusCode).toBe(401);
    const good = makeSession(cfg, 'acme', TA);
    expect(readSession(cfg, good.value)?.owner).toBe('acme');
    // another tenant's name in a cookie signed for acme: the signature no longer matches
    const [v, body, sig] = good.value.split('.');
    const forged = `${v}.${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body!, 'base64url').toString()), o: 'beta' })).toString('base64url')}.${sig}`;
    expect(readSession(cfg, forged)).toBeNull();
    expect((await w.app.inject({ url: `/media/${w.b}/cut.mp4`, headers: { cookie: `reel_session=${forged}` }, remoteAddress: REMOTE })).statusCode).toBe(401);
    expect(readSession(cfg, `${good.value}x`)).toBeNull();
    // the tenant's token is rotated: sessions opened with the old one die with it
    expect(readSession({ ...cfg, tenants: parseTenants(`acme=${TA2}`) }, good.value)).toBeNull();
    expect(readSession({ ...cfg, tenants: parseTenants(`acme=${TA}`) }, good.value)?.owner).toBe('acme');
    // the owner's session needs REEL_TOKEN to still be that token
    const own = makeSession(cfg, 'owner', OWNER_TOKEN);
    expect(readSession(cfg, own.value)?.admin).toBe(true);
    expect(readSession({ ...cfg, token: 'another-owner-token-0123456' }, own.value)).toBeNull();
  });

  it('wrong tokens are not guessed by trying: 10 failures from one address, then 429', async () => {
    const ip = '198.51.100.23';
    for (let i = 0; i < 10; i++) expect((await w.app.inject({ method: 'POST', url: '/api/session', remoteAddress: ip, payload: { token: `guess-${i}-0123456789abcdef` } })).statusCode).toBe(401);
    expect((await w.app.inject({ method: 'POST', url: '/api/session', remoteAddress: ip, payload: { token: TA } })).statusCode).toBe(429);
  });

  it('a signed link opens its one file, for its methods, until it expires; replayed after expiry or bent to another file it is refused', async () => {
    await fs.mkdir(path.join(w.aDir, '..', 'exports'), { recursive: true });
    const exp = path.join(path.dirname(w.aDir), 'exports', 'acme-talk_A_reels.mp4');
    await fs.writeFile(exp, 'export bytes');
    const p = `/media/${w.a}/@exports/acme-talk_A_reels.mp4`;
    const live = signPath(w.cfg, p, 'get', 3600);
    expect((await w.app.inject({ url: live.path, remoteAddress: REMOTE })).statusCode).toBe(200);
    expect((await w.app.inject({ method: 'DELETE', url: live.path, remoteAddress: REMOTE })).statusCode).not.toBe(200);
    const expired = signPath(w.cfg, p, 'get', 60, Date.now() - 2 * 3600 * 1000);
    expect(verifySigned(w.cfg, 'GET', expired.path)).toBe(false);
    expect((await w.app.inject({ url: expired.path, remoteAddress: REMOTE })).statusCode).toBe(401);
    const bent = live.path.replace('acme-talk_A_reels.mp4', 'other.mp4');
    expect((await w.app.inject({ url: bent, remoteAddress: REMOTE })).statusCode).toBe(401);
    const otherProject = live.path.replace(w.a, w.b);
    expect((await w.app.inject({ url: otherProject, remoteAddress: REMOTE })).statusCode).toBe(401);
  });
});

describe('attack: another tenant through every REST route family', () => {
  let w: World;
  beforeAll(async () => {
    w = await world();
  });
  afterAll(() => w.close());

  const fill = (url: string, id: string) =>
    url
      .replace(':id', encodeURIComponent(id))
      .replace(':clipId', 'c1')
      .replace(':vid', 'a')
      .replace(':rev', '1')
      .replace(':name', 'x.ttf')
      .replace(':presetId', 'p1')
      .replace(':pack', 'pk')
      .replace(':sound', 's1')
      .replace(':ref', 'r1')
      .replace(':key', 'k')
      .replace(':file', 'f.flac')
      .replace(':chunk', '0')
      .replace(':object', 'box')
      .replace('*', 'cut.mp4');

  it('every route that names a project answers "not found" for another tenant\'s project, and changes nothing there', async () => {
    const before = await fs.readFile(path.join(w.bDir, 'plan.json'), 'utf8');
    const project = w.routes.filter((r) => r.url.includes(':id'));
    expect(project.length).toBeGreaterThan(80);
    const seen: Record<string, number> = {};
    for (const r of project) {
      const res = await w.app.inject({ method: r.method.toUpperCase() as 'GET', url: fill(r.url, w.b), headers: bearer(TA), remoteAddress: REMOTE, payload: r.method === 'get' || r.method === 'head' || r.method === 'delete' ? undefined : {} });
      seen[res.statusCode] = (seen[res.statusCode] ?? 0) + 1;
      // never a success, never a server error, never beta's data
      expect([400, 404, 405, 415], `${r.method} ${r.url} -> ${res.statusCode} ${res.body.slice(0, 120)}`).toContain(res.statusCode);
      expect(res.body).not.toContain('secret-beta-talk');
    }
    // most routes got as far as the project lookup (404), the others were refused earlier on their body
    expect(seen[404]!).toBeGreaterThan(project.length * 0.6);
    expect(await fs.readFile(path.join(w.bDir, 'plan.json'), 'utf8')).toBe(before);
  });

  it('the same routes work for the tenant\'s own project (the refusal is about ownership, not the routes)', async () => {
    for (const url of [`/api/projects/${w.a}`, `/api/projects/${w.a}/plan`, `/api/projects/${w.a}/transcript`, `/api/projects/${w.a}/history`, `/media/${w.a}/cut.mp4`]) {
      expect((await w.app.inject({ url, headers: bearer(TA), remoteAddress: REMOTE })).statusCode, url).toBe(200);
    }
    const add = await w.app.inject({ method: 'POST', url: `/api/projects/${w.a}/clips`, headers: bearer(TA), remoteAddress: REMOTE, payload: { fx: 'flash', start: 1, end: 1.2 } });
    expect(add.statusCode).toBeLessThan(300);
  });

  it('media of another tenant: cut, source, final, documents, assets', async () => {
    for (const rel of ['cut.mp4', '@source', '@final', 'plan.json', 'words_out.json', 'assets/beta-logo.png', '@exports/x.mp4']) {
      expect((await w.app.inject({ url: `/media/${w.b}/${rel}`, headers: bearer(TA), remoteAddress: REMOTE })).statusCode, rel).toBe(404);
    }
  });

  it('lists: projects, jobs, trash, uploads, videos show only the caller\'s own', async () => {
    const hold = (project: string) =>
      runAs(null, () => w.studio.jobs.submit({ kind: 'still', project, key: project, run: (ctx) => new Promise((res) => ctx.signal.addEventListener('abort', () => res(null))) }));
    const jb = hold(w.b);
    const ja = hold(w.a);
    const jobs = (await w.app.inject({ url: '/api/jobs?active=1', headers: bearer(TA), remoteAddress: REMOTE })).json() as { id: string }[];
    expect(jobs.map((j) => j.id)).toEqual([ja.id]);
    expect((await w.app.inject({ url: `/api/jobs/${jb.id}`, headers: bearer(TA), remoteAddress: REMOTE })).statusCode).toBe(404);
    expect((await w.app.inject({ method: 'DELETE', url: `/api/jobs/${jb.id}`, headers: bearer(TA), remoteAddress: REMOTE })).statusCode).toBe(404);
    expect((await w.app.inject({ method: 'POST', url: `/api/jobs/${jb.id}/cancel`, headers: bearer(TA), remoteAddress: REMOTE })).statusCode).toBe(404);
    expect(w.studio.jobs.get(jb.id)!.state).not.toBe('cancelled');
    // the owner sees neither tenant's jobs or projects
    const ownJobs = (await w.app.inject({ url: '/api/jobs?active=1' })).json() as { id: string }[];
    expect(ownJobs.map((j) => j.id)).toEqual([]);
    w.studio.jobs.cancel(ja.id);
    w.studio.jobs.cancel(jb.id);
    // videos of the media folders: the owner's view only
    expect((await w.app.inject({ url: '/api/videos', headers: bearer(TA), remoteAddress: REMOTE })).statusCode).toBe(403);
    expect((await w.app.inject({ url: '/api/videos' })).statusCode).toBe(200);
  });

  it('trash: another tenant\'s deleted project is not listed, restored or purged', async () => {
    const extra = await addProject(path.join(w.cfg.tenantRoot!, 'beta', 'uploads'), 'beta-old');
    await w.studio.projects.scan();
    const id = (await w.studio.projects.refFor(extra)).id;
    const del = await w.app.inject({ method: 'DELETE', url: `/api/projects/${id}`, headers: bearer(TB), remoteAddress: REMOTE });
    expect(del.statusCode).toBe(200);
    const trashId = del.json().trashId as string;
    expect((await w.app.inject({ url: '/api/trash', headers: bearer(TA), remoteAddress: REMOTE })).json()).toEqual([]);
    expect((await w.app.inject({ url: '/api/trash' })).json()).toEqual([]);
    const mine = (await w.app.inject({ url: '/api/trash', headers: bearer(TB), remoteAddress: REMOTE })).json();
    expect(mine.map((m: { trashId: string }) => m.trashId)).toEqual([trashId]);
    // trash entries name their files, never where they were
    expect(JSON.stringify(mine)).not.toContain(w.fx.root);
    expect((await w.app.inject({ method: 'POST', url: `/api/trash/${trashId}/restore`, headers: bearer(TA), remoteAddress: REMOTE })).statusCode).toBe(404);
    expect((await w.app.inject({ method: 'DELETE', url: `/api/trash/${trashId}`, headers: bearer(TA), remoteAddress: REMOTE })).statusCode).toBe(404);
    expect((await w.app.inject({ method: 'DELETE', url: `/api/trash/${trashId}` })).statusCode).toBe(404);
    expect((await w.app.inject({ method: 'POST', url: `/api/trash/${trashId}/restore`, headers: bearer(TB), remoteAddress: REMOTE })).statusCode).toBe(200);
  });

  it('uploads: another tenant\'s upload cannot be read, continued or aborted; a tenant\'s video becomes its own project', async () => {
    const up = (await w.app.inject({ method: 'POST', url: '/api/uploads', headers: bearer(TB), remoteAddress: REMOTE, payload: { name: 'b.mp4', size: 10, type: 'video/mp4', purpose: 'project' } })).json();
    expect(up.id).toMatch(/^u_/);
    for (const method of ['GET', 'HEAD', 'DELETE'] as const) {
      expect((await w.app.inject({ method, url: `/api/uploads/${up.id}`, headers: bearer(TA), remoteAddress: REMOTE })).statusCode, method).toBe(404);
    }
    const patch = await w.app.inject({ method: 'PATCH', url: `/api/uploads/${up.id}`, headers: { ...bearer(TA), 'content-type': 'application/octet-stream', 'content-range': 'bytes 0-9/10' }, remoteAddress: REMOTE, payload: Buffer.alloc(10, 1) });
    expect(patch.statusCode).toBe(404);
    // an asset upload into another tenant's project is refused at the start
    expect((await w.app.inject({ method: 'POST', url: '/api/uploads', headers: bearer(TA), remoteAddress: REMOTE, payload: { name: 'x.png', size: 10, purpose: 'asset', project: w.b } })).statusCode).toBe(404);
    // the owner of the upload finishes it: the video lands in beta's own folder
    const done = await w.app.inject({ method: 'PATCH', url: `/api/uploads/${up.id}`, headers: { ...bearer(TB), 'content-type': 'application/octet-stream', 'content-range': 'bytes 0-9/10' }, remoteAddress: REMOTE, payload: Buffer.alloc(10, 1) });
    expect(done.statusCode).toBe(200);
    expect(done.json().result.path).toBe('tenants:/beta/uploads/b.mp4');
    await fs.stat(path.join(w.cfg.tenantRoot!, 'beta', 'uploads', 'b.mp4'));
    const pid = done.json().result.project as string;
    expect((await w.app.inject({ url: `/api/projects/${pid}`, headers: bearer(TA), remoteAddress: REMOTE })).statusCode).toBe(404);
  });

  it('opening a project by path: a tenant only inside its own folder; the owner never inside a tenant\'s', async () => {
    const theirs = path.join(w.cfg.tenantRoot!, 'beta', 'uploads', 'beta-talk.mp4');
    expect((await w.app.inject({ method: 'POST', url: '/api/projects', headers: bearer(TA), remoteAddress: REMOTE, payload: { source: theirs } })).statusCode).toBe(403);
    expect((await w.app.inject({ method: 'POST', url: '/api/projects', headers: bearer(TA), remoteAddress: REMOTE, payload: { source: w.fx.video } })).statusCode).toBe(403);
    expect((await w.app.inject({ method: 'POST', url: '/api/projects', headers: bearer(TA), remoteAddress: REMOTE, payload: { source: w.b } })).statusCode).toBe(404);
    expect((await w.app.inject({ method: 'POST', url: '/api/projects', payload: { source: theirs } })).statusCode).toBe(403);
    expect((await w.app.inject({ method: 'POST', url: '/api/projects', payload: { source: 'tenants:/beta/uploads/beta-talk.mp4' } })).statusCode).toBe(403);
  });
});

describe('attack: another tenant through every MCP tool family', () => {
  let w: World;
  beforeAll(async () => {
    w = await world();
  });
  afterAll(() => w.close());

  it('a tenant\'s session sees its own projects only, and every tool that names a project refuses another tenant\'s', async () => {
    const { client, call } = await mcp(w.studio, 'acme');
    expect(((await call('list_projects')).data as { id: string }[]).map((p) => p.id)).toEqual([w.a]);
    const tools = (await client.listTools()).tools.filter((t) => 'id' in ((t.inputSchema as { properties?: object }).properties ?? {}));
    expect(tools.length).toBeGreaterThan(80);
    for (const t of tools) {
      const r = await call(t.name, { id: w.b });
      expect(r.isError, `${t.name}: ${r.text.slice(0, 120)}`).toBe(true);
      expect(r.text).not.toContain('secret-beta-talk');
    }
    // and its own project answers
    expect((await call('get_plan', { id: w.a })).isError).toBe(false);
    await client.close();
  });

  it('jobs, trash and uploads of another tenant are not found from MCP', async () => {
    const jb = runAs(null, () => w.studio.jobs.submit({ kind: 'still', project: w.b, key: 'b', run: (ctx) => new Promise((res) => ctx.signal.addEventListener('abort', () => res(null))) }));
    const { client, call } = await mcp(w.studio, 'acme');
    expect((await call('job_status', { jobId: jb.id })).text).toContain('not found');
    expect((await call('cancel_job', { jobId: jb.id })).isError).toBe(true);
    expect(w.studio.jobs.get(jb.id)!.state).not.toBe('cancelled');
    w.studio.jobs.cancel(jb.id);
    expect((await call('list_trash')).data).toEqual([]);
    const up = await runAs(tenantActor('beta'), () => w.studio.uploads.create({ name: 'b.png', size: 10, purpose: 'asset', project: w.b }));
    expect((await call('upload_status', { upload_id: up.id })).isError).toBe(true);
    await client.close();
  });

  it('styles, control by path and retakes stay inside the tenant: no style of another tenant, no media outside the project', async () => {
    // a style of beta, kept by the store under beta's owner
    const beta = await styleStore(w.studio).create('beta', aggregate([], 'Beta secret style', 'manual'));
    const { client, call } = await mcp(w.studio, 'acme');
    expect(((await call('list_styles')).data as unknown as { styles: unknown[] }).styles).toEqual([]);
    for (const [tool, args] of [
      ['get_style', { style: beta.id }],
      ['get_style', { style: 'Beta secret style' }],
      ['update_style', { style: beta.id, add_rules: ['x'] }],
      ['delete_style', { style: beta.id }],
      ['apply_style', { id: w.a, style: beta.id }],
    ] as [string, Record<string, unknown>][]) {
      const r = await call(tool, args);
      expect(r.isError, `${tool}: ${r.text.slice(0, 120)}`).toBe(true);
      // never what beta has (the name asked for may be echoed back, its id and contents never)
      if (args.style === beta.id) expect(r.text).not.toContain('Beta secret style');
      else expect(r.text).not.toContain(beta.id);
    }
    expect((await styleStore(w.studio).list('beta')).map((x) => x.rules)).toEqual([[]]);
    // a style id is never a path
    expect((await call('get_style', { style: '../../../etc/passwd' })).isError).toBe(true);
    // set_params: media only from the tenant's own project
    const add = await call('edit_clips', { id: w.a, ops: [{ op: 'add', fx: 'text', start: 0, end: 1, params: { text: 'x' } }] });
    const cid = ((add.data as unknown as { results: { clipId: string }[] }).results[0]!).clipId;
    for (const bad of [path.join(w.bDir, 'assets', 'beta-logo.png'), '../beta-talk.studio/assets/beta-logo.png', 'https://example.com/a.mp3']) {
      const m = await call('set_params', { id: w.a, set: { 'music.file': bad } });
      expect(m.isError, `music.file ${bad}: ${m.text.slice(0, 160)}`).toBe(true);
    }
    const img = await call('set_params', { id: w.a, set: { [`clips.${cid}.images`]: path.join(w.bDir, 'assets', 'beta-logo.png') }, force: true });
    expect(img.isError).toBe(true);
    // references for a style: only files of the project
    const ms = await call('measure_style', { id: w.a, name: 'x', assets: ['../beta-talk.studio/assets/beta-logo.png'] });
    expect(ms.isError).toBe(true);
    expect(ms.text).not.toContain('beta logo');
    expect(await fs.readFile(path.join(w.bDir, 'assets', 'beta-logo.png'), 'utf8')).toBe('beta logo');
    await client.close();
  });

  it('a tenant token opens MCP over HTTP as that tenant (not as the owner)', async () => {
    await w.app.listen({ host: '127.0.0.1', port: 0 });
    const port = (w.app.server.address() as { port: number }).port;
    const client = new Client({ name: 'attack-http', version: '1' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), { requestInit: { headers: bearer(TA) } }));
    const r = (await client.callTool({ name: 'list_projects', arguments: {} })) as { content: { text: string }[] };
    expect((JSON.parse(r.content[0]!.text) as { id: string }[]).map((p) => p.id)).toEqual([w.a]);
    const other = (await client.callTool({ name: 'get_project', arguments: { id: w.b } })) as { isError?: boolean };
    expect(other.isError).toBe(true);
    await client.close();
  });
});

describe('attack: path traversal and encoded tricks', () => {
  let w: World;
  beforeAll(async () => {
    w = await world();
    // a link inside a project that points out of it (a zip import, a sync tool)
    await fs.symlink(path.join(w.bDir), path.join(w.aDir, 'escape'), process.platform === 'win32' ? 'junction' : 'dir');
    // a file link needs a privilege Windows gives only in developer mode: without it the directory junction above
    // still checks the escape, and the requests for escape.json are refused all the same
    await fs.symlink(path.join(w.bDir, 'words_out.json'), path.join(w.aDir, 'escape.json')).catch((e: NodeJS.ErrnoException) => {
      if (!(process.platform === 'win32' && e.code === 'EPERM')) throw e;
    });
  });
  afterAll(() => w.close());

  it('media urls: .., encoded .., double encoding, backslashes, NUL, colons and links never leave the project', async () => {
    const tricks = ['..%2F..%2Fetc%2Fpasswd', '%2e%2e/%2e%2e/etc/passwd', '%252e%252e%252fplan.json', '..%5C..%5Cplan.json', 'cut.mp4%00.png', 'C:%5CWindows%5Cwin.ini', 'escape/words_out.json', 'escape.json', 'renders/..%2F..%2F..%2Fbeta%2Fuploads%2Fbeta-talk.mp4'];
    for (const t of tricks) {
      const r = await w.app.inject({ url: `/media/${w.a}/${t}`, headers: bearer(TA), remoteAddress: REMOTE });
      expect([400, 403, 404], `${t} -> ${r.statusCode}`).toContain(r.statusCode);
      expect(r.body).not.toContain('secret-beta-talk');
    }
  });

  it('preview/file: only the project, its source and the library; never a server file, a state file or a tenant\'s file', async () => {
    const f = (p: string, tok = TA, id = w.a) => w.app.inject({ url: `/api/projects/${id}/preview/file?path=${encodeURIComponent(p)}`, headers: bearer(tok), remoteAddress: REMOTE });
    expect((await f(path.join(w.aDir, 'cut.mp4'))).statusCode).toBe(200);
    expect((await f(path.join(path.dirname(w.aDir), 'acme-talk.mp4'))).statusCode).toBe(200);
    for (const p of ['/etc/passwd', path.join(w.cfg.stateDir, 'signing.key'), 'state:/signing.key', path.join(w.bDir, 'cut.mp4'), 'tenants:/beta/uploads/beta-talk.mp4', w.fx.video, 'media:/clip.mp4', path.join(w.aDir, 'escape', 'cut.mp4'), path.join(w.aDir, 'escape.json'), `${w.aDir}/../../../beta/uploads/beta-talk.mp4`]) {
      expect((await f(p)).statusCode, p).toBe(403);
    }
  });

  it('preview/file for the owner: a plan naming "/" or a folder no longer opens the disk (C1)', async () => {
    await fs.writeFile(path.join(w.fx.dir, 'plan.json'), JSON.stringify({ effects: [{ fx: 'orbit', start: 0, end: 1, images: '/', x: os.tmpdir() }] }));
    const f = (p: string) => w.app.inject({ url: `/api/projects/${w.owner}/preview/file?path=${encodeURIComponent(p)}` });
    expect((await f('/etc/passwd')).statusCode).toBe(403);
    expect((await f(path.join(w.cfg.stateDir, 'signing.key'))).statusCode).toBe(403);
    expect((await f(path.join(w.bDir, 'cut.mp4'))).statusCode).toBe(403);
    // a media root file the plan does not name: refused (before, every file of every media root was served)
    await fs.writeFile(path.join(w.fx.root, 'loose.mp4'), 'loose');
    expect((await f(path.join(w.fx.root, 'loose.mp4'))).statusCode).toBe(403);
    // named by the plan: served
    await fs.writeFile(path.join(w.fx.dir, 'plan.json'), JSON.stringify({ effects: [{ fx: 'broll', start: 0, end: 1, src: path.join(w.fx.root, 'loose.mp4') }] }));
    expect((await f(path.join(w.fx.root, 'loose.mp4'))).statusCode).toBe(200);
    // and by the name the editor knows it by (a root name in the query string is mapped like one in a body)
    expect((await f('media:/loose.mp4')).statusCode).toBe(200);
  });

  it('a tenant cannot point its plan at anything outside its project (REST and MCP), and the engine never gets such a plan', async () => {
    const bad = [w.fx.video, 'media:/clip.mp4', 'tenants:/beta/uploads/beta-talk.mp4', path.join(w.bDir, 'assets', 'beta-logo.png'), '../../beta/uploads/beta-talk.mp4', '/etc/passwd', 'file:///etc/passwd'];
    for (const p of bad) {
      const put = await w.app.inject({ method: 'PUT', url: `/api/projects/${w.a}/plan`, headers: bearer(TA), remoteAddress: REMOTE, payload: { effects: [{ fx: 'orbit', start: 0, end: 1, images: p }] } });
      expect(put.statusCode, p).toBe(400);
      const settings = await w.app.inject({ method: 'PATCH', url: `/api/projects/${w.a}/settings`, headers: bearer(TA), remoteAddress: REMOTE, payload: { music: { file: p } } });
      expect(settings.statusCode, p).toBe(400);
    }
    const { client, call } = await mcp(w.studio, 'acme');
    for (const p of bad) expect((await call('add_clip', { id: w.a, fx: 'orbit', start: 0, end: 1, params: { images: p } })).isError, p).toBe(true);
    expect((await call('add_asset', { id: w.a, path: path.join(w.bDir, 'assets', 'beta-logo.png') })).isError).toBe(true);
    await client.close();
    // a plan written into the folder by hand (not through the server): the render refuses it
    await fs.writeFile(path.join(w.aDir, 'plan.json'), JSON.stringify({ effects: [{ fx: 'orbit', start: 0, end: 1, images: path.join(w.bDir, 'assets', 'beta-logo.png') }] }));
    const ran: string[] = [];
    (w.studio.engine as unknown as { run: (cmd: string) => Promise<unknown> }).run = async (cmd) => {
      ran.push(cmd);
      return { ok: true, code: 0, result: {}, error: null };
    };
    const still = await w.app.inject({ method: 'POST', url: `/api/projects/${w.a}/still`, headers: bearer(TA), remoteAddress: REMOTE, payload: { t: 0.5 } });
    expect(still.statusCode).toBeGreaterThanOrEqual(400);
    expect(still.body).toContain('outside this project');
    expect(ran).toEqual([]);
  });
});

describe('attack: no server path in any response', () => {
  let w: World;
  beforeAll(async () => {
    w = await world();
  });
  afterAll(() => w.close());

  it('REST: projects, details, plans, jobs, assets, health, music, uploads, errors (owner and tenant)', async () => {
    await fs.mkdir(path.join(w.aDir, 'assets'), { recursive: true });
    await fs.writeFile(path.join(w.aDir, 'assets', 'logo.png'), 'png');
    const hold = runAs(tenantActor('acme'), () => w.studio.jobs.submit({ kind: 'still', project: w.a, key: 'x', run: async () => ({ out: path.join(w.aDir, 'renders', 'x.png'), file: path.join(w.aDir, 'renders', 'x.png') }) }));
    await w.studio.jobs.wait(hold.id);
    const calls: [string, Record<string, string>][] = [
      ['/api/projects', {}],
      [`/api/projects/${w.owner}`, {}],
      [`/api/projects/${w.owner}/plan`, {}],
      ['/api/health', {}],
      ['/api/health', bearer(TA)],
      ['/api/jobs', bearer(TA)],
      [`/api/jobs/${hold.id}`, bearer(TA)],
      ['/api/projects', bearer(TA)],
      [`/api/projects/${w.a}`, bearer(TA)],
      [`/api/projects/${w.a}/assets`, bearer(TA)],
      [`/api/projects/${w.a}/versions`, bearer(TA)],
      [`/media/${w.a}/analysis.json`, bearer(TA)],
      ['/api/videos', {}],
      ['/api/trash', {}],
      [`/api/projects/${w.a}/preview/file?path=${encodeURIComponent('/no/such/file.mp4')}`, bearer(TA)],
    ];
    for (const [url, headers] of calls) {
      const r = await w.app.inject({ url, headers, remoteAddress: headers.authorization ? REMOTE : '127.0.0.1' });
      expect(r.statusCode, url).toBeLessThan(500);
      expect(leaks(w.cfg, r.body), `${url}: ${r.body.slice(0, 300)}`).toEqual([]);
    }
    expect((await w.app.inject({ url: `/api/jobs/${hold.id}`, headers: bearer(TA), remoteAddress: REMOTE })).json().result.out).toBe('tenants:/acme/uploads/acme-talk.studio/renders/x.png');
    // an error naming a server file names it by its root
    const missing = await w.app.inject({ method: 'POST', url: '/api/projects', payload: { source: path.join(w.fx.root, 'nope.mp4') } });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error).toContain('media:/nope.mp4');
    expect(leaks(w.cfg, missing.body)).toEqual([]);
  });

  it('a path the client was given comes back as the server\'s own (the editor saves what it read)', async () => {
    const plan = (await w.app.inject({ url: `/api/projects/${w.owner}/plan` })).json();
    plan.effects.push({ fx: 'broll', start: 1, end: 2, src: 'media:/clip.mp4' });
    expect((await w.app.inject({ method: 'PUT', url: `/api/projects/${w.owner}/plan`, payload: plan })).statusCode).toBeLessThan(300);
    const disk = JSON.parse(await fs.readFile(path.join(w.fx.dir, 'plan.json'), 'utf8'));
    expect(disk.effects.find((c: { fx: string }) => c.fx === 'broll').src).toBe(w.fx.video.replace(/\\/g, '/'));
  });

  it('MCP results: project, assets, music, jobs (a tenant\'s session)', async () => {
    const { client, call } = await mcp(w.studio, 'acme');
    for (const [name, args] of [
      ['get_project', { id: w.a }],
      ['list_assets', { id: w.a }],
      ['list_music', {}],
      ['list_projects', {}],
      ['get_plan', { id: w.a }],
      ['get_project', { id: w.b }],
    ] as [string, Record<string, unknown>][]) {
      const r = await call(name, args);
      expect(leaks(w.cfg, r.text), `${name}: ${r.text.slice(0, 200)}`).toEqual([]);
    }
    await client.close();
  });
});

describe('attack: event leakage over the events socket', () => {
  let w: World;
  let port: number;
  beforeAll(async () => {
    w = await world();
    await w.app.listen({ host: '127.0.0.1', port: 0 });
    port = (w.app.server.address() as { port: number }).port;
  });
  afterAll(() => w.close());

  const open = async (headers: Record<string, string>, query = '') => {
    const msgs: { type: string; id?: string; plan?: unknown; job?: { project: string | null }; projects?: string[] }[] = [];
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/events${query}`, { headers });
    ws.on('message', (d) => msgs.push(JSON.parse(String(d))));
    await new Promise((r, j) => {
      ws.once('open', r);
      ws.once('unexpected-response', (q, res) => {
        j(new Error(`socket refused: ${res.statusCode}`));
        q.destroy();
      });
    });
    return { ws, msgs };
  };
  const settle = () => new Promise((r) => setTimeout(r, 300));

  it('a tenant gets the events of its own projects only; documents only for the project it has open', async () => {
    const acme = await open(bearer(TA));
    const acmeOpen = await open(bearer(TA), `?projects=${w.a},${w.b}`);
    const owner = await open({});
    // beta and the owner edit their projects; acme edits its own
    await w.app.inject({ method: 'POST', url: `/api/projects/${w.b}/clips`, headers: bearer(TB), remoteAddress: REMOTE, payload: { fx: 'flash', start: 1, end: 1.2 } });
    await w.app.inject({ method: 'POST', url: `/api/projects/${w.owner}/clips`, payload: { fx: 'flash', start: 1, end: 1.2 } });
    await w.app.inject({ method: 'POST', url: `/api/projects/${w.a}/clips`, headers: bearer(TA), remoteAddress: REMOTE, payload: { fx: 'flash', start: 1, end: 1.2 } });
    runAs(null, () => w.studio.jobs.submit({ kind: 'still', project: w.b, key: 'ev', run: async () => null }));
    await settle();
    const ids = (m: typeof acme.msgs) => [...new Set(m.filter((e) => e.type === 'project').map((e) => e.id))];
    expect(ids(acme.msgs)).toEqual([w.a]);
    expect(ids(acmeOpen.msgs)).toEqual([w.a]);
    expect(ids(owner.msgs)).toEqual([w.owner]);
    expect(acme.msgs.some((e) => e.type === 'job' && e.job?.project === w.b)).toBe(false);
    // not open in that tab: the change is announced without the plan
    expect(acme.msgs.find((e) => e.type === 'project')!.plan).toBeNull();
    expect(acmeOpen.msgs.find((e) => e.type === 'project')!.plan).toBeTruthy();
    // subscribing to another tenant's project subscribes to nothing
    acme.ws.send(JSON.stringify({ type: 'subscribe', projects: [w.b, w.a] }));
    await settle();
    expect(acme.msgs.find((e) => e.type === 'subscribed')!.projects).toEqual([w.a]);
    for (const s of [acme, acmeOpen, owner]) s.ws.close();
  });

  it('without a credential from elsewhere the socket does not open', async () => {
    // a remote peer cannot be faked over a real socket here: a foreign Host header stands for it (DNS rebinding)
    await expect(open({ host: 'evil.example' })).rejects.toThrow(/401/);
  });
});

describe('attack: secrets never reach the engine or ffmpeg', () => {
  it('the engine environment is an allowlist: no token, tenant token, MCP token, cloud key or database URL', () => {
    const env = {
      PATH: '/usr/bin',
      HOME: '/home/x',
      LANG: 'C.UTF-8',
      RS_JSON: '1',
      PYTHONUTF8: '1',
      PYTHON_CPU_COUNT: '6',
      REEL_PATH_MAP: 'a=b',
      REEL_TOKEN: 'owner-secret',
      REEL_TENANTS: 'acme=secret',
      REEL_MCP_TOKENS: 'secret=*',
      REEL_SESSION_SECRET: 'x',
      AWS_SECRET_ACCESS_KEY: 'x',
      AWS_ACCESS_KEY_ID: 'x',
      DATABASE_URL: 'postgres://u:p@h/db',
      GITHUB_TOKEN: 'x',
      HF_TOKEN: 'x',
      OPENAI_API_KEY: 'x',
      NODE_OPTIONS: '--require /tmp/evil.js',
      LD_PRELOAD: '/tmp/evil.so',
    };
    const out = cleanEnv(env);
    expect(Object.keys(out).sort()).toEqual(['HOME', 'LANG', 'PATH', 'PYTHONUTF8', 'PYTHON_CPU_COUNT', 'REEL_PATH_MAP', 'RS_JSON']);
    const saved = { ...process.env };
    try {
      Object.assign(process.env, env);
      const e = engineEnv({ stateDir: '/tmp/state' }, { RS_JSON: '1' });
      for (const k of ['REEL_TOKEN', 'REEL_TENANTS', 'REEL_MCP_TOKENS', 'AWS_SECRET_ACCESS_KEY', 'DATABASE_URL', 'HF_TOKEN', 'NODE_OPTIONS', 'LD_PRELOAD']) expect(e[k], k).toBeUndefined();
      expect(e.PYTHONIOENCODING).toBe('utf-8');
    } finally {
      for (const k of Object.keys(env)) if (!(k in saved)) delete process.env[k];
      Object.assign(process.env, saved);
    }
  });

  it('a real child started with that environment sees no secret', () => {
    const r = spawnSync(process.execPath, ['-e', 'process.stdout.write(JSON.stringify(Object.keys(process.env)))'], { env: cleanEnv({ ...process.env, REEL_TOKEN: 'leak-me', REEL_TENANTS: 'acme=leak' }) });
    const keys = JSON.parse(String(r.stdout)) as string[];
    expect(keys).not.toContain('REEL_TOKEN');
    expect(keys).not.toContain('REEL_TENANTS');
  });

  it('every process the server starts gets an explicit environment (none inherits the server\'s own)', () => {
    const src = path.join(__dirname, '..', 'src');
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : []));
    const bare: string[] = [];
    for (const f of files(src)) {
      const lines = readFileSync(f, 'utf8').split('\n');
      lines.forEach((l, i) => {
        if (!/\bspawn(Sync)?\(/.test(l) || /taskkill/.test(l) || /^\s*(\/\/|\*)/.test(l)) return;
        const near = lines.slice(i, i + 4).join('\n');
        if (!/env:/.test(near)) bare.push(`${path.relative(src, f)}:${i + 1}`);
      });
    }
    expect(bare).toEqual([]);
  });
});

describe('attack: quota bypass', () => {
  let w: World;
  beforeAll(async () => {
    w = await world({ tenants: parseTenants(`acme=${TA},${TA2}|jobs=1,upload=1MB,storage=2MB,export_minutes=0,scene_builds=0;beta=${TB}`) });
  });
  afterAll(() => w.close());

  it('an upload over the size limit is a 413 before a byte is sent', async () => {
    const r = await w.app.inject({ method: 'POST', url: '/api/uploads', headers: bearer(TA), remoteAddress: REMOTE, payload: { name: 'big.mp4', size: 2 * 1024 * 1024, purpose: 'project' } });
    expect(r.statusCode).toBe(413);
    expect(r.json()).toMatchObject({ quota: 'upload' });
  });

  it('many uploads each under the limit cannot add up past the storage quota (bytes are held while they run)', async () => {
    const ok = [];
    let refused = 0;
    for (let i = 0; i < 4; i++) {
      const r = await w.app.inject({ method: 'POST', url: '/api/uploads', headers: bearer(i % 2 ? TA2 : TA), remoteAddress: REMOTE, payload: { name: `p${i}.mp4`, size: 900 * 1024, purpose: 'project' } });
      if (r.statusCode === 201 || r.statusCode === 200) ok.push(r.json().id);
      else {
        expect(r.statusCode).toBe(413);
        expect(r.json().quota).toBe('storage');
        refused++;
      }
    }
    expect(ok.length).toBe(2);
    expect(refused).toBe(2);
    // another tenant is not affected by acme's quota
    expect((await w.app.inject({ method: 'POST', url: '/api/uploads', headers: bearer(TB), remoteAddress: REMOTE, payload: { name: 'b.mp4', size: 900 * 1024, purpose: 'project' } })).statusCode).toBeLessThan(300);
    for (const id of ok) await w.app.inject({ method: 'DELETE', url: `/api/uploads/${id}`, headers: bearer(TA), remoteAddress: REMOTE });
  });

  it('concurrent jobs: past the limit a 429, for every token of the tenant, other tenants unaffected', async () => {
    const block = () => new Promise<null>(() => undefined);
    const first = runAs(tenantActor('acme'), () => w.studio.jobs.submit({ kind: 'still', project: w.a, key: '1', run: block }));
    expect(() => runAs(tenantActor('acme'), () => w.studio.jobs.submit({ kind: 'preview', project: w.a, run: block }))).toThrow(/too many jobs/);
    const rest = await w.app.inject({ method: 'POST', url: `/api/projects/${w.a}/retry`, headers: bearer(TA2), remoteAddress: REMOTE });
    expect(rest.statusCode).toBe(429);
    expect(runAs(tenantActor('beta'), () => w.studio.jobs.submit({ kind: 'still', project: w.b, key: 'b', run: async () => null })).id).toMatch(/^j_/);
    w.studio.jobs.cancel(first.id);
  });

  it('export minutes and scene builds: 429 when used up', async () => {
    const ex = await w.app.inject({ method: 'POST', url: `/api/projects/${w.a}/export`, headers: bearer(TA), remoteAddress: REMOTE, payload: { preset: 'reels-1080' } });
    expect(ex.statusCode).toBe(429);
    expect(ex.json().quota).toBe('export_minutes');
    const rd = await w.app.inject({ method: 'POST', url: `/api/projects/${w.a}/render`, headers: bearer(TA), remoteAddress: REMOTE });
    expect(rd.statusCode).toBe(429);
    const sc = await w.app.inject({ method: 'POST', url: `/api/projects/${w.a}/scenes/build`, headers: bearer(TA), remoteAddress: REMOTE, payload: { template: 'x', start: 0, end: 1, params: {} } });
    expect(sc.statusCode).toBe(429);
    expect(sc.json().quota).toBe('scene_builds');
    // the owner has no limits by default
    expect((await w.studio.quotas.report('owner')).export_minutes.limit).toBeNull();
  });
});

describe('attack: effect previews come from the bundled sample only', () => {
  it('whatever project a client names, the loops are made from the engine\'s own scene; loops made from footage are purged', async () => {
    const w = await world();
    try {
      const runs: string[][] = [];
      (w.studio.engine as unknown as { run: (cmd: string, argv: string[]) => Promise<unknown> }).run = async (cmd, argv) => {
        if (cmd === 'thumbs') runs.push(argv);
        return { ok: true, code: 0, result: {}, error: null };
      };
      // a sample pinned from someone's cut by an older server
      await fs.mkdir(path.join(w.studio.fxThumbs.dir, 'sample'), { recursive: true });
      await fs.writeFile(path.join(w.studio.fxThumbs.dir, 'sample', 'sample.json'), JSON.stringify({ kind: 'video', source: w.fx.video }));
      await fs.mkdir(path.join(w.studio.fxThumbs.dir, 'v1-abc'), { recursive: true });
      await fs.writeFile(path.join(w.studio.fxThumbs.dir, 'v1-abc', 'zoom.mp4'), 'frames of a user');
      await w.app.inject({ method: 'POST', url: '/api/fx-thumbs/want', headers: bearer(TA), remoteAddress: REMOTE, payload: { keys: ['zoom'], project: w.b } });
      await (w.studio.fxThumbs as unknown as { run: () => Promise<void> }).run();
      expect(runs.length).toBeGreaterThan(0);
      for (const r of runs) {
        expect(r.slice(r.indexOf('--sample'), r.indexOf('--sample') + 2)).toEqual(['--sample', 'synthetic']);
        for (const user of [w.fx.dir, w.fx.video, w.aDir, w.bDir]) expect(r.join(' ')).not.toContain(user);
      }
      expect(await fs.stat(path.join(w.studio.fxThumbs.dir, 'v1-abc')).catch(() => null)).toBeNull();
      expect((await w.studio.fxThumbs.index()).sample).toBeNull();
    } finally {
      await w.close();
    }
  });
});

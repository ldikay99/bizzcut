// Frame-exact sound design and the user's sound libraries over MCP and REST (services/sfxDesign.ts): what the
// service hands the engine, what it saves (one revision, only its own sounds replaced, the library turned on),
// errors that say how to fix, and isolation: another project, a session bound to another project and another
// tenant can neither list, search, place nor play a library, nor import another project's files into one.
// The last block runs the real engine end to end when the repo's Python is there.
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Config } from '../src/config.js';
import type { RunResult } from '../src/engine/engine.js';
import { buildApp } from '../src/http/app.js';
import { createMcpServer, TOOL_NAMES } from '../src/mcp/server.js';
import { SFX_TOOL_NAMES } from '../src/mcp/sfxTools.js';
import { NOT_RECORDED } from '../src/mcp/vaultTools.js';
import { mcpActor, mcpActorFor, type Actor } from '../src/services/scope.js';
import { Studio } from '../src/services/studio.js';
import { parseQuotas, parseTenants } from '../src/services/tenants.js';
import { makeFixture, SAMPLE_TIMELINE, type Fixture } from './helpers.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TA = 'acme-token-0123456789abcdef';
const TB = 'beta-token-0123456789abcdef';

type Call = (name: string, args?: Record<string, unknown>) => Promise<{ isError: boolean; text: string; data: Record<string, unknown> }>;

async function connect(studio: Studio, actor: Actor): Promise<{ client: Client; call: Call }> {
  const [x, y] = InMemoryTransport.createLinkedPair();
  await createMcpServer(studio, actor).connect(x);
  const client = new Client({ name: 'sfx-test', version: '1' });
  await client.connect(y);
  const call: Call = async (name, args = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { type: string; text?: string }[] };
    const text = r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      /* an error message */
    }
    return { isError: !!r.isError, text, data };
  };
  return { client, call };
}

async function addProject(dir: string, name: string, plan: unknown) {
  const d = path.join(dir, `${name}.studio`);
  await fs.mkdir(path.join(d, 'assets'), { recursive: true });
  await fs.writeFile(path.join(dir, `${name}.mp4`), `source of ${name}`);
  await fs.writeFile(path.join(d, 'cut.mp4'), `cut of ${name}`);
  await fs.writeFile(path.join(d, 'cut.timeline.json'), JSON.stringify(SAMPLE_TIMELINE));
  await fs.writeFile(path.join(d, 'edl.json'), JSON.stringify({ segments: [{ start: 0, end: 12.4 }], fps: 30, audio: 'voice' }));
  await fs.writeFile(path.join(d, 'words_out.json'), JSON.stringify([{ w: 'hello', s: 0, e: 0.4 }]));
  await fs.writeFile(path.join(d, 'analysis.json'), JSON.stringify({ duration: 12.4, language: 'en', probe: { w: 540, h: 960, fps: 30 }, words: [] }));
  await fs.writeFile(path.join(d, 'plan.json'), JSON.stringify(plan));
  return d;
}

/** A fake `python -m studio sound sfx ...`: libraries are folders with pack.json under <--project>/sounds. */
function fakeEngine(calls: string[][]) {
  const ok = (result: Record<string, unknown>): RunResult => ({ ok: true, code: 0, result, error: null, detail: null, jsonMode: true, canceled: false, tail: [] });
  const bad = (error: string): RunResult => ({ ok: false, code: 1, result: {}, error, detail: null, jsonMode: true, canceled: false, tail: [] });
  return async (cmd: string, args: string[]): Promise<RunResult> => {
    calls.push([cmd, ...args]);
    if (cmd !== 'sound' || args[0] !== 'sfx') return bad(`no engine for ${cmd} ${args[0]} in this test`);
    const opt = (k: string) => (args.includes(k) ? args[args.indexOf(k) + 1]! : undefined);
    const op = args[1];
    if (op === 'moments') return ok({ moments: [{ t: 1, frame: 30, kind: 'graphic_in', covered: null }], summary: { moments: 1, holes: 1 } });
    if (op === 'place') {
      const pack = opt('--pack');
      const plan = JSON.parse(await fs.readFile(opt('--plan')!, 'utf8')) as { effects: unknown[] };
      return ok({
        cues: [
          { t: 1.0, event: pack ? `pack:${pack}_whoosh` : 'pop', gain_db: -2, by: 'sfx', frame: 30, src: pack ? 'library' : 'bank' },
          { t: 2.0, event: 'ui:glass/success', gain_db: 0, by: 'sfx', frame: 60, src: 'ui-set' },
        ],
        report: { placed: 2, clips_seen: plan.effects.length, decisions: Array.from({ length: 100 }, (_, i) => ({ t: i, result: 'silent' })) },
        seconds: 0.1,
      });
    }
    if (op === 'verify') return ok({ ok: true, sync: { judged: 2, within_one_frame_pct: 100 }, problems: [] });
    if (op === 'uiset') return ok({ families: [{ name: 'glass' }], categories: {} });
    if (op === 'library') {
      const sub = args[2];
      const root = path.join(opt('--project')!, 'sounds', opt('--pack')!);
      if (sub === 'import') {
        const files = (await fs.readFile(opt('--list')!, 'utf8')).split('\n').filter(Boolean);
        await fs.mkdir(root, { recursive: true });
        await fs.writeFile(path.join(root, 'pack.json'), JSON.stringify({ sounds: files.map((f) => ({ name: path.basename(f, path.extname(f)), file: 'x.wav' })) }));
        return ok({ pack: opt('--pack'), added: files.map((f) => ({ name: path.basename(f, path.extname(f)), role: 'whoosh' })), failed: [], summary: { sounds: files.length } });
      }
      if (sub === 'search') {
        if (!existsSync(path.join(root, 'pack.json'))) return bad(`no pack ${opt('--pack')}`);
        return ok({ pack: opt('--pack'), query: opt('--query'), results: [{ name: 'boom', event: 'pack:boom', score: 3 }], matched: 1 });
      }
    }
    return bad('unknown sfx command');
  };
}

describe('sound design over MCP and REST', () => {
  let fx: Fixture;
  let studio: Studio;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let owner: Awaited<ReturnType<typeof connect>>;
  let onlyB: Awaited<ReturnType<typeof connect>>;
  let idA: string;
  let idB: string;
  const calls: string[][] = [];

  beforeAll(async () => {
    fx = await makeFixture({ plan: { sfx: true, effects: [{ id: 't1', fx: 'text', start: 1, end: 2, text: 'Hi' }], audio: { sounds: [{ t: 5, sound: 'shutter' }, { t: 0.5, event: 'pop', by: 'sfx' }] } } });
    await fs.mkdir(path.join(fx.dir, 'assets', 'sfx'), { recursive: true });
    for (const f of ['sfx/whoosh_a.wav', 'sfx/boom.wav', 'sfx/readme.txt', 'click.mp3']) await fs.writeFile(path.join(fx.dir, 'assets', f), Buffer.alloc(512, 3));
    const dirB = await addProject(fx.root, 'other', { effects: [] });
    await fs.writeFile(path.join(dirB, 'assets', 'bell.wav'), Buffer.alloc(256, 2));
    studio = new Studio(fx.cfg);
    (studio.engine as unknown as { run: unknown }).run = fakeEngine(calls);
    const refs = await studio.projects.scan();
    idA = refs.find((r) => r.stem === 'clip')!.id;
    idB = refs.find((r) => r.stem === 'other')!.id;
    owner = await connect(studio, mcpActor({ key: 'mcp:all' }));
    onlyB = await connect(studio, mcpActor({ projects: new Set([idB]), key: 'mcp:b' }));
    ({ app, close } = await buildApp(studio));
  });
  afterAll(async () => {
    await owner.client.close();
    await onlyB.client.close();
    await close();
    await studio.close();
    await fx.cleanup();
  });

  it('lists the tools; libraries stay out of the usage record', async () => {
    const names = (await owner.client.listTools()).tools.map((t) => t.name);
    for (const n of SFX_TOOL_NAMES) expect(names).toContain(n);
    expect(TOOL_NAMES).toEqual(expect.arrayContaining(SFX_TOOL_NAMES));
    expect(NOT_RECORDED.has('sound_library_import') && NOT_RECORDED.has('sound_library_search')).toBe(true);
    const g = await owner.call('get_sfx_guide', { topic: 'timing' });
    expect(g.text).toMatch(/12 ms/);
  });

  it('sfx_place saves its cues in one revision, keeps sounds placed by hand, replaces only its own', async () => {
    const before = (await studio.history(idA)).revisions.length;
    const r = await owner.call('sfx_place', { id: idA, density: 'rich', ui_family: 'glass' });
    expect(r.isError, r.text).toBe(false);
    expect(r.data.placed).toBe(2);
    expect((r.data.report as { decisions: unknown[]; more_decisions: number }).decisions.length).toBe(80);
    const plan = await studio.getPlan(idA);
    const sounds = (plan.audio as { sounds: Record<string, unknown>[] }).sounds;
    expect(sounds.map((s) => s.t)).toEqual([1, 2, 5]);
    expect(sounds.find((s) => s.t === 5)).toEqual({ t: 5, sound: 'shutter' });
    expect(sounds.filter((s) => s.by === 'sfx').length).toBe(2);
    expect((await studio.history(idA)).revisions.length).toBeGreaterThan(before);
    const last = calls.filter((c) => c[2] === 'place').at(-1)!;
    expect(last).toEqual(expect.arrayContaining(['sfx', 'place', '--density', 'rich', '--family', 'glass']));
    // the engine got the plan of the version as a file it may read, removed afterwards
    expect(existsSync(last[last.indexOf('--plan') + 1]!)).toBe(false);
    // again: still two of its own
    await owner.call('sfx_place', { id: idA });
    expect(((await studio.getPlan(idA)).audio as { sounds: unknown[] }).sounds.length).toBe(3);
    // dry run saves nothing
    const rev = (await studio.history(idA)).revisions.length;
    expect((await owner.call('sfx_place', { id: idA, dry_run: true })).data.dry_run).toBe(true);
    expect((await studio.history(idA)).revisions.length).toBe(rev);
    // clear removes only its own
    expect((await owner.call('sfx_clear', { id: idA })).data.removed).toBe(2);
    expect(((await studio.getPlan(idA)).audio as { sounds: unknown[] }).sounds).toEqual([{ t: 5, sound: 'shutter' }]);
  });

  it('errors say how to fix', async () => {
    expect((await owner.call('sfx_place', { id: idA, library: 'nope' })).text).toMatch(/no sound library "nope" in this project.*sound_library_import/);
    expect((await owner.call('sound_library_import', { id: idA, library: 'mine' })).text).toMatch(/give assets .* or match/);
    expect((await owner.call('sound_library_import', { id: idA, library: 'mine', assets: ['sfx/readme.txt'] })).text).toMatch(/none of the files.*a library takes/);
    expect((await owner.call('sound_library_search', { id: idA })).text).toMatch(/library: the name of a sound library/);
    const rest = await app.inject({ method: 'POST', url: `/api/projects/${idA}/sfx/place`, payload: { density: 'loud' } });
    expect(rest.statusCode).toBe(400);
  });

  it('a library: import by pattern, search, and sfx_place uses it first and turns it on', async () => {
    const imp = await owner.call('sound_library_import', { id: idA, library: 'mine', match: 'sfx/*' });
    expect(imp.isError, imp.text).toBe(false);
    expect((imp.data.added as { name: string }[]).map((a) => a.name).sort()).toEqual(['boom', 'whoosh_a']);
    // the engine got files of this project's assets only, and the answer names no server folder
    const list = calls.filter((c) => c[2] === 'library').at(-1)!;
    expect(list).toContain('import');
    expect(imp.text).not.toContain(fx.root);
    const s = await owner.call('sound_library_search', { id: idA, library: 'mine', query: 'deep boom', max_dur: 2 });
    expect((s.data.results as { name: string }[])[0]!.name).toBe('boom');
    const p = await owner.call('sfx_place', { id: idA, library: 'mine' });
    expect(p.data.sound_pack).toBe('mine');
    expect((await studio.getPlan(idA)).sound_pack).toBe('mine');
    expect(calls.filter((c) => c[2] === 'place').at(-1)).toEqual(expect.arrayContaining(['--pack', 'mine']));
    // REST twins
    expect((await app.inject({ url: `/api/projects/${idA}/sound-libraries/mine/search?query=boom` })).json().results[0].name).toBe('boom');
    expect((await app.inject({ url: `/api/projects/${idA}/sfx/moments` })).json().summary.holes).toBe(1);
    expect((await app.inject({ url: `/api/projects/${idA}/sfx/verify` })).json().ok).toBe(true);
    expect((await app.inject({ url: '/api/ui-sounds?family=glass' })).statusCode).toBe(200);
  });

  it('isolation: another project cannot search, use or import into a library, nor reach this project\'s files', async () => {
    // the library lives in A: B has none, by any door
    expect((await owner.call('sound_library_search', { id: idB, library: 'mine', query: 'boom' })).text).toMatch(/no sound library "mine" in this project/);
    expect((await owner.call('sfx_place', { id: idB, library: 'mine' })).text).toMatch(/no sound library "mine"/);
    expect((await app.inject({ url: `/api/projects/${idB}/sound-libraries/mine/search?query=boom` })).statusCode).toBe(404);
    expect((await owner.call('list_sound_packs', { id: idB })).text).not.toContain('mine');
    // A's files cannot be imported into B's library (absolute path, .. or another project's asset name)
    const absA = path.join(fx.dir, 'assets', 'sfx', 'boom.wav');
    const r1 = await owner.call('sound_library_import', { id: idB, library: 'stolen', assets: [absA, '../clip.studio/assets/sfx/boom.wav', 'sfx/boom.wav'] });
    expect(r1.isError).toBe(true);
    expect(r1.text).toMatch(/none of the files/);
    expect(existsSync(path.join(fx.root, 'other.studio', 'sounds', 'stolen'))).toBe(false);
    const r2 = await owner.call('sound_library_import', { id: idB, library: 'stolen', match: '../clip.studio/assets/*' });
    expect(r2.text).toMatch(/no ".."/);
    // a session bound to B does not see A at all
    for (const [tool, args] of [
      ['sound_library_search', { id: idA, library: 'mine', query: 'x' }],
      ['sfx_place', { id: idA }],
      ['sfx_moments', { id: idA }],
      ['sfx_verify', { id: idA }],
      ['sfx_clear', { id: idA }],
      ['sound_library_import', { id: idA, library: 'mine', match: '*' }],
    ] as const) {
      const r = await onlyB.call(tool, args);
      expect(r.isError, tool).toBe(true);
      expect(r.text, tool).toMatch(/not found/);
    }
    expect((await studio.getPlan(idA)).sound_pack).toBe('mine');
  });
});

describe('attack: another tenant\'s sound library', () => {
  let fx: Fixture;
  let studio: Studio;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let a: string;
  let b: string;
  let bDir: string;
  const calls: string[][] = [];
  beforeAll(async () => {
    fx = await makeFixture();
    const tenantRoot = path.join(fx.root, 'tenants');
    await addProject(path.join(tenantRoot, 'acme', 'uploads'), 'acme-talk', { effects: [] });
    bDir = await addProject(path.join(tenantRoot, 'beta', 'uploads'), 'beta-talk', { effects: [] });
    await fs.writeFile(path.join(bDir, 'assets', 'beta-hit.wav'), Buffer.alloc(256, 1));
    await fs.mkdir(path.join(bDir, 'sounds', 'beta-lib'), { recursive: true });
    await fs.writeFile(path.join(bDir, 'sounds', 'beta-lib', 'pack.json'), JSON.stringify({ sounds: [{ name: 'beta_secret_hit', file: 'x.wav' }] }));
    const cfg: Config = { ...fx.cfg, tenantRoot, tenants: parseTenants(`acme=${TA};beta=${TB}`, parseQuotas('')) };
    studio = new Studio(cfg);
    (studio.engine as unknown as { run: unknown }).run = fakeEngine(calls);
    const refs = await studio.projects.scan();
    a = refs.find((r) => r.stem === 'acme-talk')!.id;
    b = refs.find((r) => r.stem === 'beta-talk')!.id;
    ({ app, close } = await buildApp(studio));
  });
  afterAll(async () => {
    await close();
    await studio.close();
    await fx.cleanup();
  });

  it('acme over MCP: beta\'s project and library do not exist; the engine is never asked', async () => {
    const acme = await connect(studio, mcpActorFor(studio.cfg, { owner: 'acme' }));
    const n = calls.length;
    for (const [tool, args] of [
      ['sound_library_search', { id: b, library: 'beta-lib', query: 'hit' }],
      ['sound_library_import', { id: b, library: 'beta-lib', assets: ['beta-hit.wav'] }],
      ['sfx_place', { id: b, library: 'beta-lib' }],
      ['sfx_moments', { id: b }],
      ['sfx_verify', { id: b }],
      ['sfx_clear', { id: b }],
    ] as const) {
      const r = await acme.call(tool, args);
      expect(r.isError, tool).toBe(true);
      expect(r.text, tool).toMatch(/not found/);
      expect(r.text).not.toContain('beta_secret_hit');
    }
    expect(calls.length).toBe(n);
    // acme's own project cannot name beta's library either, nor import beta's files by path
    expect((await acme.call('sfx_place', { id: a, library: 'beta-lib' })).text).toMatch(/no sound library "beta-lib" in this project/);
    const steal = await acme.call('sound_library_import', { id: a, library: 'x', assets: [path.join(bDir, 'assets', 'beta-hit.wav')] });
    expect(steal.isError).toBe(true);
    expect(steal.text).toMatch(/not a file of this project/);
    await acme.client.close();
  });

  it('acme over REST: beta\'s routes answer 404 and change nothing', async () => {
    const before = await fs.readFile(path.join(bDir, 'plan.json'), 'utf8');
    const h = { authorization: `Bearer ${TA}` };
    const remote = '203.0.113.9';
    for (const [method, url, payload] of [
      ['GET', `/api/projects/${b}/sound-libraries/beta-lib/search?query=hit`, undefined],
      ['POST', `/api/projects/${b}/sound-libraries/beta-lib`, { assets: ['beta-hit.wav'] }],
      ['POST', `/api/projects/${b}/sfx/place`, {}],
      ['GET', `/api/projects/${b}/sfx/moments`, undefined],
      ['GET', `/api/projects/${b}/sfx/verify`, undefined],
      ['DELETE', `/api/projects/${b}/sfx`, undefined],
    ] as const) {
      const r = await app.inject({ method, url, headers: h, remoteAddress: remote, payload });
      expect(r.statusCode, `${method} ${url} ${r.body}`).toBe(404);
      expect(r.body).not.toContain('beta_secret_hit');
    }
    expect(await fs.readFile(path.join(bDir, 'plan.json'), 'utf8')).toBe(before);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// the real engine (python -m studio sound sfx), when the repo's Python is on this machine
// ---------------------------------------------------------------------------------------------------------------

function findPython(): string | null {
  const given = process.env.REEL_TEST_PYTHON;
  if (given) return existsSync(given) ? given : null;
  let d = REPO;
  for (let i = 0; i < 5; i++) {
    for (const p of [path.join(d, '.venv', 'Scripts', 'python.exe'), path.join(d, '.venv', 'bin', 'python')]) if (existsSync(p)) return p;
    d = path.dirname(d);
  }
  return null;
}

/** a 48 kHz mono 16-bit WAV of `kind` (a click or a noise whoosh) */
function wav(kind: 'click' | 'whoosh'): Buffer {
  const sr = 48000, n = kind === 'click' ? 2400 : 28800;
  const data = Buffer.alloc(n * 2);
  let seed = 7;
  for (let i = 0; i < n; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const noise = (seed / 0x7fffffff) * 2 - 1;
    const t = i / sr;
    const env = kind === 'click' ? Math.exp(-t / 0.004) : Math.sin((Math.PI * i) / n) ** 2;
    data.writeInt16LE(Math.round(noise * env * 16000), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

const PY = findPython();
describe.skipIf(!PY)('the real engine', () => {
  let fx: Fixture;
  let studio: Studio;
  let call: Call;
  let client: Client;
  let id: string;
  beforeAll(async () => {
    fx = await makeFixture({
      plan: {
        sfx: true,
        effects: [
          { id: 'g1', fx: 'text', start: 0.5, end: 2, text: 'Hook' },
          { id: 'g2', fx: 'light-leak', start: 6.5, end: 7.1, at: 6.8 },
          { id: 'g3', fx: 'counter', start: 9.0, end: 11 },
        ],
      },
    });
    await fs.mkdir(path.join(fx.dir, 'assets', 'lib'), { recursive: true });
    await fs.writeFile(path.join(fx.dir, 'assets', 'lib', 'Soft Click.wav'), wav('click'));
    await fs.writeFile(path.join(fx.dir, 'assets', 'lib', 'Air Whoosh.wav'), wav('whoosh'));
    studio = new Studio({ ...fx.cfg, python: PY! });
    id = (await studio.projects.scan())[0]!.id;
    ({ client, call } = await connect(studio, mcpActor({ key: 'mcp:real' })));
  }, 60000);
  afterAll(async () => {
    await client.close();
    await studio.close();
    await fx.cleanup();
  });

  it('moments, a library, placement on the frame grid, and a passing verification', async () => {
    const m = await call('sfx_moments', { id });
    expect(m.isError, m.text).toBe(false);
    expect((m.data.moments as { kind: string }[]).some((x) => x.kind === 'transition')).toBe(true);
    const imp = await call('sound_library_import', { id, library: 'mine', match: 'lib/*.wav' });
    expect(imp.isError, imp.text).toBe(false);
    expect((imp.data.added as { name: string; role: string }[]).map((a) => `${a.name}:${a.role}`).sort()).toEqual(['air_whoosh:whoosh', 'soft_click:click']);
    const s = await call('sound_library_search', { id, library: 'mine', query: 'airy whoosh' });
    expect((s.data.results as { name: string }[])[0]!.name).toBe('air_whoosh');
    const p = await call('sfx_place', { id, library: 'mine', density: 'rich' });
    expect(p.isError, p.text).toBe(false);
    const cues = p.data.cues as { t: number; frame: number; lead_ms: number; event: string; src: string }[];
    expect(cues.length).toBeGreaterThan(1);
    for (const c of cues) expect(Math.abs(c.t - (c.frame / 30 + c.lead_ms / 1000))).toBeLessThan(1e-3);
    expect(cues.some((c) => c.src === 'library' && c.event.startsWith('pack:'))).toBe(true);
    const v = await call('sfx_verify', { id });
    expect(v.isError, v.text).toBe(false);
    expect((v.data.sync as { within_one_frame_pct?: number }).within_one_frame_pct).toBe(100);
    expect((v.data.peaks as { true_peak_dbtp: number }).true_peak_dbtp).toBeLessThanOrEqual(-1);
    expect(v.text).not.toContain(fx.root);
  }, 180000);
});

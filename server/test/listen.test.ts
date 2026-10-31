// Listening tools (docs/AI.md "Listening"): check_sound, listen_timeline, listen_describe / match / find / compare and
// get_sound_guide over MCP and REST. Without the engine the rules run: one source only, sources inside the project only
// (assets, exports, finals, the source video), another tenant's project and files unknown, traversal and absolute
// paths refused, messages that say how to fix. With the engine (REEL_PYTHON or the repo's .venv) and ffmpeg, a
// synthetic sound of the project is described, matched, found and compared end to end.
import { spawnSync } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { createMcpServer, TOOL_NAMES } from '../src/mcp/server.js';
import { LISTEN_TOOL_NAMES } from '../src/mcp/listenTools.js';
import { mcpActor, mcpActorFor, type Actor } from '../src/services/scope.js';
import { soundGuide, SOUND_GUIDE_TOPICS } from '../src/services/soundGuide.js';
import { Studio } from '../src/services/studio.js';
import { parseQuotas, parseTenants } from '../src/services/tenants.js';
import { hasFfmpeg, makeFixture, SAMPLE_TIMELINE, type Fixture } from './helpers.js';

const REPO = path.resolve(import.meta.dirname, '..', '..');
const PY = [process.env.REEL_PYTHON, path.join(REPO, '.venv', 'Scripts', 'python.exe'), path.join(REPO, '.venv', 'bin', 'python')].find(
  (p) => p && existsSync(p) && spawnSync(p, ['-c', 'import numpy, cv2, PIL'], { windowsHide: true }).status === 0,
);
const engine = !!PY && hasFfmpeg;
const TA = 'acme-token-0123456789abcdef';
const TB = 'beta-token-0123456789abcdef';

async function connect(studio: Studio, actor?: Actor) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createMcpServer(studio, actor).connect(a);
  const client = new Client({ name: 'listen-test', version: '1' });
  await client.connect(b);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { type: string; text?: string }[] };
    const text = r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
    let data: Record<string, unknown> | null = null;
    try {
      data = JSON.parse(r.content.find((c) => c.type === 'text')?.text ?? 'null');
    } catch {
      /* an error message */
    }
    return { isError: !!r.isError, text, data, images: r.content.filter((c) => c.type === 'image').length };
  };
  return { client, call };
}

async function addProject(dir: string, name: string) {
  const d = path.join(dir, `${name}.studio`);
  await fs.mkdir(path.join(d, 'renders'), { recursive: true });
  await fs.mkdir(path.join(d, 'assets'), { recursive: true });
  await fs.writeFile(path.join(dir, `${name}.mp4`), `source of ${name}`);
  await fs.writeFile(path.join(d, 'cut.mp4'), `cut of ${name}`);
  await fs.writeFile(path.join(d, 'cut.timeline.json'), JSON.stringify(SAMPLE_TIMELINE));
  await fs.writeFile(path.join(d, 'edl.json'), JSON.stringify({ segments: [{ start: 0, end: 6.8 }], fps: 30, audio: 'voice' }));
  await fs.writeFile(path.join(d, 'words_out.json'), JSON.stringify([{ w: `secret-${name}`, s: 0, e: 0.4 }]));
  await fs.writeFile(path.join(d, 'analysis.json'), JSON.stringify({ duration: 12.4, language: 'en', probe: { w: 540, h: 960, fps: 30 }, words: [] }));
  await fs.writeFile(path.join(d, 'plan.json'), JSON.stringify({ effects: [] }));
  await fs.writeFile(path.join(d, 'assets', `${name}-voice.wav`), 'RIFF not really a wav');
  return d;
}

describe('listening tools: the rules (no engine needed)', () => {
  let fx: Fixture;
  let studio: Studio;
  let a: string;
  let b: string;
  let bDir: string;
  beforeAll(async () => {
    fx = await makeFixture();
    const tenantRoot = path.join(fx.root, 'tenants');
    await addProject(path.join(tenantRoot, 'acme', 'uploads'), 'acme-talk');
    bDir = await addProject(path.join(tenantRoot, 'beta', 'uploads'), 'beta-talk');
    await fs.mkdir(path.join(bDir, '..', 'exports'), { recursive: true });
    studio = new Studio({ ...fx.cfg, tenantRoot, tenants: parseTenants(`acme=${TA};beta=${TB}`, parseQuotas('')) });
    const refs = await studio.projects.scan();
    a = refs.find((r) => r.stem === 'acme-talk')!.id;
    b = refs.find((r) => r.stem === 'beta-talk')!.id;
  });
  afterAll(async () => {
    await studio.close();
    await fx.cleanup();
  });

  it('registers every listening tool, in the tool list too', async () => {
    const { client } = await connect(studio, mcpActor());
    const names = (await client.listTools()).tools.map((t) => t.name);
    for (const n of LISTEN_TOOL_NAMES) {
      expect(names).toContain(n);
      expect(TOOL_NAMES).toContain(n);
    }
    // every listening tool explains itself
    for (const t of (await client.listTools()).tools.filter((t) => LISTEN_TOOL_NAMES.includes(t.name))) expect((t.description ?? '').length).toBeGreaterThan(120);
    expect((await client.listPrompts()).prompts.map((p) => p.name)).toContain('fix_sound');
    await client.close();
  });

  it('a tenant cannot listen to another tenant\'s project or its files, by id, by path or by name', async () => {
    const { client, call } = await connect(studio, mcpActorFor(studio.cfg, { owner: 'acme' }));
    for (const [tool, args] of [
      ['check_sound', {}], ['listen_timeline', {}], ['listen_describe', { source: { asset: 'beta-talk-voice.wav' } }],
      ['listen_match', { source: { asset: 'beta-talk-voice.wav' }, query: 'a click' }], ['listen_find', { source: { source: true }, query: 'a pop' }],
      ['listen_compare', { a: { asset: 'beta-talk-voice.wav' }, b: { asset: 'beta-talk-voice.wav' } }],
    ] as const) {
      const r = await call(tool, { id: b, ...args });
      expect(r.isError, `${tool}: ${r.text}`).toBe(true);
      expect(r.text).toMatch(/not found|no project/i);
      expect(r.text).not.toContain('secret-beta-talk');
    }
    // from its own project, reaching for beta's files
    const theirs = path.join(bDir, 'assets', 'beta-talk-voice.wav');
    for (const asset of [theirs, theirs.replace(/\\/g, '/'), '../../../beta/uploads/beta-talk.studio/assets/beta-talk-voice.wav', 'tenants:/beta/uploads/beta-talk.studio/assets/beta-talk-voice.wav']) {
      const r = await call('listen_describe', { id: a, source: { asset } });
      expect(r.isError, asset).toBe(true);
      expect(r.text).toMatch(/not a file of this project|no file/);
    }
    for (const exp of ['../beta-talk.mp4', '..\\x.mp4', 'sub/x.mp4']) {
      const r = await call('listen_describe', { id: a, source: { export: exp } });
      expect(r.isError).toBe(true);
      expect(r.text).toContain('no folders');
    }
    expect((await call('listen_describe', { id: a, source: { export: 'nothing.mp4' } })).text).toContain('no export "nothing.mp4"');
    expect((await call('listen_describe', { id: a, source: { final: 'b' } })).text).toContain('no final render');
    await client.close();
  });

  it('one source, a file where the edit cannot be read, a query where one is needed: errors say how to fix', async () => {
    const { client, call } = await connect(studio, mcpActorFor(studio.cfg, { owner: 'acme' }));
    const two = await call('listen_describe', { id: a, source: { asset: 'acme-talk-voice.wav', source: true } });
    expect(two.text).toContain('exactly one of');
    const none = await call('listen_describe', { id: a, source: {} });
    expect(none.text).toContain('exactly one of');
    const range = await call('listen_describe', { id: a, source: { asset: 'acme-talk-voice.wav', start: 5, end: 2 } });
    expect(range.text).toContain('must be after start');
    const noq = await call('listen_find', { id: a, source: { asset: 'acme-talk-voice.wav' } });
    expect(noq.text).toContain('give query');
    const bad = await call('listen_describe', { id: a, source: { asset: 'missing.wav' } });
    expect(bad.text).toContain('no file "missing.wav"');
    expect(bad.text).toContain('acme-talk-voice.wav');
    await client.close();
  });

  it('REST: the same doors, scoped the same way; the guide by topic', async () => {
    const { app, close } = await buildApp(studio);
    try {
      const other = await app.inject({ method: 'POST', url: `/api/projects/${b}/listen/describe`, headers: { authorization: `Bearer ${TA}` }, remoteAddress: '203.0.113.7', payload: { source: { asset: 'beta-talk-voice.wav' } } });
      expect(other.statusCode).toBe(404);
      const unknown = await app.inject({ method: 'POST', url: `/api/projects/${a}/listen/hear`, headers: { authorization: `Bearer ${TA}` }, remoteAddress: '203.0.113.7', payload: {} });
      expect(unknown.statusCode).toBe(400);
      const g = await app.inject({ url: '/api/sound-guide?topics=fix,placement' });
      expect(g.statusCode).toBe(200);
      expect(g.json().guide).toContain('set_music');
      expect((await app.inject({ url: '/api/sound-guide?topics=secrets' })).statusCode).toBe(400);
    } finally {
      await close();
    }
  });

  it('the guide is task-scoped: one topic at a time, nothing of the engine', () => {
    for (const t of SOUND_GUIDE_TOPICS) {
      const g = soundGuide([t])!;
      expect(g.length).toBeGreaterThan(200);
      expect(g).not.toMatch(/studio\/sound|hear\.py|def |import /);
    }
    expect(soundGuide(['nope'])).toBeNull();
  });
});

function ff(args: string[]) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { windowsHide: true });
  if (r.status !== 0) throw new Error(String(r.stderr));
}

describe('listening tools: the real engine', () => {
  it.skipIf(!engine)('describe, match, find and compare a sound of the project', async () => {
    const fx = await makeFixture();
    try {
      fx.cfg.python = PY!;
      fx.cfg.repoRoot = REPO;
      const studio = new Studio(fx.cfg);
      const id = (await studio.projects.scan())[0]!.id;
      await fs.mkdir(path.join(fx.dir, 'assets'), { recursive: true });
      // 3 short pitched pops (A5) at 0.5, 1.5 and 2.5 s in quiet noise, and one long 220 Hz tone at 3.5 s
      ff(['-f', 'lavfi', '-i', "aevalsrc='0.001*random(0)+0.6*sin(2*PI*880*t)*exp(-(t-0.5)/0.03)*gte(t,0.5)*lt(t,0.7)+0.6*sin(2*PI*880*t)*exp(-(t-1.5)/0.03)*gte(t,1.5)*lt(t,1.7)+0.6*sin(2*PI*880*t)*exp(-(t-2.5)/0.03)*gte(t,2.5)*lt(t,2.7)+0.3*sin(2*PI*220*t)*gte(t,3.5)*lt(t,4.5)':s=48000:d=5", path.join(fx.dir, 'assets', 'takes.wav')]);
      const { client, call } = await connect(studio, mcpActor());
      const d = await call('listen_describe', { id, source: { asset: 'takes.wav', start: 0.45, end: 0.75 } });
      expect(d.isError, d.text).toBe(false);
      expect(String(d.data!.summary)).toContain('A5');
      expect(d.text).not.toContain(fx.root);
      const m = await call('listen_match', { id, source: { asset: 'takes.wav', start: 0.45, end: 0.75 }, query: 'a short tonal ding', alts: ['a long riser'] });
      expect(m.isError, m.text).toBe(false);
      expect(m.data!.rank).toBe(1);
      const f = await call('listen_find', { id, source: { asset: 'takes.wav' }, query: 'a short pitched blip', top: 3 });
      expect(f.isError, f.text).toBe(false);
      const starts = (f.data!.found as { start: number }[]).map((x) => x.start).sort();
      for (const t of [0.5, 1.5, 2.5]) expect(starts.some((s) => Math.abs(s - t) < 0.06), JSON.stringify(starts)).toBe(true);
      const c = await call('listen_compare', { id, a: { asset: 'takes.wav', start: 0.45, end: 0.75 }, b: { asset: 'takes.wav', start: 3.4, end: 4.6 } });
      expect(c.isError, c.text).toBe(false);
      expect((c.data!.differences as string[]).join(' ')).toMatch(/longer/);
      await client.close();
      await studio.close();
    } finally {
      await fx.cleanup();
    }
  }, 180_000);
});

// The chroma key over MCP / REST (mcp/keyTools.ts, services/chroma.ts): analyze_key is listed and self-describing,
// refuses a clip that is not a chroma key or not in the edit with how to fix it, stays inside the caller's project,
// and with the repo's engine reads a green screen (colour, kind, an empty frame for a plate, what the key does, a
// frame | matte sheet) without server paths in the answer. The effect itself is edited like any other effect.
import { spawnSync } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMcpServer } from '../src/mcp/server.js';
import { KEY_TOOL_NAMES } from '../src/mcp/keyTools.js';
import { Studio } from '../src/services/studio.js';
import { hasFfmpeg, makeFixture, type Fixture } from './helpers.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const venvPython = [process.env.REEL_PYTHON ?? '', path.join(repo, '.venv', 'Scripts', 'python.exe'), path.join(repo, '.venv', 'bin', 'python')].find((p) => p && existsSync(p));

type Res = { content: { type: string; text?: string }[]; isError?: boolean };
const text = (r: unknown) => ((r as Res).content.find((c) => c.type === 'text')?.text ?? '');

async function connect(studio: Studio) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createMcpServer(studio).connect(a);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(b);
  return client;
}

/** 2 s of a green screen (uneven: brighter on the left) with a grey "person" in the middle from 1 s on */
function greenVideo(out: string) {
  const r = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x2FA046:s=180x320:d=2:r=30', '-f', 'lavfi', '-i', 'aevalsrc=0.5*sin(2*PI*330*t):s=48000:d=2',
      '-vf', "geq=r='r(X,Y)*(1.15-0.3*X/W)':g='g(X,Y)*(1.15-0.3*X/W)':b='b(X,Y)*(1.15-0.3*X/W)',drawbox=x=60:y=90:w=60:h=230:color=0xB8A898:t=fill:enable='gte(t,1)'",
      '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', out],
    { windowsHide: true },
  );
  if (r.status !== 0) throw new Error(String(r.stderr));
}

describe('analyze_key (MCP)', () => {
  let fx: Fixture;
  let client: Client;
  let id: string;

  beforeAll(async () => {
    fx = await makeFixture();
    const studio = new Studio(fx.cfg);
    await studio.projects.scan();
    id = (await studio.projects.list())[0]!.id;
    client = await connect(studio);
  });
  afterAll(async () => {
    await client.close();
    await fx.cleanup();
  });

  it('is listed with a description that says when to use it', async () => {
    const { tools } = await client.listTools();
    for (const n of KEY_TOOL_NAMES) {
      const t = tools.find((x) => x.name === n);
      expect(t, n).toBeTruthy();
      expect(t!.description!.length).toBeGreaterThan(200);
    }
    expect(tools.find((t) => t.name === 'analyze_key')!.description).toMatch(/plate_at/);
  });

  it('refuses a clip that is not in the edit or not a chroma key, a bad range, and another project', async () => {
    const none = (await client.callTool({ name: 'analyze_key', arguments: { id, clip: 'nope' } })) as Res;
    expect(none.isError).toBe(true);
    expect(text(none)).toMatch(/get_timeline/);
    const plan = JSON.parse(await fs.readFile(path.join(fx.dir, 'plan.json'), 'utf8')) as { effects: { id?: string; fx: string }[] };
    const other = plan.effects.find((c) => c.id && c.fx !== 'chroma-key');
    if (other) {
      const wrong = (await client.callTool({ name: 'analyze_key', arguments: { id, clip: other.id } })) as Res;
      expect(wrong.isError).toBe(true);
      expect(text(wrong)).toMatch(/not chroma-key/);
    }
    const back = (await client.callTool({ name: 'analyze_key', arguments: { id, from: 5, to: 2 } })) as Res;
    expect(back.isError).toBe(true);
    expect(text(back)).toMatch(/from < to/);
    const foreign = (await client.callTool({ name: 'analyze_key', arguments: { id: 'not-a-project' } })) as Res;
    expect(foreign.isError).toBe(true);
  });
});

describe.skipIf(!venvPython || !hasFfmpeg)('analyze_key with the engine', () => {
  let fx: Fixture;
  let client: Client;
  let id: string;
  let studio: Studio;

  beforeAll(async () => {
    fx = await makeFixture();
    greenVideo(path.join(fx.dir, 'cut.mp4'));
    await fs.writeFile(path.join(fx.dir, 'cut.timeline.json'), JSON.stringify({ fps: 30, duration: 2, pieces: [] }));
    studio = new Studio({ ...fx.cfg, python: venvPython! });
    await studio.projects.scan();
    id = (await studio.projects.list())[0]!.id;
    const plan = JSON.parse(await fs.readFile(path.join(fx.dir, 'plan.json'), 'utf8')) as { effects: unknown[] };
    plan.effects.push({ id: 'ck1', fx: 'chroma-key', track: 'camera', start: 0, end: 2, clip_black: 0.12, mode: 'color', color: '#202028' });
    await fs.writeFile(path.join(fx.dir, 'plan.json'), JSON.stringify(plan));
    client = await connect(studio);
  }, 60_000);
  afterAll(async () => {
    await client.close();
    await fx.cleanup();
  });

  it('reads the screen, finds the empty frame, measures the key and draws the sheet, with no server paths', async () => {
    const r = (await client.callTool({ name: 'analyze_key', arguments: { id, clip: 'ck1', samples: 4 } })) as Res;
    expect(r.isError, text(r)).toBeFalsy();
    expect(r.content.some((c) => c.type === 'image')).toBe(true);
    const res = JSON.parse(text(r));
    expect(res.screen.kind).toBe('green');
    expect(res.screen.found).toBe(true);
    expect(res.plate.emptiest_t).toBeLessThan(1);                 // before the "person" walks in
    expect(res.plate.screen_share).toBeGreaterThan(0.97);
    expect(res.suggest.plate).toBe('frame');
    expect(res.frames.length).toBe(4);
    const late = res.frames.at(-1);
    expect(late.solid).toBeGreaterThan(0.15);                      // the box stays
    expect(late.removed).toBeGreaterThan(0.6);                     // the screen goes
    expect(res.range).toEqual({ from: 0, to: 2 });
    expect(res.sheet.url).toContain('/media/');
    const info = text(r);
    expect(info).not.toContain(fx.root);
    expect(info).not.toMatch(/[A-Za-z]:\\\\/);
  }, 120_000);
});

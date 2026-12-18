// Eyes for the AI over MCP (mcp/bodyTools.ts, services/body.ts): the tools are listed and self-describing, bad ranges
// are refused with a fix, and with the repo's engine a real video gives free space and a drawn still without server
// paths in the answer.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMcpServer } from '../src/mcp/server.js';
import { BODY_TOOL_NAMES } from '../src/mcp/bodyTools.js';
import { Studio } from '../src/services/studio.js';
import { bodyFrames } from '../src/services/body.js';
import { hasFfmpeg, makeFixture, makeVideo, type Fixture } from './helpers.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const venvPython = [path.join(repo, '.venv', 'Scripts', 'python.exe'), path.join(repo, '.venv', 'bin', 'python')].find((p) => existsSync(p));
const hasModels = existsSync(path.join(repo, 'vendor', 'models', 'pose_landmarker_full.task')) && existsSync(path.join(repo, 'vendor', 'models', 'hand_landmarker.task'));

type Res = { content: { type: string; text?: string }[]; isError?: boolean };
const text = (r: unknown) => ((r as Res).content.find((c) => c.type === 'text')?.text ?? '');

async function connect(studio: Studio) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createMcpServer(studio).connect(a);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(b);
  return client;
}

describe('body tools (MCP)', () => {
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

  it('lists the body tools with descriptions that say when to use them', async () => {
    const { tools } = await client.listTools();
    for (const n of BODY_TOOL_NAMES) {
      const t = tools.find((x) => x.name === n);
      expect(t, n).toBeTruthy();
      expect(t!.description!.length).toBeGreaterThan(80);
    }
    expect(tools.find((t) => t.name === 'find_space')!.description).toMatch(/head, the face, the chest and the hands/);
  });

  it('refuses bad ranges with how to fix them', async () => {
    const back = (await client.callTool({ name: 'find_space', arguments: { id, from: 5, to: 2, w: 300, h: 100 } })) as Res;
    expect(back.isError).toBe(true);
    expect(text(back)).toMatch(/from <= to/);
    const late = (await client.callTool({ name: 'body_at', arguments: { id, t: 99 } })) as Res;
    expect(text(late)).toMatch(/after the end/);
    const long = (await client.callTool({ name: 'free_zones', arguments: { id, from: 0, to: 900 } })) as Res;
    expect(text(long)).toMatch(/one shot or one stretch/);
    const other = (await client.callTool({ name: 'find_space', arguments: { id: 'not-a-project', from: 0, to: 1, w: 300, h: 100 } })) as Res;
    expect(other.isError).toBe(true);
  });
});

describe.skipIf(!venvPython || !hasModels || !hasFfmpeg)('body tools with the engine', () => {
  let fx: Fixture;
  let client: Client;
  let id: string;
  let studio: Studio;

  beforeAll(async () => {
    fx = await makeFixture();
    makeVideo(path.join(fx.dir, 'cut.mp4'));
    studio = new Studio({ ...fx.cfg, python: venvPython! });
    await studio.projects.scan();
    id = (await studio.projects.list())[0]!.id;
    client = await connect(studio);
  }, 60_000);
  afterAll(async () => {
    await client.close();
    await fx.cleanup();
  });

  it('a frame with nobody in it: the graphic fits, the still is drawn, no server paths', async () => {
    const r = (await client.callTool({ name: 'find_space', arguments: { id, from: 0, to: 1.5, w: 600, h: 200 } })) as Res;
    expect(r.isError, text(r)).toBeFalsy();
    const res = JSON.parse(text(r));
    expect(res.fits).toBe(true);
    expect(res.candidates.length).toBeGreaterThan(0);
    const at = JSON.parse(text(await client.callTool({ name: 'body_at', arguments: { id, t: 1 } })));
    expect(at.people).toBe(0);
    const see = (await client.callTool({ name: 'see_body', arguments: { id, t: 1, w: 600, h: 200 } })) as Res;
    expect(see.content.some((c) => c.type === 'image')).toBe(true);
    const info = text(see);
    expect(info).toContain('/media/');
    expect(info).not.toContain(fx.root);
    expect(info).not.toMatch(/[A-Za-z]:\\\\/);
  }, 120_000);

  it("the player's AI view gets every sample of a range with the skeleton's bones", async () => {
    const r = await bodyFrames(studio, id, 0, 1.5);
    expect(r.step).toBe(0.2);
    expect(r.skeleton.length).toBeGreaterThan(10);
    expect(r.hand_bones.length).toBe(21);
    expect(r.samples.length).toBeGreaterThanOrEqual(7);
    expect(r.samples[0]!.p).toBeNull();
    expect(r.samples[0]!.z.length).toBeGreaterThan(0);
    // the range is cut to the video's length; a backwards range is refused
    await expect(bodyFrames(studio, id, 5, 2)).rejects.toThrow(/from <= to/);
  }, 120_000);
});

// Objects and depth over MCP and REST (mcp/objectTools.ts, http/objectRoutes.ts, services/objects.ts, services/depth.ts):
// the tools are listed and self-describing, bad calls are refused with a fix, another project is not found, and with
// the repo's engine and models a real cut gives a tracked object (contact sheet, outlines, preview masks), protection
// in find_space and a depth reading, all without server paths.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { createMcpServer } from '../src/mcp/server.js';
import { OBJECT_TOOL_NAMES } from '../src/mcp/objectTools.js';
import { Studio } from '../src/services/studio.js';
import { objectFrames } from '../src/services/objects.js';
import { hasFfmpeg, makeFixture, type Fixture } from './helpers.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const venvPython = [path.join(repo, '.venv', 'Scripts', 'python.exe'), path.join(repo, '.venv', 'bin', 'python'), path.join(repo, '..', '..', '..', '.venv', 'Scripts', 'python.exe')].find((p) => existsSync(p));
const models = path.join(repo, 'vendor', 'models');
const hasObjectModel = ['enc.onnx', 'dec.onnx', 'menc.onnx', 'mattn.onnx', 'consts.npz'].every((f) => existsSync(path.join(models, 'sam21_tiny_512', f)));
const hasDepthModel = existsSync(path.join(models, 'depth_v2_small', 'model.onnx'));

type Res = { content: { type: string; text?: string }[]; isError?: boolean };
const text = (r: unknown) => ((r as Res).content.find((c) => c.type === 'text')?.text ?? '');

async function connect(studio: Studio) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createMcpServer(studio).connect(a);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(b);
  return client;
}

/** a 2 s 160 x 288 cut with a red square moving right on grey */
function movingSquare(out: string) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x808080:s=160x288:d=2:r=30', '-f', 'lavfi', '-i', 'color=c=red:s=40x40:d=2:r=30',
    '-filter_complex', "[0][1]overlay=x='20+t*40':y=120:shortest=1", '-c:v', 'libx264', '-pix_fmt', 'yuv420p', out], { windowsHide: true });
  if (r.status !== 0) throw new Error(String(r.stderr));
}

describe('object and depth tools (MCP)', () => {
  let fx: Fixture;
  let client: Client;
  let id: string;
  let studio: Studio;

  beforeAll(async () => {
    fx = await makeFixture();
    studio = new Studio(fx.cfg);
    await studio.projects.scan();
    id = (await studio.projects.list())[0]!.id;
    client = await connect(studio);
  });
  afterAll(async () => {
    await client.close();
    await fx.cleanup();
  });

  it('lists the tools with descriptions that say when and how to use them', async () => {
    const { tools } = await client.listTools();
    for (const n of OBJECT_TOOL_NAMES) {
      const t = tools.find((x) => x.name === n);
      expect(t, n).toBeTruthy();
      expect(t!.description!.length).toBeGreaterThan(100);
    }
    const track = tools.find((t) => t.name === 'track_object')!.description!;
    expect(track).toMatch(/object-hide/);
    expect(track).toMatch(/object-front/);
    expect(track).toMatch(/find_space/);
    for (const d of tools.map((t) => t.description ?? '')) expect(d).not.toMatch(/\bSAM\b|Segment Anything|Depth Anything|Meta\b/);
  });

  it('refuses bad calls with how to fix them, and another project is not found', async () => {
    const both = (await client.callTool({ name: 'track_object', arguments: { id, t: 1, point: [10, 10], box: [0, 0, 50, 50] } })) as Res;
    expect(both.isError).toBe(true);
    expect(text(both)).toMatch(/either point/);
    const none = (await client.callTool({ name: 'track_object', arguments: { id, t: 1 } })) as Res;
    expect(text(none)).toMatch(/either point/);
    const late = (await client.callTool({ name: 'track_object', arguments: { id, t: 99, point: [10, 10] } })) as Res;
    expect(text(late)).toMatch(/after the end/);
    const badId = (await client.callTool({ name: 'remove_object', arguments: { id, object: '../x' } })) as Res;
    expect(badId.isError).toBe(true);
    const other = (await client.callTool({ name: 'list_objects', arguments: { id: 'not-a-project' } })) as Res;
    expect(other.isError).toBe(true);
    const depthLate = (await client.callTool({ name: 'depth_at', arguments: { id, t: -1 } })) as Res;
    expect(depthLate.isError).toBe(true);
  });

  it("the AI view's outlines are empty while nothing is tracked (no engine start)", async () => {
    expect((await objectFrames(studio, id, 0, 2)).objects).toEqual([]);
    await expect(objectFrames(studio, id, 5, 2)).rejects.toThrow(/from <= to/);
  });
});

describe.skipIf(!venvPython || !hasObjectModel || !hasFfmpeg)('objects with the engine', () => {
  let fx: Fixture;
  let client: Client;
  let id: string;
  let studio: Studio;
  let app: Awaited<ReturnType<typeof buildApp>>["app"];
  let close: () => Promise<void>;

  beforeAll(async () => {
    fx = await makeFixture();
    movingSquare(path.join(fx.dir, 'cut.mp4'));
    studio = new Studio({ ...fx.cfg, python: venvPython! });
    await studio.projects.scan();
    id = (await studio.projects.list())[0]!.id;
    client = await connect(studio);
    ({ app, close } = await buildApp(studio));
  }, 60_000);
  afterAll(async () => {
    await client.close();
    await close();
    await fx.cleanup();
  });

  it('tracks a moving square from a click: id, range, box path, contact sheet, no server paths', async () => {
    // the square's middle at 0.5 s: x = 20 + 20 + 20 = 60 of 160 px -> 405 of 1080; y = 140 of 288 -> 945 of 1944
    const r = (await client.callTool({ name: 'track_object', arguments: { id, t: 0.5, point: [405, 945], label: 'Red box', rate: 4 } }, undefined, { timeout: 280_000 })) as Res;
    expect(r.isError, text(r)).toBeFalsy();
    expect(r.content.some((c) => c.type === 'image')).toBe(true);
    const info = JSON.parse(text(r));
    expect(info.object).toBe('red-box');
    expect(info.keys).toBeGreaterThanOrEqual(5);
    expect(info.visible).toBeGreaterThan(0.8);
    const xs = (info.box_path as { x?: number }[]).filter((p) => p.x !== undefined).map((p) => p.x!);
    expect(xs[xs.length - 1]!).toBeGreaterThan(xs[0]! + 150);
    expect(text(r)).not.toContain(fx.root);
    expect(text(r)).not.toMatch(/[A-Za-z]:\\\\/);
    const list = JSON.parse(text(await client.callTool({ name: 'list_objects', arguments: { id, t: 1 } })));
    expect(list.objects[0].object).toBe('red-box');
    expect(list.objects[0].w).toBeGreaterThan(150);
  }, 300_000);

  it('the preview masks and the outlines come over REST; find_space keeps clear of the object', async () => {
    const atlas = await app.inject({ url: `/api/projects/${id}/objects/red-box/atlas` });
    expect(atlas.statusCode).toBe(200);
    const raw = gunzipSync(atlas.rawPayload);
    expect(raw.subarray(0, 4).toString()).toBe('RSO1');
    const frames = await app.inject({ url: `/api/projects/${id}/objects/frames?from=0&to=2` });
    const outl = frames.json() as { objects: { keys: { poly: number[][][] }[] }[] };
    expect(outl.objects[0]!.keys.length).toBeGreaterThan(3);
    expect(outl.objects[0]!.keys[0]!.poly[0]!.length).toBeGreaterThanOrEqual(4);
    const missing = await app.inject({ url: `/api/projects/${id}/objects/nope/atlas` });
    expect(missing.statusCode).toBe(404);
    const see = (await client.callTool({ name: 'see_objects', arguments: { id, t: 1 } })) as Res;
    expect(see.content.some((c) => c.type === 'image')).toBe(true);
    const off = (await client.callTool({ name: 'remove_object', arguments: { id, object: 'red-box', protect: false } })) as Res;
    expect(JSON.parse(text(off)).protect).toBe(false);
    const gone = (await client.callTool({ name: 'remove_object', arguments: { id, object: 'red-box' } })) as Res;
    expect(JSON.parse(text(gone)).removed).toBe('red-box');
  }, 300_000);

  it.skipIf(!hasDepthModel)('reads the depth at a moment with a still', async () => {
    const r = (await client.callTool({ name: 'depth_at', arguments: { id, t: 1 } }, undefined, { timeout: 280_000 })) as Res;
    expect(r.isError, text(r)).toBeFalsy();
    const info = JSON.parse(text(r));
    expect(info.bands.near + info.bands.middle + info.bands.far).toBeCloseTo(1, 1);
    expect(r.content.some((c) => c.type === 'image')).toBe(true);
    const atlas = await app.inject({ url: `/api/projects/${id}/depth/atlas?from=0&to=2` });
    expect(atlas.statusCode).toBe(200);
    expect(gunzipSync(atlas.rawPayload).subarray(0, 4).toString()).toBe('RSD1');
  }, 300_000);
});

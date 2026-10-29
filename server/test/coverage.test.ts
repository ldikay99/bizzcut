// The coverage tools' REST twins and their scope rules (docs/COVERAGE.md). The recipes (recipes.test.ts) drive the
// same services through MCP.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { createMcpServer } from '../src/mcp/server.js';
import { mcpActor } from '../src/services/scope.js';
import { signPath, verifySigned } from '../src/services/signed.js';
import { Studio } from '../src/services/studio.js';
import { CATALOG } from './ai-helpers.js';
import { makeFixture, type Fixture } from './helpers.js';

let fx: Fixture;
let studio: Studio;
let app: FastifyInstance;
let close: () => Promise<void>;
let id: string;

beforeAll(async () => {
  fx = await makeFixture({ plan: { effects: [{ id: 'c_lean', fx: 'lean-in', start: 1, end: 3 }, { id: 'c_text', fx: 'text', start: 0, end: 2, text: 'Hi', color: '#FF0000', size: 0.12 }] } });
  studio = new Studio(fx.cfg);
  studio.catalog.use(CATALOG);
  id = (await studio.projects.scan())[0]!.id;
  ({ app, close } = await buildApp(studio));
});
afterAll(async () => {
  await close();
  await studio.close();
  await fx.cleanup();
});

describe('REST twins of the coverage tools', () => {
  it('keyframes: list, edit in one revision, errors that say how to fix', async () => {
    const list = (await app.inject({ url: `/api/projects/${id}/clips/c_lean/keyframes` })).json();
    expect(list.animatable.map((p: { key: string }) => p.key)).toEqual(['zoom', 'speed', 'opacity']);
    const before = (await app.inject({ url: `/api/projects/${id}/history` })).json();
    const r = await app.inject({
      method: 'POST',
      url: `/api/projects/${id}/clips/c_lean/keyframes`,
      payload: { ops: [{ op: 'set', param: 'zoom', t: 0, value: 1 }, { op: 'set', param: 'zoom', t: 1.5, value: 1.4, ease: 'inout' }, { op: 'set', param: 'opacity', t: 0, value: 0.5 }] },
    });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().tracks.zoom).toEqual([{ t: 0, at: 1, value: 1, ease: 'linear' }, { t: 1.5, at: 2.5, value: 1.4, ease: 'inout' }]);
    const after = (await app.inject({ url: `/api/projects/${id}/history` })).json();
    expect(JSON.stringify(after).length).toBeGreaterThan(JSON.stringify(before).length);
    const bad = await app.inject({ method: 'POST', url: `/api/projects/${id}/clips/c_lean/keyframes`, payload: { ops: [{ op: 'set', param: 'zoom', t: 0, value: 3 }, { op: 'remove', param: 'speed' }, { op: 'jump' }] } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toMatch(/3 problems, nothing was saved/);
    expect(bad.json().error).toMatch(/allowed 1 to 2/);
    expect(bad.json().error).toMatch(/speed has no keyframes/);
  });

  it('user presets: save, list, apply through /edits, delete', async () => {
    const saved = await app.inject({ method: 'POST', url: `/api/projects/${id}/presets`, payload: { clipId: 'c_text', name: 'Red title' } });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json().preset.params).toMatchObject({ color: '#FF0000', size: 0.12, font: null });
    expect(saved.json().preset.params).not.toHaveProperty('text');
    // a content param cannot be part of a preset
    expect((await app.inject({ method: 'POST', url: `/api/projects/${id}/presets`, payload: { clipId: 'c_text', name: 'x', keys: ['text'] } })).json().error).toMatch(/content/);
    expect((await app.inject({ url: `/api/projects/${id}/presets?fx=text` })).json().count).toBe(1);
    const add = await app.inject({ method: 'POST', url: `/api/projects/${id}/edits`, payload: { ops: [{ op: 'add', fx: 'text', start: 4, end: 6, ref: 't', params: { text: 'Two' } }, { op: 'preset', clipId: 't', preset: 'my-red-title' }] } });
    expect(add.statusCode, add.body).toBe(200);
    expect(add.json().clips[0]).toMatchObject({ text: 'Two', color: '#FF0000', size: 0.12 });
    expect((await app.inject({ method: 'DELETE', url: `/api/projects/${id}/presets/my-red-title` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'DELETE', url: `/api/projects/${id}/presets/my-red-title` })).statusCode).toBe(404);
  });

  it('sound, framing, words, duplicates and downloads', async () => {
    expect((await app.inject({ method: 'POST', url: `/api/projects/${id}/audio/beds`, payload: { voice: { gain_db: 2 } } })).json().beds.voice).toEqual({ mute: false, gain_db: 2 });
    expect((await app.inject({ method: 'POST', url: `/api/projects/${id}/audio/beds`, payload: { drums: { mute: true } } })).json().error).toMatch(/not an audio bed/);
    expect((await app.inject({ method: 'PATCH', url: `/api/projects/${id}/audio/voice`, payload: { deess: 0.7 } })).json().audio).toEqual({ deess: 0.7 });
    expect((await app.inject({ method: 'PATCH', url: `/api/projects/${id}/audio/voice`, payload: { deesser: 0.7 } })).json().error).toMatch(/did you mean deess/);
    expect((await app.inject({ method: 'PATCH', url: `/api/projects/${id}/music`, payload: { file: 'C:/music/track.mp3', under_voice: 10 } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: `/api/projects/${id}/framing`, payload: { zoom: 1.1 } })).json().framing).toEqual({ zoom: 1.1, x: 0, y: 0 });
    const w = await app.inject({ method: 'PATCH', url: `/api/projects/${id}/words`, payload: { changes: [{ index: 1, w: 'World!' }] } });
    expect(w.statusCode, w.body).toBe(200);
    expect(JSON.parse(await fs.readFile(path.join(fx.dir, 'words_out.json'), 'utf8'))[1].w).toBe('World!');
    const d = await app.inject({ method: 'POST', url: `/api/projects/${id}/clips/duplicate`, payload: { clipIds: ['c_lean'], at: 6 } });
    expect(d.statusCode, d.body).toBe(200);
    expect(d.json().clips[0]).toMatchObject({ fx: 'lean-in', start: 6, end: 8 });
    expect((await app.inject({ url: `/api/projects/${id}/downloads` })).json().downloads).toEqual([]);
    const spec = (await app.inject({ url: '/api/openapi.json' })).json();
    const ops = new Set(Object.values(spec.paths as Record<string, Record<string, { operationId?: string }>>).flatMap((p) => Object.values(p).map((o) => o.operationId)));
    for (const op of ['listKeyframes', 'editKeyframes', 'listUserPresets', 'savePreset', 'deletePreset', 'setAudioBeds', 'setVoiceAudio', 'setMusic', 'setPieceAudio', 'setFraming', 'editWords', 'duplicateClips', 'listDownloads']) {
      expect(ops.has(op), op).toBe(true);
    }
  });
});

describe('scope of the coverage tools', () => {
  const connect = async (projects: Set<string>) => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer(studio, mcpActor({ projects })).connect(a);
    const client = new Client({ name: 't', version: '1' });
    await client.connect(b);
    return async (name: string, args: Record<string, unknown>) => {
      const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text?: string }[] };
      return { isError: r.isError, text: r.content.map((c) => c.text ?? '').join('\n') };
    };
  };

  it('a session reaches only its projects and their uploads', async () => {
    const bound = await connect(new Set([id]));
    const outsider = await connect(new Set(['someone-else-0000']));
    // a bound session cannot create projects
    expect((await bound('start_upload', { name: 'new.mp4', size: 100, purpose: 'project' })).text).toMatch(/cannot create new ones/);
    const up = JSON.parse((await bound('start_upload', { id, name: 'a.png', size: 4 })).text);
    // another session sees neither the project nor its upload
    for (const [tool, args] of [
      ['upload_status', { upload_id: up.upload_id }],
      ['upload_chunk', { upload_id: up.upload_id, offset: 0, data: 'AAAA' }],
      ['cancel_upload', { upload_id: up.upload_id }],
      ['list_keyframes', { id, clipId: 'c_lean' }],
      ['save_preset', { id, clipId: 'c_text', name: 'x' }],
      ['list_downloads', { id }],
      ['set_audio_beds', { id, music: { mute: true } }],
      ['start_upload', { id, name: 'b.png', size: 4 }],
    ] as const) {
      const r = await outsider(tool, args);
      expect(r.isError, tool).toBe(true);
      expect(r.text, tool).toMatch(/not found/);
    }
    expect((await bound('cancel_upload', { upload_id: up.upload_id })).isError).toBeFalsy();
  });

  it('signed links cover one path, one use and a time', () => {
    const cfg = { stateDir: path.join(fx.root, '.state') };
    const s = signPath(cfg, '/api/uploads/u_0123456789abcdef01234567', 'upload', 120, 1_000_000_000_000);
    expect(verifySigned(cfg, 'PATCH', s.path, 1_000_000_000_000)).toBe(true);
    expect(verifySigned(cfg, 'POST', s.path, 1_000_000_000_000)).toBe(false);
    expect(verifySigned(cfg, 'PATCH', s.path, 1_000_000_000_000 + 121_000)).toBe(false);
    expect(verifySigned(cfg, 'PATCH', s.path.replace('use=upload', 'use=get'), 1_000_000_000_000)).toBe(false);
    const g = signPath(cfg, `/media/${id}/@final/a`, 'get', 60, 1_000_000_000_000);
    expect(verifySigned(cfg, 'GET', g.path, 1_000_000_000_000)).toBe(true);
    expect(verifySigned(cfg, 'PATCH', g.path, 1_000_000_000_000)).toBe(false);
  });
});

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { createMcpServer, TOOL_NAMES } from '../src/mcp/server.js';
import { Studio } from '../src/services/studio.js';
import { makeFixture, type Fixture } from './helpers.js';

const CONTRACT_TOOLS = [
  'list_projects', 'open_project', 'get_project', 'get_plan', 'set_plan', 'add_clip', 'update_clip', 'move_clip', 'remove_clip',
  'list_effects', 'list_templates', 'apply_template', 'get_transcript', 'set_words', 'set_edl', 'set_settings', 'list_music',
  'preview', 'still', 'export', 'job_status', 'history', 'revert', 'undo', 'redo',
];

const text = (r: unknown) => ((r as { content: { type: string; text?: string }[] }).content.find((c) => c.type === 'text')?.text ?? '');

describe('MCP server (in-memory transport)', () => {
  let fx: Fixture;
  let studio: Studio;
  let client: Client;

  beforeAll(async () => {
    fx = await makeFixture();
    studio = new Studio(fx.cfg);
    await studio.projects.scan();
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer(studio).connect(a);
    client = new Client({ name: 'test', version: '1' });
    await client.connect(b);
  });
  afterAll(async () => {
    await client.close();
    await fx.cleanup();
  });

  it('lists every contract tool with a description and an input schema', async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    for (const n of CONTRACT_TOOLS) expect(names, n).toContain(n);
    expect(names.sort()).toEqual([...TOOL_NAMES].sort());
    for (const t of tools) {
      expect(t.description!.length, t.name).toBeGreaterThan(20);
      expect(t.inputSchema.type).toBe('object');
    }
    const add = tools.find((t) => t.name === 'add_clip')!;
    expect(add.description).toMatch(/EDIT time/);
    expect(Object.keys(add.inputSchema.properties ?? {})).toEqual(expect.arrayContaining(['id', 'fx', 'start', 'end', 'params']));
    expect(add.inputSchema.required).toEqual(expect.arrayContaining(['id', 'fx', 'start']));
  });

  it('lists resources and templates', async () => {
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri)).toEqual(expect.arrayContaining(['catalog://effects']));
    expect(resources.some((r) => /^project:\/\/.+\/plan$/.test(r.uri))).toBe(true);
    const { resourceTemplates } = await client.listResourceTemplates();
    expect(resourceTemplates.map((t) => t.uriTemplate).sort()).toEqual(['project://{id}/plan', 'project://{id}/transcript']);
  });

  it('edits through tools use the shared service layer (history, events)', async () => {
    const events: string[] = [];
    studio.bus.on((e) => e.type === 'project' && events.push(e.changed));
    const projects = JSON.parse(text(await client.callTool({ name: 'list_projects', arguments: {} })));
    const id = projects[0].id as string;
    const added = JSON.parse(text(await client.callTool({ name: 'add_clip', arguments: { id, fx: 'flash', start: 1, end: 1.2, params: { amount: 0.5 } } })));
    expect(added.clip.id).toMatch(/^c_/);
    const moved = JSON.parse(text(await client.callTool({ name: 'move_clip', arguments: { id, clipId: added.clip.id, start: 2 } })));
    expect(moved.clip).toMatchObject({ start: 2, end: 2.2 });
    const undo = JSON.parse(text(await client.callTool({ name: 'undo', arguments: { id } })));
    expect(undo.ok).toBe(true);
    expect(events).toContain('plan');
    const plan = JSON.parse(((await client.readResource({ uri: `project://${id}/plan` })).contents[0] as { text: string }).text);
    expect(plan.effects.find((c: { id: string }) => c.id === added.clip.id).start).toBe(1);
    const transcript = ((await client.readResource({ uri: `project://${id}/transcript` })).contents[0] as { text: string }).text;
    expect(transcript).toContain('Hello world.');
  });

  it('returns readable tool errors', async () => {
    const r = await client.callTool({ name: 'remove_clip', arguments: { id: 'missing-00000000', clipId: 'c_1' } });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('not found');
  });

  it('set_edl keeps gaps and per-piece voice settings', async () => {
    const id = JSON.parse(text(await client.callTool({ name: 'list_projects', arguments: {} })))[0].id as string;
    const segments = [
      { start: 0, end: 1.5, gain_db: -3 },
      { start: 2, end: 3, gap_before: 0.5, audio_offset: 0.04, mute_audio: true },
    ];
    const r = await client.callTool({ name: 'set_edl', arguments: { id, segments } });
    expect(r.isError).toBeFalsy();
    expect(JSON.parse(text(r)).edl.segments).toEqual(segments);
    expect((await studio.projects.readEdl(await studio.projects.resolve(id)))?.segments).toEqual(segments);
  });

  it('job_status takes wait as seconds or true', async () => {
    const id = JSON.parse(text(await client.callTool({ name: 'list_projects', arguments: {} })))[0].id as string;
    const job = studio.jobs.submit({ kind: 'still', project: id, run: async () => ({ ok: true }) });
    for (const wait of [true, 5]) {
      const r = await client.callTool({ name: 'job_status', arguments: { jobId: job.id, wait } });
      expect(r.isError).toBeFalsy();
      expect(JSON.parse(text(r)).state).toBe('done');
    }
  });

  it('retry_project refuses a project whose analysis finished', async () => {
    const id = JSON.parse(text(await client.callTool({ name: 'list_projects', arguments: {} })))[0].id as string;
    const r = await client.callTool({ name: 'retry_project', arguments: { id } });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('only for a "failed" or "incomplete" analysis');
    expect(studio.jobs.list({ project: id, active: true }).filter((j) => j.kind === 'analyze')).toHaveLength(0);
  });
});

describe('MCP over Streamable HTTP (/mcp)', () => {
  let fx: Fixture;
  let close: () => Promise<void>;
  let url: string;

  beforeAll(async () => {
    fx = await makeFixture();
    const studio = new Studio(fx.cfg);
    await studio.projects.scan();
    const built = await buildApp(studio);
    close = built.close;
    await built.app.listen({ host: '127.0.0.1', port: 0 });
    const addr = built.app.server.address() as { port: number };
    studio.cfg.port = addr.port;
    url = `http://127.0.0.1:${addr.port}`;
  });
  afterAll(async () => {
    await close();
    await fx.cleanup();
  });

  it('initialises a session and lists tools', async () => {
    const client = new Client({ name: 'http-test', version: '1' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`)));
    const { tools } = await client.listTools();
    expect(tools.length).toBe(TOOL_NAMES.length);
    const r = await client.callTool({ name: 'list_effects', arguments: { category: 'transition' } });
    const body = JSON.parse(text(r));
    expect(body.effects.some((e: { name: string }) => e.name === 'whip')).toBe(true);
    await client.close();
  });

  it('rejects requests without a session', async () => {
    const r = await fetch(`${url}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(r.status).toBe(400);
  });
});

// The idea vault's cost (docs/ROADMAP.md numbers): `npx tsx scripts/vault-bench.ts`
//  1. request path: what the tools/call wrapper adds to a call (median, p95, over a no-op tool), and the vault's
//     enqueue alone;
//  2. off the request path: the flush (strip, hash, friction, append) per record;
//  3. REST: the same route as an AI client (recorded) and as the editor (not recorded);
//  4. a scripted MCP session of 1000 calls (the editing tools, realistic params): end-to-end call times and the
//     bytes the vault grows by.
// Runs on a scratch fixture in the OS temp dir and removes it.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { z } from 'zod';
import { buildApp } from '../src/http/app.js';
import { createMcpServer } from '../src/mcp/server.js';
import { recordToolCalls } from '../src/mcp/vaultTools.js';
import { mcpActor } from '../src/services/scope.js';
import { Studio } from '../src/services/studio.js';
import { IdeaVault } from '../src/services/vault.js';
import { CATALOG, TIMELINE, WORDS } from '../test/ai-helpers.js';
import { makeFixture } from '../test/helpers.js';

const q = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]!;
};
const us = (ms: number) => `${(ms * 1000).toFixed(1)} us`;

async function wrapperCost() {
  const dir = await fs.mkdtemp(path.join((await import('node:os')).tmpdir(), 'reel-vault-bench-'));
  const vault = new IdeaVault(dir, { flushMs: 60_000 });
  const original = async () => ({ content: [{ type: 'text', text: '{"ok":true}' }] });
  const handlers = new Map<string, (r: unknown, e: unknown) => Promise<unknown>>([['tools/call', original]]);
  const fake = { server: { _requestHandlers: handlers }, _registeredTools: { get_timeline: { inputSchema: z.object({ id: z.string() }) } } };
  recordToolCalls(fake as never, { scenes: { vault } } as never, mcpActor());
  const wrapped = handlers.get('tools/call')!;
  const req = { params: { name: 'get_timeline', arguments: { id: 'clip-0123abcd' } } };
  const N = 20_000;
  const base: number[] = [];
  const rec: number[] = [];
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < N; i++) {
      let t = performance.now();
      await original();
      base.push(performance.now() - t);
      t = performance.now();
      await wrapped(req, {});
      rec.push(performance.now() - t);
    }
    await vault.flush();
  }
  const over = rec.map((x, i) => x - base[i]!);
  // enqueue alone
  const enq: number[] = [];
  for (let i = 0; i < N; i++) {
    const t = performance.now();
    vault.call({ via: 'mcp', at: Date.now(), actor: mcpActor(), tool: 'get_timeline', project: 'p', args: { id: 'p' }, ms: 1, ok: true });
    enq.push(performance.now() - t);
  }
  // flush cost per record (off the request path): a realistic edit call
  const M = 5_000;
  for (let i = 0; i < M; i++) {
    vault.call({
      via: 'mcp', at: Date.now(), actor: mcpActor(), tool: 'edit_clips', project: 'clip-0123abcd', ms: 12, ok: i % 5 !== 0, edit: true,
      ...(i % 5 === 0 ? { status: 400, message: '1 problem, nothing was saved:\nop 0 params.pos: pos = "topp" is not an option - did you mean "top"?', problems: ['ops[0].params.pos'] } : {}),
      args: { id: 'clip-0123abcd', ops: [{ op: 'add', fx: 'text', start: 1 + (i % 7), end: 3, params: { text: 'Ahorra 3 horas al día con Ana', pos: i % 5 === 0 ? 'topp' : 'top', size: 0.08, color: '#FFD60A' } }, { op: 'add', fx: 'zoom-in', start: 3, end: 3.4, params: { at: 3.2 } }] },
      schemaKeys: () => ['id', 'ops', 'dry_run', 'summary', 'base_rev', 'version'],
    });
  }
  await vault.flush();
  const t = performance.now();
  for (let i = 0; i < M; i++) vault.call({ via: 'mcp', at: Date.now(), actor: mcpActor(), tool: 'edit_clips', project: 'clip-0123abcd', ms: 12, ok: true, edit: true, args: { id: 'clip-0123abcd', ops: [{ op: 'add', fx: 'text', start: 1, end: 3, params: { text: 'Ahorra 3 horas al día con Ana', pos: 'top' } }] } });
  await vault.flush();
  const flushPer = (performance.now() - t) / M;
  await fs.rm(dir, { recursive: true, force: true });
  console.log(`request path, tools/call wrapper over a no-op tool (${N * 3} calls): median ${us(q(over, 0.5))}, p95 ${us(q(over, 0.95))}`);
  console.log(`request path, vault.call enqueue alone: median ${us(q(enq, 0.5))}, p95 ${us(q(enq, 0.95))}`);
  console.log(`off the request path, flush (strip + hash + friction + append) per record: ${us(flushPer)}`);
}

async function session() {
  const fx = await makeFixture({ plan: { effects: [] } });
  await fs.writeFile(path.join(fx.dir, 'cut.timeline.json'), JSON.stringify(TIMELINE));
  await fs.writeFile(path.join(fx.dir, 'words_out.json'), JSON.stringify(WORDS));
  const studio = new Studio(fx.cfg);
  studio.catalog.use(CATALOG);
  await studio.projects.scan();
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createMcpServer(studio).connect(a);
  const client = new Client({ name: 'bench', version: '1' });
  await client.connect(b);
  const id = (JSON.parse(((await client.callTool({ name: 'list_projects', arguments: {} })).content as { text: string }[])[0]!.text) as { id: string }[])[0]!.id;
  await studio.scenes.vault.flush();
  const before = await vaultBytes(studio.scenes.vault.dir);
  const mix: [string, Record<string, unknown>][] = [
    ['get_timeline', { id }],
    ['list_effects', { search: 'zoom transition on a cut' }],
    ['describe_effect', { name: 'text' }],
    ['edit_clips', { id, ops: [{ op: 'add', fx: 'text', start: 1, end: 3, params: { text: 'Three tricks for better reels', pos: 'top' } }, { op: 'add', fx: 'zoom-in', start: 3, end: 3.4, params: { at: 3.2 } }] }],
    ['edit_clips', { id, ops: [{ op: 'add', fx: 'text', start: 1, end: 3, params: { text: 'oops', pos: 'topp' } }] }],
    ['get_plan', { id }],
    ['check_edit', { id }],
    ['undo', { id }],
    ['get_transcript', { id }],
    ['find_phrase', { id, phrase: 'three tricks' }],
  ];
  const times: number[] = [];
  for (let i = 0; i < 1000; i++) {
    const [name, args] = mix[i % mix.length]!;
    const t = performance.now();
    await client.callTool({ name, arguments: args });
    times.push(performance.now() - t);
  }
  await studio.scenes.vault.flush();
  const after = await vaultBytes(studio.scenes.vault.dir);
  const lines = (await studio.scenes.vault.read()).length;
  console.log(`scripted MCP session, 1000 calls (in-memory transport, recorded): median ${q(times, 0.5).toFixed(2)} ms, p95 ${q(times, 0.95).toFixed(2)} ms per call`);
  console.log(`vault growth per 1000 calls: ${((after - before) / 1024).toFixed(1)} KiB (${lines} records, ${Math.round((after - before) / Math.max(1, lines - 1))} B per record)`);
  // REST: an AI client's GET (recorded) against the editor's (same hooks, not recorded)
  const { app, close } = await buildApp(studio);
  const ai: number[] = [];
  const ed: number[] = [];
  for (let i = 0; i < 3000; i++) {
    let t = performance.now();
    await app.inject({ url: `/api/projects/${id}/timeline` });
    ai.push(performance.now() - t);
    t = performance.now();
    await app.inject({ url: `/api/projects/${id}/timeline`, headers: { 'sec-fetch-mode': 'cors' } });
    ed.push(performance.now() - t);
  }
  console.log(`REST GET timeline, AI client (recorded): median ${q(ai, 0.5).toFixed(3)} ms, p95 ${q(ai, 0.95).toFixed(3)} ms; editor (not recorded): median ${q(ed, 0.5).toFixed(3)} ms, p95 ${q(ed, 0.95).toFixed(3)} ms`);
  await close();
  await client.close();
  await studio.close();
  await fx.cleanup();
}

async function vaultBytes(dir: string) {
  let n = 0;
  for (const f of await fs.readdir(dir).catch(() => [] as string[])) if (f.endsWith('.jsonl')) n += (await fs.stat(path.join(dir, f))).size;
  return n;
}

await wrapperCost();
await session();

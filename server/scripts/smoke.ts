/**
 * End-to-end check against the real engine and a real project.
 *
 *   pnpm smoke [--video <path>] [--full] [--timeout <seconds per job>]
 *
 * 1. read-only: serves the real media root, reads the project, catalog, presets, media ranges, OpenAPI.
 *    The real plan.json is hashed before and after: it must not change.
 * 2. writes: copies the project + source video to the OS temp dir and edits the copy through REST and MCP,
 *    renders a still with the engine (and, with --full, a draft preview and a web-small export).
 * Scratch files are removed at the end.
 */
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import WebSocket from 'ws';
import { startServer } from '../src/main.js';

const args = process.argv.slice(2);
const opt = (k: string) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : undefined;
};
const FULL = args.includes('--full');
const JOB_TIMEOUT = Number(opt('--timeout') ?? 3600); // seconds per engine job (cold matting on a busy machine is slow)
const VIDEO = path.resolve(opt('--video') ?? path.join(os.homedir(), 'videos', 'bruto.proxy.mp4'));
const PROJECT = path.join(path.dirname(VIDEO), path.basename(VIDEO, path.extname(VIDEO)) + '.studio');

let failures = 0;
const ok = (cond: unknown, what: string) => {
  console.log(`${cond ? '  ok ' : '  FAIL'} ${what}`);
  if (!cond) failures++;
};
const hash = async (f: string) => createHash('sha1').update(await fs.readFile(f)).digest('hex');
const t0 = Date.now();
const secs = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;

async function http<T = any>(base: string, method: string, p: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; data: T; headers: Headers }> {
  const r = await fetch(base + p, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') ?? '';
  const data = ct.includes('json') ? await r.json() : await r.arrayBuffer();
  return { status: r.status, data: data as T, headers: r.headers };
}

async function waitJob(base: string, id: string, label: string, timeoutS = JOB_TIMEOUT) {
  const t = Date.now();
  let last = '';
  for (;;) {
    const { data: j } = await http(base, 'GET', `/api/jobs/${id}?wait=2`);
    const line = `${j.state} ${j.progress?.stage ?? ''} ${j.progress?.fraction !== undefined ? Math.round(j.progress.fraction * 100) + '%' : ''}`;
    if (line !== last) console.log(`     ${label}: ${line}`);
    last = line;
    if (j.state === 'done' || j.state === 'error') return j;
    if (Date.now() - t > timeoutS * 1000) throw new Error(`${label} timed out`);
  }
}

async function readOnlyPhase() {
  console.log(`\n[1] read-only: ${PROJECT}`);
  const planFile = path.join(PROJECT, 'plan.json');
  const before = await hash(planFile);
  const srv = await startServer(
    { mediaRoots: [path.dirname(VIDEO)], port: 0, stateDir: path.join(os.tmpdir(), 'reel-smoke-state'), webDist: path.join(os.tmpdir(), 'reel-smoke-noweb') },
    { quiet: true },
  );
  const base = srv.url;
  try {
    const h = await http(base, 'GET', '/api/health?doctor=1');
    ok(h.data.ok, `health (doctor ok=${h.data.engine.doctor?.ok}) ${secs()}`);
    const list = await http(base, 'GET', '/api/projects');
    const p = list.data.find((x: { dir: string }) => x.dir.toLowerCase() === PROJECT.toLowerCase());
    ok(p, `project listed: ${p?.id}`);
    if (!p) return;
    const d = await http(base, 'GET', `/api/projects/${p.id}`);
    ok(d.data.plan.effects.length > 0 && d.data.plan.effects.every((c: { id: string }) => c.id), `plan: ${d.data.plan.effects.length} clips, all with ids`);
    ok(d.data.timeline?.duration > 0, `timeline ${d.data.timeline?.duration}s, ${d.data.timeline?.cuts?.length} cuts`);
    ok(d.data.words.length > 0, `words: ${d.data.words.length} (${d.data.wordsSource})`);
    const cat = await http(base, 'GET', '/api/catalog');
    ok(cat.data.effects.length > 20, `catalog: ${cat.data.effects.length} effects, ${cat.data.templates.length} templates (source ${cat.data.source}) ${secs()}`);
    const presets = await http(base, 'GET', '/api/export/presets');
    ok(presets.data.some((x: { name: string }) => x.name === 'reels-1080'), `export presets: ${presets.data.map((x: { name: string }) => x.name).join(' ')}`);
    const range = await http(base, 'GET', `/media/${p.id}/cut.mp4`, undefined, { range: 'bytes=0-1023' });
    ok(range.status === 206 && (range.data as ArrayBuffer).byteLength === 1024 && range.headers.get('content-type') === 'video/mp4', `media range 206 ${range.headers.get('content-range')}`);
    const fin = await http(base, 'GET', `/media/${p.id}/@final`, undefined, { range: 'bytes=0-15' });
    ok(fin.status === 206 || fin.status === 404, `final video media: ${fin.status}`);
    const tr = await http(base, 'GET', `/api/projects/${p.id}/transcript`);
    ok(tr.data.sentences.length > 0, `transcript: "${tr.data.sentences[0]?.text.slice(0, 50)}..."`);
    const spec = await http(base, 'GET', '/api/openapi.json');
    ok(Object.keys(spec.data.paths).length > 25, `openapi: ${Object.keys(spec.data.paths).length} paths`);
  } finally {
    await srv.close();
  }
  ok((await hash(planFile)) === before, 'real plan.json unchanged');
  ok(!(await fs.stat(path.join(PROJECT, 'history')).catch(() => null)), 'no history folder created in the real project');
}

async function writePhase() {
  const tmp = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'reel-smoke-'));
  console.log(`\n[2] edits on a copy: ${tmp}`);
  const copyDir = path.join(tmp, path.basename(PROJECT));
  await fs.cp(PROJECT, copyDir, { recursive: true, preserveTimestamps: true, filter: (src) => !src.includes(`${path.sep}renders${path.sep}`) });
  await fs.cp(VIDEO, path.join(tmp, path.basename(VIDEO)), { preserveTimestamps: true });
  const srv = await startServer({ mediaRoots: [tmp], port: 0, stateDir: path.join(tmp, '.state'), webDist: path.join(tmp, 'noweb') }, { quiet: true });
  const base = srv.url;
  const ws = new WebSocket(base.replace('http', 'ws') + '/api/events');
  const events: { type: string; source?: string; changed?: string; job?: { kind: string; state: string } }[] = [];
  ws.on('message', (m) => events.push(JSON.parse(String(m))));
  try {
    await new Promise((r) => ws.once('open', r));
    const id = (await http(base, 'GET', '/api/projects')).data[0].id as string;
    ok(id, `copy project ${id}`);

    const add = await http(base, 'POST', `/api/projects/${id}/clips`, { fx: 'flash', start: 2, end: 2.2, params: { at: '2.1', amount: '0.6' } });
    ok(add.status === 200 && add.data.clip.id, `add clip ${add.data.clip?.id}`);
    const disk = JSON.parse(await fs.readFile(path.join(copyDir, 'plan.json'), 'utf8'));
    ok(disk.effects.every((c: { id?: string }) => c.id), 'plan.json on the copy now has ids on every clip');
    const undo = await http(base, 'POST', `/api/projects/${id}/undo`);
    ok(undo.data.ok && !undo.data.plan.effects.some((c: { id: string }) => c.id === add.data.clip.id), 'undo removes it');
    const redo = await http(base, 'POST', `/api/projects/${id}/redo`);
    ok(redo.data.ok, 'redo');
    const hist = await http(base, 'GET', `/api/projects/${id}/history`);
    ok(hist.data.length >= 2, `history: ${hist.data.map((r: { rev: number; summary: string }) => `${r.rev}:${r.summary}`).join(' | ')}`);

    // external edit -> pushed to editors
    const pf = path.join(copyDir, 'plan.json');
    const plan = JSON.parse(await fs.readFile(pf, 'utf8'));
    plan.grade = 'cinematic';
    await fs.writeFile(pf, JSON.stringify(plan, null, 1));
    const t = Date.now();
    while (!events.some((e) => e.type === 'project' && e.source === 'file') && Date.now() - t < 5000) await new Promise((r) => setTimeout(r, 50));
    ok(events.some((e) => e.type === 'project' && e.source === 'file'), 'external plan.json edit pushed over WebSocket');
    plan.grade = 'creator';
    await fs.writeFile(pf, JSON.stringify(plan, null, 1));

    const st = Date.now();
    // async form: long engine runs (cold tracking on a busy machine) must not hit HTTP client timeouts
    const sj = await http(base, 'POST', `/api/projects/${id}/still`, { t: 2.1, async: true });
    const sdone = sj.status === 202 ? await waitJob(base, sj.data.id, 'still') : null;
    const still = { ok: sdone?.state === 'done', data: (sdone?.result ?? {}) as { url?: string; file?: string } };
    ok(still.ok && still.data.url, `engine still at 2.1s -> ${still.data.file ?? sdone?.error} (${((Date.now() - st) / 1000).toFixed(1)}s)`);
    if (still.ok && still.data.url) {
      const img = await http(base, 'GET', still.data.url);
      ok(img.headers.get('content-type') === 'image/png' && (img.data as ArrayBuffer).byteLength > 10_000, `still served as PNG (${(img.data as ArrayBuffer).byteLength} bytes)`);
    }

    // MCP over HTTP: tool list + still as image content
    const client = new Client({ name: 'smoke', version: '1' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
    const tools = await client.listTools();
    ok(tools.tools.length >= 25, `MCP tools: ${tools.tools.length}`);
    const img = await client.callTool({ name: 'still', arguments: { id, t: 4.0 } }, undefined, { timeout: 900_000 });
    const c = (img.content as { type: string; mimeType?: string; data?: string }[]).find((x) => x.type === 'image');
    ok(c?.mimeType === 'image/png' && (c.data?.length ?? 0) > 10_000, `MCP still returns image content (${c?.data?.length ?? 0} base64 chars)`);
    await client.close();

    if (FULL) {
      const pv = await http(base, 'POST', `/api/projects/${id}/preview`);
      const pj = await waitJob(base, pv.data.id, 'preview');
      ok(pj.state === 'done', `draft preview ${pj.state} ${pj.error ?? pj.result?.url ?? ''} ${secs()}`);
      ok(events.some((e) => e.type === 'job' && e.job?.kind === 'preview' && e.job.state === 'running'), 'job progress over WebSocket');
      const ex = await http(base, 'POST', `/api/projects/${id}/export`, { preset: 'web-small' });
      const ej = await waitJob(base, ex.data.id, 'export');
      ok(ej.state === 'done', `export web-small ${ej.state} ${ej.error ?? ej.result?.out ?? ''} ${secs()}`);
      // cancel: start a preview and kill it
      const c1 = await http(base, 'POST', `/api/projects/${id}/preview`);
      await new Promise((r) => setTimeout(r, 4000));
      await http(base, 'POST', `/api/jobs/${c1.data.id}/cancel`);
      const cj = await waitJob(base, c1.data.id, 'cancel');
      ok(cj.canceled && cj.state === 'error', 'preview canceled (process tree killed)');
    }
  } finally {
    ws.close();
    await srv.close();
    await new Promise((r) => setTimeout(r, 500));
    await fs.rm(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    await fs.rm(path.join(os.tmpdir(), 'reel-smoke-state'), { recursive: true, force: true });
    ok(!(await fs.stat(tmp).catch(() => null)), 'scratch removed');
  }
}

await readOnlyPhase();
await writePhase();
console.log(`\n${failures ? `${failures} FAILED` : 'all good'} in ${secs()}`);
process.exit(failures ? 1 : 0);

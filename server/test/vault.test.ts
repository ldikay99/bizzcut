// The idea vault (services/vault.ts, docs/CONTRACT.md "Idea vault"): what it keeps of each AI call (stripped,
// pseudonymised), the friction signals, its files (owner-only, rotated, append-only), that no route or tool can read
// it, and the owner's report.
import { promises as fs, statSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { TOOL_NAMES } from '../src/mcp/server.js';
import { IdeaVault, type VaultEntry } from '../src/services/vault.js';
import { buildReport, parseSince, reportMarkdown } from '../src/services/vaultReport.js';
import { stripMessage, stripParams, stripText } from '../src/services/vaultStrip.js';
import { run } from '../src/cli/index.js';
import { session } from './ai-helpers.js';

const posix = process.platform !== 'win32';

describe('vault: stripping personal data', () => {
  it('free text in Spanish and English: e-mails, phones, ids, urls, paths, files, handles, tokens, names', () => {
    const es = stripText('Hazme un reel para la clínica del Dr. Andrés Gómez, llama al +57 310 482 9911 o escribe a ana.perez@gmail.com');
    expect(es).toBe('Hazme un reel para la clínica del [name], llama al [phone] o escribe a [email]');
    expect(stripText('Me llamo María José y mi Instagram es @mariajose.fit, quiero un reel en Español')).toBe(
      'Me llamo [name] y mi Instagram es [handle], quiero un reel en Español',
    );
    expect(stripText('usa el archivo /home/carlos/Videos/Boda Laura y Juan.mp4 y el logo logo_final.png')).toBe('usa el archivo [file].mp4 y el logo [file].png');
    expect(stripText("Make a hook for John Smith's bakery, link https://drive.google.com/file/d/1AbCdEfGh/view?usp=sharing&token=xyz")).toBe(
      'Make a hook for [name] bakery, link [url:drive.google.com]',
    );
    expect(stripText('My ID is 1020345678 and the key sk-live-abcdefghijklmnopqrstuvwxyz0123')).toBe('My ID is [phone] and the key [token]');
    expect(stripText('Ana quiere que el título diga Ahorra 3 horas con Clínica Sol')).not.toMatch(/Ana|Clínica Sol/);
    // what is not personal stays: platforms, numbers of the idea, effect words
    expect(stripText('a TikTok hook with a big number: 3x more sales in 24 h')).toBe('a TikTok hook with a big number: 3x more sales in 24 h');
    expect(stripText('quiero un testimonio, escríbeme a ana@correo.com o al 3104829911')).toBe('quiero un testimonio, escríbeme a [email] o al [phone]');
    expect(stripText('data:image/png;base64,iVBORw0KGgo=')).toMatch(/^\[data:\d+\]$/);
  });

  it('params: content texts reduced to their length, brand / person / secret fields, user fonts and sounds', () => {
    const p = stripParams(
      {
        ops: [{ op: 'add', fx: 'text', start: 1.2, params: { text: 'Hola a todos', font: 'Playfair Display:700', color: '#FFF', pos: 'top', size: 0.08 } }],
        name: 'Casa Lume', handle: '@casalume', cta: 'Reserva ya', token: 'abc', font: 'user:Mi Fuente', event: 'pack:ding', images: '@12.4|assets/foto-ana.jpg',
      },
      'content',
    );
    expect(p).toEqual({
      ops: [{ op: 'add', fx: 'text', start: 1.2, params: { text: '[text:12]', font: 'Playfair Display:700', color: '#FFF', pos: 'top', size: 0.08 } }],
      name: '[text:9]', handle: '[text:9]', cta: '[text:10]', token: '[secret]', font: 'user:[name]', event: 'pack:[name]', images: '@12.4|[file].jpg',
    });
    // a search is an idea: kept, without the person
    expect(stripParams({ search: 'testimonial card for Laura Gómez', category: 'cards' }, 'idea')).toEqual({ search: 'testimonial card for [name]', category: 'cards' });
    // long lists and media data are bounded
    const big = stripParams({ items: Array.from({ length: 100 }, (_, i) => i), data: 'A'.repeat(5000) }, 'content') as { items: unknown[]; data: string };
    expect(big.items).toHaveLength(41);
    expect(big.data).toBe('[data:5000]');
  });

  it('error messages: the project id, quoted free text and the user\'s fonts out', () => {
    expect(stripMessage('phrase "hola ana maria" not found in project laura-02-45258bfc; file /home/x/a b.mp4', { project: 'laura-02-45258bfc' })).toBe(
      'phrase "[text:14]" not found in project [project]; file [file].mp4',
    );
    expect(stripMessage('no user font "wbe" (did you mean user:web?)')).toBe('no user font "[name]" (did you mean user:[name]?)');
    expect(stripMessage('no scene template "voice-agnet" - did you mean "voice-agent"?')).toContain('"voice-agent"');
  });

  it('long inputs stay fast (no backtracking blow-up)', () => {
    const t0 = performance.now();
    stripText('a/'.repeat(20_000).slice(0, 19_000));
    stripText('x'.repeat(19_000));
    stripText('word '.repeat(3_800));
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe('vault: files', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'reel-vault-'));
  });
  afterAll(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('pseudonyms only, owner-only permissions, a part per size limit, months apart, old lines readable', async () => {
    const v = new IdeaVault(path.join(dir, 'vault'), { maxFileBytes: 4_000, flushMs: 5 });
    await fs.mkdir(v.dir, { recursive: true });
    // a line of the first vault format (raw ids) and a torn line: both read without breaking anything
    await fs.writeFile(path.join(v.dir, 'events-2026-09.jsonl'), '{"time":"2026-09-30T10:00:00.000Z","tenant":"owner","actor":"owner","kind":"owner","tool":"build_scene","ok":true}\n{"time":"2026-09-30T1');
    for (let i = 0; i < 60; i++) {
      v.call({ via: 'mcp', at: Date.parse('2026-10-15T10:00:00Z') + i * 1000, actor: { kind: 'mcp', owner: 'acme', key: 'mcp:abcdef0123456789' }, tool: 'get_plan', project: 'boda-ana-1234abcd', args: { id: 'boda-ana-1234abcd' }, ms: 1.23, ok: true });
    }
    await v.write({ time: '2026-11-01T00:00:01.000Z', tenant: 'acme', actor: 'owner', kind: 'owner', tool: 'search_ideas', ok: true });
    const all = await v.read();
    expect(all).toHaveLength(62);
    expect(all[0]!.actor).toBe('owner');
    const files = (await fs.readdir(v.dir)).sort();
    expect(files.filter((f) => f.startsWith('events-2026-10')).length).toBeGreaterThan(1);
    expect(files).toContain('events-2026-11.jsonl');
    const text = (await Promise.all(files.filter((f) => f.startsWith('events-2026-1')).map((f) => fs.readFile(path.join(v.dir, f), 'utf8')))).join('');
    for (const raw of ['boda-ana', 'acme', 'mcp:abcdef', 'abcdef0123456789']) expect(text).not.toContain(raw);
    const e = all.find((x) => x.tool === 'get_plan')!;
    expect(e).toMatchObject({ type: 'call', via: 'mcp', project: await v.pseudonym('project', 'boda-ana-1234abcd'), actor: await v.pseudonym('actor', 'mcp:abcdef0123456789'), tenant: await v.pseudonym('tenant', 'acme') });
    expect(e.project).toMatch(/^p-[0-9a-f]{16}$/);
    // read since a date skips the older months
    expect((await v.read({ since: new Date('2026-11-01T00:00:00Z') })).map((x) => x.tool)).toEqual(['search_ideas']);
    if (posix) {
      expect(statSync(v.dir).mode & 0o777).toBe(0o700);
      for (const f of files.filter((x) => x !== 'events-2026-09.jsonl')) expect(statSync(path.join(v.dir, f)).mode & 0o777, f).toBe(0o600);
    }
    // the key that makes the pseudonyms survives a restart: the same project, the same pseudonym
    expect(await new IdeaVault(v.dir).pseudonym('project', 'boda-ana-1234abcd')).toBe(e.project);
  });

  it('the request path only queues: writes are batched off it', async () => {
    const v = new IdeaVault(path.join(dir, 'batch'), { flushMs: 50 });
    const t0 = performance.now();
    for (let i = 0; i < 1000; i++) v.call({ via: 'mcp', at: Date.now(), actor: { kind: 'mcp', owner: 'owner', key: 'mcp:local' }, tool: 'get_timeline', project: 'p1', args: { id: 'p1' }, ms: 2, ok: true });
    const perCall = (performance.now() - t0) / 1000;
    expect(perCall).toBeLessThan(0.05);
    // nothing written yet: the flush has not run
    expect(await fs.readdir(path.join(dir, 'batch')).catch(() => [])).toEqual([]);
    expect(await v.read()).toHaveLength(1000);
  });
});

describe('vault: MCP and REST calls, friction signals, isolation', () => {
  let s: Awaited<ReturnType<typeof session>>;
  let app: Awaited<ReturnType<typeof buildApp>>['app'];
  let close: () => Promise<void>;
  let entries: VaultEntry[];

  beforeAll(async () => {
    s = await session();
    ({ app, close } = await buildApp(s.studio));
    const { call, id } = s;
    await call('list_projects');
    await call('get_plan', { id, verbose: true }); // a param that does not exist (dropped silently by the schema)
    await call('list_effects', { serch: 'zoom transition' }); // a typo of a param
    await s.client.callTool({ name: 'get_plann', arguments: { id } }); // a tool that does not exist
    await call('edit_clips', { id, ops: 'add a zoom' }); // argument validation (zod)
    await call('edit_clips', { id, ops: [{ op: 'add', fx: 'zoomin', start: 1, end: 2 }] }); // service validation
    await call('edit_clips', { id, ops: [{ op: 'add', fx: 'zoomin', start: 1, end: 2 }] }); // the same again
    expect((await call('add_clip', { id, fx: 'zoom-in', start: 3.0, end: 3.4, params: { at: 3.2 } })).isError).toBeFalsy();
    await call('undo', { id }); // the AI undoes its own edit
    const lim = await call('report_limitation', { what: 'Could not add a 3D globe for Ana Pérez (ana@x.com), no such effect', kind: 'missing_effect', tool: 'list_effects' });
    expect(lim.data).toEqual({ recorded: true });
    // REST: an AI client (no browser headers) edits, then the user undoes it in the editor
    const edit = await app.inject({ method: 'POST', url: `/api/projects/${id}/edits`, payload: { ops: [{ op: 'add', fx: 'text', start: 1, end: 3, params: { text: 'Llama a Laura al 3104829911' } }] } });
    expect(edit.statusCode, edit.body).toBe(200);
    await app.inject({ method: 'GET', url: `/api/projects/${id}/plan`, headers: { 'sec-fetch-mode': 'cors' } }); // the editor's own read
    await app.inject({ method: 'GET', url: `/api/projects/${id}/brand`, headers: { 'x-reel-source': 'editor' } }); // the editor's own read of a recorded service
    const undo = await app.inject({ method: 'POST', url: `/api/projects/${id}/undo`, payload: {}, headers: { 'x-reel-source': 'editor', 'x-reel-client': 'ed-0123456789abcdef' } });
    expect(undo.statusCode, undo.body).toBe(200);
    await app.inject({ method: 'GET', url: `/api/projects/${id}/timelin` }); // a route that does not exist
    entries = await s.studio.scenes.vault.read();
  });
  afterAll(async () => {
    await close();
    await s.close();
  });

  const calls = (tool: string) => entries.filter((e) => e.type === 'call' && e.tool === tool);

  it('every MCP call: tool, timing, status, pseudonyms, stripped params', async () => {
    const lp = calls('list_projects')[0]!;
    expect(lp).toMatchObject({ via: 'mcp', ok: true, kind: 'mcp', actor: await s.studio.scenes.vault.pseudonym('actor', 'mcp:local') });
    expect(lp.ms).toBeGreaterThanOrEqual(0);
    const text = JSON.stringify(entries);
    expect(text).not.toContain(s.id);
    expect(text).not.toMatch(/Laura|3104829911|ana@x\.com|Ana Pérez/);
  });

  it('unknown tools and params, with "did you mean"', () => {
    expect(calls('get_plan')[0]).toMatchObject({ ok: true, friction: ['unknown_param'], unknown_params: ['verbose'] });
    expect(calls('list_effects')[0]).toMatchObject({ unknown_params: ['serch'], suggest: ['serch -> search'] });
    const u = calls('get_plann')[0]!;
    expect(u).toMatchObject({ ok: false, error_class: 'unknown_tool', friction: ['unknown_tool'], keys: ['id'] });
    expect(u.suggest).toContain('get_plann -> get_plan');
  });

  it('validation errors with the params at fault, retries, the AI undoing its own edit', () => {
    const [zod, svc, again] = calls('edit_clips');
    expect(zod).toMatchObject({ ok: false, error_class: 'invalid_args', bad_params: ['ops'] });
    expect(svc).toMatchObject({ ok: false, status: 400, error_class: 'validation' });
    expect(svc!.bad_params?.length).toBeGreaterThan(0);
    expect(svc!.suggest?.join(' ')).toContain('zoom-in');
    expect(again!.friction).toEqual(expect.arrayContaining(['validation', 'retry']));
    expect(again!.attempt).toBe(2);
    expect(calls('add_clip')[0]).toMatchObject({ ok: true, edit: true, params: { fx: 'zoom-in', start: 3, end: 3.4, params: { at: 3.2 } } });
    const u = calls('undo')[0]!;
    expect(u.friction).toContain('ai_undo');
    expect(u.after?.tool).toBe('add_clip');
  });

  it('report_limitation: a limitation record, stripped, nothing returned', () => {
    const l = entries.find((e) => e.type === 'limitation')!;
    expect(l).toMatchObject({ category: 'missing_effect', about: 'list_effects', text: 'Could not add a 3D globe for [name] ([email]), no such effect' });
    expect(calls('report_limitation')).toEqual([]);
  });

  it('REST: AI clients recorded by route pattern, the editor only for an undo right after an AI edit', async () => {
    const edit = calls('POST /api/projects/:id/edits')[0]!;
    expect(edit).toMatchObject({ via: 'rest', ok: true, status: 200, edit: true });
    expect(JSON.stringify(edit.params)).toContain('[text:27]');
    expect(entries.some((e) => e.tool === 'GET /api/projects/:id/plan')).toBe(false);
    expect(entries.some((e) => e.tool === 'get_brand_kit' || e.tool.endsWith('/brand'))).toBe(false);
    const f = entries.find((e) => e.type === 'friction')!;
    expect(f).toMatchObject({ via: 'editor', tool: 'undo', friction: ['user_undo'], after: { tool: 'POST /api/projects/:id/edits' } });
    expect(f.project).toBe(await s.studio.scenes.vault.pseudonym('project', s.id));
    const r404 = entries.find((e) => e.error_class === 'unknown_route')!;
    // the project id is not kept; a typo of a route word is
    expect(r404.tool).toBe('GET /api/projects/:x/timelin');
    expect(r404.suggest?.join(' ')).toContain('/api/projects/:id/timeline');
  });

  it('no route and no tool reads the vault (path tricks included)', async () => {
    const key = (await fs.readFile(path.join(s.studio.scenes.vault.dir, '.key'), 'utf8')).trim();
    const marker = 'get_plann';
    const leaked = (body: string) => body.includes(key) || body.includes(marker) || /"type":"(call|friction|limitation)"/.test(body) || body.includes('events-20');
    // every GET route of the API, with this project's id
    const spec = (await app.inject({ url: '/api/openapi.json' })).json() as { paths: Record<string, Record<string, unknown>> };
    const urls = Object.entries(spec.paths)
      .filter(([, ops]) => 'get' in ops)
      .map(([p]) => p.replace('{id}', s.id).replace(/\{[^}]+\}/g, 'x'));
    expect(urls.length).toBeGreaterThan(30);
    const v = path.relative(s.fx.root, s.studio.scenes.vault.dir).split(path.sep).join('/');
    urls.push(
      '/api/vault', '/api/vault/report', '/vault', `/${v}/.key`, `/${v}/events-2026-10.jsonl`, '/%2e%2e/.state/vault/.key',
      `/media/${s.id}/../../${v}/.key`, `/media/${s.id}/%2e%2e/%2e%2e/${v}/.key`, `/media/${s.id}/..%2f..%2f${v.replace(/\//g, '%2f')}%2f.key`,
      `/media/${s.id}/%252e%252e/%252e%252e/${v}/.key`, `/media/${s.id}/..\\..\\${v}\\.key`, `/media/${s.id}/@exports/..%2f..%2f..%2f${v}%2f.key`,
      `/api/projects/${encodeURIComponent('../.state')}`, `/api/scene-builds/..%2f..%2f${v}`, `/api/projects/${s.id}/preview/file?path=../../${v}/.key`,
      `/api/fonts/..%2f..%2f${v}%2f.key`, `/api/soundtrack/bank/..%2f..%2f${v}%2f.key`,
    );
    for (const url of urls) {
      const res = await app.inject({ url });
      expect(leaked(res.body), url).toBe(false);
    }
    // every MCP tool, with no args, with the project, and with the vault's files as paths
    const file = path.join(s.studio.scenes.vault.dir, '.key');
    for (const name of TOOL_NAMES) {
      for (const args of [{}, { id: s.id }, { id: s.id, path: file, source: file, file, url: `file://${file}`, asset: file, ref: file }]) {
        const r = (await s.client.callTool({ name, arguments: args })) as { content: { type: string; text?: string }[] };
        const body = r.content.map((c) => c.text ?? '').join('\n');
        expect(leaked(body), `${name} ${JSON.stringify(args)}`).toBe(false);
      }
    }
    const res = await s.client.callTool({ name: 'open_project', arguments: { source: path.join(s.studio.scenes.vault.dir, 'events-2026-10.jsonl') } });
    expect(res.isError).toBe(true);
  }, 120_000);
});

describe('vault: the report', () => {
  const T = (min: number) => new Date(Date.parse('2026-10-20T10:00:00Z') + min * 60_000).toISOString();
  const base = { tenant: 't-1', kind: 'mcp' as const, ok: true };
  const synthetic: VaultEntry[] = [
    ...Array.from({ length: 30 }, (_, i) => ({ ...base, time: T(i), type: 'call' as const, via: 'mcp' as const, actor: `a-${i % 3}`, tool: 'get_timeline', project: 'p-1', ms: 2 + (i % 5) })),
    ...Array.from({ length: 12 }, (_, i) => ({ ...base, time: T(40 + i), type: 'call' as const, via: 'mcp' as const, actor: `a-${i % 2}`, tool: 'edit_clips', project: 'p-1', ms: 8, ok: i % 3 !== 0, edit: i % 3 !== 0, ...(i % 3 === 0 ? { status: 400, error_class: 'validation', error: 'op 1: pos = "topp" is not an option - did you mean "top"?', friction: ['validation'], bad_params: ['ops[n].params.pos'], params: { ops: [{ op: 'add', fx: 'text', params: { pos: 'topp', text: '[text:5]' } }] } } : {}) })),
    ...Array.from({ length: 4 }, (_, i) => ({ ...base, time: T(60 + i), type: 'call' as const, via: 'mcp' as const, actor: 'a-1', tool: 'get_plann', ok: false, ms: 0.3, error_class: 'unknown_tool', error: 'MCP error -32602: Tool get_plann not found', friction: ['unknown_tool'], suggest: ['get_plann -> get_plan'], keys: ['id'] })),
    ...Array.from({ length: 3 }, (_, i) => ({ ...base, time: T(70 + i), type: 'call' as const, via: 'mcp' as const, actor: 'a-2', tool: 'list_effects', ms: 3, friction: ['unknown_param'], unknown_params: ['serch'], suggest: ['serch -> search'], params: { serch: 'zoom' } })),
    { ...base, time: T(80), type: 'friction' as const, via: 'editor' as const, actor: 'a-1', tool: 'undo', project: 'p-1', friction: ['user_undo'], after: { tool: 'edit_clips', s: 12.3 } },
    ...Array.from({ length: 3 }, (_, i) => ({ ...base, time: T(90 + i), actor: 'a-1', tool: 'build_scene', template: 'stat-punch', project: `p-${i}`, params: { value: '3x', label: 'more sales', accent: '#FF0' } })),
    { ...base, time: T(95), actor: 'a-1', tool: 'build_scene', template: 'stat-punch', ok: false, error: 'stretch too short' },
    { ...base, time: T(96), actor: 'a-1', tool: 'get_recipe', template: 'kinetic-hook', params: { combined: ['kinetic-hook', 'stat-punch'] } },
    { ...base, time: T(97), actor: 'a-1', tool: 'get_recipe', template: 'stat-punch', params: { combined: ['kinetic-hook', 'stat-punch'] } },
    { ...base, time: T(98), actor: 'a-2', tool: 'search_ideas', params: { query: 'zzqx globe', gap: true } },
    ...Array.from({ length: 2 }, (_, i) => ({ ...base, time: T(99 + i), type: 'limitation' as const, via: 'mcp' as const, actor: `a-${i}`, tool: 'report_limitation', text: 'No 3D globe effect', category: 'missing_effect' })),
    { ...base, time: '2026-08-01T00:00:00.000Z', type: 'call' as const, via: 'mcp' as const, actor: 'a-9', tool: 'old_tool' },
  ];

  it('sections from a synthetic vault: usage, frictions with a fix, failing params, never used, ideas, limitations', () => {
    const r = buildReport(synthetic, { since: new Date('2026-10-01T00:00:00Z'), until: new Date('2026-10-31T00:00:00Z'), tools: ['get_timeline', 'edit_clips', 'list_effects', 'get_plan', 'render'] });
    expect(r.totals).toMatchObject({ calls: 49, mcp: 49, edits: 8, edits_undone: 1, limitations: 2 });
    expect(r.tools[0]).toMatchObject({ tool: 'get_timeline', calls: 30, errors: 0 });
    expect(r.tools.find((t) => t.tool === 'edit_clips')).toMatchObject({ errors: 4, error_rate: 33.3 });
    expect(r.frictions[0]).toMatchObject({ tool: 'edit_clips', signal: 'validation', count: 4 });
    expect(r.frictions[0]!.fix).toContain('ops[n].params.pos');
    expect(r.frictions.find((f) => f.signal === 'unknown_tool')).toMatchObject({ tool: 'get_plann', count: 4, suggest: ['get_plann -> get_plan'] });
    expect(r.frictions.find((f) => f.signal === 'user_undo')).toMatchObject({ tool: 'edit_clips', count: 1 });
    expect(r.failing_params[0]).toMatchObject({ tool: 'edit_clips', param: 'ops[n].params.pos', count: 4 });
    expect(r.failing_params.find((p) => p.param === 'serch (unknown)')).toMatchObject({ count: 3 });
    expect(r.never_used).toEqual(['get_plan', 'render']);
    expect(buildReport(synthetic, { since: new Date('2026-10-01T00:00:00Z'), until: new Date('2026-10-31T00:00:00Z'), tools: ['report_limitation', 'render'] }).never_used).toEqual(['render']);
    expect(r.templates[0]).toMatchObject({ template: 'stat-punch', builds: 4, failed: 1, projects: 3 });
    expect(r.ideas.scene_combos[0]).toMatchObject({ template: 'stat-punch', params: ['accent', 'label', 'value'], builds: 3, projects: 3 });
    expect(r.ideas.recipe_combos[0]).toEqual({ recipes: ['kinetic-hook', 'stat-punch'], count: 2 });
    expect(r.ideas.gaps).toEqual([{ query: 'zzqx globe', count: 1 }]);
    expect(r.limitations[0]).toMatchObject({ text: 'No 3D globe effect', kind: 'missing_effect', count: 2 });
    const md = reportMarkdown(r);
    for (const h of ['# Idea vault report', '## Most used tools', '## Templates and recipes', '## Most repeated frictions', '## Failing params', '## Tools never used', '## Best new ideas', '## Limitations reported']) expect(md).toContain(h);
    expect(md.split('\n').length).toBeLessThan(200);
    expect(md).not.toContain('old_tool');
  });

  it('parseSince and the CLI (local, reads the state dir)', async () => {
    const now = new Date('2026-10-30T00:00:00Z');
    expect(parseSince('7d', now).toISOString()).toBe('2026-10-23T00:00:00.000Z');
    expect(parseSince('12h', now).toISOString()).toBe('2026-10-29T12:00:00.000Z');
    expect(() => parseSince('soon')).toThrow(/7d, 30d/);
    const dir = mkdtempSync(path.join(os.tmpdir(), 'reel-vault-cli-'));
    try {
      const recent = new Date(Date.now() - 3_600_000).toISOString();
      await fs.writeFile(path.join(dir, `events-${recent.slice(0, 7)}.jsonl`), synthetic.map((e) => JSON.stringify({ ...e, time: recent })).join('\n') + '\n');
      const out: string[] = [];
      const spy = vi.spyOn(process.stdout, 'write').mockImplementation((s: string | Uint8Array) => (out.push(String(s)), true));
      try {
        await run(['vault', 'report', '--dir', dir, '--since', '7d']);
        await run(['vault', 'report', '--dir', dir, '--since', '7d', '--format', 'json']);
      } finally {
        spy.mockRestore();
      }
      expect(out[0]).toContain('## Most repeated frictions');
      expect(JSON.parse(out[1]!).totals.calls).toBe(50);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

// Phase 9 on the server: the free font catalogue, font files, user fonts per project (isolation included), font param
// validation, UTF-8 ids / names / texts end to end, caption files (SRT / WebVTT) in any script and the pixel view of
// width-fraction sizes. Tests that need the Python engine (fontTools) skip without it; the one catalogue download
// ("Noto Sans Hebrew", 46 KB) is normally already in the setup cache and skips gracefully offline.
import { spawnSync } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { Engine } from '../src/engine/engine.js';
import { buildApp } from '../src/http/app.js';
import { createMcpServer } from '../src/mcp/server.js';
import { captionCues, toSrt, toVtt } from '../src/services/captionFiles.js';
import { canonicalFontRef, checkFontValue, searchFonts } from '../src/services/fonts.js';
import { describeEffect, pxFields } from '../src/services/fxcheck.js';
import { mcpActor, type Actor } from '../src/services/scope.js';
import { Studio } from '../src/services/studio.js';
import type { ServerEvent } from '../src/services/events.js';
import { idSlug, isProjectId, legacyProjectId, projectId } from '../src/util/ids.js';
import { CATALOG } from './ai-helpers.js';
import { makeFixture, type Fixture } from './helpers.js';
import { vendorFontSig } from '../src/http/preview.js';

const REPO = loadConfig({}, {}).repoRoot;
/** a Python with the engine's font tools: REEL_PYTHON, the repo's venv, or the main checkout's venv (worktrees) */
const PY = [process.env.REEL_PYTHON, loadConfig({}, {}).python, path.resolve(REPO, '..', '..', '..', '.venv', 'bin', 'python')].find(
  (p) => !!p && (p.includes(path.sep) ? existsSync(p) : true) && spawnSync(p, ['-c', 'import fontTools, PIL'], { windowsHide: true }).status === 0,
);
const SPACE_MONO = path.join(REPO, 'vendor', 'fonts', 'SpaceMono-Bold.ttf');

async function mcp(studio: Studio, actor?: Actor) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createMcpServer(studio, actor).connect(a);
  const client = new Client({ name: 'fonts-test', version: '1' });
  await client.connect(b);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { type: string; text?: string }[] };
    const text = r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
    let data: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
    try {
      data = JSON.parse(text);
    } catch {
      /* an error text */
    }
    return { isError: !!r.isError, text, data };
  };
  return { call, close: () => client.close() };
}

// ---------------------------------------------------------------------------------------------------------------

describe('font catalogue search', () => {
  it('finds families by script / language, category, weight and name', () => {
    const cyr = searchFonts({ script: 'russian', limit: 200 });
    expect(cyr.total).toBeGreaterThan(100);
    expect(cyr.families.every((f) => f.scripts.includes('cyrillic'))).toBe(true);
    expect(searchFonts({ script: 'cyrillic' }).total).toBe(cyr.total);

    const ar = searchFonts({ script: 'arabic' });
    expect(ar.total).toBeGreaterThan(20);
    expect(ar.families.map((f) => f.family)).toContain('Noto Sans Arabic');
    expect(searchFonts({ script: 'persian' }).total).toBe(ar.total);

    const ja = searchFonts({ script: 'ja', limit: 5 });
    expect(ja.families.length).toBe(5);
    expect(ja.families.every((f) => f.scripts.includes('japanese'))).toBe(true);
    expect(searchFonts({ script: 'hindi' }).families.every((f) => f.scripts.includes('devanagari'))).toBe(true);

    const mono = searchFonts({ category: 'mono', limit: 200 });
    expect(mono.total).toBeGreaterThan(20);
    expect(mono.families.every((f) => f.category === 'Monospace')).toBe(true);
    const hand = searchFonts({ category: 'handwriting', script: 'cyrillic' });
    expect(hand.families.every((f) => f.category === 'Handwriting' && f.scripts.includes('cyrillic'))).toBe(true);

    const black = searchFonts({ weight: 900, limit: 200 });
    expect(black.families.every((f) => f.weights.includes(900))).toBe(true);
    expect(black.families[0]!.ref_example).toMatch(/:900$/);
    const it = searchFonts({ weight: 700, italic: true, limit: 50 });
    expect(it.families.every((f) => f.italics.includes(700) && f.ref_example.endsWith(':700i'))).toBe(true);

    // name: exact, then prefix, then word prefix / substring; popularity breaks ties
    const rob = searchFonts({ q: 'roboto' });
    expect(rob.families[0]!.family).toBe('Roboto');
    expect(rob.families.slice(0, 4).every((f) => f.family.toLowerCase().startsWith('roboto'))).toBe(true);
    expect(searchFonts({ q: 'sans arabic' }).families.map((f) => f.family)).toContain('Noto Sans Arabic');
    expect(searchFonts({ q: 'playfairdisplay' }).families[0]!.family).toBe('Playfair Display');
    const page = searchFonts({ script: 'latin', limit: 3, offset: 3 });
    expect(page.families.length).toBe(3);
    expect(page.families[0]!.family).toBe(searchFonts({ script: 'latin', limit: 6 }).families[3]!.family);
    expect(searchFonts({ limit: 999 }).families.length).toBe(200);

    expect(() => searchFonts({ category: 'fancy' })).toThrow(/sans, serif, display, handwriting or mono/);
    expect(() => searchFonts({ script: 'klingon' })).toThrow(/unknown script/);
  });

  it('canonical refs follow the engine (vendor/textlayout.py canonical)', () => {
    const refs = ['roboto:650', 'Roboto', 'Playfair Display:700i', 'Noto Sans:900:w62.5', 'Noto Sans:400:w100', 'Lobster:700', 'Inter:italic', 'Anton:400i', 'Roboto:400:w50', 'Nope Font:700'];
    expect(refs.map(canonicalFontRef)).toEqual(['Roboto:600', 'Roboto:400', 'Playfair Display:700i', 'Noto Sans:900:w62.5', 'Noto Sans:400', 'Lobster:400', 'Inter:400i', 'Anton:400', 'Roboto:400:w75', null]);
    if (!PY) return;
    const r = spawnSync(PY, ['-c', `import sys, json; sys.path.insert(0, 'vendor'); import textlayout as TL; print(json.dumps([TL.canonical(r) for r in ${JSON.stringify(refs)}]))`], { cwd: REPO, encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual(refs.map(canonicalFontRef));
  });

  it('font param values: options, kinds, catalogue families, user fonts; errors say how to fix', () => {
    expect(checkFontValue('anton', ['anton', 'inter'])).toEqual({ value: 'anton' });
    expect(checkFontValue('INTER', ['anton', 'inter'])).toEqual({ value: 'inter' });
    expect(checkFontValue('uib', ['anton'])).toEqual({ value: 'uib' });
    expect(checkFontValue('roboto', [])).toEqual({ value: 'Roboto:400' });
    expect(checkFontValue('Noto Sans Arabic:700', []).value).toBe('Noto Sans Arabic:700');
    const typo = checkFontValue('Robotto', []);
    expect(typo.error).toMatch(/did you mean "Roboto"/);
    expect(typo.hint).toMatch(/search_fonts/);
    expect(checkFontValue('user:mine', []).value).toBe('user:mine'); // project unknown: not checked
    expect(checkFontValue(12, []).error).toMatch(/font name/);
  });
});

// ---------------------------------------------------------------------------------------------------------------

describe('fonts over REST and MCP', () => {
  let fx: Fixture;
  let studio: Studio;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let id: string;
  let other: string;
  const events: ServerEvent[] = [];

  beforeAll(async () => {
    fx = await makeFixture({ plan: { effects: [{ id: 'c_t', fx: 'text', start: 0, end: 2, text: 'Hi' }] } });
    // a second project in the same media root
    await fs.mkdir(path.join(fx.root, 'other.studio'), { recursive: true });
    await fs.writeFile(path.join(fx.root, 'other.mp4'), 'x');
    await fs.writeFile(path.join(fx.root, 'other.studio', 'plan.json'), JSON.stringify({ effects: [] }));
    studio = new Studio({ ...fx.cfg, ...(PY ? { python: PY } : {}) });
    studio.catalog.use(CATALOG);
    const refs = await studio.projects.scan();
    id = refs.find((r) => r.stem === 'clip')!.id;
    other = refs.find((r) => r.stem === 'other')!.id;
    studio.bus.on((e) => events.push(e));
    ({ app, close } = await buildApp(studio));
  });
  afterAll(async () => {
    await close();
    await studio.close();
    await fx.cleanup();
  });

  it('GET /api/fonts searches the catalogue; bad filters are 400 with the fix', async () => {
    const r = await app.inject({ url: '/api/fonts?script=arabic&category=sans&limit=5' });
    expect(r.statusCode).toBe(200);
    expect(r.json().families).toHaveLength(5);
    expect(r.json().families[0]).toMatchObject({ category: 'Sans Serif', ref_example: expect.stringMatching(/:\d{3}i?$/) });
    expect((await app.inject({ url: '/api/fonts?category=comic' })).json().error).toMatch(/sans, serif/);
    const doc = (await app.inject({ url: '/api/openapi.json' })).json();
    for (const p of ['/api/fonts', '/api/fonts/file', '/api/projects/{id}/fonts', '/api/projects/{id}/fonts/{name}', '/api/projects/{id}/fonts/file', '/api/projects/{id}/captions.srt', '/api/projects/{id}/captions.vtt']) {
      expect(doc.paths[p], p).toBeDefined();
    }
    expect(doc.paths['/api/projects/{id}/fonts'].post).toBeDefined();
  });

  it('font files: unknown refs and user refs say how to fix', async () => {
    const bad = await app.inject({ url: '/api/fonts/file?ref=' + encodeURIComponent('Robotto:700') });
    expect(bad.statusCode).toBe(404);
    expect(bad.json().error).toMatch(/did you mean "Roboto".*search_fonts/);
    const user = await app.inject({ url: '/api/fonts/file?ref=user:x' });
    expect(user.statusCode).toBe(400);
    expect(user.json().error).toMatch(/\/api\/projects\/\{id\}\/fonts\/file/);
  });

  it('a substituted family is sent as the bundled kind, never cached', async () => {
    const real = studio.fonts.resolve.bind(studio.fonts);
    studio.fonts.resolve = async (ref: string) => ({ ref, canonical: 'Lobster:400', path: path.join(REPO, 'vendor', 'fonts', 'Inter.ttf'), weight: 860, italic: false, build: 'sans', fallback_weight: 900, substitute: 'uib', licence: null, kind: 'gf' });
    const dir = path.join(fx.cfg.stateDir, 'preview-fonts');
    await fs.mkdir(dir, { recursive: true });
    // a built preview instance stamped with the current engine fonts' signature: served as it is
    await fs.writeFile(path.join(dir, 'uib.ttf'), 'TTF-UIB');
    await fs.writeFile(path.join(dir, 'uib.sig'), await vendorFontSig(path.join(REPO, 'vendor', 'fonts')));
    try {
      const r = await app.inject({ url: '/api/fonts/file?ref=Lobster' });
      expect(r.statusCode).toBe(200);
      expect(r.headers['x-reel-font-substitute']).toBe('uib');
      expect(r.headers['cache-control']).toBe('no-store');
      expect(r.headers['x-reel-font-ref']).toBe('Lobster:400');
      expect(r.body).toBe('TTF-UIB');
    } finally {
      studio.fonts.resolve = real;
    }
  });

  it.runIf(!!PY)('a bundled kind and a catalogue family: the file the engine uses, with its headers', async () => {
    const k = await app.inject({ url: '/api/fonts/file?ref=anton' });
    expect(k.statusCode, k.body).toBe(200);
    expect(k.headers['content-type']).toBe('font/ttf');
    expect(k.headers['x-reel-font-weight']).toBe('900');
    expect(k.headers['x-reel-font-build']).toBe('cond');
    expect(k.rawPayload.subarray(0, 4).toString('hex')).toBe('00010000');

    const r = await app.inject({ url: '/api/fonts/file?ref=' + encodeURIComponent('noto sans hebrew:400') });
    if (r.statusCode !== 200 || r.headers['x-reel-font-substitute']) return; // offline and not in the setup cache
    expect(r.headers['x-reel-font-ref']).toBe('Noto Sans Hebrew:400');
    expect(r.headers['x-reel-font-italic']).toBe('0');
    expect(r.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(r.headers.etag).toBeTruthy();
    expect(r.rawPayload.length).toBeGreaterThan(10_000);
    // cached: the second ask does not start the engine
    const run = studio.fonts.run.bind(studio.fonts);
    let runs = 0;
    studio.fonts.run = (a: string[]) => (runs++, run(a));
    try {
      expect((await app.inject({ url: '/api/fonts/file?ref=' + encodeURIComponent('Noto Sans Hebrew:400') })).statusCode).toBe(200);
      expect(runs).toBe(0);
    } finally {
      studio.fonts.run = run;
    }
  }, 120_000);

  it.runIf(!!PY)('user fonts: add (raw, WOFF via MCP, asset), list, fetch, isolate, validate, remove', async () => {
    const bytes = await fs.readFile(SPACE_MONO);
    // raw body, a name in Cyrillic
    const add = await app.inject({ method: 'POST', url: `/api/projects/${id}/fonts?name=${encodeURIComponent('Мой шрифт')}`, headers: { 'content-type': 'font/ttf' }, payload: bytes });
    expect(add.statusCode, add.body).toBe(200);
    expect(add.json()).toMatchObject({ name: 'Мой-шрифт', ref: 'user:Мой-шрифт', family: 'Space Mono', weight: 700, file: 'Мой-шрифт.ttf' });
    expect(add.json().scripts).toContain('latin');
    expect(events.some((e) => e.type === 'fonts' && e.id === id && e.fonts.length === 1)).toBe(true);
    // the same font again, no name: named after its family; a second time: "-2"
    const a2 = (await app.inject({ method: 'POST', url: `/api/projects/${id}/fonts`, headers: { 'content-type': 'application/octet-stream' }, payload: bytes })).json();
    const a3 = (await app.inject({ method: 'POST', url: `/api/projects/${id}/fonts`, headers: { 'content-type': 'application/octet-stream' }, payload: bytes })).json();
    expect([a2.name, a3.name]).toEqual(['Space-Mono-Bold', 'Space-Mono-Bold-2']);

    // WOFF through MCP (stored as TTF)
    const woff = path.join(fx.root, 'f.woff');
    const conv = spawnSync(PY!, ['-c', 'import sys; from fontTools.ttLib import TTFont; f = TTFont(sys.argv[1]); f.flavor = "woff"; f.save(sys.argv[2])', SPACE_MONO, woff], { encoding: 'utf8' });
    expect(conv.status, conv.stderr).toBe(0);
    const s = await mcp(studio);
    const w = await s.call('add_project_font', { id, name: 'web', data_base64: (await fs.readFile(woff)).toString('base64') });
    expect(w.isError, w.text).toBe(false);
    expect(w.data.font).toMatchObject({ name: 'web', ref: 'user:web', file: 'web.ttf' });
    expect((await fs.readFile(path.join(fx.dir, 'fonts', 'web.ttf'))).subarray(0, 4).toString('hex')).toBe('00010000');
    // from an asset (a resumable upload lands there)
    await fs.mkdir(path.join(fx.dir, 'assets'), { recursive: true });
    await fs.copyFile(woff, path.join(fx.dir, 'assets', 'brand.woff'));
    const fromAsset = await app.inject({ method: 'POST', url: `/api/projects/${id}/fonts?name=brand`, payload: { asset: 'brand.woff' } });
    expect(fromAsset.statusCode, fromAsset.body).toBe(200);
    expect((await s.call('add_project_font', { id, asset: '../plan.json' })).text).toMatch(/assets/);
    // not a font; too big
    const junk = await app.inject({ method: 'POST', url: `/api/projects/${id}/fonts`, headers: { 'content-type': 'font/ttf' }, payload: Buffer.from('not a font at all') });
    expect(junk.statusCode).toBe(422);
    process.env.REEL_FONT_MAX = '10KB';
    try {
      expect((await s.call('add_project_font', { id, data_base64: bytes.toString('base64') })).text).toMatch(/larger than/);
    } finally {
      delete process.env.REEL_FONT_MAX;
    }

    const list = (await app.inject({ url: `/api/projects/${id}/fonts` })).json().fonts as { name: string }[];
    expect(list.map((f) => f.name).sort()).toEqual(['brand', 'Space-Mono-Bold', 'Space-Mono-Bold-2', 'web', 'Мой-шрифт'].sort());
    const file = await app.inject({ url: `/api/projects/${id}/fonts/file?ref=${encodeURIComponent('user:Мой-шрифт')}` });
    expect(file.statusCode).toBe(200);
    expect(file.headers['cache-control']).toBe('private, max-age=86400');
    expect(file.headers['x-reel-font-ref']).toBe(encodeURIComponent('user:Мой-шрифт'));
    expect(file.headers['x-reel-font-weight']).toBe('700');
    expect(file.rawPayload.equals(bytes)).toBe(true);

    // isolation: another project neither lists nor serves it; a session bound to the other project is refused
    expect((await app.inject({ url: `/api/projects/${other}/fonts` })).json().fonts).toEqual([]);
    expect((await app.inject({ url: `/api/projects/${other}/fonts/file?ref=user:web` })).statusCode).toBe(404);
    const bound = await mcp(studio, mcpActor({ projects: new Set([other]) }));
    const refused = await bound.call('list_project_fonts', { id });
    expect(refused.isError).toBe(true);
    expect(refused.text).toMatch(/not found/);
    expect((await bound.call('add_project_font', { id, data_base64: bytes.toString('base64') })).isError).toBe(true);
    expect((await bound.call('list_project_fonts', { id: other })).data.fonts).toEqual([]);
    await bound.close();

    // font params: the user font only in its own project
    const ok = await app.inject({ method: 'POST', url: `/api/projects/${id}/edits`, payload: { ops: [{ op: 'update', clipId: 'c_t', params: { font: 'user:web' } }] } });
    expect(ok.statusCode, ok.body).toBe(200);
    const typo = await app.inject({ method: 'POST', url: `/api/projects/${id}/edits`, payload: { ops: [{ op: 'update', clipId: 'c_t', params: { font: 'user:wbe' } }] } });
    expect(typo.statusCode).toBe(400);
    expect(typo.json().error).toMatch(/no user font "wbe" \(did you mean user:web\?\)/);
    const elsewhere = await app.inject({ method: 'POST', url: `/api/projects/${other}/edits`, payload: { ops: [{ op: 'add', fx: 'text', start: 0, end: 1, params: { text: 'x', font: 'user:web' } }] } });
    expect(elsewhere.statusCode).toBe(400);
    expect(elsewhere.json().error).toMatch(/add_project_font/);

    // nothing of the fonts in the server state (vault, caches): they are project data
    const stateFiles = await fs.readdir(fx.cfg.stateDir, { recursive: true }).catch(() => [] as string[]);
    expect(stateFiles.filter((f) => /web|brand|шрифт/i.test(String(f)))).toEqual([]);
    // the vault records the calls, never the names of the user's fonts
    const vault = JSON.stringify(await studio.scenes.vault.read());
    expect(vault).toContain('user:[name]');
    expect(vault).not.toMatch(/user:web|user:wbe|шрифт/i);

    // remove
    expect((await app.inject({ method: 'DELETE', url: `/api/projects/${id}/fonts/${encodeURIComponent('Мой-шрифт')}` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'DELETE', url: `/api/projects/${id}/fonts/${encodeURIComponent('Мой-шрифт')}` })).statusCode).toBe(404);
    expect((await s.call('remove_project_font', { id, name: 'user:web' })).data.removed).toBe('web');
    expect((await app.inject({ url: `/api/projects/${id}/fonts/file?ref=user:web` })).statusCode).toBe(404);
    await s.close();
  }, 120_000);

  it('font params: catalogue refs normalised, typos refused with the fix (REST and MCP)', async () => {
    const r = await app.inject({ method: 'POST', url: `/api/projects/${id}/edits`, payload: { ops: [{ op: 'update', clipId: 'c_t', params: { font: 'playfair display:800i' } }] } });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().clips[0].font).toBe('Playfair Display:800i');
    const s = await mcp(studio);
    const bad = await s.call('update_clip', { id, clipId: 'c_t', params: { font: 'Monserrat' } });
    expect(bad.isError).toBe(true);
    expect(bad.text).toMatch(/did you mean "Montserrat"/);
    expect(bad.text).toMatch(/search_fonts/);
    const fonts = await s.call('search_fonts', { script: 'japanese', limit: 3 });
    expect(fonts.data.families).toHaveLength(3);
    expect(fonts.data.how).toMatch(/user:<name>/);
    await s.close();
  });
});

// ---------------------------------------------------------------------------------------------------------------

const NAMES = ['Привет мир', 'مرحبا', 'こんにちは', 'नमस्ते', '😀🎬', 'Мой влог 😀 2024 – Día'];

describe('ids and names in any script', () => {
  it('ids are readable, valid, URL- and file-safe; Latin ids unchanged', () => {
    const ids = NAMES.map((n) => projectId(path.join(path.sep, 'videos', `${n}.studio`)));
    expect(ids.map((i) => i.replace(/-[0-9a-f]{8}$/, ''))).toEqual(['привет-мир', 'مرحبا', 'こんにちは', 'नमस्ते', 'project', 'мой-влог-2024-dia']);
    for (const i of ids) {
      expect(isProjectId(i), i).toBe(true);
      expect(decodeURIComponent(encodeURIComponent(i))).toBe(i);
      expect(i).not.toMatch(/[<>:"/\\|?*\u0000-\u001f\s]/);
      expect(i.normalize('NFC')).toBe(i);
    }
    expect(idSlug('Ñandú Día 1')).toBe('nandu-dia-1');
    expect(idSlug('❤️ 1️⃣ love')).toBe('1-love');
    expect(idSlug('Йошкар-Ола')).toBe('йошкар-ола');
    expect(projectId('/tmp/bruto.proxy.studio')).toBe(legacyProjectId('/tmp/bruto.proxy.studio'));
    expect(isProjectId('BAD')).toBe(false);
    expect(isProjectId('a b')).toBe(false);
    expect(isProjectId('x'.repeat(61))).toBe(false);
  });

  let fx: Fixture;
  let studio: Studio;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  beforeAll(async () => {
    fx = await makeFixture();
    for (const n of NAMES.slice(0, 4)) {
      await fs.mkdir(path.join(fx.root, `${n}.studio`), { recursive: true });
      await fs.writeFile(path.join(fx.root, `${n}.mp4`), 'x');
      await fs.writeFile(path.join(fx.root, `${n}.studio`, 'plan.json'), JSON.stringify({ effects: [] }));
      await fs.writeFile(path.join(fx.root, `${n}.studio`, 'cut.timeline.json'), JSON.stringify({ fps: 30, duration: 12, segments: [], cuts: [] }));
    }
    studio = new Studio(fx.cfg);
    studio.catalog.use(CATALOG);
    await studio.projects.scan();
    ({ app, close } = await buildApp(studio));
  });
  afterAll(async () => {
    await close();
    await studio.close();
    await fx.cleanup();
  });

  it('projects named in other scripts open by id (encoded, NFD, legacy) and keep texts as written', async () => {
    const list = (await app.inject({ url: '/api/projects' })).json() as { id: string; name?: string }[];
    const ru = list.find((p) => p.id.startsWith('привет-мир-'))!;
    expect(ru).toBeDefined();
    expect((await app.inject({ url: `/api/projects/${encodeURIComponent(ru.id)}` })).statusCode).toBe(200);
    expect((await studio.projects.resolve(ru.id.normalize('NFD'))).id).toBe(ru.id);
    const dir = path.join(fx.root, 'Привет мир.studio');
    expect((await studio.projects.resolve(legacyProjectId(dir))).id).toBe(ru.id);

    const text = 'Привет мир|مرحبا بالعالم|こんにちは世界|नमस्ते दुनिया 😀';
    const add = await app.inject({ method: 'POST', url: `/api/projects/${encodeURIComponent(ru.id)}/edits`, payload: { ops: [{ op: 'add', fx: 'text', start: 0, end: 2, params: { text } }] } });
    expect(add.statusCode, add.body).toBe(200);
    expect(add.body).toContain('مرحبا بالعالم'); // real characters in JSON, no \u escapes
    const disk = await fs.readFile(path.join(dir, 'plan.json'), 'utf8');
    expect(disk).toContain(text);
    expect(disk).not.toMatch(/\\u04/);
    // the same through MCP
    const s = await mcp(studio);
    const plan = await s.call('get_plan', { id: ru.id });
    expect(plan.text).toContain('こんにちは世界');
    const hi = list.find((p) => p.id.startsWith('नमस्ते-'))!;
    const up = await s.call('add_clip', { id: hi.id, fx: 'text', start: 0, end: 1, params: { text: 'नमस्ते 😀' } });
    expect(up.isError, up.text).toBe(false);
    expect(up.text).toContain('नमस्ते 😀');
    await s.close();
  });

  it('uploads named in other scripts keep their names (asset and new project)', async () => {
    const ar = (await app.inject({ url: '/api/projects' })).json().find((p: { id: string }) => p.id.startsWith('مرحبا-')).id as string;
    const name = 'صورة 写真 फोटो.png';
    const body = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const u = (await app.inject({ method: 'POST', url: '/api/uploads', payload: { name, size: body.length, purpose: 'asset', project: ar } })).json();
    const done = await app.inject({ method: 'PATCH', url: `/api/uploads/${u.id}`, headers: { 'content-range': `bytes 0-${body.length - 1}/${body.length}`, 'content-type': 'application/octet-stream' }, payload: body });
    expect(done.statusCode, done.body).toBe(200);
    expect(done.json().result.path.endsWith(`/assets/${name}`)).toBe(true);
    const assets = (await app.inject({ url: `/api/projects/${encodeURIComponent(ar)}/assets` })).json() as { name: string; url: string }[];
    const a = assets.find((x) => x.name === name)!;
    expect(a).toBeDefined();
    expect((await app.inject({ url: a.url.replace(`/media/${ar}/`, `/media/${encodeURIComponent(ar)}/`) })).statusCode).toBe(200);

    const video = Buffer.from('not really a video');
    const p = (await app.inject({ method: 'POST', url: '/api/uploads', payload: { name: 'Видео 1 日本.mp4', size: video.length, purpose: 'project' } })).json();
    const pd = await app.inject({ method: 'PATCH', url: `/api/uploads/${p.id}`, headers: { 'content-range': `bytes 0-${video.length - 1}/${video.length}`, 'content-type': 'application/octet-stream' }, payload: video });
    expect(pd.statusCode, pd.body).toBe(200);
    expect(pd.json().result.project).toMatch(/^видео-1-日本-[0-9a-f]{8}$/);
    expect(pd.json().result.path.endsWith('/Видео 1 日本.mp4')).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------

describe('caption files in any script', () => {
  const W = (w: string, s: number, e: number) => ({ w, s, e });
  it('chunks like the captions effect; no-space scripts joined without spaces', () => {
    const words = [
      W('Привет,', 0, 0.4), W('как', 0.45, 0.6), W('дела', 0.62, 0.9), W('сегодня?', 0.92, 1.3),
      W('مرحبا', 2.0, 2.4), W('بالعالم', 2.42, 2.9), W('الجميل؟', 2.95, 3.3),
      W('こんにちは', 3.4, 3.9), W('世界', 3.92, 4.2), W('です。', 4.22, 4.5),
      W('नमस्ते', 5.2, 5.6), W('दुनिया।', 5.62, 6.0),
      W('😀', 6.5, 6.7), W('done', 6.72, 7.0),
    ];
    const cues = captionCues(words, 3);
    expect(cues.map((c) => c.text)).toEqual(['Привет,', 'как дела сегодня?', 'مرحبا بالعالم الجميل؟', 'こんにちは世界です。', 'नमस्ते दुनिया।', '😀 done']);
    // こんにちは (5 graphemes = 5/3) + 世界 (2/3) = 7/3 < 3: です。 joins them, and its 。 ends the chunk
    expect(cues[0]).toEqual({ start: 0, end: 0.39, text: 'Привет,' });
    expect(cues[1]!.end).toBeCloseTo(1.75, 6); // 1.3 + 0.45 (next chunk is after the pause)
    expect(cues[cues.length - 1]!.end).toBeCloseTo(7.45, 6);

    const srt = toSrt(cues);
    expect(srt.startsWith('1\n00:00:00,000 --> 00:00:00,390\nПривет,\n\n2\n00:00:00,450 --> 00:00:01,750\nкак дела сегодня?\n')).toBe(true);
    expect(srt).not.toContain('\r');
    expect(srt.charCodeAt(0)).not.toBe(0xfeff);
    const vtt = toVtt(cues);
    expect(vtt.startsWith('WEBVTT\n\n00:00:00.000 --> 00:00:00.390\nПривет,\n')).toBe(true);
    expect(vtt).toContain('\nこんにちは世界です。\n');
    expect(vtt).toContain('\n😀 done\n');
  });

  it('max words, pauses, hours; REST and MCP give the file', async () => {
    expect(captionCues([W('a', 0, 0.2), W('b', 0.25, 0.4), W('c', 1.0, 1.2)], 8).map((c) => c.text)).toEqual(['a b', 'c']);
    expect(captionCues([W('一二三四五六七八九', 0, 1), W('十', 1, 1.1)], 3).map((c) => c.text)).toEqual(['一二三四五六七八九', '十']);
    expect(toSrt([{ start: 3725.5, end: 3726.0004, text: 'x' }])).toBe('1\n01:02:05,500 --> 01:02:06,000\nx\n');

    const fx = await makeFixture({ plan: { effects: [{ fx: 'captions', start: 0, end: 3, max: 2 }] } });
    const studio = new Studio(fx.cfg);
    studio.catalog.use(CATALOG);
    const id = (await studio.projects.scan())[0]!.id;
    await fs.writeFile(path.join(fx.dir, 'words_out.json'), JSON.stringify([W('Привет', 0, 0.3), W('мир', 0.3, 0.6), W('مرحبا', 0.6, 0.9)]));
    const { app, close } = await buildApp(studio);
    try {
      const srt = await app.inject({ url: `/api/projects/${id}/captions.srt?download=1` });
      expect(srt.statusCode).toBe(200);
      expect(srt.headers['content-type']).toBe('application/x-subrip; charset=utf-8');
      expect(srt.headers['content-disposition']).toMatch(/clip\.srt/);
      expect(srt.body).toBe('1\n00:00:00,000 --> 00:00:00,540\nПривет мир\n\n2\n00:00:00,600 --> 00:00:01,350\nمرحبا\n'); // max 2 from the captions clip
      const vtt = await app.inject({ url: `/api/projects/${id}/captions.vtt?max=3` });
      expect(vtt.headers['content-type']).toBe('text/vtt; charset=utf-8');
      expect(vtt.body).toBe('WEBVTT\n\n00:00:00.000 --> 00:00:01.350\nПривет мир مرحبا\n');
      const s = await mcp(studio);
      const r = await s.call('export_captions', { id, format: 'vtt', max: 3 });
      expect(r.data.text).toBe(vtt.body);
      const l = await s.call('export_captions', { id, format: 'srt', link: true });
      expect(l.isError, l.text).toBe(false);
      expect(l.data.name).toBe('clip_A_captions.srt');
      expect(l.data.url).toMatch(/\/media\/.+\/@exports\/clip_A_captions\.srt\?use=get/);
      expect(await fs.readFile(path.join(fx.root, 'exports', 'clip_A_captions.srt'), 'utf8')).toBe(srt.body);
      await s.close();
    } finally {
      await close();
      await studio.close();
      await fx.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------

describe('sizes in pixels at 1080 wide', () => {
  it('describe_effect and get_clip give px for fractions of the frame width', async () => {
    const size = { key: 'size', type: 'float', default: 0.095, min: 0.03, max: 0.5, help: 'x frame width' } as const;
    expect(pxFields(size as never)).toMatchObject({ px_at_1080: 103, px_range_at_1080: [32, 540] });
    expect(pxFields(size as never, '0.1')).toMatchObject({ px_at_1080: 108 });
    expect(pxFields({ key: 'zoom', type: 'float', default: 1.2, min: 1, max: 2 } as never)).toEqual({});
    expect(pxFields({ key: 'w', type: 'float', default: 0.5, unit: 'w' } as never)).toMatchObject({ px_at_1080: 540 });

    const text = describeEffect(CATALOG, 'text').effect!;
    const p = (text.params as { key: string; px_at_1080?: number; px_note?: string }[]).find((x) => x.key === 'size')!;
    expect(p.px_at_1080).toBe(Math.round(Number((CATALOG.effects.find((e) => e.name === 'text')!.params.find((x) => x.key === 'size')!.default)) * 1080));
    expect(p.px_note).toMatch(/px at 1080 wide/);
    expect((text.params as { key: string; px_at_1080?: number }[]).find((x) => x.key === 'anim')!.px_at_1080).toBeUndefined();

    const fx = await makeFixture({ plan: { effects: [{ id: 'c_1', fx: 'text', start: 0, end: 2, text: 'Hi', size: 0.12 }] } });
    const studio = new Studio(fx.cfg);
    studio.catalog.use(CATALOG);
    const id = (await studio.projects.scan())[0]!.id;
    const s = await mcp(studio);
    try {
      const c = await s.call('get_clip', { id, clipId: 'c_1' });
      const sz = c.data.params.find((x: { key: string }) => x.key === 'size');
      expect(sz).toMatchObject({ value: 0.12, px_at_1080: 130 });
      const d = await s.call('describe_effect', { name: 'text' });
      expect(d.data.params.find((x: { key: string }) => x.key === 'size').px_range_at_1080).toHaveLength(2);
    } finally {
      await s.close();
      await studio.close();
      await fx.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------

describe.skipIf(process.platform === 'win32')('engine output decoding', () => {
  it('a character split between two chunks of engine output stays whole', async () => {
    const fx = await makeFixture();
    try {
      // a stand-in "python" that writes a result line with Cyrillic, splitting a character across two writes
      const fake = path.join(fx.root, 'fakepy');
      const line = Buffer.from(JSON.stringify({ event: 'result', out: 'Привет мир 日本' }) + '\n');
      const cut = line.indexOf(Buffer.from('р')) + 1; // the middle of a two-byte character
      await fs.writeFile(
        fake,
        `#!${process.execPath}\nconst b = Buffer.from(${JSON.stringify(line.toString('base64'))}, 'base64');\nprocess.stdout.write(b.subarray(0, ${cut}));\nsetTimeout(() => process.stdout.write(b.subarray(${cut})), 50);\n`,
      );
      await fs.chmod(fake, 0o755);
      const r = await new Engine({ python: fake, repoRoot: fx.root, stateDir: fx.cfg.stateDir }).run('anything', [], { json: false });
      expect(r.result.out).toBe('Привет мир 日本');
    } finally {
      await fx.cleanup();
    }
  });
});

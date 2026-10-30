// Scenes: brief, templates (descriptions only), builds (one watermarked html per request), anti-cloning (no template
// or runtime source through any route or tool), rate limits, the idea vault, and the client-side renderer CLI.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, promises as fs, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { createMcpServer } from '../src/mcp/server.js';
import { captionChunks, dominantColours, RateLimiter, redact, suggestPalette } from '../src/services/scenes.js';
import { mcpActor, mcpActorFor, OWNER_ACTOR } from '../src/services/scope.js';
import { Studio } from '../src/services/studio.js';
import { hasFfmpeg, makeFixture, type Fixture } from './helpers.js';
import { loadConfig } from '../src/config.js';


const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLI = path.join(REPO, 'tools', 'scene-render', 'render.mjs');
/** a Python with the engine's font tools (REEL_PYTHON, the repo's venv or the main checkout's), for the fallback faces */
const PY = [process.env.REEL_PYTHON, loadConfig({}, {}).python, path.resolve(REPO, '..', '..', '..', '.venv', 'bin', 'python')].find(
  (p) => !!p && (p.includes(path.sep) ? existsSync(p) : true) && spawnSync(p, ['-c', 'import fontTools, PIL'], { windowsHide: true }).status === 0,
);
const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => existsSync(p));
const canRender = hasFfmpeg && !!CHROME && existsSync(path.join(REPO, 'tools', 'scene-render', 'node_modules', 'puppeteer-core'));
const text = (r: unknown) => ((r as { content: { type: string; text?: string }[] }).content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'));

/** Text that only exists in the sources the server must never hand out (runtime, templates, base css). */
async function sourceMarkers(): Promise<string[]> {
  const out = ['Scene kit runtime', 'SceneKit', 'function captions(', 'const TEMPLATES', 'Scene kit base styles'];
  for (const t of readdirSync(path.join(REPO, 'scenes', 'templates'))) {
    const src = await fs.readFile(path.join(REPO, 'scenes', 'templates', t, 'scene.js'), 'utf8');
    // a comment line of each template, as written
    const c = src.split('\n').find((l) => l.trim().startsWith('// '));
    if (c) out.push(c.trim());
  }
  return out;
}

describe('scenes', () => {
  let fx: Fixture;
  let studio: Studio;
  let id: string;
  let client: Client;
  let app: Awaited<ReturnType<typeof buildApp>>['app'];
  let close: () => Promise<void>;

  beforeAll(async () => {
    fx = await makeFixture({ plan: { effects: [{ id: 'cap1', fx: 'captions', start: 0, end: 3, size: '0.074', y: '0.76', accent: '#00E5FF', max: '3' }] } });
    // a real 6 s cut (orange footage with a dark teal band) at 270x480, words over it
    if (hasFfmpeg) {
      const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0xE8743B:s=270x480:d=6:r=30', '-vf', 'drawbox=x=0:y=0:w=270:h=200:color=0x0d3b46:t=fill', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(fx.dir, 'cut.mp4')]);
      expect(r.status).toBe(0);
    }
    await fs.writeFile(path.join(fx.dir, 'cut.timeline.json'), JSON.stringify({ fps: 30, duration: 6, segments: [{ src_start: 0, src_end: 6, out_start: 0, out_end: 6 }] }));
    await fs.writeFile(path.join(fx.dir, 'analysis.json'), JSON.stringify({ duration: 6, probe: { w: 270, h: 480, fps: 30 } }));
    const words = 'we answer every call at once. mail me at ana@example.com or call +57 310 482 1234 now'.split(' ').map((w, i) => ({ w, s: 0.2 + i * 0.3, e: 0.2 + i * 0.3 + 0.25 }));
    await fs.writeFile(path.join(fx.dir, 'words_out.json'), JSON.stringify(words));
    fx.cfg.sceneLimits = { build_scene: 30, scene_brief: 60, get_scene_guide: 120, list_scene_templates: 120 };
    fx.cfg.token = 'rest-token-0123456789';
    studio = new Studio(fx.cfg);
    await studio.projects.scan();
    id = (await studio.listProjects())[0]!.id;
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer(studio, mcpActor({ key: 'mcp:test' })).connect(a);
    client = new Client({ name: 'test', version: '1' });
    await client.connect(b);
    ({ app, close } = await buildApp(studio));
  });
  afterAll(async () => {
    await client.close();
    await close();
    await studio.close();
    await fx.cleanup();
  });

  it('lists the scene tools over MCP', async () => {
    const names = (await client.listTools()).tools.map((t) => t.name);
    for (const n of ['get_scene_guide', 'list_scene_templates', 'scene_brief', 'build_scene']) expect(names).toContain(n);
    expect(names).not.toContain('get_scene_template');
  });

  it('templates come as descriptions and schemas, never as source', async () => {
    const r = await client.callTool({ name: 'list_scene_templates', arguments: {} });
    const list = JSON.parse(text(r)) as { name: string; params: Record<string, unknown>; duration: { min: number } }[];
    expect(list.map((t) => t.name).sort()).toEqual(['lead-priority', 'mac-app-window', 'mac-browser-task', 'mac-terminal-run', 'node-graph', 'omnichannel-booking', 'phone-approval', 'phone-chat-assistant', 'phone-notifications', 'voice-agent']);
    expect(list.find((t) => t.name === 'node-graph')!.params.nodes).toMatchObject({ type: 'list' });
    const guide = text(await client.callTool({ name: 'get_scene_guide', arguments: { topics: ['contract', 'workflow', 'render', 'review', 'captions', 'timing', 'place'] } }));
    for (const m of await sourceMarkers()) {
      expect(text(r)).not.toContain(m);
      expect(guide).not.toContain(m);
    }
    const bad = await client.callTool({ name: 'get_scene_guide', arguments: { topics: ['everything'] } });
    expect(bad.isError).toBe(true);
  });

  it.skipIf(!hasFfmpeg)('scene_brief: exact length, local words, caption chunks and band, footage palette', async () => {
    const b = JSON.parse(text(await client.callTool({ name: 'scene_brief', arguments: { id, start: 1.01, end: 5.5 } })));
    expect(b.fps).toBe(30);
    expect(b.frames).toBe(Math.round((5.5 - 1.01) * 30));
    expect(b.duration).toBeCloseTo(b.frames / 30, 3);
    expect(b.size).toEqual({ width: 270, height: 480 });
    expect(b.words[0].s).toBeGreaterThanOrEqual(0);
    expect(b.words.every((w: { s: number; e: number }) => w.e <= b.duration + 1e-6)).toBe(true);
    // the same chunking as the engine's captions (max 3, breaks on punctuation), in local time
    expect(b.captions.style).toMatchObject({ size: 0.074, y: 0.76, accent: '#00E5FF', max: 3 });
    expect(b.captions.mode_suggested).toBe('project');
    expect(b.captions.chunks.map((c: { text: string }) => c.text)).toContain('call at once.');
    expect(b.captions.band.center).toBe(Math.round(0.76 * 480));
    // orange footage: the accent is orange, the background a dark teal from the footage
    const accentHue = b.palette.suggested.accent;
    expect(parseInt(accentHue.slice(1, 3), 16)).toBeGreaterThan(parseInt(accentHue.slice(5, 7), 16));
    expect(b.palette.colours.length).toBeGreaterThan(0);
    const late = await client.callTool({ name: 'scene_brief', arguments: { id, start: 2, end: 60 } });
    expect(late.isError).toBe(true);
    expect(text(late)).toMatch(/after the end/);
  });

  it.skipIf(!hasFfmpeg)('build_scene: one self-contained html with a watermark and the licence, stored in the project', async () => {
    const r = await client.callTool({ name: 'build_scene', arguments: { id, template: 'voice-agent', start: 0.5, end: 5.5, params: { say: 'Hello, how can I help?' }, request: 'calls answered, call me on +57 310 482 1234' } });
    expect(r.isError).toBeFalsy();
    const meta = JSON.parse(text(r).split('\n<!doctype')[0]!);
    expect(meta.watermark).toMatch(/^rs-[0-9a-f]{12}$/);
    expect(meta.frames).toBe(150);
    const html = await fs.readFile(path.join(fx.dir, meta.file), 'utf8');
    expect(html).toContain(`<!-- Reel Studio scene ${meta.watermark}`);
    expect(html).toContain(`data-reel-watermark="${meta.watermark}"`);
    expect(html).toContain(`data-composition-id="${meta.watermark}"`);
    expect(html).toContain(`Licensed for use in project ${id} only`);
    expect(html).toContain('data-width="270" data-height="480" data-duration="5" data-fps="30"');
    expect(html).toContain('GSAP 3.');
    expect(html).toContain('data:font/ttf;base64,');
    for (const m of await sourceMarkers()) expect(html).not.toContain(m);
    // download: the url is the credential (no bearer needed), sandboxed, once per build
    const dl = await app.inject({ url: meta.download });
    expect(dl.statusCode).toBe(200);
    expect(dl.headers['content-security-policy']).toBe('sandbox');
    expect(dl.headers['content-disposition']).toMatch(/attachment/);
    expect(dl.body).toBe(html);
    expect((await app.inject({ url: '/api/scene-builds/' + '0'.repeat(32) })).statusCode).toBe(404);
    // the stored copy, through /media (owner only), never runs as a page of the editor's origin either
    const media = await app.inject({ url: `/media/${id}/${meta.file}`, headers: { authorization: `Bearer ${fx.cfg.token}` } });
    expect(media.statusCode).toBe(200);
    expect(media.headers['content-security-policy']).toBe('sandbox');
    // two builds of the same request are two watermarks
    const again = JSON.parse(text(await client.callTool({ name: 'build_scene', arguments: { id, template: 'voice-agent', start: 0.5, end: 5.5 } })));
    expect(again.watermark).not.toBe(meta.watermark);
  });

  it.skipIf(!hasFfmpeg)('params are checked against the schema, with limits', async () => {
    const unknown = await client.callTool({ name: 'build_scene', arguments: { id, template: 'voice-agent', start: 0.5, end: 5.5, params: { sya: 'x' } } });
    expect(text(unknown)).toMatch(/unknown param "sya".*did you mean "say"/);
    const long = await client.callTool({ name: 'build_scene', arguments: { id, template: 'voice-agent', start: 0.5, end: 5.5, params: { agent: 'x'.repeat(300) } } });
    expect(text(long)).toMatch(/agent is 300 characters: at most 40/);
    const big = await client.callTool({ name: 'build_scene', arguments: { id, template: 'voice-agent', start: 0.5, end: 5.5, params: { say: 'y'.repeat(20000) } } });
    expect(text(big)).toMatch(/at most 16384/);
    const short = await client.callTool({ name: 'build_scene', arguments: { id, template: 'omnichannel-booking', start: 0.5, end: 5.5 } });
    expect(text(short)).toMatch(/works from 8 to 14 s/);
    const tpl = await client.callTool({ name: 'build_scene', arguments: { id, template: 'voice-agnet', start: 0.5, end: 5.5 } });
    expect(text(tpl)).toMatch(/did you mean "voice-agent"/);
  });

  it('no route serves the template library, the runtime or the vault', async () => {
    const auth = { authorization: `Bearer ${fx.cfg.token}` };
    const urls = [
      '/scenes/kit/runtime.js', '/scenes/templates/node-graph/scene.js', '/api/scenes/kit/runtime.js', '/api/scenes/templates/node-graph',
      '/api/scenes/templates/node-graph/scene.js', `/media/${id}/../../scenes/kit/runtime.js`, `/media/${id}/%2e%2e/%2e%2e/scenes/kit/runtime.js`,
      '/api/scene-builds/../../scenes/kit/runtime.js', '/vault/events.jsonl', '/api/vault',
    ];
    const markers = await sourceMarkers();
    for (const url of urls) {
      const res = await app.inject({ url, headers: auth });
      for (const m of markers) expect(res.body, url).not.toContain(m);
      expect(res.statusCode, url).not.toBe(200);
    }
    // the listing route answers descriptions only
    const list = await app.inject({ url: '/api/scenes/templates', headers: auth });
    expect(list.statusCode).toBe(200);
    for (const m of markers) expect(list.body).not.toContain(m);
    // REST still needs the bearer for everything but a build's download
    expect((await app.inject({ url: '/api/scenes/templates' })).statusCode).toBe(401);
  });

  it.skipIf(!hasFfmpeg)('the idea vault records requests and builds without media, transcripts or personal data', async () => {
    const v = await studio.scenes.vault.read();
    const build = v.find((e) => e.tool === 'build_scene' && e.ok && e.request)!;
    expect(build).toBeTruthy();
    // pseudonyms only: never the actor key, the tenant or the project id
    expect(build.actor).toBe(await studio.scenes.vault.pseudonym('actor', 'mcp:test'));
    expect(build.tenant).toBe(await studio.scenes.vault.pseudonym('tenant', 'owner'));
    expect(build.project).toBe(await studio.scenes.vault.pseudonym('project', id));
    expect(build.request).toBe('calls answered, call me on [phone]');
    expect(build.watermark).toMatch(/^rs-/);
    expect(build.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(build.brief).toMatchObject({ frames: 150, fps: 30, word_count: expect.any(Number) });
    expect(JSON.stringify(build.brief)).not.toContain('answer');
    const src = gunzipSync(await fs.readFile(path.join(fx.cfg.stateDir, 'vault', build.source!))).toString();
    expect(src).toContain(build.watermark!);
    expect(src).not.toContain('data:font/ttf;base64');
    expect(src).not.toContain('ana@example.com');
    expect(v.some((e) => e.tool === 'scene_brief' && e.brief && !('words' in (e.brief as object)))).toBe(true);
    const failed = v.find((e) => e.tool === 'build_scene' && !e.ok);
    expect(failed?.error).toBeTruthy();
    // separate from the project: deleting the project leaves it
    expect(path.relative(fx.dir, path.join(fx.cfg.stateDir, 'vault')).startsWith('..')).toBe(true);
  });

  it.skipIf(!hasFfmpeg || !PY)('texts in any script get fallback faces (inline subsets) after the kit fonts; Latin texts none', async () => {
    const st = new Studio({ ...fx.cfg, python: PY! });
    try {
      const say = 'Привет! مرحبا بكم こんにちは नमस्ते';
      const r = await st.scenes.build(OWNER_ACTOR, { id, template: 'voice-agent', start: 0.5, end: 5.5, params: { say } });
      const html = await fs.readFile(path.join(fx.dir, r.file), 'utf8');
      expect(html).toMatch(/--font-ui:'KitSans','RSF Noto Sans[^;]*,sans-serif;/);
      expect(html).toMatch(/--font-caption:'KitSans','RSF /);
      expect(html).toMatch(/--font-display:'KitDisplay','RSF [^;]*,serif/);
      for (const fam of ['Noto Sans Arabic', 'Noto Sans JP', 'Noto Sans Devanagari']) expect(html).toContain(`@font-face{font-family:'RSF ${fam}';src:url(data:font/woff2;base64,`);
      // the vault keeps the build without the subsets (they carry the characters of the texts)
      const v = (await st.scenes.vault.read()).find((e) => e.watermark === r.watermark)!;
      const src = gunzipSync(await fs.readFile(path.join(fx.cfg.stateDir, 'vault', v.source!))).toString();
      expect(src).not.toContain('font/woff2');
      // the same texts again: cached, no engine
      const run = st.fonts.run.bind(st.fonts);
      let runs = 0;
      st.fonts.run = (a: string[]) => (runs++, run(a));
      await st.scenes.build(OWNER_ACTOR, { id, template: 'voice-agent', start: 0.5, end: 5.5, params: { say } });
      expect(runs).toBe(0);
      const latin = await st.scenes.build(OWNER_ACTOR, { id, template: 'voice-agent', start: 0.5, end: 5.5, params: { say: 'Hola, ¿cómo estás? Ça va' } });
      const lh = await fs.readFile(path.join(fx.dir, latin.file), 'utf8');
      expect(lh).not.toContain('RSF ');
      expect(lh).toContain("--font-ui:'KitSans',sans-serif;");
      expect(runs).toBe(0);
    } finally {
      await st.close();
    }
  }, 120_000);

  it('rate limits per token and tool, refusals recorded', async () => {
    const t = { now: 0 };
    const rl = new RateLimiter({ build_scene: 2 }, 3_600_000, () => t.now);
    rl.hit('a', 'build_scene');
    rl.hit('a', 'build_scene');
    expect(() => rl.hit('a', 'build_scene')).toThrow(/at most 2 calls per hour.*3600 s/);
    rl.hit('b', 'build_scene'); // another token has its own budget
    t.now = 3_600_001;
    rl.hit('a', 'build_scene'); // the window slid
    // through the service: a token over its limit gets 429 and a vault line
    const s2 = new Studio({ ...fx.cfg, sceneLimits: { list_scene_templates: 1 } });
    const actor = mcpActorFor(fx.cfg, { token: 'some-token-0123456789' });
    expect(actor.key).toMatch(/^mcp:[0-9a-f]{16}$/);
    expect(actor.key).not.toContain('some-token');
    await s2.scenes.listTemplates(actor);
    await expect(s2.scenes.listTemplates(actor)).rejects.toMatchObject({ statusCode: 429 });
    await s2.scenes.listTemplates(mcpActorFor(fx.cfg, { token: 'other-token-0123456789' }));
    await s2.scenes.listTemplates(OWNER_ACTOR);
    const who = await s2.scenes.vault.pseudonym('actor', actor.key!);
    expect((await s2.scenes.vault.read()).some((e) => e.error === 'rate limited' && e.actor === who)).toBe(true);
    await s2.close();
  });

  it('helpers: engine caption chunks, palette, redaction', () => {
    const w = (x: string, s: number) => ({ w: x, s, e: s + 0.2 });
    const ch = captionChunks([w('a', 0), w('b,', 0.3), w('c', 0.6), w('d', 0.9), w('e', 1.2), w('f', 2.5)], 3);
    expect(ch.map((c) => c.words.map((x) => x.w).join(' '))).toEqual(['a b,', 'c d e', 'f']);
    expect(ch[0]!.e).toBeCloseTo(0.6 - 0.06, 5);
    const px = new Uint8Array(300 * 3);
    for (let i = 0; i < 300; i++) px.set(i < 200 ? [232, 116, 59] : [13, 59, 70], i * 3);
    const dom = dominantColours(px);
    expect(dom[0]!.share).toBeCloseTo(0.667, 2);
    const p = suggestPalette(dom);
    expect(p.accent).toMatch(/^#[0-9a-f]{6}$/);
    expect(redact('mail ana@x.co or +57 310 482 1234, 300 frames at 1080x1920')).toBe('mail [email] or [phone], 300 frames at 1080x1920');
  });

  it.skipIf(!canRender || !hasFfmpeg)('the client renderer turns a built scene into a checked H.264 clip', async () => {
    const meta = JSON.parse(text(await client.callTool({ name: 'build_scene', arguments: { id, template: 'voice-agent', start: 0, end: 4.5 } })));
    const work = mkdtempSync(path.join(os.tmpdir(), 'scene-cli-'));
    try {
      const html = path.join(work, 'scene.html');
      await fs.copyFile(path.join(fx.dir, meta.file), html);
      const out = path.join(work, 'out.mp4');
      const r = spawnSync('nice', ['-n', '10', process.execPath, CLI, html, out, '--workers', '2', '--gpu', 'swiftshader'], { encoding: 'utf8', timeout: 240_000 });
      expect(r.status, r.stderr + r.stdout).toBe(0);
      expect(r.stdout).toMatch(/checked: H.264 High 4.0, yuv420p, BT.709, 135 frames/);
      const st = spawnSync('nice', [process.execPath, CLI, html, '--fotos', '1,3', '--carpeta', path.join(work, 'st'), '--gpu', 'swiftshader'], { encoding: 'utf8', timeout: 120_000 });
      expect(st.status, st.stderr).toBe(0);
      expect(existsSync(path.join(work, 'st', 'hoja.jpg'))).toBe(true);
    } finally {
      await fs.rm(work, { recursive: true, force: true });
    }
  }, 300_000);

  it.skipIf(!canRender || !hasFfmpeg)('the client renderer refuses a scene that reaches outside its folder', async () => {
    const work = mkdtempSync(path.join(os.tmpdir(), 'scene-cli-'));
    try {
      await fs.copyFile(path.join(REPO, 'scenes', 'kit', 'gsap.min.js'), path.join(work, 'gsap.min.js'));
      await fs.mkdir(path.join(work, 'other'));
      await fs.writeFile(
        path.join(work, 'other', 'scene.html'),
        `<!doctype html><html><body style="margin:0;background:#123"><div id="r" data-composition-id="x" data-width="64" data-height="64" data-duration="0.5"></div>
<img src="https://example.com/a.png"><img src="file:///etc/hostname"><img src="../gsap.min.js">
<script>fetch('http://127.0.0.1:5178/api/projects').catch(()=>{});</script>
<script src="../gsap.min.js"></script><script>window.__timelines.x = { pause(){}, seek(){}, duration(){ return 0.5; } };</script></body></html>`,
      );
      const r = spawnSync(process.execPath, [CLI, path.join(work, 'other', 'scene.html'), path.join(work, 'o.mp4'), '--workers', '1', '--gpu', 'swiftshader'], { encoding: 'utf8', timeout: 120_000 });
      expect(r.status).toBe(4);
      expect(r.stderr).toMatch(/refused: .*example\.com/);
      expect(r.stderr).toMatch(/127\.0\.0\.1:5178/);
      expect(existsSync(path.join(work, 'o.mp4'))).toBe(false);
      // a refused render still removes its Chrome profiles and chunks
      expect(readdirSync(os.tmpdir()).filter((f) => /^scene-(render|chunks)-/.test(f))).toEqual([]);
    } finally {
      await fs.rm(work, { recursive: true, force: true });
    }
  }, 180_000);
});

// Media clips over MCP and REST: import a file, place it with a layout, sync two recordings by sound, switch the main
// picture - and the boundary: only this project's files, imports only from the server's media folders (never another
// project), downloads only from public addresses (SSRF), no tool that touches the app. Engine steps (probe, sync) run
// when a Python with the engine is available (REEL_PYTHON or the repo's .venv); the rest always runs.
import { spawnSync } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { TOOL_NAMES } from '../src/mcp/server.js';
import { MEDIA_TOOL_NAMES } from '../src/mcp/media.js';
import { fileSig, foreignMedia, quickProbe } from '../src/services/media.js';
import { checkUrl, isBlockedAddress as blockedAddress } from '../src/services/netguard.js';
import { Studio } from '../src/services/studio.js';
import { CATALOG, session, type Call } from './ai-helpers.js';
import { hasFfmpeg, makeFixture, makeVideo } from './helpers.js';

const REPO = path.resolve(import.meta.dirname, '..', '..');
const PY = [process.env.REEL_PYTHON, path.join(REPO, '.venv', 'Scripts', 'python.exe'), path.join(REPO, '.venv', 'bin', 'python')].find(
  (p) => p && existsSync(p) && spawnSync(p, ['-c', 'import av, numpy, cv2'], { windowsHide: true }).status === 0,
);
const engine = !!PY && hasFfmpeg;

function ff(args: string[]) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { windowsHide: true });
  if (r.status !== 0) throw new Error(String(r.stderr));
}

/** two recordings of the same moment: the screen started 0.6 s before the face cam (screen time = face time + 0.6) */
function pair(dir: string) {
  const noise = 'anoisesrc=d=14:c=pink:r=16000:a=0.5:seed=7,volume=\'if(lt(mod(t,0.9),0.35),1,0.05)\':eval=frame';
  ff(['-f', 'lavfi', '-i', noise, '-f', 'lavfi', '-i', 'color=c=0x445566:s=96x160:d=12:r=30', '-map', '1:v', '-map', '0:a', '-t', '12', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', path.join(dir, 'face.mp4')]);
  ff(['-f', 'lavfi', '-i', `${noise},adelay=600:all=1,lowpass=f=3000`, '-f', 'lavfi', '-i', 'testsrc2=s=160x90:d=12:r=30', '-map', '1:v', '-map', '0:a', '-t', '12', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', path.join(dir, 'screen.mp4')]);
}

describe('media clip rules', () => {
  it('the prepared media stamp is the engine one', () => {
    expect(fileSig({ size: 10, mtimeMs: 1999.9 })).toBe('10:1');
  });

  it('a clip may only show a file of its own project (paths the plan already had are left alone)', () => {
    const dir = path.resolve('/p/clip.studio');
    const clip = (src: string) => ({ fx: 'media', src });
    expect(foreignMedia({ effects: [clip(path.join(dir, 'assets', 'a.mp4'))] }, null, dir)).toEqual([]);
    expect(foreignMedia({ effects: [clip(path.resolve('/p/other.studio/assets/b.mp4'))] }, null, dir)).toHaveLength(1);
    expect(foreignMedia({ effects: [clip(path.resolve('/etc/passwd'))] }, null, dir)).toHaveLength(1);
    const old = path.resolve('/moved/a.mp4');
    expect(foreignMedia({ effects: [clip(old)] }, { effects: [clip(old)] }, dir)).toEqual([]);
    expect(foreignMedia({ effects: [{ fx: 'text', src: '/etc/passwd' }] }, null, dir)).toEqual([]);
  });

  it.skipIf(!hasFfmpeg)('a file is placeable at once: the quick probe (ffprobe) gives the engine probe facts', async () => {
    const fx = await makeFixture();
    const f = path.join(fx.root, 'q.mp4');
    makeVideo(f);
    expect(await quickProbe(f)).toMatchObject({ kind: 'video', w: 64, h: 64, has_audio: true, web: true });
    expect(await quickProbe(path.join(fx.root, 'nothing.mp4'))).toBeNull();
    await fx.cleanup();
  });

  it('downloads only reach public addresses (SSRF)', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.10', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '224.0.0.1']) {
      expect(blockedAddress(ip), ip).toBe(true);
    }
    for (const ip of ['8.8.8.8', '151.101.1.69', '2606:4700::6810:85e5']) expect(blockedAddress(ip), ip).toBe(false);
    for (const u of ['file:///etc/passwd', 'ftp://x.org/a.png', 'http://127.0.0.1/a.png', 'http://[::1]/a.png', 'http://169.254.169.254/latest/meta-data', 'http://localhost/a.png',
      'gopher://x']) {
      expect(() => checkUrl(u), u).toThrow();
    }
    expect(checkUrl('https://example.com/a.png').hostname).toBe('example.com');
  });
});

describe('media tools over MCP', () => {
  let s: Awaited<ReturnType<typeof session>>;
  let call: Call;
  let id: string;
  let assets: string;
  beforeAll(async () => {
    s = await session();
    call = s.call;
    id = s.id;
    if (PY) s.studio.cfg.python = PY;
    assets = path.join(s.fx.dir, 'assets');
    await fs.mkdir(assets, { recursive: true });
    if (hasFfmpeg) pair(assets);
    // the main video of the project is the face cam (its source), the screen recording is an asset
    if (hasFfmpeg) await fs.copyFile(path.join(assets, 'face.mp4'), s.fx.video);
  }, 60_000);
  afterAll(() => s.close());

  it('lists the media tools; none of them reaches the app, its settings or the interface', async () => {
    const { tools } = await s.client.listTools();
    const names = tools.map((t) => t.name);
    for (const n of MEDIA_TOOL_NAMES) expect(names).toContain(n);
    expect(TOOL_NAMES).toEqual(expect.arrayContaining(MEDIA_TOOL_NAMES));
    for (const n of names) expect(n, n).not.toMatch(/config|setting_|server|shell|exec|file_write|write_file|delete_file|ui_|theme|plugin|code/);
  });

  it('place_media refuses files outside the project; edit_clips and set_plan too', async () => {
    const outside = path.join(s.fx.root, 'elsewhere.mp4');
    await fs.writeFile(outside, 'x');
    const r = await call('place_media', { id, asset: outside, layout: 'full' });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/not a file of this project|import it first/);
    const e = await call('edit_clips', { id, ops: [{ op: 'add', fx: 'media', start: 0, end: 2, params: { src: outside } }] });
    expect(e.isError).toBe(true);
    expect(e.text).toContain('not a file of this project');
    const plan = (await call('get_plan', { id })).data;
    const bad = await call('set_plan', { id, plan: { ...plan, effects: [...plan.effects, { fx: 'media', track: 'video-2', start: 0, end: 2, src: outside }] } });
    expect(bad.isError).toBe(true);
    expect(bad.text).toMatch(/outside this project|only use files of this project/);
  });

  it('import_asset reads only the media folders, never another project or the machine', async () => {
    const other = path.join(s.fx.root, 'other.studio', 'assets');
    await fs.mkdir(other, { recursive: true });
    await fs.writeFile(path.join(other, 'secret.png'), 'x');
    const r1 = await call('import_asset', { id, path: path.join(other, 'secret.png') });
    expect(r1.isError).toBe(true);
    const src2 = path.join(s.fx.root, 'other.mp4');
    await fs.writeFile(src2, 'x');
    await fs.mkdir(path.join(s.fx.root, 'other.studio'), { recursive: true });
    expect((await call('import_asset', { id, path: src2 })).isError).toBe(true); // another project's source video
    const sys = process.platform === 'win32' ? 'C:/Windows/win.ini' : '/etc/hosts';
    const r3 = await call('import_asset', { id, path: sys });
    expect(r3.isError).toBe(true);
    expect(r3.text).toContain("media folders");
    for (const url of ['http://127.0.0.1:5178/api/health', 'http://169.254.169.254/latest/meta-data/x.png', 'file:///etc/passwd']) {
      expect((await call('import_asset', { id, url, name: 'x.png' })).isError, url).toBe(true);
    }
    // a file of the media folders that belongs to no project is copied into this project's assets
    const free = path.join(s.fx.root, 'logo.png');
    await fs.writeFile(free, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
    const ok = await call('import_asset', { id, path: free });
    expect(ok.isError).toBeFalsy();
    expect(ok.data.path).toContain('/clip.studio/assets/logo.png');
    expect(existsSync(free)).toBe(true); // the original is untouched
  });

  it.skipIf(!engine)('import, place with a layout, sync by sound, switch the source - each one undo step', async () => {
    const list = (await call('list_assets', { id })).data as { name: string; media: { state: string } | null }[];
    expect(list.map((a) => a.name)).toEqual(expect.arrayContaining(['face.mp4', 'screen.mp4']));
    const screen = path.join(assets, 'screen.mp4').replace(/\\/g, '/');
    const before = (await fs.stat(path.join(assets, 'screen.mp4'))).mtimeMs;
    const placed = await call('place_media', { id, asset: 'screen.mp4', start: 1, end: 6, layout: 'pip-br' });
    expect(placed.isError, placed.text).toBeFalsy();
    const c = placed.data.clips[0];
    expect(c).toMatchObject({ fx: 'media', track: 'video-2', start: 1, end: 6, layout: 'pip-br', radius: 0.12 });
    // no server path in a response (phase 7): the file is named by its root
    expect(c.src).toMatch(/^media:\/.*clip\.studio\/assets\/screen\.mp4$/);
    expect(c.src).not.toContain(path.dirname(screen));
    expect(placed.data.media).toMatchObject({ kind: 'video', w: 160, h: 90, has_audio: true, web: true });

    // the two ranges: show 1.0-3.5 s of the file at 2 s on the timeline (speed 1: 2.5 s long)
    const rg = await call('set_media_range', { id, clipId: c.id, start: 2, in: 1, out: 3.5 });
    expect(rg.isError, rg.text).toBeFalsy();
    expect(rg.data.timeline).toEqual({ start: 2, end: 4.5 });
    expect(rg.data.file).toMatchObject({ in: 1, out: 3.5 });
    const past = await call('set_media_range', { id, clipId: c.id, out: 99 });
    expect(past.isError).toBe(true);
    expect(past.text).toContain('past the end of screen.mp4');
    const rev = await call('set_media_range', { id, clipId: c.id, in: 3, out: 2 });
    expect(rev.text).toContain('must be after in');
    await call('undo', { id });

    const sy = await call('sync_media', { id, clipId: c.id });
    expect(sy.isError, sy.text).toBeFalsy();
    expect(Math.abs(sy.data.offset - 0.6)).toBeLessThan(0.01);
    expect(sy.data.applied).toBe(true);
    expect(sy.data.clip).toMatchObject({ sync: '1' });
    expect(Math.abs(Number(sy.data.clip.offset) - 0.6)).toBeLessThan(0.01);

    const sw = await call('switch_source', { id, start: 7, end: 9, to: 'screen.mp4' });
    expect(sw.isError, sw.text).toBeFalsy();
    const full = sw.data.clips.find((x: { layout?: string }) => x.layout === 'full');
    expect(full).toMatchObject({ start: 7, end: 9, sync: '1', mute: '1' });
    const back = await call('switch_source', { id, start: 7.5, end: 8.5, to: 'main' });
    expect(back.isError, back.text).toBeFalsy();
    const plan = (await call('get_plan', { id })).data;
    const fulls = plan.effects.filter((x: { layout?: string }) => x.layout === 'full').map((x: { start: number; end: number }) => [x.start, x.end]);
    expect(fulls).toEqual([[7, 7.5], [8.5, 9]]);
    await call('undo', { id });
    const after = (await call('get_plan', { id })).data.effects.filter((x: { layout?: string }) => x.layout === 'full');
    expect(after.map((x: { start: number; end: number }) => [x.start, x.end])).toEqual([[7, 9]]);
    // nothing rewrote the file: sync, trim and speed are clip params
    expect((await fs.stat(path.join(assets, 'screen.mp4'))).mtimeMs).toBe(before);
  }, 120_000);
});

describe('media over REST', () => {
  let studio: Studio;
  let close: () => Promise<void>;
  let fx: Awaited<ReturnType<typeof makeFixture>>;
  let app: Awaited<ReturnType<typeof buildApp>>['app'];
  let id: string;
  beforeAll(async () => {
    fx = await makeFixture({ plan: { effects: [] } });
    if (PY) fx.cfg.python = PY;
    studio = new Studio(fx.cfg);
    studio.catalog.use(CATALOG);
    await studio.projects.scan();
    const built = await buildApp(studio);
    app = built.app;
    close = built.close;
    id = (await studio.listProjects())[0]!.id;
  });
  afterAll(async () => {
    await close();
    await fx.cleanup();
  });

  it('an asset upload knows its path at once (two of the same name get two paths)', async () => {
    const a = (await app.inject({ method: 'POST', url: '/api/uploads', payload: { name: 'b.mp4', size: 4, purpose: 'asset', project: id } })).json();
    const b = (await app.inject({ method: 'POST', url: '/api/uploads', payload: { name: 'b.mp4', size: 4, purpose: 'asset', project: id } })).json();
    expect(a.dest).toMatch(/clip\.studio\/assets\/b\.mp4$/);
    expect(b.dest).toMatch(/clip\.studio\/assets\/b-2\.mp4$/);
    const done = (await app.inject({ method: 'PATCH', url: `/api/uploads/${b.id}`, headers: { 'content-range': 'bytes 0-3/4', 'content-type': 'application/octet-stream' }, payload: Buffer.from('abcd') })).json();
    expect(done.result.path).toBe(b.dest);
    await app.inject({ method: 'DELETE', url: `/api/uploads/${a.id}` });
  });

  it('the media routes are in the OpenAPI spec and keep the same boundary', async () => {
    const spec = (await app.inject({ method: 'GET', url: '/api/openapi.json' })).json();
    for (const op of ['importAsset', 'placeMedia', 'setMediaRange', 'syncMedia', 'switchSource']) expect(JSON.stringify(spec.paths)).toContain(op);
    const r = await app.inject({ method: 'POST', url: `/api/projects/${id}/assets/import`, payload: { url: 'http://localhost:5178/x.png' } });
    expect([400, 403]).toContain(r.statusCode); // refused before any request is made
    const p = await app.inject({ method: 'POST', url: `/api/projects/${id}/media`, payload: { asset: 'nothing.mp4' } });
    expect(p.statusCode).toBe(404);
  });
});

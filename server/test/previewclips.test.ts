import { mkdtempSync, promises as fs, realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { LITE_MIN_BYTES, liteName, planVideos, setLiteBuilder } from '../src/http/preview.js';
import { Studio } from '../src/services/studio.js';
import { makeFixture, serverPath, type Fixture } from './helpers.js';

const until = async (fn: () => Promise<boolean>, ms = 5000) => {
  const end = Date.now() + ms;
  while (!(await fn())) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
};

describe('preview files and light copies of the videos a plan plays', () => {
  let fx: Fixture;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let id: string;
  // a B-roll outside the media roots, with spaces and parentheses in its name (laura_02's BidFlow file)
  // the real path (Windows' temp folder is named with its short 8.3 form; the server answers with the long one)
  const outside = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), 'reel-broll-')));
  const big = path.join(outside, 'BidFlow engine - en (vertical).mp4');
  const small = path.join(outside, 'tiny clip.mp4');
  const builds: string[] = [];
  let release: (() => void) | null = null;

  beforeAll(async () => {
    await fs.writeFile(big, Buffer.alloc(LITE_MIN_BYTES + 1024, 7));
    await fs.writeFile(small, Buffer.alloc(4096, 1));
    fx = await makeFixture({
      plan: {
        effects: [
          { id: 'b1', fx: 'cutaway', start: 10.7, end: 13.1, speed: 1.6, images: `${big}@9.0` },
          { id: 'b2', fx: 'cutaway', start: 14.5, end: 17.8, images: `${big}@24.0` },
          { id: 'b3', fx: 'cutaway', start: 20, end: 21, images: `${small}@1` },
        ],
      },
    });
    // the engine is replaced: a build "encodes" by copying the first bytes, and waits until the test lets it finish
    setLiteBuilder(async (_s, src, out) => {
      builds.push(src);
      await new Promise<void>((r) => (release = r));
      await fs.writeFile(out, (await fs.readFile(src)).subarray(0, 2048));
      return { ok: true, error: null };
    });
    const studio = new Studio(fx.cfg);
    id = (await studio.projects.scan())[0]!.id;
    ({ app, close } = await buildApp(studio));
  });
  afterAll(async () => {
    setLiteBuilder(null);
    await close();
    await fx.cleanup();
    await fs.rm(outside, { recursive: true, force: true });
  });

  const fileUrl = (p: string) => `/api/projects/${id}/preview/file?path=${encodeURIComponent(p)}`;

  it('serves a referenced file with ranges, strong ETags and HEAD', async () => {
    const head = await app.inject({ method: 'HEAD', url: fileUrl(big) });
    expect(head.statusCode).toBe(200);
    expect(head.headers['content-type']).toBe('video/mp4');
    expect(head.headers['accept-ranges']).toBe('bytes');
    expect(String(head.headers['content-length'])).toBe(String(LITE_MIN_BYTES + 1024));
    expect(head.body).toBe('');
    const etag = String(head.headers.etag);
    expect(etag).toMatch(/^"[0-9a-f]+-[0-9a-f]+"$/);
    const part = await app.inject({ method: 'GET', url: fileUrl(big), headers: { range: 'bytes=0-1023', 'if-range': etag } });
    expect(part.statusCode).toBe(206);
    expect(part.headers['content-range']).toBe(`bytes 0-1023/${LITE_MIN_BYTES + 1024}`);
    expect(part.rawPayload.length).toBe(1024);
    // the old weak form still revalidates
    const again = await app.inject({ method: 'GET', url: fileUrl(small), headers: { 'if-none-match': `W/${(await app.inject({ method: 'HEAD', url: fileUrl(small) })).headers.etag}` } });
    expect(again.statusCode).toBe(304);
    // a file the plan does not reference is refused, HEAD too
    expect((await app.inject({ method: 'HEAD', url: fileUrl(path.join(outside, 'other.mp4')) })).statusCode).toBe(403);
  });

  it('lists the plan videos once and makes one light copy per big file, in the background', async () => {
    expect(planVideos({ effects: [{ images: `${big}@9.0|${big}@24|${small}@1|${path.join(outside, 'a.png')}` }] })).toEqual([big, small]);
    const r1 = await app.inject({ method: 'GET', url: `/api/projects/${id}/preview/clips` });
    expect(r1.statusCode).toBe(200);
    const c1 = r1.json().clips as { path: string; state: string; url: string | null }[];
    const b = c1.find((c) => path.resolve(serverPath(fx.cfg, c.path)) === path.resolve(big))!;
    expect(['queued', 'building']).toContain(b.state);
    expect(b.url).toBeNull();
    // small files play as they are
    expect(c1.find((c) => path.resolve(serverPath(fx.cfg, c.path)) === path.resolve(small))!.state).toBe('original');
    // asked again while it builds: still one build
    await until(async () => builds.length === 1);
    const r2 = await app.inject({ method: 'GET', url: `/api/projects/${id}/preview/clips?path=${encodeURIComponent(big)}` });
    expect(r2.json().clips.find((c: { path: string }) => path.resolve(serverPath(fx.cfg, c.path)) === path.resolve(big)).state).toBe('building');
    expect(builds).toEqual([big]);
    release!();
    await until(async () => (await app.inject({ method: 'GET', url: `/api/projects/${id}/preview/clips` })).json().clips.find((c: { path: string }) => path.resolve(serverPath(fx.cfg, c.path)) === path.resolve(big)).state === 'ready');
    const ready = (await app.inject({ method: 'GET', url: `/api/projects/${id}/preview/clips` })).json().clips.find((c: { path: string }) => path.resolve(serverPath(fx.cfg, c.path)) === path.resolve(big));
    const st = await fs.stat(big);
    expect(ready.url).toBe(`/api/projects/${id}/preview/clip/${liteName(big, st.size, st.mtimeMs)}`);
    expect(builds).toEqual([big]);

    // the copy: immutable, ranges, HEAD
    const head = await app.inject({ method: 'HEAD', url: ready.url });
    expect(head.statusCode).toBe(200);
    expect(head.headers['cache-control']).toContain('immutable');
    expect(head.headers['x-reel-preview']).toBe('lite');
    const part = await app.inject({ method: 'GET', url: ready.url, headers: { range: 'bytes=0-99' } });
    expect(part.statusCode).toBe(206);
    expect(part.rawPayload.length).toBe(100);
    expect(part.headers['content-range']).toBe('bytes 0-99/2048');
    // only names of copies, nothing else of the project
    expect((await app.inject({ method: 'GET', url: `/api/projects/${id}/preview/clip/..%2Fplan.json` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/api/projects/${id}/preview/clip/plan.json` })).statusCode).toBe(404);
  });

  it('an edited file gets a new copy under a new name', async () => {
    const st0 = await fs.stat(big);
    await fs.appendFile(big, Buffer.alloc(16, 3));
    await fs.utimes(big, new Date(), new Date(st0.mtimeMs + 5000));
    const st1 = await fs.stat(big);
    expect(liteName(big, st1.size, st1.mtimeMs)).not.toBe(liteName(big, st0.size, st0.mtimeMs));
    const r = (await app.inject({ method: 'GET', url: `/api/projects/${id}/preview/clips` })).json().clips.find((c: { path: string }) => path.resolve(serverPath(fx.cfg, c.path)) === path.resolve(big));
    expect(r.state).not.toBe('ready');
    await until(async () => builds.length === 2);
    release!();
    await until(async () => (await app.inject({ method: 'GET', url: `/api/projects/${id}/preview/clips` })).json().clips.find((c: { path: string }) => path.resolve(serverPath(fx.cfg, c.path)) === path.resolve(big)).state === 'ready');
  });

  it('never lists files the project may not read', async () => {
    const r = await app.inject({ method: 'GET', url: `/api/projects/${id}/preview/clips?path=${encodeURIComponent(path.join(os.tmpdir(), 'elsewhere.mp4'))}` });
    expect(r.json().clips.map((c: { path: string }) => c.path)).not.toContain(path.join(os.tmpdir(), 'elsewhere.mp4'));
  });
});

// HTTP caching of what the editor loads every time a project opens: versioned media URLs are immutable, the matte
// atlases are immutable under the meta's matte version (and change version with the tracking), JSON answers carry
// ETags (304 when unchanged). Nothing stale: a changed file / tracking never matches an old URL.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { etagMatches, jsonEtag } from '../src/http/etag.js';
import { IMMUTABLE, fileVersion } from '../src/http/media.js';
import { matteVersion } from '../src/http/preview.js';
import { Studio } from '../src/services/studio.js';
import { makeFixture, type Fixture } from './helpers.js';

const ago = (s: number) => new Date(Date.now() - s * 1000);

describe('caching of what the editor loads', () => {
  let fx: Fixture;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let id: string;
  let work: string;
  let track: string;
  let stamp: string;

  beforeAll(async () => {
    fx = await makeFixture();
    const cut = path.join(fx.dir, 'cut.mp4');
    work = path.join(fx.dir, 'cut.studio');
    track = path.join(work, 'track_rvm');
    const matte = path.join(work, 'preview', 'matte');
    await fs.mkdir(track, { recursive: true });
    await fs.mkdir(matte, { recursive: true });
    // the tracked chunk, then its atlases (made after it), all settled a while ago
    await fs.writeFile(path.join(track, 'c0000000.npz'), 'npz');
    await fs.utimes(path.join(track, 'c0000000.npz'), ago(120), ago(120));
    await fs.utimes(track, ago(120), ago(120));
    const px = Buffer.concat([Buffer.from('RSM1'), Buffer.from(new Uint32Array([4, 2]).buffer), Buffer.alloc(8, 200)]);
    await fs.writeFile(path.join(matte, 'c0000000_w288.r8.gz'), gzipSync(px));
    await fs.writeFile(path.join(matte, 'c0000000_w288.png'), 'png');
    for (const f of ['c0000000_w288.r8.gz', 'c0000000_w288.png']) await fs.utimes(path.join(matte, f), ago(60), ago(60));
    await fs.utimes(cut, ago(300), ago(300));
    // the meta as the engine leaves it, with the stamp of what it was made from (no engine run in the test)
    const st = await fs.stat(cut);
    stamp = `${st.size}:${Math.floor(st.mtimeMs)}:${Math.floor((await fs.stat(track)).mtimeMs)}`;
    const meta = path.join(work, 'preview', 'meta_creator.json');
    await fs.writeFile(meta, JSON.stringify({ W: 540, H: 960, fps: 30, n: 1, src: [540, 960], face: [0.5, 0.4, 0.2], has_face: [1], cuts: [], matte: { chunk: 90, chunks: [0], shape: [2, 4], cols: 10 }, grade: null }));
    await fs.writeFile(`${meta}.stamp`, stamp);
    const studio = new Studio(fx.cfg);
    id = (await studio.projects.scan())[0]!.id;
    ({ app, close } = await buildApp(studio));
  });
  afterAll(async () => {
    await close();
    await fx.cleanup();
  });

  it('a media URL naming the file version is immutable; another version, or a file just written, is revalidated', async () => {
    const st = await fs.stat(path.join(fx.dir, 'cut.mp4'));
    const ok = await app.inject({ url: `/media/${id}/cut.mp4?v=${fileVersion(st)}`, headers: { range: 'bytes=0-9' } });
    expect(ok.statusCode).toBe(206);
    expect(ok.headers['cache-control']).toBe(IMMUTABLE);
    const old = await app.inject({ url: `/media/${id}/cut.mp4?v=${Number(fileVersion(st)) - 5000}` });
    expect(old.headers['cache-control']).toBe('no-cache');
    expect((await app.inject({ url: `/media/${id}/cut.mp4` })).headers['cache-control']).toBe('no-cache');
    // the project hands out exactly that URL
    const p = (await app.inject({ url: `/api/projects/${id}` })).json() as { media: { cut: string } };
    expect(p.media.cut).toBe(`/media/${id}/cut.mp4?v=${fileVersion(st)}`);
    // a file still being written (mtime now) is not declared immutable yet
    await fs.writeFile(path.join(fx.dir, 'fresh.mp4'), 'x');
    const fresh = await fs.stat(path.join(fx.dir, 'fresh.mp4'));
    expect((await app.inject({ url: `/media/${id}/fresh.mp4?v=${fileVersion(fresh)}` })).headers['cache-control']).toBe('no-cache');
  });

  it('the meta names the matte version; atlases under it are immutable with an ETag, 304 when asked again', async () => {
    const meta = await app.inject({ url: `/api/projects/${id}/preview/meta?look=creator` });
    expect(meta.statusCode).toBe(200);
    const v = String(meta.headers['x-reel-matte']);
    expect(v).toBe(matteVersion(stamp));
    const url = `/api/projects/${id}/preview/matte/0?w=288&fmt=r8&v=${v}`;
    const a = await app.inject({ url });
    expect(a.statusCode).toBe(200);
    expect(a.headers['content-type']).toBe('application/gzip');
    expect(a.headers['cache-control']).toBe(IMMUTABLE);
    const tag = String(a.headers.etag);
    expect(tag).toMatch(/^"[0-9a-f]+-[0-9a-f]+"$/);
    const again = await app.inject({ url, headers: { 'if-none-match': tag } });
    expect(again.statusCode).toBe(304);
    expect(again.rawPayload.length).toBe(0);
    // without a version, or with another one: revalidated
    expect((await app.inject({ url: `/api/projects/${id}/preview/matte/0?w=288&fmt=r8` })).headers['cache-control']).toBe('no-cache');
    expect((await app.inject({ url: `/api/projects/${id}/preview/matte/0?w=288&fmt=r8&v=0123456789abcdef` })).headers['cache-control']).toBe('no-cache');
  });

  it('new tracking changes the matte version: the old atlas URL is not immutable anymore', async () => {
    const before = matteVersion(stamp);
    // the tracker adds a chunk (a new file in the track folder)
    await fs.writeFile(path.join(track, 'c0000090.npz'), 'npz');
    const r = await app.inject({ url: `/api/projects/${id}/preview/matte/0?w=288&fmt=r8&v=${before}` });
    expect(r.statusCode).toBe(200);
    expect(r.headers['cache-control']).toBe('no-cache');
    expect(matteVersion(`${stamp}x`)).not.toBe(before);
  });

  it('JSON answers carry an ETag; the same document again is a 304 without a body', async () => {
    const a = await app.inject({ url: `/api/projects/${id}` });
    expect(a.statusCode).toBe(200);
    const tag = String(a.headers.etag);
    expect(tag).toBe(jsonEtag(a.body));
    expect(a.headers['cache-control']).toBe('no-cache');
    const b = await app.inject({ url: `/api/projects/${id}`, headers: { 'if-none-match': tag } });
    expect(b.statusCode).toBe(304);
    expect(b.body).toBe('');
    // an older tag: the whole document
    expect((await app.inject({ url: `/api/projects/${id}`, headers: { 'if-none-match': 'W/"old"' } })).statusCode).toBe(200);
  });

  it('If-None-Match matching: weak / strong, lists, *', () => {
    expect(etagMatches('W/"abc"', 'W/"abc"')).toBe(true);
    expect(etagMatches('"abc"', 'W/"abc"')).toBe(true);
    expect(etagMatches('"x", W/"abc"', 'W/"abc"')).toBe(true);
    expect(etagMatches('*', 'W/"abc"')).toBe(true);
    expect(etagMatches('W/"abd"', 'W/"abc"')).toBe(false);
    expect(etagMatches(undefined, 'W/"abc"')).toBe(false);
    expect(jsonEtag('{"a":1}')).toBe(jsonEtag('{"a":1}'));
    expect(jsonEtag('{"a":1}')).not.toBe(jsonEtag('{"a":2}'));
  });
});

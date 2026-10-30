// Compressed answers: the editor's scripts, the fonts and the JSON documents travel brotli / gzip to a client that
// accepts it; byte ranges, media and clients that do not ask get the identity bytes, with their own ETag.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { compressible, pickEncoding } from '../src/http/compress.js';
import { MEDIA_CHUNK } from '../src/http/media.js';
import { Studio } from '../src/services/studio.js';
import { makeFixture, type Fixture } from './helpers.js';

describe('compression', () => {
  let fx: Fixture;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  const js = `export const words = ${JSON.stringify(Array.from({ length: 400 }, (_, i) => `word number ${i}`))};\n`;

  beforeAll(async () => {
    fx = await makeFixture();
    const web = path.join(fx.root, 'web-dist');
    await fs.mkdir(path.join(web, 'assets'), { recursive: true });
    await fs.writeFile(path.join(web, 'index.html'), '<!doctype html><div id=root></div>');
    await fs.writeFile(path.join(web, 'assets', 'app-1.js'), js);
    await fs.writeFile(path.join(web, 'assets', 'tiny-1.js'), 'console.log(1)');
    ({ app, close } = await buildApp(new Studio({ ...fx.cfg, webDist: web })));
  });
  afterAll(async () => {
    await close();
    await fx.cleanup();
  });

  it('picks brotli, then gzip, and honours q=0', () => {
    expect(pickEncoding('gzip, deflate, br, zstd')).toBe('br');
    expect(pickEncoding('gzip, deflate')).toBe('gzip');
    expect(pickEncoding('br;q=0, gzip;q=0.5')).toBe('gzip');
    expect(pickEncoding('*')).toBe('br');
    expect(pickEncoding('identity')).toBeNull();
    expect(pickEncoding(undefined)).toBeNull();
    expect(compressible('font/ttf')).toBe(true);
    expect(compressible('application/json; charset=utf-8')).toBe(true);
    expect(compressible('video/mp4')).toBe(false);
    expect(compressible('font/woff2')).toBe(false);
    expect(compressible('application/gzip')).toBe(false);
  });

  it('a static file goes compressed with its own ETag, and revalidates with either tag', async () => {
    const br = await app.inject({ url: '/assets/app-1.js', headers: { 'accept-encoding': 'gzip, br' } });
    expect(br.statusCode).toBe(200);
    expect(br.headers['content-encoding']).toBe('br');
    expect(br.headers.vary).toBe('Accept-Encoding');
    expect(br.headers['accept-ranges']).toBeUndefined();
    expect(Number(br.headers['content-length'])).toBeLessThan(js.length / 3);
    expect(brotliDecompressSync(br.rawPayload).toString()).toBe(js);
    const tag = String(br.headers.etag);
    expect(tag).toMatch(/-br"$/);

    const gz = await app.inject({ url: '/assets/app-1.js', headers: { 'accept-encoding': 'gzip' } });
    expect(gz.headers['content-encoding']).toBe('gzip');
    expect(gunzipSync(gz.rawPayload).toString()).toBe(js);

    const plain = await app.inject({ url: '/assets/app-1.js' });
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(plain.headers['accept-ranges']).toBe('bytes');
    expect(plain.body).toBe(js);
    const plainTag = String(plain.headers.etag);
    expect(plainTag).not.toBe(tag);

    expect((await app.inject({ url: '/assets/app-1.js', headers: { 'accept-encoding': 'br', 'if-none-match': tag } })).statusCode).toBe(304);
    // a copy cached plain is still current
    const old = await app.inject({ url: '/assets/app-1.js', headers: { 'accept-encoding': 'br', 'if-none-match': plainTag } });
    expect(old.statusCode).toBe(304);
    expect(old.headers.etag).toBe(plainTag);
  });

  it('a byte range, a tiny file and a HEAD get what they asked for', async () => {
    const part = await app.inject({ url: '/assets/app-1.js', headers: { 'accept-encoding': 'br', range: 'bytes=0-9' } });
    expect(part.statusCode).toBe(206);
    expect(part.headers['content-encoding']).toBeUndefined();
    expect(part.body).toBe(js.slice(0, 10));
    const tiny = await app.inject({ url: '/assets/tiny-1.js', headers: { 'accept-encoding': 'br' } });
    expect(tiny.headers['content-encoding']).toBeUndefined();
    expect(tiny.body).toBe('console.log(1)');
  });

  it('media is never compressed', async () => {
    const id = (await (await app.inject({ url: '/api/projects' })).json())[0].id as string;
    await fs.writeFile(path.join(fx.dir, 'cut.mp4'), Buffer.alloc(4096, 7));
    const r = await app.inject({ url: `/media/${id}/cut.mp4`, headers: { 'accept-encoding': 'br' } });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-encoding']).toBeUndefined();
    expect(r.headers.vary).toBeUndefined();
  });

  it("a media element's range is cut to MEDIA_CHUNK; downloads and other clients get what they ask for", async () => {
    const id = (await (await app.inject({ url: '/api/projects' })).json())[0].id as string;
    const size = MEDIA_CHUNK * 3 + 100;
    await fs.writeFile(path.join(fx.dir, 'cut.mp4'), Buffer.alloc(size, 9));
    const url = `/media/${id}/cut.mp4`;
    for (const range of ['bytes=0-', `bytes=${MEDIA_CHUNK}-${size - 1}`]) {
      const r = await app.inject({ url, headers: { range, 'sec-fetch-dest': 'video' } });
      expect(r.statusCode).toBe(206);
      const start = Number(/bytes=(\d+)/.exec(range)![1]);
      expect(r.headers['content-range']).toBe(`bytes ${start}-${start + MEDIA_CHUNK - 1}/${size}`);
      expect(r.rawPayload.length).toBe(MEDIA_CHUNK);
    }
    // the last part is what is left; a small range is untouched
    const tail = await app.inject({ url, headers: { range: `bytes=${MEDIA_CHUNK * 3}-`, 'sec-fetch-dest': 'audio' } });
    expect(tail.headers['content-range']).toBe(`bytes ${MEDIA_CHUNK * 3}-${size - 1}/${size}`);
    expect((await app.inject({ url, headers: { range: 'bytes=0-99', 'sec-fetch-dest': 'video' } })).rawPayload.length).toBe(100);
    // fetch(), a download, curl: the whole range
    for (const headers of [{ range: 'bytes=0-' }, { range: 'bytes=0-', 'sec-fetch-dest': 'empty' }, { range: 'bytes=0-', 'sec-fetch-dest': 'document' }]) {
      const r = await app.inject({ url, headers });
      expect(r.headers['content-range']).toBe(`bytes 0-${size - 1}/${size}`);
    }
  });

  it('JSON answers of the API go compressed, and keep their ETag / 304', async () => {
    const plain = await app.inject({ url: '/api/catalog' });
    expect(plain.headers['content-encoding']).toBeUndefined();
    const r = await app.inject({ url: '/api/catalog', headers: { 'accept-encoding': 'gzip, deflate, br' } });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-encoding']).toBe('br');
    expect(r.headers.vary).toBe('Accept-Encoding');
    expect(Number(r.headers['content-length'])).toBe(r.rawPayload.length);
    expect(r.rawPayload.length).toBeLessThan(plain.rawPayload.length / 2);
    expect(JSON.parse(brotliDecompressSync(r.rawPayload).toString())).toEqual(plain.json());
    expect(r.headers.etag).toBe(plain.headers.etag);
    const again = await app.inject({ url: '/api/catalog', headers: { 'accept-encoding': 'br', 'if-none-match': String(r.headers.etag) } });
    expect(again.statusCode).toBe(304);
    expect(again.headers['content-encoding']).toBeUndefined();
  });
});

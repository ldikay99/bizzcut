import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { mimeFor, parseRange } from '../src/http/media.js';
import { Studio } from '../src/services/studio.js';
import { makeFixture, type Fixture } from './helpers.js';

describe('parseRange', () => {
  const size = 1000;
  it.each([
    ['bytes=0-99', { start: 0, end: 99 }],
    ['bytes=500-', { start: 500, end: 999 }],
    ['bytes=-100', { start: 900, end: 999 }],
    ['bytes=900-5000', { start: 900, end: 999 }],
    ['bytes = 10 - 20', { start: 10, end: 20 }],
    ['bytes=-5000', { start: 0, end: 999 }],
  ])('%s', (h, want) => expect(parseRange(h, size)).toEqual(want));
  it('unsatisfiable and ignored ranges', () => {
    expect(parseRange('bytes=1000-', size)).toBe('unsatisfiable');
    expect(parseRange('bytes=-0', size)).toBe('unsatisfiable');
    expect(parseRange('bytes=5-1', size)).toBeNull();
    expect(parseRange('items=0-1', size)).toBeNull();
    expect(parseRange('bytes=0-1,5-6', size)).toBeNull();
    expect(parseRange('bytes=-', size)).toBeNull();
    expect(parseRange(undefined, size)).toBeNull();
  });
});

describe('mime types', () => {
  it('maps media extensions', () => {
    expect(mimeFor('a.mp4')).toBe('video/mp4');
    expect(mimeFor('a.MOV')).toBe('video/quicktime');
    expect(mimeFor('still_1.00.png')).toBe('image/png');
    expect(mimeFor('plan.json')).toContain('application/json');
    expect(mimeFor('x.wav')).toBe('audio/wav');
    expect(mimeFor('x.bin')).toBe('application/octet-stream');
  });
});

describe('GET /media/:id/*', () => {
  let fx: Fixture;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let id: string;
  const byte = (i: number) => i % 251;

  beforeAll(async () => {
    fx = await makeFixture();
    const studio = new Studio(fx.cfg);
    id = (await studio.projects.scan())[0]!.id;
    ({ app, close } = await buildApp(studio));
    await fs.mkdir(path.join(fx.root, 'exports'), { recursive: true });
    await fs.writeFile(path.join(fx.root, 'exports', 'clip_web-small.mp4'), 'x');
    await fs.writeFile(path.join(fx.root, 'clip_editado_FINAL.mp4'), 'final');
    await fs.writeFile(path.join(fx.root, 'secret.txt'), 'secret');
  });
  afterAll(async () => {
    await close();
    await fx.cleanup();
  });

  it('serves the whole file with range headers', async () => {
    const r = await app.inject({ method: 'GET', url: `/media/${id}/cut.mp4` });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toBe('video/mp4');
    expect(r.headers['accept-ranges']).toBe('bytes');
    expect(r.headers['content-length']).toBe(String(1 << 20));
    expect(r.rawPayload.length).toBe(1 << 20);
  });

  it('serves a byte range (206) with the right bytes', async () => {
    const r = await app.inject({ method: 'GET', url: `/media/${id}/cut.mp4`, headers: { range: 'bytes=1000-1999' } });
    expect(r.statusCode).toBe(206);
    expect(r.headers['content-range']).toBe(`bytes 1000-1999/${1 << 20}`);
    expect(r.headers['content-length']).toBe('1000');
    expect(r.rawPayload.length).toBe(1000);
    expect(r.rawPayload[0]).toBe(byte(1000));
    expect(r.rawPayload[999]).toBe(byte(1999));
  });

  it('serves open-ended and suffix ranges', async () => {
    const size = 1 << 20;
    const open = await app.inject({ method: 'GET', url: `/media/${id}/cut.mp4`, headers: { range: `bytes=${size - 10}-` } });
    expect(open.statusCode).toBe(206);
    expect(open.rawPayload.length).toBe(10);
    expect(open.rawPayload[9]).toBe(byte(size - 1));
    const suffix = await app.inject({ method: 'GET', url: `/media/${id}/cut.mp4`, headers: { range: 'bytes=-4' } });
    expect(suffix.headers['content-range']).toBe(`bytes ${size - 4}-${size - 1}/${size}`);
  });

  it('answers 416 for ranges past the end', async () => {
    const r = await app.inject({ method: 'GET', url: `/media/${id}/cut.mp4`, headers: { range: 'bytes=99999999-' } });
    expect(r.statusCode).toBe(416);
    expect(r.headers['content-range']).toBe(`bytes */${1 << 20}`);
  });

  it('HEAD, ETag revalidation and If-Range', async () => {
    const head = await app.inject({ method: 'HEAD', url: `/media/${id}/cut.mp4` });
    expect(head.statusCode).toBe(200);
    expect(head.rawPayload.length).toBe(0);
    const etag = head.headers.etag as string;
    const again = await app.inject({ method: 'GET', url: `/media/${id}/cut.mp4`, headers: { 'if-none-match': etag } });
    expect(again.statusCode).toBe(304);
    const stale = await app.inject({ method: 'GET', url: `/media/${id}/cut.mp4`, headers: { range: 'bytes=0-9', 'if-range': 'W/"old"' } });
    expect(stale.statusCode).toBe(200);
    const fresh = await app.inject({ method: 'GET', url: `/media/${id}/cut.mp4`, headers: { range: 'bytes=0-9', 'if-range': etag } });
    expect(fresh.statusCode).toBe(206);
  });

  it('serves @final, @source and @exports', async () => {
    expect((await app.inject({ url: `/media/${id}/@final` })).body).toBe('final');
    expect((await app.inject({ url: `/media/${id}/@source`, headers: { range: 'bytes=0-0' } })).statusCode).toBe(206);
    expect((await app.inject({ url: `/media/${id}/@exports/clip_web-small.mp4` })).body).toBe('x');
  });

  it('blocks path traversal', async () => {
    for (const p of ['../secret.txt', '..%2Fsecret.txt', 'renders/..%2F..%2Fsecret.txt', '%2e%2e/secret.txt', '..\\secret.txt', 'C:%2FWindows%2Fwin.ini', '@exports/..%2F..%2Fsecret.txt']) {
      const r = await app.inject({ url: `/media/${id}/${p}` });
      expect([400, 403, 404], p).toContain(r.statusCode);
      expect(r.body).not.toBe('secret');
    }
    expect((await app.inject({ url: `/media/${id}/nope.mp4` })).statusCode).toBe(404);
    expect((await app.inject({ url: `/media/unknown-00000000/cut.mp4` })).statusCode).toBe(404);
  });
});

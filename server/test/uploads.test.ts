import { createHash } from 'node:crypto';
import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig, parseSize } from '../src/config.js';
import { buildApp } from '../src/http/app.js';
import { Studio } from '../src/services/studio.js';
import { parseContentRange, safeName } from '../src/services/uploads.js';
import { hasFfmpeg, makeFixture, makeVideo, serverPath, type Fixture } from './helpers.js';

describe('upload helpers', () => {
  it('safe names never leave the target folder', () => {
    expect(safeName('../../evil.mp4')).toBe('evil.mp4');
    expect(safeName('C:\\Windows\\..\\system32\\x.mov')).toBe('x.mov');
    expect(safeName('/etc/passwd')).toBe('passwd');
    expect(safeName('con.mp4')).toBe('_con.mp4');
    expect(safeName('a<b>:c?|*".mp4')).toBe('abc.mp4');
    expect(safeName('...')).toBe('upload');
    expect(safeName('  .hidden.mp4  ')).toBe('hidden.mp4');
    expect(safeName('clip.mp4.')).toBe('clip.mp4');
    expect(safeName('x'.repeat(300) + '.mp4')).toMatch(/^x{116}\.mp4$/);
    expect(safeName('día uno.mp4')).toBe('día uno.mp4');
    expect(safeName(undefined)).toBe('upload');
  });

  it('parses Content-Range and sizes', () => {
    expect(parseContentRange('bytes 0-99/1000')).toEqual({ start: 0, end: 99, total: 1000 });
    expect(parseContentRange('bytes 10-5/1000')).toBeNull();
    expect(parseContentRange('bytes 0-1000/1000')).toBeNull();
    expect(parseContentRange('items 0-1/2')).toBeNull();
    expect(parseSize('20GB', 0)).toBe(20 * 1024 ** 3);
    expect(parseSize('512 mb', 0)).toBe(512 * 1024 ** 2);
    expect(parseSize('nope', 7)).toBe(7);
    // the default upload folder follows the media roots in use
    expect(loadConfig({ mediaRoots: ['/data/media'] }, {}).uploadRoot).toBe(path.join('/data/media', 'uploads'));
  });
});

describe('resumable uploads', () => {
  let fx: Fixture;
  let studio: Studio;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let id: string;
  const bytes = Buffer.from(Array.from({ length: 3000 }, (_, i) => i % 256));

  const start = (body: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/uploads', payload: body });
  const chunk = (uid: string, buf: Buffer, a: number, total: number, end = a + buf.length - 1) =>
    app.inject({ method: 'PATCH', url: `/api/uploads/${uid}`, headers: { 'content-type': 'application/octet-stream', 'content-range': `bytes ${a}-${end}/${total}` }, payload: buf });

  beforeAll(async () => {
    fx = await makeFixture();
    studio = new Studio({ ...fx.cfg, uploadMax: 50 * 1024 * 1024 });
    id = (await studio.projects.scan())[0]!.id;
    ({ app, close } = await buildApp(studio));
  });
  afterAll(async () => {
    await close();
    await fx.cleanup();
  });

  it('uploads an asset in chunks, resumes from the offset, stores it under assets/ with a safe name', async () => {
    const s = await start({ name: '../../../b-roll.mp4', size: bytes.length, type: 'video/mp4', purpose: 'asset', project: id });
    expect(s.statusCode).toBe(201);
    const up = s.json();
    expect(up).toMatchObject({ offset: 0, size: 3000, complete: false, name: 'b-roll.mp4' });

    expect((await chunk(up.id, bytes.subarray(0, 1000), 0, 3000)).json()).toMatchObject({ offset: 1000, complete: false });
    // a repeated (or out of order) chunk is refused with the offset to resume from
    const dup = await chunk(up.id, bytes.subarray(0, 1000), 0, 3000);
    expect(dup.statusCode).toBe(409);
    expect(dup.json().offset).toBe(1000);
    const head = await app.inject({ method: 'HEAD', url: `/api/uploads/${up.id}` });
    expect(head.headers['upload-offset']).toBe('1000');
    expect(head.headers['upload-length']).toBe('3000');

    const done = (await chunk(up.id, bytes.subarray(1000), 1000, 3000)).json();
    expect(done.complete).toBe(true);
    expect(serverPath(fx.cfg, done.result.path)).toBe(path.join(fx.dir, 'assets', 'b-roll.mp4').replace(/\\/g, '/'));
    expect(Buffer.compare(await fs.readFile(path.join(fx.dir, 'assets', 'b-roll.mp4')), bytes)).toBe(0);
    expect((await app.inject({ url: `/api/uploads/${up.id}` })).json().complete).toBe(true);

    // same name again -> a unique name, nothing overwritten
    const s2 = (await start({ name: 'b-roll.mp4', size: 10, purpose: 'asset', project: id })).json();
    const d2 = (await chunk(s2.id, bytes.subarray(0, 10), 0, 10)).json();
    expect(path.basename(d2.result.path)).toBe('b-roll-2.mp4');

    const assets = (await app.inject({ url: `/api/projects/${id}/assets` })).json();
    expect(assets.map((a: { name: string }) => a.name)).toEqual(['b-roll-2.mp4', 'b-roll.mp4']);
    expect(assets[1]).toMatchObject({ kind: 'video', size: 3000, url: `/media/${id}/assets/b-roll.mp4` });
    expect((await app.inject({ url: assets[1].url, headers: { range: 'bytes=0-9' } })).statusCode).toBe(206);
    // nothing left in the partial folder
    expect((await fs.readdir(path.join(fx.cfg.uploadRoot, '.partial'))).length).toBe(0);
  });

  it('over a real socket: an interrupted chunk keeps what arrived and the upload resumes from HEAD', async () => {
    await app.listen({ host: '127.0.0.1', port: 0 });
    const port = (app.server.address() as { port: number }).port;
    const big = Buffer.alloc(2 * 1024 * 1024, 9);
    const up = (await start({ name: 'long.wav', size: big.length, purpose: 'asset', project: id })).json();
    // send half of a whole-file chunk, then drop the connection
    await new Promise<void>((resolve) => {
      const req = http.request({ host: '127.0.0.1', port, method: 'PATCH', path: `/api/uploads/${up.id}`, headers: { 'content-type': 'application/octet-stream', 'content-range': `bytes 0-${big.length - 1}/${big.length}`, 'content-length': big.length } });
      req.on('error', () => resolve());
      req.write(big.subarray(0, 1024 * 1024), () => setTimeout(() => {
        req.destroy();
        resolve();
      }, 200));
    });
    let offset = 0;
    for (let i = 0; i < 50 && offset === 0; i++) {
      await new Promise((r) => setTimeout(r, 50));
      const h = await fetch(`http://127.0.0.1:${port}/api/uploads/${up.id}`, { method: 'HEAD' });
      offset = Number(h.headers.get('upload-offset'));
    }
    expect(offset).toBeGreaterThan(0);
    expect(offset).toBeLessThanOrEqual(1024 * 1024);
    const rest = await fetch(`http://127.0.0.1:${port}/api/uploads/${up.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/octet-stream', 'content-range': `bytes ${offset}-${big.length - 1}/${big.length}` },
      body: big.subarray(offset),
    });
    const body = (await rest.json()) as { complete: boolean };
    expect(body.complete).toBe(true);
    expect(Buffer.compare(await fs.readFile(path.join(fx.dir, 'assets', 'long.wav')), big)).toBe(0);
  });

  it('enforces limits and validates chunks', async () => {
    expect((await start({ name: 'big.mp4', size: 51 * 1024 * 1024, purpose: 'project' })).statusCode).toBe(413);
    expect((await start({ name: 'notes.txt', size: 10, purpose: 'project' })).statusCode).toBe(415);
    expect((await start({ name: 'x.exe', size: 10, purpose: 'asset', project: id })).statusCode).toBe(415);
    expect((await start({ name: 'a.png', size: 10, purpose: 'asset' })).statusCode).toBe(400);
    expect((await start({ name: 'a.png', size: 10, purpose: 'asset', project: 'missing-00000000' })).statusCode).toBe(404);
    expect((await start({ name: 'a.mp4', size: 0 })).statusCode).toBe(400);

    const up = (await start({ name: 'a.png', size: 100, purpose: 'asset', project: id })).json();
    // body longer than its range: refused, nothing kept
    const long = await chunk(up.id, bytes.subarray(0, 60), 0, 100, 49);
    expect(long.statusCode).toBe(400);
    expect((await app.inject({ url: `/api/uploads/${up.id}` })).json().offset).toBe(0);
    expect((await chunk(up.id, bytes.subarray(0, 10), 0, 999)).statusCode).toBe(400); // total differs from size
    const noRange = await app.inject({ method: 'PATCH', url: `/api/uploads/${up.id}`, headers: { 'content-type': 'application/octet-stream' }, payload: bytes.subarray(0, 10) });
    expect(noRange.statusCode).toBe(400);
    expect((await app.inject({ url: '/api/uploads/u_../../etc' })).statusCode).toBe(404);
  });

  it('verifies sha256 when given', async () => {
    const good = createHash('sha256').update(bytes.subarray(0, 50)).digest('hex');
    const ok = (await start({ name: 'logo.png', size: 50, purpose: 'asset', project: id, sha256: good })).json();
    expect((await chunk(ok.id, bytes.subarray(0, 50), 0, 50)).json().complete).toBe(true);
    const bad = (await start({ name: 'logo2.png', size: 50, purpose: 'asset', project: id, sha256: '0'.repeat(64) })).json();
    expect((await chunk(bad.id, bytes.subarray(0, 50), 0, 50)).statusCode).toBe(422);
    await expect(fs.stat(path.join(fx.dir, 'assets', 'logo2.png'))).rejects.toThrow();
  });

  it('abort deletes the partial file; expired uploads are swept', async () => {
    const up = (await start({ name: 'x.mp4', size: 100, purpose: 'project' })).json();
    await chunk(up.id, bytes.subarray(0, 40), 0, 100);
    const part = path.join(fx.cfg.uploadRoot, '.partial', `${up.id}.part`);
    expect((await fs.stat(part)).size).toBe(40);
    expect((await app.inject({ method: 'DELETE', url: `/api/uploads/${up.id}` })).json()).toEqual({ aborted: true });
    await expect(fs.stat(part)).rejects.toThrow();
    expect((await chunk(up.id, bytes.subarray(40, 50), 40, 100)).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/api/uploads/${up.id}` })).statusCode).toBe(404);

    const old = (await start({ name: 'y.mp4', size: 100, purpose: 'project' })).json();
    expect(await studio.uploads.sweep(Date.now() + 23 * 3600 * 1000)).toBe(0);
    expect(await studio.uploads.sweep(Date.now() + 25 * 3600 * 1000)).toBeGreaterThanOrEqual(1);
    expect((await fs.readdir(path.join(fx.cfg.uploadRoot, '.partial'))).length).toBe(0);
    expect((await app.inject({ url: `/api/uploads/${old.id}` })).statusCode).toBe(404);
  });

  it.runIf(hasFfmpeg)('a finished project upload lands in UPLOAD_ROOT and starts analyze + default cut', async () => {
    const tmp = path.join(fx.root, 'src.mp4');
    makeVideo(tmp);
    const data = await fs.readFile(tmp);
    const up = (await start({ name: 'My Talk.mp4', size: data.length, type: 'video/mp4', purpose: 'project' })).json();
    let done: { complete: boolean; result: { path: string; project: string; job: { kind: string; project: string } } } | null = null;
    for (let a = 0; a < data.length; a += 4096) {
      const r = await chunk(up.id, data.subarray(a, Math.min(data.length, a + 4096)), a, data.length);
      expect(r.statusCode).toBe(200);
      done = r.json();
    }
    expect(done!.complete).toBe(true);
    expect(serverPath(fx.cfg, done!.result.path)).toBe(path.join(fx.cfg.uploadRoot, 'My Talk.mp4').replace(/\\/g, '/'));
    expect(done!.result.job).toMatchObject({ kind: 'analyze', project: done!.result.project });
    const list = (await app.inject({ url: '/api/projects' })).json();
    expect(list.some((p: { id: string }) => p.id === done!.result.project)).toBe(true);
  });
});

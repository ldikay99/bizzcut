import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/http/app.js';
import { Studio } from '../src/services/studio.js';
import { makeFixture, type Fixture } from './helpers.js';

describe('built editor (web/dist)', () => {
  let fx: Fixture;
  let app: FastifyInstance;
  let close: () => Promise<void>;

  beforeAll(async () => {
    fx = await makeFixture();
    const web = path.join(fx.root, 'web-dist');
    await fs.mkdir(path.join(web, 'assets'), { recursive: true });
    await fs.writeFile(path.join(web, 'index.html'), '<!doctype html><div id=root></div>');
    await fs.writeFile(path.join(web, 'assets', 'app-123.js'), 'console.log(1)');
    ({ app, close } = await buildApp(new Studio({ ...fx.cfg, webDist: web })));
  });
  afterAll(async () => {
    await close();
    await fx.cleanup();
  });

  it('serves index, hashed assets (immutable) and the SPA fallback', async () => {
    const index = await app.inject({ url: '/' });
    expect(index.statusCode).toBe(200);
    expect(index.headers['content-type']).toContain('text/html');
    const js = await app.inject({ url: '/assets/app-123.js' });
    expect(js.headers['content-type']).toContain('text/javascript');
    expect(js.headers['cache-control']).toContain('immutable');
    expect((await app.inject({ url: '/project/abc' })).body).toContain('id=root');
    expect((await app.inject({ url: '/assets/missing.js' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/api/nope' })).json()).toEqual({ error: 'not found' });
  });

  it('runs as a page: the editor is never sandboxed (project documents are)', async () => {
    for (const u of ['/', '/?project=abc', '/index.html']) {
      const r = await app.inject({ url: u });
      expect(r.statusCode).toBe(200);
      expect(r.headers['content-security-policy']).toBeUndefined();
    }
  });

  it('does not leave the dist folder', async () => {
    await fs.writeFile(path.join(fx.root, 'outside.txt'), 'secret');
    for (const u of ['/../outside.txt', '/%2e%2e/outside.txt', '/assets/..%2F..%2Foutside.txt']) {
      expect((await app.inject({ url: u })).body).not.toBe('secret');
    }
  });
});

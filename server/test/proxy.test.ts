// Behind a reverse proxy (Traefik, HTTPS, public host name): downloads, Origin checks, forwarded URLs.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig, parseOrigins } from '../src/config.js';
import { buildApp } from '../src/http/app.js';
import { attachmentHeader } from '../src/http/media.js';
import { Studio } from '../src/services/studio.js';
import { makeFixture, type Fixture } from './helpers.js';

describe('config for a public host name', () => {
  it('origins are normalised; their hosts join REEL_ALLOWED_HOSTS', () => {
    expect(parseOrigins(' https://Reel.Example.com/ , http://x:8080/path, nonsense, SELF')).toEqual(['https://reel.example.com', 'http://x:8080', 'self']);
    const cfg = loadConfig({}, { REEL_ALLOWED_HOSTS: 'localhost', REEL_ALLOWED_ORIGINS: 'https://reel.example.com', REEL_PUBLIC_URL: 'https://edit.example.com/' });
    expect(cfg.allowedHosts).toEqual(['localhost', 'reel.example.com', 'edit.example.com']);
    expect(cfg.publicUrl).toBe('https://edit.example.com');
    expect(loadConfig({}, {}).allowedOrigins).toEqual([]);
  });

  it('attachment names keep non-ASCII characters (RFC 8187) and are safe in the quoted form', () => {
    expect(attachmentHeader('/media/laura_02_A_FINAL.mp4')).toBe(`attachment; filename="laura_02_A_FINAL.mp4"; filename*=UTF-8''laura_02_A_FINAL.mp4`);
    expect(attachmentHeader('/media/exports/canción "1".mp4')).toBe(`attachment; filename="canci_n _1_.mp4"; filename*=UTF-8''canci%C3%B3n%20%221%22.mp4`);
  });
});

describe('downloads and Origin checks through a proxy', () => {
  let fx: Fixture;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let id: string;
  const ORIGIN = 'https://reel.example.com';
  // behind a proxy with basic auth the browser's Authorization header is the proxy's: the app's token goes in
  // X-Reel-Token (scripts) or the session cookie (the editor)
  const TOKEN = 'proxy-token-0123456789';
  const T = { 'x-reel-token': TOKEN };

  beforeAll(async () => {
    fx = await makeFixture();
    await fs.mkdir(path.join(fx.root, 'exports'), { recursive: true });
    await fs.writeFile(path.join(fx.root, 'exports', 'clip_reels.mp4'), Buffer.alloc(4096, 7));
    const studio = new Studio({ ...fx.cfg, allowedOrigins: [ORIGIN], publicUrl: undefined, token: TOKEN });
    id = (await studio.projects.scan())[0]!.id;
    ({ app, close } = await buildApp(studio));
  });
  afterAll(async () => {
    await close();
    await fx.cleanup();
  });

  it('?download=1 adds Content-Disposition; range requests still answer 206', async () => {
    const url = `/media/${id}/@exports/clip_reels.mp4`;
    const plain = await app.inject({ url, headers: T });
    expect(plain.statusCode).toBe(200);
    expect(plain.headers['content-disposition']).toBeUndefined();
    const dl = await app.inject({ url: `${url}?download=1`, headers: { ...T, range: 'bytes=1000-1999' } });
    expect(dl.statusCode).toBe(206);
    expect(dl.headers['content-range']).toBe('bytes 1000-1999/4096');
    expect(dl.headers['content-length']).toBe('1000');
    expect(dl.headers['accept-ranges']).toBe('bytes');
    expect(dl.headers['content-disposition']).toBe(`attachment; filename="clip_reels.mp4"; filename*=UTF-8''clip_reels.mp4`);
  });

  it('a request from the allowed origin, or with no Origin, passes; any other origin is refused', async () => {
    expect((await app.inject({ url: '/api/projects', headers: { ...T, origin: ORIGIN } })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/projects', headers: T })).statusCode).toBe(200);
    // without the token: refused, whether it comes through the proxy or not
    expect((await app.inject({ url: '/api/projects', headers: { origin: ORIGIN, 'x-forwarded-for': '203.0.113.9' } })).statusCode).toBe(401);
    const bad = await app.inject({ method: 'POST', url: `/api/projects/${id}/clips`, headers: { ...T, origin: 'https://evil.example' }, payload: { fx: 'flash', start: 1, end: 1.2 } });
    expect(bad.statusCode).toBe(403);
    expect((await app.inject({ url: `/media/${id}/cut.mp4`, headers: { ...T, origin: 'https://evil.example' } })).statusCode).toBe(403);
    // the page's own host passes without being listed (direct access, or the public host forwarded by the proxy)
    expect((await app.inject({ url: '/api/projects', headers: { ...T, origin: 'http://localhost:5180', host: 'localhost:5180' } })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/projects', headers: { ...T, origin: 'https://edit.example.com', host: 'reel-studio:5178', 'x-forwarded-host': 'edit.example.com' } })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/projects', headers: { ...T, origin: 'null' } })).statusCode).toBe(403);
    // the editor's static files are never blocked
    expect((await app.inject({ url: '/', headers: { origin: 'https://evil.example' } })).statusCode).not.toBe(403);
  });

  it('openapi.json names the public URL from the forwarded headers', async () => {
    const r = await app.inject({ url: '/api/openapi.json', headers: { ...T, host: 'reel-studio:5178', 'x-forwarded-proto': 'https', 'x-forwarded-host': 'reel.example.com' } });
    expect(r.json().servers[0].url).toBe('https://reel.example.com');
  });
});

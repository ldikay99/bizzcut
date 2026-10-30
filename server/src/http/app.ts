import { existsSync } from 'node:fs';
import { timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import Fastify, { type FastifyError, type FastifyInstance, type FastifyRequest } from 'fastify';
import websocket from '@fastify/websocket';
import type { Studio } from '../services/studio.js';
import { VERSION } from '../services/studio.js';
import { HttpError } from '../types.js';
import { registerMcpHttp } from '../mcp/http.js';
import { isInside, statOrNull } from '../util/fsx.js';
import { bearerOf, matchToken } from '../services/scope.js';
import { verifySigned } from '../services/signed.js';
import { sendFile } from './media.js';
import { registerJsonEtags } from './etag.js';
import { registerJsonCompression } from './compress.js';
import { buildOpenApi, collectRoutes } from './openapi.js';
import { registerRoutes } from './routes.js';
import { registerPreview } from './preview.js';
import { scopeProjectRoutes } from './versionRoutes.js';
import { registerVaultHook } from './vaultHook.js';

/** paths a signed link may open: one resumable upload, a final render or an export of a project, an emoji preview */
const SIGNABLE = /^\/(api\/uploads\/u_[0-9a-f]{24}|api\/emoji-previews\/[a-z0-9-]+\.(?:volume|flat)\.(?:64|128|256)\.png|media\/(?:[a-z0-9-]|%[0-9A-F]{2})+\/@(final\/[a-z0-9]+|exports\/[^/]+))$/;

export interface AppOptions {
  logger?: boolean;
}

function tokenOk(req: FastifyRequest, token: string): boolean {
  const auth = req.headers.authorization;
  let given = typeof auth === 'string' && /^bearer /i.test(auth) ? auth.slice(7).trim() : '';
  if (!given) {
    const q = (req.query ?? {}) as Record<string, unknown>;
    if (typeof q.token === 'string') given = q.token;
  }
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function buildApp(studio: Studio, opts: AppOptions = {}): Promise<{ app: FastifyInstance; close: () => Promise<void> }> {
  const app = Fastify({
    logger: opts.logger ? { level: 'info' } : false,
    bodyLimit: 50 * 1024 * 1024,
    forceCloseConnections: true,
    // HEAD is declared explicitly where it matters (media, uploads), so a route can never be registered twice
    exposeHeadRoutes: false,
    ajv: { customOptions: { allowUnionTypes: true } },
  });
  // first: it adds the `version` query param the route docs then show
  scopeProjectRoutes(app);
  const routes = collectRoutes(app);
  // the idea vault: calls of AI clients (before the routes, so it knows them all for "did you mean")
  registerVaultHook(app, studio);
  const token = studio.cfg.token;

  app.setErrorHandler((err: FastifyError | HttpError, _req, reply) => {
    if (err instanceof HttpError) {
      return reply.code(err.statusCode).send({ error: err.message, ...(err.body ?? {}), ...(err.details !== undefined ? { details: err.details } : {}) });
    }
    const fe = err as FastifyError;
    if (fe.validation) return reply.code(400).send({ error: `invalid request: ${fe.message}`, details: fe.validation });
    if (fe.statusCode && fe.statusCode < 500) return reply.code(fe.statusCode).send({ error: fe.message });
    app.log.error(err);
    return reply.code(500).send({ error: fe.message || 'internal error' });
  });

  // browser calls from another site (REEL_ALLOWED_ORIGINS): refused before anything else. Behind a proxy with basic
  // auth the browser sends the credentials on its own, so a page elsewhere must not be able to drive the API or open
  // the events socket. Requests without an Origin header (curl, MCP clients, same-origin GETs) are not affected.
  const origins = new Set(studio.cfg.allowedOrigins ?? []);
  if (origins.size) {
    app.addHook('onRequest', async (req, reply) => {
      const origin = req.headers.origin;
      if (typeof origin !== 'string' || !origin) return;
      const url = req.url.split('?')[0]!;
      if (!/^\/(api|media|mcp)(\/|$)/.test(url)) return;
      if (origins.has(origin.toLowerCase())) return;
      // the editor's own page: same host as the request (directly, or the public host the proxy forwards)
      const fwd = req.headers['x-forwarded-host'];
      const host = ((typeof fwd === 'string' && fwd.split(',')[0]!.trim()) || req.headers.host || '').toLowerCase();
      let originHost = '';
      try {
        originHost = new URL(origin).host.toLowerCase();
      } catch {
        /* "null" or garbage: refused */
      }
      if (originHost && originHost === host) return;
      return reply.code(403).send({ error: `origin ${origin} is not allowed (REEL_ALLOWED_ORIGINS)` });
    });
  }

  // optional bearer token for REST, media, WebSocket and MCP (the editor's static files stay public)
  const mcpTokens = studio.cfg.mcpTokens ?? new Map<string, string>();
  app.addHook('onRequest', async (req, reply) => {
    if (!token && !mcpTokens.size) return;
    const url = req.url.split('?')[0]!;
    const guarded = url.startsWith('/api') || url.startsWith('/mcp') || url.startsWith('/media');
    if (!guarded) return;
    // a built scene's download link carries its own credential (32 random hex, one build, 15 minutes): MCP clients
    // with a project-bound token, or none, can fetch what build_scene gave them and nothing else
    if (/^\/api\/scene-builds\/[0-9a-f]{32}$/.test(url) && req.method === 'GET') return;
    // a signed link (services/signed.ts) opens its one upload or file, for its methods, until it expires
    if (SIGNABLE.test(url) && verifySigned(studio.cfg, req.method, req.url)) return;
    // a project-bound MCP token (REEL_MCP_TOKENS) opens /mcp and nothing else: no REST, no media, no events
    if (mcpTokens.size && matchToken(bearerOf(req), mcpTokens.keys())) {
      if (url === '/mcp') return;
      if (url === '/api/health') return reply.send({ ok: true, version: VERSION, auth: 'mcp' });
      return reply.code(403).send({ error: 'this token only opens the MCP endpoint (/mcp)' });
    }
    if (!token) return;
    if (url === '/api/health') {
      // liveness only without the token
      if (!tokenOk(req, token)) return reply.send({ ok: true, version: VERSION, auth: 'required' });
      return;
    }
    if (!tokenOk(req, token)) return reply.code(401).header('WWW-Authenticate', 'Bearer').send({ error: 'missing or wrong bearer token (REEL_TOKEN)' });
  });

  await app.register(websocket);
  app.get('/api/events', { websocket: true, config: { openapi: { hidden: true } } }, (socket) => {
    const send = (msg: unknown) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg));
    };
    send({ type: 'hello', version: VERSION, jobs: studio.jobs.list({ active: true }) });
    const off = studio.bus.on(send);
    const ping = setInterval(() => socket.readyState === socket.OPEN && socket.ping(), 25_000);
    socket.on('message', (raw: Buffer) => {
      try {
        const m = JSON.parse(raw.toString()) as { type?: string };
        if (m.type === 'ping') send({ type: 'pong', at: Date.now() });
      } catch {
        /* ignore non-JSON */
      }
    });
    socket.on('close', () => {
      off();
      clearInterval(ping);
    });
  });

  registerJsonEtags(app);
  registerJsonCompression(app);
  registerRoutes(app, studio);
  registerPreview(app, studio); // live preview assets (web/src/preview)
  const mcp = registerMcpHttp(app, studio);

  app.get('/api/openapi.json', { config: { openapi: { hidden: true } } }, async (req) => {
    // behind a proxy: REEL_PUBLIC_URL, else the forwarded scheme / host
    const first = (v: unknown) => (typeof v === 'string' ? v.split(',')[0]!.trim() : '');
    const host = first(req.headers['x-forwarded-host']) || req.headers.host || `${studio.cfg.host}:${studio.cfg.port}`;
    const proto = first(req.headers['x-forwarded-proto']) || 'http';
    return buildOpenApi(routes, { version: VERSION, serverUrl: studio.cfg.publicUrl ?? `${proto}://${host}`, auth: !!token });
  });

  // the built editor (web/dist), checked per request so a build made while the server runs is picked up
  const web = studio.cfg.webDist;
  app.setNotFoundHandler(async (req, reply) => {
    let url: string;
    try {
      url = decodeURIComponent(req.url.split('?')[0]!);
    } catch {
      return reply.code(400).send({ error: 'bad url' });
    }
    const isApi = /^\/(api|media|mcp)(\/|$)/.test(url);
    if ((req.method === 'GET' || req.method === 'HEAD') && !isApi) {
      const index = path.join(web, 'index.html');
      if (existsSync(index)) {
        const rel = url.replace(/^\/+/, '');
        const file = path.resolve(web, rel);
        if (rel && !rel.includes('\0') && isInside(web, file) && (await statOrNull(file))?.isFile()) {
          return sendFile(req, reply, file, rel.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache', { app: true });
        }
        if (!path.extname(url)) return sendFile(req, reply, index, 'no-cache', { app: true });
      } else if (url === '/') {
        return reply
          .type('text/html; charset=utf-8')
          .send(
            '<!doctype html><meta charset="utf-8"><title>Reel Studio</title><body style="font-family:system-ui;padding:2rem">' +
              '<h1>Reel Studio server</h1><p>The editor is not built yet (web/dist). API: <a href="/api/openapi.json">/api/openapi.json</a></p>',
          );
      }
    }
    return reply.code(404).send({ error: 'not found' });
  });

  return {
    app,
    close: async () => {
      await mcp.closeAll();
      await app.close();
    },
  };
}

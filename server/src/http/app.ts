import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import websocket from '@fastify/websocket';
import type { Studio } from '../services/studio.js';
import { VERSION } from '../services/studio.js';
import { HttpError } from '../types.js';
import { registerMcpHttp } from '../mcp/http.js';
import { isInside, statOrNull } from '../util/fsx.js';
import { registerAuth } from './auth.js';
import { registerEvents } from './events.js';
import { sendFile } from './media.js';
import { registerJsonEtags } from './etag.js';
import { registerJsonCompression } from './compress.js';
import { buildOpenApi, collectRoutes, type RouteDoc } from './openapi.js';
import { registerRoutes } from './routes.js';
import type { ChatOptions } from './chatRoutes.js';
import { registerPreview } from './preview.js';
import { registerObjectRoutes } from './objectRoutes.js';
import { scopeProjectRoutes } from './versionRoutes.js';
import { registerVaultHook } from './vaultHook.js';

export interface AppOptions {
  logger?: boolean;
  /** the editor's AI chat: its model and limits (default: from the environment, http/chatRoutes.ts) */
  chat?: ChatOptions;
}

export async function buildApp(studio: Studio, opts: AppOptions = {}): Promise<{ app: FastifyInstance; close: () => Promise<void>; routes: RouteDoc[] }> {
  const app = Fastify({
    logger: opts.logger ? { level: 'info', redact: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-reel-token"]'] } : false,
    bodyLimit: 50 * 1024 * 1024,
    forceCloseConnections: true,
    // HEAD is declared explicitly where it matters (media, uploads), so a route can never be registered twice
    exposeHeadRoutes: false,
    ajv: { customOptions: { allowUnionTypes: true } },
  });
  // first: it adds the `version` query param the route docs then show
  scopeProjectRoutes(app);
  const routes = collectRoutes(app);
  // who calls (or a 401), and every route handler run as that caller (http/auth.ts, services/principal.ts)
  registerAuth(app, studio);
  // the idea vault: calls of AI clients (before the routes, so it knows them all for "did you mean")
  registerVaultHook(app, studio);
  const paths = studio.paths;

  app.setErrorHandler((err: FastifyError | HttpError, req, reply) => {
    // no server path in an error: every one is named by its root (util/vpath.ts)
    if (err instanceof HttpError) {
      const body = { error: err.message, ...(err.body ?? {}), ...(err.details !== undefined ? { details: err.details } : {}) };
      return reply.code(err.statusCode).send(paths.clientDeep(body));
    }
    const fe = err as FastifyError;
    if (fe.validation) return reply.code(400).send(paths.clientDeep({ error: `invalid request: ${fe.message}`, details: fe.validation }));
    if (fe.statusCode && fe.statusCode < 500) return reply.code(fe.statusCode).send({ error: paths.toClient(fe.message) });
    // an unexpected failure: the details stay in the server log; the owner (admin) also gets the message
    const ref = randomBytes(4).toString('hex');
    app.log.error({ err, ref }, 'request failed');
    if (!opts.logger) console.error(`[reel] request failed (ref ${ref}):`, err);
    return reply.code(500).send({ error: req.actor?.admin ? paths.toClient(fe.message || 'internal error') : 'internal error', ref });
  });

  // client path names back to the server's own paths, before validation and before any handler reads them
  app.addHook('preValidation', async (req) => {
    if (req.body && typeof req.body === 'object') req.body = paths.serverDeep(req.body);
    if (req.query && typeof req.query === 'object') req.query = paths.serverDeep(req.query);
  });
  // ... and every server path of a JSON response named by its root
  app.addHook('preSerialization', async (_req, _reply, payload) => paths.clientDeep(payload));

  await app.register(websocket);
  registerEvents(app, studio);

  registerJsonEtags(app);
  registerJsonCompression(app);
  registerRoutes(app, studio, { chat: opts.chat });
  registerPreview(app, studio); // live preview assets (web/src/preview)
  registerObjectRoutes(app, studio); // objects and depth (services/objects.ts, services/depth.ts)
  const mcp = registerMcpHttp(app, studio);

  app.get('/api/openapi.json', { config: { openapi: { hidden: true } } }, async (req) => {
    // behind a proxy: REEL_PUBLIC_URL, else the forwarded scheme / host
    const first = (v: unknown) => (typeof v === 'string' ? v.split(',')[0]!.trim() : '');
    const host = first(req.headers['x-forwarded-host']) || req.headers.host || `${studio.cfg.host}:${studio.cfg.port}`;
    const proto = first(req.headers['x-forwarded-proto']) || 'http';
    return buildOpenApi(routes, { version: VERSION, serverUrl: studio.cfg.publicUrl ?? `${proto}://${host}`, auth: true });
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
    routes,
    close: async () => {
      await mcp.closeAll();
      await app.close();
    },
  };
}

import { createHash, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import type { Studio } from '../services/studio.js';
import { createMcpServer } from './server.js';
import { bearerOf, mcpActorFor } from '../services/scope.js';

interface Session {
  transport: StreamableHTTPServerTransport;
  close: () => Promise<void>;
  /** hash of the bearer token that opened it: a session id never carries one token's scope to another */
  auth: string;
  /** last request, ms: idle sessions are closed */
  seen: number;
}

/** open sessions per token (a client that never closes its sessions cannot pile them up) */
export const MCP_SESSIONS_PER_TOKEN = 64;
/** a session without a request for this long is closed (its client opens a new one) */
export const MCP_IDLE_MS = 2 * 3600 * 1000;

const authKey = (req: FastifyRequest) => createHash('sha256').update(bearerOf(req)).digest('hex');

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/** MCP over Streamable HTTP at /mcp (stateful sessions, one MCP server per session, same service layer). */
export function registerMcpHttp(app: FastifyInstance, studio: Studio): { closeAll: () => Promise<void> } {
  const sessions = new Map<string, Session>();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [id, s] of sessions) if (now - s.seen > MCP_IDLE_MS) void s.close().catch(() => undefined).finally(() => sessions.delete(id));
  }, 60_000);
  sweep.unref();
  // DNS-rebinding protection: on a loopback bind only loopback Host headers are accepted
  // (or, with REEL_ALLOWED_HOSTS, only those names: a container binds every interface but is published on loopback)
  const allowed = studio.cfg.allowedHosts ?? [];
  const hostOk = (req: FastifyRequest) => {
    if (!allowed.length && !LOOPBACK.has(studio.cfg.host)) return true;
    const h = (req.headers.host ?? '').toLowerCase();
    const name = h.startsWith('[') ? h.slice(0, h.indexOf(']') + 1) : h.split(':')[0]!;
    return allowed.length ? allowed.includes(name) : LOOPBACK.has(name);
  };

  const sessionOf = (req: FastifyRequest) => {
    const h = req.headers['mcp-session-id'];
    const s = typeof h === 'string' ? sessions.get(h) : undefined;
    if (!s || s.auth !== authKey(req)) return undefined;
    s.seen = Date.now();
    return s;
  };

  const post = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!hostOk(req)) return reply.code(403).send({ error: 'invalid Host header' });
    let s = sessionOf(req);
    if (!s) {
      if (req.headers['mcp-session-id'] || !isInitializeRequest(req.body)) {
        return reply.code(req.headers['mcp-session-id'] ? 404 : 400).send({ jsonrpc: '2.0', error: { code: -32000, message: 'no valid MCP session; send initialize first' }, id: null });
      }
      // the session's actor: the tenant the request signed in as (http/auth.ts), the scope of its token
      // (REEL_MCP_TOKENS) or REEL_MCP_PROJECTS, narrowed by X-Reel-Project
      const header = req.headers['x-reel-project'];
      const actor = mcpActorFor(studio.cfg, { token: bearerOf(req), header: typeof header === 'string' ? header : null, owner: req.actor?.owner });
      const auth = authKey(req);
      let open = 0;
      for (const x of sessions.values()) if (x.auth === auth) open++;
      if (bearerOf(req) && open >= MCP_SESSIONS_PER_TOKEN) {
        return reply.code(429).send({ jsonrpc: '2.0', error: { code: -32000, message: `too many open MCP sessions for this token (${MCP_SESSIONS_PER_TOKEN}): close some (DELETE /mcp) or wait for idle ones to expire` }, id: null });
      }
      const server = createMcpServer(studio, actor);
      const transport: StreamableHTTPServerTransport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (id) => {
          sessions.set(id, { transport, close: () => server.close(), auth, seen: Date.now() });
        },
      });
      transport.onclose = () => {
        if (transport.sessionId) sessions.delete(transport.sessionId);
      };
      await server.connect(transport);
      s = { transport, close: () => server.close(), auth, seen: Date.now() };
    }
    reply.hijack();
    await s.transport.handleRequest(req.raw, reply.raw, req.body);
  };

  const getOrDelete = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!hostOk(req)) return reply.code(403).send({ error: 'invalid Host header' });
    const s = sessionOf(req);
    if (!s) return reply.code(400).send({ error: 'unknown or missing mcp-session-id' });
    reply.hijack();
    await s.transport.handleRequest(req.raw, reply.raw);
  };

  const cfg = { openapi: { hidden: true } };
  app.post('/mcp', { config: cfg }, post);
  app.get('/mcp', { config: cfg }, getOrDelete);
  app.delete('/mcp', { config: cfg }, getOrDelete);

  return {
    closeAll: async () => {
      clearInterval(sweep);
      await Promise.all([...sessions.values()].map((s) => s.close().catch(() => undefined)));
      sessions.clear();
    },
  };
}

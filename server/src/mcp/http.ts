import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import type { Studio } from '../services/studio.js';
import { createMcpServer } from './server.js';

interface Session {
  transport: StreamableHTTPServerTransport;
  close: () => Promise<void>;
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/** MCP over Streamable HTTP at /mcp (stateful sessions, one MCP server per session, same service layer). */
export function registerMcpHttp(app: FastifyInstance, studio: Studio): { closeAll: () => Promise<void> } {
  const sessions = new Map<string, Session>();
  // DNS-rebinding protection: on a loopback bind only loopback Host headers are accepted
  const hostOk = (req: FastifyRequest) => {
    if (!LOOPBACK.has(studio.cfg.host)) return true;
    const h = (req.headers.host ?? '').toLowerCase();
    const name = h.startsWith('[') ? h.slice(0, h.indexOf(']') + 1) : h.split(':')[0]!;
    return LOOPBACK.has(name);
  };

  const sessionOf = (req: FastifyRequest) => {
    const h = req.headers['mcp-session-id'];
    return typeof h === 'string' ? sessions.get(h) : undefined;
  };

  const post = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!hostOk(req)) return reply.code(403).send({ error: 'invalid Host header' });
    let s = sessionOf(req);
    if (!s) {
      if (req.headers['mcp-session-id'] || !isInitializeRequest(req.body)) {
        return reply.code(req.headers['mcp-session-id'] ? 404 : 400).send({ jsonrpc: '2.0', error: { code: -32000, message: 'no valid MCP session; send initialize first' }, id: null });
      }
      const server = createMcpServer(studio);
      const transport: StreamableHTTPServerTransport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (id) => {
          sessions.set(id, { transport, close: () => server.close() });
        },
      });
      transport.onclose = () => {
        if (transport.sessionId) sessions.delete(transport.sessionId);
      };
      await server.connect(transport);
      s = { transport, close: () => server.close() };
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
      await Promise.all([...sessions.values()].map((s) => s.close().catch(() => undefined)));
      sessions.clear();
    },
  };
}

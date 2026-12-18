// Every project route works on the version its caller names: `?version=<id>` or the `X-Reel-Version` header (or a
// string `version` in a JSON body). Without one: the project's default version, as before versions were per client.
// The editor tab sends the header with each call, so opening `?version=a` in one tab never changes what another tab,
// the AI over MCP or a script edits (services/versionScope.ts).
import type { FastifyInstance, FastifyReply, FastifyRequest, RouteOptions } from 'fastify';
import { HttpError } from '../types.js';
import { parseVersion, withVersion } from '../services/versionScope.js';

export const VERSION_PARAM_DOC =
  'version id (a, b, ...) this call works on: its plan, history, preview, still, render or export. Also as the X-Reel-Version header. ' +
  "Default: the project's default version.";

const PROJECT_ROUTE = /^\/(api\/projects\/:id|media\/:id)(\/|$)/;

/** The version a request names (query, header, body), checked. */
export function requestVersion(req: FastifyRequest): string | undefined {
  const q = (req.query ?? {}) as Record<string, unknown>;
  const h = req.headers['x-reel-version'];
  const b = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? (req.body as Record<string, unknown>).version : undefined;
  return parseVersion(q.version ?? (typeof h === 'string' ? h : undefined) ?? (typeof b === 'string' ? b : undefined));
}

/** Register before the routes: wraps the handler of every project route in its version scope and documents `version`. */
export function scopeProjectRoutes(app: FastifyInstance): void {
  app.addHook('onRoute', (r: RouteOptions) => {
    if (!PROJECT_ROUTE.test(r.url) || (r as { websocket?: boolean }).websocket) return;
    const handler = r.handler as (this: unknown, req: FastifyRequest, reply: FastifyReply) => unknown;
    r.handler = function (this: unknown, req: FastifyRequest, reply: FastifyReply) {
      let version: string | undefined;
      try {
        version = requestVersion(req);
      } catch (err) {
        const e = err as HttpError;
        return reply.code(e.statusCode ?? 400).send({ error: e.message });
      }
      return withVersion(version, () => handler.call(this, req, reply));
    } as RouteOptions['handler'];
    // the version management routes name versions in their path; media urls are opened by <video> / <img>
    if (/\/versions(\/|$)/.test(r.url) || r.url.startsWith('/media')) return;
    const schema = (r.schema ??= {}) as Record<string, unknown>;
    const q = (schema.querystring ?? { type: 'object', properties: {}, additionalProperties: true }) as { properties?: Record<string, unknown> };
    q.properties = { ...(q.properties ?? {}), version: { type: 'string', description: VERSION_PARAM_DOC } };
    schema.querystring = q;
  });
}

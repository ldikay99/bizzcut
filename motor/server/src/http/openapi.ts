import type { FastifyInstance, RouteOptions } from 'fastify';
import { S } from './schemas.js';

export interface RouteDoc {
  method: string;
  url: string;
  schema: Record<string, unknown>;
  responses?: Record<string, unknown>;
  hidden?: boolean;
}

/** Collects every route's JSON schemas as routes are registered (attach before registering routes). */
export function collectRoutes(app: FastifyInstance): RouteDoc[] {
  const routes: RouteDoc[] = [];
  app.addHook('onRoute', (r: RouteOptions) => {
    const cfg = (r.config ?? {}) as { openapi?: { responses?: Record<string, unknown>; hidden?: boolean; head?: boolean } };
    // HEAD siblings of GET routes are implied; explicit HEAD routes are documented
    const methods = (Array.isArray(r.method) ? r.method : [r.method]).filter((m) => m !== 'HEAD' || cfg.openapi?.head);
    for (const m of methods) {
      routes.push({ method: m.toLowerCase(), url: r.url, schema: (r.schema ?? {}) as Record<string, unknown>, responses: cfg.openapi?.responses, hidden: cfg.openapi?.hidden });
    }
  });
  return routes;
}

function paramsList(schema: unknown, where: 'path' | 'query') {
  const s = schema as { properties?: Record<string, Record<string, unknown>>; required?: string[] } | undefined;
  if (!s?.properties) return [];
  return Object.entries(s.properties).map(([name, p]) => ({
    name,
    in: where,
    required: where === 'path' ? true : (s.required ?? []).includes(name),
    description: p.description,
    schema: { ...p, description: undefined },
  }));
}

/** OpenAPI 3.1 document generated from the registered route schemas. */
export function buildOpenApi(routes: RouteDoc[], info: { version: string; serverUrl: string; auth: boolean }) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const r of routes) {
    if (r.hidden || !(r.url.startsWith('/api') || r.url.startsWith('/media'))) continue;
    // the media wildcard becomes a {path} parameter
    const url = r.url.replace(/:([A-Za-z0-9_]+)/g, '{$1}').replace(/\*$/, '{path}');
    const s = r.schema;
    const params = paramsList(s.params, 'path').map((p) =>
      p.name === '*' ? { ...p, name: 'path', description: 'file inside the project folder, or @final, @source, @exports/<file>' } : p,
    );
    const op: Record<string, unknown> = {
      operationId: (s.operationId as string) ?? `${r.method}${url.replace(/[{}]/g, '').replace(/[^A-Za-z0-9]+(.)?/g, (_m, c: string) => (c ? c.toUpperCase() : ''))}`,
      summary: s.summary,
      description: s.description,
      tags: s.tags,
      parameters: [...params, ...paramsList(s.querystring, 'query')],
    };
    if (s.body) op.requestBody = { required: true, content: { 'application/json': { schema: s.body } } };
    const responses: Record<string, unknown> = {};
    for (const [code, schema] of Object.entries(r.responses ?? { 200: { type: 'object' } })) {
      responses[code] = { description: code.startsWith('2') ? 'OK' : 'Error', content: { 'application/json': { schema } } };
    }
    responses.default = { description: 'Error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } };
    op.responses = responses;
    if (info.auth) op.security = [{ bearer: [] }];
    (paths[url] ??= {})[r.method] = op;
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'Reel Studio API',
      version: info.version,
      description:
        'Drive the Reel Studio video editor: projects, the plan (clips on a timeline, seconds in EDIT time), cuts, transcript, ' +
        'renders, stills and exports. Long operations return a job; poll GET /api/jobs/{jobId} or listen on WS /api/events.',
    },
    servers: [{ url: info.serverUrl }],
    paths,
    components: {
      schemas: { Error: S.error, Plan: S.plan, Clip: S.clip, Edl: S.edl, Word: S.word, Job: S.job, ProjectSummary: S.projectSummary, EffectSpec: S.effectSpec },
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
    },
  };
}

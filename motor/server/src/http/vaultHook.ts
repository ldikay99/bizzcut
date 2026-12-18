// The idea vault on the REST side (services/vault.ts). Calls of AI clients and scripts (the reel CLI, curl, an
// agent's HTTP client) are recorded after the response: route, timing, status, stripped params, unknown routes. The
// editor's own calls are not recorded (a browser, or X-Reel-Source: editor), except one signal: the user undoing or
// reverting right after an AI edit of the same project. No route reads the vault.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Studio } from '../services/studio.js';
import { OWNER_ACTOR } from '../services/scope.js';
import { distance, vaultContext } from '../services/vault.js';
import type { StripMode } from '../services/vaultStrip.js';

/** not calls: the event socket, liveness, the API description */
const SKIP = /^\/api\/(events|health|openapi\.json)(\/|$)/;
/** never recorded: private sound packs are the user's own */
const NOT_RECORDED = /^\/api\/projects\/:id\/(sound-pack|sound-packs)(\/|$)/;
/** routes whose values are not kept (media, transcripts, brand data, fonts, uploads; a detail record has the rest) */
const OMIT = /^\/api\/projects\/:id\/(brand|references|fonts|words|transcript|captions|assets|scenes\/build|find)(\/|$)|^\/api\/uploads/;
/** searches: free text kept without personal data */
const IDEA = /^\/api\/(effects|fonts\/search|knowledge|ideas|recipes)(\/|$)/;
/** routes that change a project when called with POST / PUT / PATCH / DELETE */
const EDIT = /^\/api\/projects\/:id\/(plan|clips|edits|edl|words|settings|framing|media|pieces|trim|audio|music|template|scenes\/sound|sound-pack)(\/|$)/;

const ERR = Symbol('vault-error');
type WithErr = FastifyRequest & { [ERR]?: Error & { details?: { errors?: { path?: unknown }[] }; validation?: { instancePath?: string }[] } };

/** A browser tab of the editor (fetch metadata headers), or a save that says so. */
export function isEditorRequest(req: { headers: Record<string, unknown> }): boolean {
  const h = req.headers;
  const client = h['x-reel-client'];
  return h['x-reel-source'] === 'editor' || typeof h['sec-fetch-mode'] === 'string' || (typeof client === 'string' && client.startsWith('ed-'));
}

export function registerVaultHook(app: FastifyInstance, studio: Studio): void {
  const vault = studio.scenes.vault;
  const routes: string[] = [];
  const statics = new Set<string>();
  app.addHook('onRoute', (r) => {
    if (!r.url.startsWith('/api/')) return;
    for (const m of [r.method].flat()) routes.push(`${m} ${r.url}`);
    for (const seg of r.url.split('/')) if (seg && !seg.startsWith(':')) statics.add(seg);
  });

  // the services' own vault records (brand, scenes...) skip the editor's calls: they read the origin from here.
  // preHandler (after the body is parsed) so the context reaches the handler.
  app.addHook('preHandler', (req, _reply, done) => {
    const url = req.url;
    if (!url.startsWith('/api/') || SKIP.test(url)) return done();
    vaultContext.run({ origin: isEditorRequest(req) ? 'editor' : 'rest' }, done);
  });

  app.addHook('onError', async (req, _reply, err) => {
    (req as WithErr)[ERR] = err as WithErr[typeof ERR];
  });

  app.addHook('onResponse', async (req, reply) => {
    const url = req.url.split('?')[0]!;
    if (!url.startsWith('/api/') || SKIP.test(url)) return;
    const route = req.routeOptions?.url;
    const params = (req.params ?? {}) as Record<string, unknown>;
    const project = route?.startsWith('/api/projects/:id') && typeof params.id === 'string' ? params.id : null;
    const status = reply.statusCode;
    if (isEditorRequest(req)) {
      if (!project || status >= 400) return;
      if (req.method === 'POST' && /\/(undo|revert)$/.test(route!)) vault.editorUndo(project, route!.endsWith('revert') ? 'revert' : 'undo');
      else if (req.method === 'PUT' && route === '/api/projects/:id/plan' && /^undo\b/i.test(decodeSummary(req.headers['x-reel-summary']))) vault.editorUndo(project, 'undo');
      return;
    }
    // no credential at all: not a client of ours
    if (status === 401 || (route && NOT_RECORDED.test(route))) return;
    const unknown = !route;
    const pattern = unknown ? url.split('/').slice(0, 9).map((s) => (!s || statics.has(s) || typo(s, statics) ? s : ':x')).join('/') : route;
    const { id: _id, ...rest } = params;
    const { token: _t, ...query } = (req.query ?? {}) as Record<string, unknown>;
    const body = req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body) && !Array.isArray(req.body) ? (req.body as Record<string, unknown>) : {};
    const err = (req as WithErr)[ERR];
    const problems = err?.details?.errors?.map((p) => String(p?.path ?? '')).filter(Boolean) ?? err?.validation?.map((v) => String(v.instancePath ?? '').replace(/^\//, '').replace(/\//g, '.')).filter(Boolean);
    const write = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    vault.call({
      via: 'rest',
      at: Date.now(),
      actor: req.actor ?? OWNER_ACTOR,
      tool: `${req.method} ${pattern}`,
      project,
      args: { ...rest, ...query, ...body },
      ms: reply.elapsedTime,
      ok: status < 400,
      status,
      ...(status >= 400 ? { message: err?.message ?? (unknown ? 'not found' : `status ${status}`) } : {}),
      ...(problems?.length ? { problems } : {}),
      // "did you mean": routes of the same method and depth
      ...(unknown ? { unknown, known: () => routes.filter((r) => r.startsWith(`${req.method} `) && r.split('/').length === pattern.split('/').length) } : {}),
      omitParams: OMIT.test(pattern ?? ''),
      mode: (IDEA.test(pattern ?? '') ? 'idea' : 'content') as StripMode,
      edit: write && EDIT.test(pattern ?? ''),
    });
  });
}

/** a segment of an unknown path that is a typo of a route word ("timelin"): letters only, two edits at most */
function typo(seg: string, words: Set<string>): boolean {
  if (!/^[a-z_-]{3,30}$/.test(seg)) return false;
  for (const w of words) if (Math.abs(w.length - seg.length) <= 2 && distance(seg, w) <= 2) return true;
  return false;
}

function decodeSummary(v: unknown): string {
  if (typeof v !== 'string') return '';
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

// REST doors of the scene tools (services/scenes.ts), the same ones MCP uses. The REST API acts as the owner; the
// download of a built scene is the only route whose credential is in the url (one build, 15 minutes).
import { callerOf } from './auth.js';
import type { FastifyRequest } from 'fastify';
import type { Studio } from '../services/studio.js';
import { HttpError } from '../types.js';
import { idParams, obj } from './schemas.js';
import type { Def, Handler } from './routes.js';

const P = (req: FastifyRequest) => req.params as Record<string, string>;
const B = <T>(req: FastifyRequest) => (req.body ?? {}) as T;

export function registerSceneRoutes(def: (d: Def, h: Handler) => unknown, studio: Studio): void {
  def(
    {
      method: 'GET',
      url: '/api/scenes/guide',
      summary: 'The public scene guide by topic (contract, workflow, render, review, lint, captions, timing, place)',
      tags: ['scenes'],
      operationId: 'getSceneGuide',
      query: obj({ topics: { type: 'string', description: 'comma-separated topics' } }),
    },
    (req) => {
      const t = String((req.query as Record<string, string>).topics ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      return studio.scenes.guide(callerOf(req), t);
    },
  );
  def(
    {
      method: 'GET',
      url: '/api/knowledge/ideas',
      summary: 'The best few ideas and recipes for what the user wants (search_ideas): q, category, format, max_duration, limit (1-5)',
      tags: ['scenes'],
      operationId: 'searchIdeas',
      query: obj({ q: { type: 'string' }, category: { type: 'string' }, format: { type: 'string' }, max_duration: { type: 'string' }, limit: { type: 'string' } }),
    },
    (req) => {
      const q = req.query as Record<string, string>;
      return studio.knowledge.search(callerOf(req), { query: q.q ?? '', category: q.category || undefined, format: q.format || undefined, max_duration: q.max_duration ? Number(q.max_duration) : undefined, limit: q.limit ? Number(q.limit) : undefined });
    },
  );
  def(
    { method: 'GET', url: '/api/knowledge/recipes', summary: 'The recipe catalogue: name, title, one-line summary, duration (list_recipes)', tags: ['scenes'], operationId: 'listRecipes' },
    (req) => studio.knowledge.listRecipes(callerOf(req)),
  );
  def(
    { method: 'GET', url: '/api/knowledge/recipes/:name', summary: 'One recipe in full (get_recipe)', tags: ['scenes'], operationId: 'getRecipe', params: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } },
    (req) => studio.knowledge.recipe(callerOf(req), P(req).name!),
  );
  def(
    {
      method: 'GET',
      url: '/api/knowledge/catalog',
      summary: 'The idea catalogue a page at a time: id, title, category, formats, one-line summary; counts per category (list_ideas)',
      tags: ['scenes'],
      operationId: 'listIdeas',
      query: obj({ category: { type: 'string' }, page: { type: 'string' }, page_size: { type: 'string' } }),
    },
    (req) => {
      const q = req.query as Record<string, string>;
      return studio.knowledge.listIdeas(callerOf(req), { category: q.category || undefined, page: q.page ? Number(q.page) : undefined, page_size: q.page_size ? Number(q.page_size) : undefined });
    },
  );
  def(
    {
      method: 'GET',
      url: '/api/knowledge/ideas/:ids',
      summary: 'Up to 5 ideas in full, comma-separated ids (get_idea)',
      tags: ['scenes'],
      operationId: 'getIdeas',
      params: { type: 'object', properties: { ids: { type: 'string' } }, required: ['ids'] },
    },
    (req) => studio.knowledge.getIdeas(callerOf(req), P(req).ids!.split(',')),
  );
  def(
    { method: 'GET', url: '/api/scenes/templates', summary: 'Scene templates: purpose, when to use, duration, beats, parameter schema (no source)', tags: ['scenes'], operationId: 'listSceneTemplates' },
    (req) => studio.scenes.listTemplates(callerOf(req)),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/scenes/brief',
      summary: 'Facts of a stretch for a scene: exact duration at the project fps, local words, caption chunks / style / band, palette from the footage, frame refs',
      tags: ['scenes'],
      operationId: 'sceneBrief',
      params: idParams,
      body: obj({ start: { type: 'number' }, end: { type: 'number' } }, ['start', 'end']),
    },
    (req) => {
      const b = B<{ start: number; end: number }>(req);
      return studio.scenes.brief(callerOf(req), P(req).id!, Number(b.start), Number(b.end));
    },
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/scenes/build',
      summary: 'Build one self-contained, watermarked scene HTML for a stretch from a template and params; returns a 15-minute download url',
      tags: ['scenes'],
      operationId: 'buildScene',
      params: idParams,
      body: obj(
        { template: { type: 'string' }, start: { type: 'number' }, end: { type: 'number' }, params: { type: 'object' }, inline: { type: 'boolean' }, request: { type: 'string', maxLength: 2000 } },
        ['template', 'start', 'end'],
      ),
    },
    (req) => {
      const b = B<{ template: string; start: number; end: number; params?: Record<string, unknown>; inline?: boolean; request?: string }>(req);
      return studio.scenes.build(callerOf(req), { id: P(req).id!, ...b });
    },
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/scenes/lint',
      summary: 'Check a built scene on the server (layout at 4 samples a second, contrast at the beats): issues with time, element, measured value, severity and the param to change',
      tags: ['scenes'],
      operationId: 'lintScene',
      params: idParams,
      body: obj({ scene: { type: 'string', maxLength: 80 }, mode: { type: 'string', enum: ['full', 'geometry'] }, platforms: { type: 'array', items: { type: 'string', enum: ['tiktok', 'reels', 'shorts'] }, maxItems: 3 } }, ['scene']),
    },
    (req) => {
      const b = B<{ scene: string; mode?: 'full' | 'geometry'; platforms?: string[] }>(req);
      return studio.scenes.lint(callerOf(req), P(req).id!, b.scene, { mode: b.mode, platforms: b.platforms });
    },
  );
  def(
    {
      method: 'GET',
      url: '/api/scene-builds/:token',
      summary: 'Download a built scene (the token from build_scene is the credential; valid 15 minutes)',
      tags: ['scenes'],
      operationId: 'downloadScene',
      params: obj({ token: { type: 'string' } }, ['token']),
    },
    async (req, reply) => {
      const f = await studio.scenes.download(P(req).token ?? '');
      if (!f) throw new HttpError(404, 'no such build (download links last 15 minutes: build the scene again)');
      // never run as a page of this origin: a download, sandboxed if a browser shows it anyway
      return reply
        .header('Content-Type', 'text/html; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="${f.name}"`)
        .header('Content-Security-Policy', 'sandbox')
        .header('X-Content-Type-Options', 'nosniff')
        .header('Cache-Control', 'no-store')
        .send(f.data);
    },
  );
}

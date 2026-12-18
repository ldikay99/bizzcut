import type { FastifyInstance, FastifyReply, FastifyRequest, HTTPMethods } from 'fastify';
import { callerOf, isAdminCall } from './auth.js';
import type { Studio } from '../services/studio.js';
import { HttpError } from '../types.js';
import { resolveMediaPath, sendFile, versionedCache } from './media.js';
import { idParams, obj, S } from './schemas.js';
import { baseRevOf, isVersionId, VIDEO_EXT } from '../services/projects.js';
import { ASSET_EXT, AUDIO_EXT, IMAGE_EXT, SOURCE_EXT } from '../services/formats.js';
import { addAsset, applyEdits, findPhrase, grabFrames, lintProject, OP_TYPES, timelineInfo, type EditOp } from '../services/assist.js';
import { bodyFrames } from '../services/body.js';
import { analyzeKey } from '../services/chroma.js';
import { describeEffect, searchEffects } from '../services/fxcheck.js';
import { GUIDE } from '../mcp/guide.js';
import { registerTrimRoutes } from './trimRoutes.js';
import { registerSoundtrackRoutes } from './soundtrackRoutes.js';
import { assertJobInScope, jobsInScope, openTarget, realInside } from '../services/scope.js';
import { readJson, statOrNull } from '../util/fsx.js';
import { promises as fs } from 'node:fs';
import { registerMediaRoutes } from './mediaRoutes.js';
import { registerSceneRoutes } from './sceneRoutes.js';
import { registerControlRoutes } from './controlRoutes.js';
import { registerReferenceRoutes } from './referenceRoutes.js';
import { registerCoverageRoutes } from './coverageRoutes.js';
import { registerSoundRoutes } from './soundRoutes.js';
import { registerListenRoutes } from './listenRoutes.js';
import { registerSfxRoutes } from './sfxRoutes.js';
import { registerFontRoutes } from './fontRoutes.js';
import { registerEmojiRoutes } from './emojiRoutes.js';
import { registerChatRoutes, type ChatOptions } from './chatRoutes.js';
import { withBrandCheck } from '../services/brand.js';
import path from 'node:path';

export type Handler = (req: FastifyRequest, reply: FastifyReply) => unknown;

export interface Def {
  method: HTTPMethods | HTTPMethods[];
  url: string;
  summary: string;
  description?: string;
  tags: string[];
  params?: unknown;
  query?: unknown;
  body?: unknown;
  responses?: Record<string, unknown>;
  operationId?: string;
}

const jobRes = { 202: S.job };
const conflictRes = { 409: obj({ error: { type: 'string' }, conflict: { type: 'boolean' }, base_rev: {}, rev: {}, plan: S.plan, words: { type: 'array' }, edl: { type: ['object', 'null'] } }) };
const IF_MATCH = 'Optimistic save: send the revision you read as `If-Match: "<rev>"` or `base_rev`; a 409 with the current data and rev means it changed since.';
/** Plan base revision of a request (If-Match or body base_rev), and the body without base_rev. */
const planBase = (req: FastifyRequest) => baseRevOf(req.headers['if-match'], req.body, 'plan') as number | null | undefined;
const fileBase = (req: FastifyRequest) => baseRevOf(req.headers['if-match'], req.body, 'file') as string | null | undefined;
/** optional `X-Reel-Summary` (URI-encoded, e.g. "Moved Hook title to 1.20 s") and `X-Reel-Source` (editor) */
const editMeta = (req: FastifyRequest): { summary?: string; source?: string; client?: string } => {
  const h = (k: string) => {
    const v = req.headers[k];
    return typeof v === 'string' ? v : undefined;
  };
  let summary: string | undefined;
  try {
    summary = h('x-reel-summary') ? decodeURIComponent(h('x-reel-summary')!).slice(0, 300) : undefined;
  } catch {
    summary = h('x-reel-summary')?.slice(0, 300);
  }
  const src = h('x-reel-source');
  const source = src && /^[a-z][a-z0-9_-]{0,20}$/i.test(src) ? src.toLowerCase() : undefined;
  // `X-Reel-Client`: the editor tab that saves; the change event carries it back so that tab skips its own echo
  const cl = h('x-reel-client');
  const client = cl && /^[A-Za-z0-9_-]{4,64}$/.test(cl) ? cl : undefined;
  return { summary: summary || undefined, source, client };
};
const withoutBase = (body: unknown) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  const { base_rev: _b, ...rest } = body as Record<string, unknown>;
  return rest;
};
const P = <T = Record<string, string>>(req: FastifyRequest) => req.params as T;
const B = <T = Record<string, unknown>>(req: FastifyRequest) => (req.body ?? {}) as T;
const Q = <T = Record<string, string>>(req: FastifyRequest) => (req.query ?? {}) as T;

const clipParams = {
  type: 'object',
  properties: { id: { type: 'string' }, clipId: { type: 'string', description: 'clip id (from the plan)' } },
  required: ['id', 'clipId'],
};

export function registerRoutes(app: FastifyInstance, studio: Studio, opts: { chat?: ChatOptions } = {}): void {
  registerUploads(app, studio);
  registerTrimRoutes(app, studio);
  registerSoundtrackRoutes(app, studio);
  const def = (d: Def, handler: Handler) =>
    app.route({
      method: d.method,
      url: d.url,
      schema: {
        summary: d.summary,
        description: d.description,
        tags: d.tags,
        operationId: d.operationId,
        ...(d.params ? { params: d.params } : {}),
        ...(d.query ? { querystring: d.query } : {}),
        ...(d.body ? { body: d.body } : {}),
      },
      config: { openapi: { responses: d.responses } },
      handler,
    });

  // ---------- system ----------
  def(
    {
      method: 'GET',
      url: '/api/health',
      summary: 'Server and engine status',
      tags: ['system'],
      operationId: 'health',
      query: obj({ doctor: { type: 'string', description: '1 = run the engine doctor now and wait for it' } }),
      responses: { 200: obj({ ok: { type: 'boolean' }, engine: { type: 'object' } }) },
    },
    (req) => studio.health(Q(req).doctor === '1' && isAdminCall(req), Q(req).engine === '1' && isAdminCall(req)),
  );
  def(
    {
      method: 'GET',
      url: '/api/catalog',
      summary: 'Effect catalog and templates',
      description: 'Every effect (name, category, default lane, params with types and defaults) and every template.',
      tags: ['catalog'],
      operationId: 'getCatalog',
      query: obj({ refresh: { type: 'string', description: '1 = ask the engine again' } }),
      responses: { 200: obj({ effects: { type: 'array', items: S.effectSpec }, templates: { type: 'array' }, source: { type: 'string' } }) },
    },
    (req) => studio.catalog.get(Q(req).refresh === '1' && isAdminCall(req)),
  );

  const fxThumbIndex = obj({
    ready: { type: 'boolean' },
    running: { type: 'boolean' },
    pending: { type: 'number', description: 'loops still to make' },
    progress: { type: ['object', 'null'] },
    w: { type: ['number', 'null'] },
    h: { type: ['number', 'null'] },
    fps: { type: ['number', 'null'] },
    sample: { type: ['string', 'null'] },
    entries: { type: 'object', description: 'key ("fx" or "fx__preset") -> {url}' },
    failed: { type: 'array', items: { type: 'string' } },
    error: { type: ['string', 'null'] },
  });
  def(
    {
      method: 'GET',
      url: '/api/fx-thumbs',
      summary: 'Looping effect previews (index)',
      description: 'Short muted MP4 loops of every effect (and of the presets the editor asked for), rendered by the engine in the background while no other job runs.',
      tags: ['catalog'],
      operationId: 'getFxThumbs',
      responses: { 200: fxThumbIndex },
    },
    () => studio.fxThumbs.index(),
  );
  def(
    {
      method: 'POST',
      url: '/api/fx-thumbs/want',
      summary: 'Ask for effect / preset loops',
      description: 'Keys the editor cannot draw live ("fx" or "fx__presetId"); missing ones are generated next, below normal priority, when no other job runs.',
      tags: ['catalog'],
      operationId: 'wantFxThumbs',
      body: obj({ keys: { type: 'array', items: { type: 'string' }, maxItems: 2000 }, project: { type: 'string' } }, ['keys']),
      responses: { 200: fxThumbIndex },
    },
    (req) => studio.fxThumbs.addWant(B(req).keys, B(req).project),
  );
  def(
    {
      method: ['GET', 'HEAD'],
      url: '/api/fx-thumbs/file/:sub/:name',
      summary: 'One effect loop (MP4)',
      tags: ['catalog'],
      operationId: 'getFxThumbFile',
      params: { type: 'object', properties: { sub: { type: 'string' }, name: { type: 'string' } }, required: ['sub', 'name'] },
    },
    (req, reply) => sendFile(req, reply, studio.fxThumbs.file(P(req).sub!, P(req).name!), 'public, max-age=86400'),
  );
  def(
    { method: 'GET', url: '/api/export/presets', summary: 'Export presets', tags: ['export'], operationId: 'listExportPresets', responses: { 200: { type: 'array' } } },
    () => studio.exportPresets(),
  );
  def(
    {
      method: 'GET',
      url: '/api/music',
      summary: 'Music library ranked for a voice-over',
      description: 'From `python -m studio music rank` (cached until the library changes). Higher score = sits better under a voice.',
      tags: ['catalog'],
      operationId: 'listMusic',
      responses: { 200: { type: 'array', items: obj({ file: { type: 'string' }, name: { type: 'string' }, bpm: { type: ['number', 'null'] }, score: { type: ['number', 'null'] } }) } },
    },
    () => studio.listMusic(),
  );
  def(
    {
      method: 'GET',
      url: '/api/videos',
      summary: 'Videos in the media roots (with or without a project)',
      tags: ['projects'],
      operationId: 'listVideos',
      responses: { 200: { type: 'array' } },
    },
    (req) => {
      // every video of the server's media folders: the owner's view, never a tenant's
      if (!isAdminCall(req)) throw new HttpError(403, 'the server\'s video folders are listed to its owner only; upload a video instead');
      return listVideos(studio);
    },
  );

  def(
    {
      method: 'GET',
      url: '/api/formats',
      summary: 'File types the editor accepts',
      description: 'project: videos and audio files a project can start from (audio becomes a voice-over on a generated background); asset: files a project can hold.',
      tags: ['uploads'],
      operationId: 'listFormats',
      responses: { 200: obj({ video: { type: 'array' }, audio: { type: 'array' }, image: { type: 'array' }, project: { type: 'array' }, asset: { type: 'array' } }) },
    },
    () => ({ video: VIDEO_EXT, audio: AUDIO_EXT, image: IMAGE_EXT, project: SOURCE_EXT, asset: [...ASSET_EXT] }),
  );

  // ---------- projects ----------
  def(
    {
      method: 'GET',
      url: '/api/projects',
      summary: 'List projects',
      description: 'Each with `state`: ready | processing (analysis or first cut running, `job`) | failed (`error`: the reason in plain words) | incomplete.',
      tags: ['projects'],
      operationId: 'listProjects',
      responses: { 200: { type: 'array', items: S.projectSummary } },
    },
    () => studio.listProjects(),
  );
  const truthy = (v: unknown) => v === true || v === 1 || v === '1' || v === 'true';
  def(
    {
      method: 'DELETE',
      url: '/api/projects/:id',
      summary: 'Delete a project (to the trash, restorable for 14 days)',
      description:
        'Cancels the jobs of the project and moves its .studio folder to the trash in the server state dir. Options (JSON body or query): ' +
        '`deleteSource` also moves the source video - only when it was uploaded to the server (inside the uploads folder); a file of yours elsewhere is never touched. ' +
        '`deleteFinals` also moves the rendered finals (<name>_<V>_FINAL.mp4) and exports. All or nothing: a file in use (409) leaves everything in place.',
      tags: ['projects'],
      operationId: 'deleteProject',
      params: idParams,
      query: obj({ deleteSource: { type: 'string' }, deleteFinals: { type: 'string' } }),
      responses: { 200: obj({ deleted: { type: 'string' }, trashId: { type: 'string' }, name: { type: 'string' }, items: { type: 'array' } }) },
    },
    (req) => {
      const b = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const q = Q(req);
      return studio.deleteProject(P(req).id!, { deleteSource: truthy(b.deleteSource ?? q.deleteSource), deleteFinals: truthy(b.deleteFinals ?? q.deleteFinals) });
    },
  );
  def(
    {
      method: 'GET',
      url: '/api/projects/:id/delete-preview',
      summary: 'What deleting the project would remove: folder, source (and whether it may be deleted), finals and exports',
      tags: ['projects'],
      operationId: 'deletePreview',
      params: idParams,
    },
    (req) => studio.deletePreview(P(req).id!),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/retry',
      summary: 'Run the analysis and the first cut again (a failed or unfinished project)',
      tags: ['projects'],
      operationId: 'retryProject',
      params: idParams,
      responses: { 202: obj({ id: { type: 'string' }, job: S.job }) },
    },
    async (req, reply) => reply.code(202).send(await studio.retryProject(P(req).id!)),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/transcribe',
      summary: 'Transcribe the voice (words with times, for the transcript, captions and pause cut lines)',
      description:
        'Starts a transcribe job (never automatic on import). The words fill in as pieces are decoded: project events ' +
        'changed:"words", origin:"transcribe"; job progress is seconds of audio decoded. A project already transcribed ' +
        'returns state "done" and no job. Project-scoped: it takes no paths, reads only the own source of the project (never modified) and ' +
        'writes only the transcript of that project (analysis.json / words in its .studio folder).',
      tags: ['projects'],
      operationId: 'transcribeProject',
      params: idParams,
      responses: { 202: obj({ id: { type: 'string' }, job: { type: ['object', 'null'] }, state: { type: 'string', enum: ['running', 'done'] } }) },
    },
    async (req, reply) => reply.code(202).send(await studio.transcribeProject(P(req).id!)),
  );
  const trashParams = { type: 'object', properties: { trashId: { type: 'string', description: 'trash entry id (t-...) or a project id (its newest entry)' } }, required: ['trashId'] };
  def(
    { method: 'GET', url: '/api/trash', summary: 'Recently deleted projects (purged 14 days after deletion)', tags: ['projects'], operationId: 'listTrash', responses: { 200: { type: 'array' } } },
    () => studio.listTrash(),
  );
  def(
    { method: 'POST', url: '/api/trash/:trashId/restore', summary: 'Restore a deleted project (everything goes back where it was)', tags: ['projects'], operationId: 'restoreProject', params: trashParams },
    (req) => studio.restoreProject(P(req).trashId!),
  );
  def(
    { method: 'DELETE', url: '/api/trash/:trashId', summary: 'Delete a trash entry for good', tags: ['projects'], operationId: 'purgeTrash', params: trashParams },
    (req) => studio.purgeTrash(P(req).trashId!),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects',
      summary: 'Create or open a project for a video',
      description: 'A video without a project gets one (analyze + default cut) in a job. An existing project is returned as is.',
      tags: ['projects'],
      operationId: 'openProject',
      body: obj({ source: { type: 'string', description: 'absolute path of the video, or of its .studio folder' } }, ['source']),
      responses: { 200: obj({ id: { type: 'string' }, created: { type: 'boolean' }, job: { type: ['object', 'null'] }, project: S.projectSummary }) },
    },
    async (req, reply) => {
      const r = await studio.openProject(await openTarget(studio, callerOf(req), String(B(req).source)));
      return reply.code(r.job ? 202 : 200).send(r);
    },
  );
  def(
    {
      method: 'GET',
      url: '/api/projects/:id',
      summary: 'Project: plan, edl, timeline, words, analysis summary, media urls',
      tags: ['projects'],
      operationId: 'getProject',
      params: idParams,
      responses: { 200: obj({ id: { type: 'string' }, plan: S.plan, edl: { type: ['object', 'null'] }, timeline: { type: ['object', 'null'] }, words: { type: 'array', items: S.word }, media: { type: 'object' } }) },
    },
    (req) => studio.getProject(P(req).id!),
  );
  def(
    {
      method: 'GET',
      url: '/api/projects/:id/plan',
      summary: 'The plan (clip ids included); the ETag header is its revision',
      tags: ['plan'],
      operationId: 'getPlan',
      params: idParams,
      responses: { 200: S.plan },
    },
    async (req, reply) => {
      const ref = await studio.projects.resolve(P(req).id!);
      const [plan, revs] = await Promise.all([studio.projects.readPlan(ref), studio.projects.revs(ref)]);
      reply.header('ETag', `"${revs.plan ?? 'none'}"`);
      return plan;
    },
  );
  def(
    {
      method: 'PUT',
      url: '/api/projects/:id/plan',
      summary: 'Replace the plan',
      description: `Validates, assigns ids to clips without one, keeps unknown params, writes plan.json atomically and records a history revision. ${IF_MATCH}`,
      tags: ['plan'],
      operationId: 'setPlan',
      params: idParams,
      body: S.plan,
      responses: { 200: obj({ plan: S.plan, rev: { type: ['number', 'null'] }, warnings: { type: 'array' } }), ...conflictRes },
    },
    (req) => {
      const m = editMeta(req);
      return studio.setPlan(P(req).id!, withoutBase(req.body), m.summary, planBase(req), m.source, m.client);
    },
  );
  def(
    {
      method: 'PATCH',
      url: '/api/projects/:id/settings',
      summary: 'Change plan settings (grade, sfx, loudness, ceiling, music, audio)',
      description: 'Merges the given keys into the plan; a null value removes the setting.',
      tags: ['plan'],
      operationId: 'setSettings',
      params: idParams,
      body: obj({ grade: { type: 'string' }, sfx: { type: 'boolean' }, loudness: {}, ceiling: { type: 'number' }, music: {}, audio: {} }),
    },
    (req) => studio.setSettings(P(req).id!, withoutBase(B(req)) as Record<string, unknown>, planBase(req)),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/clips',
      summary: 'Add a clip',
      tags: ['plan'],
      operationId: 'addClip',
      params: idParams,
      body: obj(
        {
          fx: { type: 'string' },
          start: { type: 'number', description: 'seconds, edit time' },
          end: { type: 'number', description: 'seconds, edit time (default: start + the effect default duration)' },
          track: { type: 'string' },
          _label: { type: 'string', description: 'clip name in the timeline (UI only)' },
          enabled: {},
          params: { type: 'object', additionalProperties: true },
        },
        ['fx', 'start'],
      ),
      responses: { 200: obj({ clip: S.clip, rev: { type: ['number', 'null'] } }) },
    },
    (req) => studio.addClip(P(req).id!, B(req) as never, planBase(req)),
  );
  def(
    {
      method: 'PATCH',
      url: '/api/projects/:id/clips/:clipId',
      summary: 'Change a clip (times, lane, _label, enabled, params; a null param removes it)',
      tags: ['plan'],
      operationId: 'updateClip',
      params: clipParams,
      body: obj({ fx: { type: 'string' }, start: { type: 'number' }, end: { type: 'number' }, track: { type: 'string' }, _label: { type: ['string', 'null'] }, enabled: {}, params: { type: 'object', additionalProperties: true } }),
    },
    (req) => studio.updateClip(P(req).id!, P(req).clipId!, B(req) as never, planBase(req)),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/clips/:clipId/move',
      summary: 'Move a clip (keeps its duration unless end is given)',
      tags: ['plan'],
      operationId: 'moveClip',
      params: clipParams,
      body: obj({ start: { type: 'number' }, end: { type: 'number' } }, ['start']),
    },
    (req) => {
      const b = B<{ start: number; end?: number }>(req);
      return studio.moveClip(P(req).id!, P(req).clipId!, b.start, b.end, planBase(req));
    },
  );
  def(
    { method: 'DELETE', url: '/api/projects/:id/clips/:clipId', summary: 'Remove a clip', tags: ['plan'], operationId: 'removeClip', params: clipParams },
    (req) => studio.removeClip(P(req).id!, P(req).clipId!, planBase(req)),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/template',
      summary: 'Insert a template at edit time `at` (every clip offset by at)',
      tags: ['plan'],
      operationId: 'applyTemplate',
      params: idParams,
      body: obj({ name: { type: 'string' }, at: { type: 'number' } }, ['name', 'at']),
    },
    (req) => {
      const b = B<{ name: string; at: number }>(req);
      return studio.applyTemplate(P(req).id!, b.name, b.at, planBase(req));
    },
  );
  // ---------- editing clients: catalog search, validated batch edits, checks, timeline, frames, assets ----------
  const editOp = obj(
    {
      op: { type: 'string', enum: [...OP_TYPES], description: 'add | update | move | remove | swap | preset | add_row | update_row | remove_row' },
      clipId: { type: 'string', description: 'update / move / remove / swap / preset: clip id, or the ref of a clip added earlier in the batch' },
      fx: { type: 'string', description: 'add / swap / update: effect name' },
      start: { type: 'number', description: 'seconds, edit time' },
      end: { type: 'number', description: 'seconds, edit time' },
      track: { type: 'string', description: 'row id (overlay, overlay-2, video-2...), the ref of a row added in the batch, or "new" (a new row of the effect kind on top)' },
      _label: { type: ['string', 'null'] },
      enabled: {},
      params: { type: 'object', additionalProperties: true, description: 'effect params; null removes a key' },
      preset: { type: 'string', description: 'preset id or label' },
      ref: { type: 'string', description: 'add: name later ops can use as clipId; add_row: name later ops can use as track / row' },
      kind: { type: 'string', description: 'add_row: overlay | text | captions | camera | grade | video | audio' },
      row: { type: 'string', description: 'update_row / remove_row: row id or the ref of a row added in the batch' },
      name: { type: 'string', description: 'add_row / update_row: row name' },
      position: { type: 'string', enum: ['top', 'bottom'] },
      to: { type: ['integer', 'string'], description: 'update_row: 0 = top of its group, or top | bottom | up | down' },
      hidden: { type: 'boolean' },
      lock: { type: 'boolean' },
      mute: { type: 'boolean' },
      solo: { type: 'boolean' },
      gain_db: { type: 'number' },
      delete_clips: { type: 'boolean', description: 'remove_row: delete its clips too (undoable)' },
    },
    ['op'],
  );
  def(
    {
      method: 'GET',
      url: '/api/catalog/effects',
      summary: 'Search effects by intent (one line per effect: purpose, when to use, status, lane, param keys)',
      description: '`search` ranks effects for what you want to show ("show comments", "zoom transition"). Rejected effects (the user asked never to use them) are hidden unless named or include_rejected=1.',
      tags: ['catalog'],
      operationId: 'searchEffects',
      query: obj({ search: { type: 'string' }, category: { type: 'string' }, track: { type: 'string' }, status: { type: 'string' }, include_rejected: { type: 'string' } }),
    },
    async (req) => {
      const q = Q(req);
      const cat = await studio.catalog.get();
      return { source: cat.source, effects: searchEffects(cat, { ...q, include_rejected: q.include_rejected === '1' || q.include_rejected === 'true' }) };
    },
  );
  def(
    {
      method: 'GET',
      url: '/api/catalog/effects/:name',
      summary: 'One effect explained: purpose, when to use / avoid, depth, position model, every param (unit, range, options, role), presets, swap targets, an example',
      tags: ['catalog'],
      operationId: 'describeEffect',
      params: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
    },
    async (req) => {
      const r = describeEffect(await studio.catalog.get(), P(req).name!);
      if (!r.effect) throw new HttpError(404, r.problem!.msg, r.problem);
      return r.effect;
    },
  );
  def(
    { method: 'GET', url: '/api/catalog/guide', summary: 'The editing guide (workflow, value formats, editorial rules, examples) and the catalog rules', tags: ['catalog'], operationId: 'getGuide' },
    async () => ({ guide: GUIDE, rules: (await studio.catalog.get().catch(() => null))?.guide ?? null }),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/edits',
      summary: 'Batch of clip edits, validated against the catalog, saved as one revision (one undo step)',
      description:
        'All or nothing: a 400 lists every problem with how to fix it (did you mean, allowed range, options, nearest cut) and nothing is saved. ' +
        `\`dry_run\` only checks; \`force\` keeps unknown params / other lanes / off-cut transitions as warnings; \`snap\` moves near-miss transitions onto the cut. ${IF_MATCH}`,
      tags: ['plan'],
      operationId: 'editClips',
      params: idParams,
      body: obj(
        { ops: { type: 'array', items: editOp, minItems: 1, maxItems: 500 }, dry_run: { type: 'boolean' }, force: { type: 'boolean' }, snap: { type: 'boolean' }, summary: { type: 'string' }, base_rev: { type: ['number', 'null'] } },
        ['ops'],
      ),
      responses: { 200: obj({ ok: { type: 'boolean' }, rev: { type: ['number', 'null'] }, results: { type: 'array' }, clips: { type: 'array', items: S.clip }, warnings: { type: 'array' } }), ...conflictRes },
    },
    (req) => {
      const b = B<{ ops: EditOp[]; dry_run?: boolean; force?: boolean; snap?: boolean; summary?: string }>(req);
      return applyEdits(studio, P(req).id!, b.ops, { dry_run: b.dry_run, force: b.force, snap: b.snap, summary: b.summary ?? editMeta(req).summary, base_rev: planBase(req) });
    },
  );
  def(
    { method: 'GET', url: '/api/projects/:id/check', summary: 'Check the whole edit: invalid params, off-cut transitions, overlapping graphics, rejected effects, cuts without a transition', tags: ['plan'], operationId: 'checkEdit', params: idParams },
    async (req) => withBrandCheck(studio, P(req).id!, await lintProject(studio, P(req).id!)),
  );
  def(
    { method: 'GET', url: '/api/projects/:id/timeline', summary: 'Cut points (with their transition), shots, sentences, lanes and free stretches, in edit time', tags: ['cut'], operationId: 'getTimeline', params: idParams },
    (req) => timelineInfo(studio, P(req).id!),
  );
  def(
    {
      method: 'GET',
      url: '/api/projects/:id/find',
      summary: 'When a word or phrase is said (edit-time matches)',
      tags: ['transcript'],
      operationId: 'findPhrase',
      params: idParams,
      query: obj({ q: { type: 'string' }, max: { type: 'string' } }, ['q']),
    },
    (req) => findPhrase(studio, P(req).id!, String(Q(req).q ?? ''), Math.min(50, Number(Q(req).max ?? 10)) || 10),
  );
  def(
    {
      method: 'GET',
      url: '/api/projects/:id/body',
      summary: "The person's body, hands, protected regions and free zones every 0.2 s of a range (the player's AI view; at most 60 s per call, tracked on first use)",
      tags: ['render'],
      operationId: 'bodyFrames',
      params: idParams,
      query: obj({ from: { type: 'string' }, to: { type: 'string' }, src: { type: 'string', description: 'another video of the project (a media clip file): its own seconds' } }, ['from', 'to']),
    },
    (req) => bodyFrames(studio, P(req).id!, Number(Q(req).from), Number(Q(req).to), typeof Q(req).src === 'string' ? Q(req).src : undefined),
  );
  def(
    {
      method: 'GET',
      url: '/api/projects/:id/key',
      summary: 'A green / blue screen key checked (analyze_key): the screen, an empty frame for a plate, what a chroma-key clip does on a few frames, params to change, a frame | matte sheet url',
      tags: ['render'],
      operationId: 'analyzeKey',
      params: idParams,
      query: obj({ clip: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' }, samples: { type: 'string' } }),
    },
    async (req) => {
      const q = Q(req);
      const n = (k: string) => (q[k] === undefined || q[k] === '' ? undefined : Number(q[k]));
      return (await analyzeKey(studio, P(req).id!, { clip: q.clip ? String(q.clip) : undefined, from: n('from'), to: n('to'), samples: n('samples') })).info;
    },
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/frames',
      summary: 'Frames of the edited video without effects (JPEG urls; "@t" refs for media params)',
      tags: ['render'],
      operationId: 'grabFrames',
      params: idParams,
      body: obj({ times: { type: 'array', items: { type: 'number' }, minItems: 1, maxItems: 8 }, width: { type: 'integer' } }, ['times']),
    },
    async (req) => {
      const b = B<{ times: number[]; width?: number }>(req);
      return (await grabFrames(studio, P(req).id!, b.times, b.width ?? 360)).map(({ t, ref, url }) => ({ t, ref, url }));
    },
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/assets',
      summary: 'Add a file to the project assets from base64 data, a url or a server path (small files; big ones: /api/uploads)',
      tags: ['uploads'],
      operationId: 'addAsset',
      params: idParams,
      body: obj({ name: { type: 'string' }, data: { type: 'string', description: 'base64 or a data: url' }, url: { type: 'string' }, path: { type: 'string' } }),
      responses: { 200: obj({ name: { type: 'string' }, path: { type: 'string' }, url: { type: 'string' }, kind: { type: 'string' }, use: { type: 'string' } }) },
    },
    (req) => addAsset(studio, P(req).id!, B(req) as { name?: string; data?: string; url?: string; path?: string }),
  );
  def(
    { method: 'GET', url: '/api/projects/:id/transcript', summary: 'Edit-time words and sentences', tags: ['transcript'], operationId: 'getTranscript', params: idParams },
    (req) => studio.getTranscript(P(req).id!),
  );
  def(
    {
      method: 'PUT',
      url: '/api/projects/:id/edl',
      summary: 'Replace the kept segments (source time) and re-cut',
      description: `Revision = revs.edl from GET /api/projects/{id}. ${IF_MATCH}`,
      tags: ['cut'],
      operationId: 'setEdl',
      params: idParams,
      body: S.edl,
      responses: { 202: obj({ edl: S.edl, job: S.job }), ...conflictRes },
    },
    async (req, reply) => reply.code(202).send(await studio.setEdl(P(req).id!, withoutBase(req.body), fileBase(req), editMeta(req))),
  );
  def(
    {
      method: 'PUT',
      url: '/api/projects/:id/words',
      summary: 'Replace the corrected words (edit time) that captions read',
      description: `Body: the words array, or {words, base_rev}. Revision = revs.words from GET /api/projects/{id}. ${IF_MATCH}`,
      tags: ['transcript'],
      operationId: 'setWords',
      params: idParams,
      body: { anyOf: [{ type: 'array', items: S.word }, obj({ words: { type: 'array', items: S.word }, base_rev: { type: ['string', 'null'] } }, ['words'])] },
      responses: { 200: obj({ words: { type: 'number' }, file: { type: 'string' }, rev: { type: ['string', 'null'] } }), ...conflictRes },
    },
    (req) => studio.setWords(P(req).id!, req.body, fileBase(req), editMeta(req)),
  );

  // ---------- history ----------
  def(
    {
      method: 'GET',
      url: '/api/projects/:id/history',
      summary: 'Saved revisions of the plan',
      tags: ['history'],
      operationId: 'listHistory',
      params: idParams,
      responses: { 200: { type: 'array', items: obj({ rev: { type: 'number' }, at: { type: 'string' }, summary: { type: 'string' }, source: { type: 'string' } }) } },
    },
    async (req) => (await studio.history(P(req).id!)).revisions,
  );
  def(
    {
      method: 'GET',
      url: '/api/projects/:id/assets',
      summary: 'Files uploaded into the project (B-roll, images, music, LUTs) with paths usable in params',
      tags: ['uploads'],
      operationId: 'listAssets',
      params: idParams,
      responses: { 200: { type: 'array', items: obj({ name: { type: 'string' }, path: { type: 'string' }, url: { type: 'string' }, size: { type: 'number' }, kind: { type: 'string' } }) } },
    },
    (req) => studio.listAssets(P(req).id!),
  );
  registerMediaRoutes(def, studio);
  registerSceneRoutes(def, studio);
  registerReferenceRoutes(def, studio);
  registerControlRoutes(def, studio);
  registerCoverageRoutes(def, studio);
  registerSoundRoutes(def, studio);
  registerListenRoutes(def, studio);
  registerSfxRoutes(def, studio);
  registerEmojiRoutes(def, studio);
  registerChatRoutes(def, studio, opts.chat);
  registerFontRoutes(app, def, studio);

  // ---------- versions ----------
  const versionParams = {
    type: 'object',
    properties: { id: { type: 'string' }, vid: { type: 'string', description: 'version id (a, b, ...)' } },
    required: ['id', 'vid'],
  };
  const versionsRes = { 200: obj({ active: { type: 'string' }, versions: { type: 'array', items: S.version } }) };
  def(
    { method: 'GET', url: '/api/projects/:id/versions', summary: 'Versions of the project (same cut, different plans)', tags: ['versions'], operationId: 'listVersions', params: idParams, responses: versionsRes },
    (req) => studio.listVersions(P(req).id!),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/versions',
      summary: 'Duplicate a version (default: the active one) under a new id; does not switch to it',
      tags: ['versions'],
      operationId: 'createVersion',
      params: idParams,
      body: obj({ name: { type: 'string' }, from: { type: 'string', description: 'version id to copy (default: active)' } }),
      responses: { 201: S.version },
    },
    async (req, reply) => {
      const b = B<{ name?: string; from?: string }>(req);
      return reply.code(201).send(await studio.createVersion(P(req).id!, { name: b.name, from: b.from }));
    },
  );
  def(
    {
      method: 'PATCH',
      url: '/api/projects/:id/versions/:vid',
      summary: 'Rename a version',
      tags: ['versions'],
      operationId: 'renameVersion',
      params: versionParams,
      body: obj({ name: { type: 'string' } }, ['name']),
      responses: { 200: S.version },
    },
    (req) => studio.renameVersion(P(req).id!, P(req).vid!, String(B(req).name ?? '')),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/versions/:vid/activate',
      summary: 'Switch to a version: its plan becomes plan.json (the current one is kept; a history entry is recorded)',
      tags: ['versions'],
      operationId: 'activateVersion',
      params: versionParams,
      responses: { 200: obj({ active: { type: 'string' }, plan: S.plan, rev: { type: ['number', 'null'] } }) },
    },
    (req) => studio.activateVersion(P(req).id!, P(req).vid!),
  );
  def(
    {
      method: 'DELETE',
      url: '/api/projects/:id/versions/:vid',
      summary: 'Delete a version, broken ones included. The active one: another becomes active. The only one: the project starts over with an empty edit (cut and transcript stay). Final videos are kept.',
      tags: ['versions'],
      operationId: 'deleteVersion',
      params: versionParams,
      responses: versionsRes,
    },
    (req) => studio.deleteVersion(P(req).id!, P(req).vid!),
  );

  def(
    {
      method: 'GET',
      url: '/api/projects/:id/waveform',
      summary: 'Audio peaks of the cut (computed once with ffmpeg, cached as waveform.json)',
      tags: ['cut'],
      operationId: 'getWaveform',
      params: idParams,
      responses: { 200: obj({ rate: { type: 'number', description: 'peaks per second' }, peaks: { type: 'array', items: { type: 'number' }, description: '0..1, max |sample| per bin' } }) },
    },
    (req) => studio.waveform(P(req).id!),
  );
  def(
    {
      method: 'GET',
      url: '/api/projects/:id/history/:rev',
      summary: 'The plan of one revision',
      tags: ['history'],
      operationId: 'getRevision',
      params: { type: 'object', properties: { id: { type: 'string' }, rev: { type: 'integer' } }, required: ['id', 'rev'] },
      responses: { 200: S.plan },
    },
    (req) => studio.historyRev(P(req).id!, Number(P(req).rev)),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/revert',
      summary: 'Restore an old revision (as a new revision, so it can be undone)',
      tags: ['history'],
      operationId: 'revert',
      params: idParams,
      body: obj({ rev: { type: 'integer' } }, ['rev']),
    },
    (req) => studio.revert(P(req).id!, Number(B(req).rev)),
  );
  def(
    { method: 'POST', url: '/api/projects/:id/undo', summary: 'Server-side undo (walks the revision history)', tags: ['history'], operationId: 'undo', params: idParams },
    (req) => studio.undo(P(req).id!),
  );
  def(
    { method: 'POST', url: '/api/projects/:id/redo', summary: 'Server-side redo', tags: ['history'], operationId: 'redo', params: idParams },
    (req) => studio.redo(P(req).id!),
  );

  // ---------- renders ----------
  def(
    { method: 'POST', url: '/api/projects/:id/preview', summary: 'Draft preview render (job; a new one cancels the running preview)', tags: ['render'], operationId: 'preview', params: idParams, responses: jobRes },
    async (req, reply) => reply.code(202).send(await studio.preview(P(req).id!)),
  );
  def(
    { method: 'POST', url: '/api/projects/:id/render', summary: 'Final render to <name>_editado_FINAL.mp4 (job)', tags: ['render'], operationId: 'render', params: idParams, responses: jobRes },
    async (req, reply) => reply.code(202).send(await studio.render(P(req).id!)),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/still',
      summary: 'Render one frame at edit time t (waits; returns the image url)',
      description: 'With "async": true it answers 202 with a still job at once; the job result has the url.',
      tags: ['render'],
      operationId: 'still',
      params: idParams,
      body: obj(
        {
          t: { type: 'number', description: 'seconds, edit time' },
          width: { type: 'integer', description: 'image width in pixels (default: the render width)' },
          async: { type: 'boolean', description: 'return a job instead of waiting' },
          player: { type: 'boolean', description: "the editor's player frame: replaces its earlier unfinished request" },
        },
        ['t'],
      ),
      responses: { 200: obj({ url: { type: 'string' }, file: { type: 'string' }, t: { type: 'number' } }), 202: S.job },
    },
    async (req, reply) => {
      const b = B<{ t: number; width?: number; async?: boolean; player?: boolean }>(req);
      if (b.async) return reply.code(202).send((await studio.stillJob(P(req).id!, Number(b.t), b.width, !!b.player)).job);
      return studio.still(P(req).id!, Number(b.t), b.width, !!b.player);
    },
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/export',
      summary: 'Export with a preset and/or options to <source folder>/exports/ (job)',
      tags: ['export'],
      operationId: 'exportVideo',
      params: idParams,
      body: obj({ preset: { type: 'string', description: 'see GET /api/export/presets' }, options: S.exportOptions }),
      responses: jobRes,
    },
    async (req, reply) => {
      const b = B<{ preset?: string; options?: Record<string, unknown> }>(req);
      if (!b.preset && !b.options) throw new HttpError(400, 'give a preset or options');
      return reply.code(202).send(await studio.exportVideo(P(req).id!, b as never));
    },
  );

  // ---------- jobs ----------
  def(
    {
      method: 'GET',
      url: '/api/jobs',
      summary: 'Recent jobs',
      tags: ['jobs'],
      operationId: 'listJobs',
      query: obj({ project: { type: 'string' }, active: { type: 'string', description: '1 = only queued/running' } }),
      responses: { 200: { type: 'array', items: S.job } },
    },
    // the REST API is the owner's (editor, CLI); a tenant-aware server swaps in the request's actor here
    (req) => jobsInScope(callerOf(req), studio.jobs.list({ project: Q(req).project, active: Q(req).active === '1' })),
  );
  def(
    {
      method: 'GET',
      url: '/api/jobs/:jobId',
      summary: 'Job status',
      tags: ['jobs'],
      operationId: 'getJob',
      params: { type: 'object', properties: { jobId: { type: 'string' } }, required: ['jobId'] },
      query: obj({ wait: { type: 'string', description: 'seconds to wait for the job to finish (long poll, max 600)' } }),
      responses: { 200: S.job },
    },
    async (req) => {
      const id = P(req).jobId!;
      const wait = Math.min(600, Number(Q(req).wait ?? 0));
      const j = studio.job(id);
      assertJobInScope(callerOf(req), j);
      if (wait > 0 && j.state !== 'done' && j.state !== 'error') {
        await Promise.race([studio.jobs.wait(id), new Promise((r) => setTimeout(r, wait * 1000))]);
      }
      return studio.job(id);
    },
  );
  def(
    {
      method: 'DELETE',
      url: '/api/jobs/:jobId',
      summary: 'Cancel a job (kills the engine process tree)',
      tags: ['jobs'],
      operationId: 'cancelJob',
      params: { type: 'object', properties: { jobId: { type: 'string' } }, required: ['jobId'] },
    },
    (req) => {
      assertJobInScope(callerOf(req), studio.job(P(req).jobId!));
      return studio.cancelJob(P(req).jobId!);
    },
  );
  def(
    {
      method: 'POST',
      url: '/api/jobs/:jobId/cancel',
      summary: 'Cancel a job (same as DELETE /api/jobs/{jobId})',
      tags: ['jobs'],
      operationId: 'cancelJobPost',
      params: { type: 'object', properties: { jobId: { type: 'string' } }, required: ['jobId'] },
    },
    (req) => {
      assertJobInScope(callerOf(req), studio.job(P(req).jobId!));
      return studio.cancelJob(P(req).jobId!);
    },
  );

  // ---------- media ----------
  def(
    {
      method: ['GET', 'HEAD'],
      url: '/media/:id/*',
      summary: 'Project files with HTTP Range support (cut.mp4, renders/..., @final[/<version>], @thumb/<version>, @sheet/<version>, @source, @exports/<file>)',
      description:
        '`@thumb/<version>`: one JPEG frame (from its final render, else the cut). `@sheet/<version>`: a JPEG strip of 10 frames side by side, evenly ' +
        'spread over the final render (else the cut), each 360 px on its longer side - the dashboard scrubs through it on hover. Both are cached ' +
        'in the server state dir and made again when the video changes.',
      tags: ['media'],
      operationId: 'getMedia',
      params: { type: 'object', properties: { id: { type: 'string' }, '*': { type: 'string' } }, required: ['id'] },
    },
    async (req, reply) => {
      const p = P<{ id: string; '*': string }>(req);
      const ref = await studio.projects.resolve(p.id);
      const rel = (p['*'] ?? '').replace(/^\/+/, '');
      const m = /^@(final|thumb|sheet)(?:\/([^/]+))?$/.exec(rel);
      if (m) {
        const vid = m[2];
        if (vid !== undefined && !isVersionId(vid)) throw new HttpError(400, 'bad version id');
        // the URLs the server hands out name the file's version (?v=mtime): those never change, the browser keeps them
        if (m[1] === 'final') return sendFile(req, reply, await studio.projects.finalFile(ref, vid), versionedCache(req));
        if (!vid) throw new HttpError(400, `use @${m[1]}/<version id>`);
        if (m[1] === 'sheet') return sendFile(req, reply, await studio.sheetFile(ref, vid), versionedCache(req));
        return sendFile(req, reply, await studio.thumbFile(ref, vid), versionedCache(req));
      }
      const file = resolveMediaPath(ref, rel);
      // a file of the project folder, also after its links are resolved (a link never leads out of the project)
      if (!rel.startsWith('@') && !realInside([ref.dir], file)) throw new HttpError(403, 'path outside the project');
      // the project's own JSON documents name files: those paths by their root, like every other response
      if (/\.json$/i.test(file) && !rel.startsWith('@')) {
        if (!(await statOrNull(file))?.isFile()) throw new HttpError(404, 'file not found');
        const doc = await readJson<unknown>(file).catch(() => {
          throw new HttpError(422, 'not a JSON document');
        });
        return reply.header('Cache-Control', 'no-cache').type('application/json; charset=utf-8').send(studio.paths.clientDeep(doc));
      }
      return sendFile(req, reply, file, versionedCache(req));
    },
  );
}

/** Resumable uploads. PATCH bodies are raw bytes streamed to disk (no body parsing, no buffering). */
function registerUploads(app: FastifyInstance, studio: Studio): void {
  const uploadParams = { type: 'object', properties: { uploadId: { type: 'string' } }, required: ['uploadId'] };
  const statusSchema = obj({
    id: { type: 'string' },
    offset: { type: 'number', description: 'bytes received so far' },
    size: { type: 'number' },
    complete: { type: 'boolean' },
    chunk: { type: 'number', description: 'suggested chunk size' },
    result: obj({ path: { type: 'string' }, url: { type: 'string' }, project: { type: 'string' }, job: { type: ['object', 'null'] } }),
  });
  app.route({
    method: 'POST',
    url: '/api/uploads',
    schema: {
      summary: 'Start a resumable upload',
      description:
        'Then send the bytes with PATCH /api/uploads/{uploadId} and `Content-Range: bytes a-b/total` (8 MB chunks). purpose "project" creates a project ' +
        '(analyze + default cut job) when complete; purpose "asset" stores the file in the project assets/ folder and returns a path usable in params.',
      tags: ['uploads'],
      operationId: 'createUpload',
      body: obj(
        {
          name: { type: 'string' },
          size: { type: 'integer' },
          type: { type: 'string' },
          purpose: { type: 'string', enum: ['project', 'asset'] },
          project: { type: 'string', description: 'project id (asset uploads)' },
          sha256: { type: 'string', description: 'optional: verified when complete' },
        },
        ['name', 'size'],
      ),
    } as Record<string, unknown>,
    config: { openapi: { responses: { 201: statusSchema } } },
    handler: async (req, reply) => reply.code(201).send(await studio.uploads.create(B(req))),
  });
  // HEAD is explicit (exposeHeadRoutes is off app-wide)
  app.route({
    method: 'HEAD',
    url: '/api/uploads/:uploadId',
    config: { openapi: { head: true } },
    schema: { summary: 'Current offset (Upload-Offset header) to resume an interrupted upload', tags: ['uploads'], operationId: 'headUpload', params: uploadParams } as Record<string, unknown>,
    handler: async (req, reply) => {
      const s = await studio.uploads.status(P(req).uploadId!);
      return reply.header('Upload-Offset', String(s.offset)).header('Upload-Length', String(s.size)).header('Cache-Control', 'no-store').code(200).send();
    },
  });
  app.route({
    method: 'GET',
    url: '/api/uploads/:uploadId',
    schema: { summary: 'Upload status', tags: ['uploads'], operationId: 'getUpload', params: uploadParams } as Record<string, unknown>,
    config: { openapi: { responses: { 200: statusSchema } } },
    handler: (req) => studio.uploads.status(P(req).uploadId!),
  });
  app.route({
    method: 'DELETE',
    url: '/api/uploads/:uploadId',
    schema: { summary: 'Abort an upload (deletes the partial file)', tags: ['uploads'], operationId: 'abortUpload', params: uploadParams } as Record<string, unknown>,
    handler: async (req) => ({ aborted: await studio.uploads.abort(P(req).uploadId!) }),
  });
  void app.register(async (raw) => {
    // the chunk is read from the request stream itself
    raw.removeAllContentTypeParsers();
    raw.addContentTypeParser('*', (_req, _payload, done) => done(null));
    raw.route({
      method: 'PATCH',
      url: '/api/uploads/:uploadId',
      schema: {
        summary: 'Send a chunk: raw bytes with Content-Range: bytes a-b/total (a must equal the current offset)',
        tags: ['uploads'],
        operationId: 'uploadChunk',
        params: uploadParams,
      } as Record<string, unknown>,
      config: { openapi: { responses: { 200: statusSchema } } },
      handler: (req) => studio.uploads.append(P(req).uploadId!, req.headers['content-range'], req.raw),
    });
  });
}

async function listVideos(studio: Studio) {
  const out: { path: string; name: string; size: number; project: string | null }[] = [];
  const projects = new Map((await studio.projects.scan()).map((r) => [path.join(path.dirname(r.dir), r.stem).toLowerCase(), r.id]));
  const walk = async (dir: string, depth: number) => {
    let entries: import('node:fs').Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (depth < 3 && !e.name.startsWith('.') && !/\.studio$/i.test(e.name) && e.name !== 'exports' && e.name !== 'node_modules') await walk(full, depth + 1);
      } else if (VIDEO_EXT.includes(path.extname(e.name).toLowerCase()) && !/_(editado|[A-Z0-9]{1,4})_FINAL\./i.test(e.name) && !/\.(rendering|part)\.\w+$/i.test(e.name)) {
        const st = await fs.stat(full).catch(() => null);
        const key = path.join(dir, path.basename(e.name, path.extname(e.name))).toLowerCase();
        out.push({ path: full, name: e.name, size: st?.size ?? 0, project: projects.get(key) ?? null });
      }
    }
  };
  for (const r of studio.cfg.mediaRoots) await walk(r, 0);
  return out;
}

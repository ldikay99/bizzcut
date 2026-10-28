import type { FastifyInstance, FastifyReply, FastifyRequest, HTTPMethods } from 'fastify';
import type { Studio } from '../services/studio.js';
import { HttpError } from '../types.js';
import { resolveMediaPath, sendFile } from './media.js';
import { idParams, obj, S } from './schemas.js';
import { VIDEO_EXT } from '../services/projects.js';
import { promises as fs } from 'node:fs';
import path from 'node:path';

type Handler = (req: FastifyRequest, reply: FastifyReply) => unknown;

interface Def {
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
const P = <T = Record<string, string>>(req: FastifyRequest) => req.params as T;
const B = <T = Record<string, unknown>>(req: FastifyRequest) => (req.body ?? {}) as T;
const Q = <T = Record<string, string>>(req: FastifyRequest) => (req.query ?? {}) as T;

const clipParams = {
  type: 'object',
  properties: { id: { type: 'string' }, clipId: { type: 'string', description: 'clip id (from the plan)' } },
  required: ['id', 'clipId'],
};

export function registerRoutes(app: FastifyInstance, studio: Studio): void {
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
    (req) => studio.health(Q(req).doctor === '1'),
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
    (req) => studio.catalog.get(Q(req).refresh === '1'),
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
    () => listVideos(studio),
  );

  // ---------- projects ----------
  def(
    { method: 'GET', url: '/api/projects', summary: 'List projects', tags: ['projects'], operationId: 'listProjects', responses: { 200: { type: 'array', items: S.projectSummary } } },
    () => studio.listProjects(),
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
      const r = await studio.openProject(String(B(req).source));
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
    { method: 'GET', url: '/api/projects/:id/plan', summary: 'The plan (clip ids included)', tags: ['plan'], operationId: 'getPlan', params: idParams, responses: { 200: S.plan } },
    (req) => studio.getPlan(P(req).id!),
  );
  def(
    {
      method: 'PUT',
      url: '/api/projects/:id/plan',
      summary: 'Replace the plan',
      description: 'Validates, assigns ids to clips without one, keeps unknown params, writes plan.json atomically and records a history revision.',
      tags: ['plan'],
      operationId: 'setPlan',
      params: idParams,
      body: S.plan,
      responses: { 200: obj({ plan: S.plan, rev: { type: ['number', 'null'] }, warnings: { type: 'array' } }) },
    },
    (req) => studio.setPlan(P(req).id!, req.body),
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
    (req) => studio.setSettings(P(req).id!, B(req)),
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
    (req) => studio.addClip(P(req).id!, B(req) as never),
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
    (req) => studio.updateClip(P(req).id!, P(req).clipId!, B(req) as never),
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
      return studio.moveClip(P(req).id!, P(req).clipId!, b.start, b.end);
    },
  );
  def(
    { method: 'DELETE', url: '/api/projects/:id/clips/:clipId', summary: 'Remove a clip', tags: ['plan'], operationId: 'removeClip', params: clipParams },
    (req) => studio.removeClip(P(req).id!, P(req).clipId!),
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
      return studio.applyTemplate(P(req).id!, b.name, b.at);
    },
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
      tags: ['cut'],
      operationId: 'setEdl',
      params: idParams,
      body: S.edl,
      responses: { 202: obj({ edl: S.edl, job: S.job }) },
    },
    async (req, reply) => reply.code(202).send(await studio.setEdl(P(req).id!, req.body)),
  );
  def(
    {
      method: 'PUT',
      url: '/api/projects/:id/words',
      summary: 'Replace the corrected words (edit time) that captions read',
      tags: ['transcript'],
      operationId: 'setWords',
      params: idParams,
      body: { type: 'array', items: S.word },
    },
    (req) => studio.setWords(P(req).id!, req.body),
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
        },
        ['t'],
      ),
      responses: { 200: obj({ url: { type: 'string' }, file: { type: 'string' }, t: { type: 'number' } }), 202: S.job },
    },
    async (req, reply) => {
      const b = B<{ t: number; width?: number; async?: boolean }>(req);
      if (b.async) return reply.code(202).send((await studio.stillJob(P(req).id!, Number(b.t), b.width)).job);
      return studio.still(P(req).id!, Number(b.t), b.width);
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
    (req) => studio.jobs.list({ project: Q(req).project, active: Q(req).active === '1' }),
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
    (req) => studio.cancelJob(P(req).jobId!),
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
    (req) => studio.cancelJob(P(req).jobId!),
  );

  // ---------- media ----------
  def(
    {
      method: ['GET', 'HEAD'],
      url: '/media/:id/*',
      summary: 'Project files with HTTP Range support (cut.mp4, renders/..., @final, @source, @exports/<file>)',
      tags: ['media'],
      operationId: 'getMedia',
      params: { type: 'object', properties: { id: { type: 'string' }, '*': { type: 'string' } }, required: ['id'] },
    },
    async (req, reply) => {
      const p = P<{ id: string; '*': string }>(req);
      const ref = await studio.projects.resolve(p.id);
      return sendFile(req, reply, resolveMediaPath(ref, p['*']));
    },
  );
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
      } else if (VIDEO_EXT.includes(path.extname(e.name).toLowerCase()) && !/_editado_FINAL\./i.test(e.name)) {
        const st = await fs.stat(full).catch(() => null);
        const key = path.join(dir, path.basename(e.name, path.extname(e.name))).toLowerCase();
        out.push({ path: full, name: e.name, size: st?.size ?? 0, project: projects.get(key) ?? null });
      }
    }
  };
  for (const r of studio.cfg.mediaRoots) await walk(r, 0);
  return out;
}

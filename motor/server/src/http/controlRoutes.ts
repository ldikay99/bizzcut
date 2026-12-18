// REST doors of control by path, the timeline gestures, retakes, highlights and styles - the same services the MCP
// tools use (describe_item, set_params, ripple_delete_clips, trim_clip, find_retakes, cut_retakes, find_highlights,
// measure_style, style_from_project, list / get / update / delete_style, apply_style). Callers act as themselves:
// a tenant reaches its own projects and styles only, and its media stays inside the project.
import type { FastifyRequest } from 'fastify';
import { callerOf } from './auth.js';
import type { Studio } from '../services/studio.js';
import { describeItem, setParams } from '../services/control.js';
import { rippleDeleteClips, trimClip } from '../services/clipEdits.js';
import { findRetakes, retakeCuts, type FindOptions } from '../services/retakes.js';
import { findHighlights } from '../services/highlights.js';
import { applyStyle, measureStyle, styleFromProject, styleStore, styleSummary, updateStyle, type ApplyOptions } from '../services/styles.js';
import { mediaScope, type Actor } from '../services/scope.js';
import { listPieces, trimEdit } from '../services/trim.js';
import { HttpError } from '../types.js';
import { idParams, obj } from './schemas.js';
import type { Def, Handler } from './routes.js';

const P = (req: FastifyRequest) => req.params as Record<string, string>;
const B = <T>(req: FastifyRequest) => (req.body ?? {}) as T;
const Q = (req: FastifyRequest) => (req.query ?? {}) as Record<string, string | undefined>;
const styleParams = { type: 'object', properties: { style: { type: 'string' } }, required: ['style'] };
const list = (v: string | undefined) => (v ? v.split(',').map((x) => x.trim()).filter(Boolean) : undefined);

async function rules(studio: Studio, actor: Actor, id: string) {
  const m = await mediaScope(studio, actor, await studio.projects.resolve(id));
  return {
    media: m ? (plan: Parameters<typeof m.plan>[0], touched: string[]) => m.plan(plan, touched) : undefined,
    inProject: async (o: unknown) => {
      const problems = m?.object(o, '') ?? [];
      if (problems.length) throw new HttpError(400, `${problems.length} problem${problems.length === 1 ? '' : 's'}, nothing was saved:\n${problems.map((p) => `${p.path}: ${p.msg}`).join('\n')}`, { errors: problems });
    },
  };
}

export function registerControlRoutes(def: (d: Def, h: Handler) => unknown, studio: Studio): void {
  def(
    { method: 'GET', url: '/api/projects/:id/items', summary: 'Every editable value of an item (describe_item): ?item= project | <clipId> | rows.<id> | settings | framing | music | audio | beds | pieces[.<n>] | words.<i> | export', tags: ['control'], operationId: 'describeItem', params: idParams, query: obj({ item: { type: 'string' } }) },
    (req) => describeItem(studio, P(req).id!, Q(req).item),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/params',
      summary: 'Change any values by path in one undo step (set_params): {set: {path: value}, ops?, dry_run?, force?, snap?, summary?, base_rev?}',
      description: 'Plan paths are one plan revision, pieces one cut revision, words one words revision. 400 lists every problem with how to fix it; nothing is saved.',
      tags: ['control'],
      operationId: 'setParams',
      params: idParams,
      body: obj({ set: {}, ops: { type: 'array' }, dry_run: { type: 'boolean' }, force: { type: 'boolean' }, snap: { type: 'boolean' }, summary: { type: 'string' }, base_rev: { type: ['integer', 'null'] } }),
    },
    async (req) => {
      const id = P(req).id!;
      const b = B<Parameters<typeof setParams>[2]>(req);
      return setParams(studio, id, { ...b, set: b.set ?? {}, ...(await rules(studio, callerOf(req), id)) });
    },
  );
  def(
    { method: 'POST', url: '/api/projects/:id/clips/ripple-delete', summary: 'Delete clips and close up their rows (ripple_delete_clips)', tags: ['control'], operationId: 'rippleDeleteClips', params: idParams, body: obj({ clipIds: { type: 'array', items: { type: 'string' } }, dry_run: { type: 'boolean' } }) },
    async (req) => {
      const id = P(req).id!;
      const b = B<{ clipIds?: string[]; dry_run?: boolean }>(req);
      return rippleDeleteClips(studio, id, b.clipIds ?? [], { dry_run: b.dry_run, ...(await rules(studio, callerOf(req), id)) });
    },
  );
  def(
    { method: 'POST', url: '/api/projects/:id/clips/trim', summary: 'Trim, ripple trim or roll a clip edge (trim_clip)', tags: ['control'], operationId: 'trimClip', params: idParams, body: obj({ clipId: { type: 'string' }, edge: { type: 'string' }, to: { type: 'number' }, mode: { type: 'string' }, dry_run: { type: 'boolean' } }) },
    async (req) => {
      const id = P(req).id!;
      const { dry_run, ...b } = B<{ clipId: string; edge: 'start' | 'end'; to: number; mode?: 'trim' | 'ripple' | 'roll'; dry_run?: boolean }>(req);
      return trimClip(studio, id, b, { dry_run, ...(await rules(studio, callerOf(req), id)) });
    },
  );
  const findOpts = (q: Record<string, string | undefined>): FindOptions => ({ keep_fillers: q.keep_fillers === '1' || q.keep_fillers === 'true', extra_fillers: list(q.extra_fillers), extra_meta: list(q.extra_meta), extra_hesitations: list(q.extra_hesitations) });
  def(
    {
      method: 'GET',
      url: '/api/projects/:id/retakes',
      summary: 'Retakes, false starts, fillers, talking to yourself and alternate hooks as suggested cuts (find_retakes); nothing is cut',
      tags: ['control'],
      operationId: 'findRetakes',
      params: idParams,
      query: obj({ keep_fillers: { type: 'string' }, extra_fillers: { type: 'string', description: 'comma separated' }, extra_meta: { type: 'string' }, extra_hesitations: { type: 'string' }, kinds: { type: 'string' } }),
    },
    (req) => findRetakes(studio, P(req).id!, { ...findOpts(Q(req)), kinds: list(Q(req).kinds) as never }),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/retakes/cut',
      summary: 'Cut the chosen retake candidates (cut_retakes): mode suggest (default) shows the joins, apply cuts them in one undo step',
      tags: ['control'],
      operationId: 'cutRetakes',
      params: idParams,
      body: obj({ ids: { type: 'array', items: { type: 'string' } }, mode: { type: 'string' }, keep_fillers: { type: 'boolean' }, extra_fillers: { type: 'array' }, extra_meta: { type: 'array' }, extra_hesitations: { type: 'array' }, remove_orphans: { type: 'boolean' } }),
    },
    async (req) => {
      const id = P(req).id!;
      const { ids, mode, remove_orphans, ...opts } = B<{ ids?: string[]; mode?: string; remove_orphans?: boolean } & FindOptions>(req);
      const cuts = await retakeCuts(studio, id, ids ?? [], opts);
      if (mode !== 'apply') return { applied: false, ...cuts };
      const { duration } = await listPieces(studio, id, { words: false });
      const keep: { start: number; end: number }[] = [];
      let t = 0;
      for (const r of cuts.ranges) {
        if (r.start > t + 1e-3) keep.push({ start: t, end: Math.min(r.start, duration) });
        t = Math.max(t, r.end);
      }
      if (t < duration - 1e-3) keep.push({ start: t, end: duration });
      const r = await trimEdit(studio, id, { op: 'keep_only', ranges: keep, remove_orphans }, { source: 'api' });
      return { applied: true, ranges: cuts.ranges, joins: cuts.joins, removed_seconds: r.removed_seconds, rev: r.rev, job: r.job };
    },
  );
  def(
    { method: 'GET', url: '/api/projects/:id/highlights', summary: 'The best moments of a long video for shorts (find_highlights): ?min=&max=&count=', tags: ['control'], operationId: 'findHighlights', params: idParams, query: obj({ min: { type: 'number' }, max: { type: 'number' }, count: { type: 'integer' }, context_openers: { type: 'string' } }) },
    (req) => findHighlights(studio, P(req).id!, { min: Q(req).min ? Number(Q(req).min) : undefined, max: Q(req).max ? Number(Q(req).max) : undefined, count: Q(req).count ? Number(Q(req).count) : undefined, context_openers: list(Q(req).context_openers) }),
  );

  // styles: per user (the caller's owner)
  def({ method: 'GET', url: '/api/styles', summary: 'Your editing styles (list_styles)', tags: ['styles'], operationId: 'listStyles' }, async (req) => ({ styles: (await styleStore(studio).list(callerOf(req).owner)).map(styleSummary) }));
  def({ method: 'GET', url: '/api/styles/:style', summary: 'One style with every number (get_style)', tags: ['styles'], operationId: 'getStyle', params: styleParams }, (req) => styleStore(studio).get(callerOf(req).owner, P(req).style!));
  def(
    { method: 'PATCH', url: '/api/styles/:style', summary: 'Correct a style or teach it rules (update_style)', tags: ['styles'], operationId: 'updateStyle', params: styleParams, body: obj({ name: { type: 'string' }, set: { type: 'object' }, transitions_mix: { type: 'object' }, add_rules: { type: 'array' }, remove_rules: { type: 'array' } }) },
    (req) => updateStyle(studio, callerOf(req), P(req).style!, B(req)),
  );
  def({ method: 'DELETE', url: '/api/styles/:style', summary: 'Delete a style (delete_style)', tags: ['styles'], operationId: 'deleteStyle', params: styleParams }, async (req) => ({ deleted: await styleStore(studio).remove(callerOf(req).owner, P(req).style!) }));
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/styles/measure',
      summary: 'Measure a style from 3-6 references of one format (measure_style): {name, assets?, refs?, urls?, replace?, wait?}',
      tags: ['styles'],
      operationId: 'measureStyle',
      params: idParams,
      body: obj({ name: { type: 'string' }, assets: { type: 'array' }, refs: { type: 'array' }, urls: { type: 'array' }, replace: { type: 'boolean' }, wait: { type: 'boolean' } }),
    },
    (req) => {
      const { wait, ...b } = B<{ name: string; assets?: string[]; refs?: string[]; urls?: string[]; replace?: boolean; wait?: boolean }>(req);
      return measureStyle(studio, callerOf(req), { id: P(req).id!, ...b }, { wait });
    },
  );
  def(
    { method: 'POST', url: '/api/projects/:id/styles/from-project', summary: 'Keep the style of this edit (style_from_project): {name, replace?}', tags: ['styles'], operationId: 'styleFromProject', params: idParams, body: obj({ name: { type: 'string' }, replace: { type: 'boolean' } }) },
    (req) => {
      const b = B<{ name?: string; replace?: boolean }>(req);
      if (!b.name?.trim()) throw new HttpError(400, 'name: what to call the style');
      return styleFromProject(studio, callerOf(req), P(req).id!, b.name.trim(), { replace: b.replace });
    },
  );
  def(
    { method: 'POST', url: '/api/projects/:id/styles/apply', summary: 'Edit this project in a style (apply_style): {style, parts?, mode?, new_version?}', tags: ['styles'], operationId: 'applyStyle', params: idParams, body: obj({ style: { type: 'string' }, parts: { type: 'array' }, mode: { type: 'string' }, new_version: { type: 'string' } }) },
    async (req) => {
      const id = P(req).id!;
      const { style, ...b } = B<{ style?: string } & ApplyOptions>(req);
      if (!style) throw new HttpError(400, 'style: a style id or name (GET /api/styles)');
      const r = await rules(studio, callerOf(req), id);
      return applyStyle(studio, callerOf(req), id, style, { ...b, media: r.media });
    },
  );
}

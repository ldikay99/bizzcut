import { promises as fs } from 'node:fs';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import { VERSION } from '../services/studio.js';
import { HttpError, type JobInfo } from '../types.js';
import { isEnabled } from '../services/plan.js';
import { addAsset, applyEdits, checkWholePlan, clipsAt, findPhrase, grabFrames, lintProject, OP_TYPES, ROW_ADD_KINDS, timelineInfo, type EditOp, type EditOptions } from '../services/assist.js';
import { rowsView } from '../services/rows.js';
import { assertInScope, assertJobInScope, inScope, mcpActorFor, mediaScope, openTarget, type Actor } from '../services/scope.js';
import { describeEffect, didYouMean, findSpec, presetsOf, pxFields, searchEffects } from '../services/fxcheck.js';
import { GUIDE, INSTRUCTIONS } from './guide.js';
import { MEDIA_TOOL_NAMES, registerMediaTools } from './media.js';
import { registerSceneTools, SCENE_TOOL_NAMES } from './sceneTools.js';
import { KNOWLEDGE_TOOL_NAMES, registerKnowledgeTools } from './knowledgeTools.js';
import { registerPrompts } from './prompts.js';
import { registerSoundTools, SOUND_TOOL_NAMES } from './soundTools.js';
import { LISTEN_TOOL_NAMES, registerListenTools } from './listenTools.js';
import { registerSfxTools, SFX_TOOL_NAMES } from './sfxTools.js';
import { EMOJI_TOOL_NAMES, registerEmojiTools } from './emojiTools.js';
import { REFERENCE_TOOL_NAMES, registerReferenceTools } from './referenceTools.js';
import { BODY_TOOL_NAMES, registerBodyTools } from './bodyTools.js';
import { KEY_TOOL_NAMES, registerKeyTools } from './keyTools.js';
import { OBJECT_TOOL_NAMES, registerObjectTools } from './objectTools.js';
import { isInside } from '../util/fsx.js';
import { registerTrimTools, TRIM_TOOL_NAMES } from './trimTools.js';
import { parseVersion, withVersion } from '../services/versionScope.js';
import { COVERAGE_TOOL_NAMES, registerCoverageTools } from './coverage.js';
import { withBrandCheck } from '../services/brand.js';
import { recordToolCalls, registerVaultTools, toolCallMeta, VAULT_TOOL_NAMES } from './vaultTools.js';
import { runToolsAs } from './actorScope.js';
import { CONTROL_TOOL_NAMES, registerControlTools } from './controlTools.js';

type Extra = {
  _meta?: { progressToken?: string | number };
  signal: AbortSignal;
  sendNotification: (n: { method: 'notifications/progress'; params: { progressToken: string | number; progress: number; total?: number; message?: string } }) => Promise<void>;
};

const TIME = 'seconds in EDIT time (the timeline of the cut video, 0 = first frame of the edit)';

const json = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }] });

function fail(err: unknown): CallToolResult {
  const e = err as HttpError;
  if (e?.body?.conflict) {
    const { base_rev, rev } = e.body;
    return vaultMeta({ isError: true, content: [{ type: 'text', text: `${e.message}\n${JSON.stringify({ conflict: true, base_rev, rev })}` }] }, e);
  }
  // a refused batch already lists every problem (with how to fix it) in its message
  const listed = Array.isArray((e?.details as { errors?: unknown } | undefined)?.errors);
  const details = e?.details && !listed ? `\n${JSON.stringify(e.details, null, 1)}` : '';
  return vaultMeta({ isError: true, content: [{ type: 'text', text: `${e?.message ?? String(err)}${details}` }] }, e);
}

/** the status and the param paths of a refused call, for the idea vault (beside the call: never sent to the client) */
function vaultMeta(r: CallToolResult, e: HttpError | undefined): CallToolResult {
  const meta = toolCallMeta.getStore();
  if (meta) {
    const errors = (e?.details as { errors?: { path?: unknown }[] } | undefined)?.errors;
    if (typeof e?.statusCode === 'number') meta.status = e.statusCode;
    if (Array.isArray(errors)) meta.problems = errors.map((p) => String(p?.path ?? '')).filter(Boolean);
  }
  return r;
}

/** Run a tool body, turning service errors into MCP tool errors the model can read and fix. */
const safeTool =
  <A>(fn: (args: A, extra: Extra) => Promise<CallToolResult>) =>
  async (args: A, extra: unknown): Promise<CallToolResult> => {
    try {
      return await fn(args, extra as Extra);
    } catch (err) {
      return fail(err);
    }
  };

const projectId = z.string().describe('project id from list_projects / open_project');
const clipId = z.string().describe('clip id (every clip in get_plan has an "id")');
const params = z
  .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null(), z.record(z.string(), z.array(z.array(z.union([z.number(), z.string()]))))]))
  .describe('effect params as key -> value (see list_effects for each effect\'s params; times inside params are also edit-time seconds; booleans are stored as "1"/"0"); keyframes = {"param": [[t, value, ease], ...]} (or use set_keyframes); font params take a bundled font, any catalogue family ("Roboto:700", search_fonts) or a font of the project ("user:<name>", list_project_fonts) - any language works, missing characters fall back to a font of their script');
const baseRev = z
  .number()
  .int()
  .min(0)
  .nullable()
  .optional()
  .describe('optional: the plan revision you read (get_project "rev"); if the plan changed since, nothing is saved and you get a conflict error - re-read and redo the change');
const fileBaseRev = (what: string) =>
  z.string().nullable().optional().describe(`optional: the ${what} revision you read (get_project "revs.${what}"); a conflict error means it changed since - re-read and redo the change`);
const wait = z.boolean().optional().describe('true = wait until the job finishes (progress is reported as MCP progress notifications); default false returns the job id at once');

/** Wait for a job, forwarding its progress as MCP progress notifications when the client asked for them. */
async function track(studio: Studio, job: JobInfo, extra: Extra, doWait: boolean | undefined): Promise<JobInfo> {
  if (!doWait) return job;
  const token = extra._meta?.progressToken;
  let last = -1;
  const done = studio.jobs.wait(job.id, (j) => {
    if (token === undefined) return;
    const pct = Math.round((j.progress.fraction ?? 0) * 100);
    if (pct === last && !j.progress.msg) return;
    last = pct;
    void extra
      .sendNotification({ method: 'notifications/progress', params: { progressToken: token, progress: pct, total: 100, message: [j.progress.stage, j.progress.msg].filter(Boolean).join(': ') || j.state } })
      .catch(() => undefined);
  });
  const aborted = new Promise<JobInfo>((resolve) => extra.signal.addEventListener('abort', () => resolve(studio.job(job.id)), { once: true }));
  return Promise.race([done, aborted]);
}

function jobView(j: JobInfo) {
  return { jobId: j.id, kind: j.kind, project: j.project, state: j.state, progress: j.progress, result: j.result, error: j.error };
}

/**
 * MCP server exposing the same service layer as the REST API: edits appear live in open editors. Every tool runs as
 * `actor` (services/scope.ts): only projects in its scope, their jobs and trash entries, media inside the project.
 */
export function createMcpServer(studio: Studio, actor: Actor = mcpActorFor(studio.cfg), opts: { via?: 'mcp' | 'chat' } = {}): McpServer {
  const server = new McpServer(
    { name: 'reel-studio', version: VERSION },
    { instructions: INSTRUCTIONS },
  );
  scopeToolsToVersions(server);
  runToolsAs(server, studio, actor);
  // a tool that names a project ("id") only reaches the projects of this session's actor
  const safe = <A>(fn: (args: A, extra: Extra) => Promise<CallToolResult>) =>
    safeTool<A>(async (args, extra) => {
      const pid = (args as { id?: unknown } | undefined)?.id;
      // a project not seen since the start is looked up first, so its tenant is known before the check
      if (typeof pid === 'string') await studio.projects.resolve(pid).catch(() => undefined);
      if (typeof pid === 'string') assertInScope(actor, pid);
      return fn(args, extra);
    });
  /** the media rule of this actor in a project, as the edit checks take it (undefined: no rule) */
  const mediaRule = async (id: string): Promise<EditOptions['media']> => {
    const m = await mediaScope(studio, actor, await studio.projects.resolve(id));
    return m ? (plan, touched) => m.plan(plan, touched) : undefined;
  };
  /** refuse settings / an edl that point at media outside the project */
  const inProject = async (id: string, obj: unknown, where: string) => {
    const m = await mediaScope(studio, actor, await studio.projects.resolve(id));
    const problems = m?.object(obj, where) ?? [];
    if (problems.length) {
      throw new HttpError(400, `${problems.length} problem${problems.length === 1 ? '' : 's'}, nothing was saved:\n${problems.map((p) => `${p.path}: ${p.msg}${p.hint ? ` -> ${p.hint}` : ''}`).join('\n')}`, { errors: problems });
    }
  };

  // ---------- projects ----------
  server.registerTool(
    'list_projects',
    { title: 'List projects', description: 'List every video project (id, name, source video, duration in seconds, last update). Start here to find a project id.', inputSchema: {} },
    safe(async () => json((await studio.listProjects()).filter((p) => inScope(actor, p.id)))),
  );

  server.registerTool(
    'open_project',
    {
      title: 'Open or create a project',
      description:
        'Open a project by id, or the project of a video inside the media folders (absolute path of the video or of its <stem>.studio folder). If the video has no project yet, one is created: ' +
        'the job takes a few seconds (the whole video becomes one piece and can be edited at once); reading the video (silences, shots, ' +
        'cut lines with the dead air marked) and the first cut follow in background jobs, and the words only when asked for (transcribe). ' +
        'Returns the project id and, when created, a job id. Files outside the media folders cannot be opened here: the user uploads them in the editor.',
      inputSchema: { source: z.string().describe('project id, or absolute path of a video (or its .studio folder) inside the media folders'), wait },
    },
    safe(async ({ source, wait: w }: { source: string; wait?: boolean }, extra) => {
      const r = await studio.openProject(await openTarget(studio, actor, source));
      const job = r.job ? await track(studio, r.job, extra, w) : null;
      return json({ id: r.id, created: r.created, project: r.project, job: job ? jobView(job) : null });
    }),
  );

  server.registerTool(
    'delete_project',
    {
      title: 'Delete a project (recoverable)',
      description:
        'Move the edit of a project (its .studio folder) to the trash, restorable with restore_project for 14 days, then purged. Its running jobs are cancelled first. ' +
        'The original video, final renders and exports are never touched (deleting those is done by the user in the editor). Nothing is deleted when a file is in use (the error says which).',
      inputSchema: { id: projectId },
    },
    safe(async ({ id }: { id: string }) => {
      const ref = await studio.projects.resolve(id);
      if (ref.source && isInside(ref.dir, ref.source)) throw new HttpError(409, 'the original video of this project is inside its folder; delete it from the editor');
      // only the project folder: deleteSource / deleteFinals are owner actions of the editor
      return json(await studio.deleteProject(id, {}));
    }),
  );

  server.registerTool(
    'list_trash',
    { title: 'Recently deleted projects', description: 'Deleted projects that can still be restored (trash id, name, when, what was moved, when it expires).', inputSchema: {} },
    safe(async () => json((await studio.listTrash()).filter((m) => inScope(actor, m.projectId)))),
  );

  server.registerTool(
    'restore_project',
    {
      title: 'Restore a deleted project',
      description: 'Put a deleted project (and anything deleted with it) back where it was. Give the trash id from list_trash, or the project id.',
      inputSchema: { trash_id: z.string().describe('trash id (t-...) or the id of the deleted project') },
    },
    safe(async ({ trash_id }: { trash_id: string }) => {
      assertInScope(actor, trash_id.startsWith('t-') ? (await studio.trash.get(trash_id)).projectId : trash_id);
      return json(await studio.restoreProject(trash_id));
    }),
  );

  server.registerTool(
    'retry_project',
    {
      title: 'Retry a failed analysis',
      description: 'Run the analysis and the first cut again for a project whose list_projects state is "failed" or "incomplete".',
      inputSchema: { id: projectId, wait },
    },
    safe(async ({ id, wait: w }: { id: string; wait?: boolean }, extra) => {
      // a retry cancels the project's running cut / transcription: only for an analysis that did not finish
      const p = (await studio.listProjects()).find((x) => x.id === id);
      if (p && (p.state === 'ready' || p.state === 'processing')) {
        throw new Error(`project ${id} is ${p.state}: retry_project is only for a "failed" or "incomplete" analysis (nothing was changed)`);
      }
      const r = await studio.retryProject(id);
      return json({ id: r.id, job: jobView(await track(studio, r.job, extra, w)) });
    }),
  );

  server.registerTool(
    'transcribe',
    {
      title: 'Transcribe the voice',
      description:
        'Transcribe a project (words with times for get_transcript, captions and the pause cut lines). Not done on import: ' +
        'call this before get_transcript / captions on a new project. The words fill in while it runs; a project already ' +
        'transcribed returns state "done" at once. Project-scoped: no paths; it reads only the own source of this project (never modified) and ' +
        'writes only the transcript of this project.',
      inputSchema: { id: projectId, wait },
    },
    safe(async ({ id, wait: w }: { id: string; wait?: boolean }, extra) => {
      const r = await studio.transcribeProject(id);
      return json({ id: r.id, state: r.state, job: r.job ? jobView(await track(studio, r.job, extra, w)) : null });
    }),
  );

  server.registerTool(
    'get_project',
    {
      title: 'Project overview',
      description:
        'Overview of a project: source, duration, the clips on the timeline (id, fx, track = row, start-end), the rows (top to bottom; a higher row draws on top inside its group), cut points, settings, media urls and history state. ' +
        'Use get_plan for the full clip params and get_transcript for the words.',
      inputSchema: { id: projectId },
    },
    safe(async ({ id }: { id: string }) => {
      const p = await studio.getProject(id);
      const { effects, ...settings } = p.plan;
      return json({
        id: p.id,
        name: p.name,
        source: p.source,
        duration: p.timeline?.duration ?? (p.analysis as { duration?: number } | null)?.duration ?? null,
        cuts: p.timeline?.cuts ?? [],
        settings,
        clips: effects.map((c) => ({ id: c.id, fx: c.fx, track: c.track, start: c.start, end: c.end, ...(isEnabled(c) ? {} : { enabled: false }), ...(c._label ? { _label: c._label } : {}) })),
        rows: rowsView(p.plan),
        words: p.words.length,
        wordsSource: p.wordsSource,
        language: (p.analysis as { language?: string } | null)?.language ?? null,
        media: p.media,
        rev: p.rev,
        revs: p.revs,
        version: p.version,
        default_version: p.default,
        /** the default version (older name) */
        active_version: p.default,
        versions: p.versions.map((v) => ({ id: v.id, name: v.name, final: v.final })),
        history: p.history,
      });
    }),
  );

  // ---------- plan ----------
  server.registerTool(
    'get_plan',
    { title: 'Get the plan', description: `The full project document (plan.json): settings and every clip with its params. Clip start/end are ${TIME}.`, inputSchema: { id: projectId } },
    safe(async ({ id }: { id: string }) => json(await studio.getPlan(id))),
  );

  server.registerTool(
    'set_plan',
    {
      title: 'Replace the plan',
      description:
        'Replace the whole plan, checked like edit_clips (every new or changed clip against the catalog; media only "@t", project assets, its own video or the bundled library; all or nothing). ' +
        'Clips without "id" get one. Prefer edit_clips / add_clip / update_clip for small changes. ' +
        `Clip start/end are ${TIME}.`,
      inputSchema: {
        id: projectId,
        plan: z.object({ effects: z.array(z.record(z.string(), z.unknown())) }).passthrough().describe('{"grade","sfx","loudness","music",..., "effects":[{fx,start,end,track?,enabled?,label?, ...params}]}'),
        summary: z.string().optional().describe('short description of the change, shown in the history'),
        force: z.boolean().optional().describe('keep unknown params, another lane or a transition off a cut (reported as warnings instead of errors)'),
        base_rev: baseRev,
      },
    },
    safe(async ({ id, plan, summary, force, base_rev }: { id: string; plan: unknown; summary?: string; force?: boolean; base_rev?: number | null }) => {
      const checked = await checkWholePlan(studio, await studio.projects.resolve(id), plan, { force, media: await mediaRule(id) });
      const r = await studio.setPlan(id, checked.plan, summary, base_rev);
      return json({ rev: r.rev, clips: r.plan.effects.length, ids: r.plan.effects.map((c) => c.id), warnings: [...checked.warnings, ...r.warnings] });
    }),
  );

  const checks = {
    force: z.boolean().optional().describe('keep unknown params, another lane or a transition off a cut (reported as warnings instead of errors)'),
    snap: z.boolean().optional().describe('move a transition that is near but not on a cut exactly onto the nearest cut'),
  };
  const one = async (id: string, op: EditOp, o: { force?: boolean; snap?: boolean; base_rev?: number | null }) => {
    const r = await applyEdits(studio, id, [op], { force: o.force, snap: o.snap, base_rev: o.base_rev, media: await mediaRule(id) });
    // track "new" adds a row first: the clip's result is the one with a clip id
    const res = r.results.find((x) => x.clipId) ?? r.results[0];
    const clip = r.clips.find((c) => c.id === res?.clipId) ?? null;
    return { clip, rev: r.rev ?? null, result: res ?? null, warnings: r.warnings };
  };
  const opSchema = z
    .object({
      op: z.enum(OP_TYPES).describe('add | update | move | remove | swap (another effect, same clip) | preset (a style preset) | add_row | update_row | remove_row'),
      clipId: z.string().optional().describe('update / move / remove / swap / preset: the clip id, or the "ref" of a clip added earlier in this batch'),
      fx: z.string().optional().describe('add / swap / update: effect name (describe_effect)'),
      start: z.number().optional().describe(`add / move / update: start, ${TIME}`),
      end: z.number().optional().describe(`end, ${TIME}; add without end = the effect's default duration; move without end keeps the length`),
      track: z.string().optional().describe("row id (overlay, overlay-2, text, video-2...; list_rows), a ref of a row added in this batch, or \"new\" = a new row of the effect's kind on top of its group (to stack it over what is there); leave it out to use the effect's row"),
      _label: z.string().nullable().optional().describe('clip name in the timeline (UI only); null removes it'),
      enabled: z.boolean().optional().describe('false keeps the clip but does not render it'),
      params: params.optional(),
      preset: z.string().optional().describe('swap / preset: preset id or label (list_presets)'),
      ref: z.string().optional().describe('add: a name later ops of this batch can use as clipId; add_row: a name later ops can use as track / row'),
      kind: z.string().optional().describe(`add_row: ${ROW_ADD_KINDS.join(' | ')}`),
      row: z.string().optional().describe('update_row / remove_row: the row id (list_rows) or the ref of a row added in this batch'),
      name: z.string().optional().describe('add_row / update_row: the row name shown in its header ("" = default)'),
      position: z.enum(['top', 'bottom']).optional().describe('add_row: top of its group (default, draws over the others) or bottom'),
      to: z.union([z.number().int(), z.enum(['top', 'bottom', 'up', 'down'])]).optional().describe("update_row: move the row inside its group (0 = top: draws on top of the group's other rows)"),
      hidden: z.boolean().optional().describe('update_row: not drawn, not rendered'),
      lock: z.boolean().optional().describe('update_row: no edits in the editor'),
      mute: z.boolean().optional().describe('update_row: not rendered'),
      solo: z.boolean().optional().describe('update_row: only soloed rows render'),
      gain_db: z.number().optional().describe('update_row: audio rows'),
      delete_clips: z.boolean().optional().describe('remove_row: also delete the clips on it (undo brings them back)'),
    })
    .passthrough();

  server.registerTool(
    'edit_clips',
    {
      title: 'Edit clips (batch)',
      description:
        'Apply several clip edits at once, checked against the effect catalog and saved as ONE revision (one undo step). ' +
        'ops: {op:"add", fx, start, end?, params?} | {op:"update", clipId, params?/start?/end?/fx?/enabled?/_label?} | {op:"move", clipId, start, end?} (time params like `at` move along) | ' +
        '{op:"remove", clipId} | {op:"swap", clipId, fx, preset?, params?} (keeps timing and content) | {op:"preset", clipId, preset} | ' +
        '{op:"add_row", kind, name?, position?, ref?} | {op:"update_row", row, name?, to?, hidden?, lock?, mute?, solo?} | {op:"remove_row", row, delete_clips?}. ' +
        'Rows: several per kind; inside a group a higher row draws on top. Stack two graphics on purpose by putting one on its own row (track: "new", or add_row + its ref as track). ' +
        `Times are ${TIME}. A param set to null is removed (back to its default). ` +
        'All or nothing: any error saves nothing and every error says how to fix it (did you mean, allowed range, options, nearest cut). Warnings (two graphics at once, a rejected effect, an unusual length) do not block. ' +
        'dry_run: true only checks. Returns what each op did, the changed clips (with ids) and the warnings.',
      inputSchema: {
        id: projectId,
        ops: z.array(opSchema).min(1).max(500),
        dry_run: z.boolean().optional().describe('check the ops, save nothing'),
        ...checks,
        summary: z.string().optional().describe('history line (default: what changed)'),
        base_rev: baseRev,
      },
    },
    safe(async (a: { id: string; ops: unknown[]; dry_run?: boolean; force?: boolean; snap?: boolean; summary?: string; base_rev?: number | null }) =>
      json(await applyEdits(studio, a.id, a.ops as EditOp[], { dry_run: a.dry_run, force: a.force, snap: a.snap, summary: a.summary, base_rev: a.base_rev, media: await mediaRule(a.id) })),
    ),
  );

  server.registerTool(
    'add_clip',
    {
      title: 'Add a clip',
      description:
        `Add one effect clip (checked against the catalog, like edit_clips). start/end are ${TIME}; without end the effect's default duration is used. ` +
        'Transitions: give params.at = the cut time (get_timeline) and the clip is centred on it. Use list_effects / describe_effect for names and params. Returns the new clip with its id.',
      inputSchema: {
        id: projectId,
        fx: z.string().describe('effect name from list_effects, e.g. "captions", "text", "zoom-in", "refs"'),
        start: z.number().min(0).describe(`start, ${TIME}`),
        end: z.number().optional().describe(`end, ${TIME}`),
        track: z.string().optional().describe("row id (overlay, overlay-2, text, video-2...; list_rows), a ref of a row added in this batch, or \"new\" = a new row of the effect's kind on top of its group (to stack it over what is there); leave it out to use the effect's row"),
        _label: z.string().optional().describe('clip name shown in the timeline (UI only, never reaches the effect)'),
        enabled: z.boolean().optional(),
        params: params.optional(),
        ...checks,
        base_rev: baseRev,
      },
    },
    safe(async (a: { id: string; fx: string; start: number; end?: number; track?: string; _label?: string; enabled?: boolean; params?: Record<string, unknown>; force?: boolean; snap?: boolean; base_rev?: number | null }) => {
      const { id, base_rev, force, snap, ...input } = a;
      return json(await one(id, { op: 'add', ...input }, { force, snap, base_rev }));
    }),
  );

  server.registerTool(
    'update_clip',
    {
      title: 'Change a clip',
      description: `Change a clip's params, timeline name (_label), lane, enabled flag or times (${TIME}). Only the given fields change; a param set to null is removed. A new fx swaps the effect (like swap_effect). Checked against the catalog.`,
      inputSchema: {
        id: projectId,
        clipId,
        params: params.optional(),
        start: z.number().min(0).optional(),
        end: z.number().optional(),
        fx: z.string().optional().describe('swap the effect (keeps timing and content params)'),
        track: z.string().optional().describe('move the clip to another row of its group (row id, or "new" = a new row on top)'),
        _label: z.string().nullable().optional().describe('clip name shown in the timeline; null removes it'),
        enabled: z.boolean().optional().describe('false keeps the clip in the project but does not render it'),
        ...checks,
        base_rev: baseRev,
      },
    },
    safe(async (a: { id: string; clipId: string; params?: Record<string, unknown>; start?: number; end?: number; fx?: string; track?: string; _label?: string | null; enabled?: boolean; force?: boolean; snap?: boolean; base_rev?: number | null }) => {
      const { id, clipId: cid, base_rev, force, snap, ...patch } = a;
      return json(await one(id, { op: 'update', clipId: cid, ...patch }, { force, snap, base_rev }));
    }),
  );

  server.registerTool(
    'move_clip',
    {
      title: 'Move a clip',
      description: `Move a clip to a new start (${TIME}). Without end the clip keeps its duration. Absolute time params (a transition's \`at\`, \`times\`, \`ticks\`) move with it.`,
      inputSchema: { id: projectId, clipId, start: z.number().min(0), end: z.number().optional(), ...checks, base_rev: baseRev },
    },
    safe(async ({ id, clipId: cid, start, end, force, snap, base_rev }: { id: string; clipId: string; start: number; end?: number; force?: boolean; snap?: boolean; base_rev?: number | null }) =>
      json(await one(id, { op: 'move', clipId: cid, start, end }, { force, snap, base_rev })),
    ),
  );

  server.registerTool(
    'remove_clip',
    { title: 'Remove a clip', description: 'Delete a clip from the timeline (undo brings it back).', inputSchema: { id: projectId, clipId, base_rev: baseRev } },
    safe(async ({ id, clipId: cid, base_rev }: { id: string; clipId: string; base_rev?: number | null }) => {
      const r = await applyEdits(studio, id, [{ op: 'remove', clipId: cid }], { base_rev });
      return json({ removed: cid, rev: r.rev ?? null });
    }),
  );

  // ---------- rows ----------
  const rowId = z.string().describe('row id from list_rows (e.g. overlay-2)');
  server.registerTool(
    'list_rows',
    {
      title: 'List the rows',
      description:
        'The rows of the timeline, top to bottom: id, kind, name, group, order, clip count, switches (hidden, lock, mute, solo). Several rows per kind (Overlay, Overlay 2...; V2 / A2 for extra video / audio). ' +
        'Stacking: groups render camera, grade, video rows, layers (overlay / text / captions rows), transitions; inside a group a higher row draws on top (rows with the same order share one layer: their clips stack in plan order).',
      inputSchema: { id: projectId },
    },
    safe(async ({ id }: { id: string }) => json({ rows: rowsView(await studio.getPlan(id)) })),
  );

  server.registerTool(
    'add_row',
    {
      title: 'Add a row',
      description: `Add an empty row (one undo step) on top of its group, so what goes on it draws over the group's other rows. Then put clips on it with track = the returned row id. Kinds: ${ROW_ADD_KINDS.join(', ')}. Only this project's edit changes.`,
      inputSchema: { id: projectId, kind: z.string().describe(ROW_ADD_KINDS.join(' | ')), name: z.string().optional().describe('shown in its header'), position: z.enum(['top', 'bottom']).optional(), base_rev: baseRev },
    },
    safe(async ({ id, kind, name, position, base_rev }: { id: string; kind: string; name?: string; position?: 'top' | 'bottom'; base_rev?: number | null }) => {
      const r = await applyEdits(studio, id, [{ op: 'add_row', kind, name, position }], { base_rev });
      return json({ row: r.results[0]?.row ?? null, rev: r.rev ?? null, rows: rowsView(await studio.getPlan(id)) });
    }),
  );

  server.registerTool(
    'update_row',
    {
      title: 'Rename, move or switch a row',
      description:
        'Rename a row, move it inside its group (to: 0 = top / "top" / "bottom" / "up" / "down"; a higher row draws on top) or set its switches (hidden, lock, mute, solo, gain_db). One undo step. ' +
        'Moving a row gives every row of its group its own order. To move a clip to another row use update_clip track.',
      inputSchema: {
        id: projectId,
        row: rowId,
        name: z.string().optional(),
        to: z.union([z.number().int(), z.enum(['top', 'bottom', 'up', 'down'])]).optional(),
        hidden: z.boolean().optional(),
        lock: z.boolean().optional(),
        mute: z.boolean().optional(),
        solo: z.boolean().optional(),
        gain_db: z.number().optional(),
        base_rev: baseRev,
      },
    },
    safe(async ({ id, base_rev, ...a }: { id: string; row: string; name?: string; to?: number | 'top' | 'bottom' | 'up' | 'down'; hidden?: boolean; lock?: boolean; mute?: boolean; solo?: boolean; gain_db?: number; base_rev?: number | null }) => {
      const r = await applyEdits(studio, id, [{ op: 'update_row', ...a }], { base_rev });
      return json({ result: r.results[0] ?? null, rev: r.rev ?? null, rows: rowsView(await studio.getPlan(id)) });
    }),
  );

  server.registerTool(
    'remove_row',
    {
      title: 'Remove a row',
      description:
        'Delete an added row (original rows stay). A row with clips needs delete_clips: true and its clips go with it; it is one revision, so undo (or revert) brings the row and its clips back. Only this project\'s edit changes; source files are never touched.',
      inputSchema: { id: projectId, row: rowId, delete_clips: z.boolean().optional(), base_rev: baseRev },
    },
    safe(async ({ id, row, delete_clips, base_rev }: { id: string; row: string; delete_clips?: boolean; base_rev?: number | null }) => {
      const r = await applyEdits(studio, id, [{ op: 'remove_row', row, delete_clips }], { base_rev });
      return json({ result: r.results[0] ?? null, rev: r.rev ?? null });
    }),
  );

  server.registerTool(
    'swap_effect',
    {
      title: 'Swap the effect of a clip',
      description:
        'Turn a clip into another effect in place, like the editor (e.g. whip -> zoom-through, spotlight -> comment-box): id, timing, enabled, name, opacity / fades and sound keys stay; ' +
        'content (text, title, labels, images, times, at) moves to the param of the new effect with the same meaning, content it cannot use waits in `_kept` and comes back on a later swap; ' +
        'sample content and the old style params are dropped so the new effect starts from its defaults. Titles and overlays trade lanes. Optional preset (list_presets) and params on top. describe_effect "swap_to" lists the targets.',
      inputSchema: { id: projectId, clipId, fx: z.string().describe('the new effect'), preset: z.string().optional(), params: params.optional(), ...checks, base_rev: baseRev },
    },
    safe(async ({ id, clipId: cid, fx, preset, params: ps, force, snap, base_rev }: { id: string; clipId: string; fx: string; preset?: string; params?: Record<string, unknown>; force?: boolean; snap?: boolean; base_rev?: number | null }) =>
      json(await one(id, { op: 'swap', clipId: cid, fx, preset, params: ps }, { force, snap, base_rev })),
    ),
  );

  server.registerTool(
    'apply_preset',
    {
      title: 'Apply a style preset',
      description: "Restyle a clip with one of its effect's presets (list_presets): only the preset's keys change (null = back to the default); timing, text and media stay. Presets of different groups combine (an animation, then a palette).",
      inputSchema: { id: projectId, clipId, preset: z.string().describe('preset id (or its label)'), base_rev: baseRev },
    },
    safe(async ({ id, clipId: cid, preset, base_rev }: { id: string; clipId: string; preset: string; base_rev?: number | null }) => json(await one(id, { op: 'preset', clipId: cid, preset }, { base_rev }))),
  );

  server.registerTool(
    'get_clip',
    {
      title: 'Read a clip',
      description:
        'One clip with every param of its effect: the value it renders with (set on the clip, or the default), unit, range / options and meaning; sizes that are fractions of the frame width also in pixels at 1080 wide (px_at_1080, px_range_at_1080). Use it before changing a clip.',
      inputSchema: { id: projectId, clipId },
    },
    safe(async ({ id, clipId: cid }: { id: string; clipId: string }) => {
      const plan = await studio.getPlan(id);
      const clip = plan.effects.find((c) => c.id === cid);
      if (!clip) {
        const near = didYouMean(cid, plan.effects.map((c) => c.id));
        throw new HttpError(404, `clip ${cid} not found${near.length ? ` - did you mean ${near.join(' or ')}?` : ''} (get_plan lists clip ids)`);
      }
      const { spec } = findSpec(await studio.catalog.get(), clip.fx);
      const ps = (spec?.params ?? []).map((p) => {
        const set = clip[p.key] !== undefined;
        const { label: _l, ...rest } = p;
        return { ...rest, value: set ? clip[p.key] : (p.default ?? null), set, ...pxFields(p, set ? clip[p.key] : undefined) };
      });
      const known = new Set(ps.map((p) => p.key));
      const extra = Object.keys(clip).filter((k) => !['id', 'fx', 'start', 'end', 'track', 'enabled'].includes(k) && !k.startsWith('_') && !known.has(k));
      return json({
        clip,
        effect: spec ? { name: spec.name, label: spec.label, purpose: spec.purpose ?? spec.desc, track: spec.track, status: spec.status ?? 'ok', position: spec.position ?? null, presets: presetsOf(spec).length } : null,
        params: ps,
        ...(extra.length ? { other_keys: Object.fromEntries(extra.map((k) => [k, clip[k]])) } : {}),
      });
    }),
  );

  server.registerTool(
    'check_edit',
    {
      title: 'Check the edit',
      description:
        'Check every clip of the plan against the catalog and the editorial rules: invalid params, transitions off a cut, two graphics at once, captions over text, rejected effects, clips past the end, ' +
        'cuts without a transition, a hook without examples, push / split layouts (refs mode=push, split-headline, broll-split, split-screen, media splits) that leave the face cut off, ' +
        'below 85 % of the height or under the panel (fix with frame_y / frame_zoom / the panel size); with a brand kit, clips and scenes off its palette or fonts (warnings). Run it after editing, then look at stills.',
      inputSchema: { id: projectId },
    },
    safe(async ({ id }: { id: string }) => json(await withBrandCheck(studio, id, await lintProject(studio, id), actor.owner))),
  );

  server.registerTool(
    'set_settings',
    {
      title: 'Project settings',
      description:
        'Change whole-video settings: colour grade, automatic sound design, loudness target, true-peak ceiling, background music, voice audio filters. ' +
        'Only the given keys change; null removes a setting (e.g. music: null removes the music).',
      inputSchema: {
        id: projectId,
        grade: z.enum(['creator', 'cinematic', 'natural', 'none']).optional().describe('whole-video colour look (default none = the footage as shot). Set a look ONLY when the user asks for colour; none takes it off'),
        sfx: z.boolean().optional().describe('automatic sound design on transitions and pop-ups'),
        sfx_bank: z.boolean().optional().describe("the effects' automatic sounds from the sound bank (the same events scenes use) instead of the plain synthesised ones"),
        loudness: z.union([z.enum(['loud', 'social', 'reference']), z.number().max(0)]).optional().describe('loud = -10 LUFS, social = -12, reference = -14, or a LUFS number'),
        ceiling: z.number().max(0).optional().describe('true-peak ceiling in dBTP, e.g. -1'),
        music: z
          .object({ file: z.string().describe('path from list_music, or of an audio file added with add_asset'), under_voice: z.number().optional().describe('LU under the voice (default 9)'), duck: z.number().optional(), carve: z.number().optional() })
          .passthrough()
          .nullable()
          .optional(),
        audio: z.record(z.string(), z.unknown()).nullable().optional().describe('voice filters: denoise, dereverb, eq, deess, compression; music/sfx levels'),
        base_rev: baseRev,
      },
    },
    safe(async (a: { id: string; base_rev?: number | null } & Record<string, unknown>) => {
      const { id, base_rev, ...settings } = a;
      await inProject(id, settings, '');
      return json(await studio.setSettings(id, settings, base_rev));
    }),
  );

  // ---------- catalog ----------
  server.registerTool(
    'list_effects',
    {
      title: 'List or search effects',
      description:
        'The effect catalog, one line per effect: name, lane (track), category, purpose, when to use / avoid, status (recommended | ok | sparingly | rejected = the user asked never to use it), default duration, param keys. ' +
        'search ranks effects for what you want to show ("show comments", "zoom transition", "subtitulos", "big number"); filter by category (transition, camera, text, cards, social, data, motion, grade, captions, background) or lane. ' +
        'Rejected effects are hidden unless include_rejected or named. Then describe_effect for the params.',
      inputSchema: {
        search: z.string().optional().describe('what you want to show, in words'),
        category: z.string().optional(),
        track: z.string().optional().describe('lane: camera, grade, overlay, text, captions, transitions'),
        status: z.enum(['recommended', 'ok', 'sparingly', 'rejected']).optional(),
        include_rejected: z.boolean().optional(),
      },
    },
    safe(async (q: { search?: string; category?: string; track?: string; status?: string; include_rejected?: boolean }) => {
      const cat = await studio.catalog.get();
      const effects = searchEffects(cat, q);
      return json({
        source: cat.source,
        categories: [...new Set(cat.effects.map((e) => e.category))].sort(),
        count: effects.length,
        effects,
        ...(q.search && !effects.length ? { hint: 'nothing matched: try other words, or list_effects with a category' } : {}),
      });
    }),
  );

  server.registerTool(
    'describe_effect',
    {
      title: 'Describe an effect',
      description:
        'Everything about one effect: what it is for, when to use and avoid it, status, where it draws relative to the person (depth: behind | front | mixed | full-frame | camera | cut), ' +
        'how to position it (position.model + params), typical duration, media inputs and their format, every param (type, unit, min / max, default, options with meaning, role: content | style | position | timing | media; sizes are fractions of the frame width, also given in pixels at 1080 wide: size 0.1 = 108 px), ' +
        'generic params every clip takes (opacity, fade_in, fade_out, keyframes, sfx), its style presets, effects it can be swapped to, and a working example clip.',
      inputSchema: { name: z.string().describe('effect name, e.g. "text", "zoom-in", "messages"') },
    },
    safe(async ({ name }: { name: string }) => {
      const r = describeEffect(await studio.catalog.get(), name);
      if (!r.effect) throw new HttpError(404, `${r.problem!.msg}${r.problem!.hint ? ` (${r.problem!.hint})` : ''}`);
      return json(r.effect);
    }),
  );

  server.registerTool(
    'list_presets',
    {
      title: 'Style presets of an effect',
      description:
        'Named looks of an effect ({id, label, group, params}); groups: Looks (everything at once), Animations, Styles, Colours, Fonts, Shapes, Drawings, Directions, Layout, Sizes, Labels. Apply with apply_preset or an edit_clips "preset" op.',
      inputSchema: { fx: z.string().describe('effect name'), group: z.string().optional().describe('only this group') },
    },
    safe(async ({ fx, group }: { fx: string; group?: string }) => {
      const { spec, problem } = findSpec(await studio.catalog.get(), fx);
      if (!spec) throw new HttpError(404, problem!.msg);
      const all = presetsOf(spec);
      const presets = group ? all.filter((p) => p.group.toLowerCase() === group.toLowerCase()) : all;
      return json({ fx: spec.name, groups: [...new Set(all.map((p) => p.group))], presets });
    }),
  );

  server.registerTool(
    'get_guide',
    {
      title: 'How to edit (guide)',
      description:
        "The editing guide: time model, value formats (colours with alpha, media \"@t\"), how to position things, the workflow (read -> choose -> edit -> verify), the user's editorial rules and example tool calls for common requests. Read it once before a first edit.",
      inputSchema: {},
    },
    safe(async () => {
      const cat = await studio.catalog.get().catch(() => null);
      return { content: [{ type: 'text', text: GUIDE }, ...(cat?.guide ? [{ type: 'text' as const, text: `Catalog rules:\n${JSON.stringify(cat.guide, null, 1)}` }] : [])] };
    }),
  );

  server.registerTool(
    'list_templates',
    { title: 'List templates', description: 'Reusable groups of clips with relative times (insert with apply_template).', inputSchema: {} },
    safe(async () => json(await studio.listTemplates())),
  );

  server.registerTool(
    'apply_template',
    {
      title: 'Insert a template',
      description: `Insert every clip of a template, offset so the template starts at "at" (${TIME}).`,
      inputSchema: { id: projectId, name: z.string(), at: z.number().min(0), base_rev: baseRev },
    },
    safe(async ({ id, name, at, base_rev }: { id: string; name: string; at: number; base_rev?: number | null }) => json(await studio.applyTemplate(id, name, at, base_rev))),
  );

  server.registerTool(
    'list_music',
    { title: 'List music', description: 'Music library ranked for sitting under a voice-over: file (absolute path for set_settings music.file), name, bpm, score (higher fits better). The first call analyses the library and can take a while.', inputSchema: {} },
    safe(async () => json(await studio.listMusic())),
  );

  // ---------- transcript, words, edl ----------
  server.registerTool(
    'get_transcript',
    {
      title: 'Transcript',
      description:
        `What is said and when: sentences and words with start/end in ${TIME}. Use it to place clips on words ` +
        '(e.g. a lean-in on a key word, a transition at a cut, captions over a sentence).',
      inputSchema: { id: projectId, words: z.boolean().optional().describe('include every word (default true)') },
    },
    safe(async ({ id, words }: { id: string; words?: boolean }) => {
      const t = await studio.getTranscript(id);
      return json(words === false ? { ...t, words: undefined } : t);
    }),
  );

  server.registerTool(
    'find_phrase',
    {
      title: 'Find when something is said',
      description: `Where a word or phrase is said: start / end (${TIME}) of each match with the words around it (case, accents and punctuation ignored, near spellings count). Use it to put a clip exactly on a line.`,
      inputSchema: { id: projectId, text: z.string().min(1).describe('word or phrase'), max: z.number().int().min(1).max(50).optional().describe('most matches (default 10)') },
    },
    safe(async ({ id, text: q, max }: { id: string; text: string; max?: number }) => json(await findPhrase(studio, id, q, max))),
  );

  server.registerTool(
    'get_timeline',
    {
      title: 'Timeline: cuts, shots, free space',
      description:
        `The structure of the edit (${TIME}): duration, every cut point with the transition on it (or null), shots with what is said, sentences, the clips of each row, the rows (top to bottom), ` +
        'and the stretches with no graphic on screen (where captions or a new graphic can go). Read it before placing transitions or graphics.',
      inputSchema: { id: projectId },
    },
    safe(async ({ id }: { id: string }) => json(await timelineInfo(studio, id))),
  );

  server.registerTool(
    'set_words',
    {
      title: 'Correct the words',
      description: `Replace the corrected words captions read (words_out.json): [{w, s, e}] with s/e in ${TIME}. Use it to fix spelling or timing of captions.`,
      inputSchema: { id: projectId, words: z.array(z.object({ w: z.string().max(200), s: z.number(), e: z.number() }).passthrough()).max(200_000), base_rev: fileBaseRev('words') },
    },
    safe(async ({ id, words, base_rev }: { id: string; words: unknown[]; base_rev?: string | null }) => json(await studio.setWords(id, words, base_rev))),
  );

  server.registerTool(
    'set_edl',
    {
      title: 'Change the cut',
      description:
        'Set which parts of the RAW SOURCE video are kept (seconds in SOURCE time, not edit time), in edit order, and re-cut the video (a job). ' +
        'Every segment replaces the whole edl: send back gap_before / audio_offset / gain_db / mute_audio of the pieces that have them (list_pieces) or they are lost. ' +
        'Clip times of the plan are edit time, so after a re-cut check them against the new transcript. To change a few pieces prefer the trim tools.',
      inputSchema: {
        id: projectId,
        segments: z
          .array(
            z
              .object({
                start: z.number().min(0),
                end: z.number(),
                gap_before: z.number().min(0).optional().describe('empty edit time (black, silence) before this piece, s'),
                audio_offset: z.number().optional().describe('voice against the picture, s (+ = later)'),
                gain_db: z.number().optional().describe('voice gain of this piece, dB'),
                mute_audio: z.boolean().optional().describe('silence the voice of this piece'),
              })
              .passthrough(),
          )
          .min(1)
          .describe('kept ranges in source seconds, in edit order'),
        fps: z.number().optional(),
        audio: z.enum(['voice', 'none']).optional().describe('voice = clean up the voice (default); none = keep the original sound'),
        base_rev: fileBaseRev('edl'),
        wait,
      },
    },
    safe(async ({ id, segments, fps, audio, base_rev, wait: w }: { id: string; segments: { start: number; end: number }[]; fps?: number; audio?: string; base_rev?: string | null; wait?: boolean }, extra) => {
      const edl = { segments, ...(fps ? { fps } : {}), ...(audio ? { audio } : {}) };
      await inProject(id, edl, 'edl');
      const r = await studio.setEdl(id, edl, base_rev);
      return json({ edl: r.edl, job: jobView(await track(studio, r.job, extra, w)) });
    }),
  );

  // ---------- renders ----------
  server.registerTool(
    'preview',
    {
      title: 'Draft preview',
      description: 'Render a fast low-resolution preview of the whole edit (a job; a new request cancels the running preview). The result has the video url.',
      inputSchema: { id: projectId, wait },
    },
    safe(async ({ id, wait: w }: { id: string; wait?: boolean }, extra) => json(jobView(await track(studio, await studio.preview(id), extra, w)))),
  );

  server.registerTool(
    'render',
    {
      title: 'Final render',
      description:
        'Render the full-quality final video of a version (`version`, default: the default version) to <name>_<VERSION>_FINAL.mp4 (e.g. bruto_C_FINAL.mp4, next to the source; a job, minutes for long videos). ' +
        'The version is fixed when the job is queued, whatever anyone opens meanwhile.',
      inputSchema: { id: projectId, wait },
    },
    safe(async ({ id, wait: w }: { id: string; wait?: boolean }, extra) => json(jobView(await track(studio, await studio.render(id), extra, w)))),
  );

  server.registerTool(
    'still',
    {
      title: 'Look at a finished frame',
      description:
        `Render one finished frame at time t (${TIME}) with every effect applied, and return it as an image, with the clips active at t. ` +
        'Use it to verify: faces not covered, text readable and inside the frame, labels not behind the person, graphics in the empty space. Takes a few seconds.',
      inputSchema: { id: projectId, t: z.number().min(0).describe(TIME), width: z.number().int().min(160).max(2160).optional().describe('image width in pixels (default 540)') },
    },
    safe(async ({ id, t, width }: { id: string; t: number; width?: number }) => {
      const s = await studio.still(id, t, width ?? 540);
      const data = (await fs.readFile(s.file)).toString('base64');
      const active = clipsAt(await studio.getPlan(id), s.t);
      return { content: [{ type: 'image', data, mimeType: 'image/png' }, { type: 'text', text: JSON.stringify({ t: s.t, url: s.url, file: s.file, clips: active }) }] };
    }),
  );

  server.registerTool(
    'grab_frame',
    {
      title: 'Look at the video',
      description:
        `Frames of the edited video WITHOUT effects at one or more times (${TIME}), returned as images: see where the face is, where the empty space is, which moments make good cards. ` +
        'Each frame also comes as a "@t" reference: put it in an images param (refs, orbit, noise, phone-fan, cutaway...) to use that frame (or clip, with live=1) in an effect.',
      inputSchema: {
        id: projectId,
        t: z.number().min(0).optional().describe(TIME),
        times: z.array(z.number().min(0)).max(8).optional().describe('several times (max 8)'),
        width: z.number().int().min(64).max(1080).optional().describe('image width (default 360)'),
      },
    },
    safe(async ({ id, t, times, width }: { id: string; t?: number; times?: number[]; width?: number }) => {
      const list = [...(t !== undefined ? [t] : []), ...(times ?? [])];
      if (!list.length) throw new HttpError(400, 'give t or times');
      const frames = await grabFrames(studio, id, list, width ?? 360);
      const content: CallToolResult['content'] = [];
      for (const f of frames) content.push({ type: 'image', data: (await fs.readFile(f.file)).toString('base64'), mimeType: 'image/jpeg' });
      content.push({ type: 'text', text: JSON.stringify({ frames: frames.map(({ t: ft, ref, url }) => ({ t: ft, ref, url })) }) });
      return { content };
    }),
  );

  server.registerTool(
    'add_asset',
    {
      title: 'Add an image or clip to the project',
      description:
        "Copy a file into the project's assets from exactly one of: data (base64 or a data: url, up to 40 MB), url (a public http/https download, up to 500 MB) or path (a file inside the media folders on the server). " +
        'name sets the file name and extension (images, videos, audio, .cube LUTs, fonts). The original is never changed. Returns the path to use in media params (images, source, file) and how to use it.',
      inputSchema: {
        id: projectId,
        name: z.string().optional().describe('file name with extension, e.g. "logo.png"'),
        data: z.string().optional().describe('file content, base64'),
        url: z.string().optional(),
        path: z.string().optional(),
      },
    },
    safe(async ({ id, ...input }: { id: string; name?: string; data?: string; url?: string; path?: string }) => json(await addAsset(studio, id, input, { actor }))),
  );

  server.registerTool(
    'list_assets',
    {
      title: 'Project assets',
      description:
        "Files in the project's assets (uploaded videos, images, sounds, LUTs) with the path to use in media params and, for videos / images / sounds, media: kind, duration, w, h, fps, " +
        'has_audio, state (pending -> probed -> ready). place_media puts one on the timeline.',
      inputSchema: { id: projectId },
    },
    safe(async ({ id }: { id: string }) => json(await studio.listAssets(id))),
  );
  registerMediaTools(server, studio, { safe: safe as never, json, projectId, actor });
  registerSceneTools(server, studio, { safe: safe as never, json, projectId, actor });
  registerKnowledgeTools(server, studio, { safe: safe as never, json, actor });
  registerEmojiTools(server, studio, { safe: safe as never, json, actor });
  registerSoundTools(server, studio, { safe: safe as never, json, projectId, actor });
  registerListenTools(server, studio, { safe: safe as never, json, projectId, actor });
  registerSfxTools(server, studio, { safe: safe as never, json, projectId, actor });
  registerReferenceTools(server, studio, { safe: safe as never, json, projectId, actor, track: (job, extra, w) => track(studio, job, extra as Extra, w) });
  registerBodyTools(server, studio, { safe: safe as never, json, projectId });
  registerKeyTools(server, studio, { safe: safe as never, projectId });
  registerObjectTools(server, studio, { safe: safe as never, json, projectId });

  server.registerTool(
    'export',
    {
      title: 'Export',
      description:
        'Export a version (`version`, default: the default version) for a platform (a job) into <source folder>/exports/<name>_<VERSION>_<preset>.<ext>. Presets: reels-1080, reels-4k, youtube-1080, youtube-4k, square-1080, ' +
        'master-prores, web-small, audio-wav, audio-mp3. Options override the preset.',
      inputSchema: {
        id: projectId,
        preset: z.string().optional(),
        options: z
          .object({
            width: z.number().int().optional(),
            height: z.number().int().optional(),
            fps: z.number().optional(),
            codec: z.enum(['h264', 'hevc', 'prores', 'vp9', 'av1']).optional(),
            quality: z.union([z.number(), z.string()]).optional().describe('CRF number or bitrate like "12M"'),
            reframe: z.enum(['fit', 'fill-blur', 'face-crop']).optional(),
            audio_codec: z.enum(['aac', 'pcm', 'mp3', 'opus', 'none']).optional(),
            audio_bitrate: z.string().optional(),
            loudness: z.number().nullable().optional(),
          })
          .optional(),
        wait,
      },
    },
    safe(async ({ id, preset, options, wait: w }: { id: string; preset?: string; options?: Record<string, unknown>; wait?: boolean }, extra) => {
      if (!preset && !options) throw new HttpError(400, 'give a preset (e.g. "reels-1080") or options');
      return json(jobView(await track(studio, await studio.exportVideo(id, { preset, options: options as never }), extra, w)));
    }),
  );

  server.registerTool(
    'job_status',
    {
      title: 'Job status',
      description: 'State of a job (queued, running, done, error, cancelled), its progress (fraction 0..1, stage, message) and its result (e.g. the video url).',
      inputSchema: {
        jobId: z.string(),
        wait: z.union([z.boolean(), z.number().min(0).max(600)]).optional().describe('seconds to wait for it to finish (true = up to 600)'),
      },
    },
    safe(async ({ jobId, wait: wv }: { jobId: string; wait?: number | boolean }) => {
      const w = wv === true ? 600 : wv || 0;
      let j = studio.job(jobId);
      assertJobInScope(actor, j);
      if (w && j.state !== 'done' && j.state !== 'error') {
        await Promise.race([studio.jobs.wait(jobId), new Promise((r) => setTimeout(r, w * 1000))]);
        j = studio.job(jobId);
      }
      return json({ ...jobView(j), log: j.log.slice(-10) });
    }),
  );

  server.registerTool(
    'cancel_job',
    { title: 'Cancel a job', description: 'Stop a queued or running job.', inputSchema: { jobId: z.string() } },
    safe(async ({ jobId }: { jobId: string }) => {
      assertJobInScope(actor, studio.job(jobId));
      return json(studio.cancelJob(jobId));
    }),
  );

  // ---------- versions ----------
  const versionId = z.string().describe('version id (a, b, ...) from list_versions');
  server.registerTool(
    'list_versions',
    {
      title: 'List versions',
      description:
        'Versions of a project: several edits (plans) of the same video and cut, with names, last update and final render. `default` (also `active`) is the default version: ' +
        'what every tool works on when no `version` is given and what opens without one. Pass `version` to the tools to work on any other.',
      inputSchema: { id: projectId },
    },
    safe(async ({ id }: { id: string }) => json(await studio.listVersions(id))),
  );
  server.registerTool(
    'create_version',
    {
      title: 'Create a version',
      description:
        'Duplicate a version (default: the default one) under a new id, e.g. to try another style without losing the current edit. Nobody is switched to it: ' +
        'edit it by passing version: "<new id>" to the tools.',
      inputSchema: { id: projectId, name: z.string().optional().describe('e.g. "Version C - minimal"'), from: versionId.optional().describe('version to copy (default: the default one)') },
    },
    safe(async ({ id, name, from }: { id: string; name?: string; from?: string }) => json(await studio.createVersion(id, { name, from }))),
  );
  server.registerTool(
    'activate_version',
    {
      title: 'Set the default version',
      description:
        "Make a version the project's default: what opens when no version is named (home page, links without ?version=) and what tools work on without `version`; plan.json becomes its plan. " +
        "It does not change anyone's open version (editors and other callers keep the version they named). To edit a version, pass `version` to the tools instead.",
      inputSchema: { id: projectId, version: versionId },
    },
    safe(async ({ id, version }: { id: string; version: string }) => {
      const r = await studio.activateVersion(id, version);
      return json({ active: r.active, default: r.default, rev: r.rev, clips: r.plan.effects.length });
    }),
  );
  server.registerTool(
    'rename_version',
    { title: 'Rename a version', description: 'Change the display name of a version.', inputSchema: { id: projectId, version: versionId, name: z.string().min(1).max(120) } },
    safe(async ({ id, version, name }: { id: string; version: string; name: string }) => json(await studio.renameVersion(id, version, name))),
  );
  server.registerTool(
    'delete_version',
    {
      title: 'Delete a version',
      description:
        'Delete a version, broken ones included. Deleting the default one makes another the default; deleting the only one starts the project over with an empty edit ' +
        '(the cut and transcript stay; use delete_project to remove the whole project). Its final video file is kept.',
      inputSchema: { id: projectId, version: versionId },
    },
    safe(async ({ id, version }: { id: string; version: string }) => json(await studio.deleteVersion(id, version))),
  );

  registerTrimTools(server, studio, safe);
  registerCoverageTools(server, studio, { safe, actor });
  registerControlTools(server, studio, { safe, actor });

  // ---------- history ----------
  server.registerTool(
    'history',
    { title: 'Revision history', description: 'Saved revisions of the plan of a version (rev, time, summary, who made it) and its undo/redo state (each version has its own).', inputSchema: { id: projectId } },
    safe(async ({ id }: { id: string }) => json(await studio.history(id))),
  );

  server.registerTool(
    'revert',
    { title: 'Restore a revision', description: 'Restore the plan of an old revision (saved as a new revision, so it can be undone).', inputSchema: { id: projectId, rev: z.number().int().min(1) } },
    safe(async ({ id, rev }: { id: string; rev: number }) => {
      const r = await studio.revert(id, rev);
      return json({ rev: r.rev, clips: r.plan.effects.length });
    }),
  );

  server.registerTool(
    'undo',
    { title: 'Undo', description: 'Undo the last change to the plan of a version (from any client: editor, AI, CLI); other versions are not touched.', inputSchema: { id: projectId } },
    safe(async ({ id }: { id: string }) => {
      const r = await studio.undo(id);
      return json({ ok: r.ok, rev: r.rev, clips: r.plan.effects.length, history: r.history });
    }),
  );

  server.registerTool(
    'redo',
    { title: 'Redo', description: 'Redo the last undone change of a version.', inputSchema: { id: projectId } },
    safe(async ({ id }: { id: string }) => {
      const r = await studio.redo(id);
      return json({ ok: r.ok, rev: r.rev, clips: r.plan.effects.length, history: r.history });
    }),
  );

  // ---------- resources ----------
  const scopedProjects = async () => (await studio.listProjects()).filter((p) => inScope(actor, p.id));
  const listProjects = async () => ({
    resources: (await scopedProjects()).map((p) => ({ uri: `project://${p.id}/plan`, name: `${p.name} plan`, mimeType: 'application/json' })),
  });
  server.registerResource(
    'project-plan',
    new ResourceTemplate('project://{id}/plan', { list: listProjects }),
    { title: 'Project plan', description: 'plan.json of a project (clip times in edit-time seconds)', mimeType: 'application/json' },
    async (uri, vars) => {
      assertInScope(actor, String(vars.id));
      return { contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(await studio.getPlan(String(vars.id)), null, 1) }] };
    },
  );
  server.registerResource(
    'project-transcript',
    new ResourceTemplate('project://{id}/transcript', {
      list: async () => ({
        resources: (await scopedProjects()).map((p) => ({ uri: `project://${p.id}/transcript`, name: `${p.name} transcript`, mimeType: 'text/plain' })),
      }),
    }),
    { title: 'Project transcript', description: 'Sentences with edit-time ranges, one per line', mimeType: 'text/plain' },
    async (uri, vars) => {
      assertInScope(actor, String(vars.id));
      const t = await studio.getTranscript(String(vars.id));
      const text = t.sentences.map((s) => `[${s.s.toFixed(2)}-${s.e.toFixed(2)}] ${s.text}`).join('\n');
      return { contents: [{ uri: uri.href, mimeType: 'text/plain', text }] };
    },
  );
  server.registerResource(
    'effects',
    'catalog://effects',
    { title: 'Effect catalog', description: 'Every effect with its params', mimeType: 'application/json' },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(await studio.catalog.get(), null, 1) }] }),
  );

  server.registerResource(
    'guide',
    'guide://editing',
    { title: 'Editing guide', description: 'Workflow, value formats, editorial rules and example tool calls', mimeType: 'text/markdown' },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: GUIDE }] }),
  );

  server.registerPrompt(
    'edit_video',
    {
      title: 'Edit a video',
      description: 'Plan and apply an edit of a project following the workflow and the editorial rules, then verify it frame by frame.',
      argsSchema: { id: z.string().describe('project id'), request: z.string().optional().describe('what the user asked for') },
    },
    ({ id, request }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              `Edit project ${id}${request ? ` - the request: ${request}` : ''}.\n` +
              'Steps: get_timeline and get_transcript (find_phrase for exact lines), grab_frame on the shots you will touch; list_effects {search} and describe_effect for every effect you use; ' +
              'apply the changes with edit_clips (one batch per idea, dry_run first if unsure); check_edit; still at the middle of each new clip and look at it; fix what is wrong. ' +
              'Then say what you changed (clip ids and times).\n\n' +
              GUIDE,
          },
        },
      ],
    }),
  );
  registerPrompts(server);
  registerVaultTools(server, { safe: safe as never, json });
  // last: every tool above is recorded in the idea vault (services/vault.ts)
  recordToolCalls(server, studio, actor, opts.via);

  return server;
}

/** Tools that manage versions by name (their own `version` / `from` args): no scope of their own. */
const VERSION_TOOLS = new Set(['list_versions', 'create_version', 'activate_version', 'rename_version', 'delete_version']);

export const VERSION_ARG_DOC =
  'optional: the version this call works on (a, b, ... from list_versions): its plan, history, still, render or export. Default: the project\'s default version. ' +
  'Pass it whenever you work on a version other than the default: the default can change while you work.';

/**
 * Every tool that names a project (`id`) also takes `version` and runs in that version's scope
 * (services/versionScope.ts): edits, reads, undo, stills, renders and exports go to that version only.
 */
function scopeToolsToVersions(server: McpServer): void {
  const register = server.registerTool.bind(server) as (name: string, config: Record<string, unknown>, cb: (...a: unknown[]) => unknown) => unknown;
  const versionArg = z.string().optional().describe(VERSION_ARG_DOC);
  (server as unknown as { registerTool: typeof register }).registerTool = (name, config, cb) => {
    const schema = config.inputSchema as Record<string, unknown> | undefined;
    if (!schema || !('id' in schema) || 'version' in schema || VERSION_TOOLS.has(name)) return register(name, config, cb);
    const scoped = async (args: unknown, extra: unknown) => {
      let version: string | undefined;
      try {
        version = parseVersion((args as { version?: unknown } | undefined)?.version);
      } catch (err) {
        return fail(err);
      }
      // the tool body never sees it (some spread their args into the plan, e.g. set_settings)
      const { version: _v, ...rest } = (args ?? {}) as Record<string, unknown>;
      return withVersion(version, () => cb(rest, extra));
    };
    return register(name, { ...config, inputSchema: { ...schema, version: versionArg } }, scoped);
  };
}

/** Tool names in registration order (for docs and tests). */
export const TOOL_NAMES = [
  'list_projects', 'open_project', 'delete_project', 'list_trash', 'restore_project', 'retry_project', 'transcribe', 'get_project', 'get_plan', 'set_plan',
  'edit_clips', 'add_clip', 'update_clip', 'move_clip', 'remove_clip', 'list_rows', 'add_row', 'update_row', 'remove_row', 'swap_effect', 'apply_preset', 'get_clip', 'check_edit',
  'set_settings', 'list_effects', 'describe_effect', 'list_presets', 'get_guide', 'list_templates', 'apply_template', 'list_music',
  'get_transcript', 'find_phrase', 'get_timeline', 'set_words', 'set_edl', 'grab_frame', 'add_asset', 'list_assets', ...MEDIA_TOOL_NAMES, ...SCENE_TOOL_NAMES, ...KNOWLEDGE_TOOL_NAMES, ...EMOJI_TOOL_NAMES, ...SOUND_TOOL_NAMES, ...LISTEN_TOOL_NAMES, ...SFX_TOOL_NAMES, ...REFERENCE_TOOL_NAMES,
  'preview', 'render', 'still', 'export', 'job_status', 'cancel_job',
  'list_versions', 'create_version', 'activate_version', 'rename_version', 'delete_version',
  'history', 'revert', 'undo', 'redo',
  ...BODY_TOOL_NAMES,
  ...KEY_TOOL_NAMES,
  ...OBJECT_TOOL_NAMES,
  ...TRIM_TOOL_NAMES,
  ...COVERAGE_TOOL_NAMES,
  ...CONTROL_TOOL_NAMES,
  ...VAULT_TOOL_NAMES,
];

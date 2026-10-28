import { promises as fs } from 'node:fs';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import { VERSION } from '../services/studio.js';
import { HttpError, type JobInfo } from '../types.js';
import { isEnabled } from '../services/plan.js';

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
    return { isError: true, content: [{ type: 'text', text: `${e.message}\n${JSON.stringify({ conflict: true, base_rev, rev })}` }] };
  }
  const details = e?.details ? `\n${JSON.stringify(e.details, null, 1)}` : '';
  return { isError: true, content: [{ type: 'text', text: `${e?.message ?? String(err)}${details}` }] };
}

/** Run a tool body, turning service errors into MCP tool errors the model can read and fix. */
const safe =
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
  .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
  .describe('effect params as key -> value (see list_effects for each effect\'s params; times inside params are also edit-time seconds; booleans are stored as "1"/"0")');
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

/** MCP server exposing the same service layer as the REST API: edits appear live in open editors. */
export function createMcpServer(studio: Studio): McpServer {
  const server = new McpServer(
    { name: 'reel-studio', version: VERSION },
    {
      instructions:
        'Reel Studio edits talking-head videos. Workflow: list_projects or open_project -> get_plan / get_transcript -> ' +
        'add_clip / update_clip / move_clip / remove_clip / set_settings -> still (check a frame) -> preview -> export. ' +
        'All clip times are seconds in EDIT time (the cut video). Only set_edl uses SOURCE time (the raw video). ' +
        'Every change is saved as a revision; undo/redo/revert walk that history. Edits show up live in the open editor.',
    },
  );

  // ---------- projects ----------
  server.registerTool(
    'list_projects',
    { title: 'List projects', description: 'List every video project (id, name, source video, duration in seconds, last update). Start here to find a project id.', inputSchema: {} },
    safe(async () => json(await studio.listProjects())),
  );

  server.registerTool(
    'open_project',
    {
      title: 'Open or create a project',
      description:
        'Open the project for a video file (absolute path) or a <stem>.studio folder. If the video has no project yet, one is created: ' +
        'the job takes a few seconds (the whole video becomes one piece and can be edited at once); reading the video (silences, shots, ' +
        'cut lines with the dead air marked) and the first cut follow in background jobs, and the words only when asked for (transcribe). ' +
        'Returns the project id and, when created, a job id.',
      inputSchema: { source: z.string().describe('absolute path of the video file or of its .studio folder'), wait },
    },
    safe(async ({ source, wait: w }: { source: string; wait?: boolean }, extra) => {
      const r = await studio.openProject(source);
      const job = r.job ? await track(studio, r.job, extra, w) : null;
      return json({ id: r.id, created: r.created, project: r.project, job: job ? jobView(job) : null });
    }),
  );

  server.registerTool(
    'delete_project',
    {
      title: 'Delete a project (recoverable)',
      description:
        'Move a project to the trash (restorable with restore_project for 14 days, then purged). Its running jobs are cancelled first. ' +
        'delete_source also trashes the source video, but only when it was uploaded to the server; the files of the user elsewhere are never touched. ' +
        'delete_finals also trashes its rendered finals and exports. Nothing is deleted when a file is in use (the error says which).',
      inputSchema: {
        id: projectId,
        delete_source: z.boolean().optional().describe('also trash the uploaded source video (ignored for files outside the uploads folder)'),
        delete_finals: z.boolean().optional().describe('also trash <name>_<V>_FINAL.mp4 renders and exports'),
      },
    },
    safe(async ({ id, delete_source, delete_finals }: { id: string; delete_source?: boolean; delete_finals?: boolean }) =>
      json(await studio.deleteProject(id, { deleteSource: !!delete_source, deleteFinals: !!delete_finals })),
    ),
  );

  server.registerTool(
    'list_trash',
    { title: 'Recently deleted projects', description: 'Deleted projects that can still be restored (trash id, name, when, what was moved, when it expires).', inputSchema: {} },
    safe(async () => json(await studio.listTrash())),
  );

  server.registerTool(
    'restore_project',
    {
      title: 'Restore a deleted project',
      description: 'Put a deleted project (and anything deleted with it) back where it was. Give the trash id from list_trash, or the project id.',
      inputSchema: { trash_id: z.string().describe('trash id (t-...) or the id of the deleted project') },
    },
    safe(async ({ trash_id }: { trash_id: string }) => json(await studio.restoreProject(trash_id))),
  );

  server.registerTool(
    'retry_project',
    {
      title: 'Retry a failed analysis',
      description: 'Run the analysis and the first cut again for a project whose list_projects state is "failed" or "incomplete".',
      inputSchema: { id: projectId, wait },
    },
    safe(async ({ id, wait: w }: { id: string; wait?: boolean }, extra) => {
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
        'Overview of a project: source, duration, the clips on the timeline (id, fx, track, start-end), cut points, settings, media urls and history state. ' +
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
        words: p.words.length,
        wordsSource: p.wordsSource,
        language: (p.analysis as { language?: string } | null)?.language ?? null,
        media: p.media,
        rev: p.rev,
        revs: p.revs,
        active_version: p.active,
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
        'Replace the whole plan (validated; clips without "id" get one; unknown params are kept). Prefer add_clip/update_clip/move_clip/remove_clip for small changes. ' +
        `Clip start/end are ${TIME}.`,
      inputSchema: {
        id: projectId,
        plan: z.object({ effects: z.array(z.record(z.string(), z.unknown())) }).passthrough().describe('{"grade","sfx","loudness","music",..., "effects":[{fx,start,end,track?,enabled?,label?, ...params}]}'),
        summary: z.string().optional().describe('short description of the change, shown in the history'),
        base_rev: baseRev,
      },
    },
    safe(async ({ id, plan, summary, base_rev }: { id: string; plan: unknown; summary?: string; base_rev?: number | null }) => {
      const r = await studio.setPlan(id, plan, summary, base_rev);
      return json({ rev: r.rev, clips: r.plan.effects.length, ids: r.plan.effects.map((c) => c.id), warnings: r.warnings });
    }),
  );

  server.registerTool(
    'add_clip',
    {
      title: 'Add a clip',
      description:
        `Add an effect clip to the timeline. start/end are ${TIME}; without end the effect's default duration is used. ` +
        'Use list_effects for valid effect names and their params. Returns the new clip with its id.',
      inputSchema: {
        id: projectId,
        fx: z.string().describe('effect name from list_effects, e.g. "captions", "orbit", "whip"'),
        start: z.number().min(0).describe(`start, ${TIME}`),
        end: z.number().optional().describe(`end, ${TIME}`),
        track: z.string().optional().describe('UI lane; defaults to the effect\'s lane'),
        _label: z.string().optional().describe('clip name shown in the timeline (UI only, never reaches the effect)'),
        enabled: z.boolean().optional(),
        params: params.optional(),
        base_rev: baseRev,
      },
    },
    safe(async (a: { id: string; fx: string; start: number; end?: number; track?: string; _label?: string; enabled?: boolean; params?: Record<string, unknown>; base_rev?: number | null }) => {
      const { id, base_rev, ...input } = a;
      return json(await studio.addClip(id, input, base_rev));
    }),
  );

  server.registerTool(
    'update_clip',
    {
      title: 'Change a clip',
      description: `Change a clip's params, timeline name (_label), lane, enabled flag or times (${TIME}). Only the given fields change; a param set to null is removed.`,
      inputSchema: {
        id: projectId,
        clipId,
        params: params.optional(),
        start: z.number().min(0).optional(),
        end: z.number().optional(),
        fx: z.string().optional().describe('swap the effect'),
        track: z.string().optional(),
        _label: z.string().nullable().optional().describe('clip name shown in the timeline; null removes it'),
        enabled: z.boolean().optional().describe('false keeps the clip in the project but does not render it'),
        base_rev: baseRev,
      },
    },
    safe(async (a: { id: string; clipId: string; params?: Record<string, unknown>; start?: number; end?: number; fx?: string; track?: string; _label?: string | null; enabled?: boolean; base_rev?: number | null }) => {
      const { id, clipId: cid, base_rev, ...patch } = a;
      return json(await studio.updateClip(id, cid, patch, base_rev));
    }),
  );

  server.registerTool(
    'move_clip',
    {
      title: 'Move a clip',
      description: `Move a clip to a new start (${TIME}). Without end the clip keeps its duration.`,
      inputSchema: { id: projectId, clipId, start: z.number().min(0), end: z.number().optional(), base_rev: baseRev },
    },
    safe(async ({ id, clipId: cid, start, end, base_rev }: { id: string; clipId: string; start: number; end?: number; base_rev?: number | null }) =>
      json(await studio.moveClip(id, cid, start, end, base_rev)),
    ),
  );

  server.registerTool(
    'remove_clip',
    { title: 'Remove a clip', description: 'Delete a clip from the timeline (undo brings it back).', inputSchema: { id: projectId, clipId, base_rev: baseRev } },
    safe(async ({ id, clipId: cid, base_rev }: { id: string; clipId: string; base_rev?: number | null }) => json(await studio.removeClip(id, cid, base_rev))),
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
        grade: z.enum(['creator', 'cinematic', 'natural', 'none']).optional().describe('colour grade of the camera'),
        sfx: z.boolean().optional().describe('automatic sound design on transitions and pop-ups'),
        loudness: z.union([z.enum(['loud', 'social', 'reference']), z.number().max(0)]).optional().describe('loud = -10 LUFS, social = -12, reference = -14, or a LUFS number'),
        ceiling: z.number().max(0).optional().describe('true-peak ceiling in dBTP, e.g. -1'),
        music: z
          .object({ file: z.string().describe('absolute path from list_music'), under_voice: z.number().optional().describe('LU under the voice (default 9)'), duck: z.number().optional(), carve: z.number().optional() })
          .passthrough()
          .nullable()
          .optional(),
        audio: z.record(z.string(), z.unknown()).nullable().optional().describe('voice filters: denoise, dereverb, eq, deess, compression; music/sfx levels'),
        base_rev: baseRev,
      },
    },
    safe(async (a: { id: string; base_rev?: number | null } & Record<string, unknown>) => {
      const { id, base_rev, ...settings } = a;
      return json(await studio.setSettings(id, settings, base_rev));
    }),
  );

  // ---------- catalog ----------
  server.registerTool(
    'list_effects',
    {
      title: 'List effects',
      description:
        'The effect catalog: name, category, default lane (track), what it looks like, default duration, params (key, type, default, help) and style presets ' +
        '(presets: [{id, label, group, params}] - to restyle a clip, update_clip with the params of a preset; null removes a key). ' +
        'Filter by category (motion, text, cards, camera, grade, transition, social, data, captions, background) or lane.',
      inputSchema: { category: z.string().optional() },
    },
    safe(async ({ category }: { category?: string }) => json(await studio.listEffects(category))),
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
    'set_words',
    {
      title: 'Correct the words',
      description: `Replace the corrected words captions read (words_out.json): [{w, s, e}] with s/e in ${TIME}. Use it to fix spelling or timing of captions.`,
      inputSchema: { id: projectId, words: z.array(z.object({ w: z.string(), s: z.number(), e: z.number() }).passthrough()), base_rev: fileBaseRev('words') },
    },
    safe(async ({ id, words, base_rev }: { id: string; words: unknown[]; base_rev?: string | null }) => json(await studio.setWords(id, words, base_rev))),
  );

  server.registerTool(
    'set_edl',
    {
      title: 'Change the cut',
      description:
        'Set which parts of the RAW SOURCE video are kept (seconds in SOURCE time, not edit time) and re-cut the video (a job). ' +
        'Clip times of the plan are edit time, so after a re-cut check them against the new transcript.',
      inputSchema: {
        id: projectId,
        segments: z.array(z.object({ start: z.number().min(0), end: z.number() })).min(1).describe('kept ranges in source seconds'),
        fps: z.number().optional(),
        audio: z.enum(['voice', 'none']).optional().describe('voice = clean up the voice (default); none = keep the original sound'),
        base_rev: fileBaseRev('edl'),
        wait,
      },
    },
    safe(async ({ id, segments, fps, audio, base_rev, wait: w }: { id: string; segments: { start: number; end: number }[]; fps?: number; audio?: string; base_rev?: string | null; wait?: boolean }, extra) => {
      const r = await studio.setEdl(id, { segments, ...(fps ? { fps } : {}), ...(audio ? { audio } : {}) }, base_rev);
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
      description: 'Render the full-quality final video of the active version (<name>_<VERSION>_FINAL.mp4, e.g. bruto_C_FINAL.mp4, next to the source; a job, minutes for long videos).',
      inputSchema: { id: projectId, wait },
    },
    safe(async ({ id, wait: w }: { id: string; wait?: boolean }, extra) => json(jobView(await track(studio, await studio.render(id), extra, w)))),
  );

  server.registerTool(
    'still',
    {
      title: 'Look at a frame',
      description: `Render one finished frame at time t (${TIME}) with every effect applied, and return it as an image. Use it to check placement, readability and that faces are not covered.`,
      inputSchema: { id: projectId, t: z.number().min(0).describe(TIME), width: z.number().int().min(160).max(2160).optional().describe('image width in pixels (default 540)') },
    },
    safe(async ({ id, t, width }: { id: string; t: number; width?: number }) => {
      const s = await studio.still(id, t, width ?? 540);
      const data = (await fs.readFile(s.file)).toString('base64');
      return { content: [{ type: 'image', data, mimeType: 'image/png' }, { type: 'text', text: JSON.stringify({ t: s.t, url: s.url, file: s.file }) }] };
    }),
  );

  server.registerTool(
    'export',
    {
      title: 'Export',
      description:
        'Export the edit for a platform (a job) into <source folder>/exports/. Presets: reels-1080, reels-4k, youtube-1080, youtube-4k, square-1080, ' +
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
      inputSchema: { jobId: z.string(), wait: z.number().min(0).max(600).optional().describe('seconds to wait for it to finish') },
    },
    safe(async ({ jobId, wait: w }: { jobId: string; wait?: number }) => {
      let j = studio.job(jobId);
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
    safe(async ({ jobId }: { jobId: string }) => json(studio.cancelJob(jobId))),
  );

  // ---------- versions ----------
  const versionId = z.string().describe('version id (a, b, ...) from list_versions');
  server.registerTool(
    'list_versions',
    {
      title: 'List versions',
      description:
        'Versions of a project: several edits (plans) of the same video and cut. Shows which one is active (= what get_plan and every edit tool work on), names, last update and final render.',
      inputSchema: { id: projectId },
    },
    safe(async ({ id }: { id: string }) => json(await studio.listVersions(id))),
  );
  server.registerTool(
    'create_version',
    {
      title: 'Create a version',
      description: 'Duplicate a version (default: the active one) under a new id, e.g. to try another style without losing the current edit. It does NOT switch to it; call activate_version next.',
      inputSchema: { id: projectId, name: z.string().optional().describe('e.g. "Version C - minimal"'), from: versionId.optional().describe('version to copy (default: active)') },
    },
    safe(async ({ id, name, from }: { id: string; name?: string; from?: string }) => json(await studio.createVersion(id, { name, from }))),
  );
  server.registerTool(
    'activate_version',
    {
      title: 'Switch version',
      description: 'Make a version the active one: its plan becomes the project plan (the current version is saved first). Edits, previews and renders then apply to it. Undo switches back.',
      inputSchema: { id: projectId, version: versionId },
    },
    safe(async ({ id, version }: { id: string; version: string }) => {
      const r = await studio.activateVersion(id, version);
      return json({ active: r.active, rev: r.rev, clips: r.plan.effects.length });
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
        'Delete a version, broken ones included. Deleting the active one switches to another; deleting the only one starts the project over with an empty edit ' +
        '(the cut and transcript stay; use delete_project to remove the whole project). Its final video file is kept.',
      inputSchema: { id: projectId, version: versionId },
    },
    safe(async ({ id, version }: { id: string; version: string }) => json(await studio.deleteVersion(id, version))),
  );

  // ---------- history ----------
  server.registerTool(
    'history',
    { title: 'Revision history', description: 'Saved revisions of the plan (rev, time, summary, who made it) and the undo/redo state.', inputSchema: { id: projectId } },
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
    { title: 'Undo', description: 'Undo the last change to the plan (from any client: editor, AI, CLI).', inputSchema: { id: projectId } },
    safe(async ({ id }: { id: string }) => {
      const r = await studio.undo(id);
      return json({ ok: r.ok, rev: r.rev, clips: r.plan.effects.length, history: r.history });
    }),
  );

  server.registerTool(
    'redo',
    { title: 'Redo', description: 'Redo the last undone change.', inputSchema: { id: projectId } },
    safe(async ({ id }: { id: string }) => {
      const r = await studio.redo(id);
      return json({ ok: r.ok, rev: r.rev, clips: r.plan.effects.length, history: r.history });
    }),
  );

  // ---------- resources ----------
  const listProjects = async () => ({
    resources: (await studio.listProjects()).map((p) => ({ uri: `project://${p.id}/plan`, name: `${p.name} plan`, mimeType: 'application/json' })),
  });
  server.registerResource(
    'project-plan',
    new ResourceTemplate('project://{id}/plan', { list: listProjects }),
    { title: 'Project plan', description: 'plan.json of a project (clip times in edit-time seconds)', mimeType: 'application/json' },
    async (uri, vars) => ({ contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(await studio.getPlan(String(vars.id)), null, 1) }] }),
  );
  server.registerResource(
    'project-transcript',
    new ResourceTemplate('project://{id}/transcript', {
      list: async () => ({
        resources: (await studio.listProjects()).map((p) => ({ uri: `project://${p.id}/transcript`, name: `${p.name} transcript`, mimeType: 'text/plain' })),
      }),
    }),
    { title: 'Project transcript', description: 'Sentences with edit-time ranges, one per line', mimeType: 'text/plain' },
    async (uri, vars) => {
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

  return server;
}

/** Tool names in registration order (for docs and tests). */
export const TOOL_NAMES = [
  'list_projects', 'open_project', 'delete_project', 'list_trash', 'restore_project', 'retry_project', 'transcribe', 'get_project', 'get_plan', 'set_plan', 'add_clip', 'update_clip', 'move_clip', 'remove_clip',
  'set_settings', 'list_effects', 'list_templates', 'apply_template', 'list_music', 'get_transcript', 'set_words', 'set_edl',
  'preview', 'render', 'still', 'export', 'job_status', 'cancel_job',
  'list_versions', 'create_version', 'activate_version', 'rename_version', 'delete_version',
  'history', 'revert', 'undo', 'redo',
];

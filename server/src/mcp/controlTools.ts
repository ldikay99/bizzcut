// Total control of an edit by path (docs/AI.md "Control by path", docs/COVERAGE.md): describe_item (every editable
// value of a clip, row, the beds, settings, framing, music, voice processing, a piece or a word, with type, range,
// options, default and current value) and set_params (any number of paths in one call, checked like the dedicated
// tools, one undo step per document). Plus the editor gestures that had no tool of their own: ripple delete of clips,
// ripple / roll trims of clips, the roll of two footage pieces, and the list of recent jobs.
// Services: control.ts, clipEdits.ts, trim.ts (roll_pieces).
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import { inScope, mediaScope, type Actor } from '../services/scope.js';
import { describeItem, PATH_HELP, setParams } from '../services/control.js';
import { rippleDeleteClips, trimClip } from '../services/clipEdits.js';
import { trimEdit } from '../services/trim.js';
import { HttpError, type JobInfo } from '../types.js';
import type { EditOp } from '../services/assist.js';
import type { ScopedSafe } from './trimTools.js';
import { registerRetakeTools, RETAKE_TOOL_NAMES } from './retakeTools.js';
import { registerStyleTools, STYLE_TOOL_NAMES } from './styleTools.js';

export const CONTROL_TOOL_NAMES = ['describe_item', 'set_params', 'ripple_delete_clips', 'trim_clip', 'roll_pieces', 'list_jobs', ...RETAKE_TOOL_NAMES, ...STYLE_TOOL_NAMES];

const json = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }] });
const projectId = z.string().describe('project id from list_projects / open_project');
const baseRev = z.number().int().min(0).nullable().optional().describe('optional: the plan revision you read (get_project "rev"); a conflict error means it changed since - re-read and redo');
const dryRun = z.boolean().optional().describe('true = check everything and save nothing');
const value = z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(z.unknown()), z.record(z.string(), z.unknown())]);

export function registerControlTools(server: McpServer, studio: Studio, h: { safe: ScopedSafe; actor: Actor }) {
  const { safe, actor } = h;
  const rules = async (id: string) => {
    const m = await mediaScope(studio, actor, await studio.projects.resolve(id));
    return {
      media: m ? (plan: Parameters<typeof m.plan>[0], touched: string[]) => m.plan(plan, touched) : undefined,
      inProject: async (obj: unknown) => {
        const problems = m?.object(obj, '') ?? [];
        if (problems.length) throw new HttpError(400, `${problems.length} problem${problems.length === 1 ? '' : 's'}, nothing was saved:\n${problems.map((p) => `${p.path}: ${p.msg}${p.hint ? ` -> ${p.hint}` : ''}`).join('\n')}`, { errors: problems });
      },
    };
  };

  server.registerTool(
    'describe_item',
    {
      title: 'Every editable value of an item',
      description:
        'What can be changed on one item of the edit and how, exactly as the inspector shows it: every value with its path (for set_params), type, current value, whether it is set or the default applies, ' +
        'min / max / unit / options with their meaning, and for clips which params can be keyframed (and their keys). ' +
        'item: "project" (default: the index of every item - settings, framing, music, audio, beds, each row, each clip, pieces, words, export), a clip id (or "clips.<id>"), "rows.<rowId>", ' +
        '"settings", "framing", "music", "audio" (voice processing), "beds", "pieces" / "pieces.<n>", "words.<i>". Read it before changing an item you have not touched yet.',
      inputSchema: { id: projectId, item: z.string().optional().describe('what to describe (default "project")') },
    },
    safe(async ({ id, item }: { id: string; item?: string }) => json(await describeItem(studio, id, item))),
  );

  server.registerTool(
    'set_params',
    {
      title: 'Change any values by path (one undo step)',
      description:
        'Change any number of values of the edit in ONE call: set = {path: value, ...} (or [{path, value}]). ' +
        `${PATH_HELP} ` +
        'Every value is checked like the dedicated tools (catalog ranges, enums, colours, media inside the project, keyframes, music and voice settings, rows); any error saves nothing and says how to fix it. ' +
        'Everything in the plan (clips, rows, beds, settings, framing, music, audio) is saved as ONE revision = one undo step; pieces as one cut revision (a re-cut job follows), words as one words revision. ' +
        'ops: optional edit_clips ops (add, update, move, remove, swap, preset, add_row, ...) applied in the same plan revision after the paths. ' +
        'A new start keeps the clip\'s keyframes where they are in time (like the inspector). Returns the values as saved. dry_run checks only.',
      inputSchema: {
        id: projectId,
        set: z.union([z.record(z.string(), value), z.array(z.object({ path: z.string(), value }))]).describe('path -> value (null = back to the default / removed)'),
        ops: z.array(z.record(z.string(), z.unknown())).max(500).optional().describe('edit_clips ops in the same revision'),
        dry_run: dryRun,
        force: z.boolean().optional().describe('unknown params, another row or a transition off a cut become warnings'),
        snap: z.boolean().optional().describe('move a transition near a cut onto it'),
        summary: z.string().max(300).optional().describe('history line'),
        base_rev: baseRev,
      },
    },
    safe(async ({ id, ops, ...req }: { id: string; set: Record<string, unknown> | { path: string; value: unknown }[]; ops?: Record<string, unknown>[]; dry_run?: boolean; force?: boolean; snap?: boolean; summary?: string; base_rev?: number | null }) =>
      json(await setParams(studio, id, { ...req, ops: ops as EditOp[] | undefined, ...(await rules(id)) })),
    ),
  );

  server.registerTool(
    'ripple_delete_clips',
    {
      title: 'Ripple delete clips',
      description:
        'Delete effect clips and pull the later clips of their rows in by the space they leave (Shift+Delete in the editor); space another clip of the row still covers is not closed, so nothing overlaps. ' +
        'Time params (a transition\'s at) move with each clip; locked rows are refused. One undo step. For footage pieces use ripple_delete_pieces.',
      inputSchema: { id: projectId, clipIds: z.array(z.string()).min(1).max(200), dry_run: dryRun, base_rev: baseRev },
    },
    safe(async ({ id, clipIds, dry_run, base_rev }: { id: string; clipIds: string[]; dry_run?: boolean; base_rev?: number | null }) => json(await rippleDeleteClips(studio, id, clipIds, { dry_run, base_rev, ...(await rules(id)) }))),
  );

  server.registerTool(
    'trim_clip',
    {
      title: 'Trim, ripple trim or roll a clip edge',
      description:
        'Move one edge of an effect clip to `to` (edit seconds, snapped to a frame), like dragging it in the editor: ' +
        'mode "trim" (default: only this clip; rows that do not let clips overlap - camera, captions, transitions - stop at the neighbour), ' +
        '"ripple" (B tool: the later clips of its row follow the edge; a start ripple keeps the clip at its place and pulls the rest in), ' +
        '"roll" (N tool: the touching clip on the same row gives / takes the time, nothing else moves). Keyframes stay where they are in time. Errors give the allowed range. One undo step.',
      inputSchema: {
        id: projectId,
        clipId: z.string(),
        edge: z.enum(['start', 'end']),
        to: z.number().describe('edit time (s) the edge goes to'),
        mode: z.enum(['trim', 'ripple', 'roll']).optional(),
        dry_run: dryRun,
        base_rev: baseRev,
      },
    },
    safe(async ({ id, dry_run, base_rev, ...req }: { id: string; clipId: string; edge: 'start' | 'end'; to: number; mode?: 'trim' | 'ripple' | 'roll'; dry_run?: boolean; base_rev?: number | null }) =>
      json(await trimClip(studio, id, req, { dry_run, base_rev, ...(await rules(id)) })),
    ),
  );

  server.registerTool(
    'roll_pieces',
    {
      title: 'Roll the edit between two footage pieces',
      description:
        'Rolling edit (the editor\'s N tool on the footage): the edit point between Video piece `piece` and the next one moves to `to` (edit seconds) or by `delta`; ' +
        'the left piece shows more / less of the source at its end, the right one starts later / earlier in the source, the length of the edit and every clip stay. ' +
        'Errors give the range the point can roll in (each piece keeps a frame, no footage is used twice). One undo step (cut + plan + words); a re-cut job follows. The source file is never modified.',
      inputSchema: {
        id: projectId,
        piece: z.number().int().min(0).describe('the LEFT piece (list_pieces index)'),
        to: z.number().optional().describe('edit time the edit point goes to'),
        delta: z.number().optional().describe('or: seconds it moves (+ = later)'),
        dry_run: dryRun,
        base_rev: z.string().nullable().optional().describe('optional: the edl revision you read (get_project "revs.edl")'),
      },
    },
    safe(async ({ id, ...req }: { id: string; piece: number; to?: number; delta?: number; dry_run?: boolean; base_rev?: string | null }) => {
      const r = await trimEdit(studio, id, { ...req, op: 'roll_pieces' }, { source: 'ai' });
      const job = r.job as JobInfo | null;
      return json({ ...r, job: job ? { jobId: job.id, kind: job.kind, state: job.state } : null });
    }),
  );

  server.registerTool(
    'list_jobs',
    {
      title: 'Recent jobs',
      description: 'The jobs of your projects, newest last (the editor\'s jobs popover): id, kind (render, export, preview, cut, transcribe, reference...), project, state, progress and result. Filter by project id and / or active only. job_status / cancel_job take the id.',
      inputSchema: { id: projectId.optional().describe('only this project'), active: z.boolean().optional().describe('only queued / running jobs') },
    },
    safe(async ({ id, active }: { id?: string; active?: boolean }) => {
      const jobs = studio.jobs.list({ project: id, active }).filter((j) => inScope(actor, j.project));
      return json({ count: jobs.length, jobs: jobs.slice(-50).map((j) => ({ jobId: j.id, kind: j.kind, project: j.project, state: j.state, progress: j.progress, result: j.result, error: j.error })) });
    }),
  );

  registerRetakeTools(server, studio, { safe });
  registerStyleTools(server, studio, { safe, actor });
}

// Trim tools: cut the video like an editor (split, ripple delete, lift, trim, move pieces, keep only, cut pauses and
// phrases, close gaps). Every call is one revision (one undo step for plan + edl + words); previews write nothing;
// the source video is only read. Service: services/trim.ts.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import { listPieces, trimEdit, type TrimRequest } from '../services/trim.js';
import type { JobInfo } from '../types.js';

export const TRIM_TOOL_NAMES = ['list_pieces', 'split_at', 'delete_range', 'ripple_delete_pieces', 'lift_pieces', 'trim_piece', 'set_piece', 'move_piece', 'close_gaps', 'keep_only', 'cut_silences', 'cut_phrase'];

type Extra = { signal: AbortSignal };

const json = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }] });

/** The project-scoped tool wrapper of createMcpServer: refuses a project outside the session's scope and turns
 *  service errors into tool errors the model can read and fix. */
export type ScopedSafe = <A>(fn: (args: A, extra: Extra) => Promise<CallToolResult>) => (args: A, extra: unknown) => Promise<CallToolResult>;

const TIME = 'seconds in EDIT time (the cut video)';
const projectId = z.string().describe('project id from list_projects / open_project');
const dryRun = z.boolean().optional().describe('true = report what would change (pieces, clips, words, duration) and write nothing');
const removeOrphans = z.boolean().optional().describe('clips that sat entirely on removed footage: true = delete them; default false = keep them at the cut point (reported in "orphaned")');
const baseRev = z.string().nullable().optional().describe('optional: the edl revision you read (get_project "revs.edl"); a conflict error means the cut changed since - re-read and redo');
const wait = z.boolean().optional().describe('true = wait until the re-cut job finishes; default false returns the job at once');
const mode = z.enum(['suggest', 'apply']).optional().describe('suggest (default) = return the ranges it WOULD cut and change nothing; apply = cut them (one undo step)');
const rows = z
  .union([z.literal('all'), z.array(z.string()).min(1)])
  .optional();

const COMMON = 'One call = one revision = one undo step (plan + edl + words together); the source video is never modified (only edl.json / plan.json / words_out.json, then the re-cut job).';
const RIPPLE = 'Ripple: clips and words after the change move with the footage exactly like in the editor (clips on locked rows keep their times; words that were cut away are dropped).';
const LIFT = 'Lift (no ripple): like the editor\'s selection tool, only that footage goes and a GAP stays (gap_before of the next piece: black picture and silence in the cut and the export); nothing else moves - every other moment stays at its time, clips and words included (words of the removed footage are dropped). close_gaps with rows ["footage"] closes gaps later.';

async function finish(studio: Studio, r: Awaited<ReturnType<typeof trimEdit>>, doWait: boolean | undefined, extra: Extra) {
  let job: JobInfo | null = r.job;
  if (job && doWait) {
    const aborted = new Promise<JobInfo>((resolve) => extra.signal.addEventListener('abort', () => resolve(studio.job(job!.id)), { once: true }));
    job = await Promise.race([studio.jobs.wait(job.id), aborted]);
  }
  return json({ ...r, job: job ? { jobId: job.id, kind: job.kind, state: job.state, progress: job.progress, error: job.error } : null });
}

export function registerTrimTools(server: McpServer, studio: Studio, safe: ScopedSafe): void {
  const run = (op: TrimRequest['op']) =>
    safe(async (args: Record<string, unknown>, extra) => {
      const { id, wait: w, ...rest } = args as { id: string; wait?: boolean } & Record<string, unknown>;
      return finish(studio, await trimEdit(studio, id, { ...(rest as Omit<TrimRequest, 'op'>), op }, { source: 'ai' }), w, extra);
    });

  server.registerTool(
    'list_pieces',
    {
      title: 'Footage pieces of the cut',
      description:
        'The kept pieces of the raw source in edit order: index (0-based, used by the trim tools), start / end / duration = where the piece is on the TIMELINE (edit seconds), ' +
        'in / out (= source_start / source_end) = which part of the source FILE it shows, gap_before (empty timeline before it) and "gaps", ' +
        'suggested_remove (dead air the analysis proposes cutting; nothing is removed until you do it) and the words said in each. Read it before trimming.',
      inputSchema: { id: projectId, words: z.boolean().optional().describe('include the text said in each piece (default true)') },
    },
    safe(async ({ id, words }: { id: string; words?: boolean }) => json(await listPieces(studio, id, { words }))),
  );

  server.registerTool(
    'split_at',
    {
      title: 'Split at a time (razor)',
      description:
        `Cut at time t (${TIME}, snapped to a frame): the footage piece under t becomes two pieces (nothing moves). ` +
        'rows also splits effect clips crossing t: ["footage", "overlay", ...] (row ids from list_rows; "footage" = the base video pieces), or "all". ' +
        `Default: only the footage. ${COMMON}`,
      inputSchema: { id: projectId, t: z.number().describe(TIME), rows: rows.describe('what to split: "all", or a list of "footage" and row ids (default ["footage"])'), dry_run: dryRun, base_rev: baseRev, wait },
    },
    run('split_at'),
  );

  server.registerTool(
    'delete_range',
    {
      title: 'Delete a time range',
      description:
        `Remove start..end (${TIME}). ripple true (default): the footage in that range is removed and everything after moves left (closes the gap). ${RIPPLE} ` +
        `ripple false (lift): what is in the range on the chosen rows goes (effect clips removed, trimmed or split; with "footage" or "all" the video too) and a gap stays. ${LIFT} ` +
        COMMON,
      inputSchema: {
        id: projectId,
        start: z.number().describe(TIME),
        end: z.number().describe(TIME),
        ripple: z.boolean().optional().describe('true (default) = remove the footage and close the gap; false = lift: leave a gap, move nothing'),
        rows: rows.describe('lift only: which rows to clear ("all" default = the footage and every row; or "footage" / row ids)'),
        remove_orphans: removeOrphans,
        dry_run: dryRun,
        base_rev: baseRev,
        wait,
      },
    },
    run('delete_range'),
  );

  server.registerTool(
    'ripple_delete_pieces',
    {
      title: 'Delete footage pieces',
      description: `Delete whole footage pieces by index (list_pieces; e.g. the suggested_remove ones) and close the gaps. ${RIPPLE} At least one piece must stay. ${COMMON}`,
      inputSchema: { id: projectId, pieces: z.array(z.number().int()).min(1).describe('0-based piece indexes'), remove_orphans: removeOrphans, dry_run: dryRun, base_rev: baseRev, wait },
    },
    run('ripple_delete_pieces'),
  );

  server.registerTool(
    'lift_pieces',
    {
      title: 'Lift footage pieces (leave a gap)',
      description: `Remove whole footage pieces by index (list_pieces) and leave a gap of their length where they were. ${LIFT} At least one piece must stay. ${COMMON}`,
      inputSchema: { id: projectId, pieces: z.array(z.number().int()).min(1).describe('0-based piece indexes'), dry_run: dryRun, base_rev: baseRev, wait },
    },
    run('lift_pieces'),
  );

  server.registerTool(
    'set_piece',
    {
      title: 'Place a piece: which part of the file, where on the timeline',
      description:
        'Set a footage piece explicitly: in / out = the part of the source FILE it shows (source seconds), start = where it starts on the TIMELINE (edit seconds). ' +
        'Example: show seconds 12.0-15.5 of the file at 30.0 s on the timeline -> {piece, in: 12, out: 15.5, start: 30}. Any of them may be left out (they keep their value). ' +
        'Default (ripple false): nothing else moves - the piece must fit between the end of the piece before it and the start of the piece after it (the space around it becomes gap); ' +
        'ripple true: the pieces after it move with its new end. Errors explain the valid ranges (out past the end of the file, a part of the file another piece already shows, no room). ' +
        `Snapped to frames. ${COMMON}`,
      inputSchema: {
        id: projectId,
        piece: z.number().int().describe('0-based piece index (list_pieces)'),
        in: z.number().optional().describe('source seconds where it starts showing the file'),
        out: z.number().optional().describe('source seconds where it stops'),
        start: z.number().optional().describe(`${TIME} where the piece starts on the timeline`),
        ripple: z.boolean().optional().describe('default false = move nothing else; true = the pieces after follow its end'),
        remove_orphans: removeOrphans,
        dry_run: dryRun,
        base_rev: baseRev,
        wait,
      },
    },
    run('set_piece'),
  );

  server.registerTool(
    'trim_piece',
    {
      title: 'Trim a piece edge',
      description:
        'Move the start or end edge of a footage piece. Either delta (seconds: start +0.5 drops its first half second, end -0.5 its last; start -x / end +x bring back ' +
        `source footage) or to (the ${TIME} the edge goes to: start to=2.0 cuts the piece from its start up to 2.0). Snapped to frames; limits (source start / end, footage another piece already shows) are explained in the error. ` +
        `ripple true (default): ${RIPPLE} ripple false: ${LIFT} (an edge then only grows into a gap next to it). ${COMMON}`,
      inputSchema: {
        id: projectId,
        piece: z.number().int().describe('0-based piece index (list_pieces)'),
        edge: z.enum(['start', 'end']),
        delta: z.number().optional().describe('seconds the edge moves (+ = later)'),
        to: z.number().optional().describe(`${TIME} the edge moves to`),
        ripple: z.boolean().optional().describe('true (default) = the pieces after follow; false = leave a gap, move nothing'),
        remove_orphans: removeOrphans,
        dry_run: dryRun,
        base_rev: baseRev,
        wait,
      },
    },
    run('trim_piece'),
  );

  server.registerTool(
    'move_piece',
    {
      title: 'Reorder footage pieces',
      description: `Move footage piece "from" so it ends up at position "to" (0-based, in the new order). Clips and words on it travel with it. ${COMMON}`,
      inputSchema: { id: projectId, from: z.number().int(), to: z.number().int(), dry_run: dryRun, base_rev: baseRev, wait },
    },
    run('move_piece'),
  );

  server.registerTool(
    'close_gaps',
    {
      title: 'Close gaps',
      description:
        'Pull the effect clips of rows left so no empty space remains between them: each clip starts where the previous clip of its row ends (+ gap); the first clip of a row stays, ' +
        'time params move with the clip. rows: row ids, "footage" (the gaps between the video pieces, left by lifts and plain trims: closed with ripple - the pieces, clips and words after them move left; ' +
        'pieces limits it to the gaps before those pieces), or "all" (the footage and every unlocked row except transitions, which sit on cuts, and captions, which follow the words; name them to include captions). ' +
        COMMON,
      inputSchema: {
        id: projectId,
        rows: z.union([z.literal('all'), z.array(z.string()).min(1)]).describe('row ids (list_rows), "footage", or "all"'),
        gap: z.number().min(0).optional().describe('seconds left between clips (default 0; not for the footage)'),
        pieces: z.array(z.number().int()).optional().describe('footage only: close just the gaps before these pieces'),
        remove_orphans: removeOrphans,
        dry_run: dryRun,
      },
    },
    run('close_gaps'),
  );

  server.registerTool(
    'keep_only',
    {
      title: 'Keep only some ranges',
      description: `Keep only these ranges (${TIME}, not overlapping) and remove everything else of the footage (ripple, one step). ${RIPPLE} ${COMMON}`,
      inputSchema: {
        id: projectId,
        ranges: z.array(z.object({ start: z.number(), end: z.number() })).min(1).describe(`ranges to keep, ${TIME}`),
        remove_orphans: removeOrphans,
        dry_run: dryRun,
        base_rev: baseRev,
        wait,
      },
    },
    run('keep_only'),
  );

  server.registerTool(
    'cut_silences',
    {
      title: 'Cut the pauses between words',
      description:
        'Find the pauses between words (from the transcript) of at least min_pause seconds and cut them, keeping padding seconds of silence next to the words. ' +
        `mode suggest (default) only returns the pauses it would cut; mode apply cuts them all in one step (nothing is ever cut on its own). ${RIPPLE} ${COMMON}`,
      inputSchema: {
        id: projectId,
        min_pause: z.number().optional().describe('shortest pause that is cut, seconds (default 0.6)'),
        padding: z.number().optional().describe('silence kept on each side of the words, seconds (default 0.12)'),
        ends: z.boolean().optional().describe('also cut the silence before the first word and after the last (default true)'),
        mode,
        remove_orphans: removeOrphans,
        base_rev: baseRev,
        wait,
      },
    },
    run('cut_silences'),
  );

  server.registerTool(
    'cut_phrase',
    {
      title: 'Cut a phrase that is said',
      description:
        'Remove the time where a word or phrase is said (filler words like "um", a bad take of a repeated line): found in the transcript like find_phrase (case, accents, punctuation ignored), ' +
        'plus padding on each side (never into the neighbouring words). With several matches pick occurrence (1-based, time order) or all: true. ' +
        `mode suggest (default) lists the matches and what would be cut; mode apply cuts. ${RIPPLE} ${COMMON}`,
      inputSchema: {
        id: projectId,
        text: z.string().min(1).describe('word or phrase'),
        occurrence: z.number().int().min(1).optional().describe('which match to cut (1 = first said)'),
        all: z.boolean().optional().describe('cut every match'),
        padding: z.number().optional().describe('seconds also cut on each side (default 0.05)'),
        mode,
        remove_orphans: removeOrphans,
        base_rev: baseRev,
        wait,
      },
    },
    run('cut_phrase'),
  );
}

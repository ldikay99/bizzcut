// Retakes as suggested cuts (docs/AI.md "Retakes and suggested cuts"): find_retakes lists the places a cut might go
// (retakes, false starts, fillers, talking to yourself, alternate hooks) from the words and their times; cut_retakes
// removes exactly the candidates it is given, as one undo step, after showing how each join reads. Nothing is ever
// removed on its own and the source video is never modified. Service: services/retakes.ts.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import { findRetakes, retakeCuts, type Kind } from '../services/retakes.js';
import { listPieces, trimEdit } from '../services/trim.js';
import { findHighlights } from '../services/highlights.js';
import type { JobInfo } from '../types.js';
import type { ScopedSafe } from './trimTools.js';

export const RETAKE_TOOL_NAMES = ['find_retakes', 'cut_retakes', 'find_highlights'];

const json = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }] });
const projectId = z.string().describe('project id from list_projects / open_project');
const KINDS = ['false_start', 'retake', 'filler', 'meta', 'alt_hook'] as const;
const lang = {
  keep_fillers: z.boolean().optional().describe('the user keeps every filler: none is suggested'),
  extra_fillers: z.array(z.string().max(40)).max(50).optional().describe('fillers in the language of the video, e.g. for Spanish ["o sea", "este", "tipo", "bueno"]: you translate; English ones are built in'),
  extra_meta: z.array(z.string().max(60)).max(50).optional().describe('"talking to myself" phrases in the language of the video, e.g. ["perdón", "otra vez", "espera"]; English ones are built in'),
  extra_hesitations: z.array(z.string().max(20)).max(30).optional().describe('more hesitation sounds to treat like um / uh (always suggested)'),
};

export function registerRetakeTools(server: McpServer, studio: Studio, h: { safe: ScopedSafe }) {
  const { safe } = h;

  server.registerTool(
    'find_retakes',
    {
      title: 'Find retakes, false starts and fillers (suggestions)',
      description:
        'Read a raw talking take and list every place a cut might go, from the words and their timing: retake (a line said again within 40 s: the last good take usually wins), false_start (an opening repeated right away, or a short phrase that stops before a pause), ' +
        'filler (um / uh and other hesitation sounds: high confidence; soft fillers like "you know": check them), meta (talking to yourself: "wait", "sorry", "let me start again"), alt_hook (takes of the opening line recorded after the body). ' +
        'Each candidate has its edit-time range, the words it removes, what is said again and when, a confidence and why. Also the transcript as phrase lines with the pauses, to judge each one. ' +
        'Works in any language: give extra_fillers / extra_meta in the language of the video. NOTHING is cut: decide, then cut_retakes {ids}. Needs the words (transcribe first).',
      inputSchema: {
        id: projectId,
        kinds: z.array(z.enum(KINDS)).optional().describe('only these kinds'),
        transcript: z.boolean().optional().describe('include the phrase lines (default true)'),
        ...lang,
      },
    },
    safe(async ({ id, ...opts }: { id: string; kinds?: Kind[]; transcript?: boolean; keep_fillers?: boolean; extra_fillers?: string[]; extra_meta?: string[]; extra_hesitations?: string[] }) => json(await findRetakes(studio, id, opts))),
  );

  server.registerTool(
    'cut_retakes',
    {
      title: 'Cut the chosen retakes',
      description:
        'Remove the candidates you chose from find_retakes (ids, with the same extra_* options you used there) from the footage, ripple: the later footage, clips and words close up, as ONE undo step. ' +
        'mode "suggest" (default) changes nothing and returns the ranges and how every join reads ("... before | after ..."): read them like the viewer will hear them and drop a candidate whose join reads wrong. ' +
        'mode "apply" cuts. Ids change when the words change: call find_retakes again after any cut. The source video is never modified (the cut keeps the edit-time ranges in between).',
      inputSchema: {
        id: projectId,
        ids: z.array(z.string()).min(1).max(500).describe('candidate ids from find_retakes'),
        mode: z.enum(['suggest', 'apply']).optional(),
        remove_orphans: z.boolean().optional().describe('clips that sat entirely on removed footage: true deletes them (default: kept at the cut)'),
        ...lang,
      },
    },
    safe(async ({ id, ids, mode, remove_orphans, ...opts }: { id: string; ids: string[]; mode?: 'suggest' | 'apply'; remove_orphans?: boolean; keep_fillers?: boolean; extra_fillers?: string[]; extra_meta?: string[]; extra_hesitations?: string[] }) => {
      const cuts = await retakeCuts(studio, id, ids, opts);
      if ((mode ?? 'suggest') === 'suggest') return json({ applied: false, ...cuts, note: 'suggestion only: nothing was changed (mode: "apply" cuts these ranges, one undo step)' });
      const { duration } = await listPieces(studio, id, { words: false });
      // keep everything between the removed ranges
      const keep: { start: number; end: number }[] = [];
      let t = 0;
      for (const r of cuts.ranges) {
        if (r.start > t + 1e-3) keep.push({ start: t, end: Math.min(r.start, duration) });
        t = Math.max(t, r.end);
      }
      if (t < duration - 1e-3) keep.push({ start: t, end: duration });
      const r = await trimEdit(studio, id, { op: 'keep_only', ranges: keep, remove_orphans }, { source: 'ai' });
      const job = r.job as JobInfo | null;
      return json({ applied: true, removed_seconds: r.removed_seconds, ranges: cuts.ranges, joins: cuts.joins, duration: r.duration, rev: r.rev, notes: r.notes, job: job ? { jobId: job.id, state: job.state } : null });
    }),
  );

  server.registerTool(
    'find_highlights',
    {
      title: 'Find the best moments for shorts',
      description:
        'For a long video or a podcast (transcribed): every run of whole sentences inside the length you ask (default 20-40 s) is measured from the words - speech rate against the whole video, words in the first 3 s, numbers, a question in the hook, ' +
        'loudness against the rest (when the waveform exists), ending on a sentence end, opening that leans on earlier context ("as I said": give context_openers in the language of the video) - and the best that never overlap come back as a shortlist with their hook and last line. ' +
        'Judge each on the hook alone, whether a stranger can follow it and whether it pays off; drop ad reads, intros, sign-offs and dated claims. Nothing is cut: show the user the picks first.',
      inputSchema: {
        id: projectId,
        min: z.number().min(5).max(170).optional().describe('shortest clip, s (default 20)'),
        max: z.number().min(6).max(180).optional().describe('longest clip, s (default 40)'),
        count: z.number().int().min(1).max(20).optional().describe('how many to shortlist (default 8)'),
        context_openers: z.array(z.string().max(60)).max(40).optional().describe('openings that need earlier context, in the language of the video, e.g. ["como te dije", "por eso"]'),
      },
    },
    safe(async ({ id, ...opts }: { id: string; min?: number; max?: number; count?: number; context_openers?: string[] }) => json(await findHighlights(studio, id, opts))),
  );
}

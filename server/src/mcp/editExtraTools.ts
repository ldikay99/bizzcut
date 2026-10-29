// Editor actions with no tool of their own until now: reframe the whole video (plan.framing), correct single caption
// words, duplicate clips. Each call is one validated revision (one undo step). Services: extraEdits.ts.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import { mediaScope, type Actor } from '../services/scope.js';
import { duplicateClips, editWords, setFraming } from '../services/extraEdits.js';
import type { ScopedSafe } from './trimTools.js';

export const EXTRA_TOOL_NAMES = ['set_framing', 'edit_words', 'duplicate_clips'];

const json = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }] });
const projectId = z.string().describe('project id from list_projects / open_project');
const baseRev = z.number().int().min(0).nullable().optional().describe('optional: the plan revision you read (get_project "rev")');

export function registerExtraTools(server: McpServer, studio: Studio, h: { safe: ScopedSafe; actor: Actor }) {
  const { safe, actor } = h;

  server.registerTool(
    'set_framing',
    {
      title: 'Reframe the whole video',
      description:
        'Scale and move the base video of the whole edit (plan.framing), like dragging the video on the player: zoom 0.1-8 (1 = as shot, 1.15 = 15 % closer) about the frame centre, then x / y in fractions of the frame (+ = right / down). ' +
        'Applied before every effect, so graphics follow the reframed person. Keep |x|, |y| <= (zoom - 1) / 2 or black shows at the edge (a warning says so). Only the given keys change; reset: true removes it. ' +
        'Per layout framing (refs push, splits, media splits) is frame_x / frame_y / frame_zoom on that clip (update_clip).',
      inputSchema: { id: projectId, zoom: z.number().optional(), x: z.number().optional(), y: z.number().optional(), reset: z.boolean().optional(), base_rev: baseRev },
    },
    safe(async ({ id, base_rev, ...patch }: { id: string; zoom?: number; x?: number; y?: number; reset?: boolean; base_rev?: number | null }) => json(await setFraming(studio, id, patch, base_rev))),
  );

  server.registerTool(
    'edit_words',
    {
      title: 'Correct caption words',
      description:
        'Fix some words the captions read (the transcript panel\'s word edit), without sending the whole list: changes = [{index, w?, s?, e?, remove?}] with index from get_transcript words (0-based; find_phrase finds them), ' +
        'w the corrected text, s / e its edit-time seconds. Every captions clip shows the change. One words revision (undo restores it).',
      inputSchema: {
        id: projectId,
        changes: z.array(z.object({ index: z.number().int().min(0), w: z.string().optional(), s: z.number().optional(), e: z.number().optional(), remove: z.boolean().optional() })).min(1).max(5000),
        base_rev: z.string().nullable().optional().describe('optional: the words revision you read (get_project "revs.words")'),
      },
    },
    safe(async ({ id, changes, base_rev }: { id: string; changes: { index: number; w?: string; s?: number; e?: number; remove?: boolean }[]; base_rev?: string | null }) => json(await editWords(studio, id, changes, base_rev))),
  );

  server.registerTool(
    'duplicate_clips',
    {
      title: 'Duplicate clips',
      description:
        'Copy clips with every param, keyframes and name (Ctrl+D / copy + paste in the editor): by default right after the last of them; at = where the first copy starts (the others keep their distances), or offset = seconds to shift. ' +
        'Time params (a transition\'s at, times, ticks) move with the copy. track "new" puts the copies on new rows on top. Checked like edit_clips; one undo step. Returns the new ids.',
      inputSchema: {
        id: projectId,
        clipIds: z.array(z.string()).min(1).max(200),
        at: z.number().min(0).optional().describe('edit-time start of the first copy'),
        offset: z.number().optional().describe('or: shift every copy by this many seconds'),
        track: z.enum(['same', 'new']).optional(),
        dry_run: z.boolean().optional(),
        base_rev: baseRev,
      },
    },
    safe(async ({ id, ...req }: { id: string; clipIds: string[]; at?: number; offset?: number; track?: 'same' | 'new'; dry_run?: boolean; base_rev?: number | null }) => {
      const m = await mediaScope(studio, actor, await studio.projects.resolve(id));
      return json(await duplicateClips(studio, id, { ...req, media: m ? (plan, touched) => m.plan(plan, touched) : undefined }));
    }),
  );
}

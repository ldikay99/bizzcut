// REST for the trim tools (services/trim.ts): GET /api/projects/:id/pieces and POST /api/projects/:id/trim/<op>.
// Same validation, previews and one-revision saves as the MCP tools.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Studio } from '../services/studio.js';
import { listPieces, trimEdit, type TrimOpName, type TrimRequest } from '../services/trim.js';
import { idParams, obj, S } from './schemas.js';

const T = { type: 'number', description: 'seconds, edit time' };
const rowsSchema = { description: '"all" or a list of row ids ("footage" = the base video pieces)', anyOf: [{ type: 'string', enum: ['all'] }, { type: 'array', items: { type: 'string' } }] };
const common = {
  dry_run: { type: 'boolean', description: 'report what would change, write nothing' },
  base_rev: { type: ['string', 'null'], description: 'edl revision read (revs.edl); 409 when it changed since' },
};
const orphans = { remove_orphans: { type: 'boolean', description: 'delete clips that sat entirely on removed footage (default: keep them at the cut)' } };
const mode = { mode: { type: 'string', enum: ['suggest', 'apply'], description: 'suggest (default) reports only; apply cuts' } };

const OPS: Record<TrimOpName, { summary: string; id: string; body: Record<string, unknown>; required: string[] }> = {
  split_at: { summary: 'Split the footage piece (and optionally clips) at a time', id: 'trimSplitAt', body: { t: T, rows: rowsSchema }, required: ['t'] },
  delete_range: {
    summary: 'Delete a time range: ripple (remove footage, close the gap) or lift (effect clips only)',
    id: 'trimDeleteRange',
    body: { start: T, end: T, ripple: { type: 'boolean', description: 'default true' }, rows: rowsSchema, ...orphans },
    required: ['start', 'end'],
  },
  ripple_delete_pieces: { summary: 'Delete footage pieces by index and close the gaps', id: 'trimDeletePieces', body: { pieces: { type: 'array', items: { type: 'integer' }, minItems: 1 }, ...orphans }, required: ['pieces'] },
  trim_piece: {
    summary: 'Move the start or end edge of a footage piece (ripple)',
    id: 'trimPiece',
    body: { piece: { type: 'integer' }, edge: { type: 'string', enum: ['start', 'end'] }, delta: { type: 'number' }, to: T, ...orphans },
    required: ['piece', 'edge'],
  },
  move_piece: { summary: 'Reorder footage pieces', id: 'trimMovePiece', body: { from: { type: 'integer' }, to: { type: 'integer' } }, required: ['from', 'to'] },
  close_gaps: { summary: 'Pull the clips of rows left so no empty space remains between them', id: 'trimCloseGaps', body: { rows: rowsSchema, gap: { type: 'number', minimum: 0 } }, required: ['rows'] },
  keep_only: {
    summary: 'Keep only these edit-time ranges of the footage (ripple)',
    id: 'trimKeepOnly',
    body: { ranges: { type: 'array', minItems: 1, items: obj({ start: T, end: T }, ['start', 'end']) }, ...orphans },
    required: ['ranges'],
  },
  cut_silences: {
    summary: 'Pauses between words: suggest them or cut them',
    id: 'trimCutSilences',
    body: { min_pause: { type: 'number' }, padding: { type: 'number' }, ends: { type: 'boolean' }, ...mode, ...orphans },
    required: [],
  },
  cut_phrase: {
    summary: 'A phrase said in the transcript: suggest or cut it',
    id: 'trimCutPhrase',
    body: { text: { type: 'string' }, occurrence: { type: 'integer', minimum: 1 }, all: { type: 'boolean' }, padding: { type: 'number' }, ...mode, ...orphans },
    required: ['text'],
  },
};

const DESC =
  'One call = one revision (one undo step restores plan + edl + words). Clips and words ripple with the footage like in the editor. ' +
  'The source video is never modified; when the footage changes, the response carries the re-cut job. 400 explains what is wrong (valid range, edit duration...).';

export function registerTrimRoutes(app: FastifyInstance, studio: Studio): void {
  app.route({
    method: 'GET',
    url: '/api/projects/:id/pieces',
    schema: {
      summary: 'Footage pieces in edit order (index, edit and source times, suggested cuts, what is said)',
      tags: ['cut'],
      operationId: 'listPieces',
      params: idParams,
      querystring: obj({ words: { type: 'string', description: '0 = without the text of each piece' } }),
    },
    config: { openapi: { responses: { 200: obj({ duration: { type: 'number' }, pieces: { type: 'array' } }) } } },
    handler: (req: FastifyRequest) => listPieces(studio, (req.params as { id: string }).id, { words: (req.query as { words?: string }).words !== '0' }),
  });
  for (const [op, d] of Object.entries(OPS) as [TrimOpName, (typeof OPS)[TrimOpName]][]) {
    app.route({
      method: 'POST',
      url: `/api/projects/:id/trim/${op}`,
      schema: { summary: d.summary, description: DESC, tags: ['cut'], operationId: d.id, params: idParams, body: obj({ ...d.body, ...common }, d.required) },
      config: { openapi: { responses: { 200: obj({ ok: { type: 'boolean' }, applied: { type: 'boolean' }, summary: { type: 'string' }, pieces: { type: 'array' }, job: { anyOf: [S.job, { type: 'null' }] } }) } } },
      handler: (req: FastifyRequest) => {
        const client = req.headers['x-reel-client'];
        return trimEdit(studio, (req.params as { id: string }).id, { ...((req.body ?? {}) as Omit<TrimRequest, 'op'>), op }, {
          source: 'api',
          client: typeof client === 'string' && /^[A-Za-z0-9_-]{4,64}$/.test(client) ? client : undefined,
        });
      },
    });
  }
}

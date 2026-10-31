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
    summary: 'Delete a time range: ripple (remove footage, close up) or lift (ripple: false: what is there goes, a gap stays, nothing moves)',
    id: 'trimDeleteRange',
    body: { start: T, end: T, ripple: { type: 'boolean', description: 'default true' }, rows: rowsSchema, ...orphans },
    required: ['start', 'end'],
  },
  ripple_delete_pieces: { summary: 'Delete footage pieces by index and close up (ripple)', id: 'trimDeletePieces', body: { pieces: { type: 'array', items: { type: 'integer' }, minItems: 1 }, ...orphans }, required: ['pieces'] },
  lift_pieces: { summary: 'Lift footage pieces by index: a gap (black, silence) stays, nothing moves', id: 'trimLiftPieces', body: { pieces: { type: 'array', items: { type: 'integer' }, minItems: 1 } }, required: ['pieces'] },
  trim_piece: {
    summary: 'Move the start or end edge of a footage piece (ripple by default; ripple: false leaves a gap and moves nothing)',
    id: 'trimPiece',
    body: { piece: { type: 'integer' }, edge: { type: 'string', enum: ['start', 'end'] }, delta: { type: 'number' }, to: T, ripple: { type: 'boolean', description: 'default true' }, ...orphans },
    required: ['piece', 'edge'],
  },
  set_piece: {
    summary: 'Place a footage piece explicitly: in / out (source seconds it shows) and start (timeline seconds)',
    id: 'trimSetPiece',
    body: {
      piece: { type: 'integer' },
      in: { type: 'number', description: 'source seconds the piece starts showing' },
      out: { type: 'number', description: 'source seconds it stops showing' },
      start: { type: 'number', description: 'edit seconds where it starts on the timeline (default: where it is)' },
      ripple: { type: 'boolean', description: 'default false: nothing else moves (it must fit between its neighbours); true: the pieces after move with its end' },
      ...orphans,
    },
    required: ['piece'],
  },
  roll_pieces: {
    summary: 'Roll the edit point between a footage piece and the next one (to: edit time, or delta): the length of the edit and every clip stay',
    id: 'trimRollPieces',
    body: { piece: { type: 'integer', description: 'the left piece' }, to: T, delta: { type: 'number' } },
    // checked by the op itself (after the project lookup)
    required: [],
  },
  move_piece: { summary: 'Reorder footage pieces', id: 'trimMovePiece', body: { from: { type: 'integer' }, to: { type: 'integer' } }, required: ['from', 'to'] },
  close_gaps: {
    summary: 'Close empty space: between the clips of rows, or ("footage") the gaps between the video pieces (ripple)',
    id: 'trimCloseGaps',
    body: { rows: rowsSchema, gap: { type: 'number', minimum: 0 }, pieces: { type: 'array', items: { type: 'integer' }, description: 'footage: only the gaps before these pieces' } },
    required: ['rows'],
  },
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

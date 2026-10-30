// The emoji and sticker library over REST (services/emoji.ts, docs/EMOJI.md): categories and pages of names, a keyword
// search, small PNG previews (also as signed links for MCP clients), and the drawings of a few items for the editor's
// live preview. The REST API acts as the owner; a tenant-aware server swaps in the request's actor here.
import type { FastifyRequest } from 'fastify';
import type { Studio } from '../services/studio.js';
import { EMOJI_DRAW_MAX, EMOJI_PAGE_MAX, EMOJI_SEARCH_MAX, emojis } from '../services/emoji.js';
import { OWNER_ACTOR } from '../services/scope.js';
import { HttpError } from '../types.js';
import { sendFile } from './media.js';
import type { Def, Handler } from './routes.js';
import { obj } from './schemas.js';

const Q = (req: FastifyRequest) => (req.query ?? {}) as Record<string, string>;
const P = (req: FastifyRequest) => req.params as Record<string, string>;
const n = (v: unknown) => (v === undefined || v === '' ? undefined : Number(v));

export function registerEmojiRoutes(def: (d: Def, h: Handler) => unknown, studio: Studio): void {
  def(
    {
      method: 'GET',
      url: '/api/emojis',
      summary: `The emoji library: categories with counts and one page (up to ${EMOJI_PAGE_MAX}) of names with keywords`,
      tags: ['emoji'],
      operationId: 'list_emojis',
      query: obj({ category: { type: 'string' }, page: { type: 'string' }, page_size: { type: 'string' } }),
    },
    (req) => emojis(studio).list(OWNER_ACTOR, { category: Q(req).category || undefined, page: n(Q(req).page), page_size: n(Q(req).page_size) }),
  );
  def(
    {
      method: 'GET',
      url: '/api/emojis/search',
      summary: `Up to ${EMOJI_SEARCH_MAX} emojis for English keywords, with preview urls`,
      tags: ['emoji'],
      operationId: 'search_emojis',
      query: obj({ query: { type: 'string' }, category: { type: 'string' }, style: { type: 'string', enum: ['volume', 'flat'] }, limit: { type: 'string' } }),
    },
    (req) => emojis(studio).search(OWNER_ACTOR, { query: Q(req).query ?? '', category: Q(req).category || undefined, style: Q(req).style, limit: n(Q(req).limit) }),
  );
  def(
    {
      method: 'GET',
      url: '/api/emojis/draw',
      summary: `Drawings of up to ${EMOJI_DRAW_MAX} items (names=a,b,c) for the editor's live preview`,
      tags: ['emoji'],
      operationId: 'emojiDrawings',
      query: obj({ names: { type: 'string' } }),
    },
    (req) => emojis(studio).draw(String(Q(req).names ?? '').split(',')),
  );
  def(
    {
      method: 'GET',
      url: '/api/emoji-previews/:file',
      summary: 'A PNG preview of an item: <name>.<volume|flat>.<64|128|256>.png',
      tags: ['emoji'],
      operationId: 'emojiPreview',
      params: obj({ file: { type: 'string' } }, ['file']),
    },
    async (req, reply) => {
      const m = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.(volume|flat)\.(64|128|256)\.png$/.exec(P(req).file ?? '');
      if (!m) throw new HttpError(404, 'preview names look like heart.volume.128.png');
      const file = await emojis(studio).preview(m[1]!, m[2]!, Number(m[3]));
      return sendFile(req, reply, file, 'public, max-age=86400', { type: 'image/png' });
    },
  );
}

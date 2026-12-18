// MCP tools over our own emoji and sticker library (services/emoji.ts, docs/EMOJI.md): browse categories and pages of
// names, search a few by English keyword with small preview images, then place one with the `emoji` effect. Rate
// limited per token like the other catalogue tools; searches go to the idea vault (a search with no match is a gap).
import { promises as fs } from 'node:fs';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Actor } from '../services/scope.js';
import type { Studio } from '../services/studio.js';
import { EMOJI_PAGE_MAX, EMOJI_SEARCH_MAX, emojiLibrary, emojis } from '../services/emoji.js';

type Safe = <A>(fn: (args: A, extra: never) => Promise<CallToolResult>) => (args: A, extra: unknown) => Promise<CallToolResult>;

export const EMOJI_TOOL_NAMES = ['list_emojis', 'search_emojis'];

export const EMOJI_HOW =
  'Place one with edit_clips add {fx: "emoji", start, end, params: {name, style: "volume" (soft 3D) | "flat", anim: "pop" | "bounce" | "wiggle" | "float" | "spin-in" | "burst" | "none", ' +
  'size (x frame width, 0.18), anchor (face-right, above-head, corners, center, custom + x / y), color / color2 / color3 (recolour: the brand kit palette, or a skin tone for hands), outline (white sticker rim)}}. ' +
  'Names and keywords are English: translate what the user says. Keep emojis off the face and one or two at a time.';

export function registerEmojiTools(server: McpServer, studio: Studio, h: { safe: Safe; json: (v: unknown) => CallToolResult; actor: Actor }) {
  const { safe, json, actor } = h;
  const cats = Object.keys(emojiLibrary(studio.cfg.repoRoot).categories);

  server.registerTool(
    'list_emojis',
    {
      title: 'Emoji and sticker library',
      description:
        `Our own emoji and sticker library (two styles: volume = soft 3D, flat = 2D): the categories with their counts, then one page (up to ${EMOJI_PAGE_MAX}) of names with keywords. ` +
        `Categories: ${cats.join(', ')}. Use search_emojis to find a few by keyword with previews. ${EMOJI_HOW}`,
      inputSchema: {
        category: z.string().optional().describe(`one of ${cats.join(', ')}`),
        page: z.number().int().min(1).optional(),
        page_size: z.number().int().min(1).max(EMOJI_PAGE_MAX).optional(),
      },
    },
    safe(async (a: { category?: string; page?: number; page_size?: number }) => json({ ...(await emojis(studio).list(actor, a)), how: EMOJI_HOW })),
  );

  server.registerTool(
    'search_emojis',
    {
      title: 'Search emojis and stickers',
      description:
        `A few items (up to ${EMOJI_SEARCH_MAX}) of the emoji library for English keywords ("heart", "money", "thumbs up", "tooth", "calendar check", "fire"): name, category, keywords and a small preview link ` +
        `(signed, 1 h). images: true also returns the previews as images to look at. ${EMOJI_HOW}`,
      inputSchema: {
        query: z.string().min(1).max(200).describe('English keywords of what to show'),
        category: z.string().optional().describe(`only this category: ${cats.join(', ')}`),
        style: z.enum(['volume', 'flat']).optional().describe('style of the previews (default volume)'),
        limit: z.number().int().min(1).max(EMOJI_SEARCH_MAX).optional().describe('default 5'),
        images: z.boolean().optional().describe('true = the previews as images too (128 px each)'),
      },
    },
    safe(async (a: { query: string; category?: string; style?: string; limit?: number; images?: boolean }) => {
      const svc = emojis(studio);
      const r = await svc.search(actor, a, (n, s) => svc.previewLink(n, s));
      const out = json({ ...r, how: EMOJI_HOW });
      if (a.images && r.items.length) {
        for (const it of r.items) {
          const file = await svc.preview(it.name, r.style, 128).catch(() => null);
          if (file) out.content.push({ type: 'image', data: (await fs.readFile(file)).toString('base64'), mimeType: 'image/png' });
        }
      }
      return out;
    }),
  );
}

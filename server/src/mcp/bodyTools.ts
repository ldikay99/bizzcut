// MCP tools that give a connected model eyes on the person (services/body.ts, studio/body.py): body and hand
// landmarks, protected regions (head, face, chest, hands), gestures, the free space of a stretch, and a still with all
// of it drawn. Project-scoped like grab_frame; answers are in pixels of a 1080-wide frame and carry no server paths.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { bodyAt, checkCover, findSpace, freeZones, seeBody, BODY_MAX_RANGE } from '../services/body.js';
import type { Studio } from '../services/studio.js';

type Safe = <A>(fn: (args: A, extra: never) => Promise<CallToolResult>) => (args: A, extra: unknown) => Promise<CallToolResult>;

export const BODY_TOOL_NAMES = ['find_space', 'body_at', 'free_zones', 'see_body', 'check_cover'];

const FRAME = 'Positions are pixels of a reference frame 1080 wide (1080 x 1920 for 9:16, 1080 x 608 for 16:9): x, y = top-left corner, w, h = size; the same space as the x / y params of the effects. They are positions in the FINISHED frame of the active version: the framing and every camera move already on the timeline (punch-in, zoom-point, slow-push, zoom transitions...) are applied, so after adding or changing a camera move ask again. The body is tracked fresh in every shot (nothing carries over a cut) and smoothed inside the shot.';
const platform = z.enum(['tiktok', 'reels', 'shorts']).optional().describe("also keep clear of that app's interface (top bar, caption, buttons): use it for 9:16 posts");

export function registerBodyTools(server: McpServer, studio: Studio, h: { safe: Safe; json: (v: unknown) => CallToolResult; projectId: z.ZodString }) {
  const { safe, json, projectId } = h;

  server.registerTool(
    'find_space',
    {
      title: 'Where a graphic fits',
      description:
        'Before placing a text, a logo, a sticker or any graphic over the person: give its size (w, h) and the time it is on screen (from, to: seconds of the edit) and get up to 3 places ' +
        'where it stays clear of the head, the face, the chest and the hands for the WHOLE range, best first (the top band and room away from the person score higher), each with where it is ' +
        '("above the head", "left of the person"...). fits: false when no place of that size stays clear: make it smaller, shorten the range, or put it behind the person (backdrop-word, kinetic) ' +
        `or in a split layout. ${FRAME} The first call on a stretch tracks the body (about 0.1 s per second of video), later calls are instant.`,
      inputSchema: {
        id: projectId,
        from: z.number().min(0).describe('start of the graphic, seconds of the edit'),
        to: z.number().min(0).describe(`end of the graphic, seconds of the edit (at most ${BODY_MAX_RANGE} s after from)`),
        w: z.number().positive().max(1080).describe('width of the graphic in pixels of a 1080-wide frame'),
        h: z.number().positive().max(1920).describe('height of the graphic in the same pixels'),
        platform,
      },
    },
    safe(async (a: { id: string; from: number; to: number; w: number; h: number; platform?: string }) => json(await findSpace(studio, a.id, a))),
  );

  server.registerTool(
    'body_at',
    {
      title: 'Where the body and hands are',
      description:
        'The person at one moment (t, seconds of the edit): how many people and hands are visible; protected regions as boxes (face, head, chest, hand with its side, person); ' +
        'key body points (nose, shoulders, elbows, wrists, hips); and gestures: point (with direction: up, left, down-right...), open_palm, fist, raised. ' +
        `Use it to anchor a label to a hand, to put a graphic where the person points, or to time a hit on a gesture. ${FRAME}`,
      inputSchema: { id: projectId, t: z.number().min(0).describe('seconds of the edit') },
    },
    safe(async ({ id, t }: { id: string; t: number }) => json(await bodyAt(studio, id, t))),
  );

  server.registerTool(
    'free_zones',
    {
      title: 'Free areas of a stretch',
      description:
        'The largest areas that stay free of the person (and of the head, face, chest and hands with a margin) for the whole range, largest first, each with its share of the frame and where ' +
        `it is. Good for planning a layout before choosing sizes; find_space answers for one graphic. ${FRAME}`,
      inputSchema: {
        id: projectId,
        from: z.number().min(0).describe('seconds of the edit'),
        to: z.number().min(0).describe('seconds of the edit'),
        platform,
      },
    },
    safe(async (a: { id: string; from: number; to: number; platform?: string }) => json(await freeZones(studio, a.id, a))),
  );

  server.registerTool(
    'see_body',
    {
      title: 'See the person as the tools see them',
      description:
        'A still of the edited video at t with the skeleton (yellow), the hands (cyan), the protected regions (red: head, face, chest, hands) and the free space (green) drawn on it; ' +
        'with w and h also the best place for a graphic of that size (white box). Use it to check a layout with your own eyes before and after placing graphics.',
      inputSchema: {
        id: projectId,
        t: z.number().min(0).describe('seconds of the edit'),
        w: z.number().positive().max(1080).optional().describe('width of a graphic to place (pixels of a 1080-wide frame)'),
        h: z.number().positive().max(1920).optional().describe('its height'),
        platform,
      },
    },
    safe(async (a: { id: string; t: number; w?: number; h?: number; platform?: string }) => {
      const { info, image } = await seeBody(studio, a.id, a);
      return { content: [{ type: 'image', data: image.data, mimeType: image.mimeType }, { type: 'text', text: JSON.stringify(info) }] };
    }),
  );

  server.registerTool(
    'check_cover',
    {
      title: 'What covers the person',
      description:
        'After placing graphics (texts, stickers, cards, media over the picture): which of them cover the head, the face, the chest or the hands, ' +
        'when, and by how much, checked on the FINISHED frame of the active version (the engine draws stills at the start, middle and end of each graphic). ' +
        'Graphics drawn behind the person never count. Each finding names the clip and how to fix it (find_space with its size and times, or behind the person). ' +
        'ok: true = nothing covers the person. Takes 10-30 s (longer the first time on a video); give from / to to check one stretch.',
      inputSchema: {
        id: projectId,
        from: z.number().min(0).optional().describe('seconds of the edit (default the start)'),
        to: z.number().min(0).optional().describe('seconds of the edit (default the end)'),
      },
    },
    safe(async (a: { id: string; from?: number; to?: number }) => json(await checkCover(studio, a.id, a))),
  );
}

// MCP tool for keying a green / blue screen (services/chroma.ts, studio/chroma.py): what the screen is, an empty
// frame for a clean plate, and what the chroma-key effect does on a stretch, with the params worth changing and a
// contact sheet of frame | matte. The effect itself is edited like any other (edit_clips, set_params, describe_effect).
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { analyzeKey } from '../services/chroma.js';
import type { Studio } from '../services/studio.js';

type Safe = <A>(fn: (args: A, extra: never) => Promise<CallToolResult>) => (args: A, extra: unknown) => Promise<CallToolResult>;

export const KEY_TOOL_NAMES = ['analyze_key'];

export function registerKeyTools(server: McpServer, studio: Studio, h: { safe: Safe; projectId: z.ZodString }) {
  const { safe, projectId } = h;
  server.registerTool(
    'analyze_key',
    {
      title: 'Check a green / blue screen key',
      description:
        'For footage shot on a green or blue screen (the chroma-key effect). Before keying: is there a screen, its colour and kind, how even its light is, and the emptiest frame ' +
        '(plate.emptiest_t: when screen_share >= 0.97 nobody is in it - use it as plate = frame, plate_at = that time). After adding a chroma-key clip, give its id (clip): for a few frames ' +
        'of its stretch, what the key does with ITS params (person matte off, so you see the key alone) - share of the frame that is screen, removed, solid, see-through, noise left in ' +
        'the screen, see-through holes in the subject, spill taken out - plus `suggest` (params to change) and `notes`. Returns a contact sheet: each row is a frame and its matte (white ' +
        'kept, black removed, grey see-through). Changes nothing in the edit; look at still with view = matte for the exact result with the person matte.',
      inputSchema: {
        id: projectId,
        clip: z.string().min(1).max(80).optional().describe('id of a chroma-key clip: its params and its stretch are used (from / to default to its start / end)'),
        from: z.number().min(0).optional().describe('start of the stretch, seconds of the edit (default 0 or the clip start)'),
        to: z.number().min(0).optional().describe('end of the stretch, seconds of the edit (default the end or the clip end)'),
        samples: z.number().int().min(2).max(12).optional().describe('frames sampled across the stretch (default 6; the sheet shows the first 4)'),
      },
    },
    safe(async (a: { id: string; clip?: string; from?: number; to?: number; samples?: number }) => {
      const { info, image } = await analyzeKey(studio, a.id, a);
      const content: CallToolResult['content'] = [];
      if (image) content.push({ type: 'image', data: image.data, mimeType: image.mimeType });
      content.push({ type: 'text', text: JSON.stringify(info) });
      return { content };
    }),
  );
}

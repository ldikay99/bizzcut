// Getting the results out: links to download the finals and exports of a project (signed, time-limited, no bearer
// token needed - services/downloads.ts) and the export presets. Only this project's outputs.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import { assertJobInScope, type Actor } from '../services/scope.js';
import { listDownloads } from '../services/downloads.js';
import type { ScopedSafe } from './trimTools.js';

export const OUTPUT_TOOL_NAMES = ['list_downloads', 'list_export_presets'];

const json = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }] });

export function registerOutputTools(server: McpServer, studio: Studio, h: { safe: ScopedSafe; actor: Actor }) {
  const { safe, actor } = h;

  server.registerTool(
    'list_downloads',
    {
      title: 'Download links for finals and exports',
      description:
        "The files a project has delivered - the final render of each version (<name>_<VERSION>_FINAL.mp4) and every export (<name>_<VERSION>_<preset>.<ext>) - with name, version, size and a signed url valid for ttl_minutes (default 60, max 7 days) " +
        'that any HTTP client can GET without other auth (it saves under the file name). After render / export, pass job_id (once job_status says done) to get that file\'s link in "file". Ask again for fresh links.',
      inputSchema: {
        id: z.string().describe('project id'),
        job_id: z.string().optional().describe('a finished render or export job of this project'),
        ttl_minutes: z.number().int().min(1).max(7 * 24 * 60).optional(),
      },
    },
    safe(async ({ id, job_id, ttl_minutes }: { id: string; job_id?: string; ttl_minutes?: number }) => {
      const job = job_id ? studio.job(job_id) : null;
      if (job) assertJobInScope(actor, job);
      return json(await listDownloads(studio, id, { ttl: ttl_minutes ? ttl_minutes * 60 : undefined, job }));
    }),
  );

  server.registerTool(
    'list_export_presets',
    {
      title: 'Export presets',
      description: 'The export presets (name, size, codec, loudness, what each is for) for export {preset}; export options (width, height, fps, codec, quality, reframe, audio_codec, audio_bitrate, loudness) override any of them.',
      inputSchema: {},
    },
    safe(async () => json(await studio.exportPresets())),
  );
}

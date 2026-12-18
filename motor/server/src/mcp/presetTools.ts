// User presets through MCP: save a clip's look under a name, list and delete them. Applying one is the usual
// apply_preset / edit_clips "preset" op / swap_effect preset (user preset ids start with "my-"). Stored per project
// today (services/userPresets.ts), listed only to sessions that reach that project; a per-user store comes later.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import type { Actor } from '../services/scope.js';
import { deleteUserPreset, listUserPresets, saveUserPreset } from '../services/userPresets.js';
import type { ScopedSafe } from './trimTools.js';

export const PRESET_TOOL_NAMES = ['save_preset', 'list_user_presets', 'delete_preset'];

const json = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }] });
const projectId = z.string().describe('project id from list_projects / open_project');

export function registerPresetTools(server: McpServer, studio: Studio, h: { safe: ScopedSafe; actor: Actor }) {
  const { safe, actor } = h;

  server.registerTool(
    'save_preset',
    {
      title: "Save a clip's look as a preset",
      description:
        "Save the look of a clip (its style params: font, colours, animation, background, stroke, size..., and opacity) as a named preset of its effect, to reuse on other clips with apply_preset. " +
        'By default the look is exact: style params the clip leaves at the default are saved as "back to the default". include_position also keeps x / y / pos / anchor; keys picks exactly which params. ' +
        'Never content (text, words, media, times) or timing. Returns the preset id ("my-<name>"). Kept in this project for now (per-user presets come later); a name already used needs replace: true.',
      inputSchema: {
        id: projectId,
        clipId: z.string().describe('the clip whose look to save'),
        name: z.string().min(1).max(60).describe('e.g. "Brand title"'),
        keys: z.array(z.string()).max(80).optional().describe('exactly these params (default: every style param of the effect)'),
        include_position: z.boolean().optional().describe('also save the position params (default false)'),
        exact: z.boolean().optional().describe('true (default): params at their default are saved as "back to the default"; false: only the params set on the clip'),
        replace: z.boolean().optional().describe('overwrite a preset of this name'),
      },
    },
    safe(async ({ id, ...req }: { id: string; clipId: string; name: string; keys?: string[]; include_position?: boolean; exact?: boolean; replace?: boolean }) => json(await saveUserPreset(studio, actor.owner, id, req))),
  );

  server.registerTool(
    'list_user_presets',
    {
      title: 'Presets saved by the user',
      description: 'The presets saved with save_preset in this project ({id, label, fx, group "Mine", params}), optionally of one effect. Catalog presets: list_presets. Apply either with apply_preset.',
      inputSchema: { id: projectId, fx: z.string().optional().describe('only presets of this effect') },
    },
    safe(async ({ id, fx }: { id: string; fx?: string }) => json(await listUserPresets(studio, actor.owner, id, fx))),
  );

  server.registerTool(
    'delete_preset',
    {
      title: 'Delete a saved preset',
      description: 'Delete a preset saved with save_preset (catalog presets cannot be deleted). Clips that used it keep their look.',
      inputSchema: { id: projectId, preset: z.string().describe('the preset id ("my-...", list_user_presets)') },
    },
    safe(async ({ id, preset }: { id: string; preset: string }) => json(await deleteUserPreset(studio, actor.owner, id, preset))),
  );
}

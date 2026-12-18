// MCP tools for the sound of scenes and the project's private sound packs: attach a built scene's sound events to the
// media clip that shows it, and manage the sounds a user brought for their own project (upload with import_asset, then
// add them to a pack, assign them to events, turn the pack on). Project-scoped like every other tool: a pack is only
// ever reachable from its own project; edits go through the validated save path (history, undo, versions).
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import type { Actor } from '../services/scope.js';
import { attachSceneSounds, MAX_SCENE_SOUNDS } from '../services/sceneSounds.js';

type Safe = <A>(fn: (args: A, extra: never) => Promise<CallToolResult>) => (args: A, extra: unknown) => Promise<CallToolResult>;

export const SOUND_TOOL_NAMES = ['scene_sound', 'list_sound_packs', 'sound_pack_add', 'sound_pack_assign', 'sound_pack_remove', 'set_sound_pack'];

const NAME = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,39}$/);

export function registerSoundTools(server: McpServer, studio: Studio, h: { safe: Safe; json: (v: unknown) => CallToolResult; projectId: z.ZodString; actor: Actor }) {
  const { safe, json, projectId, actor } = h;
  const event = z
    .object({
      t: z.number().min(0).describe('seconds of the clip\'s FILE (local scene time)'),
      event: z.string().describe('a sound event (message_in, pop, tick, success...) or "pack:<sound>" of the active pack'),
      gain_db: z.number().optional().describe('-24..+6'),
      pan: z.number().optional().describe('-1 (left) .. 1 (right)'),
      dur: z.number().optional().describe('seconds, for typing runs and risers'),
      serie: z.boolean().optional().describe('part of a designed series (a counter climbing): never thinned'),
    })
    .passthrough();

  server.registerTool(
    'scene_sound',
    {
      title: 'Give a placed scene its sounds',
      description:
        'Attach the sound events of a scene to the media clip that shows its video (place_media), so the mix plays them as that take\'s sound effects, exactly on the moments the scene marks. ' +
        'scene = the "scene" name build_scene returned (its events were computed and stored with the build), or sounds = your own list [{t, event, gain_db?, pan?, dur?, serie?}] ' +
        `(t = seconds of the clip's FILE; at most ${MAX_SCENE_SOUNDS}). The clip's start, in and speed map them onto the timeline and trimmed parts stay silent. ` +
        'gain_db = dB on all of them (the clip\'s sfx_gain); off: true removes them. One validated edit (undo-able).',
      inputSchema: {
        id: projectId,
        clipId: z.string().describe('the media clip showing the scene (get_plan / list_clips)'),
        scene: z.string().optional().describe('the "scene" name build_scene returned (this project only)'),
        sounds: z.array(event).max(MAX_SCENE_SOUNDS).optional(),
        gain_db: z.number().min(-60).max(24).optional(),
        off: z.boolean().optional(),
      },
    },
    safe(async (a: { id: string; clipId: string; scene?: string; sounds?: unknown[]; gain_db?: number; off?: boolean }) => json(await attachSceneSounds(studio, actor, a))),
  );

  server.registerTool(
    'list_sound_packs',
    {
      title: 'Private sound packs of the project',
      description: "The project's own sound packs (sounds the user uploaded), each sound with its event (or none = a free sound, used as \"pack:<sound>\") and length, and the pack the plan uses (active). Packs are private to the project.",
      inputSchema: { id: projectId },
    },
    safe(async ({ id }: { id: string }) => json(await studio.soundPacks.list(actor, id))),
  );

  server.registerTool(
    'sound_pack_add',
    {
      title: 'Add a sound to a private pack',
      description:
        "Copy a sound already uploaded into the project's assets (import_asset or the resumable upload; .wav .mp3 .flac .ogg .m4a, up to 25 MB, at most 30 s) into a pack of this project " +
        '(made when missing). The engine converts it to 48 kHz, trims the silence and levels it; the asset stays as it is. event = the sound event it replaces (message_in, pop, success...), ' +
        'or leave it out for a free sound used as "pack:<name>". Then set_sound_pack turns the pack on.',
      inputSchema: {
        id: projectId,
        pack: NAME.describe('pack name: a-z 0-9 _ -'),
        asset: z.string().describe("the asset's name (or path) in the project's assets"),
        name: NAME.optional().describe('the sound\'s name in the pack (default: from the file)'),
        event: z.string().optional().describe('a sound event, or "" / nothing for a free sound'),
      },
    },
    safe(async ({ id, ...input }: { id: string; pack: string; asset: string; name?: string; event?: string }) => json(await studio.soundPacks.add(actor, id, input))),
  );

  server.registerTool(
    'sound_pack_assign',
    {
      title: 'Assign a pack sound to an event',
      description: 'Make a sound of a pack of this project replace one sound event (message_in, pop, tick, success...), or event "" to keep it as a free sound ("pack:<sound>").',
      inputSchema: { id: projectId, pack: NAME, sound: NAME, event: z.string().describe('a sound event, or "" for a free sound') },
    },
    safe(async ({ id, ...input }: { id: string; pack: string; sound: string; event: string }) => json(await studio.soundPacks.assign(actor, id, input))),
  );

  server.registerTool(
    'sound_pack_remove',
    {
      title: 'Remove a pack sound or a pack',
      description: 'Remove one sound of a pack of this project, or the whole pack without sound (a removed pack that the plan used is turned off in the same step).',
      inputSchema: { id: projectId, pack: NAME, sound: NAME.optional() },
    },
    safe(async ({ id, ...input }: { id: string; pack: string; sound?: string }) => json(await studio.soundPacks.remove(actor, id, input))),
  );

  server.registerTool(
    'set_sound_pack',
    {
      title: 'Use a private sound pack',
      description: "Turn one of this project's sound packs on for the plan (the mix uses its sounds for their events and for \"pack:<sound>\"), or off with pack: null. One plan revision (undo-able).",
      inputSchema: { id: projectId, pack: NAME.nullable() },
    },
    safe(async ({ id, pack }: { id: string; pack: string | null }) => json(await studio.soundPacks.activate(actor, id, pack))),
  );
}

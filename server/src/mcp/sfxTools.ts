// MCP tools of the frame-exact sound design (services/sfxDesign.ts): read the moments of an edit, voice them from the
// user's library, the product's bank and the CC0 interface set, check the result by measurement, and bring a whole
// sound library in as a private pack that can be searched by description. Project-scoped like every tool; edits go
// through the validated save path (history, undo, versions). The guide is task-scoped (get_sfx_guide).
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import type { Actor } from '../services/scope.js';
import { DENSITIES, MAX_IMPORT, sfxDesign, UI_FAMILIES } from '../services/sfxDesign.js';
import { SFX_GUIDE_TOPICS, sfxGuide } from '../services/sfxGuide.js';
import { NOT_RECORDED } from './vaultTools.js';

type Safe = <A>(fn: (args: A, extra: never) => Promise<CallToolResult>) => (args: A, extra: unknown) => Promise<CallToolResult>;

export const SFX_TOOL_NAMES = ['sfx_moments', 'sfx_place', 'sfx_verify', 'sfx_clear', 'sound_library_import', 'sound_library_search', 'list_interface_sounds', 'get_sfx_guide'];

// a user's own sounds (names of their files, their searches) never go to the usage record, like the pack tools
for (const n of ['sound_library_import', 'sound_library_search']) NOT_RECORDED.add(n);

const NAME = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,39}$/);

export function registerSfxTools(server: McpServer, studio: Studio, h: { safe: Safe; json: (v: unknown) => CallToolResult; projectId: z.ZodString; actor: Actor }) {
  const { safe, json, projectId, actor } = h;
  const svc = sfxDesign(studio);

  server.registerTool(
    'sfx_moments',
    {
      title: 'Moments of the edit that may want a sound',
      description:
        'Read from the edit itself (no listening): every transition, graphic or text coming in and going out, beat (a tap, a tick, a kinetic word), media clip in / out and jump cut, ' +
        'with its exact frame, whether someone is talking there, and what already sounds there: covered "auto" (the effect\'s own sound), "scene" (a placed scene take\'s events), "placed" (plan.audio.sounds), or null (a hole). ' +
        'Use it before sfx_place to see what will be voiced, or to place sounds yourself.',
      inputSchema: { id: projectId },
    },
    safe(async ({ id }: { id: string }) => json(await svc.moments(actor, id))),
  );

  server.registerTool(
    'sfx_place',
    {
      title: 'Sound-design the edit (frame-exact)',
      description:
        'Voice the holes of the edit: one sound event per moment, on its exact frame (taps lead by 12 ms, moves peak just after the motion starts, cuts 20 ms after the cut), ' +
        'from the user\'s library first (library, or the active sound_pack), then the product bank, then the CC0 interface set (ui_family, one family per edit). ' +
        'Never doubles what already sounds; jump cuts, dips and (unless density "rich") exits stay silent; at most a few sounds per 10 s by density; a sound in the first 2 s when the edit has a moment there; ' +
        'under speech sounds drop duck_db (the music already ducks under the voice). Writes plan.audio.sounds entries marked by: "sfx" in ONE revision (undo-able); a new run replaces only its own. dry_run: true only returns the plan. ' +
        'Returns every decision with its reason. Then sfx_verify.',
      inputSchema: {
        id: projectId,
        density: z.enum(DENSITIES).optional().describe('minimal (only big moments, max 4 per 10 s) | balanced (default, max 7) | rich (exits too, max 10)'),
        library: NAME.nullable().optional().describe('a sound library (private pack) of this project to use first; default the active sound_pack; null = none'),
        ui_family: z.enum(UI_FAMILIES).optional().describe('family of the CC0 interface set (list_interface_sounds); default studio'),
        ui_source: z.enum(['bank', 'set']).optional().describe('bank (default): the bank first for taps / pops / ticks; set: the interface set first for them'),
        duck_db: z.number().min(0).max(18).optional().describe('dB a sound under speech is lowered by (default 4; moves 2 dB more)'),
        max_per_10s: z.number().int().min(1).max(20).optional().describe('override the density cap'),
        skip: z.array(z.string()).max(200).optional().describe('clip ids to leave silent'),
        dry_run: z.boolean().optional(),
      },
    },
    safe(async ({ id, ...input }: { id: string; density?: (typeof DENSITIES)[number]; library?: string | null; ui_family?: string; ui_source?: 'bank' | 'set'; duck_db?: number; max_per_10s?: number; skip?: string[]; dry_run?: boolean }) =>
      json(await svc.place(actor, id, input)),
    ),
  );

  server.registerTool(
    'sfx_verify',
    {
      title: 'Measure the sound design',
      description:
        'Mix the effects bus exactly like the export and measure it: sync of every placed sound (where its hit really lands against where it was designed, in frames: pass = within one frame), ' +
        'true peak of the bus (pass at -1 dBTP or lower), its loudness and how many LU it sits under the voice (6-20 LU keeps the words in front), sounds per 10 s, the longest silence, the first sound. ' +
        'problems + fixes say what to change. Nothing is saved.',
      inputSchema: { id: projectId },
    },
    safe(async ({ id }: { id: string }) => json(await svc.verify(actor, id))),
  );

  server.registerTool(
    'sfx_clear',
    {
      title: 'Remove the placed sound design',
      description: 'Remove every sound sfx_place put in plan.audio.sounds (by: "sfx"); sounds placed by hand and the effects\' own sounds stay. One revision (undo-able).',
      inputSchema: { id: projectId },
    },
    safe(async ({ id }: { id: string }) => json(await svc.clear(actor, id))),
  );

  server.registerTool(
    'sound_library_import',
    {
      title: 'Bring a sound library in (private, indexed)',
      description:
        `Turn many sounds already uploaded into the project's assets (import_asset / start_upload) into a private sound library: up to ${MAX_IMPORT} files per call (.wav .mp3 .flac .ogg .m4a, 25 MB / 30 s each), a library holds up to 600. ` +
        'Each sound is converted to 48 kHz, trimmed, levelled and indexed: what it is (whoosh, hit, click, pop, chime, riser, ... from its name, else from its shape), the event it plays, length, ' +
        'where its hit is, its own loudness and plain words (punchy, dark, airy, tonal, short, long-tail). assets = names, or match = a pattern ("sfx/*.wav"). Re-importing a file replaces it. ' +
        'The library belongs to this project only. Then sound_library_search and sfx_place {library}.',
      inputSchema: {
        id: projectId,
        library: NAME.describe('library (pack) name: a-z 0-9 _ -'),
        assets: z.array(z.string()).max(MAX_IMPORT).optional().describe("asset names in the project's assets"),
        match: z.string().max(120).optional().describe('or a name pattern inside the assets: "sfx/*", "*whoosh*.wav"'),
      },
    },
    safe(async ({ id, ...input }: { id: string; library: string; assets?: string[]; match?: string }) => json(await svc.libraryImport(actor, id, input))),
  );

  server.registerTool(
    'sound_library_search',
    {
      title: 'Find a sound in the library by description',
      description:
        'Rank the sounds of a library of this project for a description ("deep impact", "short airy whoosh", "soft click"): words against the sound\'s name, what it is, the event it plays and how it sounds ' +
        '(synonyms understood), with filters role, event, min_dur / max_dur and target_dur (closest length first). Each result: name, event to use ("pack:<name>"), role, length, hit time, words, score and why.',
      inputSchema: {
        id: projectId,
        library: NAME.optional().describe('default: the active sound_pack'),
        query: z.string().max(200).optional(),
        role: z.string().optional().describe('whoosh, swish, whip, hit, sub_drop, riser, click, tap, toggle, tick, pop, message, send, notify, chime, success, error, camera, paper, stamp, drop, scan, reveal, typing, key, glitch, ambience'),
        event: z.string().optional().describe('a product event (pop, whoosh, success...)'),
        min_dur: z.number().optional(),
        max_dur: z.number().optional(),
        target_dur: z.number().optional(),
        limit: z.number().int().min(1).max(50).optional(),
      },
    },
    safe(async ({ id, ...input }: { id: string; library?: string; query?: string; role?: string; event?: string; min_dur?: number; max_dur?: number; target_dur?: number; limit?: number }) =>
      json(await svc.librarySearch(actor, id, input)),
    ),
  );

  server.registerTool(
    'list_interface_sounds',
    {
      title: 'The CC0 interface sound set',
      description:
        'The interface sounds the platform ships (public domain): 12 families (one sonic personality each: what it sounds like, where it fits) x 72 cues by category (press, toggle-on, success, undo, lock, purchase, level-up...). ' +
        'Place one with the event "ui:<cue>" or "ui:<family>/<cue>" in plan.audio.sounds; sfx_place uses it with ui_family. Names only.',
      inputSchema: { family: z.enum(UI_FAMILIES).optional(), category: z.string().optional() },
    },
    safe(async (input: { family?: string; category?: string }) => json(await svc.uiSounds(input))),
  );

  server.registerTool(
    'get_sfx_guide',
    {
      title: 'Sound design guide, by task',
      description: `Short rules for one sound-design task: ${SFX_GUIDE_TOPICS.join(', ')}. Default: workflow.`,
      inputSchema: { topic: z.enum(SFX_GUIDE_TOPICS).optional() },
    },
    safe(async ({ topic }: { topic?: (typeof SFX_GUIDE_TOPICS)[number] }) => ({ content: [{ type: 'text', text: sfxGuide(topic) }] })),
  );
}

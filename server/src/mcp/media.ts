// MCP tools for media clips (docs/AI.md "Several videos in one project"): what a person does from the Media panel -
// import a file, place it with a layout, line two recordings up by sound, switch the main picture for a section.
// Project-scoped like every other tool: edits go through the validated save path (history, undo, versions, live
// editors), clips can only use files of the project, imports only read the server's media folders. There is no tool
// that touches the app, its settings, other projects or the editor's interface.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import type { Actor } from '../services/scope.js';
import { importAsset, LAYOUTS, placeMedia, setMediaRange, switchSource, syncMedia, type PlaceInput } from '../services/mediaEdits.js';

type Safe = <A>(fn: (args: A, extra: never) => Promise<CallToolResult>) => (args: A, extra: unknown) => Promise<CallToolResult>;

export const MEDIA_TOOL_NAMES = ['import_asset', 'place_media', 'set_media_range', 'sync_media', 'switch_source'];

const TIME = 'seconds in EDIT time (the timeline of the cut video)';

export function registerMediaTools(server: McpServer, studio: Studio, h: { safe: Safe; json: (v: unknown) => CallToolResult; projectId: z.ZodString; actor: Actor }) {
  const { safe, json, projectId, actor } = h;
  const layout = z
    .enum(LAYOUTS)
    .optional()
    .describe('full = covers the frame (a cutaway, or the other camera for a section); pip-br / pip-bl / pip-tr / pip-tl = a small box in that corner (face cam over a screen recording); top / bottom = a split (the main video moves into the other half); left / right = side by side; custom = the box x / y / w / h');

  server.registerTool(
    'import_asset',
    {
      title: 'Import a file into the project',
      description:
        "Copy a video, photo or sound into the project's assets from exactly one of: path (a file in the server's media folders - nothing else on the machine can be read), " +
        'url (http/https) or data (base64). Waits until the file is probed and returns its path, kind, length, size and whether it has sound; ' +
        'the waveform, the filmstrip and (for files a browser cannot play) a small proxy are made in the background. Big files: the resumable upload (POST /api/uploads purpose=asset).',
      inputSchema: {
        id: projectId,
        path: z.string().optional().describe("a file in the server's media folders (MEDIA_ROOTS / uploads)"),
        url: z.string().optional(),
        data: z.string().optional().describe('file content, base64'),
        name: z.string().optional().describe('file name with extension'),
      },
    },
    safe(async ({ id, ...input }: { id: string; path?: string; url?: string; data?: string; name?: string }) => json(await importAsset(studio, id, input, actor))),
  );

  server.registerTool(
    'place_media',
    {
      title: 'Put a video, photo or sound of the project on the timeline',
      description:
        'Adds a media clip on a video row (default video-2; video-3 draws on top of it) showing a file of the project (list_assets / import_asset) with a layout. ' +
        'Defaults: from start 0 to the end of the file, layout pip-br with rounded corners and a soft shadow, sound levelled to the voice. ' +
        'sync = a second recording of the same moment (face cam + screen): the offset is found by sound, the clip follows the edit (jump cuts stay in sync) and its sound is muted ' +
        '(the main video has the voice). Look params: x, y, w, h (custom box, fractions of the frame), fit (cover | contain), crop_l / crop_t / crop_r / crop_b, radius, border, ' +
        'border_color, shadow, bg; sound: volume (dB), mute, match; timing: start / end = where on the TIMELINE (edit seconds), in / out = which part of the FILE (file seconds; ' +
        'out sets the end: end = start + (out - in) / speed), speed. Example: show seconds 12.0-15.5 of the file at 30.0 s on the timeline -> {asset, start: 30, in: 12, out: 15.5}. One validated edit (undo-able).',
      inputSchema: {
        id: projectId,
        asset: z.string().describe('path (or name) of a file of the project'),
        start: z.number().min(0).optional().describe(TIME),
        end: z.number().min(0).optional().describe(TIME),
        layout,
        row: z.string().regex(/^video-[1-9]\d*$/).optional().describe('video row: video-2 (default), video-3 ...'),
        sync: z.boolean().optional(),
        offset: z.number().optional().describe('sync offset when known: file time = source time + offset'),
        label: z.string().optional().describe('clip name in the timeline'),
        params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional().describe('any other media clip params (describe_effect media)'),
        x: z.number().optional(), y: z.number().optional(), w: z.number().optional(), h: z.number().optional(),
        fit: z.enum(['cover', 'contain']).optional(),
        radius: z.number().min(0).max(0.5).optional(), border: z.number().min(0).max(80).optional(), border_color: z.string().optional(),
        shadow: z.number().min(0).max(1).optional(),
        volume: z.number().min(-40).max(12).optional(), mute: z.boolean().optional(), speed: z.number().min(0.25).max(4).optional(),
        in: z.number().min(0).optional().describe('file seconds shown at the clip start'),
        out: z.number().min(0).optional().describe('file seconds where it stops (sets the end when end is not given)'),
      },
    },
    safe(async ({ id, ...input }: { id: string } & PlaceInput) => {
      const norm = { ...input } as PlaceInput;
      if (typeof norm.mute === 'boolean') norm.mute = norm.mute ? '1' : '0';
      return json(await placeMedia(studio, id, norm));
    }),
  );

  server.registerTool(
    'set_media_range',
    {
      title: 'Set where a media clip is and which part of its file it shows',
      description:
        'A media clip by its two ranges: start / end = where it is on the TIMELINE (edit seconds), in / out = the part of its FILE it shows (file seconds). ' +
        'The speed is kept: a new out (or in) changes the end on the timeline (end = start + (out - in) / speed); a new start moves the clip keeping its length; a new end changes its length. ' +
        'Example: show seconds 12.0-15.5 of the file at 30.0 s -> {clipId, start: 30, in: 12, out: 15.5}. Errors explain the ranges (out past the end of the file, out before in). ' +
        'A synced clip follows the edit: only start / end. One validated edit (undo-able).',
      inputSchema: {
        id: projectId,
        clipId: z.string().describe('a media clip (list_clips)'),
        start: z.number().min(0).optional().describe(TIME),
        end: z.number().min(0).optional().describe(TIME),
        in: z.number().min(0).optional().describe('file seconds'),
        out: z.number().min(0).optional().describe('file seconds'),
        dry_run: z.boolean().optional(),
      },
    },
    safe(async ({ id, ...input }: { id: string; clipId: string; start?: number; end?: number; in?: number; out?: number; dry_run?: boolean }) => json(await setMediaRange(studio, id, input))),
  );

  server.registerTool(
    'sync_media',
    {
      title: 'Line a recording up with the main video by sound',
      description:
        'Cross-correlates the sound of a media clip (or a file of the project) with the main video (fast, on downsampled audio). Returns offset (file time = source time + offset) ' +
        'and confidence 0-1. With clipId the clip is set to follow the edit with that offset (apply: false only measures). Low confidence (< 0.25) is not applied: the two recordings ' +
        'may not be of the same moment; nudge by hand with update_clip params.offset (1 frame = 1/30 s).',
      inputSchema: {
        id: projectId,
        clipId: z.string().optional().describe('a media clip'),
        asset: z.string().optional().describe('or a file of the project (measure only)'),
        apply: z.boolean().optional(),
        min_confidence: z.number().min(0).max(1).optional(),
      },
    },
    safe(async ({ id, ...input }: { id: string; clipId?: string; asset?: string; apply?: boolean; min_confidence?: number }) => json(await syncMedia(studio, id, input))),
  );

  server.registerTool(
    'switch_source',
    {
      title: 'Switch the main picture for a section',
      description:
        'Show another recording of the project full frame from start to end (edit time) - e.g. cut from the face cam to the screen recording - while the main voice keeps going: ' +
        'a full-frame media clip that follows the edit, synced by sound (or offset). to: "main" goes back to the main video there (full-frame media clips are cut out of the section). One validated edit.',
      inputSchema: {
        id: projectId,
        start: z.number().min(0).describe(TIME),
        end: z.number().min(0).describe(TIME),
        to: z.string().describe('path (or name) of a file of the project, or "main"'),
        offset: z.number().optional(),
        row: z.string().regex(/^video-[1-9]\d*$/).optional(),
      },
    },
    safe(async ({ id, ...input }: { id: string; start: number; end: number; to: string; offset?: number; row?: string }) => json(await switchSource(studio, id, input))),
  );
}

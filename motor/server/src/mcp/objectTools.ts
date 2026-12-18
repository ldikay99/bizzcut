// MCP tools that let a connected model cut out and follow any object of the edited video (services/objects.ts,
// studio/objects.py) and read how near every part of the picture is (services/depth.ts, studio/depth.py). The
// effects that use them (object-hide, object-outline, object-spotlight, object-sticker, object-front, depth-focus,
// depth-front, photo-depth) are ordinary clips: add_clip with the object id. Project-scoped like the body tools;
// answers are in pixels of a 1080-wide frame and carry no server paths.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { listObjects, protectObject, removeObject, seeObjects, trackObject, OBJECT_MAX_RANGE } from '../services/objects.js';
import { depthAt } from '../services/depth.js';
import { OBJECT_GUIDE_TOPICS, objectGuide, type ObjectGuideTopic } from '../services/objectGuide.js';
import type { Studio } from '../services/studio.js';

type Safe = <A>(fn: (args: A, extra: never) => Promise<CallToolResult>) => (args: A, extra: unknown) => Promise<CallToolResult>;

export const OBJECT_TOOL_NAMES = ['track_object', 'list_objects', 'see_objects', 'remove_object', 'depth_at', 'get_object_guide'];

const FRAME = 'Positions are pixels of a reference frame 1080 wide (1080 x 1920 for 9:16, 1080 x 608 for 16:9), the same space as find_space and the x / y of the effects.';
const objectId = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,31}$/).describe('object id as track_object returned it');

const withImage = (info: unknown, image: { data: string; mimeType: string } | null): CallToolResult => ({
  content: [...(image ? [{ type: 'image' as const, data: image.data, mimeType: image.mimeType }] : []), { type: 'text' as const, text: JSON.stringify(info) }],
});

export function registerObjectTools(server: McpServer, studio: Studio, h: { safe: Safe; json: (v: unknown) => CallToolResult; projectId: z.ZodString }) {
  const { safe, json, projectId } = h;

  server.registerTool(
    'track_object',
    {
      title: 'Cut out and follow an object',
      description:
        'Segments the object under a point (or inside a box) at time t and follows it forward and backward through its shot (it stops at the cuts, where the object leaves the frame, ' +
        `or at from / to; about 15 s each way by default, at most ${OBJECT_MAX_RANGE} s). Returns the object id, the stretch it covers, how much of it the object is visible, its box path ` +
        'and a contact sheet (6 moments, the object tinted) to check the cut-out before using it. Then add a clip that uses it: object-hide (blur / pixelate / cover a logo or a screen), ' +
        'object-outline, object-spotlight, object-sticker (a cut-out copy), object-front (titles with behind=1 go BEHIND the object). find_space keeps graphics off tracked objects. ' +
        `Look at the frame first (grab_frame) and click the middle of the object; a box works better for thin or multi-part things. ${FRAME} ` +
        'Slow work: about 1-4 s per key frame on a CPU (5 key frames per second of video), cached afterwards; track one object per call.',
      inputSchema: {
        id: projectId,
        t: z.number().min(0).describe('seconds of the edit where the object is clearly visible'),
        point: z.tuple([z.number(), z.number()]).optional().describe('[x, y] on the object (pixels of a 1080-wide frame)'),
        box: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional().describe('[x0, y0, x1, y1] around the whole object, instead of point'),
        label: z.string().max(40).optional().describe('what it is ("laptop", "logo on the cap"): names the object'),
        object: objectId.optional().describe('re-track an existing object with this id (a better click, after the edit changed)'),
        from: z.number().min(0).optional().describe('follow it no earlier than this (seconds of the edit)'),
        to: z.number().min(0).optional().describe('follow it no later than this'),
        rate: z.number().min(1).max(15).optional().describe('key frames per second (default 5; more = steadier on fast motion, slower to track)'),
      },
    },
    safe(async (a: { id: string; t: number; point?: [number, number]; box?: [number, number, number, number]; label?: string; object?: string; from?: number; to?: number; rate?: number }) => {
      const { id, ...o } = a;
      const { info, image } = await trackObject(studio, id, o);
      return withImage(info, image);
    }),
  );

  server.registerTool(
    'list_objects',
    {
      title: 'Tracked objects',
      description:
        'The objects tracked in this project: id, label, the stretch each covers, how much of it it is visible, its outline colour in the AI view, and whether find_space protects it. ' +
        `With t: only the ones on screen at t, with their box. A "stale" object was tracked before the edit changed: track it again (track_object with object=<id>). ${FRAME}`,
      inputSchema: { id: projectId, t: z.number().min(0).optional().describe('seconds of the edit') },
    },
    safe(async ({ id, t }: { id: string; t?: number }) => json(await listObjects(studio, id, t))),
  );

  server.registerTool(
    'see_objects',
    {
      title: 'See the tracked objects',
      description: 'A still of the edited video at t with every tracked object (or one) tinted and outlined in its colour, with its label: check a cut-out before and after using it.',
      inputSchema: { id: projectId, t: z.number().min(0).describe('seconds of the edit'), object: objectId.optional() },
    },
    safe(async (a: { id: string; t: number; object?: string }) => {
      const { info, image } = await seeObjects(studio, a.id, a);
      return withImage(info, image);
    }),
  );

  server.registerTool(
    'remove_object',
    {
      title: 'Forget an object',
      description:
        'Forgets a tracked object (its masks are deleted; clips that use it draw nothing until it is tracked again). With protect instead, only changes whether find_space keeps graphics off it ' +
        '(protect: false = a graphic may cover it).',
      inputSchema: { id: projectId, object: objectId, protect: z.boolean().optional().describe('keep the object, only set whether find_space protects it') },
    },
    safe(async ({ id, object, protect }: { id: string; object: string; protect?: boolean }) =>
      json(protect === undefined ? await removeObject(studio, id, object) : await protectObject(studio, id, object, protect))),
  );

  server.registerTool(
    'depth_at',
    {
      title: 'How near things are',
      description:
        'The depth of the edited video at t: a still where near is bright and far is dark, the nearest and farthest layers as bands (near, middle, far) with what share of the frame each ' +
        'takes and the depth of the person and of each tracked object (0 = farthest, 1 = nearest). Use it to choose the focus of depth-focus and the plane of depth-front (a title that sits ' +
        'behind everything nearer than that plane: the person, a desk, a held object).',
      inputSchema: { id: projectId, t: z.number().min(0).describe('seconds of the edit') },
    },
    safe(async ({ id, t }: { id: string; t: number }) => {
      const { info, image } = await depthAt(studio, id, t);
      return withImage(info, image);
    }),
  );

  server.registerTool(
    'get_object_guide',
    {
      title: 'Objects and depth guide, by task',
      description:
        `Short rules for one task with tracked objects or depth: ${OBJECT_GUIDE_TOPICS.join(', ')} (track = how to click and check a track; hide = blur / pixelate a logo or a screen; ` +
        'behind = a title behind an object or at a depth; highlight = outline, spotlight, sticker; depth = focus pulls and layers; photo = a 2.5D photo move). Default: track.',
      inputSchema: { topic: z.enum(OBJECT_GUIDE_TOPICS).optional() },
    },
    safe(async ({ topic }: { topic?: ObjectGuideTopic }) => ({ content: [{ type: 'text', text: objectGuide(topic) }] })),
  );
}

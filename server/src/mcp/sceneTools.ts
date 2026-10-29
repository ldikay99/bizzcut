// MCP tools for scenes (docs/AI.md "Scenes"): what a connected AI needs to make a support take / motion clip for a
// stretch of the project on its own machine - the facts of the stretch, the templates it can use (descriptions and
// parameter schemas, never their source), one built HTML per request, and the short public guide. The finished video
// comes back with import_asset + place_media. Everything is project-scoped and rate limited per token.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import type { Actor } from '../services/scope.js';
import { SCENE_GUIDE_TOPICS } from '../services/sceneGuide.js';

type Safe = <A>(fn: (args: A, extra: never) => Promise<CallToolResult>) => (args: A, extra: unknown) => Promise<CallToolResult>;

export const SCENE_TOOL_NAMES = ['get_scene_guide', 'list_scene_templates', 'scene_brief', 'build_scene'];

const TIME = 'seconds in EDIT time (the timeline of the cut video)';

export function registerSceneTools(server: McpServer, studio: Studio, h: { safe: Safe; json: (v: unknown) => CallToolResult; projectId: z.ZodString; actor: Actor }) {
  const { safe, json, projectId, actor } = h;

  server.registerTool(
    'get_scene_guide',
    {
      title: 'How scenes work',
      description:
        'The short guide to scenes (code-animated support takes / motion clips rendered on your machine and placed over a stretch of the video), by topic: ' +
        `${SCENE_GUIDE_TOPICS.join(', ')}. Default: contract + workflow. Ask only for the topic of the step you are on.`,
      inputSchema: { topics: z.array(z.enum(SCENE_GUIDE_TOPICS)).max(7).optional() },
    },
    safe(async ({ topics }: { topics?: string[] }) => {
      const g = await studio.scenes.guide(actor, topics);
      return { content: [{ type: 'text', text: g.guide }] };
    }),
  );

  server.registerTool(
    'list_scene_templates',
    {
      title: 'Scene templates',
      description:
        'The scene templates: name, what each one shows (purpose), when to use it and when not, the duration it works for, its beats (moments you can move onto the words) ' +
        'and its parameter schema (texts, lists, numbers; palette, beats, captions, display_font, name for all). Pick one, then build_scene.',
      inputSchema: {},
    },
    safe(async () => json(await studio.scenes.listTemplates(actor))),
  );

  server.registerTool(
    'scene_brief',
    {
      title: 'Facts of a stretch for a scene',
      description:
        `What a scene over [start, end] (${TIME}) must match: the exact duration at the project's fps (frames), the frame size, the words said there with LOCAL times ` +
        "(0 = the scene's first frame), the caption chunks and style of the project and the band its captions use (keep it clear when the project captions the stretch: " +
        'they draw over the scene), a palette taken from the footage of the stretch (dominant colours and a suggested {bg, accent, accent2}) and "@t" frame refs (grab_frame shows them).',
      inputSchema: { id: projectId, start: z.number().min(0).describe(TIME), end: z.number().min(0).describe(TIME) },
    },
    safe(async ({ id, start, end }: { id: string; start: number; end: number }) => json(await studio.scenes.brief(actor, id, start, end))),
  );

  server.registerTool(
    'build_scene',
    {
      title: 'Build a scene to render',
      description:
        `Assemble ONE self-contained HTML scene for [start, end] (${TIME}) of the project from a template (list_scene_templates) and params: the brief (length, fps, size, ` +
        'palette, captions) is baked in, GSAP is inlined. Each build has a watermark id and is licensed for this project only. It is stored in the project (scenes/) and ' +
        'returned as a download url valid 15 minutes (the url is the credential: a plain GET); inline: true also returns the html in the answer (fonts referenced, ~100 KB). ' +
        'It also returns "scene" (its name) and "sounds": the sound events the scene marks, [{t, event, ...}] with t = seconds of the rendered file, stored with the build. ' +
        'Render it on your machine (get_scene_guide topic "render"), then import_asset + place_media, then scene_sound {id, clipId, scene} so the take sounds on its moments. ' +
        'Errors list every bad param. request = the user\'s words for the clip (optional).',
      inputSchema: {
        id: projectId,
        template: z.string().describe('template name (list_scene_templates)'),
        start: z.number().min(0).describe(TIME),
        end: z.number().min(0).describe(TIME),
        params: z.record(z.string(), z.unknown()).optional().describe('template params (schema in list_scene_templates); texts in the language of the video'),
        inline: z.boolean().optional().describe('also return the html in the answer'),
        request: z.string().max(2000).optional().describe('what was asked for, in words (optional)'),
      },
    },
    safe(async (args: { id: string; template: string; start: number; end: number; params?: Record<string, unknown>; inline?: boolean; request?: string }) => {
      const r = await studio.scenes.build(actor, args);
      const { html, ...meta } = r as typeof r & { html?: string };
      const base = studio.cfg.publicUrl ?? '';
      const content: CallToolResult['content'] = [{ type: 'text', text: JSON.stringify({ ...meta, download: `${base}${meta.download}` }, null, 1) }];
      if (html) content.push({ type: 'text', text: html });
      return { content };
    }),
  );
}

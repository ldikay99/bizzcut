// MCP tools of the brand kit (services/brand.ts): read it first, set it once per project. Task-scoped descriptions:
// what to ask the user and how the kit is used, never how the server applies it.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import type { Actor } from '../services/scope.js';
import { getBrandKit, LOGO_PLACEMENTS, setBrandKit, type SetBrandRequest } from '../services/brand.js';
import type { ScopedSafe } from './trimTools.js';

export const BRAND_TOOL_NAMES = ['get_brand_kit', 'set_brand_kit'];

const json = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }] });
const projectId = z.string().describe('project id from list_projects / open_project');
const colour = z.string().nullable().optional();
const font = z.string().nullable().optional();
const asset = z.string().nullable().optional();

export function registerBrandTools(server: McpServer, studio: Studio, h: { safe: ScopedSafe; actor: Actor }) {
  const { safe, actor } = h;

  server.registerTool(
    'get_brand_kit',
    {
      title: "The project's brand",
      description:
        'Read this FIRST, before designing anything for a project: the brand kit (name, palette, display / UI fonts, logo files and placement, tone words, banned defaults, ' +
        'caption style, handle, call to action and its comment keyword, language), contrast warnings and the palette scenes get from it. ' +
        'Design with it; never use what "banned" lists. Empty: ask the user once (name, colours, fonts, logo, tone, what to avoid, call to action) and set_brand_kit.',
      inputSchema: { id: projectId },
    },
    safe(async ({ id }: { id: string }) => json(await getBrandKit(studio, actor, id))),
  );

  server.registerTool(
    'set_brand_kit',
    {
      title: "Set the project's brand",
      description:
        'State the brand once per project; scenes (scene_brief, build_scene), captions and text clips added with edit_clips / add_clip, and check_edit read it. ' +
        'Changes merge into the current kit: a field replaces it, null removes it; palette / fonts / logo / captions merge key by key (null removes a key). replace: true starts over, clear: true deletes the kit. ' +
        'Colours #RRGGBB. Fonts: a catalogue ref (search_fonts, e.g. "Montserrat:800") or a font of the project ("user:<name>", add_project_font). Logo: file names of the project\'s assets (import_asset first). ' +
        'Everything is checked and nothing is saved on an error; low contrast comes back as warnings. Texts in the language of the videos.',
      inputSchema: {
        id: projectId,
        name: z.string().max(80).nullable().optional().describe('the brand or product name (app names and avatars in scenes use it)'),
        palette: z
          .object({ primary: colour, secondary: colour, accent: colour, background: colour, text: colour })
          .loose()
          .nullable()
          .optional()
          .describe('brand colours as #RRGGBB: primary (main), secondary, accent (highlights), background, text'),
        fonts: z.object({ display: font, ui: font }).loose().nullable().optional().describe('display = titles and big words; ui = labels, lists, captions by default'),
        logo: z
          .object({ asset, light: asset, dark: asset, placement: z.enum(LOGO_PLACEMENTS).nullable().optional() })
          .loose()
          .nullable()
          .optional()
          .describe('asset = the logo file; light = a light version for dark backgrounds; dark = a dark version for light backgrounds; placement = where it goes'),
        tone: z.array(z.string().max(40)).max(12).nullable().optional().describe('a few words for the voice of the brand, e.g. ["warm", "direct"]'),
        banned: z.array(z.string().max(120)).max(20).nullable().optional().describe('defaults the brand never wants, e.g. ["no purple gradients", "no neon", "no stock people"]'),
        captions: z
          .object({ preset: z.string().nullable().optional(), font, accent: colour })
          .loose()
          .nullable()
          .optional()
          .describe('caption style: a captions preset id (list_presets {fx: "captions"}), a font, the colour of the word being said'),
        handle: z.string().max(60).nullable().optional().describe('e.g. "@northwind"'),
        cta: z.string().max(160).nullable().optional().describe('the call to action text'),
        keyword: z.string().max(40).nullable().optional().describe('the comment keyword of the call to action, e.g. "GUIDE"'),
        language: z.string().max(20).nullable().optional().describe('language code of the videos, e.g. "es", "pt-BR"'),
        replace: z.boolean().optional().describe('start from an empty kit (default: change the current one)'),
        clear: z.boolean().optional().describe('delete the kit'),
      },
    },
    safe(async ({ id, ...req }: { id: string } & SetBrandRequest) => json(await setBrandKit(studio, actor, id, req))),
  );
}

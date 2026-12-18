// Any language, any script through MCP: the free font catalogue (search by name, category, script / language,
// weight), the project's own fonts (private: only that project lists and uses them) and the caption files (SRT /
// WebVTT) of an edit. Services: services/fonts.ts, services/captionFiles.ts.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { fontMax } from '../config.js';
import { captionFile, saveCaptionFile } from '../services/captionFiles.js';
import { listDownloads } from '../services/downloads.js';
import { decodeFontBase64 } from '../services/fonts.js';
import type { Actor } from '../services/scope.js';
import type { Studio } from '../services/studio.js';
import { HttpError } from '../types.js';
import type { ScopedSafe } from './trimTools.js';

export const FONT_TOOL_NAMES = ['search_fonts', 'list_project_fonts', 'add_project_font', 'remove_project_font', 'export_captions'];

const json = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }] });
const projectId = z.string().describe('project id from list_projects / open_project');

/** How a font param takes a font, for every answer that lists fonts. */
export const FONT_PARAM_NOTE =
  'Font params (font of text, kinetic, captions, counter, backdrop-word, spotlight...) take a bundled quick pick (their options), any catalogue family ("Roboto", "Roboto:700", "Playfair Display:700i") ' +
  'or a font of the project ("user:<name>"). Any language and script works: characters a font lacks are drawn with a font of their script automatically (Arabic, Hebrew, Devanagari, Thai, CJK, emoji), with shaping and right-to-left.';

export function registerFontTools(server: McpServer, studio: Studio, h: { safe: ScopedSafe; actor: Actor }) {
  const { safe } = h;

  server.registerTool(
    'search_fonts',
    {
      title: 'Search the free font catalogue',
      description:
        'Search about 1,960 free font families (Google Fonts, OFL / Apache) by name, category, script or language and weight. Each result has ref_example: put it in a font param ' +
        '(e.g. update_clip params {font: "Noto Sans Arabic:700"}); it is downloaded on first use. For a video in Russian, Arabic, Japanese, Hindi... search with script (or pick any family: ' +
        'missing characters fall back to a font of their script automatically). Weight: "Family:700", italic "Family:400i", width "Family:400:w75" when the family has a width axis. ' +
        'The user\'s own fonts: list_project_fonts.',
      inputSchema: {
        q: z.string().optional().describe('family name or part of it, e.g. "playfair", "noto sans"'),
        category: z.string().optional().describe('sans | serif | display | handwriting | mono'),
        script: z.string().optional().describe('script or language: cyrillic / russian, arabic / persian, hebrew, devanagari / hindi, japanese, korean, chinese, thai, greek, vietnamese, latin...'),
        weight: z.number().int().min(100).max(900).optional().describe('only families with this weight (400 regular, 700 bold, 900 black)'),
        italic: z.boolean().optional().describe('true = only families with italics'),
        limit: z.number().int().min(1).max(200).optional().describe('default 30'),
        offset: z.number().int().min(0).optional(),
      },
    },
    safe(async (a: { q?: string; category?: string; script?: string; weight?: number; italic?: boolean; limit?: number; offset?: number }) => {
      const r = studio.fonts.search(a);
      return json({ ...r, how: FONT_PARAM_NOTE });
    }),
  );

  server.registerTool(
    'list_project_fonts',
    {
      title: "The project's own fonts",
      description: 'Fonts the user added to this project (name, ref, family, weight, italic, scripts it covers, size). Use ref ("user:<name>") in any font param of this project. Other projects do not see them.',
      inputSchema: { id: projectId },
    },
    safe(async ({ id }: { id: string }) => json({ fonts: await studio.fonts.list(await studio.projects.resolve(id)), how: FONT_PARAM_NOTE })),
  );

  server.registerTool(
    'add_project_font',
    {
      title: 'Add a font to the project',
      description:
        `Install a font file (TTF, OTF, WOFF or WOFF2, up to ${Math.round(fontMax() / 1024 ** 2)} MB) for this project only: data_base64 = the file, or asset = a file already in the project assets ` +
        '(a big one uploaded with start_upload). It is checked and stored as TTF / OTF; the answer gives its ref ("user:<name>") for font params and the scripts it covers. ' +
        'name: optional (default: its family; "-2" when taken). The user is responsible for the font\'s licence; it is never shared with other projects.',
      inputSchema: {
        id: projectId,
        name: z.string().max(80).optional().describe('font name (letters of any script, digits, _ - .)'),
        data_base64: z.string().optional().describe('the font file, base64'),
        asset: z.string().optional().describe('or: a file of the project assets (name or path from list_assets / start_upload)'),
      },
    },
    safe(async ({ id, name, data_base64, asset }: { id: string; name?: string; data_base64?: string; asset?: string }) => {
      const ref = await studio.projects.resolve(id);
      if (!data_base64 === !asset) throw new HttpError(400, 'give either data_base64 (the font file) or asset (a font in the project assets)');
      const font = asset ? await studio.fonts.add(ref, { name, sourcePath: studio.fonts.assetPath(ref, asset) }) : await studio.fonts.add(ref, { name, bytes: decodeFontBase64(data_base64!) });
      return json({ font, use: `params {font: "${font.ref}"} on text, kinetic, captions... of this project` });
    }),
  );

  server.registerTool(
    'remove_project_font',
    {
      title: 'Remove a font of the project',
      description: 'Delete a user font of this project (name or "user:<name>"). Clips that still name it are drawn with the default font until you change them.',
      inputSchema: { id: projectId, name: z.string().describe('font name or user:<name>') },
    },
    safe(async ({ id, name }: { id: string; name: string }) => json(await studio.fonts.remove(await studio.projects.resolve(id), name))),
  );

  server.registerTool(
    'export_captions',
    {
      title: 'Caption file (SRT / WebVTT)',
      description:
        'The captions of the edit as an SRT or WebVTT file (UTF-8, any language), from the edited words (edit time), chunked like the captions effect: max words per chunk (default: the captions clip\'s, else 3; ' +
        'Chinese / Japanese / Thai words count a third per character), a new chunk after punctuation and pauses over 0.35 s. Returns the text; link: true also saves it next to the exports ' +
        '(<name>_<VERSION>_captions.srt) and returns a signed download link (1 h, also in list_downloads).',
      inputSchema: {
        id: projectId,
        format: z.enum(['srt', 'vtt']).describe('srt or vtt'),
        max: z.number().int().min(1).max(8).optional().describe('words per chunk'),
        link: z.boolean().optional().describe('true = save the file and return a download link'),
      },
    },
    safe(async ({ id, format, max, link }: { id: string; format: 'srt' | 'vtt'; max?: number; link?: boolean }) => {
      if (!link) {
        const r = await captionFile(studio, id, format, { max });
        return json({ format, max: r.max, cues: r.cues, text: r.text });
      }
      const r = await saveCaptionFile(studio, id, format, { max });
      const name = r.file.split(/[\\/]/).pop();
      const d = (await listDownloads(studio, r.ref.id)).downloads.find((x) => x.name === name);
      return json({ format, max: r.max, cues: r.cues, name, url: d?.url ?? null, expires: d?.expires ?? null, text: r.text });
    }),
  );
}

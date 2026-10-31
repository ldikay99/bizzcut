// Editing styles (docs/AI.md "Styles"): measure a style from 3-6 reference videos of one format, or read it from one
// of the user's own edits; keep it per user; correct it and teach it rules; apply it to a project as edits (suggest
// first, one undo step or a new version). Service: services/styles.ts.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import { mediaScope, type Actor } from '../services/scope.js';
import { applyStyle, measureStyle, STYLE_PARTS, styleFromProject, styleStore, styleSummary, updateStyle, type StylePart } from '../services/styles.js';
import type { ScopedSafe } from './trimTools.js';

export const STYLE_TOOL_NAMES = ['measure_style', 'style_from_project', 'list_styles', 'get_style', 'update_style', 'delete_style', 'apply_style'];

const json = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }] });
const projectId = z.string().describe('project id from list_projects / open_project');
const styleRef = z.string().describe('style id (st_...) or its name, from list_styles');

export function registerStyleTools(server: McpServer, studio: Studio, h: { safe: ScopedSafe; actor: Actor }) {
  const { safe, actor } = h;

  server.registerTool(
    'measure_style',
    {
      title: 'Measure an editing style from reference videos',
      description:
        'The user shows 3 to 6 videos edited the SAME way ("edit mine like these"): measure how they are edited and keep it as a named style of this user. ' +
        'Measured (heuristics named in the result): cut speed and shot lengths (also by third), the transition mix, camera moves / zooms per minute and their kind (push or punch), burned-in captions (band, size, words per caption), ' +
        'on-screen text cadence, how big and where the face sits, palette, words per minute and the pauses left between phrases, music / sound hits / loudness, and the hook timings (first word, cut, text). ' +
        'A reference of another format is left out with the reason. References: assets (files of this project: import_asset / start_upload first), refs (r_... from analyze_reference) or urls (public direct links to files; ' +
        'links to social platforms are refused - ask the user for the files). Each reference is analysed once (about half its length; cached). Without wait the first call returns the analysis jobs: call again with the refs. ' +
        'Never reuses the references\' footage, music or texts: only numbers. Then apply_style.',
      inputSchema: {
        id: projectId.describe('the project the reference files are imported into (they stay in it)'),
        name: z.string().min(1).max(60).describe('what the user calls this style, e.g. "Talking head with word captions"'),
        assets: z.array(z.string()).max(8).optional(),
        refs: z.array(z.string()).max(8).optional(),
        urls: z.array(z.string()).max(8).optional(),
        replace: z.boolean().optional().describe('measure again a style of this name (its rules are kept)'),
        wait: z.boolean().optional().describe('wait for the analyses (can take minutes for long references)'),
      },
    },
    safe(async ({ wait, ...input }: { id: string; name: string; assets?: string[]; refs?: string[]; urls?: string[]; replace?: boolean; wait?: boolean }, extra) =>
      json(await measureStyle(studio, actor, input, { wait, signal: (extra as { signal?: AbortSignal }).signal })),
    ),
  );

  server.registerTool(
    'style_from_project',
    {
      title: 'Keep the style of one of your edits',
      description:
        'Read the editing style of a finished edit of the user exactly from its plan (cut speed, transition mix, camera moves, captions settings, graphics cadence, music, loudness, pauses) and keep it as a named style, ' +
        'to edit the next videos the same way ("edit it like I did this one"). Nothing is estimated. Then apply_style on another project.',
      inputSchema: { id: projectId, name: z.string().min(1).max(60), replace: z.boolean().optional() },
    },
    safe(async ({ id, name, replace }: { id: string; name: string; replace?: boolean }) => json(await styleFromProject(studio, actor, id, name.trim(), { replace }))),
  );

  server.registerTool(
    'list_styles',
    {
      title: 'Your styles',
      description: 'The editing styles of this user (only theirs): id, name, where it came from, format, cut speed, captions, zoom kind, music, number of rules. get_style for every number.',
      inputSchema: {},
    },
    safe(async () => json({ styles: (await styleStore(studio).list(actor.owner)).map(styleSummary) })),
  );

  server.registerTool(
    'get_style',
    {
      title: 'A style with every number',
      description: 'One style of this user: every measured number (pace, transitions mix, zoom, camera, captions, text, face, look, sound, hook), the spread between the references, warnings, the rules the user taught it and how it was measured.',
      inputSchema: { style: styleRef },
    },
    safe(async ({ style }: { style: string }) => json(await styleStore(studio).get(actor.owner, style))),
  );

  server.registerTool(
    'update_style',
    {
      title: 'Correct a style or teach it a rule',
      description:
        'Change a style of this user: rename it; set numbers you checked against the references or the user asked for (set: {"captions.size": 0.08, "captions.font": "Montserrat:800", "captions.accent": "#FFD60A", "captions.case": "upper", "zoom.kind": "punch", "pace.max_pause_s": 0.3, ...}: ' +
        'font, accent and case are never measured - set them after looking at the references\' keyframes); transitions_mix {cut, flash, dissolve, zoom, fade}; ' +
        'add_rules: one-line rules from the user\'s corrections ("captions smaller", "never zoom in the first 3 s") - they come back with get_style and apply_style and must be followed on every video in this style; remove_rules: their indexes.',
      inputSchema: {
        style: styleRef,
        name: z.string().max(60).optional(),
        set: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
        transitions_mix: z.record(z.string(), z.number()).optional(),
        add_rules: z.array(z.string().max(300)).max(20).optional(),
        remove_rules: z.array(z.number().int().min(0)).max(40).optional(),
      },
    },
    safe(async ({ style, ...patch }: { style: string; name?: string; set?: Record<string, unknown>; transitions_mix?: Record<string, number>; add_rules?: string[]; remove_rules?: number[] }) => json(await updateStyle(studio, actor, style, patch))),
  );

  server.registerTool(
    'delete_style',
    { title: 'Delete a style', description: 'Delete one style of this user (projects edited with it keep their edits).', inputSchema: { style: styleRef } },
    safe(async ({ style }: { style: string }) => json({ deleted: await styleStore(studio).remove(actor.owner, style) })),
  );

  server.registerTool(
    'apply_style',
    {
      title: 'Edit a project in a style',
      description:
        'Turn a style into edits for a project: captions with the measured place, size and words per caption; transitions on the free cuts in the measured mix (mapped to the platform\'s transitions, never the rejected ones); ' +
        'camera moves (lean-in for push, punch-in for punch) on sentence starts at the measured rate; automatic sound design on / off. ' +
        'Plus suggestions with the exact call for what is never done on its own: pauses longer than the style leaves (cut_silences suggest), retakes (find_retakes), music (list_music), graphics cadence. The style\'s rules come back too: follow them. ' +
        'mode "suggest" (default) checks every edit and changes nothing; "apply" saves them as ONE undo step, or into a new version with new_version: "<name>" (this version stays as it is). parts limits it (captions, transitions, zoom, sound). ' +
        'Then check_edit and look at stills.',
      inputSchema: {
        id: projectId,
        style: styleRef,
        parts: z.array(z.enum(STYLE_PARTS)).optional(),
        mode: z.enum(['suggest', 'apply']).optional(),
        new_version: z.string().min(1).max(120).optional(),
      },
    },
    safe(async ({ id, style, parts, mode, new_version }: { id: string; style: string; parts?: StylePart[]; mode?: 'suggest' | 'apply'; new_version?: string }) => {
      const m = await mediaScope(studio, actor, await studio.projects.resolve(id));
      return json(await applyStyle(studio, actor, id, style, { parts, mode, new_version, media: m ? (plan, touched) => m.plan(plan, touched) : undefined }));
    }),
  );
}

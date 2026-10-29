// MCP tools over the product's own knowledge (services/knowledge.ts): browse the recipe and idea catalogues (titles
// and one-line summaries), open the ones that fit what the user wants - several to combine them - and an optional
// keyword search. Everything is in English; the client AI translates the user's language and writes the video in the
// language the user wants. Rate limited per token, recorded in the idea vault.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import type { Actor } from '../services/scope.js';
import { IDEA_CATEGORIES, MAX_RESULTS, PAGE_MAX } from '../services/knowledge.js';

type Safe = <A>(fn: (args: A, extra: never) => Promise<CallToolResult>) => (args: A, extra: unknown) => Promise<CallToolResult>;

export const KNOWLEDGE_TOOL_NAMES = ['list_recipes', 'get_recipe', 'list_ideas', 'get_idea', 'search_ideas'];

const FLOW =
  'How to use the catalogue: read the titles and summaries, pick what fits what the user is asking for (any language: you translate), ' +
  'open it, adapt it to their video (palette from the footage, captions identical to the video, beats on the words with scene_brief, ' +
  'texts in the language the user wants) and combine several when the request needs it.';

export function registerKnowledgeTools(server: McpServer, studio: Studio, h: { safe: Safe; json: (v: unknown) => CallToolResult; actor: Actor }) {
  const { safe, json, actor } = h;

  server.registerTool(
    'list_recipes',
    {
      title: 'Recipe catalogue',
      description:
        'Every design recipe of the platform (support takes, hooks, promos, explainers, social proof, class screens...): name, title, one-line summary, duration. ' +
        `Open the ones you need with get_recipe. ${FLOW}`,
      inputSchema: {},
    },
    safe(async () => json(await studio.knowledge.listRecipes(actor))),
  );

  server.registerTool(
    'get_recipe',
    {
      title: 'Open recipes',
      description:
        'One to three recipes in full, to follow one or combine several: when to use / avoid, duration, timed beats, 9:16 and 16:9 layout, motion, palette, typography, sound events, three variations, common mistakes.',
      inputSchema: {
        names: z.array(z.string().min(2).max(80)).min(1).max(3).optional().describe('recipe names from list_recipes'),
        name: z.string().min(2).max(80).optional().describe('one recipe name (same as names: [name])'),
      },
    },
    safe(async ({ names, name }: { names?: string[]; name?: string }) => json(await studio.knowledge.getRecipes(actor, names ?? (name ? [name] : [])))),
  );

  server.registerTool(
    'list_ideas',
    {
      title: 'Idea catalogue',
      description:
        `The idea catalogue, a page at a time (up to ${PAGE_MAX} per page): id, title, category, formats and a one-line summary, plus the count per category ` +
        `(${IDEA_CATEGORIES.join(', ')}). Open the ones you need with get_idea. ${FLOW}`,
      inputSchema: {
        category: z.enum(IDEA_CATEGORIES).optional(),
        page: z.number().int().min(1).optional(),
        page_size: z.number().int().min(1).max(PAGE_MAX).optional(),
      },
    },
    safe(async (a: { category?: string; page?: number; page_size?: number }) => json(await studio.knowledge.listIdeas(actor, a))),
  );

  server.registerTool(
    'get_idea',
    {
      title: 'Open ideas',
      description: `Up to ${MAX_RESULTS} ideas in full (timed brief, formats, duration, platform pieces it uses, sound events), to adapt one or combine several.`,
      inputSchema: { ids: z.array(z.string().regex(/^idea-\d{4}$/)).min(1).max(MAX_RESULTS).describe('ids from list_ideas, e.g. ["idea-0042"]') },
    },
    safe(async ({ ids }: { ids: string[] }) => json(await studio.knowledge.getIdeas(actor, ids))),
  );

  server.registerTool(
    'search_ideas',
    {
      title: 'Search ideas and recipes',
      description:
        'Optional shortcut to browsing: English keywords of what to show (e.g. "hook big number", "calls answered agent") and get the best few ideas and recipes. ' +
        `At most ${MAX_RESULTS} ideas and 3 recipes per call. Browse list_recipes / list_ideas when keywords do not find it.`,
      inputSchema: {
        query: z.string().min(2).max(300).describe('English keywords'),
        category: z.enum(IDEA_CATEGORIES).optional(),
        format: z.enum(['9:16', '16:9', '1:1']).optional(),
        max_duration: z.number().min(1).max(600).optional().describe('seconds available'),
        limit: z.number().int().min(1).max(MAX_RESULTS).optional().describe('ideas to return (default 3)'),
        request: z.string().max(2000).optional().describe("the user's request in their own words, any language (helps improve the catalogue; personal data is removed)"),
      },
    },
    safe(async (a: { query: string; category?: string; format?: string; max_duration?: number; limit?: number; request?: string }) => json(await studio.knowledge.search(actor, a))),
  );
}

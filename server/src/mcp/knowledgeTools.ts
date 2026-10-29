// MCP tools over the product's own knowledge (services/knowledge.ts): find ideas and recipes for what the user wants,
// read one recipe. A few results per call, rate limited per token, recorded in the idea vault; never the whole library.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import type { Actor } from '../services/scope.js';
import { IDEA_CATEGORIES, MAX_RESULTS } from '../services/knowledge.js';

type Safe = <A>(fn: (args: A, extra: never) => Promise<CallToolResult>) => (args: A, extra: unknown) => Promise<CallToolResult>;

export const KNOWLEDGE_TOOL_NAMES = ['search_ideas', 'get_recipe'];

export function registerKnowledgeTools(server: McpServer, studio: Studio, h: { safe: Safe; json: (v: unknown) => CallToolResult; actor: Actor }) {
  const { safe, json, actor } = h;

  server.registerTool(
    'search_ideas',
    {
      title: 'Find ideas and recipes',
      description:
        'Before designing a scene, support take, hook, promo or class screen: describe what the user wants (their words, any language) and get the best few ' +
        'ideas (timed brief, formats, duration, platform pieces it uses, sound events) and recipes (designs you read in full with get_recipe). ' +
        'Adapt them to the user video: palette from the footage, captions identical to the video, beats on the words (scene_brief), the market of the video. ' +
        `At most ${MAX_RESULTS} ideas and 3 recipes per call.`,
      inputSchema: {
        query: z.string().min(2).max(300).describe('what to show, e.g. "product demo for a clinic", "hook with a big number", "calls answered by an agent"'),
        category: z.enum(IDEA_CATEGORIES).optional(),
        format: z.enum(['9:16', '16:9', '1:1']).optional(),
        max_duration: z.number().min(1).max(600).optional().describe('seconds available'),
        limit: z.number().int().min(1).max(MAX_RESULTS).optional().describe('ideas to return (default 3)'),
        request: z.string().max(2000).optional().describe("the user's request in their own words (helps improve the catalogue; personal data is removed)"),
      },
    },
    safe(async (a: { query: string; category?: string; format?: string; max_duration?: number; limit?: number; request?: string }) => json(await studio.knowledge.search(actor, a))),
  );

  server.registerTool(
    'get_recipe',
    {
      title: 'Read one recipe',
      description: 'One recipe from search_ideas, in full: intents, when to use / avoid, duration, timed beats, 9:16 and 16:9 layout, motion, palette, typography, sound events, three variations, common mistakes.',
      inputSchema: { name: z.string().min(2).max(80).describe('recipe name from search_ideas') },
    },
    safe(async ({ name }: { name: string }) => json(await studio.knowledge.recipe(actor, name))),
  );
}

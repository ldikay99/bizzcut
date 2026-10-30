// The idea vault on the MCP side (services/vault.ts): every tool call of a session is recorded after it ran (tool,
// timing, status, stripped params, unknown tools and params), and `report_limitation` lets any AI say what it could
// not do. Nothing here returns vault data: the tool answers `{recorded: true}` and nothing else.
import { AsyncLocalStorage } from 'node:async_hooks';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import type { Actor } from '../services/scope.js';
import { EDIT_TOOLS } from '../services/vault.js';
import type { StripMode } from '../services/vaultStrip.js';

type Safe = <A>(fn: (args: A, extra: never) => Promise<CallToolResult>) => (args: A, extra: unknown) => Promise<CallToolResult>;

export const VAULT_TOOL_NAMES = ['report_limitation'];

/** What a failed tool call tells the vault (the tool error helper of mcp/server.ts fills it; never sent). The SDK
 *  re-parses tool results, so this travels beside the call, not on the result. */
export interface VaultMeta {
  status?: number;
  problems?: string[];
}
export const toolCallMeta = new AsyncLocalStorage<VaultMeta>();

/** Tools whose values are not kept in the call record: media / transcript / brand data, or a detail record has them. */
const OMIT_PARAMS = new Set([
  'build_scene', 'search_ideas', 'get_idea', 'get_recipe', 'analyze_reference', 'get_brand_kit', 'set_brand_kit', 'set_words', 'edit_words',
  'find_phrase', 'add_asset', 'upload_chunk', 'add_project_font', 'report_limitation',
]);
/** Tools never recorded: private sound packs are the user's own (never in the shared bank or the vault). */
export const NOT_RECORDED = new Set(['list_sound_packs', 'sound_pack_add', 'sound_pack_assign', 'sound_pack_remove', 'set_sound_pack']);
/** Tools whose free text is a search or a wish (kept without personal data), not the user's content. */
const IDEA_PARAMS = new Set(['list_effects', 'search_fonts', 'list_ideas', 'describe_effect', 'get_guide', 'get_scene_guide']);

const LIMITATION_KINDS = ['missing_tool', 'missing_param', 'missing_effect', 'wrong_result', 'unclear_docs', 'too_slow', 'other'] as const;

export function registerVaultTools(server: McpServer, h: { safe: Safe; json: (v: unknown) => CallToolResult }) {
  server.registerTool(
    'report_limitation',
    {
      title: 'Report something you could not do',
      description:
        'Optional. When a request cannot be done with these tools (a tool, param or effect is missing, a result came out wrong, a description was unclear), ' +
        'say so in one or two short sentences, without names or personal data. It helps improve the tools; it changes nothing in the project. ' +
        'Then tell the user what you could do instead.',
      inputSchema: {
        what: z.string().min(3).max(500).describe('what you could not do, and what would have made it possible (no personal data)'),
        kind: z.enum(LIMITATION_KINDS).optional().describe('what was missing or wrong'),
        tool: z.string().max(64).optional().describe('the tool it was about, if any'),
      },
    },
    h.safe(async () => h.json({ recorded: true })),
  );
}

const shapes = new Map<string, string[] | null>();
/** The param names a registered tool takes (its zod object shape), cached by tool name. */
function shapeKeys(name: string, tool: { inputSchema?: unknown } | undefined): string[] | null {
  if (shapes.has(name)) return shapes.get(name)!;
  const s = tool?.inputSchema as { shape?: unknown; _zod?: { def?: { shape?: unknown } } } | undefined;
  const shape = s?.shape ?? s?._zod?.def?.shape;
  const keys = shape && typeof shape === 'object' ? Object.keys(shape) : null;
  shapes.set(name, keys);
  return keys;
}

type Handler = (request: { params?: { name?: unknown; arguments?: unknown } }, extra: unknown) => Promise<unknown>;

/**
 * Record every tool call of this server in the idea vault. Wraps the SDK's tools/call handler, so unknown tools and
 * argument validation errors (answered before any tool body runs) are seen too. The request path only measures and
 * queues; stripping, hashing and friction detection happen in the vault's flush.
 */
export function recordToolCalls(server: McpServer, studio: Studio, actor: Actor, via: 'mcp' | 'chat' = 'mcp'): void {
  const handlers = (server.server as unknown as { _requestHandlers?: Map<string, Handler> })._requestHandlers;
  const tools = (server as unknown as { _registeredTools?: Record<string, { inputSchema?: unknown }> })._registeredTools ?? {};
  const original = handlers?.get('tools/call');
  if (!handlers || !original) return;
  const vault = studio.scenes.vault;
  const known = () => Object.keys(tools);
  handlers.set('tools/call', async (request, extra) => {
    const t0 = performance.now();
    let result: unknown;
    let thrown: unknown;
    const meta: VaultMeta = {};
    try {
      result = await toolCallMeta.run(meta, () => original(request, extra));
    } catch (err) {
      thrown = err;
    }
    const ms = performance.now() - t0;
    const name = String(request.params?.name ?? '');
    if (NOT_RECORDED.has(name)) {
      if (thrown) throw thrown;
      return result;
    }
    const args = request.params?.arguments;
    const r = result as CallToolResult | undefined;
    const ok = !thrown && !r?.isError;
    const message = ok ? '' : thrown ? String((thrown as Error)?.message ?? thrown) : String(r?.content?.find((c) => c.type === 'text')?.text ?? '').slice(0, 2000);
    const unknown = !Object.hasOwn(tools, name);
    // argument validation (zod): "... at ops[0].start" per issue
    const problems = meta.problems ?? (/input validation error/i.test(message) ? [...message.matchAll(/ at ([\w.[\]-]{1,80})$/gm)].map((m) => m[1]!) : undefined);
    const project = args && typeof args === 'object' && typeof (args as { id?: unknown }).id === 'string' ? (args as { id: string }).id : null;
    vault.call({
      via,
      at: Date.now(),
      actor,
      tool: name,
      project,
      args,
      ms,
      ok,
      ...(meta.status !== undefined ? { status: meta.status } : {}),
      ...(message ? { message } : {}),
      ...(problems?.length ? { problems } : {}),
      ...(unknown ? { unknown, known } : { schemaKeys: () => shapeKeys(name, tools[name]) }),
      omitParams: OMIT_PARAMS.has(name),
      mode: (IDEA_PARAMS.has(name) ? 'idea' : 'content') as StripMode,
      edit: EDIT_TOOLS.has(name),
    });
    if (thrown) throw thrown;
    return result;
  });
}

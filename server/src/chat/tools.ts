// The chat's tools ARE the MCP tools: one source of truth. Each chat turn opens an in-process MCP session
// (createMcpServer over an in-memory transport) as the chat's actor, so every call goes through the same code path as
// a connected model: argument validation, the actor's scope, path names, the version scope, undo history and the
// idea vault (recorded with via "chat"). The model sees a curated subset, without the arguments the server fills
// itself (the project id, the editor tab's version, base revisions).
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServer } from '../mcp/server.js';
import type { Actor } from '../services/scope.js';
import type { Studio } from '../services/studio.js';
import { VERSION } from '../services/studio.js';
import { EDIT_TOOLS } from '../services/vault.js';
import type { ToolDecl, ToolOutcome } from './provider.js';

/** The tools the chat's model may call (read the project, choose effects, edit, check, look, undo). */
export const CHAT_TOOLS = [
  'get_project', 'get_timeline', 'get_transcript', 'find_phrase', 'get_clip',
  'list_effects', 'describe_effect', 'list_presets',
  'edit_clips', 'add_clip', 'update_clip', 'move_clip', 'remove_clip', 'swap_effect', 'apply_preset', 'edit_words',
  'check_edit', 'still', 'undo', 'redo', 'report_limitation',
] as const;
const ALLOWED = new Set<string>(CHAT_TOOLS);

/** Arguments the server fills in: the model never names another project, version or revision. */
const FILLED = ['id', 'version', 'base_rev'];

/** Tool calls that change the project (their card gets an undo button). */
export function isEditTool(name: string): boolean {
  return EDIT_TOOLS.has(name) || name === 'undo' || name === 'redo';
}

export interface ToolRun extends ToolOutcome {
  /** the tool's text answer, as sent to the model (cut to the limit) */
  text: string;
  ms: number;
}

export interface ToolSession {
  tools: ToolDecl[];
  call(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<ToolRun>;
  close(): Promise<void>;
}

interface ListedTool {
  name: string;
  description?: string;
  inputSchema: { type: 'object'; properties?: Record<string, unknown>; required?: string[] } & Record<string, unknown>;
}

let cached: { tools: ToolDecl[]; takes: Map<string, Set<string>> } | null = null;

function declarations(listed: ListedTool[]) {
  const tools: ToolDecl[] = [];
  const takes = new Map<string, Set<string>>();
  for (const t of listed) {
    if (!ALLOWED.has(t.name)) continue;
    const props = { ...(t.inputSchema.properties ?? {}) };
    takes.set(t.name, new Set(Object.keys(props)));
    for (const k of FILLED) delete props[k];
    const required = (t.inputSchema.required ?? []).filter((r) => !FILLED.includes(r));
    tools.push({
      name: t.name,
      description: t.description ?? t.name,
      parameters: { ...t.inputSchema, properties: props, ...(required.length ? { required } : { required: undefined }) },
    });
  }
  // the registry order of CHAT_TOOLS
  tools.sort((a, b) => CHAT_TOOLS.indexOf(a.name as never) - CHAT_TOOLS.indexOf(b.name as never));
  return { tools, takes };
}

/** Cut a long answer (a long transcript) to `max` characters, saying so. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n... [cut: ${text.length - max} more characters; ask for less, e.g. find_phrase instead of the whole transcript]`;
}

/**
 * Open the tools of one chat turn: as `actor`, on `project` (and the editor tab's `version`). Calls outside the
 * curated set are refused without running.
 */
export async function openTools(studio: Studio, actor: Actor, o: { project: string; version?: string; maxChars: number }): Promise<ToolSession> {
  const server = createMcpServer(studio, actor, { via: 'chat' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: 'reel-chat', version: VERSION });
  await client.connect(b);
  if (!cached) cached = declarations((await client.listTools()).tools as ListedTool[]);
  const { tools, takes } = cached;

  return {
    tools,
    async call(name, rawArgs, signal) {
      const t0 = performance.now();
      const done = (r: Omit<ToolRun, 'ms' | 'id'>): ToolRun => ({ id: '', ...r, ms: Math.round(performance.now() - t0) });
      if (!ALLOWED.has(name)) {
        const text = `unknown tool "${name}": the tools are ${CHAT_TOOLS.join(', ')}`;
        return done({ name, result: text, text, isError: true });
      }
      const args: Record<string, unknown> = { ...(rawArgs && typeof rawArgs === 'object' ? rawArgs : {}) };
      for (const k of FILLED) delete args[k];
      const keys = takes.get(name);
      if (keys?.has('id')) args.id = o.project;
      if (keys?.has('version') && o.version) args.version = o.version;
      let res: { isError?: boolean; content?: { type: string; text?: string; data?: string; mimeType?: string }[] };
      try {
        res = (await client.callTool({ name, arguments: args }, undefined, { signal, timeout: 180_000 })) as typeof res;
      } catch (err) {
        const text = String((err as Error)?.message ?? err);
        return done({ name, result: text, text, isError: true });
      }
      const content = res.content ?? [];
      const full = content.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('\n');
      const text = clip(full, o.maxChars);
      let result: unknown = text;
      if (text === full) {
        try {
          result = JSON.parse(content.find((c) => c.type === 'text')?.text ?? '');
          if (content.filter((c) => c.type === 'text').length > 1) result = text;
        } catch {
          result = text;
        }
      }
      const images = content
        .filter((c) => c.type === 'image' && typeof c.data === 'string')
        .slice(0, 2)
        .map((c) => ({ mimeType: c.mimeType ?? 'image/png', data: c.data! }));
      return done({ name, result, text, isError: !!res.isError, ...(images.length ? { images } : {}) });
    },
    async close() {
      await client.close().catch(() => undefined);
      await server.close().catch(() => undefined);
    },
  };
}

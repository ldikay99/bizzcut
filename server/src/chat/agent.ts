// One turn of the editor's AI chat: the user's message, then model step -> tool calls -> model step ... until the model
// answers without asking for a tool, or a limit stops it (tool steps, tokens per turn, the user's stop button). Every
// tool call runs through the MCP tools (chat/tools.ts) as the chat's actor; the panel gets the text as it streams and
// one card per tool call.
import type { ChatAction } from './history.js';
import { ProviderError, type ChatMessage, type ChatProvider, type ToolOutcome, type Usage } from './provider.js';
import type { ChatLimits } from './setup.js';
import { isEditTool, type ToolSession } from './tools.js';

/** Tool calls one model step may ask for (more are answered "not run"). */
export const CALLS_PER_STEP = 10;

export interface ProjectFacts {
  name?: string;
  duration?: number | null;
  width?: number | null;
  height?: number | null;
  language?: string | null;
  clips?: number;
  words?: number;
  version?: string | null;
}

/**
 * The chat's system prompt: short and task-scoped. The full workflow, the editorial rules and the catalog stay on the
 * server; the model reads what a step needs through the tools (describe_effect, get_timeline...).
 */
export function systemPrompt(f: ProjectFacts): string {
  const size = f.width && f.height ? `${f.width}x${f.height}` : 'unknown size';
  return [
    'You are the editing assistant inside a video editor. The user is looking at their project and asks for changes in plain language (any language).',
    `Project: "${f.name ?? 'untitled'}", ${f.duration ? `${f.duration.toFixed(1)} s` : 'unknown length'}, ${size}, ${f.clips ?? 0} clips on the timeline, ` +
      `${f.words ? `${f.words} transcribed words` : 'no transcript yet'}${f.language ? ` (language ${f.language})` : ''}${f.version ? `, version ${f.version}` : ''}.`,
    'You change the project only through the tools; the project is already chosen (never ask for an id). Each edit is saved as one undo step and appears at once in the user\'s timeline and player.',
    'Times are seconds on the edited timeline (0 = first frame). "At the start" means from 0.',
    'How to work: read only what you need (get_timeline for cuts, shots and free stretches; find_phrase / get_transcript for exact words); find the effect with list_effects {search} and read describe_effect before using it; apply with edit_clips (one batch per idea; add_clip for a single clip); after edits run check_edit when the change is big. Use still only when the user asks how something looks.',
    'Rules: do exactly what was asked, nothing more; never remove clips or footage unless asked; one graphic on screen at a time; never cover the face; on-screen text in the language of the user\'s request unless told otherwise. If a tool answers with an error, read it, fix the call and try again (at most twice). If it cannot be done with these tools, say so and call report_limitation.',
    'Answer in the language of the user\'s message, short and friendly: what you changed with its times (e.g. "Title "Hola" from 0.0 to 2.5 s"), or one question when the request is unclear. Do not show ids, tool names, JSON or internal details.',
  ].join('\n');
}

type Emit = (event: string, data: unknown) => void;

export interface TurnResult {
  reply: string;
  actions: ChatAction[];
  usage: Usage;
  steps: number;
  stopped?: 'max_steps' | 'max_tokens' | 'aborted' | 'error' | 'safety';
  error?: string;
}

const fmt = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? n.toFixed(2) : '?');

/** What a tool call did, in one line (the panel's card and the history the model reads later). */
export function describeCall(name: string, args: Record<string, unknown>, out: ToolOutcome): { summary: string; rev: number | null; changes: { action: string; fx?: string; start?: number; end?: number; clipId?: string }[] } {
  const r = (out.result && typeof out.result === 'object' ? out.result : {}) as Record<string, unknown>;
  const rev = typeof r.rev === 'number' ? r.rev : null;
  if (out.isError) {
    const msg = typeof out.result === 'string' ? out.result : JSON.stringify(out.result);
    return { summary: msg.split('\n')[0]!.slice(0, 240), rev: null, changes: [] };
  }
  const list = Array.isArray(r.results) ? (r.results as Record<string, unknown>[]) : r.result && typeof r.result === 'object' ? [r.result as Record<string, unknown>] : [];
  const changes = list
    .filter((x) => typeof x.action === 'string')
    .map((x) => ({
      action: String(x.action),
      ...(typeof x.fx === 'string' ? { fx: x.fx } : {}),
      ...(typeof x.start === 'number' ? { start: x.start } : {}),
      ...(typeof x.end === 'number' ? { end: x.end } : {}),
      ...(typeof x.clipId === 'string' && x.clipId ? { clipId: x.clipId } : {}),
    }));
  if (changes.length) {
    const s = changes.map((c) => `${c.action}${c.fx && !c.action.includes(c.fx) ? ` ${c.fx}` : ''}${c.start !== undefined ? ` ${fmt(c.start)}-${fmt(c.end)} s` : ''}`).join('; ');
    return { summary: s.slice(0, 240), rev, changes };
  }
  if (name === 'undo' || name === 'redo') return { summary: r.ok === false ? `nothing to ${name}` : `${name === 'undo' ? 'undid' : 'redid'} the last change`, rev, changes: [] };
  if (name === 'still') return { summary: `looked at the frame at ${fmt(args.t)} s`, rev: null, changes: [] };
  if (name === 'edit_words') return { summary: 'corrected caption words', rev, changes: [] };
  const what: Record<string, string> = {
    get_project: 'read the project', get_timeline: 'read the timeline', get_transcript: 'read the transcript', find_phrase: `looked for "${String(args.text ?? '').slice(0, 60)}"`,
    get_clip: 'read a clip', list_effects: `searched effects${args.search ? ` for "${String(args.search).slice(0, 60)}"` : ''}`, describe_effect: `read about ${String(args.name ?? args.fx ?? 'an effect')}`,
    list_presets: 'read the presets', check_edit: 'checked the edit', report_limitation: 'noted what could not be done',
  };
  return { summary: what[name] ?? name, rev, changes: [] };
}

export async function runTurn(o: {
  provider: ChatProvider;
  tools: ToolSession;
  system: string;
  history: ChatMessage[];
  message: string;
  limits: ChatLimits;
  signal: AbortSignal;
  emit: Emit;
}): Promise<TurnResult> {
  const messages: ChatMessage[] = [...o.history, { role: 'user', text: o.message }];
  const usage: Usage = { input: 0, output: 0, total: 0 };
  const actions: ChatAction[] = [];
  let reply = '';
  let steps = 0;
  let n = 0;
  const end = (stopped?: TurnResult['stopped'], error?: string): TurnResult => ({ reply: reply.trim(), actions, usage, steps, ...(stopped ? { stopped } : {}), ...(error ? { error } : {}) });

  for (;;) {
    if (o.signal.aborted) return end('aborted');
    let step;
    try {
      step = await o.provider.step({
        system: o.system,
        messages,
        tools: o.tools.tools,
        maxOutputTokens: o.limits.maxOutputTokens,
        signal: o.signal,
        onText: (d) => {
          reply += d;
          o.emit('text', { delta: d });
        },
      });
    } catch (err) {
      if (o.signal.aborted || (err instanceof ProviderError && err.code === 'aborted')) return end('aborted');
      const msg = err instanceof ProviderError ? err.message : `the AI step failed: ${String((err as Error)?.message ?? err).slice(0, 300)}`;
      return end('error', msg);
    }
    usage.input += step.usage.input;
    usage.output += step.usage.output;
    usage.total += step.usage.total;
    messages.push({ role: 'assistant', text: step.text, calls: step.calls, native: step.native });
    if (step.finish === 'safety' && !step.calls.length) return end('safety');
    if (!step.calls.length) return end();
    if (step.text && !/\s$/.test(reply)) {
      reply += '\n';
      o.emit('text', { delta: '\n' });
    }
    if (steps >= o.limits.maxSteps) return end('max_steps');
    if (usage.total >= o.limits.turnTokens) return end('max_tokens');
    steps++;

    const outcomes: ToolOutcome[] = [];
    for (const [i, call] of step.calls.entries()) {
      const id = `t${++n}`;
      if (i >= CALLS_PER_STEP || o.signal.aborted) {
        outcomes.push({ id: call.id, name: call.name, result: o.signal.aborted ? 'stopped by the user' : `not run: at most ${CALLS_PER_STEP} tool calls per step`, isError: true });
        continue;
      }
      const edit = isEditTool(call.name);
      o.emit('tool', { id, name: call.name, edit });
      const run = await o.tools.call(call.name, call.args, o.signal);
      const out: ToolOutcome = { ...run, id: call.id };
      outcomes.push(out);
      const d = describeCall(call.name, call.args, out);
      const changed = edit && !out.isError && (d.rev !== null || d.changes.length > 0);
      actions.push({ tool: call.name, ok: !out.isError, summary: d.summary, ...(changed ? { edit: true, rev: d.rev } : {}) });
      o.emit('tool_result', { id, name: call.name, ok: !out.isError, edit: changed, summary: d.summary, changes: d.changes, rev: d.rev, ms: run.ms });
    }
    messages.push({ role: 'tool', outcomes });
  }
}

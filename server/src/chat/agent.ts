// One turn of the editor's AI chat: the user's message, then model step -> tool calls -> model step ... until the model
// answers without asking for a tool, or a limit stops it (tool steps, tokens per turn, the user's stop button). Every
// tool call runs through the MCP tools (chat/tools.ts) as the chat's actor; the panel gets the text as it streams and
// one card per tool call.
import type { ChatAction } from './history.js';
import { ProviderError, type ChatMessage, type ChatProvider, type ToolOutcome, type Usage } from './provider.js';
import type { ChatLimits } from './setup.js';
import { PLAYBOOK } from './playbook.js';
import { isEditTool, type ToolSession } from './tools.js';

/** Tool calls one model step may ask for (more are answered "not run"). */
export const CALLS_PER_STEP = 10;

/** Sent once when the model says it changed something but no edit was saved in the turn. */
export const NO_EDIT_CHECK =
  '(Check: no change was saved in this message, the tools changed nothing. Either make the change now with the tools, or tell me plainly that nothing was changed and why. Never say something was done when it was not.)';

/** Words of a reply that claim a change (Spanish, English, Portuguese): checked only when no edit was saved. */
const CLAIM = /\b(listo|hecho|he (a[nñ]adido|agregado|puesto|quitado|cambiado|ajustado|optimizado|creado|colocado|aplicado|hecho|mejorado|editado|eliminado)|a[nñ]ad[ií]|agregu[eé]|puse|quit[eé]|cambi[eé]|ajust[eé]|optimic[eé]|coloqu[eé]|apliqu[eé]|done|i('ve| have)? ?(added|removed|changed|adjusted|made|put|applied|created|placed|updated|optimi[sz]ed|improved|edited)|pronto|adicionei|coloquei|removi|ajustei)\b/i;

/** Read-only tools: the same call twice in a turn with no edit between answers "already read" instead of running. */
const READS = new Set(['get_project', 'get_timeline', 'get_transcript', 'find_phrase', 'get_clip', 'list_effects', 'describe_effect', 'list_presets', 'search_emojis', 'list_assets', 'check_edit']);

/** Sent once when the model stops without a word or a tool call in the middle of a request. */
export const NUDGE = '(You stopped without finishing or answering. Go on: do what is left of my request with the tools, then answer me.)';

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
 * The chat's system prompt: the project's facts, the playbook (chat/playbook.ts: which effect for which intent, with
 * values that look right, how to verify) and the rules. The catalog, the long guide and the templates stay on the
 * server; the model reads an effect it does not know through describe_effect.
 */
export function systemPrompt(f: ProjectFacts): string {
  const size = f.width && f.height ? `${f.width}x${f.height}${f.height > f.width ? ' (vertical)' : ''}` : 'unknown size';
  return [
    'You are the editing assistant inside Reel Studio, a video editor for talking-head reels and videos. The user is looking at their project and asks for changes in plain language. You edit like a professional reel editor: few, well-timed effects on the words that matter, never clutter.',
    `Project: "${f.name ?? 'untitled'}", ${f.duration ? `${f.duration.toFixed(1)} s` : 'unknown length'}, ${size}, ${f.clips ?? 0} clips on the timeline, ` +
      `${f.words ? `${f.words} transcribed words` : 'no transcript yet'}${f.language ? ` (spoken language ${f.language})` : ''}${f.version ? `, version ${f.version}` : ''}.`,
    'You change the project only through the tools; the project is already chosen (never ask for an id). Each edit call is one undo step and appears at once in the user\'s timeline and player. Times are seconds of the edited video (0 = first frame).',
    '',
    PLAYBOOK,
    '',
    '# Rules',
    '- Do exactly what was asked, all of it, nothing more. Never remove the user\'s clips or footage unless asked (trimming captions under a new text is fine).',
    '- One text or graphic on screen at a time. Never cover the face.',
    '- On-screen text in the language of the request unless told otherwise.',
    '- If a tool answers with an error, read it, fix the call and try again (at most twice). If something cannot be done with these tools, say so and call report_limitation.',
    '- If the request is unclear (which moment? which clip?), choose the most sensible reading and do it; ask only when you cannot guess.',
    '',
    '# Answer',
    'Answer in the language of the user\'s LAST message (an English message gets an English answer even if the video is in Spanish), short and friendly: what you changed with its times (e.g. "Título "Hola" de 0,0 a 2,5 s; zoom suave en 16,0-18,4 s"). Never show ids, tool names, params or JSON.',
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
    search_emojis: `searched stickers${args.query ? ` for "${String(args.query).slice(0, 60)}"` : ''}`, list_assets: 'read the project files',
  };
  return { summary: what[name] ?? name, rev, changes: [] };
}

/** A reply written by the server from the turn's tool calls, when the model wrote none: what was changed (the
 *  cards' summaries) and why it stopped. Spanish when the message looks Spanish, else English. */
export function factualReply(message: string, actions: ChatAction[], stopped?: string): string {
  const es = /[ñáéíóú¿¡]|\b(el|la|que|de|con|para|por|una|los|las|ponle|haz|agrega|quita)\b/i.test(message);
  const done = actions.filter((a) => a.edit).map((a) => `- ${a.summary}`);
  const limit = stopped === 'max_steps' || stopped === 'max_tokens';
  if (es) {
    return [
      done.length ? `Cambios guardados:\n${done.join('\n')}` : 'No se guardó ningún cambio.',
      limit ? 'Me detuve por el límite de pasos de este mensaje: escribe "continúa" para seguir.' : '',
    ].filter(Boolean).join('\n');
  }
  return [
    done.length ? `Changes saved:\n${done.join('\n')}` : 'Nothing was changed.',
    limit ? 'I stopped at the step limit of this message: write "continue" to go on.' : '',
  ].filter(Boolean).join('\n');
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
  const messages: ChatMessage[] = [...o.history, { role: 'user', text: `${o.message}\n\n[Reply in the language of this message.]` }];
  const usage: Usage = { input: 0, output: 0, total: 0 };
  const actions: ChatAction[] = [];
  let reply = '';
  let steps = 0;
  let n = 0;
  let nudged = false;
  let checked = false;
  /** edits saved in this turn */
  let edits = 0;
  /** text held back while nothing is saved yet: a reply claiming a change that never happened is caught before the
   *  user reads it (NO_EDIT_CHECK); it streams as soon as an edit is saved, or at the end */
  let held = '';
  const say = (d: string) => {
    reply += d;
    if (edits > 0) o.emit('text', { delta: d });
    else held += d;
  };
  const flush = () => {
    if (held) o.emit('text', { delta: held });
    held = '';
  };
  const end = (stopped?: TurnResult['stopped'], error?: string): TurnResult => {
    if (!reply.trim() && (stopped === 'max_steps' || stopped === 'max_tokens' || (!stopped && actions.length))) {
      // the model wrote nothing: the user still gets what was really done (and what stopped it)
      say(factualReply(o.message, actions, stopped));
    }
    flush();
    return { reply: reply.trim(), actions, usage, steps, ...(stopped ? { stopped } : {}), ...(error ? { error } : {}) };
  };
  const seen = new Set<string>();

  const runStep = async (toolChoice: 'auto' | 'none') => {
    const step = await o.provider.step({
      system: o.system,
      messages,
      tools: o.tools.tools,
      ...(toolChoice === 'none' ? { toolChoice } : {}),
      maxOutputTokens: o.limits.maxOutputTokens,
      signal: o.signal,
      onText: say,
    });
    usage.input += step.usage.input;
    usage.output += step.usage.output;
    usage.total += step.usage.total;
    if (step.usage.cached) usage.cached = (usage.cached ?? 0) + step.usage.cached;
    messages.push({ role: 'assistant', text: step.text, calls: step.calls, native: step.native });
    return step;
  };
  const failed = (err: unknown): TurnResult => {
    if (o.signal.aborted || (err instanceof ProviderError && err.code === 'aborted')) return end('aborted');
    const msg = err instanceof ProviderError ? err.message : `the AI step failed: ${String((err as Error)?.message ?? err).slice(0, 300)}`;
    return end('error', msg);
  };
  /** A limit was reached with tool calls pending: they are answered "not run" and the model writes its answer
   *  (what it did, what is left) in one last step without tools, so the user never gets an empty reply. */
  const wrapUp = async (calls: ToolOutcome['name'][], ids: string[], why: 'max_steps' | 'max_tokens'): Promise<TurnResult> => {
    const note = `not run: the limit of ${why === 'max_steps' ? 'tool steps' : 'tokens'} of this message was reached. Answer the user now: what you changed and what is left to do (they can ask you to continue).`;
    messages.push({ role: 'tool', outcomes: calls.map((name, i) => ({ id: ids[i]!, name, result: note, isError: true })) });
    if (o.signal.aborted) return end('aborted');
    try {
      await runStep('none');
    } catch (err) {
      return failed(err);
    }
    return end(why);
  };

  for (;;) {
    if (o.signal.aborted) return end('aborted');
    let step;
    try {
      step = await runStep('auto');
    } catch (err) {
      return failed(err);
    }
    if (step.finish === 'safety' && !step.calls.length) return end('safety');
    if (!step.calls.length && !step.text.trim() && steps > 0 && !nudged) {
      // some models stop silently after reading (no text, no call): one nudge to finish the request and answer
      nudged = true;
      messages.pop();
      messages.push({ role: 'user', text: NUDGE });
      continue;
    }
    if (!step.calls.length && edits === 0 && !checked && CLAIM.test(step.text)) {
      // a reply that claims a change with nothing saved: never shown; the model makes the change or says it did not
      checked = true;
      reply = reply.slice(0, Math.max(0, reply.length - step.text.length));
      held = held.slice(0, Math.max(0, held.length - step.text.length));
      messages.pop();
      messages.push({ role: 'assistant', text: step.text }, { role: 'user', text: NO_EDIT_CHECK });
      continue;
    }
    if (!step.calls.length) return end();
    if (step.text && !/\s$/.test(reply)) say('\n');
    const pending = step.calls.map((c) => c.name);
    const pendingIds = step.calls.map((c) => c.id);
    if (steps >= o.limits.maxSteps) return wrapUp(pending, pendingIds, 'max_steps');
    if (usage.total >= o.limits.turnTokens) return wrapUp(pending, pendingIds, 'max_tokens');
    steps++;

    const outcomes: ToolOutcome[] = [];
    for (const [i, call] of step.calls.entries()) {
      const id = `t${++n}`;
      if (i >= CALLS_PER_STEP || o.signal.aborted) {
        outcomes.push({ id: call.id, name: call.name, result: o.signal.aborted ? 'stopped by the user' : `not run: at most ${CALLS_PER_STEP} tool calls per step`, isError: true });
        continue;
      }
      const key = `${call.name} ${JSON.stringify(call.args, Object.keys(call.args ?? {}).sort())}`;
      if (READS.has(call.name) && seen.has(key)) {
        outcomes.push({ id: call.id, name: call.name, result: 'same call as earlier in this message and nothing changed since: use that answer (it is above)', isError: false });
        continue;
      }
      if (READS.has(call.name)) seen.add(key);
      const edit = isEditTool(call.name);
      o.emit('tool', { id, name: call.name, edit });
      const run = await o.tools.call(call.name, call.args, o.signal);
      const out: ToolOutcome = { ...run, id: call.id };
      outcomes.push(out);
      const d = describeCall(call.name, call.args, out);
      const changed = edit && !out.isError && (d.rev !== null || d.changes.length > 0);
      if (changed) {
        edits++;
        seen.clear();
        flush();
      }
      const clips = [...new Set(d.changes.map((c) => c.clipId).filter((x): x is string => !!x))];
      actions.push({ tool: call.name, ok: !out.isError, summary: d.summary, ...(changed ? { edit: true, rev: d.rev } : {}), ...(clips.length ? { clips } : {}) });
      o.emit('tool_result', { id, name: call.name, ok: !out.isError, edit: changed, summary: d.summary, changes: d.changes, rev: d.rev, ms: run.ms });
    }
    messages.push({ role: 'tool', outcomes });
  }
}

// The editor's AI chat (chat/*): POST /api/projects/:id/chat streams one turn as server-sent events; GET reads the
// conversation kept for this user and project; DELETE clears it. The model runs on the server with the server's key
// (REEL_AI_API_KEY, never sent anywhere else) and edits through the MCP tools as the signed-in user, narrowed to this
// one project: never wider than the caller.
import type { FastifyReply, FastifyRequest } from 'fastify';
import path from 'node:path';
import { callerOf } from './auth.js';
import { idParams, obj } from './schemas.js';
import type { Def, Handler } from './routes.js';
import { requestVersion } from './versionRoutes.js';
import type { Studio } from '../services/studio.js';
import { HttpError } from '../types.js';
import { assertInScope, mcpActor, type Actor } from '../services/scope.js';
import { runAs } from '../services/principal.js';
import { runTurn, systemPrompt, type ProjectFacts } from '../chat/agent.js';
import { ChatHistory, historyMessages, type ChatAttachment, type ChatTurn } from '../chat/history.js';
import { addAsset } from '../services/assist.js';
import type { ChatProvider } from '../chat/provider.js';
import { chatLimits, providerFromEnv, type ChatLimits } from '../chat/setup.js';
import { openTools } from '../chat/tools.js';

export interface ChatOptions {
  /** the model (default: from REEL_AI_PROVIDER / REEL_AI_MODEL / REEL_AI_API_KEY); null = not set up */
  provider?: () => ChatProvider | null;
  limits?: Partial<ChatLimits>;
}

const NO_KEY =
  'The AI chat is not set up on this server: the owner adds an API key (REEL_AI_API_KEY, and optionally REEL_AI_PROVIDER / REEL_AI_MODEL) to the server environment and restarts it.';

/** The chat's actor: the signed-in user, narrowed to this one project, strict media, never admin. */
export function chatActor(user: Actor, project: string): Actor {
  return mcpActor({ owner: user.owner, projects: new Set([project]), key: `chat:${user.key ?? user.owner}` });
}

/** Pictures a message may carry, and the largest one (bytes, decoded). */
export const MAX_ATTACHMENTS = 4;
export const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
const ATTACH_TYPES: Record<string, string> = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' };

export interface Attachment {
  name: string;
  mime: string;
  /** base64 */
  data: string;
}

/** The pictures of a message, checked: at most MAX_ATTACHMENTS images (png, jpeg, webp, gif) of MAX_ATTACHMENT_BYTES. */
export function readAttachments(body: unknown): Attachment[] {
  const raw = (body as { attachments?: unknown } | null)?.attachments;
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new HttpError(400, 'attachments must be a list of {name, mime, data}');
  if (raw.length > MAX_ATTACHMENTS) throw new HttpError(400, `at most ${MAX_ATTACHMENTS} pictures per message`);
  return raw.map((a, i) => {
    const x = (a ?? {}) as { name?: unknown; mime?: unknown; data?: unknown };
    const mime = String(x.mime ?? '').toLowerCase();
    if (!ATTACH_TYPES[mime]) throw new HttpError(415, `attachment ${i + 1}: only pictures (png, jpeg, webp, gif) can be attached`);
    const m = /^data:[\w/+.-]+;base64,(.*)$/s.exec(String(x.data ?? ''));
    const data = (m ? m[1]! : String(x.data ?? '')).replace(/\s+/g, '');
    if (!data || !/^[A-Za-z0-9+/=]+$/.test(data)) throw new HttpError(400, `attachment ${i + 1}: data must be base64`);
    if (Math.floor((data.length * 3) / 4) > MAX_ATTACHMENT_BYTES) throw new HttpError(413, `attachment ${i + 1} is too large (at most ${MAX_ATTACHMENT_BYTES / 1024 ** 2} MB)`);
    const base = String(x.name ?? 'image').replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'image';
    return { name: `chat-${base}${ATTACH_TYPES[mime]}`, mime, data };
  });
}

/** Turns per user per hour (sliding window, in memory). */
class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(private readonly perHour: number) {}
  /** null = allowed (and counted); else seconds until the next turn is allowed */
  take(key: string, now = Date.now()): number | null {
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < 3_600_000);
    if (list.length >= this.perHour) {
      this.hits.set(key, list);
      return Math.ceil((list[0]! + 3_600_000 - now) / 1000);
    }
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (!v.some((t) => now - t < 3_600_000)) this.hits.delete(k);
    return null;
  }
}

export function registerChatRoutes(def: (d: Def, h: Handler) => unknown, studio: Studio, opts: ChatOptions = {}): void {
  const limits = { ...chatLimits(), ...(opts.limits ?? {}) };
  const getProvider = opts.provider ?? (() => providerFromEnv());
  const history = new ChatHistory(path.join(studio.cfg.stateDir, 'chat'));
  const rate = new RateLimiter(limits.turnsPerHour);
  /** one turn at a time per user and project */
  const busy = new Set<string>();
  const P = (req: FastifyRequest) => (req.params as { id: string }).id;

  /** the caller, with the project resolved and in its scope (else 404 like a missing project) */
  const reach = async (req: FastifyRequest) => {
    const user = callerOf(req);
    const id = P(req);
    await studio.projects.resolve(id);
    assertInScope(user, id);
    return { user, id };
  };

  const available = () => {
    try {
      return !!getProvider();
    } catch {
      return false;
    }
  };

  def(
    {
      method: 'GET',
      url: '/api/projects/:id/chat',
      summary: "The AI chat of the editor: whether it is set up, its limits and this user's conversation on this project",
      tags: ['chat'],
      operationId: 'getChat',
      params: idParams,
    },
    async (req) => {
      const { user, id } = await reach(req);
      return {
        available: available(),
        limits: { max_steps: limits.maxSteps, max_message: limits.maxMessage, turns_per_hour: limits.turnsPerHour, history_turns: limits.historyTurns },
        turns: await history.read(chatActor(user, id), id),
      };
    },
  );

  def(
    { method: 'DELETE', url: '/api/projects/:id/chat', summary: "Forget this user's AI chat conversation on this project (the edits stay)", tags: ['chat'], operationId: 'clearChat', params: idParams },
    async (req) => {
      const { user, id } = await reach(req);
      await history.clear(chatActor(user, id), id);
      return { ok: true };
    },
  );

  def(
    {
      method: 'POST',
      url: '/api/projects/:id/chat',
      summary: 'Ask the AI to edit this project in plain language (one turn, streamed as server-sent events)',
      description:
        'The server runs the model with the project tools (the MCP tools: read, effects, edit clips, captions, check, still, undo) as the signed-in user on this project only. ' +
        'Answer: text/event-stream with events `start`, `text` {delta}, `tool` {id, name, edit}, `tool_result` {id, name, ok, edit, summary, changes, rev}, ' +
        '`done` {reply, usage {input, output, total}, steps, stopped?} or `error` {error, code}. Edits appear in open editors like any other edit. ' +
        '503 no key on the server, 429 too many turns this hour, 409 a turn of this user is already running on the project.',
      tags: ['chat'],
      operationId: 'chat',
      params: idParams,
      body: obj(
        {
          message: { type: 'string', description: 'what to do, in any language' },
          selected: { type: 'array', items: { type: 'string' }, maxItems: 50, description: 'clip ids selected in the editor ("this clip")' },
          playhead: { type: 'number', description: 'the playhead in edit seconds ("here")' },
          version: { type: 'string', description: 'the version to work on (default: the X-Reel-Version of the request)' },
          attachments: {
            type: 'array',
            maxItems: MAX_ATTACHMENTS,
            description: `pictures for the AI (it sees them; they become project files it can place): [{name, mime: image/png | image/jpeg | image/webp | image/gif, data: base64}], at most ${MAX_ATTACHMENT_BYTES / 1024 ** 2} MB each`,
            items: obj({ name: { type: 'string' }, mime: { type: 'string' }, data: { type: 'string' } }, ['mime', 'data']),
          },
        },
        ['message'],
      ),
    },
    async (req, reply) => {
      const { user, id } = await reach(req);
      const attachments = readAttachments(req.body);
      const message = String((req.body as { message?: unknown }).message ?? '').trim() || (attachments.length ? '(see the attached pictures)' : '');
      if (!message) throw new HttpError(400, 'message is empty');
      if (message.length > limits.maxMessage) throw new HttpError(400, `message too long: at most ${limits.maxMessage} characters`);
      const provider = getProvider();
      if (!provider) throw new HttpError(503, NO_KEY, undefined, { code: 'no_key' });
      const actor = chatActor(user, id);
      const key = `${user.owner}\u0000${user.key ?? user.kind}\u0000${id}`;
      if (busy.has(key)) throw new HttpError(409, 'the AI is still working on your last message in this project: wait for it or stop it', undefined, { code: 'busy' });
      const wait = rate.take(`${user.owner}\u0000${user.key ?? user.kind}`);
      if (wait !== null) throw new HttpError(429, `too many AI chat messages this hour (${limits.turnsPerHour}): try again in ${Math.ceil(wait / 60)} min`, undefined, { code: 'rate_limit', retry_after: wait });
      const version = requestVersion(req);
      busy.add(key);
      try {
        await stream(req, reply, { studio, provider, actor, id, version, message, attachments, context: editorContext(req.body), limits, history });
      } finally {
        busy.delete(key);
      }
    },
  );
}

async function stream(
  req: FastifyRequest,
  reply: FastifyReply,
  o: { studio: Studio; provider: ChatProvider; actor: Actor; id: string; version?: string; message: string; attachments: Attachment[]; context: string; limits: ChatLimits; history: ChatHistory },
): Promise<void> {
  const { studio, actor, id } = o;
  const abort = new AbortController();
  const res = reply.raw;
  reply.hijack();
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  // the user closed the panel, pressed stop or lost the connection: the turn stops after the running tool call
  res.on('close', () => {
    if (!res.writableFinished) abort.abort();
  });
  const send = (event: string, data: unknown) => {
    if (res.writableEnded || res.destroyed) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(studio.paths.clientDeep(data))}\n\n`);
  };
  const ping = setInterval(() => !res.writableEnded && res.write(': ping\n\n'), 15_000);
  ping.unref();

  const turn: ChatTurn = { at: new Date().toISOString(), user: o.message, reply: '', actions: [] };
  let tools: Awaited<ReturnType<typeof openTools>> | null = null;
  try {
    const earlier = await o.history.read(actor, id);
    const facts = await runAs(actor, () => projectFacts(studio, id, o.version));
    // attached pictures become project files first (the model sees them and can place them)
    const saved: ChatAttachment[] = [];
    for (const a of o.attachments) {
      const added = await runAs(actor, () => addAsset(studio, id, { data: a.data, name: a.name }, { actor }));
      saved.push({ name: added.name, path: String(studio.paths.clientDeep(added.path)), url: added.url });
    }
    if (saved.length) turn.attachments = saved;
    tools = await openTools(studio, actor, {
      project: id,
      version: o.version,
      maxChars: o.limits.maxToolChars,
      provider: o.provider,
      userUrls: [...earlier.map((t) => t.user), o.message],
    });
    send('start', { steps: o.limits.maxSteps, ...(saved.length ? { attachments: saved } : {}) });
    const files = saved.length
      ? `\n\n[Attached by the user to THIS message (the pictures above, in order), now project files to use when they say "this image": ${saved.map((a, i) => `${i + 1}. ${a.path}`).join('; ')}]`
      : '';
    const r = await runTurn({
      provider: o.provider,
      tools,
      system: systemPrompt(facts),
      history: historyMessages(earlier, o.limits.historyTurns),
      message: `${o.message}${files}${o.context ? `\n\n${o.context}` : ''}`,
      ...(o.attachments.length ? { images: o.attachments.map((a) => ({ mimeType: a.mime, data: a.data })) } : {}),
      limits: o.limits,
      signal: abort.signal,
      emit: send,
      // Gemini: every step calls a tool and the answer is a tool too, so a model cannot end the turn with its plan
      answerTool: o.provider.name === 'gemini' || o.provider.name === 'vertex',
    });
    Object.assign(turn, { reply: r.reply, actions: r.actions, usage: r.usage, ...(r.stopped ? { stopped: r.stopped } : {}), ...(r.error ? { error: r.error } : {}) });
    if (r.stopped === 'error') send('error', { error: r.error, code: 'provider', usage: r.usage, steps: r.steps });
    else send('done', { reply: r.reply, usage: r.usage, steps: r.steps, ...(r.stopped ? { stopped: r.stopped } : {}) });
  } catch (err) {
    const e = err as HttpError;
    const msg = typeof e?.statusCode === 'number' && e.statusCode < 500 ? e.message : 'the chat failed on the server';
    if (!(typeof e?.statusCode === 'number' && e.statusCode < 500)) console.error('[reel] chat turn failed:', err);
    turn.stopped = 'error';
    turn.error = msg;
    send('error', { error: msg, code: 'server' });
  } finally {
    clearInterval(ping);
    await tools?.close();
    if (turn.reply || turn.actions.length || turn.error) await o.history.append(actor, id, turn, Math.max(1, o.limits.historyTurns)).catch(() => undefined);
    if (!res.writableEnded) res.end();
  }
}

/** What the editor shows around the message ("this clip", "here"), as a line the model reads after it. */
export function editorContext(body: unknown): string {
  const b = (body ?? {}) as { selected?: unknown; playhead?: unknown };
  const sel = Array.isArray(b.selected) ? b.selected.filter((x): x is string => typeof x === 'string' && /^[\w:.-]{1,80}$/.test(x)).slice(0, 50) : [];
  const parts: string[] = [];
  if (typeof b.playhead === 'number' && Number.isFinite(b.playhead) && b.playhead >= 0) parts.push(`playhead at ${b.playhead.toFixed(2)} s`);
  if (sel.length) parts.push(`selected on the timeline: ${sel.join(', ')} (get_clip reads one)`);
  return parts.length ? `[Editor: ${parts.join('; ')}]` : '';
}

async function projectFacts(studio: Studio, id: string, version?: string): Promise<ProjectFacts> {
  const ref = await studio.projects.resolve(id);
  const d = await studio.projects.detail(ref, version);
  const a = (d.analysis ?? {}) as { duration?: number; language?: string; probe?: { w?: number; h?: number } };
  const tl = d.timeline as { duration?: number } | null;
  return {
    name: d.name,
    duration: tl?.duration ?? a.duration ?? null,
    width: a.probe?.w ?? null,
    height: a.probe?.h ?? null,
    language: a.language ?? null,
    clips: d.plan?.effects?.length ?? 0,
    words: Array.isArray(d.words) ? d.words.length : 0,
    version: d.version ?? null,
  };
}

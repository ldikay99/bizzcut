// The editor's AI chat: the agent loop over the MCP tools with a scripted model (no network), its limits, its scope
// (the signed-in user on one project), the conversation kept per user and project, and the Gemini adapter's wire
// format with a mocked fetch.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/http/app.js';
import { Studio } from '../src/services/studio.js';
import { cleanEnv } from '../src/config.js';
import { parseQuotas, parseTenants } from '../src/services/tenants.js';
import type { ChatProvider, StepRequest, StepResult } from '../src/chat/provider.js';
import { chatSetup, providerFromEnv } from '../src/chat/setup.js';
import { geminiContents, geminiProvider, geminiSchema } from '../src/chat/gemini.js';
import { CHAT_TOOLS } from '../src/chat/tools.js';
import type { ChatOptions } from '../src/http/chatRoutes.js';
import { CATALOG, TIMELINE, WORDS } from './ai-helpers.js';
import { makeFixture, type Fixture } from './helpers.js';

const TA = 'acme-token-0123456789abcdef';
/** what the agent adds to the message it sends to the model (never to the kept conversation) */
const REMIND = '\n\n[Reply in the language of this message.]';
const REMOTE = '203.0.113.9';

type Script = (req: StepRequest, n: number) => StepResult | Promise<StepResult>;
const said = (text: string, usage = 10): StepResult => ({ text, calls: [], usage: { input: usage, output: 2, total: usage + 2 }, finish: 'stop' });
const calls = (...c: [string, Record<string, unknown>][]): StepResult => ({
  text: '',
  calls: c.map(([name, args], i) => ({ id: `local-${i}`, name, args })),
  usage: { input: 100, output: 5, total: 105 },
  finish: 'stop',
});

/** A model that follows a script and records what it was sent. */
function scripted(script: Script): ChatProvider & { seen: StepRequest[] } {
  const seen: StepRequest[] = [];
  return {
    name: 'mock',
    model: 'mock-1',
    seen,
    async step(req) {
      seen.push({ ...req, messages: [...req.messages] });
      const r = await script(req, seen.length);
      if (r.text) req.onText?.(r.text);
      return r;
    },
  };
}

interface Sse {
  event: string;
  data: Record<string, unknown>;
}
const parseSse = (body: string): Sse[] =>
  body
    .split('\n\n')
    .filter((b) => b.startsWith('event:'))
    .map((b) => {
      const [e, d] = b.split('\n');
      return { event: e!.slice(7), data: JSON.parse(d!.slice(6)) as Record<string, unknown> };
    });

describe('AI chat (server)', () => {
  let fx: Fixture;
  let studio: Studio;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let id: string;
  let acme: string;
  let provider: (ChatProvider & { seen: StepRequest[] }) | null = null;
  const opts: ChatOptions = { provider: () => provider, limits: { maxSteps: 3, turnsPerHour: 1000, historyTurns: 2 } };

  beforeAll(async () => {
    fx = await makeFixture({ plan: { effects: [] } });
    await fs.writeFile(path.join(fx.dir, 'cut.timeline.json'), JSON.stringify(TIMELINE));
    await fs.writeFile(path.join(fx.dir, 'words_out.json'), JSON.stringify(WORDS));
    const tenantRoot = path.join(fx.root, 'tenants');
    const aDir = path.join(tenantRoot, 'acme', 'uploads', 'acme-talk.studio');
    await fs.mkdir(aDir, { recursive: true });
    await fs.writeFile(path.join(tenantRoot, 'acme', 'uploads', 'acme-talk.mp4'), 'x');
    for (const f of ['cut.timeline.json', 'edl.json', 'words_out.json', 'analysis.json', 'plan.json', 'cut.mp4']) await fs.copyFile(path.join(fx.dir, f), path.join(aDir, f));
    studio = new Studio({ ...fx.cfg, tenantRoot, tenants: parseTenants(`acme=${TA}`, parseQuotas('')) });
    studio.catalog.use(CATALOG);
    const refs = await studio.projects.scan();
    id = refs.find((r) => r.stem === 'clip')!.id;
    acme = refs.find((r) => r.stem === 'acme-talk')!.id;
    const built = await buildApp(studio, { chat: opts });
    app = built.app;
    close = built.close;
  });
  afterAll(async () => {
    await close();
    await studio.close();
    await fx.cleanup();
  });

  const post = (message: string, project = id, headers: Record<string, string> = {}, remoteAddress?: string) =>
    app.inject({ method: 'POST', url: `/api/projects/${encodeURIComponent(project)}/chat`, payload: { message }, headers, ...(remoteAddress ? { remoteAddress } : {}) });

  it('without a key the chat says it is not set up (GET available false, POST 503)', async () => {
    provider = null;
    const g = await app.inject({ url: `/api/projects/${id}/chat` });
    expect(g.statusCode).toBe(200);
    expect(g.json().available).toBe(false);
    const r = await post('hola');
    expect(r.statusCode).toBe(503);
    expect(r.json()).toMatchObject({ code: 'no_key' });
    expect(r.json().error).toContain('REEL_AI_API_KEY');
  });

  it('runs the tool loop: the model adds a title through the MCP tools, the answer streams, the edit is one undo step', async () => {
    provider = scripted((req, n) => {
      if (n === 1) return calls(['add_clip', { fx: 'text', start: 0, end: 2, params: { text: 'Hola' } }]);
      return said('Listo: título "Hola" de 0.0 a 2.0 s.');
    });
    const before = (await app.inject({ url: `/api/projects/${id}` })).json().history;
    const r = await post('agrega un título que diga Hola al inicio');
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toContain('text/event-stream');
    const ev = parseSse(r.body);
    expect(ev.map((e) => e.event)).toEqual(['start', 'tool', 'tool_result', 'text', 'done']);
    const res = ev.find((e) => e.event === 'tool_result')!.data;
    expect(res).toMatchObject({ name: 'add_clip', ok: true, edit: true });
    expect(typeof res.rev).toBe('number');
    expect(String(res.summary)).toContain('text');
    const done = ev.at(-1)!.data as { reply: string; usage: { total: number }; steps: number };
    expect(done.reply).toContain('Hola');
    expect(done.usage.total).toBe(105 + 12);
    expect(done.steps).toBe(1);
    const plan = (await app.inject({ url: `/api/projects/${id}/plan` })).json();
    expect(plan.effects).toEqual([expect.objectContaining({ fx: 'text', start: 0, end: 2, text: 'Hola' })]);
    const after = (await app.inject({ url: `/api/projects/${id}` })).json().history;
    expect(after.canUndo).toBe(true);
    expect(after).not.toEqual(before);

    // the model got the curated tools without the arguments the server fills, and the project facts
    const first = provider.seen[0]!;
    expect(first.tools.map((t) => t.name).sort()).toEqual([...CHAT_TOOLS].sort());
    for (const t of first.tools) {
      const props = (t.parameters as { properties?: Record<string, unknown> }).properties ?? {};
      expect(Object.keys(props), t.name).not.toContain('id');
      expect(Object.keys(props), t.name).not.toContain('version');
      expect(Object.keys(props), t.name).not.toContain('base_rev');
    }
    expect(first.system).toContain('12.0 s');
    expect(first.system).not.toContain(fx.root);
    // the tool answer went back to the model
    const second = provider.seen[1]!;
    const tool = second.messages.at(-1)!;
    expect(tool.role).toBe('tool');
  });

  it('keeps the conversation per user and project (owner-only file), sends the last turns back, and forgets on DELETE', async () => {
    const g = (await app.inject({ url: `/api/projects/${id}/chat` })).json();
    expect(g.available).toBe(true);
    expect(g.turns).toHaveLength(1);
    expect(g.turns[0]).toMatchObject({ user: 'agrega un título que diga Hola al inicio', actions: [expect.objectContaining({ tool: 'add_clip', ok: true, edit: true })] });
    const dir = path.join(fx.cfg.stateDir, 'chat');
    const users = await fs.readdir(dir);
    expect(users).toHaveLength(1);
    const files = await fs.readdir(path.join(dir, users[0]!));
    expect(files).toHaveLength(1);
    expect(files[0]).not.toContain(id);
    if (process.platform !== 'win32') {
      expect((await fs.stat(path.join(dir, users[0]!))).mode & 0o777).toBe(0o700);
      expect((await fs.stat(path.join(dir, users[0]!, files[0]!))).mode & 0o777).toBe(0o600);
    }

    provider = scripted(() => said('Sí.'));
    await post('¿quedó bien?');
    await post('gracias');
    await post('otra');
    // historyTurns 2: the model reads the last two turns, the file keeps two
    const msgs = provider.seen.at(-1)!.messages;
    expect(msgs.filter((m) => m.role === 'user').map((m) => (m as { text: string }).text)).toEqual(['¿quedó bien?', 'gracias', `otra${REMIND}`]);
    expect((await app.inject({ url: `/api/projects/${id}/chat` })).json().turns).toHaveLength(2);
    expect((await app.inject({ method: 'DELETE', url: `/api/projects/${id}/chat` })).json()).toEqual({ ok: true });
    expect((await app.inject({ url: `/api/projects/${id}/chat` })).json().turns).toEqual([]);
  });

  it('stays on this project: an id the model names is replaced, tools outside the chat set are refused, another tenant is not found', async () => {
    provider = scripted((req, n) => {
      if (n === 1) return calls(['get_project', { id: acme }], ['delete_project', { id }], ['list_projects', {}]);
      return said('ok');
    });
    const ev = parseSse((await post('lee el proyecto')).body);
    const results = ev.filter((e) => e.event === 'tool_result').map((e) => e.data);
    expect(results.map((r) => [r.name, r.ok])).toEqual([
      ['get_project', true],
      ['delete_project', false],
      ['list_projects', false],
    ]);
    const answer = provider.seen[1]!.messages.at(-1) as { outcomes: { result: unknown }[] };
    expect((answer.outcomes[0]!.result as { id: string }).id).toBe(id);
    expect(String(answer.outcomes[1]!.result)).toContain('unknown tool');
    expect((await app.inject({ url: `/api/projects/${id}` })).statusCode).toBe(200);

    // a tenant reaches its own project's chat, never the owner's
    provider = scripted(() => said('hola'));
    const auth = { authorization: `Bearer ${TA}` };
    expect((await post('hola', id, auth, REMOTE)).statusCode).toBe(404);
    expect((await app.inject({ url: `/api/projects/${id}/chat`, headers: auth, remoteAddress: REMOTE })).statusCode).toBe(404);
    const own = await post('hola', acme, auth, REMOTE);
    expect(own.statusCode).toBe(200);
    expect(parseSse(own.body).at(-1)!.event).toBe('done');
    // and its conversation is its own (the server's owner does not reach a tenant's project either)
    expect((await app.inject({ url: `/api/projects/${acme}/chat`, headers: auth, remoteAddress: REMOTE })).json().turns).toHaveLength(1);
    expect((await app.inject({ url: `/api/projects/${acme}/chat` })).statusCode).toBe(404);
  });

  it('stops at the tool-step limit and after the token budget, always with an answer', async () => {
    // the last step (tools off) writes the answer
    provider = scripted((req, n) => (req.toolChoice === 'none' ? said('Leí la línea de tiempo; falta el resto.') : calls(['find_phrase', { text: `frase ${n}` }])));
    let ev = parseSse((await post('lee todo')).body);
    expect(ev.at(-1)).toMatchObject({ event: 'done', data: { stopped: 'max_steps', steps: 3, reply: 'Leí la línea de tiempo; falta el resto.' } });
    expect(ev.filter((e) => e.event === 'tool_result')).toHaveLength(3);
    expect(provider.seen.at(-1)!.toolChoice).toBe('none');

    // a model that writes nothing even then: the server answers with what was done and why it stopped
    provider = scripted((req, n) => calls(['find_phrase', { text: `frase ${n}` }]));
    ev = parseSse((await post('lee todo')).body);
    expect(ev.at(-1)).toMatchObject({ event: 'done', data: { stopped: 'max_steps' } });
    expect(String(ev.at(-1)!.data.reply)).toMatch(/Nothing was changed\.\nI stopped at the step limit/);

    provider = scripted(() => ({ ...calls(['get_timeline', {}]), usage: { input: 400_000, output: 1, total: 400_001 } }));
    ev = parseSse((await post('lee todo')).body);
    expect(ev.at(-1)).toMatchObject({ event: 'done', data: { stopped: 'max_tokens', steps: 0 } });
  });

  it('a provider error ends the turn with a readable error event; edits made before it are kept', async () => {
    provider = scripted((req, n) => {
      if (n === 1) return calls(['add_clip', { fx: 'text', start: 3, end: 4, params: { text: 'Dos' } }]);
      throw new Error('socket hang up');
    });
    const ev = parseSse((await post('agrega otro')).body);
    expect(ev.at(-1)!.event).toBe('error');
    expect(String(ev.at(-1)!.data.error)).toContain('socket hang up');
    const plan = (await app.inject({ url: `/api/projects/${id}/plan` })).json();
    expect(plan.effects.some((c: { text?: string }) => c.text === 'Dos')).toBe(true);
    const t = (await app.inject({ url: `/api/projects/${id}/chat` })).json().turns.at(-1);
    expect(t).toMatchObject({ stopped: 'error', actions: [expect.objectContaining({ tool: 'add_clip', edit: true })] });
  });

  it('records the tool calls in the idea vault as via "chat", never the project id', async () => {
    const entries = await studio.scenes.vault.read();
    const add = entries.find((e) => e.type === 'call' && e.tool === 'add_clip' && e.ok);
    expect(add).toMatchObject({ via: 'chat', kind: 'mcp', edit: true });
    expect(JSON.stringify(entries)).not.toContain(id);
  });

  it('passes the editor context (selection, playhead) to the model, not into the kept conversation', async () => {
    provider = scripted(() => said('ok'));
    await app.inject({ method: 'POST', url: `/api/projects/${id}/chat`, payload: { message: 'hazlo más grande', selected: ['c1', 'bad id!'], playhead: 4.5 } });
    const last = provider.seen.at(-1)!.messages.at(-1) as { text: string };
    expect(last.text).toBe(`hazlo más grande\n\n[Editor: playhead at 4.50 s; selected on the timeline: c1 (get_clip reads one)]${REMIND}`);
    expect((await app.inject({ url: `/api/projects/${id}/chat` })).json().turns.at(-1).user).toBe('hazlo más grande');
  });

  it('refuses an empty or too long message', async () => {
    provider = scripted(() => said('x'));
    expect((await post('   ')).statusCode).toBe(400);
    expect((await post('a'.repeat(4001))).statusCode).toBe(400);
  });

  it('looks before it edits: an edit that adds clips before analyze_video is refused; the analysis lists shots and cuts; transitions snap to a cut', async () => {
    const answers: unknown[] = [];
    provider = scripted((req, n) => {
      const last = req.messages.at(-1);
      if (last?.role === 'tool') answers.push(last.outcomes[0]!.result);
      if (n === 1) return calls(['edit_clips', { ops: [{ op: 'add', fx: 'text', start: 0.5, end: 2, params: { text: 'Uno' } }] }]);
      if (n === 2) return calls(['analyze_video', {}]);
      if (n === 3) return calls(['edit_clips', { ops: [{ op: 'add', fx: 'zoom-in', start: 6.6, end: 7, params: {} }] }]);
      return said('Transición en el corte de 6,8 s.');
    });
    const r = await app.inject({ method: 'POST', url: `/api/projects/${id}/chat`, payload: { message: 'pon una transición' } });
    const ev = parseSse(r.body);
    expect(String(answers[0])).toContain('call analyze_video first');
    const a = answers[1] as { cuts: number[]; shots: { start: number; end: number; camera_window: unknown }[]; sentences: unknown[] };
    expect(a.cuts).toEqual([3.2, 6.8, 9.5]);
    expect(a.shots).toHaveLength(4);
    expect(a.sentences.length).toBeGreaterThan(0);
    const done = ev.filter((e) => e.event === 'tool_result').at(-1)!.data as { ok: boolean; fixed?: string[] };
    expect(done.ok).toBe(true);
    const plan = (await app.inject({ url: `/api/projects/${id}/plan` })).json() as { effects: { fx: string; at?: number; start: number }[] };
    expect(plan.effects.find((c) => c.fx === 'zoom-in')).toMatchObject({ at: 6.8 });
  });

  it('reads several effects in one call; the reads analyze_video covers are not offered but still answered', async () => {
    const answers: unknown[] = [];
    provider = scripted((req, n) => {
      const last = req.messages.at(-1);
      if (last?.role === 'tool') answers.push(last.outcomes[0]!.result);
      if (n === 1) return calls(['describe_effect', { names: ['text', 'zoom-in'] }]);
      if (n === 2) return calls(['get_transcript', {}]);
      return said('ok');
    });
    await app.inject({ method: 'POST', url: `/api/projects/${id}/chat`, payload: { message: 'qué efectos hay' } });
    expect(Object.keys(answers[0] as object)).toEqual(['text', 'zoom-in']);
    expect(JSON.stringify(answers[1])).toContain('sentences');
    const names = provider.seen[0]!.tools.map((t) => t.name);
    expect(names).not.toContain('get_transcript');
    expect(names).toContain('analyze_video');
  });

  it('attached pictures become project files, the model sees them, the kept turn lists them', async () => {
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    provider = scripted(() => said('Veo la imagen.'));
    const r = await app.inject({ method: 'POST', url: `/api/projects/${id}/chat`, payload: { message: 'usa este logo', attachments: [{ name: 'Logo.png', mime: 'image/png', data: png }] } });
    expect(r.statusCode).toBe(200);
    const first = provider.seen.at(-1)!.messages.at(-1) as { text: string; images?: { mimeType: string; data: string }[] };
    expect(first.images).toEqual([{ mimeType: 'image/png', data: png }]);
    expect(first.text).toContain('[Attached by the user to THIS message (the pictures above, in order), now project files to use when they say "this image": 1. ');
    expect(first.text).toContain('chat-Logo.png');
    expect(first.text).not.toContain(fx.root);
    const turn = (await app.inject({ url: `/api/projects/${id}/chat` })).json().turns.at(-1);
    expect(turn.attachments[0]).toMatchObject({ name: 'chat-Logo.png', url: expect.stringContaining('/assets/chat-Logo.png') });
    const assets = (await app.inject({ url: `/api/projects/${id}/assets` })).json() as { assets?: { name: string }[] } | { name: string }[];
    expect(JSON.stringify(assets)).toContain('chat-Logo.png');
    const bad = await app.inject({ method: 'POST', url: `/api/projects/${id}/chat`, payload: { message: 'x', attachments: [{ mime: 'text/html', data: 'AAAA' }] } });
    expect(bad.statusCode).toBe(415);
  });
});

describe('AI chat limits per user', () => {
  it('rate-limits turns per user per hour (429 with retry_after)', async () => {
    const fx = await makeFixture({ plan: { effects: [] } });
    const studio = new Studio(fx.cfg);
    studio.catalog.use(CATALOG);
    const id = (await studio.projects.scan())[0]!.id;
    const provider = scripted(() => said('ok'));
    const { app, close } = await buildApp(studio, { chat: { provider: () => provider, limits: { turnsPerHour: 1 } } });
    try {
      const one = await app.inject({ method: 'POST', url: `/api/projects/${id}/chat`, payload: { message: 'a' } });
      expect(one.statusCode).toBe(200);
      const two = await app.inject({ method: 'POST', url: `/api/projects/${id}/chat`, payload: { message: 'b' } });
      expect(two.statusCode).toBe(429);
      expect(two.json()).toMatchObject({ code: 'rate_limit' });
      expect(two.json().retry_after).toBeGreaterThan(0);
    } finally {
      await close();
      await studio.close();
      await fx.cleanup();
    }
  });

  it('one turn at a time per user and project (409 while one runs)', async () => {
    const fx = await makeFixture({ plan: { effects: [] } });
    const studio = new Studio(fx.cfg);
    studio.catalog.use(CATALOG);
    const id = (await studio.projects.scan())[0]!.id;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const provider = scripted(async () => {
      await gate;
      return said('ok');
    });
    const { app, close } = await buildApp(studio, { chat: { provider: () => provider } });
    try {
      const first = app.inject({ method: 'POST', url: `/api/projects/${id}/chat`, payload: { message: 'a' } });
      while (!provider.seen.length) await new Promise((r) => setTimeout(r, 10));
      const second = await app.inject({ method: 'POST', url: `/api/projects/${id}/chat`, payload: { message: 'b' } });
      expect(second.statusCode).toBe(409);
      release();
      expect((await first).statusCode).toBe(200);
    } finally {
      await close();
      await studio.close();
      await fx.cleanup();
    }
  });
});

describe('AI chat setup and the Gemini adapter (mocked fetch)', () => {
  it('reads provider, model and key from the environment; the engine never inherits them', () => {
    expect(chatSetup({})).toBeNull();
    expect(providerFromEnv({})).toBeNull();
    expect(chatSetup({ REEL_AI_API_KEY: 'k' })).toEqual({ provider: 'gemini', model: 'gemini-4-argon', key: 'k' });
    expect(providerFromEnv({ REEL_AI_API_KEY: 'k', REEL_AI_PROVIDER: 'vertex', REEL_AI_MODEL: 'm' })).toMatchObject({ name: 'vertex', model: 'm' });
    expect(() => providerFromEnv({ REEL_AI_API_KEY: 'k', REEL_AI_PROVIDER: 'openai' })).toThrow(/not available yet/);
    const env = cleanEnv({ PATH: '/bin', REEL_AI_API_KEY: 'AQ.secret', REEL_AI_PROVIDER: 'gemini', REEL_AI_MODEL: 'x', REEL_ROOT: '/r' });
    expect(env).toEqual({ PATH: '/bin', REEL_ROOT: '/r' });
  });

  it('the default model thinks low unless REEL_AI_THINKING says otherwise; another model keeps its own default', async () => {
    const bodies: { generationConfig: { thinkingConfig?: { thinkingLevel: string } } }[] = [];
    const fake = (async (_url: string, init: { body: string }) => {
      bodies.push(JSON.parse(init.body));
      return new Response('data: {"candidates":[{"content":{"parts":[{"text":"ok"}]},"finishReason":"STOP"}]}\n\n', { status: 200 });
    }) as unknown as typeof fetch;
    const req = { system: 's', messages: [{ role: 'user' as const, text: 'hola' }], tools: [], maxOutputTokens: 10, signal: new AbortController().signal };
    await providerFromEnv({ REEL_AI_API_KEY: 'k' }, fake)!.step(req);
    await providerFromEnv({ REEL_AI_API_KEY: 'k', REEL_AI_THINKING: 'high' }, fake)!.step(req);
    await providerFromEnv({ REEL_AI_API_KEY: 'k', REEL_AI_MODEL: 'gemini-3.8-flash' }, fake)!.step(req);
    expect(bodies.map((b) => b.generationConfig.thinkingConfig?.thinkingLevel)).toEqual(['low', 'high', undefined]);
  });

  const sse = (chunks: unknown[], split = 7) => {
    const text = chunks.map((c) => `data: ${JSON.stringify(c)}\r\n\r\n`).join('');
    const enc = new TextEncoder().encode(text);
    // delivered in small pieces: events cut in the middle must still parse
    return new ReadableStream<Uint8Array>({
      start(ctl) {
        for (let i = 0; i < enc.length; i += split) ctl.enqueue(enc.slice(i, i + split));
        ctl.close();
      },
    });
  };

  it('streams text, returns tool calls with their signatures, sums usage, and sends the key only as a header', async () => {
    const sent: { url: string; init: RequestInit }[] = [];
    const fetchMock = (async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return new Response(
        sse([
          { candidates: [{ content: { role: 'model', parts: [{ text: 'Voy ' }] } }] },
          { candidates: [{ content: { role: 'model', parts: [{ text: 'a editar.' }, { functionCall: { name: 'add_clip', args: { fx: 'text', start: 0 } }, thoughtSignature: 'SIG' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 7, thoughtsTokenCount: 3, totalTokenCount: 60 } },
        ]),
        { status: 200, headers: { 'content-type': 'text/event-stream' } },
      );
    }) as unknown as typeof fetch;
    const p = geminiProvider({ key: 'AQ.test-key-0123456789', model: 'gemini-x', fetch: fetchMock });
    const deltas: string[] = [];
    const r = await p.step({ system: 'sys', messages: [{ role: 'user', text: 'hola' }], tools: [{ name: 'add_clip', description: 'd', parameters: { type: 'object', properties: { fx: { type: 'string' } } } }], maxOutputTokens: 100, signal: new AbortController().signal, onText: (d) => deltas.push(d) });
    expect(deltas.join('')).toBe('Voy a editar.');
    expect(r.calls).toEqual([{ id: 'local-1', name: 'add_clip', args: { fx: 'text', start: 0 } }]);
    expect(r.usage).toEqual({ input: 50, output: 10, total: 60 });
    expect(r.finish).toBe('stop');
    expect(sent[0]!.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-x:streamGenerateContent?alt=sse');
    expect(sent[0]!.url).not.toContain('AQ.');
    expect((sent[0]!.init.headers as Record<string, string>)['x-goog-api-key']).toBe('AQ.test-key-0123456789');
    const body = JSON.parse(String(sent[0]!.init.body));
    expect(body.systemInstruction.parts[0].text).toBe('sys');
    expect(body.tools[0].functionDeclarations[0]).toEqual({ name: 'add_clip', description: 'd', parametersJsonSchema: { type: 'object', properties: { fx: { type: 'string' } } } });
    expect(body.generationConfig.maxOutputTokens).toBe(100);
    // the same turn goes on: the model's parts go back exactly (signature included), then the tool answers
    const contents = geminiContents([
      { role: 'user', text: 'hola' },
      { role: 'assistant', text: r.text, calls: r.calls, native: r.native },
      { role: 'tool', outcomes: [{ id: 'local-1', name: 'add_clip', result: { rev: 3 }, isError: false, images: [{ mimeType: 'image/png', data: 'AAAA' }] }] },
    ]);
    expect(contents[1]!.parts.some((x) => x.thoughtSignature === 'SIG')).toBe(true);
    expect(contents[2]).toEqual({ role: 'user', parts: [{ functionResponse: { name: 'add_clip', response: { result: { rev: 3 } } } }, { inlineData: { mimeType: 'image/png', data: 'AAAA' } }] });
  });

  it('turns provider refusals into readable errors without the key', async () => {
    const key = 'AQ.very-secret-key-0123456789';
    const answer = (status: number) => (async () => new Response(JSON.stringify({ error: { message: `API key ${key} not valid` } }), { status })) as unknown as typeof fetch;
    const step = (status: number) =>
      geminiProvider({ key, model: 'm', fetch: answer(status) })
        .step({ system: '', messages: [{ role: 'user', text: 'x' }], tools: [], maxOutputTokens: 10, signal: new AbortController().signal })
        .then(() => null, (e: Error & { code: string }) => e);
    const e403 = await step(403);
    expect(e403!.code).toBe('auth');
    expect(e403!.message).not.toContain(key);
    expect(e403!.message).toContain('REEL_AI_API_KEY');
    expect((await step(429))!.code).toBe('quota');
    expect((await step(503))!.code).toBe('unavailable');
    expect((await step(400))!.message).not.toContain(key);
  });

  it('gives Gemini a JSON Schema subset it accepts', () => {
    expect(
      geminiSchema({
        $schema: 'http://json-schema.org/draft-07/schema#',
        type: 'object',
        properties: {
          a: { type: ['string', 'null'] },
          b: { type: 'object', propertyNames: { type: 'string' }, additionalProperties: { anyOf: [{ type: 'string' }, { type: 'number' }] } },
          c: { type: 'number', exclusiveMinimum: 0, minimum: 1 },
          d: { const: 'x' },
          e: { type: 'array', items: { oneOf: [{ type: 'string' }] }, maxItems: 3 },
        },
        required: ['a', 'zz'],
        additionalProperties: false,
      }),
    ).toEqual({
      type: 'object',
      properties: {
        a: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        b: { type: 'object', additionalProperties: { anyOf: [{ type: 'string' }, { type: 'number' }] } },
        c: { type: 'number', minimum: 1 },
        d: { enum: ['x'] },
        e: { type: 'array', items: { anyOf: [{ type: 'string' }] }, maxItems: 3 },
      },
      required: ['a'],
    });
  });
});

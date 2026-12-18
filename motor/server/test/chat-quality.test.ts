// The editor's AI chat doing the job well with a cheap model: calls a model commonly gets wrong are fixed before they
// run, captions make room for a new text in the same batch, long answers are made compact, and the turn always ends
// with an honest answer (a limit, a silent model, a reply that claims a change nothing saved).
import { describe, expect, it } from 'vitest';
import { factualReply, NO_EDIT_CHECK, NUDGE, runTurn, systemPrompt } from '../src/chat/agent.js';
import { makeRoomForCaptions, subtract, type RoomClip } from '../src/chat/captionRoom.js';
import type { ChatProvider, StepRequest, StepResult } from '../src/chat/provider.js';
import { chatLimits } from '../src/chat/setup.js';
import { compactResult, normaliseArgs, twoLines, type ToolRun, type ToolSession } from '../src/chat/tools.js';

const said = (text: string): StepResult => ({ text, calls: [], usage: { input: 10, output: 2, total: 12 }, finish: 'stop' });
const asks = (...c: [string, Record<string, unknown>][]): StepResult => ({ text: '', calls: c.map(([name, args], i) => ({ id: `local-${i}`, name, args })), usage: { input: 10, output: 2, total: 12 }, finish: 'stop' });

function model(script: (req: StepRequest, n: number) => StepResult): ChatProvider & { seen: StepRequest[] } {
  const seen: StepRequest[] = [];
  return {
    name: 'mock',
    model: 'mock',
    seen,
    async step(req) {
      seen.push({ ...req, messages: [...req.messages] });
      const r = script(req, seen.length);
      if (r.text) req.onText?.(r.text);
      return r;
    },
  };
}

/** Tools that answer from a table; edit_clips "saves" a revision. */
function fakeTools(): ToolSession & { ran: string[] } {
  const ran: string[] = [];
  return {
    ran,
    tools: [],
    async call(name, args): Promise<ToolRun> {
      ran.push(name);
      const result = name === 'edit_clips' ? { ok: true, rev: 7, results: [{ op: 0, action: 'added text', fx: 'text', start: 0, end: 2, clipId: 'c_1' }] } : { name, args };
      return { id: '', name, result, text: JSON.stringify(result), isError: false, ms: 1 };
    },
    async close() {},
  };
}

const turn = (provider: ChatProvider, tools: ToolSession, message = 'pon un título') => {
  const events: { event: string; data: unknown }[] = [];
  return runTurn({ provider, tools, system: 'sys', history: [], message, limits: { ...chatLimits({}), maxSteps: 4 }, signal: new AbortController().signal, emit: (event, data) => events.push({ event, data }) }).then((r) => ({ ...r, events }));
};

describe('chat: calls fixed before they run', () => {
  it('op aliases, clip ids under id, params next to op, stray whitespace', () => {
    const out = normaliseArgs('edit_clips', {
      ops: [
        { op: 'delete', id: 'c_1' },
        { op: 'add_clip', type: 'text', start: 0, end: 2, text: 'Hola', pos: 'top' },
        { op: 'modify', clip_id: 'c_2', params: { accent: '#FFD700\n' } },
        { clipId: 'c_3', start: 4 },
      ],
    });
    expect(out.ops).toEqual([
      { op: 'remove', clipId: 'c_1' },
      { op: 'add', fx: 'text', start: 0, end: 2, params: { text: 'Hola', pos: 'top' } },
      { op: 'update', clipId: 'c_2', params: { accent: '#FFD700' } },
      { op: 'update', clipId: 'c_3', start: 4 },
    ]);
  });

  it('a long one-line title becomes two lines; the transcript comes without every word unless asked', () => {
    expect(twoLines('Grok cambió las reglas')).toBe('Grok cambió|las reglas');
    expect(twoLines('Corto')).toBe('Corto');
    expect(twoLines('ya|partido en dos líneas')).toBe('ya|partido en dos líneas');
    const add = normaliseArgs('edit_clips', { ops: [{ op: 'add', fx: 'text', start: 0, params: { text: 'Inteligencia artificial hoy' } }] });
    expect((add.ops as { params: { text: string } }[])[0]!.params.text).toBe('Inteligencia|artificial hoy');
    const short = normaliseArgs('edit_clips', { ops: [{ op: 'add', fx: 'text', start: 4.5, end: 5.1, params: { text: 'Grok' } }] });
    expect((short.ops as { end: number }[])[0]!.end).toBe(5.7);
    expect(normaliseArgs('get_transcript', {})).toEqual({ words: false });
    expect(normaliseArgs('get_transcript', { words: true })).toEqual({ words: true });
  });
});

describe('chat: captions make room for a new text in the same batch', () => {
  const lane = (fx: string, track?: unknown) => (typeof track === 'string' && track !== 'new' ? track : ({ text: 'text', emoji: 'overlay', captions: 'captions', 'zoom-point': 'camera' } as Record<string, string>)[fx] ?? null);
  const plan = (effects: RoomClip[]) => ({ effects });
  const cap = (id: string, start: number, end: number): RoomClip => ({ id, fx: 'captions', track: 'captions', start, end, accent: '#FFD23F', max: 3 });

  it('trims, splits (a copy with the same params up to the old end) and removes', () => {
    const p = plan([cap('a', 0, 4), cap('b', 10, 20), cap('c', 30, 31)]);
    const ops = makeRoomForCaptions(p, [
      { op: 'add', fx: 'text', start: 0, end: 3, params: { text: 'Hola' } },
      { op: 'add', fx: 'emoji', start: 14, end: 16 },
      { op: 'add', fx: 'text', start: 29.5, end: 32 },
      { op: 'add', fx: 'zoom-point', start: 0, end: 40 },
    ], lane, () => 3);
    expect(ops.slice(4)).toEqual([
      { op: 'update', clipId: 'a', start: 3, end: 4 },
      { op: 'update', clipId: 'b', start: 10, end: 14 },
      { op: 'add', fx: 'captions', start: 16, end: 20, track: 'captions', params: { accent: '#FFD23F', max: 3 } },
      { op: 'remove', clipId: 'c' },
    ]);
  });

  it('leaves captions alone when the batch adds no text or graphic, or names them itself', () => {
    const p = plan([cap('a', 0, 4)]);
    expect(makeRoomForCaptions(p, [{ op: 'add', fx: 'zoom-point', start: 0, end: 3 }], lane, () => 3)).toHaveLength(1);
    expect(makeRoomForCaptions(p, [{ op: 'add', fx: 'text', start: 0, end: 3 }, { op: 'update', clipId: 'a', end: 4 }], lane, () => 3)).toHaveLength(2);
    expect(makeRoomForCaptions(p, [{ op: 'add', fx: 'text', start: 0, end: 3, track: 'new' }], lane, () => 3)).toHaveLength(1);
  });

  it('captions the batch adds skip the graphics already there; short leftovers are dropped', () => {
    const p = plan([{ id: 't', fx: 'text', track: 'text', start: 5, end: 7 }]);
    const ops = makeRoomForCaptions(p, [{ op: 'add', fx: 'captions', start: 0, end: 12 }], lane, () => 3);
    expect(ops.map((o) => [o.start, o.end])).toEqual([[0, 5], [7, 12]]);
    expect(subtract([0, 4], [[0.3, 3.8]])).toEqual([]);
  });
});

describe('chat: compact answers', () => {
  it('describe_effect keeps purpose, placement, params in short form and preset ids', () => {
    const r = compactResult('describe_effect', {
      name: 'text', label: 'Animated Text', desc: 'dup', purpose: 'titles', position: { how: 'pos' }, intents: ['a'], swap_to: ['b'],
      params: [{ key: 'size', type: 'float', default: 0.09, min: 0.03, max: 0.5, label: 'Size', help: 'Size: x frame width; 0.03 to 0.5', unit: 'x frame width', px_at_1080: 97, step: 0.01, role: 'style' }],
      presets: [{ id: 'looks-pop', params: { a: 1 } }], generic_params: [{ key: 'opacity' }],
    }) as Record<string, unknown>;
    expect(r).toEqual({
      name: 'text', purpose: 'titles', position: { how: 'pos' },
      params: [{ key: 'size', help: 'Size: x frame width', type: 'float', default: 0.09, min: 0.03, max: 0.5, unit: 'x frame width' }],
      every_clip: expect.any(String), presets: ['looks-pop'],
    });
  });
});

describe('chat: the turn always ends with an honest answer', () => {
  it('a reply that claims a change with nothing saved is never shown: the model is asked again', async () => {
    const provider = model((req, n) => (n === 1 ? asks(['get_transcript', {}]) : n === 2 ? said('¡Listo! He optimizado los subtítulos.') : said('No cambié nada: no encontré qué mejorar.')));
    const r = await turn(provider, fakeTools(), 'haz una edición profesional');
    expect(r.reply).toBe('No cambié nada: no encontré qué mejorar.');
    expect(JSON.stringify(r.events)).not.toContain('optimizado');
    expect((provider.seen[2]!.messages.at(-1) as { text: string }).text).toBe(NO_EDIT_CHECK);
  });

  it('a reply after a saved edit streams as written', async () => {
    const provider = model((req, n) => (n === 1 ? asks(['edit_clips', { ops: [] }]) : said('Listo: título de 0 a 2 s.')));
    const r = await turn(provider, fakeTools());
    expect(r.reply).toBe('Listo: título de 0 a 2 s.');
    expect(r.events.filter((e) => e.event === 'text').map((e) => (e.data as { delta: string }).delta).join('')).toBe('Listo: título de 0 a 2 s.');
    expect(r.actions).toEqual([expect.objectContaining({ tool: 'edit_clips', edit: true, clips: ['c_1'] })]);
  });

  it('a model that stops silently is nudged once; the same read twice is answered without running it', async () => {
    const tools = fakeTools();
    const provider = model((req, n) => (n === 1 ? asks(['get_transcript', {}]) : n === 2 ? said('') : n === 3 ? asks(['get_transcript', {}]) : said('No hay nada que cambiar.')));
    const r = await turn(provider, tools);
    expect((provider.seen[2]!.messages.at(-1) as { text: string }).text).toBe(NUDGE);
    expect(tools.ran).toEqual(['get_transcript']);
    expect(r.reply).toBe('No hay nada que cambiar.');
  });

  it('the server writes the answer from the cards when the model writes none', () => {
    const acts = [{ tool: 'edit_clips', ok: true, summary: 'added text 0.00-2.00 s', edit: true }];
    expect(factualReply('pon un título', acts, 'max_steps')).toBe('Cambios guardados:\n- added text 0.00-2.00 s\nMe detuve por el límite de pasos de este mensaje: escribe "continúa" para seguir.');
    expect(factualReply('add a title', [], undefined)).toBe('Nothing was changed.');
  });

  it('the system prompt carries the playbook and the rules', () => {
    const s = systemPrompt({ name: 'p', duration: 30, width: 1080, height: 1920, clips: 2, words: 50, language: 'es' });
    expect(s).toContain('1080x1920 (vertical)');
    for (const k of ['zoom-point', 'analyze_video', 'pos "auto"', 'search_emojis', 'trimmed AUTOMATICALLY', 'language of the user\'s LAST message', 'never on a cut', 'ask ONE short question']) expect(s).toContain(k);
  });
});

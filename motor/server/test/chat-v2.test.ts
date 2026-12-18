// The chat that thinks before it edits: the video's shots and cuts, the editing rules applied to every batch (camera
// moves inside one shot, transitions on cuts), a look at the graphics before answering, answers without self-praise,
// attached pictures, research and open-licence images.
import { describe, expect, it } from 'vitest';
import { ANSWER_TOOL, LOOK_CHECK, OUTPUT_CUT, READ_ENOUGH, READ_STEPS, plainReply, runTurn } from '../src/chat/agent.js';
import { boundsFrom, cameraWindow, framingOf, timedText } from '../src/chat/analysis.js';
import { geminiContents, geminiProvider, geminiSchema, groundedAnswer } from '../src/chat/gemini.js';
import { historyMessages } from '../src/chat/history.js';
import type { ChatProvider, StepRequest, StepResult } from '../src/chat/provider.js';
import { applyRules, cutsHit, fitCameraMove, fxKinds } from '../src/chat/rules.js';
import { chatLimits } from '../src/chat/setup.js';
import { normaliseArgs, type ToolRun, type ToolSession } from '../src/chat/tools.js';
import { commonsImages, commonsLicence, isYouTube, openverseImages, urlsIn } from '../src/chat/webmedia.js';
import { readAttachments } from '../src/http/chatRoutes.js';

const KINDS = fxKinds([
  { name: 'zoom-point', track: 'camera', category: 'camera' },
  { name: 'lean-in', track: 'camera', category: 'camera' },
  { name: 'bg-replace', track: 'camera', category: 'background' },
  { name: 'zoom-in', track: 'transitions', category: 'transition' },
  { name: 'speed-ramp', track: 'camera', category: 'transition' },
  { name: 'text', track: 'text', category: 'text' },
]);
/** the owner's video: shots cut at 2.767, 10, 11.367, 23.2, 49.8, 81.7 (10 is also an edit cut) */
const SHOTS = [0, 2.767, 10, 11.367, 23.2, 49.8, 81.7].map((s, i, a) => ({ start: s, end: a[i + 1] ?? 87.03 }));
const B = boundsFrom(87.03, SHOTS, [10]);

describe('chat v2: the video structure', () => {
  it('merges the shot changes and the edit cuts into one list of cuts and shots', () => {
    expect(B.cuts).toEqual([2.767, 10, 11.367, 23.2, 49.8, 81.7]);
    expect(B.shots).toHaveLength(7);
    expect(B.shots[3]).toEqual({ n: 4, start: 11.367, end: 23.2 });
    expect(B.editCuts).toEqual([10]);
    expect(boundsFrom(20, [{ start: 0, end: 20 }], [7.5, 7.55]).cuts).toEqual([7.5]);
  });

  it('a camera move fits inside a shot with a margin from both cuts (none at the ends of the video)', () => {
    expect(cameraWindow(B.shots[0]!, 87.03)).toEqual([0, 2.47]);
    expect(cameraWindow(B.shots[3]!, 87.03)).toEqual([11.67, 22.9]);
    expect(cameraWindow(B.shots[6]!, 87.03)).toEqual([82, 87.03]);
    expect(cameraWindow({ n: 1, start: 4, end: 4.8 }, 10)).toBeNull();
    expect(framingOf(0.4)).toBe('close-up');
    expect(framingOf(0.2)).toBe('medium');
    expect(framingOf(0.1)).toBe('wide');
  });

  it('frames to look at are small and at most 4 per call (they stay in every later step)', () => {
    expect(normaliseArgs('grab_frame', { times: [1, 2, 3, 4, 5, 6] })).toEqual({ times: [1, 2, 3, 4], width: 240 });
    expect(normaliseArgs('grab_frame', { t: 3, width: 1080 })).toEqual({ t: 3, width: 360 });
  });

  it('gives every word of a sentence with the second it starts', () => {
    const words = [{ w: 'Oigan,', s: 0.1 }, { w: 'Grok', s: 1.42 }, { w: 'otra', s: 3.5 }];
    expect(timedText(words, 0, 2.7)).toBe('Oigan,@0.10 Grok@1.42');
  });

  it('knows camera moves and transitions from the catalog', () => {
    expect([...KINDS.camera]).toEqual(['zoom-point', 'lean-in']);
    expect([...KINDS.transition]).toEqual(['zoom-in', 'speed-ramp']);
  });
});

describe('chat v2: the editing rules on every batch', () => {
  it('a camera move ON a cut (the owner\'s case: 0.3 s lean-ins at the cut points) goes inside the shot', () => {
    expect(cutsHit(B.cuts, 23.05, 23.35)).toEqual([23.2]);
    const r = applyRules([{ op: 'add', fx: 'lean-in', start: 23.05, end: 23.35, params: { zoom: 1.12 } }], null, B, KINDS);
    expect(r.errors).toEqual([]);
    expect(r.ops[0]).toMatchObject({ start: 23.5, end: 24.1 });
    expect(r.fixed[0]).toContain('inside shot 5');
  });

  it('a move across a cut keeps its length inside the shot it overlaps most; one already inside is left alone', () => {
    const r = applyRules(
      [
        { op: 'add', fx: 'zoom-point', start: 48.5, end: 51.5 },
        { op: 'add', fx: 'zoom-point', start: 14, end: 16.5 },
        { op: 'add', fx: 'text', start: 9, end: 12, params: { text: 'Hola' } },
      ],
      null,
      B,
      KINDS,
    );
    expect(r.ops[0]).toMatchObject({ start: 50.1, end: 53.1 });
    expect(r.ops[1]).toMatchObject({ start: 14, end: 16.5 });
    expect(r.ops[2]).toMatchObject({ start: 9, end: 12 });
    expect(r.fixed).toHaveLength(1);
  });

  it('a move whose shot is too short is refused; a move of an existing clip uses its effect', () => {
    const tiny = boundsFrom(10, [{ start: 0, end: 5 }, { start: 5, end: 5.9 }, { start: 5.9, end: 10 }], []);
    expect(fitCameraMove(tiny, 5.1, 5.8)).toEqual({ error: expect.stringContaining('too short') });
    const r = applyRules([{ op: 'move', clipId: 'c1', start: 9.8, end: 10.4 }], { effects: [{ id: 'c1', fx: 'lean-in', start: 3, end: 4 }] }, B, KINDS);
    expect(r.ops[0]).toMatchObject({ op: 'move', clipId: 'c1', start: 10.3, end: 10.9 });
    const params = applyRules([{ op: 'update', clipId: 'c1', params: { zoom: 1.1 } }], { effects: [{ id: 'c1', fx: 'lean-in', start: 9.9, end: 10.2 }] }, B, KINDS);
    expect(params.ops[0]).toEqual({ op: 'update', clipId: 'c1', params: { zoom: 1.1 } });
  });

  it('a camera move longer than 5 s ends sooner (a slow drift like ken-burns may last)', () => {
    const r = applyRules([{ op: 'add', fx: 'zoom-point', start: 3.5, end: 9.5 }], null, B, KINDS);
    expect(r.ops[0]).toMatchObject({ start: 3.5, end: 8.5 });
    expect(r.fixed[0]).toContain('longer than 5 s');
  });

  it('a transition goes exactly on a cut of the edit, one per cut; a camera change inside one piece takes none', () => {
    const r = applyRules([{ op: 'add', fx: 'zoom-in', start: 9.7, end: 10.1, params: {} }], null, B, KINDS);
    expect(r.ops[0]).toMatchObject({ start: 9.8, end: 10.2, params: { at: 10 } });
    const camera = applyRules([{ op: 'add', fx: 'zoom-in', start: 11.1, end: 11.5, params: {} }], null, B, KINDS);
    expect(camera.errors[0]).toContain('camera change recorded inside one piece');
    const far = applyRules([{ op: 'add', fx: 'zoom-in', start: 30, end: 30.4, params: { at: 30.2 } }], null, B, KINDS);
    expect(far.errors[0]).toContain('no cut of the edit at 30.20 s');
    expect(far.errors[0]).toContain('transitions go only on: 10.00 s');
    const two = applyRules([{ op: 'add', fx: 'zoom-in', start: 9.8, end: 10.2 }, { op: 'add', fx: 'zoom-in', start: 9.78, end: 10.22 }], null, B, KINDS);
    expect(two.errors[0]).toContain('already has a transition');
    const existing = { effects: [{ id: 't1', fx: 'zoom-in', start: 9.8, end: 10.2, at: 10 }] };
    expect(applyRules([{ op: 'add', fx: 'zoom-in', start: 9.8, end: 10.2 }], existing, B, KINDS).errors[0]).toContain('already has a transition');
    expect(applyRules([{ op: 'remove', clipId: 't1' }, { op: 'add', fx: 'zoom-in', start: 9.8, end: 10.2 }], existing, B, KINDS).errors).toEqual([]);
    const none = applyRules([{ op: 'add', fx: 'zoom-in', start: 3, end: 3.4 }], null, boundsFrom(20, [{ start: 0, end: 20 }], []), KINDS);
    expect(none.errors[0]).toContain('no cut');
  });

  it('one graphic at a time: a batch that puts two graphics on screen together is refused (old overlaps it does not touch are not)', () => {
    const plan = { effects: [{ id: 'a', fx: 'text', start: 0.2, end: 2.5, text: 'GROK' }, { id: 'b', fx: 'text', start: 40, end: 42 }, { id: 'c', fx: 'text', start: 41, end: 43 }] };
    const r = applyRules([{ op: 'add', fx: 'text', start: 1.6, end: 2.8, params: { text: 'AGENTES' } }], plan, B, KINDS);
    expect(r.errors[0]).toContain('text "GROK" 0.20-2.50 s and text "AGENTES" 1.60-2.80 s are on screen together');
    expect(applyRules([{ op: 'add', fx: 'text', start: 2.6, end: 4, params: { text: 'X' } }], plan, B, KINDS).errors).toEqual([]);
    expect(applyRules([{ op: 'remove', clipId: 'a' }, { op: 'add', fx: 'text', start: 1, end: 3 }], plan, B, KINDS).errors).toEqual([]);
  });
});

/** A model that follows a script. */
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
const said = (text: string): StepResult => ({ text, calls: [], usage: { input: 10, output: 2, total: 12 }, finish: 'stop' });
const asks = (text: string, ...c: [string, Record<string, unknown>][]): StepResult => ({ text, calls: c.map(([name, args], i) => ({ id: `local-${i}`, name, args })), usage: { input: 10, output: 2, total: 12 }, finish: 'stop' });

function tools(): ToolSession & { ran: string[] } {
  const ran: string[] = [];
  return {
    ran,
    tools: [],
    graphic: (fx) => fx === 'text',
    async call(name, args): Promise<ToolRun> {
      ran.push(name);
      const result =
        name === 'edit_clips'
          ? { ok: true, rev: 8, results: [{ op: 0, action: 'added text', fx: 'text', start: 1, end: 3, clipId: 'c_9' }] }
          : name === 'research'
            ? { answer: 'a style', sources: [] }
            : { name, args };
      return { id: '', name, result, text: JSON.stringify(result), isError: false, ms: 1, ...(name === 'edit_clips' ? { plan: '1-3 s: title above the head' } : {}), ...(name === 'research' ? { usage: { input: 100, output: 20, total: 120 } } : {}) };
    },
    async close() {},
  };
}

const turn = (provider: ChatProvider, t: ToolSession, message = 'pon un título', images?: { mimeType: string; data: string }[]) =>
  runTurn({ provider, tools: t, system: 'sys', history: [], message, ...(images ? { images } : {}), limits: { ...chatLimits({}), maxSteps: 6 }, signal: new AbortController().signal, emit: () => undefined });

describe('chat v2: the turn', () => {
  it('graphics placed and never looked at: the model is asked once to look before answering', async () => {
    const t = tools();
    const provider = model((req, n) =>
      n === 1 ? asks('Miro el video.', ['edit_clips', { ops: [] }]) : n === 2 ? said('¡Listo! Título arriba. ¡Quedó impecable!') : n === 3 ? asks('', ['still', { t: 2 }]) : said('Título "HOLA" de 1,0 a 3,0 s arriba de la cabeza; revisé el cuadro de 2,0 s.'),
    );
    const r = await turn(provider, t);
    expect((provider.seen[2]!.messages.at(-1) as { text: string }).text).toBe(LOOK_CHECK);
    expect(t.ran).toEqual(['edit_clips', 'still']);
    // the answer is the last step's text, not the thinking aloud of earlier steps
    expect(r.reply).toBe('Título "HOLA" de 1,0 a 3,0 s arriba de la cabeza; revisé el cuadro de 2,0 s.');
    expect(r.actions[0]).toMatchObject({ tool: 'edit_clips', edit: true, plan: '1-3 s: title above the head' });
  });

  it('with the answer tool every step must call a tool; the answer is checked like a text answer', async () => {
    const t = tools();
    const provider = model((req, n) =>
      n === 1 ? asks('', ['edit_clips', { ops: [] }]) : n === 2 ? asks('', ['answer', { text: 'Título arriba.' }]) : n === 3 ? asks('', ['still', { t: 2 }]) : asks('', ['answer', { text: 'Título "HOLA" de 1,0 a 3,0 s; revisé 2,0 s.' }]),
    );
    const r = await runTurn({ provider, tools: t, system: 'sys', history: [], message: 'pon un título', limits: { ...chatLimits({}), maxSteps: 6 }, signal: new AbortController().signal, emit: () => undefined, answerTool: true });
    expect(provider.seen[0]!.toolChoice).toBe('any');
    expect(provider.seen[0]!.tools.map((x) => x.name)).toContain(ANSWER_TOOL.name);
    expect(JSON.stringify(provider.seen[2]!.messages.at(-1))).toContain('you placed graphics but did not look');
    expect(t.ran).toEqual(['edit_clips', 'still']);
    expect(r.reply).toBe('Título "HOLA" de 1,0 a 3,0 s; revisé 2,0 s.');
  });

  it('a step cut by the output limit before its call is whole is asked once for a smaller batch', async () => {
    const provider = model((req, n) => (n === 1 ? { text: '', calls: [], usage: { input: 10, output: 16384, total: 16394 }, finish: 'max_tokens' } : said('Nada que cambiar.')));
    const r = await turn(provider, tools());
    expect((provider.seen[1]!.messages.at(-1) as { text: string }).text).toBe(OUTPUT_CUT);
    expect(r.reply).toBe('Nada que cambiar.');
  });

  it('a model that only reads, one thing per step, is told once to plan and edit', async () => {
    const provider = model((req, n) => (n <= READ_STEPS + 1 ? asks('', ['find_phrase', { text: `w${n}` }]) : said('Nada que cambiar.')));
    await turn(provider, tools());
    const notes = provider.seen.map((r) => JSON.stringify(r.messages.at(-1))).filter((m) => m.includes('You have read enough'));
    expect(notes.length).toBeGreaterThan(0);
    expect(JSON.stringify(provider.seen[READ_STEPS]!.messages.at(-1))).toContain(READ_ENOUGH.slice(0, 30));
  });

  it('a tool that spends model tokens (research) counts in the turn; attached pictures go to the model', async () => {
    const provider = model((req, n) => (n === 1 ? asks('', ['research', { question: 'q' }]) : said('Investigué el estilo.')));
    const r = await turn(provider, tools(), 'mira esta referencia', [{ mimeType: 'image/png', data: 'AAAA' }]);
    expect(r.usage.total).toBe(12 + 12 + 120);
    expect(provider.seen[0]!.messages[0]).toMatchObject({ role: 'user', images: [{ mimeType: 'image/png', data: 'AAAA' }] });
    expect(geminiContents(provider.seen[0]!.messages)[0]!.parts).toEqual([{ inlineData: { mimeType: 'image/png', data: 'AAAA' } }, { text: expect.stringContaining('mira esta referencia') }]);
  });
});

describe('chat v2: answers without self-praise', () => {
  it('drops the opening "Listo", praise sentences and "perfectly", keeps the facts', () => {
    expect(plainReply('¡Listo! He identificado los cortes y puse transiciones en 2,7 y 10,0 s. ¡Quedó impecable!')).toBe('He identificado los cortes y puse transiciones en 2,7 y 10,0 s.');
    expect(plainReply('He ajustado perfectamente los zooms.\n\n¡El reel quedó mucho más limpio, profesional y fluye perfecto con tus palabras!')).toBe('He ajustado los zooms.');
    expect(plainReply('Done! I added a title at 0-2 s. It looks great and is ready to post.')).toBe('I added a title at 0-2 s.');
    expect(plainReply('- 0,2-3,0 s: título\n- 5,1 s: zoom')).toBe('- 0,2-3,0 s: título\n- 5,1 s: zoom');
    expect(plainReply('¡Perfecto!')).toBe('¡Perfecto!');
    expect(plainReply('Empuje lento (`slow-push` 1.07) arriba (`top`).')).toBe('Empuje lento (slow-push 1.07) arriba (top).');
  });
});

describe('chat v2: attachments, links and open images', () => {
  it('attachments: pictures only, at most 4, size checked, safe names', () => {
    expect(readAttachments({})).toEqual([]);
    expect(readAttachments({ attachments: [{ name: 'Mi Logo.PNG', mime: 'image/png', data: 'data:image/png;base64,AAAA' }] })).toEqual([{ name: 'chat-Mi-Logo.png', mime: 'image/png', data: 'AAAA' }]);
    expect(() => readAttachments({ attachments: [{ mime: 'application/pdf', data: 'AAAA' }] })).toThrow(/only pictures/);
    expect(() => readAttachments({ attachments: Array(5).fill({ mime: 'image/png', data: 'AAAA' }) })).toThrow(/at most 4/);
    expect(() => readAttachments({ attachments: [{ mime: 'image/png', data: 'not base64!' }] })).toThrow(/base64/);
  });

  it('finds the links of a message and knows a YouTube one', () => {
    expect(urlsIn('mira https://youtu.be/abc123, y esta (https://example.com/a.png).')).toEqual(['https://youtu.be/abc123', 'https://example.com/a.png']);
    expect(isYouTube('https://www.youtube.com/shorts/x')).toBe(true);
    expect(isYouTube('https://example.com/youtube.com')).toBe(false);
  });

  it('open images: only CC0, public domain and CC BY (with its credit); never share-alike, non-commercial or mature', () => {
    const r = openverseImages({
      results: [
        { id: 'a', title: 'Phone', url: 'https://x/a.jpg', license: 'cc0', creator: 'Ann' },
        { id: 'b', title: 'Cloud', url: 'https://x/b.jpg', license: 'by', license_version: '4.0', creator: 'Bo', license_url: 'https://creativecommons.org/licenses/by/4.0/' },
        { id: 'c', title: 'SA', url: 'https://x/c.jpg', license: 'by-sa' },
        { id: 'd', title: 'NC', url: 'https://x/d.jpg', license: 'by-nc' },
        { id: 'e', title: 'M', url: 'https://x/e.jpg', license: 'cc0', mature: true },
      ],
    });
    expect(r.map((x) => x.id)).toEqual(['a', 'b']);
    expect(r[0]).toMatchObject({ license: 'CC0 1.0 (public domain dedication)', attribution: null });
    expect(r[1]!.attribution).toBe('"Cloud" by Bo, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)');
  });

  it('Wikimedia Commons: CC0, public domain and CC BY only, a 1280 px file, a small thumbnail, one photo of a series', () => {
    expect(commonsLicence('CC BY 2.0')).toEqual({ license: 'CC BY 2.0', by: true });
    expect(commonsLicence('CC0')).toMatchObject({ by: false });
    expect(commonsLicence('Public domain')).toMatchObject({ by: false });
    expect(commonsLicence('CC BY-SA 4.0')).toBeNull();
    expect(commonsLicence('CC BY-NC 2.0')).toBeNull();
    expect(commonsLicence('GFDL')).toBeNull();
    const meta = (lic: string, name: string) => ({ LicenseShortName: { value: lic }, ObjectName: { value: name }, Artist: { value: '<a href="x">Ann</a>' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by/2.0' } });
    const page = (i: number, lic: string, name: string) => ({ pageid: i, index: i, title: `File:${name}.jpg`, imageinfo: [{ mime: 'image/jpeg', width: 4000, height: 3000, thumburl: `https://up/thumb/a/b/${i}.jpg/1280px-${i}.jpg`, descriptionurl: `https://commons/File:${i}`, extmetadata: meta(lic, name) }] });
    const r = commonsImages({ query: { pages: { a: page(1, 'CC BY 2.0', 'Hand holding a smartphone with a chat app, flag one'), b: page(2, 'CC BY-SA 4.0', 'Other'), c: page(3, 'CC BY 2.0', 'Hand holding a smartphone with a chat app, flag two'), d: page(4, 'CC0', 'Cloud') } } });
    expect(r.map((x) => x.title)).toEqual(['Hand holding a smartphone with a chat app, flag one', 'Cloud']);
    expect(r[0]).toMatchObject({ url: 'https://up/thumb/a/b/1.jpg/1280px-1.jpg', thumbnail: 'https://up/thumb/a/b/1.jpg/330px-1.jpg', creator: 'Ann', provider: 'wikimedia commons' });
    expect(r[0]!.attribution).toBe('"Hand holding a smartphone with a chat app, flag one" by Ann, CC BY 2.0 (https://creativecommons.org/licenses/by/2.0), via Wikimedia Commons');
    expect(r[1]!.attribution).toBeNull();
  });

  it('research: a grounded call with web search and the pages, or a linked video alone; its sources come back', async () => {
    const bodies: Record<string, unknown>[] = [];
    const urls: string[] = [];
    const fake = (async (url: string, init: { body: string }) => {
      urls.push(url);
      bodies.push(JSON.parse(init.body) as Record<string, unknown>);
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: 'Fast cuts.' }] }, groundingMetadata: { groundingChunks: [{ web: { uri: 'https://a', title: 'A' } }] } }],
          usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 10, totalTokenCount: 60 },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const p = geminiProvider({ key: 'k', model: 'm', fetch: fake, researchModel: 'r-model' });
    const g = await p.ground!({ prompt: 'style?', urls: ['https://site/page'], signal: new AbortController().signal });
    expect(g).toEqual({ text: 'Fast cuts.', sources: [{ title: 'A', url: 'https://a' }], usage: { input: 50, output: 10, total: 60 }, model: 'r-model' });
    expect(urls[0]).toContain('/r-model:generateContent');
    expect(bodies[0]!.tools).toEqual([{ googleSearch: {} }, { urlContext: {} }]);
    await p.ground!({ prompt: 'style?', video: 'https://youtu.be/x', signal: new AbortController().signal });
    expect(bodies[1]!.tools).toBeUndefined();
    expect(JSON.stringify(bodies[1]!.contents)).toContain('"fileUri":"https://youtu.be/x"');
    expect(groundedAnswer({}).text).toBe('');
  });

  it('schemas without the large bounds Gemini refuses when every step must call a tool', () => {
    expect(geminiSchema({ type: 'array', minItems: 1, maxItems: 500, items: { type: 'integer', minimum: 0, maximum: 9007199254740991 } })).toEqual({ type: 'array', minItems: 1, items: { type: 'integer', minimum: 0 } });
    expect(geminiSchema({ type: 'array', maxItems: 8 })).toEqual({ type: 'array', maxItems: 8 });
  });

  it('later turns read the plan of each edit and the files the user attached', () => {
    const m = historyMessages(
      [{ at: '', user: 'pon un título', attachments: [{ name: 'chat-a.png', path: 'media:/p/assets/chat-a.png', url: '/media/p/assets/chat-a.png' }], reply: 'Hecho.', actions: [{ tool: 'edit_clips', ok: true, summary: 'added text 0.00-2.00 s', edit: true, plan: '0-2 s: title\nabove the head' }] }],
      6,
    );
    expect(m[0]).toEqual({ role: 'user', text: 'pon un título\n[Attached: media:/p/assets/chat-a.png]' });
    expect((m[1] as { text: string }).text).toContain('plan: 0-2 s: title / above the head');
  });
});

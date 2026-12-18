// The AI chat panel: reading the server's event stream (cut anywhere, Safari-safe reader), building the messages and
// tool cards from it, the conversation kept on the server, when picking a clip brings the inspector back, and what
// the panel shows.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseSse, streamChat, type ChatEvent } from '../src/api/chat';
import { applyChatEvent, inspectorOnSelect, turnsToMessages, type ChatMessage } from '../src/state/chat';
import { ChatMessageView } from '../src/components/chat/ChatPanel';

const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

describe('AI chat: the event stream', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('parses whole events and keeps the unfinished rest; pings and broken JSON are skipped', () => {
    const text = `${sse('start', { steps: 8 })}: ping\n\n${sse('text', { delta: 'Ho' })}event: text\ndata: {"delta":"la`;
    const { events, rest } = parseSse(text);
    expect(events).toEqual([
      { event: 'start', data: { steps: 8 } },
      { event: 'text', data: { delta: 'Ho' } },
    ]);
    expect(rest).toBe('event: text\ndata: {"delta":"la');
    expect(parseSse(`${rest}"}\r\n\r\n`).events).toEqual([{ event: 'text', data: { delta: 'la' } }]);
    expect(parseSse('event: x\ndata: {nope\n\n').events).toEqual([]);
  });

  it('streamChat posts the message with the editor context and delivers every event, however the bytes are cut', async () => {
    const body = sse('start', {}) + sse('text', { delta: 'Título ' }) + sse('text', { delta: 'añadido 日本' }) + sse('done', { reply: 'Título añadido 日本' });
    const bytes = new TextEncoder().encode(body);
    const sent: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      // 3-byte pieces: multi-byte characters (í, ñ, 日本) are split across reads
      return new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            for (let i = 0; i < bytes.length; i += 3) c.enqueue(bytes.slice(i, i + 3));
            c.close();
          },
        }),
        { status: 200, headers: { 'content-type': 'text/event-stream' } },
      );
    });
    const got: ChatEvent[] = [];
    await streamChat('p-1', 'agrega un título', { signal: new AbortController().signal, context: { selected: ['c1'], playhead: 2.5 }, onEvent: (e) => got.push(e) });
    expect(got.map((e) => e.event)).toEqual(['start', 'text', 'text', 'done']);
    expect(got.filter((e) => e.event === 'text').map((e) => e.data.delta).join('')).toBe('Título añadido 日本');
    expect(sent[0]!.url).toBe('/api/projects/p-1/chat');
    expect(JSON.parse(String(sent[0]!.init.body))).toEqual({ message: 'agrega un título', selected: ['c1'], playhead: 2.5 });
  });

  it('a refused turn throws the server message (no key, too many messages)', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: 'too many AI chat messages this hour (30): try again in 12 min', code: 'rate_limit' }), { status: 429 }));
    await expect(streamChat('p-1', 'x', { signal: new AbortController().signal, onEvent: () => undefined })).rejects.toMatchObject({ status: 429, message: expect.stringContaining('too many') });
  });
});

describe('AI chat: messages and cards', () => {
  const start: ChatMessage = { id: 'a1', role: 'assistant', text: '', cards: [], status: 'streaming' };
  const run = (events: [string, Record<string, unknown>][]) => events.reduce((m, [event, data]) => applyChatEvent(m, { event, data }), start);

  it('builds the answer: text as it streams, one card per tool call, the edit with its revision', () => {
    const m = run([
      ['tool', { id: 't1', name: 'get_timeline', edit: false }],
      ['tool_result', { id: 't1', name: 'get_timeline', ok: true, edit: false, summary: 'read the timeline' }],
      ['tool', { id: 't2', name: 'add_clip', edit: true }],
      ['tool_result', { id: 't2', name: 'add_clip', ok: true, edit: true, summary: 'added text 0.00-2.00 s', rev: 7 }],
      ['text', { delta: 'Listo: ' }],
      ['text', { delta: 'título "Hola".' }],
      ['done', { reply: 'Listo: título "Hola".', usage: { input: 900, output: 30, total: 930 }, steps: 2 }],
    ]);
    expect(m.text).toBe('Listo: título "Hola".');
    expect(m.status).toBe('done');
    expect(m.tokens).toBe(930);
    expect(m.cards).toEqual([
      { id: 't1', tool: 'get_timeline', status: 'ok', summary: 'read the timeline', edit: false, rev: null },
      { id: 't2', tool: 'add_clip', status: 'ok', summary: 'added text 0.00-2.00 s', edit: true, rev: 7 },
    ]);
  });

  it('an error or a stop ends the message readably; a card left running is closed', () => {
    const e = run([
      ['tool', { id: 't1', name: 'still', edit: false }],
      ['error', { error: 'the AI provider is busy or the key is out of quota (429): wait a minute and try again.' }],
    ]);
    expect(e.status).toBe('error');
    expect(e.error).toContain('429');
    expect(e.cards[0]!.status).toBe('error');
    const s = run([['done', { stopped: 'max_steps', steps: 8 }]]);
    expect(s).toMatchObject({ status: 'stopped', stopped: 'max_steps' });
  });

  it('turns kept on the server come back as messages', () => {
    const msgs = turnsToMessages([
      { at: 't', user: 'agrega un título', reply: 'Listo', actions: [{ tool: 'add_clip', ok: true, summary: 'added text', edit: true, rev: 4 }], usage: { input: 1, output: 1, total: 2 } },
      { at: 't', user: 'otra cosa', reply: '', actions: [], stopped: 'error', error: 'the AI provider refused the key (403)' },
    ]);
    expect(msgs.map((m) => [m.role, m.text, m.status])).toEqual([
      ['user', 'agrega un título', 'done'],
      ['assistant', 'Listo', 'done'],
      ['user', 'otra cosa', 'done'],
      ['assistant', '', 'error'],
    ]);
    expect(msgs[1]!.cards[0]).toMatchObject({ tool: 'add_clip', edit: true, rev: 4, status: 'ok' });
    expect(msgs[3]!.error).toContain('403');
  });

  it('picking a clip brings the inspector back unless the user is writing in the chat', () => {
    expect(inspectorOnSelect({ tab: 'chat', focused: false, draft: '' })).toBe(true);
    expect(inspectorOnSelect({ tab: 'chat', focused: true, draft: '' })).toBe(false);
    expect(inspectorOnSelect({ tab: 'chat', focused: false, draft: 'hazlo más grande' })).toBe(false);
    expect(inspectorOnSelect({ tab: 'inspector', focused: false, draft: '' })).toBe(false);
  });

  it('shows the user text as typed, the steps folded, the edits with one undo, and errors', () => {
    const user = renderToStaticMarkup(createElement(ChatMessageView, { m: { id: 'u', role: 'user', text: 'pon <b>Hola</b> ñ', cards: [], status: 'done' } }));
    expect(user).toContain('pon &lt;b&gt;Hola&lt;/b&gt; ñ');
    const html = renderToStaticMarkup(
      createElement(ChatMessageView, {
        m: {
          id: 'a',
          role: 'assistant',
          text: 'Listo: **Hola** de 0 a 2 s',
          status: 'error',
          error: 'the AI answer was cut off',
          cards: [
            { id: 't1', tool: 'add_clip', status: 'ok', summary: 'added text 0.00-2.00 s', edit: true, rev: 3 },
            { id: 't2', tool: 'get_timeline', status: 'ok', summary: 'read the timeline', edit: false, rev: null },
            { id: 't3', tool: 'remove_clip', status: 'ok', summary: 'removed text', edit: true, rev: 2, undone: true },
          ],
        },
        onUndo: () => undefined,
      }),
    );
    // the reading steps fold into one line; the edits read as grouped lines with their times and one undo
    expect(html).toContain('1 step');
    expect(html).not.toContain('Read the timeline');
    expect(html).toContain('Added <b>text</b>');
    expect(html).toContain('0.0 s');
    expect(html).toContain('<strong>Hola</strong>');
    expect(html.match(/Undo these changes/g)?.length).toBe(1); // only the card that is not undone
    expect(html).toContain('Changes undone');
    expect(html).toContain('Removed <b>text</b>');
    expect(html).toContain('the AI answer was cut off');
  });

  it('shows attached pictures and clickable links in the user message, and the plan of an edit folded', () => {
    const user = renderToStaticMarkup(
      createElement(ChatMessageView, { m: { id: 'u', role: 'user', text: 'usa este estilo https://youtu.be/abc', pictures: [{ name: 'chat-logo.png', url: '/media/p/assets/chat-logo.png' }], cards: [], status: 'done' } }),
    );
    expect(user).toContain('<img src="/media/p/assets/chat-logo.png"');
    expect(user).toContain('<a class="chat-link" href="https://youtu.be/abc" target="_blank" rel="noopener noreferrer">');
    const html = renderToStaticMarkup(
      createElement(ChatMessageView, {
        m: { id: 'a', role: 'assistant', text: 'Fuente: https://example.com/a.', status: 'done', cards: [{ id: 't1', tool: 'edit_clips', status: 'ok', summary: 'added zoom-point 5.10-7.00 s', edit: true, rev: 3, plan: '5.1 s: zoom inside shot 2' }] },
      }),
    );
    expect(html).toContain('>Plan<');
    expect(html).not.toContain('zoom inside shot 2'); // folded until opened
    expect(html).toContain('href="https://example.com/a"');
  });

  it('keeps the plan and the rule fixes of an edit, and the pictures of a kept turn', () => {
    let m: ChatMessage = { id: 'a', role: 'assistant', text: '', cards: [], status: 'streaming' };
    m = applyChatEvent(m, { event: 'tool', data: { id: 't1', name: 'edit_clips', edit: true } });
    m = applyChatEvent(m, { event: 'tool_result', data: { id: 't1', name: 'edit_clips', ok: true, edit: true, summary: 'added lean-in 23.50-24.10 s', rev: 9, plan: 'p', fixed: ['moved inside shot 5'] } });
    expect(m.cards[0]).toMatchObject({ plan: 'p', fixed: ['moved inside shot 5'], rev: 9 });
    const msgs = turnsToMessages([{ at: 't', user: 'mira', attachments: [{ name: 'chat-a.png', url: '/media/p/assets/chat-a.png' }], reply: 'ok', actions: [{ tool: 'edit_clips', ok: true, summary: 's', edit: true, rev: 1, plan: 'q' }] }]);
    expect(msgs[0]!.pictures).toEqual([{ name: 'chat-a.png', url: '/media/p/assets/chat-a.png' }]);
    expect(msgs[1]!.cards[0]!.plan).toBe('q');
  });

  it('streamChat sends the attached pictures with the message', async () => {
    const sent: RequestInit[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      sent.push(init);
      return new Response(sse('done', { reply: 'ok' }), { status: 200 });
    });
    await streamChat('p1', 'mira', { signal: new AbortController().signal, attachments: [{ name: 'a.png', mime: 'image/png', data: 'AAAA' }], onEvent: () => undefined });
    expect(JSON.parse(String(sent[0]!.body))).toMatchObject({ message: 'mira', attachments: [{ name: 'a.png', mime: 'image/png', data: 'AAAA' }] });
    vi.unstubAllGlobals();
  });
});

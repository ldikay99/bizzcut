// Our own emoji and sticker library over MCP / REST (services/emoji.ts): pages and searches stay small, previews are
// signed links, an emoji param is checked against the library, scenes get only the SVG of what they use.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { createMcpServer } from '../src/mcp/server.js';
import { checkEmojiName, emojiLibrary, emojis, emojiSvg, EMOJI_DRAW_MAX, EMOJI_PAGE_MAX, resolveToken, sceneEmojiUses } from '../src/services/emoji.js';
import { OWNER_ACTOR } from '../src/services/scope.js';
import { Studio } from '../src/services/studio.js';
import { makeFixture, type Fixture } from './helpers.js';

let fx: Fixture;
let studio: Studio;

beforeEach(async () => {
  fx = await makeFixture();
  studio = new Studio(fx.cfg);
  await studio.projects.scan();
});
afterEach(async () => {
  await studio.close();
  await fx.cleanup();
});

const text = (r: unknown) => ((r as { content: { type: string; text?: string }[] }).content.find((c) => c.type === 'text')?.text ?? '');

describe('emoji library', () => {
  it('lists categories and one page at a time, never the whole set', async () => {
    const lib = emojiLibrary(fx.cfg.repoRoot);
    expect(lib.items.length).toBeGreaterThanOrEqual(150);
    const r = await emojis(studio).list(OWNER_ACTOR);
    expect(r.total).toBe(lib.items.length);
    expect(r.items.length).toBe(EMOJI_PAGE_MAX);
    expect(r.pages).toBeGreaterThan(1);
    expect(r.categories.clinic!.count).toBeGreaterThanOrEqual(10);
    const c = await emojis(studio).list(OWNER_ACTOR, { category: 'faces', page_size: 5, page: 2 });
    expect(c.items.length).toBe(5);
    expect(c.items.every((i) => i.category === 'faces')).toBe(true);
    expect(JSON.stringify(c)).not.toMatch(/"d":|"volume":\[/);
    await expect(emojis(studio).list(OWNER_ACTOR, { category: 'nope' })).rejects.toThrow(/category/);
  });

  it('searches by English keywords, a few at a time', async () => {
    const svc = emojis(studio);
    const heart = await svc.search(OWNER_ACTOR, { query: 'heart' });
    expect(heart.items[0]!.name).toBe('heart');
    expect(heart.items.length).toBeLessThanOrEqual(5);
    expect(heart.items[0]!.preview).toBe('/api/emoji-previews/heart.volume.128.png');
    expect((await svc.search(OWNER_ACTOR, { query: 'tooth' })).items.map((i) => i.name)).toContain('tooth');
    expect((await svc.search(OWNER_ACTOR, { query: 'appointment booked' })).items[0]!.name).toBe('calendar-check');
    expect((await svc.search(OWNER_ACTOR, { query: 'laughing', style: 'flat' })).items[0]!.preview).toMatch(/\.flat\.128\.png$/);
    const none = await svc.search(OWNER_ACTOR, { query: 'zzzqqq' });
    expect(none.items).toEqual([]);
    expect(none.note).toMatch(/nothing matched/);
    await expect(svc.search(OWNER_ACTOR, { query: '  ' })).rejects.toThrow(/query/);
  });

  it('gives the editor a few drawings per request', () => {
    const many = emojiLibrary(fx.cfg.repoRoot).items.map((i) => i.name);
    const r = emojis(studio).draw([...many, '../etc', 'NOPE']);
    expect(r.items.length).toBe(EMOJI_DRAW_MAX);
    expect(r.items[0]).toMatchObject({ name: many[0], colors: { p: expect.stringMatching(/^#/) } });
    expect(r.items[0]!.flat.length).toBeGreaterThan(0);
    expect(r.items[0]!.volume.length).toBeGreaterThan(0);
  });

  it('checks emoji params with suggestions', () => {
    expect(checkEmojiName(undefined, 'Heart')).toEqual({ value: 'heart' });
    const bad = checkEmojiName(undefined, 'hearts');
    expect(bad.error).toMatch(/not in the emoji library; did you mean "heart"/);
  });

  it('colour tokens and SVG match the engine', () => {
    expect(resolveToken('p+20', { p: '#C86432' })).toBe('#D3835B');
    expect(resolveToken('p-50', { p: '#C86432' })).toBe('#643219');
    const svg = emojiSvg(
      [
        { d: 'M0 0L10 0L10 10Z', f: { t: 'r', x: [5, 5, 4, 2], s: [[0, 'p', 1], [1, 'p-20', 0.5]] } },
        { d: 'M0 0L5 5', s: 'k', w: 3, c: 0 },
      ],
      { p: '#FF0000' },
      'u1',
    );
    expect(svg).toContain('gradientTransform="translate(5 5) scale(1 0.5)"');
    expect(svg).toContain('stroke="#2B2320"');
    expect(svg).toContain('clip-path="url(#u1c0)"');
    const scene = emojis(studio).sceneSvgs([{ name: 'heart', style: 'flat', colors: { p: '#123456' } }, { name: 'no-such' }]);
    expect(Object.keys(scene)).toEqual(['heart.flat']);
    expect(scene['heart.flat']).toContain('#123456');
    const src = `const a = emoji('rocket', {style: 'flat', tint: 'accent'}); emoji("heart"); emoji(name)`;
    const uses = sceneEmojiUses(src, { pick: { emoji: true } }, { pick: 'tooth' }, { accent: '#00AA88' });
    expect(uses).toEqual([{ name: 'rocket', style: 'flat', colors: { p: '#00AA88' } }, { name: 'heart', style: 'volume' }, { name: 'tooth', style: 'volume' }]);
  });

  it('MCP tools: list_emojis and search_emojis with signed preview links', async () => {
    const [x, y] = InMemoryTransport.createLinkedPair();
    await createMcpServer(studio).connect(x);
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(y);
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['list_emojis', 'search_emojis']));
    const l = JSON.parse(text(await client.callTool({ name: 'list_emojis', arguments: { category: 'hearts' } })));
    expect(l.items.length).toBeGreaterThan(5);
    expect(l.how).toMatch(/fx: "emoji"/);
    const s = JSON.parse(text(await client.callTool({ name: 'search_emojis', arguments: { query: 'thumbs up', limit: 2 } })));
    expect(s.items[0].name).toBe('thumbs-up');
    expect(s.items[0].preview).toMatch(/^http:\/\/.*\/api\/emoji-previews\/thumbs-up\.volume\.128\.png\?use=get&exp=\d+&sig=/);
  });

  it('REST doors, and a signed preview opens without the token', async () => {
    const python = [path.join(fx.cfg.repoRoot, '.venv', 'bin', 'python'), path.resolve(fx.cfg.repoRoot, '..', '..', '..', '.venv', 'bin', 'python')].find((p) => existsSync(p));
    const s2 = new Studio({ ...fx.cfg, token: 'secret-token-0123456789', ...(python ? { python } : {}) });
    const { app, close } = await buildApp(s2);
    try {
      const auth = { authorization: 'Bearer secret-token-0123456789' };
      const list = await app.inject({ method: 'GET', url: '/api/emojis?category=clinic&page_size=3', headers: auth });
      expect(list.statusCode).toBe(200);
      expect(list.json().items.length).toBe(3);
      const search = await app.inject({ method: 'GET', url: '/api/emojis/search?query=rocket', headers: auth });
      expect(search.json().items[0].name).toBe('rocket');
      const draw = await app.inject({ method: 'GET', url: '/api/emojis/draw?names=heart,fire', headers: auth });
      expect(draw.json().items.map((i: { name: string }) => i.name)).toEqual(['heart', 'fire']);
      expect((await app.inject({ method: 'GET', url: '/api/emojis' })).statusCode).toBe(401);
      expect((await app.inject({ method: 'GET', url: '/api/emoji-previews/heart.volume.128.png' })).statusCode).toBe(401);
      if (python) {
        const link = emojis(s2).previewLink('heart', 'flat', 64);
        const res = await app.inject({ method: 'GET', url: link.replace(/^https?:\/\/[^/]+/, '') });
        expect(res.statusCode).toBe(200);
        expect(res.headers['content-type']).toMatch(/image\/png/);
        expect(res.rawPayload.subarray(1, 4).toString()).toBe('PNG');
      }
    } finally {
      await close();
      await s2.close();
    }
  });
});

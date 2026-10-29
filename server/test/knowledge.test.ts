import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { createMcpServer } from '../src/mcp/server.js';
import { parseRecipe, words } from '../src/services/knowledge.js';
import { mcpActorFor, OWNER_ACTOR } from '../src/services/scope.js';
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

describe('knowledge (ideas and recipes)', () => {
  it('the libraries in the repo load and are well formed', async () => {
    const lines = (await fs.readFile(path.join(fx.cfg.repoRoot, 'knowledge', 'ideas', 'ideas.jsonl'), 'utf8')).split('\n').filter(Boolean);
    expect(lines.length).toBeGreaterThanOrEqual(700);
    for (const l of lines.slice(0, 50)) expect(JSON.parse(l)).toMatchObject({ id: expect.stringMatching(/^idea-\d{4}$/), brief: expect.any(String) });
    const r = parseRecipe('omnichannel-inbox', await fs.readFile(path.join(fx.cfg.repoRoot, 'knowledge', 'recipes', 'omnichannel-inbox.md'), 'utf8'));
    expect(r.title).toBe('Omnichannel inbox');
    expect(r.intents).toContain('omnichannel');
    expect(r.intents).not.toMatch(/es:/);
  });

  it('keyword search finds a few ranked matches, never the whole library', async () => {
    const en = await studio.knowledge.search(OWNER_ACTOR, { query: 'calls answered by a voice agent' });
    expect(en.ideas.length).toBeGreaterThan(0);
    expect(en.ideas.length).toBeLessThanOrEqual(3);
    expect(en.recipes.map((r) => r.name)).toContain('calls-answered');
    const es = await studio.knowledge.search(OWNER_ACTOR, { query: 'omnichannel 24/7 agent', limit: 5 });
    expect(es.recipes.map((r) => r.name)).toContain('omnichannel-inbox');
    expect(es.ideas.length).toBeLessThanOrEqual(5);
    const big = await studio.knowledge.search(OWNER_ACTOR, { query: 'product demo', limit: 99 });
    expect(big.ideas.length).toBeLessThanOrEqual(5);
    // filters
    const hooks = await studio.knowledge.search(OWNER_ACTOR, { query: 'big number', category: 'hook', format: '9:16', max_duration: 6, limit: 5 });
    for (const i of hooks.ideas) {
      expect(i.category).toBe('hook');
      expect(i.formats).toContain('9:16');
      expect(i.duration[0]).toBeLessThanOrEqual(6);
    }
  });

  it('explains bad input', async () => {
    await expect(studio.knowledge.search(OWNER_ACTOR, { query: 'the a' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(studio.knowledge.search(OWNER_ACTOR, { query: 'hook', category: 'nope' })).rejects.toThrow(/one of hook, product/);
    await expect(studio.knowledge.recipe(OWNER_ACTOR, 'omnichannel')).rejects.toThrow(/did you mean omnichannel-inbox/);
    await expect(studio.knowledge.getIdeas(OWNER_ACTOR, ['idea-9999'])).rejects.toMatchObject({ statusCode: 404 });
  });

  it('records searches in the idea vault, a search with no match as a gap, personal data removed', async () => {
    await studio.knowledge.search(OWNER_ACTOR, { query: 'testimonial card', request: 'quiero un testimonio, escríbeme a ana@correo.com o al 3104829911' });
    await studio.knowledge.search(OWNER_ACTOR, { query: 'zzqx wqvv' }).catch(() => undefined);
    const v = await studio.scenes.vault.read();
    const hit = v.find((e) => e.tool === 'search_ideas' && (e.params as { query: string }).query === 'testimonial card')!;
    expect(hit.request).not.toContain('ana@correo.com');
    expect(hit.request).not.toContain('3104829911');
    expect((hit.params as { gap: boolean }).gap).toBe(false);
    const gap = v.find((e) => e.tool === 'search_ideas' && (e.params as { query: string }).query === 'zzqx wqvv')!;
    expect((gap.params as { gap: boolean }).gap).toBe(true);
  });

  it('is rate limited per token', async () => {
    const s2 = new Studio({ ...fx.cfg, sceneLimits: { ...fx.cfg.sceneLimits, search_ideas: 2 } });
    const a = mcpActorFor(fx.cfg, { token: 'knowledge-token-0123456789' });
    await s2.knowledge.search(a, { query: 'logo reveal' });
    await s2.knowledge.search(a, { query: 'logo reveal' });
    await expect(s2.knowledge.search(a, { query: 'logo reveal' })).rejects.toMatchObject({ statusCode: 429 });
    await s2.close();
  });

  it('MCP and REST doors', async () => {
    const [x, y] = InMemoryTransport.createLinkedPair();
    await createMcpServer(studio).connect(x);
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(y);
    const prompts = (await client.listPrompts()).prompts.map((p) => p.name);
    expect(prompts).toEqual(expect.arrayContaining(['edit_video', 'support_takes', 'make_promo', 'class_video']));
    const pr = await client.getPrompt({ name: 'support_takes', arguments: { id: 'p1', stretches: '4,10-12,10' } });
    const ptext = (pr.messages[0]!.content as { text: string }).text;
    expect(ptext).toContain('seconds,frames');
    expect(ptext).toContain('scene_brief');
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['list_recipes', 'get_recipe', 'list_ideas', 'get_idea', 'search_ideas']));
    const cat = JSON.parse(text(await client.callTool({ name: 'list_recipes', arguments: {} })));
    expect(cat.length).toBeGreaterThanOrEqual(50);
    expect(cat[0]).toEqual({ name: expect.any(String), title: expect.any(String), summary: expect.any(String), duration: expect.any(String) });
    const two = JSON.parse(text(await client.callTool({ name: 'get_recipe', arguments: { names: ['booking-flow', 'end-card-cta'] } })));
    expect(two.recipes.map((x: { name: string }) => x.name)).toEqual(['booking-flow', 'end-card-cta']);
    const r = JSON.parse(text(await client.callTool({ name: 'search_ideas', arguments: { query: 'booking flow for a clinic' } })));
    expect(r.recipes.map((x: { name: string }) => x.name)).toContain('booking-flow');
    const g = JSON.parse(text(await client.callTool({ name: 'get_recipe', arguments: { name: 'booking-flow' } })));
    expect(g.recipes[0].recipe).toContain('## Beats');
    await client.close();
    const { app, close } = await buildApp(studio);
    const res = (await app.inject({ url: '/api/knowledge/ideas?q=countdown&limit=2' })).json();
    expect(res.ideas.length).toBeLessThanOrEqual(2);
    expect((await app.inject({ url: '/api/knowledge/recipes/countdown' })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/knowledge/recipes' })).json().length).toBeGreaterThanOrEqual(50);
    expect((await app.inject({ url: '/api/knowledge/catalog?category=loop&page_size=5' })).json().ideas).toHaveLength(5);
    expect((await app.inject({ url: '/api/knowledge/ideas/idea-0001,idea-0002' })).json().ideas).toHaveLength(2);
    // the raw library is not served by any route
    for (const u of ['/knowledge/ideas/ideas.jsonl', '/media/knowledge/ideas/ideas.jsonl', '/api/knowledge/ideas.jsonl', '/api/knowledge/recipes/..%2Fideas%2Fideas.jsonl']) {
      const t = await app.inject({ url: u });
      expect(t.body).not.toContain('"brief"');
    }
    await close();
  });

  it('browses the idea catalogue a page at a time and opens several ideas', async () => {
    const p1 = await studio.knowledge.listIdeas(OWNER_ACTOR, { category: 'hook', page: 1, page_size: 20 });
    expect(p1.categories.hook).toBeGreaterThan(20);
    expect(p1.ideas).toHaveLength(20);
    expect(p1.pages).toBe(Math.ceil(p1.categories.hook! / 20));
    for (const i of p1.ideas) {
      expect(i.category).toBe('hook');
      expect(i.summary.length).toBeLessThanOrEqual(160);
      expect(i).not.toHaveProperty('brief');
    }
    const big = await studio.knowledge.listIdeas(OWNER_ACTOR, { page_size: 999 });
    expect(big.ideas.length).toBeLessThanOrEqual(50);
    const got = await studio.knowledge.getIdeas(OWNER_ACTOR, [p1.ideas[0]!.id, p1.ideas[1]!.id, 'idea-9999']);
    expect(got.ideas).toHaveLength(2);
    expect(got.missing).toEqual(['idea-9999']);
    expect(got.ideas[0]!.brief.length).toBeGreaterThan(50);
    // combining recipes is recorded (which ones go together)
    await studio.knowledge.getRecipes(OWNER_ACTOR, ['kinetic-hook', 'stat-punch']);
    const v = await studio.scenes.vault.read();
    expect(v.some((e) => e.tool === 'get_recipe' && JSON.stringify(e.params).includes('kinetic-hook') && JSON.stringify(e.params).includes('stat-punch'))).toBe(true);
    expect(v.some((e) => e.tool === 'get_idea')).toBe(true);
  });

  it('words(): accents and case folded', () => {
    expect(words('Clínica ÁGIL, 24/7!')).toEqual(['clinica', 'agil', '24/7']);
  });
});

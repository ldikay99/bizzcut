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
    expect(r.intents).toContain('omnicanal');
  });

  it('finds a few ranked matches in English or Spanish, never the whole library', async () => {
    const en = await studio.knowledge.search(OWNER_ACTOR, { query: 'calls answered by a voice agent' });
    expect(en.ideas.length).toBeGreaterThan(0);
    expect(en.ideas.length).toBeLessThanOrEqual(3);
    expect(en.recipes.map((r) => r.name)).toContain('calls-answered');
    const es = await studio.knowledge.search(OWNER_ACTOR, { query: 'agente omnicanal 24/7 para una clínica', limit: 5 });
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
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['search_ideas', 'get_recipe']));
    const r = JSON.parse(text(await client.callTool({ name: 'search_ideas', arguments: { query: 'booking flow for a clinic' } })));
    expect(r.recipes.map((x: { name: string }) => x.name)).toContain('booking-flow');
    const g = JSON.parse(text(await client.callTool({ name: 'get_recipe', arguments: { name: 'booking-flow' } })));
    expect(g.recipe).toContain('## Beats');
    await client.close();
    const { app, close } = await buildApp(studio);
    const res = (await app.inject({ url: '/api/knowledge/ideas?q=countdown&limit=2' })).json();
    expect(res.ideas.length).toBeLessThanOrEqual(2);
    expect((await app.inject({ url: '/api/knowledge/recipes/countdown' })).statusCode).toBe(200);
    // the raw library is not served by any route
    for (const u of ['/knowledge/ideas/ideas.jsonl', '/media/knowledge/ideas/ideas.jsonl', '/api/knowledge/ideas.jsonl', '/api/knowledge/recipes/..%2Fideas%2Fideas.jsonl']) {
      const t = await app.inject({ url: u });
      expect(t.body).not.toContain('"brief"');
    }
    await close();
  });

  it('words(): accents and case folded', () => {
    expect(words('Clínica ÁGIL, 24/7!')).toEqual(['clinica', 'agil', '24/7']);
  });
});

// The product's own knowledge for AI clients (docs/VISION.md 5-6): the idea library (knowledge/ideas/ideas.jsonl) and
// the recipe library (knowledge/recipes/*.md). Minimum disclosure: a search returns a few ranked matches, one recipe
// is read at a time, both are rate limited per token, and the whole library is never served. Every search goes to the
// idea vault with what was asked and what was found; a search with no match is recorded as a gap in the catalogue.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Actor } from './scope.js';
import type { Studio } from './studio.js';
import { redact } from './scenes.js';
import { HttpError } from '../types.js';

export interface Idea {
  id: string;
  title: string;
  category: string;
  intents: string[];
  formats: string[];
  duration: [number, number];
  brief: string;
  uses: string[];
  sound_events: string[];
  tags: string[];
}

interface Recipe {
  name: string;
  title: string;
  summary: string;
  intents: string;
  duration: string;
  text: string;
}

export const IDEA_CATEGORIES = ['hook', 'product', 'explainer', 'data', 'social-proof', 'process', 'transition', 'overlay', 'background', 'end-card', 'class-screen', 'loop', 'typography', '3d-depth'] as const;
export const MAX_RESULTS = 5;
/** ideas per page of list_ideas */
export const PAGE_MAX = 50;

/** the first sentence of a brief, at most 160 characters */
export function oneLine(t: string): string {
  const first = t.split(/(?<=[.!?])\s/)[0]!.trim();
  return first.length > 160 ? first.slice(0, 157).replace(/\s+\S*$/, '') + '...' : first;
}

/** lower case, accents folded, words of 2+ letters */
export function words(s: string): string[] {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9/:]+/)
    .filter((w) => w.length > 1);
}

const STOP = new Set(['the', 'and', 'for', 'with', 'video', 'of', 'to', 'in', 'on', 'an', 'a', 'my', 'our', 'that', 'this', 'some']);

export function parseRecipe(name: string, md: string): Recipe {
  const title = (md.match(/^#\s+(.+)$/m)?.[1] ?? name).trim();
  const summary = md.split(/\n## /)[0]!.replace(/^#.*$/m, '').trim().replace(/\s+/g, ' ');
  const section = (h: string) => md.match(new RegExp(`\\n## ${h}[^\\n]*\\n([\\s\\S]*?)(?=\\n## |$)`))?.[1]?.trim() ?? '';
  return { name, title, summary, intents: section('Intent').replace(/\s+/g, ' '), duration: section('Duration').replace(/\s+/g, ' '), text: md };
}


/** weight of a match by field: what the user would say > the name > technique tags > the description */
const FIELD_W = { intents: 3, title: 2, tags: 1.5, body: 1 } as const;
type Fields = Record<keyof typeof FIELD_W, Set<string>>;
const MIN_SCORE = 3;

function fieldsOf(intents: string, title: string, tags: string, body: string): Fields {
  return { intents: new Set(words(intents)), title: new Set(words(title)), tags: new Set(words(tags)), body: new Set(words(body)) };
}

/** inverse document frequency of every word of the documents */
function idfOf(docs: Fields[]): Map<string, number> {
  const df = new Map<string, number>();
  for (const d of docs) for (const w of new Set([...d.intents, ...d.title, ...d.tags, ...d.body])) df.set(w, (df.get(w) ?? 0) + 1);
  const n = docs.length;
  return new Map([...df].map(([w, c]) => [w, Math.log(1 + n / c)]));
}

/** sum over the concepts of the best form's idf x field weight (a near form counts half: plurals like "clinicas", at most 2 letters apart) */
function rank(concepts: string[][], f: Fields, idf: Map<string, number>): number {
  let total = 0;
  for (const forms of concepts) {
    let best = 0;
    for (const w of forms) {
      for (const k of Object.keys(FIELD_W) as (keyof typeof FIELD_W)[]) {
        const set = f[k];
        let m = set.has(w) ? 1 : 0;
        let form = w;
        if (!m && w.length > 4) for (const x of set) if (Math.abs(x.length - w.length) <= 2 && x.length > 3 && (x.startsWith(w) || w.startsWith(x))) { m = 0.5; form = x; break; }
        if (m) best = Math.max(best, m * FIELD_W[k] * (idf.get(form) ?? idf.get(w) ?? 1));
      }
    }
    total += best;
  }
  return total;
}

export class KnowledgeService {
  private ideas: Idea[] | null = null;
  private recipes: Map<string, Recipe> | null = null;
  private iIdx: { docs: { i: Idea; fields: Fields }[]; idf: Map<string, number> } | null = null;
  private rIdx: { docs: { r: Recipe; fields: Fields }[]; idf: Map<string, number> } | null = null;

  private async ideaIndex() {
    if (this.iIdx) return this.iIdx;
    const docs = (await this.loadIdeas()).map((i) => ({ i, fields: fieldsOf(i.intents.join(' '), `${i.title} ${i.category}`, i.tags.join(' '), i.brief) }));
    return (this.iIdx = { docs, idf: idfOf(docs.map((d) => d.fields)) });
  }

  private async recipeIndex() {
    if (this.rIdx) return this.rIdx;
    const docs = [...(await this.loadRecipes()).values()].map((r) => ({ r, fields: fieldsOf(r.intents, `${r.name.replace(/-/g, ' ')} ${r.title}`, '', r.summary) }));
    return (this.rIdx = { docs, idf: idfOf(docs.map((d) => d.fields)) });
  }

  constructor(private studio: Studio) {}

  private get root() {
    return path.join(this.studio.cfg.repoRoot, 'knowledge');
  }

  private async loadIdeas(): Promise<Idea[]> {
    if (this.ideas) return this.ideas;
    const text = await fs.readFile(path.join(this.root, 'ideas', 'ideas.jsonl'), 'utf8').catch(() => '');
    this.ideas = text.split('\n').filter(Boolean).map((l) => JSON.parse(l) as Idea);
    return this.ideas;
  }

  private async loadRecipes(): Promise<Map<string, Recipe>> {
    if (this.recipes) return this.recipes;
    const dir = path.join(this.root, 'recipes');
    const map = new Map<string, Recipe>();
    for (const f of (await fs.readdir(dir).catch(() => [] as string[])).sort()) {
      if (!f.endsWith('.md') || f === 'README.md') continue;
      const name = f.slice(0, -3);
      map.set(name, parseRecipe(name, await fs.readFile(path.join(dir, f), 'utf8')));
    }
    this.recipes = map;
    return map;
  }

  /**
   * The best few ideas and recipes for what the user wants. Filters: category, format ("9:16"), max_duration (s).
   * `request` (optional) is the user's own words, kept in the idea vault without personal data.
   */
  async search(
    actor: Actor,
    o: { query: string; category?: string; format?: string; max_duration?: number; limit?: number; request?: string },
  ): Promise<{ ideas: Omit<Idea, 'tags'>[]; recipes: { name: string; title: string; summary: string; duration: string }[]; note?: string }> {
    await this.studio.scenes.gate(actor, 'search_ideas');
    const q0 = [...new Set(words(o.query ?? '').filter((w) => !STOP.has(w)))];
    if (!q0.length) throw new HttpError(400, 'query: English keywords of what to show (e.g. "product demo", "hook big number"); or browse list_recipes / list_ideas');
    if (o.category && !(IDEA_CATEGORIES as readonly string[]).includes(o.category)) {
      throw new HttpError(400, `category: one of ${IDEA_CATEGORIES.join(', ')}`);
    }
    // each word scores by its rarity in the library (TF-IDF style): "number" or "testimonial" weigh more than words most
    // entries contain ("product", "hook"). Queries are English keywords: the client AI translates the user's words.
    const concepts = q0.map((w) => [w]);
    const limit = Math.max(1, Math.min(MAX_RESULTS, Math.round(o.limit ?? 3)));
    const idx = await this.ideaIndex();
    const ideas = idx.docs
      .filter(({ i }) => (!o.category || i.category === o.category) && (!o.format || i.formats.includes(o.format)) && (!o.max_duration || i.duration[0] <= o.max_duration))
      .map((d) => ({ i: d.i, s: rank(concepts, d.fields, idx.idf) }))
      .filter((x) => x.s >= MIN_SCORE)
      .sort((a, b) => b.s - a.s || a.i.id.localeCompare(b.i.id))
      .slice(0, limit)
      .map(({ i }) => ({ id: i.id, title: i.title, category: i.category, intents: i.intents, formats: i.formats, duration: i.duration, brief: i.brief, uses: i.uses, sound_events: i.sound_events }));
    const ridx = await this.recipeIndex();
    const recipes = ridx.docs
      .map((d) => ({ r: d.r, s: rank(concepts, d.fields, ridx.idf) }))
      .filter((x) => x.s >= MIN_SCORE)
      .sort((a, b) => b.s - a.s || a.r.name.localeCompare(b.r.name))
      .slice(0, Math.min(3, limit))
      .map(({ r }) => ({ name: r.name, title: r.title, summary: r.summary, duration: r.duration }));
    await this.studio.scenes.vault.write({
      time: new Date().toISOString(),
      tenant: actor.owner,
      actor: actor.key ?? (actor.kind === 'owner' ? 'owner' : 'mcp'),
      kind: actor.kind,
      tool: 'search_ideas',
      ok: true,
      params: { query: redact(o.query), category: o.category, format: o.format, max_duration: o.max_duration, found: ideas.map((i) => i.id), recipes: recipes.map((r) => r.name), gap: !ideas.length && !recipes.length },
      ...(o.request ? { request: redact(String(o.request)).slice(0, 2000) } : {}),
    });
    return { ideas, recipes, ...(!ideas.length && !recipes.length ? { note: 'nothing matched: describe it with other words, or design it from the scene guide (get_scene_guide)' } : {}) };
  }

  /** The recipe catalogue: name, title and one-line summary of every recipe (the client AI picks, then get_recipe). */
  async listRecipes(actor: Actor) {
    await this.studio.scenes.gate(actor, 'list_recipes');
    return [...(await this.loadRecipes()).values()].map((r) => ({ name: r.name, title: r.title, summary: r.summary, duration: r.duration }));
  }

  /** The idea catalogue by category, a page at a time: id, title and a one-line summary (then get_idea). */
  async listIdeas(actor: Actor, o: { category?: string; page?: number; page_size?: number }) {
    await this.studio.scenes.gate(actor, 'list_ideas');
    if (o.category && !(IDEA_CATEGORIES as readonly string[]).includes(o.category)) throw new HttpError(400, `category: one of ${IDEA_CATEGORIES.join(', ')}`);
    const all = await this.loadIdeas();
    const counts = Object.fromEntries(IDEA_CATEGORIES.map((c) => [c, all.filter((i) => i.category === c).length]));
    const list = o.category ? all.filter((i) => i.category === o.category) : all;
    const size = Math.max(1, Math.min(PAGE_MAX, Math.round(o.page_size ?? PAGE_MAX)));
    const pages = Math.max(1, Math.ceil(list.length / size));
    const page = Math.max(1, Math.min(pages, Math.round(o.page ?? 1)));
    return {
      categories: counts,
      category: o.category ?? null,
      page,
      pages,
      ideas: list.slice((page - 1) * size, page * size).map((i) => ({ id: i.id, title: i.title, category: i.category, formats: i.formats, summary: oneLine(i.brief) })),
    };
  }

  /** Up to 5 ideas in full (to adapt one, or combine several). */
  async getIdeas(actor: Actor, ids: string[]) {
    await this.studio.scenes.gate(actor, 'get_idea');
    const want = [...new Set(ids.map(String))].slice(0, MAX_RESULTS);
    const all = await this.loadIdeas();
    const found = want.map((id) => all.find((i) => i.id === id)).filter((i): i is Idea => !!i);
    const missing = want.filter((id) => !found.some((i) => i.id === id));
    if (!found.length) throw new HttpError(404, `no idea ${missing.join(', ')}: ids look like idea-0042 (list_ideas)`);
    await this.studio.scenes.vault.write({ time: new Date().toISOString(), tenant: actor.owner, actor: actor.key ?? (actor.kind === 'owner' ? 'owner' : 'mcp'), kind: actor.kind, tool: 'get_idea', ok: true, params: { ids: found.map((i) => i.id) } });
    return { ideas: found.map(({ tags: _t, ...i }) => i), ...(missing.length ? { missing } : {}) };
  }

  /** One recipe in full (the design: beats, layout, motion, palette, sound events, variations, mistakes). */
  async getRecipes(actor: Actor, names: string[]): Promise<{ recipes: { name: string; recipe: string }[] }> {
    const want = [...new Set(names.map(String))].slice(0, 3);
    if (!want.length) throw new HttpError(400, 'names: one to three recipe names (list_recipes)');
    const out: { name: string; recipe: string }[] = [];
    for (const n of want) out.push(await this.recipe(actor, n, want.length > 1 ? want : undefined));
    return { recipes: out };
  }

  async recipe(actor: Actor, name: string, combined?: string[]): Promise<{ name: string; recipe: string }> {
    await this.studio.scenes.gate(actor, 'get_recipe');
    const r = (await this.loadRecipes()).get(String(name));
    if (!r) {
      const near = [...(await this.loadRecipes()).keys()].filter((k) => k.includes(String(name)) || String(name).includes(k)).slice(0, 5);
      throw new HttpError(404, `no recipe "${name}"${near.length ? `; did you mean ${near.join(', ')}?` : ''} (list_recipes has them all)`);
    }
    await this.studio.scenes.vault.write({ time: new Date().toISOString(), tenant: actor.owner, actor: actor.key ?? (actor.kind === 'owner' ? 'owner' : 'mcp'), kind: actor.kind, tool: 'get_recipe', ok: true, template: r.name, ...(combined ? { params: { combined } } : {}) });
    return { name: r.name, recipe: r.text };
  }
}

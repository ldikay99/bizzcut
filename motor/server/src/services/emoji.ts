// Our own emoji and sticker library (docs/EMOJI.md): library/emoji/catalog.json (name, category, keywords, default
// colours) and draw.json (the drawing of each item in two styles, made by tools/emoji/build.py). Minimum disclosure:
// AI clients browse categories and pages of names, or search a few at a time by keyword, and get small PNG previews
// (rendered by the engine, cached); the drawings go only to the editor's live preview, a few per request, and to
// built scenes as the inline SVG of the items a scene uses. The generator and the full set are never served.
import { existsSync, readFileSync, promises as fs } from 'node:fs';
import path from 'node:path';
import type { Actor } from './scope.js';
import type { Studio } from './studio.js';
import { HttpError } from '../types.js';
import { redact } from './scenes.js';
import { absoluteUrl, signPath } from './signed.js';
import { SERVER_DIR } from '../config.js';

export const EMOJI_STYLES = ['volume', 'flat'] as const;
export type EmojiStyle = (typeof EMOJI_STYLES)[number];
export const EMOJI_ANIMS = ['pop', 'bounce', 'wiggle', 'float', 'spin-in', 'burst', 'none'] as const;
/** names per page of list_emojis */
export const EMOJI_PAGE_MAX = 40;
/** results per search_emojis */
export const EMOJI_SEARCH_MAX = 8;
/** drawings per request of the editor's preview */
export const EMOJI_DRAW_MAX = 24;
export const PREVIEW_SIZES = [64, 128, 256] as const;

export interface EmojiItem {
  name: string;
  category: string;
  keywords: string[];
  colors: { p: string; s: string; a: string };
}
type Node = { d: string; f?: unknown; s?: string; w?: number; o?: number; c?: number };
interface Library {
  categories: Record<string, string>;
  items: EmojiItem[];
  byName: Map<string, EmojiItem>;
}

const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const words = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1);

const libs = new Map<string, Library>();
const draws = new Map<string, Record<string, Record<EmojiStyle, Node[]>>>();

/** the library folder: the repository's, else the one next to this server's code */
function root(repoRoot: string = CODE_ROOT) {
  const own = path.join(repoRoot, 'library', 'emoji');
  return existsSync(path.join(own, 'catalog.json')) ? own : path.join(CODE_ROOT, 'library', 'emoji');
}
const CODE_ROOT = path.resolve(SERVER_DIR, '..');

/** the catalogue (read once, synchronously: validation of an emoji param needs it at hand) */
export function emojiLibrary(repoRoot: string = CODE_ROOT): Library {
  let lib = libs.get(repoRoot);
  if (lib) return lib;
  const file = path.join(root(repoRoot), 'catalog.json');
  const raw = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { categories: Record<string, string>; items: EmojiItem[] }) : { categories: {}, items: [] };
  lib = { categories: raw.categories, items: raw.items, byName: new Map(raw.items.map((i) => [i.name, i])) };
  libs.set(repoRoot, lib);
  return lib;
}

function drawData(repoRoot: string) {
  let d = draws.get(repoRoot);
  if (d) return d;
  const file = path.join(root(repoRoot), 'draw.json');
  d = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, Record<EmojiStyle, Node[]>>) : {};
  draws.set(repoRoot, d);
  return d;
}

/** relevance of an item for query words: the name > a keyword > a near form (plurals, -ing) > a part of a word */
function score(it: EmojiItem, q: string[]): number {
  const name = it.name.split('-');
  const keys = it.keywords.flatMap((k) => words(k));
  let total = 0;
  const stem = (x: string) => x.replace(/(es|s)$/, '');
  for (const w of q) {
    let best = 0;
    if (it.name === w || (name.length === 1 && stem(name[0]!) === stem(w))) best = 5;
    else if (name.includes(w)) best = 4;
    else if (name.some((n) => stem(n) === stem(w))) best = 3.5;
    else if (keys.includes(w)) best = 3;
    else if (w.length > 3 && [...name, ...keys].some((k) => k.length > 3 && (k.startsWith(w) || w.startsWith(k)) && Math.abs(k.length - w.length) <= 3)) best = 1.5;
    else if (w.length > 3 && it.category.includes(w)) best = 1;
    total += best;
  }
  return total;
}

/** closest names (did you mean) */
export function nearEmojis(repoRoot: string | undefined, name: string, n = 5): string[] {
  const lib = emojiLibrary(repoRoot);
  const q = words(name.replace(/-/g, ' '));
  const ranked = lib.items.map((i) => ({ i, s: score(i, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.i.name.length - b.i.name.length || a.i.name.localeCompare(b.i.name));
  return ranked.slice(0, n).map((x) => x.i.name);
}

/** an emoji param value: the name when it is in the library, else an error with suggestions */
export function checkEmojiName(repoRoot: string | undefined, value: unknown): { value?: string; error?: string; hint?: string } {
  const s = String(value ?? '').trim().toLowerCase();
  const lib = emojiLibrary(repoRoot);
  if (lib.byName.has(s)) return { value: s };
  const near = nearEmojis(repoRoot, s);
  return {
    error: `"${String(value)}" is not in the emoji library${near.length ? `; did you mean ${near.map((n) => `"${n}"`).join(', ')}?` : ''}`,
    hint: 'search_emojis {query: "heart"} (English keywords) or list_emojis {category} for the names',
  };
}

export class EmojiService {
  constructor(private studio: Studio) {}

  private get repo() {
    return this.studio.cfg.repoRoot;
  }

  /** connected models are rate limited per token; the owner's editor browses freely */
  private async gate(actor: Actor, tool: string) {
    if (actor.kind !== 'owner') await this.studio.scenes.gate(actor, tool);
  }

  /** the URL of an item's small PNG preview (REST, behind the API token; MCP answers carry signed links) */
  previewPath(name: string, style: EmojiStyle = 'volume', size = 128): string {
    return `/api/emoji-previews/${name}.${style}.${size}.png`;
  }

  /** a signed, absolute preview link (1 h) for clients whose token does not open REST (MCP-only tokens) */
  previewLink(name: string, style: EmojiStyle = 'volume', size = 128): string {
    return absoluteUrl(this.studio.cfg, signPath(this.studio.cfg, this.previewPath(name, style, size), 'get').path);
  }

  /** categories with counts, then one page of names with their keywords */
  async list(actor: Actor, o: { category?: string; page?: number; page_size?: number } = {}) {
    await this.gate(actor, 'list_emojis');
    const lib = emojiLibrary(this.repo);
    if (o.category && !(o.category in lib.categories)) throw new HttpError(400, `category: one of ${Object.keys(lib.categories).join(', ')}`);
    const counts = Object.fromEntries(Object.entries(lib.categories).map(([c, about]) => [c, { about, count: lib.items.filter((i) => i.category === c).length }]));
    const list = o.category ? lib.items.filter((i) => i.category === o.category) : lib.items;
    const size = Math.max(1, Math.min(EMOJI_PAGE_MAX, Math.round(o.page_size ?? EMOJI_PAGE_MAX)));
    const pages = Math.max(1, Math.ceil(list.length / size));
    const page = Math.max(1, Math.min(pages, Math.round(o.page ?? 1)));
    return {
      total: lib.items.length,
      styles: EMOJI_STYLES,
      categories: counts,
      category: o.category ?? null,
      page,
      pages,
      items: list.slice((page - 1) * size, page * size).map((i) => ({ name: i.name, category: i.category, keywords: i.keywords.slice(0, 6) })),
    };
  }

  /** the best few items for English keywords (the client AI translates the user's words) */
  async search(actor: Actor, o: { query: string; category?: string; style?: string; limit?: number }, link: (name: string, style: EmojiStyle) => string = (n, s) => this.previewPath(n, s)) {
    await this.gate(actor, 'search_emojis');
    const lib = emojiLibrary(this.repo);
    const q = [...new Set(words(String(o.query ?? '')))];
    if (!q.length) throw new HttpError(400, 'query: English keywords of the emoji, e.g. "heart", "money", "thumbs up", "tooth"');
    if (o.category && !(o.category in lib.categories)) throw new HttpError(400, `category: one of ${Object.keys(lib.categories).join(', ')}`);
    const style: EmojiStyle = o.style === 'flat' ? 'flat' : 'volume';
    const limit = Math.max(1, Math.min(EMOJI_SEARCH_MAX, Math.round(o.limit ?? 5)));
    const found = lib.items
      .filter((i) => !o.category || i.category === o.category)
      .map((i) => ({ i, s: score(i, q) }))
      .filter((x) => x.s >= 1.5)
      .sort((a, b) => b.s - a.s || a.i.name.length - b.i.name.length || a.i.name.localeCompare(b.i.name))
      .slice(0, limit)
      .map(({ i }) => ({ name: i.name, category: i.category, keywords: i.keywords.slice(0, 6), preview: link(i.name, style) }));
    await this.studio.scenes.vault.write({
      time: new Date().toISOString(),
      tenant: actor.owner,
      actor: actor.key ?? (actor.kind === 'owner' ? 'owner' : 'mcp'),
      kind: actor.kind,
      tool: 'search_emojis',
      ok: true,
      params: { query: redact(String(o.query)), category: o.category, found: found.map((f) => f.name), gap: !found.length },
    });
    return {
      style,
      items: found,
      use: 'edit_clips add {fx: "emoji", params: {name, style: "volume" | "flat", anim: "pop" | "bounce" | "wiggle" | "float" | "spin-in" | "burst" | "none", size, anchor, color (brand primary)}}',
      ...(!found.length ? { note: 'nothing matched: try other English words (one concept per word), or browse list_emojis {category}' } : {}),
    };
  }

  /** drawings for the editor's live preview, a few at a time */
  draw(names: string[]) {
    const want = [...new Set(names.map((n) => String(n).trim().toLowerCase()).filter((n) => NAME_RE.test(n)))].slice(0, EMOJI_DRAW_MAX);
    const lib = emojiLibrary(this.repo);
    const d = drawData(this.repo);
    return {
      items: want
        .filter((n) => lib.byName.has(n) && d[n])
        .map((n) => ({ name: n, colors: lib.byName.get(n)!.colors, flat: d[n]!.flat, volume: d[n]!.volume })),
    };
  }

  /** the PNG preview file of an item (rendered once by the engine, then cached under the state dir) */
  async preview(name: string, style: string, size: number): Promise<string> {
    const lib = emojiLibrary(this.repo);
    if (!lib.byName.has(name)) throw new HttpError(404, `no emoji "${name}"${nearEmojis(this.repo, name, 3).length ? `; did you mean ${nearEmojis(this.repo, name, 3).join(', ')}?` : ''}`);
    const st: EmojiStyle = style === 'flat' ? 'flat' : 'volume';
    const sz = (PREVIEW_SIZES as readonly number[]).includes(size) ? size : 128;
    const dir = path.join(this.studio.cfg.stateDir, 'cache', 'emoji');
    const file = path.join(dir, `${name}.${st}.${sz}.png`);
    if (existsSync(file)) return file;
    await fs.mkdir(dir, { recursive: true });
    const r = await this.studio.engine.run('emoji', ['previews', dir, '--names', name, '--style', st, '--size', String(sz)], { json: false });
    if (!existsSync(file)) throw new HttpError(500, `could not draw the preview of "${name}"${r.error ? `: ${r.error}` : ''}`);
    return file;
  }

  /**
   * Inline SVG of the items a scene uses, colours resolved (the brand's or the scene palette's when asked):
   * key `${name}.${style}` -> svg. Unknown names are left out (the kit draws nothing for them).
   */
  sceneSvgs(uses: { name: string; style?: string; colors?: Partial<Record<'p' | 's' | 'a', string>> }[]): Record<string, string> {
    const lib = emojiLibrary(this.repo);
    const d = drawData(this.repo);
    const out: Record<string, string> = {};
    let k = 0;
    for (const u of uses.slice(0, 24)) {
      const it = lib.byName.get(u.name);
      if (!it || !d[u.name]) continue;
      const st: EmojiStyle = u.style === 'flat' ? 'flat' : 'volume';
      const cols = { ...it.colors, ...Object.fromEntries(Object.entries(u.colors ?? {}).filter(([, v]) => /^#[0-9a-f]{6}$/i.test(String(v)))) };
      out[`${u.name}.${st}`] = emojiSvg(d[u.name]![st], cols, `e${k++}`);
    }
    return out;
  }
}

const INK = '#2B2320';

/** a colour token -> #RRGGBB (studio/emoji.py resolve) */
export function resolveToken(tok: string, cols: Record<string, string>): string {
  const m = /^(#[0-9a-fA-F]{6}|[psakw])([+-]\d+)?$/.exec(tok);
  const b = m ? m[1]! : 'k';
  const hex = b === 'k' ? INK : b === 'w' ? '#FFFFFF' : b.startsWith('#') ? b : (cols[b] ?? INK);
  const base = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const k = m?.[2] ? parseInt(m[2], 10) : 0;
  const v = k > 0 ? base.map((c) => c + ((255 - c) * k) / 100) : k < 0 ? base.map((c) => c * (1 + k / 100)) : base;
  return '#' + v.map((c) => Math.floor(c + 0.5).toString(16).padStart(2, '0')).join('').toUpperCase();
}

type Grad = { t: 'l' | 'r'; x: number[]; s: [number, string, number][] };

/** an SVG document of one drawing (tools/emoji/kit.py svg), ids prefixed by uid so several can share a page */
export function emojiSvg(nodes: Node[], cols: Record<string, string>, uid: string): string {
  const defs: string[] = [];
  const body: string[] = [];
  const paint = (v: unknown, i: number): string => {
    if (typeof v === 'string') return resolveToken(v, cols);
    const g = v as Grad;
    const id = `${uid}g${i}`;
    const st = g.s.map(([o, c, a]) => `<stop offset="${o}" stop-color="${resolveToken(c, cols)}"${a < 1 ? ` stop-opacity="${a}"` : ''}/>`).join('');
    const x = g.x;
    if (g.t === 'l') defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x[0]}" y1="${x[1]}" x2="${x[2]}" y2="${x[3]}">${st}</linearGradient>`);
    else {
      const ell = Math.abs(x[3]! - x[2]!) > 1e-6;
      defs.push(
        `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${ell ? 0 : x[0]}" cy="${ell ? 0 : x[1]}" r="${x[2]}"${ell ? ` gradientTransform="translate(${x[0]} ${x[1]}) scale(1 ${+(x[3]! / x[2]!).toFixed(4)})"` : ''}>${st}</radialGradient>`,
      );
    }
    return `url(#${id})`;
  };
  const clips = new Map<number, string>();
  nodes.forEach((n) => {
    if (n.c !== undefined && !clips.has(n.c)) {
      const id = `${uid}c${n.c}`;
      clips.set(n.c, id);
      defs.push(`<clipPath id="${id}"><path d="${nodes[n.c]!.d}" clip-rule="evenodd"/></clipPath>`);
    }
  });
  nodes.forEach((n, i) => {
    if (n.f === undefined && n.s === undefined) return;
    let a = `<path d="${n.d}"`;
    if (n.f !== undefined) a += ` fill="${paint(n.f, i)}" fill-rule="evenodd"`;
    else a += ` fill="none" stroke="${paint(n.s, i)}" stroke-width="${n.w}" stroke-linecap="round" stroke-linejoin="round"`;
    if (n.o !== undefined) a += ` opacity="${n.o}"`;
    if (n.c !== undefined) a += ` clip-path="url(#${clips.get(n.c)})"`;
    body.push(a + '/>');
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${body.join('')}</svg>`;
}

/**
 * The items a scene uses: emoji('<name>', {style: 'flat', tint: 'accent'}) literals in its scene.js, and the values of
 * params marked "emoji": true in template.json (with that param's "style" / "tint" when given). tint = a palette
 * colour (accent, accent2, ok, ink) that recolours the item's main colour.
 */
export function sceneEmojiUses(
  source: string,
  schema: Record<string, { emoji?: boolean; style?: string; tint?: string } | undefined>,
  params: Record<string, unknown>,
  colors: Record<string, string>,
): { name: string; style?: string; colors?: { p?: string } }[] {
  const out = new Map<string, { name: string; style?: string; colors?: { p?: string } }>();
  const add = (name: string, style?: string, tint?: string) => {
    if (!NAME_RE.test(name)) return;
    const st = style === 'flat' ? 'flat' : 'volume';
    const p = tint && typeof colors[tint] === 'string' ? colors[tint] : undefined;
    out.set(`${name}.${st}`, { name, style: st, ...(p ? { colors: { p } } : {}) });
  };
  for (const m of source.matchAll(/\bemoji\(\s*['"]([a-z0-9-]+)['"]\s*(?:,\s*\{([^}]*)\})?/g)) {
    const o = m[2] ?? '';
    add(m[1]!, /style:\s*['"](flat|volume)['"]/.exec(o)?.[1], /tint:\s*['"](\w+)['"]/.exec(o)?.[1]);
  }
  for (const [k, spec] of Object.entries(schema)) {
    if (!spec?.emoji) continue;
    for (const v of ([] as unknown[]).concat(params[k] ?? [])) if (typeof v === 'string') add(v.trim().toLowerCase(), spec.style, spec.tint);
  }
  return [...out.values()];
}

const services = new WeakMap<Studio, EmojiService>();

/** the emoji service of a studio (kept beside it, so Studio itself does not change) */
export function emojis(studio: Studio): EmojiService {
  let s = services.get(studio);
  if (!s) services.set(studio, (s = new EmojiService(studio)));
  return s;
}

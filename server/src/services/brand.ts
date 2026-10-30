// Brand kit: the client states its brand once per project (name, palette, fonts, logo, tone, banned defaults, caption
// style, handle / CTA, language) and every scene, caption style and text clip made through the API reads it, so videos
// stop coming out in generic default colours and fonts.
//  - stored per project today (`<stem>.studio/brand.json`); every caller goes through `brandStore` (BrandStore) with the
//    owner and the project, so a per-user default (Phase 4 accounts) slots in behind `userDefault` without changing
//    the tools: a project's own kit wins, else the owner's default, else none;
//  - read by scene_brief (the brand goes in the brief) and build_scene (palette, fonts, app name, avatar initial as
//    defaults; params still win), by add ops of edit_clips / add_clip (fonts and colours of captions and text clips
//    left unset), and by check_edit (warnings, never errors, for clips and scenes that ignore it);
//  - a project's kit is reachable only through that project (scope.ts): another project's token gets a 404.
import path from 'node:path';
import type { Catalog, Clip, EffectSpec, Plan, ProjectRef } from '../types.js';
import { HttpError } from '../types.js';
import { readJson, toJsonText, writeFileAtomic } from '../util/fsx.js';
import { promises as fs } from 'node:fs';
import { checkFontValue, parseFontRef, userFontPath } from './fonts.js';
import { didYouMean, findSpec, presetsOf } from './fxcheck.js';
import { isEnabled } from './plan.js';
import { IMAGE_EXT } from './formats.js';
import { actorKey, redact } from './scenes.js';
import type { Actor } from './scope.js';
import type { Studio } from './studio.js';
import { presetStore } from './userPresets.js';

// ---------------------------------------------------------------------------------------------------------------
// the kit
// ---------------------------------------------------------------------------------------------------------------

export const PALETTE_KEYS = ['primary', 'secondary', 'accent', 'background', 'text'] as const;
export type PaletteKey = (typeof PALETTE_KEYS)[number];
export const LOGO_PLACEMENTS = ['top-left', 'top-right', 'top-center', 'bottom-left', 'bottom-right', 'bottom-center', 'end-card', 'none'] as const;

export interface BrandKit {
  version: 1;
  name?: string;
  palette?: Partial<Record<PaletteKey, string>>;
  /** font refs: a catalogue family ("Montserrat:800"), a bundled kind or a font of the project ("user:<name>") */
  fonts?: { display?: string; ui?: string };
  /** files of the project's assets (names in assets/): the logo, a light version (for dark backgrounds), a dark one */
  logo?: { asset?: string; light?: string; dark?: string; placement?: (typeof LOGO_PLACEMENTS)[number] };
  tone?: string[];
  banned?: string[];
  /** caption style preference: a captions preset id (catalog or "my-..."), a font, the accent of the word being said */
  captions?: { preset?: string; font?: string; accent?: string };
  handle?: string;
  cta?: string;
  /** the comment keyword of a call to action ("comment GUIDE") */
  keyword?: string;
  language?: string;
  updated?: string;
}

export interface BrandPlace {
  /** the tenant (scope.ts Actor.owner) */
  owner: string;
  project: ProjectRef;
}

/** Where kits are kept. Per project today; Phase 4 adds the owner's default behind `userDefault`. */
export interface BrandStore {
  get(where: BrandPlace): Promise<BrandKit | null>;
  put(where: BrandPlace, kit: BrandKit): Promise<BrandKit>;
  remove(where: BrandPlace): Promise<boolean>;
  /** the owner's default kit (accounts, Phase 4); null today */
  userDefault(owner: string): Promise<BrandKit | null>;
}

export const BRAND_FILE = 'brand.json';

class ProjectBrandStore implements BrandStore {
  private file(where: BrandPlace) {
    return path.join(where.project.dir, BRAND_FILE);
  }
  async get(where: BrandPlace): Promise<BrandKit | null> {
    const data = await readJson<BrandKit>(this.file(where)).catch(() => undefined);
    return data && typeof data === 'object' && !Array.isArray(data) ? { ...data, version: 1 } : null;
  }
  async put(where: BrandPlace, kit: BrandKit): Promise<BrandKit> {
    await writeFileAtomic(this.file(where), toJsonText(kit));
    return kit;
  }
  async remove(where: BrandPlace): Promise<boolean> {
    return fs
      .rm(this.file(where))
      .then(() => true)
      .catch(() => false);
  }
  async userDefault(): Promise<BrandKit | null> {
    return null;
  }
}

export let brandStore: BrandStore = new ProjectBrandStore();
/** Swap the store (a per-user store, tests). */
export function setBrandStore(s: BrandStore): void {
  brandStore = s;
}

/** The kit that applies to a project: its own, else the owner's default, else null. */
export async function brandFor(ref: ProjectRef, owner = 'owner'): Promise<{ kit: BrandKit | null; source: 'project' | 'user' | 'none' }> {
  const own = await brandStore.get({ owner, project: ref }).catch(() => null);
  if (own && !isEmpty(own)) return { kit: own, source: 'project' };
  const def = await brandStore.userDefault(owner).catch(() => null);
  return def && !isEmpty(def) ? { kit: def, source: 'user' } : { kit: null, source: 'none' };
}

const isEmpty = (k: BrandKit) => !Object.entries(k).some(([key, v]) => key !== 'version' && key !== 'updated' && v !== undefined && v !== null);

// ---------------------------------------------------------------------------------------------------------------
// colours
// ---------------------------------------------------------------------------------------------------------------

type RGB = [number, number, number];

/** "#abc" / "#AABBCC" -> "#AABBCC"; null for anything else (brand colours are opaque). */
export function brandHex(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  const m3 = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s);
  if (m3) return `#${m3[1]}${m3[1]}${m3[2]}${m3[2]}${m3[3]}${m3[3]}`.toUpperCase();
  return /^#[0-9a-f]{6}$/i.test(s) ? s.toUpperCase() : null;
}

/** any colour a clip param holds ("#RRGGBB", "#RRGGBBAA", "#RGB", white / black) -> RGB, or null */
function rgbOf(v: unknown): RGB | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  if (s === 'white') return [255, 255, 255];
  if (s === 'black') return [0, 0, 0];
  const h = brandHex(s) ?? (/^#[0-9a-f]{8}$/.test(s) ? s.slice(0, 7) : /^#[0-9a-f]{4}$/.test(s) ? brandHex(s.slice(0, 4)) : null);
  if (!h) return null;
  const n = parseInt(h.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** WCAG relative luminance, 0 (black) to 1 (white) */
export function luminance(c: RGB): number {
  const f = (x: number) => {
    const s = x / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}

/** WCAG contrast ratio of two colours (1 to 21) */
export function contrast(a: string, b: string): number {
  const x = rgbOf(a);
  const y = rgbOf(b);
  if (!x || !y) return 21;
  const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return Math.round(((hi! + 0.05) / (lo! + 0.05)) * 100) / 100;
}

function hsl([r, g, b]: RGB): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function fromHsl([h, s, l]: [number, number, number]): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return '#' + [f(0), f(8), f(4)].map((v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** white, black and greys go with any brand */
function neutral(c: RGB): boolean {
  const [, s, l] = hsl(c);
  return s < 0.12 || l > 0.94 || l < 0.06;
}

const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** how far (RGB distance, 0-441) a colour may be from a brand colour and still count as on-palette */
export const ON_PALETTE = 60;

/** Is a colour one of the brand's (near), or a neutral? */
export function onPalette(value: unknown, kit: BrandKit): boolean {
  const c = rgbOf(value);
  if (!c) return true;
  if (neutral(c)) return true;
  const mine = Object.values(kit.palette ?? {})
    .concat(kit.captions?.accent ?? [])
    .map(rgbOf)
    .filter((x): x is RGB => !!x);
  return !mine.length || mine.some((m) => dist(m, c) <= ON_PALETTE);
}

/** The colour clips use as their accent (the highlighted word, a box, a bar): accent, else primary. */
export function brandAccent(kit: BrandKit | null): string | null {
  return kit?.palette?.accent ?? kit?.palette?.primary ?? null;
}

/** The three colours of a scene from a brand palette. Scenes are drawn on a dark background: a light brand background
 *  gives way to a deep shade of the primary. Null when the kit has neither primary nor accent. */
export function brandScenePalette(kit: BrandKit | null): { bg: string; accent: string; accent2: string } | null {
  const p = kit?.palette;
  const main = p?.primary ?? p?.accent;
  if (!p || !main) return null;
  const second = p.accent && p.accent !== main ? p.accent : p.secondary && p.secondary !== main ? p.secondary : null;
  const [h, s] = hsl(rgbOf(main)!);
  const accent2 = second ?? fromHsl([(h + 40) % 360, Math.max(0.45, Math.min(0.8, s)), 0.66]);
  const bgC = p.background ? rgbOf(p.background) : null;
  const bg = bgC && hsl(bgC)[2] <= 0.3 ? p.background! : fromHsl([h, Math.min(0.45, Math.max(0.2, s)), 0.06]);
  return { bg, accent: main, accent2 };
}

/** Readability of the palette: text on background, primary / accent on background and on a dark scene. */
export function paletteWarnings(kit: BrandKit): string[] {
  const p = kit.palette ?? {};
  const out: string[] = [];
  if (p.text && p.background) {
    const r = contrast(p.text, p.background);
    if (r < 4.5) out.push(`palette.text ${p.text} on palette.background ${p.background} has contrast ${r}:1 (below 4.5:1 is hard to read)`);
  }
  for (const k of ['primary', 'accent'] as const) {
    if (p[k] && p.background) {
      const r = contrast(p[k]!, p.background);
      if (r < 3) out.push(`palette.${k} ${p[k]} on palette.background ${p.background} has contrast ${r}:1 (below 3:1 shapes and big text fade into it)`);
    }
  }
  const sp = brandScenePalette(kit);
  if (sp) {
    const r = contrast(sp.accent, sp.bg);
    if (r < 3) out.push(`scenes draw on a dark background (${sp.bg}): ${sp.accent} has contrast ${r}:1 there; give a lighter accent (palette.accent) or pass palette to build_scene`);
  }
  const cap = kit.captions?.accent;
  if (cap) {
    const r = contrast(cap, '#FFFFFF');
    if (r > 4.5 && luminance(rgbOf(cap)!) < 0.08) out.push(`captions.accent ${cap} is very dark: the word being said will not stand out on the dark caption outline`);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// validation
// ---------------------------------------------------------------------------------------------------------------

export interface BrandInput {
  name?: string | null;
  palette?: Partial<Record<PaletteKey, string | null>> | null;
  fonts?: { display?: string | null; ui?: string | null } | null;
  logo?: { asset?: string | null; light?: string | null; dark?: string | null; placement?: string | null } | null;
  tone?: string[] | null;
  banned?: string[] | null;
  captions?: { preset?: string | null; font?: string | null; accent?: string | null } | null;
  handle?: string | null;
  cta?: string | null;
  keyword?: string | null;
  language?: string | null;
}

export const BRAND_FIELDS = ['name', 'palette', 'fonts', 'logo', 'tone', 'banned', 'captions', 'handle', 'cta', 'keyword', 'language'] as const;
const TEXT_LIMITS: Record<'name' | 'handle' | 'cta' | 'keyword', number> = { name: 80, handle: 60, cta: 160, keyword: 40 };
const LANG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/;
const SUB_KEYS: Record<'palette' | 'fonts' | 'logo' | 'captions', readonly string[]> = {
  palette: PALETTE_KEYS,
  fonts: ['display', 'ui'],
  logo: ['asset', 'light', 'dark', 'placement'],
  captions: ['preset', 'font', 'accent'],
};

const clean = (s: string) => s.normalize('NFC').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();

/** A font ref of the brand: anything a font param takes, checked against this project's own fonts. */
function brandFont(value: unknown, at: string, ref: ProjectRef, errors: string[]): string | undefined {
  const r = checkFontValue(value, [], ref.dir);
  if (r.error) {
    errors.push(`${at}: ${r.error}${r.hint ? ` - ${r.hint}` : ''}`);
    return undefined;
  }
  return r.value;
}

/** A file of the project's assets (a bare name; nothing outside assets/), an image. */
async function logoAsset(value: unknown, at: string, ref: ProjectRef, errors: string[]): Promise<string | undefined> {
  if (typeof value !== 'string' || !value.trim()) {
    errors.push(`${at}: the name of an image in the project's assets (list_assets)`);
    return undefined;
  }
  const name = value.trim().replace(/^assets[\\/]/, '');
  if (/[\\/\0]/.test(name) || name === '.' || name === '..') {
    errors.push(`${at}: give the file name as list_assets shows it ("logo.png"), not a path`);
    return undefined;
  }
  if (!IMAGE_EXT.includes(path.extname(name).toLowerCase()) && path.extname(name).toLowerCase() !== '.svg') {
    errors.push(`${at}: "${name}" is not an image (${IMAGE_EXT.join(' ')}); a transparent PNG works best`);
    return undefined;
  }
  const st = await fs.stat(path.join(ref.dir, 'assets', name)).catch(() => null);
  if (!st?.isFile()) {
    const names = await fs.readdir(path.join(ref.dir, 'assets')).catch(() => [] as string[]);
    const near = didYouMean(name, names);
    errors.push(`${at}: no file "${name}" in the project's assets${near.length ? ` (did you mean ${near.map((n) => `"${n}"`).join(' or ')}?)` : ''} - import it first (import_asset / start_upload)`);
    return undefined;
  }
  return name;
}

function textList(value: unknown, at: string, max: number, itemMax: number, errors: string[]): string[] | undefined {
  const list = typeof value === 'string' ? value.split(/[,|\n]/) : value;
  if (!Array.isArray(list) || list.some((x) => typeof x !== 'string')) {
    errors.push(`${at}: a list of short texts`);
    return undefined;
  }
  const out = [...new Set(list.map((x) => clean(x as string)).filter(Boolean))];
  if (out.length > max) errors.push(`${at}: at most ${max} items (got ${out.length})`);
  const long = out.find((x) => x.length > itemMax);
  if (long) errors.push(`${at}: "${long.slice(0, 30)}..." is longer than ${itemMax} characters`);
  return out;
}

/**
 * The kit after a change: `input` fields replace (null removes), palette / fonts / logo / captions merge key by key
 * (null removes a key), `replace` starts from an empty kit. Every problem is collected; none is saved on error.
 */
export async function mergeBrand(studio: Studio, ref: ProjectRef, owner: string, current: BrandKit | null, input: BrandInput, replace = false): Promise<BrandKit> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'the brand kit is an object: {name, palette, fonts, logo, tone, banned, captions, handle, cta, keyword, language}');
  const errors: string[] = [];
  const unknown = Object.keys(input).filter((k) => !(BRAND_FIELDS as readonly string[]).includes(k));
  for (const k of unknown) errors.push(`unknown field "${k}"${didYouMean(k, BRAND_FIELDS).length ? ` - did you mean "${didYouMean(k, BRAND_FIELDS)[0]}"?` : ''} (fields: ${BRAND_FIELDS.join(', ')})`);
  const next: BrandKit = replace || !current ? { version: 1 } : JSON.parse(JSON.stringify(current));
  const inp = input as Record<string, unknown>;

  for (const k of ['name', 'handle', 'cta', 'keyword'] as const) {
    const v = inp[k];
    if (v === undefined) continue;
    if (v === null || v === '') delete next[k];
    else if (typeof v !== 'string') errors.push(`${k}: text`);
    else {
      const s = clean(v);
      if (s.length > TEXT_LIMITS[k]) errors.push(`${k}: at most ${TEXT_LIMITS[k]} characters (got ${s.length})`);
      else if (s) next[k] = s;
      else delete next[k];
    }
  }
  if (inp.language !== undefined) {
    const v = inp.language;
    if (v === null || v === '') delete next.language;
    else if (typeof v !== 'string' || !LANG.test(v.trim())) errors.push('language: a language code like "es", "en", "pt-BR", "zh-Hant"');
    else next.language = v.trim();
  }
  for (const k of ['tone', 'banned'] as const) {
    const v = inp[k];
    if (v === undefined) continue;
    if (v === null) delete next[k];
    else {
      const list = k === 'tone' ? textList(v, 'tone', 12, 40, errors) : textList(v, 'banned', 20, 120, errors);
      if (list?.length) next[k] = list;
      else if (list) delete next[k];
    }
  }

  const sub = async <K extends 'palette' | 'fonts' | 'logo' | 'captions'>(k: K, check: (key: string, v: unknown) => Promise<string | undefined> | string | undefined) => {
    const v = inp[k];
    if (v === undefined) return;
    if (v === null) {
      delete next[k];
      return;
    }
    if (typeof v !== 'object' || Array.isArray(v)) {
      errors.push(`${k}: an object {${SUB_KEYS[k].join(', ')}}`);
      return;
    }
    const obj: Record<string, string> = { ...((next[k] as Record<string, string> | undefined) ?? {}) };
    for (const [key, val] of Object.entries(v as Record<string, unknown>)) {
      if (!SUB_KEYS[k].includes(key)) {
        const near = didYouMean(key, SUB_KEYS[k]);
        errors.push(`${k}.${key}: unknown${near.length ? ` - did you mean "${near[0]}"?` : ''} (${SUB_KEYS[k].join(', ')})`);
        continue;
      }
      if (val === null || val === '') {
        delete obj[key];
        continue;
      }
      const ok = await check(key, val);
      if (ok !== undefined) obj[key] = ok;
    }
    if (Object.keys(obj).length) (next as unknown as Record<string, unknown>)[k] = obj;
    else delete next[k];
  };

  const hex = (at: string, v: unknown) => {
    const h = brandHex(v);
    if (!h) errors.push(`${at}: a colour as #RRGGBB (or #RGB), got ${JSON.stringify(v)}`);
    return h ?? undefined;
  };
  await sub('palette', (key, v) => hex(`palette.${key}`, v));
  await sub('fonts', (key, v) => brandFont(v, `fonts.${key}`, ref, errors));
  await sub('logo', async (key, v) => {
    if (key !== 'placement') return logoAsset(v, `logo.${key}`, ref, errors);
    if (!(LOGO_PLACEMENTS as readonly string[]).includes(String(v))) {
      errors.push(`logo.placement: one of ${LOGO_PLACEMENTS.join(', ')}`);
      return undefined;
    }
    return String(v);
  });
  await sub('captions', async (key, v) => {
    if (key === 'accent') return hex('captions.accent', v);
    if (key === 'font') return brandFont(v, 'captions.font', ref, errors);
    const id = String(v);
    const ids = await captionPresetIds(studio, ref, owner);
    if (ids && !ids.includes(id)) {
      const near = didYouMean(id, ids);
      errors.push(`captions.preset: no captions preset "${id}"${near.length ? ` - did you mean ${near.map((n) => `"${n}"`).join(' or ')}?` : ''} (list_presets {fx: "captions"}, or a saved "my-..." one)`);
      return undefined;
    }
    return id;
  });
  if (next.logo && !next.logo.asset && (next.logo.light || next.logo.dark)) errors.push('logo: give logo.asset (the main file) as well as its light / dark versions');

  if (errors.length) throw new HttpError(400, `${errors.length} problem${errors.length === 1 ? '' : 's'} with the brand kit, nothing was saved:\n${errors.join('\n')}`, { errors });
  return next;
}

/** captions preset ids of the catalog and the project's saved ones; null when the catalog is not available */
async function captionPresetIds(studio: Studio, ref: ProjectRef, owner: string): Promise<string[] | null> {
  const catalog = await studio.catalog.get().catch(() => null);
  if (!catalog) return null;
  const { spec } = findSpec(catalog, 'captions');
  const mine = await presetStore.list({ owner, project: ref }).catch(() => []);
  return [...presetsOf(spec).map((p) => p.id), ...mine.filter((p) => p.fx === 'captions').map((p) => p.id)];
}

// ---------------------------------------------------------------------------------------------------------------
// what a scene takes from the brand
// ---------------------------------------------------------------------------------------------------------------

/** One or two letters for an avatar: "Northwind" -> "N", "Casa Lume" -> "CL". */
export function brandInitials(name: string | undefined): string | null {
  if (!name) return null;
  const words = name.split(/[\s_-]+/).filter((w) => /\p{L}|\p{N}/u.test(w));
  const first = (w: string) => Array.from(w.replace(/^[^\p{L}\p{N}]+/u, ''))[0] ?? '';
  const s = words.length > 1 ? first(words[0]!) + first(words[1]!) : first(words[0] ?? '');
  return s ? s.toUpperCase() : null;
}

/** Template params a brand fills when the request does not pass them (by param name). */
const SCENE_PARAM_FROM_BRAND: Record<string, (kit: BrandKit) => string | null> = {
  app_name: (k) => k.name ?? null,
  site: (k) => k.name ?? null,
  avatar: (k) => brandInitials(k.name),
};

/** Template params the brand sets for a template whose schema has them (texts cut to the param's max). */
export function brandSceneParams(kit: BrandKit | null, schema: Record<string, { type: string; max?: number; default?: unknown }>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!kit) return out;
  for (const [k, from] of Object.entries(SCENE_PARAM_FROM_BRAND)) {
    const p = schema[k];
    if (!p || p.type !== 'string') continue;
    const v = from(kit);
    if (v) out[k] = p.max ? Array.from(v).slice(0, p.max).join('') : v;
  }
  return out;
}

/** What scene_brief shows of the brand: what to design with (no file paths). */
export function briefBrand(kit: BrandKit | null, source: string) {
  if (!kit) return { source: 'none', note: 'no brand kit: get_brand_kit / set_brand_kit (ask the user once for name, colours, fonts, logo)' };
  const { updated: _u, version: _v, ...rest } = kit;
  return {
    source,
    ...rest,
    scene_defaults: {
      palette: brandScenePalette(kit),
      display_font: kit.fonts?.display ? 'brand' : 'serif',
      ui_font: kit.fonts?.ui ? 'brand' : 'kit',
      params: Object.keys(SCENE_PARAM_FROM_BRAND),
    },
    note: 'build_scene uses these when params do not pass them (params win). Keep every text in the brand language and tone; never use a banned default.',
  };
}

// ---------------------------------------------------------------------------------------------------------------
// clips added through the API
// ---------------------------------------------------------------------------------------------------------------

type Role = 'display' | 'ui' | 'caption' | 'accent' | 'text';
/** effects whose fonts and colours follow the brand when an add op leaves them unset: param -> what of the brand */
const CLIP_FROM_BRAND: Record<string, Record<string, Role>> = {
  text: { font: 'display', accent: 'accent', color: 'text' },
  kinetic: { font: 'display', accent: 'accent', color: 'text' },
  counter: { font: 'display', accent: 'accent', color: 'text' },
  captions: { font: 'caption', accent: 'accent' },
  'lower-third': { accent: 'accent' },
  'backdrop-word': { font: 'display' },
  spotlight: { font: 'display' },
};

export interface BrandApplied {
  op: number;
  fx: string;
  params: Record<string, unknown>;
}

/** a font ref still usable in this project (a user font may have been removed since the kit was set) */
function usableFont(ref: ProjectRef, v: string | undefined): string | undefined {
  if (!v) return undefined;
  const p = parseFontRef(v);
  if (p?.kind === 'user' && !userFontPath(ref.dir, p.name)) return undefined;
  return v;
}

/**
 * Add ops of captions and text clips with the brand's fonts and colours where the op leaves them unset (an op's own
 * params always win; null in an op means "the effect's default" and is kept). A captions add also takes the brand's
 * caption preset. Clips over footage keep a light text colour: a dark brand text colour is not used there.
 */
export async function brandEditOps<T extends { op: string }>(studio: Studio, ref: ProjectRef, ops: T[], owner = 'owner'): Promise<{ ops: T[]; applied: BrandApplied[] }> {
  type Add = { op: string; fx?: unknown; params?: unknown };
  const isBrandAdd = (o: Add | null | undefined): o is Add & { fx: string } => !!o && o.op === 'add' && typeof o.fx === 'string' && o.fx in CLIP_FROM_BRAND;
  if (!Array.isArray(ops) || !ops.some((o) => isBrandAdd(o as Add))) return { ops, applied: [] };
  const { kit } = await brandFor(ref, owner);
  if (!kit) return { ops, applied: [] };
  const catalog = await studio.catalog.get().catch(() => null);
  const accent = brandAccent(kit);
  const textC = kit.palette?.text && luminance(rgbOf(kit.palette.text)!) >= 0.4 ? kit.palette.text : null;
  const value = (role: Role, fx: string): string | undefined => {
    if (role === 'display') return usableFont(ref, kit.fonts?.display);
    if (role === 'ui') return usableFont(ref, kit.fonts?.ui);
    if (role === 'caption') return usableFont(ref, kit.captions?.font) ?? usableFont(ref, kit.fonts?.ui);
    if (role === 'accent') return (fx === 'captions' ? kit.captions?.accent : undefined) ?? accent ?? undefined;
    return textC ?? undefined;
  };
  const presetParams = async (): Promise<Record<string, unknown>> => {
    const id = kit.captions?.preset;
    if (!id || !catalog) return {};
    const { spec } = findSpec(catalog, 'captions');
    const mine = await presetStore.list({ owner, project: ref }).catch(() => []);
    const p = [...presetsOf(spec), ...mine.filter((x) => x.fx === 'captions')].find((x) => x.id === id);
    return Object.fromEntries(Object.entries(p?.params ?? {}).filter(([, v]) => v !== null && v !== undefined));
  };
  const applied: BrandApplied[] = [];
  const out = await Promise.all(
    ops.map(async (op, i) => {
      const o = op as Add;
      if (!isBrandAdd(o)) return op;
      const spec: EffectSpec | undefined = catalog ? findSpec(catalog, o.fx).spec : undefined;
      if (catalog && !spec) return op;
      const has = (k: string) => !spec || spec.params.some((p) => p.key === k);
      const given = (o.params && typeof o.params === 'object' ? o.params : {}) as Record<string, unknown>;
      const set: Record<string, unknown> = {};
      if (o.fx === 'captions') for (const [k, v] of Object.entries(await presetParams())) if (!(k in given) && has(k)) set[k] = v;
      for (const [k, role] of Object.entries(CLIP_FROM_BRAND[o.fx]!)) {
        const v = value(role, o.fx);
        if (v !== undefined && !(k in given) && has(k)) set[k] = v;
      }
      if (!Object.keys(set).length) return op;
      applied.push({ op: i, fx: o.fx, params: set });
      return { ...op, params: { ...set, ...given } };
    }),
  );
  return { ops: out as T[], applied: applied.sort((x, y) => x.op - y.op) };
}

// ---------------------------------------------------------------------------------------------------------------
// check_edit: clips and scenes that ignore the brand (warnings only)
// ---------------------------------------------------------------------------------------------------------------

/** categories whose colours and fonts are brand graphics (grades, transitions and backgrounds are not) */
const BRAND_CATEGORIES = new Set(['text', 'captions', 'cards', 'data', 'motion', 'social']);

export interface BrandWarning {
  clipId?: string;
  fx?: string;
  scene?: string;
  path: string;
  msg: string;
  hint?: string;
}

const familyOf = (ref: string): string => {
  const p = parseFontRef(ref);
  return (p?.kind === 'gf' ? p.family : p?.kind === 'user' ? `user:${p.name}` : ref).toLowerCase();
};

/** Clips whose colours are off the brand palette or whose font is not a brand font, and scenes built off-palette. */
export async function brandWarnings(studio: Studio, ref: ProjectRef, plan: Plan, kit: BrandKit, catalog?: Catalog | null): Promise<BrandWarning[]> {
  const cat = catalog === undefined ? await studio.catalog.get().catch(() => null) : catalog;
  const out: BrandWarning[] = [];
  const fonts = [kit.fonts?.display, kit.fonts?.ui, kit.captions?.font].filter((x): x is string => !!x);
  const families = new Set(fonts.map(familyOf));
  const hasPalette = Object.keys(kit.palette ?? {}).length > 0;
  for (const c of plan.effects as Clip[]) {
    if (!isEnabled(c)) continue;
    const spec = cat ? findSpec(cat, c.fx).spec : undefined;
    if (!spec || !BRAND_CATEGORIES.has(spec.category)) continue;
    for (const p of spec.params) {
      const set = c[p.key] !== undefined && c[p.key] !== null && c[p.key] !== '';
      const v = set ? c[p.key] : p.default;
      if (p.type === 'color' && hasPalette && v && !onPalette(v, kit)) {
        out.push({
          clipId: c.id,
          fx: c.fx,
          path: `params.${p.key}`,
          msg: `${p.key} ${String(v)}${set ? '' : ' (the default)'} is not a brand colour`,
          hint: `brand palette: ${Object.entries(kit.palette ?? {}).map(([k, x]) => `${k} ${x}`).join(', ')} (get_brand_kit)`,
        });
      } else if (p.type === 'font' && families.size && typeof v === 'string' && v && !families.has(familyOf(v))) {
        out.push({
          clipId: c.id,
          fx: c.fx,
          path: `params.${p.key}`,
          msg: `font "${v}"${set ? '' : ' (the default)'} is not a brand font`,
          hint: `brand fonts: ${fonts.join(', ')}`,
        });
      }
    }
  }
  // scenes built for this project: their palette against the brand's
  if (hasPalette) {
    const dir = path.join(ref.dir, 'scenes');
    for (const f of (await fs.readdir(dir).catch(() => [] as string[])).filter((n) => n.endsWith('.sounds.json')).sort()) {
      const side = await readJson<{ scene?: string; palette?: { bg?: string; accent?: string; accent2?: string } }>(path.join(dir, f)).catch(() => undefined);
      const pal = side?.palette;
      if (!pal) continue;
      const off = (['accent', 'accent2'] as const).filter((k) => pal[k] && !onPalette(pal[k], kit));
      if (off.length) {
        out.push({
          scene: side.scene ?? f.replace(/\.sounds\.json$/, ''),
          path: `palette.${off[0]}`,
          msg: `scene ${side.scene} was built with ${off.map((k) => `${k} ${pal[k]}`).join(', ')}, off the brand palette`,
          hint: 'build it again without palette (the brand is the default) and replace the clip',
        });
      }
    }
  }
  return out;
}

/** check_edit with the brand: the edit's own check plus brand warnings (never errors). */
export async function withBrandCheck<R extends { warnings: unknown[] }>(studio: Studio, id: string, result: R, owner = 'owner'): Promise<R & { brand?: { source: string; warnings: number } }> {
  const ref = await studio.projects.resolve(id);
  const { kit, source } = await brandFor(ref, owner);
  if (!kit) return result;
  const plan = await studio.projects.readPlan(ref);
  const w = await brandWarnings(studio, ref, plan, kit);
  return { ...result, warnings: [...result.warnings, ...w], brand: { source, warnings: w.length } };
}

// ---------------------------------------------------------------------------------------------------------------
// the tools' service (MCP, REST and the CLI)
// ---------------------------------------------------------------------------------------------------------------

/** What the idea vault keeps of a kit: its design choices, never names, handles, texts of the CTA or files. */
export function vaultBrand(kit: BrandKit | null): Record<string, unknown> {
  if (!kit) return { empty: true };
  const font = (f?: string) => (f ? (f.startsWith('user:') ? 'user' : f) : undefined);
  return {
    fields: BRAND_FIELDS.filter((k) => kit[k] !== undefined),
    palette: kit.palette,
    fonts: kit.fonts ? { display: font(kit.fonts.display), ui: font(kit.fonts.ui) } : undefined,
    captions: kit.captions ? { preset: kit.captions.preset, font: font(kit.captions.font), accent: kit.captions.accent } : undefined,
    tone: kit.tone?.map(redact),
    banned: kit.banned?.map(redact),
    language: kit.language,
    logo: kit.logo ? { variants: ['asset', 'light', 'dark'].filter((k) => (kit.logo as Record<string, unknown>)[k]).length, placement: kit.logo.placement } : undefined,
  };
}

async function record(studio: Studio, actor: Actor, tool: string, project: string, ok: boolean, extra: Record<string, unknown>) {
  await studio.scenes.vault.write({ time: new Date().toISOString(), tenant: actor.owner, actor: actorKey(actor), kind: actor.kind, tool, project, ok, ...extra });
}

function view(kit: BrandKit | null, source: string) {
  return {
    scope: 'project',
    source,
    kit,
    warnings: kit ? paletteWarnings(kit) : [],
    scene_palette: brandScenePalette(kit),
    next: kit
      ? 'scene_brief and build_scene use it (params still win); captions and text clips added with edit_clips / add_clip take its fonts and colours; check_edit warns about clips that ignore it'
      : 'no brand kit yet: ask the user once for the brand name, colours, fonts, logo file, tone, what to avoid and the call to action, then set_brand_kit',
  };
}

export async function getBrandKit(studio: Studio, actor: Actor, id: string) {
  const ref = await studio.projects.resolve(id);
  const { kit, source } = await brandFor(ref, actor.owner);
  await record(studio, actor, 'get_brand_kit', id, true, { brand: { empty: !kit, source } });
  return view(kit, source);
}

export interface SetBrandRequest extends BrandInput {
  /** start from an empty kit instead of changing the current one */
  replace?: boolean;
  /** delete the project's kit */
  clear?: boolean;
}

export async function setBrandKit(studio: Studio, actor: Actor, id: string, req: SetBrandRequest) {
  const ref = await studio.projects.resolve(id);
  const where = { owner: actor.owner, project: ref };
  const { replace, clear, ...input } = (req ?? {}) as SetBrandRequest;
  try {
    let kit: BrandKit | null;
    if (clear) {
      await brandStore.remove(where);
      kit = null;
    } else {
      const current = await brandStore.get(where);
      const next = await mergeBrand(studio, ref, actor.owner, current, input, !!replace);
      next.updated = new Date().toISOString();
      kit = isEmpty(next) ? null : await brandStore.put(where, next);
      if (!kit) await brandStore.remove(where);
    }
    studio.bus.emit({ type: 'brand', id: ref.id, brand: kit });
    await record(studio, actor, 'set_brand_kit', id, true, { brand: vaultBrand(kit) });
    const r = await brandFor(ref, actor.owner);
    return view(r.kit, r.source);
  } catch (err) {
    // what went wrong, without the values given (names, files, fonts of the user)
    await record(studio, actor, 'set_brand_kit', id, false, { error: redact((err as Error).message).replace(/"[^"\n]*"/g, '"_"').slice(0, 300) });
    throw err;
  }
}

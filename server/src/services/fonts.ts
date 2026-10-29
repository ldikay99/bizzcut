// Fonts for any language (docs/CONTRACT.md "Fonts"): the free catalogue (vendor/fonts/catalog.json, about 1,960
// Google Fonts families under OFL / Apache) searched by name, category, script and weight; font references resolved to
// the file the engine draws with (`python -m studio.fonts resolve`: downloaded once into the font cache, cached here);
// and private user fonts per project (<project>/fonts/<name>.ttf|.otf + fonts.json), checked and converted by the
// engine (`studio.fonts validate`). User fonts are project data: never copied to the shared cache, the catalogue, the
// idea vault or any log (a log names a font and its size at most).
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { engineEnv, fontCacheDir, fontMax, SERVER_DIR } from '../config.js';
import { HttpError, type ProjectRef } from '../types.js';
import { isInside, readJson, slashPath, statOrNull, writeJsonAtomic } from '../util/fsx.js';
import type { Studio } from './studio.js';

/** Bundled fonts (vendor/fonts; vendor/textlayout.py KINDS): the quick picks every font param accepts. */
export const BUNDLED_KINDS = ['bold', 'serif', 'mono', 'hand', 'ui', 'uim', 'uib', 'anton', 'mont', 'monts', 'montb', 'didone', 'didoneb', 'didonei'];
const KIND_SET = new Set(BUNDLED_KINDS);

// ---------------------------------------------------------------------------------------------------------------
// the catalogue
// ---------------------------------------------------------------------------------------------------------------

interface RawFamily {
  /** family */
  f: string;
  /** category: Sans Serif | Serif | Display | Handwriting | Monospace */
  c: string;
  /** subsets: latin, cyrillic, arabic, japanese, ... */
  s: string[];
  /** styles: '400', '700', '400i', ... */
  w: string[];
  a?: { t: string; min: number; max: number }[];
  /** popularity rank (lower = more popular) */
  p: number;
  cl?: string[];
  color?: boolean;
}

interface Catalogue {
  families: RawFamily[];
  byName: Map<string, RawFamily>;
  subsets: Set<string>;
}

let root = path.resolve(SERVER_DIR, '..');
let cat: { root: string; data: Catalogue } | null = null;

/** The repository whose vendor/fonts the catalogue is read from (the Studio sets its own at start). */
export function setFontRoot(repoRoot: string): void {
  root = path.resolve(repoRoot);
}

/** The catalogue, loaded once (an empty one when the file is missing: only bundled and user fonts then). */
export function catalogue(): Catalogue {
  if (cat && cat.root === root) return cat.data;
  let families: RawFamily[] = [];
  try {
    const doc = JSON.parse(readFileSync(path.join(root, 'vendor', 'fonts', 'catalog.json'), 'utf8')) as { families?: RawFamily[] };
    families = Array.isArray(doc.families) ? doc.families.filter((f) => f && typeof f.f === 'string') : [];
  } catch {
    families = [];
  }
  const data: Catalogue = { families, byName: new Map(families.map((f) => [f.f.toLowerCase(), f])), subsets: new Set(families.flatMap((f) => f.s ?? [])) };
  cat = { root, data };
  return data;
}

const CATEGORIES: Record<string, string> = {
  sans: 'Sans Serif', 'sans-serif': 'Sans Serif', 'sans serif': 'Sans Serif', sansserif: 'Sans Serif', grotesk: 'Sans Serif',
  serif: 'Serif',
  display: 'Display', decorative: 'Display', title: 'Display',
  handwriting: 'Handwriting', hand: 'Handwriting', handwritten: 'Handwriting', script: 'Handwriting', brush: 'Handwriting',
  mono: 'Monospace', monospace: 'Monospace', monospaced: 'Monospace', code: 'Monospace',
};

/** Languages and friendly names -> the catalogue's subsets (a font of the subset draws the language). */
const SCRIPT_ALIASES: Record<string, string> = {
  russian: 'cyrillic', ukrainian: 'cyrillic', belarusian: 'cyrillic', bulgarian: 'cyrillic', serbian: 'cyrillic', macedonian: 'cyrillic', kazakh: 'cyrillic-ext', kyrgyz: 'cyrillic', mongolian: 'cyrillic', tajik: 'cyrillic-ext',
  ru: 'cyrillic', uk: 'cyrillic', bg: 'cyrillic', sr: 'cyrillic', kk: 'cyrillic-ext',
  chinese: 'chinese-simplified', mandarin: 'chinese-simplified', zh: 'chinese-simplified', 'zh-cn': 'chinese-simplified', 'simplified chinese': 'chinese-simplified', hanzi: 'chinese-simplified',
  'traditional chinese': 'chinese-traditional', 'zh-tw': 'chinese-traditional', 'zh-hant': 'chinese-traditional', taiwanese: 'chinese-traditional',
  cantonese: 'chinese-hongkong', 'zh-hk': 'chinese-hongkong',
  ja: 'japanese', jp: 'japanese', kanji: 'japanese', hiragana: 'japanese', katakana: 'japanese', kana: 'japanese',
  ko: 'korean', kr: 'korean', hangul: 'korean',
  hindi: 'devanagari', marathi: 'devanagari', nepali: 'devanagari', sanskrit: 'devanagari', hi: 'devanagari', mr: 'devanagari', ne: 'devanagari',
  persian: 'arabic', farsi: 'arabic', urdu: 'arabic', pashto: 'arabic', ar: 'arabic', fa: 'arabic', ur: 'arabic',
  yiddish: 'hebrew', he: 'hebrew', iw: 'hebrew',
  th: 'thai', el: 'greek', vi: 'vietnamese',
  bangla: 'bengali', bn: 'bengali', ta: 'tamil', te: 'telugu', kn: 'kannada', ml: 'malayalam', gu: 'gujarati', pa: 'gurmukhi', punjabi: 'gurmukhi', si: 'sinhala', sinhalese: 'sinhala',
  amharic: 'ethiopic', tigrinya: 'ethiopic', am: 'ethiopic', burmese: 'myanmar', my: 'myanmar', lo: 'lao', km: 'khmer', cambodian: 'khmer', hy: 'armenian', ka: 'georgian', bo: 'tibetan',
  english: 'latin', spanish: 'latin', french: 'latin', german: 'latin', portuguese: 'latin', italian: 'latin', dutch: 'latin', en: 'latin', es: 'latin', fr: 'latin', de: 'latin', pt: 'latin', it: 'latin', nl: 'latin',
  polish: 'latin-ext', czech: 'latin-ext', slovak: 'latin-ext', turkish: 'latin-ext', romanian: 'latin-ext', hungarian: 'latin-ext', croatian: 'latin-ext', latvian: 'latin-ext', lithuanian: 'latin-ext', pl: 'latin-ext', cs: 'latin-ext', tr: 'latin-ext', ro: 'latin-ext', hu: 'latin-ext',
  emoji: 'emoji',
};

export interface FontQuery {
  q?: string;
  category?: string;
  script?: string;
  weight?: number | string;
  italic?: boolean | string;
  limit?: number | string;
  offset?: number | string;
}

export interface FontFamilyView {
  family: string;
  category: string;
  scripts: string[];
  styles: string[];
  weights: number[];
  italics: number[];
  axes: { tag: string; min: number; max: number }[];
  popularity: number;
  /** the value to put in a font param */
  ref_example: string;
  color?: boolean;
}

const truthy = (v: unknown) => v === true || v === 1 || (typeof v === 'string' && ['1', 'true', 'yes', 'on'].includes(v.toLowerCase()));

/** A category word (sans, serif, display, handwriting, mono) -> the catalogue's category; null = not one. */
export function categoryOf(word: string): string | null {
  const w = word.trim().toLowerCase();
  if (!w) return null;
  return CATEGORIES[w] ?? Object.values(CATEGORIES).find((c) => c.toLowerCase() === w) ?? null;
}

/** A script / language word ("russian", "ja", "arabic", "devanagari") -> a subset of the catalogue; null = unknown. */
export function scriptOf(word: string): string | null {
  const w = word.trim().toLowerCase().replace(/_/g, '-');
  if (!w) return null;
  const subsets = catalogue().subsets;
  if (subsets.has(w)) return w;
  const a = SCRIPT_ALIASES[w] ?? SCRIPT_ALIASES[w.replace(/-/g, ' ')];
  if (a) return a;
  const dashed = w.replace(/\s+/g, '-');
  return subsets.has(dashed) ? dashed : null;
}

function familyView(f: RawFamily, weight?: number, italic?: boolean): FontFamilyView {
  const ups = f.w.filter((s) => !s.endsWith('i')).map(Number);
  const its = f.w.filter((s) => s.endsWith('i')).map((s) => Number(s.slice(0, -1)));
  const pool = italic && its.length ? its : ups.length ? ups : its;
  const want = weight ?? (pool.includes(700) ? 700 : 400);
  const best = pool.length ? pool.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) || (Math.abs(b - want) === Math.abs(a - want) && b < a) ? b : a)) : 400;
  const it = (italic && its.length > 0) || !ups.length;
  return {
    family: f.f,
    category: f.c,
    scripts: f.s,
    styles: f.w,
    weights: ups,
    italics: its,
    axes: (f.a ?? []).map((a) => ({ tag: a.t, min: a.min, max: a.max })),
    popularity: f.p,
    ref_example: `${f.f}:${best}${it ? 'i' : ''}`,
    ...(f.color ? { color: true } : {}),
  };
}

/** Search the catalogue: name (prefix before substring, then popularity), category, script, weight, italic. */
export function searchFonts(query: FontQuery = {}): { total: number; offset: number; families: FontFamilyView[] } {
  const all = catalogue().families;
  const q = String(query.q ?? '').trim().toLowerCase();
  let category: string | null = null;
  if (query.category && String(query.category).trim()) {
    category = categoryOf(String(query.category));
    if (!category) throw new HttpError(400, `unknown category "${query.category}": sans, serif, display, handwriting or mono`);
  }
  const scripts: string[] = [];
  for (const part of String(query.script ?? '').split(',').map((x) => x.trim()).filter(Boolean)) {
    const s = scriptOf(part);
    if (!s) throw new HttpError(400, `unknown script or language "${part}"`, { scripts: [...catalogue().subsets].sort() });
    scripts.push(s);
  }
  const weight = query.weight !== undefined && query.weight !== '' && query.weight !== null ? Number(query.weight) : undefined;
  if (weight !== undefined && (!Number.isInteger(weight) || weight < 1 || weight > 1000)) throw new HttpError(400, 'weight must be a number from 100 to 900 (400 regular, 700 bold)');
  const italic = query.italic !== undefined && query.italic !== '' ? truthy(query.italic) : undefined;
  const limit = Math.max(1, Math.min(200, Math.floor(Number(query.limit) || 30)));
  const offset = Math.max(0, Math.floor(Number(query.offset) || 0));

  const rank = (f: RawFamily): number => {
    if (!q) return 0;
    const n = f.f.toLowerCase();
    if (n === q) return 0;
    if (n.startsWith(q)) return 1;
    if (n.split(/[\s-]+/).some((w) => w.startsWith(q))) return 2;
    if (n.includes(q)) return 3;
    // "playfairdisplay", "noto-sans": spaces and dashes do not matter
    const flat = q.replace(/[\s-]+/g, '');
    return flat && n.replace(/[\s-]+/g, '').includes(flat) ? 4 : -1;
  };
  const hits: { f: RawFamily; r: number }[] = [];
  for (const f of all) {
    if (category && f.c !== category) continue;
    if (scripts.length && !scripts.every((s) => f.s.includes(s))) continue;
    if (weight !== undefined && !f.w.includes(`${weight}${italic ? 'i' : ''}`)) continue;
    if (italic === true && weight === undefined && !f.w.some((s) => s.endsWith('i'))) continue;
    const r = rank(f);
    if (r >= 0) hits.push({ f, r });
  }
  hits.sort((a, b) => a.r - b.r || a.f.p - b.f.p || a.f.f.localeCompare(b.f.f));
  return { total: hits.length, offset, families: hits.slice(offset, offset + limit).map((h) => familyView(h.f, weight, italic)) };
}

// ---------------------------------------------------------------------------------------------------------------
// references (the grammar of vendor/textlayout.py parse_ref / canonical, kept in step)
// ---------------------------------------------------------------------------------------------------------------

export type ParsedRef =
  | { kind: 'kind'; name: string }
  | { kind: 'user'; name: string }
  | { kind: 'gf'; family: string; weight: number | null; italic: boolean; width: number | null };

const REF_RE = /^(?<family>[^:]+?)(?::(?<w>\d{3})?(?<i>i)?)?(?::w(?<wd>\d+(?:\.\d+)?))?$/;

/** 'Family[:700][i][:w62.5]' | a bundled kind | 'user:<name>' -> its parts; null = not a font reference. */
export function parseFontRef(input: unknown): ParsedRef | null {
  let ref = String(input ?? '').trim();
  if (KIND_SET.has(ref)) return { kind: 'kind', name: ref };
  if (ref.startsWith('user:')) return { kind: 'user', name: ref.slice(5) };
  if (ref.toLowerCase().endsWith(':italic')) ref = `${ref.slice(0, -7)}:i`;
  const m = REF_RE.exec(ref);
  if (!m?.groups) return null;
  const g = m.groups;
  return { kind: 'gf', family: g.family!.trim(), weight: g.w ? Number(g.w) : null, italic: !!g.i, width: g.wd ? Number(g.wd) : null };
}

/** Python's "{:g}" for the widths a ref carries (62.5 -> "62.5", 75.0 -> "75"). */
const fmtG = (n: number) => String(Number(n.toPrecision(6)));

/**
 * A catalogue ref spelled as in the catalogue with the style the family really has ('roboto:650' -> 'Roboto:600',
 * 'Lobster:700' -> 'Lobster:400'); null when the family is not in the catalogue.
 */
export function canonicalFontRef(ref: string): string | null {
  const p = parseFontRef(ref);
  if (!p || p.kind !== 'gf') return null;
  const e = catalogue().byName.get(p.family.toLowerCase());
  if (!e) return null;
  const ups = e.w.filter((s) => !s.endsWith('i')).map(Number);
  const its = e.w.filter((s) => s.endsWith('i')).map((s) => Number(s.slice(0, -1)));
  const want = p.weight || 400;
  const pool = p.italic && its.length ? its : ups.length ? ups : its;
  const italic = (p.italic && its.length > 0) || !ups.length;
  let best = 400;
  if (pool.length) {
    best = pool[0]!;
    for (const x of pool) {
      const d = Math.abs(x - want);
      const bd = Math.abs(best - want);
      if (d < bd || (d === bd && x < best)) best = x;
    }
  }
  let wd = p.width;
  const ax = new Map((e.a ?? []).map((a) => [a.t, [a.min, a.max] as const]));
  if (wd !== null) {
    const r = ax.get('wdth');
    wd = r ? Math.min(Math.max(wd, r[0]), r[1]) : null;
  }
  if (wd !== null && Math.abs(wd - 100) < 1e-6) wd = null;
  return `${e.f}:${best}${italic ? 'i' : ''}${wd !== null ? `:w${fmtG(wd)}` : ''}`;
}

/** A user font name the engine accepts (Python `re.fullmatch(r'[\w.-]{1,80}', name)`, not starting with "."). */
export function isUserFontName(name: string): boolean {
  return typeof name === 'string' && /^[\p{L}\p{N}_.-]{1,80}$/u.test(name) && !name.startsWith('.');
}

/** Any text -> a valid user font name ("Noto Sans Arabic Bold" -> "Noto-Sans-Arabic-Bold"); null when nothing is left. */
export function userFontName(text: string): string | null {
  const s = Array.from(
    String(text ?? '')
      .normalize('NFC')
      .replace(/[^\p{L}\p{N}_.-]+/gu, '-')
      .replace(/-+/g, '-')
      .replace(/^[-.]+|[-.]+$/g, ''),
  )
    .slice(0, 72)
    .join('')
    .replace(/[-.]+$/g, '');
  return s && isUserFontName(s) ? s : null;
}

/** <project>/fonts/<name>.ttf|.otf when it exists (the engine's lookup, vendor/textlayout.py user_font_path). */
export function userFontPath(projectDir: string, name: string): string | null {
  if (!isUserFontName(name)) return null;
  for (const ext of ['.ttf', '.otf']) {
    const p = path.join(projectDir, 'fonts', name + ext);
    if (existsSync(p)) return p;
  }
  return null;
}

function userFontNamesSync(projectDir: string): string[] {
  try {
    return readdirSync(path.join(projectDir, 'fonts'))
      .filter((n) => /\.(ttf|otf)$/i.test(n) && !n.startsWith('.'))
      .map((n) => n.slice(0, -4));
  } catch {
    return [];
  }
}

export interface FontCheck {
  /** the value to store (options and kinds as given, catalogue families in their canonical spelling) */
  value?: string;
  error?: string;
  hint?: string;
  /** near names, for "did you mean" */
  near?: string[];
}

const levenshtein = (a: string, b: string): number => {
  const m = a.length;
  const n = b.length;
  if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n]!;
};

/** The catalogue families closest to a misspelt one (prefix matches first, then edit distance), most popular first. */
export function nearFamilies(family: string, max = 3): string[] {
  const q = family.trim().toLowerCase();
  if (!q) return [];
  const fams = catalogue().families;
  const pre = fams.filter((f) => f.f.toLowerCase().startsWith(q)).slice(0, max);
  if (pre.length) return pre.map((f) => f.f);
  const limit = Math.max(2, Math.floor(q.length / 3));
  return fams
    .map((f) => ({ f: f.f, d: levenshtein(q, f.f.toLowerCase()), p: f.p }))
    .filter((x) => x.d <= limit)
    .sort((a, b) => a.d - b.d || a.p - b.p)
    .slice(0, max)
    .map((x) => x.f);
}

/**
 * Check the value of a font param: one of its options or a bundled kind, a catalogue family (normalised to its
 * canonical spelling) or `user:<name>` of this project (`projectDir`; not checked when the project is unknown).
 */
export function checkFontValue(value: unknown, options: string[] = [], projectDir?: string): FontCheck {
  if (typeof value !== 'string') return { error: `must be a font name (text), got ${JSON.stringify(value)}` };
  const s = value.trim();
  if (options.includes(value)) return { value };
  const opt = options.find((o) => o.toLowerCase() === s.toLowerCase());
  if (opt !== undefined) return { value: opt };
  if (KIND_SET.has(s.toLowerCase())) return { value: s.toLowerCase() };
  const quick = [...new Set([...options.filter(Boolean), ...BUNDLED_KINDS])].map((o) => `"${o}"`).join(', ');
  const how = `a bundled font (${quick}), a family of the free catalogue ("Roboto", "Roboto:700", "Playfair Display:700i"; search_fonts or GET /api/fonts?q= gives the ref) or a font uploaded to this project ("user:<name>"; list_project_fonts)`;
  if (/^user:/i.test(s)) {
    const name = s.slice(5);
    if (!isUserFontName(name)) return { error: `"${s}" is not a valid user font name`, hint: 'user:<name> with the name list_project_fonts shows (letters, digits, "_", "-", ".")' };
    if (!projectDir || userFontPath(projectDir, name)) return { value: `user:${name}` };
    const names = userFontNamesSync(projectDir);
    const lower = names.find((n) => n.toLowerCase() === name.toLowerCase());
    if (lower) return { value: `user:${lower}` };
    const near = names.filter((n) => levenshtein(n.toLowerCase(), name.toLowerCase()) <= Math.max(2, name.length / 3)).slice(0, 3);
    return {
      error: `this project has no user font "${name}"${near.length ? ` (did you mean ${near.map((n) => `user:${n}`).join(' or ')}?)` : ''}`,
      hint: names.length ? `its fonts: ${names.map((n) => `user:${n}`).join(', ')}; add one with add_project_font (POST /api/projects/{id}/fonts)` : 'it has none: add one with add_project_font (POST /api/projects/{id}/fonts), or use a catalogue family (search_fonts)',
      near: near.map((n) => `user:${n}`),
    };
  }
  const p = parseFontRef(s);
  const canon = p?.kind === 'gf' ? canonicalFontRef(s) : null;
  if (canon) return { value: canon };
  const family = p?.kind === 'gf' ? p.family : s;
  const near = nearFamilies(family);
  return { error: `"${s}" is not a font of the catalogue${near.length ? ` (did you mean ${near.map((n) => `"${n}"`).join(' or ')}?)` : ''}`, hint: `use ${how}`, near };
}

/** base64 (or a data: url) of at most REEL_FONT_MAX bytes */
export function decodeFontBase64(data: string): Buffer {
  const b64 = data.replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
  if (b64.length > Math.ceil((fontMax() * 4) / 3) + 8) throw new HttpError(413, `font larger than ${Math.round(fontMax() / 1024 ** 2)} MB (REEL_FONT_MAX)`);
  if (!/^[A-Za-z0-9+/=_-]+$/.test(b64)) throw new HttpError(400, 'data_base64 must be base64');
  return Buffer.from(b64, 'base64');
}

// ---------------------------------------------------------------------------------------------------------------
// resolving references to files (the engine)
// ---------------------------------------------------------------------------------------------------------------

export interface ResolvedFont {
  ref: string;
  /** canonical form: catalogue spelling and available style; kinds and user refs as given */
  canonical: string;
  /** the file the engine draws with */
  path: string;
  weight: number;
  italic: boolean;
  build: 'sans' | 'serif' | 'mono' | 'cond' | string;
  fallback_weight: number;
  /** the bundled kind drawn instead (offline, not free, missing user font); null = the real font */
  substitute: string | null;
  licence: 'ofl' | 'apache' | 'ufl' | string | null;
  kind: 'kind' | 'gf' | 'user';
}

export interface UserFont {
  name: string;
  /** the value to put in a font param */
  ref: string;
  family: string;
  style: string;
  weight: number;
  italic: boolean;
  build: string;
  scripts: string[];
  bytes: number;
  file: string;
  added: string;
}

type CliResult = { ok: boolean; error: string | null; result: Record<string, unknown> };

/** substitutes (offline, a download that failed) are asked again after this long; real files are kept forever */
export const SUBSTITUTE_RETRY_MS = 60_000;
const ENGINE_TIMEOUT_MS = 180_000;

/** Fonts of the server: catalogue search, refs resolved to files (cached), user fonts of each project. */
export class FontService {
  private cache = new Map<string, { rec: ResolvedFont; at: number }>();
  private inflight = new Map<string, Promise<ResolvedFont>>();
  private slots = 2;
  private waiters: (() => void)[] = [];
  /** one change at a time per project folder (name collisions, the manifest) */
  private chains = new Map<string, Promise<unknown>>();

  constructor(private studio: Studio) {
    setFontRoot(studio.cfg.repoRoot);
  }

  /** where downloaded catalogue fonts go (REEL_FONT_CACHE, default <state>/fonts) */
  get cacheDir(): string {
    return fontCacheDir(this.studio.cfg);
  }

  /** folders a font file served by /api/fonts/file may come from */
  servableDirs(): string[] {
    const vendor = path.join(this.studio.cfg.repoRoot, 'vendor', 'fonts');
    return [vendor, path.join(vendor, 'cache'), this.cacheDir, path.join(this.studio.cfg.stateDir, 'preview-fonts')];
  }

  search(q: FontQuery) {
    return searchFonts(q);
  }

  private async slot<T>(fn: () => Promise<T>): Promise<T> {
    if (this.slots > 0) this.slots--;
    else await new Promise<void>((r) => this.waiters.push(r));
    try {
      return await fn();
    } finally {
      const next = this.waiters.shift();
      if (next) next();
      else this.slots++;
    }
  }

  /** `python -m studio.fonts <args> --json` (own module: the `studio` dispatcher only knows its fixed commands) */
  run(args: string[]): Promise<CliResult> {
    return this.slot(
      () =>
        new Promise<CliResult>((resolve) => {
          const child = spawn(this.studio.cfg.python, ['-m', 'studio.fonts', ...args, '--json'], {
            cwd: this.studio.cfg.repoRoot,
            windowsHide: true,
            env: engineEnv(this.studio.cfg, { RS_JSON: '1', PYTHONUNBUFFERED: '1' }),
          });
          let out = '';
          let err = '';
          // decoded as a stream: a character split between two chunks stays whole (names in any script)
          child.stdout.setEncoding('utf8');
          child.stderr.setEncoding('utf8');
          child.stdout.on('data', (d: string) => (out += d));
          child.stderr.on('data', (d: string) => (err = (err + d).slice(-4000)));
          const timer = setTimeout(() => child.kill(), ENGINE_TIMEOUT_MS);
          child.on('error', (e) => {
            clearTimeout(timer);
            resolve({ ok: false, error: `could not start the engine (${this.studio.cfg.python}): ${e.message}`, result: {} });
          });
          child.on('close', (code) => {
            clearTimeout(timer);
            let result: Record<string, unknown> = {};
            let error: string | null = null;
            for (const line of out.split(/\r?\n/)) {
              if (!line.startsWith('{')) continue;
              try {
                const ev = JSON.parse(line) as Record<string, unknown>;
                if (ev.event === 'result') result = ev;
                if (ev.event === 'error') error = String(ev.msg ?? 'engine error');
              } catch {
                /* not a JSON line */
              }
            }
            resolve({ ok: code === 0 && !error, error: error ?? (code === 0 ? null : err.trim().split('\n').pop() || `exit ${code}`), result });
          });
        }),
    );
  }

  /**
   * The file a font reference is drawn with (a catalogue family is downloaded on first use). Catalogue and bundled
   * refs are cached for good (their files never change); a substitute is asked again after a minute; `user:` refs read
   * the project's own folder (`project` required).
   */
  async resolve(input: string, project?: ProjectRef | null): Promise<ResolvedFont> {
    const ref = String(input ?? '').trim();
    const p = parseFontRef(ref);
    if (!ref || !p) throw new HttpError(400, 'give a font reference: a bundled kind, a catalogue family ("Roboto:700") or user:<name>');
    if (p.kind === 'user') {
      if (!project) throw new HttpError(400, 'a user font belongs to a project: GET /api/projects/{id}/fonts/file?ref=user:<name>');
      return this.resolveUser(project, p.name);
    }
    if (p.kind === 'gf' && !canonicalFontRef(ref)) {
      const near = nearFamilies(p.family);
      throw new HttpError(404, `unknown font "${ref}"${near.length ? ` (did you mean ${near.map((n) => `"${n}"`).join(' or ')}?)` : ''}: search the catalogue with search_fonts / GET /api/fonts?q=<name> and use its ref_example`);
    }
    const key = p.kind === 'gf' ? canonicalFontRef(ref)! : ref;
    const hit = this.cache.get(key);
    if (hit && (!hit.rec.substitute || Date.now() - hit.at < SUBSTITUTE_RETRY_MS)) return { ...hit.rec, ref };
    let run = this.inflight.get(key);
    if (!run) {
      run = (async () => {
        const r = await this.run(['resolve', key]);
        const rec = Array.isArray(r.result.fonts) ? (r.result.fonts as (ResolvedFont & { error?: string })[])[0] : undefined;
        if (rec?.error) throw new HttpError(404, `${rec.error} (REST: GET /api/fonts?q=<name>)`);
        if (!r.ok || !rec?.path) throw new HttpError(503, `the font engine could not resolve ${key}: ${r.error ?? 'no answer'}`);
        this.cache.set(key, { rec, at: Date.now() });
        return rec;
      })().finally(() => this.inflight.delete(key));
      this.inflight.set(key, run);
    }
    return { ...(await run), ref };
  }

  /** a font file the server may send: inside the vendor fonts, the font caches or the preview instances */
  isServable(file: string): boolean {
    const abs = path.resolve(file);
    return this.servableDirs().some((d) => isInside(d, abs));
  }

  // ---------- user fonts ----------

  dir(ref: ProjectRef): string {
    return path.join(ref.dir, 'fonts');
  }

  private manifestFile(ref: ProjectRef): string {
    return path.join(this.dir(ref), 'fonts.json');
  }

  private async manifest(ref: ProjectRef): Promise<Omit<UserFont, 'ref'>[]> {
    const m = await readJson<unknown>(this.manifestFile(ref)).catch(() => undefined);
    return Array.isArray(m) ? (m as Omit<UserFont, 'ref'>[]).filter((x) => x && typeof x.name === 'string') : [];
  }

  /** The fonts of a project (manifest entries whose file is there, plus font files dropped in by hand). */
  async list(ref: ProjectRef): Promise<UserFont[]> {
    const listed = await this.manifest(ref);
    let names: string[] = [];
    try {
      names = await fs.readdir(this.dir(ref));
    } catch {
      return [];
    }
    const files = new Map(names.filter((n) => /\.(ttf|otf)$/i.test(n) && !n.startsWith('.')).map((n) => [n.slice(0, -4), n]));
    const out: UserFont[] = [];
    for (const e of listed) {
      const file = files.get(e.name);
      if (!file || !isUserFontName(e.name)) continue;
      files.delete(e.name);
      out.push({ ...e, file, ref: `user:${e.name}` });
    }
    for (const [name, file] of files) {
      if (!isUserFontName(name)) continue;
      const st = await statOrNull(path.join(this.dir(ref), file));
      out.push({ name, ref: `user:${name}`, family: name, style: 'Regular', weight: 400, italic: false, build: 'sans', scripts: [], bytes: st?.size ?? 0, file, added: st?.mtime.toISOString() ?? '' });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  private async resolveUser(ref: ProjectRef, name: string): Promise<ResolvedFont> {
    const file = userFontPath(ref.dir, name);
    if (!file) {
      const names = (await this.list(ref)).map((f) => f.ref);
      throw new HttpError(404, `this project has no user font "${name}"${names.length ? ` (its fonts: ${names.join(', ')})` : ''}: list_project_fonts / GET /api/projects/{id}/fonts`);
    }
    const e = (await this.list(ref)).find((f) => f.name === name);
    const w = e?.weight ?? 400;
    return {
      ref: `user:${name}`,
      canonical: `user:${name}`,
      path: file,
      weight: w,
      italic: !!e?.italic,
      build: e?.build ?? 'sans',
      fallback_weight: w < 550 ? 400 : w < 750 ? 700 : 900,
      substitute: null,
      licence: null,
      kind: 'user',
    };
  }

  private serial<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.chains.get(key) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    const tail = next.catch(() => undefined);
    this.chains.set(key, tail);
    void tail.then(() => {
      if (this.chains.get(key) === tail) this.chains.delete(key);
    });
    return next;
  }

  private emit(ref: ProjectRef, fonts: UserFont[]): void {
    this.studio.bus.emit({ type: 'fonts', id: ref.id, fonts });
  }

  /**
   * Add a font file to a project (TTF, OTF, WOFF or WOFF2; WOFF ones are stored as TTF / OTF): checked by the engine,
   * named after `name` or its family ("-2", "-3" when taken), listed in fonts.json. `sourcePath` is only read.
   */
  async add(ref: ProjectRef, input: { name?: string | null; bytes?: Buffer | null; sourcePath?: string | null }): Promise<UserFont & { replaced?: false }> {
    const max = fontMax();
    let src = input.sourcePath ?? null;
    let tmpIn: string | null = null;
    if (!src && !input.bytes) throw new HttpError(400, 'send the font file (raw bytes, data_base64, or an asset of the project)');
    const size = input.bytes ? input.bytes.length : ((await statOrNull(src!))?.size ?? -1);
    if (size < 0) throw new HttpError(404, 'font file not found');
    if (size === 0) throw new HttpError(400, 'the font file is empty');
    if (size > max) throw new HttpError(413, `font larger than ${Math.round(max / 1024 ** 2)} MB (REEL_FONT_MAX)`);
    let wanted: string | null = null;
    if (input.name !== undefined && input.name !== null && String(input.name).trim()) {
      wanted = userFontName(String(input.name).replace(/\.(ttf|otf|woff2?)$/i, ''));
      if (!wanted) throw new HttpError(400, `"${input.name}" cannot be a font name: use letters, digits, "_", "-" or "."`);
    }
    const dir = this.dir(ref);
    return this.serial(path.resolve(ref.dir), async () => {
      await fs.mkdir(dir, { recursive: true });
      const tag = randomBytes(6).toString('hex');
      const tmpOut = path.join(dir, `.incoming-${tag}.ttf`);
      try {
        if (!src) {
          tmpIn = path.join(os.tmpdir(), `reel-font-${tag}.bin`);
          await fs.writeFile(tmpIn, input.bytes!);
          src = tmpIn;
        }
        const r = await this.run(['validate', src, '--out', tmpOut, '--max-mb', String(Math.max(1, Math.ceil(max / 1024 ** 2)))]);
        if (!r.ok) {
          if (/could not start the engine/.test(r.error ?? '')) throw new HttpError(503, r.error!);
          throw new HttpError(422, `not a usable font file: ${r.error ?? 'unreadable'} (TTF, OTF, WOFF or WOFF2)`);
        }
        const v = r.result as { family?: string; style?: string; weight?: number; italic?: boolean; build?: string; scripts?: string[]; bytes?: number; ext?: string };
        const ext = v.ext === '.otf' ? '.otf' : '.ttf';
        const style = String(v.style ?? 'Regular');
        const base = wanted ?? userFontName(`${v.family ?? 'font'}${/^regular$/i.test(style) ? '' : `-${style}`}`) ?? 'font';
        const taken = new Set((await fs.readdir(dir)).filter((n) => /\.(ttf|otf)$/i.test(n)).map((n) => n.slice(0, -4).toLowerCase()));
        let name = base;
        for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base.slice(0, 72)}-${i}`;
        const file = `${name}${ext}`;
        await fs.rename(tmpOut, path.join(dir, file));
        const entry = {
          name,
          family: String(v.family ?? name),
          style,
          weight: Number(v.weight) || 400,
          italic: !!v.italic,
          build: String(v.build ?? 'sans'),
          scripts: Array.isArray(v.scripts) ? v.scripts.map(String) : [],
          bytes: Number(v.bytes) || (await statOrNull(path.join(dir, file)))?.size || 0,
          file,
          added: new Date().toISOString(),
        };
        const m = (await this.manifest(ref)).filter((e) => e.name.toLowerCase() !== name.toLowerCase());
        await writeJsonAtomic(this.manifestFile(ref), [...m, entry]);
        const fonts = await this.list(ref);
        this.emit(ref, fonts);
        return { ...entry, ref: `user:${name}` };
      } finally {
        await fs.rm(tmpOut, { force: true }).catch(() => undefined);
        await fs.rm(`${tmpOut}.tmp`, { force: true }).catch(() => undefined);
        if (tmpIn) await fs.rm(tmpIn, { force: true }).catch(() => undefined);
      }
    });
  }

  /** Remove a user font of a project (clips that name it draw with the default font until it is replaced). */
  async remove(ref: ProjectRef, name: string): Promise<{ removed: string; fonts: UserFont[] }> {
    const n = String(name ?? '').replace(/^user:/, '').normalize('NFC');
    if (!isUserFontName(n)) throw new HttpError(400, `"${name}" is not a font name of this project (list_project_fonts)`);
    return this.serial(path.resolve(ref.dir), async () => {
      const list = await this.list(ref);
      const hit = list.find((f) => f.name === n) ?? list.find((f) => f.name.toLowerCase() === n.toLowerCase());
      if (!hit) throw new HttpError(404, `this project has no user font "${n}"${list.length ? ` (its fonts: ${list.map((f) => f.name).join(', ')})` : ''}`);
      await fs.rm(path.join(this.dir(ref), hit.file), { force: true });
      const m = (await this.manifest(ref)).filter((e) => e.name !== hit.name);
      await writeJsonAtomic(this.manifestFile(ref), m);
      const fonts = await this.list(ref);
      this.emit(ref, fonts);
      return { removed: hit.name, fonts };
    });
  }

  /** The file of a user font (`user:<name>` or the name) and what it is; 404 when the project has none by that name. */
  async userFile(ref: ProjectRef, input: string): Promise<{ file: string; font: ResolvedFont }> {
    const name = String(input ?? '').trim().replace(/^user:/, '').normalize('NFC');
    if (!isUserFontName(name)) throw new HttpError(400, 'ref must be user:<name> (list_project_fonts)');
    const font = await this.resolveUser(ref, name);
    if (!isInside(this.dir(ref), font.path)) throw new HttpError(404, 'font not found');
    return { file: font.path, font };
  }

  /** a project's asset (a name in assets/ or its full path) as the source of a user font; nothing outside assets/ */
  assetPath(ref: ProjectRef, asset: string): string {
    const assets = path.join(ref.dir, 'assets');
    const a = String(asset ?? '').trim();
    if (!a || a.includes('\0')) throw new HttpError(400, 'asset: the name (or path) of a file in the project assets');
    const abs = path.isAbsolute(a) ? path.resolve(a) : path.resolve(assets, a);
    if (!isInside(assets, abs)) throw new HttpError(403, 'asset must be a file of this project\'s assets (upload it with start_upload / POST /api/uploads purpose asset)');
    if (!existsSync(abs)) throw new HttpError(404, `no asset ${slashPath(path.relative(assets, abs))} in this project`);
    return abs;
  }
}

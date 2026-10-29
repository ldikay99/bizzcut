// Font refs of `font` params (Phase 9) and the catalogue search rules shared by the HTTP client, the mock and the
// font picker. A value is one of:
//   * a bundled kind, one of the effect's quick picks ("montb", "anton", "serif", ...)
//   * a family of the free catalogue: "Roboto" (400), "Roboto:700", "Playfair Display:700i" (i = italic)
//   * a font uploaded to the project: "user:<name>"
import type { FontFamily, FontList, FontQuery } from './types';

export interface BundledFont {
  label: string;
  /** the family the engine draws it with */
  family: string;
  weight: number;
  italic?: boolean;
}

/** the engine's bundled kinds (vendor/fx.py FONT / WGHT, studio/motion.py aliases) */
export const BUNDLED: Record<string, BundledFont> = {
  montb: { label: 'Geometric', family: 'Montserrat', weight: 800 },
  mont: { label: 'Montserrat', family: 'Montserrat', weight: 700 },
  monts: { label: 'Montserrat SemiBold', family: 'Montserrat', weight: 600 },
  anton: { label: 'Condensed', family: 'Anton', weight: 400 },
  inter: { label: 'UI Sans', family: 'Inter', weight: 800 },
  ui: { label: 'UI Sans', family: 'Inter', weight: 600 },
  uim: { label: 'UI Sans Medium', family: 'Inter', weight: 500 },
  uib: { label: 'UI Sans Bold', family: 'Inter', weight: 800 },
  archivo: { label: 'Grotesque', family: 'Archivo Black', weight: 400 },
  bold: { label: 'Grotesque', family: 'Archivo Black', weight: 400 },
  serif: { label: 'Serif', family: 'Instrument Serif', weight: 400, italic: true },
  didone: { label: 'Didone', family: 'Playfair Display', weight: 500 },
  didoneb: { label: 'Didone Bold', family: 'Playfair Display', weight: 800 },
  didonei: { label: 'Didone Italic', family: 'Playfair Display', weight: 500, italic: true },
  hand: { label: 'Handwriting', family: 'Permanent Marker', weight: 400 },
  mono: { label: 'Mono', family: 'Space Mono', weight: 700 },
};

export type FontRef =
  | { kind: 'none' }
  | { kind: 'bundled'; key: string }
  | { kind: 'user'; name: string }
  | { kind: 'family'; family: string; weight: number; italic: boolean };

export const USER_PREFIX = 'user:';

/** `options`: the effect's quick picks (a value among them is bundled even if this editor does not know the kind) */
export function parseFontRef(value: unknown, options?: readonly string[]): FontRef {
  const v = value === undefined || value === null ? '' : String(value).trim();
  if (!v) return { kind: 'none' };
  if (BUNDLED[v] || options?.includes(v)) return { kind: 'bundled', key: v };
  if (v.toLowerCase().startsWith(USER_PREFIX)) return { kind: 'user', name: v.slice(USER_PREFIX.length).trim() };
  const m = /^(.*?)\s*:\s*(\d{1,3})?\s*(i|italic)?\s*$/i.exec(v);
  if (m && m[1] && (m[2] || m[3])) return { kind: 'family', family: m[1], weight: m[2] ? Number(m[2]) : 400, italic: !!m[3] };
  return { kind: 'family', family: v, weight: 400, italic: false };
}

/** "Roboto" (400 upright), "Roboto:700", "Roboto:400i", "Playfair Display:700i" */
export function formatFontRef(family: string, weight = 400, italic = false): string {
  const f = family.trim();
  if (weight === 400 && !italic) return f;
  return `${f}:${weight}${italic ? 'i' : ''}`;
}

export const userFontRef = (name: string) => `${USER_PREFIX}${name}`;

const WEIGHT_NAMES: Record<number, string> = {
  100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black',
};

export const weightName = (w: number) => WEIGHT_NAMES[w] ?? String(w);

/** what the closed picker shows: "Geometric", "Playfair Display 700 italic", "Mi Fuente (yours)" */
export function fontLabel(value: unknown, options?: readonly string[]): string {
  const r = parseFontRef(value, options);
  switch (r.kind) {
    case 'none':
      return '';
    case 'bundled':
      return BUNDLED[r.key]?.label ?? r.key;
    case 'user':
      return `${r.name} (yours)`;
    case 'family':
      return [r.family, r.weight !== 400 ? String(r.weight) : '', r.italic ? 'italic' : ''].filter(Boolean).join(' ');
  }
}

/** the style of a family closest to the wanted one (an exact match, else the nearest weight, upright before italic) */
export function nearestStyle(f: Pick<FontFamily, 'weights' | 'italics'>, weight = 400, italic = false): { weight: number; italic: boolean } {
  const weights = f.weights?.length ? f.weights : [400];
  const pool = italic && f.italics?.length ? f.italics : weights;
  let best = pool[0];
  for (const w of pool) if (Math.abs(w - weight) < Math.abs(best - weight) || (Math.abs(w - weight) === Math.abs(best - weight) && w < best)) best = w;
  return { weight: best, italic: italic && !!f.italics?.includes(best) };
}

// ---------- catalogue search ----------
export const CATEGORIES: { value: string; label: string; category: string }[] = [
  { value: 'sans', label: 'Sans serif', category: 'Sans Serif' },
  { value: 'serif', label: 'Serif', category: 'Serif' },
  { value: 'display', label: 'Display', category: 'Display' },
  { value: 'handwriting', label: 'Handwriting', category: 'Handwriting' },
  { value: 'mono', label: 'Monospace', category: 'Monospace' },
];

/** scripts the filter offers: subset name, label, what it also answers to, a sample to show a family in */
export const SCRIPTS: { value: string; label: string; aliases: string[]; sample: string }[] = [
  { value: 'latin', label: 'Latin', aliases: ['english', 'spanish', 'french', 'german', 'portuguese', 'italian'], sample: 'Aa Bb Cc' },
  { value: 'latin-ext', label: 'Latin extended', aliases: ['polish', 'czech', 'turkish', 'romanian', 'hungarian'], sample: 'ĄČĘŁŚŽ' },
  { value: 'vietnamese', label: 'Vietnamese', aliases: [], sample: 'Tiếng Việt' },
  { value: 'cyrillic', label: 'Cyrillic (Russian, Ukrainian)', aliases: ['russian', 'ukrainian', 'bulgarian', 'serbian'], sample: 'Кириллица' },
  { value: 'greek', label: 'Greek', aliases: [], sample: 'Ελληνικά' },
  { value: 'arabic', label: 'Arabic', aliases: ['persian', 'farsi', 'urdu'], sample: 'العربية' },
  { value: 'hebrew', label: 'Hebrew', aliases: [], sample: 'עברית' },
  { value: 'devanagari', label: 'Devanagari (Hindi)', aliases: ['hindi', 'marathi', 'nepali', 'sanskrit'], sample: 'देवनागरी' },
  { value: 'bengali', label: 'Bengali', aliases: ['bangla'], sample: 'বাংলা' },
  { value: 'tamil', label: 'Tamil', aliases: [], sample: 'தமிழ்' },
  { value: 'thai', label: 'Thai', aliases: [], sample: 'ภาษาไทย' },
  { value: 'japanese', label: 'Japanese', aliases: ['jp', 'ja'], sample: 'あいう 日本語' },
  { value: 'korean', label: 'Korean', aliases: ['ko', 'hangul'], sample: '한국어' },
  { value: 'chinese-simplified', label: 'Chinese (simplified)', aliases: ['chinese', 'zh', 'mandarin'], sample: '简体中文' },
  { value: 'chinese-traditional', label: 'Chinese (traditional)', aliases: ['traditional chinese', 'zh-hant', 'taiwanese'], sample: '繁體中文' },
  { value: 'chinese-hongkong', label: 'Chinese (Hong Kong)', aliases: ['cantonese'], sample: '香港中文' },
];

/** a subset name for a script filter given by name or alias ("russian" -> "cyrillic"); unknown names pass through */
export function scriptSubset(s: string | undefined | null): string {
  const v = (s ?? '').trim().toLowerCase();
  if (!v) return '';
  const hit = SCRIPTS.find((x) => x.value === v || x.aliases.includes(v));
  return hit ? hit.value : v;
}

/** the catalogue category of a filter value ("mono" -> "Monospace") */
export function categoryOf(c: string | undefined | null): string {
  const v = (c ?? '').trim().toLowerCase();
  if (!v) return '';
  const hit = CATEGORIES.find((x) => x.value === v || x.category.toLowerCase() === v || x.label.toLowerCase() === v);
  return hit ? hit.category : c ?? '';
}

/** the scripts with a visible sample for a family that cannot show its name (no Latin), or for the filtered script */
export function sampleFor(f: Pick<FontFamily, 'scripts'>, script?: string): string | null {
  const want = scriptSubset(script);
  if (want && want !== 'latin' && f.scripts.includes(want)) return SCRIPTS.find((s) => s.value === want)?.sample ?? null;
  if (f.scripts.includes('latin')) return null;
  for (const s of f.scripts) {
    const hit = SCRIPTS.find((x) => x.value === s);
    if (hit) return hit.sample;
  }
  return null;
}

/** query string of GET /api/fonts (empty fields left out) */
export function fontQueryString(q: FontQuery): string {
  const p = new URLSearchParams();
  if (q.q?.trim()) p.set('q', q.q.trim());
  if (q.category) p.set('category', q.category);
  if (q.script) p.set('script', q.script);
  if (q.weight) p.set('weight', String(q.weight));
  if (q.italic) p.set('italic', '1');
  if (q.limit !== undefined) p.set('limit', String(q.limit));
  if (q.offset) p.set('offset', String(q.offset));
  const s = p.toString();
  return s ? `?${s}` : '';
}

const fold = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** The server's search, for the mock and tests: name contains every word of q, category, script, a weight, italic;
 *  exact and prefix name matches first, then popularity. */
export function filterFonts(all: readonly FontFamily[], q: FontQuery): FontList {
  const words = fold(q.q ?? '').split(/\s+/).filter(Boolean);
  const cat = categoryOf(q.category);
  const script = scriptSubset(q.script);
  const hits = all.filter((f) => {
    const name = fold(f.family);
    if (!words.every((w) => name.includes(w))) return false;
    if (cat && f.category !== cat) return false;
    if (script && !f.scripts.includes(script)) return false;
    if (q.weight && !f.weights.includes(q.weight)) return false;
    if (q.italic && !f.italics.length) return false;
    return true;
  });
  const needle = words.join(' ');
  const rank = (f: FontFamily) => {
    const n = fold(f.family);
    return needle && n === needle ? 0 : needle && n.startsWith(needle) ? 1 : 2;
  };
  hits.sort((a, b) => rank(a) - rank(b) || (b.popularity ?? 0) - (a.popularity ?? 0) || a.family.localeCompare(b.family));
  const offset = Math.max(0, q.offset ?? 0);
  const limit = q.limit ?? 50;
  return { total: hits.length, families: hits.slice(offset, offset + limit) };
}

// ---------- the project's own fonts ----------
export const FONT_EXTS = ['.ttf', '.otf', '.woff', '.woff2'];
export const FONT_MAX_BYTES = 20 * 1024 * 1024;

/** why a file cannot be a project font (null = fine) */
export function checkFontFile(name: string, size: number): string | null {
  const ext = /\.[^.]+$/.exec(name.toLowerCase())?.[0] ?? '';
  if (!FONT_EXTS.includes(ext)) return `${name}: not a font file (use .ttf, .otf, .woff or .woff2)`;
  if (size > FONT_MAX_BYTES) return `${name}: ${(size / 1048576).toFixed(1)} MB, fonts can be up to 20 MB`;
  if (size <= 0) return `${name}: the file is empty`;
  return null;
}

/** the name a font file gets in the project: its file name without the extension */
export const fontNameOf = (file: string) => file.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').trim() || 'font';

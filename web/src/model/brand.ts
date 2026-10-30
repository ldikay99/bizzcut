// The project's brand kit as the editor's Brand panel sees it (server/src/services/brand.ts is the source of truth,
// docs/CONTRACT.md "Brand kit"): types, hex normalising, the readability check shown next to the swatches, the minimal
// PATCH for one change, and which server events mean "the kit changed".
import type { Asset, BrandKit, BrandPatch, PaletteKey, ServerEvent } from '../api/types';

export { PALETTE_KEYS, LOGO_PLACEMENTS } from '../api/types';
export type { BrandKit, BrandPatch, BrandView, PaletteKey } from '../api/types';

/** "#abc" / "#AABBCC" -> "#AABBCC"; null for anything else (brand colours are opaque). */
export function brandHex(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  const m = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s);
  if (m) return `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`.toUpperCase();
  const l = /^#?([0-9a-f]{6})$/i.exec(s);
  return l ? `#${l[1]!.toUpperCase()}` : null;
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const f = (x: number) => {
    const c = x / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}

/** WCAG contrast of two #RRGGBB colours, 1 to 21 (two decimals) */
export function contrastRatio(a: string, b: string): number {
  const x = brandHex(a);
  const y = brandHex(b);
  if (!x || !y) return 21;
  const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return Math.round(((hi! + 0.05) / (lo! + 0.05)) * 100) / 100;
}

/** The readability of a palette at a glance (the server's warnings say the same in full after a save). */
export function paletteIssues(p: BrandKit['palette'] | undefined): { key: PaletteKey; ratio: number; min: number }[] {
  const out: { key: PaletteKey; ratio: number; min: number }[] = [];
  if (!p?.background) return out;
  const checks: [PaletteKey, number][] = [
    ['text', 4.5],
    ['primary', 3],
    ['accent', 3],
  ];
  for (const [key, min] of checks) {
    const c = p[key];
    if (!c) continue;
    const ratio = contrastRatio(c, p.background);
    if (ratio < min) out.push({ key, ratio, min });
  }
  return out;
}

/** The PATCH for one field of a group (palette.primary = "#..."), or for a plain field (name = "..."); '' removes. */
export function fieldPatch(group: 'palette' | 'fonts' | 'logo' | 'captions' | null, key: string, value: string | string[] | null): BrandPatch {
  const v = value === '' || (Array.isArray(value) && !value.length) ? null : value;
  if (group) return { [group]: { [key]: v as string | null } } as BrandPatch;
  return { [key]: v } as BrandPatch;
}

/** "warm, direct" -> ["warm", "direct"] (tone words and banned defaults are typed as one line, comma separated) */
export function splitList(text: string): string[] {
  return [...new Set(text.split(/[,\n]/).map((s) => s.trim()).filter(Boolean))];
}

/** images of the project's assets a logo can be (by kind, else by extension) */
export function logoChoices(assets: Asset[]): Asset[] {
  return assets.filter((a) => (a.kind ? a.kind === 'image' : /\.(png|jpe?g|webp|gif|bmp|tiff?|svg)$/i.test(a.name)) && !a.name.startsWith('.'));
}

/** the server event that means this project's kit changed */
export function isBrandEvent(e: ServerEvent, project: string): boolean {
  const o = e as { type: string; id?: unknown };
  return o.type === 'brand' && o.id === project;
}

/** one or two letters for the avatar a scene draws from the name ("Casa Lume" -> "CL"), as the server does */
export function brandInitials(name: string | undefined): string {
  if (!name) return '';
  const words = name.split(/[\s_-]+/).filter((w) => /\p{L}|\p{N}/u.test(w));
  const first = (w: string) => Array.from(w.replace(/^[^\p{L}\p{N}]+/u, ''))[0] ?? '';
  return (words.length > 1 ? first(words[0]!) + first(words[1]!) : first(words[0] ?? '')).toUpperCase();
}

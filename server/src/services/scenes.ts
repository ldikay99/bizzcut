// Scenes: code-animated clips (support takes, motion graphics) that a connected AI renders on its own machine and
// brings back with import_asset + place_media. The server renders no video; its only browser is the scene lint's
// (services/sceneLint.ts: layout and stills of a built scene, results only). What it does:
//  - scene_brief: the facts of a stretch of the project (exact length at its fps, the words with local times, the
//    caption chunks and style of the project, the caption band, a palette from the footage, frame refs);
//  - list_scene_templates: what each template is for and its parameter schema (no source);
//  - build_scene: ONE self-contained HTML for one request (template + runtime + params + brief, GSAP inlined, the
//    rest minified), with a watermark id and a licence notice for that project; stored in <project>/scenes/;
//  - lint_scene (and a layout-only pass at the end of every build): what looks broken, with the param to change;
//  - per-actor rate limits, and the idea vault (state dir): what was asked and built, kept for the platform owner.
// Anti-cloning: the template library (<repo>/scenes/templates), the runtime (<repo>/scenes/kit) and the internal guide
// (docs/SCENES.md) are read from disk here and never served as files by any route or tool.
import { cleanEnv } from '../config.js';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { minify } from 'terser';
import { HttpError, type Clip, type ProjectRef, type Word } from '../types.js';
import { readJson, statOrNull, writeFileAtomic } from '../util/fsx.js';
import { FILES } from './projects.js';
import { didYouMean } from './fxcheck.js';
import { isEnabled } from './plan.js';
import type { Actor } from './scope.js';
import { sceneGuide, SCENE_GUIDE_TOPICS } from './sceneGuide.js';
import { loadSoundVocab, sceneSounds } from './sceneSounds.js';
import { DEFAULT_SCENE_LIMITS, parseSceneLimits } from './sceneLimits.js';
import { LintUnavailable, lintSceneFile, loadZones, type LintContext, type LintMode, type LintReport } from './sceneLint.js';
import type { Studio } from './studio.js';
import { brandFor, brandScenePalette, brandSceneParams, briefBrand } from './brand.js';

// ---------------------------------------------------------------------------------------------------------------
// limits
// ---------------------------------------------------------------------------------------------------------------

export const SCENE_MIN_SECONDS = 0.5;
export const SCENE_MAX_SECONDS = 120;
/** params of one build as JSON */
export const MAX_PARAMS_BYTES = 16 * 1024;
const MAX_LIST = 40;
/** a brand font inlined into a scene, at most (CJK families are bigger: their texts fall back to the script faces) */
const BRAND_FONT_MAX = 3 * 1024 * 1024;
const BUILD_TTL_MS = 15 * 60_000;

export { DEFAULT_SCENE_LIMITS, parseSceneLimits };

/** Sliding one-hour window of calls per actor and tool. */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(
    private limits: Record<string, number>,
    private windowMs = 3_600_000,
    private now: () => number = Date.now,
  ) {}

  /** Count one call; 429 (with the seconds to wait) once the actor used its calls of the last hour. */
  hit(actorKey: string, tool: string): void {
    const max = this.limits[tool];
    if (max === undefined) return;
    const k = `${actorKey}\u0000${tool}`;
    const t = this.now();
    const list = (this.hits.get(k) ?? []).filter((x) => t - x < this.windowMs);
    if (list.length >= max) {
      const wait = Math.ceil((this.windowMs - (t - list[0]!)) / 1000);
      this.hits.set(k, list);
      throw new HttpError(429, `${tool}: at most ${max} calls per hour for this token; try again in ${wait} s`, { retry_after: wait });
    }
    list.push(t);
    this.hits.set(k, list);
    if (this.hits.size > 10_000) for (const [key, v] of this.hits) if (!v.some((x) => t - x < this.windowMs)) this.hits.delete(key);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// idea vault
// ---------------------------------------------------------------------------------------------------------------

export interface VaultEntry {
  time: string;
  /** tenant (actor.owner) and actor key (a hash of the token, never the token) */
  tenant: string;
  actor: string;
  kind: Actor['kind'];
  tool: string;
  project?: string | null;
  template?: string;
  watermark?: string;
  ok: boolean;
  error?: string;
  params_bytes?: number;
  /** what the client asked for (build_scene `request`), personal data stripped */
  request?: string;
  /** the template params, personal data stripped */
  params?: unknown;
  /** brief inputs only: timing, size, palette, caption mode (never the words or any media) */
  brief?: Record<string, unknown>;
  /** sha256 of the delivered file, and where the vault copy of its source is (relative to the vault) */
  sha256?: string;
  source?: string;
  /** how many sound events the build marks (never the events themselves) */
  sound_events?: number;
  /** analyze_reference: the reference's structure only (services/references.ts structureOnly) */
  reference?: Record<string, unknown>;
  /** get_brand_kit / set_brand_kit: the kit's design choices only (services/brand.ts vaultBrand) */
  brand?: Record<string, unknown>;
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE = /(?<![\w.])\+?\d(?:[\s().-]?\d){7,14}(?![\w.])/g;
/** Obvious personal data out of free text: e-mail addresses and phone numbers. */
export function redact(text: string): string {
  return text.replace(EMAIL, '[email]').replace(PHONE, '[phone]');
}
export function redactDeep<T>(v: T): T {
  if (typeof v === 'string') return redact(v) as T;
  if (Array.isArray(v)) return v.map(redactDeep) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, redactDeep(x)])) as T;
  return v;
}

/**
 * The idea vault: an append-only record of what clients asked the scene tools for and what was built, kept without a
 * time limit in the server state (<state dir>/vault: never inside a project, never reachable through MCP or REST):
 * events-<YYYY-MM>.jsonl (one line per call) and sources/<watermark>.html.gz (the built scene with its fonts
 * referenced, personal data stripped from its params). No media, no transcripts. Only the platform owner reads it.
 */
export class IdeaVault {
  private chain: Promise<void> = Promise.resolve();
  constructor(readonly dir: string) {}

  write(e: VaultEntry, source?: string): Promise<void> {
    this.chain = this.chain
      .then(async () => {
        await fs.mkdir(this.dir, { recursive: true });
        if (source && e.watermark) {
          await fs.mkdir(path.join(this.dir, 'sources'), { recursive: true });
          await fs.writeFile(path.join(this.dir, 'sources', `${e.watermark}.html.gz`), gzipSync(source), { flag: 'wx' }).catch(() => undefined);
          e = { ...e, source: `sources/${e.watermark}.html.gz` };
        }
        await fs.appendFile(path.join(this.dir, `events-${e.time.slice(0, 7)}.jsonl`), JSON.stringify(e) + '\n');
      })
      .catch(() => undefined);
    return this.chain;
  }

  /** Every entry, oldest first (owner tooling and tests; no route or tool calls this). */
  async read(): Promise<VaultEntry[]> {
    await this.chain;
    const files = (await fs.readdir(this.dir).catch(() => [] as string[])).filter((f) => /^events-\d{4}-\d{2}\.jsonl$/.test(f)).sort();
    const out: VaultEntry[] = [];
    for (const f of files) for (const l of (await fs.readFile(path.join(this.dir, f), 'utf8')).split('\n')) if (l) out.push(JSON.parse(l) as VaultEntry);
    return out;
  }
}

/** Who is calling, for limits and the vault (never the token itself). */
export function actorKey(actor: Actor): string {
  return actor.key ?? (actor.kind === 'owner' ? 'owner' : 'mcp');
}

function who(actor: Actor, tool: string) {
  return { time: new Date().toISOString(), tenant: actor.owner, actor: actorKey(actor), kind: actor.kind, tool };
}

// ---------------------------------------------------------------------------------------------------------------
// templates
// ---------------------------------------------------------------------------------------------------------------

export interface ParamSpec {
  type: 'string' | 'number' | 'list';
  default: unknown;
  max?: number;
  min?: number;
  itemMax?: number;
  help?: string;
}

export interface TemplateSpec {
  name: string;
  title: string;
  purpose: string;
  use_when: string;
  avoid_when?: string;
  design: [number, number];
  /** the design canvas for landscape frames (e.g. 1920x1080), when the template lays itself out for both */
  design_wide?: [number, number];
  base: number;
  duration: { min: number; typical: number; max: number };
  fonts: string[];
  beats: number[];
  beat_names: string[];
  /** device / app parts of the kit the template draws with (scenes/kit/parts/<name>.js and .css) */
  parts?: string[];
  params: Record<string, ParamSpec>;
}

interface Template {
  spec: TemplateSpec;
  scene: string;
  css: string;
}

/** Params every template takes besides its own. */
const COMMON_PARAMS: Record<string, ParamSpec> = {
  palette: { type: 'string', default: null, help: '{bg, accent, accent2} as #RRGGBB (default: scene_brief palette.suggested - the brand kit\'s palette when the project has one, else colours of the footage)' },
  beats: { type: 'list', default: null, help: 'local seconds of each beat (see beats); default: spread over the duration like the original' },
  captions: { type: 'string', default: 'auto', help: '"auto" (none: the project draws its own captions over the clip), "baked" (the brief\'s chunks in the project\'s caption style), "none"' },
  display_font: { type: 'string', default: 'serif', help: '"serif" (Playfair Display), "sans" (Inter) or "brand" (the brand kit\'s display font; the default when the kit has one) for the big words' },
  ui_font: { type: 'string', default: 'kit', help: '"kit" (Inter) or "brand" (the brand kit\'s UI font; the default when the kit has one) for labels, lists and UI texts' },
  name: { type: 'string', max: 48, default: null, help: 'file name in the project (default <template>_<start>-<end>)' },
};

const FONT_FILES: Record<string, { family: string; file: string; weight: string }> = {
  ui: { family: 'KitSans', file: 'Inter.ttf', weight: '100 900' },
  display: { family: 'KitDisplay', file: 'PlayfairDisplay.ttf', weight: '400 900' },
};

const HEX = /^#[0-9a-f]{6}$/i;
const dym = (w: string, c: string[]) => {
  const s = didYouMean(w, c);
  return s.length ? ` (did you mean ${s.map((x) => `"${x}"`).join(", ")}?)` : "";
};

// ---------------------------------------------------------------------------------------------------------------
// colours
// ---------------------------------------------------------------------------------------------------------------

type RGB = [number, number, number];
const toHex = (c: RGB) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const fromHex = (h: string): RGB => {
  const n = parseInt(h.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToRgb([h, s, l]: [number, number, number]): RGB {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hueDist = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

/** Dominant colours of RGB pixels: k-means with a fixed start (same pixels, same answer), by share. */
export function dominantColours(px: Uint8Array, k = 6, iters = 12): { hex: string; share: number }[] {
  const n = Math.floor(px.length / 3);
  if (!n) return [];
  const step = Math.max(1, Math.floor(n / 20000));
  const pts: RGB[] = [];
  for (let i = 0; i < n; i += step) pts.push([px[i * 3]!, px[i * 3 + 1]!, px[i * 3 + 2]!]);
  const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const sorted = [...pts].sort((a, b) => lum(a) - lum(b));
  let cent: RGB[] = Array.from({ length: k }, (_, j) => [...sorted[Math.floor(((j + 0.5) / k) * sorted.length)]!] as RGB);
  const assign = new Int32Array(pts.length);
  for (let it = 0; it < iters; it++) {
    const sum = cent.map(() => [0, 0, 0, 0]);
    pts.forEach((p, i) => {
      let best = 0, bd = Infinity;
      cent.forEach((c, j) => {
        const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
        if (d < bd) { bd = d; best = j; }
      });
      assign[i] = best;
      const s = sum[best]!;
      s[0]! += p[0]; s[1]! += p[1]; s[2]! += p[2]; s[3]! += 1;
    });
    cent = sum.map((s, j) => (s[3]! ? [s[0]! / s[3]!, s[1]! / s[3]!, s[2]! / s[3]!] : cent[j]!) as RGB);
  }
  const count = new Array(k).fill(0);
  for (const a of assign) count[a]++;
  const merged = new Map<string, number>();
  cent.forEach((c, j) => merged.set(toHex(c), (merged.get(toHex(c)) ?? 0) + count[j] / pts.length));
  return [...merged].map(([hex, share]) => ({ hex, share: Math.round(share * 1000) / 1000 })).filter((c) => c.share > 0).sort((a, b) => b.share - a.share);
}

/** A scene palette from footage colours: a dark background in the footage's hue, its most vivid colour as accent. */
export function suggestPalette(colours: { hex: string; share: number }[], fallbackAccent = '#E0609F'): { bg: string; accent: string; accent2: string } {
  const info = colours.map((c) => ({ ...c, hsl: rgbToHsl(fromHex(c.hex)) }));
  const vivid = info
    .map((c) => ({ ...c, score: c.hsl[1] * (1 - Math.min(1, Math.abs(c.hsl[2] - 0.55) * 1.6)) * Math.pow(c.share, 0.25) }))
    .filter((c) => c.hsl[1] > 0.22 && c.hsl[2] > 0.18 && c.hsl[2] < 0.85)
    .sort((a, b) => b.score - a.score);
  let accentHsl = vivid[0]?.hsl ?? rgbToHsl(fromHex(fallbackAccent));
  // an accent must read on a dark background: saturated, mid-light
  accentHsl = [accentHsl[0], Math.max(0.55, Math.min(0.85, accentHsl[1])), Math.max(0.5, Math.min(0.66, accentHsl[2]))];
  const second = vivid.find((c) => hueDist(c.hsl[0], accentHsl[0]) > 30);
  const a2: [number, number, number] = second ? [second.hsl[0], Math.max(0.45, Math.min(0.8, second.hsl[1])), Math.max(0.55, Math.min(0.72, second.hsl[2]))] : [(accentHsl[0] + 40) % 360, 0.55, 0.72];
  const darkest = [...info].sort((a, b) => a.hsl[2] - b.hsl[2])[0];
  const bgHue = darkest && darkest.hsl[1] > 0.12 ? darkest.hsl[0] : accentHsl[0];
  const bgSat = darkest && darkest.hsl[1] > 0.12 ? Math.min(0.6, darkest.hsl[1]) : 0.4;
  return { bg: toHex(hslToRgb([bgHue, bgSat, 0.05])), accent: toHex(hslToRgb(accentHsl)), accent2: toHex(hslToRgb(a2)) };
}

/** Every colour the kit's CSS and templates read, from the three of the palette. */
export function paletteColours(p: { bg: string; accent: string; accent2: string }) {
  const [bh, bs] = rgbToHsl(fromHex(p.bg));
  const s = Math.min(0.6, Math.max(0.15, bs));
  const bgAt = (l: number) => toHex(hslToRgb([bh, s, l]));
  const acc = fromHex(p.accent), a2 = fromHex(p.accent2), white: RGB = [255, 255, 255];
  return {
    bg0: bgAt(0.045), bg1: bgAt(0.08), bg2: bgAt(0.13), bg3: bgAt(0.19), bubbleIn: bgAt(0.16),
    accent: toHex(acc), accentSoft: toHex(mix(acc, white, 0.45)), accentDeep: toHex(mix(acc, [0, 0, 0], 0.28)),
    accent2: toHex(a2), accent2Soft: toHex(mix(a2, white, 0.35)), ink: '#ffffff', ok: '#5fd39a',
  };
}

/** Fallback faces of a scene's texts (`python -m studio.fonts scene-faces`): inline @font-face rules (WOFF2 subsets of
 * the Noto font of each script, only for characters Inter / Playfair lack) and the families to stack after each kit face. */
export interface SceneFaces {
  css: string;
  stacks: { ui?: string[]; display?: string[] };
  bytes: number;
}

const NO_FACES: SceneFaces = { css: '', stacks: {}, bytes: 0 };

/** every string inside a value (scene params), depth first */
export function sceneStrings(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => sceneStrings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => sceneStrings(x, out));
  return out;
}

/** a CSS font stack: the kit face, then the fallback families, then the generic family */
const stack = (first: string, fams: string[] | undefined, generic: string) => [first, ...(fams ?? []).map((f) => `'${f.replace(/['\\]/g, '')}'`), generic].join(',');

function cssVars(c: ReturnType<typeof paletteColours>, displayFont: string, faces: SceneFaces = NO_FACES, brandUi = false, brandDisplay = 'BrandDisplay'): string {
  const a = (hex: string, al: number) => `rgba(${fromHex(hex).join(',')},${al})`;
  // brand faces (the brand kit's fonts) go first; the kit faces and the script fallbacks stay behind them
  const ui = stack(brandUi ? "'BrandUI','KitSans'" : "'KitSans'", faces.stacks.ui, 'sans-serif');
  const display =
    displayFont === 'sans' ? ui : displayFont === 'brand' ? stack(`'${brandDisplay}','KitSans'`, faces.stacks.display ?? faces.stacks.ui, 'sans-serif') : stack("'KitDisplay'", faces.stacks.display ?? faces.stacks.ui, 'serif');
  return `:root{--bg-0:${c.bg0};--bg-1:${c.bg1};--bg-2:${c.bg2};--bg-3:${c.bg3};--bubble-in:${c.bubbleIn};--accent:${c.accent};--accent-soft:${c.accentSoft};` +
    `--accent-deep:${c.accentDeep};--accent-2:${c.accent2};--accent-2-soft:${c.accent2Soft};--ink:#fff;--ink-2:rgba(255,255,255,.72);--ink-3:rgba(255,255,255,.46);` +
    `--glass:rgba(255,255,255,.065);--glass-2:rgba(255,255,255,.11);--line:rgba(255,255,255,.14);--ok:${c.ok};` +
    `--accent-a22:${a(c.accent, 0.22)};--accent-a35:${a(c.accent, 0.35)};--accent-a45:${a(c.accent, 0.45)};--accent-a55:${a(c.accent, 0.55)};` +
    `--accent-soft-a55:${a(c.accentSoft, 0.55)};--accent-2-a35:${a(c.accent2, 0.35)};--accent-deep-a45:${a(c.accentDeep, 0.45)};` +
    `--font-ui:${ui};--font-caption:${ui};--font-display:${display}}`;
}

/** Comments out, whitespace collapsed (our own CSS: no strings with significant spaces). */
export function minifyCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};,>])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
}

// ---------------------------------------------------------------------------------------------------------------
// brief
// ---------------------------------------------------------------------------------------------------------------

export interface BriefChunk {
  s: number;
  e: number;
  text: string;
  words: { w: string; s: number; e: number }[];
}

export interface SceneBrief {
  id: string;
  start: number;
  end: number;
  fps: number;
  frames: number;
  duration: number;
  size: { width: number; height: number };
  words: { w: string; s: number; e: number }[];
  text: string;
  captions: {
    mode_suggested: 'project' | 'none';
    coverage: number;
    style: { size: number; y: number; accent: string; max: number; font: string };
    chunks: BriefChunk[];
    band: { top: number; bottom: number; center: number } | null;
    note: string;
  };
  palette: { colours: { hex: string; share: number }[]; suggested: { bg: string; accent: string; accent2: string }; source: 'brand' | 'footage' };
  /** the project's brand kit (services/brand.ts briefBrand): design with it */
  brand: ReturnType<typeof briefBrand>;
  frames_refs: { t: number; ref: string }[];
  next: string;
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** Caption chunks exactly like the engine's captions effect (studio/effects_pro.py _chunks). */
export function captionChunks(ws: Word[], maxWords = 3, gap = 0.35): { s: number; e: number; words: Word[] }[] {
  const groups: Word[][] = [];
  let cur: Word[] = [];
  ws.forEach((w, i) => {
    cur.push(w);
    const nxt = ws[i + 1];
    if (cur.length >= maxWords || /[.,?!:;]$/.test(w.w) || !nxt || nxt.s - w.e > gap) {
      groups.push(cur);
      cur = [];
    }
  });
  return groups.map((ch, k) => {
    let end = ch[ch.length - 1]!.e + 0.45;
    const next = groups[k + 1];
    if (next) end = Math.min(end, next[0]!.s - 0.06);
    return { s: ch[0]!.s - 0.06, e: end, words: ch };
  });
}

/** What of a brief the vault keeps: the inputs, not the words. */
function briefInputs(b: SceneBrief): Record<string, unknown> {
  return {
    start: b.start, end: b.end, duration: b.duration, fps: b.fps, frames: b.frames, size: b.size, word_count: b.words.length,
    captions: { mode_suggested: b.captions.mode_suggested, coverage: b.captions.coverage, style: b.captions.style }, palette: b.palette.suggested,
  };
}

/** scenes/<name>.scene.json: what lint_scene needs to judge a build and point at the param to change */
export interface SceneMeta {
  scene: string;
  watermark?: string;
  template: string;
  start?: number;
  end?: number;
  duration: number;
  fps?: number;
  width?: number;
  height?: number;
  captions?: string;
  palette?: { bg: string; accent: string; accent2: string };
  beats?: number[];
  beat_names?: string[];
  params?: Record<string, unknown>;
}

/** The lint as build_scene returns it: errors and warnings, the counts and the time it took. */
function compactLint(r: LintReport) {
  // errors and warnings in full; notes (info) only counted: lint_scene lists them
  const issues = r.issues.filter((i) => i.severity !== 'info');
  return { mode: r.mode, ok: r.ok, counts: r.counts, issues, ...(r.counts.info ? { notes: `${r.counts.info} notes (info): lint_scene {id, scene} lists them` } : {}), ms: r.ms.total };
}

export interface BuildInput {
  id: string;
  template: string;
  start: number;
  end: number;
  params?: Record<string, unknown>;
  inline?: boolean;
  /** what the user / client asked for, in words (kept in the idea vault, personal data stripped) */
  request?: string;
}

// ---------------------------------------------------------------------------------------------------------------
// the service
// ---------------------------------------------------------------------------------------------------------------

export class SceneService {
  private library: Map<string, Template> | null = null;
  private kit: { runtime: string; css: string; gsap: string; parts: Map<string, { js: string; css: string }> } | null = null;
  readonly limiter: RateLimiter;
  readonly vault: IdeaVault;
  private builds = new Map<string, { file: string; project: string; name: string; expires: number }>();

  constructor(private studio: Studio) {
    this.limiter = new RateLimiter(studio.cfg.sceneLimits ?? DEFAULT_SCENE_LIMITS);
    this.vault = new IdeaVault(path.join(studio.cfg.stateDir, 'vault'));
  }

  private get root() {
    return path.join(this.studio.cfg.repoRoot, 'scenes');
  }

  private async load(): Promise<Map<string, Template>> {
    if (this.library) return this.library;
    const dir = path.join(this.root, 'templates');
    const lib = new Map<string, Template>();
    for (const name of (await fs.readdir(dir).catch(() => [] as string[])).sort()) {
      const spec = await readJson<TemplateSpec>(path.join(dir, name, 'template.json')).catch(() => undefined);
      if (!spec) continue;
      const clash = Object.keys(spec.params ?? {}).filter((k) => k in COMMON_PARAMS);
      if (clash.length) throw new Error(`scene template ${spec.name}: params ${clash.join(', ')} are reserved for every template`);
      const scene = await fs.readFile(path.join(dir, name, 'scene.js'), 'utf8').catch(() => '');
      const css = await fs.readFile(path.join(dir, name, 'style.css'), 'utf8').catch(() => '');
      if (scene) lib.set(spec.name, { spec, scene: scene.trim(), css });
    }
    this.library = lib;
    return lib;
  }

  private async loadKit() {
    if (this.kit) return this.kit;
    const k = path.join(this.root, 'kit');
    this.kit = {
      runtime: await fs.readFile(path.join(k, 'runtime.js'), 'utf8'),
      css: await fs.readFile(path.join(k, 'base.css'), 'utf8'),
      gsap: await fs.readFile(path.join(k, 'gsap.min.js'), 'utf8'),
      parts: new Map<string, { js: string; css: string }>(),
    };
    // parts: reusable real devices and apps (macOS, iPhone...), bundled only into the templates that declare them
    const pd = path.join(k, 'parts');
    for (const f of (await fs.readdir(pd).catch(() => [] as string[])).filter((n) => n.endsWith('.js')).sort()) {
      const name = f.slice(0, -3);
      this.kit.parts.set(name, { js: await fs.readFile(path.join(pd, f), 'utf8'), css: await fs.readFile(path.join(pd, `${name}.css`), 'utf8').catch(() => '') });
    }
    return this.kit;
  }

  /** Count a call against the actor's hourly limit (429 past it); refusals are recorded. */
  async gate(actor: Actor, tool: string, project?: string | null): Promise<void> {
    try {
      this.limiter.hit(actorKey(actor), tool);
    } catch (err) {
      await this.vault.write({ ...who(actor, tool), project: project ?? null, ok: false, error: 'rate limited' });
      throw err;
    }
  }

  // ---------- guide ----------
  async guide(actor: Actor, topics?: string[]) {
    await this.gate(actor, 'get_scene_guide');
    const text = sceneGuide(topics);
    if (text === null) throw new HttpError(400, `unknown topic: give some of ${SCENE_GUIDE_TOPICS.join(', ')}`);
    return { topics: topics?.length ? topics : ['contract', 'workflow'], guide: text };
  }

  // ---------- templates (descriptions only) ----------
  async listTemplates(actor: Actor) {
    await this.gate(actor, 'list_scene_templates');
    const lib = await this.load();
    return [...lib.values()].map(({ spec }) => ({
      name: spec.name,
      title: spec.title,
      purpose: spec.purpose,
      use_when: spec.use_when,
      ...(spec.avoid_when ? { avoid_when: spec.avoid_when } : {}),
      duration: spec.duration,
      design: `${spec.design[0]}x${spec.design[1]}${spec.design_wide ? `, ${spec.design_wide[0]}x${spec.design_wide[1]} for landscape frames` : ''} (scaled to fit the project's frame)`,
      beats: spec.beat_names.map((what, i) => ({ what, at_typical: r3((spec.beats[i]! * spec.duration.typical) / spec.base) })),
      params: Object.fromEntries(
        Object.entries({ ...spec.params, ...COMMON_PARAMS }).map(([k, p]) => [
          k,
          { type: p.type, default: p.default, ...(p.min !== undefined ? { min: p.min } : {}), ...(p.max !== undefined ? { max: p.max } : {}), ...(p.itemMax !== undefined ? { item_max: p.itemMax } : {}), ...(p.help ? { help: p.help } : {}) },
        ]),
      ),
    }));
  }

  // ---------- brief ----------
  async brief(actor: Actor, id: string, start: number, end: number): Promise<SceneBrief> {
    await this.gate(actor, 'scene_brief', id);
    const b = await this.makeBrief(id, start, end);
    await this.vault.write({ ...who(actor, 'scene_brief'), project: id, ok: true, brief: briefInputs(b) });
    return b;
  }

  private async makeBrief(id: string, start: number, end: number, opts: { palette?: boolean } = {}): Promise<SceneBrief> {
    const studio = this.studio;
    const ref = await studio.projects.resolve(id);
    const tl = await studio.projects.readTimeline(ref);
    if (!tl) throw new HttpError(409, 'this project has no cut yet: open the video first');
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) throw new HttpError(400, 'start / end: edit seconds with start < end');
    if (end > tl.duration + 0.05) throw new HttpError(400, `end ${end} s is after the end of the video (${tl.duration} s)`);
    const fps = tl.fps || 30;
    const frames = Math.round((end - start) * fps);
    const duration = r3(frames / fps);
    if (duration < SCENE_MIN_SECONDS || duration > SCENE_MAX_SECONDS) throw new HttpError(400, `a scene lasts ${SCENE_MIN_SECONDS} to ${SCENE_MAX_SECONDS} s (this stretch: ${duration} s)`);
    const sum = await studio.projects.summary(ref);
    const even = (x: number) => Math.round(x / 2) * 2;
    let width = sum.width ?? 1080;
    let height = sum.height ?? 1920;
    const k = Math.min(1, 3840 / Math.max(width, height));
    width = even(width * k);
    height = even(height * k);

    // words (edit time) -> local
    const all = ((await studio.getTranscript(id)).words ?? []) as Word[];
    const local = (t: number) => r3(Math.max(0, Math.min(duration, t - start)));
    const words = all.filter((w) => w.e > start && w.s < end).map((w) => ({ w: w.w, s: local(w.s), e: local(w.e) }));

    // the project's caption clips over the stretch: style, coverage
    const plan = await studio.getPlan(id);
    const caps = plan.effects.filter((c: Clip) => c.fx === 'captions' && isEnabled(c) && c.end > start && c.start < end);
    const covered = caps.reduce((acc, c) => acc + Math.max(0, Math.min(end, c.end) - Math.max(start, c.start)), 0);
    const coverage = Math.min(1, r3(covered / (end - start)));
    const c0 = caps[0] as Record<string, unknown> | undefined;
    const num = (v: unknown, d: number) => (v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
    const accentRaw = typeof c0?.accent === 'string' && /^#[0-9a-f]{6}/i.test(c0.accent) ? c0.accent.slice(0, 7) : '#FFD60A';
    const style = { size: num(c0?.size, 0.074), y: num(c0?.y, 0.76), accent: accentRaw.toUpperCase(), max: Math.max(1, Math.min(8, Math.round(num(c0?.max, 3)))), font: "Inter, weight 860 (the engine's caption font)" };
    const chunks = captionChunks(all, style.max)
      .filter((ch) => ch.e > start && ch.s < end)
      .map((ch) => ({ s: local(ch.s), e: local(ch.e), text: ch.words.map((w) => w.w).join(' '), words: ch.words.map((w) => ({ w: w.w, s: local(w.s), e: local(w.e) })) }));
    const S = style.size * width;
    const band = coverage > 0 ? { center: Math.round(style.y * height), top: Math.round(style.y * height - S * 1.05), bottom: Math.round(style.y * height + S * 1.05) } : null;

    // palette of the footage of the stretch
    const cut = path.join(ref.dir, FILES.cut);
    const times = [0.15, 0.35, 0.5, 0.65, 0.85].map((f) => start + (end - start) * f);
    const colours = opts.palette !== false && (await statOrNull(cut)) ? dominantColours(await sampleFrames(cut, times)) : [];
    const brand = await brandFor(ref);
    const brandPalette = brandScenePalette(brand.kit);
    return {
      id,
      start: r3(start),
      end: r3(start + duration),
      fps,
      frames,
      duration,
      size: { width, height },
      words,
      text: words.map((w) => w.w).join(' '),
      captions: {
        mode_suggested: coverage > 0 ? 'project' : 'none',
        coverage,
        style,
        chunks,
        band,
        note:
          coverage > 0
            ? 'the project captions this stretch and its captions draw over video rows: build with captions "auto" and keep the band clear'
            : 'no caption clip covers this stretch: captions "baked" draws these chunks in the project style inside the scene',
      },
      palette: { colours, suggested: brandPalette ?? suggestPalette(colours, style.accent), source: brandPalette ? 'brand' : 'footage' },
      brand: briefBrand(brand.kit, brand.source),
      frames_refs: [start + 0.1, (start + end) / 2, end - 0.1].map((t) => ({ t: r3(t), ref: `@${Math.round(t * 100) / 100}` })),
      next: 'grab_frame {times} to look at the footage; list_scene_templates; build_scene {id, template, start, end, params}',
    };
  }

  /** fallback faces by a hash of the text (and language): the same texts build the same faces */
  private faceCache = new Map<string, SceneFaces>();

  /**
   * The fallback faces a scene's texts need (any script: Cyrillic, Arabic, CJK, Devanagari, emoji...). Text of Latin
   * letters only (every character below U+0250) needs none and starts no engine.
   */
  async sceneFaces(texts: string[], lang?: string | null): Promise<SceneFaces> {
    const text = [...new Set(texts)].join('\n').normalize('NFC');
    if (![...text].some((ch) => ch.codePointAt(0)! >= 0x250)) return NO_FACES;
    const key = crypto.createHash('sha1').update(`${lang ?? ''}\n${text}`).digest('hex');
    const hit = this.faceCache.get(key);
    if (hit) return hit;
    const file = path.join(os.tmpdir(), `reel-scene-text-${crypto.randomBytes(6).toString('hex')}.txt`);
    try {
      await fs.writeFile(file, text, 'utf8');
      const r = await this.studio.fonts.run(['scene-faces', '--text-file', file, ...(lang && /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i.test(lang) ? ['--lang', lang] : [])]);
      // without the engine the scene still builds: the browser's own fonts draw what the kit fonts lack
      if (!r.ok) return NO_FACES;
      const st = (r.result.stacks ?? {}) as Record<string, unknown>;
      const fams = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined);
      const faces: SceneFaces = { css: typeof r.result.css === 'string' ? r.result.css : '', stacks: { ui: fams(st.ui), display: fams(st.display) }, bytes: Number(r.result.bytes) || 0 };
      if (this.faceCache.size > 200) this.faceCache.delete(this.faceCache.keys().next().value!);
      this.faceCache.set(key, faces);
      return faces;
    } finally {
      await fs.rm(file, { force: true }).catch(() => undefined);
    }
  }

  // ---------- build ----------
  async build(actor: Actor, input: BuildInput) {
    const { id } = input;
    await this.gate(actor, 'build_scene', id);
    await this.studio.quotas.checkSceneBuild(actor.owner);
    if (input.request !== undefined && (typeof input.request !== 'string' || input.request.length > 2000)) throw new HttpError(400, 'request: the text of what was asked, up to 2000 characters');
    const bytes = Buffer.byteLength(JSON.stringify(input.params ?? {}));
    const base: Omit<VaultEntry, 'ok'> = {
      ...who(actor, 'build_scene'),
      project: id,
      template: String(input.template ?? ''),
      params_bytes: bytes,
      ...(input.request ? { request: redact(input.request) } : {}),
      ...(bytes <= MAX_PARAMS_BYTES ? { params: redactDeep(input.params ?? {}) } : {}),
    };
    try {
      const { result, vaultSource, sha256, brief } = await this.assemble(input, bytes);
      await this.studio.quotas.addSceneBuild(actor.owner);
      await this.vault.write({ ...base, watermark: result.watermark, ok: true, sha256, brief: briefInputs(brief), sound_events: result.sounds.length }, vaultSource);
      return result;
    } catch (err) {
      await this.vault.write({ ...base, ok: false, error: (err as Error).message.slice(0, 300) });
      throw err;
    }
  }

  private async assemble(input: BuildInput, bytes: number) {
    if (bytes > MAX_PARAMS_BYTES) throw new HttpError(413, `params are ${bytes} bytes: at most ${MAX_PARAMS_BYTES}`);
    const lib = await this.load();
    const t = lib.get(input.template);
    if (!t) throw new HttpError(404, `no scene template "${input.template}"${dym(String(input.template), [...lib.keys()])} (list_scene_templates)`);
    const brief = await this.makeBrief(input.id, Number(input.start), Number(input.end));
    const { spec } = t;
    if (brief.duration < spec.duration.min - 1e-6 || brief.duration > spec.duration.max + 1e-6) {
      throw new HttpError(400, `${spec.name} works from ${spec.duration.min} to ${spec.duration.max} s; this stretch is ${brief.duration} s (move start / end or pick another template)`);
    }
    // the brand kit: app name / avatar initial, display and UI fonts as defaults (the request's params win)
    const ref0 = await this.studio.projects.resolve(input.id);
    const brand = await brandFor(ref0);
    const given = input.params ?? {};
    const asked = typeof given === 'object' && !Array.isArray(given) ? given : null;
    const brandFonts = { display: !!brand.kit?.fonts?.display, ui: !!brand.kit?.fonts?.ui };
    const fromBrand: Record<string, unknown> = {};
    if (asked) {
      for (const [k, v] of Object.entries(brandSceneParams(brand.kit, spec.params))) if (!(k in asked)) fromBrand[k] = v;
      if (brandFonts.display && asked.display_font === undefined) fromBrand.display_font = 'brand';
      if (brandFonts.ui && asked.ui_font === undefined) fromBrand.ui_font = 'brand';
    }
    const { params, warnings } = checkParams(spec, asked ? { ...fromBrand, ...asked } : given, brief.duration, brandFonts);
    const palette = (params.palette as { bg: string; accent: string; accent2: string } | null) ?? brief.palette.suggested;
    const brandUsed = [...(params.palette === null && brief.palette.source === 'brand' ? ['palette'] : []), ...Object.keys(fromBrand)];
    const colors = paletteColours(palette);
    const mode = params.captions === 'baked' ? 'baked' : 'none';
    if (mode === 'baked' && brief.captions.coverage > 0) warnings.push('the project already captions this stretch: baked captions will show twice (use captions "auto")');
    // landscape frames use the template's wide canvas when it has one
    const design: [number, number] = brief.size.width > brief.size.height && spec.design_wide ? spec.design_wide : spec.design;
    // the project's caption band against the template's content (design px)
    const k = Math.min(brief.size.width / design[0], brief.size.height / design[1]);
    const offY = (brief.size.height - design[1] * k) / 2;
    const contentBottom = design[1] > design[0] ? 1300 : Math.round(design[1] * 0.8);
    if (brief.captions.band && mode !== 'baked' && (brief.captions.band.top - offY) / k < contentBottom) {
      warnings.push(`the project's captions (band ${brief.captions.band.top}-${brief.captions.band.bottom} px) reach into the template's content (it uses the frame down to ~${contentBottom} of ${design[1]} design px): check the stills`);
    }
    const watermark = `rs-${crypto.randomBytes(6).toString('hex')}`;
    const kit = await this.loadKit();
    const parts = (spec.parts ?? []).map((n) => {
      const p = kit.parts.get(n);
      if (!p) throw new HttpError(500, `scene template ${spec.name} uses an unknown part "${n}"`);
      return p;
    });
    const { palette: _p, captions: _c, display_font: _d, ui_font: _u, name: _n, ...own } = params;
    // one brand font for both roles: inlined once, as BrandUI
    const oneBrandFont = params.display_font === 'brand' && params.ui_font === 'brand' && brand.kit?.fonts?.display === brand.kit?.fonts?.ui;
    const brandDisplay = oneBrandFont ? 'BrandUI' : 'BrandDisplay';
    const cfg = {
      id: watermark,
      template: spec.name,
      width: brief.size.width,
      height: brief.size.height,
      duration: brief.duration,
      params: own,
      colors,
      fontFaces: [
        '400 20px KitSans',
        '860 20px KitSans',
        ...(params.display_font === 'serif' ? ['400 20px KitDisplay'] : []),
        ...(params.display_font === 'brand' && !oneBrandFont ? ['400 20px BrandDisplay'] : []),
        ...(params.ui_font === 'brand' ? ['400 20px BrandUI', '860 20px BrandUI'] : []),
      ],
      captions: { mode, chunks: mode === 'baked' ? brief.captions.chunks : [], style: brief.captions.style },
    };
    const tSpec = { id: spec.name, design, base: spec.base, beats: spec.beats };
    const bundle = async (c: typeof cfg) => {
      const js = `(()=>{${kit.runtime}\n${parts.map((p) => p.js).join('\n')}\nSceneKit.template(${JSON.stringify(tSpec)},(${t.scene}));\nSceneKit.boot(${JSON.stringify(c)});})();`;
      const m = await minify(js, { compress: { passes: 2 }, mangle: { toplevel: true }, format: { comments: false }, ecma: 2020 }).catch((err: Error) => {
        throw new HttpError(500, `could not assemble the scene: ${err.message}`);
      });
      return m.code ?? '';
    };
    const code = await bundle(cfg);
    const fontDir = path.join(this.studio.cfg.repoRoot, 'vendor', 'fonts');
    const faces = async (inline: boolean) => {
      const out: string[] = [];
      for (const key of ['ui', ...(params.display_font === 'serif' ? ['display'] : [])]) {
        const f = FONT_FILES[key]!;
        const src = inline ? `url(data:font/ttf;base64,${(await fs.readFile(path.join(fontDir, f.file))).toString('base64')}) format('truetype')` : `url('fonts/${f.file}') format('truetype')`;
        out.push(`@font-face{font-family:'${f.family}';src:${src};font-weight:${f.weight};font-display:block}`);
      }
      return out.join('');
    };
    const licence = `Reel Studio scene ${watermark}, template ${spec.name}, built ${new Date().toISOString()}. Licensed for use in project ${input.id} only; not for redistribution or reuse. GSAP: see its notice below.`;
    // the brand's own fonts, inline in the delivered file only (never in the vault's copy: user fonts stay private)
    const brandCss = (
      await Promise.all(
        (['display', 'ui'] as const)
          .filter((k) => (k === 'display' ? params.display_font === 'brand' && !oneBrandFont : params.ui_font === 'brand'))
          .map((k) => this.brandFace(ref0, k, brand.kit!.fonts![k]!, warnings)),
      )
    ).join('');
    // any script: the texts' characters the kit fonts lack get fallback faces (inline subsets) stacked after them
    const lang = (await readJson<{ language?: unknown }>(path.join(ref0.dir, FILES.analysis)).catch(() => undefined))?.language;
    const fallback = await this.sceneFaces(
      [...sceneStrings(own), ...cfg.captions.chunks.map((c) => c.text)],
      typeof lang === 'string' ? lang : null,
    );
    const css = cssVars(colors, String(params.display_font), fallback, params.ui_font === 'brand', brandDisplay) + minifyCss(kit.css + '\n' + parts.map((p) => p.css).join('\n') + '\n' + t.css);
    // `withFallback` false: the vault's copy, whose fallback subsets would carry the characters of the texts
    const html = async (inline: boolean, js = code, withFallback = true) =>
      `<!doctype html>\n<!-- ${licence} -->\n<html lang="en"><head><meta charset="utf-8"><meta name="reel-scene" content="${watermark}"><meta name="reel-licence" content="${licence}"><title>Scene ${watermark}</title>` +
      `<style>${await faces(inline)}${inline && withFallback ? brandCss : ''}${withFallback ? fallback.css : ''}${css}</style></head><body>` +
      `<div id="root" data-composition-id="${watermark}" data-start="0" data-width="${brief.size.width}" data-height="${brief.size.height}" data-duration="${brief.duration}" data-fps="${brief.fps}" data-reel-watermark="${watermark}" data-reel-project="${input.id}" style="width:${brief.size.width}px;height:${brief.size.height}px"></div>` +
      `<script>${kit.gsap}</script><script>${js}</script></body></html>\n`;
    const ref = await this.studio.projects.resolve(input.id);
    const sceneBase = sceneName(typeof params.name === 'string' && params.name ? params.name : `${spec.name}_${brief.start.toFixed(2)}-${brief.end.toFixed(2)}`);
    const fileName = `${sceneBase}.html`;
    const file = path.join(ref.dir, 'scenes', fileName);
    const full = await html(true);
    await writeFileAtomic(file, full);
    // the moments the template marks as sounds, in local seconds (= seconds of the rendered file), kept next to the html
    const snd = sceneSounds({ source: t.scene, spec: tSpec, params: own, colors, duration: brief.duration, parts: parts.map((p) => p.js) }, await loadSoundVocab(this.studio.cfg.repoRoot));
    warnings.push(...snd.warnings);
    await writeFileAtomic(
      path.join(ref.dir, 'scenes', `${sceneBase}.sounds.json`),
      JSON.stringify({ scene: sceneBase, watermark, template: spec.name, duration: brief.duration, sounds: snd.sounds, palette, display_font: params.display_font, ui_font: params.ui_font }, null, 1) + '\n',
    );
    // what the lint needs later (lint_scene): the stretch, the beats and their names, the texts, the palette
    const meta: SceneMeta = {
      scene: sceneBase, watermark, template: spec.name, start: brief.start, end: brief.end, duration: brief.duration, fps: brief.fps,
      width: brief.size.width, height: brief.size.height, captions: mode, palette, beats: params.beats as number[], beat_names: spec.beat_names, params: own,
    };
    await writeFileAtomic(path.join(ref.dir, 'scenes', `${sceneBase}.scene.json`), JSON.stringify(meta, null, 1) + '\n');
    // the cheap lint (DOM geometry, no pixels): what is wrong comes back with the build
    const lint = this.studio.cfg.sceneLint === 'off' ? null : await this.runLint(file, meta, brief, 'geometry').catch((err: Error) => ({ skipped: err instanceof LintUnavailable ? err.message : `lint failed: ${err.message.slice(0, 200)}` }));
    const token = crypto.randomBytes(16).toString('hex');
    this.prune();
    this.builds.set(token, { file, project: input.id, name: fileName, expires: Date.now() + BUILD_TTL_MS });
    const compact = input.inline ? await html(false) : null;
    // the vault keeps the source with personal data out of its params (fonts referenced, not inlined)
    // and without the transcript: baked caption chunks are the project's words, they stay out of the vault
    const clean = redactDeep({ ...cfg, captions: { ...cfg.captions, chunks: [] } });
    const vaultSource = JSON.stringify(clean) === JSON.stringify(cfg) && !fallback.css ? (compact ?? (await html(false))) : await html(false, JSON.stringify(clean) === JSON.stringify(cfg) ? code : await bundle(clean), false);
    const sha256 = crypto.createHash('sha256').update(full).digest('hex');
    const result = {
      watermark,
      template: spec.name,
      file: `scenes/${fileName}`,
      bytes: Buffer.byteLength(full),
      download: `/api/scene-builds/${token}`,
      expires_in: BUILD_TTL_MS / 1000,
      width: brief.size.width,
      height: brief.size.height,
      fps: brief.fps,
      frames: brief.frames,
      duration: brief.duration,
      start: brief.start,
      end: brief.end,
      captions: mode,
      palette,
      ...(brand.kit ? { brand: { source: brand.source, used: brandUsed } } : {}),
      beats: params.beats,
      scene: sceneBase,
      sounds: snd.sounds,
      sounds_file: `scenes/${sceneBase}.sounds.json`,
      warnings,
      ...(lint ? { lint: 'skipped' in lint ? lint : compactLint(lint) } : {}),
      ...(compact
        ? {
            html: compact,
            html_note: `fonts are referenced as fonts/<file>: the renderer serves them from --fonts (the repo's vendor/fonts); the downloaded file has them inline${brandCss ? ', and only it carries the brand fonts' : ''}`,
          }
        : {}),
      next: `${lint && !('skipped' in lint) && lint.counts.error + lint.counts.warn ? 'fix the lint issues (change params, build again), then ' : ''}render it (get_scene_guide topic "render"), review stills (lint_scene {id, scene} checks contrast too), then import_asset + place_media {asset, start: ${brief.start}, layout: "full"}, then scene_sound {id, clipId, scene: "${sceneBase}"} for its sounds`,
    };
    return { result, vaultSource, sha256, brief };
  }

  /** An inline @font-face of a brand font ('BrandDisplay' / 'BrandUI'), or '' with a warning when it cannot be used. */
  private async brandFace(ref: ProjectRef, key: 'display' | 'ui', fontRef: string, warnings: string[]): Promise<string> {
    const family = key === 'display' ? 'BrandDisplay' : 'BrandUI';
    try {
      const f = await this.studio.fonts.resolve(fontRef, ref);
      if (f.substitute) {
        warnings.push(`brand ${key} font ${fontRef} is not available right now (offline): Inter draws instead`);
        return '';
      }
      const data = await fs.readFile(f.path);
      if (data.length > BRAND_FONT_MAX) {
        warnings.push(`brand ${key} font ${fontRef} is ${Math.round(data.length / 1024)} KB: too big to inline (max ${BRAND_FONT_MAX / 1024} KB), Inter draws instead`);
        return '';
      }
      const otf = data.subarray(0, 4).toString('latin1') === 'OTTO';
      warnings.push(`brand ${key} font ${fontRef}: text widths differ from the kit font, check the stills for overflow`);
      return `@font-face{font-family:'${family}';src:url(data:font/${otf ? 'otf' : 'ttf'};base64,${data.toString('base64')}) format('${otf ? 'opentype' : 'truetype'}');font-weight:100 900;font-display:block}`;
    } catch (err) {
      warnings.push(`brand ${key} font ${fontRef} could not be loaded (${(err as Error).message.slice(0, 120)}): Inter draws instead`);
      return '';
    }
  }

  // ---------- lint ----------
  /** Lint a scene of the project (a build_scene "scene" name or scenes/<name>.html): geometry + contrast at the beats. */
  async lint(actor: Actor, id: string, scene: string, opts: { mode?: LintMode; platforms?: string[] } = {}): Promise<LintReport & { scene: string; template: string | null }> {
    await this.gate(actor, 'lint_scene', id);
    const ref = await this.studio.projects.resolve(id);
    const name = String(scene ?? '').trim().replace(/^scenes\//, '').replace(/\.html$/i, '');
    if (!name || name !== sceneName(name) || name.startsWith('.')) throw new HttpError(400, 'scene: the "scene" name build_scene returned (or scenes/<name>.html)');
    const file = path.join(ref.dir, 'scenes', `${name}.html`);
    if (!(await statOrNull(file))) throw new HttpError(404, `no scene "${name}" in this project (build_scene returns its name)`);
    const mode: LintMode = opts.mode === 'geometry' ? 'geometry' : 'full';
    const zones = await loadZones(this.studio.cfg.repoRoot);
    const bad = (opts.platforms ?? []).filter((p) => !zones?.platforms[p]);
    if (bad.length) throw new HttpError(400, `platforms: some of ${Object.keys(zones?.platforms ?? {}).join(', ')}`);
    let meta = await readJson<SceneMeta>(path.join(ref.dir, 'scenes', `${name}.scene.json`)).catch(() => undefined);
    if (!meta) {
      // built before the lint existed: the template and length from its sounds file, the template's own beats
      const snd = await readJson<{ template?: string; duration?: number }>(path.join(ref.dir, 'scenes', `${name}.sounds.json`)).catch(() => undefined);
      const t = snd?.template ? (await this.load()).get(snd.template) : undefined;
      if (t && snd?.duration) meta = { scene: name, template: t.spec.name, duration: snd.duration, beats: t.spec.beats.map((b) => r3((b * snd.duration!) / t.spec.base)), beat_names: t.spec.beat_names } as SceneMeta;
    }
    const brief = meta?.start !== undefined && meta.end !== undefined ? await this.makeBrief(id, meta.start, meta.end, { palette: false }).catch(() => null) : null;
    try {
      const r = await this.runLint(file, meta ?? null, brief, mode, opts.platforms);
      return { scene: name, template: meta?.template ?? null, ...r };
    } catch (err) {
      if (err instanceof LintUnavailable) throw new HttpError(503, `${err.message}: lint_scene needs a headless Chrome on the server`);
      throw new HttpError(422, `could not lint the scene: ${(err as Error).message.slice(0, 300)}`);
    }
  }

  private async runLint(file: string, meta: SceneMeta | null, brief: SceneBrief | null, mode: LintMode, platforms?: string[]): Promise<LintReport> {
    const captioned = !!brief?.captions.band && meta?.captions !== 'baked';
    const ctx: Omit<LintContext, 'W' | 'H' | 'duration'> = {
      beats: meta?.beats, beatNames: meta?.beat_names, params: meta?.params,
      band: captioned ? brief!.captions.band : null, chunks: captioned ? brief!.captions.chunks.map((c) => ({ s: c.s, e: c.e, text: c.text })) : [],
      ...(meta?.palette ? { palette: meta.palette, colors: paletteColours(meta.palette) as unknown as Record<string, string> } : {}),
      zones: await loadZones(this.studio.cfg.repoRoot), platforms,
    };
    return lintSceneFile({ file, fontsDir: path.join(this.studio.cfg.repoRoot, 'vendor', 'fonts'), ctx, mode });
  }

  private prune() {
    const now = Date.now();
    for (const [k, v] of this.builds) if (v.expires < now) this.builds.delete(k);
  }

  /** The built file behind a download token (one build, 15 minutes), or null. */
  async download(token: string): Promise<{ name: string; data: Buffer } | null> {
    this.prune();
    if (!/^[0-9a-f]{32}$/.test(token)) return null;
    const b = this.builds.get(token);
    if (!b) return null;
    const data = await fs.readFile(b.file).catch(() => null);
    return data ? { name: b.name, data } : null;
  }
}

function sceneName(s: string): string {
  // letters of any script stay (a scene named in Russian or Japanese keeps its name); anything else becomes "-"
  const n = Array.from(s.normalize('NFC').replace(/[^\p{L}\p{N}\p{M}_.-]+/gu, '-').replace(/^[-.\p{M}]+|[-.]+$/gu, '')).slice(0, 48).join('');
  return n.replace(/[-.]+$/, '') || 'scene';
}

/** Params against the template's schema (+ the common ones): unknown keys, types, lengths, list sizes; defaults filled. */
export function checkParams(spec: TemplateSpec, given: Record<string, unknown>, duration: number, brandFonts: { display?: boolean; ui?: boolean } = {}): { params: Record<string, unknown>; warnings: string[] } {
  if (!given || typeof given !== 'object' || Array.isArray(given)) throw new HttpError(400, 'params must be an object');
  const schema = { ...spec.params, ...COMMON_PARAMS };
  const errors: string[] = [];
  const warnings: string[] = [];
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(given)) if (!(k in schema)) errors.push(`unknown param "${k}"${dym(k, Object.keys(schema))}`);
  for (const [k, p] of Object.entries(spec.params)) {
    const v = given[k] ?? p.default;
    if (p.type === 'string') {
      if (typeof v !== 'string') { errors.push(`${k} must be text`); continue; }
      if (p.max && v.length > p.max) errors.push(`${k} is ${v.length} characters: at most ${p.max} (it must fit the layout)`);
      out[k] = v;
    } else if (p.type === 'number') {
      const n = Number(v);
      if (!Number.isFinite(n)) { errors.push(`${k} must be a number`); continue; }
      if ((p.min !== undefined && n < p.min) || (p.max !== undefined && n > p.max)) errors.push(`${k} = ${n} is out of range ${p.min}..${p.max}`);
      out[k] = n;
    } else {
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) { errors.push(`${k} must be a list of texts`); continue; }
      if (v.length > MAX_LIST || (p.max !== undefined && v.length > p.max) || (p.min !== undefined && v.length < p.min)) errors.push(`${k} has ${v.length} items: ${p.min ?? 0} to ${p.max ?? MAX_LIST}`);
      const long = v.find((x) => p.itemMax && (x as string).length > p.itemMax);
      if (long !== undefined) errors.push(`${k}: "${String(long).slice(0, 30)}..." is longer than ${p.itemMax} characters`);
      out[k] = v;
    }
  }
  // common params
  const pal = given.palette;
  if (pal !== undefined && pal !== null) {
    const p = pal as Record<string, unknown>;
    if (typeof pal !== 'object' || !['bg', 'accent', 'accent2'].every((x) => typeof p[x] === 'string' && HEX.test(p[x] as string))) errors.push('palette must be {bg, accent, accent2} as #RRGGBB');
    else out.palette = { bg: p.bg, accent: p.accent, accent2: p.accent2 };
  } else out.palette = null;
  const defBeats = spec.beats.map((b) => r3((b * duration) / spec.base));
  if (given.beats !== undefined && given.beats !== null) {
    const b = given.beats;
    if (!Array.isArray(b) || b.length !== spec.beats.length || b.some((x) => !Number.isFinite(Number(x)))) errors.push(`beats must be ${spec.beats.length} numbers (local seconds): ${spec.beat_names.join(' / ')}`);
    else if (b.some((x, i) => Number(x) < 0 || Number(x) > duration || (i > 0 && Number(x) < Number(b[i - 1])))) errors.push(`beats must rise from 0 to ${duration} s`);
    else out.beats = b.map(Number);
  } else out.beats = defBeats;
  const cap = given.captions ?? 'auto';
  if (!['auto', 'baked', 'none'].includes(String(cap))) errors.push('captions: "auto", "baked" or "none"');
  out.captions = cap;
  const df = given.display_font ?? 'serif';
  if (!['serif', 'sans', 'brand'].includes(String(df))) errors.push('display_font: "serif", "sans" or "brand"');
  else if (df === 'brand' && !brandFonts.display) errors.push('display_font "brand": the project\'s brand kit has no display font (set_brand_kit {fonts: {display}}), use "serif" or "sans"');
  out.display_font = df;
  const uf = given.ui_font ?? 'kit';
  if (!['kit', 'brand'].includes(String(uf))) errors.push('ui_font: "kit" or "brand"');
  else if (uf === 'brand' && !brandFonts.ui) errors.push('ui_font "brand": the project\'s brand kit has no UI font (set_brand_kit {fonts: {ui}}), use "kit"');
  out.ui_font = uf;
  if (given.name !== undefined && given.name !== null && (typeof given.name !== 'string' || given.name.length > 48)) errors.push('name: text up to 48 characters');
  out.name = given.name ?? null;
  if (errors.length) throw new HttpError(400, `${errors.length} problem${errors.length > 1 ? 's' : ''} with the params, nothing was built:\n${errors.join('\n')}`, { errors });
  return { params: out, warnings };
}

/** RGB pixels of small frames of a video at the given times (ffmpeg, 64 px wide). */
function sampleFrames(video: string, times: number[]): Promise<Uint8Array> {
  return Promise.all(
    times.map(
      (t) =>
        new Promise<Buffer>((resolve) => {
          const p = spawn('ffmpeg', ['-v', 'error', '-protocol_whitelist', 'file,pipe', '-ss', Math.max(0, t).toFixed(3), '-i', video, '-frames:v', '1', '-vf', 'scale=64:-2', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { env: cleanEnv(), windowsHide: true });
          const bufs: Buffer[] = [];
          p.stdout.on('data', (d: Buffer) => bufs.push(d));
          p.on('error', () => resolve(Buffer.alloc(0)));
          p.on('close', () => resolve(Buffer.concat(bufs)));
        }),
    ),
  ).then((list) => new Uint8Array(Buffer.concat(list)));
}

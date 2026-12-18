// Every scene template, built in the variants a client can ask for and linted (services/sceneLint.ts): min, typical and
// max duration, 9:16 and 16:9 (templates with a wide design), default params and every text at its schema maximum, a
// light and a dark accent, with and without a brand kit (name, palette and a wider brand font). Geometry always; contrast
// at the beats (full mode) for the variants where colours change, when the machine has a Chrome (skipped otherwise, like
// the other Chrome tests). A lint error fails the test: a new template must pass it before it ships (docs/SCENES.md 3).
//
// REEL_TEMPLATE_LINT=all runs the whole cross product in full mode (slow: the calibration run),
// REEL_TEMPLATE_LINT_ONLY=<name,name> only those templates, REEL_TEMPLATE_LINT_REPORT=<file> writes every report
// there (JSON) to read the warnings and notes, REEL_TEMPLATE_LINT_KEEP=<dir> keeps the built scenes (for stills).
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findChrome } from '../src/services/chromePipe.js';
import type { LintIssue, LintMode } from '../src/services/sceneLint.js';
import { OWNER_ACTOR } from '../src/services/scope.js';
import { Studio } from '../src/services/studio.js';
import { makeFixture, type Fixture } from './helpers.js';

const REPO = path.resolve(import.meta.dirname, '..', '..');
const TEMPLATES = path.join(REPO, 'scenes', 'templates');
const chrome = findChrome();
const ALL = process.env.REEL_TEMPLATE_LINT === 'all';

interface ParamSpec {
  type: string;
  default?: unknown;
  max?: number;
  min?: number;
  itemMax?: number;
}
interface Spec {
  name: string;
  design_wide?: [number, number];
  duration: { min: number; typical: number; max: number };
  params: Record<string, ParamSpec>;
}

/** a light accent (the flat project's fallback yellow) and a dark one (a deep brand blue) */
const LIGHT = { bg: '#0B0B14', accent: '#FFD60A', accent2: '#7CF5C8' };
const DARK = { bg: '#05070D', accent: '#1E3A8A', accent2: '#5B21B6' };
/** a brand kit: name (app_name, avatar, initials), a mid primary with a light accent, one wide font for both roles */
const BRAND = { version: 1, name: 'Northwind Atelier', palette: { primary: '#2563EB', accent: '#FFBB00', background: '#FFFFFF' }, fonts: { display: 'user:Wide', ui: 'user:Wide' } };

// ---------------------------------------------------------------------------------------------------------------
// texts at their schema maximum
// ---------------------------------------------------------------------------------------------------------------
/** choices, not texts: kept as they are */
const CHOICE = new Set(['channel', 'app_icon', 'theme', 'wallpaper', 'site_icon', 'app', 'avatar', 'start', 'card2', 'tint', 'finish', 'counter_icon', 'keys']);
/** one word, no spaces (addresses, user names, paths, initials) */
const WORD = new Set(['url', 'user', 'host', 'dir', 'folder', 'file', 'files', 'initial', 'initials', 'core', 'badge']);
const POOL = ['review', 'the', 'weekly', 'numbers', 'with', 'your', 'whole', 'team', 'before', 'Friday', 'morning', 'and', 'share', 'notes'];

/** `base` grown to exactly n characters with real words (or one long word), never ending in a space */
function fill(base: string, n: number, word = false): string {
  if (n <= 0) return '';
  if (word) {
    const seed = base.replace(/\s+/g, '') || 'northwind';
    let s = seed;
    while (s.length < n) s += seed;
    return s.slice(0, n);
  }
  const words = [...base.split(/\s+/).filter(Boolean), ...POOL];
  let s = base.trim();
  let i = 0;
  while (s.length < n) s = s ? `${s} ${words[i++ % words.length]}` : words[i++ % words.length]!;
  s = s.slice(0, n);
  return s.endsWith(' ') ? `${s.slice(0, -1)}x` : s;
}

/** one list item at `n` characters: an `icon:` prefix and `|` fields kept, the free text grown */
function fillItem(base: string, n: number, word: boolean): string {
  const m = /^([a-z]+:)(.*)$/.exec(base);
  const prefix = m ? m[1]! : '';
  const rest = m ? m[2]! : base;
  const parts = rest.split('|');
  const room = n - prefix.length - (parts.length - 1);
  // share the room by the parts' default lengths, the first (the title) at least a third
  const total = parts.reduce((a, p) => a + Math.max(4, p.length), 0);
  const sizes = parts.map((p) => Math.max(3, Math.floor((room * Math.max(4, p.length)) / total)));
  sizes[0]! += room - sizes.reduce((a, b) => a + b, 0);
  return prefix + parts.map((p, i) => fill(p, sizes[i]!, word)).join('|');
}

/** every text param at its maximum length, every list at its maximum count */
function longParams(spec: Spec): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, p] of Object.entries(spec.params)) {
    if (CHOICE.has(k)) continue;
    if (p.type === 'string' && p.max) out[k] = fill(String(p.default ?? ''), p.max, WORD.has(k));
    else if (p.type === 'list' && p.max && p.itemMax) {
      const d = Array.isArray(p.default) ? (p.default as string[]) : [];
      const items: string[] = [];
      for (let i = 0; i < p.max; i++) {
        const base = d.length ? d[i % d.length]! : 'item';
        // the lead's messages mark phrases with [[ ]]: keep the marks around the grown text
        items.push(/\[\[/.test(base) ? `[[${fill(base.replace(/\[\[|\]\]/g, ''), p.itemMax - 4)}]]` : fillItem(base, p.itemMax, WORD.has(k)));
      }
      out[k] = items;
    } else if (p.type === 'number' && k === 'counter_from') out[k] = p.max! - 9;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// the variants
// ---------------------------------------------------------------------------------------------------------------
type Dur = 'min' | 'typical' | 'max';
type Texts = 'default' | 'long';
type Accent = 'auto' | 'light' | 'dark';
interface Variant {
  dur: Dur;
  wide: boolean;
  texts: Texts;
  accent: Accent;
  brand: boolean;
  mode: LintMode;
}
const label = (v: Variant) => `${v.wide ? '16:9' : '9:16'} ${v.dur} ${v.texts} ${v.brand ? 'brand' : v.accent === 'auto' ? 'footage' : v.accent} ${v.mode}`;

/** A covering set: every duration, format, text length, accent and the brand kit, each seen together with the others
 * at least once; contrast (full) where the colours or the texts change. */
function variants(spec: Spec): Variant[] {
  const fmts = spec.design_wide ? [false, true] : [false];
  const out: Variant[] = [];
  if (ALL) {
    for (const wide of fmts)
      for (const dur of ['min', 'typical', 'max'] as Dur[])
        for (const texts of ['default', 'long'] as Texts[]) {
          for (const accent of ['auto', 'light', 'dark'] as Accent[]) out.push({ dur, wide, texts, accent, brand: false, mode: 'full' });
          out.push({ dur, wide, texts, accent: 'auto', brand: true, mode: 'full' });
        }
    return out;
  }
  for (const wide of fmts) {
    out.push({ dur: 'min', wide, texts: 'default', accent: 'auto', brand: false, mode: 'full' });
    out.push({ dur: 'max', wide, texts: 'long', accent: 'light', brand: false, mode: 'full' });
    out.push({ dur: 'typical', wide, texts: 'long', accent: 'dark', brand: false, mode: 'full' });
    out.push({ dur: 'typical', wide, texts: 'default', accent: 'auto', brand: true, mode: 'full' });
    out.push({ dur: 'max', wide, texts: 'default', accent: 'dark', brand: false, mode: 'geometry' });
    out.push({ dur: 'min', wide, texts: 'long', accent: 'auto', brand: true, mode: 'geometry' });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// the projects: 9:16 and 16:9, captioned over the whole cut (the band is checked), one of each with a brand kit
// ---------------------------------------------------------------------------------------------------------------
async function project(fx: Fixture, stem: string, w: number, h: number, brand: boolean): Promise<void> {
  const dir = path.join(fx.root, `${stem}.studio`);
  await fs.mkdir(path.join(dir, 'scenes'), { recursive: true });
  // no cut video: the palette falls back to the caption accent (#FFD60A), the flat project's light accent
  await fs.writeFile(path.join(fx.root, `${stem}.mp4`), Buffer.alloc(4096, 7));
  await fs.writeFile(path.join(dir, 'cut.timeline.json'), JSON.stringify({ fps: 30, duration: 20, segments: [{ src_start: 0, src_end: 20, out_start: 0, out_end: 20 }] }));
  await fs.writeFile(path.join(dir, 'analysis.json'), JSON.stringify({ duration: 20, language: 'en', probe: { w, h, fps: 30 } }));
  const words = Array.from({ length: 30 }, (_, i) => ({ w: ['make', 'it', 'look', 'real', 'today.'][i % 5]!, s: 0.3 + i * 0.6, e: 0.75 + i * 0.6 }));
  await fs.writeFile(path.join(dir, 'words_out.json'), JSON.stringify(words));
  // the captions' defaults are tuned for 9:16 (y 0.76, 7.4 % of the width: a third of a 16:9 frame); a landscape
  // project captions low and smaller (the "Bottom" layout, 4 % of the width)
  const style = w > h ? { y: 0.86, size: 0.04 } : {};
  await fs.writeFile(path.join(dir, 'plan.json'), JSON.stringify({ effects: [{ id: 'c1', fx: 'captions', start: 0, end: 20, words: 'words_out.json', ...style }] }));
  if (brand) {
    await fs.mkdir(path.join(dir, 'fonts'), { recursive: true });
    await fs.copyFile(path.join(REPO, 'vendor', 'fonts', 'Montserrat.ttf'), path.join(dir, 'fonts', 'Wide.ttf'));
    await fs.writeFile(path.join(dir, 'brand.json'), JSON.stringify(BRAND));
  }
}

/** a few workers over a list */
async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) await fn(items[i++]!);
  }));
}

describe.skipIf(!chrome)('every scene template passes the lint', () => {
  let fx: Fixture;
  let studio: Studio;
  const ids: Record<string, string> = {};
  let specs: Spec[] = [];

  beforeAll(async () => {
    fx = await makeFixture();
    await project(fx, 'tall', 1080, 1920, false);
    await project(fx, 'wide', 1920, 1080, false);
    await project(fx, 'tallbrand', 1080, 1920, true);
    await project(fx, 'widebrand', 1920, 1080, true);
    // the builds do not lint themselves here: each variant is linted once, in its mode
    fx.cfg.sceneLint = 'off';
    fx.cfg.sceneLimits = { build_scene: 10000, scene_brief: 10000, lint_scene: 10000 };
    studio = new Studio(fx.cfg);
    await studio.projects.scan();
    for (const p of await studio.listProjects()) {
      const s = JSON.stringify(p);
      for (const stem of ['tallbrand', 'widebrand', 'tall', 'wide']) if (!Object.values(ids).includes(p.id) && s.includes(`${stem}.mp4`) && !ids[stem]) ids[stem] = p.id;
    }
    const only = (process.env.REEL_TEMPLATE_LINT_ONLY ?? '').split(',').filter(Boolean);
    const names = (await fs.readdir(TEMPLATES)).sort().filter((n) => !only.length || only.includes(n));
    specs = await Promise.all(names.map(async (n) => JSON.parse(await fs.readFile(path.join(TEMPLATES, n, 'template.json'), 'utf8')) as Spec));
  });
  afterAll(async () => {
    await studio?.close();
    await fx?.cleanup();
  });

  it('builds every template in its variants and finds no lint error', async () => {
    expect(Object.keys(ids).sort()).toEqual(['tall', 'tallbrand', 'wide', 'widebrand']);
    if (!process.env.REEL_TEMPLATE_LINT_ONLY) expect(specs.length).toBeGreaterThanOrEqual(10);
    const prev = process.env.REEL_LINT_CONCURRENCY;
    process.env.REEL_LINT_CONCURRENCY = process.env.REEL_LINT_CONCURRENCY || '3';
    const t0 = Date.now();
    const jobs = specs.flatMap((spec) => variants(spec).map((v) => ({ spec, v })));
    const reports: { template: string; variant: string; counts: Record<string, number>; issues: LintIssue[]; ms: number }[] = [];
    const failures: string[] = [];
    let n = 0;
    await pool(jobs, 3, async ({ spec, v }) => {
      const k = n++;
      const id = ids[`${v.wide ? 'wide' : 'tall'}${v.brand ? 'brand' : ''}`]!;
      const dur = spec.duration[v.dur];
      const params: Record<string, unknown> = { name: `${spec.name}-${k}`, ...(v.texts === 'long' ? longParams(spec) : {}) };
      if (v.accent === 'light') params.palette = LIGHT;
      if (v.accent === 'dark') params.palette = DARK;
      const b = (await studio.scenes.build(OWNER_ACTOR, { id, template: spec.name, start: 0.5, end: 0.5 + dur, params })) as unknown as { scene: string };
      const r = await studio.scenes.lint(OWNER_ACTOR, id, b.scene, { mode: v.mode });
      // REEL_TEMPLATE_LINT_KEEP=<dir>: keep the built scenes there (for stills)
      if (process.env.REEL_TEMPLATE_LINT_KEEP) {
        await fs.mkdir(process.env.REEL_TEMPLATE_LINT_KEEP, { recursive: true });
        const proj = (await studio.projects.resolve(id)).dir;
        await fs.copyFile(path.join(proj, 'scenes', `${b.scene}.html`), path.join(process.env.REEL_TEMPLATE_LINT_KEEP, `${spec.name}__${label(v).replace(/[^a-z0-9]+/gi, '-')}.html`));
      }
      reports.push({ template: spec.name, variant: label(v), counts: r.counts, issues: r.issues, ms: r.ms.total });
      if (r.page_errors?.length) failures.push(`${spec.name} (${label(v)}): page errors ${r.page_errors.join(' | ')}`);
      for (const i of r.issues.filter((x) => x.severity === 'error')) failures.push(`${spec.name} (${label(v)}): ${i.check} at ${i.t} s, ${i.element}: ${i.measured}`);
    });
    if (prev === undefined) delete process.env.REEL_LINT_CONCURRENCY;
    else process.env.REEL_LINT_CONCURRENCY = prev;
    if (process.env.REEL_TEMPLATE_LINT_REPORT) {
      reports.sort((a, b) => a.template.localeCompare(b.template) || a.variant.localeCompare(b.variant));
      await fs.writeFile(process.env.REEL_TEMPLATE_LINT_REPORT, JSON.stringify({ seconds: (Date.now() - t0) / 1000, builds: jobs.length, reports }, null, 1));
    }
    expect(reports.length).toBe(jobs.length);
    expect(failures).toEqual([]);
  }, ALL ? 3_600_000 : 600_000);
});

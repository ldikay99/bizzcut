// Editing styles (docs/AI.md "Styles"): the measured way a set of reference videos is edited - cut speed, shot
// lengths, transitions, zooms and camera moves, captions (place, size, words per caption), on-screen text cadence,
// framing of the face, palette, sound (music, effects, loudness) and the hook timings - kept per user and applied to
// any of their projects.
//
// - measure_style: 3-6 references of ONE format (videos the user brings: files, public links; social platforms are
//   refused by the reference import) are analysed by the engine (studio/reference.py, cached per file) and the numbers
//   are aggregated here. A reference that is not the same format as the others is left out, with the reason.
// - style_from_project: the same numbers read exactly from one of the user's own finished edits ("edit like I do").
// - apply_style: turns a style into edits for a project (captions, transitions on the cuts, camera moves on sentence
//   starts, sound design) checked like edit_clips and saved as ONE revision (or in a new version), and suggestions
//   for what the platform never does on its own (cutting footage, choosing music).
// - rules: short lines the user taught the style ("captions smaller", "no zooms in the first 3 s"), returned with it.
//
// Styles are the user's own data: stored per owner (tenant) in the server state, never listed to anyone else and never
// written to the idea vault with their reference names. Every number comes from a measurement; heuristics are named.
import crypto from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { HttpError, type Clip, type Plan } from '../types.js';
import { readJson, toJsonText, writeFileAtomic } from '../util/fsx.js';
import type { EditOp } from './assist.js';
import { findSpec } from './fxcheck.js';
import { setParams } from './control.js';
import type { Actor } from './scope.js';
import type { Studio } from './studio.js';
import { withVersion } from './versionScope.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
type A = Record<string, any>;

export const STYLE_VERSION = 1;
export const MAX_STYLES = 200;
export const MAX_RULES = 40;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const r2 = (x: number) => Math.round(x * 100) / 100;
const isObj = (v: unknown): v is A => typeof v === 'object' && v !== null && !Array.isArray(v);
const median = (xs: number[]): number | null => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const quantile = (xs: number[], q: number): number | null => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  return s[lo]! + (s[Math.min(s.length - 1, lo + 1)]! - s[lo]!) * (i - lo);
};
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const nz = (x: number | null, d = 3) => (x === null ? null : Math.round(x * 10 ** d) / 10 ** d);

// ---------------------------------------------------------------------------------------------------------------
// what one reference says
// ---------------------------------------------------------------------------------------------------------------

/** The numbers of one reference that make a style (from the analysis view of services/references.ts). */
export interface RefFacts {
  ref: string;
  duration: number;
  orientation: string;
  aspect: string;
  cuts_per_min: number;
  shot_median: number;
  shot_cv: number;
  cuts_by_third: number[];
  transitions: Record<string, number>;
  /** camera moves inside shots + zoom transitions, per minute */
  zooms_per_min: number;
  push_share: number;
  camera: Record<string, number>;
  talking_head_share: number;
  face_h: number | null;
  face_y: number | null;
  text_share: number;
  captions: boolean;
  caption_y: number | null;
  caption_size: number | null;
  text_changes_per_min: number;
  wpm: number | null;
  pause_median: number | null;
  pause_p90: number | null;
  first_word: number | null;
  first_cut: number | null;
  first_text: number | null;
  music: boolean;
  music_bed: boolean | null;
  sfx_per_min: number;
  hits_on_cut: number | null;
  loudness: number | null;
  bpm: number | null;
  palette: string[];
  pattern: string | null;
}

export function refFacts(v: A): RefFacts {
  const dur = Number(v.video?.duration) || 0;
  const W = Number(v.video?.width) || 1080;
  const H = Number(v.video?.height) || 1920;
  const shots = (v.shots ?? []) as A[];
  const trans = (v.transitions ?? []) as A[];
  const types: Record<string, number> = {};
  for (const t of trans) types[String(t.type)] = (types[String(t.type)] ?? 0) + 1;
  const camera: Record<string, number> = {};
  let zoomShots = 0;
  let pushShots = 0;
  for (const s of shots) {
    const c = String(s.motion?.camera ?? 'static');
    camera[c] = (camera[c] ?? 0) + Number(s.dur || 0);
    if (c === 'push in' || c === 'pull out') {
      zoomShots++;
      if (c === 'push in') pushShots++;
    }
  }
  for (const k of Object.keys(camera)) camera[k] = r3(camera[k]! / Math.max(1e-3, dur));
  const zoomTr = types.zoom ?? 0;
  const th = shots.filter((s) => s.kind === 'talking head');
  const thDur = th.reduce((a, s) => a + Number(s.dur || 0), 0);
  const text = v.text ?? {};
  const band = typeof text.caption_band_y === 'number' ? text.caption_band_y : null;
  // caption size (heuristic): the height of the text lines in the caption band, as a font size in frame widths
  let capSize: number | null = null;
  if (band !== null) {
    const hs: number[] = [];
    for (const s of shots) for (const b of (s.text_boxes ?? []) as number[][]) if (b.length === 4 && Math.abs(b[1]! + b[3]! / 2 - band) < 0.08 && Math.abs(b[0]! + b[2]! / 2 - 0.5) < 0.2) hs.push(b[3]!);
    const h = median(hs);
    if (h !== null) capSize = r3(Math.min(0.2, Math.max(0.03, h * (H / W) * 0.95)));
  }
  const words = (v.transcript?.words ?? []) as { w: string; s: number; e: number }[];
  let wpm: number | null = null;
  let pMed: number | null = null;
  let p90: number | null = null;
  if (words.length >= 10) {
    const gaps = words.slice(1).map((w, i) => w.s - words[i]!.e).filter((g) => g > 0.15);
    pMed = nz(median(gaps));
    p90 = nz(quantile(gaps, 0.9));
    const speech = ((v.audio?.voice?.segments ?? []) as number[][]).reduce((a, [s, e]) => a + Math.max(0, (e ?? 0) - (s ?? 0)), 0);
    const span = speech > 3 ? speech : words[words.length - 1]!.e - words[0]!.s;
    wpm = span > 1 ? r2((words.length / span) * 60) : null;
  }
  const audio = v.audio ?? {};
  const hits = ((audio.hits ?? []) as A[]).filter((h) => !h.in_speech);
  const cutTimes = trans.map((t) => Number(t.t));
  const onCut = hits.length ? hits.filter((h) => cutTimes.some((c) => Math.abs(c - Number(h.t)) <= 0.15)).length / hits.length : null;
  return {
    ref: String(v.ref),
    duration: r3(dur),
    orientation: String(v.video?.orientation ?? (H > W ? 'portrait' : 'landscape')),
    aspect: String(v.video?.aspect ?? ''),
    cuts_per_min: Number(v.pacing?.cuts_per_min) || 0,
    shot_median: Number(v.pacing?.shot_median) || dur,
    shot_cv: Number(v.pacing?.regularity_cv) || 0,
    cuts_by_third: (v.pacing?.cuts_per_min_by_third ?? []) as number[],
    transitions: types,
    zooms_per_min: r3(((zoomShots + zoomTr) / Math.max(1e-3, dur)) * 60),
    push_share: zoomShots ? r3(pushShots / zoomShots) : 0,
    camera,
    talking_head_share: r3(thDur / Math.max(1e-3, dur)),
    face_h: nz(median(th.map((s) => Number(s.faces?.h)).filter((x) => x > 0))),
    face_y: nz(median(th.map((s) => Number(s.faces?.y)).filter((x) => x > 0))),
    text_share: Number(text.frames_with_text) || 0,
    captions: text.captions_likely === true,
    caption_y: band,
    caption_size: capSize,
    text_changes_per_min: Number(text.changes_per_min) || 0,
    wpm,
    pause_median: pMed,
    pause_p90: p90,
    first_word: words.length ? r3(words[0]!.s) : null,
    first_cut: cutTimes.length ? r3(cutTimes[0]!) : null,
    first_text: (text.changes ?? []).length ? r3(Number(text.changes[0])) : null,
    music: audio.music?.present === true,
    music_bed: typeof audio.music?.bed_under_voice === 'boolean' ? audio.music.bed_under_voice : null,
    sfx_per_min: r3((Number(audio.effects?.hits_outside_speech ?? hits.length) / Math.max(1e-3, dur)) * 60),
    hits_on_cut: onCut === null ? null : r3(onCut),
    loudness: typeof audio.loudness_lufs === 'number' ? r2(audio.loudness_lufs) : null,
    bpm: audio.beat?.periodic ? Number(audio.beat.bpm) : null,
    palette: ((v.palette?.overall ?? []) as { hex: string }[]).slice(0, 4).map((c) => c.hex),
    pattern: v.structure?.pattern ?? null,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// one format: references that do not fit are left out
// ---------------------------------------------------------------------------------------------------------------

export function formatGroups(facts: RefFacts[]): { kept: RefFacts[]; left_out: { ref: string; why: string }[] } {
  if (facts.length < 3) return { kept: facts, left_out: [] };
  const left: { ref: string; why: string }[] = [];
  const orient = new Map<string, number>();
  for (const f of facts) orient.set(f.orientation, (orient.get(f.orientation) ?? 0) + 1);
  const major = [...orient.entries()].sort((a, b) => b[1] - a[1])[0]![0];
  const thMed = median(facts.map((f) => f.talking_head_share))!;
  const cpmMed = median(facts.map((f) => f.cuts_per_min))!;
  const capMajor = facts.filter((f) => f.captions).length * 2 >= facts.length;
  for (const f of facts) {
    const why: string[] = [];
    if (f.orientation !== major) why.push(`${f.orientation} while the others are ${major}`);
    if (Math.abs(f.talking_head_share - thMed) > 0.5) why.push(`a talking head ${Math.round(f.talking_head_share * 100)} % of the time against ${Math.round(thMed * 100)} % for the others`);
    if (cpmMed > 2 && (f.cuts_per_min > cpmMed * 3 || f.cuts_per_min < cpmMed / 3)) why.push(`${f.cuts_per_min} cuts per minute against ${r2(cpmMed)} for the others`);
    if (why.length && f.captions !== capMajor) why.push(f.captions ? 'burned-in captions the others do not have' : 'no burned-in captions');
    if (why.length) left.push({ ref: f.ref, why: why.join('; ') });
  }
  // only a minority is left out, and at least 3 stay
  if (left.length * 2 >= facts.length || facts.length - left.length < 3) return { kept: facts, left_out: [] };
  const out = new Set(left.map((l) => l.ref));
  return { kept: facts.filter((f) => !out.has(f.ref)), left_out: left };
}

// ---------------------------------------------------------------------------------------------------------------
// the style
// ---------------------------------------------------------------------------------------------------------------

export interface Style {
  id: string;
  name: string;
  version: number;
  created: string;
  updated: string;
  source: { kind: 'references' | 'project' | 'manual'; references?: number; seconds?: number; refs?: string[]; left_out?: { ref: string; why: string }[]; project?: string };
  format: string;
  orientation: string | null;
  pace: { cuts_per_min: number | null; cuts_per_10s: number | null; median_shot_s: number | null; regularity_cv: number | null; wpm: number | null; pause_median_s: number | null; max_pause_s: number | null; cuts_by_third: (number | null)[] };
  transitions: { per_min: number | null; mix: Record<string, number> };
  zoom: { per_min: number | null; kind: 'push' | 'punch' | 'none'; on: string };
  camera: Record<string, number>;
  captions: { present: boolean; share: number | null; y: number | null; size: number | null; words_per_caption: number | null; changes_per_min: number | null; accent?: string | null; font?: string | null; case?: string | null };
  text: { share: number | null; changes_per_min: number | null };
  face: { talking_head_share: number | null; height: number | null; y: number | null };
  look: { palette: string[] };
  sound: { music_share: number | null; music_bed_share: number | null; sfx_per_min: number | null; hits_on_cut_share: number | null; loudness_lufs: number | null; bpm: number | null };
  hook: { first_word_s: number | null; first_cut_s: number | null; first_text_s: number | null };
  spread: Record<string, { min: number; max: number }>;
  warnings: string[];
  rules: string[];
  per_reference?: Partial<RefFacts>[];
  heuristics: string;
}

const HEURISTICS =
  'cuts, transitions, camera moves, faces, text areas, caption band and size, music, effects and pauses are measured by heuristics (frame differences, optical flow, face detection, stroke patterns without OCR, VAD and spectral features): ' +
  'look at the references\' keyframes before trusting a number that matters, and correct the style with update_style (font, accent, case are never measured: set them after looking)';

/** Aggregate the facts of several references (one format) into a style. */
export function aggregate(all: RefFacts[], name: string, kind: Style['source']['kind'] = 'references'): Omit<Style, 'id' | 'created' | 'updated'> {
  const { kept, left_out } = formatGroups(all);
  const m = (f: (x: RefFacts) => number | null | undefined, d = 3) => nz(median(kept.map(f).filter((x): x is number => typeof x === 'number' && Number.isFinite(x))), d);
  const share = (f: (x: RefFacts) => boolean) => (kept.length ? r2(kept.filter(f).length / kept.length) : null);
  const totalCuts: Record<string, number> = {};
  let n = 0;
  for (const f of kept) for (const [k, c] of Object.entries(f.transitions)) {
    totalCuts[k] = (totalCuts[k] ?? 0) + c;
    n += c;
  }
  const mix = Object.fromEntries(Object.entries(totalCuts).map(([k, c]) => [k, r2(c / Math.max(1, n))]));
  const camera: Record<string, number> = {};
  for (const f of kept) for (const [k, s] of Object.entries(f.camera)) camera[k] = (camera[k] ?? 0) + s / kept.length;
  for (const k of Object.keys(camera)) camera[k] = r2(camera[k]!);
  const cpm = m((f) => f.cuts_per_min, 2);
  const wpm = m((f) => f.wpm, 1);
  const textCpm = m((f) => f.text_changes_per_min, 2);
  const capShare = share((f) => f.captions);
  const captions = (capShare ?? 0) >= 0.5;
  const zpm = m((f) => f.zooms_per_min, 2);
  const push = m((f) => f.push_share, 2);
  const spread: Style['spread'] = {};
  const sp = (key: string, f: (x: RefFacts) => number | null) => {
    const xs = kept.map(f).filter((x): x is number => typeof x === 'number');
    if (xs.length >= 2) spread[key] = { min: r2(Math.min(...xs)), max: r2(Math.max(...xs)) };
  };
  sp('cuts_per_min', (f) => f.cuts_per_min);
  sp('wpm', (f) => f.wpm);
  sp('zooms_per_min', (f) => f.zooms_per_min);
  sp('duration', (f) => f.duration);
  const warnings: string[] = [];
  if (all.length < 3 && kind === 'references') warnings.push(`only ${all.length} reference${all.length === 1 ? '' : 's'}: 3 to 6 of the same format make a reliable style`);
  if (left_out.length) warnings.push(`using ${kept.length} of ${all.length}: ${left_out.length} look like another format (${left_out.map((l) => l.why).join(' / ')})`);
  if (spread.cuts_per_min && spread.cuts_per_min.max > 2.5 * Math.max(0.5, spread.cuts_per_min.min)) warnings.push(`the cut speed varies a lot between the references (${spread.cuts_per_min.min} to ${spread.cuts_per_min.max} cuts per minute)`);
  const orient = kept.length ? kept.map((f) => f.orientation).sort((a, b) => kept.filter((f) => f.orientation === b).length - kept.filter((f) => f.orientation === a).length)[0]! : null;
  const th = m((f) => f.talking_head_share, 2);
  const palette: string[] = [];
  for (const f of kept) for (const c of f.palette.slice(0, 2)) if (!palette.includes(c) && palette.length < 6) palette.push(c);
  const pace = {
    cuts_per_min: cpm,
    cuts_per_10s: cpm === null ? null : r2(cpm / 6),
    median_shot_s: m((f) => f.shot_median, 2),
    regularity_cv: m((f) => f.shot_cv, 2),
    wpm,
    pause_median_s: m((f) => f.pause_median, 2),
    max_pause_s: m((f) => f.pause_p90, 2),
    cuts_by_third: [0, 1, 2].map((i) => m((f) => f.cuts_by_third[i] ?? null, 2)),
  };
  const format = [
    orient ? `${orient} videos` : 'videos',
    th !== null ? (th >= 0.6 ? 'with a talking head most of the time' : th >= 0.25 ? 'mixing a talking head with other shots' : 'mostly without a person on screen') : '',
    captions ? 'with burned-in captions' : 'without burned-in captions',
    cpm !== null ? `a cut every ${cpm > 0 ? r2(60 / cpm) : '-'} s` : '',
  ]
    .filter(Boolean)
    .join(', ');
  return {
    name,
    version: STYLE_VERSION,
    source: { kind, references: all.length, seconds: r2(all.reduce((a, f) => a + f.duration, 0)), refs: all.map((f) => f.ref), ...(left_out.length ? { left_out } : {}) },
    format,
    orientation: orient,
    pace,
    transitions: { per_min: cpm, mix },
    zoom: { per_min: zpm, kind: zpm === null || zpm < 0.5 ? 'none' : (push ?? 0) >= 0.5 ? 'push' : 'punch', on: 'sentence_start' },
    camera,
    captions: {
      present: captions,
      share: capShare,
      y: captions ? m((f) => (f.captions ? f.caption_y : null), 3) : null,
      size: captions ? m((f) => (f.captions ? f.caption_size : null), 3) : null,
      words_per_caption: captions && wpm && textCpm && textCpm > 0 ? Math.max(1, Math.min(8, Math.round(wpm / textCpm))) : null,
      changes_per_min: textCpm,
      accent: null,
      font: null,
      case: null,
    },
    text: { share: m((f) => f.text_share, 2), changes_per_min: textCpm },
    face: { talking_head_share: th, height: m((f) => f.face_h), y: m((f) => f.face_y) },
    look: { palette },
    sound: {
      music_share: share((f) => f.music),
      music_bed_share: share((f) => f.music_bed === true),
      sfx_per_min: m((f) => f.sfx_per_min, 2),
      hits_on_cut_share: m((f) => f.hits_on_cut, 2),
      loudness_lufs: m((f) => f.loudness, 1),
      bpm: m((f) => f.bpm, 1),
    },
    hook: { first_word_s: m((f) => f.first_word, 2), first_cut_s: m((f) => f.first_cut, 2), first_text_s: m((f) => f.first_text, 2) },
    spread,
    warnings,
    rules: [],
    per_reference: all.map((f) => ({ ref: f.ref, duration: f.duration, cuts_per_min: f.cuts_per_min, wpm: f.wpm, captions: f.captions, music: f.music, zooms_per_min: f.zooms_per_min, pattern: f.pattern })),
    heuristics: HEURISTICS,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// the store (per owner)
// ---------------------------------------------------------------------------------------------------------------

const STYLE_ID = /^st_[a-z0-9-]{1,48}$/;
const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'style';

export class StyleStore {
  constructor(private stateDir: string) {}

  /** one folder per owner (tenant), named by a hash: an owner id never becomes a path */
  private dir(owner: string) {
    return path.join(this.stateDir, 'styles', crypto.createHash('sha256').update(`owner:${owner}`).digest('hex').slice(0, 24));
  }

  private file(owner: string, id: string) {
    if (!STYLE_ID.test(id)) throw new HttpError(400, `style ${JSON.stringify(id)}: a style id from list_styles (st_...)`);
    return path.join(this.dir(owner), `${id}.json`);
  }

  async list(owner: string): Promise<Style[]> {
    const dir = this.dir(owner);
    const names = await fs.readdir(dir).catch(() => [] as string[]);
    const out: Style[] = [];
    for (const n of names.filter((x) => x.endsWith('.json')).sort()) {
      const s = await readJson<Style>(path.join(dir, n)).catch(() => undefined);
      if (s && typeof s.id === 'string' && STYLE_ID.test(s.id)) out.push(s);
    }
    return out;
  }

  async get(owner: string, idOrName: string): Promise<Style> {
    if (typeof idOrName === 'string' && STYLE_ID.test(idOrName)) {
      const s = await readJson<Style>(this.file(owner, idOrName)).catch(() => undefined);
      if (s) return s;
    }
    const all = await this.list(owner);
    const hit = all.find((s) => s.name.toLowerCase() === String(idOrName).trim().toLowerCase());
    if (hit) return hit;
    throw new HttpError(404, `style ${JSON.stringify(idOrName)} not found${all.length ? `: your styles are ${all.map((s) => `${s.id} ("${s.name}")`).join(', ')}` : ': you have no styles yet (measure_style or style_from_project makes one)'}`);
  }

  async put(owner: string, s: Style): Promise<Style> {
    await fs.mkdir(this.dir(owner), { recursive: true });
    await writeFileAtomic(this.file(owner, s.id), toJsonText(s));
    return s;
  }

  async create(owner: string, body: Omit<Style, 'id' | 'created' | 'updated'>, opts: { replace?: boolean } = {}): Promise<Style> {
    const all = await this.list(owner);
    const same = all.find((s) => s.name.toLowerCase() === body.name.trim().toLowerCase());
    if (same && !opts.replace) throw new HttpError(409, `a style named "${body.name}" exists (${same.id}): pass replace: true to measure it again, or another name`);
    if (!same && all.length >= MAX_STYLES) throw new HttpError(413, `at most ${MAX_STYLES} styles per user: delete_style one first`);
    const base = `st_${slug(body.name)}`;
    let id = same?.id ?? base;
    for (let i = 2; !same && all.some((s) => s.id === id); i++) id = `${base}-${i}`;
    const now = new Date().toISOString();
    return this.put(owner, { ...body, rules: same?.rules ?? body.rules ?? [], id, created: same?.created ?? now, updated: now } as Style);
  }

  async remove(owner: string, id: string): Promise<boolean> {
    const s = await this.get(owner, id);
    await fs.rm(this.file(owner, s.id), { force: true });
    return true;
  }
}

export function styleStore(studio: Studio): StyleStore {
  return new StyleStore(studio.cfg.stateDir);
}

/** What list_styles shows: one line per style. */
export function styleSummary(s: Style) {
  return {
    id: s.id,
    name: s.name,
    from: s.source.kind === 'references' ? `${s.source.references} reference${s.source.references === 1 ? '' : 's'}` : s.source.kind === 'project' ? 'one of your edits' : 'built by hand',
    format: s.format,
    cuts_per_min: s.pace.cuts_per_min,
    captions: s.captions.present,
    zoom: s.zoom.kind,
    music: (s.sound.music_share ?? 0) >= 0.5,
    rules: s.rules.length,
    updated: s.updated,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// measure
// ---------------------------------------------------------------------------------------------------------------

export interface MeasureInput {
  id: string;
  name: string;
  /** files of the project (import_asset / upload first) */
  assets?: string[];
  /** references analysed before (r_...) */
  refs?: string[];
  /** public direct links to video files (social platforms are refused: the user brings the file) */
  urls?: string[];
  replace?: boolean;
}

export async function measureStyle(studio: Studio, actor: Actor, input: MeasureInput, opts: { wait?: boolean; signal?: AbortSignal } = {}) {
  const name = String(input.name ?? '').trim();
  if (!name || name.length > 60) throw new HttpError(400, 'name: 1 to 60 characters, e.g. "Fast captions talking head"');
  const items = [...(input.assets ?? []).map((a) => ({ asset: a })), ...(input.refs ?? []).map((r) => ({ ref: r })), ...(input.urls ?? []).map((u) => ({ url: u }))];
  if (!items.length) throw new HttpError(400, 'give 3 to 6 references of ONE format: assets (files of the project), refs (r_... from analyze_reference) or urls (public direct links to the files)');
  if (items.length > 8) throw new HttpError(400, `at most 8 references per style (got ${items.length}): 3 to 6 of one format is best`);
  const t0 = Date.now();
  const started = [];
  for (const it of items) started.push(await studio.references.start(actor, { id: input.id, ...it, transcribe: true }));
  const jobs = started.filter((s) => s.job).map((s) => s.job!);
  if (jobs.length && !opts.wait) {
    return {
      state: 'analysing',
      refs: started.map((s) => s.ref),
      jobs: jobs.map((j) => ({ jobId: j.id, state: j.state })),
      next: `the references are being analysed (about half their length each, once; cached after): call measure_style again with refs ${JSON.stringify(started.map((s) => s.ref))} and the same name, or pass wait: true`,
    };
  }
  for (const j of jobs) {
    const done = await studio.jobs.wait(j.id);
    if (done.state !== 'done') throw new HttpError(422, `the analysis of a reference ${done.state === 'error' ? `failed: ${done.error ?? 'engine error'}` : done.state}: ${JSON.stringify(done.result ?? null)}`);
    if (opts.signal?.aborted) throw new HttpError(499, 'cancelled');
  }
  const facts: RefFacts[] = [];
  const skipped: string[] = [];
  for (const s of started) {
    const { view } = await studio.references.view(input.id, s.ref);
    if (view.kind !== 'video') skipped.push(`${s.ref} is ${view.kind === 'image' ? 'an image' : 'a sound file'}: a style is measured on videos`);
    else facts.push(refFacts(view));
  }
  if (!facts.length) throw new HttpError(400, `no video among the references: ${skipped.join('; ')}`);
  const body = aggregate(facts, name, 'references');
  body.warnings.push(...skipped);
  const style = await styleStore(studio).create(actor.owner, body, { replace: input.replace });
  return { state: 'done', seconds: r2((Date.now() - t0) / 1000), cached: jobs.length === 0, style, next: 'apply_style {id, style} turns it into edits (suggest first); update_style adds the font, accent and case you see in the references, and rules' };
}

// ---------------------------------------------------------------------------------------------------------------
// a style from one of the user's own edits (exact: read from the plan, not measured from pixels)
// ---------------------------------------------------------------------------------------------------------------

const TRANSITION_KIND: Record<string, string> = {
  flash: 'flash',
  'light-leak': 'flash',
  'blur-dissolve': 'dissolve',
  dissolve: 'dissolve',
  dip: 'fade',
  'zoom-in': 'zoom',
  'zoom-out': 'zoom',
  'zoom-through': 'zoom',
  'crash-zoom': 'zoom',
  'zoom-blur': 'zoom',
  'spin-zoom': 'zoom',
  'shake-cut': 'cut',
};

export async function styleFromProject(studio: Studio, actor: Actor, id: string, name: string, opts: { replace?: boolean } = {}) {
  const ref = await studio.projects.resolve(id);
  const plan = await studio.projects.readPlan(ref);
  const tl = await studio.projects.readTimeline(ref);
  const { words } = await studio.projects.readWords(ref);
  const dur = Number(tl?.duration) || Math.max(1, ...plan.effects.map((c) => c.end));
  const cuts = (tl?.cuts ?? []) as number[];
  const on = (c: Clip) => c.enabled !== false && String(c.enabled) !== '0';
  const clips = plan.effects.filter(on);
  const trans = clips.filter((c) => String(c.track ?? '').startsWith('transitions'));
  const mix: Record<string, number> = {};
  for (const c of trans) mix[TRANSITION_KIND[c.fx] ?? 'other'] = (mix[TRANSITION_KIND[c.fx] ?? 'other'] ?? 0) + 1;
  const bare = Math.max(0, cuts.length - trans.length);
  if (bare) mix.cut = (mix.cut ?? 0) + bare;
  const total = Object.values(mix).reduce((a, b) => a + b, 0);
  const cam = clips.filter((c) => String(c.track ?? '').startsWith('camera'));
  const caps = clips.filter((c) => c.fx === 'captions');
  const capDur = caps.reduce((a, c) => a + (c.end - c.start), 0);
  const cap = caps[0];
  const num = (v: unknown) => (v === undefined || v === null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
  const cat = await studio.catalog.get().catch(() => null);
  const capSpec = cap ? findSpec(cat, 'captions').spec : undefined;
  const capDefault = (k: string) => capSpec?.params.find((p) => p.key === k)?.default;
  const gaps = words.slice(1).map((w, i) => w.s - words[i]!.e).filter((g) => g > 0.15);
  const graphics = clips.filter((c) => /^(overlay|text)/.test(String(c.track ?? '')));
  const cpm = r2((cuts.length / dur) * 60);
  const pushes = cam.filter((c) => c.fx === 'lean-in').length;
  const body: Omit<Style, 'id' | 'created' | 'updated'> = {
    name,
    version: STYLE_VERSION,
    source: { kind: 'project', project: ref.id, seconds: r2(dur) },
    format: `your own edit of ${ref.id}`,
    orientation: null,
    pace: {
      cuts_per_min: cpm,
      cuts_per_10s: r2(cpm / 6),
      median_shot_s: nz(median(cuts.map((c, i) => c - (i ? cuts[i - 1]! : 0)).concat(cuts.length ? [dur - cuts[cuts.length - 1]!] : [dur])), 2),
      regularity_cv: null,
      wpm: words.length >= 10 ? r2((words.length / Math.max(1, words[words.length - 1]!.e - words[0]!.s)) * 60) : null,
      pause_median_s: nz(median(gaps), 2),
      max_pause_s: nz(quantile(gaps, 0.9), 2),
      cuts_by_third: [0, 1, 2].map((i) => r2((cuts.filter((c) => c >= (i * dur) / 3 && c < ((i + 1) * dur) / 3).length / (dur / 3)) * 60)),
    },
    transitions: { per_min: cpm, mix: Object.fromEntries(Object.entries(mix).map(([k, v]) => [k, r2(v / Math.max(1, total))])) },
    zoom: { per_min: r2((cam.length / dur) * 60), kind: !cam.length ? 'none' : pushes * 2 >= cam.length ? 'push' : 'punch', on: 'sentence_start' },
    camera: {},
    captions: {
      present: capDur > dur * 0.3,
      share: r2(Math.min(1, capDur / dur)),
      y: cap ? (num(cap.y) ?? num(capDefault('y'))) : null,
      size: cap ? (num(cap.size) ?? num(capDefault('size'))) : null,
      words_per_caption: cap ? (num(cap.max) ?? num(capDefault('max'))) : null,
      changes_per_min: null,
      accent: cap ? String(cap.accent ?? capDefault('accent') ?? '') || null : null,
      font: cap ? String(cap.font ?? capDefault('font') ?? '') || null : null,
      case: null,
    },
    text: { share: r2(Math.min(1, graphics.reduce((a, c) => a + (c.end - c.start), 0) / dur)), changes_per_min: r2((graphics.length / dur) * 60) },
    face: { talking_head_share: null, height: null, y: null },
    look: { palette: [] },
    sound: { music_share: isObj(plan.music) ? 1 : 0, music_bed_share: isObj(plan.music) ? 1 : 0, sfx_per_min: plan.sfx === false ? 0 : null, hits_on_cut_share: null, loudness_lufs: typeof plan.loudness === 'number' ? plan.loudness : plan.loudness === 'social' ? -12 : plan.loudness === 'reference' ? -14 : -10, bpm: null },
    hook: { first_word_s: words.length ? r2(words[0]!.s) : null, first_cut_s: cuts.length ? r2(cuts[0]!) : null, first_text_s: graphics.length ? r2(Math.min(...graphics.map((c) => c.start))) : null },
    spread: {},
    warnings: [],
    rules: [],
    heuristics: 'read exactly from the plan of your edit (clips, cuts, words): nothing is estimated',
  };
  return { style: await styleStore(studio).create(actor.owner, body, opts) };
}

// ---------------------------------------------------------------------------------------------------------------
// update (numbers the AI saw, rules)
// ---------------------------------------------------------------------------------------------------------------

const EDITABLE: Record<string, { type: 'number' | 'string' | 'enum' | 'bool'; min?: number; max?: number; options?: string[] }> = {
  'pace.cuts_per_min': { type: 'number', min: 0, max: 120 },
  'pace.max_pause_s': { type: 'number', min: 0.05, max: 3 },
  'pace.wpm': { type: 'number', min: 40, max: 400 },
  'transitions.per_min': { type: 'number', min: 0, max: 120 },
  'zoom.per_min': { type: 'number', min: 0, max: 60 },
  'zoom.kind': { type: 'enum', options: ['push', 'punch', 'none'] },
  'zoom.on': { type: 'enum', options: ['sentence_start', 'emphasis', 'every_cut'] },
  'captions.present': { type: 'bool' },
  'captions.y': { type: 'number', min: 0.1, max: 0.95 },
  'captions.size': { type: 'number', min: 0.03, max: 0.2 },
  'captions.words_per_caption': { type: 'number', min: 1, max: 8 },
  'captions.accent': { type: 'string' },
  'captions.font': { type: 'string' },
  'captions.case': { type: 'enum', options: ['lower', 'upper', 'sentence'] },
  'sound.music_share': { type: 'number', min: 0, max: 1 },
  'sound.sfx_per_min': { type: 'number', min: 0, max: 120 },
  'text.changes_per_min': { type: 'number', min: 0, max: 120 },
  format: { type: 'string' },
};

export async function updateStyle(studio: Studio, actor: Actor, idOrName: string, patch: { name?: string; set?: Record<string, unknown>; add_rules?: string[]; remove_rules?: number[]; transitions_mix?: Record<string, number> }) {
  const store = styleStore(studio);
  const s = await store.get(actor.owner, idOrName);
  const errors: string[] = [];
  const next: Style = structuredClone(s);
  if (patch.name !== undefined) {
    const n = String(patch.name).trim();
    if (!n || n.length > 60) errors.push('name: 1 to 60 characters');
    else if ((await store.list(actor.owner)).some((x) => x.id !== s.id && x.name.toLowerCase() === n.toLowerCase())) errors.push(`name: another style is called "${n}"`);
    else next.name = n;
  }
  for (const [k, v] of Object.entries(patch.set ?? {})) {
    const d = EDITABLE[k];
    if (!d) {
      errors.push(`${k}: not editable here; editable: ${Object.keys(EDITABLE).join(', ')}`);
      continue;
    }
    let val: unknown = v;
    if (v === null) val = null;
    else if (d.type === 'number') {
      const n = Number(v);
      if (!Number.isFinite(n) || n < d.min! || n > d.max!) {
        errors.push(`${k} = ${JSON.stringify(v)}: a number from ${d.min} to ${d.max}`);
        continue;
      }
      val = n;
    } else if (d.type === 'enum' && !d.options!.includes(String(v))) {
      errors.push(`${k}: one of ${d.options!.join(', ')}`);
      continue;
    } else if (d.type === 'bool') val = v === true || v === 'true' || v === 1;
    else if (d.type === 'string') val = String(v).slice(0, 200);
    const [a, b] = k.split('.');
    if (b) (next as unknown as A)[a!][b] = val;
    else (next as unknown as A)[a!] = val;
  }
  if (patch.transitions_mix) {
    const mix = patch.transitions_mix;
    const kinds = ['cut', 'flash', 'dissolve', 'zoom', 'fade'];
    const bad = Object.keys(mix).filter((k) => !kinds.includes(k));
    if (bad.length) errors.push(`transitions_mix: kinds are ${kinds.join(', ')} (not ${bad.join(', ')})`);
    else if (Object.values(mix).some((x) => !(Number(x) >= 0))) errors.push('transitions_mix: shares are numbers >= 0');
    else {
      const t = Object.values(mix).reduce((a, b) => a + Number(b), 0) || 1;
      next.transitions.mix = Object.fromEntries(Object.entries(mix).map(([k, x]) => [k, r2(Number(x) / t)]));
    }
  }
  for (const i of [...(patch.remove_rules ?? [])].sort((a, b) => b - a)) {
    if (!Number.isInteger(i) || i < 0 || i >= next.rules.length) errors.push(`remove_rules: rule ${i} does not exist (0 to ${next.rules.length - 1})`);
    else next.rules.splice(i, 1);
  }
  for (const r of patch.add_rules ?? []) {
    const line = String(r).trim().replace(/\s+/g, ' ');
    if (!line || line.length > 300) errors.push('add_rules: each rule is one line of 1 to 300 characters');
    else if (!next.rules.some((x) => x.toLowerCase() === line.toLowerCase())) next.rules.push(line);
  }
  if (next.rules.length > MAX_RULES) errors.push(`at most ${MAX_RULES} rules per style: remove some first`);
  if (errors.length) throw new HttpError(400, `${errors.length} problem${errors.length === 1 ? '' : 's'}, nothing was saved:\n${errors.join('\n')}`);
  next.updated = new Date().toISOString();
  return store.put(actor.owner, next);
}

// ---------------------------------------------------------------------------------------------------------------
// apply
// ---------------------------------------------------------------------------------------------------------------

export const STYLE_PARTS = ['captions', 'transitions', 'zoom', 'sound'] as const;
export type StylePart = (typeof STYLE_PARTS)[number];

/** our transitions for each measured kind, in the order they are used (the user's rejected ones never) */
const TRANSITION_FOR: Record<string, string[]> = {
  flash: ['flash', 'light-leak'],
  dissolve: ['blur-dissolve'],
  zoom: ['zoom-in', 'zoom-through'],
  fade: ['dip', 'blur-dissolve'],
};

/** Even spread of `k` picks over `n` slots (deterministic). */
function spreadPick(n: number, k: number): number[] {
  if (k <= 0 || n <= 0) return [];
  if (k >= n) return Array.from({ length: n }, (_, i) => i);
  return Array.from({ length: k }, (_, i) => Math.min(n - 1, Math.floor(((i + 0.5) * n) / k)));
}

export interface ApplyOptions {
  parts?: StylePart[];
  mode?: 'suggest' | 'apply';
  /** apply into a new version with this name (the current edit stays as it is) */
  new_version?: string;
  media?: Parameters<typeof setParams>[2]['media'];
}

export async function applyStyle(studio: Studio, actor: Actor, id: string, styleRef: string, opts: ApplyOptions = {}) {
  const style = await styleStore(studio).get(actor.owner, styleRef);
  const parts = new Set<StylePart>(opts.parts?.length ? opts.parts : STYLE_PARTS);
  const ref = await studio.projects.resolve(id);
  const plan: Plan = await studio.projects.readPlan(ref);
  const tl = await studio.projects.readTimeline(ref);
  const transcript = await studio.getTranscript(id).catch(() => ({ sentences: [] as { s: number; e: number; text: string }[] }));
  const cat = await studio.catalog.get().catch(() => null);
  const has = (fx: string) => !cat?.effects.length || !!findSpec(cat, fx).spec;
  const dur = Number(tl?.duration) || Math.max(0, ...plan.effects.map((c) => c.end));
  const cuts = ((tl?.cuts ?? []) as number[]).filter((c) => c > 0.05 && c < dur - 0.05);
  const ops: EditOp[] = [];
  const set: Record<string, unknown> = {};
  const done: string[] = [];
  const suggestions: { what: string; call?: { tool: string; arguments: Record<string, unknown> } }[] = [];

  if (parts.has('captions')) {
    const c = style.captions;
    const caps = plan.effects.filter((x) => x.fx === 'captions');
    if (!c.present) {
      if (caps.length) suggestions.push({ what: `the style has no burned-in captions: this project has ${caps.length} captions clip${caps.length === 1 ? '' : 's'} (remove them if the user wants the look exactly)` });
    } else {
      const params: Record<string, unknown> = {};
      if (c.words_per_caption) params.max = Math.max(1, Math.min(8, Math.round(c.words_per_caption)));
      if (c.size) params.size = r3(Math.max(0.03, Math.min(0.2, c.size)));
      if (c.y) params.y = r3(Math.max(0.1, Math.min(0.95, c.y)));
      if (c.accent) params.accent = c.accent;
      if (c.font) params.font = c.font;
      // only what the captions effect of this catalog takes
      const keys = cat?.effects.length ? new Set((findSpec(cat, 'captions').spec?.params ?? []).map((p) => p.key)) : null;
      for (const k of Object.keys(params)) if (keys && !keys.has(k)) {
        suggestions.push({ what: `the style's captions ${k} (${params[k]}) has no captions param here: set it on a text effect if needed` });
        delete params[k];
      }
      if (caps.length) {
        for (const x of caps) ops.push({ op: 'update', clipId: x.id, params });
        done.push(`captions restyled (${Object.entries(params).map(([k, v]) => `${k} ${v}`).join(', ') || 'no measured values'})`);
      } else if (dur > 0) {
        ops.push({ op: 'add', fx: 'captions', start: 0, end: r3(dur), params });
        done.push(`captions over the whole video (${Object.entries(params).map(([k, v]) => `${k} ${v}`).join(', ')})`);
      }
      if (!transcript.sentences.length) suggestions.push({ what: 'captions read the words: transcribe the project first', call: { tool: 'transcribe', arguments: { id, wait: true } } });
    }
  }

  if (parts.has('transitions') && cuts.length) {
    const taken = new Set(plan.effects.filter((x) => String(x.track ?? '').startsWith('transitions')).map((x) => r3(Number(x.at ?? (x.start + x.end) / 2))));
    const free = cuts.filter((t) => ![...taken].some((a) => Math.abs(a - t) < 0.12));
    const mix = style.transitions.mix;
    const kinds = Object.entries(mix).filter(([k]) => k !== 'cut' && TRANSITION_FOR[k]).sort((a, b) => b[1] - a[1]);
    const nonCut = kinds.reduce((a, [, s]) => a + s, 0);
    const k = Math.round(free.length * Math.min(1, nonCut));
    const picks = spreadPick(free.length, k);
    const counts = kinds.map(([kind, s]) => [kind, Math.round((k * s) / Math.max(1e-6, nonCut))] as [string, number]);
    const queue: string[] = [];
    for (const [kind, n] of counts) {
      const fxs = (TRANSITION_FOR[kind] ?? []).filter(has);
      for (let i = 0; i < n && fxs.length; i++) queue.push(fxs[i % fxs.length]!);
    }
    // interleave the kinds so the same transition never runs three times in a row
    queue.sort((a, b) => queue.indexOf(a) - queue.indexOf(b));
    const order: string[] = [];
    const pools = new Map<string, number>();
    for (const q of queue) pools.set(q, (pools.get(q) ?? 0) + 1);
    while (order.length < queue.length) for (const [fx, n] of pools) if (n > 0) { order.push(fx); pools.set(fx, n - 1); }
    picks.forEach((ci, i) => {
      const fx = order[i];
      if (fx) ops.push({ op: 'add', fx, start: 0, params: { at: free[ci]! } } as EditOp);
    });
    if (picks.length) done.push(`${Math.min(picks.length, order.length)} transitions on ${free.length} free cuts (${counts.map(([kd, n]) => `${n} ${kd}`).join(', ')}); ${free.length - Math.min(picks.length, order.length)} stay hard cuts like the references`);
    else if (free.length) done.push(`the references use hard cuts: the ${free.length} free cuts stay hard cuts`);
    if (mix.cut && mix.cut > 0.5) suggestions.push({ what: `the references are ${Math.round(mix.cut * 100)} % hard cuts; the editorial rules ask for a transition on every cut chosen by intent: tell the user which way this edit goes` });
  }

  if (parts.has('zoom') && style.zoom.kind !== 'none' && (style.zoom.per_min ?? 0) > 0 && dur > 0) {
    const want = Math.round(((style.zoom.per_min ?? 0) * dur) / 60);
    const cam = plan.effects.filter((x) => String(x.track ?? '') === 'camera');
    const fx = style.zoom.kind === 'push' ? 'lean-in' : 'punch-in';
    const len = style.zoom.kind === 'push' ? 2.5 : 1.2;
    const starts = transcript.sentences.map((s) => r3(s.s)).filter((t) => t >= 0.8 && t < dur - 0.6);
    const free = starts.filter((t) => !cam.some((c) => c.start < t + len && c.end > t - 0.1) && !cuts.some((c) => Math.abs(c - t) < 0.25));
    const picks = spreadPick(free.length, Math.max(0, want - cam.length));
    let last = -1e9;
    let n = 0;
    for (const i of picks) {
      const t = free[i]!;
      if (t - last < len + 0.5 || !has(fx)) continue;
      const next = transcript.sentences.find((s) => s.s > t + 0.2);
      const end = r3(Math.min(dur, t + (style.zoom.kind === 'push' && next ? Math.max(1, Math.min(4, next.s - t)) : len)));
      ops.push({ op: 'add', fx, start: t, end });
      last = end;
      n++;
    }
    if (n) done.push(`${n} ${fx} on sentence starts (${style.zoom.per_min} per minute in the style${cam.length ? `, ${cam.length} camera moves already there` : ''})`);
    else if (!transcript.sentences.length) suggestions.push({ what: 'camera moves go on sentence starts: transcribe the project first', call: { tool: 'transcribe', arguments: { id, wait: true } } });
  }

  if (parts.has('sound')) {
    const sfx = (style.sound.sfx_per_min ?? 0) >= 1;
    if (plan.sfx !== sfx && style.sound.sfx_per_min !== null) {
      set['settings.sfx'] = sfx;
      done.push(`automatic sound design ${sfx ? 'on' : 'off'} (${style.sound.sfx_per_min} sound hits per minute in the references)`);
    }
    if ((style.sound.music_share ?? 0) >= 0.5 && !isObj(plan.music)) suggestions.push({ what: `${Math.round((style.sound.music_share ?? 0) * 100)} % of the references have music under the voice${style.sound.bpm ? ` (about ${style.sound.bpm} BPM)` : ''}: choose a track with the user`, call: { tool: 'list_music', arguments: {} } });
    if ((style.sound.music_share ?? 1) < 0.5 && isObj(plan.music)) suggestions.push({ what: 'most references have no music: ask the user whether to keep it' });
  }

  if (style.pace.max_pause_s) suggestions.push({ what: `the references leave pauses of at most ${style.pace.max_pause_s} s between phrases (90th percentile): suggest the pauses longer than that, then let the user decide`, call: { tool: 'cut_silences', arguments: { id, mode: 'suggest', min_pause: Math.max(0.15, Math.min(1.5, style.pace.max_pause_s)) } } });
  suggestions.push({ what: 'retakes and false starts of a raw take', call: { tool: 'find_retakes', arguments: { id } } });
  if (style.text.changes_per_min) suggestions.push({ what: `on-screen text or a graphic changes about every ${r2(60 / Math.max(0.1, style.text.changes_per_min))} s in the references${style.hook.first_text_s !== null ? `, the first one at ${style.hook.first_text_s} s` : ''}: place graphics that fit what is said at that pace` });
  if (style.hook.first_cut_s !== null) suggestions.push({ what: `the first cut lands at about ${style.hook.first_cut_s} s in the references` });

  const result: A = { style: styleSummary(style), parts: [...parts], done, ops, set, rules: style.rules, suggestions, warnings: style.warnings };
  if (!ops.length && !Object.keys(set).length) return { ...result, applied: false, note: 'nothing to change for these parts' };
  const run = (dry: boolean) => setParams(studio, id, { set, ops, dry_run: dry, summary: `Style ${style.name}: ${done.join('; ')}`.slice(0, 300), media: opts.media });
  if ((opts.mode ?? 'suggest') === 'suggest') {
    const check = await run(true);
    return { ...result, applied: false, check: check.plan ?? null, note: 'suggestion only: nothing was changed. mode "apply" saves these edits as one undo step (new_version: "<name>" puts them in a new version and keeps this one)' };
  }
  if (opts.new_version) {
    const v = await studio.createVersion(id, { name: opts.new_version });
    const r = await withVersion(v.id, () => run(false));
    return { ...result, applied: true, version: v.id, saved: r.plan };
  }
  const r = await run(false);
  return { ...result, applied: true, saved: r.plan };
}

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from '../config.js';
import type { CatalogService } from '../engine/catalog.js';
import { HttpError } from '../types.js';
import type { Edl, Plan, ProjectRef, ProjectSummary, Revs, Segment, Timeline, Word } from '../types.js';
import { isInside, parseJsonText, readJson, sha1, slashPath, statOrNull, toJsonText, writeFileAtomic } from '../util/fsx.js';
import { localPath } from '../util/pathmap.js';
import { isProjectId, legacyProjectId, normPath, projectId } from '../util/ids.js';
import type { EventBus, ProjectChange } from './events.js';
import { formatList, playableByName, SOURCE_EXT } from './formats.js';
import { foreignMedia } from './media.js';
import { History, type LaneRef, type RevisionInfo } from './history.js';
import { checkPlan, diffSummary, invalidPlanMessage, planKey, type Issue } from './plan.js';
import type { SnapshotKind } from './history.js';

/** who made an edit and a short human summary of it (sent by the editor with each save) */
export interface EditMeta {
  summary?: string;
  source?: string;
  /** the editor tab that made the change (X-Reel-Client): its own echo is not an outside edit */
  client?: string;
  /** the version whose plan goes with the edit (default: the request's version, else the default one) */
  version?: string | null;
}
import type { SelfWrites } from './selfwrites.js';
import { scopedVersion } from './versionScope.js';
import { buildMediaScope, canReach, checkReach, registerProjectOwner } from './scope.js';
import { currentActor } from './principal.js';
import type { Catalog } from '../types.js';
import { tenantOfPath } from './tenants.js';
import {
  defaultVersionName,
  isVersionId,
  nextVersionId,
  readVersionsFile,
  VERSIONS_FILE,
  versionFinalName,
  versionPlanRel,
  versionThumbRel,
  type VersionItem,
  type VersionsFile,
} from './versions.js';

export { VIDEO_EXT } from './formats.js';
const SCAN_DEPTH = 4;
const SKIP_DIRS = new Set(['node_modules', '.git', '$recycle.bin', 'system volume information', 'exports', 'renders']);

export const FILES = {
  plan: 'plan.json',
  edl: 'edl.json',
  words: 'words_out.json',
  timeline: 'cut.timeline.json',
  analysis: 'analysis.json',
  cut: 'cut.mp4',
  /** the editor's playback copy of the cut (light, a keyframe every half second): studio/cut.py; exports read cut.mp4 */
  play: 'cut.light.mp4',
  /** draft preview of the default version before previews were kept per version (renders/preview_<id>.mp4) */
  preview: 'renders/preview.mp4',
  /** browser-playable copy of a source the browser cannot decode (made by the analysis) */
  webSource: 'source_web.mp4',
  /** last failure of the analysis / first cut: {state, stage, error, detail, at} */
  status: 'status.json',
  /** the edl as the first cut wrote it: while edl.json still equals it, the cut lines may follow the words */
  firstEdl: 'edl.first.json',
} as const;

export const WATCHED = [FILES.plan, FILES.edl, FILES.words, FILES.timeline];

/** Draft preview of one version. */
export const previewRel = (versionId: string) => `renders/preview_${versionId}.mp4`;

/** The version a call works on and the project's default version. */
export interface VersionTarget {
  id: string;
  def: string;
}
const laneOf = (t: VersionTarget): LaneRef => ({ version: t.id, def: t.def });

export function emptyPlan(): Plan {
  // nothing the user did not ask for: no colour grade (the footage as it was shot), no automatic sound effects
  return { version: 2, grade: 'none', sfx: false, loudness: 'loud', effects: [] };
}

/**
 * `<source folder>/<name>_editado_FINAL.mp4`; a `.proxy` stem renders to the name without it.
 * Always the folder that holds the project (= the source folder): a copied or moved project whose source is
 * only known from analysis.json must never render over the original's final video.
 */
export function finalPathFor(ref: ProjectRef, versionId: string): string {
  return path.join(path.dirname(ref.dir), versionFinalName(ref.stem, versionId));
}

/** The single-final name used before versions existed (`<name>_editado_FINAL.mp4`). */
export function finalPath(ref: ProjectRef): string {
  const name = ref.stem.replace(/\.proxy$/i, '');
  return path.join(path.dirname(ref.dir), `${name}_editado_FINAL.mp4`);
}

export function exportsDir(ref: ProjectRef): string {
  return path.join(path.dirname(ref.dir), 'exports');
}

/** Map a source-time instant to edit time through the cut timeline (null when that moment was cut). */
export function sourceToEdit(t: number, tl: Timeline): number | null {
  for (const s of tl.segments) {
    if (t >= s.src_start - 1e-6 && t <= s.src_end + 1e-6) return s.out_start + (t - s.src_start);
  }
  return null;
}

/** Words of the analysis (source time) mapped to edit time - used until words_out.json exists. */
export function wordsToEdit(words: Word[], tl: Timeline): Word[] {
  const out: Word[] = [];
  for (const w of words) {
    const s = sourceToEdit(w.s, tl);
    const e = sourceToEdit(w.e, tl);
    if (s === null && e === null) continue;
    const ss = s ?? Math.max(0, (e as number) - (w.e - w.s));
    const ee = e ?? ss + (w.e - w.s);
    out.push({ w: w.w, s: Math.round(ss * 1000) / 1000, e: Math.round(Math.max(ss, ee) * 1000) / 1000 });
  }
  return out;
}

/**
 * The timeline an edl will have - in EDIT order (pieces can be reordered), on the same whole frames as the cut, with
 * its gaps (`gap_before`): stands in until the cut exists.
 */
export function edlTimeline(edl: Edl): Timeline {
  const fps = Number(edl.fps) > 0 ? Number(edl.fps) : 30;
  const r4 = (x: number) => Math.round(x * 10000) / 10000;
  let t = 0;
  const segments = edl.segments.map((s) => {
    const k = Math.round(s.start * fps);
    const n = Math.max(1, Math.round(s.end * fps) - k);
    const g = Number(s.gap_before) > 0 ? Math.round(Number(s.gap_before) * fps) : 0;
    t += g;
    const seg = { src_start: r4(k / fps), src_end: r4((k + n) / fps), out_start: r4(t / fps), out_end: r4((t + n) / fps), gap_before: r4(g / fps) };
    t += n;
    return seg;
  });
  return { fps, duration: r4(t / fps), segments };
}

/**
 * The cut's timeline already is this edl (same pieces on the same frames, in the same order, with the same gaps):
 * touching pieces compare as one run (a split, or pieces the cut joined). false = cut.mp4 is stale (e.g. cut before a
 * reorder, or by an engine that sorted the pieces) and must be cut again before anything reads it.
 */
export function timelineIsEdl(tl: Timeline | null | undefined, edl: Edl | null | undefined): boolean {
  if (!edl?.segments?.length || !tl?.segments?.length) return true;
  const fps = Number(edl.fps) > 0 ? Number(edl.fps) : tl.fps || 30;
  const tol = 1.5 / fps;
  type Run = { a: number; b: number; o: number; e: number };
  const runs = (list: Run[]) => {
    const out: Run[] = [];
    for (const r of list) {
      const last = out[out.length - 1];
      if (last && Math.abs(last.b - r.a) <= tol && Math.abs(last.e - r.o) <= tol) {
        last.b = r.b;
        last.e = r.e;
      } else out.push({ ...r });
    }
    return out;
  };
  const want = runs(edlTimeline(edl).segments.map((s) => ({ a: s.src_start, b: s.src_end, o: s.out_start, e: s.out_end })));
  const have = runs(tl.segments.map((s) => ({ a: s.src_start, b: s.src_end, o: s.out_start, e: s.out_end })));
  return want.length === have.length && want.every((r, i) => Math.abs(r.a - have[i]!.a) <= tol && Math.abs(r.b - have[i]!.b) <= tol && Math.abs(r.o - have[i]!.o) <= tol);
}

/** Content revision of a file: short sha1 of its bytes (null when missing). */
export async function fileRev(file: string): Promise<string | null> {
  try {
    return sha1(await fs.readFile(file)).slice(0, 12);
  } catch {
    return null;
  }
}

/**
 * Base revision from a request: `If-Match` header (`"7"`, `W/"7"`, `*` = none) or a `base_rev` body field.
 * undefined = no check. Plan revisions are numbers (0/null/"none" = never saved), file revisions strings.
 */
export function baseRevOf(header: unknown, body: unknown, kind: 'plan' | 'file'): number | string | null | undefined {
  let v: unknown = undefined;
  if (body && typeof body === 'object' && !Array.isArray(body) && 'base_rev' in body) v = (body as { base_rev: unknown }).base_rev;
  else if (typeof header === 'string' && header.trim() && header.trim() !== '*') v = header.trim().replace(/^W\//, '').replace(/^"|"$/g, '');
  if (v === undefined) return undefined;
  if (v === null || v === '' || v === 'none' || v === 'null') return null;
  if (kind === 'plan') {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0) throw new HttpError(400, 'base_rev must be a plan revision number');
    return n || null;
  }
  return String(v);
}

export function checkEdl(input: unknown): { edl: Edl | null; errors: Issue[] } {
  const errors: Issue[] = [];
  const src = Array.isArray(input) ? { segments: input } : input;
  if (!src || typeof src !== 'object' || !Array.isArray((src as Edl).segments)) {
    return { edl: null, errors: [{ path: 'segments', msg: 'edl must be {"segments":[{"start","end"}], "fps"?, "audio"?}' }] };
  }
  const e = src as Edl;
  // the order is the edit (pieces can be reordered); optional per piece: audio_offset (s, +later), gain_db, mute_audio
  const segments = e.segments.map((s, i) => {
    const o = (s ?? {}) as unknown as Record<string, unknown>;
    const start = Number(o.start);
    const end = Number(o.end);
    if (!Number.isFinite(start) || !Number.isFinite(end)) errors.push({ path: `segments[${i}]`, msg: 'start and end must be numbers (seconds, source time)' });
    else if (start < 0 || end <= start) errors.push({ path: `segments[${i}]`, msg: `invalid range ${start}-${end}` });
    const seg: Segment = { start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000 };
    if (o.audio_offset !== undefined && o.audio_offset !== null && Number(o.audio_offset) !== 0) {
      const v = Number(o.audio_offset);
      if (!Number.isFinite(v) || Math.abs(v) > 10) errors.push({ path: `segments[${i}].audio_offset`, msg: 'audio_offset must be seconds within +-10' });
      else seg.audio_offset = Math.round(v * 1000) / 1000;
    }
    if (o.gain_db !== undefined && o.gain_db !== null && Number(o.gain_db) !== 0) {
      const v = Number(o.gain_db);
      if (!Number.isFinite(v) || v < -60 || v > 24) errors.push({ path: `segments[${i}].gain_db`, msg: 'gain_db must be within -60..24' });
      else seg.gain_db = Math.round(v * 10) / 10;
    }
    if (o.mute_audio === true || o.mute_audio === 1 || o.mute_audio === '1' || o.mute_audio === 'true') seg.mute_audio = true;
    if (o.gap_before !== undefined && o.gap_before !== null && Number(o.gap_before) !== 0) {
      const v = Number(o.gap_before);
      if (!Number.isFinite(v) || v < 0 || v > 3600) errors.push({ path: `segments[${i}].gap_before`, msg: 'gap_before must be seconds of empty edit time before the piece, 0..3600' });
      else if (Math.round(v * 1000) > 0) seg.gap_before = Math.round(v * 1000) / 1000;
    }
    if (o.suggested === 'remove') seg.suggested = 'remove';
    if (typeof o.note === 'string' && o.note.trim()) seg.note = o.note.trim().slice(0, 120);
    return seg;
  });
  if (!segments.length) errors.push({ path: 'segments', msg: 'keep at least one segment' });
  // the same moment of the source cannot be used twice (checked in source order; the edit order is kept)
  const bySource = segments.map((s, i) => ({ s, i })).sort((a, b) => a.s.start - b.s.start);
  for (let k = 1; k < bySource.length; k++) {
    const prev = bySource[k - 1]!.s, cur = bySource[k]!.s;
    const over = prev.end - cur.start;
    if (over > 0.0025) errors.push({ path: `segments[${bySource[k]!.i}]`, msg: 'segments overlap' });
    else if (over > 0 && cur.end - prev.end > 0.001) cur.start = prev.end;   // frame rounding: a millisecond or two, not an edit
  }
  if (e.fps !== undefined && !(Number(e.fps) > 0)) errors.push({ path: 'fps', msg: 'fps must be a positive number' });
  if (e.audio !== undefined && typeof e.audio !== 'string') errors.push({ path: 'audio', msg: 'audio must be a string ("voice" or "none")' });
  if (errors.length) return { edl: null, errors };
  return { edl: { ...e, segments, ...(e.fps !== undefined ? { fps: Number(e.fps) } : {}) }, errors };
}

export function checkWords(input: unknown): { words: Word[] | null; errors: Issue[] } {
  const src = Array.isArray(input) ? input : (input as { words?: unknown })?.words;
  if (!Array.isArray(src)) return { words: null, errors: [{ path: '', msg: 'words must be an array of {w, s, e} (seconds, edit time)' }] };
  const errors: Issue[] = [];
  const words = src.map((x: unknown, i: number) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const s = Number(o.s);
    const e = Number(o.e);
    if (typeof o.w !== 'string') errors.push({ path: `[${i}].w`, msg: 'w must be a string' });
    if (!Number.isFinite(s) || !Number.isFinite(e) || s < 0 || e < s) errors.push({ path: `[${i}]`, msg: 's/e must be numbers with 0 <= s <= e' });
    return { ...o, w: String(o.w ?? ''), s, e } as Word;
  });
  return errors.length ? { words: null, errors } : { words, errors };
}

/** The cut as a trim edit sees it (ProjectStore.updateCut). */
export interface CutDoc {
  plan: Plan;
  edl: Edl;
  words: Word[];
  wordsSource: 'words_out' | 'analysis' | 'none';
  analysis: Record<string, unknown> | null;
}

/** What a trim edit turns the cut into, with the history summary. */
export interface CutEdit {
  plan: Plan;
  edl: Edl;
  words: Word[];
  summary: string;
}

export interface CutSaved {
  plan: Plan;
  edl: Edl;
  words: Word[];
  before: { plan: Plan; edl: Edl; words: Word[] };
  changed: { plan: boolean; edl: boolean; words: boolean };
  warnings: Issue[];
  /** plan revision now (the new one when saved) */
  rev: number | null;
  saved: boolean;
}

interface Lock {
  tail: Promise<unknown>;
}

/** a media clip may only show a file of its own project (CONTRACT "Media clips") */
function refuseForeignMedia(plan: Plan, prev: Plan | null, dir: string, source?: string | null) {
  const bad = foreignMedia(plan, prev, dir, source);
  if (bad.length) {
    throw new HttpError(400, `media clips can only use files of this project; import ${bad.map((b) => path.basename(b)).join(', ')} first (it is copied into the project's assets)`, {
      errors: bad.map((b) => ({ path: 'src', msg: `${b} is not a file of this project` })),
    });
  }
}

/**
 * A caller held to its project's media (a tenant, a connected model: services/scope.ts strictMedia) writes no
 * reference outside it: every new media value of the plan must be a file of the project, its own source, an "@t"
 * frame or the bundled library. References the plan already had stay (the owner put them there). Every plan write
 * of every door (REST, MCP, CLI) goes through here.
 */
function refuseOutOfScopeMedia(cfg: Config, catalog: Catalog | null, ref: ProjectRef, plan: Plan, prev: Plan | null) {
  if (!currentActor()?.strictMedia) return;
  const problems = buildMediaScope(cfg, ref, catalog, prev).plan(plan);
  if (problems.length) {
    throw new HttpError(400, `${problems.length} problem${problems.length === 1 ? '' : 's'}, nothing was saved:\n${problems.map((p) => `${p.path}: ${p.msg}${p.hint ? ` -> ${p.hint}` : ''}`).join('\n')}`, { errors: problems });
  }
}

export class ProjectStore {
  private refs = new Map<string, ProjectRef>();
  /** ids from before non-Latin letters were kept in ids (old id -> current id), so old links still open */
  private legacy = new Map<string, string>();
  private extra = new Set<string>();
  private extraLoaded = false;
  private locks = new Map<string, Lock>();
  private histories = new Map<string, History>();
  private analysisCache = new Map<string, { key: string; info: { duration: number | null; width: number | null; height: number | null } }>();
  private lastScan = 0;

  constructor(
    private cfg: Config,
    private catalog: CatalogService,
    private bus: EventBus,
    private selfWrites: SelfWrites,
  ) {}

  // ---------- discovery ----------

  private get registryFile() {
    return path.join(this.cfg.stateDir, 'projects.json');
  }

  private async loadExtra(): Promise<void> {
    if (this.extraLoaded) return;
    this.extraLoaded = true;
    const list = await readJson<string[]>(this.registryFile).catch(() => undefined);
    for (const d of list ?? []) this.extra.add(path.resolve(d));
  }

  /** Remember a project outside the media roots so it is listed after restarts. */
  private async remember(dir: string): Promise<void> {
    await this.loadExtra();
    if (this.cfg.mediaRoots.some((r) => isInside(r, dir)) || this.extra.has(dir)) return;
    this.extra.add(dir);
    await writeFileAtomic(this.registryFile, toJsonText([...this.extra])).catch(() => undefined);
  }

  /** Build a ref for a `<stem>.studio` folder (it may not exist yet). */
  async refFor(dir: string): Promise<ProjectRef> {
    const abs = path.resolve(dir);
    const stem = path.basename(abs).replace(/\.studio$/i, '');
    const parent = path.dirname(abs);
    let source: string | null = null;
    try {
      const names = await fs.readdir(parent);
      const lower = new Map(names.map((n) => [n.toLowerCase(), n]));
      for (const ext of SOURCE_EXT) {
        const hit = lower.get((stem + ext).toLowerCase());
        if (hit) {
          source = path.join(parent, hit);
          break;
        }
      }
    } catch {
      /* parent unreadable */
    }
    if (!source) {
      const a = await readJson<{ video?: string }>(path.join(abs, FILES.analysis)).catch(() => undefined);
      if (a?.video && (await statOrNull(a.video))?.isFile()) source = path.resolve(a.video);
    }
    const ref: ProjectRef = { id: projectId(abs), dir: abs, source, stem };
    this.refs.set(ref.id, ref);
    // the tenant whose folder holds the project owns it (services/tenants.ts); every scope check follows this
    registerProjectOwner(ref.id, tenantOfPath(this.cfg.tenantRoot, abs));
    const old = legacyProjectId(abs);
    if (old !== ref.id) this.legacy.set(old, ref.id);
    return ref;
  }

  async scan(): Promise<ProjectRef[]> {
    await this.loadExtra();
    const found = new Map<string, string>();
    const walk = async (dir: string, depth: number) => {
      let entries: import('node:fs').Dirent[];
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      const subdirs: Promise<void>[] = [];
      for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        const full = path.join(dir, ent.name);
        if (/\.studio$/i.test(ent.name)) found.set(normPath(full), full);
        else if (depth < SCAN_DEPTH && !ent.name.startsWith('.') && !SKIP_DIRS.has(ent.name.toLowerCase())) subdirs.push(walk(full, depth + 1));
      }
      await Promise.all(subdirs);
    };
    // the tenants' folder is scanned too when it lives outside the media roots
    const roots = this.cfg.tenantRoot && !this.cfg.mediaRoots.some((r) => isInside(r, this.cfg.tenantRoot!)) ? [...this.cfg.mediaRoots, this.cfg.tenantRoot] : this.cfg.mediaRoots;
    await Promise.all(roots.map((r) => walk(r, 0)));
    for (const d of this.extra) if ((await statOrNull(d))?.isDirectory()) found.set(normPath(d), d);
    const refs = await Promise.all([...found.values()].map((d) => this.refFor(d)));
    this.lastScan = Date.now();
    return refs.sort((a, b) => a.stem.localeCompare(b.stem));
  }

  /** Project by id (rescans once when unknown). */
  async resolve(id: string): Promise<ProjectRef> {
    // a client may send a decomposed (NFD) form of a non-Latin id
    if (typeof id === 'string') id = id.normalize('NFC');
    if (!isProjectId(id)) throw new HttpError(400, 'invalid project id');
    const find = () => this.refs.get(id) ?? this.refs.get(this.legacy.get(id) ?? '');
    let ref = find();
    if (!ref && Date.now() - this.lastScan > 500) {
      await this.scan();
      ref = find();
    }
    if (!ref) throw new HttpError(404, `project ${id} not found`);
    // the single ownership check: a project out of the caller's scope is not found (services/principal.ts)
    checkReach(ref.id);
    return ref;
  }

  /** Accepts a video file, a `<stem>.studio` folder, or a file inside one. */
  async locate(input: string): Promise<{ ref: ProjectRef; exists: boolean; video: string | null }> {
    const abs = path.resolve(localPath(input));
    const st = await statOrNull(abs);
    if (!st) throw new HttpError(404, `not found: ${abs}`);
    let dir: string;
    let video: string | null = null;
    if (st.isDirectory()) {
      if (!/\.studio$/i.test(abs)) throw new HttpError(400, 'a project is a <stem>.studio folder; pass the video or that folder');
      dir = abs;
    } else if (SOURCE_EXT.includes(path.extname(abs).toLowerCase())) {
      const inside = /\.studio$/i.test(path.basename(path.dirname(abs)));
      if (inside) dir = path.dirname(abs);
      else {
        video = abs;
        dir = path.join(path.dirname(abs), path.basename(abs, path.extname(abs)) + '.studio');
      }
    } else if (/\.studio$/i.test(path.basename(path.dirname(abs)))) {
      dir = path.dirname(abs);
    } else {
      throw new HttpError(400, `not a video or audio file (${formatList(SOURCE_EXT)}) or a .studio project folder: ${abs}`);
    }
    const ref = await this.refFor(dir);
    if (video) ref.source = video;
    const exists = !!(await statOrNull(dir))?.isDirectory();
    await this.remember(dir);
    return { ref, exists, video: ref.source };
  }

  /** Duration and frame size from analysis.json, read again only when the file changes (listing stays cheap). */
  private async analysisInfo(ref: ProjectRef): Promise<{ duration: number | null; width: number | null; height: number | null }> {
    const file = path.join(ref.dir, FILES.analysis);
    const st = await statOrNull(file);
    if (!st) return { duration: null, width: null, height: null };
    const key = `${Math.round(st.mtimeMs)}-${st.size}`;
    const hit = this.analysisCache.get(ref.dir);
    if (hit?.key === key) return hit.info;
    const a = await readJson<{ duration?: number; probe?: { w?: number; h?: number } }>(file).catch(() => undefined);
    const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : null);
    const info = { duration: num(a?.duration), width: num(a?.probe?.w), height: num(a?.probe?.h) };
    this.analysisCache.set(ref.dir, { key, info });
    return info;
  }

  async summary(ref: ProjectRef): Promise<ProjectSummary> {
    const tl = await readJson<Timeline>(path.join(ref.dir, FILES.timeline)).catch(() => undefined);
    const info = await this.analysisInfo(ref);
    const duration: number | null = tl?.duration ?? info.duration;
    let updated = 0;
    for (const f of ['', FILES.plan, FILES.edl, FILES.words, FILES.cut]) {
      const st = await statOrNull(path.join(ref.dir, f));
      if (st) updated = Math.max(updated, st.mtimeMs);
    }
    return {
      id: ref.id,
      name: ref.stem,
      source: ref.source,
      dir: ref.dir,
      duration,
      width: info.width,
      height: info.height,
      updated: new Date(updated || Date.now()).toISOString(),
      hasCut: !!(await statOrNull(path.join(ref.dir, FILES.cut))),
      ...(await this.versionsView(ref)),
    };
  }

  /** The projects the current caller may reach (services/principal.ts), newest first. */
  async list(): Promise<ProjectSummary[]> {
    const refs = (await this.scan()).filter((r) => canReach(r.id));
    const out = await Promise.all(refs.map((r) => this.summary(r)));
    return out.sort((a, b) => b.updated.localeCompare(a.updated));
  }

  // ---------- reads ----------

  /**
   * The version a call works on: `explicit`, else the version of the request / job (versionScope), else the
   * project's default. `null` = the default whatever the scope. An unknown version is a 404.
   */
  async target(ref: ProjectRef, explicit?: string | null): Promise<VersionTarget> {
    const want = explicit === null ? undefined : (explicit ?? scopedVersion());
    const v = await this.versions(ref);
    if (want === undefined || want === v.active) return { id: v.active, def: v.active };
    if (!v.items.some((i) => i.id === want)) throw new HttpError(404, `version ${want} not found (list_versions shows the ids)`);
    return { id: want, def: v.active };
  }

  /** target(), falling back to the default version (for notifications that must not fail a write that happened). */
  private async safeTarget(ref: ProjectRef, explicit?: string | null): Promise<VersionTarget> {
    return this.target(ref, explicit).catch(() => this.target(ref, null));
  }

  /** The plan file of a version: plan.json for the default one, versions/<id>.json for the others. */
  private planFile(ref: ProjectRef, t: VersionTarget): string {
    return path.join(ref.dir, t.id === t.def ? FILES.plan : versionPlanRel(t.id));
  }

  /** A version's plan as the server sees it: normalised, every clip with an id (derived ids until first saved). */
  async readPlan(ref: ProjectRef, version?: string | null): Promise<Plan> {
    const raw = await this.readRawPlan(ref, version);
    if (raw === undefined) return emptyPlan();
    const chk = checkPlan(raw, { catalog: this.catalog.peek(), ids: 'derived' });
    if (chk.plan) return chk.plan;
    throw new HttpError(422, `${await this.planName(ref, version)} is not a valid plan`, chk.errors);
  }

  private async planName(ref: ProjectRef, version?: string | null): Promise<string> {
    const t = await this.safeTarget(ref, version);
    return t.id === t.def ? FILES.plan : versionPlanRel(t.id);
  }

  async readRawPlan(ref: ProjectRef, version?: string | null): Promise<unknown> {
    const t = await this.target(ref, version);
    const file = this.planFile(ref, t);
    try {
      return parseJsonText(await fs.readFile(file, 'utf8'));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw new HttpError(422, `${path.relative(ref.dir, file).replace(/\\/g, '/')} is not valid JSON: ${(err as Error).message}`);
    }
  }

  async readEdl(ref: ProjectRef): Promise<Edl | null> {
    return (await readJson<Edl>(path.join(ref.dir, FILES.edl)).catch(() => undefined)) ?? null;
  }

  async readTimeline(ref: ProjectRef): Promise<Timeline | null> {
    return (await readJson<Timeline>(path.join(ref.dir, FILES.timeline)).catch(() => undefined)) ?? null;
  }

  /** Source to edit time: the cut's timeline, or - while the first cut is still encoded - the one its edl will have. */
  async editTimeline(ref: ProjectRef): Promise<Timeline | null> {
    const tl = await this.readTimeline(ref);
    if (tl) return tl;
    const edl = await this.readEdl(ref);
    return edl?.segments?.length ? edlTimeline(edl) : null;
  }

  async readAnalysis(ref: ProjectRef): Promise<Record<string, unknown> | null> {
    return (await readJson<Record<string, unknown>>(path.join(ref.dir, FILES.analysis)).catch(() => undefined)) ?? null;
  }

  /** Edit-time words: words_out.json, or the analysis words mapped through the cut timeline. */
  async readWords(ref: ProjectRef): Promise<{ words: Word[]; source: 'words_out' | 'analysis' | 'none' }> {
    const w = await readJson<Word[]>(path.join(ref.dir, FILES.words)).catch(() => undefined);
    if (Array.isArray(w)) return { words: w, source: 'words_out' };
    const a = await this.readAnalysis(ref);
    const tl = await this.editTimeline(ref);
    if (a && Array.isArray(a.words) && tl) return { words: wordsToEdit(a.words as Word[], tl), source: 'analysis' };
    return { words: [], source: 'none' };
  }

  /**
   * The source as the browser should see it (filmstrip, live playback of edited pieces): the original when a browser
   * plays it (H.264 / VP9 / AV1 8-bit SDR in MP4 / MOV / WebM, per the engine's probe), else the browser-playable copy
   * the analysis made (source_web.mp4), else none - never a file the browser cannot decode.
   */
  private async sourceUrl(ref: ProjectRef, analysis: Record<string, unknown> | null): Promise<string | null> {
    if (!ref.source) return null;
    const st = await statOrNull(ref.source);
    if (!st?.isFile()) return null;
    const probe = (analysis?.probe ?? null) as { web?: boolean; audio_only?: boolean } | null;
    if (probe?.audio_only) return null;
    if (probe?.web === true || (probe?.web === undefined && playableByName(ref.source))) return `/media/${ref.id}/@source?v=${Math.round(st.mtimeMs)}`;
    const proxy = await statOrNull(path.join(ref.dir, FILES.webSource));
    return proxy?.isFile() ? `/media/${ref.id}/${FILES.webSource}?v=${Math.round(proxy.mtimeMs)}` : null;
  }

  /** Media of the project as one version sees it (its preview and final; the cut and source are shared). */
  async mediaUrls(ref: ProjectRef, analysis?: Record<string, unknown> | null, version?: string | null) {
    const t = await this.target(ref, version);
    const url = async (file: string, rel: string) => {
      const st = await statOrNull(file);
      return st?.isFile() ? `/media/${ref.id}/${rel}?v=${Math.round(st.mtimeMs)}` : null;
    };
    const exportsList: { name: string; url: string; size: number }[] = [];
    try {
      const dir = exportsDir(ref);
      const name = ref.stem.replace(/\.proxy$/i, '');
      for (const n of await fs.readdir(dir)) {
        if (!n.toLowerCase().startsWith(name.toLowerCase())) continue;
        const st = await statOrNull(path.join(dir, n));
        if (st?.isFile()) exportsList.push({ name: n, url: `/media/${ref.id}/@exports/${encodeURIComponent(n)}`, size: st.size });
      }
    } catch {
      /* no exports yet */
    }
    // the editor plays the light copy while it is as new as the cut (cut_master: the near-lossless cut itself)
    const cutSt = await statOrNull(path.join(ref.dir, FILES.cut));
    const playSt = await statOrNull(path.join(ref.dir, FILES.play));
    const master = await url(path.join(ref.dir, FILES.cut), FILES.cut);
    const play = cutSt && playSt?.isFile() && playSt.mtimeMs >= cutSt.mtimeMs ? `/media/${ref.id}/${FILES.play}?v=${Math.round(playSt.mtimeMs)}` : null;
    return {
      cut: play ?? master,
      cut_master: master,
      preview: (await url(path.join(ref.dir, previewRel(t.id)), previewRel(t.id))) ?? (t.id === t.def ? await url(path.join(ref.dir, FILES.preview), FILES.preview) : null),
      final: await this.finalUrl(ref, t.id),
      source: await this.sourceUrl(ref, analysis === undefined ? await this.readAnalysis(ref) : analysis),
      exports: exportsList,
    };
  }

  /** Compact analysis for the editor: no per-frame motion, no full word list. */
  static analysisSummary(a: Record<string, unknown> | null) {
    if (!a) return null;
    const pick = ['probe', 'language', 'duration', 'duration_after', 'shots', 'cuts', 'silences', 'transcript', 'transcript_state', 'transcript_done', 'suggested_keep', 'dead_air', 'kept_visual_silences'];
    const out: Record<string, unknown> = {};
    for (const k of pick) if (a[k] !== undefined) out[k] = a[k];
    out.words = Array.isArray(a.words) ? a.words.length : 0;
    return out;
  }

  /** Everything an editor needs to open one version (default: the request's version, else the default one). */
  async detail(ref: ProjectRef, version?: string | null) {
    const t = await this.target(ref, version);
    const [plan, edl, timeline, words, analysis, hist, revs] = await Promise.all([
      this.readPlan(ref, t.id),
      this.readEdl(ref),
      this.readTimeline(ref),
      this.readWords(ref),
      this.readAnalysis(ref),
      this.history(ref).state(laneOf(t)),
      this.revs(ref, t.id),
    ]);
    const media = await this.mediaUrls(ref, analysis, t.id);
    return {
      id: ref.id,
      name: ref.stem,
      source: ref.source,
      dir: ref.dir,
      plan,
      edl,
      timeline,
      words: words.words,
      wordsSource: words.source,
      analysis: ProjectStore.analysisSummary(analysis),
      media,
      paths: {
        folder: slashPath(ref.dir),
        words_out: slashPath(path.join(ref.dir, FILES.words)),
        cut: slashPath(path.join(ref.dir, FILES.cut)),
      },
      history: hist,
      rev: revs.plan,
      revs,
      ...(await this.versionsView(ref)),
      /** the version this detail is of (its plan, history, preview and final) */
      version: t.id,
    };
  }

  // ---------- writes ----------

  history(ref: ProjectRef): History {
    let h = this.histories.get(ref.id);
    if (!h) this.histories.set(ref.id, (h = new History(ref.dir)));
    return h;
  }

  /** Serialise writes per project (REST, MCP, CLI and the watcher all go through here). */
  withLock<T>(ref: ProjectRef, fn: () => Promise<T>): Promise<T> {
    const lock = this.locks.get(ref.id) ?? { tail: Promise.resolve() };
    const run = lock.tail.then(fn, fn);
    lock.tail = run.catch(() => undefined);
    this.locks.set(ref.id, lock);
    return run;
  }

  private async writeOwn(file: string, text: string): Promise<void> {
    this.selfWrites.note(file, text);
    await writeFileAtomic(file, text);
  }

  private async emit(
    ref: ProjectRef,
    changed: ProjectChange,
    source: 'api' | 'file',
    extra: { plan?: Plan | null; edl?: Edl | null; words?: Word[] | null; client?: string; origin?: string; version?: string | null } = {},
  ) {
    // `version` is the version whose plan (and plan rev) the event carries; edl / words / cut are shared by all
    const t = await this.safeTarget(ref, extra.version);
    const revs = await this.revs(ref, t.id);
    const v = await this.versionsView(ref);
    this.bus.emit({
      type: 'project',
      id: ref.id,
      plan: extra.plan ?? null,
      source,
      changed,
      rev: revs.plan,
      revs,
      version: t.id,
      default: v.default,
      ...(changed === 'versions' || changed === 'created' ? { versions: { active: v.active, default: v.default, items: v.versions } } : {}),
      edl: extra.edl,
      words: extra.words,
      ...(extra.client ? { client: extra.client } : {}),
      ...(extra.origin ? { origin: extra.origin } : {}),
    });
  }

  /**
   * Current revisions: plan = the version's history cursor (null before its first save), words/edl = content hash
   * (null if absent; shared by every version).
   */
  async revs(ref: ProjectRef, version?: string | null): Promise<Revs> {
    const t = await this.target(ref, version);
    return { plan: (await this.history(ref).state(laneOf(t))).cursor, words: await fileRev(path.join(ref.dir, FILES.words)), edl: await fileRev(path.join(ref.dir, FILES.edl)) };
  }

  /**
   * Make the history match plan.json on disk: an external write the watcher has not processed yet becomes a
   * revision now (caller holds the lock).
   */
  private async catchUp(ref: ProjectRef, raw?: unknown): Promise<void> {
    // plan.json is the default version's plan: an outside edit of it is an edit of that version
    const t = await this.target(ref, null);
    const lane = laneOf(t);
    const h = this.history(ref);
    const disk = raw !== undefined ? raw : await this.readRawPlan(ref, t.id).catch(() => undefined);
    if (disk === undefined) return;
    const chk = checkPlan(disk, { catalog: this.catalog.peek(), ids: 'derived' });
    if (!chk.plan) return;
    const state = await h.state(lane);
    if (state.cursor !== null && sha1(planKey(chk.plan)) === (await h.cursorHash(lane))) return;
    if (state.cursor === null && raw === undefined) return; // never saved through the server: nothing to compare yet
    const prev = state.cursor ? await h.get(state.cursor) : null;
    const v = await readVersionsFile(ref.dir);
    // mirror the external edit into versions/<default>.json
    if (v) await writeFileAtomic(path.join(ref.dir, versionPlanRel(v.active)), toJsonText(chk.plan));
    const rev = await h.record(chk.plan, { summary: `file edit: ${diffSummary(prev, chk.plan)}`, source: 'file', version: t.id, def: t.def });
    if (rev) await this.emit(ref, 'plan', 'file', { plan: chk.plan, version: t.id });
  }

  /** Optimistic concurrency: refuse a save based on an older revision of the version (caller holds the lock). */
  private async checkPlanBase(ref: ProjectRef, base: number | null | undefined, t: VersionTarget): Promise<void> {
    if (base === undefined) return;
    if (t.id === t.def) await this.catchUp(ref);
    const current = (await this.history(ref).state(laneOf(t))).cursor;
    if ((base || null) === current) return;
    throw new HttpError(409, `conflict: the plan changed since rev ${base ?? 'none'} (now rev ${current ?? 'none'} of version ${t.id}); re-read it and apply the change again`, undefined, {
      conflict: true,
      base_rev: base,
      rev: current,
      version: t.id,
      plan: await this.readPlan(ref, t.id),
    });
  }

  /**
   * Validate and save the plan of a version (default: the request's version, else the default one): ids assigned,
   * its file written atomically (plan.json too for the default version), a revision recorded in the version's
   * history, every editor notified.
   */
  async savePlan(ref: ProjectRef, input: unknown, opts: { summary?: string; source?: string; baseRev?: number | null; client?: string; version?: string | null } = {}) {
    return this.withLock(ref, async () => {
      const t = await this.target(ref, opts.version);
      await this.checkPlanBase(ref, opts.baseRev, t);
      const catalog = await this.catalog.get().catch(() => null);
      const chk = checkPlan(input, { catalog, ids: 'random' });
      if (!chk.ok || !chk.plan) throw new HttpError(400, invalidPlanMessage(chk.errors), { errors: chk.errors, warnings: chk.warnings });
      const before = await this.readPlan(ref, t.id).catch(() => null);
      refuseForeignMedia(chk.plan, before, ref.dir, ref.source);
      refuseOutOfScopeMedia(this.cfg, catalog, ref, chk.plan, before);
      const plan = chk.plan;
      const prevRaw = await this.readRawPlan(ref, t.id).catch(() => undefined);
      const prev = prevRaw === undefined ? null : checkPlan(prevRaw, { catalog, ids: 'derived' }).plan;
      const rev = await this.commitPlan(ref, plan, { summary: opts.summary ?? diffSummary(prev, plan), source: opts.source ?? 'api', initial: prev, client: opts.client }, t);
      return { plan, rev: rev?.rev ?? (await this.history(ref).state(laneOf(t))).cursor, warnings: chk.warnings, version: t.id };
    });
  }

  /** Write + record + broadcast the plan of version `t` (caller holds the lock). */
  private async commitPlan(ref: ProjectRef, plan: Plan, meta: { summary: string; source: string; initial?: Plan | null; client?: string }, t: VersionTarget): Promise<RevisionInfo | null> {
    await fs.mkdir(ref.dir, { recursive: true });
    const versions = await this.ensureVersions(ref);
    const text = toJsonText(plan);
    if (t.id === versions.active) {
      const file = path.join(ref.dir, FILES.plan);
      const current = await fs.readFile(file, 'utf8').catch(() => null);
      if (current !== text) await this.writeOwn(file, text);
    }
    await this.writeVersionPlan(ref, versions, t.id, text);
    const { client, ...rec } = meta;
    const rev = await this.history(ref).record(plan, { ...rec, version: t.id, def: versions.active });
    await this.emit(ref, 'plan', 'api', { plan, client, origin: meta.source, version: t.id });
    return rev;
  }

  // ---------- versions ----------

  /** versions.json, or the single virtual version "a" of a project that has none yet (persisted on the first write). */
  async versions(ref: ProjectRef): Promise<VersionsFile & { persisted: boolean }> {
    const v = await readVersionsFile(ref.dir);
    if (v) return { ...v, persisted: true };
    const st = await statOrNull(path.join(ref.dir, FILES.plan));
    const at = new Date(st?.mtimeMs ?? Date.now()).toISOString();
    const legacy = finalPath(ref);
    const final = (await statOrNull(legacy))?.isFile() ? slashPath(legacy) : null;
    return { active: 'a', items: [{ id: 'a', name: defaultVersionName('a'), created: at, updated: at, final, thumb: null }], persisted: false };
  }

  /** Versions for clients: items with thumbnail and final urls. */
  async versionsView(ref: ProjectRef) {
    const v = await this.versions(ref);
    const cut = await statOrNull(path.join(ref.dir, FILES.cut));
    const items = await Promise.all(
      v.items.map(async (i) => {
        const fin = await this.versionFinalFile(ref, i);
        const st = fin ? await statOrNull(fin) : null;
        const th = await statOrNull(path.join(ref.dir, versionThumbRel(i.id)));
        // the hover strip follows the video it is made from (the final, else the cut)
        const sheetOf = st?.isFile() ? st : cut;
        return {
          id: i.id,
          name: i.name,
          created: i.created,
          updated: i.updated,
          final: i.final,
          thumb: i.thumb,
          final_url: st?.isFile() ? `/media/${ref.id}/@final/${i.id}?v=${Math.round(st.mtimeMs)}` : null,
          thumb_url: `/media/${ref.id}/@thumb/${i.id}${th ? `?v=${Math.round(th.mtimeMs)}` : ''}`,
          sheet_url: sheetOf ? `/media/${ref.id}/@sheet/${i.id}?v=${Math.round(sheetOf.mtimeMs)}` : null,
        };
      }),
    );
    // `active` is the default version (the name versions.json has always used); each client picks its own version
    return { active: v.active, default: v.active, versions: items };
  }

  /** Final video of a version: its recorded final (if it sits next to the project) or the default name. */
  async versionFinalFile(ref: ProjectRef, item: VersionItem): Promise<string | null> {
    const base = path.dirname(ref.dir);
    if (item.final && isInside(base, item.final) && (await statOrNull(item.final))?.isFile()) return path.resolve(item.final);
    const def = finalPathFor(ref, item.id);
    return (await statOrNull(def))?.isFile() ? def : null;
  }

  /** Media file for `@final[/<vid>]` (without vid: the request's version, else the default one). */
  async finalFile(ref: ProjectRef, vid?: string): Promise<string> {
    const t = await this.target(ref, vid);
    const item = (await this.versions(ref)).items.find((i) => i.id === t.id);
    if (!item) throw new HttpError(404, `version ${t.id} not found`);
    const f = await this.versionFinalFile(ref, item);
    if (!f) throw new HttpError(404, 'this version has no final render yet');
    return f;
  }

  private async finalUrl(ref: ProjectRef, vid: string): Promise<string | null> {
    try {
      const f = await this.finalFile(ref, vid);
      const st = await statOrNull(f);
      return `/media/${ref.id}/@final/${vid}?v=${Math.round(st?.mtimeMs ?? 0)}`;
    } catch {
      return null;
    }
  }

  private async writeVersions(ref: ProjectRef, v: VersionsFile): Promise<void> {
    const { active, items, retired } = v;
    await writeFileAtomic(path.join(ref.dir, VERSIONS_FILE), toJsonText({ active, items, ...(retired?.length ? { retired } : {}) }));
  }

  /** Persist the virtual version (caller holds the lock): versions/a.json from plan.json + versions.json. */
  private async ensureVersions(ref: ProjectRef): Promise<VersionsFile> {
    const v = await this.versions(ref);
    const { persisted, ...file } = v;
    if (persisted) return file;
    const text = await fs.readFile(path.join(ref.dir, FILES.plan), 'utf8').catch(() => toJsonText(emptyPlan()));
    await writeFileAtomic(path.join(ref.dir, versionPlanRel('a')), text);
    await this.writeVersions(ref, file);
    return file;
  }

  /** Write a version's plan file and bump its `updated`. */
  private async writeVersionPlan(ref: ProjectRef, v: VersionsFile, vid: string, text: string): Promise<void> {
    await writeFileAtomic(path.join(ref.dir, versionPlanRel(vid)), text);
    const item = v.items.find((i) => i.id === vid);
    if (item) item.updated = new Date().toISOString();
    await this.writeVersions(ref, v);
  }

  private versionItem(v: VersionsFile, vid: string): VersionItem {
    const item = v.items.find((i) => i.id === vid);
    if (!item) throw new HttpError(404, `version ${vid} not found (list_versions shows the ids)`);
    return item;
  }

  /** Duplicate a version (default: the default one) under a new id. Nobody is switched to it. */
  async createVersion(ref: ProjectRef, opts: { name?: string; from?: string } = {}) {
    return this.withLock(ref, async () => {
      await this.catchUp(ref);
      const v = await this.ensureVersions(ref);
      const from = opts.from ?? v.active;
      this.versionItem(v, from);
      const text =
        from === v.active
          ? await fs.readFile(path.join(ref.dir, FILES.plan), 'utf8').catch(() => toJsonText(emptyPlan()))
          : await fs.readFile(path.join(ref.dir, versionPlanRel(from)), 'utf8').catch(() => {
              throw new HttpError(409, `versions/${from}.json is missing`);
            });
      const id = nextVersionId([...v.items, ...(v.retired ?? []).map((r) => ({ id: r }))]);
      const now = new Date().toISOString();
      const item: VersionItem = { id, name: cleanName(opts.name) ?? defaultVersionName(id), created: now, updated: now, final: null, thumb: null };
      await writeFileAtomic(path.join(ref.dir, versionPlanRel(id)), text);
      v.items.push(item);
      await this.writeVersions(ref, v);
      await this.emit(ref, 'versions', 'api', { plan: await this.readPlan(ref).catch(() => null) });
      return item;
    });
  }

  async renameVersion(ref: ProjectRef, vid: string, name: string) {
    const clean = cleanName(name);
    if (!clean) throw new HttpError(400, 'name must be 1-120 characters');
    return this.withLock(ref, async () => {
      const v = await this.ensureVersions(ref);
      const item = this.versionItem(v, vid);
      item.name = clean;
      await this.writeVersions(ref, v);
      await this.emit(ref, 'versions', 'api', { plan: await this.readPlan(ref).catch(() => null) });
      return item;
    });
  }

  /**
   * Make a version the project's default: what opens when no version is named (home page, links without
   * `?version=`, API calls without `version`); plan.json becomes its plan. Nobody's open version changes: every
   * editor tab and API caller keeps working on the version it named. No plan changes, so no history entry.
   */
  async activateVersion(ref: ProjectRef, vid: string) {
    return this.withLock(ref, async () => this.activateLocked(ref, vid));
  }

  private async activateLocked(ref: ProjectRef, vid: string) {
    await this.catchUp(ref);
    const v = await this.ensureVersions(ref);
    this.versionItem(v, vid);
    if (vid !== v.active) {
      // plan.json is the outgoing default's plan: keep it in its version file (it is already mirrored there)
      const current = await fs.readFile(path.join(ref.dir, FILES.plan), 'utf8').catch(() => null);
      if (current !== null) await writeFileAtomic(path.join(ref.dir, versionPlanRel(v.active)), current);
      const raw = await readJson(path.join(ref.dir, versionPlanRel(vid))).catch(() => undefined);
      const chk = checkPlan(raw ?? emptyPlan(), { catalog: this.catalog.peek(), ids: 'random' });
      if (!chk.plan) throw new HttpError(422, `versions/${vid}.json is not a valid plan`, { errors: chk.errors });
      const text = toJsonText(chk.plan);
      await this.writeOwn(path.join(ref.dir, FILES.plan), text);
      if (raw === undefined || toJsonText(raw) !== text) await writeFileAtomic(path.join(ref.dir, versionPlanRel(vid)), text);
      v.active = vid;
      await this.writeVersions(ref, v);
      await this.emit(ref, 'versions', 'api', { plan: chk.plan, version: vid });
    }
    const t: VersionTarget = { id: vid, def: vid };
    return { active: vid, default: vid, plan: await this.readPlan(ref, vid), rev: (await this.history(ref).state(laneOf(t))).cursor };
  }

  /** Is versions/<id>.json a readable plan? (a broken version is never made active) */
  private async versionPlanOk(ref: ProjectRef, id: string): Promise<boolean> {
    const raw = await readJson(path.join(ref.dir, versionPlanRel(id))).catch(() => undefined);
    return raw !== undefined && !!checkPlan(raw, { catalog: this.catalog.peek(), ids: 'derived' }).plan;
  }

  /**
   * Delete any version, broken ones included (missing or invalid plan file). Deleting the active one switches to the
   * first other version with a readable plan. Deleting the only one starts the project over: a new, empty version
   * becomes active (the cut, transcript and history stay; to remove everything, delete the project). Final videos
   * are kept; a deleted id is never reused, so its final is never attributed to another version.
   */
  async deleteVersion(ref: ProjectRef, vid: string) {
    return this.withLock(ref, async () => {
      const v = await this.ensureVersions(ref);
      const item = this.versionItem(v, vid);
      const retired = [...new Set([...(v.retired ?? []), vid])];
      let reset = false;
      if (v.items.length === 1) {
        const id = nextVersionId([...v.items, ...retired.map((r) => ({ id: r }))]);
        const now = new Date().toISOString();
        const fresh: VersionItem = { id, name: defaultVersionName(id), created: now, updated: now, final: null, thumb: null };
        // the edit being dropped is the history's baseline, so undo can still bring it back
        const prevRaw = await this.readRawPlan(ref).catch(() => undefined);
        const prev = prevRaw === undefined ? null : checkPlan(prevRaw, { catalog: this.catalog.peek(), ids: 'derived' }).plan;
        await writeFileAtomic(path.join(ref.dir, versionPlanRel(id)), toJsonText(emptyPlan()));
        await this.writeVersions(ref, { active: id, items: [fresh], retired });
        await this.commitPlan(ref, emptyPlan(), { summary: `deleted ${item.name}: started over with an empty edit`, source: 'version', initial: prev }, { id, def: id });
        reset = true;
      } else {
        if (vid === v.active) {
          const others = v.items.filter((i) => i.id !== vid);
          let target: VersionItem | undefined;
          for (const o of others) if (await this.versionPlanOk(ref, o.id)) {
            target = o;
            break;
          }
          if (!target) {
            // every other version is broken too: the first one is repaired with an empty plan
            target = others[0]!;
            await writeFileAtomic(path.join(ref.dir, versionPlanRel(target.id)), toJsonText(emptyPlan()));
          }
          await this.activateLocked(ref, target.id);
        }
        const after = (await readVersionsFile(ref.dir)) ?? { active: v.active, items: v.items };
        after.items = after.items.filter((i) => i.id !== vid);
        if (!after.items.some((i) => i.id === after.active)) after.active = after.items[0]!.id;
        await this.writeVersions(ref, { ...after, retired });
      }
      await fs.rm(path.join(ref.dir, versionPlanRel(vid)), { force: true });
      await fs.rm(path.join(ref.dir, versionThumbRel(vid)), { force: true });
      await fs.rm(path.join(ref.dir, previewRel(vid)), { force: true });
      await this.emit(ref, 'versions', 'api', { plan: await this.readPlan(ref, null).catch(() => null), version: null });
      return { ...(await this.versionsView(ref)), deleted: vid, reset };
    });
  }

  /** Record a version's final render and/or thumbnail. */
  async setVersionOutputs(ref: ProjectRef, vid: string, out: { final?: string; thumb?: string }) {
    return this.withLock(ref, async () => {
      const v = await this.ensureVersions(ref);
      const item = v.items.find((i) => i.id === vid);
      if (!item) return;
      if (out.final) item.final = slashPath(out.final);
      if (out.thumb) item.thumb = out.thumb;
      await this.writeVersions(ref, v);
      await this.emit(ref, 'versions', 'api', { plan: await this.readPlan(ref).catch(() => null) });
    });
  }

  /** Read-modify-write the plan of a version (default: the request's, else the default one) under the project lock. */
  async updatePlan(ref: ProjectRef, fn: (plan: Plan) => Plan | void, summary?: string, baseRev?: number | null, version?: string | null) {
    return this.withLock(ref, async () => {
      const t = await this.target(ref, version);
      await this.checkPlanBase(ref, baseRev, t);
      const current = await this.readPlan(ref, t.id);
      const before = structuredClone(current);
      const next = fn(current) ?? current;
      const catalog = await this.catalog.get().catch(() => null);
      const chk = checkPlan(next, { catalog, ids: 'random' });
      if (!chk.ok || !chk.plan) throw new HttpError(400, invalidPlanMessage(chk.errors), { errors: chk.errors, warnings: chk.warnings });
      refuseForeignMedia(chk.plan, before, ref.dir, ref.source);
      refuseOutOfScopeMedia(this.cfg, catalog, ref, chk.plan, before);
      const rawPrev = await this.readRawPlan(ref, t.id).catch(() => undefined);
      const rev = await this.commitPlan(
        ref,
        chk.plan,
        {
          summary: summary ?? diffSummary(before, chk.plan),
          source: 'api',
          initial: rawPrev === undefined ? null : before,
        },
        t,
      );
      return { plan: chk.plan, rev: rev?.rev ?? (await this.history(ref).state(laneOf(t))).cursor, warnings: chk.warnings, version: t.id };
    });
  }

  async undo(ref: ProjectRef, version?: string | null) {
    return this.step(ref, 'undo', version);
  }

  async redo(ref: ProjectRef, version?: string | null) {
    return this.step(ref, 'redo', version);
  }

  /** Server-side undo / redo of one version (each version has its own stack; other versions are not touched). */
  private async step(ref: ProjectRef, dir: 'undo' | 'redo', version?: string | null) {
    return this.withLock(ref, async () => {
      const t = await this.target(ref, version);
      const lane = laneOf(t);
      const h = this.history(ref);
      const r = dir === 'undo' ? await h.undo(lane) : await h.redo(lane);
      if (!r) return { ok: false as const, plan: await this.readPlan(ref, t.id), rev: (await h.state(lane)).cursor, version: t.id, history: await h.state(lane) };
      const text = toJsonText(r.plan);
      const v = await this.ensureVersions(ref);
      if (t.id === v.active) await this.writeOwn(path.join(ref.dir, FILES.plan), text);
      await this.writeVersionPlan(ref, v, t.id, text);
      await this.emit(ref, 'plan', 'api', { plan: r.plan, version: t.id });
      const restored = await this.writeBack(ref, await h.stepFiles(dir, r.from, r.rev), t.id);
      return { ok: true as const, plan: r.plan, rev: r.rev, version: t.id, history: await h.state(lane), ...restored };
    });
  }

  /** Restore an old revision as a new revision of the version (so it can itself be undone); edl / words come back too. */
  async revert(ref: ProjectRef, rev: number, version?: string | null) {
    const plan = await this.history(ref).get(rev);
    if (!plan) throw new HttpError(404, `revision ${rev} not found`);
    const t = await this.target(ref, version);
    const restored = await this.restoreFiles(ref, rev, t.id);
    const res = await this.savePlan(ref, plan, { summary: `revert to ${rev}`, source: 'revert', version: t.id });
    return { ...res, ...restored };
  }

  /** An edl / words edit becomes a revision of the version it was made in (its plan + a snapshot of the file). */
  private async recordFile(ref: ProjectRef, kind: SnapshotKind, data: unknown, before: unknown, meta: EditMeta, t: VersionTarget) {
    const plan = await this.readPlan(ref, t.id).catch(() => null);
    if (!plan) return;
    const versions = await this.ensureVersions(ref);
    const h = this.history(ref);
    // the version's first revision: its state before the edit comes first, so undoing the edit has a step to go to
    if ((await h.state(laneOf(t))).cursor === null) {
      await h.record(plan, { summary: 'before the first edit', source: 'file', version: t.id, def: versions.active, ...(before != null ? { files: { [kind]: before } } : {}), separate: true });
    }
    await h.record(plan, {
      summary: meta.summary ?? (kind === 'edl' ? 'edited the cut' : 'edited the transcript'),
      source: meta.source ?? 'api',
      version: t.id,
      def: versions.active,
      files: { [kind]: data },
      before: { [kind]: before },
    });
  }

  /** Write back the edl / words that were current at revision `rev` when they differ from the files now. */
  async restoreFiles(ref: ProjectRef, rev: number, version?: string | null): Promise<{ edlChanged: boolean; wordsChanged: boolean }> {
    const h = this.history(ref);
    return this.writeBack(ref, { edl: await h.fileAt(rev, 'edl'), words: await h.fileAt(rev, 'words') }, version);
  }

  /** Put edl / words snapshots back when they differ from the files now (the events carry `version`'s plan). */
  private async writeBack(ref: ProjectRef, files: Partial<Record<SnapshotKind, unknown>>, version?: string | null): Promise<{ edlChanged: boolean; wordsChanged: boolean }> {
    const out = { edlChanged: false, wordsChanged: false };
    const t = await this.safeTarget(ref, version);
    const edl = files.edl;
    if (edl && toJsonText(edl) !== toJsonText(await this.readEdl(ref))) {
      await this.writeOwn(path.join(ref.dir, FILES.edl), toJsonText(edl));
      await this.emit(ref, 'edl', 'api', { plan: await this.readPlan(ref, t.id).catch(() => null), edl: edl as Edl, version: t.id });
      out.edlChanged = true;
    }
    const words = files.words;
    if (Array.isArray(words) && toJsonText(words) !== toJsonText((await this.readWords(ref)).words)) {
      await this.writeOwn(path.join(ref.dir, FILES.words), toJsonText(words));
      await this.emit(ref, 'words', 'api', { plan: await this.readPlan(ref, t.id).catch(() => null), words: words as Word[], version: t.id });
      out.wordsChanged = true;
    }
    return out;
  }

  /** edl.json is shared by every version; the revision goes to the history of the version the edit was made in. */
  async writeEdl(ref: ProjectRef, input: unknown, baseRev?: string | null, meta: EditMeta = {}): Promise<Edl> {
    const { edl, errors } = checkEdl(input);
    if (!edl) throw new HttpError(400, 'invalid edl', { errors });
    return this.withLock(ref, async () => {
      const t = await this.target(ref, meta.version);
      await this.checkFileBase(ref, 'edl', baseRev);
      const prev = await this.readEdl(ref);
      const merged: Edl = { fps: prev?.fps ?? 30, audio: prev?.audio ?? 'voice', ...edl };
      await fs.mkdir(ref.dir, { recursive: true });
      await this.writeOwn(path.join(ref.dir, FILES.edl), toJsonText(merged));
      await this.recordFile(ref, 'edl', merged, prev, meta, t);
      await this.emit(ref, 'edl', 'api', { plan: await this.readPlan(ref, t.id).catch(() => null), edl: merged, client: meta.client, origin: meta.source, version: t.id });
      return merged;
    });
  }

  async writeWords(ref: ProjectRef, input: unknown, baseRev?: string | null, meta: EditMeta = {}): Promise<Word[]> {
    const { words, errors } = checkWords(input);
    if (!words) throw new HttpError(400, 'invalid words', { errors });
    return this.withLock(ref, async () => {
      const t = await this.target(ref, meta.version);
      await this.checkFileBase(ref, 'words', baseRev);
      await fs.mkdir(ref.dir, { recursive: true });
      const prevWords = (await this.readWords(ref)).words;
      await this.writeOwn(path.join(ref.dir, FILES.words), toJsonText(words));
      await this.recordFile(ref, 'words', words, prevWords, meta, t);
      await this.emit(ref, 'words', 'api', { plan: await this.readPlan(ref, t.id).catch(() => null), words, client: meta.client, origin: meta.source, version: t.id });
      return words;
    });
  }

  /**
   * One cut edit (a trim, split, ripple delete...): `fn` gets the plan, edl and words as they are now (under the
   * project lock) and returns all three as they should be. They are validated together and written as ONE revision
   * with both file snapshots, so a single undo restores plan + edl + words. `dryRun` validates and returns the result
   * without writing anything. Only plan.json, edl.json and words_out.json of the project are written.
   */
  async updateCut(
    ref: ProjectRef,
    fn: (cur: CutDoc) => CutEdit | Promise<CutEdit>,
    opts: { source?: string; baseRev?: string | null; client?: string; dryRun?: boolean; version?: string | null } = {},
  ): Promise<CutSaved> {
    return this.withLock(ref, async () => {
      const t = await this.target(ref, opts.version);
      const lane = laneOf(t);
      await this.checkFileBase(ref, 'edl', opts.baseRev);
      if (!opts.dryRun && t.id === t.def) await this.catchUp(ref);
      const rawEdl = await this.readEdl(ref);
      const base = rawEdl ? checkEdl(rawEdl).edl : null;
      if (!rawEdl || !base) throw new HttpError(409, 'this project has no cut yet (edl.json is missing or invalid): open the video first, or set_edl');
      const edl: Edl = { fps: rawEdl.fps ?? 30, audio: rawEdl.audio ?? 'voice', ...base };
      const plan = await this.readPlan(ref, t.id);
      const w = await this.readWords(ref);
      const analysis = await this.readAnalysis(ref);
      const out = await fn({ plan, edl, words: w.words, wordsSource: w.source, analysis });
      const catalog = await this.catalog.get().catch(() => null);
      const chk = checkPlan(out.plan, { catalog, ids: 'random' });
      if (!chk.ok || !chk.plan) throw new HttpError(400, invalidPlanMessage(chk.errors), { errors: chk.errors, warnings: chk.warnings });
      const e = checkEdl(out.edl);
      if (!e.edl) throw new HttpError(400, `invalid edl: ${e.errors.map((x) => `${x.path}: ${x.msg}`).join('; ')}`, { errors: e.errors });
      const nextEdl: Edl = { fps: edl.fps, audio: edl.audio, ...e.edl };
      const ww = checkWords(out.words);
      if (!ww.words) throw new HttpError(400, 'invalid words', { errors: ww.errors });
      const changed = {
        plan: planKey(chk.plan) !== planKey(plan),
        edl: toJsonText(nextEdl) !== toJsonText(edl),
        words: toJsonText(ww.words) !== toJsonText(w.words),
      };
      const cursor = (await this.history(ref).state(lane)).cursor;
      const result = { plan: chk.plan, edl: nextEdl, words: ww.words, changed, warnings: chk.warnings, before: { plan, edl, words: w.words } };
      if (opts.dryRun || (!changed.plan && !changed.edl && !changed.words)) return { ...result, rev: cursor, saved: false };
      await fs.mkdir(ref.dir, { recursive: true });
      const versions = await this.ensureVersions(ref);
      const h = this.history(ref);
      const keepWords = w.source === 'words_out' || w.words.length > 0;
      // a version never saved through the server: its current state becomes its first revision, so undo can return to it
      if ((await h.state(lane)).count === 0) {
        await h.record(plan, { summary: 'before the first edit', source: 'file', version: t.id, def: versions.active, files: { edl, ...(keepWords ? { words: w.words } : {}) }, separate: true });
      }
      if (changed.edl) await this.writeOwn(path.join(ref.dir, FILES.edl), toJsonText(nextEdl));
      if (changed.words) await this.writeOwn(path.join(ref.dir, FILES.words), toJsonText(ww.words));
      const text = toJsonText(chk.plan);
      if (t.id === versions.active) {
        const planFile = path.join(ref.dir, FILES.plan);
        if ((await fs.readFile(planFile, 'utf8').catch(() => null)) !== text) await this.writeOwn(planFile, text);
      }
      await this.writeVersionPlan(ref, versions, t.id, text);
      const files: Partial<Record<SnapshotKind, unknown>> = {};
      const before: Partial<Record<SnapshotKind, unknown>> = {};
      if (changed.edl) [files.edl, before.edl] = [nextEdl, edl];
      if (changed.words) [files.words, before.words] = [ww.words, w.words];
      const rev = await h.record(chk.plan, { summary: out.summary, source: opts.source ?? 'api', version: t.id, def: versions.active, files, before, separate: true });
      const ev = { client: opts.client, origin: opts.source ?? 'api', version: t.id };
      if (changed.plan) await this.emit(ref, 'plan', 'api', { plan: chk.plan, ...ev });
      if (changed.edl) await this.emit(ref, 'edl', 'api', { plan: chk.plan, edl: nextEdl, ...ev });
      if (changed.words) await this.emit(ref, 'words', 'api', { plan: chk.plan, words: ww.words, ...ev });
      return { ...result, rev: rev?.rev ?? (await h.state(lane)).cursor, saved: true };
    });
  }

  /** Optimistic concurrency for words_out.json / edl.json: the base is the content hash the client read. */
  private async checkFileBase(ref: ProjectRef, kind: 'words' | 'edl', base: string | null | undefined): Promise<void> {
    if (base === undefined) return;
    const current = await fileRev(path.join(ref.dir, kind === 'words' ? FILES.words : FILES.edl));
    if ((base || null) === current) return;
    const data = kind === 'words' ? (await this.readWords(ref)).words : await this.readEdl(ref);
    throw new HttpError(409, `conflict: ${kind === 'words' ? 'words_out.json' : 'edl.json'} changed since rev ${base ?? 'none'} (now ${current ?? 'none'}); re-read it and apply the change again`, undefined, {
      conflict: true,
      base_rev: base,
      rev: current,
      [kind]: data,
    });
  }

  /** The transcript grew (the engine is still decoding): editors take the words, nothing is recorded in the history. */
  async notifyWords(ref: ProjectRef, words: Word[]) {
    const t = await this.safeTarget(ref);
    await this.emit(ref, 'words', 'api', { plan: await this.readPlan(ref, t.id).catch(() => null), words, origin: 'transcribe', version: t.id });
  }

  /** Broadcast that engine output changed (new cut, new preview of the job's version). */
  async notifyMedia(ref: ProjectRef, changed: ProjectChange, version?: string | null) {
    const t = await this.safeTarget(ref, version);
    await this.emit(ref, changed, 'api', { plan: await this.readPlan(ref, t.id).catch(() => null), edl: changed === 'timeline' ? await this.readEdl(ref) : undefined, version: t.id });
  }

  /**
   * A watched file changed on disk. Own writes are ignored; external edits of plan.json are recorded as a
   * history revision (so they can be undone) and pushed to every editor.
   */
  async externalChange(ref: ProjectRef, file: string): Promise<void> {
    const name = path.relative(ref.dir, file).replace(/\\/g, '/');
    let text: string;
    try {
      text = await fs.readFile(file, 'utf8');
    } catch {
      return; // deleted or locked mid-write; the next event will tell
    }
    if (this.selfWrites.isOwn(file, text)) return;
    if (name === FILES.plan) {
      await this.withLock(ref, async () => {
        let raw: unknown;
        try {
          raw = parseJsonText(text);
        } catch {
          return; // half-written by an editor: wait for the next change
        }
        const chk = checkPlan(raw, { catalog: this.catalog.peek(), ids: 'derived' });
        if (!chk.plan) return;
        // plan.json is the default version's plan
        const lane = laneOf(await this.target(ref, null));
        const before = (await this.history(ref).state(lane)).cursor;
        await this.catchUp(ref, raw);
        // already recorded (a save with a base revision caught it first): still tell editors about the file edit
        if ((await this.history(ref).state(lane)).cursor === before) await this.emit(ref, 'plan', 'file', { plan: chk.plan, version: null });
      });
    } else if (name === FILES.edl) {
      const edl = await this.readEdl(ref);
      await this.emit(ref, 'edl', 'file', { plan: await this.readPlan(ref, null).catch(() => null), edl, version: null });
    } else if (name === FILES.words) {
      const w = await readJson<Word[]>(file).catch(() => undefined);
      if (!Array.isArray(w)) return;
      await this.emit(ref, 'words', 'file', { plan: await this.readPlan(ref, null).catch(() => null), words: w, version: null });
    } else if (name === FILES.timeline) {
      await this.emit(ref, 'timeline', 'file', { plan: await this.readPlan(ref, null).catch(() => null), version: null });
    }
  }

  knownRefs(): ProjectRef[] {
    return [...this.refs.values()];
  }

  /** A project was moved to the trash: drop everything held for it (the registry entry too). */
  async forget(ref: ProjectRef): Promise<void> {
    this.refs.delete(ref.id);
    this.histories.delete(ref.id);
    this.locks.delete(ref.id);
    await this.loadExtra();
    const key = normPath(ref.dir);
    const hit = [...this.extra].find((d) => normPath(d) === key);
    if (hit) {
      this.extra.delete(hit);
      await writeFileAtomic(this.registryFile, toJsonText([...this.extra])).catch(() => undefined);
    }
    this.lastScan = 0;
  }

  /** A project came back from the trash: list it again (outside the media roots it is registered). */
  async restored(dir: string): Promise<ProjectRef> {
    await this.remember(path.resolve(dir));
    const ref = await this.refFor(dir);
    this.lastScan = 0;
    return ref;
  }
}

function cleanName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const n = name.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120);
  return n || null;
}

export { isVersionId };

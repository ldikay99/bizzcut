import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from '../config.js';
import type { CatalogService } from '../engine/catalog.js';
import { HttpError } from '../types.js';
import type { Edl, Plan, ProjectRef, ProjectSummary, Timeline, Word } from '../types.js';
import { isInside, readJson, slashPath, statOrNull, stripBom, toJsonText, writeFileAtomic } from '../util/fsx.js';
import { isProjectId, normPath, projectId } from '../util/ids.js';
import type { EventBus, ProjectChange } from './events.js';
import { History, type RevisionInfo } from './history.js';
import { checkPlan, diffSummary, type Issue } from './plan.js';
import type { SelfWrites } from './selfwrites.js';

export const VIDEO_EXT = ['.mp4', '.mov', '.m4v', '.mkv', '.webm', '.avi', '.mts'];
const SCAN_DEPTH = 4;
const SKIP_DIRS = new Set(['node_modules', '.git', '$recycle.bin', 'system volume information', 'exports', 'renders']);

export const FILES = {
  plan: 'plan.json',
  edl: 'edl.json',
  words: 'words_out.json',
  timeline: 'cut.timeline.json',
  analysis: 'analysis.json',
  cut: 'cut.mp4',
  preview: 'renders/preview.mp4',
} as const;

export const WATCHED = [FILES.plan, FILES.edl, FILES.words, FILES.timeline];

export function emptyPlan(): Plan {
  return { version: 2, grade: 'creator', sfx: true, loudness: 'loud', effects: [] };
}

/**
 * `<source folder>/<name>_editado_FINAL.mp4`; a `.proxy` stem renders to the name without it.
 * Always the folder that holds the project (= the source folder): a copied or moved project whose source is
 * only known from analysis.json must never render over the original's final video.
 */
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

export function checkEdl(input: unknown): { edl: Edl | null; errors: Issue[] } {
  const errors: Issue[] = [];
  const src = Array.isArray(input) ? { segments: input } : input;
  if (!src || typeof src !== 'object' || !Array.isArray((src as Edl).segments)) {
    return { edl: null, errors: [{ path: 'segments', msg: 'edl must be {"segments":[{"start","end"}], "fps"?, "audio"?}' }] };
  }
  const e = src as Edl;
  const segments = e.segments.map((s, i) => {
    const start = Number((s as unknown as Record<string, unknown>)?.start);
    const end = Number((s as unknown as Record<string, unknown>)?.end);
    if (!Number.isFinite(start) || !Number.isFinite(end)) errors.push({ path: `segments[${i}]`, msg: 'start and end must be numbers (seconds, source time)' });
    else if (start < 0 || end <= start) errors.push({ path: `segments[${i}]`, msg: `invalid range ${start}-${end}` });
    return { start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000 };
  });
  if (!segments.length) errors.push({ path: 'segments', msg: 'keep at least one segment' });
  segments.sort((a, b) => a.start - b.start);
  for (let i = 1; i < segments.length; i++) {
    if (segments[i]!.start < segments[i - 1]!.end - 1e-6) errors.push({ path: `segments[${i}]`, msg: 'segments overlap' });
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

interface Lock {
  tail: Promise<unknown>;
}

export class ProjectStore {
  private refs = new Map<string, ProjectRef>();
  private extra = new Set<string>();
  private extraLoaded = false;
  private locks = new Map<string, Lock>();
  private histories = new Map<string, History>();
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
      for (const ext of VIDEO_EXT) {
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
    await Promise.all(this.cfg.mediaRoots.map((r) => walk(r, 0)));
    for (const d of this.extra) if ((await statOrNull(d))?.isDirectory()) found.set(normPath(d), d);
    const refs = await Promise.all([...found.values()].map((d) => this.refFor(d)));
    this.lastScan = Date.now();
    return refs.sort((a, b) => a.stem.localeCompare(b.stem));
  }

  /** Project by id (rescans once when unknown). */
  async resolve(id: string): Promise<ProjectRef> {
    if (!isProjectId(id)) throw new HttpError(400, 'invalid project id');
    let ref = this.refs.get(id);
    if (!ref && Date.now() - this.lastScan > 500) {
      await this.scan();
      ref = this.refs.get(id);
    }
    if (!ref) throw new HttpError(404, `project ${id} not found`);
    return ref;
  }

  /** Accepts a video file, a `<stem>.studio` folder, or a file inside one. */
  async locate(input: string): Promise<{ ref: ProjectRef; exists: boolean; video: string | null }> {
    const abs = path.resolve(input);
    const st = await statOrNull(abs);
    if (!st) throw new HttpError(404, `not found: ${abs}`);
    let dir: string;
    let video: string | null = null;
    if (st.isDirectory()) {
      if (!/\.studio$/i.test(abs)) throw new HttpError(400, 'a project is a <stem>.studio folder; pass the video or that folder');
      dir = abs;
    } else if (VIDEO_EXT.includes(path.extname(abs).toLowerCase())) {
      const inside = /\.studio$/i.test(path.basename(path.dirname(abs)));
      if (inside) dir = path.dirname(abs);
      else {
        video = abs;
        dir = path.join(path.dirname(abs), path.basename(abs, path.extname(abs)) + '.studio');
      }
    } else if (/\.studio$/i.test(path.basename(path.dirname(abs)))) {
      dir = path.dirname(abs);
    } else {
      throw new HttpError(400, `not a video (${VIDEO_EXT.join(' ')}) or a .studio project folder: ${abs}`);
    }
    const ref = await this.refFor(dir);
    if (video) ref.source = video;
    const exists = !!(await statOrNull(dir))?.isDirectory();
    await this.remember(dir);
    return { ref, exists, video: ref.source };
  }

  async summary(ref: ProjectRef): Promise<ProjectSummary> {
    const tl = await readJson<Timeline>(path.join(ref.dir, FILES.timeline)).catch(() => undefined);
    let duration: number | null = tl?.duration ?? null;
    if (duration === null) {
      const a = await readJson<{ duration?: number }>(path.join(ref.dir, FILES.analysis)).catch(() => undefined);
      duration = a?.duration ?? null;
    }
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
      updated: new Date(updated || Date.now()).toISOString(),
      hasCut: !!(await statOrNull(path.join(ref.dir, FILES.cut))),
    };
  }

  async list(): Promise<ProjectSummary[]> {
    const refs = await this.scan();
    const out = await Promise.all(refs.map((r) => this.summary(r)));
    return out.sort((a, b) => b.updated.localeCompare(a.updated));
  }

  // ---------- reads ----------

  /** plan.json as the server sees it: normalised, every clip with an id (derived ids until first saved). */
  async readPlan(ref: ProjectRef): Promise<Plan> {
    const raw = await this.readRawPlan(ref);
    if (raw === undefined) return emptyPlan();
    const chk = checkPlan(raw, { catalog: this.catalog.peek(), ids: 'derived' });
    if (chk.plan) return chk.plan;
    throw new HttpError(422, 'plan.json is not a valid plan', chk.errors);
  }

  async readRawPlan(ref: ProjectRef): Promise<unknown> {
    try {
      return JSON.parse(stripBom(await fs.readFile(path.join(ref.dir, FILES.plan), 'utf8')));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw new HttpError(422, `plan.json is not valid JSON: ${(err as Error).message}`);
    }
  }

  async readEdl(ref: ProjectRef): Promise<Edl | null> {
    return (await readJson<Edl>(path.join(ref.dir, FILES.edl)).catch(() => undefined)) ?? null;
  }

  async readTimeline(ref: ProjectRef): Promise<Timeline | null> {
    return (await readJson<Timeline>(path.join(ref.dir, FILES.timeline)).catch(() => undefined)) ?? null;
  }

  async readAnalysis(ref: ProjectRef): Promise<Record<string, unknown> | null> {
    return (await readJson<Record<string, unknown>>(path.join(ref.dir, FILES.analysis)).catch(() => undefined)) ?? null;
  }

  /** Edit-time words: words_out.json, or the analysis words mapped through the cut timeline. */
  async readWords(ref: ProjectRef): Promise<{ words: Word[]; source: 'words_out' | 'analysis' | 'none' }> {
    const w = await readJson<Word[]>(path.join(ref.dir, FILES.words)).catch(() => undefined);
    if (Array.isArray(w)) return { words: w, source: 'words_out' };
    const a = await this.readAnalysis(ref);
    const tl = await this.readTimeline(ref);
    if (a && Array.isArray(a.words) && tl) return { words: wordsToEdit(a.words as Word[], tl), source: 'analysis' };
    return { words: [], source: 'none' };
  }

  async mediaUrls(ref: ProjectRef) {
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
    return {
      cut: await url(path.join(ref.dir, FILES.cut), FILES.cut),
      preview: await url(path.join(ref.dir, FILES.preview), FILES.preview),
      final: await url(finalPath(ref), '@final'),
      source: ref.source ? await url(ref.source, '@source') : null,
      exports: exportsList,
    };
  }

  /** Compact analysis for the editor: no per-frame motion, no full word list. */
  static analysisSummary(a: Record<string, unknown> | null) {
    if (!a) return null;
    const pick = ['probe', 'language', 'duration', 'duration_after', 'shots', 'cuts', 'silences', 'transcript', 'suggested_keep', 'dead_air', 'kept_visual_silences'];
    const out: Record<string, unknown> = {};
    for (const k of pick) if (a[k] !== undefined) out[k] = a[k];
    out.words = Array.isArray(a.words) ? a.words.length : 0;
    return out;
  }

  async detail(ref: ProjectRef) {
    const [plan, edl, timeline, words, analysis, media, hist] = await Promise.all([
      this.readPlan(ref),
      this.readEdl(ref),
      this.readTimeline(ref),
      this.readWords(ref),
      this.readAnalysis(ref),
      this.mediaUrls(ref),
      this.history(ref).state(),
    ]);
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

  private emit(ref: ProjectRef, changed: ProjectChange, source: 'api' | 'file', extra: { plan?: Plan | null; rev?: number | null; edl?: Edl | null; words?: Word[] | null } = {}) {
    this.bus.emit({ type: 'project', id: ref.id, plan: extra.plan ?? null, source, changed, rev: extra.rev, edl: extra.edl, words: extra.words });
  }

  /**
   * Validate and save a plan: ids assigned, plan.json written atomically, a history revision recorded,
   * every editor notified.
   */
  async savePlan(ref: ProjectRef, input: unknown, opts: { summary?: string; source?: string } = {}) {
    return this.withLock(ref, async () => {
      const catalog = await this.catalog.get().catch(() => null);
      const chk = checkPlan(input, { catalog, ids: 'random' });
      if (!chk.ok || !chk.plan) throw new HttpError(400, 'invalid plan', { errors: chk.errors, warnings: chk.warnings });
      const plan = chk.plan;
      const prevRaw = await this.readRawPlan(ref).catch(() => undefined);
      const prev = prevRaw === undefined ? null : checkPlan(prevRaw, { catalog, ids: 'derived' }).plan;
      const rev = await this.commitPlan(ref, plan, { summary: opts.summary ?? diffSummary(prev, plan), source: opts.source ?? 'api', initial: prev });
      return { plan, rev: rev?.rev ?? (await this.history(ref).state()).cursor, warnings: chk.warnings };
    });
  }

  /** Write + record + broadcast (caller holds the lock). */
  private async commitPlan(ref: ProjectRef, plan: Plan, meta: { summary: string; source: string; initial?: Plan | null }): Promise<RevisionInfo | null> {
    await fs.mkdir(ref.dir, { recursive: true });
    const text = toJsonText(plan);
    const file = path.join(ref.dir, FILES.plan);
    const current = await fs.readFile(file, 'utf8').catch(() => null);
    if (current !== text) await this.writeOwn(file, text);
    const rev = await this.history(ref).record(plan, meta);
    this.emit(ref, 'plan', 'api', { plan, rev: rev?.rev ?? null });
    return rev;
  }

  /** Read-modify-write the plan under the project lock. */
  async updatePlan(ref: ProjectRef, fn: (plan: Plan) => Plan | void, summary?: string) {
    return this.withLock(ref, async () => {
      const current = await this.readPlan(ref);
      const before = structuredClone(current);
      const next = fn(current) ?? current;
      const catalog = await this.catalog.get().catch(() => null);
      const chk = checkPlan(next, { catalog, ids: 'random' });
      if (!chk.ok || !chk.plan) throw new HttpError(400, 'invalid plan', { errors: chk.errors, warnings: chk.warnings });
      const rawPrev = await this.readRawPlan(ref).catch(() => undefined);
      const rev = await this.commitPlan(ref, chk.plan, {
        summary: summary ?? diffSummary(before, chk.plan),
        source: 'api',
        initial: rawPrev === undefined ? null : before,
      });
      return { plan: chk.plan, rev: rev?.rev ?? (await this.history(ref).state()).cursor, warnings: chk.warnings };
    });
  }

  async undo(ref: ProjectRef) {
    return this.step(ref, 'undo');
  }

  async redo(ref: ProjectRef) {
    return this.step(ref, 'redo');
  }

  private async step(ref: ProjectRef, dir: 'undo' | 'redo') {
    return this.withLock(ref, async () => {
      const h = this.history(ref);
      const r = dir === 'undo' ? await h.undo() : await h.redo();
      if (!r) return { ok: false as const, plan: await this.readPlan(ref), rev: (await h.state()).cursor, history: await h.state() };
      const text = toJsonText(r.plan);
      await this.writeOwn(path.join(ref.dir, FILES.plan), text);
      this.emit(ref, 'plan', 'api', { plan: r.plan, rev: r.rev });
      return { ok: true as const, plan: r.plan, rev: r.rev, history: await h.state() };
    });
  }

  /** Restore an old revision as a new revision (so it can itself be undone). */
  async revert(ref: ProjectRef, rev: number) {
    const plan = await this.history(ref).get(rev);
    if (!plan) throw new HttpError(404, `revision ${rev} not found`);
    return this.savePlan(ref, plan, { summary: `revert to ${rev}`, source: 'revert' });
  }

  async writeEdl(ref: ProjectRef, input: unknown): Promise<Edl> {
    const { edl, errors } = checkEdl(input);
    if (!edl) throw new HttpError(400, 'invalid edl', { errors });
    return this.withLock(ref, async () => {
      const prev = await this.readEdl(ref);
      const merged: Edl = { fps: prev?.fps ?? 30, audio: prev?.audio ?? 'voice', ...edl };
      await fs.mkdir(ref.dir, { recursive: true });
      await this.writeOwn(path.join(ref.dir, FILES.edl), toJsonText(merged));
      this.emit(ref, 'edl', 'api', { plan: await this.readPlan(ref).catch(() => null), edl: merged });
      return merged;
    });
  }

  async writeWords(ref: ProjectRef, input: unknown): Promise<Word[]> {
    const { words, errors } = checkWords(input);
    if (!words) throw new HttpError(400, 'invalid words', { errors });
    return this.withLock(ref, async () => {
      await fs.mkdir(ref.dir, { recursive: true });
      await this.writeOwn(path.join(ref.dir, FILES.words), toJsonText(words));
      this.emit(ref, 'words', 'api', { plan: await this.readPlan(ref).catch(() => null), words });
      return words;
    });
  }

  /** Broadcast that engine output changed (new cut, new preview). */
  async notifyMedia(ref: ProjectRef, changed: ProjectChange) {
    this.emit(ref, changed, 'api', { plan: await this.readPlan(ref).catch(() => null), edl: changed === 'timeline' ? await this.readEdl(ref) : undefined });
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
          raw = JSON.parse(stripBom(text));
        } catch {
          return; // half-written by an editor: wait for the next change
        }
        const chk = checkPlan(raw, { catalog: this.catalog.peek(), ids: 'derived' });
        if (!chk.plan) return;
        const h = this.history(ref);
        const prevRev = (await h.state()).cursor;
        const prev = prevRev ? await h.get(prevRev) : null;
        const rev = await h.record(chk.plan, { summary: `file edit: ${diffSummary(prev, chk.plan)}`, source: 'file' });
        this.emit(ref, 'plan', 'file', { plan: chk.plan, rev: rev?.rev ?? prevRev });
      });
    } else if (name === FILES.edl) {
      const edl = await this.readEdl(ref);
      this.emit(ref, 'edl', 'file', { plan: await this.readPlan(ref).catch(() => null), edl });
    } else if (name === FILES.words) {
      const w = await readJson<Word[]>(file).catch(() => undefined);
      if (!Array.isArray(w)) return;
      this.emit(ref, 'words', 'file', { plan: await this.readPlan(ref).catch(() => null), words: w });
    } else if (name === FILES.timeline) {
      this.emit(ref, 'timeline', 'file', { plan: await this.readPlan(ref).catch(() => null) });
    }
  }

  knownRefs(): ProjectRef[] {
    return [...this.refs.values()];
  }
}

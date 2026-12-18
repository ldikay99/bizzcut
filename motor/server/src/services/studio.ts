import crypto from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from '../config.js';
import { CatalogService } from '../engine/catalog.js';
import { Engine, EngineCanceled, EngineCommandMissing, type EngineEvent, type RunResult } from '../engine/engine.js';
import { HttpError } from '../types.js';
import type { Clip, Edl, JobInfo, Plan, ProjectRef, Segment, Word } from '../types.js';
import { isInside, readJson, slashPath, statOrNull, writeJsonAtomic } from '../util/fsx.js';
import { closeStreamsUnder } from '../http/media.js';
import { humanError, type FailStage } from './errors.js';
import { Trash, type DeleteOptions } from './trash.js';
import { EventBus } from './events.js';
import { engineExportArgs, EXPORT_PRESETS, extFor, ffmpegExportArgs, fromEnginePreset, probeSize, resolveExport, runFfmpeg, type ExportOptions, type ExportPreset } from './export.js';
import { JobQueue, type JobContext } from './jobs.js';
import { CLIP_KEYS, renderPlan, roundTime } from './plan.js';
import { moveClipTo } from './fxcheck.js';
import { checkEdl, emptyPlan, exportsDir, FILES, fileRev, finalPathFor, previewRel, ProjectStore, timelineIsEdl, wordsToEdit, type EditMeta } from './projects.js';
import { CutThumbs, makeThumb } from './thumbs.js';
import { FxThumbs } from './fxthumbs.js';
import { versionPlanRel, versionThumbRel } from './versions.js';
import { SelfWrites } from './selfwrites.js';
import { Waveforms } from './waveform.js';
import { Soundtracks } from './soundtrack.js';
import { listAssets, Uploads } from './uploads.js';
import { AssetMediaService } from './media.js';
import { assertSafeOutput } from './scope.js';
import { isUploadedFile } from './tenants.js';
import { QuotaService } from './quotas.js';
import { serverRoots, VirtualPaths } from '../util/vpath.js';
import { isWinPath, pathMap } from '../util/pathmap.js';
import { buildMediaScope, DEFAULT_OWNER, projectOwner } from './scope.js';
import { SceneService } from './scenes.js';
import { KnowledgeService } from './knowledge.js';
import { ReferenceService } from './references.js';
import { SoundPacks } from './soundPacks.js';
import { FontService } from './fonts.js';

export const VERSION = '0.1.0';
const AUDIO_EXT = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.opus']);
const LUFS: Record<string, number> = { loud: -10, social: -12, reference: -14 };

/** Why a project's analysis or first cut failed (status.json in the project folder, kept across restarts). */
export interface FailStatus {
  state: 'failed';
  stage: FailStage;
  /** for people */
  error: string;
  /** the engine's own words (logs, support) */
  detail: string;
  at: string;
}

/** Where a project stands, for the project list. */
export type ProjectState = 'ready' | 'processing' | 'failed' | 'incomplete';

export interface ClipInput {
  fx: string;
  start: number;
  end?: number;
  track?: string;
  /** clip name in the timeline (UI only) */
  _label?: string;
  enabled?: boolean | string;
  params?: Record<string, unknown>;
}

export interface ClipPatch {
  fx?: string;
  start?: number;
  end?: number;
  track?: string;
  /** clip name in the timeline (UI only); null removes it */
  _label?: string | null;
  enabled?: boolean | string;
  /** param values (and `_` UI keys); null removes the key */
  params?: Record<string, unknown>;
}

export interface Settings {
  grade?: string;
  sfx?: boolean;
  loudness?: string | number;
  ceiling?: number;
  music?: Plan['music'];
  audio?: Record<string, unknown> | null;
  [k: string]: unknown;
}

export interface DoctorCheck {
  ok: boolean;
  what: string;
  hint: string;
}

export interface DoctorReport {
  ok: boolean;
  checks: DoctorCheck[];
  checked: string;
}

export interface MusicTrack {
  file: string;
  name: string;
  bpm: number | null;
  score: number | null;
  [k: string]: unknown;
}

/** Everything a person can do in the editor, as one service layer shared by REST, MCP and the CLI. */
export class Studio {
  readonly bus = new EventBus();
  readonly selfWrites = new SelfWrites();
  readonly engine: Engine;
  readonly catalog: CatalogService;
  readonly jobs: JobQueue;
  readonly projects: ProjectStore;
  private doctor: DoctorReport | null = null;
  private doctorRun: Promise<DoctorReport> | null = null;
  private presets: ExportPreset[] | null = null;
  private music: { key: string; tracks: MusicTrack[] } | null = null;
  private musicRun: Promise<MusicTrack[]> | null = null;
  readonly waveforms = new Waveforms();
  /** the player's live soundtrack (music + sound design stems, services/soundtrack.ts) */
  readonly soundtracks: Soundtracks;
  readonly cutThumbs: CutThumbs;
  /** looping effect previews for the Effects library / Styles panel (generated in the background when idle) */
  readonly fxThumbs: FxThumbs;
  readonly uploads: Uploads;
  readonly trash: Trash;
  /** per-tenant limits (storage, uploads, jobs, export minutes, scene builds) */
  readonly quotas: QuotaService;
  /** server paths <-> the `<root>:/...` names clients see (util/vpath.ts) */
  readonly paths: VirtualPaths;
  /** files of a project made ready for the editor (probe, waveform, filmstrip, proxy) and synced by sound */
  readonly media: AssetMediaService;
  /** code-animated scenes: briefs, templates (descriptions), builds, limits, the idea vault (services/scenes.ts) */
  readonly scenes: SceneService;
  /** the idea and recipe libraries, searched a few results at a time (services/knowledge.ts) */
  readonly knowledge: KnowledgeService;
  /** references to adapt: analysis (engine job), frames, cached per file (services/references.ts) */
  readonly references: ReferenceService;
  /** private sound packs of a project (services/soundPacks.ts; the engine owns their files) */
  readonly soundPacks: SoundPacks;
  /** the free font catalogue, font refs resolved to files, user fonts of each project (services/fonts.ts) */
  readonly fonts: FontService;
  /** called before a project folder moves to the trash (the watcher lets go of it) */
  private removalHooks = new Set<(dir: string) => void | Promise<void>>();

  constructor(readonly cfg: Config) {
    this.engine = new Engine(cfg);
    this.catalog = new CatalogService(this.engine, cfg.repoRoot, path.join(cfg.stateDir, 'catalog.json'));
    this.jobs = new JobQueue(this.bus);
    this.quotas = new QuotaService(cfg);
    this.paths = new VirtualPaths(serverRoots(cfg, pathMap().rules.filter((r) => !r.wildcard && !isWinPath(r.to)).map((r) => r.to)), () =>
      this.projects.knownRefs().map((r) => path.dirname(r.dir)),
    );
    this.jobs.jobLimit = (owner) => this.quotas.jobLimit(owner);
    this.projects = new ProjectStore(cfg, this.catalog, this.bus, this.selfWrites);
    this.cutThumbs = new CutThumbs(path.join(cfg.stateDir, 'thumbs'));
    this.fxThumbs = new FxThumbs(path.join(cfg.stateDir, 'fx-thumbs'), {
      engine: this.engine,
      jobs: this.jobs,
      bus: this.bus,
      effects: async () => (await this.catalog.get()).effects.map((e) => e.name),
      // the scene the engine draws itself (bundled code, no footage): never a user's cut, whoever asks for loops
      sampleVideo: async () => 'synthetic',
    });
    this.uploads = new Uploads(this);
    this.media = new AssetMediaService(this);
    this.scenes = new SceneService(this);
    this.knowledge = new KnowledgeService(this);
    this.references = new ReferenceService(this);
    this.soundPacks = new SoundPacks(this);
    this.fonts = new FontService(this);
    this.trash = new Trash(cfg.stateDir, cfg.uploadRoot, this.projects, cfg.tenantRoot);
    this.soundtracks = new Soundtracks({ cfg, bus: this.bus });
    // a rebuilt cut (or new media) changes the sound under the last plan the player asked for
    this.bus.on((e) => {
      if (e.type === 'project' && (e.changed === 'timeline' || e.changed === 'media')) void this.soundtracks.mediaChanged(e.id);
    });
  }

  onProjectRemoval(fn: (dir: string) => void | Promise<void>): () => void {
    this.removalHooks.add(fn);
    return () => void this.removalHooks.delete(fn);
  }

  /** Files uploaded into `<project>/assets/`, each with its prepared media (kind, length, size, playable url, filmstrip,
   *  waveform; preparing starts here for files that have none yet). */
  async listAssets(id: string) {
    const ref = await this.projects.resolve(id);
    const list = await listAssets(ref.dir, ref.id);
    return Promise.all(list.map(async (a) => ({ ...a, media: ['video', 'image', 'audio'].includes(a.kind) ? await this.media.info(ref, a.path) : null })));
  }

  // ---------- health ----------

  /** Liveness and the engine's checks; never where anything is on the server (no interpreter, folder or root). */
  async health(waitDoctor = false, runs = false) {
    if (waitDoctor) await this.runDoctor();
    else if (!this.doctor && !this.doctorRun) void this.runDoctor().catch(() => undefined);
    return {
      ok: true,
      version: VERSION,
      engine: {
        doctor: this.doctor,
        catalog: this.catalog.peek()?.source ?? null,
      },
      mediaRoots: this.cfg.mediaRoots.length,
      jobs: this.jobs.list({ active: true }).length,
      // the engine work since the server started, per command (admin only): what runs in the background
      ...(runs ? { engineRuns: Object.fromEntries([...this.engine.runs].map(([k, v]) => [k, { n: v.n, ms: v.ms, failed: v.failed }])) } : {}),
    };
  }

  /** `python -m studio doctor --json` -> {ok, checks:[{ok, what, hint}]}; text output of older engines is parsed. */
  runDoctor(): Promise<DoctorReport> {
    if (this.doctorRun) return this.doctorRun;
    this.doctorRun = (async () => {
      const lines: string[] = [];
      let r: RunResult | null = null;
      try {
        r = await this.engine.run('doctor', [], {
          onEvent: (e) => {
            if (e.event === 'log' && e.stream !== 'stderr') lines.push(String(e.msg));
          },
        });
      } catch (err) {
        lines.push(`[!!] ${(err as Error).message}`);
      }
      let checks = Array.isArray(r?.result.checks) ? (r!.result.checks as DoctorCheck[]) : null;
      if (!checks) {
        checks = lines
          .map((l) => /^\s*\[(ok|!!)\]\s*(.*?)(?:\s+->\s+(.*))?$/.exec(l))
          .filter((m): m is RegExpExecArray => !!m)
          .map((m) => ({ ok: m[1] === 'ok', what: m[2]!, hint: m[3] ?? '' }));
      }
      const ok = typeof r?.result.ok === 'boolean' ? r.result.ok && r.code === 0 : !!r && r.code === 0 && checks.every((c) => c.ok);
      this.doctor = { ok, checks, checked: new Date().toISOString() };
      return this.doctor;
    })().finally(() => {
      this.doctorRun = null;
    });
    return this.doctorRun;
  }

  // ---------- projects ----------

  /** Projects with where each stands: ready, processing (job running), failed (with the reason) or incomplete. */
  async listProjects() {
    const list = await this.projects.list();
    return Promise.all(
      list.map(async (p) => {
        const active = this.jobs.list({ project: p.id, active: true });
        const analyzing = active.find((j) => j.kind === 'analyze') ?? null;
        const job = analyzing ?? active.find((j) => j.kind === 'scan') ?? active.find((j) => j.kind === 'cut') ?? null;
        const words = active.find((j) => j.kind === 'transcribe') ?? null;
        const fail = await readJson<FailStatus>(path.join(p.dir, FILES.status)).catch(() => undefined);
        // editable once it has pieces: the editor plays the source through them until (and while) a cut is encoded
        const editable = p.hasCut || !!(await statOrNull(path.join(p.dir, FILES.edl)));
        const state: ProjectState = analyzing ? 'processing' : fail?.state === 'failed' ? 'failed' : editable ? 'ready' : 'incomplete';
        return {
          ...p,
          state,
          error: state === 'failed' ? fail!.error : state === 'incomplete' ? 'The analysis did not finish (the server stopped while it ran).' : null,
          failedStage: state === 'failed' ? fail!.stage : null,
          job: job ? { id: job.id, kind: job.kind, state: job.state, progress: job.progress } : null,
          /** the words are still being decoded (the project is already editable) */
          transcribing: words ? { id: words.id, kind: words.kind, state: words.state, progress: words.progress } : null,
          sourceDeletable: !!p.source && isUploadedFile(this.cfg, p.source),
        };
      }),
    );
  }

  private async writeFail(ref: ProjectRef, stage: FailStage, raw: string): Promise<string> {
    const error = humanError(raw, stage);
    const st: FailStatus = { state: 'failed', stage, error, detail: raw.slice(0, 4000), at: new Date().toISOString() };
    await writeJsonAtomic(path.join(ref.dir, FILES.status), st).catch(() => undefined);
    return error;
  }

  private async clearFail(ref: ProjectRef): Promise<void> {
    await fs.rm(path.join(ref.dir, FILES.status), { force: true }).catch(() => undefined);
  }

  /** Run the analysis and the first cut again (a failed or unfinished project). */
  async retryProject(id: string): Promise<{ id: string; job: JobInfo }> {
    const ref = await this.projects.resolve(id);
    if (!ref.source || !(await statOrNull(ref.source))?.isFile()) {
      throw new HttpError(409, 'The original video of this project was moved or deleted, so it cannot be analysed again. Delete the project and upload the video again.');
    }
    const fail = await readJson<FailStatus>(path.join(ref.dir, FILES.status)).catch(() => undefined);
    for (const j of this.jobs.list({ project: ref.id, active: true })) if (j.kind === 'analyze' || j.kind === 'scan' || j.kind === 'transcribe' || j.kind === 'cut') this.jobs.cancel(j.id);
    // an edl the server would refuse (the cause of old "invalid edl" failures) is rebuilt from the analysis
    const edl = await this.projects.readEdl(ref);
    if (edl && !checkEdl(edl).edl) await fs.rm(path.join(ref.dir, FILES.edl), { force: true });
    await this.clearFail(ref);
    const force = fail?.stage === 'analyze';
    const job = this.jobs.submit({ kind: 'analyze', project: ref.id, run: (ctx) => this.createJob(ref, ctx, { force }) });
    return { id: ref.id, job };
  }

  /** What deleting a project would remove (for the confirm dialog). */
  async deletePreview(id: string) {
    const ref = await this.projects.resolve(id);
    const jobs = this.jobs.list({ project: ref.id, active: true });
    return { id: ref.id, ...(await this.trash.plan(ref)), activeJobs: jobs.map((j) => j.kind) };
  }

  /**
   * Delete a project: its jobs are cancelled, then its folder (and, when asked, its uploaded source and its renders)
   * moves to the trash, restorable for 14 days. The user's own files outside the uploads folder are never touched.
   */
  async deleteProject(id: string, opts: DeleteOptions = {}) {
    const ref = await this.projects.resolve(id);
    const active = this.jobs.list({ project: ref.id, active: true });
    for (const j of active) this.jobs.cancel(j.id);
    await Promise.all(active.map((j) => Promise.race([this.jobs.wait(j.id), new Promise((r) => setTimeout(r, 20_000))])));
    const release = () => {
      closeStreamsUnder(ref.dir);
      if (ref.source) closeStreamsUnder(ref.source);
    };
    for (const h of this.removalHooks) await Promise.resolve(h(ref.dir)).catch(() => undefined);
    const manifest = await this.projects.withLock(ref, async () => {
      release();
      return this.trash.put(ref, opts, release);
    });
    await this.projects.forget(ref);
    this.bus.emit({ type: 'trash', action: 'deleted', id: ref.id, trashId: manifest.trashId, name: manifest.name });
    return {
      deleted: ref.id,
      trashId: manifest.trashId,
      name: manifest.name,
      items: manifest.items.map((i) => ({ kind: i.kind, name: path.basename(i.from) })),
      cancelledJobs: active.length,
    };
  }

  /** The trash of the caller's tenant; each item by its kind and file name (never where it was on the server). */
  async listTrash() {
    return (await this.trash.list()).map((m) => ({ ...m, items: m.items.map((i) => ({ kind: i.kind, name: path.basename(i.from), size: i.size })) }));
  }

  /** Restore a deleted project (by trash id, or by project id: its newest trash entry). */
  async restoreProject(idOrTrash: string) {
    const trashId = idOrTrash.startsWith('t-') ? idOrTrash : await this.trash.latestFor(idOrTrash);
    if (!trashId) throw new HttpError(404, `nothing of ${idOrTrash} is in the trash`);
    const { dir, manifest } = await this.trash.restore(trashId);
    const ref = await this.projects.restored(dir);
    await this.projects.notifyMedia(ref, 'created');
    this.bus.emit({ type: 'trash', action: 'restored', id: ref.id, trashId, name: manifest.name });
    return { id: ref.id, name: manifest.name, restored: manifest.items.map((i) => ({ kind: i.kind, name: path.basename(i.from) })) };
  }

  async purgeTrash(trashId: string) {
    const m = await this.trash.get(trashId);
    await this.trash.purge(trashId);
    this.bus.emit({ type: 'trash', action: 'purged', id: m.projectId, trashId, name: m.name });
    return { purged: trashId };
  }

  async getProject(id: string) {
    const ref = await this.projects.resolve(id);
    const d = await this.projects.detail(ref);
    this.resumeBackground(ref, d.analysis);
    // a cut that is not the edl (made before a reorder was kept, or by an older engine): cut it again now, so the
    // export never differs from what the editor plays
    void this.refreshStaleCut(ref).catch(() => undefined);
    return d;
  }

  /** edl revision a stale-cut re-cut was already started for, per project (never loops on a cut that cannot match) */
  private staleCutTried = new Map<string, string>();

  /** Re-cut when cut.timeline.json is not the edl and no cut is on its way; true when a re-cut was started. */
  async refreshStaleCut(ref: ProjectRef): Promise<boolean> {
    if (!ref.source || !(await statOrNull(path.join(ref.dir, FILES.cut)))) return false;
    if (this.jobs.list({ project: ref.id, active: true }).some((j) => j.kind === 'cut' || j.kind === 'analyze')) return false;
    const [edl, tl] = await Promise.all([this.projects.readEdl(ref), this.projects.readTimeline(ref)]);
    if (!edl || !tl || timelineIsEdl(tl, edl)) return false;
    // once per edl content: a piece past the end of the source is clamped by the cut and never matches exactly
    const rev = (await fileRev(path.join(ref.dir, FILES.edl))) ?? '';
    if (this.staleCutTried.get(ref.id) === rev) return false;
    this.staleCutTried.set(ref.id, rev);
    this.recut(ref);
    return true;
  }

  /**
   * Open a video or a project folder. A video without a project gets one in a job of about a second: the file is
   * probed, the whole video becomes the first piece and the plan is empty - the editor opens and plays the source.
   * Reading it (playable copy, silences, shots, motion -> cut lines) and the first cut follow in background jobs; the
   * words only when asked for (transcribe).
   */
  async openProject(source: string): Promise<{ id: string; created: boolean; job: JobInfo | null; project: Awaited<ReturnType<ProjectStore['summary']>> }> {
    const { ref, exists } = await this.projects.locate(source);
    const has = async (f: string) => !!(await statOrNull(path.join(ref.dir, f)));
    const ready = exists && (await has(FILES.analysis)) && ((await has(FILES.cut)) || (await has(FILES.edl)));
    if (ready) {
      this.resumeBackground(ref, await this.projects.readAnalysis(ref));
      return { id: ref.id, created: false, job: null, project: await this.projects.summary(ref) };
    }
    if (!ref.source) throw new HttpError(400, 'project has no source video next to it; open the video file instead');
    // the folder exists right away, so the new project is listed (as not cut yet) while it is analysed
    await fs.mkdir(ref.dir, { recursive: true });
    const job = this.jobs.submit({ kind: 'analyze', project: ref.id, run: (ctx) => this.createJob(ref, ctx) });
    return { id: ref.id, created: true, job, project: await this.projects.summary(ref) };
  }

  /**
   * The import. A failure is kept in status.json with a human reason (the project card shows it, with Retry and
   * Delete) and becomes the job's error; the engine's own text goes to the job log.
   */
  private async createJob(ref: ProjectRef, ctx: JobContext, opts: { force?: boolean } = {}) {
    await this.clearFail(ref);
    let stage: FailStage = 'analyze';
    try {
      return await this.createSteps(ref, ctx, opts, (s) => (stage = s));
    } catch (err) {
      if (err instanceof EngineCanceled || ctx.signal.aborted) throw err;
      const details = (err as HttpError).details;
      const raw = [(err as Error).message, ...(details ? [JSON.stringify(details)] : [])].join(' ');
      ctx.log(`failed while ${stage}: ${raw}`);
      if (!(await statOrNull(ref.dir))?.isDirectory()) throw err;
      throw new Error(await this.writeFail(ref, stage, raw));
    }
  }

  private async createSteps(ref: ProjectRef, ctx: JobContext, opts: { force?: boolean }, at: (s: FailStage) => void) {
    if (!ref.source || !(await statOrNull(ref.source))?.isFile()) throw new Error('the source video is missing');
    ctx.progress({ stage: 'analyze', msg: 'opening the video', fraction: 0 });
    // nothing heavy before the editor opens: the probe only (an analysis made before stays as it is)
    const a = await this.engine.run('analyze', [ref.source, '--probe-only', ...(opts.force ? ['--force'] : [])], { onEvent: phase(ctx, 0, 1), signal: ctx.signal });
    if (!a.ok) throw new Error(a.error ?? 'analyze failed');
    at('cut');
    const analysis = await this.projects.readAnalysis(ref);
    if (!(await statOrNull(path.join(ref.dir, FILES.edl)))) {
      const fps = Math.min(30, Number((analysis?.probe as { fps?: number } | undefined)?.fps ?? 30)) || 30;
      // the original sound: voice processing only when the user asks for it (set_voice_audio switches the cut to 'voice')
      const edl = await this.projects.writeEdl(ref, { segments: cutLines(analysis), fps: Math.round(fps * 1000) / 1000, audio: 'none' }, undefined, { version: null });
      await writeJsonAtomic(path.join(ref.dir, FILES.firstEdl), edl);
    }
    if (!(await statOrNull(path.join(ref.dir, FILES.plan)))) await this.projects.savePlan(ref, emptyPlan(), { summary: 'new project', version: null });
    await this.projects.notifyMedia(ref, 'created');
    const scan = scanPending(analysis) ? this.startScan(ref, opts.force) : null;
    const cut = !scan && !(await statOrNull(path.join(ref.dir, FILES.cut))) ? this.startFirstCut(ref) : null;
    return { id: ref.id, analysis: slashPath(path.join(ref.dir, FILES.analysis)), url: `/media/${ref.id}/${FILES.cut}`, scan: scan?.id ?? null, cut: cut?.id ?? null };
  }

  /** Background work a project still needs after a server restart: reading the video, the first cut, words that were
   *  being decoded - once per server run, so something that fails or was stopped is not started again on every refresh. */
  private resumeBackground(ref: ProjectRef, analysis: Record<string, unknown> | null) {
    if (!ref.source || !analysis) return;
    const jobs = this.jobs.list({ project: ref.id });
    const ran = (k: string) => jobs.some((j) => j.kind === k);
    if (ran('analyze') && jobs.some((j) => j.kind === 'analyze' && (j.state === 'queued' || j.state === 'running'))) return;
    if (scanPending(analysis)) {
      if (!ran('scan')) this.startScan(ref);
      return;
    }
    if (!ran('cut') && !ran('scan')) void statOrNull(path.join(ref.dir, FILES.cut)).then((st) => st || this.startFirstCut(ref));
    if (analysis.transcript_state === 'running' && !ran('transcribe')) this.startTranscript(ref);
    if (!jobs.some((j) => j.kind === 'cut' && (j.state === 'queued' || j.state === 'running'))) void this.ensurePlayCopy(ref);
  }

  /** Projects cut before the editor's playback copy existed get it once, in the background (the editor switches to
   *  it on the media event); a failure only means the editor keeps playing the master cut. */
  private playCopies = new Set<string>();
  private async ensurePlayCopy(ref: ProjectRef) {
    if (this.playCopies.has(ref.id)) return;
    const cut = path.join(ref.dir, FILES.cut);
    const [c, p] = await Promise.all([statOrNull(cut), statOrNull(path.join(ref.dir, FILES.play))]);
    if (!c?.isFile() || (p?.isFile() && p.mtimeMs >= c.mtimeMs)) return;
    this.playCopies.add(ref.id);
    try {
      const r = await this.engine.run('cut', ['--play-copy', cut]);
      if (r.ok) await this.projects.notifyMedia(ref, 'media');
    } catch {
      /* the master keeps playing */
    } finally {
      this.playCopies.delete(ref.id);
    }
  }

  /** Read the video in the background: the playable copy first when the browser needs one (the editor refreshes as
   *  soon as it exists), then audio, silences, shots and motion. Their cut lines replace the first (whole-video) piece
   *  while nobody touched it, and then the first cut is encoded. Editing never waits for any of it. */
  private startScan(ref: ProjectRef, force = false): JobInfo {
    return this.jobs.submit({
      kind: 'scan',
      project: ref.id,
      run: async (ctx) => {
        ctx.progress({ stage: 'analyze', msg: 'reading the video', fraction: 0 });
        try {
          const r = await this.engine.run('analyze', [ref.source!, '--transcript', 'later', ...(force ? ['--force'] : [])], {
            signal: ctx.signal,
            onEvent: (ev) => (ev.event === 'proxy' ? void this.projects.notifyMedia(ref, 'media') : ctx.engineEvent(ev)),
          });
          if (!r.ok) throw new Error(r.error ?? 'analyze failed');
        } catch (err) {
          if (err instanceof EngineCanceled || ctx.signal.aborted) throw err;
          const raw = (err as Error).message;
          ctx.log(`failed while analyze: ${raw}`);
          if (!(await statOrNull(ref.dir))?.isDirectory()) throw err;
          throw new Error(await this.writeFail(ref, 'analyze', raw));
        }
        await this.projects.notifyMedia(ref, 'media');
        const cut = (await this.followCutLines(ref, 'scan')) ?? (!(await statOrNull(path.join(ref.dir, FILES.cut))) ? this.startFirstCut(ref) : null);
        return { id: ref.id, cut: cut?.id ?? null };
      },
    });
  }

  /** The first cut, in the background (renders, drafts and exact frames read it; the editor plays the source until it
   *  exists). A failure is kept in status.json like an analysis failure (Cut failed, Retry); a newer cut replaces it. */
  private startFirstCut(ref: ProjectRef): JobInfo {
    return this.jobs.submit({
      kind: 'cut',
      project: ref.id,
      run: async (ctx) => {
        try {
          return await this.cutStep(ref, ctx);
        } catch (err) {
          if (err instanceof EngineCanceled || ctx.signal.aborted) throw err;
          const raw = (err as Error).message;
          ctx.log(`failed while cut: ${raw}`);
          if (!(await statOrNull(ref.dir))?.isDirectory()) throw err;
          throw new Error(await this.writeFail(ref, 'cut', raw));
        }
      },
    });
  }

  // ---------- transcript (asked for, in the background) ----------

  /** Transcribe a project's voice (the editor's Transcribe / Generate captions, the API, MCP): a job of its own that
   *  edits and re-cuts never wait for; the words fill in as they are decoded. A transcript already made is kept.
   *  Project-scoped: only the project id - the engine reads the project's own source (never writes it) and writes only
   *  into the project's folder. */
  async transcribeProject(id: string): Promise<{ id: string; job: JobInfo | null; state: string }> {
    const ref = await this.projects.resolve(id);
    if (!ref.source || !(await statOrNull(ref.source))?.isFile()) throw new HttpError(409, 'The original video of this project was moved or deleted, so it cannot be transcribed.');
    const a = await this.projects.readAnalysis(ref);
    if ((a?.probe as { has_audio?: boolean } | undefined)?.has_audio === false) throw new HttpError(409, 'This video has no sound to transcribe.');
    if (a?.transcript_state === 'done' || (a && a.transcript_state === undefined && Array.isArray(a.words) && a.words.length)) {
      return { id: ref.id, job: null, state: 'done' };
    }
    return { id: ref.id, job: this.startTranscript(ref), state: 'running' };
  }

  private startTranscript(ref: ProjectRef): JobInfo {
    return this.jobs.submit({ kind: 'transcribe', project: ref.id, run: (ctx) => this.transcribeJob(ref, ctx) });
  }

  private async transcribeJob(ref: ProjectRef, ctx: JobContext) {
    if (!ref.source || !(await statOrNull(ref.source))?.isFile()) throw new Error('the source video is missing');
    // the words need the silences and shots of the scan: wait for one that is running instead of reading twice
    for (const j of this.jobs.list({ project: ref.id, active: true }).filter((x) => x.kind === 'scan')) {
      ctx.progress({ stage: 'transcribe', msg: 'waiting for the video to be read', fraction: 0 });
      await this.jobs.wait(j.id);
    }
    ctx.progress({ stage: 'transcribe', msg: 'transcribing the voice', fraction: 0 });
    let pushed: Promise<unknown> = Promise.resolve();
    // engine progress is real: seconds of audio decoded out of the total; each "words" event = analysis.json rewritten
    const r = await this.engine.run('analyze', [ref.source, '--transcript', 'only'], {
      signal: ctx.signal,
      onEvent: (ev) => {
        if (ev.event === 'words') pushed = pushed.then(() => this.pushTranscript(ref)).catch((err) => ctx.log(`words: ${(err as Error).message}`));
        else ctx.engineEvent(ev);
      },
    });
    await pushed;
    if (!r.ok) throw new Error(r.error ?? 'transcription failed');
    ctx.progress({ stage: 'transcribe', msg: 'words done', done: undefined, total: undefined, fraction: 1 });
    const words = await this.pushTranscript(ref, true);
    const cut = await this.followCutLines(ref, 'transcribe').catch((err) => (ctx.log(`cut lines: ${(err as Error).message}`), null));
    return { id: ref.id, words, language: r.result.language ?? null, cut: cut?.id ?? null };
  }

  /**
   * The words decoded so far, in edit time, to every editor: a transcript filling in is not an edit (no history
   * entry). Words the user or the AI already corrected (words_out.json) stay; only the new ones after them are added,
   * and at the end that list is saved.
   */
  private async pushTranscript(ref: ProjectRef, final = false): Promise<number> {
    const [a, tl] = await Promise.all([this.projects.readAnalysis(ref), this.projects.editTimeline(ref)]);
    if (!a || !Array.isArray(a.words) || !tl) return 0;
    const fresh = wordsToEdit(a.words as Word[], tl);
    const own = await readJson<Word[]>(path.join(ref.dir, FILES.words)).catch(() => undefined);
    if (!Array.isArray(own)) {
      await this.projects.notifyWords(ref, fresh);
      return fresh.length;
    }
    const end = own.reduce((m, w) => Math.max(m, w.e), -1);
    const merged = [...own, ...fresh.filter((w) => w.s >= end - 1e-3)];
    if (merged.length === own.length) return own.length;
    if (final) await this.projects.writeWords(ref, merged, undefined, { source: 'transcribe', summary: 'transcript completed' });
    else await this.projects.notifyWords(ref, merged);
    return merged.length;
  }

  /**
   * New cut lines from the analysis: the silences once the video was read, the pauses between words once it was
   * transcribed. The edl is replaced only while it is still the first cut nobody touched - and the whole video stays
   * either way: the new pieces are only marked `suggested: "remove"`.
   */
  private async followCutLines(ref: ProjectRef, by: 'scan' | 'transcribe'): Promise<JobInfo | null> {
    const firstFile = path.join(ref.dir, FILES.firstEdl);
    const [first, cur, analysis] = await Promise.all([readJson<Edl>(firstFile).catch(() => undefined), this.projects.readEdl(ref), this.projects.readAnalysis(ref)]);
    if (!first || !cur || !sameSegments(first.segments, cur.segments) || wordsPending(analysis)) return null;
    const segments = cutLines(analysis);
    if (sameSegments(segments, cur.segments)) return null;
    const rev = await fileRev(path.join(ref.dir, FILES.edl));
    const edl = await this.projects.writeEdl(ref, { ...cur, segments }, rev, { source: by, summary: by === 'scan' ? 'cut lines from the silences' : 'cut lines from the words' });
    await writeJsonAtomic(firstFile, edl);
    return this.jobs.submit({ kind: 'cut', project: ref.id, run: (ctx) => this.cutStep(ref, ctx) });
  }

  private async cutStep(ref: ProjectRef, ctx: JobContext, from = 0) {
    if (!ref.source) throw new Error('the source video is missing, cannot re-cut');
    ctx.progress({ stage: 'cut', msg: 'cutting the source', done: undefined, total: undefined, fraction: from });
    const r = await this.engine.run('cut', [ref.source, path.join(ref.dir, FILES.edl), path.join(ref.dir, FILES.cut)], {
      onEvent: phase(ctx, from, 1),
      signal: ctx.signal,
    });
    if (!r.ok) throw new Error(r.error ?? 'cut failed');
    await this.projects.notifyMedia(ref, 'timeline');
    const tl = await this.projects.readTimeline(ref);
    const st = await statOrNull(path.join(ref.dir, FILES.cut));
    const play = await statOrNull(path.join(ref.dir, FILES.play));
    // the editor's playback copy, made in the same pass (the master when an older engine made none)
    const url = play && st && play.mtimeMs >= st.mtimeMs ? `/media/${ref.id}/${FILES.play}?v=${Math.round(play.mtimeMs)}` : `/media/${ref.id}/${FILES.cut}?v=${Math.round(st?.mtimeMs ?? Date.now())}`;
    return { ...r.result, out: slashPath(path.join(ref.dir, FILES.cut)), url, duration: tl?.duration ?? r.result.duration ?? null };
  }

  // ---------- plan ----------

  async getPlan(id: string) {
    return this.projects.readPlan(await this.projects.resolve(id));
  }

  /** Replace the plan. With `baseRev` the save is refused (409) when the plan changed since that revision. */
  async setPlan(id: string, plan: unknown, summary?: string, baseRev?: number | null, source?: string, client?: string) {
    return this.projects.savePlan(await this.projects.resolve(id), plan, { summary, baseRev, source, client });
  }

  async addClip(id: string, input: ClipInput, baseRev?: number | null) {
    const ref = await this.projects.resolve(id);
    const cat = await this.catalog.get();
    const spec = cat.effects.find((e) => e.name === input.fx);
    const warnings: string[] = [];
    if (!spec) warnings.push(`"${input.fx}" is not in the effect catalog; use list_effects to see valid names`);
    const start = roundTime(Number(input.start));
    const end = input.end !== undefined ? roundTime(Number(input.end)) : roundTime(start + (spec?.default_duration ?? 3));
    const res = await this.projects.updatePlan(
      ref,
      (plan) => {
        const clip: Clip = { id: '', fx: input.fx, start, end, track: input.track ?? spec?.track } as Clip;
        if (input.enabled !== undefined) clip.enabled = input.enabled as boolean;
        if (input._label !== undefined) clip._label = input._label;
        for (const [k, v] of Object.entries(input.params ?? {})) if (!CLIP_KEYS.has(k) && v !== null && v !== undefined) clip[k] = v;
        delete (clip as Partial<Clip>).id;
        if (!clip.track) delete clip.track;
        plan.effects.push(clip);
      },
      `+${input.fx} at ${start}`,
      baseRev,
    );
    const clip = res.plan.effects.at(-1)!;
    return { clip, rev: res.rev, warnings: [...warnings, ...res.warnings.map((w) => `${w.path}: ${w.msg}`)] };
  }

  async updateClip(id: string, clipId: string, patch: ClipPatch, baseRev?: number | null) {
    const ref = await this.projects.resolve(id);
    const res = await this.projects.updatePlan(
      ref,
      (plan) => {
        const c = findClip(plan, clipId);
        if (patch.fx !== undefined) c.fx = patch.fx;
        if (patch.start !== undefined) c.start = roundTime(patch.start);
        if (patch.end !== undefined) c.end = roundTime(patch.end);
        if (patch.track !== undefined) c.track = patch.track;
        if (patch.enabled !== undefined) c.enabled = patch.enabled as boolean;
        if (patch._label === null) delete c._label;
        else if (patch._label !== undefined) c._label = patch._label;
        for (const [k, v] of Object.entries(patch.params ?? {})) {
          if (CLIP_KEYS.has(k)) continue;
          if (v === null) delete c[k];
          else c[k] = v;
        }
      },
      `edit ${clipId}`,
      baseRev,
    );
    return { clip: findClip(res.plan, clipId), rev: res.rev };
  }

  /** Move a clip to `start`; without `end` the duration is kept. Its absolute time params (`at`, `times`...) move with it. */
  async moveClip(id: string, clipId: string, start: number, end?: number, baseRev?: number | null) {
    const ref = await this.projects.resolve(id);
    const cat = await this.catalog.get().catch(() => null);
    const res = await this.projects.updatePlan(
      ref,
      (plan) => {
        const c = findClip(plan, clipId);
        const spec = cat?.effects.find((e) => e.name === c.fx);
        plan.effects[plan.effects.indexOf(c)] = moveClipTo(c, start, end, spec);
      },
      `move ${clipId} to ${start}`,
      baseRev,
    );
    return { clip: findClip(res.plan, clipId), rev: res.rev };
  }

  async removeClip(id: string, clipId: string, baseRev?: number | null) {
    const ref = await this.projects.resolve(id);
    let removed = null as Clip | null;
    const res = await this.projects.updatePlan(
      ref,
      (plan) => {
        removed = findClip(plan, clipId);
        plan.effects = plan.effects.filter((c) => c.id !== clipId);
      },
      `-${clipId}`,
      baseRev,
    );
    return { removed: removed as Clip | null, rev: res.rev, clips: res.plan.effects.length };
  }

  /** Top-level plan settings: grade, sfx, loudness, ceiling, music, audio. null removes a setting. */
  async setSettings(id: string, settings: Settings, baseRev?: number | null) {
    const ref = await this.projects.resolve(id);
    const res = await this.projects.updatePlan(
      ref,
      (plan) => {
        for (const [k, v] of Object.entries(settings)) {
          if (k === 'effects' || v === undefined) continue;
          if (v === null) delete plan[k];
          else plan[k] = v;
        }
      },
      undefined,
      baseRev,
    );
    const { effects, ...rest } = res.plan;
    return { settings: rest, clips: effects.length, rev: res.rev, warnings: res.warnings };
  }

  // ---------- catalog ----------

  async listEffects(category?: string) {
    const cat = await this.catalog.get();
    const effects = category ? cat.effects.filter((e) => e.category === category || e.track === category) : cat.effects;
    return { source: cat.source, categories: [...new Set(cat.effects.map((e) => e.category))].sort(), effects };
  }

  async listTemplates() {
    return (await this.catalog.get()).templates;
  }

  async applyTemplate(id: string, name: string, at: number, baseRev?: number | null) {
    const ref = await this.projects.resolve(id);
    const tpl = (await this.catalog.get()).templates.find((t) => t.name === name);
    if (!tpl) throw new HttpError(404, `template "${name}" not found; use list_templates`);
    const before = new Set((await this.projects.readPlan(ref)).effects.map((c) => c.id));
    const res = await this.projects.updatePlan(
      ref,
      (plan) => {
        for (const t of tpl.clips) {
          const { fx, start, end, params, ...rest } = t;
          plan.effects.push({ ...rest, ...(params ?? {}), fx, start: roundTime(at + Number(start)), end: roundTime(at + Number(end)) } as Clip);
        }
      },
      `template ${name} at ${at}`,
      baseRev,
    );
    return { added: res.plan.effects.filter((c) => !before.has(c.id)), rev: res.rev };
  }

  // ---------- transcript, words, edl ----------

  async getTranscript(id: string) {
    const ref = await this.projects.resolve(id);
    const { words, source } = await this.projects.readWords(ref);
    return { source, words, sentences: sentences(words), duration: (await this.projects.readTimeline(ref))?.duration ?? null };
  }

  async setWords(id: string, words: unknown, baseRev?: string | null, meta: EditMeta = {}) {
    const ref = await this.projects.resolve(id);
    const w = await this.projects.writeWords(ref, words, baseRev, meta);
    return { words: w.length, file: slashPath(path.join(ref.dir, FILES.words)), rev: (await this.projects.revs(ref)).words };
  }

  /** Write edl.json and re-cut (job). */
  async setEdl(id: string, edl: unknown, baseRev?: string | null, meta: EditMeta = {}) {
    const ref = await this.projects.resolve(id);
    const saved = await this.projects.writeEdl(ref, edl, baseRev, meta);
    const job = this.jobs.submit({ kind: 'cut', project: ref.id, run: (ctx) => this.cutStep(ref, ctx) });
    return { edl: saved, job };
  }

  /** Re-cut the video from edl.json (a job; the source video is only read). */
  recut(ref: ProjectRef): JobInfo {
    return this.jobs.submit({ kind: 'cut', project: ref.id, run: (ctx) => this.cutStep(ref, ctx) });
  }

  /**
   * Music library ranked for a voice-over: `python -m studio music rank <folder>` (one JSON object per line) for
   * every folder of library/music, cached in memory and on disk until the library changes.
   */
  async listMusic(): Promise<MusicTrack[]> {
    const root = path.join(this.cfg.repoRoot, 'library', 'music');
    const folders = new Map<string, { full: string; key: string }[]>();
    const walk = async (dir: string, depth: number) => {
      let entries: import('node:fs').Dirent[];
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory() && depth < 4) await walk(full, depth + 1);
        else if (e.isFile() && AUDIO_EXT.has(path.extname(e.name).toLowerCase())) {
          const st = await statOrNull(full);
          const list = folders.get(dir) ?? [];
          list.push({ full, key: `${full}:${st?.size}:${Math.round(st?.mtimeMs ?? 0)}` });
          folders.set(dir, list);
        }
      }
    };
    await walk(root, 0);
    const key = [...folders.values()].flat().map((f) => f.key).sort().join('|');
    if (this.music?.key === key) return this.music.tracks;
    const cacheFile = path.join(this.cfg.stateDir, 'music.json');
    const cached = await readJson<{ key: string; tracks: MusicTrack[] }>(cacheFile).catch(() => undefined);
    if (cached?.key === key) return (this.music = cached).tracks;
    this.musicRun ??= (async () => {
      const tracks: MusicTrack[] = [];
      let ranked = true;
      for (const [dir, files] of folders) {
        const rows = new Map<string, Record<string, unknown>>();
        try {
          const r = await this.engine.run('music', ['rank', dir], {
            json: false,
            onEvent: (e) => {
              if (e.event !== 'log' || e.stream === 'stderr') return;
              try {
                const row = JSON.parse(String(e.msg)) as Record<string, unknown>;
                if (typeof row.file === 'string') rows.set(path.basename(row.file).toLowerCase(), row);
              } catch {
                /* not a result row */
              }
            },
          });
          if (!r.ok) ranked = false;
        } catch {
          ranked = false;
        }
        for (const f of files) {
          const row = rows.get(path.basename(f.full).toLowerCase());
          const { file: _f, tempo, score, ...rest } = row ?? {};
          tracks.push({
            ...rest,
            file: slashPath(f.full),
            name: path.basename(f.full, path.extname(f.full)),
            folder: path.relative(root, dir).replace(/\\/g, '/'),
            bpm: typeof tempo === 'number' ? Math.round(tempo) : null,
            score: typeof score === 'number' ? score : null,
          });
        }
      }
      tracks.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.file.localeCompare(b.file));
      const entry = { key, tracks };
      if (ranked) {
        this.music = entry;
        await writeJsonAtomic(cacheFile, entry).catch(() => undefined);
      }
      return tracks;
    })().finally(() => {
      this.musicRun = null;
    });
    return this.musicRun;
  }

  /** Audio peaks of the cut for the timeline: {rate, peaks}. */
  async waveform(id: string) {
    return this.waveforms.get(await this.projects.resolve(id));
  }

  // ---------- versions ----------

  async listVersions(id: string) {
    return this.projects.versionsView(await this.projects.resolve(id));
  }

  async createVersion(id: string, opts: { name?: string; from?: string } = {}) {
    return this.projects.createVersion(await this.projects.resolve(id), opts);
  }

  async renameVersion(id: string, vid: string, name: string) {
    return this.projects.renameVersion(await this.projects.resolve(id), vid, name);
  }

  async activateVersion(id: string, vid: string) {
    return this.projects.activateVersion(await this.projects.resolve(id), vid);
  }

  async deleteVersion(id: string, vid: string) {
    return this.projects.deleteVersion(await this.projects.resolve(id), vid);
  }

  /** Thumbnail of a version: versions/<id>.jpg from its last render, else a frame of the cut (cached outside the project). */
  async thumbFile(ref: ProjectRef, vid: string): Promise<string> {
    const v = await this.projects.versions(ref);
    if (!v.items.some((i) => i.id === vid)) throw new HttpError(404, `version ${vid} not found`);
    const own = path.join(ref.dir, versionThumbRel(vid));
    if (await statOrNull(own)) return own;
    return this.cutThumbs.get(ref.id, path.join(ref.dir, FILES.cut));
  }

  /** Hover strip of a version (frames side by side): from its final render when there is one, else from the cut. */
  async sheetFile(ref: ProjectRef, vid: string): Promise<string> {
    const v = await this.projects.versions(ref);
    const item = v.items.find((i) => i.id === vid);
    if (!item) throw new HttpError(404, `version ${vid} not found`);
    const video = (await this.projects.versionFinalFile(ref, item)) ?? path.join(ref.dir, FILES.cut);
    return this.cutThumbs.sheet(ref.id, vid, video);
  }

  /** versions/<id>.jpg from a fresh render (best effort: a failed thumbnail never fails the render). */
  private async versionThumb(ref: ProjectRef, version: string, video: string): Promise<void> {
    try {
      await makeThumb(video, path.join(ref.dir, versionThumbRel(version)));
      await this.projects.setVersionOutputs(ref, version, { thumb: versionThumbRel(version) });
    } catch {
      /* keep going without a thumbnail */
    }
  }

  // ---------- history ----------

  /** Revisions and undo / redo state of one version (the request's, else the default one). */
  async history(id: string) {
    const ref = await this.projects.resolve(id);
    const t = await this.projects.target(ref);
    const lane = { version: t.id, def: t.def };
    const h = this.projects.history(ref);
    return { version: t.id, revisions: (await h.list(lane)).map(({ hash: _h, before: _b, ...r }) => r), ...(await h.state(lane)) };
  }

  async historyRev(id: string, rev: number) {
    const ref = await this.projects.resolve(id);
    const plan = await this.projects.history(ref).get(rev);
    if (!plan) throw new HttpError(404, `revision ${rev} not found`);
    return plan;
  }

  async revert(id: string, rev: number) {
    const ref = await this.projects.resolve(id);
    return this.recutIfNeeded(ref, await this.projects.revert(ref, rev));
  }

  async undo(id: string) {
    const ref = await this.projects.resolve(id);
    return this.recutIfNeeded(ref, await this.projects.undo(ref));
  }

  async redo(id: string) {
    const ref = await this.projects.resolve(id);
    return this.recutIfNeeded(ref, await this.projects.redo(ref));
  }

  /** an undo / redo / revert that brought an older edl.json back needs a new cut */
  private recutIfNeeded<T extends object>(ref: ProjectRef, r: T & { edlChanged?: boolean }) {
    if (!r.edlChanged) return r;
    const job = this.jobs.submit({ kind: 'cut', project: ref.id, run: (ctx) => this.cutStep(ref, ctx) });
    return { ...r, job };
  }

  // ---------- renders ----------

  async requireCut(ref: ProjectRef): Promise<string> {
    const cut = path.join(ref.dir, FILES.cut);
    // a cut on its way is enough (the job that reads it waits for the one that writes it); a project that has
    // pieces but no cut yet gets it now - it is only made when something needs it or the video was read; a stale
    // cut (not the edl) is cut again first, so renders and exports always show the edit the editor plays
    if (await statOrNull(cut)) {
      await this.refreshStaleCut(ref);
      return cut;
    }
    const active = this.jobs.list({ project: ref.id, active: true });
    if (active.some((j) => j.kind === 'cut' || j.kind === 'analyze')) return cut;
    if (!ref.source || !(await this.projects.readEdl(ref))) throw new HttpError(409, 'this project has no cut yet (open the video or set the edl first)');
    this.startFirstCut(ref);
    return cut;
  }

  /** Write the engine's view of a version's plan (disabled clips dropped, render order) next to the renders. */
  async writeRenderPlan(ref: ProjectRef, tag: string, version: string): Promise<string> {
    const plan = renderPlan(await this.projects.readPlan(ref, version));
    // captions without a words file read the project's words, as the live preview does; so do captions that name the
    // project's words_out.json before it exists (edit_clips adds that path; nobody corrected a word yet, so the
    // transcript was never written there and the engine would draw no captions at all)
    const own = slashPath(path.join(ref.dir, FILES.words));
    const ownMissing = !(await statOrNull(own));
    const needs = (c: { fx: string; words?: unknown }) => c.fx === 'captions' && (!c.words || (ownMissing && slashPath(String(c.words)) === own));
    if (plan.effects.some(needs)) {
      const words = await this.projectWordsFile(ref);
      if (words) plan.effects = plan.effects.map((c) => (needs(c) ? { ...c, words } : c));
    }
    // a tenant's project: the engine never gets a plan that names media outside the project (defence in depth
    // behind the write-time check of services/projects.ts; also plans written by hand into the folder)
    if (projectOwner(ref.id) !== DEFAULT_OWNER) {
      const problems = buildMediaScope(this.cfg, ref, this.catalog.peek(), null).plan(plan);
      if (problems.length) throw new HttpError(400, `the plan names media outside this project, nothing was rendered: ${problems.map((p) => `${p.clipId ?? 'settings'} ${p.path}`).join(', ')}`, { errors: problems });
    }
    const file = path.join(ref.dir, 'renders', `.plan.${tag}.json`);
    await writeJsonAtomic(file, plan);
    return file;
  }

  /** words_out.json, or the analysis words in edit time written once per content (renders/.words.<hash>.json) */
  private async projectWordsFile(ref: ProjectRef): Promise<string | null> {
    const own = path.join(ref.dir, FILES.words);
    if (await statOrNull(own)) return slashPath(own);
    const { words } = await this.projects.readWords(ref);
    if (!words.length) return null;
    const text = JSON.stringify(words);
    const file = path.join(ref.dir, 'renders', `.words.${crypto.createHash('sha1').update(text).digest('hex').slice(0, 12)}.json`);
    if (!(await statOrNull(file))) await writeJsonAtomic(file, words);
    return slashPath(file);
  }

  private async draftWidth(ref: ProjectRef): Promise<number> {
    const a = await this.projects.readAnalysis(ref);
    const p = a?.probe as { w?: number; h?: number } | undefined;
    return p?.w && p?.h && p.w > p.h ? 960 : 540;
  }

  /** Draft preview render of a version (coalesced: a new request for that version cancels its running one). */
  async preview(id: string): Promise<JobInfo> {
    const ref = await this.projects.resolve(id);
    const version = (await this.projects.target(ref)).id;
    const cut = await this.requireCut(ref);
    return this.jobs.submit({
      kind: 'preview',
      project: ref.id,
      key: `v:${version}`,
      version,
      run: async (ctx) => {
        const tag = ctx.job.id;
        const planFile = await this.writeRenderPlan(ref, tag, version);
        const tmp = path.join(ref.dir, 'renders', `preview.${tag}.mp4`);
        const rel = previewRel(version);
        const out = path.join(ref.dir, rel);
        try {
          const r = await this.engine.run('render', [cut, planFile, tmp], {
            optional: ['--draft'],
            fallback: { '--draft': ['--width', String(await this.draftWidth(ref))] },
            onEvent: ctx.engineEvent,
            signal: ctx.signal,
          });
          if (!r.ok) throw new Error(r.error ?? 'preview render failed');
          await replaceFile(tmp, out);
          await this.projects.notifyMedia(ref, 'media', version);
          await this.versionThumb(ref, version, out);
          const st = await statOrNull(out);
          return { ...r.result, out: slashPath(out), version, url: `/media/${ref.id}/${rel}?v=${Math.round(st?.mtimeMs ?? Date.now())}` };
        } finally {
          await fs.rm(planFile, { force: true });
          await fs.rm(tmp, { force: true });
        }
      },
    });
  }

  /**
   * Final render of a version (the request's, else the default one) to `<source folder>/<name>_<VERSION>_FINAL.mp4`.
   * The version is fixed when the job is queued: whatever anyone opens meanwhile, it renders that version's plan.
   */
  async render(id: string): Promise<JobInfo> {
    const ref = await this.projects.resolve(id);
    const version = (await this.projects.target(ref)).id;
    await this.requireCut(ref);
    await this.quotas.checkExport(projectOwner(ref.id), await this.outputSeconds(ref));
    // a render still queued for the same version is joined (it reads that version's latest plan when it starts)
    return this.jobs.submit({ kind: 'render', project: ref.id, key: `v:${version}`, version, run: (ctx) => this.renderFinal(ref, ctx, version) });
  }

  private async renderFinal(ref: ProjectRef, ctx: JobContext, version: string) {
    const cut = await this.requireCut(ref);
    const out = finalPathFor(ref, version);
    const tmp = out.replace(/\.mp4$/i, '.rendering.mp4');
    // never over an original video (a source named like a final, a link to one)
    assertSafeOutput(this, ref, out);
    assertSafeOutput(this, ref, tmp);
    const planFile = await this.writeRenderPlan(ref, ctx.job.id, version);
    try {
      ctx.progress({ stage: 'render', msg: `rendering the final video of version ${version}` });
      const r = await this.engine.run('render', [cut, planFile, tmp], { onEvent: ctx.engineEvent, signal: ctx.signal });
      if (!r.ok) throw new Error(r.error ?? 'render failed');
      await replaceFile(tmp, out);
      await this.quotas.addExport(projectOwner(ref.id), await this.outputSeconds(ref));
      await this.projects.setVersionOutputs(ref, version, { final: out });
      await this.versionThumb(ref, version, out);
      await this.projects.notifyMedia(ref, 'media', version);
      return { ...r.result, out: slashPath(out), file: out, version, url: `/media/${ref.id}/@final/${version}?v=${Date.now()}` };
    } finally {
      await fs.rm(planFile, { force: true });
      await fs.rm(tmp, { force: true });
    }
  }

  /** Queue a still job (its result has the url). */
  async stillJob(id: string, t: number, width?: number, player = false): Promise<{ job: JobInfo; ref: ProjectRef; name: string; t: number }> {
    const ref = await this.projects.resolve(id);
    const version = (await this.projects.target(ref)).id;
    const cut = await this.requireCut(ref);
    const tl = await this.projects.readTimeline(ref);
    const tt = Math.max(0, tl ? Math.min(t, Math.max(0, tl.duration - 1 / (tl.fps || 30))) : t);
    const w = width && width > 0 ? Math.round(width / 2) * 2 : undefined;
    // one file per version: two versions asking for the same frame never share (or overwrite) a still
    const name = `renders/still_${version}_${tt.toFixed(2)}${w ? `_w${w}` : ''}.png`;
    const job = this.jobs.submit({
      kind: 'still',
      project: ref.id,
      key: name,
      version,
      // the player asks for the frame it is parked on: a newer request (another frame, or the same one after an
      // edit) replaces the older one instead of queueing behind it with a stale plan
      ...(player ? { supersede: 'player' } : {}),
      run: async (ctx) => {
        const planFile = await this.writeRenderPlan(ref, ctx.job.id, version);
        const out = path.join(ref.dir, name);
        try {
          const r = await this.engine.run('render', [cut, planFile, out, '--still', tt.toFixed(3), ...(w ? ['--width', String(w)] : [])], { onEvent: ctx.engineEvent, signal: ctx.signal });
          if (!r.ok) throw new Error(r.error ?? 'still failed');
          const st = await statOrNull(out);
          return { ...r.result, out: slashPath(out), file: slashPath(out), t: tt, version, url: `/media/${ref.id}/${name}?v=${Math.round(st?.mtimeMs ?? Date.now())}` };
        } finally {
          await fs.rm(planFile, { force: true });
        }
      },
    });
    return { job, ref, name, t: tt };
  }

  /** One still frame at edit time `t` (waits for it; a few seconds with cached tracking). */
  async still(id: string, t: number, width?: number, player = false): Promise<{ url: string; file: string; t: number }> {
    const { job, ref, name, t: tt } = await this.stillJob(id, t, width, player);
    const done = await this.jobs.wait(job.id);
    if (done.state !== 'done') throw new HttpError(done.state === 'cancelled' ? 409 : 500, `still ${done.state}: ${done.error ?? ''}`);
    const file = path.join(ref.dir, name);
    const st = await statOrNull(file);
    if (!st) throw new HttpError(500, 'the engine did not write the still');
    return { url: `/media/${ref.id}/${name}?v=${Math.round(st.mtimeMs)}`, file: slashPath(file), t: tt };
  }

  /** Export a version (the request's, else the default one) with a preset and/or options to `<source folder>/exports/`. */
  async exportVideo(id: string, req: { preset?: string; options?: ExportOptions }): Promise<JobInfo> {
    const ref = await this.projects.resolve(id);
    const version = (await this.projects.target(ref)).id;
    await this.requireCut(ref);
    const presets = await this.exportPresets();
    const preset = req.preset ? presets.find((p) => p.name === req.preset) : undefined;
    if (req.preset && !preset) throw new HttpError(400, `unknown preset "${req.preset}" (one of ${presets.map((p) => p.name).join(', ')})`);
    const tag = preset?.name ?? 'custom';
    const ext = extFor(preset, req.options);
    const owner = projectOwner(ref.id);
    await this.quotas.checkExport(owner, await this.outputSeconds(ref));
    const counted = async <T>(r: T): Promise<T> => {
      await this.quotas.addExport(owner, await this.outputSeconds(ref));
      return r;
    };
    return this.jobs.submit({
      kind: 'export',
      project: ref.id,
      version,
      run: async (ctx) => {
        const dir = exportsDir(ref);
        await fs.mkdir(dir, { recursive: true });
        const out = path.join(dir, `${ref.stem.replace(/\.proxy$/i, '')}_${version.toUpperCase()}_${tag}.${/^[a-z0-9]{1,5}$/i.test(ext) ? ext : 'mp4'}`);
        assertSafeOutput(this, ref, out);
        assertSafeOutput(this, ref, out.replace(/(\.\w+)$/, '.part$1'));
        const cut = await this.requireCut(ref);
        const planFile = await this.writeRenderPlan(ref, ctx.job.id, version);
        try {
          try {
            const r = await this.engine.run('export', [cut, planFile, out, ...engineExportArgs(req.preset, req.options)], { onEvent: ctx.engineEvent, signal: ctx.signal });
            if (!r.ok) throw new Error(r.error ?? 'export failed');
            await this.projects.notifyMedia(ref, 'media', version);
            return counted({ ...r.result, out: slashPath(out), url: exportUrl(ref, out), preset: tag, version, engine: true });
          } catch (err) {
            if (!(err instanceof EngineCommandMissing)) throw err;
          }
          let resolved: ReturnType<typeof resolveExport>;
          try {
            resolved = resolveExport({ preset: req.preset && EXPORT_PRESETS.some((p) => p.name === req.preset) ? req.preset : undefined, options: req.options });
          } catch (err) {
            throw new HttpError(400, (err as Error).message);
          }
          return await counted(await this.exportFallback(ref, ctx, resolved.options, out, tag, version));
        } finally {
          await fs.rm(planFile, { force: true });
        }
      },
    });
  }

  /** Until the engine has `export`: final render (if stale) + ffmpeg transcode/reframe. */
  private async exportFallback(ref: ProjectRef, ctx: JobContext, o: ExportOptions, out: string, preset: string, version: string) {
    let final = await this.projects.finalFile(ref, version).catch(() => null);
    const fst = final ? await statOrNull(final) : null;
    let newest = 0;
    const planOf = (await this.projects.target(ref, version)).def === version ? FILES.plan : versionPlanRel(version);
    for (const f of [planOf, FILES.cut, FILES.words]) newest = Math.max(newest, (await statOrNull(path.join(ref.dir, f)))?.mtimeMs ?? 0);
    if (!final || !fst || fst.mtimeMs < newest) final = (await this.renderFinal(ref, ctx, version)).file;
    const src = await probeSize(final);
    const plan = await this.projects.readPlan(ref, version);
    const loud = plan.loudness ?? 'loud';
    const masterLufs = typeof loud === 'number' ? loud : (LUFS[loud] ?? -10);
    const tmp = out.replace(/(\.\w+)$/, '.part$1');
    ctx.progress({ stage: 'export', msg: `encoding ${path.basename(out)}`, done: undefined, total: undefined, fraction: 0 });
    try {
      await runFfmpeg(ffmpegExportArgs(final, tmp, o, src, masterLufs), {
        duration: src.duration,
        signal: ctx.signal,
        onProgress: (f) => ctx.progress({ stage: 'export', fraction: f }),
      });
      await replaceFile(tmp, out);
    } finally {
      await fs.rm(tmp, { force: true });
    }
    await this.projects.notifyMedia(ref, 'media', version);
    return { out: slashPath(out), url: exportUrl(ref, out), preset, version, engine: false };
  }

  /** Export presets from the engine (`export --presets --json`), or the built-in table for older engines. */
  async exportPresets(): Promise<ExportPreset[]> {
    if (this.presets) return this.presets;
    try {
      const r = await this.engine.run('export', ['--presets']);
      const list = r.ok && Array.isArray(r.result.presets) ? (r.result.presets as Record<string, unknown>[]) : null;
      if (list?.length) return (this.presets = list.filter((p) => typeof p.name === 'string').map(fromEnginePreset));
    } catch {
      /* no export command: built-in presets */
    }
    return (this.presets = EXPORT_PRESETS);
  }

  /** Seconds of video an export / final render of the project makes (its cut), for the export-minutes quota. */
  private async outputSeconds(ref: ProjectRef): Promise<number> {
    const tl = await this.projects.readTimeline(ref).catch(() => null);
    return Math.max(0, Number(tl?.duration) || 0);
  }

  // ---------- jobs ----------

  job(id: string): JobInfo {
    const j = this.jobs.get(id);
    if (!j) throw new HttpError(404, `job ${id} not found`);
    return j;
  }

  cancelJob(id: string) {
    this.job(id);
    return { cancelled: this.jobs.cancel(id), job: this.jobs.get(id) };
  }

  async close() {
    this.soundtracks.close();
    this.uploads.stop();
    this.trash.stop();
    await this.fxThumbs.stop();
    this.jobs.cancelAll();
    // what the idea vault still has queued
    await this.scenes.vault.flush();
  }
}

function exportUrl(ref: ProjectRef, out: string) {
  return `/media/${ref.id}/@exports/${encodeURIComponent(path.basename(out))}`;
}

export function findClip(plan: Plan, clipId: string): Clip {
  const c = plan.effects.find((x) => x.id === clipId);
  if (!c) throw new HttpError(404, `clip ${clipId} not found (get_plan lists clip ids)`);
  return c;
}

/** Group words into sentences with edit-time ranges (for reading the transcript at a glance). */
export function sentences(words: Word[]): { s: number; e: number; text: string }[] {
  const out: { s: number; e: number; text: string }[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (cur.length) out.push({ s: cur[0]!.s, e: cur.at(-1)!.e, text: cur.map((w) => w.w.trim()).join(' ') });
    cur = [];
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const prev = words[i - 1];
    if (prev && w.s - prev.e > 0.7) flush();
    cur.push(w);
    if (/[.!?]["')\]]?$/.test(w.w.trim()) || cur.length >= 30) flush();
  }
  flush();
  return out;
}

/** Replace `to` with `from` (rename, retried while a player holds the old file). */
async function replaceFile(from: string, to: string) {
  if (!(await statOrNull(from))) throw new Error(`the engine did not write ${path.basename(from)}`);
  for (let i = 0; ; i++) {
    try {
      await fs.rename(from, to);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (i >= 20 || !['EPERM', 'EBUSY', 'EACCES'].includes(code ?? '')) {
        throw new Error(`could not replace ${to} (${code}); close any player that has it open`);
      }
      await new Promise((r) => setTimeout(r, 100 * (i + 1)));
    }
  }
}

/** Engine events of one step of a multi-step job: its progress maps onto [lo, hi] of the job's bar and never goes
 *  backwards; stage and log events pass through with the bar kept where it is. */
function phase(ctx: JobContext, lo: number, hi: number) {
  return (ev: EngineEvent) => {
    const done = Number(ev.done), total = Number(ev.total);
    if (ev.event === 'progress' && total > 0 && Number.isFinite(done)) {
      const f = lo + (hi - lo) * Math.max(0, Math.min(1, done / total));
      ctx.progress({ stage: typeof ev.stage === 'string' ? ev.stage : undefined, msg: typeof ev.msg === 'string' ? ev.msg : undefined, done: undefined, total: undefined, fraction: Math.max(f, ctx.job.progress.fraction ?? 0) });
      return;
    }
    const keep = ctx.job.progress.fraction;
    ctx.engineEvent(ev);
    if (keep !== undefined && ctx.job.progress.fraction === undefined) ctx.progress({ fraction: keep });
  };
}

/** Is the analysis receiving its words right now? */
export function wordsPending(a: Record<string, unknown> | null | undefined): boolean {
  return a?.transcript_state === 'pending' || a?.transcript_state === 'running';
}

/** Was the video only probed so far (the import), its silences, shots and motion still to be read? */
export function scanPending(a: Record<string, unknown> | null | undefined): boolean {
  return a?.scan_state === 'pending';
}

/** The first cut of an analysis: nothing is removed automatically - the whole video stays, split at the analysis' cut
 *  lines, and the pieces it would drop are marked `suggested: "remove"` for the user or the editing agent to delete. */
export function cutLines(a: Record<string, unknown> | null | undefined): Segment[] {
  const keep = (a?.suggested_keep as { s: number; e: number }[] | undefined) ?? [];
  const dead = (a?.dead_air as { s: number; e: number; kind?: string }[] | undefined) ?? [];
  const dur = Number(a?.duration ?? 0);
  return dur > 0 ? splitAtCutLines(dur, keep, dead) : [{ start: 0, end: 1e6 }];
}

/** Same pieces (to the millisecond), same suggestions. */
export function sameSegments(a: Segment[], b: Segment[]): boolean {
  const k = (s: Segment) => `${Math.round(s.start * 1000)}:${Math.round(s.end * 1000)}:${s.suggested ?? ''}`;
  return a.length === b.length && a.every((s, i) => k(s) === k(b[i]!));
}

/** The whole source split into pieces at every boundary of the suggested keep ranges; pieces outside them are
 *  marked for removal (with the reason the analysis gave), none is dropped. */
export function splitAtCutLines(dur: number, keep: { s: number; e: number }[], dead: { s: number; e: number; kind?: string }[]) {
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  const cuts = new Set<number>([0, r3(dur)]);
  for (const k of keep) for (const t of [k.s, k.e]) if (t > 0.05 && t < dur - 0.05) cuts.add(r3(t));
  const end = r3(dur);
  const pts: number[] = [];
  for (const t of [...cuts].sort((a, b) => a - b)) {      // cut lines closer than 20 ms are the same line
    if (!pts.length || (t - pts[pts.length - 1]! >= 0.02 && end - t >= 0.02) || t === end) pts.push(t);
  }
  const out: Segment[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    const mid = (a + b) / 2;
    const kept = !keep.length || keep.some((k) => mid >= k.s && mid <= k.e);
    const seg: Segment = { start: a, end: b };
    if (!kept) {
      seg.suggested = 'remove';
      const d = dead.find((x) => mid >= x.s && mid <= x.e);
      seg.note = `${(d?.kind ?? 'pause').replace(/_/g, ' ')} ${(b - a).toFixed(1)}s`;
    }
    out.push(seg);
  }
  return out.length ? out : [{ start: 0, end: r3(dur) }];
}

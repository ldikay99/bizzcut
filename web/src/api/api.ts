import type {
  Asset, Catalog, DeleteOptions, DeletePreview, Edl, ExportOptions, FontFile, FontList, FontQuery, SaveMeta, StepResult, ExportPreset, Job, MusicTrack, Plan, Project, ProjectSummary, UserFont,
  RevisionInfo, ServerEvent, TrashEntry, UploadCreate, UploadStatus, VersionItem, VersionList, Word, BrandPatch, BrandView,
} from './types';

export interface ChunkProgress {
  /** bytes of this chunk sent so far */
  loaded: number;
}

export type ConnectionState = 'connecting' | 'open' | 'closed';

export interface EventChannel {
  subscribe(fn: (e: ServerEvent) => void): () => void;
  /** the project open in this tab: its change events carry the documents (plan, edl, words); null = none */
  watch?(projectId: string | null): void;
  onState(fn: (s: ConnectionState) => void): () => void;
  state(): ConnectionState;
}

/** Everything the editor needs from the server. Implemented over HTTP (http.ts) and in memory (mock/). */
/** One body sample (fractions of the frame). p: 33 points of the main person (null where not visible, null = nobody);
 *  h: hands of 21 points; r: protected regions (k = face | head | chest | hand, b = [x0, y0, x1, y1]); z: free zones. */
export interface BodySample {
  t: number;
  p: ([number, number] | null)[] | null;
  h: [number, number][][];
  r: { k: string; b: [number, number, number, number] }[];
  z: [number, number, number, number][];
}
export interface BodyFrames {
  step: number;
  skeleton: [number, number][];
  hand_bones: [number, number][];
  samples: BodySample[];
  /** shot starts in seconds: samples are never blended or used across them */
  cuts?: number[];
}

export interface Api {
  readonly mock: boolean;
  health(): Promise<{ ok: boolean; [k: string]: unknown }>;
  catalog(): Promise<Catalog>;
  listProjects(): Promise<ProjectSummary[]>;
  /** open a video or project folder; `job` is null when the project already exists (open it at once) */
  createProject(source: string): Promise<{ id: string | null; job: Job | null }>;
  getProject(id: string): Promise<Project>;
  /** what a delete would remove (folder, source and whether it may go, finals) */
  deletePreview(id: string): Promise<DeletePreview>;
  /** move a project to the trash (restorable for 14 days) */
  deleteProject(id: string, opts: DeleteOptions): Promise<{ trashId: string; name: string }>;
  /** run a failed / unfinished analysis and first cut again */
  retryProject(id: string): Promise<{ job: Job | null }>;
  /** transcribe the voice (on demand; a transcript already made is kept: state done, no job) */
  transcribe(id: string): Promise<{ job: Job | null; state: string }>;
  /** suggested cuts of a raw take (retakes, false starts, fillers, talking to yourself, alternate hooks): nothing is cut */
  retakes(id: string, opts?: RetakeOptions): Promise<RetakeList>;
  /** the chosen suggestions: how their joins read (suggest) or cut them, one undo step on the server (apply) */
  cutRetakes(id: string, ids: string[], opts: RetakeOptions & { mode: 'suggest' | 'apply' }): Promise<RetakeCut>;
  listTrash(): Promise<TrashEntry[]>;
  /** put a deleted project back (trash id or project id) */
  restoreProject(trashId: string): Promise<{ id: string; name: string }>;
  /** delete a trash entry for good */
  purgeTrash(trashId: string): Promise<void>;
  /** saves the plan; `rev` = the server revision it became (when the server reports it) */
  /** 409 (ApiError, body {plan, rev}) when meta.baseRev is not the server's current revision */
  putPlan(id: string, plan: Plan, meta?: SaveMeta): Promise<{ plan: Plan | null; rev: number | null }>;
  /** the plan as currently on disk (used to merge an external edit just before saving) */
  getPlan(id: string): Promise<Plan>;
  putWords(id: string, words: Word[], meta?: SaveMeta): Promise<void>;
  /** writes edl.json; the server re-cuts (job) */
  putEdl(id: string, edl: Edl, meta?: SaveMeta): Promise<{ job: Job | null }>;
  /** persisted revisions, oldest first, and the revision plan.json is at */
  history(id: string): Promise<RevisionInfo[]>;
  historyState(id: string): Promise<{ cursor: number | null; canUndo: boolean; canRedo: boolean } | null>;
  serverUndo(id: string): Promise<StepResult>;
  serverRedo(id: string): Promise<StepResult>;
  revert(id: string, rev: number | string): Promise<StepResult>;
  revision(id: string, rev: string | number): Promise<Plan>;
  preview(id: string): Promise<Job>;
  render(id: string): Promise<Job>;
  still(id: string, t: number): Promise<{ url: string } | null>;
  job(jobId: string): Promise<Job>;
  cancelJob(jobId: string): Promise<void>;
  exportPresets(): Promise<ExportPreset[]>;
  /** the person's body, hands, protected regions and free zones every 0.2 s of [from, to] (at most 60 s), for the
   *  player's AI view; null when the server cannot track bodies */
  bodyFrames(id: string, from: number, to: number, src?: string): Promise<BodyFrames | null>;
  exportProject(id: string, body: { preset?: string; options?: ExportOptions }): Promise<Job>;
  listMusic(): Promise<MusicTrack[]>;
  /** server-computed peaks if available: {rate: buckets per second, peaks: [max0, max1, ...] 0..1} */
  waveform(id: string): Promise<{ rate: number; peaks: number[] } | null>;
  /** absolute URL for a media entry of a project (`cut.mp4`, `/media/<id>/cut.mp4`, or a full URL) */
  mediaUrl(id: string, file: string | null | undefined): string | null;
  // versions (null = not supported by this server)
  versions(id: string): Promise<VersionList | null>;
  /** copy a version (default: the active one) under a new id */
  duplicateVersion(id: string, from?: string, name?: string): Promise<VersionItem>;
  renameVersion(id: string, version: string, name: string): Promise<void>;
  /** any version; the only one: the project starts over with an empty edit (`reset`) */
  deleteVersion(id: string, version: string): Promise<{ reset?: boolean } | void>;
  /** make a version the project default (what opens without ?version=); no open editor changes version */
  activateVersion(id: string, version: string): Promise<void>;

  // resumable uploads
  uploadCreate(meta: UploadCreate): Promise<UploadStatus>;
  /** PATCH one chunk with Content-Range; reports progress; rejects on network errors / abort */
  uploadChunk(id: string, chunk: Blob, start: number, total: number, onProgress: (p: ChunkProgress) => void, signal: AbortSignal): Promise<UploadStatus>;
  /** current offset (HEAD), null when the upload is unknown to the server */
  uploadOffset(id: string): Promise<number | null>;
  uploadAbort(id: string): Promise<void>;
  /** assets of a project (uploaded B-roll, images, music, LUTs) */
  assets(id: string): Promise<Asset[]>;
  /** offset of a file of the project against the main video, from their sound (file time = source time + offset) */
  syncMedia?(id: string, body: { asset: string }): Promise<{ offset: number; confidence: number }>;
  /** copy a file the server can read (outside the project) into the project's assets; resolves with the new asset */
  importAsset?(id: string, body: { path: string }): Promise<Asset>;

  // fonts (Phase 9): the free catalogue and the project's own fonts
  /** search the catalogue (GET /api/fonts) */
  fonts(q: FontQuery, signal?: AbortSignal): Promise<FontList>;
  /** the TTF of one style of a ref (a bundled kind, a catalogue ref or, with `project`, "user:<name>"); null = none */
  fontFile(ref: string, project?: string | null, signal?: AbortSignal): Promise<FontFile | null>;
  /** fonts uploaded to a project */
  projectFonts(id: string): Promise<UserFont[]>;
  /** upload a font file (.ttf/.otf/.woff/.woff2, up to 20 MB) to a project; resolves with its entry */
  uploadFont(id: string, file: Blob, name: string, onProgress: (loaded: number, total: number) => void, signal?: AbortSignal): Promise<UserFont>;
  deleteFont(id: string, name: string): Promise<void>;

  // brand kit: stated once per project, read by scenes, captions, text clips and the AI tools
  /** the project's brand kit (GET /api/projects/:id/brand) */
  brand?(id: string): Promise<BrandView>;
  /** change it: a field replaces, null removes, palette / fonts / logo / captions merge by key (PATCH) */
  setBrand?(id: string, patch: BrandPatch): Promise<BrandView>;
  events: EventChannel;
}

/** thrown by endpoints the server does not implement yet (404/405/501) */
export class NotSupportedError extends Error {
  constructor(what: string) {
    super(`${what} is not available on this server yet`);
  }
}

export interface RetakeOptions {
  extra_fillers?: string[];
  extra_meta?: string[];
}
export interface RetakeCandidate {
  id: string;
  kind: 'false_start' | 'retake' | 'filler' | 'meta' | 'alt_hook';
  text: string;
  start: number;
  end: number;
  check: boolean;
  said_again?: string;
  keeper_at?: number;
  hook?: number;
  confidence: 'high' | 'medium' | 'low';
  why: string;
}
export interface RetakeList {
  count: number;
  by_kind: Record<string, number>;
  seconds_if_all_cut: number;
  candidates: RetakeCandidate[];
}
export interface RetakeCut {
  applied: boolean;
  ranges: { start: number; end: number }[];
  joins: { at: number; removed_s: number; reads: string }[];
  seconds?: number;
  removed_seconds?: number;
}

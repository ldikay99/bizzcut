import type {
  Asset, Catalog, ExportOptions, ExportPreset, Job, MusicTrack, Plan, Project, ProjectSummary, RevisionInfo, ServerEvent,
  UploadCreate, UploadStatus, VersionItem, VersionList, Word,
} from './types';

export interface ChunkProgress {
  /** bytes of this chunk sent so far */
  loaded: number;
}

export type ConnectionState = 'connecting' | 'open' | 'closed';

export interface EventChannel {
  subscribe(fn: (e: ServerEvent) => void): () => void;
  onState(fn: (s: ConnectionState) => void): () => void;
  state(): ConnectionState;
}

/** Everything the editor needs from the server. Implemented over HTTP (http.ts) and in memory (mock/). */
export interface Api {
  readonly mock: boolean;
  health(): Promise<{ ok: boolean; [k: string]: unknown }>;
  catalog(): Promise<Catalog>;
  listProjects(): Promise<ProjectSummary[]>;
  /** open a video or project folder; `job` is null when the project already exists (open it at once) */
  createProject(source: string): Promise<{ id: string | null; job: Job | null }>;
  getProject(id: string): Promise<Project>;
  /** saves the plan; `rev` = the server revision it became (when the server reports it) */
  putPlan(id: string, plan: Plan): Promise<{ plan: Plan | null; rev: number | null }>;
  /** the plan as currently on disk (used to merge an external edit just before saving) */
  getPlan(id: string): Promise<Plan>;
  putWords(id: string, words: Word[]): Promise<void>;
  history(id: string): Promise<RevisionInfo[]>;
  revision(id: string, rev: string | number): Promise<Plan>;
  preview(id: string): Promise<Job>;
  render(id: string): Promise<Job>;
  still(id: string, t: number): Promise<{ url: string } | null>;
  job(jobId: string): Promise<Job>;
  cancelJob(jobId: string): Promise<void>;
  exportPresets(): Promise<ExportPreset[]>;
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
  deleteVersion(id: string, version: string): Promise<void>;
  /** make a version active: the server saves the current one and copies the target into plan.json */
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
  events: EventChannel;
}

/** thrown by endpoints the server does not implement yet (404/405/501) */
export class NotSupportedError extends Error {
  constructor(what: string) {
    super(`${what} is not available on this server yet`);
  }
}

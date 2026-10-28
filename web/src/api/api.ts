import type {
  Catalog, ExportOptions, ExportPreset, Job, MusicTrack, Plan, Project, ProjectSummary, RevisionInfo, ServerEvent, Word,
} from './types';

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
  events: EventChannel;
}

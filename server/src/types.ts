/** Row kinds (CONTRACT "Rows"); a row id is a kind (the original row) or `<kind>-<n>` (services/rows.ts). */
export type Track = 'camera' | 'overlay' | 'text' | 'captions' | 'transitions' | 'audio' | 'grade' | 'video';
export const TRACKS: readonly Track[] = ['camera', 'grade', 'overlay', 'text', 'captions', 'transitions', 'audio', 'video'];

export type ParamValue = string | number | boolean | null;

export interface Clip {
  id: string;
  fx: string;
  start: number;
  end: number;
  track?: string;
  enabled?: boolean;
  label?: string;
  [param: string]: unknown;
}

export interface Plan {
  version?: number;
  grade?: string;
  sfx?: boolean;
  loudness?: string | number;
  ceiling?: number;
  music?: { file: string; under_voice?: number; duck?: number; carve?: number; [k: string]: unknown } | string | null;
  audio?: Record<string, unknown>;
  effects: Clip[];
  [key: string]: unknown;
}

export interface Segment {
  start: number;
  end: number;
  /** voice unlinked from the picture: seconds, + = later (CONTRACT "Base video and audio as editable pieces") */
  audio_offset?: number;
  gain_db?: number;
  mute_audio?: boolean;
  /** empty edit time (s) before this piece: black picture and silence, left by a lift or a plain trim */
  gap_before?: number;
  /** the analysis proposes removing this piece (dead air, long pause); nothing is removed until the user or the
   *  editing agent deletes it */
  suggested?: 'remove';
  /** why it was proposed, e.g. "pause 2.1s" */
  note?: string;
}

export interface Edl {
  segments: Segment[];
  fps?: number;
  audio?: string;
  [key: string]: unknown;
}

export interface Word {
  w: string;
  s: number;
  e: number;
  [key: string]: unknown;
}

export interface TimelineSegment {
  src_start: number;
  src_end: number;
  out_start: number;
  out_end: number;
  frames?: [number, number];
  /** empty edit time before this piece (s) */
  gap_before?: number;
}

export interface Timeline {
  fps: number;
  duration: number;
  segments: TimelineSegment[];
  cuts?: number[];
}

export interface ProjectRef {
  id: string;
  /** Absolute path of the `<stem>.studio/` folder. */
  dir: string;
  /** Source video next to the folder (may be missing if it was moved). */
  source: string | null;
  stem: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  source: string | null;
  dir: string;
  duration: number | null;
  /** frame size of the source (from the analysis), null until it is known */
  width: number | null;
  height: number | null;
  updated: string;
  hasCut: boolean;
}

export type JobState = 'queued' | 'running' | 'done' | 'error' | 'cancelled';
export type JobKind = 'analyze' | 'scan' | 'transcribe' | 'cut' | 'preview' | 'render' | 'still' | 'export' | 'catalog' | 'reference' | 'listen';

export interface JobProgress {
  stage?: string;
  done?: number;
  total?: number;
  /** 0..1 when known */
  fraction?: number;
  msg?: string;
}

export interface JobInfo {
  id: string;
  kind: JobKind;
  /** project id (null for jobs that belong to no project) */
  project: string | null;
  state: JobState;
  progress: JobProgress;
  result: unknown;
  error: string | null;
  created: string;
  started: string | null;
  finished: string | null;
  log: string[];
  /** the version a render / preview / still / export works on */
  version?: string;
  /** the tenant it belongs to (absent: the server's owner) */
  owner?: string;
}

export interface ParamSpec {
  key: string;
  type: string;
  default?: unknown;
  label?: string;
  help?: string;
  [k: string]: unknown;
}

export interface EffectSpec {
  name: string;
  label: string;
  category: string;
  track: string;
  desc: string;
  default_duration: number;
  params: ParamSpec[];
  [k: string]: unknown;
}

export interface TemplateClip {
  fx: string;
  start: number;
  end: number;
  params?: Record<string, unknown>;
  [k: string]: unknown;
}

export interface Template {
  name: string;
  label: string;
  desc: string;
  clips: TemplateClip[];
}

export interface Catalog {
  effects: EffectSpec[];
  templates: Template[];
  /** 'engine' when `python -m studio catalog --json` answered, 'fallback' when built from the effect sources. */
  source: 'engine' | 'fallback';
  /** catalog-wide rules for editing clients: time model, value formats, colours, media, position, lanes, editorial rules */
  guide?: Record<string, unknown>;
}

export class HttpError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public details?: unknown,
    /** extra top-level fields of the error response (e.g. a 409 carries the current plan and rev) */
    public body?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/** Revisions a client can save against: plan = history revision number, words/edl = content hash. */
export interface Revs {
  plan: number | null;
  words: string | null;
  edl: string | null;
}

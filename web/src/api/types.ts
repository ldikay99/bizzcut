// Types mirroring docs/CONTRACT.md. Parsing is defensive: server and AI-written files may omit fields.

export type TrackId = 'camera' | 'overlay' | 'text' | 'captions' | 'transitions' | 'grade' | 'audio';

export type ParamValue = string | number | boolean | null;

/** One item of plan.effects. Any key other than the known ones is an effect param. */
export interface Clip {
  id: string;
  track: TrackId;
  fx: string;
  start: number;
  end: number;
  enabled: boolean;
  /** the clip's name in the timeline (UI only). `label` is an ordinary effect param. */
  _label?: string;
  /** effect params, plus UI-only keys starting with "_" (never reach effects) */
  [param: string]: ParamValue | undefined;
}

export const CLIP_KEYS = ['id', 'track', 'fx', 'start', 'end', 'enabled'] as const;

/** Keys starting with "_" are UI-only (`_label`, `_color`, `_locked`...). */
export function isUiKey(k: string): boolean {
  return k.startsWith('_');
}

export interface MusicSettings {
  file?: string;
  under_voice?: number;
  duck?: number;
  carve?: number;
  /** edit times; the first gets a downbeat (default: automatic from flash transitions) */
  hits?: number[];
  /** [t0, t1]: music out at t0, back in on the beat at t1 */
  drops?: [number, number][];
  ending?: 'fade' | 'cut';
  [k: string]: unknown;
}

/** plan.audio: voice processing (engine keys). */
export interface AudioSettings {
  denoise?: number;
  dereverb?: number;
  voice_preset?: 'broadcast' | 'natural' | 'warm' | 'bright' | 'flat';
  deess?: number;
  deplosive?: number;
  mud?: number;
  compress?: number;
  /** dB the pauses are lowered by (0-20); unset = automatic */
  pauses?: number;
  /** Hz; unset = preset value */
  hpf?: number;
  declick?: boolean;
  voice_lufs?: number;
  voice_ceiling?: number;
  [k: string]: unknown;
}

export interface Plan {
  version: number;
  grade?: string;
  sfx?: boolean;
  loudness?: string | number;
  ceiling?: number;
  music?: MusicSettings | null;
  audio?: AudioSettings;
  effects: Clip[];
  [k: string]: unknown;
}

export type ParamType = 'int' | 'float' | 'text' | 'color' | 'enum' | 'bool' | 'time' | 'media' | 'words';

export interface ParamSpec {
  key: string;
  type: ParamType;
  default?: ParamValue;
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  help?: string;
  options?: string[];
  multiline?: boolean;
  /** time params: a "|" separated list of times (e.g. kinetic `times`, todo `ticks`). */
  multiple?: boolean;
}

export interface EffectSpec {
  name: string;
  label: string;
  category: string;
  track: TrackId;
  desc?: string;
  default_duration?: number;
  params: ParamSpec[];
}

export interface TemplateClip {
  fx: string;
  start: number;
  end: number;
  track?: TrackId;
  /** UI name of the inserted clip (becomes `_label`) */
  label?: string;
  params?: Record<string, ParamValue>;
}

export interface Template {
  name: string;
  label: string;
  desc?: string;
  clips: TemplateClip[];
}

export interface Catalog {
  effects: EffectSpec[];
  templates: Template[];
}

export interface Word {
  w: string;
  s: number;
  e: number;
}

export interface TimelineSegment {
  src_start: number;
  src_end: number;
  out_start: number;
  out_end: number;
  frames?: [number, number];
}

export interface CutTimeline {
  fps: number;
  duration: number;
  segments: TimelineSegment[];
  cuts: number[];
}

export interface Edl {
  segments: { start: number; end: number }[];
  fps?: number;
  audio?: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  source?: string;
  duration?: number;
  updated?: string | number;
  hasCut?: boolean;
  versions?: Omit<VersionList, 'writable'> | null;
}

export interface ProjectMedia {
  cut?: string | null;
  preview?: string | null;
  final?: string | null;
  waveform?: string | null;
  [k: string]: string | null | undefined;
}

export interface Project {
  id: string;
  name?: string;
  source?: string;
  plan: Plan;
  edl?: Edl | null;
  timeline?: CutTimeline | null;
  words?: Word[] | null;
  analysis?: Record<string, unknown> | null;
  media: ProjectMedia;
  /** optional absolute paths, e.g. words_out.json (used for the captions `words` param). Never shown in the UI. */
  paths?: Record<string, string>;
  /** uploaded assets of the project (B-roll, images, music, LUTs) */
  assets?: Asset[] | null;
  /** versions summary when the server includes it */
  versions?: Omit<VersionList, 'writable'> | null;
}

export type JobState = 'queued' | 'running' | 'done' | 'error' | 'cancelled';

export interface Job {
  id: string;
  kind: string;
  project?: string;
  state: JobState;
  progress?: number | { done?: number; total?: number; stage?: string; msg?: string } | null;
  stage?: string;
  msg?: string;
  result?: Record<string, unknown> | null;
  error?: string | null;
  created?: number | string;
}

export interface RevisionInfo {
  rev: number | string;
  at?: string | number;
  summary?: string;
}

export interface ExportPreset {
  id: string;
  label?: string;
  desc?: string;
  width?: number;
  height?: number;
  fps?: number;
  codec?: string;
  audio_codec?: string;
  audio_bitrate?: string;
  loudness?: number | string;
  kind?: 'video' | 'audio';
  [k: string]: unknown;
}

export interface ExportOptions {
  width?: number;
  height?: number;
  fps?: number;
  codec?: 'h264' | 'hevc' | 'prores' | 'vp9' | 'av1';
  quality?: string | number;
  reframe?: 'fit' | 'fill-blur' | 'face-crop';
  audio_codec?: string;
  audio_bitrate?: string;
  loudness?: number | string;
}

export interface MusicTrack {
  file: string;
  name?: string;
  bpm?: number;
  score?: number;
  duration?: number;
}

export type ServerEvent =
  | { type: 'job'; job: Job }
  | { type: 'project'; id: string; plan?: Plan; words?: Word[]; source?: 'file' | 'api' | string }
  | { type: string; [k: string]: unknown };

// ---------- versions (CONTRACT section 1 "Versions") ----------
export interface VersionItem {
  id: string;
  name: string;
  created?: string | number;
  updated?: string | number;
  /** the server may send the final render as a path (never shown) and/or a URL */
  final?: string | null;
  finalUrl?: string | null;
  /** thumbnail: URL or a project-relative file (versions/a.jpg) */
  thumb?: string | null;
}

export interface VersionList {
  active: string;
  items: VersionItem[];
  /** false when the server has no version endpoints yet (read-only, from versions.json) */
  writable: boolean;
}

// ---------- uploads (CONTRACT section 1 "Uploads") ----------
export type UploadPurpose = 'project' | 'asset';

export interface UploadCreate {
  name: string;
  size: number;
  type: string;
  purpose: UploadPurpose;
  project?: string;
}

/** server answer to create / chunk / status */
export interface UploadStatus {
  id: string;
  offset: number;
  complete?: boolean;
  /** purpose project: the created project and its analyze + cut job */
  project?: string | null;
  job?: Job | null;
  /** purpose asset: where it was stored (a path usable in params) */
  asset?: Asset | null;
}

export interface Asset {
  name: string;
  /** value to put in params (images/source/file) */
  path: string;
  url?: string | null;
  type?: string;
  size?: number;
}

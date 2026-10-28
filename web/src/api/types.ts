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
  label?: string;
  [param: string]: ParamValue | undefined;
}

export const CLIP_KEYS = ['id', 'track', 'fx', 'start', 'end', 'enabled', 'label'] as const;

export interface MusicSettings {
  file?: string;
  under_voice?: number;
  duck?: number;
  carve?: number;
  [k: string]: unknown;
}

export interface Plan {
  version: number;
  grade?: string;
  sfx?: boolean;
  loudness?: string | number;
  ceiling?: number;
  music?: MusicSettings | null;
  audio?: Record<string, unknown>;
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
  source: string;
  duration?: number;
  updated?: string | number;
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
  /** optional absolute paths, e.g. words_out.json (used for the captions `words` param). */
  paths?: Record<string, string>;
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

// Types mirroring docs/CONTRACT.md. Parsing is defensive: server and AI-written files may omit fields.

/** What a row holds (CONTRACT "Rows"). The original rows' ids are their kinds. */
export type TrackKind = 'camera' | 'overlay' | 'text' | 'captions' | 'transitions' | 'grade' | 'audio' | 'video';
/** A row of the timeline: an original row (`overlay`) or an added one (`overlay-2`, `video-2`). */
export type TrackId = string;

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
  /** generic animation keys, applied to any effect (CONTRACT "Clip animation, opacity, fades") */
  opacity?: number;
  fade_in?: number;
  fade_out?: number;
  keyframes?: ClipKeyframes;
  /** effect params, plus UI-only keys starting with "_" (never reach effects) */
  [param: string]: ParamValue | ClipKeyframes | undefined;
}

/** {"<param>|opacity": [[t (relative to the clip start), value, ease], ...]} */
export type ClipKeyframes = Record<string, [number, number | string, ('linear' | 'in' | 'out' | 'inout' | 'hold')?][]>;

export const CLIP_KEYS = ['id', 'track', 'fx', 'start', 'end', 'enabled'] as const;
/** keys every effect understands; edited in the "Animation" section, not as effect params */
export const GENERIC_KEYS = ['opacity', 'fade_in', 'fade_out', 'keyframes'] as const;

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
  /** rows and lane switches: {<row id | voice | music | sfx>: {kind, name, order, mute, solo, lock, hidden, gain_db}} */
  tracks?: Record<string, TrackEntry>;
  effects: Clip[];
  [k: string]: unknown;
}

/** One entry of plan.tracks (every key optional; an added row has kind, name and order). */
export interface TrackEntry {
  kind?: TrackKind;
  name?: string;
  /** stacking inside the row's group: higher = shown higher, draws on top */
  order?: number;
  mute?: boolean;
  solo?: boolean;
  lock?: boolean;
  hidden?: boolean;
  gain_db?: number;
}

/** `font`: a bundled kind (one of `options`), a catalogue family ref ("Roboto:700i") or a project font ("user:<name>") */
export type ParamType = 'int' | 'float' | 'text' | 'color' | 'enum' | 'font' | 'bool' | 'time' | 'media' | 'words' | 'comments' | 'emoji';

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
  /** 'w': a fraction of the frame width (editors show it as px at 1080 wide, model/units.ts) */
  unit?: string;
  multiline?: boolean;
  /** time params: a "|" separated list of times (e.g. kinetic `times`, todo `ticks`). */
  multiple?: boolean;
  /** media params: how many pictures the effect shows (a number, or the key of its count param) */
  slots?: number | string;
  /** media params: key of the "|" lines param whose line i captions picture i (refs labels, grid view counts) */
  slot_labels?: string;
}

export interface EffectSpec {
  name: string;
  label: string;
  category: string;
  /** the effect's default row kind */
  track: TrackKind;
  desc?: string;
  default_duration?: number;
  params: ParamSpec[];
  /** named style variations (catalog `presets`): the Styles panel shows them as live thumbnails */
  presets?: StylePreset[];
}

/** A named param set: applying it sets these params (null = back to the effect default); timing and text stay. */
export interface StylePreset {
  id: string;
  label: string;
  /** section: Looks, Animations, Styles, Colours, Fonts, ... */
  group: string;
  params: Record<string, ParamValue>;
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

/** a kept piece of the source (source seconds); optional voice offset (+later), gain and mute */
export interface EdlSegment {
  start: number;
  end: number;
  audio_offset?: number;
  gain_db?: number;
  mute_audio?: boolean;
  /** empty edit time (s) before this piece: black picture and silence (a lift or a plain trim leaves it) */
  gap_before?: number;
  /** proposed for removal by the analysis; kept until the user or the editing agent deletes it */
  suggested?: 'remove';
  note?: string;
  [k: string]: unknown;
}

export interface Edl {
  segments: EdlSegment[];
  fps?: number;
  audio?: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  source?: string;
  duration?: number;
  /** frame size of the source (from the analysis) */
  width?: number | null;
  height?: number | null;
  updated?: string | number;
  hasCut?: boolean;
  versions?: Omit<VersionList, 'writable'> | null;
  /** ready | processing (analysis or first cut running) | failed (see `error`) | incomplete (never finished) */
  state?: 'ready' | 'processing' | 'failed' | 'incomplete';
  /** why the analysis or the first cut failed, in plain words */
  error?: string | null;
  failedStage?: 'analyze' | 'cut' | null;
  job?: Pick<Job, 'id' | 'kind' | 'state' | 'progress'> | null;
  /** the words are still being decoded; the project is already editable */
  transcribing?: Pick<Job, 'id' | 'kind' | 'state' | 'progress'> | null;
  /** the source was uploaded to the server, so it may be deleted with the project */
  sourceDeletable?: boolean;
}

/** What deleting a project would remove (GET /api/projects/{id}/delete-preview). */
export interface DeletePreview {
  project: { name: string; folder: string; size: number };
  source: { name: string; size: number; deletable: boolean; reason: string } | null;
  finals: { name: string; size: number; kind: 'final' | 'export' }[];
  activeJobs: string[];
}

export interface DeleteOptions {
  deleteSource?: boolean;
  deleteFinals?: boolean;
}

/** A deleted project that can still be restored. */
export interface TrashEntry {
  trashId: string;
  projectId: string;
  name: string;
  deletedAt: string;
  expiresAt: string;
  size: number;
  complete?: boolean;
  items: { kind: 'project' | 'source' | 'final' | 'export'; from: string; size: number }[];
}

export interface ProjectMedia {
  /** what the editor plays: the light playback copy when it is ready, else the cut */
  cut?: string | null;
  /** the near-lossless cut (exports, parity checks) */
  cut_master?: string | null;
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
  progress?: number | { done?: number; total?: number; fraction?: number; stage?: string; msg?: string } | null;
  stage?: string;
  msg?: string;
  result?: Record<string, unknown> | null;
  error?: string | null;
  created?: number | string;
  started?: number | string | null;
  /** the version a render / preview / still / export works on */
  version?: string;
}

export interface RevisionInfo {
  rev: number | string;
  at?: string | number;
  summary?: string;
  /** who made it: editor | api (MCP / CLI / AI) | file (plan.json edited on disk) | revert | version | undo... */
  source?: string;
  version?: string;
  /** edl / words snapshotted with this revision */
  files?: string[];
}

/** what goes with a save: a short human summary and the revision it was based on */
export interface SaveMeta {
  summary?: string;
  /** plan revision the edit was based on (optimistic concurrency); undefined = no check */
  baseRev?: number | null;
}

/** result of a server-side undo / redo / revert */
export interface StepResult {
  ok: boolean;
  rev: number | null;
  plan: Plan | null;
  edlChanged?: boolean;
  wordsChanged?: boolean;
  job?: Job | null;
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
  /** strip of frames side by side (hover preview on the dashboard), from the final render else the cut */
  sheet?: string | null;
}

export interface VersionList {
  /** in the editor: the version this tab works on; from the server: the project's default version */
  active: string;
  /** the project's default version (what opens without ?version=; "set as default" changes it) */
  default?: string;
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
  /** purpose asset: the path the file will have once complete (known when the upload starts) */
  dest?: string | null;
}

export interface Asset {
  name: string;
  /** value to put in params (images/source/file) */
  path: string;
  url?: string | null;
  type?: string;
  size?: number;
  kind?: string;
  /** videos, images, sounds: what the server prepared for the editor (server/src/services/media.ts) */
  media?: AssetMedia | null;
}

/** A file of the project made ready for the editor: probed at once, then waveform, filmstrip and (if needed) a proxy. */
export interface AssetMedia {
  state: 'pending' | 'probed' | 'proxy' | 'ready' | 'failed';
  kind?: 'video' | 'image' | 'audio';
  duration?: number | null;
  w?: number | null;
  h?: number | null;
  fps?: number | null;
  has_audio?: boolean;
  /** a browser plays the file itself */
  web?: boolean;
  alpha?: boolean;
  /** what the editor plays (the file or its proxy); null while a proxy is made */
  play?: string | null;
  proxy?: string | null;
  strip?: { url: string; n: number; fw: number; fh: number } | null;
  peaks?: string | null;
  progress?: number;
  error?: string;
}

// ---------- fonts (Phase 9: the free catalogue and the project's own fonts) ----------
export type FontCategory = 'Sans Serif' | 'Serif' | 'Display' | 'Handwriting' | 'Monospace';

/** one family of the free font catalogue (GET /api/fonts) */
export interface FontFamily {
  family: string;
  category: FontCategory | string;
  /** subsets: latin, cyrillic, greek, arabic, hebrew, devanagari, thai, japanese, korean, chinese-simplified, ... */
  scripts: string[];
  /** '400', '700', '400i' */
  styles: string[];
  weights: number[];
  /** weights that have an italic */
  italics: number[];
  axes?: unknown;
  popularity?: number;
  ref_example?: string;
}

export interface FontList {
  total: number;
  families: FontFamily[];
}

/** catalogue search: category sans|serif|display|handwriting|mono; script a subset name or an alias (russian, hindi...) */
export interface FontQuery {
  q?: string;
  category?: string;
  script?: string;
  weight?: number;
  italic?: boolean;
  limit?: number;
  offset?: number;
}

/** a font file uploaded to a project (used as "user:<name>") */
export interface UserFont {
  name: string;
  family: string;
  style?: string;
  weight?: number;
  italic?: boolean;
  build?: string;
  scripts?: string[];
  bytes?: number;
  file?: string;
  added?: string | number;
}

/** GET /api/fonts/file: the TTF of one style */
export interface FontFile {
  data: ArrayBuffer;
  /** canonical ref (X-Reel-Font-Ref) */
  ref: string;
  weight: number | null;
  italic: boolean;
  /** the family could not be downloaded: this file is a stand-in (X-Reel-Font-Substitute) */
  substitute: string | null;
}

// ---------- brand kit (CONTRACT "Brand kit"; server/src/services/brand.ts) ----------
export const PALETTE_KEYS = ['primary', 'secondary', 'accent', 'background', 'text'] as const;
export type PaletteKey = (typeof PALETTE_KEYS)[number];
export const LOGO_PLACEMENTS = ['top-left', 'top-right', 'top-center', 'bottom-left', 'bottom-right', 'bottom-center', 'end-card', 'none'] as const;

export interface BrandKit {
  version?: number;
  name?: string;
  palette?: Partial<Record<PaletteKey, string>>;
  fonts?: { display?: string; ui?: string };
  logo?: { asset?: string; light?: string; dark?: string; placement?: string };
  tone?: string[];
  banned?: string[];
  captions?: { preset?: string; font?: string; accent?: string };
  handle?: string;
  cta?: string;
  keyword?: string;
  language?: string;
  updated?: string;
}

/** GET / PATCH /api/projects/:id/brand */
export interface BrandView {
  scope: string;
  source: 'project' | 'user' | 'none' | string;
  kit: BrandKit | null;
  warnings: string[];
  scene_palette: { bg: string; accent: string; accent2: string } | null;
  next?: string;
}

/** A change sent to the server: a field replaces, null removes; palette / fonts / logo / captions merge by key. */
export type BrandPatch = { [K in keyof BrandKit]?: BrandKit[K] extends object ? { [k: string]: string | null } | null : BrandKit[K] | null };

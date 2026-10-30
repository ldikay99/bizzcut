// The project bin (Media tab): everything the edit contains, derived from the plan in memory - the main video, every
// video / sound / picture the clips refer to (media clips, `images` / `source` / `file` params, the music), the uploaded
// assets that are not used yet, and the placed clips (text, effects, transitions, grade) with where they are.
// Pure functions: the panel memoises the result on the plan, the assets and the catalog.
import type { Asset, Clip, EffectSpec, Plan, TrackId, TrackKind, Word } from '../api/types';
import { CLIP_KEYS, GENERIC_KEYS, isUiKey } from '../api/types';
import { parseMedia } from './media';
import { MEDIA_FX } from './mediaClip';
import { clipName } from './plan';
import { planRows, rowById } from './rows';
import { kindOf, trackForFx } from './tracks';

export type FileKind = 'video' | 'audio' | 'image' | 'lut' | 'folder' | 'other';
export type ClipSection = 'text' | 'effects' | 'transitions' | 'grade';

/** one place a file is used: a clip (or the music setting) */
export interface FileUse {
  /** null for plan.music */
  clipId: string | null;
  fx: string;
  label: string;
  start: number;
  end: number;
  /** file times given as "@t" / "file@t" (the frames of the file the clip shows) */
  ats: number[];
  enabled: boolean;
  /** 'music' for the plan's music file */
  role: 'clip' | 'music';
}

export interface BinFile {
  /** stable key: the normalised path ('main' for the main video) */
  id: string;
  path: string;
  name: string;
  kind: FileKind;
  main: boolean;
  /** outside the project folder (not an uploaded asset) */
  external: boolean;
  asset: Asset | null;
  uses: FileUse[];
  /** an uploaded asset no clip uses */
  unused: boolean;
  /** the music is muted in the plan */
  muted?: boolean;
}

export interface BinClip {
  id: string;
  fx: string;
  /** the clip's name in the timeline */
  label: string;
  /** the effect's name in the catalog ("Kinetic text") */
  effect: string;
  track: TrackId;
  rowName: string;
  rowKind: TrackKind;
  section: ClipSection;
  start: number;
  end: number;
  enabled: boolean;
  /** the words it shows, lines joined */
  text: string | null;
}

export interface Bin {
  video: BinFile[];
  audio: BinFile[];
  image: BinFile[];
  other: BinFile[];
  text: BinClip[];
  effects: BinClip[];
  transitions: BinClip[];
  grade: BinClip[];
}

export interface BinInput {
  plan: Plan;
  catalog?: Map<string, EffectSpec>;
  assets?: Asset[];
  /** the main video (project.source) */
  source?: string | null;
  words?: Word[];
}

const IMAGE = /\.(png|jpe?g|webp|gif|bmp|tiff?|avif|heic)$/i;
const AUDIO = /\.(mp3|wav|m4a|aac|flac|ogg|opus|wma)$/i;
const VIDEO = /\.(mp4|mov|m4v|webm|mkv|avi|mpe?g|wmv|mxf)$/i;
const LUT = /\.cube$/i;
const EXT = /\.[a-z0-9]{1,5}$/i;
const KNOWN = new Set<string>(CLIP_KEYS);
const GENERIC = new Set<string>(GENERIC_KEYS);
/** params that hold files when the catalog does not know the effect */
const FALLBACK_KEYS = new Set(['images', 'src', 'source', 'file', 'image', 'video', 'audio']);
/** params that carry the words of a clip when the catalog does not name them */
const TEXT_KEYS = ['text', 'title', 'name', 'headline', 'label', 'lines', 'word'];

export const baseNameOf = (p: string): string => p.split('?')[0].split(/[\\/]/).filter(Boolean).pop() ?? p;

/** one spelling of a path for comparing (slashes, case: Windows paths are case-insensitive) */
export function normPath(p: string): string {
  return p.trim().replace(/^["']|["']$/g, '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

export function fileKindOf(path: string): FileKind {
  if (IMAGE.test(path)) return 'image';
  if (AUDIO.test(path)) return 'audio';
  if (VIDEO.test(path)) return 'video';
  if (LUT.test(path)) return 'lut';
  return EXT.test(baseNameOf(path)) ? 'other' : 'folder';
}

const isAbsolute = (p: string) => /^([a-z]:)?\//i.test(p.replace(/\\/g, '/')) || /^[a-z]:/i.test(p) || /^[a-z][a-z0-9-]*:\//i.test(p);
const looksLikeFile = (p: string) => /[\\/]/.test(p) || EXT.test(p);

/** "@12.5" frames of the main video, "clip.mp4@3" frames of a file, paths: every file reference of a param value */
export interface FileRef {
  /** null: a frame of the main video */
  path: string | null;
  at: number | null;
}

export function fileRefs(value: string, single = false): FileRef[] {
  if (single) return value.trim() ? [{ path: value.trim(), at: null }] : [];
  return parseMedia(value).flatMap((it): FileRef[] => {
    if (it.kind === 'frame') return [{ path: null, at: it.t }];
    if (it.kind === 'clip') return it.src ? [{ path: it.src, at: it.t }] : [];
    return it.path ? [{ path: it.path, at: null }] : [];
  });
}

/** the words a clip shows: its text params, else (captions) the spoken words in its range */
export function clipText(c: Clip, spec: EffectSpec | undefined, words?: Word[]): string | null {
  const keys = spec ? spec.params.filter((p) => p.type === 'text' && !p.options).map((p) => p.key) : [];
  const out: string[] = [];
  for (const k of keys.length ? keys : TEXT_KEYS) {
    const v = c[k];
    if (typeof v !== 'string' || !v.trim()) continue;
    if (!keys.length && !TEXT_KEYS.includes(k)) continue;
    // fonts, anims and ids are not words: "montb", "pop", "box"
    if (/^(font|anim|pos|bg|style|id)/.test(k)) continue;
    out.push(v.split('|').map((s) => s.trim()).filter(Boolean).join(' / '));
  }
  const joined = out.filter(Boolean).join(' - ');
  if (joined) return joined;
  if (c.fx === 'captions' && words?.length) {
    const ws: string[] = [];
    for (const w of words) if (w.s >= c.start - 0.02 && w.s < c.end) ws.push(w.w);
    const s = ws.join(' ').replace(/\s+/g, ' ').trim();
    return s || null;
  }
  return null;
}

const sectionOf = (kind: TrackKind): ClipSection | null =>
  kind === 'text' || kind === 'captions' ? 'text' : kind === 'transitions' ? 'transitions' : kind === 'grade' ? 'grade' : kind === 'video' || kind === 'audio' ? null : 'effects';

/** the file params of a clip: [param key, single path?] */
function fileParams(c: Clip, spec: EffectSpec | undefined): [string, boolean][] {
  const out: [string, boolean][] = [];
  for (const [k, v] of Object.entries(c)) {
    if (typeof v !== 'string' || !v || KNOWN.has(k) || GENERIC.has(k) || isUiKey(k)) continue;
    const ps = spec?.params.find((p) => p.key === k);
    const media = ps ? ps.type === 'media' : FALLBACK_KEYS.has(k);
    if (!media) continue;
    out.push([k, c.fx === MEDIA_FX && k === 'src']);
  }
  return out;
}

export function deriveBin(input: BinInput): Bin {
  const { plan, catalog, words } = input;
  const assets = input.assets ?? [];
  const byPath = new Map<string, Asset>();
  for (const a of assets) byPath.set(normPath(a.path), a);
  const assetNames = assets.map((a) => [normPath(a.path), a] as const);

  const files = new Map<string, BinFile>();
  const main: BinFile | null = input.source
    ? { id: 'main', path: input.source, name: baseNameOf(input.source), kind: 'video', main: true, external: false, asset: null, uses: [], unused: false }
    : null;
  const mainKey = input.source ? normPath(input.source) : null;

  const find = (path: string): { key: string; asset: Asset | null } => {
    const key = normPath(path);
    const a = byPath.get(key);
    if (a) return { key: normPath(a.path), asset: a };
    // a path relative to the project (assets/clip.mp4) is the asset whose path ends with it
    if (!isAbsolute(path)) {
      const hit = assetNames.find(([p]) => p.endsWith(`/${key}`));
      if (hit) return { key: hit[0], asset: hit[1] };
    }
    return { key, asset: null };
  };
  const file = (path: string): BinFile => {
    if (mainKey && normPath(path) === mainKey && main) return main;
    const { key, asset } = find(path);
    let f = files.get(key);
    if (!f) {
      const real = asset?.path ?? path.trim();
      const kind = asset?.media?.kind ?? fileKindOf(real);
      f = { id: key, path: real, name: asset?.name ?? baseNameOf(real), kind, main: false, external: !asset, asset: asset ?? null, uses: [], unused: false };
      files.set(key, f);
    }
    return f;
  };
  const use = (f: BinFile, u: Omit<FileUse, 'ats'>, at: number | null) => {
    const last = f.uses[f.uses.length - 1];
    const same = last && last.clipId === u.clipId && u.clipId !== null;
    if (same) {
      if (at !== null && !last.ats.includes(at)) last.ats.push(at);
    } else f.uses.push({ ...u, ats: at !== null ? [at] : [] });
  };

  const clips: BinClip[] = [];
  for (const c of plan.effects) {
    const spec = catalog?.get(c.fx);
    const kind: TrackKind = kindOf(c.track) ?? trackForFx(c.fx, catalog);
    const base = { clipId: c.id, fx: c.fx, label: clipName(c, spec), start: c.start, end: c.end, enabled: c.enabled !== false, role: 'clip' as const };
    for (const [key, single] of fileParams(c, spec)) {
      for (const ref of fileRefs(String(c[key]), single)) {
        if (ref.path === null) {
          if (main) use(main, base, ref.at);
        } else if (single || looksLikeFile(ref.path) || spec?.params.find((p) => p.key === key)?.type === 'media') {
          use(file(ref.path), base, ref.at);
        }
      }
    }
    const section = sectionOf(kind);
    if (!section) continue;
    const row = rowById(plan, c.track);
    clips.push({
      id: c.id,
      fx: c.fx,
      label: clipName(c, spec),
      effect: spec?.label ?? c.fx,
      track: c.track,
      rowName: row?.name ?? c.track,
      rowKind: kind,
      section,
      start: c.start,
      end: c.end,
      enabled: c.enabled !== false,
      text: section === 'text' || c.text !== undefined ? clipText(c, spec, words) : null,
    });
  }

  // the music of the plan
  const music = plan.music?.file;
  if (typeof music === 'string' && music.trim()) {
    const end = plan.effects.reduce((m, c) => Math.max(m, c.end), 0);
    const f = file(music);
    f.kind = 'audio';
    f.muted = !!plan.tracks?.music?.mute;
    use(f, { clipId: null, fx: 'music', label: 'Music', start: 0, end, enabled: !f.muted, role: 'music' }, null);
  }
  // uploaded files no clip uses
  for (const a of assets) file(a.path);

  const bin: Bin = { video: [], audio: [], image: [], other: [], text: [], effects: [], transitions: [], grade: [] };
  if (main) bin.video.push(main);
  const rest = [...files.values()];
  for (const f of rest) {
    f.unused = !f.uses.length && !!f.asset;
    f.uses.sort((a, b) => a.start - b.start);
  }
  // used first (by where they first appear), then the unused ones
  rest.sort((a, b) => Number(a.unused) - Number(b.unused) || (a.uses[0]?.start ?? 0) - (b.uses[0]?.start ?? 0) || a.name.localeCompare(b.name));
  for (const f of rest) {
    if (f.kind === 'video') bin.video.push(f);
    else if (f.kind === 'audio') bin.audio.push(f);
    else if (f.kind === 'image') bin.image.push(f);
    else bin.other.push(f);
  }
  // effects by row (top row first, as in the timeline), everything else in time order
  const rowIdx = new Map(planRows(plan).map((r, i) => [r.id, i]));
  const ri = (c: BinClip) => (c.section === 'effects' ? (rowIdx.get(c.track) ?? 99) : 0);
  clips.sort((a, b) => ri(a) - ri(b) || a.start - b.start || a.end - b.end);
  for (const c of clips) bin[c.section].push(c);
  return bin;
}

/** the bin narrowed to what matches a search (name, path, text, effect, row) */
export function filterBin(bin: Bin, query: string): Bin {
  const q = query.trim().toLowerCase();
  if (!q) return bin;
  const f = (x: BinFile) => `${x.name} ${x.path} ${x.kind} ${x.unused ? 'unused' : ''} ${x.uses.map((u) => `${u.label} ${u.fx}`).join(' ')}`.toLowerCase().includes(q);
  const c = (x: BinClip) => `${x.label} ${x.effect} ${x.fx} ${x.rowName} ${x.text ?? ''}`.toLowerCase().includes(q);
  return {
    video: bin.video.filter(f),
    audio: bin.audio.filter(f),
    image: bin.image.filter(f),
    other: bin.other.filter(f),
    text: bin.text.filter(c),
    effects: bin.effects.filter(c),
    transitions: bin.transitions.filter(c),
    grade: bin.grade.filter(c),
  };
}

export const binCount = (b: Bin): number =>
  b.video.length + b.audio.length + b.image.length + b.other.length + b.text.length + b.effects.length + b.transitions.length + b.grade.length;

/** seconds as the bin writes them: 10.7 s, 1:02.5 */
export function fmtSec(t: number): string {
  if (!Number.isFinite(t)) return '-';
  if (t < 60) return `${(Math.round(t * 10) / 10).toFixed(1)} s`;
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(1).padStart(4, '0')}`;
}

/** "used in 3 clips: 10.7 s, 14.5 s, 29.2 s" */
export function usageLine(f: BinFile, max = 4): string {
  const u = f.uses;
  if (f.main) {
    const frames = u.reduce((n, x) => n + x.ats.length, 0);
    return frames ? `main video - ${frames} frame${frames === 1 ? '' : 's'} used in ${u.length} clip${u.length === 1 ? '' : 's'}` : 'main video';
  }
  if (!u.length) return f.unused ? 'unused' : 'not used';
  if (u.length === 1 && u[0].role === 'music') return f.muted ? 'music (muted)' : 'music';
  const times = u.slice(0, max).map((x) => fmtSec(x.start)).join(', ');
  return `used in ${u.length} clip${u.length === 1 ? '' : 's'}: ${times}${u.length > max ? `, +${u.length - max}` : ''}`;
}

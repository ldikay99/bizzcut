// Row kinds (CONTRACT "Rows"). A row id is an original row (its kind: `overlay`) or an added one (`overlay-2`,
// `video-2`): the kind is always readable from the id, so every lookup here works without the plan.
import type { EffectSpec, TrackId, TrackKind } from '../api/types';

export interface TrackDef {
  id: TrackKind;
  label: string;
  color: string;
  /** clips in an exclusive row may not overlap (camera moves, captions, transitions). */
  exclusive: boolean;
  /** clips can be dragged between rows of the same group; rows are reordered inside their group. */
  group: string;
  /** render order of the group (render.py LANE_ORDER): camera, grade, video rows, layers, transitions */
  level: number;
  /** rows of this kind can be added (transitions: one per cut, so one row) */
  multi: boolean;
}

export const TRACKS: TrackDef[] = [
  { id: 'camera', label: 'Camera', color: '#5b8cff', exclusive: true, group: 'camera', level: 0, multi: true },
  { id: 'overlay', label: 'Overlay', color: '#b07cff', exclusive: false, group: 'layers', level: 5, multi: true },
  { id: 'text', label: 'Text', color: '#ff8a5b', exclusive: false, group: 'layers', level: 5, multi: true },
  { id: 'captions', label: 'Captions', color: '#ffd60a', exclusive: true, group: 'layers', level: 5, multi: true },
  { id: 'transitions', label: 'Transitions', color: '#2fd3c4', exclusive: true, group: 'transitions', level: 9, multi: false },
  { id: 'grade', label: 'Grade', color: '#ff5b9a', exclusive: false, group: 'grade', level: 1, multi: true },
  { id: 'video', label: 'Video', color: '#4fb3ff', exclusive: false, group: 'video', level: 3, multi: true },
  { id: 'audio', label: 'Audio', color: '#59d66b', exclusive: false, group: 'audio', level: 5, multi: true },
];

/** kinds that have an original row in every plan (video rows are all added: V1 is the footage itself) */
export const BASE_KINDS: TrackKind[] = ['camera', 'overlay', 'text', 'captions', 'transitions', 'grade', 'audio'];

export const TRACK_BY_ID: Record<TrackKind, TrackDef> = Object.fromEntries(TRACKS.map((t) => [t.id, t])) as Record<
  TrackKind,
  TrackDef
>;

const ROW_RE = /^(camera|overlay|text|captions|transitions|grade|audio|video)(?:-([1-9]\d{0,3}))?$/;

/** The kind of a row id, or null when the id is not a row (`voice`, `music`, junk). `video` alone is not a row. */
export function kindOf(row: unknown): TrackKind | null {
  if (typeof row !== 'string') return null;
  const m = ROW_RE.exec(row);
  if (!m) return null;
  const kind = m[1] as TrackKind;
  if (m[2] === undefined) return kind === 'video' ? null : kind;
  return Number(m[2]) >= 2 ? kind : null;
}

/** The number of an added row (`overlay-3` -> 3); original rows are 1. */
export function rowNumber(row: TrackId): number {
  const m = ROW_RE.exec(row);
  return m?.[2] ? Number(m[2]) : 1;
}

/** The kind definition of a row (unknown ids read as overlay, like the engine). */
export function trackDef(row: TrackId): TrackDef {
  return TRACK_BY_ID[kindOf(row) ?? 'overlay'];
}

export function isKind(x: unknown): x is TrackKind {
  return typeof x === 'string' && x in TRACK_BY_ID;
}

export function isTrackId(x: unknown): x is TrackId {
  return kindOf(x) !== null;
}

/** A clip may sit on a row of another kind of the same group (a title on an overlay row, a sticker on Text 2). */
export function canMoveToTrack(from: TrackId, to: TrackId): boolean {
  if (from === to) return true;
  const a = kindOf(from);
  const b = kindOf(to);
  return !!a && !!b && TRACK_BY_ID[a].group === TRACK_BY_ID[b].group;
}

/** Category -> default lane, for effects the catalog does not place explicitly. */
const CATEGORY_TRACK: Record<string, TrackKind> = {
  camera: 'camera',
  transition: 'transitions',
  captions: 'captions',
  grade: 'grade',
  text: 'text',
  audio: 'audio',
};

/** Row kind for an effect: catalog track, else from category, else overlay. Its original row has the same id. */
export function trackForFx(fx: string, catalog: Map<string, EffectSpec> | undefined): TrackKind {
  const spec = catalog?.get(fx);
  if (spec && isKind(spec.track)) return spec.track;
  if (spec && CATEGORY_TRACK[spec.category]) return CATEGORY_TRACK[spec.category];
  return 'overlay';
}

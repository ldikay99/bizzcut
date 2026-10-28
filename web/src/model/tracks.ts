import type { EffectSpec, TrackId } from '../api/types';

export interface TrackDef {
  id: TrackId;
  label: string;
  color: string;
  /** clips in an exclusive lane may not overlap (camera moves, captions, transitions). */
  exclusive: boolean;
  /** clips can be dragged between lanes of the same group. */
  group: string;
}

export const TRACKS: TrackDef[] = [
  { id: 'camera', label: 'Camera', color: '#5b8cff', exclusive: true, group: 'camera' },
  { id: 'overlay', label: 'Overlay', color: '#b07cff', exclusive: false, group: 'layers' },
  { id: 'text', label: 'Text', color: '#ff8a5b', exclusive: false, group: 'layers' },
  { id: 'captions', label: 'Captions', color: '#ffd60a', exclusive: true, group: 'layers' },
  { id: 'transitions', label: 'Transitions', color: '#2fd3c4', exclusive: true, group: 'transitions' },
  { id: 'grade', label: 'Grade', color: '#ff5b9a', exclusive: false, group: 'grade' },
  { id: 'audio', label: 'Audio', color: '#59d66b', exclusive: false, group: 'audio' },
];

export const TRACK_BY_ID: Record<TrackId, TrackDef> = Object.fromEntries(TRACKS.map((t) => [t.id, t])) as Record<
  TrackId,
  TrackDef
>;

export function isTrackId(x: unknown): x is TrackId {
  return typeof x === 'string' && x in TRACK_BY_ID;
}

export function canMoveToTrack(from: TrackId, to: TrackId): boolean {
  return from === to || TRACK_BY_ID[from].group === TRACK_BY_ID[to].group;
}

/** Category -> default lane, for effects the catalog does not place explicitly. */
const CATEGORY_TRACK: Record<string, TrackId> = {
  camera: 'camera',
  transition: 'transitions',
  captions: 'captions',
  grade: 'grade',
  text: 'text',
  audio: 'audio',
};

/** Lane for an effect: catalog track, else from category, else overlay. */
export function trackForFx(fx: string, catalog: Map<string, EffectSpec> | undefined): TrackId {
  const spec = catalog?.get(fx);
  if (spec && isTrackId(spec.track)) return spec.track;
  if (spec && CATEGORY_TRACK[spec.category]) return CATEGORY_TRACK[spec.category];
  return 'overlay';
}

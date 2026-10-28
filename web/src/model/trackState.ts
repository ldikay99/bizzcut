// Lane switches (CONTRACT "Tracks: mute / solo / lock / hide"): `plan.tracks = {<lane>: {mute, solo, lock, hidden,
// gain_db}}`. Same rules as the engine: a clip renders when its lane is not muted, not hidden, and - when any lane
// is soloed - its lane is soloed. Audio lanes (voice / music / sfx) use mute and gain_db. `lock` is UI-only.
import type { Plan, TrackId } from '../api/types';
import { TRACKS } from './tracks';

export type AudioLane = 'voice' | 'music' | 'sfx';
export type LaneKey = TrackId | AudioLane;
export const AUDIO_LANES: AudioLane[] = ['voice', 'music', 'sfx'];

export interface TrackFlags {
  mute?: boolean;
  solo?: boolean;
  lock?: boolean;
  hidden?: boolean;
  gain_db?: number;
}

export interface TrackState {
  muted: boolean;
  soloed: boolean;
  locked: boolean;
  hidden: boolean;
  gainDb: number;
  /** false: the lane's clips are not rendered (muted, hidden, or another lane is soloed) */
  visible: boolean;
}

const on = (v: unknown) => v === true || v === 1 || ['1', 'true', 'yes'].includes(String(v).toLowerCase());

export function getTrackFlags(plan: Plan): Record<string, TrackFlags> {
  const t = plan.tracks;
  return t && typeof t === 'object' && !Array.isArray(t) ? (t as Record<string, TrackFlags>) : {};
}

export function trackStates(plan: Plan): Record<string, TrackState> {
  const flags = getTrackFlags(plan);
  const soloSet = new Set(Object.entries(flags).filter(([, f]) => f && on(f.solo)).map(([k]) => k));
  const out: Record<string, TrackState> = {};
  for (const k of [...TRACKS.map((t) => t.id as string), ...AUDIO_LANES]) {
    const f = flags[k] ?? {};
    const muted = on(f.mute);
    const hidden = on(f.hidden);
    const soloed = on(f.solo);
    out[k] = {
      muted,
      soloed,
      hidden,
      locked: on(f.lock),
      gainDb: Number(f.gain_db ?? 0) || 0,
      visible: !muted && !hidden && (!soloSet.size || soloSet.has(k)),
    };
  }
  return out;
}

/** Set / clear lane switches; empty lane entries (and an empty `tracks`) are dropped from the plan. */
export function setTrackFlags(plan: Plan, lane: LaneKey, patch: TrackFlags): Plan {
  const all = { ...getTrackFlags(plan) };
  const cur: TrackFlags = { ...(all[lane] ?? {}), ...patch };
  for (const k of Object.keys(cur) as (keyof TrackFlags)[]) {
    if (cur[k] === false || cur[k] === undefined || (k === 'gain_db' && !cur[k])) delete cur[k];
  }
  if (Object.keys(cur).length) all[lane] = cur;
  else delete all[lane];
  const next: Plan = { ...plan };
  if (Object.keys(all).length) next.tracks = all;
  else delete next.tracks;
  return next;
}

export function isLocked(plan: Plan, lane: string): boolean {
  return on(getTrackFlags(plan)[lane]?.lock);
}

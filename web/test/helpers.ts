import type { Clip, EffectSpec, Plan, TrackId } from '../src/api/types';
import { effects } from '../src/mock/fixtures/catalog';
import type { OpsContext } from '../src/model/ops';

export const catalog = new Map<string, EffectSpec>(effects.map((e) => [e.name, e]));

export function clip(id: string, track: TrackId, start: number, end: number, extra: Partial<Clip> = {}): Clip {
  return { id, track, fx: extra.fx ?? (track === 'camera' ? 'lean-in' : track === 'transitions' ? 'whip' : track === 'captions' ? 'captions' : 'orbit'), start, end, enabled: true, ...extra } as Clip;
}

export function plan(...clips: Clip[]): Plan {
  return { version: 2, effects: clips };
}

export const ctx: OpsContext = { catalog, duration: 60, fps: 30 };

export function get(p: Plan, id: string): Clip {
  const c = p.effects.find((x) => x.id === id);
  if (!c) throw new Error(`no clip ${id}`);
  return c;
}

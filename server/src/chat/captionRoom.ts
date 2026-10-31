// Captions make room for a new text or graphic, inside the same edit batch (so it stays one undo step). The rule is
// the user's ("captions only where nothing else is on screen"); a model juggling caption trims by hand gets the
// arithmetic wrong (zero-length clips, captions added where there were none, captions removed by mistake), so the
// chat leaves it to this: an edit_clips batch that adds or moves a text / overlay clip gets ops that trim, split or
// remove the captions clips under it, and captions the batch adds skip the graphics already there.
import { CLIP_KEYS, isUiKey } from '../services/plan.js';
import { kindOf } from '../services/rows.js';

export interface RoomClip {
  id: string;
  fx: string;
  start: number;
  end: number;
  track?: string;
  enabled?: boolean;
  [k: string]: unknown;
}
type Op = Record<string, unknown>;
type Span = [number, number];

/** Shortest captions piece kept (shorter leftovers are dropped). */
export const MIN_PIECE = 0.8;
const round = (t: number) => Math.round(t * 1000) / 1000;
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** [start, end] minus every span, pieces shorter than MIN_PIECE dropped. */
export function subtract(span: Span, cuts: Span[]): Span[] {
  let pieces: Span[] = [span];
  for (const [a, b] of cuts) {
    const next: Span[] = [];
    for (const [s, e] of pieces) {
      if (b <= s || a >= e) next.push([s, e]);
      else {
        if (a > s) next.push([s, a]);
        if (b < e) next.push([b, e]);
      }
    }
    pieces = next;
  }
  return pieces.filter(([s, e]) => e - s >= MIN_PIECE).map(([s, e]) => [round(s), round(e)]);
}

/**
 * The ops with the captions moves they need. `lane` gives the row kind an effect draws on (its catalog track, or
 * the row the op / clip names); `defaultDur` the length an add op without `end` gets.
 */
export function makeRoomForCaptions(plan: { effects: RoomClip[] }, ops: Op[], lane: (fx: string, track?: unknown) => string | null, defaultDur: (fx: string) => number): Op[] {
  const byId = new Map(plan.effects.map((c) => [c.id, c]));
  const graphic = (k: string | null) => k === 'text' || k === 'overlay';
  const touched = new Set(ops.map((o) => o.clipId).filter((x): x is string => typeof x === 'string'));
  const fresh: Span[] = [];
  for (const o of ops) {
    if (o.track === 'new') continue;
    if (o.op === 'add' && typeof o.fx === 'string' && graphic(lane(o.fx, o.track))) {
      const s = num(o.start);
      if (s === undefined) continue;
      fresh.push([s, num(o.end) ?? s + defaultDur(o.fx)]);
    } else if ((o.op === 'update' || o.op === 'move') && typeof o.clipId === 'string') {
      const c = byId.get(o.clipId);
      if (!c || c.enabled === false || !graphic(lane(c.fx, c.track))) continue;
      const s = num(o.start) ?? c.start;
      const e = num(o.end) ?? (o.op === 'move' && num(o.start) !== undefined ? s + (c.end - c.start) : c.end);
      if (s !== c.start || e !== c.end || o.op === 'update') fresh.push([s, e]);
    }
  }
  const standing: Span[] = plan.effects.filter((c) => c.enabled !== false && !touched.has(c.id) && graphic(lane(c.fx, c.track))).map((c) => [c.start, c.end]);
  const out: Op[] = [];
  // captions added by this batch skip every graphic
  for (const o of ops) {
    if (o.op !== 'add' || o.fx !== 'captions' || o.track === 'new') {
      out.push(o);
      continue;
    }
    const s = num(o.start);
    const e = num(o.end);
    if (s === undefined || e === undefined) {
      out.push(o);
      continue;
    }
    const pieces = subtract([s, e], [...standing, ...fresh]);
    pieces.forEach(([ps, pe], i) => out.push({ ...o, start: ps, end: pe, ...(i > 0 ? { ref: undefined } : {}) }));
  }
  if (!fresh.length) return out;
  // captions already there make room for the graphics this batch adds or moves
  for (const c of plan.effects) {
    if (c.fx !== 'captions' || c.enabled === false || touched.has(c.id)) continue;
    const pieces = subtract([c.start, c.end], fresh);
    if (pieces.length === 1 && pieces[0]![0] === round(c.start) && pieces[0]![1] === round(c.end)) continue;
    if (!pieces.length) {
      out.push({ op: 'remove', clipId: c.id });
      continue;
    }
    out.push({ op: 'update', clipId: c.id, start: pieces[0]![0], end: pieces[0]![1] });
    const params = Object.fromEntries(Object.entries(c).filter(([k]) => !CLIP_KEYS.has(k) && !isUiKey(k) && k !== 'keyframes'));
    for (const [ps, pe] of pieces.slice(1)) out.push({ op: 'add', fx: 'captions', start: ps, end: pe, ...(c.track ? { track: c.track } : {}), params });
  }
  return out;
}

/** The row kind of an effect: the row the clip / op names, else the catalog track of the effect. */
export function laneOf(tracks: Map<string, string>) {
  return (fx: string, track?: unknown): string | null => kindOf(track) ?? kindOf(tracks.get(fx)) ?? null;
}

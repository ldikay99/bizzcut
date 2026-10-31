// Editing rules the chat's edits must follow, applied to every edit_clips batch before it runs (chat/tools.ts):
//  - a camera move (zoom-point, punch-in, lean-in, slow-push, ken-burns, pan...) lives inside ONE shot: it never
//    crosses a cut, never sits on one and keeps CUT_MARGIN from both ends of its shot. A move that breaks this is
//    moved inside the shot it overlaps most (same length when it fits), and the answer says so;
//  - a transition goes only on a cut: its `at` snaps to the nearest cut within SNAP s, else the batch is refused with
//    the list of cuts.
// Pure functions over the ops, the plan and the bounds (chat/analysis.ts), so they are tested without a server.
import { CUT_MARGIN, cameraWindow, type Bounds, type Shot } from './analysis.js';

/** A transition this close to a cut (s) is put exactly on it. */
export const SNAP = 0.6;
/** Shortest camera move kept (s). */
const MIN_MOVE = 0.6;
/** Longest camera move (s), except the slow drifts made to last (ken-burns, pan, handheld). */
export const MAX_MOVE = 5;
const SLOW = new Set(['ken-burns', 'pan', 'handheld', 'locked-on']);

export interface FxKinds {
  camera: Set<string>;
  transition: Set<string>;
  /** graphics on screen: the text and overlay rows (never two at once) */
  graphic?: Set<string>;
}

/** Camera moves and transitions of the catalog. */
export function fxKinds(effects: { name: string; track?: unknown; category?: unknown }[]): FxKinds {
  const camera = new Set<string>();
  const transition = new Set<string>();
  const graphic = new Set<string>();
  for (const e of effects) {
    const track = String(e.track ?? '');
    const cat = String(e.category ?? '');
    if (track === 'transitions' || cat === 'transition') transition.add(e.name);
    else if (track === 'camera' && cat === 'camera') camera.add(e.name);
    else if ((track === 'text' || track === 'overlay') && cat !== 'grade') graphic.add(e.name);
  }
  return { camera, transition, graphic };
}

type Op = Record<string, unknown>;
interface PlanClip {
  id: string;
  fx: string;
  start: number;
  end: number;
  enabled?: boolean;
  params?: unknown;
  [k: string]: unknown;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
const r2 = (x: number) => Math.round(x * 100) / 100;
const f2 = (x: number) => x.toFixed(2);

/** The shot a stretch overlaps most. */
function mainShot(shots: Shot[], s: number, e: number): Shot | null {
  let best: Shot | null = null;
  let most = -1;
  for (const sh of shots) {
    const o = Math.min(e, sh.end) - Math.max(s, sh.start);
    if (o > most) (most = o), (best = sh);
  }
  return best;
}

/** Cuts a camera move at s-e crosses or comes closer to than the margin. */
export function cutsHit(cuts: number[], s: number, e: number): number[] {
  return cuts.filter((c) => c > s - CUT_MARGIN + 1e-6 && c < e + CUT_MARGIN - 1e-6);
}

/** A camera move at s-e placed inside one shot: null when it already is, else its new times (or why it cannot be). */
export function fitCameraMove(b: Bounds, s: number, e: number): { start: number; end: number; shot: Shot } | { error: string } | null {
  if (!cutsHit(b.cuts, s, e).length) return null;
  const shot = mainShot(b.shots, s, e);
  const w = shot ? cameraWindow(shot, b.duration) : null;
  if (!shot || !w) return { error: `a camera move at ${f2(s)}-${f2(e)} s would cross a cut and its shot${shot ? ` (${f2(shot.start)}-${f2(shot.end)} s)` : ''} is too short for one: put it in another shot` };
  const len = Math.min(Math.max(e - s, MIN_MOVE), w[1] - w[0]);
  const start = Math.min(Math.max(s, w[0]), w[1] - len);
  return { start: r2(start), end: r2(start + len), shot };
}

/** Two graphics may share the screen this long (s): a pop-out and a pop-in. */
const OVERLAP_OK = 0.3;

/** A clip in a few words for a rule message. */
function named(c: { fx: string; start: number; end: number; text?: unknown }): string {
  return `${c.fx}${typeof c.text === 'string' && c.text ? ` "${c.text.slice(0, 30)}"` : ''} ${f2(c.start)}-${f2(c.end)} s`;
}

/**
 * Graphics the batch puts on screen together with another graphic (each pair once): the plan after the batch, only
 * pairs where the batch added or moved at least one of the two.
 */
export function graphicOverlaps(ops: Op[], plan: { effects?: PlanClip[] } | null, kinds: FxKinds): string[] {
  const g = kinds.graphic;
  if (!g?.size) return [];
  type C = { key: string; fx: string; start: number; end: number; text?: unknown; touched: boolean };
  const clips = new Map<string, C>();
  for (const c of plan?.effects ?? []) {
    if (c.enabled === false || !g.has(c.fx)) continue;
    const prm = (c.params && typeof c.params === 'object' ? c.params : c) as Record<string, unknown>;
    clips.set(c.id, { key: c.id, fx: c.fx, start: c.start, end: c.end, text: prm.text, touched: false });
  }
  ops.forEach((o, i) => {
    const op = String(o.op ?? '');
    const id = typeof o.clipId === 'string' ? o.clipId : '';
    if (op === 'remove') clips.delete(id);
    else if (op === 'add' && g.has(String(o.fx ?? ''))) {
      const s = num(o.start);
      const e = num(o.end);
      const prm = (o.params && typeof o.params === 'object' ? o.params : {}) as Record<string, unknown>;
      if (s !== null && e !== null) clips.set(`new${i}`, { key: `new${i}`, fx: String(o.fx), start: s, end: e, text: prm.text, touched: true });
    } else if ((op === 'move' || op === 'update') && clips.has(id)) {
      const c = clips.get(id)!;
      const s = num(o.start);
      const e = num(o.end);
      if (s !== null || e !== null) clips.set(id, { ...c, start: s ?? c.start, end: e ?? c.end, touched: true });
    } else if (op === 'swap' && clips.has(id) && !g.has(String(o.fx ?? ''))) clips.delete(id);
  });
  const list = [...clips.values()].sort((a, b) => a.start - b.start);
  const out: string[] = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length && list[j]!.start < list[i]!.end; j++) {
      const a = list[i]!;
      const b = list[j]!;
      if (!a.touched && !b.touched) continue;
      if (Math.min(a.end, b.end) - Math.max(a.start, b.start) > OVERLAP_OK) out.push(`${named(a)} and ${named(b)} are on screen together`);
    }
  }
  return out;
}

export interface RuleOutcome {
  ops: Op[];
  /** what was changed to follow the rules (told to the model in the answer) */
  fixed: string[];
  /** ops that cannot follow the rules: the batch is not run */
  errors: string[];
}

/**
 * Apply the rules to an edit_clips batch. `plan` is the clips there now (for update / move / swap ops that keep the
 * clip's own times or effect).
 */
export function applyRules(ops: Op[], plan: { effects?: PlanClip[] } | null, b: Bounds, kinds: FxKinds): RuleOutcome {
  const fixed: string[] = [];
  const errors: string[] = [];
  const byId = new Map((plan?.effects ?? []).map((c) => [c.id, c]));
  // cuts that keep a transition after this batch (the plan's, minus the ones the batch removes, moves or swaps)
  const touched = new Set(ops.map((o) => (o && typeof o === 'object' && typeof o.clipId === 'string' && o.op !== 'preset' ? o.clipId : '')).filter(Boolean));
  const onCut = new Set<number>();
  for (const c of plan?.effects ?? []) {
    if (!kinds.transition.has(c.fx) || c.enabled === false || touched.has(c.id)) continue;
    const at = num((c.params && typeof c.params === 'object' ? (c.params as Record<string, unknown>).at : undefined) ?? c.at) ?? (c.start + c.end) / 2;
    const near = b.editCuts.find((x) => Math.abs(x - at) <= SNAP);
    if (near !== undefined) onCut.add(near);
  }
  const out = ops.map((raw, i) => {
    if (!raw || typeof raw !== 'object') return raw;
    const o: Op = { ...raw };
    const op = String(o.op ?? '');
    if (!['add', 'update', 'move', 'swap'].includes(op)) return o;
    const cur = typeof o.clipId === 'string' ? byId.get(o.clipId) : undefined;
    const fx = String((op === 'add' || op === 'swap' ? o.fx : cur?.fx) ?? cur?.fx ?? '');
    const timed = op === 'add' || num(o.start) !== null || num(o.end) !== null || op === 'swap';
    if (!timed || !fx) return o;
    const s = num(o.start) ?? cur?.start ?? null;
    const e = num(o.end) ?? cur?.end ?? null;
    if (s === null || e === null) return o;
    if (kinds.camera.has(fx)) {
      // a move longer than MAX_MOVE reads as a slow drift, not a move: it keeps its start and ends sooner
      let end = e;
      if (e - s > MAX_MOVE && !SLOW.has(fx)) {
        end = r2(s + MAX_MOVE);
        fixed.push(`${fx} ${f2(s)}-${f2(e)} s was longer than ${MAX_MOVE} s: now ${f2(s)}-${f2(end)} s`);
      }
      const f = fitCameraMove(b, s, end);
      if (!f) return end === e ? o : op === 'swap' ? [o, { op: 'move', clipId: o.clipId, start: s, end }] : { ...o, start: s, end };
      if ('error' in f) {
        errors.push(`ops[${i}] ${fx}: ${f.error}`);
        return o;
      }
      fixed.push(`${fx} ${f2(s)}-${f2(end)} s crossed or touched a cut: moved to ${f2(f.start)}-${f2(f.end)} s, inside shot ${f.shot.n} (${f2(f.shot.start)}-${f2(f.shot.end)} s)`);
      if (op === 'swap') return [o, { op: 'move', clipId: o.clipId, start: f.start, end: f.end }];
      return { ...o, start: f.start, end: f.end };
    }
    if (kinds.transition.has(fx) && op !== 'swap') {
      if (!b.editCuts.length) {
        errors.push(`ops[${i}] ${fx}: this edit has no cut between two pieces, so it takes no transition (say so to the user)`);
        return o;
      }
      const params = (o.params && typeof o.params === 'object' ? { ...(o.params as Record<string, unknown>) } : {}) as Record<string, unknown>;
      const curParams = (cur?.params && typeof cur.params === 'object' ? cur.params : cur ?? {}) as Record<string, unknown>;
      const at = num(params.at) ?? num(curParams.at) ?? (s + e) / 2;
      const near = b.editCuts.reduce((a, c) => (Math.abs(c - at) < Math.abs(a - at) ? c : a), b.editCuts[0]!);
      if (Math.abs(near - at) > SNAP) {
        const camera = b.cuts.some((c) => Math.abs(c - at) <= SNAP);
        errors.push(
          `ops[${i}] ${fx}: no cut of the edit at ${f2(at)} s${camera ? ' (there is a camera change recorded inside one piece of the video there: a transition cannot go on it)' : ''}; transitions go only on: ${b.editCuts.map(f2).join(', ')} s`,
        );
        return o;
      }
      if (onCut.has(near)) {
        errors.push(`ops[${i}] ${fx}: the cut at ${f2(near)} s already has a transition: one transition per cut (swap or remove the other)`);
        return o;
      }
      onCut.add(near);
      const len = Math.max(0.2, Math.min(e - s, 1.2));
      const start = r2(Math.max(0, near - len / 2));
      if (Math.abs(near - at) > 0.02 || Math.abs(start - s) > 0.02) fixed.push(`${fx} put exactly on the cut at ${f2(near)} s`);
      params.at = near;
      return { ...o, start, end: r2(start + len), params };
    }
    return o;
  });
  const flat = out.flat() as Op[];
  const both = graphicOverlaps(flat, plan, kinds);
  if (both.length) errors.push(`one graphic at a time: ${both.join('; ')}. Move or shorten one (leave about 1 s clean between graphics), or remove one`);
  return { ops: flat, fixed, errors };
}

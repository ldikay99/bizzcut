// Editor actions that had no tool of their own: the framing of the whole video (the video-piece inspector and a drag
// of the background on the player, plan.framing), correcting single caption words (the transcript panel), and
// duplicating clips (Ctrl+D / Alt+drag / copy + paste). Each call is one validated revision (one undo step).
import type { Clip, Word } from '../types.js';
import { HttpError } from '../types.js';
import { applyEdits, type EditOp, type EditOptions } from './assist.js';
import { didYouMean, num, type Problem } from './fxcheck.js';
import { CLIP_KEYS } from './plan.js';
import type { Studio } from './studio.js';

const fail = (errors: Problem[]) =>
  new HttpError(400, `${errors.length} problem${errors.length === 1 ? '' : 's'}, nothing was saved:\n${errors.map((e) => `${e.path}: ${e.msg}${e.hint ? ` -> ${e.hint}` : ''}`).join('\n')}`, { errors });
const r4 = (n: number) => Math.round(n * 10000) / 10000;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// ---------------------------------------------------------------------------------------------------------------
// framing
// ---------------------------------------------------------------------------------------------------------------

export interface FramingPatch {
  zoom?: number;
  x?: number;
  y?: number;
  reset?: boolean;
}

/**
 * plan.framing {zoom, x, y} (docs/CONTRACT.md "Stage transforms"): the base video scaled by zoom (0.1-8) about the
 * frame centre, then moved by x / y fractions of the frame (+ = right / down), before every effect. Only the given
 * keys change; reset (or zoom 1, x 0, y 0) removes it.
 */
export async function setFraming(studio: Studio, id: string, patch: FramingPatch, baseRev?: number | null) {
  const errors: Problem[] = [];
  const warnings: Problem[] = [];
  const ref = await studio.projects.resolve(id);
  const plan = await studio.projects.readPlan(ref);
  const cur = isObj(plan.framing) ? (plan.framing as Record<string, unknown>) : {};
  let next: { zoom: number; x: number; y: number } | null = null;
  if (!patch.reset) {
    const z = patch.zoom ?? num(cur.zoom) ?? 1;
    const x = patch.x ?? num(cur.x) ?? 0;
    const y = patch.y ?? num(cur.y) ?? 0;
    if (!Number.isFinite(z) || z < 0.1 || z > 8) errors.push({ path: 'zoom', msg: `zoom = ${z} is out of range: allowed 0.1 to 8 (1 = as shot, 1.2 = 20 % closer, below 1 shrinks the video over black)` });
    for (const [k, v] of [['x', x], ['y', y]] as const) {
      if (!Number.isFinite(v) || Math.abs(v) > 2) errors.push({ path: k, msg: `${k} = ${v} is out of range: allowed -2 to 2 (fractions of the frame, + = ${k === 'x' ? 'right' : 'down'})` });
    }
    if (patch.zoom === undefined && patch.x === undefined && patch.y === undefined) errors.push({ path: '', msg: 'give zoom, x and / or y, or reset: true' });
    if (!errors.length) {
      const lim = (z - 1) / 2;
      if (z >= 1 && (Math.abs(x) > lim + 1e-6 || Math.abs(y) > lim + 1e-6)) {
        warnings.push({ path: 'x', msg: `with zoom ${z} a move beyond ${r4(lim)} shows black at the edge (the editor keeps |x|, |y| <= (zoom - 1) / 2)`, hint: `zoom in more, or keep x and y within +-${r4(lim)}` });
      }
      next = Math.abs(z - 1) < 1e-6 && Math.abs(x) < 1e-6 && Math.abs(y) < 1e-6 ? null : { zoom: r4(z), x: r4(x), y: r4(y) };
    }
  }
  if (errors.length) throw fail(errors);
  const saved = await studio.projects.updatePlan(
    ref,
    (p) => {
      if (next) p.framing = next;
      else delete p.framing;
    },
    next ? `Framing: zoom ${next.zoom}, x ${next.x}, y ${next.y}` : 'Framing reset',
    baseRev,
  );
  return { rev: saved.rev, framing: saved.plan.framing ?? null, warnings };
}

// ---------------------------------------------------------------------------------------------------------------
// caption words
// ---------------------------------------------------------------------------------------------------------------

export interface WordChange {
  /** index in get_transcript's words (0-based) */
  index: number;
  w?: string;
  s?: number;
  e?: number;
  remove?: boolean;
}

/** Correct some caption words (text and / or timing) without sending the whole list. One words revision. */
export async function editWords(studio: Studio, id: string, changes: WordChange[], baseRev?: string | null) {
  const errors: Problem[] = [];
  const ref = await studio.projects.resolve(id);
  const { words } = await studio.projects.readWords(ref);
  if (!words.length) throw new HttpError(409, 'this project has no words yet: transcribe first (transcribe tool)');
  if (!Array.isArray(changes) || !changes.length) throw new HttpError(400, 'changes must be a non-empty list of {index, w?, s?, e?, remove?}');
  const next: (Word | null)[] = words.map((w) => ({ ...w }));
  const seen = new Set<number>();
  changes.forEach((c, i) => {
    const at = `changes[${i}]`;
    if (!Number.isInteger(c?.index) || c.index < 0 || c.index >= words.length) {
      errors.push({ path: `${at}.index`, msg: `word ${c?.index} does not exist: indexes are 0 to ${words.length - 1} (get_transcript words, or find_phrase)` });
      return;
    }
    if (seen.has(c.index)) {
      errors.push({ path: `${at}.index`, msg: `word ${c.index} is changed twice in this call` });
      return;
    }
    seen.add(c.index);
    if (c.remove) {
      next[c.index] = null;
      return;
    }
    const w = next[c.index]!;
    if (c.w !== undefined) {
      const t = typeof c.w === 'string' ? c.w.trim() : '';
      if (!t || t.length > 200) errors.push({ path: `${at}.w`, msg: 'w is the corrected word, 1 to 200 characters (remove: true deletes the word)' });
      else w.w = t;
    }
    if (c.s !== undefined) w.s = r4(Number(c.s));
    if (c.e !== undefined) w.e = r4(Number(c.e));
    if (!Number.isFinite(w.s) || !Number.isFinite(w.e) || w.s < 0 || w.e <= w.s) errors.push({ path: at, msg: `word "${w.w}": s (${w.s}) must be >= 0 and before e (${w.e}), edit-time seconds` });
    if (c.w === undefined && c.s === undefined && c.e === undefined) errors.push({ path: at, msg: 'give w, s, e or remove: true' });
  });
  if (errors.length) throw fail(errors);
  const list = next.filter((w): w is Word => !!w).sort((a, b) => a.s - b.s);
  const r = await studio.setWords(id, list, baseRev, { summary: `Words corrected: ${changes.length}`, source: 'ai' });
  return { ...r, changed: changes.length };
}

// ---------------------------------------------------------------------------------------------------------------
// duplicate clips
// ---------------------------------------------------------------------------------------------------------------

export interface DuplicateRequest {
  clipIds: string[];
  /** where the first copy starts (edit time); the others keep their distances. Default: right after the last clip */
  at?: number;
  /** shift every copy by this many seconds instead of `at` */
  offset?: number;
  /** "same" (default) = the row of each clip; "new" = a new row on top of each clip's group */
  track?: 'same' | 'new';
  dry_run?: boolean;
  base_rev?: number | null;
  media?: EditOptions['media'];
}

/** Copy clips (every param, keyframes and name included) to another time, like Ctrl+D or copy + paste. */
export async function duplicateClips(studio: Studio, id: string, req: DuplicateRequest) {
  const plan = await studio.getPlan(id);
  const errors: Problem[] = [];
  if (!Array.isArray(req.clipIds) || !req.clipIds.length) throw new HttpError(400, 'clipIds must list the clips to duplicate (get_plan ids)');
  const clips: Clip[] = [];
  for (const cid of req.clipIds) {
    const c = plan.effects.find((x) => x.id === cid);
    if (!c) {
      const near = didYouMean(cid, plan.effects.map((x) => x.id));
      errors.push({ path: 'clipIds', msg: `clip ${cid} not found${near.length ? ` - did you mean ${near.join(' or ')}?` : ''}` });
    } else clips.push(c);
  }
  if (req.at !== undefined && req.offset !== undefined) errors.push({ path: 'at', msg: 'give at or offset, not both' });
  if (errors.length) throw fail(errors);
  const first = Math.min(...clips.map((c) => Number(c.start)));
  const last = Math.max(...clips.map((c) => Number(c.end)));
  const shift = req.offset ?? (req.at !== undefined ? req.at - first : last - first);
  const ops: EditOp[] = [];
  clips.forEach((c, i) => {
    const params: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(c)) if (!CLIP_KEYS.has(k) && k !== '_label') params[k] = v;
    const ref = `dup${i}`;
    ops.push({ op: 'add', fx: c.fx, start: Number(c.start), end: Number(c.end), ...(req.track === 'new' ? { track: 'new' } : c.track ? { track: String(c.track) } : {}), ...(c._label ? { _label: String(c._label) } : {}), ...(c.enabled === false ? { enabled: false } : {}), params, ref } as EditOp);
    // a move shifts the absolute time params (a transition's at, times, ticks) with the clip
    if (Math.abs(shift) > 1e-6) ops.push({ op: 'move', clipId: ref, start: r4(Number(c.start) + shift) });
  });
  const r = await applyEdits(studio, id, ops, { dry_run: req.dry_run, base_rev: req.base_rev, media: req.media, summary: `Duplicated ${clips.length} clip${clips.length === 1 ? '' : 's'}${shift ? ` (+${r4(shift)} s)` : ''}` });
  const problems = (r as { errors?: Problem[] }).errors ?? [];
  if (problems.length) throw fail(problems);
  const added = r.results.filter((x) => x.action === 'added').map((x) => x.clipId);
  return { ...r, copies: clips.map((c, i) => ({ from: c.id, id: added[i] ?? null })) };
}

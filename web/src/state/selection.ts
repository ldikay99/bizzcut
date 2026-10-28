// Multi-selection of effect clips and Video pieces ("piece:3"): click / Ctrl+click / Shift+click range, and the
// commands that act on the whole selection as ONE undo step (lift, ripple delete, split).
import type { Doc } from './store';
import { getDoc, toast, useEditor } from './store';
import { clipsLabel, commit, commitPlan, describe, opsCtx, select } from './actions';
import { commitEdlChange, isPieceId, pieceId, pieceIndex } from './pieces';
import * as ops from '../model/ops';
import { deletePieces, layoutEdl, splitPiece } from '../model/edl';
import type { EdlChange } from '../model/edl';
import { rippleDeleteClips, rowRange } from '../model/tools';
import { isLocked } from '../model/trackState';

/** the last item clicked without Shift: where a Shift+click range starts */
let anchor: string | null = null;

export function setAnchor(id: string | null) {
  anchor = id;
}

export interface ClickMods {
  ctrl?: boolean;
  shift?: boolean;
}

/**
 * Selection on a click: Ctrl/Cmd toggles, Shift adds the range from the anchor on the same row (or the run of pieces),
 * a plain click selects the item unless it is already part of the selection (so a group can be dragged).
 * Returns the selection after the click.
 */
export function clickSelect(id: string, mods: ClickMods = {}): string[] {
  const sel = useEditor.getState().selection;
  if (mods.ctrl) {
    select([id], 'toggle');
    anchor = id;
    return useEditor.getState().selection;
  }
  if (mods.shift) {
    const range = rangeFrom(anchor, id);
    select(range, 'add');
    if (!anchor) anchor = id;
    return useEditor.getState().selection;
  }
  anchor = id;
  if (!sel.includes(id)) {
    select([id]);
    return [id];
  }
  return sel;
}

/** Items between the anchor and `id`: clips of one row by start time, or a run of Video pieces. */
export function rangeFrom(from: string | null, id: string): string[] {
  if (!from || from === id) return [id];
  if (isPieceId(from) !== isPieceId(id)) return [id];
  if (isPieceId(id)) {
    const a = pieceIndex(from);
    const b = pieceIndex(id);
    const out: string[] = [];
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) out.push(pieceId(i));
    return out;
  }
  return rowRange(getDoc().plan, from, id);
}

const split = (ids: string[]) => ({ clips: ids.filter((x) => !isPieceId(x)), pieces: ids.filter(isPieceId).map(pieceIndex).filter(Number.isFinite) });

/** Apply a plan change and (optionally) an edl change made on it as one history entry. */
function commitBoth(doc: Doc, plan: Doc['plan'], change: EdlChange | null, label: string, selectIds: string[]) {
  if (change && doc.edl && change.edl !== doc.edl) {
    commitEdlChange({ ...doc, plan }, change, label, { select: selectIds });
    return;
  }
  if (plan !== doc.plan) commit({ ...doc, plan }, label, { select: selectIds });
}

/**
 * Delete the selection in one step. Effect clips: `ripple` false = lift (the gap stays), true = the later clips of
 * their rows close up. Video pieces always close up (the footage has no gaps). Locked rows keep their clips.
 */
export function deleteSelection(ripple = false): boolean {
  const doc = getDoc();
  const { clips, pieces } = split(useEditor.getState().selection);
  const editable = clips.filter((id) => {
    const c = doc.plan.effects.find((x) => x.id === id);
    return c && !isLocked(doc.plan, c.track);
  });
  if (!editable.length && !pieces.length) {
    if (clips.length) toast('Those clips are on locked rows', 'error');
    return false;
  }
  if (doc.edl && pieces.length >= doc.edl.segments.length) {
    toast('Keep at least one piece of video', 'error');
    return true;
  }
  const s = useEditor.getState();
  const plan = editable.length ? (ripple ? rippleDeleteClips(doc.plan, editable, s.catalog) : ops.deleteClips(doc.plan, editable)) : doc.plan;
  const change = pieces.length && doc.edl ? deletePieces(doc.edl, pieces) : null;
  const what = [
    editable.length ? clipsLabel(editable) : '',
    pieces.length ? (pieces.length > 1 ? `${pieces.length} video pieces` : `Video piece ${pieces[0] + 1}`) : '',
  ]
    .filter(Boolean)
    .join(' and ');
  const label = `${ripple || (pieces.length && !editable.length) ? 'Ripple deleted' : 'Deleted'} ${what}${pieces.length ? ' (ripple)' : ''}`;
  commitBoth(doc, plan, change, label, []);
  return true;
}

/**
 * Split at time t in one step: the given clips and pieces, or (when none of them is under t) every clip and the
 * piece under t. Returns false when nothing was there to split.
 */
export function splitItemsAt(t: number, ids: string[] | null, label?: string): boolean {
  const doc = getDoc();
  const s = useEditor.getState();
  const pieces = doc.edl ? layoutEdl(doc.edl, s.fps) : [];
  const under = (id: string) => {
    if (isPieceId(id)) {
      const p = pieces[pieceIndex(id)];
      return !!p && p.outStart < t && p.outEnd > t;
    }
    const c = doc.plan.effects.find((x) => x.id === id);
    return !!c && c.start < t && c.end > t && !isLocked(doc.plan, c.track);
  };
  let targets = (ids ?? []).filter(under);
  if (!targets.length) {
    targets = [
      ...doc.plan.effects.filter((c) => c.start < t && c.end > t && !isLocked(doc.plan, c.track)).map((c) => c.id),
      ...pieces.filter((p) => p.outStart < t && p.outEnd > t).map((p) => pieceId(p.index)),
    ];
  }
  const { clips, pieces: pi } = split(targets);
  if (!clips.length && !pi.length) return false;
  const r = clips.length ? ops.splitClips(doc.plan, clips, t, opsCtx()) : { plan: doc.plan, ids: [] as string[] };
  let change: EdlChange | null = null;
  let newPiece: string[] = [];
  if (pi.length && doc.edl) {
    const ch = splitPiece(doc.edl, pi[0], t, s.fps);
    if (ch.edl !== doc.edl) {
      change = ch;
      newPiece = [pieceId(pi[0] + 1)];
    }
  }
  if (!r.ids.length && !change) return false;
  const n = r.ids.length + (change ? 1 : 0);
  commitBoth(doc, r.plan, change, label ?? `Split ${n === 1 && r.ids.length ? clipsLabel(clips) : n === 1 ? `Video piece ${pi[0] + 1}` : `${n} items`} at ${describe.secs(t)}`, [...r.ids, ...newPiece]);
  return true;
}

/** Ctrl+Shift+A / Esc */
export function deselect() {
  anchor = null;
  if (useEditor.getState().selection.length) useEditor.setState({ selection: [] });
}

export function selectItems(ids: string[]) {
  select(ids);
  anchor = ids[0] ?? null;
}

/** Commit a plan change on the selected clips (used by the multi-selection inspector). */
export function updateClipsParams(ids: string[], patch: Record<string, import('../api/types').ParamValue | undefined>, label: string, coalesce?: string) {
  commitPlan((p) => ids.reduce((acc, id) => ops.updateClip(acc, id, patch), p), label, { coalesce });
}

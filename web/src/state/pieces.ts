// Commands on the base Video / Voice pieces (edl.json), on rows and on lane switches (plan.tracks). EDL edits ripple
// the effects and words that sit after (or on) the changed footage, all as ONE undoable step; every row change
// (add, rename, reorder, delete with its clips) is one undoable step too.
import type { Edl, TrackId, TrackKind } from '../api/types';
import type { EdlChange } from '../model/edl';
import type { PiecePlace } from '../model/edl';
import { closeGaps, deletePieces, layoutEdl, movePiece, placePiece, rippleThrough, setPieceAudio, splitPiece, trimPiece } from '../model/edl';
import type { LaneKey, TrackFlags } from '../model/trackState';
import { setTrackFlags, trackStates } from '../model/trackState';
import { addRow, deleteRow, groupRows, moveRow, renameRow, rowById } from '../model/rows';
import { commit, commitPlan } from './actions';
import { playback } from './playback';
import type { Doc } from './store';
import { getDoc, toast, useEditor } from './store';

export const pieceId = (i: number) => `piece:${i}`;
export const isPieceId = (id: string) => id.startsWith('piece:');
export const pieceIndex = (id: string) => Number(id.slice(6));
/** the empty space before Video piece i (its gap_before), selectable like a clip: Delete closes it */
export const gapId = (i: number) => `gap:${i}`;
export const isGapId = (id: string) => id.startsWith('gap:');
export const gapIndex = (id: string) => Number(id.slice(4));
/** a footage item of the selection (a piece or a gap), not an effect clip */
export const isBaseId = (id: string) => isPieceId(id) || isGapId(id);

/** The source length (the trim limit of the last piece). */
export function sourceDuration(): number {
  const a = (useEditor.getState().project?.analysis ?? {}) as Record<string, unknown>;
  const probe = (a.probe ?? {}) as Record<string, unknown>;
  const d = Number(probe.dur ?? a.duration ?? 0);
  return Number.isFinite(d) && d > 0 ? d : 1e9;
}

/**
 * Apply an EDL change computed from `origin` (a snapshot, e.g. taken when a drag started). `ripple` (default): the
 * effects and words follow their footage. `ripple: false` (a lift, a plain trim: nothing moved in the edit): the effect
 * clips keep their times; only the words of removed footage go.
 */
export function commitEdlChange(origin: Doc, change: EdlChange, label: string, opts: { coalesce?: string; select?: string[]; ripple?: boolean } = {}) {
  if (!origin.edl || change.edl === origin.edl) return;
  const s = useEditor.getState();
  const locked = new Set(Object.entries(trackStates(origin.plan)).filter(([, st]) => st.locked).map(([k]) => k));
  const r = rippleThrough(origin.plan, origin.words, origin.edl, change, { catalog: s.catalog, lockedLanes: locked, fps: s.fps });
  const ripple = opts.ripple ?? true;
  commit({ plan: ripple ? r.plan : origin.plan, words: r.words, edl: change.edl }, label, { coalesce: opts.coalesce, select: opts.select });
  if (ripple && r.orphaned.length && !opts.coalesce) toast(`${r.orphaned.length} effect(s) sat on removed footage: kept at the cut, check them`);
}

const selectedPieces = (): number[] =>
  useEditor
    .getState()
    .selection.filter(isPieceId)
    .map(pieceIndex)
    .filter((i) => Number.isFinite(i));

/** Delete the selected pieces: a lift (a gap stays, nothing moves) or, `ripple`, the pieces after close up. */
export function deleteSelectedPieces(ripple = false): boolean {
  const doc = getDoc();
  const idx = selectedPieces();
  if (!doc.edl || !idx.length) return false;
  if (idx.length >= doc.edl.segments.length) {
    toast('Keep at least one piece of video', 'error');
    return true;
  }
  const what = idx.length > 1 ? `${idx.length} video pieces` : `Video piece ${idx[0] + 1}`;
  commitEdlChange(doc, deletePieces(doc.edl, idx, { ripple, fps: useEditor.getState().fps }), ripple ? `Ripple deleted ${what}` : `Lifted ${what} (gap left)`, { select: [], ripple });
  return true;
}

/** Delete gaps of the footage (the gap before piece i; 'all': every gap): the pieces after move left (ripple). */
export function closeGapsAt(idx: number[] | 'all'): boolean {
  const doc = getDoc();
  if (!doc.edl) return false;
  const ch = closeGaps(doc.edl, idx);
  if (ch.edl === doc.edl) return false;
  const n = idx === 'all' ? doc.edl.segments.filter((s) => Number(s.gap_before ?? 0) > 0).length : idx.length;
  commitEdlChange(doc, ch, idx === 'all' || n > 1 ? `Closed ${n} gap${n === 1 ? '' : 's'} in the video (ripple)` : `Closed the gap before Video piece ${idx[0] + 1} (ripple)`, { select: [] });
  return true;
}

/** Delete every piece the analysis proposed removing (one undoable step). */
export function removeSuggestedPieces(): boolean {
  const doc = getDoc();
  if (!doc.edl) return false;
  const idx = doc.edl.segments.map((s, i) => (s.suggested === 'remove' ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) return false;
  if (idx.length >= doc.edl.segments.length) {
    toast('Keep at least one piece of video', 'error');
    return true;
  }
  commitEdlChange(doc, deletePieces(doc.edl, idx), `Removed ${idx.length} suggested cut${idx.length > 1 ? 's' : ''} (pauses / dead air)`, { select: [] });
  return true;
}

/** Split the piece under the playhead (or the selected one). */
export function splitPieceAtPlayhead(): boolean {
  const doc = getDoc();
  if (!doc.edl) return false;
  const t = playback.time;
  const pieces = layoutEdl(doc.edl, useEditor.getState().fps);
  const sel = selectedPieces();
  const target = pieces.find((p) => (sel.length ? sel.includes(p.index) : true) && p.outStart < t && p.outEnd > t);
  if (!target) return false;
  const ch = splitPiece(doc.edl, target.index, t, useEditor.getState().fps);
  if (ch.edl === doc.edl) return false;
  commitEdlChange(doc, ch, `Split Video piece ${target.index + 1} at ${t.toFixed(2)} s`, { select: [pieceId(target.index + 1)] });
  return true;
}

/**
 * Drag an edge of piece i. `ripple` false (the selection tool): only the trimmed footage goes and a gap stays (an edge
 * extends only into a gap), nothing else moves. `ripple` true (the ripple tool): the pieces and clips after follow.
 */
export function trimPieceFrom(origin: Doc, i: number, edge: 'start' | 'end', delta: number, gesture: string, ripple = false) {
  if (!origin.edl) return;
  const ch = trimPiece(origin.edl, i, edge, delta, sourceDuration(), useEditor.getState().fps, { ripple });
  commitEdlChange(origin, ch, `${ripple ? 'Ripple trimmed' : 'Trimmed'} Video piece ${i + 1} ${edge} by ${delta >= 0 ? '+' : ''}${delta.toFixed(2)} s`, { coalesce: gesture, select: [pieceId(i)], ripple });
}

/** Set where piece i is on the timeline and which part of the file it shows (nothing else moves; clamped to the room). */
export function placePieceFrom(origin: Doc, i: number, want: PiecePlace, label: string, coalesce?: string): boolean {
  if (!origin.edl) return false;
  const ch = placePiece(origin.edl, i, want, sourceDuration(), useEditor.getState().fps);
  if (ch.edl === origin.edl) return false;
  commitEdlChange(origin, ch, label, { coalesce, select: [pieceId(i)], ripple: false });
  return true;
}

export function movePieceTo(origin: Doc, from: number, to: number) {
  if (!origin.edl || from === to) return;
  commitEdlChange(origin, movePiece(origin.edl, from, to, useEditor.getState().fps), `Moved Video piece ${from + 1} to position ${to + 1}`, { select: [pieceId(to)] });
}

export function setPieceAudioFrom(origin: Doc, i: number, patch: { audio_offset?: number; gain_db?: number; mute_audio?: boolean }, label: string, coalesce?: string) {
  if (!origin.edl) return;
  const ch = setPieceAudio(origin.edl, i, patch);
  commit({ ...getDoc(), edl: ch.edl }, label, { coalesce });
}

// ---------- lane switches ----------
const LANE_NAMES: Record<string, string> = { voice: 'Voice', music: 'Music', sfx: 'SFX' };
export const laneName = (k: string) => LANE_NAMES[k] ?? rowById(getDoc().plan, k)?.name ?? k;

export function setLane(lane: LaneKey, patch: TrackFlags, coalesce?: string) {
  const what = Object.entries(patch)
    .map(([k, v]) => (k === 'gain_db' ? `volume ${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(1)} dB` : `${v ? '' : 'un'}${k === 'hidden' ? 'hid' : k === 'lock' ? 'locked' : k === 'mute' ? 'muted' : 'soloed'}`))
    .join(', ');
  const label = what.startsWith('un') || what.startsWith('volume') ? `${laneName(lane)} lane: ${what}` : `${laneName(lane)} lane ${what}`;
  commitPlan((p) => setTrackFlags(p, lane, patch), label.replace('unhid', 'shown').replace('unlocked', 'unlocked'), { coalesce });
}

export function unlinkedPieces(edl: Edl | null, manual: Set<number>): Set<number> {
  const out = new Set(manual);
  edl?.segments.forEach((s, i) => {
    if (s.audio_offset) out.add(i);
  });
  return out;
}

// ---------- rows ----------
/** Add an empty row of a kind on top of its group; returns its id. */
export function addRowOf(kind: TrackKind): TrackId {
  const r = addRow(getDoc().plan, kind);
  const name = rowById(r.plan, r.id)?.name ?? r.id;
  commitPlan(() => r.plan, `Added row ${name}`);
  return r.id;
}

export function renameRowTo(id: TrackId, name: string) {
  const old = laneName(id);
  const next = renameRow(getDoc().plan, id, name);
  const now = rowById(next, id)?.name ?? name;
  if (now !== old) commitPlan(() => next, `Renamed row ${old} to ${now}`);
}

/** Delete an added row with every clip on it (one undo step brings both back). */
export function deleteRowWithClips(id: TrackId) {
  const plan = getDoc().plan;
  const row = rowById(plan, id);
  if (!row || row.base) return;
  const n = plan.effects.filter((c) => c.track === id).length;
  const sel = useEditor.getState().selection;
  commitPlan((p) => deleteRow(p, id), `Deleted row ${row.name}${n ? ` and its ${n} clip${n === 1 ? '' : 's'}` : ''}`, {
    select: sel.filter((cid) => !plan.effects.some((c) => c.id === cid && c.track === id)),
  });
}

/** Move a row to position `to` of its group (0 = top: draws over the rest of the group). */
export function moveRowTo(id: TrackId, to: number) {
  const plan = getDoc().plan;
  const row = rowById(plan, id);
  if (!row) return;
  const rows = groupRows(plan, row.group);
  const from = rows.findIndex((r) => r.id === id);
  const dest = Math.max(0, Math.min(rows.length - 1, to));
  const next = moveRow(plan, id, dest);
  if (next === plan) return;
  const where = dest === 0 ? 'to the top' : dest === rows.length - 1 ? 'to the bottom' : dest < from ? 'up' : dest > from ? 'down' : 'in place';
  commitPlan(() => next, `Moved row ${row.name} ${where}`);
}

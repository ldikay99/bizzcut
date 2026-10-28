// Commands on the base Video / Voice pieces (edl.json) and on lane switches (plan.tracks). EDL edits ripple the
// effects and words that sit after (or on) the changed footage, all as ONE undoable step.
import type { Edl } from '../api/types';
import type { EdlChange } from '../model/edl';
import { deletePieces, layoutEdl, movePiece, rippleThrough, setPieceAudio, splitPiece, trimPiece } from '../model/edl';
import type { LaneKey, TrackFlags } from '../model/trackState';
import { setTrackFlags, trackStates } from '../model/trackState';
import { TRACK_BY_ID } from '../model/tracks';
import { commit, commitPlan } from './actions';
import { playback } from './playback';
import type { Doc } from './store';
import { getDoc, toast, useEditor } from './store';

export const pieceId = (i: number) => `piece:${i}`;
export const isPieceId = (id: string) => id.startsWith('piece:');
export const pieceIndex = (id: string) => Number(id.slice(6));

/** The source length (the trim limit of the last piece). */
export function sourceDuration(): number {
  const a = (useEditor.getState().project?.analysis ?? {}) as Record<string, unknown>;
  const probe = (a.probe ?? {}) as Record<string, unknown>;
  const d = Number(probe.dur ?? a.duration ?? 0);
  return Number.isFinite(d) && d > 0 ? d : 1e9;
}

/** Apply an EDL change computed from `origin` (a snapshot, e.g. taken when a drag started), with ripple. */
export function commitEdlChange(origin: Doc, change: EdlChange, label: string, opts: { coalesce?: string; select?: string[] } = {}) {
  if (!origin.edl || change.edl === origin.edl) return;
  const s = useEditor.getState();
  const locked = new Set(Object.entries(trackStates(origin.plan)).filter(([, st]) => st.locked).map(([k]) => k));
  const r = rippleThrough(origin.plan, origin.words, origin.edl, change, { catalog: s.catalog, lockedLanes: locked, fps: s.fps });
  commit({ plan: r.plan, words: r.words, edl: change.edl }, label, { coalesce: opts.coalesce, select: opts.select });
  if (r.orphaned.length && !opts.coalesce) toast(`${r.orphaned.length} effect(s) sat on removed footage: kept at the cut, check them`);
}

const selectedPieces = (): number[] =>
  useEditor
    .getState()
    .selection.filter(isPieceId)
    .map(pieceIndex)
    .filter((i) => Number.isFinite(i));

export function deleteSelectedPieces(): boolean {
  const doc = getDoc();
  const idx = selectedPieces();
  if (!doc.edl || !idx.length) return false;
  if (idx.length >= doc.edl.segments.length) {
    toast('Keep at least one piece of video', 'error');
    return true;
  }
  commitEdlChange(doc, deletePieces(doc.edl, idx), idx.length > 1 ? `Deleted ${idx.length} video pieces (ripple)` : `Deleted Video piece ${idx[0] + 1} (ripple)`, { select: [] });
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

export function trimPieceFrom(origin: Doc, i: number, edge: 'start' | 'end', delta: number, gesture: string) {
  if (!origin.edl) return;
  const ch = trimPiece(origin.edl, i, edge, delta, sourceDuration(), useEditor.getState().fps);
  commitEdlChange(origin, ch, `Trimmed Video piece ${i + 1} ${edge} by ${delta >= 0 ? '+' : ''}${delta.toFixed(2)} s (ripple)`, { coalesce: gesture, select: [pieceId(i)] });
}

export function movePieceTo(origin: Doc, from: number, to: number) {
  if (!origin.edl || from === to) return;
  commitEdlChange(origin, movePiece(origin.edl, from, to), `Moved Video piece ${from + 1} to position ${to + 1}`, { select: [pieceId(to)] });
}

export function setPieceAudioFrom(origin: Doc, i: number, patch: { audio_offset?: number; gain_db?: number; mute_audio?: boolean }, label: string, coalesce?: string) {
  if (!origin.edl) return;
  const ch = setPieceAudio(origin.edl, i, patch);
  commit({ ...getDoc(), edl: ch.edl }, label, { coalesce });
}

// ---------- lane switches ----------
const LANE_NAMES: Record<string, string> = { voice: 'Voice', music: 'Music', sfx: 'SFX', audio: 'Audio clips' };
export const laneName = (k: string) => LANE_NAMES[k] ?? TRACK_BY_ID[k as keyof typeof TRACK_BY_ID]?.label ?? k;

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

// The active timeline tool (V selection, C razor, A track select forward, B ripple, N rolling, Y slip, H hand,
// Z zoom) and the edit commands the tools and the Premiere-style shortcuts run. Each command is ONE undo step.
import { create } from 'zustand';
import type { ToolId } from '../model/keymap';
import type { Doc } from './store';
import { getDoc, toast, useEditor } from './store';
import { clipsLabel, commit, commitPlan, describe, opsCtx } from './actions';
import { commitEdlChange, isBaseId, isPieceId, pieceId, pieceIndex, sourceDuration } from './pieces';
import { playback } from './playback';
import { layoutEdl, rippleThrough, trimPiece } from '../model/edl';
import type { EdlChange } from '../model/edl';
import * as ops from '../model/ops';
import { editPoints, nextEditPoint, pieceAt, rippleTrimClip, rollClips, rollPieces, selectForward, slipPiece } from '../model/tools';
import { planEnd } from '../model/plan';
import { isLocked, trackStates } from '../model/trackState';
import { selectItems, splitItemsAt } from './selection';
import type { TrackId } from '../api/types';

export type { ToolId };

interface ToolState {
  tool: ToolId;
  /** track select forward on every row (Shift+A) */
  allRows: boolean;
}

export const useTool = create<ToolState>(() => ({ tool: 'select', allRows: false }));

export function setTool(tool: ToolId, allRows = false) {
  useTool.setState({ tool, allRows: tool === 'forward' ? allRows : false });
}

/** Tools that make sense for this project (slip needs footage pieces). */
export function toolAvailable(tool: ToolId): boolean {
  if (tool === 'slip') return !!getDoc().edl?.segments.length;
  return true;
}

const fps = () => useEditor.getState().fps;
const pieces = () => {
  const edl = getDoc().edl;
  return edl ? layoutEdl(edl, fps()) : [];
};

// ---------- razor / split ----------
/** Razor click at t: the clip or piece clicked, or with `allRows` everything under t (clips and the footage). */
export function razorAt(t: number, target: { clip?: string; piece?: number }, allRows: boolean): boolean {
  if (allRows) return splitItemsAt(t, null, `Cut every row at ${describe.secs(t)}`);
  const id = target.clip ?? (target.piece !== undefined ? pieceId(target.piece) : null);
  if (!id) return false;
  if (target.clip) {
    const c = getDoc().plan.effects.find((x) => x.id === target.clip);
    if (c && isLocked(getDoc().plan, c.track)) {
      toast('That row is locked', 'error');
      return false;
    }
  }
  const ok = splitItemsAt(t, [id], `Cut ${target.clip ? clipsLabel([target.clip]) : `Video piece ${(target.piece ?? 0) + 1}`} at ${describe.secs(t)}`);
  return ok;
}

/** Ctrl+K / S: the selection under the playhead, or everything under it when nothing selected is there. */
export function splitAtPlayheadAll(): boolean {
  const sel = useEditor.getState().selection;
  return splitItemsAt(playback.time, sel.length ? sel : null);
}

// ---------- track select forward ----------
export function trackForwardAt(t: number, row: TrackId | 'pieces' | null) {
  selectItems(selectForward(getDoc().plan, pieces(), t, row));
}

// ---------- ripple / rolling trims of effect clips (gestures pass the snapshot they started from) ----------
export function trimClipWithTool(origin: Doc['plan'], id: string, edge: ops.Edge, t: number, mode: 'ripple' | 'roll', key: string) {
  const ctx = opsCtx();
  const next = mode === 'ripple' ? rippleTrimClip(origin, id, edge, t, ctx) : rollClips(origin, id, edge, t, ctx);
  const c = next.effects.find((x) => x.id === id);
  const label =
    mode === 'ripple'
      ? `Ripple trimmed ${clipsLabel([id])} ${edge} to ${describe.secs(edge === 'start' ? c?.start ?? 0 : c?.end ?? 0)}`
      : `Rolled the edit of ${clipsLabel([id])} to ${describe.secs(edge === 'start' ? c?.start ?? 0 : c?.end ?? 0)}`;
  const changed = next.effects.filter((x) => origin.effects.find((o) => o.id === x.id) !== x).map((x) => x.id);
  commitPlan((cur) => ops.applyClips(cur, next, changed), label, { coalesce: key });
}

// ---------- rolling / slip on the footage ----------
export function rollPieceFrom(origin: Doc, i: number, edge: 'start' | 'end', delta: number, key: string) {
  if (!origin.edl) return;
  const ch = rollPieces(origin.edl, i, edge, delta, sourceDuration(), fps());
  if (ch.edl === origin.edl) return;
  const left = edge === 'end' ? i : i - 1;
  commitEdlChange(origin, ch, `Rolled the edit between Video pieces ${left + 1} and ${left + 2} by ${delta >= 0 ? '+' : ''}${delta.toFixed(2)} s`, { coalesce: key, select: [pieceId(i)] });
}

/** Slip: the piece shows another part of the source in the same slot; clips stay, the words follow the footage. */
export function slipPieceFrom(origin: Doc, i: number, delta: number, key: string) {
  if (!origin.edl) return;
  const ch: EdlChange = slipPiece(origin.edl, i, delta, sourceDuration(), fps());
  if (ch.edl === origin.edl) return;
  const s = useEditor.getState();
  const r = rippleThrough(origin.plan, origin.words, origin.edl, ch, { catalog: s.catalog, fps: s.fps });
  const seg = ch.edl.segments[i];
  commit({ plan: getDoc().plan, words: r.words, edl: ch.edl }, `Slipped Video piece ${i + 1} to source ${seg.start.toFixed(2)} - ${seg.end.toFixed(2)} s`, { coalesce: key, select: [pieceId(i)] });
}

// ---------- Q / W: ripple trim to the playhead ----------
/**
 * Q (`which` = 'start') / W ('end'): with clips selected, their start / end goes to the playhead (no ripple: they are
 * graphics over the footage); otherwise the Video piece under the playhead is trimmed to it and everything after
 * closes up (ripple).
 */
export function rippleTrimToPlayhead(which: 'start' | 'end'): boolean {
  const t = playback.time;
  const doc = getDoc();
  const sel = useEditor.getState().selection;
  const clips = sel.filter((x) => !isBaseId(x));
  if (clips.length) {
    const ctx = opsCtx();
    const locked = trackStates(doc.plan);
    const ids = clips.filter((id) => {
      const c = doc.plan.effects.find((x) => x.id === id);
      return c && !locked[c.track]?.locked && c.start < t && c.end > t;
    });
    if (!ids.length) {
      toast('The playhead is not over the selected clips', 'info');
      return false;
    }
    let plan = doc.plan;
    for (const id of ids) plan = ops.trimClip(plan, id, which, t, ctx);
    commitPlan(() => plan, `Trimmed the ${which} of ${clipsLabel(ids)} to the playhead (${describe.secs(t)})`);
    return true;
  }
  if (!doc.edl) return false;
  const ps = layoutEdl(doc.edl, fps());
  const selPiece = sel.filter(isPieceId).map(pieceIndex).find((i) => ps[i] && ps[i].outStart < t && ps[i].outEnd > t);
  const p = selPiece !== undefined ? ps[selPiece] : pieceAt(ps, t);
  if (!p || t <= p.outStart + 1e-3 || t >= p.outEnd - 1e-3) {
    toast('Put the playhead inside a Video piece', 'info');
    return false;
  }
  const delta = which === 'start' ? t - p.outStart : -(p.outEnd - t);
  const ch = trimPiece(doc.edl, p.index, which, delta, sourceDuration(), fps());
  if (ch.edl === doc.edl) return false;
  commitEdlChange(doc, ch, `Ripple trimmed the ${which} of Video piece ${p.index + 1} to the playhead (${Math.abs(delta).toFixed(2)} s removed)`, { select: [pieceId(p.index)] });
  // Q leaves the playhead on the edit the trim made
  if (which === 'start') playback.seek(p.outStart);
  return true;
}

// ---------- navigation ----------
export function goToEdit(dir: 1 | -1) {
  const doc = getDoc();
  const end = Math.max(playback.duration, planEnd(doc.plan));
  const t = nextEditPoint(editPoints(doc.plan, pieces(), end), playback.time, dir);
  if (t === null) return;
  playback.pause();
  playback.seek(t);
}

/** X: in / out around the selected clip (or piece), else the piece under the playhead. */
export function markClip() {
  const doc = getDoc();
  const sel = useEditor.getState().selection;
  const ps = pieces();
  let range: [number, number] | null = null;
  const clips = doc.plan.effects.filter((c) => sel.includes(c.id));
  const selPieces = sel.filter(isPieceId).map(pieceIndex).map((i) => ps[i]).filter(Boolean);
  if (clips.length || selPieces.length) {
    const starts = [...clips.map((c) => c.start), ...selPieces.map((p) => p.outStart)];
    const ends = [...clips.map((c) => c.end), ...selPieces.map((p) => p.outEnd)];
    range = [Math.min(...starts), Math.max(...ends)];
  } else {
    const p = pieceAt(ps, playback.time);
    if (p) range = [p.outStart, p.outEnd];
  }
  if (!range) return;
  playback.setLoop({ loopIn: range[0], loopOut: range[1] });
}

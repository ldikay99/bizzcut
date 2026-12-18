// Premiere-style tools and shortcuts: the key map (and that it never fires while typing), the pure tool operations,
// and multi-selection commands that act on clips and Video pieces together as ONE undo step.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Edl, Plan } from '../src/api/types';
import { layoutEdl } from '../src/model/edl';
import { createHistory } from '../src/model/history';
import { isTypingTarget, resolveKey } from '../src/model/keymap';
import { editPoints, nextEditPoint, rippleDeleteClips, rippleTrimClip, rollClips, rollPieces, rowRange, selectForward, slipPiece, unionSpans, subtractSpans } from '../src/model/tools';
import { redo, undo } from '../src/state/actions';
import { playback } from '../src/state/playback';
import { clickSelect, deleteSelection, deselect, splitItemsAt } from '../src/state/selection';
import { getDoc, useEditor } from '../src/state/store';
import { razorAt, rippleTrimToPlayhead, setTool, trackForwardAt, useTool } from '../src/state/tools';
import { onShortcutKey } from '../src/hooks/useShortcuts';
import { catalog, clip, ctx, get, plan } from './helpers';

// toasts use window timers
vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => undefined, dispatchEvent: () => true });

const edl = (...segs: [number, number][]): Edl => ({ fps: 30, segments: segs.map(([start, end]) => ({ start, end })) });

describe('key map', () => {
  it('maps the Premiere tools and edits', () => {
    expect(resolveKey({ key: 'v' })).toEqual({ tool: 'select' });
    expect(resolveKey({ key: 'c' })).toEqual({ tool: 'razor' });
    expect(resolveKey({ key: 'a' })).toEqual({ tool: 'forward' });
    expect(resolveKey({ key: 'A', shiftKey: true })).toEqual({ tool: 'forward', allRows: true });
    expect(resolveKey({ key: 'b' })).toEqual({ tool: 'ripple' });
    expect(resolveKey({ key: 'n' })).toEqual({ tool: 'roll' });
    expect(resolveKey({ key: 'y' })).toEqual({ tool: 'slip' });
    expect(resolveKey({ key: 'h' })).toEqual({ tool: 'hand' });
    expect(resolveKey({ key: 'z' })).toEqual({ tool: 'zoom' });
    expect(resolveKey({ key: 'k', ctrlKey: true })).toBe('split');
    expect(resolveKey({ key: 'b', ctrlKey: true })).toBe('split');
    expect(resolveKey({ key: 's' })).toBe('split');
    expect(resolveKey({ key: 'S', shiftKey: true })).toBe('toggleSnap');
    expect(resolveKey({ key: 'Delete' })).toBe('lift');
    expect(resolveKey({ key: 'Backspace' })).toBe('lift');
    expect(resolveKey({ key: 'Delete', shiftKey: true })).toBe('rippleDelete');
    expect(resolveKey({ key: 'q' })).toBe('rippleTrimPrev');
    expect(resolveKey({ key: 'w' })).toBe('rippleTrimNext');
    expect(resolveKey({ key: 'a', ctrlKey: true })).toBe('selectAll');
    expect(resolveKey({ key: 'A', ctrlKey: true, shiftKey: true })).toBe('deselect');
    expect(resolveKey({ key: 'z', ctrlKey: true })).toBe('undo');
    expect(resolveKey({ key: 'Z', ctrlKey: true, shiftKey: true })).toBe('redo');
    expect(resolveKey({ key: 'd', ctrlKey: true })).toBe('duplicate');
    expect(resolveKey({ key: 'I', shiftKey: true })).toBe('goIn');
    expect(resolveKey({ key: 'O', shiftKey: true })).toBe('goOut');
    expect(resolveKey({ key: 'i' })).toBe('markIn');
    expect(resolveKey({ key: 'x' })).toBe('markClip');
    expect(resolveKey({ key: 'ArrowUp' })).toBe('prevEdit');
    expect(resolveKey({ key: 'ArrowDown' })).toBe('nextEdit');
    expect(resolveKey({ key: 'ArrowRight' })).toEqual({ frames: 1 });
    expect(resolveKey({ key: 'ArrowLeft', shiftKey: true })).toEqual({ frames: -10 });
    expect(resolveKey({ key: 'ArrowRight', altKey: true }, 30)).toEqual({ nudge: 1 / 30 });
    expect(resolveKey({ key: String.fromCharCode(92) })).toBe('holdOriginal');
    expect(resolveKey({ key: '=' })).toBe('zoomIn');
    expect(resolveKey({ key: 'i', ctrlKey: true })).toBe('addMenu');
    // row headers own Alt+Up/Down
    expect(resolveKey({ key: 'ArrowUp', altKey: true })).toBe(null);
    expect(resolveKey({ key: 'g' })).toBe(null);
  });

  it('knows what typing is', () => {
    expect(isTypingTarget({ tagName: 'INPUT', type: 'text' })).toBe(true);
    expect(isTypingTarget({ tagName: 'INPUT', type: 'number' })).toBe(true);
    expect(isTypingTarget({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isTypingTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isTypingTarget({ tagName: 'INPUT', type: 'checkbox' })).toBe(false);
    expect(isTypingTarget({ tagName: 'INPUT', type: 'range' })).toBe(false);
    expect(isTypingTarget({ tagName: 'BUTTON' })).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe('shortcut dispatch', () => {
  const start: Plan = plan(clip('a', 'overlay', 1, 3), clip('b', 'overlay', 4, 6));
  beforeEach(() => {
    useEditor.setState({ catalog, duration: 60, fps: 30, history: createHistory({ plan: start, words: [], edl: null }), selection: ['a'], exportOpen: false });
    setTool('select');
  });
  const key = (k: string, target: unknown = { tagName: 'DIV' }, mods: Record<string, boolean> = {}) => {
    let prevented = false;
    const e = { key: k, target, defaultPrevented: false, repeat: false, preventDefault: () => (prevented = true), ...mods } as unknown as KeyboardEvent;
    const handled = onShortcutKey(e);
    return { handled, prevented };
  };

  it('never fires while typing in a field', () => {
    expect(key('Delete', { tagName: 'INPUT', type: 'text' }).handled).toBe(false);
    expect(key('c', { tagName: 'TEXTAREA' }).handled).toBe(false);
    expect(key('v', { tagName: 'DIV', isContentEditable: true }).handled).toBe(false);
    expect(getDoc().plan.effects).toHaveLength(2);
    expect(useTool.getState().tool).toBe('select');
  });

  it('runs the command (and prevents the browser default) elsewhere', () => {
    const r = key('c');
    expect(r).toEqual({ handled: true, prevented: true });
    expect(useTool.getState().tool).toBe('razor');
    expect(key('Delete').handled).toBe(true);
    expect(getDoc().plan.effects.map((c) => c.id)).toEqual(['b']);
  });

  it('does nothing while the export dialog is open', () => {
    useEditor.setState({ exportOpen: true });
    expect(key('Delete').handled).toBe(false);
    expect(getDoc().plan.effects).toHaveLength(2);
  });
});

describe('tool operations (pure)', () => {
  it('spans', () => {
    expect(unionSpans([[0, 1], [0.5, 2], [3, 4]])).toEqual([[0, 2], [3, 4]]);
    expect(subtractSpans([[0, 10]], [[2, 3], [5, 6]])).toEqual([[0, 2], [3, 5], [6, 10]]);
  });

  it('ripple delete closes only the space that becomes empty, per row', () => {
    const p = plan(clip('a', 'overlay', 0, 2), clip('b', 'overlay', 2, 5), clip('c', 'overlay', 6, 8), clip('t', 'text', 6, 7, { fx: 'kinetic' }));
    const r = rippleDeleteClips(p, ['b'], catalog);
    expect(r.effects.map((c) => c.id)).toEqual(['a', 'c', 't']);
    expect(get(r, 'c').start).toBe(3);
    expect(get(r, 't').start).toBe(6); // another row does not move
    // an overlapping clip of the row keeps the space it covers
    const q = plan(clip('a', 'overlay', 0, 4), clip('b', 'overlay', 2, 6), clip('c', 'overlay', 8, 9));
    expect(get(rippleDeleteClips(q, ['b']), 'c').start).toBe(6);
  });

  it('ripple trim moves the later clips of the row with the edge', () => {
    const p = plan(clip('a', 'overlay', 0, 2), clip('b', 'overlay', 2, 4), clip('c', 'overlay', 5, 6));
    const r = rippleTrimClip(p, 'a', 'end', 1, ctx);
    expect([get(r, 'a').end, get(r, 'b').start, get(r, 'c').start]).toEqual([1, 1, 4]);
    // extending past the neighbour pushes it instead of stopping
    const r2 = rippleTrimClip(p, 'a', 'end', 3, ctx);
    expect([get(r2, 'a').end, get(r2, 'b').start, get(r2, 'b').end]).toEqual([3, 3, 5]);
    // a start edge: the clip keeps its place, gets shorter, and the rest pulls in
    const r3 = rippleTrimClip(p, 'b', 'start', 3, ctx);
    expect([get(r3, 'b').start, get(r3, 'b').end, get(r3, 'c').start]).toEqual([2, 3, 4]);
  });

  it('rolling edit moves the edit between touching clips only', () => {
    const p = plan(clip('a', 'transitions', 0, 2), clip('b', 'transitions', 2, 4), clip('c', 'transitions', 6, 7));
    const r = rollClips(p, 'a', 'end', 2.5, ctx);
    expect([get(r, 'a').end, get(r, 'b').start, get(r, 'b').end, get(r, 'c').start]).toEqual([2.5, 2.5, 4, 6]);
    const r2 = rollClips(p, 'b', 'start', 1, ctx);
    expect([get(r2, 'a').end, get(r2, 'b').start]).toEqual([1, 1]);
    // no neighbour: a plain trim
    expect(get(rollClips(p, 'c', 'start', 6.5, ctx), 'c').start).toBe(6.5);
  });

  it('track select forward, edit points, row ranges', () => {
    const p = plan(clip('a', 'overlay', 0, 2), clip('b', 'overlay', 3, 5), clip('t', 'text', 4, 6, { fx: 'kinetic' }));
    const pieces = layoutEdl(edl([0, 2], [5, 8]), 30);
    expect(selectForward(p, pieces, 2.5, 'overlay')).toEqual(['b']);
    expect(selectForward(p, pieces, 2.5, null)).toEqual(['b', 't', 'piece:1']);
    expect(selectForward(p, pieces, 1, 'pieces')).toEqual(['piece:0', 'piece:1']);
    const pts = editPoints(p, pieces, 6);
    expect(pts).toEqual([0, 2, 3, 4, 5, 6]);
    expect(nextEditPoint(pts, 2, 1)).toBe(3);
    expect(nextEditPoint(pts, 2, -1)).toBe(0);
    expect(rowRange(p, 'a', 'b')).toEqual(['a', 'b']);
    expect(rowRange(p, 'a', 't')).toEqual(['t']);
  });

  it('rolling and slip on the footage keep the total length', () => {
    const e = edl([0, 2], [5, 8]);
    const r = rollPieces(e, 0, 'end', 0.5, 20, 30);
    expect(r.edl.segments).toEqual([{ start: 0, end: 2.5 }, { start: 5.5, end: 8 }]);
    expect(layoutEdl(r.edl, 30).at(-1)!.outEnd).toBe(layoutEdl(e, 30).at(-1)!.outEnd);
    const s = slipPiece(e, 1, -1, 20, 30);
    expect(s.edl.segments[1]).toEqual({ start: 4, end: 7 });
    // slip stops at the start of the source
    expect(slipPiece(e, 0, -3, 20, 30).edl).toBe(e);
  });
});

describe('multi-selection commands are one undo step', () => {
  const start: Plan = plan(clip('a', 'overlay', 0.5, 1.5), clip('b', 'overlay', 2, 3), clip('c', 'overlay', 6, 7), clip('t', 'text', 6, 7.5, { fx: 'kinetic' }));
  const words = [{ w: 'one', s: 0.2, e: 0.5 }, { w: 'two', s: 4.2, e: 4.6 }, { w: 'three', s: 6.1, e: 6.4 }];
  beforeEach(() => {
    useEditor.setState({ catalog, duration: 9, fps: 30, history: createHistory({ plan: start, words, edl: edl([0, 3], [10, 13], [20, 23]) }), selection: [] });
    deselect();
    setTool('select');
    playback.setDuration(9);
  });
  const steps = () => useEditor.getState().history.index;

  it('Ctrl+click toggles, Shift+click adds the range of the row (pieces too)', () => {
    clickSelect('a');
    clickSelect('c', { shift: true });
    expect(useEditor.getState().selection.sort()).toEqual(['a', 'b', 'c']);
    clickSelect('b', { ctrl: true });
    expect(useEditor.getState().selection.sort()).toEqual(['a', 'c']);
    clickSelect('piece:0');
    clickSelect('piece:2', { shift: true });
    expect(useEditor.getState().selection.sort()).toEqual(['piece:0', 'piece:1', 'piece:2']);
  });

  it('deletes clips and pieces together, undo brings all back', () => {
    useEditor.setState({ selection: ['a', 'c', 'piece:1'] });
    const n = steps();
    expect(deleteSelection()).toBe(true);
    expect(steps()).toBe(n + 1);
    const d = getDoc();
    expect(d.edl!.segments).toHaveLength(2);
    expect(d.plan.effects.map((c) => c.id).sort()).toEqual(['b', 't']);
    // Delete is a lift: the piece leaves a 3 s gap, the text after it stays where it was, the word said in it is gone
    expect(d.edl!.segments[1].gap_before).toBe(3);
    expect(get(d.plan, 't').start).toBe(6);
    expect(d.words.map((w) => w.w)).toEqual(['one', 'three']);
    expect(d.words[1].s).toBe(words[2].s);
    undo();
    expect(getDoc().plan).toBe(start);
    expect(getDoc().edl!.segments).toHaveLength(3);
    expect(getDoc().words).toBe(words);
    redo();
    expect(getDoc().edl!.segments).toHaveLength(2);
  });

  it('Shift+Delete on pieces ripples: the text after the deleted piece moves back 3 s', () => {
    useEditor.setState({ selection: ['a', 'c', 'piece:1'] });
    expect(deleteSelection(true)).toBe(true);
    const d = getDoc();
    expect(d.edl!.segments).toHaveLength(2);
    expect(d.edl!.segments[1].gap_before).toBeUndefined();
    expect(get(d.plan, 't').start).toBe(3);
    expect(d.words.map((w) => w.w)).toEqual(['one', 'three']);
  });

  it('ripple delete pulls the row in, in one step', () => {
    useEditor.setState({ selection: ['a', 'b'] });
    const n = steps();
    deleteSelection(true);
    expect(steps()).toBe(n + 1);
    expect(get(getDoc().plan, 'c').start).toBe(4);
    expect(get(getDoc().plan, 't').start).toBe(6);
  });

  it('refuses to delete every piece', () => {
    useEditor.setState({ selection: ['piece:0', 'piece:1', 'piece:2'] });
    const n = steps();
    deleteSelection();
    expect(steps()).toBe(n);
  });

  it('split (Ctrl+K) cuts the selection, or everything under the playhead, as one step', () => {
    const n = steps();
    expect(splitItemsAt(6.5, null)).toBe(true);
    expect(steps()).toBe(n + 1);
    expect(getDoc().plan.effects).toHaveLength(6); // c and t split
    expect(getDoc().edl!.segments).toHaveLength(4); // the third piece split at 6.5 (source 20.5)
    expect(getDoc().edl!.segments[2]).toEqual({ start: 20, end: 20.5 });
    undo();
    expect(getDoc().plan).toBe(start);
    expect(getDoc().edl!.segments).toHaveLength(3);
  });

  it('razor cuts the clicked item; Shift cuts every row', () => {
    razorAt(6.5, { clip: 'c' }, false);
    expect(getDoc().plan.effects).toHaveLength(5);
    expect(getDoc().edl!.segments).toHaveLength(3);
    undo();
    razorAt(1, { piece: 0 }, false);
    expect(getDoc().edl!.segments).toHaveLength(4);
    expect(getDoc().plan.effects).toHaveLength(4);
    undo();
    const n = steps();
    razorAt(6.25, {}, true);
    expect(steps()).toBe(n + 1);
    expect(getDoc().plan.effects).toHaveLength(6);
    expect(getDoc().edl!.segments).toHaveLength(4);
  });

  it('track select forward on a row and on every row', () => {
    trackForwardAt(1.8, 'overlay');
    expect(useEditor.getState().selection).toEqual(['b', 'c']);
    trackForwardAt(4, null);
    expect(useEditor.getState().selection).toEqual(['c', 't', 'piece:1', 'piece:2']);
  });

  it('Q / W ripple trim the piece under the playhead', () => {
    playback.seek(4);
    expect(rippleTrimToPlayhead('start')).toBe(true);
    const segs = getDoc().edl!.segments;
    expect(segs[1]).toEqual({ start: 11, end: 13 });
    // the text over the third piece follows it back by the removed second
    expect(get(getDoc().plan, 't').start).toBe(5);
    undo();
    playback.seek(4);
    rippleTrimToPlayhead('end');
    expect(getDoc().edl!.segments[1]).toEqual({ start: 10, end: 11 });
  });
});

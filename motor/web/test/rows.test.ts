// Rows (CONTRACT "Rows"): several rows per kind in plan.tracks, backward compatibility with plans that have only the
// original rows, the stacking order shared with the engine, and the editor commands (each one undo step).
import { beforeEach, describe, expect, it } from 'vitest';
import type { Plan } from '../src/api/types';
import { createHistory } from '../src/model/history';
import { layoutLanes } from '../src/model/layout';
import { moveClips, moveToNewRow } from '../src/model/ops';
import { normalizePlan, samePlan, serializePlan } from '../src/model/plan';
import { addRow, defaultRow, deleteRow, groupRows, moveRow, normalizeTracks, planRows, renameRow, roomyRow, rowForKind } from '../src/model/rows';
import { swapEffect } from '../src/model/presets';
import { kindOf } from '../src/model/tracks';
import { trackStates } from '../src/model/trackState';
import { renderList } from '../src/preview/anim';
import { addEffect, moveToNewRow as moveToNewRowAction, redo, undo } from '../src/state/actions';
import { addRowOf, deleteRowWithClips, moveRowTo, renameRowTo } from '../src/state/pieces';
import { getDoc, useEditor } from '../src/state/store';
import { catalog, clip, ctx, get, plan } from './helpers';

const ids = (p: Plan) => planRows(p).map((r) => r.id);

describe('row ids and kinds', () => {
  it('reads the kind from the id', () => {
    expect(kindOf('overlay')).toBe('overlay');
    expect(kindOf('overlay-2')).toBe('overlay');
    expect(kindOf('video-3')).toBe('video');
    expect(kindOf('video')).toBe(null); // V1 is the footage, not a row
    expect(kindOf('overlay-1')).toBe(null);
    expect(kindOf('voice')).toBe(null);
  });
});

describe('plans without rows (backward compatibility)', () => {
  const old = normalizePlan(
    {
      version: 2,
      tracks: { overlay: { hidden: true }, music: { mute: true } },
      effects: [
        { id: 'a', track: 'text', fx: 'kinetic', start: 0, end: 2 },
        { id: 'b', track: 'overlay', fx: 'orbit', start: 0, end: 2 },
        { id: 'c', track: 'captions', fx: 'captions', start: 0, end: 2 },
      ],
    },
    catalog,
  );

  it('maps to the original single rows, in the old order, nothing added', () => {
    expect(ids(old)).toEqual(['camera', 'overlay', 'text', 'captions', 'transitions', 'grade', 'audio']);
    expect(planRows(old).map((r) => r.name)).toEqual(['Camera', 'Overlay', 'Text', 'Captions', 'Transitions', 'Grade', 'Audio clips']);
    expect(old.tracks).toEqual({ overlay: { hidden: true }, music: { mute: true } });
    expect(serializePlan(old).effects.map((c) => c.track)).toEqual(['text', 'overlay', 'captions']);
  });

  it('keeps rendering the original rows in plan order (shared layer)', () => {
    const shown = { ...old, tracks: {} };
    expect(renderList(shown).map((c) => c.id)).toEqual(['a', 'b', 'c']);
    expect(planRows(shown).filter((r) => r.group === 'layers').every((r) => r.order === 0)).toBe(true);
  });

  it('a list of rows is read as the map; a kind that does not match the id is dropped', () => {
    expect(normalizeTracks([{ id: 'overlay-2', kind: 'overlay', name: 'Logos' }, { id: 'text-2', kind: 'camera' }])).toEqual({
      'overlay-2': { kind: 'overlay', name: 'Logos', order: 1 },
      'text-2': { order: 0 },
    });
    const p = normalizePlan({ tracks: [{ id: 'video-2', kind: 'video', name: 'Screen' }], effects: [{ fx: 'orbit', track: 'video', start: 0, end: 1 }] }, catalog);
    expect(p.tracks).toEqual({ 'video-2': { kind: 'video', name: 'Screen', order: 0 } });
    expect(p.effects[0].track).toBe('video-2'); // "video" = the lowest video row
  });

  it('clips on undeclared added rows keep them (default name, shared order)', () => {
    const p = normalizePlan({ effects: [{ id: 'x', fx: 'orbit', track: 'overlay-3', start: 0, end: 1 }, { id: 'y', fx: 'orbit', track: 'bogus', start: 0, end: 1 }] }, catalog);
    expect(get(p, 'x').track).toBe('overlay-3');
    expect(get(p, 'y').track).toBe('overlay');
    expect(planRows(p).find((r) => r.id === 'overlay-3')).toMatchObject({ name: 'Overlay 3', order: 0, base: false });
  });
});

describe('row model', () => {
  const base = plan(clip('o', 'overlay', 0, 4), clip('t', 'text', 1, 3, { fx: 'kinetic' }));

  it('adds rows on top of their group with the next free number', () => {
    const a = addRow(base, 'overlay');
    expect(a.id).toBe('overlay-2');
    expect(a.plan.tracks!['overlay-2']).toEqual({ kind: 'overlay', name: 'Overlay 2', order: 1 });
    const b = addRow(a.plan, 'overlay');
    expect(b.id).toBe('overlay-3');
    expect(groupRows(b.plan, 'layers').map((r) => r.id)).toEqual(['overlay-3', 'overlay-2', 'overlay', 'text', 'captions']);
    const v = addRow(b.plan, 'video');
    expect(v.id).toBe('video-2');
    expect(planRows(v.plan).find((r) => r.id === 'video-2')!.name).toBe('V2');
    expect(addRow(v.plan, 'audio').plan.tracks!['audio-2'].name).toBe('A2');
    expect(defaultRow(v.plan, 'video')).toBe('video-2');
  });

  it('renames, deletes (with its clips), never deletes an original row', () => {
    const a = addRow(base, 'text');
    let p: Plan = { ...a.plan, effects: [...a.plan.effects, clip('t2', a.id, 0, 1, { fx: 'kinetic' })] };
    p = renameRow(p, a.id, '  Lower thirds ');
    expect(planRows(p).find((r) => r.id === a.id)!.name).toBe('Lower thirds');
    expect(renameRow(p, 'text', 'Titles').tracks!.text).toEqual({ name: 'Titles' });
    expect(renameRow(renameRow(p, 'text', 'Titles'), 'text', '').tracks!.text).toBeUndefined();
    const d = deleteRow(p, a.id);
    expect(d.effects.map((c) => c.id)).toEqual(['o', 't']);
    expect(d.tracks?.[a.id]).toBeUndefined();
    expect(deleteRow(p, 'text')).toBe(p);
  });

  it('reordering renumbers the group: every row its own order, top = highest', () => {
    const a = addRow(base, 'overlay').plan;
    const m = moveRow(a, 'captions', 0);
    expect(groupRows(m, 'layers').map((r) => [r.id, r.order])).toEqual([
      ['captions', 3],
      ['overlay-2', 2],
      ['overlay', 1],
      ['text', 0],
    ]);
    // other groups are untouched
    expect(m.tracks!.camera).toBeUndefined();
  });

  it('stacking: a higher row draws on top, preview order == engine order (tests/test_rows.py)', () => {
    const a = addRow(base, 'overlay');
    const p: Plan = { ...a.plan, effects: [clip('top', a.id, 0, 2), ...a.plan.effects] };
    expect(renderList(p).map((c) => c.id)).toEqual(['o', 't', 'top']);
    // moved under Text (rows: overlay, text, overlay-2, captions): drawn after captions, before text and overlay
    expect(renderList(moveRow(p, a.id, 2)).map((c) => c.id)).toEqual(['top', 't', 'o']);
    const hidden = { ...p, tracks: { ...p.tracks, [a.id]: { ...p.tracks![a.id], hidden: true } } };
    expect(renderList(hidden).map((c) => c.id)).toEqual(['o', 't']);
    expect(trackStates(hidden)[a.id].visible).toBe(false);
  });

  it('a busy row sends a new clip to the nearest free row of its kind above, else a new row', () => {
    const r1 = roomyRow(base, 'overlay', 1, 2);
    expect(r1).toMatchObject({ id: 'overlay-2', created: true });
    const p = { ...r1.plan, effects: [...r1.plan.effects, clip('o2', 'overlay-2', 5, 6)] };
    expect(roomyRow(p, 'overlay', 1, 2)).toMatchObject({ id: 'overlay-2', created: false });
    expect(roomyRow(p, 'overlay', 10, 12)).toMatchObject({ id: 'overlay', created: false });
    expect(roomyRow(p, 'transitions', 0, 1).id).toBe('transitions');
  });

  it('dragging a clip vertically moves it between rows of its group, never to another group', () => {
    const a = addRow(base, 'text').plan;
    expect(get(moveClips(a, ['o'], 0, ctx, { targetTrack: 'text-2' }).plan, 'o').track).toBe('text-2');
    expect(moveClips(a, ['o'], 0, ctx, { targetTrack: 'camera' }).track).toBe(null);
    const n = moveToNewRow(a, ['o', 't'], 'overlay');
    expect(n.track).toBe('overlay-2');
    expect(n.plan.effects.every((c) => c.track === 'overlay-2')).toBe(true);
  });

  it('swapping a title into an overlay picks an overlay row about as high as its row', () => {
    const a = addRow(addRow(base, 'overlay').plan, 'text').plan; // overlay-2 order 1, text-2 order 2
    const c = clip('tt', 'text-2', 0, 1, { fx: 'kinetic' });
    const swapped = swapEffect(c, catalog.get('kinetic'), catalog.get('orbit')!);
    expect(swapped.track).toBe('overlay');
    expect(rowForKind(a, 'overlay', 10, 11, 2)).toBe('overlay-2');
    expect(rowForKind(a, 'overlay', 10, 11, 0)).toBe('overlay');
    // busy where it is: the free one, even if lower
    expect(rowForKind(a, 'overlay', 0, 1, 0)).toBe('overlay-2');
  });

  it('timeline layout: one lane per row, unchanged rows keep their layout object', () => {
    const a = addRow(base, 'overlay').plan;
    const l1 = layoutLanes(a);
    expect(l1.map((l) => l.track)).toEqual(ids(a));
    const b = { ...a, effects: [...a.effects, clip('n', 'overlay-2', 0, 1)] };
    const l2 = layoutLanes(b, l1);
    expect(l2.find((l) => l.track === 'text')).toBe(l1.find((l) => l.track === 'text'));
    expect(l2.find((l) => l.track === 'overlay-2')).not.toBe(l1.find((l) => l.track === 'overlay-2'));
  });

  it('many rows stay fast', () => {
    let p = base;
    for (let i = 0; i < 60; i++) p = addRow(p, i % 2 ? 'text' : 'overlay').plan;
    const effects = Array.from({ length: 3000 }, (_, i) => clip(`c${i}`, i % 3 ? `overlay-${2 + (i % 30)}` : 'text', i * 0.1, i * 0.1 + 2));
    p = { ...p, effects };
    const t0 = performance.now();
    for (let k = 0; k < 20; k++) {
      const q = { ...p };
      layoutLanes(q);
      renderList(q);
    }
    // a pathological (quadratic) layout takes seconds here; a linear one a few ms (generous: CI machines are busy)
    expect((performance.now() - t0) / 20).toBeLessThan(250);
  });
});

describe('row commands: one undo step each', () => {
  const start = plan(clip('o', 'overlay', 0, 4), clip('t', 'text', 1, 3, { fx: 'kinetic' }));
  beforeEach(() => {
    useEditor.setState({ catalog, duration: 60, fps: 30, history: createHistory({ plan: start, words: [], edl: null }), selection: [] });
  });
  const steps = () => useEditor.getState().history.entries.length;

  it('add, rename, reorder, delete with clips, undo and redo', () => {
    const id = addRowOf('overlay');
    expect(id).toBe('overlay-2');
    renameRowTo(id, 'Logos');
    moveRowTo(id, 3);
    expect(steps()).toBe(4);
    expect(groupRows(getDoc().plan, 'layers').map((r) => r.id)).toEqual(['overlay', 'text', 'captions', 'overlay-2']);
    // a clip on the row, then delete the row: the clip goes with it in the same step
    useEditor.setState({ selection: ['o'] });
    moveToNewRowAction(['o'], 'overlay');
    expect(get(getDoc().plan, 'o').track).toBe('overlay-3');
    deleteRowWithClips('overlay-3');
    expect(getDoc().plan.effects.map((c) => c.id)).toEqual(['t']);
    undo();
    expect(get(getDoc().plan, 'o').track).toBe('overlay-3');
    expect(planRows(getDoc().plan).some((r) => r.id === 'overlay-3')).toBe(true);
    undo();
    expect(get(getDoc().plan, 'o').track).toBe('overlay');
    expect(planRows(getDoc().plan).some((r) => r.id === 'overlay-3')).toBe(false);
    redo();
    redo();
    expect(getDoc().plan.effects.map((c) => c.id)).toEqual(['t']);
    undo();
    undo();
    undo();
    expect(planRows(getDoc().plan).find((r) => r.id === 'overlay-2')!.name).toBe('Logos');
    expect(groupRows(getDoc().plan, 'layers')[0].id).toBe('overlay-2');
    undo();
    undo();
    expect(samePlan(getDoc().plan, start)).toBe(true);
  });

  it('adding an effect where its row is busy puts it on a new row (one step with the row)', () => {
    const id = addEffect('orbit', 1);
    expect(get(getDoc().plan, id!).track).toBe('overlay-2');
    expect(steps()).toBe(2);
    const id2 = addEffect('orbit', 30, { newRow: true });
    expect(get(getDoc().plan, id2!).track).toBe('overlay-3');
    expect(useEditor.getState().history.entries[2].label).toMatch(/on a new row Overlay 3/);
    undo();
    expect(planRows(getDoc().plan).some((r) => r.id === 'overlay-3')).toBe(false);
  });
});

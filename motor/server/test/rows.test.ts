// Rows (docs/CONTRACT.md "Rows"): plan validation and backward compatibility, the row model, and the row tools over
// MCP (list_rows / add_row / update_row / remove_row, edit_clips row ops, track "new"), each one undoable revision.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkPlan } from '../src/services/plan.js';
import { addRow, deleteRow, kindOf, moveRow, planRows, rowsView } from '../src/services/rows.js';
import { overlapWarnings } from '../src/services/fxcheck.js';
import type { Plan } from '../src/types.js';
import { CATALOG, session, type Call } from './ai-helpers.js';

describe('plan rows: validation and old plans', () => {
  it('an old plan (no rows) is kept as it is: original rows only', () => {
    const r = checkPlan({ tracks: { overlay: { hidden: true } }, effects: [{ fx: 'orbit', start: 0, end: 1, track: 'overlay' }, { fx: 'text', start: 0, end: 1 }] }, { catalog: CATALOG });
    expect(r.ok).toBe(true);
    expect(r.plan!.tracks).toEqual({ overlay: { hidden: true } });
    expect(r.plan!.effects.map((c) => c.track)).toEqual(['overlay', 'text']);
    expect(planRows(r.plan!).map((x) => x.id)).toEqual(['camera', 'overlay', 'text', 'captions', 'transitions', 'grade', 'audio']);
    expect(r.warnings).toEqual([]);
  });

  it('added rows, a list form, "video" = the lowest video row, bad entries', () => {
    const r = checkPlan(
      {
        tracks: [
          { id: 'overlay-2', kind: 'overlay', name: 'Logos' },
          { id: 'video-2', kind: 'video' },
          { id: 'text-3', kind: 'camera' },
        ],
        effects: [
          { fx: 'orbit', start: 0, end: 1, track: 'overlay-2' },
          { fx: 'orbit', start: 0, end: 1, track: 'video' },
          { fx: 'orbit', start: 0, end: 1, track: 'nope' },
        ],
      },
      { catalog: CATALOG },
    );
    expect(r.ok).toBe(true);
    expect(r.plan!.tracks).toEqual({ 'overlay-2': { kind: 'overlay', name: 'Logos', order: 2 }, 'video-2': { kind: 'video', order: 1 }, 'text-3': { order: 0 } });
    expect(r.plan!.effects.map((c) => c.track)).toEqual(['overlay-2', 'video-2', 'nope']);
    expect(r.warnings.map((w) => w.path)).toEqual(['tracks.text-3.kind', 'effects[2].track']);
    const bad = checkPlan({ tracks: { 'overlay-2': { order: 'high' } }, effects: [] });
    expect(bad.ok).toBe(false);
    expect(bad.errors[0]!.path).toBe('tracks.overlay-2.order');
  });

  it('row model: add on top, reorder renumbers the group, delete takes the clips', () => {
    const p: Plan = { effects: [{ id: 'a', fx: 'orbit', start: 0, end: 2, track: 'overlay' }] };
    const a = addRow(p, 'overlay');
    expect(a).toMatchObject({ id: 'overlay-2', plan: { tracks: { 'overlay-2': { kind: 'overlay', name: 'Overlay 2', order: 1 } } } });
    const m = moveRow(a.plan, 'overlay-2', 3);
    expect(rowsView(m).filter((r) => r.group === 'layers').map((r) => `${r.id}:${r.order}`)).toEqual(['overlay:3', 'text:2', 'captions:1', 'overlay-2:0']);
    const withClip = { ...a.plan, effects: [...a.plan.effects, { id: 'b', fx: 'sticker', start: 0, end: 1, track: 'overlay-2' }] };
    expect(deleteRow(withClip, 'overlay-2').effects.map((c) => c.id)).toEqual(['a']);
    expect(deleteRow(withClip, 'overlay')).toBe(withClip);
    expect(kindOf('video')).toBe(null);
    expect(kindOf('audio-2')).toBe('audio');
  });

  it('"two graphics at once" is not raised for clips stacked on purpose on their own rows', () => {
    const base: Plan = {
      effects: [
        { id: 'a', fx: 'orbit', start: 0, end: 3, track: 'overlay' },
        { id: 'b', fx: 'sticker', start: 1, end: 2, track: 'overlay' },
      ],
    };
    expect(overlapWarnings(base.effects[1]!, base, CATALOG).some((w) => w.msg.includes('two graphics at once'))).toBe(true);
    const stacked = { ...addRow(base, 'overlay').plan };
    stacked.effects = [base.effects[0]!, { ...base.effects[1]!, track: 'overlay-2' }];
    expect(overlapWarnings(stacked.effects[1]!, stacked, CATALOG)).toEqual([]);
    // an undeclared added row shares order 0 with the original rows: still one layer, still warned
    const shared = { effects: [base.effects[0]!, { ...base.effects[1]!, track: 'overlay-5' }] };
    expect(overlapWarnings(shared.effects[1]!, shared, CATALOG).length).toBe(1);
  });
});

describe('row tools over MCP', () => {
  let s: Awaited<ReturnType<typeof session>>;
  let call: Call;
  let id: string;
  beforeAll(async () => {
    s = await session({ effects: [{ id: 'c_card', fx: 'refs', start: 1, end: 5, track: 'overlay' }] });
    call = s.call;
    id = s.id;
  });
  afterAll(() => s.close());

  const rows = async () => (await call('list_rows', { id })).data.rows as { id: string; name: string; order: number; clips: number; group: string; hidden?: boolean }[];

  it('lists the original rows of an old plan', async () => {
    const r = await rows();
    expect(r.map((x) => x.id)).toEqual(['camera', 'overlay', 'text', 'captions', 'transitions', 'grade', 'audio']);
    expect(r.find((x) => x.id === 'overlay')!.clips).toBe(1);
    const p = (await call('get_project', { id })).data;
    expect(p.rows.length).toBe(7);
  });

  it('add_row, a clip on it, rename / move / hide, all undoable', async () => {
    const before = (await call('get_plan', { id })).data;
    const a = (await call('add_row', { id, kind: 'overlay', name: 'Stickers' })).data;
    expect(a.row).toBe('overlay-2');
    const add = (await call('add_clip', { id, fx: 'sticker', start: 2, end: 3, track: 'overlay-2' })).data;
    expect(add.clip.track).toBe('overlay-2');
    // stacked on purpose: no "two graphics at once"
    expect(add.warnings.some((w: { msg: string }) => w.msg.includes('two graphics at once'))).toBe(false);
    const u = (await call('update_row', { id, row: 'overlay-2', to: 'bottom', hidden: true })).data;
    expect(u.result.action).toMatch(/hidden true.*moved to position 3/);
    const r = await rows();
    expect(r.filter((x) => x.group === 'layers').map((x) => x.id)).toEqual(['overlay', 'text', 'captions', 'overlay-2']);
    expect(r.find((x) => x.id === 'overlay-2')).toMatchObject({ name: 'Stickers', hidden: true, clips: 1 });
    // a clip on a row of another group is refused with the rows listed
    const bad = await call('add_clip', { id, fx: 'sticker', start: 2, end: 3, track: 'camera' });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain('belongs on the "overlay" row or another overlay row, not "camera"');
    const typo = await call('add_clip', { id, fx: 'sticker', start: 2, end: 3, track: 'overlay-9' });
    expect(typo.isError).toBeFalsy(); // an undeclared added row is a row (shares order 0)
    await call('undo', { id });
    await call('undo', { id });
    expect((await rows()).filter((x) => x.group === 'layers').map((x) => x.id)).toEqual(['overlay-2', 'overlay', 'text', 'captions']);
    await call('undo', { id });
    await call('undo', { id });
    expect((await call('get_plan', { id })).data.effects).toEqual(before.effects);
    expect((await rows()).some((x) => x.id === 'overlay-2')).toBe(false);
  });

  it('edit_clips: add_row with a ref, track "new", remove_row needs delete_clips and undo brings the clips back', async () => {
    const r = (
      await call('edit_clips', {
        id,
        ops: [
          { op: 'add_row', kind: 'text', ref: 'titles' },
          { op: 'add', fx: 'text', start: 1, end: 2, track: 'titles', params: { text: 'ONE' } },
          { op: 'add', fx: 'sticker', start: 1.5, end: 2.5, track: 'new' },
          { op: 'add', fx: 'lean-in', start: 0, end: 2, track: 'new' },
        ],
      })
    ).data;
    expect(r.ok).toBe(true);
    const tracks = r.clips.map((c: { fx: string; track: string }) => `${c.fx}:${c.track}`).sort();
    expect(tracks).toEqual(['lean-in:camera-2', 'sticker:overlay-2', 'text:text-2']);
    expect(r.results.filter((x: { row?: string }) => x.row).map((x: { row: string }) => x.row)).toEqual(['text-2', 'overlay-2', 'camera-2']);
    const refused = await call('remove_row', { id, row: 'text-2' });
    expect(refused.isError).toBe(true);
    expect(refused.text).toContain('delete_clips: true');
    expect((await call('remove_row', { id, row: 'overlay' })).text).toContain('original row');
    const gone = (await call('remove_row', { id, row: 'text-2', delete_clips: true })).data;
    expect(gone.result.action).toBe('removed row text-2 and its 1 clip');
    let plan = (await call('get_plan', { id })).data;
    expect(plan.effects.some((c: { fx: string }) => c.fx === 'text')).toBe(false);
    expect(plan.tracks['text-2']).toBeUndefined();
    await call('undo', { id });
    plan = (await call('get_plan', { id })).data;
    expect(plan.effects.find((c: { fx: string }) => c.fx === 'text').track).toBe('text-2');
    expect(plan.tracks['text-2']).toMatchObject({ kind: 'text' });
    const t = (await call('get_timeline', { id })).data;
    expect(Object.keys(t.lanes)).toEqual(expect.arrayContaining(['text-2', 'overlay-2', 'camera-2']));
    expect(t.rows[0].id).toBe('camera-2');
  });

  it('row tools only write the project plan (source untouched)', async () => {
    const src = path.join(s.fx.root, 'clip.mp4');
    const st = await fs.stat(src);
    await call('add_row', { id, kind: 'audio' });
    const st2 = await fs.stat(src);
    expect(st2.mtimeMs).toBe(st.mtimeMs);
    expect(st2.size).toBe(st.size);
    const bad = await call('add_row', { id, kind: 'transitions' });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain('one transition per cut');
  });
});

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { History } from '../src/services/history.js';
import { Studio } from '../src/services/studio.js';
import type { Plan } from '../src/types.js';
import { makeFixture, type Fixture } from './helpers.js';

const plan = (n: number): Plan => ({ version: 2, effects: Array.from({ length: n }, (_, i) => ({ id: `c_${i}`, fx: 'orbit', start: i, end: i + 1 })) });

let fx: Fixture;
beforeEach(async () => {
  fx = await makeFixture();
});
afterEach(async () => {
  await fx.cleanup();
});

describe('History', () => {
  it('records revisions as NNNNNN.json and walks undo/redo', async () => {
    const h = new History(fx.dir);
    await h.record(plan(1), { summary: 'one', source: 'api', initial: plan(0) });
    await h.record(plan(2), { summary: 'two', source: 'api' });
    await h.record(plan(3), { summary: 'three', source: 'api' });
    const files = (await fs.readdir(path.join(fx.dir, 'history'))).sort();
    expect(files).toEqual(['000001.json', '000002.json', '000003.json', '000004.json', 'index.json']);
    expect((await h.list()).map((r) => r.summary)).toEqual(['initial', 'one', 'two', 'three']);

    expect((await h.undo())!.plan.effects).toHaveLength(2);
    expect((await h.undo())!.plan.effects).toHaveLength(1);
    expect((await h.redo())!.plan.effects).toHaveLength(2);
    expect((await h.state()).cursor).toBe(3);
    // a new change after undo clears redo, history stays append-only
    await h.record(plan(5), { summary: 'five', source: 'api' });
    expect(await h.redo()).toBeNull();
    expect((await h.state()).count).toBe(5);
    expect((await h.undo())!.rev).toBe(3);
  });

  it('skips identical revisions', async () => {
    const h = new History(fx.dir);
    expect(await h.record(plan(1), { summary: 'a', source: 'api' })).not.toBeNull();
    expect(await h.record(plan(1), { summary: 'b', source: 'api' })).toBeNull();
    expect((await h.list()).length).toBe(1);
  });

  it('rebuilds a lost index from the revision files', async () => {
    const h = new History(fx.dir);
    await h.record(plan(1), { summary: 'a', source: 'api' });
    await h.record(plan(2), { summary: 'b', source: 'api' });
    await fs.rm(path.join(fx.dir, 'history', 'index.json'));
    const h2 = new History(fx.dir);
    expect((await h2.list()).map((r) => r.rev)).toEqual([1, 2]);
    expect((await h2.undo())!.plan.effects).toHaveLength(1);
  });
});

describe('ProjectStore plan writes + server-side undo', () => {
  it('writes plan.json atomically with ids, records history, undo/redo rewrite the file', async () => {
    const studio = new Studio(fx.cfg);
    const [ref] = await studio.projects.scan();
    expect(ref).toBeDefined();
    const id = ref!.id;
    const events: unknown[] = [];
    studio.bus.on((e) => events.push(e));

    const before = await studio.getPlan(id);
    const added = await studio.addClip(id, { fx: 'flash', start: 2, end: 2.2, params: { amount: '0.7' } });
    expect(added.clip.id).toMatch(/^c_/);
    const onDisk = JSON.parse(await fs.readFile(path.join(fx.dir, 'plan.json'), 'utf8')) as Plan;
    expect(onDisk.effects).toHaveLength(before.effects.length + 1);
    expect(onDisk.effects.every((c) => typeof c.id === 'string')).toBe(true);
    expect(onDisk.custom_key).toEqual({ keep: true });
    expect(events.some((e) => (e as { type: string; source: string }).type === 'project')).toBe(true);
    // no temp files left behind
    expect((await fs.readdir(fx.dir)).filter((n) => n.endsWith('.tmp'))).toEqual([]);

    await studio.moveClip(id, added.clip.id, 4);
    expect((await studio.getPlan(id)).effects.find((c) => c.id === added.clip.id)).toMatchObject({ start: 4, end: 4.2 });

    const hist = await studio.history(id);
    expect(hist.revisions.map((r) => r.summary)).toEqual(['initial', '+flash at 2', `move ${added.clip.id} to 4`]);

    const u1 = await studio.undo(id);
    expect(u1.ok).toBe(true);
    expect((await studio.getPlan(id)).effects.find((c) => c.id === added.clip.id)).toMatchObject({ start: 2 });
    await studio.undo(id);
    expect((await studio.getPlan(id)).effects).toHaveLength(before.effects.length);
    expect((await studio.undo(id)).ok).toBe(false);
    await studio.redo(id);
    expect((await studio.getPlan(id)).effects).toHaveLength(before.effects.length + 1);

    // revert is a new revision (undoable)
    const r = await studio.revert(id, 1);
    expect(r.plan.effects).toHaveLength(before.effects.length);
    expect((await studio.history(id)).revisions.at(-1)!.summary).toBe('revert to 1');
  });

  it('rejects invalid plans without touching the file', async () => {
    const studio = new Studio(fx.cfg);
    const [ref] = await studio.projects.scan();
    const file = path.join(fx.dir, 'plan.json');
    const text = await fs.readFile(file, 'utf8');
    await expect(studio.setPlan(ref!.id, { effects: [{ fx: 'orbit', start: 3, end: 1 }] })).rejects.toMatchObject({ statusCode: 400 });
    expect(await fs.readFile(file, 'utf8')).toBe(text);
  });
});

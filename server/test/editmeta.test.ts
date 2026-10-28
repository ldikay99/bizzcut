// Edit summaries from the editor, and edl / words edits as revisions that undo / redo / revert restore.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Studio } from '../src/services/studio.js';
import { makeFixture, type Fixture } from './helpers.js';

let fx: Fixture;
let studio: Studio;
beforeEach(async () => {
  fx = await makeFixture();
  studio = new Studio(fx.cfg);
});
afterEach(async () => {
  studio.jobs.cancelAll();
  await fx.cleanup();
});

const readEdl = async () => JSON.parse(await fs.readFile(path.join(fx.dir, 'edl.json'), 'utf8')) as { segments: { start: number; end: number }[] };

describe('edit summaries and file snapshots', () => {
  it('stores the summary and source the editor sends with a plan save', async () => {
    const [ref] = await studio.projects.scan();
    const id = ref!.id;
    const plan = await studio.getPlan(id);
    plan.effects[0] = { ...plan.effects[0]!, start: 1.2, end: 2.2 };
    await studio.setPlan(id, plan, 'Moved Hook title to 1.20 s', undefined, 'editor');
    const last = (await studio.history(id)).revisions.at(-1)!;
    expect(last).toMatchObject({ summary: 'Moved Hook title to 1.20 s', source: 'editor' });
  });

  it('an edl edit is a revision; undo restores the previous edl (and asks for a re-cut), redo brings it back', async () => {
    const [ref] = await studio.projects.scan();
    const id = ref!.id;
    await studio.setPlan(id, await studio.getPlan(id), 'baseline', undefined, 'editor');
    const original = await readEdl();
    await studio.setEdl(id, { segments: [{ start: 0, end: 5 }, { start: 7.2, end: 12.4 }] }, undefined, { summary: 'Trimmed Video piece 1', source: 'editor' });
    const hist = (await studio.history(id)).revisions;
    expect(hist.at(-1)).toMatchObject({ summary: 'Trimmed Video piece 1', source: 'editor', files: ['edl'] });
    expect((await readEdl()).segments[0]!.end).toBe(5);

    const u = (await studio.undo(id)) as { ok: boolean; edlChanged?: boolean; job?: unknown };
    expect(u.ok).toBe(true);
    expect(u.edlChanged).toBe(true);
    expect(u.job).toBeTruthy();
    expect((await readEdl()).segments).toEqual(original.segments);

    await studio.redo(id);
    expect((await readEdl()).segments[0]!.end).toBe(5);
  });

  it('edl keeps the edit order and the per-piece voice settings', async () => {
    const [ref] = await studio.projects.scan();
    const id = ref!.id;
    await studio.setEdl(id, { segments: [{ start: 7.2, end: 12.4, audio_offset: 0.12, gain_db: -3 }, { start: 0, end: 6.8, mute_audio: true }] });
    const edl = await readEdl();
    expect(edl.segments).toEqual([{ start: 7.2, end: 12.4, audio_offset: 0.12, gain_db: -3 }, { start: 0, end: 6.8, mute_audio: true }]);
    await expect(studio.setEdl(id, { segments: [{ start: 0, end: 5 }, { start: 4, end: 8 }] })).rejects.toThrow();
  });

  it('words edits are revisions too and revert restores them', async () => {
    const [ref] = await studio.projects.scan();
    const id = ref!.id;
    await studio.setPlan(id, await studio.getPlan(id), 'baseline', undefined, 'editor');
    const revBefore = (await studio.history(id)).revisions.at(-1)!.rev;
    await studio.setWords(id, [{ w: 'Hi', s: 0, e: 0.4 }, { w: 'there.', s: 0.4, e: 0.9 }], undefined, { summary: 'Edited a word', source: 'editor' });
    expect((await studio.history(id)).revisions.at(-1)).toMatchObject({ summary: 'Edited a word', files: ['words'] });
    await studio.revert(id, revBefore);
    const words = JSON.parse(await fs.readFile(path.join(fx.dir, 'words_out.json'), 'utf8')) as { w: string }[];
    expect(words[0]!.w).toBe('Hello');
  });
});

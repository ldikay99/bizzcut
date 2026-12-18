import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Studio } from '../src/services/studio.js';
import type { Plan } from '../src/types.js';
import { makeFixture, type Fixture } from './helpers.js';

let fx: Fixture;
let studio: Studio;
let id: string;

/** the engine records the plan it was given and writes it as its output */
function fakeEngine(s: Studio) {
  const runs: Plan[] = [];
  (s.engine as unknown as { run: unknown }).run = async (_cmd: string, args: string[]) => {
    if (args[0] === '--presets') return { ok: false, code: 1, result: {}, error: 'no presets', detail: null, jsonMode: true, canceled: false };
    runs.push(JSON.parse(await fs.readFile(args[1]!, 'utf8')) as Plan);
    await fs.mkdir(path.dirname(args[2]!), { recursive: true });
    await fs.writeFile(args[2]!, '{}');
    return { ok: true, code: 0, result: {}, error: null, detail: null, jsonMode: true, canceled: false };
  };
  return runs;
}

beforeEach(async () => {
  fx = await makeFixture();
  studio = new Studio(fx.cfg);
  id = (await studio.projects.scan())[0]!.id;
});
afterEach(async () => {
  await fx.cleanup();
});

const clip = (runs: Plan[], id: string) => runs.at(-1)!.effects.find((c) => c.id === id)!;

describe('render plan', () => {
  it('captions without words read the project words, like the live preview', async () => {
    const runs = fakeEngine(studio);
    const ref = await studio.projects.resolve(id);
    const other = path.join(fx.root, 'other.words.json');
    await studio.projects.updatePlan(ref, (plan) => {
      plan.effects.push({ id: 'cap1', fx: 'captions', start: 0, end: 1, track: 'captions' });
      plan.effects.push({ id: 'cap2', fx: 'captions', start: 1, end: 2, track: 'captions', words: other });
    });
    const job = await studio.render(id);
    expect((await studio.jobs.wait(job.id)).state).toBe('done');
    expect(path.resolve(String(clip(runs, 'cap1').words))).toBe(path.join(ref.dir, 'words_out.json'));
    expect(clip(runs, 'cap2').words).toBe(other);
  });

  it('without words_out.json and without words nothing is invented', async () => {
    const runs = fakeEngine(studio);
    const ref = await studio.projects.resolve(id);
    await fs.rm(path.join(ref.dir, 'words_out.json'));
    await studio.projects.updatePlan(ref, (plan) => {
      plan.effects.push({ id: 'cap1', fx: 'captions', start: 0, end: 1, track: 'captions' });
    });
    const job = await studio.render(id);
    expect((await studio.jobs.wait(job.id)).state).toBe('done');
    expect(clip(runs, 'cap1').words).toBeUndefined();
  });

  it('captions naming a words_out.json that was never written read the transcript words', async () => {
    const runs = fakeEngine(studio);
    const ref = await studio.projects.resolve(id);
    const own = path.join(ref.dir, 'words_out.json');
    await fs.rm(own);
    const analysis = JSON.parse(await fs.readFile(path.join(ref.dir, 'analysis.json'), 'utf8'));
    analysis.words = [{ w: 'Hola', s: 0.1, e: 0.5 }, { w: 'mundo.', s: 0.5, e: 0.9 }];
    await fs.writeFile(path.join(ref.dir, 'analysis.json'), JSON.stringify(analysis));
    await studio.projects.updatePlan(ref, (plan) => {
      plan.effects.push({ id: 'cap1', fx: 'captions', start: 0, end: 1, track: 'captions', words: own.replace(/\\/g, '/') });
    });
    const job = await studio.render(id);
    expect((await studio.jobs.wait(job.id)).state).toBe('done');
    const file = String(clip(runs, 'cap1').words);
    expect(path.basename(file)).toMatch(/^\.words\.[0-9a-f]{12}\.json$/);
    expect(JSON.parse(await fs.readFile(file, 'utf8')).map((w: { w: string }) => w.w)).toEqual(['Hola', 'mundo.']);
  });
});

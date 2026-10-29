// A cut that is not the edl (cut before a reorder was kept, by an engine that sorted the pieces, without the gaps of a
// lift): renders and exports must never use it - the server cuts it again first, once per edl content.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { timelineIsEdl } from '../src/services/projects.js';
import { Studio } from '../src/services/studio.js';
import { makeFixture, SAMPLE_TIMELINE } from './helpers.js';

const seg = (src_start: number, src_end: number, out_start: number, out_end: number) => ({ src_start, src_end, out_start, out_end });

describe('is the cut the edl?', () => {
  it('compares pieces, order and gaps on whole frames (a split is the same cut)', () => {
    const edl = { fps: 30, segments: [{ start: 0, end: 6.8 }, { start: 7.2, end: 12.4 }] };
    expect(timelineIsEdl(SAMPLE_TIMELINE, edl)).toBe(true);
    expect(timelineIsEdl(SAMPLE_TIMELINE, { ...edl, segments: [{ start: 0, end: 3 }, { start: 3, end: 6.8 }, { start: 7.2, end: 12.4 }] })).toBe(true);
    // reordered in the editor, but the cut was sorted by source time
    expect(timelineIsEdl(SAMPLE_TIMELINE, { ...edl, segments: [{ start: 7.2, end: 12.4 }, { start: 0, end: 6.8 }] })).toBe(false);
    // a lift left a gap the cut does not have
    expect(timelineIsEdl(SAMPLE_TIMELINE, { ...edl, segments: [{ start: 0, end: 6.8 }, { start: 7.2, end: 12.4, gap_before: 1 }] })).toBe(false);
    expect(timelineIsEdl({ fps: 30, duration: 13, segments: [seg(0, 6.8, 0, 6.8), seg(7.2, 12.4, 7.8, 13)] }, { ...edl, segments: [{ start: 0, end: 6.8 }, { start: 7.2, end: 12.4, gap_before: 1 }] })).toBe(true);
  });
});

describe('a stale cut is cut again before anything reads it', () => {
  let fx: Awaited<ReturnType<typeof makeFixture>>;
  let studio: Studio;
  let id: string;
  beforeEach(async () => {
    fx = await makeFixture();
    studio = new Studio(fx.cfg);
    await studio.projects.scan();
    id = (await studio.listProjects())[0]!.id;
  });
  afterEach(async () => {
    for (const j of studio.jobs.list({ active: true })) studio.jobs.cancel(j.id);
    await fx.cleanup();
  });

  it('starts one re-cut for a reordered edl, none for a current one, and never loops', async () => {
    const ref = await studio.projects.resolve(id);
    expect(await studio.refreshStaleCut(ref)).toBe(false);
    await fs.writeFile(path.join(fx.dir, 'edl.json'), JSON.stringify({ fps: 30, segments: [{ start: 7.2, end: 12.4 }, { start: 0, end: 6.8 }] }));
    expect(await studio.refreshStaleCut(ref)).toBe(true);
    expect(studio.jobs.list({ project: id }).filter((j) => j.kind === 'cut')).toHaveLength(1);
    // the job runs (and fails here: no engine) - the same edl is not tried again
    for (const j of studio.jobs.list({ project: id })) await studio.jobs.wait(j.id).catch(() => undefined);
    expect(await studio.refreshStaleCut(ref)).toBe(false);
  });
});

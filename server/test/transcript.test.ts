import { describe, expect, it } from 'vitest';
import { edlTimeline, wordsToEdit } from '../src/services/projects.js';
import { cutLines, sameSegments, wordsPending } from '../src/services/studio.js';
import { JobQueue } from '../src/services/jobs.js';
import { EventBus } from '../src/services/events.js';

describe('words that arrive after the project opened', () => {
  it('knows when an analysis still waits for its words', () => {
    expect(wordsPending({ transcript_state: 'pending' })).toBe(true);
    expect(wordsPending({ transcript_state: 'running' })).toBe(true);
    expect(wordsPending({ transcript_state: 'done' })).toBe(false);
    expect(wordsPending({})).toBe(false); // analyses made before the words could come later
    expect(wordsPending(null)).toBe(false);
  });

  it('maps words to edit time before the first cut exists, through the timeline its edl will have', () => {
    const tl = edlTimeline({ segments: [{ start: 4, end: 10, suggested: 'remove' }, { start: 0, end: 4 }], fps: 30 });
    expect(tl.duration).toBe(10);
    expect(tl.segments.map((s) => [s.src_start, s.out_start])).toEqual([[0, 0], [4, 4]]);
    // the whole video is kept: edit time = source time
    expect(wordsToEdit([{ w: 'hola', s: 5.2, e: 5.6 }], tl)).toEqual([{ w: 'hola', s: 5.2, e: 5.6 }]);
  });

  it('compares pieces to the millisecond, suggestions included', () => {
    const a = [{ start: 0, end: 1.2344 }, { start: 1.2344, end: 3, suggested: 'remove' as const }];
    expect(sameSegments(a, [{ start: 0, end: 1.2341 }, { start: 1.2341, end: 3, suggested: 'remove' }])).toBe(true);
    expect(sameSegments(a, [{ start: 0, end: 1.2344 }, { start: 1.2344, end: 3 }])).toBe(false);
    expect(sameSegments(a, a.slice(0, 1))).toBe(false);
  });

  it('builds the first cut from an analysis without dropping anything', () => {
    const segs = cutLines({ duration: 20, suggested_keep: [{ s: 0, e: 8 }, { s: 11, e: 20 }], dead_air: [{ s: 8, e: 11, kind: 'dead air' }] });
    expect(segs[0]!.start).toBe(0);
    expect(segs.at(-1)!.end).toBe(20);
    expect(segs.filter((s) => s.suggested).map((s) => [s.start, s.end])).toEqual([[8, 11]]);
  });
});

describe('transcribe jobs', () => {
  it('never hold up cuts or renders of the same project, and join a running one', async () => {
    const q = new JobQueue(new EventBus());
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const words = q.submit({ kind: 'transcribe', project: 'p', run: () => gate });
    expect(q.submit({ kind: 'transcribe', project: 'p', run: async () => 1 }).id).toBe(words.id);
    const cut = q.submit({ kind: 'cut', project: 'p', run: async () => 'cut' });
    const render = q.submit({ kind: 'render', project: 'p', run: async () => 'render' });
    expect((await q.wait(cut.id)).state).toBe('done');
    expect((await q.wait(render.id)).state).toBe('done');
    expect(q.get(words.id)!.state).toBe('running');
    release();
    expect((await q.wait(words.id)).state).toBe('done');
  });
});

// Retake detection (services/retakes.ts) on scripted takes, and find_retakes / cut_retakes through MCP.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { altHooks, findCandidates, norm, type Tok } from '../src/services/retakes.js';
import { session, TIMELINE } from './ai-helpers.js';

/** '|' is a 1.2 s pause; words are 0.3 s apart */
function take(text: string): Tok[] {
  const toks: Tok[] = [];
  let t = 0;
  for (const part of text.split('|')) {
    for (const w of part.trim().split(/\s+/).filter(Boolean)) {
      toks.push({ text: w, start: Math.round(t * 100) / 100, end: Math.round((t + 0.25) * 100) / 100 });
      t += 0.3;
    }
    t += 1.2;
  }
  return toks;
}
const run = (text: string, opts = {}) => findCandidates(take(text), opts).map((c) => [c.kind, c.text]);

describe('retake candidates', () => {
  it('a line said again is a retake; the first attempt is the candidate', () => {
    expect(run('so the main thing is money | so the main thing is that money compounds over time.')).toEqual([['retake', 'so the main thing is money']]);
  });
  it('an opening repeated inside a clause is a false start', () => {
    expect(run('the thing about the thing about money is simple.')).toEqual([['false_start', 'the thing about']]);
  });
  it('a clean take finds nothing', () => {
    expect(run('I moved to Lisbon last year. | The rent was half what I paid before.')).toEqual([]);
  });
  it('um and talking to yourself are found; um is always cut, not a place to look', () => {
    const got = run('um I think so. | wait sorry | I think this works.');
    expect(got).toEqual(expect.arrayContaining([['filler', 'um'], ['meta', 'wait'], ['meta', 'sorry']]));
    expect(findCandidates(take('um yes.')).map((c) => c.check)).toEqual([false]);
  });
  it('every earlier attempt of a line said three times is a candidate', () => {
    const got = run('and to break down, | and to break down competitor ads, | and to break down competitor ads for the whole niche.');
    expect(got.map(([k]) => k)).toEqual(['retake', 'retake']);
    expect(got[0]![1]).toBe('and to break down,');
  });
  it('a list is not a retry', () => {
    expect(run('it costs a lot of tokens and a lot of money.')).toEqual([]);
  });
  it('a comparison "like" stays, a hesitation "like" is a candidate', () => {
    expect(run('models like Claude are fast.')).toEqual([]);
    expect(run('and like, it works.').map(([k]) => k)).toContain('filler');
  });
  it('works in any language: accents fold, the caller gives the fillers and meta of the language', () => {
    expect(norm('Así ES, ¿no?')).toBe('asi es no');
    const es = 'entonces lo más importante es | entonces lo más importante es que el dinero crece. | o sea, perdón, empiezo otra vez.';
    const got = run(es, { extra_fillers: ['o sea'], extra_meta: ['perdón', 'empiezo otra vez'] });
    expect(got).toEqual(expect.arrayContaining([['retake', 'entonces lo más importante es'], ['filler', 'o sea,'], ['meta', 'perdón,']]));
    expect(run('eh bueno.').map(([k]) => k)).toEqual(['filler']);
  });
  it('takes of the opening line after the call to action are alternate hooks, never retakes', () => {
    const HOOK = 'most people edit their videos backwards.';
    const BODY =
      'start with the ending you want the viewer to remember. | then write the line that gets them there. | film that line three times and keep the cleanest one. | ' +
      'cut every pause longer than a breath. | put a caption on the word that carries the idea. | zoom in when the point lands, not before. | ' +
      'add sound only where something changes on screen. | watch it once muted to check the captions. | play it back loud for the pace. | post it at the hour your audience is awake.';
    const toks = take(`${HOOK} | ${BODY} | follow for the next part. | ${HOOK} | most people edit their videos the wrong way round.`);
    expect(altHooks(toks)).toHaveLength(2);
    const c = findCandidates(toks);
    expect(c.filter((x) => x.kind === 'alt_hook').map((x) => [x.text, x.hook])).toEqual([[HOOK, 1], ['most people edit their videos the wrong way round.', 2]]);
    expect(c.some((x) => x.kind === 'retake')).toBe(false);
  });
  it('a cut range runs from the first word to the start of what is kept', () => {
    const toks = take('the thing about the thing about money is simple.');
    const [c] = findCandidates(toks);
    expect(c!.start).toBeCloseTo(0, 2);
    expect(c!.end).toBeCloseTo(toks[3]!.start - 0.03, 3);
  });
});

describe('find_retakes / cut_retakes through MCP', () => {
  let s: Awaited<ReturnType<typeof session>>;
  afterEach(async () => {
    await s?.close();
  });
  it('suggests, shows how the joins read, then cuts exactly the chosen ones in one undo step', async () => {
    s = await session();
    const { call, id } = s;
    // a 12 s take with a retake at the start
    const words = 'So the real problem | So the real problem with most reels is the hook . um Nobody watches the first second . Follow for more .'
      .split(' ')
      .map((w, i) => ({ w, s: Math.round(i * 0.4 * 1000) / 1000, e: Math.round((i * 0.4 + 0.35) * 1000) / 1000 }))
      .filter((x) => x.w !== '|');
    await fs.writeFile(path.join(s.fx.dir, 'words_out.json'), JSON.stringify(words));
    await fs.writeFile(path.join(s.fx.dir, 'edl.json'), JSON.stringify({ fps: 30, audio: 'voice', segments: TIMELINE.segments.map((g) => ({ start: g.src_start, end: g.src_end })) }));
    (s.studio.engine as unknown as { run: unknown }).run = async () => ({ ok: true, code: 0, result: {}, error: null, detail: null, jsonMode: true, canceled: false });

    const found = await call('find_retakes', { id });
    expect(found.isError, found.text).toBeFalsy();
    const kinds = found.data.candidates.map((c: { kind: string }) => c.kind);
    // no pause between the two attempts: a false start (a pause of a second or more makes it a retake)
    expect(kinds).toEqual(expect.arrayContaining(['false_start', 'filler']));
    expect(found.data.transcript.length).toBeGreaterThan(0);
    const retake = found.data.candidates.find((c: { kind: string }) => c.kind === 'false_start');
    expect(retake.text).toBe('So the real problem');
    expect(retake.said_again).toMatch(/^So the real problem with most reels/);

    const before = (await call('get_project', { id })).data;
    const sug = await call('cut_retakes', { id, ids: [retake.id] });
    expect(sug.data.applied).toBe(false);
    expect(sug.data.joins[0].reads).toMatch(/\| So the real problem with most/);
    expect((await call('get_project', { id })).data.revs).toEqual(before.revs);

    const bad = await call('cut_retakes', { id, ids: ['r99'], mode: 'apply' });
    expect(bad.isError).toBe(true);
    expect(bad.text).toMatch(/unknown candidate r99/);

    const cut = await call('cut_retakes', { id, ids: [retake.id], mode: 'apply' });
    expect(cut.isError, cut.text).toBeFalsy();
    expect(cut.data.applied).toBe(true);
    expect(cut.data.removed_seconds).toBeGreaterThan(1);
    const after = (await call('get_transcript', { id })).data.words.map((w: { w: string }) => w.w);
    expect(after.slice(0, 6)).toEqual(['So', 'the', 'real', 'problem', 'with', 'most']);
  });
});

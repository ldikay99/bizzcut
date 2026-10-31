// Control by path (describe_item / set_params) and the editor gestures without a tool before (ripple delete and
// ripple / roll trims of clips, the roll of footage pieces, recent jobs), through MCP only on a scratch 12 s project.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { session, TIMELINE, type Call } from './ai-helpers.js';

let s: Awaited<ReturnType<typeof session>>;
let call: Call;
let id: string;

beforeEach(async () => {
  s = await session();
  await fs.writeFile(path.join(s.fx.dir, 'edl.json'), JSON.stringify({ fps: 30, audio: 'voice', segments: TIMELINE.segments.map((g) => ({ start: g.src_start, end: g.src_end })) }));
  // no engine: a re-cut job just ends
  (s.studio.engine as unknown as { run: unknown }).run = async () => ({ ok: true, code: 0, result: {}, error: null, detail: null, jsonMode: true, canceled: false });
  call = s.call;
  id = s.id;
});
afterEach(async () => {
  await s.close();
});

const plan = async () => (await call('get_plan', { id })).data as Record<string, unknown> & { effects: Record<string, unknown>[] };
const clip = async (cid?: string) => (await plan()).effects.find((c) => c.id === cid)!;
const add = async (ops: Record<string, unknown>[]) => {
  const r = await call('edit_clips', { id, ops });
  expect(r.isError, r.text).toBeFalsy();
  return r.data.results.map((x: { clipId: string }) => x.clipId) as string[];
};

describe('describe_item', () => {
  it('lists every item of the project and every editable value of a clip with its range', async () => {
    const [t] = await add([{ op: 'add', fx: 'text', start: 1, end: 3, params: { text: 'Hello' } }]);
    const idx = (await call('describe_item', { id })).data;
    const items = idx.items.map((x: { item: string }) => x.item);
    expect(items).toEqual(expect.arrayContaining(['settings', 'framing', 'music', 'audio', 'beds', `clips.${t}`, 'pieces', 'words', 'export']));
    expect(idx.paths).toMatch(/clips\.<clipId>\.<param>/);

    const d = (await call('describe_item', { id, item: t })).data;
    expect(d.kind).toBe('clip');
    const by = Object.fromEntries(d.fields.map((f: { path: string }) => [f.path, f]));
    expect(by[`clips.${t}.text`]).toMatchObject({ value: 'Hello', set: true });
    expect(by[`clips.${t}.opacity`]).toMatchObject({ min: 0, max: 1, animatable: true });
    expect(by[`clips.${t}.start`]).toMatchObject({ value: 1, type: 'time' });
    // a param left at its default shows the default
    const size = d.fields.find((f: { path: string; type: string }) => f.path === `clips.${t}.size`);
    expect(size.set).toBe(false);
    expect(size.value).toBe(size.default);

    for (const item of ['settings', 'framing', 'music', 'audio', 'beds', 'pieces', 'pieces.1', 'words.3', 'rows.overlay']) {
      const r = await call('describe_item', { id, item });
      expect(r.isError, `${item}: ${r.text}`).toBeFalsy();
    }
    expect((await call('describe_item', { id, item: 'audio' })).data.fields.find((f: { path: string }) => f.path === 'audio.denoise')).toMatchObject({ min: 0, max: 1 });
    const bad = await call('describe_item', { id, item: 'clips.c_nope' });
    expect(bad.isError).toBe(true);
    expect(bad.text).toMatch(/not found/);
  });
});

describe('set_params', () => {
  it('changes clips, keyframes, rows, beds, settings, framing and the voice in ONE undo step', async () => {
    const [t, z] = await add([
      { op: 'add', fx: 'text', start: 1, end: 3, params: { text: 'Hello' } },
      { op: 'add', fx: 'lean-in', start: 0, end: 3.2 },
    ]);
    const before = await plan();
    const r = await call('set_params', {
      id,
      set: {
        [`clips.${t}.size`]: 0.09,
        [`${t}.color`]: '#FFD60A',
        [`clips.${t}.name`]: 'Title',
        [`clips.${z}.keyframes.zoom`]: [{ t: 0, value: 1, ease: 'inout' }, [2.5, 1.3]],
        'rows.overlay.hidden': true,
        'beds.music.gain_db': -4,
        'settings.grade': 'cinematic',
        'settings.loudness': -12,
        'framing.zoom': 1.1,
        'audio.denoise': 0.6,
        'audio.voice_preset': 'warm',
      },
    });
    expect(r.isError, r.text).toBeFalsy();
    expect(r.data.values[`clips.${t}.size`]).toBe(0.09);
    const p = await plan();
    const c = p.effects.find((x) => x.id === t)!;
    expect(c).toMatchObject({ size: 0.09, color: '#FFD60A', _label: 'Title' });
    expect(p.effects.find((x) => x.id === z)!.keyframes).toEqual({ zoom: [[0, 1, 'inout'], [2.5, 1.3]] });
    expect(p).toMatchObject({ grade: 'cinematic', loudness: -12, framing: { zoom: 1.1, x: 0, y: 0 }, audio: { denoise: 0.6, voice_preset: 'warm' } });
    expect((p.tracks as Record<string, Record<string, unknown>>).overlay).toMatchObject({ hidden: true });
    expect((p.tracks as Record<string, Record<string, unknown>>).music).toMatchObject({ gain_db: -4 });

    // one undo step brings every value back
    expect((await call('undo', { id })).data.ok).toBe(true);
    const back = await plan();
    expect(back.grade).toBe(before.grade);
    expect(back.framing).toBeUndefined();
    expect(back.effects.find((x) => x.id === t)!.size).toBeUndefined();
    expect(back.effects.find((x) => x.id === z)!.keyframes).toBeUndefined();
  });

  it('refuses bad values with how to fix them and saves nothing', async () => {
    const [t] = await add([{ op: 'add', fx: 'text', start: 1, end: 3, params: { text: 'Hello' } }]);
    const rev = (await call('get_project', { id })).data.rev;
    const r = await call('set_params', {
      id,
      set: { [`clips.${t}.opacity`]: 4, 'settings.grade': 'teal', 'framing.zoom': 20, 'audio.denose': 0.5, 'beds.drums.mute': true, 'rows.overlay-9.hidden': true, 'clips.c_zz.size': 1, 'sttings.grade': 'none' },
    });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/grade "teal" is not one of creator, cinematic, natural, none/);
    expect(r.text).toMatch(/framing.zoom = 20 is out of range: allowed 0.1 to 8/);
    expect(r.text).toMatch(/did you mean denoise/);
    expect(r.text).toMatch(/"drums" is not an audio bed/);
    expect(r.text).toMatch(/row overlay-9 not found/);
    expect(r.text).toMatch(/clip c_zz not found/);
    expect(r.text).toMatch(/did you mean "settings"/);
    // a clip value out of the catalog range is checked by the catalog (after the paths themselves are valid)
    const op = await call('set_params', { id, set: { [`clips.${t}.opacity`]: 4 } });
    expect(op.isError).toBe(true);
    expect(op.text).toMatch(/opacity = 4 is out of range: allowed 0 to 1/);
    expect((await call('get_project', { id })).data.rev).toBe(rev);
  });

  it('keeps keyframes in place when the start moves, mixes paths with ops, and dry-runs', async () => {
    const [z] = await add([{ op: 'add', fx: 'lean-in', start: 1, end: 3, params: { keyframes: { zoom: [[0, 1], [1, 1.3]] } } }]);
    const r = await call('set_params', { id, set: { [`clips.${z}.start`]: 1.5 }, ops: [{ op: 'add', fx: 'text', start: 4, end: 5, params: { text: 'Next' } }] });
    expect(r.isError, r.text).toBeFalsy();
    const c = await clip(z);
    expect(c.start).toBe(1.5);
    // the key at 2 s (absolute) is still at 2 s: 0.5 s from the new start
    expect((c.keyframes as { zoom: unknown[][] }).zoom.map((k) => k[0])).toEqual([0, 0.5]);
    expect((await plan()).effects.some((x) => x.text === 'Next')).toBe(true);
    const dry = await call('set_params', { id, set: { 'settings.grade': 'natural' }, dry_run: true });
    expect(dry.data.plan.dry_run).toBe(true);
    expect((await plan()).grade).not.toBe('natural');
  });

  it('sets the voice of footage pieces and caption words in their own revisions', async () => {
    const r = await call('set_params', { id, set: { 'pieces.1.gain_db': 3, 'pieces.2.mute_audio': true, 'words.1.w': 'HERE' } });
    expect(r.isError, r.text).toBeFalsy();
    const edl = JSON.parse(await fs.readFile(path.join(s.fx.dir, 'edl.json'), 'utf8'));
    expect(edl.segments[1].gain_db).toBe(3);
    expect(edl.segments[2].mute_audio).toBe(true);
    expect((await call('get_transcript', { id })).data.words[1].w).toBe('HERE');
    const bad = await call('set_params', { id, set: { 'pieces.9.gain_db': 3 } });
    expect(bad.text).toMatch(/piece 9 does not exist/);
    expect((await call('set_params', { id, set: { 'pieces.1.in': 3 } })).text).toMatch(/set_piece/);
  });
});

describe('timeline gestures', () => {
  it('ripple deletes clips: the later clips of the row close up', async () => {
    const [a, b, c] = await add([
      { op: 'add', fx: 'text', start: 1, end: 2, params: { text: 'A' } },
      { op: 'add', fx: 'text', start: 2, end: 4, params: { text: 'B' } },
      { op: 'add', fx: 'text', start: 5, end: 6, params: { text: 'C' } },
    ]);
    const r = await call('ripple_delete_clips', { id, clipIds: [b] });
    expect(r.isError, r.text).toBeFalsy();
    expect((await plan()).effects.find((x) => x.id === b)).toBeUndefined();
    expect((await clip(c)).start).toBe(3);
    expect((await clip(a)).start).toBe(1);
    // one undo step
    await call('undo', { id });
    expect((await clip(c)).start).toBe(5);
  });

  it('trims, ripple trims and rolls clip edges with the allowed range in errors', async () => {
    const [a, b, c] = await add([
      { op: 'add', fx: 'lean-in', start: 0, end: 2 },
      { op: 'add', fx: 'lean-in', start: 2, end: 4 },
      { op: 'add', fx: 'lean-in', start: 6, end: 7 },
    ]);
    // the camera row does not let clips overlap: a plain trim stops at the neighbour
    const over = await call('trim_clip', { id, clipId: a, edge: 'end', to: 3 });
    expect(over.isError).toBe(true);
    expect(over.text).toMatch(/can go from .* to 2 s/);
    // roll the edit point between a and b
    expect((await call('trim_clip', { id, clipId: a, edge: 'end', to: 1.5, mode: 'roll' })).isError).toBeFalsy();
    expect([(await clip(a)).end, (await clip(b)).start]).toEqual([1.5, 1.5]);
    // ripple the end of b: c follows
    expect((await call('trim_clip', { id, clipId: b, edge: 'end', to: 4.5, mode: 'ripple' })).isError).toBeFalsy();
    expect((await clip(b)).end).toBe(4.5);
    expect((await clip(c)).start).toBe(6.5);
    expect((await call('trim_clip', { id, clipId: c, edge: 'end', to: 5, mode: 'roll' })).text).toMatch(/no clip of row camera touches/);
  });

  it('rolls the edit point between two footage pieces and lists jobs', async () => {
    const pieces0 = (await call('list_pieces', { id, words: false })).data.pieces;
    const r = await call('roll_pieces', { id, piece: 0, to: 3.5 });
    expect(r.isError, r.text).toBeFalsy();
    const pieces = (await call('list_pieces', { id, words: false })).data.pieces;
    expect(pieces[0].out).toBeCloseTo(pieces0[0].out + 0.3, 2);
    expect(pieces[1].in).toBeCloseTo(pieces0[1].in + 0.3, 2);
    expect(pieces[3].end).toBeCloseTo(pieces0[3].end, 3);
    const far = await call('roll_pieces', { id, piece: 0, to: 11 });
    expect(far.isError).toBe(true);
    expect(far.text).toMatch(/can roll from/);
    const jobs = (await call('list_jobs', { id })).data;
    expect(jobs.jobs.some((j: { kind: string }) => j.kind === 'cut')).toBe(true);
  });
});

describe('REST doors', () => {
  it('describe, set by path, retakes, highlights and styles answer over REST like MCP', async () => {
    const { buildApp } = await import('../src/http/app.js');
    const { app, close } = await buildApp(s.studio);
    try {
      const items = (await app.inject({ url: `/api/projects/${id}/items?item=settings` })).json();
      expect(items.fields.map((f: { path: string }) => f.path)).toContain('settings.grade');
      const set = await app.inject({ method: 'POST', url: `/api/projects/${id}/params`, payload: { set: { 'settings.grade': 'natural', 'framing.zoom': 1.1 } } });
      expect(set.statusCode, set.body).toBe(200);
      expect(set.json().values['settings.grade']).toBe('natural');
      const bad = await app.inject({ method: 'POST', url: `/api/projects/${id}/params`, payload: { set: { 'settings.grade': 'teal' } } });
      expect(bad.statusCode).toBe(400);
      expect(bad.body).toMatch(/not one of/);
      const rt = await app.inject({ url: `/api/projects/${id}/retakes` });
      expect(rt.statusCode, rt.body).toBe(200);
      expect(Array.isArray(rt.json().candidates)).toBe(true);
      const hl = await app.inject({ url: `/api/projects/${id}/highlights?min=5&max=10` });
      expect(hl.statusCode, hl.body).toBe(200);
      expect(hl.json().shortlist.length).toBeGreaterThan(0);
      const st = await app.inject({ method: 'POST', url: `/api/projects/${id}/styles/from-project`, payload: { name: 'Rest style' } });
      expect(st.statusCode, st.body).toBe(200);
      expect((await app.inject({ url: '/api/styles' })).json().styles.map((x: { name: string }) => x.name)).toEqual(['Rest style']);
      const ap = await app.inject({ method: 'POST', url: `/api/projects/${id}/styles/apply`, payload: { style: 'Rest style' } });
      expect(ap.statusCode, ap.body).toBe(200);
      expect((await app.inject({ method: 'DELETE', url: '/api/styles/Rest%20style' })).json().deleted).toBe(true);
      const spec = JSON.stringify((await app.inject({ url: '/api/openapi.json' })).json());
      for (const op of ['describeItem', 'setParams', 'findRetakes', 'cutRetakes', 'findHighlights', 'listStyles', 'applyStyle', 'trimRollPieces']) expect(spec).toContain(`"operationId":"${op}"`);
    } finally {
      await close();
    }
  });
});

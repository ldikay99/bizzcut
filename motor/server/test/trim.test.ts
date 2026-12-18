// The trim tools (split, ripple delete, lift, trim, move, close gaps, keep only, cut pauses / phrases) over MCP and
// REST: the edl result, clips and words rippled like the editor, one revision per call that one undo restores
// (plan + edl + words), previews that write nothing, precise validation errors, and the source never touched.
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { TOOL_NAMES } from '../src/mcp/server.js';
import { TRIM_TOOL_NAMES } from '../src/mcp/trimTools.js';
import { layoutEdl, removeRanges } from '../src/services/trim.js';
import { session, type Call } from './ai-helpers.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServer } from '../src/mcp/server.js';
import { mcpActor } from '../src/services/scope.js';

// four pieces, as TIMELINE in ai-helpers: edit 0-3.2 | 3.2-6.8 | 6.8-9.5 | 9.5-12 (source 12.9 s long)
const EDL = { segments: [{ start: 0, end: 3.2 }, { start: 3.6, end: 7.2 }, { start: 7.5, end: 10.2 }, { start: 10.4, end: 12.9 }], fps: 30, audio: 'voice' };
const PLAN = {
  effects: [
    { id: 'c_a', fx: 'text', track: 'text', start: 1, end: 2, text: 'HOOK' },
    { id: 'c_b', fx: 'text', track: 'text', start: 4, end: 5, text: 'MIDDLE' },
    { id: 'c_t', fx: 'flash', track: 'transitions', start: 6.6, end: 7, at: 6.8 },
    { id: 'c_l', fx: 'lean-in', track: 'camera', start: 10, end: 11 },
  ],
};

let s: Awaited<ReturnType<typeof session>>;
let call: Call;
let id: string;
let dir: string;

const read = async (f: string) => JSON.parse(await fs.readFile(path.join(dir, f), 'utf8'));
const files = async () => ({ plan: await read('plan.json'), edl: await read('edl.json'), words: await read('words_out.json') });
const clip = async (cid: string) => ((await read('plan.json')).effects as { id: string; start: number; end: number; [k: string]: unknown }[]).find((c) => c.id === cid);
const revCount = async () => (await s.studio.history(id)).revisions.length;
const settle = async () => {
  for (const j of s.studio.jobs.list({ project: id })) await s.studio.jobs.wait(j.id).catch(() => undefined);
};

beforeEach(async () => {
  s = await session(PLAN);
  call = s.call;
  id = s.id;
  dir = s.fx.dir;
  await fs.writeFile(path.join(dir, 'edl.json'), JSON.stringify(EDL));
});
afterEach(async () => {
  await settle();
  await s.close();
});

describe('trim tools', () => {
  it('only reach the projects of the session (project-scoped like every tool)', async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createMcpServer(s.studio, mcpActor({ projects: new Set(['other-00000000']) })).connect(a);
    const client = new Client({ name: 'scoped', version: '1' });
    await client.connect(b);
    const before = await files();
    for (const [name, args] of [['list_pieces', {}], ['ripple_delete_pieces', { pieces: [1] }], ['split_at', { t: 1 }], ['cut_silences', { mode: 'apply' }]] as const) {
      const r = (await client.callTool({ name, arguments: { id, ...args } })) as { isError?: boolean; content: { text?: string }[] };
      expect(r.isError, name).toBe(true);
      expect(r.content[0]?.text, name).toMatch(/not found/);
    }
    expect(await files()).toEqual(before);
    await client.close();
  });

  it('are registered over MCP', async () => {
    const { tools } = await s.client.listTools();
    for (const n of TRIM_TOOL_NAMES) {
      expect(TOOL_NAMES, n).toContain(n);
      expect(tools.find((t) => t.name === n)?.description?.length ?? 0, n).toBeGreaterThan(40);
    }
  });

  it('list_pieces lists the pieces in edit and source time with the words said', async () => {
    const r = (await call('list_pieces', { id })).data;
    expect(r.count).toBe(4);
    expect(r.duration).toBe(12);
    expect(r.source_duration).toBe(12.9);
    expect(r.pieces.map((p: { start: number; end: number }) => [p.start, p.end])).toEqual([[0, 3.2], [3.2, 6.8], [6.8, 9.5], [9.5, 12]]);
    expect(r.pieces[1]).toMatchObject({ index: 1, source_start: 3.6, source_end: 7.2, suggested_remove: false });
    expect(r.pieces[0].text).toMatch(/^So here is the real problem/);
  });

  it('ripple_delete_pieces removes the piece, ripples clips, time params and words; one undo restores plan + edl + words', async () => {
    await s.studio.setPlan(id, await s.studio.getPlan(id), 'baseline');
    const before = await files();
    const n = await revCount();
    const r = await call('ripple_delete_pieces', { id, pieces: [1] });
    expect(r.isError).toBeFalsy();
    expect(r.data).toMatchObject({ applied: true, changed: { plan: true, edl: true, words: true }, removed_seconds: 3.6 });
    expect(r.data.job).toBeTruthy();
    expect(await revCount()).toBe(n + 1);
    const after = await files();
    expect(after.edl.segments).toEqual([{ start: 0, end: 3.2 }, { start: 7.5, end: 10.2 }, { start: 10.4, end: 12.9 }]);
    expect(await clip('c_a')).toMatchObject({ start: 1, end: 2 });
    // c_b sat on the removed piece: kept at the cut point, reported
    expect(await clip('c_b')).toMatchObject({ start: 3.2, end: 4.2 });
    expect(r.data.orphaned).toEqual(['c_b']);
    // the transition straddled the cut at 6.8: its end and `at` follow the footage
    expect(await clip('c_t')).toMatchObject({ start: 3.2, end: 3.4, at: 3.2 });
    expect(await clip('c_l')).toMatchObject({ start: 6.4, end: 7.4 });
    // words said on the removed piece are gone, the later ones moved 3.6 s earlier
    expect(after.words.length).toBe(before.words.length - 9);
    expect(after.words.find((w: { w: string }) => w.w === 'Nobody')).toBeUndefined();
    expect(after.words.find((w: { w: string }) => w.w === 'are')).toMatchObject({ s: 3.2 });

    const u = await call('undo', { id });
    expect(u.data.ok).toBe(true);
    expect(await files()).toEqual(before);
  });

  it('the first trim of a project that was never saved can be undone too', async () => {
    const before = await files();
    expect(await revCount()).toBe(0);
    await call('delete_range', { id, start: 1, end: 2 });
    expect((await read('edl.json')).segments.length).toBe(5);
    await call('undo', { id });
    // the plan comes back normalised (version field), the clips, the cut and the words exactly
    const now = await files();
    expect(now.plan.effects).toEqual(before.plan.effects);
    expect(now.edl).toEqual(before.edl);
    expect(now.words).toEqual(before.words);
  });

  it('split_at splits the footage piece (nothing moves) and, when asked, the clips on given rows', async () => {
    const r = (await call('split_at', { id, t: 1.5 })).data;
    expect(r.split_piece).toBe(0);
    expect((await read('edl.json')).segments.slice(0, 2)).toEqual([{ start: 0, end: 1.5 }, { start: 1.5, end: 3.2 }]);
    expect(r.changed).toEqual({ plan: false, edl: true, words: false });
    const c = (await call('split_at', { id, t: 1.5, rows: ['text'] })).data;
    expect(c.split_piece).toBeNull();
    expect(c.new_clips).toHaveLength(1);
    expect(await clip('c_a')).toMatchObject({ start: 1, end: 1.5 });
    expect(await clip(c.new_clips[0])).toMatchObject({ fx: 'text', start: 1.5, end: 2, text: 'HOOK' });
    const again = await call('split_at', { id, t: 3.2 });
    expect(again.isError).toBe(true);
    expect(again.text).toContain('already the cut between piece 1 and piece 2');
  });

  it('delete_range ripple removes the footage and closes the gap; remove_orphans deletes clips that sat on it', async () => {
    const r = (await call('delete_range', { id, start: 0.9, end: 2.1, remove_orphans: true })).data;
    expect(r.removed).toEqual([{ start: 0.9, end: 2.1 }]);
    expect(r.duration).toEqual({ before: 12, after: 10.8 });
    expect((await read('edl.json')).segments.slice(0, 2)).toEqual([{ start: 0, end: 0.9 }, { start: 2.1, end: 3.2 }]);
    expect(await clip('c_a')).toBeUndefined();
    expect(r.clips.removed).toEqual([{ id: 'c_a', fx: 'text' }]);
    expect(await clip('c_b')).toMatchObject({ start: 2.8, end: 3.8 });
  });

  it('delete_range lift removes / trims effect clips of the rows, and on the footage leaves a gap (nothing moves)', async () => {
    const edlBefore = await fs.readFile(path.join(dir, 'edl.json'), 'utf8');
    const r = (await call('delete_range', { id, start: 1.5, end: 4.5, ripple: false, rows: ['text'] })).data;
    expect(r.changed).toEqual({ plan: true, edl: false, words: false });
    expect(r.job).toBeNull();
    expect(await clip('c_a')).toMatchObject({ start: 1, end: 1.5 });
    expect(await clip('c_b')).toMatchObject({ start: 4.5, end: 5 });
    expect(await fs.readFile(path.join(dir, 'edl.json'), 'utf8')).toBe(edlBefore);
    const hole = (await call('delete_range', { id, start: 1, end: 2, ripple: false, rows: ['footage'] })).data;
    expect(hole.changed.edl).toBe(true);
    // the piece is split around the hole: 0-1 s, a 1 s gap, then 2-3.2 s of the source at 2 s - and every later piece stays put
    expect((await read('edl.json')).segments.slice(0, 3)).toEqual([{ start: 0, end: 1 }, { start: 2, end: 3.2, gap_before: 1 }, { start: 3.6, end: 7.2 }]);
    expect(hole.pieces.map((p: { start: number }) => p.start)).toEqual([0, 2, 3.2, 6.8, 9.5]);
    expect(hole.duration).toEqual({ before: 12, after: 12 });
    expect(await clip('c_l')).toMatchObject({ start: 10, end: 11 });
  });

  it('lift_pieces leaves a gap, close_gaps on the footage closes it (ripple), list_pieces shows both ranges', async () => {
    const r = (await call('lift_pieces', { id, pieces: [1] })).data;
    expect(r.summary).toContain('gap left');
    expect((await read('edl.json')).segments[1]).toEqual({ start: 7.5, end: 10.2, gap_before: 3.6 });
    expect(await clip('c_l')).toMatchObject({ start: 10, end: 11 });
    expect(await clip('c_b')).toMatchObject({ start: 4, end: 5 });
    const list = (await call('list_pieces', { id, words: false })).data;
    expect(list.pieces[1]).toMatchObject({ start: 6.8, end: 9.5, in: 7.5, out: 10.2, gap_before: 3.6 });
    expect(list.gaps).toEqual([{ before_piece: 1, start: 3.2, end: 6.8 }]);
    const c = (await call('close_gaps', { id, rows: ['footage'] })).data;
    expect(c.changed.edl).toBe(true);
    expect((await read('edl.json')).segments[1]).toEqual({ start: 7.5, end: 10.2 });
    expect(await clip('c_l')).toMatchObject({ start: 6.4, end: 7.4 });
    expect((await call('close_gaps', { id, rows: ['footage'] })).text).toContain('the footage has no gaps');
  });

  it('trim_piece ripple: false leaves a gap and only grows into one', async () => {
    await call('trim_piece', { id, piece: 1, edge: 'start', delta: 0.5, ripple: false });
    expect((await read('edl.json')).segments[1]).toEqual({ start: 4.1, end: 7.2, gap_before: 0.5 });
    expect(await clip('c_l')).toMatchObject({ start: 10, end: 11 });
    const grow = await call('trim_piece', { id, piece: 1, edge: 'start', delta: -0.6, ripple: false });
    expect(grow.isError).toBe(true);
    expect(grow.text).toContain('at most 0.5 s without moving anything');
    await call('trim_piece', { id, piece: 1, edge: 'end', delta: -1, ripple: false });
    expect((await read('edl.json')).segments[2]).toEqual({ start: 7.5, end: 10.2, gap_before: 1 });
  });

  it('set_piece: show seconds 12.0-12.5 of the file at 11.6 s, nothing else moves; ranges are explained', async () => {
    // the last piece (source 10.4-12.9 at 9.5-12.0) shows 12.0-12.5 from 11.6 on
    const r = (await call('set_piece', { id, piece: 3, in: 12, out: 12.5, start: 11.6 })).data;
    expect(r.timeline).toEqual({ start: 11.6, end: 12.1 });
    expect(r.source).toEqual({ in: 12, out: 12.5 });
    expect((await read('edl.json')).segments[3]).toEqual({ start: 12, end: 12.5, gap_before: 2.1 });
    await call('undo', { id });
    const past = await call('set_piece', { id, piece: 3, out: 14 });
    expect(past.text).toContain('past the end of the file (the file is 12.9 s long');
    const reuse = await call('set_piece', { id, piece: 1, in: 2 });
    expect(reuse.text).toContain('overlaps piece 0');
    const room = await call('set_piece', { id, piece: 1, start: 4 });
    expect(room.text).toContain('over piece 2');
    const pushed = (await call('set_piece', { id, piece: 1, start: 4, ripple: true })).data;
    expect(pushed.pieces[2].start).toBeCloseTo(7.6, 4);
    expect(await clip('c_l')).toMatchObject({ start: 10.8, end: 11.8 });
  });

  it('trim_piece moves an edge by delta or to a time (ripple) and explains its limits', async () => {
    const r = (await call('trim_piece', { id, piece: 0, edge: 'end', delta: -0.5 })).data;
    expect(r.removed).toEqual([{ start: 2.7, end: 3.2 }]);
    expect((await read('edl.json')).segments[0]).toEqual({ start: 0, end: 2.7 });
    expect(await clip('c_b')).toMatchObject({ start: 3.5, end: 4.5 });
    await call('undo', { id });
    await call('trim_piece', { id, piece: 0, edge: 'end', to: 2.7 });
    expect((await read('edl.json')).segments[0]).toEqual({ start: 0, end: 2.7 });
    // bringing footage back
    await call('trim_piece', { id, piece: 1, edge: 'start', delta: -0.3 });
    expect((await read('edl.json')).segments[1]).toEqual({ start: 3.3, end: 7.2 });
    const overlap = await call('trim_piece', { id, piece: 1, edge: 'start', delta: -1 });
    expect(overlap.isError).toBe(true);
    expect(overlap.text).toContain('another piece already shows');
    const pastEnd = await call('trim_piece', { id, piece: 3, edge: 'end', delta: 1 });
    expect(pastEnd.text).toContain('the source ends at 12.9 s');
    const before0 = await call('trim_piece', { id, piece: 0, edge: 'start', delta: -1 });
    expect(before0.text).toContain('the source starts at 0');
    const both = await call('trim_piece', { id, piece: 0, edge: 'start', delta: 1, to: 1 });
    expect(both.text).toContain('either delta');
  });

  it('move_piece reorders the footage and the clips on it travel with it', async () => {
    await call('move_piece', { id, from: 3, to: 0 });
    expect((await read('edl.json')).segments.map((x: { start: number }) => x.start)).toEqual([10.4, 0, 3.6, 7.5]);
    expect(await clip('c_a')).toMatchObject({ start: 3.5, end: 4.5 });
    expect(await clip('c_l')).toMatchObject({ start: 0.5, end: 1.5 });
  });

  it('close_gaps pulls the clips of a row together and refuses transitions', async () => {
    const r = (await call('close_gaps', { id, rows: ['text'], gap: 0.5 })).data;
    expect(r.changed).toEqual({ plan: true, edl: false, words: false });
    expect(await clip('c_a')).toMatchObject({ start: 1, end: 2 });
    expect(await clip('c_b')).toMatchObject({ start: 2.5, end: 3.5 });
    expect((await call('close_gaps', { id, rows: ['transitions'] })).text).toContain('transitions sit on the cuts');
    expect((await call('close_gaps', { id, rows: ['footage'] })).text).toContain('the footage has no gaps');
    expect((await call('close_gaps', { id, rows: ['nope'] })).text).toContain('unknown row "nope"');
  });

  it('keep_only keeps the given ranges and removes the rest in one step', async () => {
    const n = await revCount();
    const r = (await call('keep_only', { id, ranges: [{ start: 6.8, end: 12 }, { start: 0, end: 3.2 }] })).data;
    expect(r.removed).toEqual([{ start: 3.2, end: 6.8 }]);
    expect((await read('edl.json')).segments).toEqual([{ start: 0, end: 3.2 }, { start: 7.5, end: 10.2 }, { start: 10.4, end: 12.9 }]);
    expect(await revCount()).toBe(n + 2); // the never-saved project's baseline + this edit
    const over = await call('keep_only', { id, ranges: [{ start: 0, end: 3 }, { start: 2, end: 4 }] });
    expect(over.text).toContain('ranges overlap');
  });

  it('cut_silences suggests the pauses (writing nothing) and cuts them on apply', async () => {
    const words = [
      { w: 'one', s: 0, e: 0.5 },
      { w: 'two', s: 0.6, e: 1 },
      { w: 'three', s: 2, e: 2.5 },
      { w: 'four', s: 4.5, e: 5 },
      { w: 'five', s: 5.1, e: 11.9 },
    ];
    await fs.writeFile(path.join(dir, 'words_out.json'), JSON.stringify(words));
    const snap = await files();
    const sug = (await call('cut_silences', { id, min_pause: 0.8, padding: 0.1 })).data;
    expect(sug).toMatchObject({ applied: false, dry_run: true });
    expect(sug.pauses.map((p: { start: number; end: number }) => [p.start, p.end])).toEqual([[1.1, 1.9], [2.6, 4.4]]);
    expect(await files()).toEqual(snap);
    expect(await revCount()).toBe(0);

    const ap = (await call('cut_silences', { id, min_pause: 0.8, padding: 0.1, mode: 'apply' })).data;
    expect(ap.applied).toBe(true);
    expect(ap.removed_seconds).toBeCloseTo(2.6, 1);
    const w = (await read('words_out.json')) as { w: string; s: number }[];
    expect(w.find((x) => x.w === 'three')!.s).toBeCloseTo(1.2, 1);
    expect(w.find((x) => x.w === 'four')!.s).toBeCloseTo(1.9, 1);
    expect(w).toHaveLength(5);
  });

  it('cut_phrase finds the phrase, pads only into silence, and needs occurrence when it is said more than once', async () => {
    const sug = (await call('cut_phrase', { id, text: 'three tricks' })).data;
    expect(sug.applied).toBe(false);
    expect(sug.matches).toHaveLength(1);
    expect(sug.matches[0]).toMatchObject({ start: 7.15, end: 8, cut: true });
    const ap = (await call('cut_phrase', { id, text: 'three tricks', mode: 'apply' })).data;
    expect(ap.applied).toBe(true);
    const w = (await read('words_out.json')) as { w: string }[];
    expect(w.map((x) => x.w)).not.toContain('three');
    expect(w.map((x) => x.w)).toContain('hook');

    const many = await call('cut_phrase', { id, text: 'the', mode: 'apply' });
    expect(many.isError).toBe(true);
    expect(many.text).toContain('is said 2 times: pass occurrence (1..2) or all: true');
    expect((await call('cut_phrase', { id, text: 'the', occurrence: 5, mode: 'apply' })).text).toContain('occurrence is 1..2');
    const one = (await call('cut_phrase', { id, text: 'the', occurrence: 2, mode: 'apply' })).data;
    expect(one.matches.map((m: { cut: boolean }) => m.cut)).toEqual([false, true]);
    expect((await call('cut_phrase', { id, text: 'zebra', mode: 'apply' })).text).toContain('is not said');
  });

  it('validation errors are precise and save nothing', async () => {
    const snap = await files();
    const bad = await call('ripple_delete_pieces', { id, pieces: [9] });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain('valid indexes are 0..3');
    expect((await call('split_at', { id, t: 30 })).text).toContain('the edit is 12 s long');
    expect((await call('delete_range', { id, start: 5, end: 4 })).text).toContain('must be before end');
    expect((await call('delete_range', { id, start: 0, end: 12 })).text).toContain('keep at least one piece');
    expect((await call('ripple_delete_pieces', { id, pieces: [0, 1, 2, 3] })).text).toContain('keep at least one piece');
    expect((await call('keep_only', { id, ranges: [{ start: 1, end: 13 }] })).text).toContain('past the end of the edit');
    expect((await call('move_piece', { id, from: 1, to: 1 })).text).toContain('already at position');
    expect((await call('delete_range', { id, start: 1, end: 1.01 })).text).toContain('shorter than one frame');
    expect(await files()).toEqual(snap);
    expect(await revCount()).toBe(0);
  });

  it('dry_run reports the change and writes nothing', async () => {
    const snap = await files();
    const r = (await call('ripple_delete_pieces', { id, pieces: [1], dry_run: true })).data;
    expect(r).toMatchObject({ applied: false, dry_run: true, job: null, removed_seconds: 3.6 });
    expect(r.pieces).toHaveLength(3);
    expect(r.clips.moved.map((c: { id: string }) => c.id)).toEqual(expect.arrayContaining(['c_b', 'c_l']));
    expect(await files()).toEqual(snap);
    expect(await revCount()).toBe(0);
  });

  it('never touches the source video or anything outside the project folder', async () => {
    const hash = async (f: string) => createHash('sha1').update(await fs.readFile(f)).digest('hex');
    const outside = async () => {
      const out: Record<string, string> = {};
      const walk = async (d: string) => {
        for (const e of await fs.readdir(d, { withFileTypes: true })) {
          const full = path.join(d, e.name);
          if (full === dir || e.name === '.state') continue;
          if (e.isDirectory()) await walk(full);
          else {
            const st = await fs.stat(full);
            out[full] = `${st.size}-${st.mtimeMs}-${await hash(full)}`;
          }
        }
      };
      await walk(s.fx.root);
      return out;
    };
    const st0 = await fs.stat(s.fx.video);
    const h0 = await hash(s.fx.video);
    const files0 = await outside();
    await call('split_at', { id, t: 2 });
    await call('ripple_delete_pieces', { id, pieces: [2] });
    await call('trim_piece', { id, piece: 0, edge: 'start', delta: 0.2 });
    await call('cut_phrase', { id, text: 'nobody watches', mode: 'apply' });
    await call('keep_only', { id, ranges: [{ start: 0, end: 5 }] });
    await call('undo', { id });
    await settle();
    const st1 = await fs.stat(s.fx.video);
    expect(await hash(s.fx.video)).toBe(h0);
    expect(st1.mtimeMs).toBe(st0.mtimeMs);
    expect(st1.size).toBe(st0.size);
    expect(await outside()).toEqual(files0);
  });

  it('over REST: GET pieces and POST trim/<op> with the same validation', async () => {
    const { app, close } = await buildApp(s.studio);
    try {
      const p = await app.inject({ url: `/api/projects/${id}/pieces` });
      expect(p.statusCode).toBe(200);
      expect(p.json().count).toBe(4);
      const bad = await app.inject({ method: 'POST', url: `/api/projects/${id}/trim/ripple_delete_pieces`, payload: { pieces: [7] } });
      expect(bad.statusCode).toBe(400);
      expect(bad.json().error).toContain('valid indexes are 0..3');
      const ok = await app.inject({ method: 'POST', url: `/api/projects/${id}/trim/delete_range`, payload: { start: 3.2, end: 6.8 } });
      expect(ok.statusCode).toBe(200);
      expect(ok.json()).toMatchObject({ applied: true, removed_seconds: 3.6 });
      expect((await read('edl.json')).segments).toHaveLength(3);
      const spec = (await app.inject({ url: '/api/openapi.json' })).json();
      for (const op of ['split_at', 'delete_range', 'ripple_delete_pieces', 'trim_piece', 'move_piece', 'close_gaps', 'keep_only', 'cut_silences', 'cut_phrase']) {
        expect(spec.paths[`/api/projects/{id}/trim/${op}`]?.post, op).toBeTruthy();
      }
      expect(spec.paths['/api/projects/{id}/pieces'].get).toBeTruthy();
    } finally {
      await close();
    }
  });
});

describe('removeRanges (pure)', () => {
  it('cuts pieces on whole frames and keeps the lineage of every part', () => {
    const ch = removeRanges(EDL, [{ start: 1, end: 2 }, { start: 3, end: 3.5 }]);
    expect(ch.edl.segments).toEqual([{ start: 0, end: 1 }, { start: 2, end: 3 }, { start: 3.9, end: 7.2 }, { start: 7.5, end: 10.2 }, { start: 10.4, end: 12.9 }]);
    expect(ch.lineage).toEqual([0, 0, 1, 2, 3]);
    expect(layoutEdl(ch.edl).at(-1)!.outEnd).toBe(10.5);
  });
});

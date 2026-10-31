// Real reel recipes run ONLY through MCP (in-memory transport) against a scratch 12 s project, without the engine:
// a stand-in writes the renders / exports so the whole path (job, file, download link) runs. Each recipe is what a
// connected model does for a user request, end to end, and the plan is checked after it. docs/COVERAGE.md lists the
// tools; docs/AI.md explains them.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import type { Studio } from '../src/services/studio.js';
import { session, TIMELINE, type Call } from './ai-helpers.js';

/** The engine stand-in: render / export write a small file where the real engine would write the video. */
function fakeEngine(s: Studio) {
  const runs: string[] = [];
  (s.engine as unknown as { run: unknown }).run = async (cmd: string, args: string[]) => {
    const fail = { ok: false, code: 1, result: {}, error: `${cmd} is not available in tests`, detail: null, jsonMode: true, canceled: false };
    if (args[0] === '--presets') return fail;
    if (cmd !== 'render' && cmd !== 'export') return fail;
    runs.push(cmd);
    const out = args[2]!;
    await fs.mkdir(path.dirname(out), { recursive: true });
    await fs.writeFile(out, Buffer.from(`${cmd}:${args.slice(3).join(' ')}:`.padEnd(4096, '.')));
    return { ok: true, code: 0, result: {}, error: null, detail: null, jsonMode: true, canceled: false };
  };
  return runs;
}

let s: Awaited<ReturnType<typeof session>>;
let call: Call;
let id: string;

beforeEach(async () => {
  s = await session();
  // the cut on disk matches the edl, so renders never re-cut first
  await fs.writeFile(path.join(s.fx.dir, 'edl.json'), JSON.stringify({ fps: 30, audio: 'voice', segments: TIMELINE.segments.map((g) => ({ start: g.src_start, end: g.src_end })) }));
  fakeEngine(s.studio);
  call = s.call;
  id = s.id;
});
afterEach(async () => {
  await s.close();
});

const plan = async () => (await call('get_plan', { id })).data as { effects: Record<string, unknown>[]; framing?: unknown; music?: Record<string, unknown>; audio?: Record<string, unknown>; tracks?: Record<string, Record<string, unknown>> };
const clip = async (cid?: string) => (await plan()).effects.find((c) => c.id === cid)!;

describe('recipes through MCP only', () => {
  it('hook: a title on the key line, a crash zoom on the first cut and a keyframed slow zoom', async () => {
    const tl = (await call('get_timeline', { id })).data;
    expect(tl.cuts.map((c: { t: number }) => c.t)).toEqual([3.2, 6.8, 9.5]);
    const line = (await call('find_phrase', { id, text: 'the real problem' })).data;
    const at = line.matches[0];
    const batch = await call('edit_clips', {
      id,
      ops: [
        { op: 'add', fx: 'text', start: at.start, end: 3.1, ref: 'title', params: { text: 'The real problem', pos: 'custom', x: 0.5, y: 0.22 } },
        { op: 'add', fx: 'crash-zoom', params: { at: tl.cuts[0].t } },
        { op: 'add', fx: 'lean-in', start: 0, end: 3.2, ref: 'zoom' },
      ],
    });
    expect(batch.isError, batch.text).toBeFalsy();
    const [title, crash, lean] = batch.data.results.map((r: { clipId: string }) => r.clipId);

    // what can be animated, with the catalog ranges
    const kf = (await call('list_keyframes', { id, clipId: lean })).data;
    expect(kf.animatable.find((p: { key: string }) => p.key === 'zoom')).toMatchObject({ min: 1, max: 2 });
    expect(kf.animatable.map((p: { key: string }) => p.key)).toContain('opacity');

    // a value out of range is refused with the range, and nothing is saved
    const bad = await call('set_keyframes', { id, clipId: lean, tracks: { zoom: [{ t: 0, value: 1 }, { t: 2.5, value: 9 }] } });
    expect(bad.isError).toBe(true);
    expect(bad.text).toMatch(/zoom = 9 is out of range: allowed 1 to 2/);
    // a key past the end of the clip says how long it is
    const late = await call('set_keyframe', { id, clipId: lean, param: 'zoom', t: 5, value: 1.2 });
    expect(late.text).toMatch(/outside the clip: use 0 to 3\.2 s/);
    // a param that does not exist gets "did you mean"
    expect((await call('set_keyframe', { id, clipId: lean, param: 'zom', t: 0, value: 1 })).text).toMatch(/did you mean "zoom"/);

    const ok = await call('set_keyframes', { id, clipId: lean, tracks: { zoom: [{ t: 0, value: 1, ease: 'inout' }, [2.5, 1.3]] } });
    expect(ok.isError, ok.text).toBeFalsy();
    // the title fades in with a curve, given in timeline seconds
    expect((await call('set_keyframe', { id, clipId: title, param: 'opacity', t: at.start, value: 0, ease: 'out', time: 'timeline' })).isError).toBeFalsy();
    expect((await call('set_keyframe', { id, clipId: title, param: 'opacity', t: 0.4, value: 1 })).isError).toBeFalsy();
    // changing only the ease of a key
    expect((await call('set_keyframe', { id, clipId: lean, param: 'zoom', t: 2.5, ease: 'hold' })).isError).toBeFalsy();

    expect((await clip(lean)).keyframes).toEqual({ zoom: [[0, 1, 'inout'], [2.5, 1.3, 'hold']] });
    expect((await clip(title)).keyframes).toEqual({ opacity: [[0, 0, 'out'], [0.4, 1, 'linear']] });
    expect((await clip(crash)).at).toBe(3.2);

    // one call = one undo step: undo takes back only the ease change
    expect((await call('undo', { id })).data.ok).toBe(true);
    expect((await clip(lean)).keyframes).toEqual({ zoom: [[0, 1, 'inout'], [2.5, 1.3, 'linear']] });
    // move and remove keys
    expect((await call('move_keyframe', { id, clipId: lean, param: 'zoom', from: 2.5, to: 3 })).isError).toBeFalsy();
    expect((await clip(lean)).keyframes).toEqual({ zoom: [[0, 1, 'inout'], [3, 1.3, 'linear']] });
    expect((await call('remove_keyframes', { id, clipId: title, param: 'opacity', t: 0 })).isError).toBeFalsy();
    expect((await clip(title)).keyframes).toEqual({ opacity: [[0.4, 1, 'linear']] });
    expect((await call('remove_keyframes', { id, clipId: title })).isError).toBeFalsy();
    expect((await clip(title)).keyframes).toBeUndefined();

    // keyframes written straight through edit_clips are range-checked too
    const raw = await call('edit_clips', { id, ops: [{ op: 'update', clipId: lean, params: { keyframes: { zoom: [[0, 1], [1, 5]] } } }] });
    expect(raw.isError).toBe(true);
    expect(raw.text).toMatch(/zoom = 5 is out of range/);

    // the crash zoom duplicated onto the next cut (its `at` moves with it)
    const dup = await call('duplicate_clips', { id, clipIds: [crash], offset: 3.6 });
    expect(dup.isError, dup.text).toBeFalsy();
    expect((await clip(dup.data.copies[0].id)).at).toBe(6.8);

    const check = (await call('check_edit', { id })).data;
    expect(check.errors ?? check.problems ?? []).toEqual([]);
  });

  it('captions restyled, moved and corrected, the look saved as a preset and reused', async () => {
    const add = await call('add_clip', { id, fx: 'captions', start: 0, end: 6.8 });
    const cap = add.data.clip.id as string;
    expect((await call('apply_preset', { id, clipId: cap, preset: 'styles-punchy' })).isError).toBeFalsy();
    expect((await call('update_clip', { id, clipId: cap, params: { y: 0.62, accent: '#FFD60A' } })).isError).toBeFalsy();
    // a position out of range says the range
    expect((await call('update_clip', { id, clipId: cap, params: { y: 2 } })).text).toMatch(/out of range/);

    // one word corrected without sending the whole transcript
    const words = (await call('get_transcript', { id })).data.words as { w: string }[];
    const i = words.findIndex((w) => w.w === 'reels');
    const fix = await call('edit_words', { id, changes: [{ index: i, w: 'Reels' }] });
    expect(fix.isError, fix.text).toBeFalsy();
    expect(((await call('get_transcript', { id })).data.words as { w: string }[])[i]!.w).toBe('Reels');
    expect((await call('edit_words', { id, changes: [{ index: 9999, w: 'x' }] })).text).toMatch(/indexes are 0 to/);

    // save the look, reuse it on a second captions clip on its own row
    const saved = await call('save_preset', { id, clipId: cap, name: 'Brand captions' });
    expect(saved.isError, saved.text).toBeFalsy();
    expect(saved.data.preset).toMatchObject({ id: 'my-brand-captions', fx: 'captions', group: 'Mine' });
    expect(saved.data.preset.params).toMatchObject({ max: 1, accent: '#FFD60A' });
    // content and position stay out of a look
    expect(saved.data.preset.params).not.toHaveProperty('words');
    expect(saved.data.preset.params).not.toHaveProperty('y');
    expect((await call('save_preset', { id, clipId: cap, name: 'Brand captions' })).text).toMatch(/replace: true/);
    const listed = (await call('list_user_presets', { id, fx: 'captions' })).data;
    expect(listed.presets.map((p: { id: string }) => p.id)).toEqual(['my-brand-captions']);

    const two = await call('add_clip', { id, fx: 'captions', start: 6.8, end: 12, track: 'new' });
    const cap2 = two.data.clip.id as string;
    const applied = await call('apply_preset', { id, clipId: cap2, preset: 'my-brand-captions' });
    expect(applied.isError, applied.text).toBeFalsy();
    expect(await clip(cap2)).toMatchObject({ max: 1, accent: '#FFD60A' });
    expect((await call('delete_preset', { id, preset: 'my-brand-captions' })).isError).toBeFalsy();
    expect((await call('apply_preset', { id, clipId: cap2, preset: 'my-brand-captions' })).isError).toBe(true);
  });

  it('B-roll uploaded in chunks, placed as a PiP with fades and a keyframed opacity', async () => {
    const bytes = Buffer.from(Array.from({ length: 300_000 }, (_, i) => (i * 7) % 256));
    const up = await call('start_upload', { id, name: 'broll.mp4', size: bytes.length, type: 'video/mp4' });
    expect(up.isError, up.text).toBeFalsy();
    expect(up.data.url).toMatch(/\/api\/uploads\/u_[0-9a-f]{24}\?use=upload&exp=\d+&sig=/);
    const uid = up.data.upload_id as string;
    const half = 160_000;
    // a chunk at the wrong offset is refused with the offset expected
    const wrong = await call('upload_chunk', { upload_id: uid, offset: 5, data: bytes.subarray(0, 10).toString('base64') });
    expect(wrong.text).toMatch(/expected a chunk at offset 0/);
    const a = await call('upload_chunk', { upload_id: uid, offset: 0, data: bytes.subarray(0, half).toString('base64') });
    expect(a.data).toMatchObject({ offset: half, complete: false });
    expect((await call('upload_status', { upload_id: uid })).data.offset).toBe(half);
    const b = await call('upload_chunk', { upload_id: uid, offset: half, data: bytes.subarray(half).toString('base64') });
    expect(b.data.complete).toBe(true);
    const file = b.data.result.path as string;
    expect(file).toMatch(/clip\.studio\/assets\/broll\.mp4$/);
    expect(Buffer.compare(await fs.readFile(s.studio.paths.toServer(file)), bytes)).toBe(0);

    // a project-bound session cannot start an upload for another project
    expect((await call('start_upload', { id: 'other-00000000', name: 'x.mp4', size: 10 })).text).toMatch(/not found/);

    const placed = await call('edit_clips', { id, ops: [{ op: 'add', fx: 'media', start: 3.2, end: 6.8, track: 'video', params: { src: file, layout: 'pip-tr', radius: 0.06, shadow: 0.5, fade_in: 0.3, fade_out: 0.3 } }] });
    expect(placed.isError, placed.text).toBeFalsy();
    const pip = placed.data.results[0].clipId as string;
    const fade = await call('set_keyframes', { id, clipId: pip, tracks: { opacity: [{ t: 0, value: 0 }, { t: 0.5, value: 1, ease: 'hold' }, { t: 3, value: 1 }, { t: 3.6, value: 0 }] } });
    expect(fade.isError, fade.text).toBeFalsy();
    // a box that grows over the clip, on a param of the media clip
    expect((await call('set_keyframes', { id, clipId: pip, tracks: { w: [{ t: 0, value: 0.36 }, { t: 3.6, value: 0.5, ease: 'inout' }] } })).isError).toBeFalsy();
    const c = await clip(pip);
    expect(c).toMatchObject({ layout: 'pip-tr', fade_in: 0.3, fade_out: 0.3 });
    expect(Object.keys(c.keyframes as object).sort()).toEqual(['opacity', 'w']);
    expect((await call('set_keyframe', { id, clipId: pip, param: 'opacity', t: 1, value: 1.5 })).text).toMatch(/opacity = 1\.5 is out of range: allowed 0 to 1/);
  });

  it('export, render and download links', async () => {
    expect((await call('list_export_presets')).data.map((p: { name: string }) => p.name)).toContain('reels-1080');
    expect((await call('list_downloads', { id })).data.note).toMatch(/nothing to download yet/);
    const ex = await call('export', { id, preset: 'reels-1080', wait: true });
    expect(ex.data.state, ex.text).toBe('done');
    const r = await call('render', { id, wait: true });
    expect(r.data.state, r.text).toBe('done');
    // a running job is not ready yet; a finished one gives its file
    const dl = (await call('list_downloads', { id, job_id: ex.data.jobId })).data;
    expect(dl.file).toMatchObject({ kind: 'export', name: 'clip_A_reels-1080.mp4', version: 'a' });
    expect(dl.downloads.map((d: { kind: string }) => d.kind).sort()).toEqual(['export', 'final']);
    expect(dl.file.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/media\/[a-z0-9-]+\/@exports\/clip_A_reels-1080\.mp4\?use=get&exp=\d+&sig=[\w-]+&download=1$/);

    // the link opens that file without the token, on a server that requires one; nothing else opens with it
    s.studio.cfg.token = 'owner-token-0123456789';
    s.studio.cfg.mcpTokens = new Map([['mcp-only-token-0123456789', id]]);
    const { app, close } = await buildApp(s.studio);
    try {
      const got = await app.inject({ url: dl.file.path });
      expect(got.statusCode).toBe(200);
      expect(got.headers['content-disposition']).toMatch(/attachment; filename="clip_A_reels-1080\.mp4"/);
      expect(got.body.startsWith('export:')).toBe(true);
      const final = dl.downloads.find((d: { kind: string }) => d.kind === 'final');
      expect((await app.inject({ url: final.path })).statusCode).toBe(200);
      // tampered, expired, other file, other method, no signature: refused
      expect((await app.inject({ url: dl.file.path.replace(/sig=[\w-]+/, 'sig=AAAA') })).statusCode).toBe(401);
      expect((await app.inject({ url: dl.file.path.replace(/exp=\d+/, 'exp=1000') })).statusCode).toBe(401);
      expect((await app.inject({ url: dl.file.path.replace('@exports/clip_A', '@exports/clip_B') })).statusCode).toBe(401);
      expect((await app.inject({ method: 'DELETE', url: dl.file.path })).statusCode).toBe(401);
      expect((await app.inject({ url: `/media/${id}/@exports/clip_A_reels-1080.mp4` })).statusCode).toBe(401);
      expect((await app.inject({ url: `/api/projects?use=get&exp=99999999999&sig=x` })).statusCode).toBe(401);

      // a big upload over the signed link, with a token that only opens /mcp: the bytes go in with no auth header
      const bytes = Buffer.from(Array.from({ length: 50_000 }, (_, i) => i % 199));
      const up = (await call('start_upload', { id, name: 'screen.mov', size: bytes.length })).data;
      expect((await app.inject({ method: 'PATCH', url: `/api/uploads/${up.upload_id}`, headers: { authorization: 'Bearer mcp-only-token-0123456789', 'content-range': `bytes 0-9/${bytes.length}` }, payload: bytes.subarray(0, 10) })).statusCode).toBe(403);
      const p1 = await app.inject({ method: 'PATCH', url: up.path, headers: { 'content-type': 'application/octet-stream', 'content-range': `bytes 0-29999/${bytes.length}` }, payload: bytes.subarray(0, 30_000) });
      expect(p1.statusCode, p1.body).toBe(200);
      const head = await app.inject({ method: 'HEAD', url: up.path });
      expect(head.headers['upload-offset']).toBe('30000');
      const p2 = await app.inject({ method: 'PATCH', url: up.path, headers: { 'content-type': 'application/octet-stream', 'content-range': `bytes 30000-49999/${bytes.length}` }, payload: bytes.subarray(30_000) });
      expect(p2.json()).toMatchObject({ complete: true });
      expect((await call('upload_status', { upload_id: up.upload_id })).data.result.path).toMatch(/assets\/screen\.mov$/);
      // the link of one upload never opens another
      const other = (await call('start_upload', { id, name: 'other.mp4', size: 10 })).data;
      expect((await app.inject({ method: 'PATCH', url: up.path.replace(up.upload_id, other.upload_id), headers: { 'content-range': 'bytes 0-9/10' }, payload: Buffer.alloc(10) })).statusCode).toBe(401);
    } finally {
      await close();
    }
  });

  it('sound and picture: beds, voice, music arrangement, framing, voice of a piece', async () => {
    const beds = await call('set_audio_beds', { id, music: { gain_db: -3 }, sfx: { mute: true } });
    expect(beds.isError, beds.text).toBeFalsy();
    expect(beds.data.beds).toMatchObject({ music: { gain_db: -3, mute: false }, sfx: { mute: true }, voice: { mute: false, gain_db: 0 } });
    expect((await plan()).tracks).toMatchObject({ music: { gain_db: -3 }, sfx: { mute: true } });
    expect((await call('set_audio_beds', { id, music: { gain_db: 40 } })).text).toMatch(/out of range: allowed -60 to 24/);

    const v = await call('set_voice_audio', { id, voice_preset: 'warm', denoise: 0.6 });
    expect(v.isError, v.text).toBeFalsy();
    expect((await call('set_voice_audio', { id, denoise: 3 })).text).toMatch(/denoise = 3 is out of range: allowed 0 to 1/);
    expect((await call('set_voice_audio', { id, compress: 0.4 })).data.audio).toEqual({ voice_preset: 'warm', denoise: 0.6, compress: 0.4 });

    // a track of the project as music, then its arrangement key by key (the file stays)
    const mp3 = (await call('add_asset', { id, name: 'bed.mp3', data: Buffer.alloc(2000, 1).toString('base64') })).data.path as string;
    expect((await call('set_music', { id, under_voice: 12 })).text).toMatch(/no music yet: give file/);
    expect((await call('set_music', { id, file: mp3, under_voice: 12, hits: [6.8, 3.2] })).isError).toBeFalsy();
    const m = await call('set_music', { id, drops: [[5.4, 6.8]], ending: 'cut', riser: true });
    expect(m.data.music).toEqual({ file: mp3, under_voice: 12, hits: [3.2, 6.8], drops: [[5.4, 6.8]], ending: 'cut', riser: true });
    expect((await call('set_music', { id, ending: 'boom' })).text).toMatch(/fade.*cut/);
    // music outside the project is refused for a connected model
    expect((await call('set_music', { id, file: '/etc/hosts' })).isError).toBe(true);
    expect((await call('set_music', { id, remove: true })).data.music).toBeNull();

    const fr = await call('set_framing', { id, zoom: 1.2, x: 0.05 });
    expect(fr.data.framing).toEqual({ zoom: 1.2, x: 0.05, y: 0 });
    expect((await call('set_framing', { id, x: 0.3 })).data.warnings[0].msg).toMatch(/shows black at the edge/);
    expect((await call('set_framing', { id, zoom: 20 })).text).toMatch(/zoom = 20 is out of range/);
    expect((await call('set_framing', { id, reset: true })).data.framing).toBeNull();

    const pa = await call('set_piece_audio', { id, piece: 1, gain_db: -4, audio_offset: 0.1 });
    expect(pa.isError, pa.text).toBeFalsy();
    expect(pa.data.pieces).toEqual([{ index: 1, gain_db: -4, mute_audio: false, audio_offset: 0.1 }]);
    const edl = JSON.parse(await fs.readFile(path.join(s.fx.dir, 'edl.json'), 'utf8'));
    expect(edl.segments[1]).toMatchObject({ start: 3.6, end: 7.2, gain_db: -4, audio_offset: 0.1 });
    expect(edl.segments[0].gain_db).toBeUndefined();
    expect((await call('set_piece_audio', { id, piece: 9, mute_audio: true })).text).toMatch(/valid indexes are 0 to 3/);
  });

  it('a raw take cleaned of its retakes, then the whole look and sound set in one call and one undo step', async () => {
    // the words of a raw take: a false start, a retake after a pause, an "um" and "wait, sorry"
    const said = 'So the thing | So the thing about reels is the hook . um | Wait sorry | Most people lose the viewer | Most people lose the viewer in the first second . Follow for more .';
    let t = 0;
    const words: { w: string; s: number; e: number }[] = [];
    for (const part of said.split('|')) {
      for (const w of part.trim().split(' ')) {
        words.push({ w, s: Math.round(t * 1000) / 1000, e: Math.round((t + 0.25) * 1000) / 1000 });
        t += 0.3;
      }
      t += 1.1;
    }
    expect((await call('set_words', { id, words })).isError).toBeFalsy();
    const found = (await call('find_retakes', { id, extra_meta: [] })).data;
    const kinds = found.candidates.map((c: { kind: string; text: string }) => `${c.kind}: ${c.text}`);
    expect(kinds).toEqual(expect.arrayContaining(['retake: So the thing', 'filler: um', 'meta: Wait', 'retake: Most people lose the viewer']));
    // the model keeps the user's decision: every retake and the um, not "Wait sorry" (say the user wants it)
    const ids = found.candidates.filter((c: { kind: string }) => c.kind === 'retake' || c.kind === 'filler').map((c: { id: string }) => c.id);
    const preview = (await call('cut_retakes', { id, ids })).data;
    expect(preview.applied).toBe(false);
    expect(preview.joins.length).toBeGreaterThan(1);
    const cut = await call('cut_retakes', { id, ids, mode: 'apply' });
    expect(cut.isError, cut.text).toBeFalsy();
    const kept = (await call('get_transcript', { id })).data.words.map((w: { w: string }) => w.w).join(' ');
    expect(kept).toMatch(/^So the thing about reels is the hook \. Wait sorry Most people lose the viewer in the first second/);

    // captions added, then the inspector and audio panel values of several kinds in ONE call
    const cap = (await call('add_clip', { id, fx: 'captions', start: 0, end: 6 })).data.clip.id as string;
    const desc = (await call('describe_item', { id, item: cap })).data;
    const size = desc.fields.find((f: { path: string }) => f.path === `clips.${cap}.size`);
    expect(size).toMatchObject({ min: 0.03, unit: 'fraction of the frame width' });
    const before = await plan();
    const r = await call('set_params', {
      id,
      set: { [`clips.${cap}.size`]: 0.09, [`clips.${cap}.y`]: 0.62, [`clips.${cap}.max`]: 2, 'settings.grade': 'natural', 'audio.denoise': 0.5, 'beds.music.gain_db': -6, 'framing.zoom': 1.08, 'rows.captions.name': 'Words' },
    });
    expect(r.isError, r.text).toBeFalsy();
    expect(await clip(cap)).toMatchObject({ size: 0.09, y: 0.62, max: 2 });
    expect((await plan()).framing).toEqual({ zoom: 1.08, x: 0, y: 0 });
    expect((await call('list_rows', { id })).data.rows.find((x: { id: string }) => x.id === 'captions').name).toBe('Words');
    expect((await call('undo', { id })).data.ok).toBe(true);
    const back = await plan();
    expect(back.framing).toEqual(before.framing);
    expect(back.audio).toEqual(before.audio);
    expect((await clip(cap)).size).toBeUndefined();
  });

  it('my style read from one edit, applied to a new version; the gestures of the timeline tools', async () => {
    const ops = [
      { op: 'add', fx: 'captions', start: 0, end: 12, params: { max: 2, y: 0.6 } },
      { op: 'add', fx: 'flash', params: { at: 3.2 } },
      { op: 'add', fx: 'zoom-in', params: { at: 6.8 } },
      { op: 'add', fx: 'lean-in', start: 1, end: 3 },
      { op: 'add', fx: 'text', start: 4, end: 5, params: { text: 'One' } },
      { op: 'add', fx: 'text', start: 5, end: 6, params: { text: 'Two' } },
      { op: 'add', fx: 'text', start: 7, end: 8, params: { text: 'Three' } },
    ];
    const ids = (await call('edit_clips', { id, ops })).data.results.map((x: { clipId: string }) => x.clipId) as string[];
    const st = (await call('style_from_project', { id, name: 'My reels' })).data.style;
    expect(st.captions).toMatchObject({ present: true, words_per_caption: 2 });
    // the editor gestures: ripple delete "Two" pulls "Three" in, roll between two camera moves, a ripple trim
    expect((await call('ripple_delete_clips', { id, clipIds: [ids[5]] })).isError).toBeFalsy();
    expect((await clip(ids[6])).start).toBe(6);
    expect((await call('trim_clip', { id, clipId: ids[4], edge: 'end', to: 4.5, mode: 'ripple' })).isError).toBeFalsy();
    expect((await clip(ids[6])).start).toBe(5.5);
    expect((await call('roll_pieces', { id, piece: 1, delta: -0.2 })).isError).toBeFalsy();

    // the style applied to a clean version, which leaves the current one as it is
    const v = (await call('create_version', { id, name: 'Clean' })).data.id as string;
    for (const c of (await call('get_plan', { id, version: v })).data.effects) await call('remove_clip', { id, version: v, clipId: c.id });
    const ap = await call('apply_style', { id, version: v, style: st.id, mode: 'apply' });
    expect(ap.isError, ap.text).toBeFalsy();
    const vp = (await call('get_plan', { id, version: v })).data.effects;
    expect(vp.find((c: { fx: string }) => c.fx === 'captions')).toMatchObject({ max: 2, y: 0.6 });
    expect(vp.filter((c: { track: string }) => String(c.track).startsWith('transitions')).length).toBeGreaterThan(0);
    expect((await plan()).effects.length).toBe(6);
    expect((await call('list_jobs', { id })).data.jobs.length).toBeGreaterThan(0);
  });
});

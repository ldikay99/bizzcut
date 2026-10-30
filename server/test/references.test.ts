// References (docs/AI.md "References"): analyze_reference / reference_frames over MCP and REST. Without the engine a
// stand-in writes the analysis, so the rules always run: social links refused with a message that asks for the file,
// private addresses refused, one source only, the file copied into the project, the cache per file, the scope (another
// project's references are unknown), frame bounds, the idea vault keeping the structure only. With a Python that has the
// engine (REEL_PYTHON or the repo's .venv) and ffmpeg, a synthetic video runs end to end.
import { spawnSync } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { createMcpServer, TOOL_NAMES } from '../src/mcp/server.js';
import { socialPlatform, structureOnly } from '../src/services/references.js';
import { mcpActor, type Actor } from '../src/services/scope.js';
import { Studio } from '../src/services/studio.js';
import { CATALOG, PNG } from './ai-helpers.js';
import { hasFfmpeg, makeFixture, SAMPLE_TIMELINE, type Fixture } from './helpers.js';

const REPO = path.resolve(import.meta.dirname, '..', '..');
const PY = [process.env.REEL_PYTHON, path.join(REPO, '.venv', 'Scripts', 'python.exe'), path.join(REPO, '.venv', 'bin', 'python')].find(
  (p) => p && existsSync(p) && spawnSync(p, ['-c', 'import numpy, cv2, PIL'], { windowsHide: true }).status === 0,
);
const engine = !!PY && hasFfmpeg;

interface Res {
  isError?: boolean;
  text: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
  images: number;
}

async function connect(studio: Studio, actor?: Actor) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createMcpServer(studio, actor).connect(a);
  const client = new Client({ name: 'reference-test', version: '1' });
  await client.connect(b);
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<Res> => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { type: string; text?: string }[] };
    const text = r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
    let data: unknown = null;
    try {
      data = JSON.parse(r.content.find((c) => c.type === 'text')?.text ?? 'null');
    } catch {
      /* an error message */
    }
    return { isError: r.isError, text, data, images: r.content.filter((c) => c.type === 'image').length };
  };
  return { call, client };
}

/** The engine stand-in: `reference <file> <dir> --sha S` writes a small analysis; `--frames` writes the frames. */
function fakeEngine(s: Studio) {
  const runs: string[][] = [];
  const jpg = Buffer.from(PNG, 'base64');
  (s.engine as unknown as { run: unknown }).run = async (cmd: string, args: string[]) => {
    const ok = (result: Record<string, unknown>) => ({ ok: true, code: 0, result, error: null, detail: null, jsonMode: true, canceled: false });
    if (cmd !== 'reference') return { ok: false, code: 1, result: {}, error: `${cmd} is not available in tests`, detail: null, jsonMode: true, canceled: false };
    runs.push(args);
    const [, dir] = args as [string, string];
    const fi = args.indexOf('--frames');
    if (fi >= 0) {
      const frames = args[fi + 1]!.split(',').map((t) => ({ t: Number(t), file: `frames/f_${Number(t).toFixed(3)}.jpg` }));
      await fs.mkdir(path.join(dir, 'frames'), { recursive: true });
      for (const f of frames) await fs.writeFile(path.join(dir, f.file), jpg);
      return ok({ frames });
    }
    await fs.mkdir(path.join(dir, 'shots'), { recursive: true });
    for (const f of ['contact.jpg', 'shots/shot_001.jpg', 'shots/shot_002.jpg']) await fs.writeFile(path.join(dir, f), jpg);
    const transcript = args.includes('--transcribe') ? { language: 'en', words: [{ w: 'secret', s: 0.5, e: 0.9 }] } : null;
    const shots = [
      { n: 1, s: 0, e: 2, dur: 2, transition_in: null, keyframe: 'shots/shot_001.jpg', keyframe_t: 1, palette: [{ hex: '#203040', share: 0.6 }], motion: { energy: 1, level: 'low', camera: 'static' }, faces: { count: 1, x: 0.5, y: 0.4, h: 0.2, boxes: [] }, kind: 'talking head', text_boxes: [] },
      { n: 2, s: 2, e: 4, dur: 2, transition_in: { type: 'cut', dur: 0, start: 2 }, keyframe: 'shots/shot_002.jpg', keyframe_t: 3, palette: [{ hex: '#E04080', share: 0.5 }], motion: { energy: 4, level: 'medium', camera: 'pan / moving' }, faces: { count: 0 }, kind: 'no person', text_boxes: [[0.1, 0.8, 0.8, 0.05]] },
    ];
    await fs.writeFile(
      path.join(dir, 'reference.json'),
      JSON.stringify({
        version: 1, sha256: args[args.indexOf('--sha') + 1], kind: 'video', file: { name: 'ref.mp4', bytes: 10 }, heuristics: 'hints',
        video: { duration: 4, width: 1080, height: 1920, fps: 30, aspect: '9:16', orientation: 'portrait', has_audio: true, frames: 120 },
        shots, transitions: [{ t: 2, type: 'cut', dur: 0, start: 2, strength: 50 }],
        pacing: { cuts: 1, cuts_per_min: 15, shot_mean: 2, shot_median: 2, shot_min: 2, shot_max: 2 },
        palette: { overall: [{ hex: '#203040', share: 0.6 }, { hex: '#E04080', share: 0.4 }], look: { brightness: 'dark' } },
        text: { captions_likely: true, caption_band_y: 0.8, changes_per_min: 30, changes: [1, 3] },
        audio: { present: true, loudness_lufs: -14, voice: { present: true, ratio: 0.9, segments: [[0, 3.8]] }, music: { present: false }, effects: { present: false, hits_outside_speech: 0 }, beat: { periodic: false }, hits: [], timeline: [] },
        transcript,
        structure: { heuristic: true, pattern: 'talking head 50 %, no person 50 %', beats: [2], parts: [{ role: 'hook', start: 0, end: 2, words: 3 }, { role: 'close', start: 2, end: 4 }] },
        contact_sheet: 'contact.jpg', contact_step: 0.5, timings: { total: 0.1 },
      }),
    );
    return ok({ cached: false, seconds: 0.1 });
  };
  return runs;
}

const TINY = Buffer.from('not really a video, the stand-in reads nothing').toString('base64');

describe('references: rules (engine stand-in)', () => {
  let fx: Fixture;
  let studio: Studio;
  let runs: string[][];
  let id: string;
  let other: string;

  beforeEach(async () => {
    fx = await makeFixture();
    const od = path.join(fx.root, 'other.studio');
    await fs.mkdir(path.join(od, 'renders'), { recursive: true });
    await fs.writeFile(path.join(fx.root, 'other.mp4'), 'source bytes');
    await fs.writeFile(path.join(od, 'cut.timeline.json'), JSON.stringify(SAMPLE_TIMELINE));
    await fs.writeFile(path.join(od, 'plan.json'), JSON.stringify({ effects: [] }));
    studio = new Studio(fx.cfg);
    studio.catalog.use(CATALOG);
    const refs = await studio.projects.scan();
    id = refs.find((r) => r.stem === 'clip')!.id;
    other = refs.find((r) => r.stem === 'other')!.id;
    runs = fakeEngine(studio);
  });
  afterEach(async () => {
    await studio.close();
    await fx.cleanup();
  });

  it('social platforms are refused with a message that asks for the file; private addresses too', async () => {
    for (const u of ['https://www.youtube.com/watch?v=abc', 'https://youtu.be/abc', 'https://www.instagram.com/reel/xyz/', 'https://vm.tiktok.com/ZM1/', 'https://x.com/a/status/1', 'https://scontent.cdninstagram.com/v/a.mp4', 'https://fb.watch/abc']) {
      expect(socialPlatform(u), u).not.toBeNull();
    }
    for (const u of ['https://example.com/ad.mp4', 'https://cdn.example.org/youtube.com.mp4', 'not a url']) expect(socialPlatform(u), u).toBeNull();
    const { call, client } = await connect(studio, mcpActor());
    const r = await call('analyze_reference', { id, url: 'https://www.instagram.com/reel/xyz/' });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/Instagram's terms do not allow downloading/);
    expect(r.text).toMatch(/import_asset/);
    for (const url of ['http://127.0.0.1:5331/x.mp4', 'http://169.254.169.254/latest/x.mp4', 'file:///etc/passwd']) {
      const b = await call('analyze_reference', { id, url, name: 'x.mp4' });
      expect(b.isError, url).toBe(true);
    }
    expect((await call('analyze_reference', { id })).text).toMatch(/exactly one of asset/);
    expect((await call('analyze_reference', { id, asset: 'a.mp4', ref: 'r_0123456789abcdef' })).text).toMatch(/exactly one of asset/);
    expect(runs).toHaveLength(0);
    await client.close();
  });

  it('analyse: copied into the project, keyframes and contact sheet as images, cached per file, vault keeps the structure only', async () => {
    const { call, client } = await connect(studio, mcpActor());
    const first = await call('analyze_reference', { id, data: TINY, name: 'ref.mp4' });
    expect(first.isError, first.text).toBeFalsy();
    expect(first.data.state).toMatch(/queued|running/);
    const ref = first.data.ref as string;
    expect(ref).toMatch(/^r_[0-9a-f]{16}$/);
    await studio.jobs.wait(first.data.jobId);
    expect(existsSync(path.join(fx.dir, 'assets', 'ref.mp4'))).toBe(true);
    const again = await call('analyze_reference', { id, ref, wait: true });
    expect(again.isError, again.text).toBeFalsy();
    expect(again.data).toMatchObject({ ref, kind: 'video', cached: true, pacing: { cuts: 1 } });
    expect(again.images).toBe(3); // contact sheet + 2 keyframes
    expect(again.data.images[0]).toMatch(/contact sheet/);
    expect(again.data.shots[1]).toMatchObject({ n: 2, transition_in: 'cut', keyframe: `/media/${id}/references/${ref.slice(2)}/shots/shot_002.jpg` });
    expect(again.data.palette.suggested_scene_palette.accent).toMatch(/^#[0-9A-F]{6}$/i);
    // the same bytes as a project file: the same reference, no new run
    const asAsset = await call('analyze_reference', { id, asset: 'ref.mp4', wait: true });
    expect(asAsset.data.ref).toBe(ref);
    expect(runs).toHaveLength(1);
    // a transcript on demand runs again (only then)
    const words = await call('analyze_reference', { id, ref, transcribe: true, wait: true });
    expect(words.data.transcript.language).toBe('en');
    expect(runs).toHaveLength(2);
    expect(runs[1]).toContain('--transcribe');
    // the vault: the structure, never the words, the file name or the media
    const all = (await studio.scenes.vault.read()).filter((e) => e.tool === 'analyze_reference');
    // the detail records (the call records keep only the param names)
    const v = all.filter((e) => !e.type);
    expect(v).toHaveLength(2);
    expect(all.filter((e) => e.type === 'call').every((e) => e.params === undefined && !!e.keys?.length)).toBe(true);
    const text = JSON.stringify(all);
    expect(v[0]!.reference).toMatchObject({ kind: 'video', source: 'data', pacing: { cuts: 1 }, structure: { beats: [2] } });
    expect(text).not.toMatch(/secret|ref\.mp4|transcript|"words"|keyframe|\.jpg/);
    await client.close();
  });

  it('frames: bounded count, a shot gives its start, middle and end, images and urls', async () => {
    const { call, client } = await connect(studio, mcpActor());
    const ref = (await call('analyze_reference', { id, data: TINY, name: 'ref.mp4', wait: true })).data.ref;
    const f = await call('reference_frames', { id, ref, shot: 2 });
    expect(f.isError, f.text).toBeFalsy();
    expect(f.images).toBe(3);
    const meta = JSON.parse(f.text.split('\n').at(-1)!);
    expect(meta.frames.map((x: { t: number }) => x.t)).toEqual([2.12, 3, 3.88]);
    expect((await call('reference_frames', { id, ref, times: [0, 1, 2, 3, 4, 0.5, 1.5, 2.5, 3.5] })).isError).toBe(true);
    expect((await call('reference_frames', { id, ref, times: [1, 2, 3, 3.5, 3.9, 0.1], shot: 1 })).text).toMatch(/at most 8 frames/);
    expect((await call('reference_frames', { id, ref, times: [9] })).text).toMatch(/seconds from 0 to 4/);
    expect((await call('reference_frames', { id, ref, shot: 7 })).text).toMatch(/shot 7 does not exist/);
    expect((await call('reference_frames', { id, ref })).text).toMatch(/give times/);
    await client.close();
  });

  it('scope: a session bound to a project never reaches another project nor its references', async () => {
    const owner = await connect(studio, mcpActor());
    const ref = (await owner.call('analyze_reference', { id: other, data: TINY, name: 'theirs.mp4', wait: true })).data.ref;
    await owner.client.close();
    const { call, client } = await connect(studio, mcpActor({ projects: new Set([id]) }));
    const r = await call('analyze_reference', { id: other, ref });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/not found|not in scope|no project/i);
    const mine = await call('analyze_reference', { id, ref });
    expect(mine.text).toMatch(/no reference r_[0-9a-f]{16} in this project/);
    expect((await call('reference_frames', { id, ref, shot: 1 })).text).toMatch(/no reference/);
    // a file outside the project is not an asset of it
    expect((await call('analyze_reference', { id, asset: path.join(fx.root, 'other.studio', 'assets', 'theirs.mp4') })).isError).toBe(true);
    expect((await call('analyze_reference', { id, ref: '../../etc' })).text).toMatch(/r_ and 16 hex/);
    await client.close();
  });

  it('REST twins, the prompt and the recipe', async () => {
    const { app, close } = await buildApp(studio);
    const r = await app.inject({ method: 'POST', url: `/api/projects/${id}/references`, payload: { data: TINY, name: 'ref.mp4' } });
    expect(r.statusCode, r.body).toBe(202);
    const ref = r.json().ref;
    await studio.jobs.wait(r.json().job.id);
    const g = await app.inject({ url: `/api/projects/${id}/references/${ref}` });
    expect(g.statusCode, g.body).toBe(200);
    expect(g.json().contact_sheet).toBe(`/media/${id}/references/${ref.slice(2)}/contact.jpg`);
    expect((await app.inject({ url: g.json().contact_sheet })).statusCode).toBe(200);
    const fr = await app.inject({ method: 'POST', url: `/api/projects/${id}/references/${ref}/frames`, payload: { times: [1, 2] } });
    expect(fr.json().map((x: { t: number }) => x.t)).toEqual([1, 2]);
    expect((await app.inject({ method: 'POST', url: `/api/projects/${id}/references`, payload: { url: 'https://youtu.be/x' } })).statusCode).toBe(400);
    expect((await app.inject({ url: `/api/projects/${id}/references/r_bad` })).statusCode).toBe(400);
    await close();
    const { client } = await connect(studio, mcpActor());
    expect(TOOL_NAMES).toEqual(expect.arrayContaining(['analyze_reference', 'reference_frames']));
    const prompts = (await client.listPrompts()).prompts.map((p) => p.name);
    expect(prompts).toContain('adapt_reference');
    const p = await client.getPrompt({ name: 'adapt_reference', arguments: { id, ref, brand: 'a bakery in Bogota' } });
    const t = (p.messages[0]!.content as { text: string }).text;
    expect(t).toMatch(/no frame, clip, still or screenshot of the reference/);
    expect(t).toContain('get_recipe adapt-a-reference');
    const rec = (await client.callTool({ name: 'get_recipe', arguments: { names: ['adapt-a-reference'] } })) as { content: { text: string }[] };
    expect(rec.content[0]!.text).toContain('## Beats');
    await client.close();
  });

  it('structureOnly keeps no words or texts', () => {
    const s = structureOnly({ kind: 'video', palette: { overall: [{ hex: '#000000', share: 1 }] }, video: { duration: 3 }, transcript: { words: [{ w: 'x' }] }, structure: { pattern: 'p', beats: [1], parts: [{ role: 'hook', start: 0, end: 1, words: 9, words_per_min: 50 }] } });
    expect(JSON.stringify(s)).not.toMatch(/words|transcript/);
  });
});

function ff(args: string[]) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { windowsHide: true });
  if (r.status !== 0) throw new Error(String(r.stderr));
}

describe('references: the real engine', () => {
  it.skipIf(!engine)('a synthetic video: cuts within a frame, a dissolve, tone then silence, a structure; frames of a shot', async () => {
    const fx = await makeFixture();
    try {
      fx.cfg.python = PY!;
      const studio = new Studio(fx.cfg);
      studio.catalog.use(CATALOG);
      const id = (await studio.projects.scan())[0]!.id;
      await fs.mkdir(path.join(fx.dir, 'assets'), { recursive: true });
      const src = (s: string) => ['-f', 'lavfi', '-i', s];
      ff([
        ...src('testsrc2=s=320x180:r=30:d=2'), ...src('smptehdbars=s=320x180:r=30:d=2'), ...src('rgbtestsrc=s=320x180:r=30:d=2'), ...src('testsrc=s=320x180:r=30:d=3'),
        ...src('mandelbrot=s=320x180:r=30'), ...src('aevalsrc=if(lt(t\\,5)\\,0.5*sin(2*PI*440*t)\\,0):s=48000:d=10.5'),
        '-filter_complex', '[0:v][1:v][2:v][3:v]concat=n=4:v=1:a=0,settb=AVTB,fps=30[a];[4:v]trim=duration=3,settb=AVTB,fps=30[b];[a][b]xfade=transition=fade:duration=1:offset=7.5,format=yuv420p[v]',
        '-map', '[v]', '-map', '5:a', '-c:v', 'libx264', '-crf', '20', '-c:a', 'aac', '-shortest', path.join(fx.dir, 'assets', 'synth.mp4'),
      ]);
      const { call, client } = await connect(studio, mcpActor());
      const r = await call('analyze_reference', { id, asset: 'synth.mp4', wait: true });
      expect(r.isError, r.text).toBeFalsy();
      const cuts = r.data.transitions.filter((t: { type: string }) => t.type === 'cut').map((t: { t: number }) => t.t);
      expect(cuts).toHaveLength(3);
      cuts.forEach((t: number, i: number) => expect(Math.abs(t - [2, 4, 6][i]!)).toBeLessThanOrEqual(1 / 30 + 1e-6));
      const d = r.data.transitions.find((t: { type: string }) => t.type === 'dissolve');
      expect(Math.abs(d.t - 8)).toBeLessThanOrEqual(0.1);
      expect(r.data.audio.timeline.map((x: { label: string }) => x.label)).toEqual(['tonal', 'silence']);
      expect(r.data.audio.voice.present).toBe(false);
      expect(r.data.structure.parts[0].role).toBe('hook');
      expect(r.images).toBe(1 + r.data.shots.length);
      const again = await call('analyze_reference', { id, asset: 'synth.mp4' });
      expect(again.data.cached).toBe(true);
      const f = await call('reference_frames', { id, ref: r.data.ref, shot: 2, width: 240 });
      expect(f.isError, f.text).toBeFalsy();
      expect(f.images).toBe(3);
      await client.close();
      await studio.close();
    } finally {
      await fx.cleanup();
    }
  }, 120_000);
});

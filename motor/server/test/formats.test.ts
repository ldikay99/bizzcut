import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SERVER_DIR } from '../src/config.js';
import { buildApp } from '../src/http/app.js';
import { mimeFor } from '../src/http/media.js';
import { humanError } from '../src/services/errors.js';
import { ASSET_EXT, AUDIO_EXT, IMAGE_EXT, SOURCE_EXT, sourceName, VIDEO_EXT } from '../src/services/formats.js';
import { Studio } from '../src/services/studio.js';
import { uniqueSourcePath } from '../src/services/uploads.js';
import { makeFixture, type Fixture } from './helpers.js';

/** the string array assigned to `const NAME = [...]` in a TypeScript source */
function arrayIn(src: string, name: string): string[] {
  const m = new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\];`).exec(src);
  if (!m) throw new Error(`${name} not found`);
  return [...m[1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]!);
}

describe('accepted formats', () => {
  it('every container and audio type of the brief is accepted for a new project', () => {
    for (const e of ['.mp4', '.mov', '.mkv', '.webm', '.avi', '.mts', '.m2ts', '.3gp', '.flv', '.wmv', '.ts', '.gif', '.m4v', '.mpg']) expect(VIDEO_EXT, e).toContain(e);
    for (const e of ['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.opus']) expect(AUDIO_EXT, e).toContain(e);
    expect(SOURCE_EXT).toEqual([...VIDEO_EXT, ...AUDIO_EXT]);
    for (const e of [...VIDEO_EXT, ...IMAGE_EXT, ...AUDIO_EXT, '.cube']) expect(ASSET_EXT.has(e), e).toBe(true);
  });

  it('the editor uses the same lists as the server', async () => {
    const web = await fs.readFile(path.resolve(SERVER_DIR, '..', 'web', 'src', 'lib', 'formats.ts'), 'utf8');
    expect(arrayIn(web, 'VIDEO_EXT')).toEqual(VIDEO_EXT);
    expect(arrayIn(web, 'AUDIO_EXT')).toEqual(AUDIO_EXT);
    expect(arrayIn(web, 'IMAGE_EXT')).toEqual(IMAGE_EXT);
  });

  it('a name without a known extension gets one from its type', () => {
    expect(sourceName('clip.MTS', '')).toBe('clip.MTS');
    expect(sourceName('recording', 'video/quicktime')).toBe('recording.mov');
    expect(sourceName('memo', 'audio/x-m4a')).toBe('memo.m4a');
    expect(sourceName('notes.txt', 'text/plain')).toBeNull();
  });

  it('media types for serving', () => {
    expect(mimeFor('a.m2ts')).toBe('video/mp2t');
    expect(mimeFor('a.3gp')).toBe('video/3gpp');
    expect(mimeFor('a.wmv')).toBe('video/x-ms-wmv');
    expect(mimeFor('a.flv')).toBe('video/x-flv');
  });
});

describe('uploads accept every format', () => {
  let fx: Fixture;
  let studio: Studio;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let id: string;
  beforeAll(async () => {
    fx = await makeFixture();
    studio = new Studio(fx.cfg);
    id = (await studio.projects.scan())[0]!.id;
    ({ app, close } = await buildApp(studio));
  });
  afterAll(async () => {
    await close();
    await fx.cleanup();
  });
  const create = (body: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/uploads', payload: { size: 10, ...body } });

  it('projects from any video or audio file', async () => {
    for (const name of ['a.mts', 'b.MKV', 'c.wmv', 'd.3gp', 'e.flv', 'f.gif', 'g.mp3', 'h.wav', 'i.opus', 'j.m2ts', 'k.ts']) {
      const r = await create({ name, purpose: 'project' });
      expect(r.statusCode, name).toBe(201);
      expect(r.json().name).toBe(name);
    }
    const r = await create({ name: 'IMG_0001', type: 'video/quicktime' });
    expect(r.json().name).toBe('IMG_0001.mov');
  });

  it('refuses other files with a message that lists what works', async () => {
    const r = await create({ name: 'notes.txt', type: 'text/plain', purpose: 'project' });
    expect(r.statusCode).toBe(415);
    expect(r.json().error).toMatch(/notes\.txt is not a video or audio file.*MP4, M4V, MOV.*MP3/);
    const a = await create({ name: 'x.exe', purpose: 'asset', project: id });
    expect(a.statusCode).toBe(415);
    expect((await create({ name: 'clip.mts', purpose: 'asset', project: id })).statusCode).toBe(201);
  });

  it('two uploads with the same name stem get separate projects (clip.mp4 and clip.mp3 would share clip.studio)', async () => {
    const up = fx.cfg.uploadRoot;
    await fs.mkdir(up, { recursive: true });
    await fs.writeFile(path.join(up, 'voice.aac'), 'x');
    await fs.mkdir(path.join(up, 'voice.studio'));
    expect(path.basename(await uniqueSourcePath(up, 'voice.mp3'))).toBe('voice-2.mp3');
    await fs.writeFile(path.join(up, 'voice-2.wav'), 'x');
    expect(path.basename(await uniqueSourcePath(up, 'voice.mp3'))).toBe('voice-3.mp3');
    expect(path.basename(await uniqueSourcePath(up, 'other.mov'))).toBe('other.mov');
    expect(path.basename(await uniqueSourcePath(path.join(up, 'missing'), 'a.mp4'))).toBe('a.mp4');
  });

  it('GET /api/formats', async () => {
    const r = (await app.inject({ url: '/api/formats' })).json();
    expect(r.project).toEqual(SOURCE_EXT);
    expect(r.audio).toEqual(AUDIO_EXT);
  });

  it('the editor never gets a source it cannot play: original, its browser copy, or none', async () => {
    const a = path.join(fx.dir, 'analysis.json');
    const base = JSON.parse(await fs.readFile(a, 'utf8'));
    const media = async () => (await app.inject({ url: `/api/projects/${id}` })).json().media;
    expect((await media()).source).toMatch(new RegExp(`^/media/${id}/@source\\?v=`)); // older analysis: an .mp4 plays
    await fs.writeFile(a, JSON.stringify({ ...base, probe: { ...base.probe, web: false } }));
    expect((await media()).source).toBeNull();
    await fs.writeFile(path.join(fx.dir, 'source_web.mp4'), 'proxy');
    expect((await media()).source).toMatch(new RegExp(`^/media/${id}/source_web\\.mp4\\?v=`));
    await fs.writeFile(a, JSON.stringify({ ...base, probe: { ...base.probe, web: true } }));
    expect((await media()).source).toMatch(/@source/);
    await fs.writeFile(a, JSON.stringify({ ...base, probe: { ...base.probe, audio_only: true } }));
    expect((await media()).source).toBeNull();
  });
});

describe('human error messages', () => {
  it('maps engine and ffmpeg failures to sentences', () => {
    expect(humanError('invalid edl', 'cut')).toMatch(/automatic cut could not be built.*Retry/);
    expect(humanError('[mov,mp4 @ 0x1] moov atom not found', 'analyze')).toMatch(/damaged or incomplete/);
    expect(humanError('No space left on device')).toMatch(/disk is full/);
    expect(humanError('could not start the engine (python.exe): spawn ENOENT')).toMatch(/engine is not installed/);
  });
  it('keeps the engine\'s own sentences and shortens anything else', () => {
    expect(humanError('clip.mov has no video or audio track.')).toBe('The file has no video or audio track.');
    expect(humanError('The video track of x.mkv has no frames that could be decoded.')).toBe('The video track of x.mkv has no frames that could be decoded.');
    const g = humanError('Traceback (most recent call last):\n  File "x.py", line 3\nKeyError: \'w\'', 'analyze');
    expect(g).toMatch(/^Something went wrong while analysing the video/);
    expect(g).not.toMatch(/Traceback/);
  });
});

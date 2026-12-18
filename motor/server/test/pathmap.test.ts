import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { Studio } from '../src/services/studio.js';
import { readJson, toJsonText } from '../src/util/fsx.js';
import { projectId } from '../src/util/ids.js';
import { PathMap, parsePathMap } from '../src/util/pathmap.js';
import { makeFixture, type Fixture } from './helpers.js';

const CONTAINER = 'C:/Users/Jonathan Paredes/Videos=/media;C:/Users/Jonathan Paredes/reel-studio-stable/library=/app/library;C:/Users/*/reel-studio*/library=/app/library;C:/Users/Jonathan Paredes/Documents=/host/documents';

describe('REEL_PATH_MAP parsing and single paths', () => {
  const m = new PathMap(CONTAINER);

  it('parses entries, trims slashes, marks Windows and wildcard rules', () => {
    const r = parsePathMap(' C:\\Users\\me\\Videos\\ = /media/ ;\n/old/root=/new ; broken ; =x');
    expect(r.map((x) => [x.from, x.to, x.win, x.wildcard])).toEqual([
      ['C:/Users/me/Videos', '/media', true, false],
      ['/old/root', '/new', false, false],
    ]);
    expect(new PathMap(undefined).empty).toBe(true);
  });

  it('maps Windows paths whatever the case and the slashes, on whole segments only', () => {
    expect(m.localPath('C:/Users/Jonathan Paredes/videos/laura_02.studio/words_out.json')).toBe('/media/laura_02.studio/words_out.json');
    expect(m.localPath('C:\\Users\\Jonathan Paredes\\Videos\\laura_02.mp4')).toBe('/media/laura_02.mp4');
    expect(m.localPath('c:/users/jonathan paredes/VIDEOS')).toBe('/media');
    expect(m.localPath('C:/Users/Jonathan Paredes/Videos2/x.mp4')).toBe('C:/Users/Jonathan Paredes/Videos2/x.mp4');
    expect(m.localPath('relative/words_out.json')).toBe('relative/words_out.json');
    expect(m.localPath('/media/already.mp4')).toBe('/media/already.mp4');
  });

  it('wildcards match one segment; the first matching entry wins', () => {
    expect(m.localPath('C:/Users/Jonathan Paredes/reel-studio/library/music/mixkit/452-playboi.mp3')).toBe('/app/library/music/mixkit/452-playboi.mp3');
    expect(m.localPath('C:/Users/other/reel-studio-wt-x/library/sfx/a.wav')).toBe('/app/library/sfx/a.wav');
    expect(m.localPath('C:/Users/a/b/reel-studio/library/x')).toBe('C:/Users/a/b/reel-studio/library/x');
  });

  it('writes back through the first exact entry (wildcards cannot be reversed)', () => {
    expect(m.storePath('/media/laura_02.studio/plan.json')).toBe('C:/Users/Jonathan Paredes/Videos/laura_02.studio/plan.json');
    expect(m.storePath('/app/library/music/mixkit/452-playboi.mp3')).toBe('C:/Users/Jonathan Paredes/reel-studio-stable/library/music/mixkit/452-playboi.mp3');
    expect(m.storePath('/mediax/a.mp4')).toBe('/mediax/a.mp4');
    expect(m.storePath('/tmp/x.json')).toBe('/tmp/x.json');
  });

  it('a reverse map on the Windows side reads container paths', () => {
    const w = new PathMap('/media=C:/Users/me/Videos');
    expect(w.localPath('/media/a.studio/words_out.json')).toBe('C:/Users/me/Videos/a.studio/words_out.json');
    expect(w.storePath('C:\\Users\\Me\\Videos\\a.mp4')).toBe('/media/a.mp4');
  });
});

describe('REEL_PATH_MAP on JSON values', () => {
  const m = new PathMap(CONTAINER);

  it('media lists keep their @times; JSON text inside a param is mapped; other values stay', () => {
    const plan = {
      version: 2,
      music: { file: 'C:/Users/Jonathan Paredes/reel-studio-stable/library/music/mixkit/452-playboi.mp3', duck: 4 },
      effects: [
        { id: 'a', fx: 'cutaway', images: 'C:/Users/Jonathan Paredes/Documents/out/film (vertical).mp4@36.5|@14.167|C:\\Users\\Jonathan Paredes\\Videos\\b.png' },
        { id: 'b', fx: 'captions', words: 'C:/Users/Jonathan Paredes/videos/laura_02.studio/words_out.json', start: 1, end: 2 },
        { id: 'c', fx: 'messages', comments: JSON.stringify([{ avatar: 'C:/Users/Jonathan Paredes/Videos/ana.jpg', text: 'hi' }]) },
        { id: 'd', fx: 'text', text: 'C:/ is a drive', tags: ['x', 3, null, true] },
      ],
    };
    const local = m.toLocal(plan);
    expect(local.music.file).toBe('/app/library/music/mixkit/452-playboi.mp3');
    expect(local.effects[0]!.images).toBe('/host/documents/out/film (vertical).mp4@36.5|@14.167|/media/b.png');
    expect(local.effects[1]!.words).toBe('/media/laura_02.studio/words_out.json');
    expect(JSON.parse(String(local.effects[2]!.comments))[0].avatar).toBe('/media/ana.jpg');
    expect(local.effects[3]).toBe(plan.effects[3]); // untouched values keep their identity (copy on write)
    expect(plan.effects[1]!.words).toContain('C:/'); // the input is not mutated

    const back = m.toStore(local);
    expect(back.effects[1]!.words).toBe('C:/Users/Jonathan Paredes/Videos/laura_02.studio/words_out.json');
    expect(back.effects[0]!.images).toBe('C:/Users/Jonathan Paredes/Documents/out/film (vertical).mp4@36.5|@14.167|C:/Users/Jonathan Paredes/Videos/b.png');
    // round trip is stable: reading what was written gives the same local plan
    expect(m.toLocal(back)).toEqual(local);
  });

  it('is the identity without a map', () => {
    const v = { a: 'C:/x/y', b: ['/media/z'] };
    expect(new PathMap('').toLocal(v)).toBe(v);
    expect(new PathMap('').toStore(v)).toBe(v);
  });

  it.skipIf(process.platform === 'win32')('a container keeps the project id the Windows server gives the same folder', () => {
    const win = path.win32.resolve('C:\\Users\\Jonathan Paredes\\videos\\laura_02.studio').toLowerCase();
    expect(m.idKey('/media/laura_02.studio')).toBe(win);
    expect(new PathMap('').idKey('/media/laura_02.studio')).toBe('/media/laura_02.studio');
  });
});

describe('a project written on another machine (REEL_PATH_MAP set)', () => {
  let fx: Fixture;
  let studio: Studio;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let id: string;
  const OLD = 'Z:/Old PC/Videos';
  const before = process.env.REEL_PATH_MAP;

  beforeAll(async () => {
    fx = await makeFixture({
      plan: {
        grade: 'creator',
        effects: [
          { fx: 'captions', start: 0, end: 3, words: `${OLD}/clip.studio/words_out.json` },
          { fx: 'orbit', start: 3, end: 5, images: `${OLD.replace(/\//g, '\\')}\\clip.mp4@2|@3` },
        ],
        music: { file: `${OLD}/music/song.mp3` },
      },
    });
    // the media root of the fixture plays the old machine's Videos folder
    process.env.REEL_PATH_MAP = `${OLD}=${fx.root}`;
    studio = new Studio(fx.cfg);
    id = (await studio.projects.scan())[0]!.id;
    ({ app, close } = await buildApp(studio));
  });
  afterEach(() => {
    process.env.REEL_PATH_MAP = `${OLD}=${fx.root}`;
  });
  afterAll(async () => {
    await close();
    await fx.cleanup();
    if (before === undefined) delete process.env.REEL_PATH_MAP;
    else process.env.REEL_PATH_MAP = before;
  });

  const local = (rel: string) => `${fx.root.replace(/\\/g, '/')}/${rel}`;

  // what a client sees: the local path named by its root (util/vpath.ts), never the server's folder
  const shown = (rel: string) => `media:/${rel}`;

  it('the plan is served with local paths, each named by its root', async () => {
    const plan = (await app.inject({ url: `/api/projects/${id}/plan` })).json();
    const effects = plan.effects ?? plan.plan?.effects;
    expect(effects.find((c: { fx: string }) => c.fx === 'captions').words).toBe(shown('clip.studio/words_out.json'));
    expect(effects.find((c: { fx: string }) => c.fx === 'orbit').images).toBe(`${shown('clip.mp4')}@2|@3`);
    expect(studio.paths.toServer(shown('clip.studio/words_out.json'))).toBe(local('clip.studio/words_out.json'));
  });

  it('preview/file serves a file named by its old path or its local path', async () => {
    for (const p of [`${OLD}/clip.studio/words_out.json`, local('clip.studio/words_out.json')]) {
      const r = await app.inject({ url: `/api/projects/${id}/preview/file?path=${encodeURIComponent(p)}` });
      expect(r.statusCode).toBe(200);
      expect(r.json()[0].w).toBe('Hello');
    }
  });

  it('a save writes the paths back in their stored form, and reading it again is stable', async () => {
    const r = await app.inject({ method: 'POST', url: `/api/projects/${id}/clips`, payload: { fx: 'flash', start: 1, end: 1.2 } });
    expect(r.statusCode).toBeLessThan(300);
    const disk = JSON.parse(await fs.readFile(path.join(fx.dir, 'plan.json'), 'utf8'));
    const cap = disk.effects.find((c: { fx: string }) => c.fx === 'captions');
    expect(cap.words).toBe(`${OLD}/clip.studio/words_out.json`);
    expect(disk.music.file).toBe(`${OLD}/music/song.mp3`);
    expect(disk.effects.find((c: { fx: string }) => c.fx === 'orbit').images).toBe(`${OLD}/clip.mp4@2|@3`);
    const plan = await studio.projects.readPlan(studio.projects.knownRefs()[0]!);
    expect(plan.effects.find((c) => c.fx === 'captions')!.words).toBe(local('clip.studio/words_out.json'));
    // no phantom "file edit" revision: the history head matches what is on disk
    const hist = (await app.inject({ url: `/api/projects/${id}/history` })).json();
    const items = hist.items ?? hist.revisions ?? hist;
    expect(JSON.stringify(items)).not.toContain('file edit');
  });

  it('a plan sent with old paths (an AI on the old machine) is taken in local form', async () => {
    const cur = (await app.inject({ url: `/api/projects/${id}/plan` })).json();
    const body = cur.plan ?? cur;
    body.effects.push({ fx: 'captions', start: 6, end: 7, words: `${OLD}\\clip.studio\\words_out.json` });
    const r = await app.inject({ method: 'PUT', url: `/api/projects/${id}/plan`, payload: body });
    expect(r.statusCode).toBeLessThan(300);
    const saved = r.json().plan ?? r.json();
    const caps = saved.effects.filter((c: { fx: string }) => c.fx === 'captions');
    expect(caps.every((c: { words: string }) => c.words === shown('clip.studio/words_out.json'))).toBe(true);
    const stored = await studio.projects.readPlan(studio.projects.knownRefs()[0]!);
    expect(stored.effects.filter((c) => c.fx === 'captions').every((c) => c.words === local('clip.studio/words_out.json'))).toBe(true);
  });

  it('readJson / toJsonText translate; ids use the stored form', async () => {
    const f = path.join(fx.root, 'probe.json');
    await fs.writeFile(f, toJsonText({ video: local('clip.mp4') }));
    expect(JSON.parse(await fs.readFile(f, 'utf8')).video).toBe(`${OLD}/clip.mp4`);
    expect((await readJson<{ video: string }>(f))!.video).toBe(local('clip.mp4'));
    // the id the old machine (Windows) computed for its own path: sha1 of the lower-cased Windows path
    const oldKey = path.win32.resolve(`${OLD}/clip.studio`).toLowerCase();
    expect(projectId(fx.dir)).toBe(`clip-${createHash('sha1').update(oldKey).digest('hex').slice(0, 8)}`);
    delete process.env.REEL_PATH_MAP;
    expect(projectId(fx.dir)).not.toBe(`clip-${createHash('sha1').update(oldKey).digest('hex').slice(0, 8)}`);
  });
});

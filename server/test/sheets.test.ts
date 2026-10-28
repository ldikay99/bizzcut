import { spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { Studio } from '../src/services/studio.js';
import { limiter, SHEET_FRAMES, SHEET_SIZE, sheetFrameSize, sheetTimes } from '../src/services/thumbs.js';
import { hasFfmpeg, makeFixture, type Fixture } from './helpers.js';

/** A 3 s portrait test video (90 x 160) - needs ffmpeg on PATH. */
function portraitVideo(out: string, colour = '0x336699'): void {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${colour}:s=90x160:d=3:r=30`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', out], { windowsHide: true });
  if (r.status !== 0) throw new Error(String(r.stderr));
}

/** Width and height of a JPEG from its SOF marker. */
function jpegSize(b: Buffer): { w: number; h: number } {
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) throw new Error('not a jpeg');
    const m = b[i + 1]!;
    const len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  throw new Error('no frame header');
}

describe('frame strip helpers', () => {
  it('spreads the frames over the video, the middle of each part', () => {
    expect(sheetTimes(10, 5)).toEqual([1, 3, 5, 7, 9]);
    expect(sheetTimes(0, 3)).toEqual([0, 0, 0]);
    expect(sheetTimes(12)).toHaveLength(SHEET_FRAMES);
  });

  it('keeps the aspect of the video, longer side fixed, even sizes', () => {
    expect(sheetFrameSize(1080, 1920)).toEqual({ w: 202, h: SHEET_SIZE });
    expect(sheetFrameSize(1920, 1080)).toEqual({ w: SHEET_SIZE, h: 202 });
    expect(sheetFrameSize(720, 720)).toEqual({ w: SHEET_SIZE, h: SHEET_SIZE });
    // unknown size: a vertical reel
    expect(sheetFrameSize(0, 0)).toEqual({ w: 202, h: SHEET_SIZE });
  });

  it('the limiter never runs more than n at once and runs them all', async () => {
    const limit = limiter(2);
    let now = 0;
    let peak = 0;
    const done = await Promise.all(
      Array.from({ length: 7 }, (_, i) =>
        limit(async () => {
          peak = Math.max(peak, ++now);
          await new Promise((r) => setTimeout(r, 5));
          now--;
          return i;
        }),
      ),
    );
    expect(done).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(peak).toBe(2);
    // a failing task frees its slot
    await expect(limit(() => Promise.reject(new Error('x')))).rejects.toThrow('x');
    expect(await limit(async () => 'ok')).toBe('ok');
  });
});

describe('dashboard media: frame strips and frame size', () => {
  let fx: Fixture;
  let studio: Studio;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let id: string;
  const f = (rel: string) => path.join(fx.dir, rel);

  beforeAll(async () => {
    fx = await makeFixture();
    if (hasFfmpeg) portraitVideo(f('cut.mp4'));
    studio = new Studio(fx.cfg);
    id = (await studio.projects.scan())[0]!.id;
    ({ app, close } = await buildApp(studio));
  });
  afterAll(async () => {
    await close();
    await fx.cleanup();
  });

  it('lists the frame size of the source and a strip url per version', async () => {
    const list = (await app.inject({ url: '/api/projects' })).json();
    expect(list[0]).toMatchObject({ id, width: 540, height: 960 });
    expect(list[0].versions[0].sheet_url).toMatch(new RegExp(`^/media/${id}/@sheet/a\\?v=\\d+$`));
    // a changed analysis is read again (the listing caches it by modification time)
    const a = JSON.parse(await fs.readFile(f('analysis.json'), 'utf8'));
    await fs.writeFile(f('analysis.json'), JSON.stringify({ ...a, probe: { w: 1920, h: 1080 }, extra: 'x' }));
    const again = (await app.inject({ url: '/api/projects' })).json();
    expect(again[0]).toMatchObject({ width: 1920, height: 1080 });
  });

  it('no strip before the first cut', async () => {
    const cut = await fs.readFile(f('cut.mp4'));
    await fs.rm(f('cut.mp4'));
    try {
      const list = (await app.inject({ url: '/api/projects' })).json();
      expect(list[0].versions[0].sheet_url).toBeNull();
      expect((await app.inject({ url: `/media/${id}/@sheet/a` })).statusCode).toBe(404);
    } finally {
      await fs.writeFile(f('cut.mp4'), cut);
    }
  });

  it('rejects bad version ids', async () => {
    expect((await app.inject({ url: `/media/${id}/@sheet` })).statusCode).toBe(400);
    expect((await app.inject({ url: `/media/${id}/@sheet/zz` })).statusCode).toBe(404);
    expect((await app.inject({ url: `/media/${id}/@sheet/A%20B` })).statusCode).toBe(400);
  });

  it.runIf(hasFfmpeg)('serves a cached strip of the cut, outside the project, made again when the video changes', async () => {
    const r = await app.inject({ url: `/media/${id}/@sheet/a` });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toBe('image/jpeg');
    // 10 portrait frames side by side, 360 px tall (the 90 x 160 video keeps its aspect)
    expect(jpegSize(r.rawPayload)).toEqual({ w: SHEET_FRAMES * 202, h: SHEET_SIZE });
    const dir = path.join(fx.cfg.stateDir, 'thumbs');
    const first = (await fs.readdir(dir)).filter((n) => n.includes('-a-sheet-'));
    expect(first).toHaveLength(1);
    // nothing written into the project folder
    expect((await fs.readdir(fx.dir)).some((n) => /sheet/i.test(n))).toBe(false);

    // same video: the cached file, no new run
    const before = (await fs.stat(path.join(dir, first[0]!))).mtimeMs;
    expect((await app.inject({ url: `/media/${id}/@sheet/a` })).statusCode).toBe(200);
    expect((await fs.stat(path.join(dir, first[0]!))).mtimeMs).toBe(before);

    // a new cut: a new strip replaces the old one
    portraitVideo(f('cut.mp4'), '0x993366');
    const later = new Date(Date.now() + 5000);
    await fs.utimes(f('cut.mp4'), later, later);
    expect((await app.inject({ url: `/media/${id}/@sheet/a` })).statusCode).toBe(200);
    const second = (await fs.readdir(dir)).filter((n) => n.includes('-a-sheet-'));
    expect(second).toHaveLength(1);
    expect(second[0]).not.toBe(first[0]);
  });

  it.runIf(hasFfmpeg)('uses the version\'s final render when there is one', async () => {
    // a landscape "final" next to the project: the strip follows it
    const fin = path.join(fx.root, 'clip_A_FINAL.mp4');
    const r0 = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x225522:s=160x90:d=2:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', fin], { windowsHide: true });
    expect(r0.status).toBe(0);
    const list = (await app.inject({ url: '/api/projects' })).json();
    const st = await fs.stat(fin);
    expect(list[0].versions[0].sheet_url).toBe(`/media/${id}/@sheet/a?v=${Math.round(st.mtimeMs)}`);
    const r = await app.inject({ url: `/media/${id}/@sheet/a` });
    expect(r.statusCode).toBe(200);
    expect(jpegSize(r.rawPayload)).toEqual({ w: SHEET_FRAMES * SHEET_SIZE, h: 202 });
  });
});

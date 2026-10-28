import { spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Studio } from '../src/services/studio.js';
import { makeFixture, type Fixture } from './helpers.js';

const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { windowsHide: true }).status === 0;

/** 2 s: 1 s of a 440 Hz tone at 0.8, then 1 s of silence. */
function makeCut(out: string) {
  const r = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'aevalsrc=0.8*sin(2*PI*440*t):s=48000:d=1,apad=pad_dur=1', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:d=2:r=30', '-shortest', '-c:v', 'libx264', '-c:a', 'aac', out],
    { windowsHide: true },
  );
  if (r.status !== 0) throw new Error(String(r.stderr));
}

describe.runIf(hasFfmpeg)('waveform', () => {
  let fx: Fixture;
  let studio: Studio;
  let id: string;

  beforeAll(async () => {
    fx = await makeFixture();
    makeCut(path.join(fx.dir, 'cut.mp4'));
    studio = new Studio(fx.cfg);
    id = (await studio.projects.scan())[0]!.id;
  });
  afterAll(async () => {
    await fx.cleanup();
  });

  it('computes ~100 peaks per second with ffmpeg, caches waveform.json, recomputes when cut.mp4 changes', async () => {
    const w = await studio.waveform(id);
    expect(w.rate).toBe(100);
    expect(w.peaks.length).toBeGreaterThanOrEqual(195);
    expect(w.peaks.length).toBeLessThanOrEqual(210);
    expect(Math.max(...w.peaks.slice(10, 90))).toBeGreaterThan(0.3);
    expect(Math.max(...w.peaks.slice(120, 190))).toBeLessThan(0.05);
    expect(w.peaks.every((p) => p >= 0 && p <= 1)).toBe(true);

    const file = path.join(fx.dir, 'waveform.json');
    const cached = JSON.parse(await fs.readFile(file, 'utf8'));
    expect(cached.peaks).toEqual(w.peaks);
    // served from the cache: tamper with the cache and see it come back unchanged
    await fs.writeFile(file, JSON.stringify({ ...cached, peaks: [0.5] }));
    expect((await studio.waveform(id)).peaks).toEqual([0.5]);
    // a new cut invalidates it
    await new Promise((r) => setTimeout(r, 20));
    makeCut(path.join(fx.dir, 'cut.mp4'));
    expect((await studio.waveform(id)).peaks.length).toBeGreaterThan(100);
  });
});

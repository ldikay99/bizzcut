import { spawnSync } from 'node:child_process';
import { mkdtempSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, type Config } from '../src/config.js';
import type { Timeline } from '../src/types.js';
import { serverRoots, VirtualPaths } from '../src/util/vpath.js';

export const SAMPLE_PLAN = {
  grade: 'creator',
  sfx: true,
  effects: [
    { fx: 'lean-in', start: 5.9, end: 6.8, zoom: '1.3' },
    { fx: 'orbit', start: 0.0, end: 3.0, images: '@7.6|@12.4', count: '6' },
    { fx: 'captions', start: 0.0, end: 3.0, words: 'words_out.json' },
    { fx: 'whip', start: 6.69, end: 6.91, at: '6.80', dir: 'left' },
  ],
  music: { file: 'C:/music/track.mp3', under_voice: 9, duck: 4, carve: 4 },
  loudness: 'loud',
  ceiling: -1.0,
  custom_key: { keep: true },
};

export const SAMPLE_TIMELINE: Timeline = {
  fps: 30,
  duration: 12,
  segments: [
    { src_start: 0, src_end: 6.8, out_start: 0, out_end: 6.8, frames: [0, 204] },
    { src_start: 7.2, src_end: 12.4, out_start: 6.8, out_end: 12, frames: [216, 372] },
  ],
  cuts: [6.8],
};

export interface Fixture {
  root: string;
  dir: string;
  video: string;
  cfg: Config;
  cleanup: () => Promise<void>;
}

/** A media root in the OS temp dir with one project `clip.studio/` next to `clip.mp4` (synthetic bytes). */
export async function makeFixture(opts: { plan?: unknown; withPlan?: boolean } = {}): Promise<Fixture> {
  const root = mkdtempSync(path.join(os.tmpdir(), 'reel-test-'));
  const video = path.join(root, 'clip.mp4');
  const dir = path.join(root, 'clip.studio');
  await fs.mkdir(path.join(dir, 'renders'), { recursive: true });
  // 1 MiB of deterministic bytes: byte i = i % 251
  const buf = Buffer.alloc(1 << 20);
  for (let i = 0; i < buf.length; i++) buf[i] = i % 251;
  await fs.writeFile(video, buf);
  await fs.writeFile(path.join(dir, 'cut.mp4'), buf);
  await fs.writeFile(path.join(dir, 'cut.timeline.json'), JSON.stringify(SAMPLE_TIMELINE));
  await fs.writeFile(path.join(dir, 'edl.json'), JSON.stringify({ segments: [{ start: 0, end: 6.8 }, { start: 7.2, end: 12.4 }], fps: 30, audio: 'voice' }));
  await fs.writeFile(path.join(dir, 'words_out.json'), JSON.stringify([{ w: 'Hello', s: 0, e: 0.4 }, { w: 'world.', s: 0.4, e: 0.9 }]));
  await fs.writeFile(path.join(dir, 'analysis.json'), JSON.stringify({ duration: 12.4, language: 'en', probe: { w: 540, h: 960, fps: 30 }, words: [], motion: { values: [1, 2] } }));
  if (opts.withPlan !== false) await fs.writeFile(path.join(dir, 'plan.json'), JSON.stringify(opts.plan ?? SAMPLE_PLAN, null, 1));
  const cfg = loadConfig(
    {
      mediaRoots: [root],
      stateDir: path.join(root, '.state'),
      watch: false,
      port: 0,
      host: '127.0.0.1',
      token: undefined,
      // no engine in unit tests: the catalog falls back to the effect sources of the repo
      python: path.join(root, 'no-python-here.exe'),
      webDist: path.join(root, 'no-web'),
      uploadRoot: path.join(root, 'uploads'),
    },
    {},
  );
  return { root, dir, video, cfg, cleanup: () => fs.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) };
}

/** A real 2 s video (1 s of a 440 Hz tone at 0.8, then 1 s of silence) - needs ffmpeg on PATH. */
export function makeVideo(out: string): void {
  const r = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'aevalsrc=0.8*sin(2*PI*440*t):s=48000:d=1,apad=pad_dur=1', '-f', 'lavfi', '-i', 'color=c=0x336699:s=64x64:d=2:r=30', '-shortest', '-c:v', 'libx264', '-c:a', 'aac', out],
    { windowsHide: true },
  );
  if (r.status !== 0) throw new Error(String(r.stderr));
}

export const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { windowsHide: true }).status === 0;

/** A path as a response shows it (`media:/clip.studio/...`, util/vpath.ts) back to the server's own path. */
export function serverPath(cfg: Config, p: string): string {
  return new VirtualPaths(serverRoots(cfg)).toServer(p);
}

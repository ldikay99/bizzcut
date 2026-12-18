import { cleanEnv } from '../config.js';
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { HttpError } from '../types.js';
import { sha1, statOrNull } from '../util/fsx.js';
import { probeSize } from './export.js';

/** Frames in a hover strip (`@sheet/<version>`): the dashboard cards scrub through them. */
export const SHEET_FRAMES = 10;
/** Longer side of each strip frame, px. */
export const SHEET_SIZE = 360;

/** At most `n` ffmpeg runs at a time for the dashboard (a page of cards asks for many images at once). */
export function limiter(n: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (running >= n) await new Promise<void>((r) => waiting.push(r));
    running++;
    try {
      return await fn();
    } finally {
      running--;
      waiting.shift()?.();
    }
  };
}

function ffmpeg(args: string[], what: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const ff = spawn('ffmpeg', args, { env: cleanEnv(), windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    ff.stderr.setEncoding('utf8');
    ff.stderr.on('data', (d: string) => (err += d));
    ff.on('error', reject);
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${what} failed: ${err.trim().slice(-300)}`))));
  });
}

/** Size of one strip frame: the video's aspect, longer side `long`, even numbers. */
export function sheetFrameSize(w: number, h: number, long = SHEET_SIZE): { w: number; h: number } {
  const even = (x: number) => Math.max(2, Math.round(x / 2) * 2);
  if (!(w > 0 && h > 0)) return { w: even((long * 9) / 16), h: long };
  return h >= w ? { w: even((long * w) / h), h: long } : { w: long, h: even((long * h) / w) };
}

/** Longer than this, a strip is made from keyframes only (decoding every frame of a long video is too slow). */
export const SHEET_FULL_DECODE_MAX = 120;

/** ffmpeg arguments of a strip: one decode, `n` frames evenly spread (`fps`), side by side (`tile`). */
export function sheetArgs(video: string, out: string, probe: { w: number; h: number; duration: number }, n = SHEET_FRAMES): string[] {
  const { w, h } = sheetFrameSize(probe.w, probe.h);
  const d = probe.duration > 0 ? probe.duration : 1;
  const fit = `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1`;
  // start half a step in, so the frames sit in the middle of their parts (not on a black first frame)
  const start = d / n / 2;
  return [
    '-v', 'error', '-y',
    ...(d > SHEET_FULL_DECODE_MAX ? ['-skip_frame', 'nokey'] : []),
    '-ss', start.toFixed(3), '-an', '-sn', '-dn', '-i', video,
    '-vf', `fps=${n}/${(d - start).toFixed(3)},${fit},tile=${n}x1`,
    '-frames:v', '1', '-q:v', '5', out,
  ];
}

/**
 * A horizontal strip of `n` frames of `video` (one JPEG, frames side by side, evenly spread over the video). One
 * ffmpeg run; long videos only decode their keyframes. Written atomically.
 */
export async function makeSheet(video: string, out: string, n = SHEET_FRAMES): Promise<void> {
  const p = await probeSize(video);
  await fs.mkdir(path.dirname(out), { recursive: true });
  const tmp = out.replace(/\.jpg$/i, '.tmp.jpg');
  await ffmpeg(sheetArgs(video, tmp, p, n), 'frame strip');
  if (!(await statOrNull(tmp))) throw new Error('frame strip failed: no frame');
  await fs.rename(tmp, out).catch(async (e) => {
    await fs.rm(tmp, { force: true });
    throw e;
  });
}

/** One JPEG frame of `video` at `at` seconds (default: a third of the way in), `width` px wide (360). Written atomically. */
export async function makeThumb(video: string, out: string, at?: number, width = 360): Promise<void> {
  let t = at;
  if (t === undefined) {
    const p = await probeSize(video).catch(() => ({ duration: 0 }));
    t = p.duration > 0 ? p.duration / 3 : 0;
  }
  await fs.mkdir(path.dirname(out), { recursive: true });
  const tmp = out.replace(/\.jpg$/i, '.tmp.jpg');
  await new Promise<void>((resolve, reject) => {
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-ss', t!.toFixed(3), '-i', video, '-frames:v', '1', '-vf', `scale=${Math.round(width / 2) * 2}:-2`, '-q:v', '4', tmp], {
      env: cleanEnv(),
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    ff.stderr.setEncoding('utf8');
    ff.stderr.on('data', (d: string) => (err += d));
    ff.on('error', reject);
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`thumbnail failed: ${err.trim().slice(-300)}`))));
  });
  if (!(await statOrNull(tmp))) throw new Error('thumbnail failed: no frame');
  await fs.rename(tmp, out).catch(async (e) => {
    await fs.rm(tmp, { force: true });
    throw e;
  });
}

/**
 * Thumbnail of the cut for versions that have no render yet. Kept in the server's state dir (not in the project),
 * so listing projects never writes into users' folders; regenerated when the cut changes.
 */
export class CutThumbs {
  private inflight = new Map<string, Promise<string>>();
  private limit = limiter(2);

  constructor(private dir: string) {}

  async get(projectId: string, cut: string): Promise<string> {
    const st = await statOrNull(cut);
    if (!st) throw new HttpError(404, 'no cut yet');
    const out = path.join(this.dir, `${projectId}-${Math.round(st.mtimeMs).toString(36)}.jpg`);
    return this.once(out, () => makeThumb(cut, out));
  }

  /**
   * Hover strip of `video` (a version's final, else the cut), cached by file and modification time. A newer strip
   * replaces the older ones of the same project and version.
   */
  async sheet(projectId: string, vid: string, video: string): Promise<string> {
    const st = await statOrNull(video);
    if (!st) throw new HttpError(404, 'no video yet');
    const prefix = `${projectId}-${vid}-sheet-`;
    const key = sha1(`${path.resolve(video)}|${Math.round(st.mtimeMs)}|${st.size}|${SHEET_FRAMES}x${SHEET_SIZE}`).slice(0, 10);
    const out = path.join(this.dir, `${prefix}${key}.jpg`);
    return this.once(out, async () => {
      await makeSheet(video, out);
      const old = (await fs.readdir(this.dir).catch(() => [] as string[])).filter((f) => f.startsWith(prefix) && f !== path.basename(out));
      await Promise.all(old.map((f) => fs.rm(path.join(this.dir, f), { force: true })));
    });
  }

  /** The cached file, made once however many requests ask for it at the same time. */
  private async once(out: string, make: () => Promise<void>): Promise<string> {
    if (await statOrNull(out)) return out;
    let run = this.inflight.get(out);
    if (!run) {
      run = this.limit(make)
        .then(() => out)
        .finally(() => this.inflight.delete(out));
      this.inflight.set(out, run);
    }
    return run;
  }
}

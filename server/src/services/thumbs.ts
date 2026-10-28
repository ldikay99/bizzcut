import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { HttpError } from '../types.js';
import { statOrNull } from '../util/fsx.js';
import { probeSize } from './export.js';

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
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    ff.stderr.on('data', (d: Buffer) => (err += d.toString()));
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

  constructor(private dir: string) {}

  async get(projectId: string, cut: string): Promise<string> {
    const st = await statOrNull(cut);
    if (!st) throw new HttpError(404, 'no cut yet');
    const out = path.join(this.dir, `${projectId}-${Math.round(st.mtimeMs).toString(36)}.jpg`);
    if (await statOrNull(out)) return out;
    let run = this.inflight.get(out);
    if (!run) {
      run = makeThumb(cut, out)
        .then(() => out)
        .finally(() => this.inflight.delete(out));
      this.inflight.set(out, run);
    }
    return run;
  }
}

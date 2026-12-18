import { cleanEnv } from '../config.js';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { HttpError, type ProjectRef } from '../types.js';
import { readJson, statOrNull, writeFileAtomic } from '../util/fsx.js';
import { FILES } from './projects.js';

/** Peaks per second of audio. */
export const WAVEFORM_RATE = 100;
const SAMPLE_RATE = 8000;

export interface Waveform {
  rate: number;
  peaks: number[];
}

/**
 * Decode mono low-rate PCM from a file with ffmpeg and keep the max |sample| per bin (0..1).
 * A file without audio gives no peaks.
 */
export function computePeaks(file: string, rate = WAVEFORM_RATE): Promise<number[]> {
  const perBin = Math.max(1, Math.round(SAMPLE_RATE / rate));
  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 's16le', 'pipe:1'], {
      env: cleanEnv(),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const peaks: number[] = [];
    let max = 0;
    let n = 0;
    let carry: Buffer | null = null;
    let err = '';
    ff.stdout.on('data', (chunk: Buffer) => {
      const buf = carry ? Buffer.concat([carry, chunk]) : chunk;
      const even = buf.length - (buf.length % 2);
      for (let i = 0; i < even; i += 2) {
        const v = Math.abs(buf.readInt16LE(i));
        if (v > max) max = v;
        if (++n === perBin) {
          peaks.push(Math.round((max / 32768) * 1000) / 1000);
          max = 0;
          n = 0;
        }
      }
      carry = even < buf.length ? buf.subarray(even) : null;
    });
    ff.stderr.setEncoding('utf8');
    ff.stderr.on('data', (d: string) => {
      if (err.length < 4000) err += d;
    });
    ff.on('error', (e) => reject(new Error(`ffmpeg could not start: ${e.message}`)));
    ff.on('close', (code) => {
      if (n > 0) peaks.push(Math.round((max / 32768) * 1000) / 1000);
      if (code === 0) return resolve(peaks);
      if (/does not contain any stream|matches no streams/i.test(err)) return resolve([]);
      reject(new Error(`ffmpeg failed (${code}): ${err.trim().split('\n').slice(-2).join(' | ')}`));
    });
  });
}

/** Waveform of each project's cut, computed once and cached as waveform.json (recomputed when cut.mp4 changes). */
export class Waveforms {
  private inflight = new Map<string, Promise<Waveform>>();

  async get(ref: ProjectRef): Promise<Waveform> {
    // until the first cut exists, the source's own sound (a new project keeps the whole video: same times)
    let cut = path.join(ref.dir, FILES.cut);
    let st = await statOrNull(cut);
    if (!st?.isFile() && ref.source) {
      cut = ref.source;
      st = await statOrNull(cut);
    }
    if (!st?.isFile()) throw new HttpError(409, 'this project has no cut yet');
    const key = `${cut === ref.source ? 'source:' : ''}${st.size}:${Math.round(st.mtimeMs)}`;
    const file = path.join(ref.dir, 'waveform.json');
    const cached = await readJson<Waveform & { key?: string }>(file).catch(() => undefined);
    if (cached?.key === key && Array.isArray(cached.peaks)) return { rate: cached.rate, peaks: cached.peaks };
    const k = `${ref.id}:${key}`;
    let run = this.inflight.get(k);
    if (!run) {
      run = (async () => {
        const peaks = await computePeaks(cut);
        await writeFileAtomic(file, JSON.stringify({ key, rate: WAVEFORM_RATE, peaks })).catch(() => undefined);
        return { rate: WAVEFORM_RATE, peaks };
      })().finally(() => this.inflight.delete(k));
      this.inflight.set(k, run);
    }
    return run;
  }
}

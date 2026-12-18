// Depth for the AI (studio/depth.py): how near every part of the edited video is, sampled on demand and cached next
// to the cut, and the depth of a still image (2.5D photo moves). Project-scoped like objects.ts; the answers carry no
// server paths.
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { HttpError } from '../types.js';
import { checkTime, cutOf } from './objects.js';
import type { Studio } from './studio.js';

/** Longest stretch the live preview asks depth maps for at once (s). */
export const DEPTH_VIEW_RANGE = 30;

async function run(studio: Studio, args: string[]) {
  const r = await studio.engine.run('depth', args);
  if (!r.ok) {
    const msg = r.error ?? 'engine error';
    throw new HttpError(/^(give|no such|cannot read|not an image)/.test(msg) ? 400 : 500, `depth: ${msg}`);
  }
  const { frame: _f, file: _file, ...rest } = r.result as Record<string, unknown>;
  return rest;
}

/** Depth at t: a still (near = bright) and the layers, the person's and each object's depth. */
export async function depthAt(studio: Studio, id: string, t: number) {
  const { ref, cut, duration } = await cutOf(studio, id);
  checkTime(t, duration);
  const rel = `renders/frames/depth_${t.toFixed(2)}.jpg`;
  const file = path.join(ref.dir, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const res = await run(studio, ['at', cut, '--t', String(t), '--out', file]);
  const data = (await fs.readFile(file)).toString('base64');
  return { info: { ...res, url: `/media/${ref.id}/${rel}` }, image: { data, mimeType: 'image/jpeg' } };
}

/** The depth maps of a stretch for the live preview (gzip; made on demand, kept until the cut changes). */
export async function depthAtlasFile(studio: Studio, id: string, from: number, to: number): Promise<string> {
  const { cut, duration } = await cutOf(studio, id);
  const a = Math.max(0, Math.floor(from));
  const b = Math.min(duration ?? to, Math.ceil(to));
  if (!(b >= a)) throw new HttpError(400, `bad range ${from}-${to}: from <= to, seconds of the edit`);
  if (b - a > DEPTH_VIEW_RANGE) throw new HttpError(400, `at most ${DEPTH_VIEW_RANGE} s at once`);
  const dir = path.join(path.dirname(cut), 'cut.studio', 'depth');
  await fs.mkdir(dir, { recursive: true });
  const out = path.join(dir, `atlas_${a}_${b}.gz`);
  const cutSt = await fs.stat(cut);
  const idx = await fs.stat(path.join(dir, 'index.json')).catch(() => null);
  const have = await fs.stat(out).catch(() => null);
  if (!have || have.mtimeMs < cutSt.mtimeMs || (idx && have.mtimeMs < idx.mtimeMs)) {
    const tmp = `${out}.${process.pid}.part`;
    await run(studio, ['atlas', cut, '--from', String(a), '--to', String(b), '--out', tmp]);
    await fs.rename(tmp, out);
  }
  return out;
}

/** The depth of a still image of the project (photo-depth), as a gzip map; cached by the file's content stamp. */
export async function stillDepthFile(studio: Studio, id: string, abs: string): Promise<string> {
  const { cut } = await cutOf(studio, id);
  const st = await fs.stat(abs).catch(() => null);
  if (!st?.isFile()) throw new HttpError(404, 'no such image');
  const dir = path.join(path.dirname(cut), 'cut.studio', 'depth', 'stills');
  await fs.mkdir(dir, { recursive: true });
  const key = createHash('sha1').update(`${abs}|${st.size}|${Math.floor(st.mtimeMs)}`).digest('hex').slice(0, 16);
  const out = path.join(dir, `${key}.gz`);
  if (!(await fs.stat(out).catch(() => null))) {
    const tmp = `${out}.${process.pid}.part`;
    await run(studio, ['still', abs, '--out', tmp, '--cache', dir]);
    await fs.rename(tmp, out);
  }
  return out;
}

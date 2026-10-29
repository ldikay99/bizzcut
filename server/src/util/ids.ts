import path from 'node:path';
import crypto from 'node:crypto';
import { pathMap } from './pathmap.js';

/** Normalised absolute path used for hashing (Windows paths are case-insensitive). */
export function normPath(p: string): string {
  const abs = path.resolve(p);
  return process.platform === 'win32' ? abs.toLowerCase() : abs;
}

/**
 * Stable, url-safe id for a project folder: a readable slug of the stem plus a short hash of the absolute path.
 * Deterministic, so ids survive server restarts without a database. The path is taken in its stored form
 * (REEL_PATH_MAP), so a folder served from a container keeps the id it has on the Windows server.
 */
export function projectId(projectDir: string): string {
  const base = path.basename(projectDir).replace(/\.studio$/i, '');
  const slug = base
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'project';
  const hash = crypto.createHash('sha1').update(pathMap().idKey(projectDir)).digest('hex').slice(0, 8);
  return `${slug}-${hash}`;
}

export function isProjectId(id: string): boolean {
  return /^[a-z0-9-]{1,60}$/.test(id);
}

export function newJobId(): string {
  return 'j_' + crypto.randomBytes(6).toString('hex');
}

/** Random clip id `c_xxxx`, unique within `taken`. */
export function newClipId(taken: Set<string>): string {
  for (let len = 4; ; len++) {
    for (let i = 0; i < 20; i++) {
      const id = 'c_' + crypto.randomBytes(4).toString('hex').slice(0, len);
      if (!taken.has(id)) return id;
    }
  }
}

/**
 * Deterministic id for a clip that has none yet (read-only views of a plan nobody saved through the server):
 * the same file read twice gives the same ids, so clients can address clips before the first save.
 */
export function derivedClipId(fx: string, start: number, end: number, occurrence: number): string {
  const h = crypto.createHash('sha1').update(`${fx}|${start}|${end}|${occurrence}`).digest('hex').slice(0, 6);
  return `c_${h}`;
}

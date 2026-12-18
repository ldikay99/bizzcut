import path from 'node:path';
import crypto from 'node:crypto';
import { pathMap } from './pathmap.js';

/** Normalised absolute path used for hashing (Windows paths are case-insensitive). */
export function normPath(p: string): string {
  const abs = path.resolve(p);
  return process.platform === 'win32' ? abs.toLowerCase() : abs;
}

/**
 * The readable part of a project id. Latin names keep the original rule (accents dropped, a-z0-9 only: "Ñandú Día 1"
 * -> "nandu-dia-1"); letters and digits of every other script are kept as they are (NFKC, lower-case: "Привет мир" ->
 * "привет-мир", "नमस्ते", "こんにちは"); emoji, symbols and punctuation become separators. Nothing left -> "project".
 */
export function idSlug(name: string): string {
  const s = name
    .normalize('NFKD')
    // accents of Latin letters go (as in the old ids); marks of other scripts stay (Cyrillic й, Devanagari vowel signs)
    .replace(/(?<=\p{Script=Latin}|[^\p{L}]|^)[̀-ͯ]+/gu, '')
    .normalize('NFC')
    .toLowerCase()
    // separators: anything but letters / digits / marks, and Latin letters outside a-z (as before: "ß", "ø")
    .replace(/(?:[^\p{L}\p{N}\p{M}]|(?=\p{Script=Latin})[^a-z])+/gu, '-')
    // emoji presentation selectors and keycaps, and marks with no letter before them
    .replace(/[︀-️⃣\u{e0100}-\u{e01ef}]/gu, '')
    .replace(/(?<![\p{L}\p{M}])\p{M}+/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  return Array.from(s).slice(0, 40).join('') || 'project';
}

/**
 * Stable id for a project folder: a readable slug of the stem plus a short hash of the absolute path. Deterministic,
 * so ids survive server restarts without a database. The path is taken in its stored form (REEL_PATH_MAP), so a folder
 * served from a container keeps the id it has on the Windows server. Ids of non-Latin names hold Unicode letters
 * ("привет-мир-1a2b3c4d"): URLs carry them percent-encoded (encodeURIComponent), file names as they are.
 */
export function projectId(projectDir: string): string {
  const base = path.basename(projectDir).replace(/\.studio$/i, '');
  return `${idSlug(base)}-${pathHash(projectDir)}`;
}

function pathHash(projectDir: string): string {
  return crypto.createHash('sha1').update(pathMap().idKey(projectDir)).digest('hex').slice(0, 8);
}

/** The id a folder had before ids kept non-Latin letters (still resolved, so old links keep working). */
export function legacyProjectId(projectDir: string): string {
  const base = path.basename(projectDir).replace(/\.studio$/i, '');
  const slug = base
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'project';
  return `${slug}-${pathHash(projectDir)}`;
}

const ID_RE = /^(?:[a-z0-9-]|(?![\x00-\x7f])[\p{L}\p{N}\p{M}])+$/u;

/** a-z, 0-9, "-" and letters / digits / marks of other scripts; 1 to 60 characters (code points). */
export function isProjectId(id: string): boolean {
  if (typeof id !== 'string' || !id) return false;
  const n = Array.from(id).length;
  return n <= 60 && ID_RE.test(id);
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

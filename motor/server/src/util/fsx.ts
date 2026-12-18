import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathMap } from './pathmap.js';

const RETRY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY']);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Rename with retries: on Windows a reader (antivirus, the indexer, a video player) can hold the target briefly. */
async function renameRetry(from: string, to: string): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      await fs.rename(from, to);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? '';
      if (!RETRY_CODES.has(code) || i >= 12) throw err;
      await sleep(15 * (i + 1));
    }
  }
}

/** Write a file atomically: temp file in the same folder, fsync, rename over the target. */
export async function writeFileAtomic(file: string, data: string | Buffer): Promise<void> {
  const dir = path.dirname(file);
  await fs.mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(file)}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  const fh = await fs.open(tmp, 'w');
  try {
    await fh.writeFile(data);
    await fh.sync();
  } finally {
    await fh.close();
  }
  try {
    await renameRetry(tmp, file);
  } catch (err) {
    await fs.rm(tmp, { force: true });
    throw err;
  }
}

/** Same JSON layout the engine writes (indent 1, UTF-8, non-ASCII kept); paths in their stored form (REEL_PATH_MAP). */
export function toJsonText(value: unknown): string {
  return JSON.stringify(pathMap().toStore(value), null, 1) + '\n';
}

export async function writeJsonAtomic(file: string, value: unknown): Promise<string> {
  const text = toJsonText(value);
  await writeFileAtomic(file, text);
  return text;
}

export async function readJson<T = unknown>(file: string): Promise<T | undefined> {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw err;
  }
  return parseJsonText<T>(text);
}

/** JSON text from disk: BOM dropped, paths in this machine's form (REEL_PATH_MAP). */
export function parseJsonText<T = unknown>(text: string): T {
  return pathMap().toLocal(JSON.parse(stripBom(text)) as T);
}

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export async function statOrNull(p: string) {
  try {
    return await fs.stat(p);
  } catch {
    return null;
  }
}

export function sha1(text: string | Buffer): string {
  return crypto.createHash('sha1').update(text).digest('hex');
}

/** Is `child` inside `parent` (or equal to it)? Case-insensitive on Windows. */
export function isInside(parent: string, child: string): boolean {
  const norm = (p: string) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
  const rel = path.relative(norm(parent), norm(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** Forward-slash absolute path (the form the engine and plan files use). */
export function slashPath(p: string): string {
  return path.resolve(p).replace(/\\/g, '/');
}

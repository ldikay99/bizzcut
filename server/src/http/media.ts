import { createReadStream, promises as fs, type ReadStream, type Stats } from 'node:fs';
import path from 'node:path';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ProjectRef } from '../types.js';
import { HttpError } from '../types.js';
import { isInside } from '../util/fsx.js';
import { exportsDir, finalPath } from '../services/projects.js';

export const MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.mts': 'video/mp2t',
  '.m2ts': 'video/mp2t',
  '.ts': 'video/mp2t',
  '.3gp': 'video/3gpp',
  '.3g2': 'video/3gpp2',
  '.flv': 'video/x-flv',
  '.wmv': 'video/x-ms-wmv',
  '.asf': 'video/x-ms-asf',
  '.mpg': 'video/mpeg',
  '.mpeg': 'video/mpeg',
  '.ogv': 'video/ogg',
  '.mxf': 'application/mxf',
  '.wma': 'audio/x-ms-wma',
  '.aif': 'audio/aiff',
  '.aiff': 'audio/aiff',
  '.oga': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.flac': 'audio/flac',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.srt': 'application/x-subrip; charset=utf-8',
  '.vtt': 'text/vtt; charset=utf-8',
  '.cube': 'text/plain; charset=utf-8',
};

/** Files being streamed right now (video elements keep long range requests open). */
const open = new Set<ReadStream>();

function track(s: ReadStream): ReadStream {
  open.add(s);
  s.once('close', () => open.delete(s));
  return s;
}

/** Stop streaming every file inside `dir` (Windows cannot move a folder while one of its files is open). */
export function closeStreamsUnder(dir: string): number {
  let n = 0;
  for (const s of open) {
    if (isInside(dir, String(s.path))) {
      s.destroy();
      open.delete(s);
      n++;
    }
  }
  return n;
}

export function mimeFor(file: string): string {
  return MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
}

export type RangeResult = { start: number; end: number } | 'unsatisfiable' | null;

/**
 * Parse a `Range: bytes=...` header for a file of `size` bytes (RFC 9110). Returns null when the header should be
 * ignored (absent, not bytes, malformed, multiple ranges -> whole file), 'unsatisfiable' for a 416.
 */
export function parseRange(header: string | undefined, size: number): RangeResult {
  if (!header) return null;
  const m = /^\s*bytes\s*=\s*(.+)$/i.exec(header);
  if (!m) return null;
  const specs = m[1]!.split(',').map((s) => s.trim()).filter(Boolean);
  if (specs.length !== 1) return null;
  const r = /^(\d*)\s*-\s*(\d*)$/.exec(specs[0]!);
  if (!r || (r[1] === '' && r[2] === '')) return null;
  if (r[1] === '') {
    // suffix range: the last N bytes
    const n = Number(r[2]);
    if (n === 0) return 'unsatisfiable';
    if (size === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - n), end: size - 1 };
  }
  const start = Number(r[1]);
  let end = r[2] === '' ? size - 1 : Number(r[2]);
  if (r[2] !== '' && end < start) return null;
  if (start >= size) return 'unsatisfiable';
  end = Math.min(end, size - 1);
  return { start, end };
}

/** Map a media URL path to a file: project folder files, `@final`, `@source`, `@exports/<file>`. */
export function resolveMediaPath(ref: ProjectRef, rel: string): string {
  if (!rel || rel.includes('\0') || rel.includes(':')) throw new HttpError(400, 'bad media path');
  const clean = rel.replace(/\\/g, '/').replace(/^\/+/, '');
  if (clean === '@final') return finalPath(ref);
  if (clean === '@source') {
    if (!ref.source) throw new HttpError(404, 'source video not found');
    return ref.source;
  }
  if (clean.startsWith('@exports/')) {
    const name = clean.slice('@exports/'.length);
    if (!name || name.includes('/') || name === '..' || name === '.') throw new HttpError(400, 'bad export name');
    return path.join(exportsDir(ref), name);
  }
  if (clean.split('/').some((seg) => seg === '..')) throw new HttpError(403, 'path outside the project');
  const file = path.resolve(ref.dir, clean);
  if (!isInside(ref.dir, file) || file === path.resolve(ref.dir)) throw new HttpError(403, 'path outside the project');
  return file;
}

/**
 * `Content-Disposition: attachment` with the file's own name (ASCII fallback + RFC 8187 UTF-8 name): the editor's
 * download links add `?download=1`, so finals and exports save under their real name, also through a proxy.
 */
export function attachmentHeader(file: string): string {
  const name = path.basename(file);
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())}`;
}

/** a response that never changes under its URL (its name or `?v=` changes with the content) */
export const IMMUTABLE = 'private, max-age=31536000, immutable';
/** a file written this recently may still be being written: it is not declared immutable yet */
const SETTLE_MS = 2000;

/** the `?v=` media URLs carry (rounded mtime in ms, see services/projects.ts) */
export function fileVersion(st: Pick<Stats, 'mtimeMs'>): string {
  return String(Math.round(st.mtimeMs));
}

/**
 * Cache-Control for a URL with a content version: immutable when `?v=` names the file as it is now (and the file is
 * settled), so re-opening a project or reloading the page reads it from the browser's cache without even asking;
 * revalidated (`no-cache` + ETag -> 304) otherwise (an old link, or a file that changed since).
 */
export function versionedCache(req: FastifyRequest, fallback = 'no-cache'): (st: Stats) => string {
  const v = (req.query as Record<string, unknown> | undefined)?.v;
  return (st) => (typeof v === 'string' && v === fileVersion(st) && Date.now() - st.mtimeMs > SETTLE_MS ? IMMUTABLE : fallback);
}

/**
 * Send a file with ETag / Last-Modified / Range support (video scrubbing); `?download=1` makes it a download.
 * `cacheControl` may depend on the file's stats (versionedCache); `type` overrides the type its extension gives.
 */
export async function sendFile(
  req: FastifyRequest,
  reply: FastifyReply,
  file: string,
  cacheControl: string | ((st: Stats) => string) = 'no-cache',
  opts: { type?: string; /** the editor's own app files (index.html): the only documents allowed to run as pages */ app?: boolean } = {},
): Promise<FastifyReply> {
  let st: Stats;
  try {
    st = await fs.stat(file);
  } catch {
    throw new HttpError(404, 'file not found');
  }
  if (!st.isFile()) throw new HttpError(404, 'file not found');
  const size = st.size;
  // a strong validator: browsers only resume / combine cached byte ranges of a video (If-Range) with a strong ETag
  const etag = `"${size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  const lastModified = st.mtime.toUTCString();
  reply.header('Accept-Ranges', 'bytes');
  reply.header('ETag', etag);
  reply.header('Last-Modified', lastModified);
  reply.header('Cache-Control', typeof cacheControl === 'function' ? cacheControl(st) : cacheControl);
  reply.header('Content-Type', opts.type ?? mimeFor(file));
  reply.header('X-Content-Type-Options', 'nosniff');
  // a document of a project (a built scene, an svg) never runs as a page of the editor's origin
  if (!opts.app && /\.(html?|xhtml|svg|xml)$/i.test(file)) reply.header('Content-Security-Policy', 'sandbox');
  const dl =(req.query as Record<string, unknown> | undefined)?.download;
  if (dl === '1' || dl === 'true') reply.header('Content-Disposition', attachmentHeader(file));

  const inm = req.headers['if-none-match'];
  // If-None-Match compares weakly (an ETag from before, W/"...", still matches)
  if (inm && inm.split(',').map((s) => s.trim().replace(/^W\//, '')).some((e) => e === etag || e === '*')) return reply.code(304).send();

  let range = parseRange(req.headers.range, size);
  const ifRange = req.headers['if-range'];
  if (range && ifRange && ifRange !== etag && ifRange !== lastModified) range = null;

  if (range === 'unsatisfiable') {
    reply.header('Content-Range', `bytes */${size}`);
    return reply.code(416).send();
  }
  const head = req.method === 'HEAD';
  if (range) {
    const len = range.end - range.start + 1;
    reply.code(206);
    reply.header('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
    reply.header('Content-Length', String(len));
    if (head) return reply.send();
    return reply.send(track(createReadStream(file, { start: range.start, end: range.end })));
  }
  reply.header('Content-Length', String(size));
  if (head) return reply.send();
  return reply.send(size === 0 ? '' : track(createReadStream(file)));
}

// Compressed answers for what the editor downloads when a project opens: its scripts and styles, the engine fonts
// (TTF, about 55 % smaller), the catalog and the other JSON documents (70 - 85 % smaller). On a slow link (a remote
// server through an SSH tunnel: a few hundred KB/s at times) every byte of these is time before the editor can work.
// Media (video, audio, images, WOFF2, the gzip matte atlases) is already compressed and is never touched; a request
// with a Range header always gets the identity bytes it asked for.
import { promises as fs } from 'node:fs';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import type { FastifyInstance } from 'fastify';

export type Encoding = 'br' | 'gzip';

const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);

/** smaller bodies are not worth it (headers, a round of the codec) */
export const MIN_BYTES = 1024;
/** static files above this are sent as they are (no memory spent on a big one) */
const MAX_FILE = 8 * 1024 * 1024;

const COMPRESSIBLE = /^(text\/|application\/(json|javascript|manifest\+json|xml|wasm|x-subrip)|image\/svg\+xml|font\/(ttf|otf|sfnt))/i;

/** a media type worth compressing */
export function compressible(type: string): boolean {
  return COMPRESSIBLE.test(type.trim());
}

/** the encoding to answer with for an Accept-Encoding header: brotli, else gzip, else none (q=0 refuses one) */
export function pickEncoding(header: string | string[] | undefined): Encoding | null {
  const h = Array.isArray(header) ? header.join(',') : header;
  if (!h) return null;
  const q = new Map<string, number>();
  for (const part of h.split(',')) {
    const [name, ...params] = part.trim().toLowerCase().split(';');
    if (!name) continue;
    const qp = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    const v = qp ? Number(qp.slice(2)) : 1;
    q.set(name, Number.isFinite(v) ? v : 0);
  }
  const ok = (e: string) => (q.get(e) ?? q.get('*') ?? 0) > 0;
  if (ok('br')) return 'br';
  if (ok('gzip')) return 'gzip';
  return null;
}

function encode(buf: Buffer | string, enc: Encoding, level: 'static' | 'dynamic'): Promise<Buffer> {
  // static files are compressed once and kept: the better ratio is worth ~50 ms; a JSON answer is compressed each time
  if (enc === 'br') {
    const quality = level === 'static' ? 9 : 4;
    return brotli(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: Buffer.byteLength(buf) } });
  }
  return gzip(buf, { level: level === 'static' ? 9 : 6 });
}

/** compressed static files kept in memory (scripts, styles, fonts: a few MB), least recently used out first */
const CACHE_MAX = 48 * 1024 * 1024;
const cache = new Map<string, Buffer>();
const building = new Map<string, Promise<Buffer>>();
let cacheBytes = 0;

/**
 * The compressed bytes of a static file, or null when it is not worth it (too big, or the encoded form is not
 * smaller). `version` is its ETag: a changed file never answers with an old body.
 */
export async function compressedFile(file: string, version: string, size: number, enc: Encoding): Promise<Buffer | null> {
  if (size < MIN_BYTES || size > MAX_FILE) return null;
  const key = `${enc}\0${version}\0${file}`;
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit.length < size ? hit : null;
  }
  let p = building.get(key);
  if (!p) {
    p = fs.readFile(file).then((raw) => encode(raw, enc, 'static'));
    building.set(key, p);
    void p.then(
      (out) => {
        building.delete(key);
        cache.set(key, out);
        cacheBytes += out.length;
        for (const [k, v] of cache) {
          if (cacheBytes <= CACHE_MAX) break;
          cache.delete(k);
          cacheBytes -= v.length;
        }
      },
      () => building.delete(key),
    );
  }
  const out = await p;
  return out.length < size ? out : null;
}

/** the ETag of an encoded form (a different representation of the same file needs its own strong validator) */
export function encodedEtag(etag: string, enc: Encoding): string {
  return etag.endsWith('"') ? `${etag.slice(0, -1)}-${enc}"` : etag;
}

/**
 * JSON answers of the API (catalog, project, meta, waveform ...) compressed for clients that accept it. Runs after
 * the ETag hook (registered after it): the tag names the document, whatever its encoding (a weak validator).
 */
export function registerJsonCompression(app: FastifyInstance): void {
  app.addHook('onSend', async (req, reply, payload) => {
    if (typeof payload !== 'string' || Buffer.byteLength(payload) < MIN_BYTES) return payload;
    if (!req.url.startsWith('/api/') || reply.getHeader('content-encoding')) return payload;
    const type = String(reply.getHeader('content-type') ?? '');
    if (!type.includes('application/json')) return payload;
    reply.header('Vary', 'Accept-Encoding');
    const enc = pickEncoding(req.headers['accept-encoding']);
    if (!enc) return payload;
    const out = await encode(payload, enc, 'dynamic');
    reply.header('Content-Encoding', enc);
    reply.header('Content-Length', String(out.length));
    return out;
  });
}

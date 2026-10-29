// ETags for the JSON the API answers GETs with (catalog, project, versions, waveform, assets ...): the editor asks for
// the same documents every time a project opens; an unchanged one now costs a 304 instead of its whole body.
import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';

/** a weak validator of a JSON body (same bytes = same tag) */
export function jsonEtag(body: string): string {
  return `W/"${createHash('sha1').update(body).digest('base64url').slice(0, 27)}"`;
}

/** does an If-None-Match header name this tag (weak comparison, lists, `*`) */
export function etagMatches(header: string | undefined, tag: string): boolean {
  if (!header) return false;
  const bare = tag.replace(/^W\//, '');
  return header.split(',').some((s) => {
    const t = s.trim();
    return t === '*' || t.replace(/^W\//, '') === bare;
  });
}

/** smaller bodies are not worth a header */
const MIN_BYTES = 512;

export function registerJsonEtags(app: FastifyInstance): void {
  app.addHook('onSend', async (req, reply, payload) => {
    if (req.method !== 'GET' || reply.statusCode !== 200 || typeof payload !== 'string' || payload.length < MIN_BYTES) return payload;
    if (!req.url.startsWith('/api/') || reply.getHeader('etag')) return payload;
    if (!String(reply.getHeader('content-type') ?? '').includes('application/json')) return payload;
    const tag = jsonEtag(payload);
    reply.header('ETag', tag);
    // stored, but asked again every time (the document may change any moment): a 304 when it did not
    if (!reply.getHeader('cache-control')) reply.header('Cache-Control', 'no-cache');
    if (etagMatches(req.headers['if-none-match'], tag)) {
      reply.code(304);
      reply.removeHeader('content-length');
      return '';
    }
    return payload;
  });
}

// Fonts over REST (docs/CONTRACT.md "Fonts"): the free catalogue, the font files the engine draws with (the same file
// for the live preview, so live = export), private user fonts of a project, and the project's caption files (SRT /
// WebVTT) built from its edited words. The REST API acts as the owner; a project id that does not resolve is a 404.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { fontMax } from '../config.js';
import { captionFile, saveCaptionFile, type CaptionFormat } from '../services/captionFiles.js';
import { listDownloads } from '../services/downloads.js';
import { decodeFontBase64, parseFontRef, type ResolvedFont, type UserFont } from '../services/fonts.js';
import type { Studio } from '../services/studio.js';
import { HttpError } from '../types.js';
import { attachmentHeader, sendFile } from './media.js';
import { previewFontFile } from './preview.js';
import type { Def, Handler } from './routes.js';
import { idParams, obj } from './schemas.js';

const P = (req: FastifyRequest) => req.params as Record<string, string>;
const Q = (req: FastifyRequest) => (req.query ?? {}) as Record<string, string>;

/** a header value in ASCII: names in other scripts are percent-encoded (UTF-8) */
const headerText = (v: string) => (/^[\x20-\x7e]*$/.test(v) ? v : encodeURIComponent(v));

function fontHeaders(reply: FastifyReply, f: ResolvedFont): void {
  reply.header('X-Reel-Font-Ref', headerText(f.canonical));
  reply.header('X-Reel-Font-Weight', String(f.weight));
  reply.header('X-Reel-Font-Italic', f.italic ? '1' : '0');
  reply.header('X-Reel-Font-Build', f.build);
  if (f.substitute) reply.header('X-Reel-Font-Substitute', f.substitute);
}

const userFontSchema = obj({
  name: { type: 'string' },
  ref: { type: 'string', description: 'the value for a font param: user:<name>' },
  family: { type: 'string' },
  style: { type: 'string' },
  weight: { type: 'number' },
  italic: { type: 'boolean' },
  build: { type: 'string' },
  scripts: { type: 'array', items: { type: 'string' } },
  bytes: { type: 'number' },
  file: { type: 'string' },
  added: { type: 'string' },
});

const FONT_TYPES = /^(font\/|application\/(x-)?font|application\/octet-stream|application\/vnd\.ms-opentype|binary\/octet-stream)/i;

/** what to install: raw bytes, {data_base64}, or {asset} (a file of the project's assets, e.g. a resumable upload) */
async function addFont(studio: Studio, id: string, body: unknown, name: string | undefined): Promise<UserFont> {
  const ref = await studio.projects.resolve(id);
  if (Buffer.isBuffer(body)) return studio.fonts.add(ref, { name, bytes: body });
  const b = (body && typeof body === 'object' ? body : {}) as { asset?: unknown; data_base64?: unknown; name?: unknown };
  const nm = name ?? (typeof b.name === 'string' ? b.name : undefined);
  if (typeof b.asset === 'string') return studio.fonts.add(ref, { name: nm, sourcePath: studio.fonts.assetPath(ref, b.asset) });
  if (typeof b.data_base64 === 'string') return studio.fonts.add(ref, { name: nm, bytes: decodeFontBase64(b.data_base64) });
  throw new HttpError(400, 'send the font file as the raw body (Content-Type font/ttf, font/otf, font/woff, font/woff2 or application/octet-stream), or JSON {asset} / {data_base64}');
}

export function registerFontRoutes(app: FastifyInstance, def: (d: Def, h: Handler) => unknown, studio: Studio): void {
  def(
    {
      method: 'GET',
      url: '/api/fonts',
      summary: 'Search the free font catalogue (about 1,960 families): name, category, script / language, weight',
      description:
        'Every family can be used in any font param: put its ref_example ("Roboto:700") there; it is downloaded on first use and cached. ' +
        'script takes subsets (cyrillic, arabic, japanese, devanagari...) or languages (russian, hindi, chinese, ja, ar...). Characters a font lacks fall back to a font of their script automatically.',
      tags: ['fonts'],
      operationId: 'searchFonts',
      query: obj({
        q: { type: 'string', description: 'family name or part of it' },
        category: { type: 'string', description: 'sans | serif | display | handwriting | mono' },
        script: { type: 'string', description: 'a script or language (comma-separated: all of them)' },
        weight: { type: 'string', description: '100-900: only families with that weight' },
        italic: { type: 'string', description: '1 = only families with italics' },
        limit: { type: 'string', description: 'default 30, max 200' },
        offset: { type: 'string' },
      }),
      responses: { 200: obj({ total: { type: 'number' }, offset: { type: 'number' }, families: { type: 'array', items: { type: 'object' } } }) },
    },
    (req) => studio.fonts.search(Q(req)),
  );

  def(
    {
      method: 'GET',
      url: '/api/fonts/file',
      summary: 'The TTF the engine draws a font with (a catalogue ref or a bundled kind)',
      description:
        'Headers: X-Reel-Font-Ref (canonical ref), X-Reel-Font-Weight, X-Reel-Font-Italic (0|1), X-Reel-Font-Build (sans|serif|mono|cond). ' +
        'A family that cannot be had (offline) answers the bundled kind drawn instead, with X-Reel-Font-Substitute: <kind> and Cache-Control: no-store; ' +
        'otherwise the file is immutable. User fonts: GET /api/projects/{id}/fonts/file.',
      tags: ['fonts'],
      operationId: 'getFontFile',
      query: obj({ ref: { type: 'string', description: 'e.g. "Roboto:700", "Noto Sans Arabic:400", "anton"' } }, ['ref']),
    },
    async (req, reply) => {
      const ref = String(Q(req).ref ?? '').trim();
      const p = parseFontRef(ref);
      if (!ref || !p) throw new HttpError(400, 'ref: a catalogue family ("Roboto:700") or a bundled kind (search fonts with GET /api/fonts?q=)');
      if (p.kind === 'user') throw new HttpError(400, 'a user font belongs to a project: GET /api/projects/{id}/fonts/file?ref=user:<name>');
      const f = await studio.fonts.resolve(ref);
      fontHeaders(reply, f);
      if (f.substitute) return sendFile(req, reply, await previewFontFile(studio, f.substitute), 'no-store', { type: 'font/ttf' });
      if (p.kind === 'kind') return sendFile(req, reply, await previewFontFile(studio, p.name), 'public, max-age=86400', { type: 'font/ttf' });
      if (!studio.fonts.isServable(f.path)) throw new HttpError(404, 'font not found');
      return sendFile(req, reply, f.path, 'public, max-age=31536000, immutable', { type: 'font/ttf' });
    },
  );

  def(
    {
      method: 'GET',
      url: '/api/projects/:id/fonts',
      summary: "The project's own fonts (uploaded by the user; only this project lists and uses them)",
      tags: ['fonts'],
      operationId: 'listProjectFonts',
      params: idParams,
      responses: { 200: obj({ fonts: { type: 'array', items: userFontSchema } }) },
    },
    async (req) => ({ fonts: await studio.fonts.list(await studio.projects.resolve(P(req).id!)) }),
  );

  def(
    {
      method: 'DELETE',
      url: '/api/projects/:id/fonts/:name',
      summary: 'Remove a user font of the project (clips naming it draw with the default font)',
      tags: ['fonts'],
      operationId: 'removeProjectFont',
      params: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' } }, required: ['id', 'name'] },
    },
    async (req) => studio.fonts.remove(await studio.projects.resolve(P(req).id!), P(req).name!),
  );

  def(
    {
      method: 'GET',
      url: '/api/projects/:id/fonts/file',
      summary: 'The file of a user font of the project, with the X-Reel-Font-* headers',
      tags: ['fonts'],
      operationId: 'getProjectFontFile',
      params: idParams,
      query: obj({ ref: { type: 'string', description: 'user:<name>' } }, ['ref']),
    },
    async (req, reply) => {
      const ref = await studio.projects.resolve(P(req).id!);
      const { file, font } = await studio.fonts.userFile(ref, String(Q(req).ref ?? ''));
      fontHeaders(reply, font);
      return sendFile(req, reply, file, 'private, max-age=86400', { type: file.toLowerCase().endsWith('.otf') ? 'font/otf' : 'font/ttf' });
    },
  );

  // raw font bytes (or JSON {asset} / {data_base64}): its own context, so the font types parse as bytes
  void app.register(async (raw) => {
    raw.addContentTypeParser(FONT_TYPES, { parseAs: 'buffer', bodyLimit: fontMax() + 64 * 1024 }, (_req, body, done) => done(null, body));
    raw.route({
      method: 'POST',
      url: '/api/projects/:id/fonts',
      schema: {
        summary: 'Add a font to the project: the raw file (TTF, OTF, WOFF, WOFF2; up to 20 MB), or JSON {asset} / {data_base64}',
        description:
          'Body: the font bytes with Content-Type font/ttf | font/otf | font/woff | font/woff2 | application/octet-stream; or JSON {asset: "<file in the project assets>"} ' +
          '(a font uploaded with POST /api/uploads purpose asset) or {data_base64}. ?name= names it (default: its family; "-2" when taken). ' +
          'The font is checked and stored as TTF / OTF in <project>/fonts/; use it as "user:<name>" in any font param of this project.',
        tags: ['fonts'],
        operationId: 'addProjectFont',
        params: idParams,
        querystring: obj({ name: { type: 'string', description: 'font name (letters, digits, _ - .)' } }),
      } as Record<string, unknown>,
      config: { openapi: { responses: { 200: userFontSchema } } },
      handler: async (req) => addFont(studio, P(req).id!, req.body, Q(req).name || undefined),
    });
  });

  // ---------- caption files ----------
  for (const format of ['srt', 'vtt'] as CaptionFormat[]) {
    def(
      {
        method: 'GET',
        url: `/api/projects/:id/captions.${format}`,
        summary: `Captions of the edit as ${format === 'srt' ? 'SRT' : 'WebVTT'} (UTF-8), chunked like the captions effect`,
        description: 'From the edited words (words_out.json, edit time). max = words per chunk (default: the captions clip\'s, else 3). ?download=1 saves under the project name.',
        tags: ['captions'],
        operationId: format === 'srt' ? 'getCaptionsSrt' : 'getCaptionsVtt',
        params: idParams,
        query: obj({ max: { type: 'string', description: 'words per chunk, 1-8' }, download: { type: 'string' } }),
      },
      async (req, reply) => {
        const q = Q(req);
        const r = await captionFile(studio, P(req).id!, format, { max: q.max ? Number(q.max) : undefined });
        reply.header('Content-Type', format === 'srt' ? 'application/x-subrip; charset=utf-8' : 'text/vtt; charset=utf-8');
        reply.header('Cache-Control', 'no-cache');
        if (q.download === '1' || q.download === 'true') reply.header('Content-Disposition', attachmentHeader(`${r.ref.stem.replace(/\.proxy$/i, '')}.${format}`));
        return reply.send(r.text);
      },
    );
  }
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/captions',
      summary: 'Save the caption file next to the exports (<name>_<VERSION>_captions.srt|vtt) and return its signed download link',
      tags: ['captions'],
      operationId: 'saveCaptions',
      params: idParams,
      body: obj({ format: { type: 'string', enum: ['srt', 'vtt'] }, max: { type: 'integer', minimum: 1, maximum: 8 } }, ['format']),
    },
    async (req) => {
      const b = (req.body ?? {}) as { format: CaptionFormat; max?: number };
      const r = await saveCaptionFile(studio, P(req).id!, b.format, { max: b.max });
      const d = (await listDownloads(studio, r.ref.id)).downloads.find((x) => x.name === r.file.split(/[\\/]/).pop());
      return { format: r.format, max: r.max, cues: r.cues, name: d?.name ?? null, url: d?.url ?? null, path: d?.path ?? null, expires: d?.expires ?? null };
    },
  );
}

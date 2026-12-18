// Big files through MCP: the editor's resumable upload (services/uploads.ts, POST/PATCH /api/uploads) opened to a
// connected model. start_upload reserves the upload and hands back a signed link (services/signed.ts) the client's own
// HTTP code PATCHes the chunks to - no bearer token needed, so it also works with a token that only opens /mcp - and
// upload_chunk takes the same chunks as base64 for clients that can only call tools. Same checks as the editor's
// upload (extension, size limit, a free name in the project's assets, sha256 when given), plus the session's scope:
// an asset upload only for a project in scope, a new project only for a session that may create projects.
import { Readable } from 'node:stream';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Studio } from '../services/studio.js';
import { assertInScope, type Actor } from '../services/scope.js';
import { absoluteUrl, LINK_TTL, signPath } from '../services/signed.js';
import { CHUNK_SIZE, type UploadStatus } from '../services/uploads.js';
import { HttpError } from '../types.js';

export const UPLOAD_TOOL_NAMES = ['start_upload', 'upload_chunk', 'upload_status', 'cancel_upload'];

/** Largest chunk upload_chunk takes (decoded); bigger chunks go to the signed link. */
export const MAX_TOOL_CHUNK = 16 * 1024 * 1024;

type Safe = <A>(fn: (args: A, extra: never) => Promise<CallToolResult>) => (args: A, extra: unknown) => Promise<CallToolResult>;
const json = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }] });

const uploadId = z.string().regex(/^u_[0-9a-f]{24}$/, 'an upload id looks like u_ + 24 hex characters (start_upload returns it)').describe('upload id from start_upload');

/** What to do next with a finished upload. */
function next(s: UploadStatus): string | undefined {
  if (!s.complete || !s.result) return undefined;
  if (s.purpose === 'project') return `project ${s.result.project} created: open_project / get_project with that id (the video is read in background jobs)`;
  return `the file is in the project: place_media {asset: "${s.result.path}"} puts a video / photo / sound on a video row; or use the path in media params (images, source, file)`;
}

export function registerUploadTools(server: McpServer, studio: Studio, h: { safe: Safe; actor: Actor }) {
  const { safe, actor } = h;

  /** an upload this session may touch: its project in scope (assets), or a new project of its owner */
  const mine = async (id: string) => {
    const o = await studio.uploads.ownerOf(id);
    if (o.purpose === 'asset' && o.project) assertInScope(actor, o.project);
    else if (actor.projects !== '*' || o.owner !== actor.owner) throw new HttpError(404, 'upload not found');
  };

  const view = (s: UploadStatus) => ({
    upload_id: s.id,
    name: s.name,
    size: s.size,
    offset: s.offset,
    complete: s.complete,
    ...(s.dest ? { dest: s.dest } : {}),
    ...(s.result ? { result: { path: s.result.path, project: s.result.project, url: s.result.url, ...(s.result.job ? { job: s.result.job.id } : {}) } } : {}),
    ...(next(s) ? { next: next(s) } : {}),
  });

  server.registerTool(
    'start_upload',
    {
      title: 'Start a big (resumable) upload',
      description:
        "Upload a file of any size (up to the server's limit, 20 GB by default) into a project's assets (purpose asset, the default: B-roll, photos, music, LUTs, fonts) or as a new project video (purpose project). " +
        'Returns upload_id and a signed url valid for 24 h: send the bytes in order with your own HTTP client - PATCH <url> with the header "Content-Range: bytes <first>-<last>/<size>" and the raw bytes as the body ' +
        '(chunks of 8 MB suggested, 64 MB max; first = the current offset). HEAD <url> answers the offset in Upload-Offset to resume after an interruption. The url needs no other auth. ' +
        'Clients that can only call tools send the same chunks with upload_chunk (base64, 16 MB each). The last chunk finishes it: the asset path (for place_media / media params) or the new project id. ' +
        'Small files: add_asset / import_asset (base64 up to 40 MB, a public url up to 500 MB). sha256 (optional) is checked at the end.',
      inputSchema: {
        id: z.string().optional().describe('project id (asset uploads)'),
        name: z.string().min(1).max(200).describe('file name with extension, e.g. "broll.mp4" (the extension decides the kind)'),
        size: z.number().int().min(1).describe('file size in bytes'),
        type: z.string().optional().describe('MIME type, e.g. video/mp4 (optional)'),
        purpose: z.enum(['asset', 'project']).optional().describe('asset (default): into the project\'s assets; project: a new project from this video / audio'),
        sha256: z.string().regex(/^[0-9a-fA-F]{64}$/).optional().describe('hex sha256 of the whole file, verified when complete'),
      },
    },
    safe(async (a: { id?: string; name: string; size: number; type?: string; purpose?: 'asset' | 'project'; sha256?: string }) => {
      const purpose = a.purpose ?? 'asset';
      if (purpose === 'asset' && !a.id) throw new HttpError(400, 'an asset upload needs id (the project it goes into); for a new project video use purpose: "project"');
      if (purpose === 'project' && actor.projects !== '*') throw new HttpError(403, 'this session is bound to some projects and cannot create new ones: upload into one of them with purpose "asset"');
      const s = await studio.uploads.create({ name: a.name, size: a.size, type: a.type, purpose, project: a.id, sha256: a.sha256 }, { owner: actor.owner });
      const link = signPath(studio.cfg, `/api/uploads/${s.id}`, 'upload', LINK_TTL.upload);
      return json({
        ...view(s),
        chunk: CHUNK_SIZE,
        max_tool_chunk: MAX_TOOL_CHUNK,
        url: absoluteUrl(studio.cfg, link.path),
        path: link.path,
        expires: link.expires,
        how:
          `PATCH url, header "Content-Range: bytes <first>-<last>/${a.size}", body = those raw bytes, in order (first = offset). 409 tells the offset the server expects. ` +
          'HEAD url -> Upload-Offset. DELETE url aborts. Or upload_chunk {upload_id, offset, data: base64}.',
        example: `curl -X PATCH -H "Content-Range: bytes 0-${Math.min(a.size, CHUNK_SIZE) - 1}/${a.size}" --data-binary @part0 "<url>"`,
      });
    }),
  );

  server.registerTool(
    'upload_chunk',
    {
      title: 'Send one chunk of an upload',
      description:
        'Append the next chunk of an upload started with start_upload, as base64 (at most 16 MB decoded per call). offset must be the bytes received so far (start_upload / the last upload_chunk / upload_status say it); ' +
        'a wrong offset is refused with the one expected, nothing is written. The chunk that completes the file returns the result (asset path or new project). Resumable: after an error call upload_status and go on from its offset.',
      inputSchema: {
        upload_id: uploadId,
        offset: z.number().int().min(0).describe('byte position of this chunk = bytes already received'),
        data: z.string().min(1).describe('the chunk, base64'),
      },
    },
    safe(async ({ upload_id, offset, data }: { upload_id: string; offset: number; data: string }) => {
      await mine(upload_id);
      if (data.length > Math.ceil((MAX_TOOL_CHUNK * 4) / 3) + 8) throw new HttpError(413, `chunk too large: at most ${MAX_TOOL_CHUNK / 1024 ** 2} MB per upload_chunk (send bigger chunks to the signed url of start_upload)`);
      const b64 = data.replace(/\s+/g, '');
      if (!/^[A-Za-z0-9+/=_-]+$/.test(b64)) throw new HttpError(400, 'data must be base64');
      const bytes = Buffer.from(b64, 'base64');
      if (!bytes.length) throw new HttpError(400, 'the chunk is empty');
      const cur = await studio.uploads.status(upload_id);
      if (cur.complete) return json(view(cur));
      if (offset !== cur.offset) throw new HttpError(409, `expected a chunk at offset ${cur.offset} (got ${offset}): send the bytes from ${cur.offset} on`, undefined, { offset: cur.offset });
      if (offset + bytes.length > cur.size) throw new HttpError(400, `the chunk goes past the end of the file: ${offset} + ${bytes.length} > ${cur.size} bytes declared in start_upload`);
      const s = await studio.uploads.append(upload_id, `bytes ${offset}-${offset + bytes.length - 1}/${cur.size}`, Readable.from([bytes]));
      return json(view(s));
    }),
  );

  server.registerTool(
    'upload_status',
    {
      title: 'Upload progress',
      description: 'Bytes received so far (offset) of an upload, whether it is complete and, once it is, the stored file (asset path or new project). Use it to resume: send the next chunk from offset.',
      inputSchema: { upload_id: uploadId },
    },
    safe(async ({ upload_id }: { upload_id: string }) => {
      await mine(upload_id);
      return json(view(await studio.uploads.status(upload_id)));
    }),
  );

  server.registerTool(
    'cancel_upload',
    {
      title: 'Abort an upload',
      description: 'Stop an unfinished upload and delete what was received (nothing else is touched). Unfinished uploads are also deleted on their own after 24 h without progress.',
      inputSchema: { upload_id: uploadId },
    },
    safe(async ({ upload_id }: { upload_id: string }) => {
      await mine(upload_id);
      return json({ aborted: await studio.uploads.abort(upload_id) });
    }),
  );
}

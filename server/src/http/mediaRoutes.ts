// REST doors of the media clip operations (services/mediaEdits.ts), the same ones the MCP tools use: import a file
// into a project, place it on a video row, line it up with the main video by sound, switch the main picture.
import type { FastifyRequest } from 'fastify';
import type { Studio } from '../services/studio.js';
import { importAsset, LAYOUTS, placeMedia, setMediaRange, switchSource, syncMedia, type PlaceInput } from '../services/mediaEdits.js';
import { idParams, obj } from './schemas.js';
import type { Def, Handler } from './routes.js';

const P = (req: FastifyRequest) => req.params as Record<string, string>;
const B = <T>(req: FastifyRequest) => (req.body ?? {}) as T;

export function registerMediaRoutes(def: (d: Def, h: Handler) => unknown, studio: Studio): void {
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/assets/import',
      summary: "Import a file into the project's assets (path in the server's media folders, a public url, or base64 data) and wait until it is probed",
      tags: ['media'],
      operationId: 'importAsset',
      params: idParams,
      body: obj({ name: { type: 'string' }, data: { type: 'string' }, url: { type: 'string' }, path: { type: 'string' } }),
    },
    (req) => importAsset(studio, P(req).id!, B(req)),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/media',
      summary: 'Place a file of the project on a video row as a media clip (layout, box, look, sound, sync)',
      tags: ['media'],
      operationId: 'placeMedia',
      params: idParams,
      body: obj(
        {
          asset: { type: 'string' }, start: { type: 'number' }, end: { type: 'number' }, layout: { type: 'string', enum: [...LAYOUTS] },
          row: { type: 'string', pattern: '^video-[1-9][0-9]*$' }, sync: { type: 'boolean' }, offset: { type: 'number' }, label: { type: 'string' },
          in: { type: 'number', description: 'file seconds shown at the clip start' },
          out: { type: 'number', description: 'file seconds where it stops (sets the end when end is not given)' },
          params: { type: 'object' },
        },
        ['asset'],
      ),
    },
    (req) => placeMedia(studio, P(req).id!, B<PlaceInput>(req)),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/media/range',
      summary: 'Set a media clip by its two ranges: start / end on the timeline (edit s), in / out of its file (file s); the speed is kept',
      tags: ['media'],
      operationId: 'setMediaRange',
      params: idParams,
      body: obj({ clipId: { type: 'string' }, start: { type: 'number' }, end: { type: 'number' }, in: { type: 'number' }, out: { type: 'number' }, dry_run: { type: 'boolean' } }, ['clipId']),
    },
    (req) => setMediaRange(studio, P(req).id!, B(req)),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/media/sync',
      summary: 'Line a media clip (or a file of the project) up with the main video by sound: file time = source time + offset',
      tags: ['media'],
      operationId: 'syncMedia',
      params: idParams,
      body: obj({ clipId: { type: 'string' }, asset: { type: 'string' }, apply: { type: 'boolean' }, min_confidence: { type: 'number' } }),
    },
    (req) => syncMedia(studio, P(req).id!, B(req)),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/media/switch',
      summary: 'Show another recording full frame for a section (synced), or go back to the main video (to: "main")',
      tags: ['media'],
      operationId: 'switchSource',
      params: idParams,
      body: obj({ start: { type: 'number' }, end: { type: 'number' }, to: { type: 'string' }, offset: { type: 'number' }, row: { type: 'string' } }, ['start', 'end', 'to']),
    },
    (req) => switchSource(studio, P(req).id!, B(req)),
  );
}

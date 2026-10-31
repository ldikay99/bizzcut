// REST for objects and depth (services/objects.ts, services/depth.ts): the same operations as the MCP tools
// (track_object, list_objects, see_objects, remove_object, depth_at) plus what the editor's live preview and AI view
// read: an object's masks, the outlines of a range, the depth maps of a stretch and the depth of a still image.
// Every route resolves the project for the caller (tenant scope) and answers without server paths.
import path from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { HttpError } from '../types.js';
import { localPath } from '../util/pathmap.js';
import { depthAt, depthAtlasFile, stillDepthFile } from '../services/depth.js';
import { listObjects, objectAtlasFile, objectFrames, protectObject, removeObject, seeObjects, trackObject } from '../services/objects.js';
import type { Studio } from '../services/studio.js';
import { sendFile } from './media.js';
import { allowedBy, planPaths } from './preview.js';

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, required });
const idParams = obj({ id: { type: 'string' } }, ['id']);
const objParams = obj({ id: { type: 'string' }, object: { type: 'string' } }, ['id', 'object']);
const num = { type: 'number' };

export function registerObjectRoutes(app: FastifyInstance, studio: Studio): void {
  const P = (req: FastifyRequest) => req.params as Record<string, string>;
  const Q = (req: FastifyRequest) => (req.query ?? {}) as Record<string, string>;
  const B = (req: FastifyRequest) => (req.body ?? {}) as Record<string, unknown>;
  const n = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : Number(v));

  app.route({
    method: 'POST',
    url: '/api/projects/:id/objects',
    schema: {
      summary: 'Cut out and follow an object from a point or a box at t (pixels of a 1080-wide frame) through its shot; slow on first use, cached',
      tags: ['objects'],
      operationId: 'trackObject',
      params: idParams,
      body: obj({
        t: num, point: { type: 'array', items: num, minItems: 2, maxItems: 2 }, box: { type: 'array', items: num, minItems: 4, maxItems: 4 },
        label: { type: 'string', maxLength: 40 }, object: { type: 'string' }, from: num, to: num, rate: num,
      }, ['t']),
    },
    handler: async (req) => {
      const b = B(req);
      const { info } = await trackObject(studio, P(req).id!, {
        t: Number(b.t), point: b.point as [number, number] | undefined, box: b.box as [number, number, number, number] | undefined,
        label: b.label as string | undefined, object: b.object as string | undefined, from: n(b.from), to: n(b.to), rate: n(b.rate),
      });
      return info;
    },
  });

  app.route({
    method: 'GET',
    url: '/api/projects/:id/objects',
    schema: { summary: 'The tracked objects (with t: the ones on screen then, with their boxes)', tags: ['objects'], operationId: 'listObjects', params: idParams, querystring: obj({ t: { type: 'string' } }) },
    handler: async (req) => listObjects(studio, P(req).id!, n(Q(req).t)),
  });

  app.route({
    method: 'GET',
    url: '/api/projects/:id/objects/see',
    schema: { summary: 'A still at t with the tracked objects outlined (JPEG url)', tags: ['objects'], operationId: 'seeObjects', params: idParams, querystring: obj({ t: { type: 'string' }, object: { type: 'string' } }, ['t']) },
    handler: async (req) => (await seeObjects(studio, P(req).id!, { t: Number(Q(req).t), object: Q(req).object || undefined })).info,
  });

  app.route({
    method: 'GET',
    url: '/api/projects/:id/objects/frames',
    schema: { summary: "Outlines of the tracked objects per key frame of a range (the player's AI view; at most 60 s per call)", tags: ['objects'], operationId: 'objectFrames', params: idParams, querystring: obj({ from: { type: 'string' }, to: { type: 'string' } }, ['from', 'to']) },
    handler: async (req) => objectFrames(studio, P(req).id!, Number(Q(req).from), Number(Q(req).to)),
  });

  app.route({
    method: 'PATCH',
    url: '/api/projects/:id/objects/:object',
    schema: { summary: 'Whether find_space keeps graphics off the object', tags: ['objects'], operationId: 'protectObject', params: objParams, body: obj({ protect: { type: 'boolean' } }, ['protect']) },
    handler: async (req) => protectObject(studio, P(req).id!, P(req).object!, Boolean(B(req).protect)),
  });

  app.route({
    method: 'DELETE',
    url: '/api/projects/:id/objects/:object',
    schema: { summary: 'Forget a tracked object', tags: ['objects'], operationId: 'removeObject', params: objParams },
    handler: async (req) => removeObject(studio, P(req).id!, P(req).object!),
  });

  // the live preview's masks (gzip of raw bytes, see studio/objects.py atlas)
  app.get('/api/projects/:id/objects/:object/atlas', { config: { openapi: { hidden: true } } }, async (req, reply) => {
    const file = await objectAtlasFile(studio, P(req).id!, P(req).object!);
    return sendFile(req, reply, file, 'no-cache', { type: 'application/gzip' });
  });

  app.route({
    method: 'GET',
    url: '/api/projects/:id/depth',
    schema: { summary: 'Depth at t: layers, the depth of the person and of each tracked object, and a still (near = bright; JPEG url)', tags: ['objects'], operationId: 'depthAt', params: idParams, querystring: obj({ t: { type: 'string' } }, ['t']) },
    handler: async (req) => (await depthAt(studio, P(req).id!, Number(Q(req).t))).info,
  });

  app.get('/api/projects/:id/depth/atlas', { config: { openapi: { hidden: true } } }, async (req, reply) => {
    const file = await depthAtlasFile(studio, P(req).id!, Number(Q(req).from), Number(Q(req).to));
    return sendFile(req, reply, file, 'no-cache', { type: 'application/gzip' });
  });

  app.get('/api/projects/:id/depth/still', { config: { openapi: { hidden: true } } }, async (req, reply) => {
    const ref = await studio.projects.resolve(P(req).id!);
    const raw = Q(req).path;
    if (!raw || typeof raw !== 'string' || raw.includes('\0')) throw new HttpError(400, 'path required');
    const abs = path.resolve(localPath(studio.paths.toServer(raw)));
    let ok = allowedBy(studio, ref, [], abs);
    if (!ok) ok = allowedBy(studio, ref, planPaths(await studio.projects.readPlan(ref).catch(() => null)), abs);
    if (!ok) throw new HttpError(403, 'not a file of this project');
    const file = await stillDepthFile(studio, ref.id, abs);
    return sendFile(req, reply, file, 'no-cache', { type: 'application/gzip' });
  });
}

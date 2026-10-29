// REST doors of the reference tools (services/references.ts), the same ones MCP uses (analyze_reference,
// reference_frames). The REST API acts as the owner; images are project files under /media/<id>/references/.
import type { FastifyRequest } from 'fastify';
import type { Studio } from '../services/studio.js';
import { OWNER_ACTOR } from '../services/scope.js';
import { HttpError } from '../types.js';
import { idParams, obj } from './schemas.js';
import type { Def, Handler } from './routes.js';

const P = (req: FastifyRequest) => req.params as Record<string, string>;
const B = <T>(req: FastifyRequest) => (req.body ?? {}) as T;
const refParams = { type: 'object', properties: { id: { type: 'string' }, ref: { type: 'string' } }, required: ['id', 'ref'] };

export function registerReferenceRoutes(def: (d: Def, h: Handler) => unknown, studio: Studio): void {
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/references',
      summary: 'Analyse a reference video or image (analyze_reference): exactly one of asset, url (public direct link; social platforms refused), data (base64) or ref',
      description:
        'Shots and transitions, pacing, keyframes and a contact sheet, palettes, motion, faces, text areas, audio profile, transcript (transcribe: true), heuristic structure. ' +
        'Cached per file. Not cached yet: 202 with the job, unless wait: true.',
      tags: ['references'],
      operationId: 'analyzeReference',
      params: idParams,
      body: obj({ asset: { type: 'string' }, url: { type: 'string' }, data: { type: 'string' }, name: { type: 'string' }, ref: { type: 'string' }, transcribe: { type: 'boolean' }, wait: { type: 'boolean' } }),
    },
    async (req, reply) => {
      const b = B<{ asset?: string; url?: string; data?: string; name?: string; ref?: string; transcribe?: boolean; wait?: boolean }>(req);
      const id = P(req).id!;
      const { wait, ...input } = b;
      const s = await studio.references.start(OWNER_ACTOR, { id, ...input });
      let job = s.job;
      if (job && wait) job = await studio.jobs.wait(job.id);
      if (job && job.state !== 'done') {
        if (job.state === 'error' || job.state === 'cancelled') throw new HttpError(500, `the analysis of ${s.ref} failed: ${job.error ?? job.state}`);
        return reply.code(202).send({ ref: s.ref, state: job.state, job });
      }
      return { ...(await studio.references.view(id, s.ref)).view, cached: !s.job };
    },
  );
  def(
    { method: 'GET', url: '/api/projects/:id/references/:ref', summary: 'A reference analysed before (the same answer as analyze_reference with ref)', tags: ['references'], operationId: 'getReference', params: refParams },
    async (req) => (await studio.references.view(P(req).id!, P(req).ref!)).view,
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/references/:ref/frames',
      summary: 'Exact frames of a video reference (reference_frames): up to 8 times, or a shot (start, middle, end); JPEG urls',
      tags: ['references'],
      operationId: 'referenceFrames',
      params: refParams,
      body: obj({ times: { type: 'array', items: { type: 'number' } }, shot: { type: 'integer' }, width: { type: 'integer' } }),
    },
    async (req) => {
      const b = B<{ times?: number[]; shot?: number; width?: number }>(req);
      return (await studio.references.frames(OWNER_ACTOR, P(req).id!, P(req).ref!, b)).map(({ t, url }) => ({ t, url }));
    },
  );
}

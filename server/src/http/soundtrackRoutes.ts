// REST for the player's live soundtrack (services/soundtrack.ts):
//   POST /api/projects/:id/soundtrack            {plan?}  state of the stem for that plan (the editor sends its current,
//                                                         maybe unsaved, plan; without one: the saved plan); builds it
//                                                         in the background, a {type:"soundtrack"} event says when ready
//   GET  /api/projects/:id/soundtrack                     the same for the saved plan
//   GET  /api/projects/:id/soundtrack/:key/:file          manifest.json / c_NNN.flac of a stem (content-keyed: immutable)
//   POST /api/soundtrack/bank {sounds?}  GET /api/soundtrack/bank/:file   canonical sound samples (instant layer)
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Studio } from '../services/studio.js';
import { buildMediaScope } from '../services/scope.js';
import type { Plan } from '../types.js';
import { HttpError } from '../types.js';
import { sendFile } from './media.js';
import { idParams, obj } from './schemas.js';

const status = obj({
  project: { type: 'string' },
  key: { type: 'string', description: 'content key of the stem (sound-relevant plan parts + cut + files + engine code)' },
  state: { type: 'string', enum: ['ready', 'building', 'queued', 'error', 'no-cut'] },
  url: { type: 'string', description: 'manifest.json of the stem when ready' },
  error: { type: 'string' },
});

/** The sound files an inline plan points at must be the project's, the library's, or already in its saved plan. */
async function checkPlan(studio: Studio, id: string, plan: unknown): Promise<Plan> {
  if (!plan || typeof plan !== 'object' || !Array.isArray((plan as Plan).effects)) throw new HttpError(400, 'plan must be an object with an effects list');
  const ref = await studio.projects.resolve(id);
  const saved = await studio.projects.readPlan(ref).catch(() => null);
  const scope = buildMediaScope(studio.cfg, ref, null, saved);
  const p = plan as Plan;
  const problems = [
    ...scope.object({ music: p.music ?? null, sfx_dir: p.sfx_dir ?? null }, ''),
    ...p.effects.flatMap((c, i) => ((c as { fx?: string }).fx === 'media' ? scope.value((c as unknown as { src?: unknown }).src, `effects[${i}].src`) : [])),
  ];
  if (problems.length) throw new HttpError(400, `the soundtrack can only use the project's files: ${problems.map((x) => x.msg).join('; ')}`, problems);
  return p;
}

export function registerSoundtrackRoutes(app: FastifyInstance, studio: Studio): void {
  const P = (req: FastifyRequest) => req.params as { id: string; key?: string; file?: string };
  // the version of the request (?version= / X-Reel-Version, else the default one): its saved plan, its own queue slot
  const start = async (id: string, plan?: Plan) => {
    const ref = await studio.projects.resolve(id);
    const version = (await studio.projects.target(ref)).id;
    return studio.soundtracks.request(ref, plan ?? (await studio.projects.readPlan(ref, version)), version);
  };
  app.route({
    method: 'POST',
    url: '/api/projects/:id/soundtrack',
    schema: {
      summary: 'Live soundtrack (music + sound design, no voice) for a plan: state now, built in the background',
      description:
        'The stem is made by the same chain as the export (arrangement, ducking, sound effects, glue, loudness, limiter): ' +
        'with the voice of the cut it is the exported audio. Content-keyed, so visual edits and undo reuse it.',
      tags: ['audio'],
      operationId: 'requestSoundtrack',
      params: idParams,
      body: obj({ plan: { type: 'object', description: 'plan to hear (default: the saved plan)' } }),
    },
    config: { openapi: { responses: { 200: status } } },
    handler: async (req: FastifyRequest) => {
      const body = (req.body ?? {}) as { plan?: unknown };
      const id = P(req).id;
      return start(id, body.plan !== undefined ? await checkPlan(studio, id, body.plan) : undefined);
    },
  });
  app.route({
    method: 'GET',
    url: '/api/projects/:id/soundtrack',
    schema: { summary: 'Live soundtrack of the saved plan (state; starts the build)', tags: ['audio'], operationId: 'getSoundtrack', params: idParams },
    config: { openapi: { responses: { 200: status } } },
    handler: (req: FastifyRequest) => start(P(req).id),
  });
  app.route({
    method: 'GET',
    url: '/api/projects/:id/soundtrack/:key/:file',
    schema: {
      summary: 'A file of a soundtrack stem: manifest.json or a 4-channel FLAC chunk (bed L/R, effects L/R)',
      tags: ['audio'],
      operationId: 'soundtrackFile',
      params: obj({ id: { type: 'string' }, key: { type: 'string' }, file: { type: 'string' } }, ['id', 'key', 'file']),
    },
    handler: async (req, reply) => {
      const ref = await studio.projects.resolve(P(req).id);
      const f = await studio.soundtracks.file(ref, P(req).key!, P(req).file!);
      return sendFile(req, reply, f, 'private, max-age=31536000, immutable');
    },
  });
  app.route({
    method: 'POST',
    url: '/api/soundtrack/bank',
    schema: {
      summary: 'Sound-effect sample bank for the player: every sound in its canonical form (+ the given variants)',
      tags: ['audio'],
      operationId: 'soundBank',
      body: obj({ sounds: { type: 'array', items: { type: 'array' }, description: '[[name, {param: number}], ...]' } }),
    },
    handler: async (req: FastifyRequest) => ({ index: await studio.soundtracks.bank(((req.body ?? {}) as { sounds?: [string, Record<string, number>][] }).sounds ?? []), base: '/api/soundtrack/bank/' }),
  });
  app.route({
    method: 'GET',
    url: '/api/soundtrack/bank/:file',
    schema: { summary: 'One sample of the sound bank (16-bit stereo WAV)', tags: ['audio'], operationId: 'soundBankFile', params: obj({ file: { type: 'string' } }, ['file']) },
    handler: async (req, reply) => sendFile(req, reply, await studio.soundtracks.bankFile((req.params as { file: string }).file), 'public, max-age=86400'),
  });
}

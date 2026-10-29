// REST doors of scene sounds and private sound packs (services/sceneSounds.ts, services/soundPacks.ts), the same ones
// the MCP tools use. The REST API acts as the owner; a tenant-aware server swaps in the request's actor here.
import type { FastifyRequest } from 'fastify';
import type { Studio } from '../services/studio.js';
import { OWNER_ACTOR } from '../services/scope.js';
import { attachSceneSounds, MAX_SCENE_SOUNDS, type SceneSoundRequest } from '../services/sceneSounds.js';
import { obj } from './schemas.js';
import type { Def, Handler } from './routes.js';

const P = (req: FastifyRequest) => req.params as Record<string, string>;
const B = <T>(req: FastifyRequest) => (req.body ?? {}) as T;

const NAME = { type: 'string', pattern: '^[a-z0-9][a-z0-9_-]{0,39}$' };
const idPack = obj({ id: { type: 'string' }, pack: NAME }, ['id', 'pack']);
const idPackSound = obj({ id: { type: 'string' }, pack: NAME, sound: NAME }, ['id', 'pack', 'sound']);

export function registerSoundRoutes(def: (d: Def, h: Handler) => unknown, studio: Studio): void {
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/scenes/sound',
      summary: "Attach a scene's sound events to the media clip showing it (scene = build_scene's name, or sounds = [{t, event, ...}] in file seconds); off removes them",
      tags: ['scenes', 'sound'],
      operationId: 'sceneSound',
      params: obj({ id: { type: 'string' } }, ['id']),
      body: obj(
        {
          clipId: { type: 'string' },
          scene: { type: 'string' },
          sounds: { type: 'array', maxItems: MAX_SCENE_SOUNDS, items: { type: 'object' } },
          gain_db: { type: 'number', minimum: -60, maximum: 24 },
          off: { type: 'boolean' },
        },
        ['clipId'],
      ),
    },
    (req) => attachSceneSounds(studio, OWNER_ACTOR, { ...B<Omit<SceneSoundRequest, 'id'>>(req), id: P(req).id! }),
  );
  def(
    { method: 'GET', url: '/api/projects/:id/sound-packs', summary: "The project's private sound packs, their sounds and the active one", tags: ['sound'], operationId: 'listSoundPacks', params: obj({ id: { type: 'string' } }, ['id']) },
    (req) => studio.soundPacks.list(OWNER_ACTOR, P(req).id!),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/sound-packs/:pack/sounds',
      summary: "Copy a sound of the project's assets into a private pack (made when missing), optionally for an event",
      tags: ['sound'],
      operationId: 'addPackSound',
      params: idPack,
      body: obj({ asset: { type: 'string' }, name: NAME, event: { type: 'string' } }, ['asset']),
    },
    (req) => studio.soundPacks.add(OWNER_ACTOR, P(req).id!, { ...B<{ asset: string; name?: string; event?: string }>(req), pack: P(req).pack! }),
  );
  def(
    {
      method: 'PATCH',
      url: '/api/projects/:id/sound-packs/:pack/sounds/:sound',
      summary: 'Assign a pack sound to a sound event ("" = a free sound, used as pack:<sound>)',
      tags: ['sound'],
      operationId: 'assignPackSound',
      params: idPackSound,
      body: obj({ event: { type: 'string' } }, ['event']),
    },
    (req) => studio.soundPacks.assign(OWNER_ACTOR, P(req).id!, { pack: P(req).pack!, sound: P(req).sound!, event: B<{ event: string }>(req).event }),
  );
  def(
    { method: 'DELETE', url: '/api/projects/:id/sound-packs/:pack/sounds/:sound', summary: 'Remove one sound of a private pack', tags: ['sound'], operationId: 'removePackSound', params: idPackSound },
    (req) => studio.soundPacks.remove(OWNER_ACTOR, P(req).id!, { pack: P(req).pack!, sound: P(req).sound! }),
  );
  def(
    { method: 'DELETE', url: '/api/projects/:id/sound-packs/:pack', summary: 'Remove a private pack (the plan stops using it)', tags: ['sound'], operationId: 'removeSoundPack', params: idPack },
    (req) => studio.soundPacks.remove(OWNER_ACTOR, P(req).id!, { pack: P(req).pack! }),
  );
  def(
    {
      method: 'PUT',
      url: '/api/projects/:id/sound-pack',
      summary: 'Use one of the project\'s sound packs in the plan (top-level sound_pack), or none with pack: null',
      tags: ['sound'],
      operationId: 'setSoundPack',
      params: obj({ id: { type: 'string' } }, ['id']),
      body: obj({ pack: { type: ['string', 'null'] } }, ['pack']),
    },
    (req) => studio.soundPacks.activate(OWNER_ACTOR, P(req).id!, B<{ pack: string | null }>(req).pack ?? null),
  );
}

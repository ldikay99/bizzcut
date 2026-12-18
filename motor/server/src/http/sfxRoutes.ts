// REST doors of the frame-exact sound design and the user's sound libraries (services/sfxDesign.ts), the same ones
// the MCP tools use (sfx_moments, sfx_place, sfx_verify, sfx_clear, sound_library_import, sound_library_search,
// list_interface_sounds), as the caller of the request.
import type { FastifyRequest } from 'fastify';
import { callerOf } from './auth.js';
import type { Studio } from '../services/studio.js';
import { DENSITIES, MAX_IMPORT, sfxDesign, UI_FAMILIES, type PlaceInput } from '../services/sfxDesign.js';
import { obj } from './schemas.js';
import type { Def, Handler } from './routes.js';

const P = (req: FastifyRequest) => req.params as Record<string, string>;
const B = <T>(req: FastifyRequest) => (req.body ?? {}) as T;
const Q = (req: FastifyRequest) => req.query as Record<string, string | undefined>;
const NAME = { type: 'string', pattern: '^[a-z0-9][a-z0-9_-]{0,39}$' };
const idOnly = obj({ id: { type: 'string' } }, ['id']);
const num = (v: string | undefined) => (v === undefined || v === '' ? undefined : Number(v));

export function registerSfxRoutes(def: (d: Def, h: Handler) => unknown, studio: Studio): void {
  const svc = sfxDesign(studio);
  def(
    { method: 'GET', url: '/api/projects/:id/sfx/moments', summary: 'Moments of the edit that may want a sound, their frames and what already sounds there', tags: ['sound'], operationId: 'sfxMoments', params: idOnly },
    (req) => svc.moments(callerOf(req), P(req).id!),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/sfx/place',
      summary: 'Sound-design the edit: one event per moment on its exact frame, library -> bank -> interface set; saved as plan.audio.sounds (by: sfx) in one revision',
      tags: ['sound'],
      operationId: 'sfxPlace',
      params: idOnly,
      body: obj({
        density: { type: 'string', enum: [...DENSITIES] },
        library: { type: ['string', 'null'] },
        ui_family: { type: 'string', enum: [...UI_FAMILIES] },
        ui_source: { type: 'string', enum: ['bank', 'set'] },
        duck_db: { type: 'number', minimum: 0, maximum: 18 },
        max_per_10s: { type: 'integer', minimum: 1, maximum: 20 },
        skip: { type: 'array', maxItems: 200, items: { type: 'string' } },
        dry_run: { type: 'boolean' },
      }),
    },
    (req) => svc.place(callerOf(req), P(req).id!, B<PlaceInput>(req)),
  );
  def(
    { method: 'GET', url: '/api/projects/:id/sfx/verify', summary: 'The effects bus mixed like the export and measured: sync in frames, true peak, loudness under the voice, pace', tags: ['sound'], operationId: 'sfxVerify', params: idOnly },
    (req) => svc.verify(callerOf(req), P(req).id!),
  );
  def(
    { method: 'DELETE', url: '/api/projects/:id/sfx', summary: 'Remove the sounds the sound design placed (by: sfx), nothing else', tags: ['sound'], operationId: 'sfxClear', params: idOnly },
    (req) => svc.clear(callerOf(req), P(req).id!),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/sound-libraries/:library',
      summary: `Import sounds of the project's assets into a private, indexed sound library (assets names or a match pattern; at most ${MAX_IMPORT} per call)`,
      tags: ['sound'],
      operationId: 'soundLibraryImport',
      params: obj({ id: { type: 'string' }, library: NAME }, ['id', 'library']),
      body: obj({ assets: { type: 'array', maxItems: MAX_IMPORT, items: { type: 'string' } }, match: { type: 'string', maxLength: 120 } }),
    },
    (req) => svc.libraryImport(callerOf(req), P(req).id!, { ...B<{ assets?: string[]; match?: string }>(req), library: P(req).library! }),
  );
  def(
    {
      method: 'GET',
      url: '/api/projects/:id/sound-libraries/:library/search',
      summary: 'Sounds of a library ranked for a description (?query=, role, event, min_dur, max_dur, target_dur, limit)',
      tags: ['sound'],
      operationId: 'soundLibrarySearch',
      params: obj({ id: { type: 'string' }, library: NAME }, ['id', 'library']),
    },
    (req) => {
      const q = Q(req);
      return svc.librarySearch(callerOf(req), P(req).id!, {
        library: P(req).library!, query: q.query, role: q.role, event: q.event,
        min_dur: num(q.min_dur), max_dur: num(q.max_dur), target_dur: num(q.target_dur), limit: num(q.limit),
      });
    },
  );
  def(
    { method: 'GET', url: '/api/ui-sounds', summary: 'The CC0 interface sound set: families and cues by category (names only)', tags: ['sound'], operationId: 'listUiSounds' },
    (req) => svc.uiSounds({ family: Q(req).family, category: Q(req).category }),
  );
}

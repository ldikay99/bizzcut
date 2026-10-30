// REST twins of the coverage tools (docs/COVERAGE.md, mcp/coverage.ts): keyframes, user presets, sound (beds, voice,
// music, piece voice), framing, caption words, duplicates, download links. Same services as the MCP tools; the REST
// API acts as the owner (OWNER_ACTOR). Big uploads stay POST / PATCH /api/uploads (routes.ts).
import { callerOf } from './auth.js';
import type { FastifyRequest } from 'fastify';
import type { Studio } from '../services/studio.js';
import { editKeyframes, listKeyframes, type KeyframeRequest } from '../services/keyframeEdits.js';
import { deleteUserPreset, listUserPresets, saveUserPreset, type SaveRequest } from '../services/userPresets.js';
import { setBeds, setMusic, setPieceAudio, setVoiceAudio } from '../services/audioEdits.js';
import { duplicateClips, editWords, setFraming, type DuplicateRequest, type WordChange } from '../services/extraEdits.js';
import { listDownloads } from '../services/downloads.js';
import { assertJobInScope } from '../services/scope.js';
import { idParams, obj } from './schemas.js';
import type { Def, Handler } from './routes.js';
import { registerBrandRoutes } from './brandRoutes.js';

const P = (req: FastifyRequest) => req.params as Record<string, string>;
const B = <T = Record<string, unknown>>(req: FastifyRequest) => (req.body ?? {}) as T;
const Q = (req: FastifyRequest) => (req.query ?? {}) as Record<string, string>;
const clipParams = { type: 'object', properties: { id: { type: 'string' }, clipId: { type: 'string' } }, required: ['id', 'clipId'] };
const bed = obj({ mute: { type: 'boolean' }, gain_db: { type: 'number', description: 'dB, -60 to 24' } });
const without = (b: Record<string, unknown>, ...keys: string[]) => Object.fromEntries(Object.entries(b).filter(([k]) => !keys.includes(k) && k !== 'version'));

export function registerCoverageRoutes(def: (d: Def, h: Handler) => unknown, studio: Studio): void {
  // ---------- keyframes ----------
  def(
    { method: 'GET', url: '/api/projects/:id/clips/:clipId/keyframes', summary: 'Keyframe tracks of a clip and the params it can animate (range, default, value)', tags: ['keyframes'], operationId: 'listKeyframes', params: clipParams },
    (req) => listKeyframes(studio, P(req).id!, P(req).clipId!),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/clips/:clipId/keyframes',
      summary: 'Edit keyframes of a clip: ops set (add / change a key) | remove | move | track (replace a whole track); one revision',
      description:
        'ops: [{op:"set", param, t, value?, ease?} | {op:"remove", param?, t?} | {op:"move", param, from, to} | {op:"track", param, keys:[{t, value, ease?}]}]. t counts from the clip start (time: "timeline" = edit time). ' +
        'Values are checked against the param range; ease = linear | in | out | inout | hold. 400 lists every problem; nothing is saved.',
      tags: ['keyframes'],
      operationId: 'editKeyframes',
      params: clipParams,
      body: obj({ ops: { type: 'array', items: { type: 'object' } }, time: { type: 'string', enum: ['clip', 'timeline'] }, dry_run: { type: 'boolean' }, base_rev: { type: ['integer', 'null'] }, summary: { type: 'string' } }, ['ops']),
    },
    (req) => editKeyframes(studio, P(req).id!, P(req).clipId!, B<KeyframeRequest>(req)),
  );

  // ---------- user presets ----------
  def(
    { method: 'GET', url: '/api/projects/:id/presets', summary: 'Presets saved by the user in this project (apply them like catalog presets)', tags: ['presets'], operationId: 'listUserPresets', params: idParams, query: obj({ fx: { type: 'string' } }) },
    (req) => listUserPresets(studio, callerOf(req).owner, P(req).id!, Q(req).fx || undefined),
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/presets',
      summary: "Save a clip's look (style params, optionally position) as a named preset of its effect",
      tags: ['presets'],
      operationId: 'savePreset',
      params: idParams,
      body: obj({ clipId: { type: 'string' }, name: { type: 'string' }, keys: { type: 'array', items: { type: 'string' } }, include_position: { type: 'boolean' }, exact: { type: 'boolean' }, replace: { type: 'boolean' } }, ['clipId', 'name']),
    },
    (req) => saveUserPreset(studio, callerOf(req).owner, P(req).id!, B<SaveRequest>(req)),
  );
  def(
    { method: 'DELETE', url: '/api/projects/:id/presets/:presetId', summary: 'Delete a saved preset', tags: ['presets'], operationId: 'deletePreset', params: { type: 'object', properties: { id: { type: 'string' }, presetId: { type: 'string' } }, required: ['id', 'presetId'] } },
    (req) => deleteUserPreset(studio, callerOf(req).owner, P(req).id!, P(req).presetId!),
  );

  // ---------- sound ----------
  def(
    { method: 'POST', url: '/api/projects/:id/audio/beds', summary: 'Mute / gain of the audio beds (voice, music, sfx)', tags: ['audio'], operationId: 'setAudioBeds', params: idParams, body: obj({ voice: bed, music: bed, sfx: bed, base_rev: { type: ['integer', 'null'] } }) },
    (req) => {
      const b = B(req);
      return setBeds(studio, P(req).id!, without(b, 'base_rev') as never, b.base_rev as number | null | undefined);
    },
  );
  def(
    { method: 'PATCH', url: '/api/projects/:id/audio/voice', summary: 'Voice processing and mix settings (plan.audio), key by key; null = default', tags: ['audio'], operationId: 'setVoiceAudio', params: idParams, body: { type: 'object', additionalProperties: true } },
    (req) => {
      const b = B(req);
      return setVoiceAudio(studio, P(req).id!, without(b, 'base_rev'), b.base_rev as number | null | undefined);
    },
  );
  def(
    { method: 'PATCH', url: '/api/projects/:id/music', summary: 'Background music and its arrangement (plan.music), key by key; remove: true removes it', tags: ['audio'], operationId: 'setMusic', params: idParams, body: { type: 'object', additionalProperties: true } },
    (req) => {
      const b = B(req);
      return setMusic(studio, P(req).id!, without(b, 'base_rev', 'remove'), { remove: b.remove === true, base_rev: b.base_rev as number | null | undefined });
    },
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/pieces/audio',
      summary: 'Voice of footage pieces: gain_db, mute_audio, audio_offset (one edl revision + a re-cut job)',
      tags: ['trim'],
      operationId: 'setPieceAudio',
      params: idParams,
      body: obj({ piece: { type: 'integer' }, pieces: { type: 'array', items: { type: 'integer' } }, gain_db: { type: ['number', 'null'] }, mute_audio: { type: ['boolean', 'null'] }, audio_offset: { type: ['number', 'null'] }, base_rev: { type: ['string', 'null'] } }),
    },
    (req) => {
      const b = B<{ piece?: number; pieces?: number[]; gain_db?: number | null; mute_audio?: boolean | null; audio_offset?: number | null; base_rev?: string | null }>(req);
      return setPieceAudio(studio, P(req).id!, [...(b.piece !== undefined ? [b.piece] : []), ...(b.pieces ?? [])], b, { base_rev: b.base_rev });
    },
  );

  // ---------- framing, words, duplicates ----------
  def(
    { method: 'POST', url: '/api/projects/:id/framing', summary: 'Reframe the whole video (plan.framing zoom / x / y); reset: true removes it', tags: ['plan'], operationId: 'setFraming', params: idParams, body: obj({ zoom: { type: 'number' }, x: { type: 'number' }, y: { type: 'number' }, reset: { type: 'boolean' }, base_rev: { type: ['integer', 'null'] } }) },
    (req) => {
      const b = B<{ zoom?: number; x?: number; y?: number; reset?: boolean; base_rev?: number | null }>(req);
      return setFraming(studio, P(req).id!, b, b.base_rev);
    },
  );
  def(
    {
      method: 'PATCH',
      url: '/api/projects/:id/words',
      summary: 'Correct some caption words by index ({index, w?, s?, e?, remove?}); PUT replaces the whole list',
      tags: ['transcript'],
      operationId: 'editWords',
      params: idParams,
      body: obj({ changes: { type: 'array', items: { type: 'object' } }, base_rev: { type: ['string', 'null'] } }, ['changes']),
    },
    (req) => {
      const b = B<{ changes: WordChange[]; base_rev?: string | null }>(req);
      return editWords(studio, P(req).id!, b.changes, b.base_rev);
    },
  );
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/clips/duplicate',
      summary: 'Duplicate clips (every param, keyframes, name) right after them, at a time, or shifted by an offset',
      tags: ['plan'],
      operationId: 'duplicateClips',
      params: idParams,
      body: obj({ clipIds: { type: 'array', items: { type: 'string' } }, at: { type: 'number' }, offset: { type: 'number' }, track: { type: 'string', enum: ['same', 'new'] }, dry_run: { type: 'boolean' }, base_rev: { type: ['integer', 'null'] } }, ['clipIds']),
    },
    (req) => duplicateClips(studio, P(req).id!, B<DuplicateRequest>(req)),
  );

  // ---------- downloads ----------
  def(
    {
      method: 'GET',
      url: '/api/projects/:id/downloads',
      summary: 'Finals and exports of a project with signed, time-limited download links (no bearer token needed to GET them)',
      tags: ['export'],
      operationId: 'listDownloads',
      params: idParams,
      query: obj({ job: { type: 'string', description: 'a finished render / export job: its file comes first in "file"' }, ttl: { type: 'string', description: 'link lifetime in seconds (default 3600, max 7 days)' } }),
    },
    (req) => {
      const q = Q(req);
      const job = q.job ? studio.job(q.job) : null;
      if (job) assertJobInScope(callerOf(req), job);
      return listDownloads(studio, P(req).id!, { ttl: q.ttl ? Number(q.ttl) : undefined, job });
    },
  );

  // ---------- brand kit ----------
  registerBrandRoutes(def, studio);
}

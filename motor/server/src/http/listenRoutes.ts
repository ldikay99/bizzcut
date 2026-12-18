// REST doors of the listening tools (services/listen.ts), the same ones the MCP tools use: the sound check of the edit,
// its listening timeline, describe / match / find / compare of a file of the project, and the sound guide by topic.
import { callerOf } from './auth.js';
import type { FastifyRequest } from 'fastify';
import type { Studio } from '../services/studio.js';
import { listenService } from '../mcp/listenTools.js';
import { soundGuide, SOUND_GUIDE_TOPICS } from '../services/soundGuide.js';
import { LISTEN_COMMANDS, type ListenCommand } from '../services/listen.js';
import { HttpError } from '../types.js';
import { obj } from './schemas.js';
import type { Def, Handler } from './routes.js';

const P = (req: FastifyRequest) => req.params as Record<string, string>;
const B = (req: FastifyRequest) => (req.body ?? {}) as Record<string, unknown>;

const source = obj({
  edit: { type: 'boolean' }, asset: { type: 'string' }, export: { type: 'string' }, final: { type: 'string' }, source: { type: 'boolean' },
  start: { type: 'number', minimum: 0 }, end: { type: 'number', minimum: 0 },
});

export function registerListenRoutes(def: (d: Def, h: Handler) => unknown, studio: Studio): void {
  def(
    {
      method: 'POST',
      url: '/api/projects/:id/listen/:cmd',
      summary:
        'Listen for a model that cannot hear: check (the sound check of the edit, prioritised fixes), timeline (what sounds when, sync to cuts), describe, match {query}, find {query | like}, compare {a, b}. ' +
        'source = {edit: true} (default for check / timeline) or one of asset / export / final / source: true, with start / end; image: true also writes the listening sheet (its url in the answer)',
      tags: ['sound'],
      operationId: 'listen',
      params: obj({ id: { type: 'string' }, cmd: { type: 'string', description: LISTEN_COMMANDS.join(' | ') } }, ['id', 'cmd']),
      body: obj({
        source, a: source, b: source, like: source, query: { type: 'string', maxLength: 300 },
        alts: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 200 } }, top: { type: 'integer', minimum: 1, maximum: 20 }, image: { type: 'boolean' },
      }),
    },
    async (req) => {
      const cmd = P(req).cmd as ListenCommand;
      await studio.projects.resolve(P(req).id!);                   // another tenant's project: not found, before anything else
      if (!LISTEN_COMMANDS.includes(cmd)) throw new HttpError(400, `unknown listening command "${cmd}": one of ${LISTEN_COMMANDS.join(', ')}`);
      const body = B(req);
      const { done } = await listenService(studio).run(callerOf(req), P(req).id!, cmd, body, { sheet: body.image === true });
      const r = await done;
      const sh = r.sheet as { url?: string } | undefined;
      return { ...r, ...(sh ? { sheet: { url: sh.url } } : {}) };
    },
  );
  def(
    {
      method: 'GET',
      url: '/api/sound-guide',
      summary: `The listening and sound-fixing guide by topic (${SOUND_GUIDE_TOPICS.join(', ')}); topics = comma separated`,
      tags: ['sound'],
      operationId: 'soundGuide',
      query: obj({ topics: { type: 'string' } }),
    },
    async (req) => {
      const q = (req.query ?? {}) as { topics?: string };
      const g = soundGuide(q.topics ? q.topics.split(',').map((s) => s.trim()).filter(Boolean) : undefined);
      if (g === null) throw new HttpError(400, `unknown topic: give some of ${SOUND_GUIDE_TOPICS.join(', ')}`);
      return { guide: g };
    },
  );
}
